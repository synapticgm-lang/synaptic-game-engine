/**
 * Safe AudioContext construction and first-gesture unlock.
 * Headless / SSR: every helper returns null or false and never throws.
 */

export type AudioContextCtor = new () => AudioContext;

export interface AudioBackend {
  AudioContext: AudioContextCtor | null;
}

let testBackend: AudioBackend | null = null;

export function setAudioBackendForTests(backend: AudioBackend | null): void {
  testBackend = backend;
}

function nativeCtor(): AudioContextCtor | null {
  const g = globalThis as typeof globalThis & {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return g.AudioContext ?? g.webkitAudioContext ?? null;
}

export function getAudioContextCtor(): AudioContextCtor | null {
  if (testBackend) return testBackend.AudioContext;
  return nativeCtor();
}

export function isAudioAvailable(): boolean {
  return getAudioContextCtor() != null;
}

export function createAudioContext(): AudioContext | null {
  const Ctor = getAudioContextCtor();
  if (!Ctor) return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

export async function resumeAudioContext(ctx: AudioContext | null): Promise<boolean> {
  if (!ctx) return false;
  try {
    if (ctx.state === 'suspended') await ctx.resume();
    return ctx.state === 'running';
  } catch {
    return false;
  }
}

export async function suspendAudioContext(ctx: AudioContext | null): Promise<void> {
  if (!ctx) return;
  try {
    if (ctx.state === 'running') await ctx.suspend();
  } catch {
    /* headless or already closed */
  }
}

export async function closeAudioContext(ctx: AudioContext | null): Promise<void> {
  if (!ctx) return;
  try {
    if (ctx.state !== 'closed') await ctx.close();
  } catch {
    /* already closed */
  }
}

/**
 * Resume the context on the first pointer or key gesture.
 * Returns a disposer. No-ops when there is no window.
 * Pass `null` to skip binding (headless tests).
 */
export function unlockAudioOnFirstGesture(
  unlock: () => void | Promise<void>,
  target?: EventTarget | null,
): () => void {
  const node: EventTarget | null =
    target === undefined
      ? typeof window !== 'undefined'
        ? window
        : typeof document !== 'undefined'
          ? document
          : null
      : target;
  if (!node) return () => undefined;

  let done = false;
  const fire = () => {
    if (done) return;
    done = true;
    void unlock();
    dispose();
  };
  const dispose = () => {
    node.removeEventListener('pointerdown', fire);
    node.removeEventListener('keydown', fire);
    node.removeEventListener('touchstart', fire);
  };
  node.addEventListener('pointerdown', fire, { once: true, passive: true });
  node.addEventListener('keydown', fire, { once: true });
  node.addEventListener('touchstart', fire, { once: true, passive: true });
  return dispose;
}
