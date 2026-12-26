/** Fake signed-in session for Playwright. Never a real account. */

export const E2E_SUPABASE_URL = 'https://e2e.supabase.co';
export const E2E_SUPABASE_ANON_KEY = 'e2e-anon-key';
export const E2E_STORAGE_KEY = 'sb-e2e-auth-token';

export const E2E_USER = {
  id: '00000000-0000-4000-8000-0000000000e2',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'e2e@synapticgm.test',
  email_confirmed_at: '2026-01-01T00:00:00.000Z',
  phone: '',
  confirmed_at: '2026-01-01T00:00:00.000Z',
  last_sign_in_at: '2026-01-01T00:00:00.000Z',
  app_metadata: { provider: 'google', providers: ['google'] },
  user_metadata: { full_name: 'E2E Player', name: 'E2E Player' },
  identities: [],
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  is_anonymous: false,
};

export function fakeAccessToken(): string {
  const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      sub: E2E_USER.id,
      role: 'authenticated',
      email: E2E_USER.email,
      exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24,
    }),
  ).toString('base64url');
  return `${header}.${payload}.e2e`;
}

export function fakeSession() {
  const access_token = fakeAccessToken();
  return {
    access_token,
    refresh_token: 'e2e-refresh-token',
    expires_in: 60 * 60 * 24,
    expires_at: Math.floor(Date.now() / 1000) + 60 * 60 * 24,
    token_type: 'bearer',
    user: E2E_USER,
  };
}
