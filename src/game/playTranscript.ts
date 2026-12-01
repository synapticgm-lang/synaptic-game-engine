import type { GameState, LogEntry } from './types';
import {
  inventsPresenceOnEmptyScene,
  normalizeStoryCorpus,
  engineChips,
  assembleEnginePads,
  sanitizeChoiceLabel,
  stampOfferedChipChecks, boundEngineChip } from './choicePipeline';
import { recordReplayHash } from './replayHash';
import {
  affordancesCoverGenerics,
  applyOptionCooldown,
  collectSceneAffordances,
  FREE_INPUT_DO,
  FREE_INPUT_SAY,
  isFreeInputChip,
  wayOutMovesPlayer,
  type AffordanceSlotKind,
  type OptionCooldownChip,
} from './sceneAffordances';
import { fourSlotEngineLabels, shouldSkipFourSlot } from './fourSlotPads';
import { finalSceneOptions, sceneOptionCount } from './finalOptions';
import { failedOpeningPads, isStorytellerRetryPage } from './openingWriterNotes';
import {
  coverContinuePads,
  healAnsweredCovers,
  isCombatFamilyPad,
  isNameCoverChip,
  isOpeningCoverTurn,
  isOpeningEstablishmentPending,
  isOpeningHallTalkTurn,
  openingQuestionChips,
  pinOpenRiteChips,
  playerEngagesOpeningCover,
  shouldStarveCombatPadsOnCover,
} from './openingEstablishment';
import { filterInventedContextChoices } from './choiceWarden';
import { originPad } from './rules/rpgOrigin';
import { creationChips, tabletopCreationPending } from './tabletop/creationFlow';
import { isLookAroundAction } from './sandboxXp';
import { buildGeminiCriticPrompt } from './geminiCriticPrompt';
import { BUILD_STAMP } from './runManifest';
import { displayAdventurerName } from './pcNameAuthority';
import { canonicalizeIntent, detectSemanticLoop } from './semanticLoopDetector';
import { beatFingerprint, beatSimilarity } from './beatFingerprint';
import { compileChoices } from './choiceCompiler';
import { creditFillerOffers } from './choiceRanking';
import { ensureWildsReady } from './wilds';
import { isJourneyOnwardLine, isJourneyUnderway, journeyPads } from './travelJourney';
import { firstFightChoiceSet } from './rules/firstFightChoice';
import { liveChips } from './chipLegality';
import { roundCombatChips } from './tabletop/combatChips';
import { updateCooldowns } from './optionDiversityContract';
import { isBannedFallbackStub } from './sealedManifest';

const FALLBACK_CHOICE = '🎲 Let Fate Decide';

function lastGmStoryProse(state: GameState): string {
  const log = state.log ?? [];
  for (let i = log.length - 1; i >= 0; i--) {
    const entry = log[i];
    const content = typeof entry?.content === 'string' ? entry.content : '';
    if (entry?.role === 'gm' && content) {
      return normalizeStoryCorpus(content);
    }
  }
  return '';
}

/** Last committed GM pad — ActionBar must not ignore these when `state.choices` is empty. */
function lastGmOfferedChoices(state: GameState): string[] {
  for (let i = (state.log ?? []).length - 1; i >= 0; i--) {
    const entry = state.log[i];
    if (entry?.role !== 'gm') continue;
    const offered = entry.offeredChoices;
    if (!Array.isArray(offered) || offered.length === 0) continue;
    return offered.map((c) => String(c ?? '').trim()).filter(Boolean);
  }
  return [];
}

/**
 * Labels the ActionBar will show for this state — post-pipeline pad after
 * sanitize / alone-presence / invented-context filter / pad-to-count.
 * Opening covers use establishment chips when present; otherwise last GM
 * `offeredChoices` (fastSetupChips off used to return [] and hide ActionBar).
 */
function lastPlayerActionFromLog(state: GameState): string {
  const log = state.log ?? [];
  for (let i = log.length - 1; i >= 0; i--) {
    const entry = log[i];
    const content = typeof entry?.content === 'string' ? entry.content : '';
    if (entry?.role === 'player' && content) return content;
  }
  return '';
}

/** The pad stored at commit for this turn, verbatim; null when this turn has none (opening, old save). */
function storedTurnPad(state: GameState): string[] | null {
  const pad = state.offeredPad;
  if (!pad || pad.turn !== (state.turn ?? 0) || !Array.isArray(pad.choices) || !pad.choices.length) return null;
  return [...pad.choices];
}

