/**
 * q77b-DYINGTYPED + M2 multi-step + M3 action economy — typed free-text engine outcomes.
 * Reuses parsePlayerSteps + checkForAction/runPlayerCheck + interpretRoundTyped.
 * Free text is NEVER rejected. Speech is always a free step; only mechanical aims resolve as actions.
 * In fights, SRD 5.2.1 action economy caps mechanical steps (extra steps → "not done", still recorded).
 * If nothing actionable: "nothing the world can act on" and the words are still said aloud.
 * SRD 5.2.1 Communicating / Combat Your Turn (Wizards of the Coast, CC BY 4.0).
 */
import type { GameState } from './types';
import {
  bonusActionGranted,
  freshEconomy,
  slotOfStep,
  trySpendSlot,
  type EconomyUsed,
} from './actionEconomy';
import { checkForAction, runPlayerCheck } from './checkMath';
import {
  describeIntentStep,
  intentFromStep,
  parsePlayerIntent,
  parsePlayerSteps,
  sheetContextFromState,
  type IntentRead,
  type IntentStep,
  type StepResolution,
} from './intentParser';
import { interpretRoundTyped } from './tabletop/roundTyped';
import {
  isNonLootableTakeTarget,
  looksLikeParley,
  looksLikeSteal,
  resolveParleyAttempt,
  resolvePersonThreatAttempt,
  resolveStealAttempt,
} from './stealParley';
import { clauseNamesHeirloom, transferHeirloom } from './heirlooms';
import { engageAddressedInHereSpot } from './hereSpot';
import { isLedgerReadAction } from './completedEventPacket';
import { healDiceOf, isHealingItem, resolveCarriedConsumable, SWALLOW_VERB } from './itemResolver';
import { isRewardBox } from './rules/rewardBox';
import { rollDice } from './rules/dice';
import { turnRng } from './seededRng';
import { isTypedSystemRead, sealSettledTurn } from './turnPrimaryEvent';
import { quoteCommerceBasket } from './commerceBasket';
import { ledgerChangeFact, ledgerReadChanges, ledgerSheetLine } from './litrpgSystemWindow';
import { statSpendFromInput } from './rules/abilityPoints';
import { buildClauseWriterFact } from './writerCueLines';
import { searchFoundOf } from './factSheet';
import { proseSaysEmpty } from './chipRules';
import { listenersOnEmptyText, peopleHere } from './scenePresence';
import { resolveNpcRecord } from './npcRecords';
import { travelEngineChip } from './rules/travelDay';
import { isJourneyStepLine, isJourneyUnderway, journeyVerbForActionId } from './travelJourney';
import { restRefusalReason } from './recoveryRules';

function isPersonInsightLabel(clause: string): boolean {
  return /^read\s+\S/i.test((clause ?? '').trim());
}

/** Mark Insight attempted on the named person so Read chips retire for this scene (T10AB). */
function markInsightAttempt(state: GameState, whoRaw: string, success: boolean): GameState {
  const raw = (whoRaw ?? '').replace(/^read\s+/i, '').replace(/\s+/g, ' ').trim();
  const want = raw.replace(/^(?:the|a|an)\s+/i, '').trim().toLowerCase();
  if (!want) return state;
  const mems = state.npcMemories ?? [];
  let hit = false;
  const next = mems.map((m) => {
    const n = (m.npcName ?? '').replace(/^(?:the|a|an)\s+/i, '').trim().toLowerCase();
    const id = (m.npcId ?? '').toLowerCase();
    if (n !== want && !n.startsWith(want) && !want.startsWith(n) && id !== want && !id.endsWith(want)) {
      return m;
    }
    hit = true;
    const topics = [...(m.completedTopics ?? [])];
    if (!topics.includes('insight')) topics.push('insight');
    const facts = [...(m.facts ?? [])];
    const line = success
      ? `${m.npcName} showed a small tell.`
      : `${m.npcName} gave nothing away.`;
    if (!facts.includes(line)) facts.push(line);
    return { ...m, completedTopics: topics, facts };
  });
  return hit ? { ...state, npcMemories: next } : state;
}

export type TypedFreeTextResult = {
  receipts: string[];
  facts: string[];
  /** Visible engine answer for systemLog / completedEvent.engineResult. */
  engineResult: string;
  /** M2 — full reader output for TurnLog / FactSheet. */
  intentRead?: IntentRead;
  stepResults?: StepResolution[];
  /** Carry-over addressee for the next turn's reader. */
  lastAddressee?: string | null;
  /** M3 — slots spent resolving this message (fights). */
  economyUsed?: EconomyUsed;
  /** M6 — state after steal / parley ledger commits (persona, inventory, encounter). */
  state?: GameState;
};

const NOTHING = 'nothing the world can act on';

/** Mechanical step kinds — never free speech via the broad protest heuristic. */
const MECHANICAL_ACTIONS = new Set([
  'take',
  'move',
  'attack',
  'search',
  'use_item',
  'sneak',
  'buy',
  'cast',
  'flee',
  'rest',
  'observe',
  'system_read',
  'stat_spend',
  'stat_refuse',
  'craft',
]);

