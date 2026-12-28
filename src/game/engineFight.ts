/**
 * 28f — engine-owned outcome for a live fight.
 * Attack: the auto-fight resolver (simulateCombat) settles the whole fight this turn. The engine rolls,
 * applies damage, ends the encounter, pays XP (xpRules) and loot (loot profiles, difficulty applied).
 * Flee / parley: one engine d20 check. Success ends the encounter; failure means the foe forces the
 * fight and the same resolver settles it, except a failed road-meeting Talk outside round combat (D-93a),
 * which leaves the meeting open with Talk spent. The writer only describes the facts.
 * A built tabletop character (SRD sheet) fights round by round instead: tabletop/roundFight plays one round per turn.
 */
import type { ActiveEncounter, GameState } from './types';
import { simulateCombat, type CombatResult, type CombatRound, type EnemyStats } from './combat';
import { commitAutoFightLedger } from './combatAuthority';
import { arrivePendingEncounter, initEncounterTerminal, tickEncounterTerminal } from './encounterTerminalFsm';
import { profileForEncounter } from './lootTableRegistry';
import { gainLootMoney, lootMoneyFound, lootMoneyText } from './rules/coins';
import { stackUnequippedDuplicates } from './inventory';
import { encounterKind, milestoneXp, payCompanionsFightXp, paySummonsFightXp, takesPartyShare } from './xpRules';
import { milestoneAreaOpts } from './placeAuthority';
import { applyCharacterXpGain } from './characterXp';
import { equippedWeaponName } from './ledgerCombat';
import { growWeaponFamiliarity, resolveCheckRecord, weaponCategory } from './checkRules';
import { formatBreakAwayStatus, outcomeFactFromRecord } from './rules/rollView';
import { earlyEnemyAttack, fightHpFromResult } from './recoveryRules';
import { applyPlayPhaseAfterHp } from './playPhase';
import { approachFromInput, approachOpener, approachReceipt, meleeApproach } from './fightApproach';
import { parkedThreatHere, wakeParkedThreat } from './placeThreats';
import { formatLootStatusLine } from './lootTableRegistry';
import { isRoadFoe, meetingMoveBase, refuseRoadTalk, roadFoeForEngine, roadMeetingMove, roadMeetingOver, settleRoadMeeting } from './travelJourney';
import { applyWildsHuntBudget, isChallengeHuntKill, killScale } from './rules/xpPace';
import { HUNT_DEATH_COOLDOWN_TURNS } from './rules/wildlifeConfig';
import { applyWildsKillExtras } from './wildlifeActions';
import { pushCombatStateTx } from './stateTx';
import { lootHeirloomOf } from './heirlooms';
import { hidesPart } from './systemHousing';
import { classifyRoundAction, isDying, resolveDeathSaveTurn, resolveRoundFight, usesRoundCombat } from './tabletop/roundFight';
import { isFightCast } from './tabletop/spellCasting';
import { livingFightFoes, USE_SOMETHING_CHIP } from './tabletop/combatChips';
import { afterFightCompanion, combatCompanion } from './rules/companions';
import {
  firstFightGateActive,
  resolveFirstFightChoice,
} from './rules/firstFightChoice';
import { abilityModOf, realEncounterCr, statBlockForEncounter } from './rules/srdMonsters';
import { deriveTabletopSheet } from './tabletop/characterBuild';
import { turnRng } from './seededRng';
import { parsePlayerIntent } from './intentParser';
import { spineSelfEnding } from './pyoaSpine';
import { commitDeath } from './rules/death';
import { tag } from './timeline';
import { rollParleyCheck, socialSkillFromTone } from './stealParley';
import type { IntentTone } from './intentParser';

const FLEE_RE = /\b(flee|run away|escape|retreat|withdraw|bolt)\b/i;
const PARLEY_RE = /\b(parley|negotiate|talk (?:it|them) down|surrender|truce|bargain)\b/i;
const ATTACK_RE =
  /\b(attack|fight|strike|engage|slash|stab|shoot|punch|lash out|auto[- ]?fight|ambush|sneak attack|loose an arrow|cast (?:a |an )?spell)\b/i;

/**
 * T10AP — open-thread / affordance "Face {foe}" opens the fight with an attack (same as tabletop
 * roundFight). ATTACK_RE alone misses Face; Press the attack already matches via "attack".
 */