export function resolveOfferedChoices(state: GameState): string[] {
  if (state.playPhase === 'ended') return [];
  // q73-DYING: a stored travel pad must not outlive the drop to 0 HP.
  const ds = state.deathSaves;
  if (state.engineMode === 'dnd' && ds && !ds.dead && !ds.stable) {
    return roundCombatChips(state) ?? ['Fight for breath'];
  }
  // T10TABFIGHT + TRAINLOOP2 — triad owns the pad; mid-journey movers stay beside it.
  const firstFight = firstFightChoiceSet(state);
  if (firstFight.active && firstFight.options.length) {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const raw of firstFight.options) {
      const low = raw.trim().toLowerCase();
      if (!low || seen.has(low)) continue;
      seen.add(low);
      out.push(raw);
    }
    if (isJourneyUnderway(state) && !state.activeEncounter) {
      for (const raw of journeyPads(state)) {
        const low = raw.trim().toLowerCase();
        if (!low || seen.has(low)) continue;
        seen.add(low);
        out.push(raw);
      }
    }
    return out;
  }
  // Writer-miss page owns the bar — exactly Try again, never scene/origin mix (H1 / #82 live fault).
  if (isStorytellerRetryPage(state)) return [...failedOpeningPads];
  // T10W — origin setup owns the pad until recorded (session-zero; no scene mix).
  const origin = originPad(state);
  if (origin?.length) return origin;
  // Tabletop inn-book creation is session-zero (same as origin): creation chips only, no scene refill.
  if (tabletopCreationPending(state)) return creationChips(state);
  // Setup (class / stats / reward box) stays on the System row in ActionBar — never merge into the scene pad.
  const chips = storedTurnPad(state) ?? compileOfferedChoices(state);
  return finalSceneOptions(state, chips);
}

function compileOfferedChoices(rawState: GameState): string[] {
  // An old save may still queue a question it already answered; never offer its chips.
  const state = healAnsweredCovers(rawState);
  const roundChips = roundCombatChips(state);
  // TRAINLOOP3: empty [] is truthy; spent-economy used to short-circuit to an empty fight pad.
  if (roundChips?.length) return roundChips;
  const lastPlayer = lastPlayerActionFromLog(state);
  const coverBeat = isOpeningHallTalkTurn(state, lastPlayer);
  const autoNamedOpeningPad =
    !lastPlayer
    && !!state.openingEstablishment?.sceneWritten
    && (state.turn ?? 0) <= 2
    && !state.activeEncounter
    && !isOpeningEstablishmentPending(state)
    && !isOpeningCoverTurn(state);
  // A look-around on a hall-talk beat after the covers is ordinary play: it gets the normal list, never an empty one.
  const skipCoverChips =
    (coverBeat || autoNamedOpeningPad) && isLookAroundAction(lastPlayer) && !playerEngagesOpeningCover(lastPlayer);
  if (skipCoverChips && (isOpeningEstablishmentPending(state) || isOpeningCoverTurn(state))) return [];
  if ((coverBeat || autoNamedOpeningPad) && !skipCoverChips && !isJourneyUnderway(state)) {
    const coverProse = lastGmStoryProse(state);
    const pads = coverContinuePads(state, { pinRite: false }).filter((c) => !isCombatFamilyPad(c));
    // A pending question's answer chips answer the question; they are not scene actions to legality-check.
    const questionChips = openingQuestionChips(state);
    if (questionChips) {
      const answers = new Set(questionChips);
      if (pads.length && pads.every((c) => answers.has(c))) return pads;
    }
    const live = new Set(liveChips(state, pads, coverProse));
    // Pin the open rite's chips after the legality filter, so a dropped scene pad never shrinks the pad.
    return pinOpenRiteChips(state, pads.filter((c) => isNameCoverChip(c) || live.has(c))).slice(0, 6);
  }
  const starveCoverCombat = shouldStarveCombatPadsOnCover(state);
  const storyProse = lastGmStoryProse(state);
  const fromState = (state.choices ?? [])
    .map((c) => sanitizeChoiceLabel(c))
    .filter((c) => c && c !== FALLBACK_CHOICE);
  const source = fromState.length ? fromState : lastGmOfferedChoices(state).map((c) => sanitizeChoiceLabel(c));
  const gmChoices = source.filter((c) => c && c !== FALLBACK_CHOICE)
    .filter((c) => !inventsPresenceOnEmptyScene(c, state, storyProse))
    .filter((c) => !starveCoverCombat || !isCombatFamilyPad(c));

  const contextFiltered = filterInventedContextChoices(gmChoices, state);
  const kept = new Set(contextFiltered.map((c) => c.trim().toLowerCase()));
  const removed = new Set(gmChoices.map((c) => c.trim().toLowerCase()).filter((c) => !kept.has(c)));
  const final = (chips: string[]) => liveChips(state, chips, storyProse).filter((c) => !removed.has(c.trim().toLowerCase()));
  const compiled = compileChoices(
    state,
    contextFiltered,
    undefined,
    lastPlayerActionFromLog(state) || state.sceneFacts?.lastPlayerIntent?.text
  );
  const deduped = Array.from(new Set(compiled.choices.map((c) => c.trim()).filter(Boolean)))
    .filter((c) => !starveCoverCombat || !isCombatFamilyPad(c));
  const legal = final(deduped);
  // OPT-1 item 4: when affordances cover, do not first-come slice(0,4) — assembleEnginePads merges by kind.
  if (affordancesCoverGenerics(state)) {
    const paddedAff = final(
      assembleEnginePads(legal, state, storyProse).filter((c) => !starveCoverCombat || !isCombatFamilyPad(c))
    );
    if (paddedAff.length) return paddedAff;
  }
  const padded = final(
    assembleEnginePads(legal, state, storyProse).filter((c) => !starveCoverCombat || !isCombatFamilyPad(c))
  );
  if (padded.length) return padded;
  return final(['Look around', 'Wait and listen']);
}