/**
 * Writer-facing fact for one clause — strings live in writerCueLines (T10E shared shape).
 * SRD 5.2.1 Communicating — brief speech is free; the engine does not invent the PC's line.
 * T10Q5 — when the addressee is not seated, pass last-seen place for the absence fact.
 */
/** The dying or round-combat drink already spent this item. The spine must not spend it again. */
function consumedEarlierThisTurn(prior: GameState | undefined, state: GameState, clause: string): { id: string; name: string } | null {
  if (!prior) return null;
  const left = (id: string) => (state.inventory ?? []).find((row) => row.id === id)?.quantity ?? 0;
  const matched = resolveCarriedConsumable(prior.inventory, clause);
  if (matched && left(matched.id) < (matched.quantity ?? 1)) return { id: matched.id, name: matched.name };
  if (!SWALLOW_VERB.test(clause) && !/\b(?:drink|use|quaff|swallow)\b/i.test(clause)) return null;
  for (const item of prior.inventory ?? []) {
    if (!isHealingItem(item) || (item.quantity ?? 1) <= 0) continue;
    if (left(item.id) < (item.quantity ?? 1)) return { id: item.id, name: item.name };
  }
  return null;
}

function spendCarriedItem(state: GameState, clause: string): { state: GameState; done: boolean; reason: string; fact: string } | null {
  const item = resolveCarriedConsumable(state.inventory, clause);
  const who = (state.character?.name ?? 'Jax').trim() || 'Jax';
  if (!item) {
    return SWALLOW_VERB.test(clause) ? { state, done: false, reason: 'not done: nothing like that is carried', fact: `${who} carries nothing like that to use.` } : null;
  }
  // A reward box is opened by its own System settle, never spent as a drink or a tool.
  if (isRewardBox(item)) return null;
  const hp = state.character?.hp ?? 0;
  const maxHp = state.character?.maxHp ?? hp;
  const heals = isHealingItem(item) && !!state.character;
  if (heals && hp >= maxHp) {
    return { state, done: false, reason: 'not done: already at full HP', fact: `${who} is already at full HP (${hp}/${maxHp}) and saved the ${item.name}.` };
  }
  const left = (item.quantity ?? 1) - 1;
  const inventory = (state.inventory ?? []).flatMap((row) => (row.id !== item.id ? [row] : left > 0 ? [{ ...row, quantity: left }] : []));
  const healed = heals ? Math.min(maxHp - hp, rollDice(healDiceOf(item), turnRng(state, `use-item:${item.id}`)).total) : 0;
  return {
    state: { ...state, inventory, ...(heals ? { character: { ...state.character, hp: hp + healed } } : {}) },
    done: true,
    reason: 'item used',
    fact: `${who} used one ${item.name}.${heals ? ` It restored ${healed} HP. HP ${hp + healed}/${maxHp}.` : ''} ${left} left.`,
  };
}

function clauseWriterFact(
  step: IntentStep,
  speech: boolean,
  presentHere: string[] = [],
  state?: GameState,
): string {
  const clause = (step.clause ?? '').replace(/\s+/g, ' ').trim() || describeIntentStep(step);
  const who = step.addressee?.trim() || null;
  const lastSeenAt =
    who && state
      ? (resolveNpcRecord(state, who)?.location ?? '').replace(/\s+/g, ' ').trim() || null
      : null;
  return buildClauseWriterFact(clause, speech, {
    said: (step.say ?? '').replace(/\s+/g, ' ').trim(),
    addressee: who,
    presentHere,
    lastSeenAt,
  });
}

/**
 * Listen pool for speech / reaction cues. Same peopleHere truth as chips (T10AJ), and the same
 * empty-room strip chips already use (listenersOnEmptyText) when the act itself says the place
 * is empty — so "shout into the empty street" does not invent opening-cast reactors.
 */
function presentNames(state: GameState, clause = ''): string[] {
  if (proseSaysEmpty(clause)) return listenersOnEmptyText(state);
  return peopleHere(state);
}

function speechStep(step: IntentStep, presentHere: string[] = [], state?: GameState): StepResolution {
  const tried = describeIntentStep(step) || 'speech';
  return {
    tried,
    done: true,
    reason: 'speech (free)',
    engineResult: clauseWriterFact(step, true, presentHere, state),
    economySlot: 'speech',
  };
}

function actionDoneStep(
  step: IntentStep,
  clause: string,
  presentHere: string[] = [],
  state?: GameState,
): StepResolution {
  const tried = describeIntentStep(step) || clause.slice(0, 80);
  return {
    tried,
    done: true,
    reason: 'action noted',
    engineResult: clauseWriterFact(step, false, presentHere, state),
    economySlot: 'action',
  };
}