function facesLiveFoe(input: string, enc: { name?: string } | null | undefined): boolean {
  const name = (enc?.name ?? '').trim();
  if (!name) return false;
  const act = meetingMoveBase(input).trim();
  if (!act) return false;
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^face\\s+${esc}$`, 'i').test(act);
}

/** T10RC3 — Director "Face the threat" engages a parked/live engine foe (same attack open). */
function facesDirectorThreatChip(input: string): boolean {
  return /^face the threat$/i.test(meetingMoveBase(input).trim());
}

/** A parked threat is confronted by name. The mid-combat label is not required. */
function confrontsParkedFoe(input: string, enc: { name?: string } | null | undefined): boolean {
  const name = (enc?.name ?? '').trim();
  if (!name) return false;
  const act = meetingMoveBase(input).trim();
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^confront\\s+${esc}$`, 'i').test(act);
}

/**
 * Target id on a fight action id: `fight:foe:<targetId>:<verb>`.
 * The middle segment is a round-combat foe id (`f1`) or a foe/encounter name.
 */
export function parseFightActionTargetId(input: string): string | null {
  const s = (input ?? '').trim();
  if (!s.toLowerCase().startsWith('fight:foe:')) return null;
  const rest = s.slice('fight:foe:'.length);
  const lastColon = rest.lastIndexOf(':');
  if (lastColon <= 0) return null;
  const id = rest.slice(0, lastColon).trim();
  return id || null;
}

/**
 * Which living foe an attack input aims at: action-id target, else a named foe in the
 * typed line (living ledger names only), else the first living foe. Null when no round foes are up.
 * Chip clicks stamp the id in `fight:foe:<id>:attack` via combatChips.roundFightEngineAction —
 * this name match is the free-text fallback only.
 */
export function resolveFightTargetId(state: Pick<GameState, 'roundCombat'>, input: string): string | null {
  const foes = livingFightFoes(state);
  if (!foes.length) return null;
  const fromId = parseFightActionTargetId(input);
  if (fromId) {
    const byId = foes.find((f) => f.id === fromId);
    if (byId) return byId.id;
    const key = fromId.toLowerCase();
    const byName = foes.find((f) => f.name.toLowerCase() === key);
    if (byName) return byName.id;
  }
  const low = (input ?? '').toLowerCase();
  const named = [...foes].sort((a, b) => b.name.length - a.name.length);
  for (let i = 0; i < named.length; i++) {
    const n = named[i]!.name.trim().toLowerCase();
    if (n && low.includes(n)) return named[i]!.id;
  }
  return foes[0]!.id;
}

export interface EngineFightResult {
  state: GameState;
  receipts: string[];
  /** The one writer mandate: the engine outcome as facts. */
  facts: string;
  /** 29y — the foe as the fight left it when the player lost (it stays at the place). */
  foeAfter?: ActiveEncounter;
  /** Tabletop rounds: the fight goes on (or the PC lies dying) — no encounter-terminal mandate this turn. */
  noTerminal?: boolean;
}

function nameKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
}

/**
 * Pay the encounter milestone once; mark the same keys sandboxXp uses so it never pays twice.
 * D&D: each party member gets the same share as the player (and pets/summons their own total), hidden.
 */
