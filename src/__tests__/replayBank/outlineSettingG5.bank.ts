/**
 * Queue g job g5 — brief 31 Q6: world outlines declare a setting, and an unpinned story is never hashed onto a modern map.
 * `pickWorldOutline` hashed every unpinned seed over all outlines for the mode, so LitRPG summoned-pact (an isekai
 * fantasy) drew the modern Grid Metro Sprawl on one seed in four. A modern outline is reached only through a bible's
 * `worldOutlineId` pin (D-116).
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { getCampaignBibleById } from '../../data/campaigns/index';
import { getWorldOutlineById, WORLD_OUTLINES } from '../../data/worldOutlines';
import { buildNewGameState } from '../../game/fateAutoplay';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import type { EngineMode, GameState } from '../../game/types';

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

function newGame(seed: number, engineMode: EngineMode, bibleId: string): GameState {
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  return buildNewGameState({ bibleId, characterName: 'Jax', seed, personality: 'cold-system', engineMode }).state;
}

const outlineOf = (state: GameState) => getWorldOutlineById(state.worldAtlas?.outlineId ?? '');

describe('queue g5 — an unpinned story is never hashed onto a modern map (brief 31 Q6, D-116)', () => {
  beforeAll(() => installNodeShims());

  it('must-fail-first: LitRPG summoned-pact never draws the modern Grid Metro Sprawl, on any seed', () => {
    const drawn = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const id = newGame(seed, 'litrpg', 'summoned-pact').worldAtlas?.outlineId;
      expect(id, `seed ${seed}`).not.toBe('grid-metro');
      drawn.add(id!);
    }
    expect([...drawn].sort()).toEqual(['crescent-isles', 'shatter-coast', 'spine-marches']);
  });

  it('every outline declares a setting, and an unpinned New Game in any mode lands on a fantasy outline', () => {
    for (const o of WORLD_OUTLINES) expect(['fantasy', 'modern'], o.id).toContain(o.setting);
    // D-145: gatebreak-ward is pinned to Grid Metro, so it is no longer an unpinned story (queue j10).
    for (const [mode, bibleId] of [['litrpg', 'summoned-pact'], ['rpg', 'salt-road-heist'], ['dnd', 'cursed-keep']] as const) {
      expect(getCampaignBibleById(bibleId)?.worldOutlineId, bibleId).toBeUndefined();
      for (const seed of [2, 6, 56000, 56001, 56002, 19054]) {
        expect(outlineOf(newGame(seed, mode, bibleId))?.setting, `${bibleId} ${seed}`).toBe('fantasy');
      }
    }
  });

  it('a pinned modern outline is still the one a pinning bible gets', () => {
    expect(getWorldOutlineById('grid-metro')?.setting).toBe('modern');
    for (const seed of [2, 56000]) {
      expect(newGame(seed, 'litrpg', 'system-integration').worldAtlas?.outlineId).toBe('grid-metro');
      expect(newGame(seed, 'dnd', 'shattered-coast').worldAtlas?.outlineId).toBe('shatter-coast');
    }
  });
});