function isSpeechStep(step: IntentStep, clause: string, inHostileParley = false): boolean {
  if (step.unplacedMove) return false;
  // Deal is mechanical ledger work — not free speech alone.
  if (step.action === 'deal') return false;
  // M6 — steal is never free speech.
  if (looksLikeSteal(clause, step)) return false;
  // M6 — parley / social Influence against hostiles spends Action (still never rejected).
  if (inHostileParley && looksLikeParley(clause, step)) return false;
  // Already-classified mechanical aims stay mechanical (take / sit / slide / wink),
  // unless the player also typed a quoted utterance (T10R — quote + NPC reply).
  if (MECHANICAL_ACTIONS.has(step.action) && !(step.say && step.say.trim())) return false;
  if (
    step.action === 'talk'
    || step.action === 'ask_about'
    || step.action === 'refuse'
    || step.action === 'recall'
  ) {
    return true;
  }
  // T10AB — grab/collar/blade intimidate is Athletics + Intimidation, not free speech.
  if (
    step.action === 'intimidate'
    && /\b(grab|collar|grapple|pin|throat|blade|dagger|sword|knife|drag|haul|seize|cut\s+off)\b/i.test(
      clause,
    )
  ) {
    return false;
  }
  // Plain persuade without a hostile/live fight stays speech; hostile path uses inHostileParley.
  if (
    (step.action === 'persuade' || step.action === 'intimidate' || step.action === 'deceive')
    && !inHostileParley
  ) {
    return true;
  }
  // SRD Communicating: explicit speech verbs / quoted say — not the broad first-person protest heuristic.
  // Stem forms (asking / telling) match the intentParser speech marker (T10P).
  if (/\b(shout(?:ing)?|yell(?:ing)?|call(?:ing)?\s+out|say|said|tell(?:ing)?|ask(?:ing)?|order|taunt)\b/i.test(clause)) {
    return !/\b(attack|flee|strike|cast|drink|equip|walk to|go to|move to|swing)\b/i.test(clause);
  }
  if (step.say && !/\b(attack|flee|strike|cast|drink|equip|walk|go to|move to)\b/i.test(clause)) {
    return true;
  }
  return false;
}

type StepOut = StepResolution & { state?: GameState };

function hostileParleyContext(state: GameState): boolean {
  const enc = state.activeEncounter;
  if (enc && enc.hp > 0 && enc.phase !== 'terminal') return true;
  if (state.sceneFacts?.pendingEncounter) return true;
  return (state.npcMemories ?? []).some(
    (m) =>
      (m.disposition === 'hostile' || m.attitude === 'hostile')
      && (state.sceneFacts?.present ?? []).some(
        (p) => p.toLowerCase() === (m.npcName ?? '').toLowerCase(),
      ),
  );
}

