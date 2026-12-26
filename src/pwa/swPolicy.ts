/**
 * Service-worker cache policy. `public/sw.js` is the runtime copy because a
 * classic worker cannot import TypeScript. Keep the two in lockstep; the PWA
 * tests fail if the exclusion lists drift.
 */

export const SW_CACHE_VERSION = 'sgm-pwa-v1';
export const SW_SHELL_CACHE = `${SW_CACHE_VERSION}-shell`;
export const SW_STATIC_CACHE = `${SW_CACHE_VERSION}-static`;

export const SW_SHELL_URLS = [
  '/',
  '/index.html',
  '/offline.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-192.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
  '/icons/icon.svg',
  '/icons/icon-maskable.svg',
] as const;

/** Path prefixes that must never be written to Cache Storage. */
export const SW_NETWORK_ONLY_PATH_PREFIXES = [
  '/functions/',
  '/auth/',
  '/rest/',
  '/realtime/',
  '/storage/v1/',
] as const;

/** Host fragments that must never be cached (APIs and identity). */
export const SW_NETWORK_ONLY_HOST_FRAGMENTS = [
  'supabase.co',
  'supabase.in',
  'openrouter.ai',
  'googleapis.com',
  'googleusercontent.com',
  'accounts.google.com',
] as const;

export const SW_NETWORK_FIRST_PATHS = ['/version.json', '/sw.js', '/manifest.webmanifest'] as const;

export type SwCacheStrategy = 'network-only' | 'network-first' | 'stale-while-revalidate' | 'navigate';

export type SwRequestLike = {
  method?: string;
  url: string;
  headers?: { get(name: string): string | null } | Record<string, string | undefined>;
  destination?: string;
  mode?: string;
};

function headerValue(headers: SwRequestLike['headers'], name: string): string | null {
  if (!headers) return null;
  if (typeof (headers as { get?: unknown }).get === 'function') {
    return (headers as { get(name: string): string | null }).get(name);
  }
  const rec = headers as Record<string, string | undefined>;
  const direct = rec[name] ?? rec[name.toLowerCase()];
  return direct ?? null;
}

export function parseRequestUrl(raw: string, base = 'https://synapticgm.local'): URL | null {
  try {
    return new URL(raw, base);
  } catch {
    return null;
  }
}

export function isNetworkOnlyRequest(request: SwRequestLike, pageOrigin: string): boolean {
  const method = (request.method ?? 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') return true;

  const url = parseRequestUrl(request.url, pageOrigin);
  if (!url) return true;

  if (url.origin !== pageOrigin) return true;

  const auth = headerValue(request.headers, 'Authorization') ?? headerValue(request.headers, 'authorization');
  if (auth && auth.trim()) return true;

  const path = url.pathname;
  if (SW_NETWORK_ONLY_PATH_PREFIXES.some((prefix) => path === prefix.slice(0, -1) || path.startsWith(prefix))) {
    return true;
  }

  const host = url.hostname.toLowerCase();
  if (SW_NETWORK_ONLY_HOST_FRAGMENTS.some((frag) => host === frag || host.endsWith(`.${frag}`) || host.includes(frag))) {
    return true;
  }

  return false;
}

export function cacheStrategyFor(request: SwRequestLike, pageOrigin: string): SwCacheStrategy {
  if (isNetworkOnlyRequest(request, pageOrigin)) return 'network-only';

  const url = parseRequestUrl(request.url, pageOrigin);
  if (!url) return 'network-only';

  if (request.mode === 'navigate' || request.destination === 'document') return 'navigate';

  if (SW_NETWORK_FIRST_PATHS.some((path) => url.pathname === path)) return 'network-first';

  return 'stale-while-revalidate';
}

export function isHashedStaticAsset(pathname: string): boolean {
  return (
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/icons/') ||
    pathname.startsWith('/fonts/') ||
    pathname.startsWith('/themes/') ||
    pathname.startsWith('/maps/') ||
    pathname.startsWith('/backgrounds/') ||
    /\.(?:js|css|woff2?|ttf|otf|png|jpe?g|webp|svg|gif|ico)$/i.test(pathname)
  );
}
