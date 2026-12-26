/**
 * Google Play Developer API client (Brief 27). Hand-authored edge helper.
 * Uses a service-account JSON from env. Never logs the JSON or purchase tokens.
 */
import type { PlayDeveloperClient, PlayProductPurchase } from './gm/playBilling.ts';

interface ServiceAccount {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

function parseServiceAccount(raw: string): ServiceAccount | null {
  try {
    const parsed = JSON.parse(raw) as ServiceAccount;
    if (!parsed.client_email || !parsed.private_key) return null;
    return parsed;
  } catch {
    return null;
  }
}

function pemToPkcs8(pem: string): ArrayBuffer {
  const b64 = pem.replace(/-----BEGIN [^-]+-----/g, '').replace(/-----END [^-]+-----/g, '').replace(/\s+/g, '');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

function b64url(data: ArrayBuffer | string): string {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function serviceAccountToken(account: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64url(
    JSON.stringify({
      iss: account.client_email,
      scope: 'https://www.googleapis.com/auth/androidpublisher',
      aud: account.token_uri || 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );
  const unsigned = `${header}.${claim}`;
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToPkcs8(account.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));
  const jwt = `${unsigned}.${b64url(sig)}`;
  const tokenUri = account.token_uri || 'https://oauth2.googleapis.com/token';
  const res = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${encodeURIComponent(jwt)}`,
  });
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error('play_token_failed');
  }
  const body = (await res.json()) as { access_token?: string };
  if (!body.access_token) throw new Error('play_token_missing');
  return body.access_token;
}

export function createPlayDeveloperClient(serviceAccountJson: string): PlayDeveloperClient | null {
  const parsed = parseServiceAccount(serviceAccountJson);
  if (!parsed) return null;
  const account: ServiceAccount = parsed;
  let cached: { token: string; exp: number } | null = null;

  async function token(): Promise<string> {
    if (cached && cached.exp > Date.now() + 30_000) return cached.token;
    const access = await serviceAccountToken(account);
    cached = { token: access, exp: Date.now() + 50 * 60_000 };
    return access;
  }

  return {
    async getProductPurchase(packageName, productId, purchaseToken) {
      const access = await token();
      const url =
        `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/`
        + `${encodeURIComponent(packageName)}/purchases/products/`
        + `${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}`;
      const res = await fetch(url, { headers: { Authorization: `Bearer ${access}` } });
      if (!res.ok) {
        await res.body?.cancel();
        throw new Error('play_verify_failed');
      }
      return (await res.json()) as PlayProductPurchase;
    },
    async acknowledgeProduct(packageName, productId, purchaseToken) {
      const access = await token();
      const url =
        `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/`
        + `${encodeURIComponent(packageName)}/purchases/products/`
        + `${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}:acknowledge`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (!res.ok) {
        await res.body?.cancel();
        throw new Error('play_ack_failed');
      }
      await res.body?.cancel();
    },
  };
}
