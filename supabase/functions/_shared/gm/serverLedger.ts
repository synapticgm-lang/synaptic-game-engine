/**
 * Server pack / turn ledger rules (Brief 27).
 * Pure decisions shared by Vitest and the edge wrappers. SQL RPCs in
 * 026_server_ledger.sql are the live authority once John applies the draft.
 */

import {
  SUBSCRIPTION_TIERS,
  TURN_PACKS,
  type SubscriptionTierId,
  type TurnPackId,
} from './subscriptionTiers.ts';

export type LedgerKind = 'text' | 'illustrated' | 'memorable';

export interface PackGrant {
  text: number;
  illustrated: number;
  memorable: number;
}

export interface ServerBalanceState {
  textPack: number;
  illustratedPack: number;
  memorablePack: number;
  textDailySpent: number;
  textDailyDay: string;
  illustratedDailySpent: number;
  illustratedTrialRemaining: number;
  memorableWeekSpent: number;
  memorableWeek: string;
  planId: SubscriptionTierId;
}

export interface DebitResult {
  ok: boolean;
  state: ServerBalanceState;
  reason?: 'insufficient_balance' | 'invalid_request';
  fromPack: boolean;
}

export function utcDay(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

export function utcIsoWeek(d = new Date()): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export function emptyServerBalance(planId: SubscriptionTierId = 'free'): ServerBalanceState {
  const def = SUBSCRIPTION_TIERS[planId];
  return {
    textPack: 0,
    illustratedPack: 0,
    memorablePack: 0,
    textDailySpent: 0,
    textDailyDay: utcDay(),
    illustratedDailySpent: 0,
    illustratedTrialRemaining: def.illustratedTrialImages,
    memorableWeekSpent: 0,
    memorableWeek: utcIsoWeek(),
    planId,
  };
}

export function parsePlanId(raw: unknown): SubscriptionTierId {
  const v = String(raw ?? '').toLowerCase().trim();
  if (v === 'mid' || v === 'high' || v === 'admin' || v === 'free') return v;
  if (v === 'hero') return 'mid';
  if (v === 'system master' || v === 'system_master') return 'high';
  return 'free';
}

export function packGrantForSku(sku: string): PackGrant | null {
  const id = sku.trim() as TurnPackId;
  const pack = TURN_PACKS[id];
  if (!pack) return null;
  const panels = Math.max(1, SUBSCRIPTION_TIERS.free.maxPanelsPerTurn);
  return {
    text: pack.textTurns,
    illustrated: pack.illustratedTurns * panels,
    memorable: pack.memorablePlates,
  };
}

export function capsForPlan(planId: SubscriptionTierId): {
  textDaily: number;
  illustratedDaily: number;
  illustratedTrial: number;
  memorableWeek: number;
} {
  const def = SUBSCRIPTION_TIERS[planId];
  return {
    textDaily: def.textTurnsPerDay,
    illustratedDaily: def.illustratedImagesPerDay,
    illustratedTrial: def.illustratedTrialImages,
    memorableWeek: def.memorableImagesPerWeek,
  };
}

function rollPeriods(state: ServerBalanceState, now: Date): ServerBalanceState {
  const day = utcDay(now);
  const week = utcIsoWeek(now);
  let next = state;
  if (next.textDailyDay !== day) {
    next = {
      ...next,
      textDailyDay: day,
      textDailySpent: 0,
      illustratedDailySpent: 0,
    };
  }
  if (next.memorableWeek !== week) {
    next = { ...next, memorableWeek: week, memorableWeekSpent: 0 };
  }
  return next;
}

export function remainingForKind(state: ServerBalanceState, kind: LedgerKind, now = new Date()): number {
  const rolled = rollPeriods(state, now);
  const caps = capsForPlan(rolled.planId);
  if (kind === 'text') {
    return Math.max(0, caps.textDaily - rolled.textDailySpent) + Math.max(0, rolled.textPack);
  }
  if (kind === 'memorable') {
    return Math.max(0, caps.memorableWeek - rolled.memorableWeekSpent) + Math.max(0, rolled.memorablePack);
  }
  const daily =
    caps.illustratedDaily <= 0
      ? Math.max(0, rolled.illustratedTrialRemaining)
      : Math.max(0, caps.illustratedDaily - rolled.illustratedDailySpent);
  return daily + Math.max(0, rolled.illustratedPack);
}

/** Daily / weekly allowance first, then never-expire packs. */
export function debitTurnCapacity(
  state: ServerBalanceState,
  kind: LedgerKind,
  amount = 1,
  now = new Date()
): DebitResult {
  if (amount <= 0) {
    return { ok: false, state, reason: 'invalid_request', fromPack: false };
  }
  const next = { ...rollPeriods(state, now) };
  if (remainingForKind(next, kind, now) < amount) {
    return { ok: false, state: next, reason: 'insufficient_balance', fromPack: false };
  }

  let left = amount;
  let fromPack = false;
  const caps = capsForPlan(next.planId);

  if (kind === 'text') {
    const dailyLeft = Math.max(0, caps.textDaily - next.textDailySpent);
    const fromDaily = Math.min(left, dailyLeft);
    next.textDailySpent += fromDaily;
    left -= fromDaily;
    if (left > 0) {
      next.textPack -= left;
      fromPack = true;
    }
  } else if (kind === 'memorable') {
    const weekLeft = Math.max(0, caps.memorableWeek - next.memorableWeekSpent);
    const fromWeek = Math.min(left, weekLeft);
    next.memorableWeekSpent += fromWeek;
    left -= fromWeek;
    if (left > 0) {
      next.memorablePack -= left;
      fromPack = true;
    }
  } else if (caps.illustratedDaily <= 0) {
    const fromTrial = Math.min(left, next.illustratedTrialRemaining);
    next.illustratedTrialRemaining -= fromTrial;
    left -= fromTrial;
    if (left > 0) {
      next.illustratedPack -= left;
      fromPack = true;
    }
  } else {
    const dailyLeft = Math.max(0, caps.illustratedDaily - next.illustratedDailySpent);
    const fromDaily = Math.min(left, dailyLeft);
    next.illustratedDailySpent += fromDaily;
    left -= fromDaily;
    if (left > 0) {
      next.illustratedPack -= left;
      fromPack = true;
    }
  }

  return { ok: true, state: next, fromPack };
}

export function creditPackCapacity(state: ServerBalanceState, grant: PackGrant): ServerBalanceState {
  return {
    ...state,
    textPack: state.textPack + Math.max(0, grant.text),
    illustratedPack: state.illustratedPack + Math.max(0, grant.illustrated),
    memorablePack: state.memorablePack + Math.max(0, grant.memorable),
  };
}

export function refundTurnCapacity(
  state: ServerBalanceState,
  kind: LedgerKind,
  amount: number,
  fromPack: boolean
): ServerBalanceState {
  if (amount <= 0) return state;
  const next = { ...state };
  if (kind === 'text') {
    if (fromPack) next.textPack += amount;
    else next.textDailySpent = Math.max(0, next.textDailySpent - amount);
  } else if (kind === 'memorable') {
    if (fromPack) next.memorablePack += amount;
    else next.memorableWeekSpent = Math.max(0, next.memorableWeekSpent - amount);
  } else if (fromPack) {
    next.illustratedPack += amount;
  } else if (capsForPlan(next.planId).illustratedDaily <= 0) {
    next.illustratedTrialRemaining += amount;
  } else {
    next.illustratedDailySpent = Math.max(0, next.illustratedDailySpent - amount);
  }
  return next;
}

/** In-memory idempotency set used by unit tests (SQL uses unique keys). */
export function applyIdempotentCredit(
  state: ServerBalanceState,
  grant: PackGrant,
  key: string,
  seen: Set<string>
): { state: ServerBalanceState; duplicate: boolean } {
  if (seen.has(key)) return { state, duplicate: true };
  seen.add(key);
  return { state: creditPackCapacity(state, grant), duplicate: false };
}
