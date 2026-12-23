/**
 * Registers `/sw.js` and exposes a waiting-worker update hook.
 * Does not reload the page on its own — callers decide when a turn is idle.
 */

export const SW_SCRIPT_URL = '/sw.js';
export const SW_UPDATE_EVENT = 'sgm-pwa-update';

export type SwUpdateListener = (registration: ServiceWorkerRegistration) => void;

let registrationRef: ServiceWorkerRegistration | null = null;
let waitingWorker: ServiceWorker | null = null;
let updateAvailable = false;
const listeners = new Set<SwUpdateListener>();

export function isServiceWorkerSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
}

export function shouldRegisterServiceWorker(opts?: {
  prod?: boolean;
  search?: string;
  supported?: boolean;
}): boolean {
  const supported = opts?.supported ?? isServiceWorkerSupported();
  if (!supported) return false;
  const prod = opts?.prod ?? (typeof import.meta !== 'undefined' && !!import.meta.env?.PROD);
  if (prod) return true;
  const search = opts?.search ?? (typeof window !== 'undefined' ? window.location.search : '');
  return /(?:\?|&)pwa=1(?:&|$)/.test(search);
}

export function getPwaRegistration(): ServiceWorkerRegistration | null {
  return registrationRef;
}

export function isPwaUpdateAvailable(): boolean {
  return updateAvailable;
}

export function subscribePwaUpdate(listener: SwUpdateListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function markUpdateAvailable(registration: ServiceWorkerRegistration): void {
  waitingWorker = registration.waiting;
  updateAvailable = !!waitingWorker;
  if (!updateAvailable) return;
  for (const listener of listeners) listener(registration);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SW_UPDATE_EVENT, { detail: { registration } }));
  }
}

function watchRegistration(registration: ServiceWorkerRegistration): void {
  registrationRef = registration;
  if (registration.waiting) markUpdateAvailable(registration);

  registration.addEventListener('updatefound', () => {
    const installing = registration.installing;
    if (!installing) return;
    installing.addEventListener('statechange', () => {
      if (installing.state === 'installed' && navigator.serviceWorker.controller) {
        markUpdateAvailable(registration);
      }
    });
  });
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!shouldRegisterServiceWorker()) return null;
  try {
    const registration = await navigator.serviceWorker.register(SW_SCRIPT_URL, { scope: '/' });
    watchRegistration(registration);
    return registration;
  } catch {
    return null;
  }
}

/** Ask the waiting worker to activate. Does not reload. */
export function activateWaitingWorker(): boolean {
  const worker = waitingWorker ?? registrationRef?.waiting ?? null;
  if (!worker) return false;
  worker.postMessage({ type: 'SKIP_WAITING' });
  return true;
}

/**
 * Activate a waiting worker and reload once it takes control.
 * Call only when the player is not mid-turn.
 */
export function applyPwaUpdate(): boolean {
  if (typeof window === 'undefined' || !isServiceWorkerSupported()) return false;
  const started = activateWaitingWorker();
  if (!started) return false;
  const reload = () => {
    window.location.reload();
  };
  navigator.serviceWorker.addEventListener('controllerchange', reload, { once: true });
  return true;
}

export function resetPwaUpdateStateForTests(): void {
  registrationRef = null;
  waitingWorker = null;
  updateAvailable = false;
  listeners.clear();
}