/** Attach post-pipeline labels the player will see after this GM beat. */
export function withOfferedChoices(entry: LogEntry, stateForPad: GameState): LogEntry {
  const offered = resolveOfferedChoices(stateForPad);
  if (!offered.length) return entry;
  return { ...entry, offeredChoices: offered };
}

/** Commit the offered pad for this turn. q45b-SLOT: slot fill is the last step (replaces way-out truncation). */
export function commitOfferedPad(state: GameState, gmEntryId?: string, storyProse = ''): GameState {
  const offered = state.playPhase === 'ended' ? [] : resolveOfferedChoices({ ...state, offeredPad: null });
  if (!offered.length) return { ...state, offeredPad: null };
  const engines = engineChips(state, storyProse);
  const aff = collectSceneAffordances(state);
  const pad: OptionCooldownChip[] = [];
  for (let i = 0; i < offered.length; i++) {
    const label = offered[i]!;
    if (isFreeInputChip(label)) {
      const say = label.trim() === FREE_INPUT_SAY;
      pad.push({
        label,
        actionId: say ? 'free-input:say' : 'free-input:do',
        kind: 'free-input',
        rank: offered.length - i,
      });
      continue;
    }
    const low = label.trim().toLowerCase();
    let actionId = '';
    let kind = '';
    let slotKind: AffordanceSlotKind | undefined;
    let slotCategory: import('./sceneAffordances').SlotCategory | undefined;
    let entityId: string | undefined;
    let required = false;
    let rank = offered.length - i;
    for (let e = 0; e < engines.length; e++) {
      const chip = engines[e]!;
      if (chip.label.trim().toLowerCase() !== low) continue;
      actionId = chip.action;
      kind = chip.kind;
      slotCategory = chip.slotCategory;
      entityId = chip.entityId;
      break;
    }
    // Brief 12 — writer wording that shares an engine action id keeps that id (not label:…).
    if (!actionId) {
      const bound = boundEngineChip(label, state, storyProse);
      if (bound?.action) {
        actionId = bound.action;
        kind = bound.kind || kind;
        if (bound.slotCategory) slotCategory = bound.slotCategory;
        if (bound.entityId) entityId = bound.entityId;
      }
    }
    for (let a = 0; a < aff.length; a++) {
      const row = aff[a]!;
      if (row.label.trim().toLowerCase() !== low && row.actionId !== actionId) continue;
      slotKind = row.slotKind;
      if (row.slotCategory) slotCategory = row.slotCategory;
      if (row.entityId) entityId = row.entityId;
      required = row.required;
      rank = row.salience;
      if (!actionId) {
        actionId = row.actionId;
        kind = 'affordance';
      }
      break;
    }
    // Brief 63 — never stamp label: onto a shown scene pad (unknown-verb live FAIL).
    // Journey onward labels keep the existing label: verb union; unbound scene labels drop.
    if (!actionId) {
      if (/^(?:walk on|travel on|press on)$/i.test(low)) {
        actionId = 'label:' + low;
        kind = kind || 'compiled';
      } else {
        continue;
      }
    }
    pad.push({ label, actionId, kind: kind || 'compiled', slotKind, slotCategory, entityId, required, rank });
  }
  const cooled = applyOptionCooldown(state, pad);
  if (!cooled.length) return { ...state, offeredPad: null };
  // FOURSLOT — reshape cooled candidates into exactly four engine slots (+ free-input).
  // FOURSLOT2 — always reshape through the four-slot owner (including short pads).
  // Preserve affordance actionIds when the label survives; assign label: ids for new fallbacks.
  let cooledFinal = cooled;
  if (!shouldSkipFourSlot(state)) {
    const cooledLabels = cooled.map((row) => row.label);
    // Pin rite accept/refuse into candidates first; finalSceneOptions is the last count owner.
    const four = finalSceneOptions(state, pinOpenRiteChips(state, cooledLabels));
    const byLow = new Map(cooled.map((row) => [row.label.trim().toLowerCase(), row]));
    const reshaped: typeof cooled = [];
    const seen = new Set<string>();
    for (const label of four) {
      const k = label.trim().toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      const prev = byLow.get(k);
      if (prev) {
        reshaped.push(prev);
        continue;
      }
      if (isFreeInputChip(label)) {
        reshaped.push({
          label,
          actionId: label.trim() === FREE_INPUT_SAY ? 'free-input:say' : 'free-input:do',
          kind: 'free-input',
          rank: reshaped.length,
        });
        continue;
      }
      // Brief 63 — new fill labels bind the affordance source; no label: for Look/Wait/Search.
      let affHit = aff.find((row) => row.label.trim().toLowerCase() === k);
      if (!affHit && /^look around\b/i.test(k)) {
        affHit = aff.find((row) => row.actionId === 'INTENT_LOOK_AROUND');
      }
      if (!affHit && /^wait\b/i.test(k)) {
        affHit = aff.find((row) => row.actionId === 'INTENT_WAIT');
      }
      if (affHit) {
        reshaped.push({
          label,
          actionId: affHit.actionId,
          kind: 'affordance',
          slotKind: affHit.slotKind,
          slotCategory: affHit.slotCategory,
          entityId: affHit.entityId,
          required: affHit.required,
          rank: reshaped.length,
        });
        continue;
      }
      const travelMove =
        wayOutMovesPlayer(state, label)
        || isJourneyOnwardLine(label)
        || /^(?:travel|leave|turn back)\b/i.test(label);
      if (travelMove || /^(?:walk on|travel on|press on)$/i.test(k)) {
        reshaped.push({
          label,
          actionId: 'label:' + k,
          kind: 'compiled',
          rank: reshaped.length,
          ...(travelMove ? { slotCategory: 'move' as const } : {}),
        });
      }
      // else drop — unbound scene label must not reach the shown pad
    }
    if (fourSlotEngineLabels(reshaped.map((row) => row.label)).length >= sceneOptionCount(state.engineMode) || reshaped.length) {
      cooledFinal = reshaped;
    }
  }
  const labels: string[] = [];
  const chips: NonNullable<NonNullable<GameState['offeredPad']>['chips']> = [];
  for (let i = 0; i < cooledFinal.length; i++) {
    const row = cooledFinal[i]!;
    const rec: (typeof chips)[number] = { label: row.label, actionId: row.actionId, kind: row.kind };
    if (row.slotCategory) rec.slotCategory = row.slotCategory;
    if (row.cooldownReturn === true) rec.cooldownReturn = true;
    chips.push(rec);
    labels.push(row.label);
  }
  const cooldowns = updateCooldowns(labels, state.turn ?? 0, new Map(Object.entries(state.qualityGovernance?.optionCooldowns ?? {})));
  const log = [...(state.log ?? [])];
  const byId = gmEntryId ? log.findIndex((e) => e?.role === 'gm' && e.id === gmEntryId) : -1;
  let at = byId;
  for (let i = log.length - 1; at < 0 && i >= 0; i--) if (log[i]?.role === 'gm') at = i;
  if (at >= 0) log[at] = { ...log[at]!, offeredChoices: labels, offeredChips: chips };
  return {
    ...state,
    log,
    choices: labels,
    offeredPad: { turn: state.turn ?? 0, choices: labels, chips },
    qualityGovernance: { ...(state.qualityGovernance ?? {}), optionCooldowns: Object.fromEntries(cooldowns) },
  };
}
/** q43-OCD — pad, stamp recentOfferedActions, rebind stored pad, then replay hash. */
export function commitOfferedTurn(state: GameState, gmEntryId?: string, storyProse = ''): GameState {
  // XP-D1 OPEN6 — persist wilds/region stock before pads are compiled into the offered record / snapshot.
  const seeded = ensureWildsReady(state);
  const stamped = stampOfferedChipChecks(commitOfferedPad(seeded, gmEntryId, storyProse), storyProse);
  // efeb40bd: rebind after the stamp so a cooled label is not still on the stored pad.
  const rebound = recordReplayHash(commitOfferedPad({ ...stamped, offeredPad: null }, gmEntryId, storyProse));
  // XP-D1 OPEN4 — credit filler offers once per committed pad (offer cap ≤2 / meaningful scene).
  return creditFillerOffers(rebound, rebound.choices ?? rebound.offeredPad?.choices ?? []);
}

