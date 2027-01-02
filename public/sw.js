/* Synaptic GM service worker — keep in lockstep with src/pwa/swPolicy.ts */
/* global self, caches, fetch, URL, Response */

const SW_CACHE_VERSION = 'sgm-pwa-v1';
const SW_SHELL_CACHE = SW_CACHE_VERSION + '-shell';
const SW_STATIC_CACHE = SW_CACHE_VERSION + '-static';

const SW_SHELL_URLS = [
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
];

const SW_NETWORK_ONLY_PATH_PREFIXES = [
  '/functions/',
  '/auth/',
  '/rest/',
  '/realtime/',
  '/storage/v1/',
];

const SW_NETWORK_ONLY_HOST_FRAGMENTS = [
  'supabase.co',
  'supabase.in',
  'openrouter.ai',
  'googleapis.com',
  'googleusercontent.com',
  'accounts.google.com',
];

const SW_NETWORK_FIRST_PATHS = ['/version.json', '/sw.js', '/manifest.webmanifest'];

function headerValue(headers, name) {
  if (!headers) return null;
  if (typeof headers.get === 'function') return headers.get(name);
  return headers[name] || headers[name.toLowerCase()] || null;
}

function parseRequestUrl(raw, base) {
  try {
    return new URL(raw, base);
  } catch {
    return null;
  }
}

function isNetworkOnlyRequest(request, pageOrigin) {
  const method = String(request.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') return true;

  const url = parseRequestUrl(request.url, pageOrigin);
  if (!url) return true;
  if (url.origin !== pageOrigin) return true;

  const auth = headerValue(request.headers, 'Authorization') || headerValue(request.headers, 'authorization');
  if (auth && String(auth).trim()) return true;

  const path = url.pathname;
  for (let i = 0; i < SW_NETWORK_ONLY_PATH_PREFIXES.length; i++) {
    const prefix = SW_NETWORK_ONLY_PATH_PREFIXES[i];
    if (path === prefix.slice(0, -1) || path.indexOf(prefix) === 0) return true;
  }

  const host = url.hostname.toLowerCase();
  for (let j = 0; j < SW_NETWORK_ONLY_HOST_FRAGMENTS.length; j++) {
    const frag = SW_NETWORK_ONLY_HOST_FRAGMENTS[j];
    if (host === frag || host.slice(-(frag.length + 1)) === '.' + frag || host.indexOf(frag) !== -1) return true;
  }

  return false;
}

function cacheStrategyFor(request, pageOrigin) {
  if (isNetworkOnlyRequest(request, pageOrigin)) return 'network-only';
  const url = parseRequestUrl(request.url, pageOrigin);
  if (!url) return 'network-only';
  if (request.mode === 'navigate' || request.destination === 'document') return 'navigate';
  for (let i = 0; i < SW_NETWORK_FIRST_PATHS.length; i++) {
    if (url.pathname === SW_NETWORK_FIRST_PATHS[i]) return 'network-first';
  }
  return 'stale-while-revalidate';
}

function isHashedStaticAsset(pathname) {
  return (
    pathname.indexOf('/assets/') === 0 ||
    pathname.indexOf('/icons/') === 0 ||
    pathname.indexOf('/fonts/') === 0 ||
    pathname.indexOf('/themes/') === 0 ||
    pathname.indexOf('/maps/') === 0 ||
    pathname.indexOf('/backgrounds/') === 0 ||
    /\.(?:js|css|woff2?|ttf|otf|png|jpe?g|webp|svg|gif|ico)$/i.test(pathname)
  );
}

self.__SGM_PWA_POLICY__ = {
  SW_CACHE_VERSION,
  SW_SHELL_CACHE,
  SW_STATIC_CACHE,
  SW_SHELL_URLS,
  SW_NETWORK_ONLY_PATH_PREFIXES,
  SW_NETWORK_ONLY_HOST_FRAGMENTS,
  SW_NETWORK_FIRST_PATHS,
  isNetworkOnlyRequest,
  cacheStrategyFor,
  isHashedStaticAsset,
};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SW_SHELL_CACHE).then((cache) => cache.addAll(SW_SHELL_URLS)).then(() => undefined),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.indexOf('sgm-pwa-') === 0 && key.indexOf(SW_CACHE_VERSION) !== 0)
          .map((key) => caches.delete(key)),
      ),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

async function networkFirst(request) {
  try {
    const fresh = await fetch(request);
    return fresh;
  } catch {
    const cached = await caches.match(request);
    if (cached) return cached;
    throw new Error('offline');
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(SW_STATIC_CACHE);
  const cached = await cache.match(request);
  const fetching = fetch(request)
    .then((response) => {
      if (response && response.ok && response.type === 'basic') {
        cache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => null);
  if (cached) {
    void fetching;
    return cached;
  }
  const fresh = await fetching;
  if (fresh) return fresh;
  throw new Error('offline');
}

async function handleNavigate(request) {
  try {
    const fresh = await fetch(request);
    if (fresh && fresh.ok) {
      const cache = await caches.open(SW_SHELL_CACHE);
      cache.put('/index.html', fresh.clone());
    }
    return fresh;
  } catch {
    const cached = (await caches.match(request)) || (await caches.match('/index.html')) || (await caches.match('/'));
    if (cached) return cached;
    const offline = await caches.match('/offline.html');
    if (offline) return offline;
    return new Response(
      '<!doctype html><html lang="en-GB"><meta charset="utf-8"><title>Synaptic GM — offline</title><body style="background:#020617;color:#e2e8f0;font-family:Georgia,serif;padding:2rem"><h1>You are offline</h1><p>Reconnect to continue your story. Your last save stays on this device.</p></body></html>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
    );
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const origin = self.location.origin;
  const strategy = cacheStrategyFor(request, origin);

  if (strategy === 'network-only') {
    event.respondWith(
      fetch(request).catch(() => {
        if (request.mode === 'navigate') {
          return caches.match('/offline.html').then((page) => page || new Response('You are offline.', { status: 503 }));
        }
        return new Response(JSON.stringify({ error: 'offline', message: 'You are offline. Live turns need a connection.' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
        });
      }),
    );
    return;
  }

  if (strategy === 'navigate') {
    event.respondWith(handleNavigate(request));
    return;
  }

  if (strategy === 'network-first') {
    event.respondWith(
      networkFirst(request).catch(() => caches.match('/offline.html').then((page) => page || new Response('You are offline.', { status: 503 }))),
    );
    return;
  }

  const url = parseRequestUrl(request.url, origin);
  if (url && isHashedStaticAsset(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request).catch(() => caches.match(request).then((hit) => hit || fetch(request))));
    return;
  }

  event.respondWith(staleWhileRevalidate(request).catch(() => fetch(request)));
});
