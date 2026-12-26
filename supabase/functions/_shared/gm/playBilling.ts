/**
 * Google Play purchase verification (Brief 27).
 * Mockable Play Developer API client; fail-closed when credentials are absent.
 * Never logs tokens or service-account JSON.
 */

import { packGrantForSku, type PackGrant } from './serverLedger.ts';

export const PLAY_BILLING_UNCONFIGURED =
  'Play Billing is not configured yet. Your balance was not changed.';
export const PLAY_BILLING_PENDING =
  'Purchase pending. The pack will be added when Google confirms payment.';
export const PLAY_BILLING_CANCELLED = 'This purchase was cancelled. Your balance was not changed.';
export const PLAY_BILLING_INVALID =
  'We could not verify this purchase. Your balance was not changed.';
export const PLAY_BILLING_SIGN_IN = 'Sign in to buy a pack.';
export const PLAY_BILLING_UNKNOWN_SKU = 'That pack is not sold on Google Play.';

/** Play purchases.products.purchaseState */
export const PLAY_PURCHASE_STATE_PURCHASED = 0;
export const PLAY_PURCHASE_STATE_CANCELLED = 1;
export const PLAY_PURCHASE_STATE_PENDING = 2;

export interface PlayProductPurchase {
  purchaseState?: number;
  acknowledgementState?: number;
  consumptionState?: number;
  orderId?: string;
  productId?: string;
}

export interface PlayDeveloperClient {
  getProductPurchase(
    packageName: string,
    productId: string,
    purchaseToken: string
  ): Promise<PlayProductPurchase>;
  acknowledgeProduct(packageName: string, productId: string, purchaseToken: string): Promise<void>;
}

export interface PlayBillingEnv {
  packageName: string;
  serviceAccountJson: string;
}

export interface PlayGrantStore {
  grantVerifiedPurchase(args: {
    userId: string;
    purchaseToken: string;
    productId: string;
    orderId: string | null;
    grant: PackGrant;
    payload: Record<string, unknown>;
  }): Promise<{ ok: boolean; duplicate: boolean; reason?: string }>;
  markAcknowledged(purchaseToken: string): Promise<void>;
}

export type PlayVerifyResult =
  | { ok: true; duplicate: boolean; pending?: false; grant: PackGrant }
  | { ok: false; pending: boolean; status: number; error: string };

export function readPlayBillingEnv(env: {
  packageName?: string | null;
  serviceAccountJson?: string | null;
}): PlayBillingEnv | null {
  const packageName = String(env.packageName ?? '').trim();
  const serviceAccountJson = String(env.serviceAccountJson ?? '').trim();
  if (!packageName || !serviceAccountJson) return null;
  return { packageName, serviceAccountJson };
}

export function playBillingConfigured(env: {
  packageName?: string | null;
  serviceAccountJson?: string | null;
}): boolean {
  return readPlayBillingEnv(env) !== null;
}

export async function verifyAndGrantPlayPurchase(args: {
  userId: string | null;
  productId: string;
  purchaseToken: string;
  env: { packageName?: string | null; serviceAccountJson?: string | null };
  play: PlayDeveloperClient | null;
  store: PlayGrantStore;
}): Promise<PlayVerifyResult> {
  if (!args.userId) {
    return { ok: false, pending: false, status: 401, error: PLAY_BILLING_SIGN_IN };
  }
  const configured = readPlayBillingEnv(args.env);
  if (!configured || !args.play) {
    return { ok: false, pending: false, status: 503, error: PLAY_BILLING_UNCONFIGURED };
  }

  const productId = args.productId.trim();
  const purchaseToken = args.purchaseToken.trim();
  if (!productId || purchaseToken.length < 8) {
    return { ok: false, pending: false, status: 400, error: PLAY_BILLING_INVALID };
  }

  const grant = packGrantForSku(productId);
  if (!grant || (grant.text <= 0 && grant.illustrated <= 0 && grant.memorable <= 0)) {
    return { ok: false, pending: false, status: 400, error: PLAY_BILLING_UNKNOWN_SKU };
  }

  let purchase: PlayProductPurchase;
  try {
    purchase = await args.play.getProductPurchase(configured.packageName, productId, purchaseToken);
  } catch {
    return { ok: false, pending: false, status: 502, error: PLAY_BILLING_INVALID };
  }

  const state = Number(purchase.purchaseState);
  if (state === PLAY_PURCHASE_STATE_PENDING) {
    return { ok: false, pending: true, status: 202, error: PLAY_BILLING_PENDING };
  }
  if (state === PLAY_PURCHASE_STATE_CANCELLED) {
    return { ok: false, pending: false, status: 409, error: PLAY_BILLING_CANCELLED };
  }
  if (state !== PLAY_PURCHASE_STATE_PURCHASED) {
    return { ok: false, pending: false, status: 409, error: PLAY_BILLING_INVALID };
  }

  const granted = await args.store.grantVerifiedPurchase({
    userId: args.userId,
    purchaseToken,
    productId,
    orderId: purchase.orderId ?? null,
    grant,
    payload: {
      purchaseState: purchase.purchaseState ?? null,
      acknowledgementState: purchase.acknowledgementState ?? null,
      orderId: purchase.orderId ?? null,
    },
  });
  if (!granted.ok) {
    return {
      ok: false,
      pending: false,
      status: 409,
      error: granted.reason === 'receipt_owned_by_other_user'
        ? PLAY_BILLING_INVALID
        : PLAY_BILLING_INVALID,
    };
  }

  if (purchase.acknowledgementState !== 1) {
    try {
      await args.play.acknowledgeProduct(configured.packageName, productId, purchaseToken);
      await args.store.markAcknowledged(purchaseToken);
    } catch {
      // Credit already granted; acknowledgement can retry. Do not reverse the grant.
    }
  } else {
    await args.store.markAcknowledged(purchaseToken);
  }

  return { ok: true, duplicate: granted.duplicate, grant };
}
