import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  SW_NETWORK_ONLY_HOST_FRAGMENTS,
  SW_NETWORK_ONLY_PATH_PREFIXES,
  cacheStrategyFor,
  isNetworkOnlyRequest,
} from '../../pwa/swPolicy';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const SW_PATH = resolve(ROOT, 'public/sw.js');
const ORIGIN = 'https://www.synapticgm.com';

type SwPolicy = {
  SW_NETWORK_ONLY_PATH_PREFIXES: string[];
  SW_NETWORK_ONLY_HOST_FRAGMENTS: string[];
  isNetworkOnlyRequest: (request: { method?: string; url: string; headers?: { get(name: string): string | null } }, origin: string) => boolean;
  cacheStrategyFor: (request: { method?: string; url: string; mode?: string; destination?: string }, origin: string) => string;
};

function loadServiceWorkerPolicy(): SwPolicy {
  const source = readFileSync(SW_PATH, 'utf8');
  const sandbox: Record<string, unknown> = {
    self: {
      location: { origin: ORIGIN },
      addEventListener() {},
      skipWaiting() {},
      clients: { claim() {} },
    },
    caches: {
      open: async () => ({ addAll: async () => undefined, put: async () => undefined, match: async () => undefined }),
      keys: async () => [],
      delete: async () => true,
      match: async () => undefined,
    },
    fetch: async () => new Response('ok'),
    URL,
    Response,
    Promise,
  };
  vm.runInNewContext(source, sandbox, { filename: 'sw.js' });
  const policy = (sandbox.self as { __SGM_PWA_POLICY__?: SwPolicy }).__SGM_PWA_POLICY__;
  if (!policy) throw new Error('sw.js did not export __SGM_PWA_POLICY__');
  return policy;
}

describe('PWA service worker routes', () => {
  it('keeps public/sw.js exclusion lists in lockstep with swPolicy.ts', () => {
    const runtime = loadServiceWorkerPolicy();
    expect(runtime.SW_NETWORK_ONLY_PATH_PREFIXES).toEqual([...SW_NETWORK_ONLY_PATH_PREFIXES]);
    expect(runtime.SW_NETWORK_ONLY_HOST_FRAGMENTS).toEqual([...SW_NETWORK_ONLY_HOST_FRAGMENTS]);
  });

  it('never caches API POSTs, Supabase, OpenRouter, or authorised requests', () => {
    const cases = [
      { method: 'POST', url: `${ORIGIN}/functions/v1/gm-turn` },
      { method: 'GET', url: `${ORIGIN}/functions/v1/gm-turn` },
      { method: 'POST', url: 'https://xyz.supabase.co/auth/v1/token' },
      { method: 'GET', url: 'https://xyz.supabase.co/rest/v1/saves' },
      { method: 'POST', url: 'https://openrouter.ai/api/v1/chat/completions' },
      {
        method: 'GET',
        url: `${ORIGIN}/assets/index.js`,
        headers: { get: (name: string) => (name.toLowerCase() === 'authorization' ? 'Bearer secret' : null) },
      },
    ];

    const runtime = loadServiceWorkerPolicy();
    for (const request of cases) {
      expect(isNetworkOnlyRequest(request, ORIGIN), JSON.stringify(request)).toBe(true);
      expect(runtime.isNetworkOnlyRequest(request, ORIGIN), JSON.stringify(request)).toBe(true);
      expect(cacheStrategyFor(request, ORIGIN)).toBe('network-only');
    }
  });

  it('uses stale-while-revalidate for same-origin static assets and network-first for version stamps', () => {
    expect(cacheStrategyFor({ method: 'GET', url: `${ORIGIN}/assets/index-abc.js` }, ORIGIN)).toBe(
      'stale-while-revalidate',
    );
    expect(cacheStrategyFor({ method: 'GET', url: `${ORIGIN}/icons/icon-192.png` }, ORIGIN)).toBe(
      'stale-while-revalidate',
    );
    expect(cacheStrategyFor({ method: 'GET', url: `${ORIGIN}/version.json` }, ORIGIN)).toBe('network-first');
    expect(cacheStrategyFor({ method: 'GET', url: `${ORIGIN}/play`, mode: 'navigate' }, ORIGIN)).toBe('navigate');
  });

  it('does not treat a normal same-origin GET of the shell as network-only', () => {
    expect(isNetworkOnlyRequest({ method: 'GET', url: `${ORIGIN}/index.html` }, ORIGIN)).toBe(false);
  });
});
