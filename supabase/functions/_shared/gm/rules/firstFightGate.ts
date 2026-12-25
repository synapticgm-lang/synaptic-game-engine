/**
 * Exclusive first-fight choice set. Labels and action IDs live here so the pad,
 * the writer packet, and the gate resolver all read the same set.
 * Softening the foe stays in firstFightChoice, which needs the SRD blocks.
 */
import type { ActiveEncounter, GameState } from '../types.ts';
import { choiceCountLimitOf } from './houseRules.ts';

export const BACK_OFF_CHIP = 'Back off';
export const FIRST_FIGHT_TALK_CHIP = 'Talk';
export const FIGHT_CHIP = 'Fight';

/** Canonical order; pad takes a prefix via choiceCountLimitOf. */
export const FIRST_FIGHT_OPTIONS = [BACK_OFF_CHIP, FIRST_FIGHT_TALK_CHIP, FIGHT_CHIP] as const;

export const FIRST_FIGHT_WARNING =
  'Danger is close — something that can hurt you is near. You can back off, try to talk, or fight.';

export type FirstFightIntent = 'back off' | 'talk' | 'fight';

export interface FirstFightChoiceChip {
  label: string;
  actionId: string;
  kind: string;
}

export interface FirstFightChoiceSet {
  active: boolean;
  options: string[];
  chips: FirstFightChoiceChip[];
  facts: string[];
  warning: string;
  encounter: ActiveEncounter | null;
}

export const FIRST_FIGHT_BACK_OFF_ID = 'first-fight:back-off';
export const FIRST_FIGHT_TALK_ID = 'first-fight:talk';
export const FIRST_FIGHT_FIGHT_ID = 'first-fight:fight';

/** Solo: no living party/beast companion beside the PC. */
export function isSoloCharacter(state: Pick<GameState, 'companions'>): boolean {
  return !(state.companions ?? []).some(
    (c) => (c.type === 'party' || c.type === 'beast') && (c.hp ?? 0) > 0
  );
}

/** Level-1 tabletop solo with no fight cleared yet (weaker foe still applies through the fight). */
export function isFirstTabletopFight(state: GameState): boolean {
  if (state.engineMode !== 'dnd') return false;
  if ((state.character?.level ?? 1) > 1) return false;
  if (!isSoloCharacter(state)) return false;
  if ((state.arcDirector?.encounterClearedReceipts ?? []).length > 0) return false;
  return true;
}

/** Triad gate still owed (not yet answered with Talk/Fight). */
export function needsFirstFightSafety(state: GameState): boolean {
  return isFirstTabletopFight(state) && !state.firstFightGateDone;
}

/** Gate is showing (pending first-fight choice parked). */
export function firstFightGateActive(state: GameState): boolean {
  return needsFirstFightSafety(state) && !!state.pendingFirstFight?.encounter;
}

export function firstFightChoiceSet(state: GameState): FirstFightChoiceSet {
  const pending = state.pendingFirstFight;
  if (!firstFightGateActive(state) || !pending?.encounter) {
    return { active: false, options: [], chips: [], facts: [], warning: '', encounter: null };
  }
  const limit = choiceCountLimitOf(state);
  const warning = pending.warning || FIRST_FIGHT_WARNING;
  const foe = (pending.encounter.name ?? 'the threat').trim() || 'the threat';
  // FOURSLOT3 — named Talk so presence + spoken-answer owners bind the pending foe (bare "Talk" missed).
  const talk = `Talk to ${foe}`;
  const chips: FirstFightChoiceChip[] = [
    { label: BACK_OFF_CHIP, actionId: FIRST_FIGHT_BACK_OFF_ID, kind: 'system' },
    { label: talk, actionId: FIRST_FIGHT_TALK_ID, kind: 'system' },
    { label: FIGHT_CHIP, actionId: FIRST_FIGHT_FIGHT_ID, kind: 'system' },
  ].slice(0, limit);
  return {
    active: true,
    options: chips.map((chip) => chip.label),
    chips,
    facts: [warning, `Threat: ${foe}.`],
    warning,
    encounter: pending.encounter,
  };
}

/** Free text maps onto the same three intents; never rejected. */
export function mapFirstFightIntent(raw: string): FirstFightIntent | null {
  const t = (raw ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (!t) return null;
  if (
    t === BACK_OFF_CHIP.toLowerCase()
    || /^(?:back off|retreat|withdraw|run away|flee|leave|get out|walk away)\b/.test(t)
  ) {
    return 'back off';
  }
  if (
    t === FIRST_FIGHT_TALK_CHIP.toLowerCase()
    || /^talk to\b/.test(t)
    || /^(?:talk|speak|parley|negotiate|call out|greet|ask)\b/.test(t)
  ) {
    return 'talk';
  }
  if (
    t === FIGHT_CHIP.toLowerCase()
    || /^(?:fight|attack|strike|engage|press the attack|draw|charge)\b/.test(t)
  ) {
    return 'fight';
  }
  return null;
}
