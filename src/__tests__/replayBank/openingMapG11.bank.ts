/**
 * Queue g job g11 / h1 review: the opening turn showed map none (no activeDungeon). Briefs 106/108 —
 * the opening place is where the run began, and a street (or interior) map follows HERE from the first
 * scene. D-123 covered stampOpening; D-124 covers the live paint path (H18).
 */
import { getCampaignBibleById } from '@/data/campaigns';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { mockLiveOpeningStructuredReply } from '../../game/liveOpening';
import { resolveOpeningHookPick } from '../../game/openingEstablishment';
import { attachOpeningInstance, snapshotFromPickedHook } from '../../game/openingInstance';
import { createHeadlessTurnHost, resolveTurnHeadless } from '../../game/resolveTurn';
import { ORIGIN_QUICK_START_CHIP } from '../../game/rules/rpgOrigin';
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

const CASES: { mode: EngineMode; bibleId: string; seed: number; personality: string }[] = [
  { mode: 'litrpg', bibleId: 'summoned-pact', seed: 56000, personality: 'cold-system' },
  { mode: 'rpg', bibleId: 'salt-road-heist', seed: 56001, personality: 'cold-system' },
  { mode: 'dnd', bibleId: 'cursed-keep', seed: 56002, personality: 'chilled-gm' },
];

const settings = (): Settings =>
  ({ ...createDefaultSettings(), subscriptionTier: 'free', classicMemorableImages: false, visualMode: 'classic' }) as Settings;

const OPENING_WRITER = async (s: GameState) => mockLiveOpeningStructuredReply(s);

/** New Game as useGame builds it: minted opening instance, page 1 not yet written (never stampOpening). */
function liveNewGame(c: (typeof CASES)[number]): GameState {
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const { state: raw, bible } = buildNewGameState({
    bibleId: c.bibleId,
    characterName: 'Jax',
    seed: c.seed,
    personality: c.personality,
    engineMode: c.mode,
    tabletopCreation: c.mode === 'dnd',
  });
  const picked = resolveOpeningHookPick(getCampaignBibleById(bible.id)!, raw.seed);
  const attached = attachOpeningInstance(raw, snapshotFromPickedHook(picked), picked?.text);
  return {
    ...attached,
    openingEstablishment: { ...attached.openingEstablishment!, sceneWritten: false },
  };
}

async function paintLive(c: (typeof CASES)[number]): Promise<GameState> {
  const fresh = liveNewGame(c);
  if (c.mode === 'rpg') {
    return resolveTurnHeadless(fresh, settings(), ORIGIN_QUICK_START_CHIP, {
      dryRun: false,
      liveOpeningWriter: OPENING_WRITER,
    });
  }
  const host = createHeadlessTurnHost(fresh, settings(), { dryRun: false, liveOpeningWriter: OPENING_WRITER });
  const painted = await host.paintLiveOpeningPage(fresh, settings());
  expect(painted.failed, `${c.mode} page 1 painted`).toBe(false);
  return painted.state;
}

function expectMapForHere(state: GameState, label: string): void {
  const here = (state.currentLocation ?? '').trim();
  expect(here.length, `${label} HERE`).toBeGreaterThan(0);
  expect(state.activeDungeon, `${label} map was none`).toBeTruthy();
  const kind = state.activeDungeon!.blueprintId;
  expect(kind, `${label} blueprint`).toMatch(/^(local-area|interior-plan)$/);
  const mapName = (state.activeDungeon!.dungeonName ?? '').trim();
  // Street maps are titled with HERE. Interior plans use HERE when it is a usable building title;
  // mapEngine otherwise titles them Interior (Selkham Foundation hits the "foundation" interior cue).
  if (kind === 'local-area') {
    expect(mapName, `${label} street map name`).toBe(here);
  } else {
    expect(
      mapName === here || mapName === 'Interior',
      `${label} interior map name ${JSON.stringify(mapName)} for HERE ${JSON.stringify(here)}`,
    ).toBe(true);
  }
}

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
      expectMapForHere(open, `${c.mode} stampOpening`);
    });

    it(`h1 review must-fail-first: ${c.mode} live opening paint carries activeDungeon named for HERE`, async () => {
      resetWriterQueue();
      const painted = await paintLive(c);
      expectMapForHere(painted, `${c.mode} live paint`);
    }, 120_000);
  }
});