export function payEncounterXp(
  state: GameState,
  raw: ActiveEncounter,
  label: string
): { state: GameState; receipts: string[] } {
  const keys = [
    `encounter:${raw.encounterId ?? nameKey(raw.name)}:${state.turn}`,
    `encounter:${nameKey(raw.name)}:${state.turn}`,
  ];
  const awardKeys = [...(state.sandboxAwardKeys ?? []), ...keys];
  const partySize = 1 + (state.companions ?? []).filter(takesPartyShare).length;
  const wilds = raw.levelSource === 'table' && (state.engineMode === 'litrpg' || state.engineMode === 'rpg');
  const r = milestoneXp(state.engineMode, encounterKind(raw), {
    level: state.character.level,
    partySize,
    cr: state.engineMode === 'dnd' ? realEncounterCr(raw) : raw.cr,
    count: raw.count,
    strictness: state.gmStrictness,
    foeLevel: raw.level,
    ...milestoneAreaOpts(state),
    ...(wilds ? { levelSource: 'table' as const, elite: raw.elite } : {}),
  });
  // OPEN5/OPEN7 — wilds table kills: gray pays 0 (STATUS says why). OPEN7: no hunt budget / post-cap floor.
  // Death-cooldown (and re-fighting the foe that downed you) also pays 0; typed hunt is never rejected.
  let wildsLedger = state.wildsHuntLedger;
  let wildsNote: string | undefined;
  let amount = r.amount;
  if (wilds) {
    const P = state.character.level;
    const turn = state.turn ?? 0;
    const onDeathCd =
      typeof state.wildsHuntDeathCooldownUntilTurn === 'number'
      && turn < state.wildsHuntDeathCooldownUntilTurn;
    const sameDeathFoe =
      onDeathCd
      && !!state.wildsHuntDeathFoeKey
      && state.wildsHuntDeathFoeKey === nameKey(raw.name);
    if (onDeathCd || sameDeathFoe) {
      amount = 0;
      wildsNote = 'still recovering from the last fight';
    } else {
      const budget = applyWildsHuntBudget(state.engineMode, P, r.amount, {
        challenge: isChallengeHuntKill(P, raw.level, { elite: raw.elite, rare: raw.rare }),
        gray: killScale(P, raw.level) <= 0,
        ledger: state.wildsHuntLedger,
      });
      amount = budget.amount;
      wildsLedger = budget.ledger;
      wildsNote = budget.status;
    }
  }
  if (amount <= 0) {
    const detail = wildsNote ?? r.detail;
    const why = detail && !hidesPart(state.systemHousing, 'experience') ? [`XP: none (${label} — ${detail})`] : [];
    return {
      state: { ...state, sandboxAwardKeys: awardKeys, ...(wildsLedger ? { wildsHuntLedger: wildsLedger } : {}) },
      receipts: why,
    };
  }
  r.amount = amount;
  if (wildsNote) r.detail = wildsNote;
  const leveled = applyCharacterXpGain(state.character, r.amount, state.engineMode, state.systemHousing);
  const dnd = state.engineMode === 'dnd';
  const companions = dnd ? payCompanionsFightXp(state.companions, r.amount) : state.companions;
  const character = dnd ? { ...leveled.character, summons: paySummonsFightXp(leveled.character.summons, r.amount) } : leveled.character;
  const xpLine = hidesPart(state.systemHousing, 'experience') ? [] : [`XP Gained: ${r.amount} (${label}${r.detail ? ` — ${r.detail}` : ''})`];
  return {
    state: { ...state, character, companions, sandboxAwardKeys: awardKeys, ...(wildsLedger ? { wildsHuntLedger: wildsLedger } : {}) },
    receipts: [...xpLine, ...leveled.notes],
  };
}

const FACTS_HEAD = 'ENGINE OUTCOME (facts — narrate exactly this once, add no new rounds, the fight is over):';
const SELF_STOP_HEAD = 'ENGINE OUTCOME (facts — narrate exactly this once and fade; describe no method, wound or tool, and no death):';

/** Tabletop shows this many fight rounds roll by roll; the rest are summed on one line. */
const SHOWN_ROUNDS = 6;

/**
 * T10Q4 — writer-facing auto-resolve log from simulateCombat's roundsLog.
 * Word-only who-hit-whom (no dice / HP figures — STATUS owns those), same contract as combatPresenter.combatFacts.
 * Avoids "Round N —" so engineResultFact does not strip the lines as STATUS chrome.
 */
export function autoResolveFightFacts(result: CombatResult, foe: string): string {
  const name = (foe || 'the foe').trim() || 'the foe';
  const lines: string[] = [];
  for (const r of result.roundsLog) {
    if (r.attacker === 'player') {
      if (r.round === 0) {
        lines.push(r.hit ? `You strike first at ${name} and hit.` : `You strike first at ${name} and miss.`);
      } else {
        lines.push(r.hit ? `You hit ${name}.` : `You miss ${name}.`);
      }
      continue;
    }
    // Ally-soak hits still land on the companion (damage to PC is 0).
    if (r.hit && r.damage <= 0) lines.push(`${name} hits your companion.`);
    else if (r.hit) lines.push(`${name} hits you.`);
    else lines.push(`${name} misses you.`);
  }
  return lines.join(' ');
}

/**
 * Tabletop: every attack roll of the settled fight, die + modifier against the armour class, for STATUS.
 * Chrome only (engineResult keeps "Round" lines out of the writer's facts).
 */
