/**
 * Hand-authored gm-turn balance hook (Brief 27). Not a generated src copy.
 * Calls debit/refund RPCs with the service role. Skips when the draft migration
 * is not applied, the guard is off, or the caller is tester / staff / guest / BYOK.
 */
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import {
  capsForPlan,
  parsePlanId,
} from './gm/serverLedger.ts';
import {
  decideGmTurnBalanceGuard,
  insufficientBalanceResponse,
  isMissingRpcError,
  type PlayAccessRole,
} from './gm/gmTurnBalanceGuard.ts';

export interface GmTurnDebitOk {
  ok: true;
  skipped: boolean;
  fromPack: boolean;
  idempotencyKey: string;
}

export interface GmTurnDebitFail {
  ok: false;
  status: number;
  error: string;
}

function serviceClient() {
  const url = (Deno.env.get('SUPABASE_URL') ?? '').trim();
  const key = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '').trim();
  if (!url || !key) return null;
  return createClient(url, key);
}

function guardEnabled(): boolean {
  const raw = (Deno.env.get('GM_TURN_BALANCE_GUARD') ?? 'on').trim().toLowerCase();
  return raw !== 'off' && raw !== '0' && raw !== 'false';
}

async function readPlayAccess(
  admin: SupabaseClient,
  userId: string
): Promise<PlayAccessRole | null> {
  const { data } = await admin.from('profiles').select('play_access').eq('id', userId).maybeSingle();
  const v = String((data as { play_access?: string } | null)?.play_access ?? '');
  if (v === 'tester' || v === 'player' || v === 'staff' || v === 'admin') return v;
  return null;
}

async function readPlanId(
  admin: SupabaseClient,
  userId: string
): Promise<ReturnType<typeof parsePlanId>> {
  const { data } = await admin
    .from('subscriptions')
    .select('plan_id, tier, current_period_end')
    .eq('user_id', userId)
    .maybeSingle();
  const row = data as { plan_id?: string; tier?: string; current_period_end?: string | null } | null;
  const parsed = parsePlanId(row?.plan_id ?? row?.tier ?? 'free');
  const endRaw = row?.current_period_end;
  if (endRaw) {
    const end = Date.parse(String(endRaw));
    if (!Number.isNaN(end) && end <= Date.now()) return 'free';
  }
  return parsed;
}

export async function debitGmTurnIfNeeded(args: {
  mode: string;
  userId: string | null;
  privileged: boolean;
  clientApiKey?: string | null;
  playerInput?: string | null;
}): Promise<GmTurnDebitOk | GmTurnDebitFail> {
  const admin = serviceClient();
  const playAccess = admin && args.userId ? await readPlayAccess(admin, args.userId) : null;
  const decision = decideGmTurnBalanceGuard({
    mode: args.mode,
    userId: args.userId,
    privileged: args.privileged,
    playAccess,
    clientApiKey: args.clientApiKey,
    playerInput: args.playerInput,
    guardEnabled: guardEnabled(),
    rpcAvailable: !!admin,
  });
  if (decision.action === 'skip' || !admin || !args.userId) {
    return { ok: true, skipped: true, fromPack: false, idempotencyKey: '' };
  }

  const planId = await readPlanId(admin, args.userId);
  const caps = capsForPlan(planId);
  const idempotencyKey = `gm-turn:${args.userId}:${crypto.randomUUID()}`;
  const { data, error } = await admin.rpc('debit_turn_capacity', {
    p_user_id: args.userId,
    p_kind: 'text',
    p_amount: 1,
    p_daily_cap: caps.textDaily,
    p_week_cap: caps.memorableWeek,
    p_trial_cap: caps.illustratedTrial,
    p_idempotency_key: idempotencyKey,
  });

  if (error) {
    if (isMissingRpcError(error.message)) {
      return { ok: true, skipped: true, fromPack: false, idempotencyKey: '' };
    }
    return { ok: false, status: 503, error: 'Could not check turn balance. Try again.' };
  }

  const row = (data ?? {}) as { ok?: boolean; reason?: string; from_pack?: boolean };
  if (row.ok !== true) {
    if (row.reason === 'insufficient_balance') {
      const denied = insufficientBalanceResponse();
      return { ok: false, status: denied.status, error: denied.error };
    }
    return { ok: false, status: 503, error: 'Could not check turn balance. Try again.' };
  }

  return {
    ok: true,
    skipped: false,
    fromPack: row.from_pack === true,
    idempotencyKey,
  };
}

export async function refundGmTurnDebit(args: {
  userId: string | null;
  debit: GmTurnDebitOk;
}): Promise<void> {
  if (!args.userId || args.debit.skipped || !args.debit.idempotencyKey) return;
  const admin = serviceClient();
  if (!admin) return;
  await admin.rpc('refund_turn_capacity', {
    p_user_id: args.userId,
    p_kind: 'text',
    p_amount: 1,
    p_from_pack: args.debit.fromPack,
    p_idempotency_key: `refund:${args.debit.idempotencyKey}`,
  });
}