function slugFilenamePart(raw: string): string {
  const s = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return s || 'session';
}

export function playTranscriptFilename(state: GameState): string {
  const idOrName = state.saveId?.trim() || state.storyName?.trim() || '';
  if (idOrName) return `synaptic-transcript-${slugFilenamePart(idOrName)}.md`;
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `synaptic-transcript-${y}-${m}-${day}.md`;
}

/**
 * Chronological readable transcript: GM → Options offered → player.
 * Missing `offeredChoices` on old saves omits that section (no crash).
 */
function playMetaLines(state: GameState): string[] {
  const quests = (state.quests ?? [])
    .filter((q) => q.revealed || q.status === 'active' || q.status === 'completed')
    .slice(0, 8)
    .map((q) => `${q.name} [${q.status}]`);
  return [
    `- Save: ${state.saveId || '(none)'}`,
    `- Engine: ${state.engineMode || 'unknown'}`,
    `- Bible: ${state.campaignBibleId || '(none)'}`,
    `- Stamp: ${state.runManifest?.buildStamp || BUILD_STAMP}`,
    `- Turn: ${state.turn ?? 0}`,
    `- Location: ${state.currentLocation || '(unknown)'}`,
    `- Character: ${displayAdventurerName(state.character?.name)} · Level ${state.character?.level ?? '?'} · XP ${state.character?.xp ?? 0}/${state.character?.xpToNext ?? '?'}`,
    `- Quests: ${quests.length ? quests.join('; ') : '(none revealed)'}`,
    ...(state.arcDirector?.t12HookReceipt
      ? [
          `- T12 hook: ${state.arcDirector.t12HookReceipt.fired ? 'FIRED' : 'MISSED'} (${state.arcDirector.t12HookReceipt.reason}${state.arcDirector.t12HookReceipt.forced ? ', forced' : ''}) @T${state.arcDirector.t12HookReceipt.turn}`,
        ]
      : []),
    `- Exported: ${new Date().toISOString()}`,
  ];
}

