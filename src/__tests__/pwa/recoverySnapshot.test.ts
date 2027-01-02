import { describe, expect, it } from 'vitest';
import {
  checkSaveIntegrity,
  recoverSaveIfNeeded,
  writeRecoverySnapshot,
  type RecoverySnapshot,
  type RecoveryStore,
} from '../../pwa/mobileResilience';

function playableSave(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    version: 2,
    saveId: 'save-pwa-1',
    turn: 4,
    lastUpdated: 1_700_000_000_000,
    character: { name: 'Jax' },
    log: [{ role: 'gm', content: 'The hall waits.' }],
    ...overrides,
  };
}

function memoryStore(initial?: { current?: unknown; snapshot?: RecoverySnapshot | null }): RecoveryStore {
  let current: unknown = initial?.current ?? null;
  let snapshot: RecoverySnapshot | null = initial?.snapshot ?? null;
  return {
    async readCurrentSave() {
      return current;
    },
    async writeCurrentSave(save: unknown) {
      current = save;
    },
    async readSnapshot() {
      return snapshot;
    },
    async writeSnapshot(next: RecoverySnapshot) {
      snapshot = next;
    },
  };
}

describe('PWA recovery snapshot', () => {
  it('accepts a playable save and rejects a torn record', () => {
    expect(checkSaveIntegrity(playableSave()).ok).toBe(true);
    expect(checkSaveIntegrity(null).ok).toBe(false);
    expect(checkSaveIntegrity({ saveId: 'x' }).ok).toBe(false);
    expect(checkSaveIntegrity(playableSave({ log: 'nope' })).ok).toBe(false);
  });

  it('round-trips a snapshot and restores it when the current save is missing', async () => {
    const store = memoryStore({ current: playableSave() });
    const written = await writeRecoverySnapshot(store, 42);
    expect(written?.capturedAt).toBe(42);
    expect(written?.fingerprint).toContain('save-pwa-1|4|');

    const torn = memoryStore({
      current: { broken: true },
      snapshot: written,
    });
    const result = await recoverSaveIfNeeded(torn);
    expect(result).toEqual({ restored: true, reason: 'restored-from-snapshot' });
    expect(checkSaveIntegrity(await torn.readCurrentSave()).ok).toBe(true);
    expect((await torn.readCurrentSave() as { turn: number }).turn).toBe(4);
  });

  it('does not overwrite a valid current save with an older snapshot', async () => {
    const current = playableSave({ turn: 9, lastUpdated: 99 });
    const store = memoryStore({
      current,
      snapshot: {
        capturedAt: 1,
        fingerprint: 'old',
        save: playableSave({ turn: 1 }),
      },
    });
    const result = await recoverSaveIfNeeded(store);
    expect(result.restored).toBe(false);
    expect((await store.readCurrentSave() as { turn: number }).turn).toBe(9);
  });
});
