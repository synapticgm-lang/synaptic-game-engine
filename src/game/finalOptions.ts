/**
 * One owner of the scene option count (DUPLICATION.md D5 / HISTORY.md H1).
 * LitRPG and story RPG: exactly 4. Tabletop: exactly 3.
 * Setup chips (class / stats / reward box / origin / tabletop creation) never enter this list.
 */
import type { AttributeKey, EngineMode, GameState } from './types';
import { allocateAffordanceSlots, collectSceneAffordances, isFreeInputChip } from './sceneAffordances';
import { chipProgressScore, stepChip } from './choiceRanking';
import { placeIdForStep } from './questRoutes';
import { rewardBoxPad } from './rules/achievements';
import { STAT_SYSTEM_CHOICE_CHIP, statChip, statPointPad } from './rules/abilityPoints';
import { classOfferPad, classSetupCatalog } from './rules/characterClass';
import { modeProfile } from './rules/modeProfile';
import { originSetupCatalog } from './rules/rpgOrigin';
import { creationSetupCatalog } from './tabletop/creationFlow';
import { closedUniverseFallbacks, excludedPadFamilies, isLeaveFamilyPad, isTravelPad } from './padUniverse';
import { isJourneyUnderway, journeyPads } from './travelJourney';
import { failedOpeningPads, isStorytellerRetryPage } from './openingWriterNotes';

/** True when label is a place-bound open-step chip for a place the player has left (brief 48). */
function isOffSitePlaceBoundChip(state: GameState, label: string): boolean {
  const want = (label ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (!want) return false;
  const here = (state.currentLocation ?? '').trim().toLowerCase();
  const quests = state.quests ?? [];
  for (let q = 0; q < quests.length; q++) {
    const objs = quests[q]!.objectives ?? [];
    for (let i = 0; i < objs.length; i++) {
      const o = objs[i]!;
      if (o.completed || o.optional) continue;
      const place = placeIdForStep(o);
      if (!place) continue;
      const chip = stepChip(o);
      if (!chip || chip.toLowerCase() !== want) continue;
      const p = place.trim().toLowerCase();
      if (here && (here === p || here.includes(p) || p.includes(here))) return false;
      return true;
    }
  }
  return false;
}

const LITRPG_STAT_KEYS: AttributeKey[] = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];

/**
 * Typed exceptions (death saves, first-fight triad, a road with a waiting threat).
 * None enabled: every normal scene turn uses {@link sceneOptionCount}.
 * Candidates for a later John decision: death-save pad, first-fight choice set, exclusive road threat.
 */
export type FinalOptionsException = 'none';

export function sceneOptionCount(mode: EngineMode | undefined): number {
  return modeProfile(mode).sceneOptionCount;
}

/** Refill may not re-birth Travel/Leave after starve (02i/02w) — same gate as isFourSlotLegal's excluded families. */
function refillLegal(state: GameState, label: string): boolean {
  const excluded = excludedPadFamilies(state);
  if (excluded.has('travel') && isTravelPad(label)) return false;
  if (excluded.has('leave') && isLeaveFamilyPad(label)) return false;
  return true;
}

/** Labels that belong on the setup / System row, not the scene pad. */
export function setupOptionLabels(state: GameState): Set<string> {
  const out = new Set<string>();
  const add = (labels: string[] | null | undefined) => {
    for (const raw of labels ?? []) {
      const label = (raw ?? '').replace(/\s+/g, ' ').trim();
      if (label) out.add(label.toLowerCase());
    }
  };
  // Union every setup family. Catalogs stay after settle so a just-picked setup chip
  // is still setup (walk stale-pad / option-count); open pads alone go empty on settle.
  add(classOfferPad(state));
  add(statPointPad(state));
  add(rewardBoxPad(state));
  if (state.engineMode === 'litrpg') {
    add(LITRPG_STAT_KEYS.map(statChip));
    add([STAT_SYSTEM_CHOICE_CHIP]);
    add(classSetupCatalog());
  }
  if (state.engineMode === 'rpg') {
    add(originSetupCatalog());
  }
  if (state.engineMode === 'dnd') {
    add(creationSetupCatalog(state));
  }
  return out;
}

export function isSetupOption(state: GameState, label: string): boolean {
  const low = (label ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  return !!low && setupOptionLabels(state).has(low);
}

/**
 * Final scene options shown to the player for this turn.
 * Draws only from the candidate list plus actions the engine already knows
 * (journey pads, then affordances). Refill candidates must pass the closed-universe
 * Travel/Leave starve gate — never re-birth those families after seal.
 * H3 / John 27 Nov: no streak cap or cooldown removal — repeats stay and rank lower
 * via {@link chipProgressScore} (lower score = earlier on the pad).
 */
export function finalSceneOptions(state: GameState, candidates: string[]): string[] {
  // Miss page owns the bar — never refill Try again to 4/4/3 (live fault after #82).
  if (isStorytellerRetryPage(state)) return [...failedOpeningPads];

  const n = sceneOptionCount(state.engineMode);
  const setup = setupOptionLabels(state);
  const seen = new Set<string>();
  const pool: string[] = [];

  const push = (raw: string | null | undefined, requireLegal: boolean) => {
    const label = (raw ?? '').replace(/\s+/g, ' ').trim();
    if (!label || isFreeInputChip(label)) return;
    const low = label.toLowerCase();
    if (setup.has(low) || seen.has(low)) return;
    // Stale candidate from a prior place (e.g. bearings in the opening room) — drop, do not rank.
    if (isOffSitePlaceBoundChip(state, label)) return;
    if (requireLegal && !refillLegal(state, label)) return;
    seen.add(low);
    pool.push(label);
  };

  for (const c of candidates) push(c, false);

  if (pool.length < n && isJourneyUnderway(state)) {
    for (const c of journeyPads(state)) push(c, true);
  }

  if (pool.length < n) {
    for (const a of allocateAffordanceSlots(collectSceneAffordances(state), undefined, state)) {
      push(a.label, true);
    }
  }

  // Stored-pad path never runs choicePipeline's closed-universe refill; use the same source here.
  if (pool.length < n) {
    for (const c of closedUniverseFallbacks(state, excludedPadFamilies(state))) {
      push(c, true);
    }
  }

  // Always-legal scene verbs from the affordance source only (brief 63) — never bare
  // labels that would become label: stamps when Search is already a place quest-route.
  if (pool.length < n) {
    const always = new Set(['look around', 'wait', 'search the area', 'inspect the immediate surroundings']);
    for (const a of collectSceneAffordances(state)) {
      if (!always.has(a.label.trim().toLowerCase())) continue;
      push(a.label, true);
    }
  }

  // Rank: fresh / progress first; recently tried or loiter repeats later — never dropped.
  const ranked = pool
    .map((c, i) => ({ c, i, s: chipProgressScore(state, c) }))
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map(({ c }) => c);

  return ranked.slice(0, n);
}