export function buildPlayTranscript(state: GameState): string {
  const title = state.storyName?.trim() || state.character?.name?.trim() || 'Play transcript';
  const lines: string[] = [
    `# ${title}`,
    '',
    ...playMetaLines(state),
    '',
    '---',
    '',
  ];

  for (const entry of state.log ?? []) {
    if (!entry || typeof entry !== 'object') continue;
    const role = entry.role;
    const content = (typeof entry.content === 'string' ? entry.content : '').trim();
    if (role === 'gm') {
      lines.push(`## Turn ${entry.turn ?? '?'} — GM`);
      lines.push('');
      lines.push(content || '_(empty)_');
      lines.push('');
      const offered = entry.offeredChoices;
      if (Array.isArray(offered) && offered.length > 0) {
        lines.push('### Options offered');
        lines.push('');
        for (const choice of offered) {
          const label = String(choice ?? '').trim();
          if (label) lines.push(`- ${label}`);
        }
        lines.push('');
      }
      const craftIds = entry.craftApplied;
      if (Array.isArray(craftIds) && craftIds.length > 0) {
        lines.push(`**Craft:** ${craftIds.filter(Boolean).join(', ')}`);
        lines.push('');
      }
      const sys = entry.systemLog;
      if (Array.isArray(sys) && sys.length > 0) {
        const useful = sys.map((s) => String(s ?? '').trim()).filter(Boolean).slice(0, 12);
        if (useful.length) {
          lines.push('### System');
          lines.push('');
          for (const s of useful) lines.push(`- ${s}`);
          lines.push('');
        }
      }
    } else if (role === 'player') {
      lines.push(`### Player`);
      lines.push('');
      lines.push(content || '_(empty)_');
      lines.push('');
    } else if (role === 'system' && content) {
      lines.push(`### System note`);
      lines.push('');
      lines.push(content);
      lines.push('');
    }
  }

  return lines.join('\n').trimEnd() + '\n';
}

/**
 * Clean story export for external LLM review (Gemini etc.).
 * Keeps GM prose + player + options + reasoned STATUS/XP lines (no full Warden dumps).
 */