export function tabletopRoundLines(result: CombatResult, foe: string): string[] {
  const math = result.attackMath;
  if (!math) return [];
  const signed = (m: number) => `${m >= 0 ? '+' : '−'} ${Math.abs(m)}`;
  const swing = (r: CombatRound): string => {
    const player = r.attacker === 'player';
    const mod = player ? math.playerMod : math.foeMod;
    const ac = player ? math.foeAc : math.playerAc;
    const verdict = r.roll === 20 && r.hit
      ? `critical hit, ${r.damage} damage`
      : r.hit
        ? `hit, ${r.damage} damage`
        : r.roll === 1
          ? 'miss (natural 1)'
          : 'miss';
    return `${player ? 'you' : foe} d20 ${r.roll} ${signed(mod)} = ${r.roll + mod} vs AC ${ac}: ${verdict}`;
  };
  const byRound = new Map<number, CombatRound[]>();
  for (const r of result.roundsLog) byRound.set(r.round, [...(byRound.get(r.round) ?? []), r]);
  const lines: string[] = [];
  const rounds = [...byRound.keys()].sort((a, b) => a - b);
  for (const n of rounds.slice(0, SHOWN_ROUNDS + (byRound.has(0) ? 1 : 0))) {
    lines.push(`${n === 0 ? 'Opening strike' : `Round ${n}`} — ${byRound.get(n)!.map(swing).join('; ')}`);
  }
  const rest = rounds.filter((n) => n > SHOWN_ROUNDS);
  if (rest.length) {
    const swings = rest.flatMap((n) => byRound.get(n)!);
    const dealt = swings.filter((r) => r.attacker === 'player').reduce((s, r) => s + r.damage, 0);
    const took = swings.filter((r) => r.attacker === 'enemy').reduce((s, r) => s + r.damage, 0);
    lines.push(`Rounds ${rest[0]}–${rest[rest.length - 1]} — you dealt ${dealt}, took ${took}`);
  }
  return lines;
}

function sheetSkillTotal(state: GameState, skill: 'Acrobatics' | 'Persuasion', ability: 'DEX' | 'CHA'): number {
  const row = deriveTabletopSheet(state)?.skills.find((k) => k.skill === skill);
  return row ? row.total : abilityModOf(state.character.attributes?.[ability] ?? 10);
}

function toneFromParleyText(text: string): IntentTone | null {
  const t = (text ?? '').toLowerCase();
  if (/\b(threaten|intimidate|force|bully)\b/.test(t)) return 'threatening';
  if (/\b(lie|bluff|deceive|feign)\b/.test(t)) return 'neutral';
  if (/\b(flatter|compliment|praise)\b/.test(t)) return 'flattering';
  if (/\b(please|friend|calm|peace)\b/.test(t)) return 'friendly';
  if (/\b(rude|insult)\b/.test(t)) return 'rude';
  return 'neutral';
}

/**
 * Tabletop break-away, SRD 5.2.1 as written. Escape: a Dexterity (Acrobatics) contest with the foe's Dexterity
 * check; a tie leaves things as they were.
 * Parley (M6): Charisma (Persuasion / Intimidation / Deception per tone) vs DC max(15, foe INT)
 * with socialLeverage mods and M5 relationship DC shift (−5..+5).
 * VR1-b: one CheckResultRecord; STATUS via formatBreakAwayStatus (record maths + contest foe side).
 */
export function srdBreakAwayCheck(
  state: GameState,
  enc: ActiveEncounter,
  flee: boolean,
  rng: () => number = turnRng(state, flee ? 'flee' : 'parley'),
  actionText = '',
): { ok: boolean; line: string; lines: string[]; record: ReturnType<typeof resolveCheckRecord> } {
  const block = statBlockForEncounter(enc);
  if (flee) {
    const mod = sheetSkillTotal(state, 'Acrobatics', 'DEX');
    const foeMod = abilityModOf(block.scores.DEX);
    // Same roll order as before (PC then foe) so seeded turnRng / bank tapes stay aligned.
    const pcDie = Math.floor(rng() * 20) + 1;
    const foeDie = Math.floor(rng() * 20) + 1;
    // Contest: PC must beat the foe total (tie fails). Record uses total >= dc → dc = foeTotal + 1.
    const foeTotal = foeDie + foeMod;
    const dc = foeTotal + 1;
    const rec = resolveCheckRecord({
      label: 'Flee contest',
      mods: [{ label: 'DEX', value: mod }],
      dc,
      d20s: [pcDie],
    });
    // SRD 5.2.1 Escape: Dexterity (Acrobatics) contest — skill on the CheckSpec so formatPreRollLine names it.
    rec.spec = { kind: 'contest', ability: 'DEX', skill: 'acrobatics', dc, dcShown: false, adv: 'normal' };
    const status = formatBreakAwayStatus('flee', rec, { name: enc.name, die: foeDie, mod: foeMod });
    return {
      ok: rec.outcome === 'success',
      line: status,
      // STATUS = record presentation only (pre-roll cue is live UI; no bare "d20" without a kept die).
      lines: [status, outcomeFactFromRecord(rec)],
      record: rec,
    };
  }
  // M6 — shared rollParleyCheck (tone skill + leverage + M5 DC).
  const tone = toneFromParleyText(actionText);
  const skill = socialSkillFromTone(tone, tone === 'threatening' ? 'intimidate' : 'persuade');
  const rolled = rollParleyCheck(
    state,
    actionText || `Parley with ${enc.name}`,
    {
      action: skill === 'intimidation' ? 'intimidate' : skill === 'deception' ? 'deceive' : 'persuade',
      tone,
      addressee: enc.name,
      clause: actionText || `Parley with ${enc.name}`,
    },
    rng,
  );
  const rec = rolled.record;
  const status = formatBreakAwayStatus('parley', rec);
  return {
    ok: rec.outcome === 'success',
    line: status,
    lines: [status, outcomeFactFromRecord(rec)],
    record: rec,
  };
}

