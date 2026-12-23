import { afterEach, describe, expect, it } from 'vitest';
import {
  createAudioContext,
  isAudioAvailable,
  resumeAudioContext,
  setAudioBackendForTests,
  unlockAudioOnFirstGesture,
} from '../../audio/audioContext';
import { MockAudioContext } from './webAudioMock';

describe('audioContext helpers', () => {
  afterEach(() => {
    setAudioBackendForTests(null);
  });

  it('constructs a mock context and resumes from suspended', async () => {
    setAudioBackendForTests({ AudioContext: MockAudioContext as unknown as typeof AudioContext });
    expect(isAudioAvailable()).toBe(true);
    const ctx = createAudioContext();
    expect(ctx).toBeTruthy();
    expect(ctx?.state).toBe('suspended');
    const ok = await resumeAudioContext(ctx);
    expect(ok).toBe(true);
    expect(ctx?.state).toBe('running');
  });

  it('createAudioContext swallows constructor throws', () => {
    class Boom {
      constructor() {
        throw new Error('blocked');
      }
    }
    setAudioBackendForTests({ AudioContext: Boom as unknown as typeof AudioContext });
    expect(createAudioContext()).toBeNull();
  });

  it('unlocks on the first gesture and then disposes', () => {
    const listeners = new Map<string, () => void>();
    const target = {
      addEventListener: (type: string, listener: EventListenerOrEventListenerObject) => {
        listeners.set(type, listener as () => void);
      },
      removeEventListener: (type: string) => {
        listeners.delete(type);
      },
    } as unknown as EventTarget;
    let unlocked = 0;
    unlockAudioOnFirstGesture(() => {
      unlocked += 1;
    }, target);
    listeners.get('pointerdown')?.();
    expect(unlocked).toBe(1);
    listeners.get('keydown')?.();
    expect(unlocked).toBe(1);
  });
});