export function buildStoryReviewExport(
  state: GameState,
  meta?: {
    personalityId?: string;
    aiAgentMode?: string;
    seed?: number;
    reviewPrompt?: string;
    codeBaseline?: string;
    errorNote?: string;
  }
): string {
  const title = state.storyName?.trim() || state.character?.name?.trim() || 'Story review';
  const personalityId =
    meta?.personalityId ?? state.systemPersonality ?? state.gmPersonality ?? undefined;
  const lines: string[] = [
    `# Story quality review pack — ${title}`,
    '',
    '## Meta',
    '',
    `- Bible / story: ${title}`,
    `- Game mode: ${
      state.engineMode === 'dnd'
        ? 'Tabletop Fantasy (dnd)'
        : state.engineMode === 'rpg'
          ? 'Story RPG (rpg)'
          : state.engineMode === 'pyoa'
            ? 'Pick Your Own Adventure (pyoa)'
            : `LitRPG (${state.engineMode || 'litrpg'})`
    }`,
    `- Engine: ${state.engineMode || 'unknown'}`,
    `- Personality: ${personalityId ?? '(default)'}`,
    `- AI agent mode: ${meta?.aiAgentMode ?? 'n/a'}`,
    `- Seed: ${meta?.seed ?? '(n/a)'}`,
    `- Turns completed: ${state.turn ?? 0}`,
    `- Character: ${displayAdventurerName(state.character?.name)} · Level ${state.character?.level ?? '?'} · XP ${state.character?.xp ?? 0}/${state.character?.xpToNext ?? '?'}`,
    `- Code baseline: ${meta?.codeBaseline ?? 'unknown — treat findings as baseline-agnostic'}`,
    `- Exported: ${new Date().toISOString()}`,
    '',
    '## Critic prompt (follow this — then read the transcript)',
    '',
    meta?.reviewPrompt?.trim()
      || buildGeminiCriticPrompt({
        bibleTitle: title,
        personalityId,
        aiAgentMode: meta?.aiAgentMode,
        seed: meta?.seed,
        turns: state.turn ?? 0,
        level: state.character?.level ?? '?',
        xpLine: `${state.character?.xp ?? 0}/${state.character?.xpToNext ?? '?'}`,
        engineMode: state.engineMode,
        codeBaseline: meta?.codeBaseline,
        errorNote: meta?.errorNote,
      }),
    '',
    '---',
    '',
    '## Transcript',
    '',
    '_Each turn below: Narration → **Options:** (exact choices offered that beat) → **Player:** (what was picked) → optional **STATUS / System.**_',
    '',
  ];

  for (const entry of state.log ?? []) {
    if (!entry || typeof entry !== 'object') continue;
    const role = entry.role;
    const content = (typeof entry.content === 'string' ? entry.content : '').trim();
    if (role === 'gm') {
      const isMud = entry.presentation === 'mud-receipt';
      lines.push(`### Turn ${entry.turn ?? '?'} — ${isMud ? 'Receipt / Flavor' : 'Narration'}`);
      lines.push('');
      if (isMud) {
        const sys = entry.systemLog;
        if (Array.isArray(sys) && sys.length > 0) {
          lines.push('**RECEIPT:**');
          for (const s of sys.map((x) => String(x ?? '').trim()).filter(Boolean).slice(0, 16)) {
            lines.push(`- \`${s}\``);
          }
          lines.push('');
        }
        const quote = String(entry.flavorQuote ?? content ?? '').trim();
        if (quote) {
          lines.push('**Flavor:**');
          lines.push('');
          lines.push(`_${quote}_`);
          lines.push('');
        } else {
          lines.push('_(receipt only — no flavor quote)_');
          lines.push('');
        }
      } else {
        lines.push(content || '_(empty)_');
        lines.push('');
      }
      const offered = entry.offeredChoices;
      if (Array.isArray(offered) && offered.length > 0) {
        lines.push('**Options:**');
        for (const choice of offered) {
          const label = String(choice ?? '').trim();
          if (label) lines.push(`- ${label}`);
        }
        lines.push('');
      }
      const craftDump = entry.craftApplied;
      if (Array.isArray(craftDump) && craftDump.length > 0) {
        lines.push(`**Craft:** ${craftDump.filter(Boolean).join(', ')}`);
        lines.push('');
      }
      if (!isMud) {
        const sys = entry.systemLog;
        if (Array.isArray(sys) && sys.length > 0) {
          const useful = sys
            .map((s) => String(s ?? '').trim())
            .filter(Boolean)
            .filter((s) =>
              /XP Gained|Level|STATUS|Quest|item|loot|HP|MP|faction|discover|combat|HERE:|ACT:|OUTCOME:|CLEAR:|BOUNTY:/i.test(s)
              && !/^Warden:/i.test(s)
            )
            .slice(0, 16);
          if (useful.length) {
            lines.push('**STATUS / System:**');
            for (const s of useful) lines.push(`- ${s}`);
            lines.push('');
          }
        }
      }
    } else if (role === 'player') {
      lines.push(`**Player:** ${content || '_(empty)_'}`);
      lines.push('');
    }
  }

  return lines.join('\n').trimEnd() + '\n';
}

/**
 * Batch D — Gemini story-lens paste: Narration bodies only.
 * Collapses consecutive engine recovery / banned stubs to `[engine fallback ×N]`.
 * Game-lens pastes should keep the full Options/STATUS transcript.
 */
export function buildNarrationOnlyStoryExport(
  state: GameState,
  meta?: {
    personalityId?: string;
    aiAgentMode?: string;
    seed?: number;
    codeBaseline?: string;
    errorNote?: string;
  }
): string {
  const title = state.storyName?.trim() || state.character?.name?.trim() || 'Story review';
  const personalityId =
    meta?.personalityId ?? state.systemPersonality ?? state.gmPersonality ?? undefined;
  const header = [
    `# Story quality review pack (Narration-only) — ${title}`,
    '',
    '## Meta',
    '',
    `- Bible / story: ${title}`,
    `- Engine: ${state.engineMode || 'unknown'}`,
    `- Personality: ${personalityId ?? '(default)'}`,
    `- Turns completed: ${state.turn ?? 0}`,
    `- Code baseline: ${meta?.codeBaseline ?? BUILD_STAMP}`,
    `- Format: Narration-only (Options / STATUS / Craft omitted). Ignore engine chrome.`,
    meta?.errorNote ? `- Errors: ${meta.errorNote}` : '',
    `- Exported: ${new Date().toISOString()}`,
    '',
    '---',
    '',
    '## Transcript (Narration-only)',
    '',
  ].filter((l) => l !== '');

  const turns: Array<{ turn: number | string; body: string }> = [];
  for (const entry of state.log ?? []) {
    if (!entry || entry.role !== 'gm') continue;
    turns.push({
      turn: entry.turn ?? turns.length + 1,
      body: (entry.content ?? '').trim() || '_(empty)_',
    });
  }
  return header.join('\n') + '\n' + collapseEngineFallbackNarration(turns) + '\n';
}

