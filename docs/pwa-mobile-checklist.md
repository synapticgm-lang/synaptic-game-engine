# Synaptic GM — PWA and mobile packaging checklist

This pack makes the web app installable and more resilient to mobile tab sleep. It does not ship a store wrapper yet. Live Game Master turns still need a network connection.

## What landed

- `public/manifest.webmanifest` — UK English metadata, `standalone`, `portrait-primary`, palette `#020617`
- App icons under `public/icons/` (PNG + SVG, including maskable)
- `public/sw.js` — app-shell precache, stale-while-revalidate for static assets, network-only for APIs and auth
- `public/offline.html` — fallback when a navigation cannot be served
- `src/pwa/` — service-worker registration, update hook, install prompt, save recovery, online copy, guarded haptics
- Minimal wiring in `index.html` and `src/main.tsx` so the manifest and worker actually load

Gameplay modules under `src/game/` and `src/components/` were left alone so this can merge beside other work.

## Android Chrome — install

1. Serve a production build over HTTPS (`npm run build` then host `dist/`, or use the deployed site).
2. Open Chrome DevTools → Application → Manifest. Confirm name, icons, standalone, and no errors.
3. Application → Service Workers. Confirm `/sw.js` is activated.
4. Use the install icon in the address bar, or `useInstallPrompt().promptInstall()` once a later UI wires it.
5. Launch from the home screen. The session should open without the browser URL bar.
6. Turn on aeroplane mode, reload, and confirm the shell or `offline.html` appears. A live turn should fail closed with the offline message, not a cached GM reply.

## iOS Safari — Add to Home Screen

1. Open the site in Safari (iOS does not fire `beforeinstallprompt`).
2. Share → Add to Home Screen. Confirm the apple touch icon and the short name **Synaptic GM**.
3. Launch from the home screen. Check portrait layout and that the last save is still present after switching apps.
4. Force-quit Safari / the home-screen app, reopen, and Continue. The recovery snapshot should cover a torn IndexedDB read when the current save is unreadable.

iOS may still evict Cache Storage under storage pressure. Saves live in IndexedDB, not in the service-worker cache.

## Offline and update rules

- Never cache `/functions/`, Supabase, OpenRouter, Google identity, or any request with an `Authorization` header.
- `POST` / `PUT` / `PATCH` / `DELETE` are network-only.
- `/version.json` is network-first so the existing force-latest stamp check still sees a deploy.
- A waiting worker does **not** reload the page by itself. Call `applyPwaUpdate()` only when the player is not mid-turn (`usePwaUpdate`).

## Local checks

```bash
npx vitest run src/__tests__/pwa
npm run test:gate
npm run build
```

DevTools install testing needs a production build. In Vite dev, add `?pwa=1` if you want the worker registered.

## Web-wrapper readiness (later Android distribution)

This is the web-first path. A Trusted Web Activity or Capacitor shell can wrap the same origin later.

Ready now:

- HTTPS origin with a scoped service worker (`/`)
- Manifest `id`, `start_url`, `scope`, 192 and 512 icons, maskable icons
- Standalone display and portrait-primary orientation
- Theme and background colours matching the default app ground

Still needed before a store wrapper:

- Digital Asset Links (`/.well-known/assetlinks.json`) for a TWA
- Package name, signing key, and Play listing — not part of this pack
- Google sign-in inside a WebView (OAuth redirect / custom tab)
- Safe-area and 44px touch-target audit on a real device
- Decide whether the wrapper uses the installed PWA or a dedicated WebView

Do not cache auth tokens in the wrapper. Keep the same network-only API rules.

## Wiring notes

`index.html` links the manifest, theme colour, and apple touch icon.

`src/main.tsx` calls `bootPwa()` after the force-latest gate, and waits for the recovery snapshot check before mounting so a torn save can be restored first.

Banner and install buttons are helpers only. They are not painted into the current HUD, so existing themes stay unchanged.