/** Normalize a threat addressee for one-commit-per-beat sealing (T10Q2fix). */
function threatTargetKey(who: string): string {
  return who.replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * T10AB / T10Q2fix — a clause that would roll Athletics grapple + Intimidation Influence.
 * Compound slam+grab+quote used to parse into intimidate|take|talk and re-roll twice.
 */
function personThreatTarget(step: IntentStep, clause: string, state: GameState): string {
  if (step.action === 'craft') return '';
  if (step.action === 'deal' && (step.deal?.kind === 'trade' || step.deal?.kind === 'favour')) return '';
  // Opening-offer / present-item take stays inventory take, even when the clause names a blade
  // or the giver (live: Take Brin's contractor's chit, short blade).
  if (step.action === 'take') {
    const item = (step.target ?? '').trim();
    const who = (step.addressee ?? '').trim();
    if (item && who && item.toLowerCase() !== who.toLowerCase()) return '';
    if (item && !isNonLootableTakeTarget(item, state)) return '';
    // Taking a named load from its holder is a hand-over, not a grab.
    if (/\b(?:package|parcel|bundle|load)\b/i.test(clause) && who) return '';
  }
  const threatTarget = step.addressee?.trim() || step.target?.trim() || '';
  if (!threatTarget) return '';
  // A name such as "Hired Blade" is not a drawn blade. Threat words count only outside the named person.
  const named = [threatTarget, state.activeEncounter?.name ?? '', ...(state.roundCombat?.foes ?? []).map((foe) => foe.name)]
    .map((name) => name.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  let threatText = clause;
  for (let i = 0; i < named.length; i++) {
    threatText = threatText.replace(new RegExp(named[i]!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), ' ');
  }
  const grabThreat =
    /\b(grab|collar|grapple|pin|throat|blade|dagger|drag|haul|seize)\b/i.test(threatText)
    || (step.action === 'take' && isNonLootableTakeTarget(threatTarget || step.target, state));
  if (
    grabThreat
    || step.action === 'intimidate'
    || (step.action === 'attack' && grabThreat)
  ) {
    return threatTarget;
  }
  return '';
}

function resolveOneStep(state: GameState, step: IntentStep, fullText: string, prior?: GameState): StepOut {
  const clause = (step.clause ?? fullText).trim() || fullText;
  // The receipt names the foe the parley is with. A leftover addressee is not the target.
  if (state.activeEncounter?.name && looksLikeParley(clause, step)) {
    step = { ...step, addressee: state.activeEncounter.name };
  }
  const tried = describeIntentStep(step) || clause.slice(0, 80);
  const slot = slotOfStep(step);
  const hostile = hostileParleyContext(state);
  const here = presentNames(state, clause);

  if (step.action === 'move' && /\b(?:push|go|press)\s+deeper\b/i.test(clause)) {
    return {
      tried,
      done: true,
      reason: 'explored deeper',
      engineResult: `${(state?.character?.name ?? 'Jax').trim() || 'Jax'} pushed deeper.`,
      economySlot: slot,
    };
  }

  if (step.unplacedMove || ((step.action === 'move' || step.action === 'sneak') && !step.destination)) {
    return {
      tried,
      done: false,
      reason: 'not done: no destination named',
      engineResult: 'Move not done: no destination named.',
      economySlot: slot,
    };
  }

  // M6 — STEAL: Dexterity (Sleight of Hand) vs Passive Wisdom (Perception).
  if (looksLikeSteal(clause, step, state)) {
    const steal = resolveStealAttempt(state, clause, step);
    const outcome = steal.taken
      ? 'taken unnoticed'
      : steal.guardedHold
        ? 'attempt resolved; guardian holds item'
        : steal.noticed
          ? 'noticed; not taken'
          : 'not taken';
    return {
      tried,
      done: true,
      reason: outcome,
      engineResult: steal.facts.join(' ') || steal.receipts.join(' '),
      economySlot: 'action',
      state: steal.state,
    };
  }

  // T10AB — grab/collar/blade-threat on a present person: Athletics grapple + Intimidation (SRD).
  // Runs before hostile-only parley so a collar grab is not a soft social shrug with no grapple.
  // Use fullText so a split intimidate clause still sees grab/collar on the same typed line.
  const threatTarget = personThreatTarget(step, clause, state);
  const grabWords = /\b(grab|collar|grapple|pin|throat|blade|dagger|drag|haul|seize)\b/i.test(clause);
  // A live fight's parley is the parley, even when the line was read as intimidation. A grab stays a grab.
  if (threatTarget && !(hostile && looksLikeParley(clause, step) && !grabWords)) {
    const threat = resolvePersonThreatAttempt(state, fullText, {
      ...step,
      action: 'intimidate',
      addressee: threatTarget,
      target: threatTarget,
      tone: step.tone === 'friendly' ? 'threatening' : (step.tone ?? 'threatening'),
    });
    // T10RC1 — Influence outcome is committed in threat.facts (Must narrate leave/yield).
    // Do not open a free NPC speech reaction slot for the writer to bargain after dice.
    return {
      tried,
      done: true,
      reason: threat.success ? 'threat resolved' : 'threat resisted',
      engineResult: [...threat.facts, ...threat.receipts].filter(Boolean).join(' '),
      economySlot: 'action',
      state: threat.state,
    };
  }

  // The fight engine already settled a parley/negotiate line. A second roll must not clear a failed parley or pay again.
  // Persuade and intimidate stay on the spine: the fight engine does not roll those lines.
  const engineParley = /\b(parley|negotiate|talk\s+(?:it|them)\s+down|surrender|truce|bargain)\b/i.test(clause);
  const fightWasLive = !!(prior?.activeEncounter || state.activeEncounter
    || (state.arcDirector?.encounterClearedReceipts ?? []).some((row) => row.turn === (state.turn ?? 0) && row.outcome === 'parleyResolved'));
  if (engineParley && fightWasLive) {
    const foe = (prior?.activeEncounter?.name || state.activeEncounter?.name || 'the hostile').trim();
    const cleared = (state.arcDirector?.encounterClearedReceipts ?? []).some(
      (row) => row.turn === (state.turn ?? 0) && row.outcome === 'parleyResolved',
    );
    const won = state.sceneFacts?.lastKill?.turn === (state.turn ?? 0) && state.sceneFacts.lastKill.outcome === 'victory';
    const fact = state.activeEncounter
      ? `${foe} refused terms; the fight continues.`
      : cleared
        ? `${foe} accepted terms and stood down.`
        : won
          ? `${foe} was beaten. The fight is over.`
          : `${foe} refused terms; the fight continues.`;
    return {
      tried,
      done: true,
      reason: state.activeEncounter || (!cleared && !won) ? 'parley failed' : cleared ? 'parley ended fight' : 'fight ended',
      engineResult: fact,
      economySlot: 'action',
    };
  }

  // M6 — PARLEY against hostiles / before a fight: social Influence check (never reject free text).
  if (hostile && looksLikeParley(clause, step)) {
    const parley = resolveParleyAttempt(state, clause, step);
    return {
      tried,
      done: parley.success,
      reason: parley.success ? (parley.endedFight ? 'parley ended fight' : 'parley success') : 'parley failed',
      engineResult: parley.facts.join(' ') || parley.receipts.join(' '),
      economySlot: 'action',
      state: parley.state,
    };
  }

  if (isSpeechStep(step, clause, hostile)) {
    return speechStep(step, here, state);
  }

  if (step.action === 'craft') {
    const attempt = state.craftAttempt?.source === 'craft' && state.craftAttempt.turn === (state.turn ?? 0)
      ? state.craftAttempt
      : undefined;
    const product = (attempt?.itemName ?? step.target ?? 'the piece').trim() || 'the piece';
    const succeeded = !!attempt?.succeeded;
    const repair = /\b(?:repair|mend|sharpen)\b/i.test(clause);
    const fact = succeeded
      ? (repair ? `The ${product} was repaired.` : `${product} was forged.`)
      : (attempt
        ? (repair ? `The repair of the ${product} did not happen.` : `No ${product} was forged.`)
        : `No ${product} was forged. There is no forge here.`);
    return {
      tried,
      done: succeeded,
      reason: succeeded ? 'craft succeeded' : 'craft failed',
      engineResult: fact,
      economySlot: slot,
    };
  }

  if (step.action === 'stat_spend' || step.action === 'stat_refuse') {
    return {
      tried,
      done: false,
      reason: 'stat spend settles before the writer',
      engineResult: 'The stat spend is settled from the sheet, not from this clause alone.',
      economySlot: slot,
    };
  }

  if (step.action === 'system_read') {
    return {
      tried,
      done: true,
      reason: 'system readout',
      engineResult: 'The System sheet is the settled readout.',
      economySlot: slot,
    };
  }

  if (step.action === 'deal' && step.deal) {
    const who = step.addressee?.trim() || 'someone here';
    const d = step.deal;
    let next = state;
    let fact = `Deal attempted: ${d.kind}${d.amount != null ? ` ${d.amount}` : ''} with ${who}${d.dueDays != null ? ` due in ${d.dueDays} days` : ''}.`;
    if (d.kind === 'trade' || d.kind === 'favour') {
      const holder = (state.npcMemories ?? []).find((m) =>
        m.heirloom?.holderId === m.npcId
        && clause.toLowerCase().includes(m.npcName.toLowerCase())
        && !!m.heirloom
        && clauseNamesHeirloom(clause, m.heirloom.label),
      );
      if (holder?.heirloom) {
        next = transferHeirloom(state, holder.npcId, d.kind === 'trade' ? 'trade' : 'gift');
        fact = `${holder.npcName} ${d.kind === 'trade' ? 'traded' : 'gave'} the ${holder.heirloom.label}.`;
      }
    }
    return {
      tried,
      done: true,
      reason: 'deal recorded',
      engineResult: fact,
      economySlot: slot,
      state: next,
    };
  }

  // A rest that cannot happen is not done, including a rest the place allows that restores nothing.
  if (step.action === 'rest') {
    const refused = restRefusalReason(prior ?? state, clause);
    if (refused) {
      return { tried, done: false, reason: refused, engineResult: refused, economySlot: slot };
    }
  }

  // Live fight: mechanical clause goes through the existing round resolver (engine rolls).
  // Incomplete SRD sheet → still never reject; speech stays speech, acts stay acts (T10P —
  // do not force Face/attack chips into empty speech stubs that invent "spoke the warning").
  if (state.activeEncounter) {
    const canRound =
      !!state.character?.srd?.speciesId && !!state.character?.srd?.classId;
    if (!canRound) {
      if (isSpeechStep(step, clause, hostile)) {
        return speechStep({
          ...step,
          addressee: step.addressee?.trim() || state.activeEncounter?.name || null,
        }, here, state);
      }
      return actionDoneStep(step, clause, here, state);
    }
    const plan = interpretRoundTyped(state, clause);
    const engineResult = plan.facts.join(' ').trim() || plan.receipts.join(' ').trim() || tried;
    return {
      tried,
      done: plan.accepted,
      reason: plan.freeSpeechOnly ? 'speech (free)' : 'round action',
      engineResult,
      economySlot: plan.freeSpeechOnly ? 'speech' : slot,
    };
  }

  // Offered / present kit take is inventory, not a Perception search (intentFromStep maps take→search).
  if (
    step.action === 'take'
    && (step.target ?? '').trim()
    && !isNonLootableTakeTarget(step.target, state)
  ) {
    const item = (step.target ?? '').trim();
    return {
      tried,
      done: true,
      reason: 'inventory take',
      engineResult: `${clauseWriterFact(step, false, here, state)} Inventory take settled: ${item}.`,
      economySlot: slot,
    };
  }

  if (step.action === 'buy') {
    const quote = quoteCommerceBasket(clause);
    const cost = quote.known && quote.total != null ? quote.total : null;
    if (quote.lines.length && (cost == null || (state.gold ?? 0) < cost)) {
      const sealed = sealSettledTurn(state, clause);
      const actor = (state.character?.name ?? 'Jax').trim() || 'Jax';
      const fact = sealed.fact ?? (cost == null
        ? `${actor} asked to buy ${quote.lines.map((row) => row.name).join(' and ')}. No price was settled.`
        : `${actor} did not buy. The price is ${cost} coin, and ${actor} has ${state.gold ?? 0} gold.`);
      return {
        tried,
        done: false,
        reason: 'failure',
        engineResult: fact,
        economySlot: slot,
      };
    }
  }

  const intent = intentFromStep(step);
  // A rest that cannot happen is not done. The receipt names the refusal, never "done: rest".
  if (intent.kind === 'rest') {
    const refused = restRefusalReason(prior ?? state, clause);
    if (refused) {
      return { tried, done: false, reason: refused, engineResult: refused, economySlot: slot };
    }
  }
  // Tabletop rolls from the SRD sheet. LitRPG and story RPG roll from attributes when there is no sheet.
  const canRoll = (!!state.character?.srd?.speciesId && !!state.character?.srd?.classId)
    || (state.engineMode !== 'dnd' && !!state.character?.attributes);
  const spec = canRoll ? checkForAction(state, intent, clause) : null;
  const actionable =
    !!spec
    || intent.kind === 'attack'
    || intent.kind === 'search'
    || intent.kind === 'observe'
    || intent.kind === 'use_item'
    || intent.kind === 'move'
    || intent.kind === 'flee'
    || intent.kind === 'rest'
    || intent.kind === 'cast';

  // One owner for a Search: this turn's search commit (looseItems) already decided the find before the spine.
  const searched = intent.kind === 'search' ? searchFoundOf(state) : undefined;
  if (searched) {
    return {
      tried,
      done: true,
      reason: searched.nothing ? 'found nothing' : 'found',
      engineResult: clauseWriterFact(step, false, here, state),
      economySlot: slot,
    };
  }

  // Using a carried thing is certain. It settles from the bag, never from a roll or a missing sheet.
  // A dying or round drink already spent the item before this spine pass.
  const already = intent.kind === 'use_item' ? consumedEarlierThisTurn(prior, state, clause) : null;
  if (already) {
    const who = (state.character?.name ?? 'Jax').trim() || 'Jax';
    return {
      tried,
      done: true,
      reason: 'item used',
      engineResult: `${who} used one ${already.name}.`,
      economySlot: slot,
    };
  }
  const used = intent.kind === 'use_item' ? spendCarriedItem(state, clause) : null;
  if (used) {
    return {
      tried,
      done: used.done,
      reason: used.reason,
      engineResult: used.fact,
      economySlot: slot,
      state: used.state !== state ? used.state : undefined,
    };
  }

  if (actionable && canRoll) {
    const check = runPlayerCheck(state, intent, clause);
    const outcome = check.isSuccess ? 'success' : 'failure';
    const fact = `Action resolved: ${check.label || intent.label} — ${outcome}.`;
    const roll = check.codeResolutionText || fact;
    // T10AB — Insight Read retires the person chip and records a durable social outcome.
    let nextState = state;
    if (/^insight$/i.test(check.label ?? '') || isPersonInsightLabel(clause)) {
      nextState = markInsightAttempt(state, step.addressee || step.target || clause, check.isSuccess);
    }
    // T10I: every clause still reaches the writer (Must narrate), even when a check fails —
    // free text is never rejected; a roll outcome alone must not drop the act.
    return {
      tried,
      done: true,
      reason: outcome,
      engineResult: `${clauseWriterFact(step, false, here, state)} ${roll}`.trim(),
      economySlot: slot,
      state: nextState !== state ? nextState : undefined,
    };
  }
  if (actionable && !canRoll) {
    // Still never "reject" — the clause is a writer fact even when no sheet can roll a check.
    const fact = `${clauseWriterFact(step, false, here, state)} Attempt noted (${intent.label}); no built character sheet to resolve a check.`;
    return { tried, done: true, reason: 'action noted (no sheet check)', engineResult: fact, economySlot: slot };
  }

  // Non-actionable physical / other clause: still a writer fact (never silent, never rejected).
  return actionDoneStep(step, clause, here, state);
}

/**
 * Resolve a typed line to ordered engine outcomes. Never rejects free text.
 * In fights, SRD action economy is applied across steps (M3).
 */
export function resolveTypedFreeText(state: GameState, input: string, prior?: GameState): TypedFreeTextResult {
  const raw = (input ?? '').trim();
  if (!raw) {
    const line = 'No action was typed.';
    return {
      receipts: [line],
      facts: [line],
      engineResult: line,
      intentRead: { steps: [], claims: [], systemText: [], scale: 'normal' },
      stepResults: [],
      lastAddressee: state.sceneFacts?.lastAddressee ?? null,
      economyUsed: freshEconomy(),
    };
  }

  // T10U — named address restores talking range before the listen pool is stamped.
  const engaged = engageAddressedInHereSpot(state, raw);
  // T10AQ / T10LOOP — journey engine chips (Push on / Make camp / Travel on / jobs) and
  // journey step lines (Walk on / Turn back) are settled by commitTravel. Do not open Speech
  // event / NPC reaction slots, and never mark Walk on as an unplaced move.
  // A typed journey move id stays settled on the leg that ends the trip (the spine runs after commitTravel).
  const journeyChip = travelEngineChip(raw);
  const j = engaged.journey;
  const journeyMoveId = journeyVerbForActionId(raw) === 'traveled' && raw.split(':')[1] !== 'meeting';
  const journeyStep =
    journeyMoveId
    || isJourneyStepLine(raw)
    // Travel on is settled by the journey, including the leg that arrives. The spine must not re-read it as an unplaced move.
    || !!journeyChip
    || (
      !!j
      && isJourneyUnderway(engaged)
      && j.legsDone < j.legsTotal
      && !!journeyChip
    );
  if (journeyStep) {
    const intentRead = parsePlayerSteps(raw, sheetContextFromState(engaged));
    return {
      receipts: [],
      facts: [],
      engineResult: '',
      intentRead,
      stepResults: [],
      lastAddressee: engaged.sceneFacts?.lastAddressee ?? null,
      economyUsed: freshEconomy(),
      state: engaged,
    };
  }
  const ctx = sheetContextFromState(engaged);
  const intentRead = parsePlayerSteps(raw, ctx);
  const stepResults: StepResolution[] = [];
  let lastAddressee = ctx.lastAddressee ?? null;
  const inFight = !!engaged.activeEncounter;
  let economy = freshEconomy();
  const bonusOk = bonusActionGranted(engaged);
  let live = engaged;
  const hostile = hostileParleyContext(live);

  // T10V — System ping / panel read: the engine's plate answers (location, mark, quest track).
  // Free text is never rejected; the readout is code-owned (systemWindow) and reaches the writer only
  // on the packet's chrome line (ledgerChanges). ENGINE RESULT carries none of it: a repair handed the
  // readout as its engine fact pasted the receipt into prose.
  // Pass 16 — a compound panel line that spends a waiting point must settle before a read-only readout.
  // Stat spends settle once in resolveTurn, before the writer packet.
  if ((isTypedSystemRead(live, raw) || isLedgerReadAction(raw)) && ledgerSheetLine(live) && !statSpendFromInput(live, raw)) {
    const changes = ledgerReadChanges(live);
    const fact = ledgerChangeFact(changes);
    const one: StepResolution = {
      tried: raw.slice(0, 80),
      done: true,
      reason: 'system readout',
      engineResult: fact,
      economySlot: 'action',
    };
    return {
      receipts: [`done: system readout`],
      facts: [fact],
      engineResult: '',
      intentRead,
      stepResults: [one],
      lastAddressee,
      economyUsed: economy,
      state: live,
    };
  }

  // Fight path with no reader steps yet: still never reject — whole line through round resolver.
  // M6: steal / parley still resolve as engine actions even with an empty reader cut.
  if (inFight && intentRead.steps.length === 0) {
    if (looksLikeSteal(raw) || (hostile && looksLikeParley(raw))) {
      const synthetic: IntentStep = {
        action: looksLikeSteal(raw) ? 'take' : 'persuade',
        clause: raw,
        addressee: live.activeEncounter?.name ?? null,
      };
      const one = resolveOneStep(live, synthetic, raw, prior);
      if (one.state) live = one.state;
      return {
        receipts: [one.done ? `done: ${one.tried}` : `not done: ${one.tried}`],
        facts: [one.engineResult],
        engineResult: one.engineResult,
        intentRead,
        stepResults: [one],
        lastAddressee,
        economyUsed: economy,
        state: live,
      };
    }
    const plan = interpretRoundTyped(live, raw);
    const engineResult = plan.facts.join(' ').trim() || plan.receipts.join(' ').trim();
    const slot = plan.freeSpeechOnly ? 'speech' as const : 'action' as const;
    if (!plan.freeSpeechOnly) {
      const spend = trySpendSlot(economy, 'action', bonusOk);
      economy = spend.ok ? spend.used : economy;
    }
    return {
      receipts: plan.receipts,
      facts: plan.facts,
      engineResult,
      intentRead,
      stepResults: [
        {
          tried: raw.slice(0, 80),
          done: true,
          reason: plan.freeSpeechOnly ? 'speech (free)' : 'round action',
          engineResult,
          economySlot: slot,
        },
      ],
      lastAddressee,
      economyUsed: economy,
      state: live,
    };
  }

  // T10Q2fix — SRD Influence / Grappling commit once per target per beat (T10AO one-owner).
  // Compound "slam… grab collar… quote" parses intimidate|take|talk; re-rolling yield then refuse
  // left Must-narrate contradictory and presence flapping under the gate.
  const threatCommitted = new Set<string>();
  for (let i = 0; i < intentRead.steps.length; i++) {
    const step = intentRead.steps[i]!;
    const clause = (step.clause ?? raw).trim() || raw;
    const hostNow = hostileParleyContext(live);
    // Speech is free — classify before spending a mechanical slot.
    if (isSpeechStep(step, clause, hostNow) && !step.unplacedMove) {
      stepResults.push(speechStep(step, presentNames(live, clause), live));
      if (step.addressee) lastAddressee = step.addressee;
      continue;
    }
    const threatWho = personThreatTarget(step, clause, live);
    const threatKey = threatWho ? threatTargetKey(threatWho) : '';
    if (threatKey && threatCommitted.has(threatKey)) {
      // Already sealed yield/refuse for this person — do not re-roll Athletics/Intimidation.
      const tried = describeIntentStep(step) || clause.slice(0, 80);
      stepResults.push({
        tried,
        done: true,
        reason: 'threat already committed',
        engineResult: '',
        economySlot: 'action',
      });
      if (step.addressee) lastAddressee = step.addressee;
      continue;
    }
    const slot = slotOfStep(step);
    // SRD 5.2.1 Combat Your Turn: mechanical slots once per round; speech free.
    if (inFight && slot !== 'speech') {
      const spend = trySpendSlot(economy, slot, bonusOk);
      if (!spend.ok) {
        const tried = describeIntentStep(step) || clause.slice(0, 80);
        stepResults.push({
          tried,
          done: false,
          reason: spend.reason,
          engineResult: spend.reason,
          economySlot: slot,
        });
        if (step.addressee) lastAddressee = step.addressee;
        continue;
      }
      economy = spend.used;
    }
    const result = resolveOneStep(live, step, raw, prior);
    if (result.state) live = result.state;
    const { state: _s, ...row } = result;
    stepResults.push({ ...row, economySlot: row.economySlot ?? slot });
    if (
      threatKey
      && /\bMust narrate:.*(?:yields under the threat|refuses the threat and leaves)\b/i.test(
        row.engineResult ?? '',
      )
    ) {
      threatCommitted.add(threatKey);
    }
    if (step.addressee) lastAddressee = step.addressee;
  }

  if (!stepResults.length) {
    // Claims / system only, or empty actionable: words still said aloud; world does not act.
    const said = `Words said aloud. ${NOTHING}.`;
    const result: StepResolution = {
      tried: NOTHING,
      done: false,
      reason: NOTHING,
      engineResult: said,
      economySlot: 'speech',
    };
    stepResults.push(result);
    return {
      receipts: [`Speech: aloud`, result.engineResult],
      facts: [result.engineResult],
      engineResult: result.engineResult,
      intentRead,
      stepResults,
      lastAddressee,
      economyUsed: economy,
      state: live,
    };
  }

  const receipts = stepResults.map((r) =>
    r.done ? `done: ${r.tried}` : `not done: ${r.tried} (${r.reason})`
  );
  const facts = stepResults.map((r) => r.engineResult);
  // T10AO — compound free text (sling + grip) used to open one NPC reaction slot per clause;
  // convert then painted "said nothing" twice. One reaction owner per beat.
  const joined = facts.join(' ');
  const threatSealed =
    /\b(?:refuses the threat and leaves|yields under the threat|close the distance before a grab)\b/i.test(
      joined,
    );
  // T10RC1 — when any step sealed Influence, strip open slots from every step + the join.
  const engineResult = dedupeNpcReactionSlots(joined);
  const sealedFacts = threatSealed
    ? facts.map((f) =>
        f
          .replace(/\s*Speech event:\s*you address\s+[^.]+?\.\s*NPC reaction slot open for\s+[^.]+?\./gi, '')
          .replace(/\s*NPC reaction slot open for\s+[^.]+?\./gi, '')
          .replace(/\s+/g, ' ')
          .trim(),
      )
    : facts;
  return {
    receipts,
    facts: sealedFacts,
    engineResult,
    intentRead,
    stepResults,
    lastAddressee,
    economyUsed: economy,
    state: live,
  };
}

/**
 * Keep the first Speech-event / reaction-slot pair per addressee; drop later clones.
 * T10RC1 — a committed Influence threat outcome (Must narrate yield/leave) seals the reaction;
 * do not leave an open speech slot for the writer to bargain.
 */
function dedupeNpcReactionSlots(joined: string): string {
  let raw = (joined ?? '').replace(/\s+/g, ' ').trim();
  if (!raw) return raw;
  if (
    /\b(?:refuses the threat and leaves|yields under the threat|close the distance before a grab)\b/i.test(raw)
  ) {
    raw = raw
      .replace(/\s*Speech event:\s*you address\s+[^.]+?\.\s*NPC reaction slot open for\s+[^.]+?\./gi, '')
      .replace(/\s*NPC reaction slot open for\s+[^.]+?\./gi, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  const seen = new Set<string>();
  return raw
    .replace(
      /Speech event:\s*you address\s+([^.]+)\.\s*NPC reaction slot open for\s+\1\./gi,
      (full, who: string) => {
        const key = (who ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
        if (!key) return full;
        if (seen.has(key)) return '';
        seen.add(key);
        return full;
      },
    )
    .replace(/\s+/g, ' ')
    .trim();
}

/** Legacy single-intent peek (chips / other callers). */
export function peekSingleIntent(state: GameState, input: string) {
  return parsePlayerIntent(input, state);
}
