/**
 * Queue g job g11: the opening turn showed map none (no activeDungeon). Briefs 106/108 — the opening
 * place is where the run began, and a street (or interior) map follows HERE from the first scene.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import type { EngineMode } from '../../game/types';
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

const CASES: { mode: EngineMode; bibleId: string; seed: number; personality: string }[] = [
  { mode: 'litrpg', bibleId: 'summoned-pact', seed: 56000, personality: 'cold-system' },
  { mode: 'rpg', bibleId: 'salt-road-heist', seed: 56001, personality: 'cold-system' },
  { mode: 'dnd', bibleId: 'cursed-keep', seed: 56002, personality: 'chilled-gm' },
];

describe('queue g11 — opening turn has a map for HERE (D-123)', () => {
  beforeAll(() => installNodeShims());

  for (const c of CASES) {
    it(`must-fail-first: ${c.mode} opening stamp carries activeDungeon named for HERE`, () => {
      resetWriterQueue();
      enableAutoplayTestLab('free');
      setActiveSubscriptionTier('free');
      const open = stampOpening(
        buildNewGameState({
          bibleId: c.bibleId,
          characterName: 'Jax',
          seed: c.seed,
          personality: c.personality,
          engineMode: c.mode,
        }).state,
      );
      const here = (open.currentLocation ?? '').trim();
      expect(here.length).toBeGreaterThan(0);
      expect(open.activeDungeon, `${c.mode} map was none`).toBeTruthy();
      expect(open.activeDungeon!.blueprintId, `${c.mode} blueprint`).toMatch(/^(local-area|interior-plan)$/);
      expect(open.activeDungeon!.dungeonName, `${c.mode} map name`).toBe(here);
    });
  }
});
