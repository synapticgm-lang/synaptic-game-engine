/**
 * One owner of the scene option count (DUPLICATION.md D5 / HISTORY.md H1).
 * LitRPG and story RPG: exactly 4. Tabletop: exactly 3.
 * Setup chips (class / stats / reward box / origin / tabletop creation) never enter this list.
 */
import type { AttributeKey, EngineMode, GameState } from './types';
import { allocateAffordanceSlots, collectSceneAffordances, isFreeInputChip } from './sceneAffordances';
import { rewardBoxPad } from './rules/achievements';
import { STAT_SYSTEM_CHOICE_CHIP, statChip, statPointPad } from './rules/abilityPoints';
import { CLASS_QUICK_START_CHIP, classChip, classOfferPad } from './rules/characterClass';
import { originPad } from './rules/rpgOrigin';
import { creationChips, tabletopCreationPending } from './tabletop/creationFlow';
import { closedUniverseFallbacks, excludedPadFamilies, isLeaveFamilyPad, isTravelPad } from './padUniverse';
import { isJourneyUnderway, journeyPads } from './travelJourney';
import { failedOpeningPads, isStorytellerRetryPage } from './openingWriterNotes';

const LITRPG_STAT_KEYS: AttributeKey[] = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];

/**
 * Typed exceptions (death saves, first-fight triad, a road with a waiting threat).
 * None enabled: every normal scene turn uses {@link sceneOptionCount}.
 * Candidates for a later John decision: death-save pad, first-fight choice set, exclusive road threat.
 */
export type FinalOptionsException = 'none';

export function sceneOptionCount(mode: EngineMode | undefined): number {
  return mode === 'dnd' ? 3 : 4;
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
  // Union every setup pad. LitRPG class/stat chips are never scene actions (same builders as the System row).
  add(classOfferPad(state));
  add(statPointPad(state));
  add(rewardBoxPad(state));
  if (state.engineMode === 'litrpg') {
    add(LITRPG_STAT_KEYS.map(statChip));
    add([STAT_SYSTEM_CHOICE_CHIP]);
    if (state.classOffer?.choices?.length) {
      add(state.classOffer.choices.map(classChip));
      add([CLASS_QUICK_START_CHIP]);
    }
  }
  add(originPad(state));
  if (tabletopCreationPending(state)) add(creationChips(state));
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
 * No filler-label pool, streak cap, or cooldown.
 */
export function finalSceneOptions(state: GameState, candidates: string[]): string[] {
  // Miss page owns the bar — never refill Try again to 4/4/3 (live fault after #82).
  if (isStorytellerRetryPage(state)) return [...failedOpeningPads];

  const n = sceneOptionCount(state.engineMode);
  const setup = setupOptionLabels(state);
  const seen = new Set<string>();
  const out: string[] = [];

  const push = (raw: string | null | undefined, requireLegal: boolean) => {
    if (out.length >= n) return;
    const label = (raw ?? '').replace(/\s+/g, ' ').trim();
    if (!label || isFreeInputChip(label)) return;
    const low = label.toLowerCase();
    if (setup.has(low) || seen.has(low)) return;
    if (requireLegal && !refillLegal(state, label)) return;
    seen.add(low);
    out.push(label);
  };

  for (const c of candidates) push(c, false);

  if (out.length < n && isJourneyUnderway(state)) {
    for (const c of journeyPads(state)) push(c, true);
  }

  if (out.length < n) {
    for (const a of allocateAffordanceSlots(collectSceneAffordances(state), undefined, state)) {
      push(a.label, true);
      if (out.length >= n) break;
    }
  }

  // Stored-pad path never runs choicePipeline's closed-universe refill; use the same source here.
  if (out.length < n) {
    for (const c of closedUniverseFallbacks(state, excludedPadFamilies(state))) {
      push(c, true);
      if (out.length >= n) break;
    }
  }

  // Always-legal scene verbs (no invented people/places) so the mode count is exact.
  if (out.length < n) {
    for (const c of ['Look around', 'Wait', 'Search the area', 'Inspect the immediate surroundings']) {
      push(c, true);
      if (out.length >= n) break;
    }
  }

  return out.slice(0, n);
}