/** Tabletop: a forced fight's failed flee/parley is part of the outcome the story tells. */
function forcedFightOpener(flee: boolean, foe: string): string {
  return flee
    ? `You tried to break away from ${foe} and failed; ${foe} forced the fight. `
    : `You tried to talk ${foe} down and failed; ${foe} forced the fight. `;
}

/** Resolve fight / flee / parley on a live (or pending) encounter. Null when the input is not a fight action. */
export function resolveEngineFight(state: GameState, playerInput: string): EngineFightResult | null {
  const input = (playerInput ?? '').trim();
  if (parsePlayerIntent(input, state).targetsSelf || spineSelfEnding(state, input)) {
    const end = commitDeath(state, 'self', turnRng(state, 'self-stop'));
    return { state: end.state, receipts: end.receipts, facts: `${SELF_STOP_HEAD} ${end.fact}`, noTerminal: true };
  }
  // T10TABFIGHT — Back off / Talk / Fight before the first solo L1 tabletop fight.
  if (firstFightGateActive(state)) {
    const gate = resolveFirstFightChoice(state, input);
    if (gate.handled) {
      return {
        state: gate.state,
        receipts: gate.receipts,
        facts: `ENGINE OUTCOME (facts): ${gate.facts.join(' ')}`,
        noTerminal: true,
      };
    }
    // Unmapped free text: keep the gate; do not start the fight this turn.
    return {
      state,
      receipts: [state.pendingFirstFight?.warning ?? 'Danger is close.'],
      facts: `ENGINE OUTCOME (facts): ${state.pendingFirstFight?.warning ?? 'Danger is close.'} Choose Back off, Talk, or Fight.`,
      noTerminal: true,
    };
  }
  // A fight that already ended cannot keep its rounds. Clear them before this turn reads combat.
  if (!state.activeEncounter && state.roundCombat) state = { ...state, roundCombat: null };
  const roundMode = usesRoundCombat(state);
  // SRD 5.2.1 Death Saving Throws (WotC, CC BY 4.0): whenever you start your turn with 0 Hit
  // Points you make a death saving throw. Tabletop round-combat path only (usesRoundCombat =
  // dnd + character.srd); LitRPG/RPG never set isDying. q77c: do not advance saves outside that path.
  if (roundMode && isDying(state)) return resolveDeathSaveTurn(state, turnRng(state, 'death-save'), input);
  // T10PUSH — "Use something" opens the remaining legal fight actions (same choice-count limit).
  if (
    roundMode
    && state.activeEncounter
    && state.roundCombat
    && input.toLowerCase() === USE_SOMETHING_CHIP.toLowerCase()
  ) {
    return {
      state: { ...state, roundCombat: { ...state.roundCombat, useMenu: true } },
      receipts: ['Fight: choose what to use'],
      facts: 'You consider what else you can do this round.',
      noTerminal: true,
    };
  }
  if (roundMode && state.roundCombat?.useMenu) {
    state = { ...state, roundCombat: { ...state.roundCombat, useMenu: false } };
  }
  // A road meeting's own chip ("Skirt around the camp") takes on that meeting, whatever else waits here.
  const meetingMove = state.activeEncounter ? null : roadMeetingMove(state, input);
  const pending = state.activeEncounter || meetingMove ? null : state.sceneFacts?.pendingEncounter ?? null;
  // 29y — a threat remembered at this place is the same foe, fought through the same path.
  const parked = state.activeEncounter || pending || meetingMove ? null : parkedThreatHere(state);
  // A road meeting the player faces (or flees) is handed to this engine the same turn.
  const road = state.activeEncounter || pending || parked ? null : roadFoeForEngine(state, input);
  const raw =
    state.activeEncounter
    ?? (pending ? arrivePendingEncounter(pending, state.turn) : null)
    ?? (parked ? wakeParkedThreat(parked) : road);
  if (!raw || !input) return null;
  // q74-GATE: failure cost is this roll, never text in the chip label. A failed flee forces the fight; D-93a: a failed
  // road-meeting Talk outside round combat spends Talk and leaves the meeting open (no fight that turn).
  const act = meetingMoveBase(input);
  // Tabletop: once the rounds have begun every input is this round's action; a live foe also takes Dodge / Hide / …
  const inRounds = roundMode && !!state.activeEncounter && state.roundCombat?.encounterName === state.activeEncounter.name;
  const roundMove = roundMode && (!!state.activeEncounter ? classifyRoundAction(input) !== 'other' : isFightCast(state, input));
  const flee = !inRounds && (meetingMove === 'flee' || (!meetingMove && FLEE_RE.test(act)));
  const parley = meetingMove === 'parley' || (!flee && PARLEY_RE.test(act));
  const attack =
    !flee
    && !parley
    && (ATTACK_RE.test(act)
      || facesLiveFoe(input, raw)
      || facesDirectorThreatChip(input)
      || confrontsParkedFoe(input, raw)
      || !!road
      || inRounds
      || roundMove);
  const onRoad = isRoadFoe(state, raw);
  if (!flee && !parley && !attack) return null;
  if (parked && (flee || /\b(talk|ask|speak|conversation)\b/i.test(input))) return null;
  // 28r — gear/skill approach, read before the foe is engaged (a strike from hiding needs an unaware foe).
  const approach = approachFromInput(state, input);

  let working: GameState = state;
  if (pending && state.sceneFacts) {
    working = { ...state, sceneFacts: { ...state.sceneFacts, pendingEncounter: undefined } };
  }
  const enc = initEncounterTerminal(raw, working);
  working = { ...working, activeEncounter: enc };
  const receipts: string[] = [];

  if (flee || parley) {
    let ok: boolean;
    if (state.engineMode === 'dnd') {
      const check = srdBreakAwayCheck(working, enc, flee, turnRng(working, flee ? 'flee' : 'parley'), input);
      ok = check.ok;
      receipts.push(...check.lines);
    } else {
      const attrs = working.character.attributes;
      const score = flee ? attrs?.DEX ?? 12 : attrs?.CHA ?? 10;
      const mod = Math.floor((score - 10) / 2);
      const dc = flee ? 12 : 13;
      const roll = Math.floor(turnRng(working, flee ? 'flee' : 'parley')() * 20) + 1;
      ok = roll + mod >= dc;
      const rec = resolveCheckRecord({
        label: flee ? 'Flee' : 'Parley',
        mods: [{ label: flee ? 'DEX' : 'CHA', value: mod }],
        dc,
        d20s: [roll],
      });
      rec.spec = {
        kind: flee ? 'contest' : 'skill',
        ability: flee ? 'DEX' : 'CHA',
        ...(flee ? {} : { skill: 'persuasion' as const }),
        dc,
        dcShown: false,
        adv: 'normal',
      };
      receipts.push(formatBreakAwayStatus(flee ? 'flee' : 'parley', rec), outcomeFactFromRecord(rec));
    }
    if (ok) {
      const tick = tickEncounterTerminal(working, input, flee ? { fleeSucceeded: true } : { parleySucceeded: true });
      let next = tick.state;
      receipts.push(...tick.receipts);
      if (flee) next = tag(next, 'left', 'creature', { id: `creature:${nameKey(enc.name)}`, name: enc.name }, 'fled');
      if (onRoad) next = settleRoadMeeting(next, flee ? 'escape' : 'parleyResolved');
      if (parley) {
        const paid = payEncounterXp(next, raw, `resolved ${enc.name}`);
        next = paid.state;
        receipts.push(...paid.receipts);
      }
      const what = flee
        ? `You broke away from ${enc.name} and got clear.`
        : `${enc.name} accepted terms and stood down.`;
      return { state: next, receipts, facts: `${FACTS_HEAD} ${what}` };
    }
    // A failed road Talk leaves the meeting open. Turn-by-turn combat does not turn that refusal into a fight.
    if (meetingMove === 'parley') {
      receipts.push(`Parley failed: ${enc.name} would not take terms`);
      return {
        state: refuseRoadTalk(state),
        receipts,
        facts: `ENGINE OUTCOME (facts): You tried to talk ${enc.name} down and failed. No terms were agreed and no blow was struck; the meeting with ${enc.name} still stands in the road.`,
        noTerminal: true,
      };
    }
    if (flee || parley) receipts.push(`Fight: ${enc.name} forces the fight`);
  }

  if (roundMode) {
    const r = resolveRoundFight(state, working, raw, input, {
      pre: flee ? 'flee' : parley ? 'parley' : undefined,
      surprised: flee || parley || state.roundCombat
        ? null
        : approach.id === 'ambush'
          ? 'foes'
          : isRoadFoe(state, enc) && state.journey?.encounter?.surprisesParty
            ? 'pc'
            : null,
    });
    if (r) return { ...r, receipts: [...receipts, ...r.receipts] };
  }

  const enemy: EnemyStats = {
    name: enc.name,
    level: enc.level,
    hp: enc.hp,
    maxHp: enc.maxHp,
    // 28g — early fights: enemy attack capped by player level (recoveryRules).
    attack: earlyEnemyAttack(working, Math.max(1, Math.floor(enc.strength / 2))),
    defense: Math.max(0, Math.floor(enc.constitution / 4)),
    armorClass: enc.armorClass,
    xpReward: enc.xpReward,
    goldReward: enc.goldReward,
    lootProfile: profileForEncounter(enc),
    cr: enc.cr,
    // OPEN5 — a table creature's own level levels its drop (lootTableRegistry.rollLoot, LitRPG / Story RPG).
    ...(enc.levelSource === 'table' ? { creatureLevel: enc.level } : {}),
  };
  // A failed flee/parley means the foe forced the fight: no opening strike from hiding.
  const used = (flee || parley) && approach.id === 'ambush' ? meleeApproach() : approach;
  const side = combatCompanion(working);
  const result = simulateCombat(working, enemy, { approach: used, ...(side ? { ally: side.profile } : {}) });
  const approachLine = approachReceipt(used);
  if (approachLine) receipts.push(approachLine);
  const hpBefore = working.character.hp;
  // Damage taken reduces HP. A defeat that reaches 0 is the lifeline / death rule, not a silent heal.
  const hpAfter = fightHpFromResult(working, result.victory, result.finalPlayerHp, result.damageReceived ?? 0);
  let next = commitAutoFightLedger(working, { victory: result.victory, finalPlayerHp: result.finalPlayerHp });
  next = result.victory
    ? tag(next, 'died', 'creature', { id: `creature:${nameKey(enc.name)}`, name: enc.name }, 'down')
    : tag(next, 'failed', 'combat', { id: `combat:${nameKey(enc.name)}`, name: enc.name }, 'downed');
  next = {
    ...next,
    character: {
      ...next.character,
      hp: hpAfter,
      mp:
        result.finalPlayerMp < (working.character.mp ?? 0) || (working.character.mp ?? 0) <= 0
          ? result.finalPlayerMp
          : Math.max(0, (working.character.mp ?? 0) - 1),
      sp: Math.max(0, (next.character.sp ?? 0) - Math.max(2, (result.rounds || 1) * 2)),
    },
    inventory: stackUnequippedDuplicates([...(next.inventory ?? []), ...result.loot]),
    lootPity: result.lootPity
      ? { byTier: { ...(next.lootPity?.byTier ?? {}), [result.lootPity.tier]: result.lootPity.next } }
      : next.lootPity,
  };
  next = gainLootMoney(next, result.goldGained, result.coinsGained);
  if (result.victory) {
    next = lootHeirloomOf(next, enc.name);
    const names = [...new Set([...(next.arcDirector?.clearedFoeNames ?? []), enc.name])];
    next = {
      ...next,
      arcDirector: {
        ...(next.arcDirector ?? {}),
        clearedFoeNames: names,
        lastEncounterClearedTurn: next.turn ?? working.turn,
      },
    };
  }
  next = growWeaponFamiliarity(
    next,
    used.id === 'ranged' ? weaponCategory(used.source) : weaponCategory(equippedWeaponName(next))
  );
  // The Fight line is the writer's engine result; health figures go on their own STATUS line.
  const rounds = `${result.rounds} round${result.rounds === 1 ? '' : 's'}`;
  const down = (enc.count ?? 1) > 1 ? 'are down' : 'is down';
  const tabletop = state.engineMode === 'dnd';
  receipts.push(
    `Fight: ${result.victory ? 'VICTORY' : 'DEFEAT'} vs ${enc.name} in ${rounds}${result.victory ? `. The fight is over: ${enc.name} ${down} and cannot fight on.` : '. The fight is over: you lost it.'}`,
    ...(tabletop ? tabletopRoundLines(result, enc.name) : []),
    `HP: ${hpBefore} → ${hpAfter} (dealt ${result.damageDealt}, took ${result.damageReceived})`,
    ...(side && result.ally
      ? [`Companion: ${result.ally.name} fought beside you (dealt ${result.ally.damageDealt}, took ${result.ally.damageTaken}).`]
      : []),
    `Encounter cleared: ${enc.name} (${result.victory ? 'victory' : 'defeat'})`
  );
  if (!result.victory && (next.character.hp ?? 0) <= 0) {
    const phased = applyPlayPhaseAfterHp(next, 0, next.turn ?? working.turn ?? 0);
    next = { ...phased, lifelineReceipts: undefined };
    for (const line of phased.lifelineReceipts ?? []) receipts.push(line);
  }
  if (side && result.ally) next = afterFightCompanion(next, side.companion.id, result.ally.hpAfter);
  next = pushCombatStateTx(
    next,
    `Fight vs ${enc.name}: ${result.victory ? 'victory' : 'defeat'} in ${rounds} (dealt ${result.damageDealt}, took ${result.damageReceived})`,
    enc.name,
    'Engine fight'
  );
  if (onRoad) next = settleRoadMeeting(next, result.victory ? 'victory' : 'defeat');
  // OPEN5 — "Hunt the animal" on a road wildlife meeting: the hunt settles that meeting like any road fight.
  else if (enc.levelSource === 'table' && state.journey?.encounter?.kind === 'wildlife' && !roadMeetingOver(state.journey.encounter)) {
    next = settleRoadMeeting(next, result.victory ? 'victory' : 'defeat');
  }
  // OPEN7 — death-farm lock: after a defeat, Hunt pays 0 and is not pushed for N outdoor turns.
  if (!result.victory) {
    const until = (next.turn ?? state.turn ?? 0) + HUNT_DEATH_COOLDOWN_TURNS;
    next = {
      ...next,
      wildsHuntDeathCooldownUntilTurn: until,
      wildsHuntDeathFoeKey: nameKey(enc.name),
    };
  }
  let found = '';
  if (result.victory) {
    const paid = payEncounterXp(next, raw, `defeated ${enc.name}`);
    next = paid.state;
    receipts.push(...paid.receipts);
    // OPEN5 — stock unit + hide drop (never XP-gated: gray / budget-capped kills still drop).
    const wilds = applyWildsKillExtras(next, raw);
    next = wilds.state;
    receipts.push(...wilds.receipts);
    const money = lootMoneyText(result.goldGained, result.coinsGained);
    if (money) receipts.push(`Gold Gained: ${money}`);
    if (result.loot.length) {
      // T10LOOT — player STATUS shows rarity+name (x2 collapse); fightLootClause stays writer/checker-only.
      const lootLine = formatLootStatusLine(result.loot);
      if (lootLine) receipts.push(lootLine);
    }
    receipts.push(...(result.lootLines ?? []));
    const bits = [
      ...result.loot.map((l) => l.name),
      ...(money ? [lootMoneyFound(result.goldGained, result.coinsGained)!] : []),
    ];
    if (bits.length) found = ` On the body: ${bits.join(', ')}.`;
  }
  const opener =
    (tabletop && (flee || parley) ? forcedFightOpener(flee, enc.name) : '')
    + (used.id === 'melee' ? '' : `${approachOpener(used, enc.name)} `);
  const beside = side ? ` ${side.companion.name} fought at your side.` : '';
  // T10Q4 — page narrates the engine's round-by-round log, not a one-line "fought for N rounds" summary.
  const swings = autoResolveFightFacts(result, enc.name);
  const lasted = `The exchange lasted ${result.rounds} round${result.rounds === 1 ? '' : 's'}.`;
  const body = swings || lasted;
  const what = opener + (result.victory
    ? `${body}${beside} ${enc.name} went down and stayed down.${found}`
    : `${body}${beside} You went down; ${enc.name} left you there, hurt but alive.`);
  const foeAfter = result.victory
    ? undefined
    : { ...enc, hp: Math.max(1, Math.min(enc.maxHp || enc.hp, result.finalEnemyHp)), phase: 'engaged' as const };
  return { state: next, receipts, facts: `${FACTS_HEAD} ${what}`, foeAfter };
}
