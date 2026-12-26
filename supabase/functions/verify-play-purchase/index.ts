/**
 * Verify a Google Play product purchase and credit the server pack ledger.
 * Secrets: GOOGLE_PLAY_PACKAGE_NAME, GOOGLE_PLAY_SERVICE_ACCOUNT_JSON, SUPABASE_SERVICE_ROLE_KEY
 * Fail-closed (503) when Play credentials are not configured. Never logs tokens.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeadersFor } from '../_shared/gmTurnAccess.ts';
import { verifiedAuthUser } from '../_shared/authUser.ts';
import { createPlayDeveloperClient } from '../_shared/playDeveloperApi.ts';
import {
  playBillingConfigured,
  verifyAndGrantPlayPurchase,
  type PlayGrantStore,
} from '../_shared/gm/playBilling.ts';

function json(req: Request, body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeadersFor(req) },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    const cors = corsHeadersFor(req);
    return cors['Access-Control-Allow-Origin']
      ? new Response(null, { status: 204, headers: cors })
      : new Response(null, { status: 403, headers: { Vary: 'Origin' } });
  }
  if (req.method !== 'POST') return json(req, { error: 'Method not allowed' }, 405);

  const user = await verifiedAuthUser(req);
  const env = {
    packageName: Deno.env.get('GOOGLE_PLAY_PACKAGE_NAME'),
    serviceAccountJson: Deno.env.get('GOOGLE_PLAY_SERVICE_ACCOUNT_JSON'),
  };
  if (!playBillingConfigured(env)) {
    const result = await verifyAndGrantPlayPurchase({
      userId: user?.id ?? null,
      productId: '',
      purchaseToken: '',
      env,
      play: null,
      store: {
        grantVerifiedPurchase: async () => ({ ok: false, duplicate: false }),
        markAcknowledged: async () => {},
      },
    });
    if (!result.ok) return json(req, { ok: false, pending: result.pending, error: result.error }, result.status);
  }

  const body = (await req.json().catch(() => ({}))) as { productId?: unknown; purchaseToken?: unknown };
  const productId = String(body.productId ?? '');
  const purchaseToken = String(body.purchaseToken ?? '');

  const supabaseUrl = (Deno.env.get('SUPABASE_URL') ?? '').trim();
  const serviceKey = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '').trim();
  if (!supabaseUrl || !serviceKey) {
    return json(req, { ok: false, error: 'Play Billing is not configured yet. Your balance was not changed.' }, 503);
  }

  const admin = createClient(supabaseUrl, serviceKey);
  const store: PlayGrantStore = {
    async grantVerifiedPurchase(args) {
      const { data, error } = await admin.rpc('grant_play_purchase', {
        p_user_id: args.userId,
        p_purchase_token: args.purchaseToken,
        p_product_id: args.productId,
        p_order_id: args.orderId,
        p_text: args.grant.text,
        p_illustrated: args.grant.illustrated,
        p_memorable: args.grant.memorable,
        p_payload: args.payload,
      });
      if (error) return { ok: false, duplicate: false, reason: error.message };
      const row = (data ?? {}) as { ok?: boolean; duplicate?: boolean; reason?: string };
      return { ok: row.ok === true, duplicate: row.duplicate === true, reason: row.reason };
    },
    async markAcknowledged(purchaseToken) {
      await admin.rpc('mark_play_purchase_acknowledged', { p_purchase_token: purchaseToken });
    },
  };

  const play = env.serviceAccountJson
    ? createPlayDeveloperClient(String(env.serviceAccountJson))
    : null;

  const result = await verifyAndGrantPlayPurchase({
    userId: user?.id ?? null,
    productId,
    purchaseToken,
    env,
    play,
    store,
  });

  if (!result.ok) {
    return json(req, { ok: false, pending: result.pending, error: result.error }, result.status);
  }
  return json(req, { ok: true, duplicate: result.duplicate, grant: result.grant });
});
