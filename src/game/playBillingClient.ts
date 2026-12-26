/**
 * Android Digital Goods / Play Billing bridge (Brief 27).
 * Shop purchases never grant packs locally. UK English status copy.
 */

import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { TURN_PACKS, type TurnPackId } from '@/game/subscriptionTiers';
import {
  PLAY_BILLING_PENDING,
  PLAY_BILLING_SIGN_IN,
  PLAY_BILLING_UNCONFIGURED,
} from '@/game/playBilling';

export const PLAY_BILLING_UNAVAILABLE =
  'Google Play Billing is only available in the Android store build. Packs were not added.';
export const PLAY_BILLING_CANCELLED_CLIENT = 'This purchase was cancelled. Your balance was not changed.';
export const PLAY_BILLING_FAILED =
  'We could not complete this purchase. Your balance was not changed.';

const PLAY_METHOD = 'https://play.google.com/billing';

export interface DigitalGoodsServiceLike {
  getDetails(skus: string[]): Promise<Array<{ itemId: string }>>;
}

export interface PlayPurchaseDetails {
  purchaseToken?: string;
  itemId?: string;
}

export type PlayPurchaseOutcome =
  | { ok: true; duplicate: boolean; message: string }
  | { ok: false; pending: boolean; error: string };

type DigitalGoodsWindow = Window & {
  getDigitalGoodsService?: (method: string) => Promise<DigitalGoodsServiceLike>;
};

export function digitalGoodsAvailable(
  win: DigitalGoodsWindow | undefined = typeof window === 'undefined' ? undefined : window
): boolean {
  return typeof win?.getDigitalGoodsService === 'function';
}

export async function purchaseCapacityPack(args: {
  packId: TurnPackId;
  getService?: () => Promise<DigitalGoodsServiceLike>;
  pay?: (sku: string) => Promise<PlayPurchaseDetails>;
  verify?: (productId: string, purchaseToken: string) => Promise<PlayPurchaseOutcome>;
}): Promise<PlayPurchaseOutcome> {
  const pack = TURN_PACKS[args.packId];
  if (!pack?.shopLive) {
    return { ok: false, pending: false, error: 'That pack is not on sale yet.' };
  }

  if (!supabase || !isSupabaseConfigured) {
    return { ok: false, pending: false, error: PLAY_BILLING_UNCONFIGURED };
  }
  const { data } = await supabase.auth.getUser();
  if (!data.user) {
    return { ok: false, pending: false, error: PLAY_BILLING_SIGN_IN };
  }

  const getService =
    args.getService
    ?? (async () => {
      const win = window as DigitalGoodsWindow;
      if (!digitalGoodsAvailable(win) || !win.getDigitalGoodsService) {
        throw new Error('no-dga');
      }
      return win.getDigitalGoodsService(PLAY_METHOD);
    });

  let service: DigitalGoodsServiceLike;
  try {
    service = await getService();
  } catch {
    return { ok: false, pending: false, error: PLAY_BILLING_UNAVAILABLE };
  }

  try {
    const details = await service.getDetails([pack.id]);
    if (!details.some((d) => d.itemId === pack.id)) {
      return { ok: false, pending: false, error: PLAY_BILLING_UNAVAILABLE };
    }
  } catch {
    return { ok: false, pending: false, error: PLAY_BILLING_UNAVAILABLE };
  }

  const pay =
    args.pay
    ?? (async (sku: string) => {
      const request = new PaymentRequest(
        [{ supportedMethods: PLAY_METHOD, data: { sku } }],
        { total: { label: pack.name, amount: { currency: 'GBP', value: pack.priceGbp.toFixed(2) } } }
      );
      const response = await request.show();
      const detailsJson = (response.details ?? {}) as PlayPurchaseDetails;
      await response.complete('success');
      return detailsJson;
    });

  let paid: PlayPurchaseDetails;
  try {
    paid = await pay(pack.id);
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'AbortError') {
      return { ok: false, pending: false, error: PLAY_BILLING_CANCELLED_CLIENT };
    }
    return { ok: false, pending: false, error: PLAY_BILLING_FAILED };
  }

  const token = String(paid.purchaseToken ?? '').trim();
  if (token.length < 8) {
    return { ok: false, pending: false, error: PLAY_BILLING_FAILED };
  }

  const verify = args.verify ?? verifyPlayPurchaseOnServer;
  return verify(pack.id, token);
}

export async function verifyPlayPurchaseOnServer(
  productId: string,
  purchaseToken: string
): Promise<PlayPurchaseOutcome> {
  if (!supabase || !isSupabaseConfigured) {
    return { ok: false, pending: false, error: PLAY_BILLING_UNCONFIGURED };
  }
  const session = (await supabase.auth.getSession()).data.session;
  if (!session?.access_token) {
    return { ok: false, pending: false, error: PLAY_BILLING_SIGN_IN };
  }
  const base = String(import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/$/, '');
  const res = await fetch(`${base}/functions/v1/verify-play-purchase`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? ''),
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify({ productId, purchaseToken }),
  });
  const payload = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    duplicate?: boolean;
    pending?: boolean;
    error?: string;
  };
  if (res.status === 202 || payload.pending) {
    return { ok: false, pending: true, error: payload.error ?? PLAY_BILLING_PENDING };
  }
  if (!res.ok || payload.ok !== true) {
    return {
      ok: false,
      pending: false,
      error: payload.error ?? PLAY_BILLING_FAILED,
    };
  }
  return {
    ok: true,
    duplicate: payload.duplicate === true,
    message: payload.duplicate
      ? 'This purchase was already added to your pack balance.'
      : 'Pack added to your balance. Packs never expire.',
  };
}
