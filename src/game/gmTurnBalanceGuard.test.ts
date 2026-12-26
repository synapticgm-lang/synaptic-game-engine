import { describe, expect, it } from 'vitest';
import {
  decideGmTurnBalanceGuard,
  GM_TURN_OUT_OF_TURNS,
  insufficientBalanceResponse,
  isMissingRpcError,
} from './gmTurnBalanceGuard';

const base = {
  mode: 'turn',
  userId: 'user-1',
  privileged: false,
  playAccess: 'player' as const,
  clientApiKey: '',
  playerInput: 'Look around',
  guardEnabled: true,
  rpcAvailable: true,
};

describe('gmTurnBalanceGuard', () => {
  it('debits a signed-in player turn', () => {
    expect(decideGmTurnBalanceGuard(base)).toEqual({ action: 'debit' });
  });

  it('skips testers, staff, guests, BYOK, opening, repair, and an unmigrated RPC', () => {
    expect(decideGmTurnBalanceGuard({ ...base, playAccess: 'tester' }).action).toBe('skip');
    expect(decideGmTurnBalanceGuard({ ...base, playAccess: 'staff' }).action).toBe('skip');
    expect(decideGmTurnBalanceGuard({ ...base, userId: null }).action).toBe('skip');
    expect(decideGmTurnBalanceGuard({ ...base, privileged: true }).action).toBe('skip');
    expect(decideGmTurnBalanceGuard({ ...base, clientApiKey: 'sk-player' }).action).toBe('skip');
    expect(decideGmTurnBalanceGuard({ ...base, playerInput: '(opening)' }).action).toBe('skip');
    expect(decideGmTurnBalanceGuard({ ...base, mode: 'repair' }).action).toBe('skip');
    expect(decideGmTurnBalanceGuard({ ...base, rpcAvailable: false }).action).toBe('skip');
    expect(decideGmTurnBalanceGuard({ ...base, guardEnabled: false }).action).toBe('skip');
  });

  it('maps a missing RPC and an empty balance to fail-safe outcomes', () => {
    expect(isMissingRpcError('Could not find the function public.debit_turn_capacity')).toBe(true);
    expect(insufficientBalanceResponse()).toEqual({ status: 402, error: GM_TURN_OUT_OF_TURNS });
  });
});
