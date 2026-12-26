import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      getUser: vi.fn(async () => ({ data: { user: { id: 'user-1' } } })),
      getSession: vi.fn(async () => ({ data: { session: { access_token: 'tok' } } })),
    },
  },
}));

import { purchaseCapacityPack, PLAY_BILLING_UNAVAILABLE } from './playBillingClient';

describe('playBillingClient', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('does not grant a pack when Digital Goods is unavailable', async () => {
    const result = await purchaseCapacityPack({
      packId: 'text_15',
      getService: async () => {
        throw new Error('no-dga');
      },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe(PLAY_BILLING_UNAVAILABLE);
  });

  it('verifies a Play token and reports a pending purchase', async () => {
    const pending = await purchaseCapacityPack({
      packId: 'text_15',
      getService: async () => ({
        getDetails: async () => [{ itemId: 'text_15' }],
      }),
      pay: async () => ({ purchaseToken: 'purchase-token-1', itemId: 'text_15' }),
      verify: async () => ({
        ok: false,
        pending: true,
        error: 'Purchase pending. The pack will be added when Google confirms payment.',
      }),
    });
    expect(pending.ok).toBe(false);
    if (!pending.ok) expect(pending.pending).toBe(true);
  });

  it('returns the verified grant message on success', async () => {
    const result = await purchaseCapacityPack({
      packId: 'text_15',
      getService: async () => ({
        getDetails: async () => [{ itemId: 'text_15' }],
      }),
      pay: async () => ({ purchaseToken: 'purchase-token-2', itemId: 'text_15' }),
      verify: async () => ({
        ok: true,
        duplicate: false,
        message: 'Pack added to your balance. Packs never expire.',
      }),
    });
    expect(result).toEqual({
      ok: true,
      duplicate: false,
      message: 'Pack added to your balance. Packs never expire.',
    });
  });
});
