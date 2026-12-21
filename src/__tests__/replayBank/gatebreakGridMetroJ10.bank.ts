/**
 * Queue j job j10 (D-145, under D-116) — the modern story gatebreak-ward is pinned to the modern Grid Metro
 * outline (`worldOutlineId: 'grid-metro'`). Unpinned fantasy stories keep drawing a fantasy outline.
 * Through New Game (buildNewGameState) and the live turn (resolveTurnHeadless).
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { getCampaignBibleById } from '../../data/campaigns/index';
import { getWorldOutlineById } from '../../data/worldOutlines';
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
  const personality = engineMode === 'dnd' ? 'chilled-gm' : 'cold-system';
  return stampOpening(buildNewGameState({ bibleId, characterName: 'Jax', seed, personality, engineMode }).state);
}

const SEEDS = [1, 2, 6, 17, 19054, 56000, 56001, 56002];

describe('queue j10 — Gatebreak Ward is pinned to Grid Metro (D-145, D-116)', () => {
  beforeAll(() => installNodeShims());

  it('gatebreak-ward draws the modern Grid Metro outline on every seed, and keeps it after a live turn', async () => {
    expect(getCampaignBibleById('gatebreak-ward')?.worldOutlineId).toBe('grid-metro');
    for (const seed of SEEDS) {
      const opened = newGame(seed, 'litrpg', 'gatebreak-ward');
      expect(opened.worldAtlas?.outlineId, `seed ${seed}`).toBe('grid-metro');
      expect(opened.worldAtlas?.outlineName, `seed ${seed}`).toBe('Grid Metro Sprawl');
      expect(getWorldOutlineById(opened.worldAtlas?.outlineId ?? '')?.setting, `seed ${seed}`).toBe('modern');
    }
    const opened = newGame(56000, 'litrpg', 'gatebreak-ward');
    const chip = (opened.offeredPad?.chips ?? []).find((c) => c.actionId === 'INTENT_LOOK_AROUND')
      ?? (opened.offeredPad?.chips ?? []).find((c) => /look/i.test(c.label))
      ?? (opened.offeredPad?.chips ?? [])[0];
    expect(chip, 'opening pad has a chip').toBeTruthy();
    const after = await resolveTurnHeadless(opened, settings(), chip!.label, { dryRun: false });
    expect(after.worldAtlas?.outlineId).toBe('grid-metro');
  });

  it('unpinned fantasy stories are unchanged and still draw a fantasy outline', () => {
    for (const [mode, bibleId] of [
      ['litrpg', 'summoned-pact'],
      ['rpg', 'salt-road-heist'],
      ['dnd', 'cursed-keep'],
    ] as const) {
      expect(getCampaignBibleById(bibleId)?.worldOutlineId, bibleId).toBeUndefined();
      for (const seed of SEEDS) {
        const id = newGame(seed, mode, bibleId).worldAtlas?.outlineId ?? '';
        expect(id, `${bibleId} ${seed}`).not.toBe('grid-metro');
        expect(getWorldOutlineById(id)?.setting, `${bibleId} ${seed}`).toBe('fantasy');
      }
    }
  });
});
