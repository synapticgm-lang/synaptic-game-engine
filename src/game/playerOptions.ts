/**
 * The pad a player actually sees: legal action ids with writer wording, capped by finalOptions (exactly 4/4/3).
 * Brief 12 — every option is { actionId, label }; engine chips do not overwrite legal writer labels.
 * Brief 66 — consume typed chips from the one owner; never stamp label: fallbacks.
 */
import type { GameState, PlayerOption } from './types';
import { isFreeInputChip } from './sceneAffordances';
import { chipProblem } from './chipLegality';
import { chipKindOf } from './chipCheck';
import { isCheckSystemChip } from './systemNotice';
import { isJourneyOnwardLine } from './travelJourney';
import { dungeonCardChoices, isDungeonCard } from './dungeonCard';
import { recruitPad } from './rules/companions';
import { hubsForBibleId } from './outdoorHubs';
import { roundCombatChips } from './tabletop/combatChips';
import { canSkipAheadTo } from './fastForward';
import { originPad } from './rules/rpgOrigin';
import { tabletopCreationPending } from './tabletop/creationFlow';
import { finalSceneOptionChips, sceneOptionCount } from './finalOptions';
import { isStorytellerRetryPage } from './openingWriterNotes';
import { boundEngineChip, engineChips } from './choicePipeline';

function displayChip(state: GameState, label: string): string | null {
  const m = label.match(/^(Travel toward|Skip ahead to|Head toward|Go to)\s+(.+)$/i);
  if (!m) return label;
  const dest = m[2]!.trim();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)+$/i.test(dest)) return label;
  const hub = hubsForBibleId(state.campaignBibleId).find((h) => h.id === dest);
  if (hub?.name) return `${m[1]} ${hub.name}`;
  const place = (state.places ?? []).find((p) => p.id === dest);
  if (place?.name && !/^[a-z0-9]+(?:-[a-z0-9]+)+$/i.test(place.name)) return `${m[1]} ${place.name}`;
  return null;
}

/**
 * Bind writer labels onto legal engine action ids. Keeps the writer's wording;
 * drops unbound labels. Never swaps in the engine chip's own label for a bound id.
 */
export function bindWriterOptions(
  state: GameState,
  writerLabels: string[],
  storyProse = '',
): PlayerOption[] {
  const out: PlayerOption[] = [];
  const seen = new Set<string>();
  for (const raw of writerLabels) {
    const label = (raw ?? '').replace(/\s+/g, ' ').trim();
    if (!label || isFreeInputChip(label)) continue;
    const shown = displayChip(state, label);
    if (!shown || /place_[a-z0-9-]+/i.test(shown) || /\b[a-z]+-hub-[a-z0-9-]+\b/i.test(shown)) continue;
    const bound = boundEngineChip(shown, state, storyProse);
    if (!bound?.action) continue;
    if (seen.has(bound.action)) continue;
    seen.add(bound.action);
    out.push({ actionId: bound.action, label: shown });
  }
  return out;
}

/**
 * Shape the live pad as actionId + label pairs. Writer wording that binds to a
 * legal action id is kept; refill candidates come from engine chips only for
 * action ids not already taken (finalSceneOptions owns the count).
 */
export function shapePlayerOptionsAsRecords(
  state: GameState,
  raw: string[],
  storyProse = '',
): PlayerOption[] {
  const round = state.engineMode === 'dnd' ? roundCombatChips(state) : null;
  if (round && round.length) {
    const out: PlayerOption[] = [];
    for (const label of round) {
      const bound = boundEngineChip(label, state, storyProse);
      if (!bound?.action) continue;
      out.push({ actionId: bound.action, label });
    }
    return out;
  }

  const dungeon = isDungeonCard(state.activeDungeon) && !state.activeEncounter
    ? dungeonCardChoices(state)
    : [];
  const recruit = recruitPad(state) ?? [];
  const skipDest = (state.journey?.to ?? '').trim();
  const skip = state.journey && state.journey.legsTotal > 1 && !state.activeEncounter && canSkipAheadTo(state, skipDest)
    ? [`Skip ahead to ${skipDest}`]
    : [];
  const pool = [...dungeon, ...recruit, ...skip, ...raw];

  const bound = bindWriterOptions(state, pool, storyProse);
  const byAction = new Map(bound.map((o) => [o.actionId, o]));

  // Engine chips may fill action ids the writer did not cover — use their labels only then.
  for (const chip of engineChips(state, storyProse)) {
    if (!chip.action || chip.kind === 'free-input') continue;
    if (chip.action.startsWith('label:')) continue;
    if (byAction.has(chip.action)) continue;
    const label = (chip.label ?? '').replace(/\s+/g, ' ').trim();
    if (!label) continue;
    const problem = chipProblem(state, label);
    if (problem && (problem.kind === 'impossible-chip' || problem.kind === 'ghost-chip')) continue;
    if (
      !chipKindOf(state, label)
      && !isJourneyOnwardLine(label)
      && !isCheckSystemChip(label)
      && !/^skip ahead to\b/i.test(label)
      && !/^ask .+ to join you$/i.test(label)
      && !/^free\b/i.test(label)
      && !/^next unexplored room$/i.test(label)
      && !/^open the\b/i.test(label)
      && !/^head back to the exit$/i.test(label)
    ) {
      continue;
    }
    byAction.set(chip.action, { actionId: chip.action, label });
  }

  const candidates = [...byAction.values()];
  // Prefer writer-covered ids (already first in `bound`), then engine fills.
  const ordered = [
    ...bound,
    ...candidates.filter((o) => !bound.some((b) => b.actionId === o.actionId)),
  ];
  const writerIds = bound.map((o) => o.actionId);
  const chips = finalSceneOptionChips(
    state,
    ordered,
    writerIds.length <= sceneOptionCount(state.engineMode) ? writerIds : [],
  ).map((c) => ({
    actionId: c.actionId,
    label: c.label,
    ...(c.entityId ? { entityId: c.entityId } : {}),
  }));
  // Brief 12: a legal writer label stays on its bound action id when that id is on the pad.
  for (const writer of bound) {
    const at = chips.findIndex((c) => c.actionId === writer.actionId);
    if (at >= 0) chips[at] = { ...chips[at]!, label: writer.label };
  }
  return chips;
}

