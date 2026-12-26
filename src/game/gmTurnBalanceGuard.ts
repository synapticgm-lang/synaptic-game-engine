/**
 * gm-turn paid-turn balance guard (Brief 27).
 * Testers, staff, founders, guests, BYOK, opening, repair, and check skip debit.
 * Offline / unmigrated servers skip so existing tests and current play keep working.
 */

export const GM_TURN_OUT_OF_TURNS =
  'You’re out of turns for today. Buy a turn pack (packs never expire) or wait until tomorrow.';

export type PlayAccessRole = 'tester' | 'player' | 'staff' | 'admin';

export interface GmTurnBalanceDecisionInput {
  mode: string;
  userId: string | null;
  privileged: boolean;
  playAccess: PlayAccessRole | null;
  clientApiKey?: string | null;
  playerInput?: string | null;
  guardEnabled: boolean;
  rpcAvailable: boolean;
}

export type GmTurnBalanceDecision =
  | { action: 'skip'; reason: string }
  | { action: 'debit' };

export function decideGmTurnBalanceGuard(input: GmTurnBalanceDecisionInput): GmTurnBalanceDecision {
  if (!input.guardEnabled) return { action: 'skip', reason: 'guard_off' };
  if (!input.rpcAvailable) return { action: 'skip', reason: 'rpc_unavailable' };
  if (input.mode !== 'turn') return { action: 'skip', reason: 'not_turn' };
  if (!input.userId) return { action: 'skip', reason: 'guest' };
  if (input.privileged) return { action: 'skip', reason: 'privileged' };
  if (input.playAccess === 'tester' || input.playAccess === 'staff' || input.playAccess === 'admin') {
    return { action: 'skip', reason: 'play_access' };
  }
  if (String(input.clientApiKey ?? '').trim()) return { action: 'skip', reason: 'byok' };
  const opening = String(input.playerInput ?? '').trim();
  if (!opening || opening === '(opening)') return { action: 'skip', reason: 'opening' };
  return { action: 'debit' };
}

export function isMissingRpcError(message: string | undefined): boolean {
  const m = String(message ?? '');
  return /could not find the function|PGRST202|42883|does not exist/i.test(m);
}

export function insufficientBalanceResponse(): { status: number; error: string } {
  return { status: 402, error: GM_TURN_OUT_OF_TURNS };
}
