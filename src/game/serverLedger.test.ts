import { describe, expect, it } from 'vitest';
import {
  applyIdempotentCredit,
  creditPackCapacity,
  debitTurnCapacity,
  emptyServerBalance,
  packGrantForSku,
  remainingForKind,
} from './serverLedger';

describe('serverLedger', () => {
  it('maps live shop SKUs to pack grants from TURN_PACKS', () => {
    expect(packGrantForSku('text_15')).toEqual({ text: 15, illustrated: 0, memorable: 0 });
    expect(packGrantForSku('memorable_10')?.memorable).toBe(10);
    expect(packGrantForSku('pack_spark')).toBeNull();
  });

  it('debits daily text first, then pack balance', () => {
    const start = { ...emptyServerBalance('free'), textDailySpent: 11, textPack: 5 };
    const first = debitTurnCapacity(start, 'text', 1);
    expect(first.ok).toBe(true);
    expect(first.fromPack).toBe(false);
    expect(first.state.textDailySpent).toBe(12);
    expect(first.state.textPack).toBe(5);

    const second = debitTurnCapacity(first.state, 'text', 1);
    expect(second.ok).toBe(true);
    expect(second.fromPack).toBe(true);
    expect(second.state.textPack).toBe(4);
  });

  it('rejects a debit when daily and pack balances are empty', () => {
    const start = { ...emptyServerBalance('free'), textDailySpent: 12, textPack: 0 };
    const denied = debitTurnCapacity(start, 'text', 1);
    expect(denied.ok).toBe(false);
    expect(denied.reason).toBe('insufficient_balance');
    expect(denied.state.textPack).toBe(0);
    expect(remainingForKind(start, 'text')).toBe(0);
  });

  it('credits packs and ignores a repeated idempotency key', () => {
    const seen = new Set<string>();
    const start = emptyServerBalance('free');
    const once = applyIdempotentCredit(start, { text: 15, illustrated: 0, memorable: 0 }, 'play:token-1', seen);
    expect(once.duplicate).toBe(false);
    expect(once.state.textPack).toBe(15);
    const twice = applyIdempotentCredit(once.state, { text: 15, illustrated: 0, memorable: 0 }, 'play:token-1', seen);
    expect(twice.duplicate).toBe(true);
    expect(twice.state.textPack).toBe(15);
    expect(creditPackCapacity(start, { text: 2, illustrated: 1, memorable: 3 }).memorablePack).toBe(3);
  });
});