/** Drop raw ids, unreachable travel, and thread chips that only restate. Cap via finalOptions. */
export function shapePlayerOptions(state: GameState, raw: string[]): string[] {
  return shapePlayerOptionsAsRecords(state, raw).map((o) => o.label);
}

/**
 * Origin, tabletop inn-book (session-zero), and authored PYOA pads are owned by their
 * own flows and must not be rewritten here.
 */
export function isLivePadExempt(state: GameState): boolean {
  if (state.engineMode === 'pyoa') return true;
  if (originPad(state)?.length) return true;
  if (tabletopCreationPending(state)) return true;
  // Miss page owns its pad — do not reshape / refill beside Try again.
  if (isStorytellerRetryPage(state)) return true;
  return false;
}

export function shapeLiveTurnPad(state: GameState, raw: string[]): string[] {
  if (isLivePadExempt(state)) return raw;
  return shapePlayerOptions(state, raw);
}

/** After commitOfferedTurn, keep the stored pad (choices, chips, log) on the shaped list. */
export function applyShapedLivePad(state: GameState, gmEntryId?: string): GameState {
  const raw = state.choices ?? state.offeredPad?.choices ?? [];
  if (isLivePadExempt(state)) return state;
  const records = shapePlayerOptionsAsRecords(state, raw);
  const choices = records.map((o) => o.label);
  if (choices.length === raw.length && choices.every((c, i) => c === raw[i])) {
    // Still refresh chips so actionIds bind by engine action, not label: fallbacks.
    const byLow = new Map((state.offeredPad?.chips ?? []).map((c) => [c.label.trim().toLowerCase(), c]));
    const chips = records.map((o) => {
      const prev = byLow.get(o.label.trim().toLowerCase());
      return prev
        ? { ...prev, actionId: o.actionId || prev.actionId, label: o.label }
        : { label: o.label, actionId: o.actionId, kind: 'compiled' as const };
    });
    const sameChips =
      chips.length === (state.offeredPad?.chips?.length ?? -1)
      && chips.every((c, i) => {
        const p = state.offeredPad!.chips![i]!;
        return c.label === p.label && c.actionId === p.actionId;
      });
    if (sameChips) return state;
    const log = [...(state.log ?? [])];
    const byId = gmEntryId ? log.findIndex((e) => e?.role === 'gm' && e.id === gmEntryId) : -1;
    let at = byId;
    for (let i = log.length - 1; at < 0 && i >= 0; i--) if (log[i]?.role === 'gm') at = i;
    if (at >= 0) log[at] = { ...log[at]!, offeredChoices: choices, offeredChips: chips };
    return {
      ...state,
      log,
      choices,
      offeredPad: { turn: state.offeredPad?.turn ?? state.turn ?? 0, choices, chips },
    };
  }
  const chips = records.map((o) => ({
    label: o.label,
    actionId: o.actionId,
    kind: 'compiled' as const,
  }));
  const log = [...(state.log ?? [])];
  const byId = gmEntryId ? log.findIndex((e) => e?.role === 'gm' && e.id === gmEntryId) : -1;
  let at = byId;
  for (let i = log.length - 1; at < 0 && i >= 0; i--) if (log[i]?.role === 'gm') at = i;
  if (at >= 0) log[at] = { ...log[at]!, offeredChoices: choices, offeredChips: chips };
  return {
    ...state,
    log,
    choices,
    offeredPad: { turn: state.offeredPad?.turn ?? state.turn ?? 0, choices, chips },
  };
}
