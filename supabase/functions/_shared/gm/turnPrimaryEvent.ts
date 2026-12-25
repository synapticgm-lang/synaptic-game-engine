/**
 * One owner of the turn's primary event. The packet and writer instructions
 * obey this decision; later stages do not re-read the player line.
 */
import type { GameState } from './types.ts';
import { parsePlayerSteps, sheetContextFromState } from './intentParser.ts';

export type PrimaryTurnEventKind =
  | 'system-read'
  | 'stat-spend'
  | 'stat-refuse'
  | 'craft'
  | 'other';

export interface PrimaryTurnEvent {
  kind: PrimaryTurnEventKind;
  fact?: string;
}

const SPEND_KEYS = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'] as const;

export function primaryEventOwnsNarration(kind: PrimaryTurnEventKind | undefined): boolean {
  return kind === 'system-read' || kind === 'stat-spend' || kind === 'stat-refuse' || kind === 'craft';
}

function spentStatPoints(state: GameState): number {
  return (state.character?.statAllocations ?? []).reduce(
    (n, row) => n + Object.values(row.bonus ?? {}).reduce((sum, v) => sum + (typeof v === 'number' ? v : 0), 0),
    0,
  );
}

function unspentPointsWaiting(state: GameState): number {
  const level = state.character?.level ?? 1;
  const earned = Math.max(0, level - 1);
  return Math.max(0, earned - spentStatPoints(state));
}

function settledSpendFact(prior: GameState | undefined, state: GameState): string | null {
  const before = prior?.character?.attributes;
  const after = state.character?.attributes;
  if (prior && before && after && spentStatPoints(state) > spentStatPoints(prior)) {
    const bits = SPEND_KEYS
      .filter((key) => (after[key] ?? 0) > (before[key] ?? 0))
      .map((key) => `+${(after[key] ?? 0) - (before[key] ?? 0)} ${key} (${before[key]} → ${after[key]})`);
    if (!bits.length) return null;
    const left = unspentPointsWaiting(state);
    const tail = left > 0
      ? ` ${left} unspent stat point${left === 1 ? '' : 's'} remain${left === 1 ? 's' : ''}.`
      : ' 0 unspent stat points remain.';
    return `The player put free stat points into ${bits.join(', ')}.${tail}`;
  }
  if (unspentPointsWaiting(state) <= 0) return 'No unspent stat points remain.';
  return null;
}

/** Choose the turn's primary event once, from typed steps and settled state. */
export function choosePrimaryTurnEvent(
  state: GameState,
  action: string,
  extras?: { priorState?: GameState; engineResult?: string },
): PrimaryTurnEvent {
  const steps = parsePlayerSteps(action, sheetContextFromState(state)).steps;
  const typedSpend = steps.some((step) => step.action === 'stat_spend' || step.action === 'stat_refuse');
  if (state.engineMode === 'litrpg' && typedSpend) {
    const fact = settledSpendFact(extras?.priorState, state);
    if (fact && /No unspent stat points remain/i.test(fact) && spentStatPoints(state) <= spentStatPoints(extras?.priorState ?? state)) {
      return { kind: 'stat-refuse', fact };
    }
    if (fact) return { kind: 'stat-spend', fact };
    if (unspentPointsWaiting(state) <= 0) return { kind: 'stat-refuse', fact: 'No unspent stat points remain.' };
    return { kind: 'stat-spend', fact: extras?.engineResult };
  }
  if (steps.some((step) => step.action === 'system_read') && state.engineMode === 'litrpg') {
    return { kind: 'system-read' };
  }
  if (steps.some((step) => step.action === 'craft')) {
    const attempt = state.craftAttempt;
    const fact = attempt?.succeeded
      ? `${attempt.itemName ?? 'The piece'} was ${/\brepair|mend|sharpen\b/i.test(action) ? 'repaired' : 'forged'}.`
      : attempt
        ? `The craft did not succeed.`
        : undefined;
    return { kind: 'craft', fact };
  }
  return { kind: 'other' };
}

export function isTypedSystemRead(state: GameState, action: string): boolean {
  return choosePrimaryTurnEvent(state, action).kind === 'system-read';
}
