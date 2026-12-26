import { describe, expect, it, vi } from 'vitest';
import {
  PLAY_BILLING_CANCELLED,
  PLAY_BILLING_PENDING,
  PLAY_BILLING_UNCONFIGURED,
  PLAY_PURCHASE_STATE_CANCELLED,
  PLAY_PURCHASE_STATE_PENDING,
  PLAY_PURCHASE_STATE_PURCHASED,
  verifyAndGrantPlayPurchase,
  type PlayDeveloperClient,
  type PlayGrantStore,
} from './playBilling';

function memoryStore(): PlayGrantStore & { grants: string[] } {
  const seen = new Set<string>();
  const grants: string[] = [];
  return {
    grants,
    async grantVerifiedPurchase(args) {
      if (seen.has(args.purchaseToken)) return { ok: true, duplicate: true };
      seen.add(args.purchaseToken);
      grants.push(args.purchaseToken);
      return { ok: true, duplicate: false };
    },
    async markAcknowledged() {},
  };
}

function playClient(purchaseState: number, ack = 0): PlayDeveloperClient {
  return {
    getProductPurchase: vi.fn(async () => ({
      purchaseState,
      acknowledgementState: ack,
      orderId: 'GPA.1',
    })),
    acknowledgeProduct: vi.fn(async () => {}),
  };
}

const configured = {
  packageName: 'com.synapticgm.app',
  serviceAccountJson: '{"client_email":"x","private_key":"y"}',
};

describe('playBilling', () => {
  it('fails closed when Play credentials are not configured', async () => {
    const result = await verifyAndGrantPlayPurchase({
      userId: 'user-1',
      productId: 'text_15',
      purchaseToken: 'token-1234',
      env: { packageName: '', serviceAccountJson: '' },
      play: playClient(PLAY_PURCHASE_STATE_PURCHASED),
      store: memoryStore(),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(503);
      expect(result.error).toBe(PLAY_BILLING_UNCONFIGURED);
    }
  });

  it('does not credit a pending purchase', async () => {
    const store = memoryStore();
    const result = await verifyAndGrantPlayPurchase({
      userId: 'user-1',
      productId: 'text_15',
      purchaseToken: 'token-pending',
      env: configured,
      play: playClient(PLAY_PURCHASE_STATE_PENDING),
      store,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.pending).toBe(true);
      expect(result.error).toBe(PLAY_BILLING_PENDING);
    }
    expect(store.grants).toEqual([]);
  });

  it('does not credit a cancelled purchase', async () => {
    const store = memoryStore();
    const result = await verifyAndGrantPlayPurchase({
      userId: 'user-1',
      productId: 'text_15',
      purchaseToken: 'token-cancel',
      env: configured,
      play: playClient(PLAY_PURCHASE_STATE_CANCELLED),
      store,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe(PLAY_BILLING_CANCELLED);
    expect(store.grants).toEqual([]);
  });

  it('credits once and treats a second verify as a duplicate', async () => {
    const store = memoryStore();
    const play = playClient(PLAY_PURCHASE_STATE_PURCHASED);
    const first = await verifyAndGrantPlayPurchase({
      userId: 'user-1',
      productId: 'text_15',
      purchaseToken: 'token-ok-99',
      env: configured,
      play,
      store,
    });
    expect(first.ok).toBe(true);
    if (first.ok) expect(first.duplicate).toBe(false);
    expect(play.acknowledgeProduct).toHaveBeenCalledOnce();

    const second = await verifyAndGrantPlayPurchase({
      userId: 'user-1',
      productId: 'text_15',
      purchaseToken: 'token-ok-99',
      env: configured,
      play,
      store,
    });
    expect(second.ok).toBe(true);
    if (second.ok) expect(second.duplicate).toBe(true);
    expect(store.grants).toEqual(['token-ok-99']);
  });

  it('rejects an unknown product id without calling Play', async () => {
    const play = playClient(PLAY_PURCHASE_STATE_PURCHASED);
    const result = await verifyAndGrantPlayPurchase({
      userId: 'user-1',
      productId: 'not_a_pack',
      purchaseToken: 'token-ok-99',
      env: configured,
      play,
      store: memoryStore(),
    });
    expect(result.ok).toBe(false);
    expect(play.getProductPurchase).not.toHaveBeenCalled();
  });
});
