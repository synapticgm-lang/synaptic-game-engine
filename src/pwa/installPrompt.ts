/**
 * Captures `beforeinstallprompt` so a later UI can offer Add to Home Screen
 * without racing the browser event. Safe to call on iOS (no-ops).
 */

export type BeforeInstallPromptEventLike = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
};

let deferred: BeforeInstallPromptEventLike | null = null;
const listeners = new Set<() => void>();
let bound = false;

function notify(): void {
  for (const listener of listeners) listener();
}

export function isStandaloneDisplay(): boolean {
  if (typeof window === 'undefined') return false;
  const media = typeof window.matchMedia === 'function' ? window.matchMedia('(display-mode: standalone)') : null;
  const iosStandalone = 'standalone' in window.navigator && Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
  return !!media?.matches || iosStandalone;
}

export function canOfferInstall(): boolean {
  return !!deferred && !isStandaloneDisplay();
}

export function subscribeInstallAvailability(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function captureInstallPrompt(event: Event): void {
  event.preventDefault();
  deferred = event as BeforeInstallPromptEventLike;
  notify();
}

export function bindInstallPromptCapture(): void {
  if (bound || typeof window === 'undefined') return;
  bound = true;
  window.addEventListener('beforeinstallprompt', captureInstallPrompt);
  window.addEventListener('appinstalled', () => {
    deferred = null;
    notify();
  });
}

export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferred) return 'unavailable';
  const event = deferred;
  deferred = null;
  notify();
  try {
    await event.prompt();
    const choice = await event.userChoice;
    return choice.outcome;
  } catch {
    return 'unavailable';
  }
}

export function resetInstallPromptForTests(): void {
  deferred = null;
  listeners.clear();
  bound = false;
}
