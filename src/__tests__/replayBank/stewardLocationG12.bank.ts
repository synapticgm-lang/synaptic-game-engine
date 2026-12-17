/**
 * Queue g job g12: on the cursed-keep opening at Keep Gate the card's steward is seated by name only, and the first turn's
 * sheet step (`npcSheet.ts` `ensureNpcSheet`) minted `town-the-steward` with no location, so the record had no home until a
 * later seat stamped one (D-120).
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import type { EngineMode, GameState, Settings } from '../../game/types';
import { resetWriterQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

function installNodeShims(): void {
  const g = globalThis as unknown as { localStorage?: Storage; window?: { localStorage: Storage } };
  if (g.localStorage) return;
  const store = new Map<string, string>();
  const ls = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  } as Storage;
  g.localStorage = ls;
  if (!g.window) g.window = { localStorage: ls };
}

const settings = (): Settings =>
  ({ ...createDefaultSettings(), subscriptionTier: 'free', classicMemorableImages: false, visualMode: 'classic' }) as Settings;

function newGame(seed: number, engineMode: EngineMode, bibleId: string): GameState {
  resetWriterQueue();
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  return stampOpening(buildNewGameState({ bibleId, characterName: 'Jax', seed, personality: 'cold-system', engineMode }).state);
}

describe('queue g12 — a person first met here is recorded here (D-120)', () => {
  beforeAll(() => installNodeShims());

  for (const mode of ['dnd', 'litrpg'] as EngineMode[]) {
    it(`must-fail-first: ${mode} cursed-keep 56002 the steward's record is at Keep Gate after the first turn`, async () => {
      const open = newGame(56002, mode, 'cursed-keep');
      expect(open.currentLocation).toBe('Keep Gate');
      expect(open.sceneFacts?.present).toContain('the steward');
      const look = (open.offeredPad?.chips ?? []).find((c) => c.actionId === 'INTENT_LOOK_AROUND');
      expect(look, `Look around on ${JSON.stringify(open.offeredPad?.chips ?? [])}`).toBeTruthy();
      const after = await resolveTurnHeadless(open, settings(), look!.label, { dryRun: false });
      const steward = (after.npcMemories ?? []).find((m) => m.npcName === 'the steward');
      expect(steward?.npcId).toBe('town-the-steward');
      expect(steward?.location).toBe('Keep Gate');
      const homeless = (after.npcMemories ?? []).filter((m) => m.npcId.startsWith('town-') && !m.location);
      expect(homeless.map((m) => m.npcId)).toEqual([]);
    }, 120_000);
  }
});