/** Collapse consecutive banned/recovery stubs across turn bodies for critic pastes. */
export function collapseEngineFallbackNarration(
  turns: Array<{ turn: number | string; body: string }>
): string {
  const lines: string[] = [];
  let stubRun = 0;
  let stubStartTurn: number | string | null = null;

  const flushStubs = () => {
    if (stubRun <= 0) return;
    if (stubRun === 1) {
      lines.push(`### Turn ${stubStartTurn} — Narration`);
      lines.push('');
      lines.push('[engine fallback ×1]');
      lines.push('');
    } else {
      lines.push(`### Turns ${stubStartTurn}–… — Narration`);
      lines.push('');
      lines.push(`[engine fallback ×${stubRun}]`);
      lines.push('');
    }
    stubRun = 0;
    stubStartTurn = null;
  };

  for (const t of turns) {
    const stub =
      isBannedFallbackStub(t.body) ||
      /^\[engine fallback/i.test(t.body);
    if (stub) {
      if (stubRun === 0) stubStartTurn = t.turn;
      stubRun += 1;
      continue;
    }
    flushStubs();
    lines.push(`### Turn ${t.turn} — Narration`);
    lines.push('');
    lines.push(t.body);
    lines.push('');
  }
  flushStubs();
  return lines.join('\n').trimEnd();
}

/**
 * Strip Options/STATUS/Player/Craft from an existing story-for-gemini transcript body
 * and collapse consecutive engine stubs — for morning paste tooling.
 */
export function narrationOnlyFromTranscriptMarkdown(transcriptBody: string): string {
  const chunks = transcriptBody.split(/^### Turn\s+/im);
  const turns: Array<{ turn: number | string; body: string }> = [];
  for (let i = 1; i < chunks.length; i++) {
    const chunk = chunks[i]!;
    const m = chunk.match(/^(\d+|\?)\s*[—-]\s*Narration\s*\n+([\s\S]*?)(?=(?:\n\*\*Options:|\n\*\*Craft:|\n\*\*STATUS|\n\*\*Player:|\n###\s|$))/i);
    if (!m) {
      const turnMatch = chunk.match(/^(\d+|\?)/);
      const body = chunk
        .replace(/^(\d+|\?)\s*[—-]\s*Narration\s*/i, '')
        .replace(/\n\*\*(?:Options|Craft|STATUS \/ System):\*\*[\s\S]*$/i, '')
        .replace(/\n\*\*Player:\*\*[\s\S]*$/i, '')
        .trim();
      turns.push({ turn: turnMatch?.[1] ?? i, body: body || '_(empty)_' });
      continue;
    }
    turns.push({ turn: m[1]!, body: (m[2] ?? '').trim() || '_(empty)_' });
  }
  if (!turns.length) {
    // Fallback: drop option/status blocks from whole body
    const stripped = transcriptBody
      .replace(/\n\*\*Options:\*\*\n(?:- .+\n)*/gi, '\n')
      .replace(/\n\*\*Craft:\*\*.+\n/gi, '\n')
      .replace(/\n\*\*STATUS \/ System:\*\*\n(?:- .+\n)*/gi, '\n')
      .replace(/\n\*\*Player:\*\*.+\n/gi, '\n');
    return stripped.trim();
  }
  return (
    '## Transcript (Narration-only)\n\n' +
    '_Options / STATUS / Player lines omitted. Consecutive engine stubs collapsed._\n\n' +
    collapseEngineFallbackNarration(turns)
  );
}

export function downloadPlayTranscript(state: GameState): void {
  downloadTextFile(playTranscriptFilename(state), buildPlayTranscript(state), 'text/markdown;charset=utf-8');
}

function downloadTextFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function playDumpFilename(state: GameState): string {
  return playTranscriptFilename(state).replace('synaptic-transcript-', 'synaptic-play-');
}

function pairPlayTurns(state: GameState): Array<{
  turn: number;
  gmText: string;
  offeredChoices: string[];
  playerInput: string;
  systemLog: string[];
}> {
  const turns: Array<{
    turn: number;
    gmText: string;
    offeredChoices: string[];
    playerInput: string;
    systemLog: string[];
  }> = [];
  let pending: (typeof turns)[number] | null = null;
  for (const entry of state.log ?? []) {
    if (!entry || typeof entry !== 'object') continue;
    if (entry.role === 'gm') {
      if (pending) turns.push(pending);
      pending = {
        turn: entry.turn ?? turns.length + 1,
        gmText: (entry.content ?? '').trim(),
        offeredChoices: (entry.offeredChoices ?? []).map((c) => String(c ?? '').trim()).filter(Boolean),
        playerInput: '',
        systemLog: (entry.systemLog ?? []).map((s) => String(s ?? '').trim()).filter(Boolean),
      };
    } else if (entry.role === 'player' && pending) {
      pending.playerInput = (entry.content ?? '').trim();
      turns.push(pending);
      pending = null;
    }
  }
  if (pending) turns.push(pending);
  return turns;
}

/** Autoplay-shaped JSONL from fields the live save actually has. */
export function buildPlayTurnsJsonl(state: GameState): string {
  const bibleId = state.campaignBibleId ?? state.runManifest?.bibleId ?? '';
  const personalityId = state.systemPersonality ?? state.gmPersonality ?? '';
  const lines = pairPlayTurns(state).map((t) =>
    JSON.stringify({
      turn: t.turn,
      bibleId,
      engineMode: state.engineMode,
      personalityId,
      seed: state.seed ?? state.runManifest?.seed ?? null,
      offeredChoices: t.offeredChoices,
      playerInput: t.playerInput,
      gmText: t.gmText,
      systemLog: t.systemLog,
      location: state.currentLocation ?? null,
      level: state.character?.level ?? null,
      characterXp: state.character?.xp ?? null,
      xpToNext: state.character?.xpToNext ?? null,
      fatePick: null,
      durationMs: null,
      transportRetries: null,
      failKind: null,
    })
  );
  return lines.join('\n') + (lines.length ? '\n' : '');
}

function buildLoopReview(state: GameState): string {
  const turns = pairPlayTurns(state);
  const loop = detectSemanticLoop(state);
  const padFamilies = new Map<string, number>();
  const gmFps: string[] = [];
  let recycledBeats = 0;
  for (const t of turns) {
    for (const c of t.offeredChoices) {
      const intent = canonicalizeIntent(c, t.turn);
      const key = `${intent.action}:${intent.target}`;
      padFamilies.set(key, (padFamilies.get(key) ?? 0) + 1);
    }
    if (t.gmText) {
      const fp = beatFingerprint(t.gmText);
      if (gmFps.some((prev) => beatSimilarity(fp, prev) >= 0.72)) recycledBeats += 1;
      gmFps.push(fp);
    }
  }
  const topPads = [...padFamilies.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const lines = [
    '## Loop review (from this save)',
    '',
    `- Player semantic loop: ${loop.isLoop ? `yes (${loop.loopCount}× ${loop.repeatedIntent?.action ?? ''} ${loop.repeatedIntent?.target ?? ''})` : 'no'}`,
    `- GM beats similar to an earlier beat: ${recycledBeats}`,
    `- Top choice families: ${topPads.length ? topPads.map(([k, n]) => `${k}×${n}`).join('; ') : '(none recorded)'}`,
    '',
    'Live saves do not store per-turn SNAPSHOT, latency, Fate pick, or transport retries — those exist only on headless autoplay `turns.jsonl`. The appendix below uses the autoplay field names and leaves those null.',
    '',
  ];
  return lines.join('\n');
}

/** Settings / Debug: transcript + loop flags + JSONL appendix. */
export function buildPlayDump(state: GameState): string {
  const jsonl = buildPlayTurnsJsonl(state);
  return [
    buildPlayTranscript(state).trimEnd(),
    '',
    '---',
    '',
    buildLoopReview(state).trimEnd(),
    '',
    '---',
    '',
    '## Turns (JSONL)',
    '',
    '```jsonl',
    jsonl.trimEnd() || '(empty)',
    '```',
    '',
  ].join('\n');
}

export function downloadPlayDump(state: GameState): void {
  downloadTextFile(playDumpFilename(state), buildPlayDump(state), 'text/markdown;charset=utf-8');
}

/** Debug / staff: same play dump plus a JSON sidecar (no eval-harness copy). */
export function downloadPlayDumpStaff(state: GameState): void {
  downloadPlayDump(state);
  const sidecar = {
    exportedAt: new Date().toISOString(),
    buildStamp: state.runManifest?.buildStamp || BUILD_STAMP,
    engineMode: state.engineMode,
    bibleId: state.campaignBibleId ?? null,
    saveId: state.saveId,
    turn: state.turn ?? 0,
    location: state.currentLocation ?? null,
    character: {
      name: state.character?.name,
      level: state.character?.level,
      xp: state.character?.xp,
      xpToNext: state.character?.xpToNext,
    },
    quests: (state.quests ?? []).map((q) => ({ id: q.id, name: q.name, status: q.status, revealed: q.revealed })),
    recentBeatFingerprints: state.recentBeatFingerprints ?? [],
    residuals: [
      'Headless-only autoplay fields not on live saves: durationMs, fatePick, transportRetries, failKind, startedAt/endedAt, receiptCounts, replayHash.',
    ],
    turnsJsonl: buildPlayTurnsJsonl(state),
  };
  downloadTextFile(
    playDumpFilename(state).replace(/\.md$/i, '.json'),
    JSON.stringify(sidecar, null, 2) + '\n',
    'application/json;charset=utf-8'
  );
}