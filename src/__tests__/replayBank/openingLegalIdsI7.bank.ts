/**
 * Queue i job i7 — brief 111, one source for the opening action list (D22).
 * The page-1 writer is told which action ids it may use. Those ids must be the
 * same ids, in the same order, as the live opening bind list legalOpeningOptions.
 * Live path: New Game state painted through paintLiveOpeningPage / resolveTurnHeadless,
 * and the writer-facing page-1 request built by openingWriterFacing.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { getCampaignBibleById } from '@/data/campaigns';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState } from '../../game/fateAutoplay';
import { legalOpeningOptions, mockLiveOpeningStructuredReply } from '../../game/liveOpening';
import { resolveOpeningHookPick } from '../../game/openingEstablishment';
import { attachOpeningInstance, snapshotFromPickedHook } from '../../game/openingInstance';
import { openingWriterFacing } from '../../game/openingRequest';
import { isLitrpgSystemStatusAffordance, isPlaceSearchAffordance } from '../../game/openingEstablishment';
import { collectSceneAffordances } from '../../game/sceneAffordances';
import { openingSceneAffordanceRows } from '../../game/questRoutes';
import { formatOpeningPage1Rail } from '../../game/openingWriterNotes';
import { ORIGIN_QUICK_START_CHIP } from '../../game/rules/rpgOrigin';
import { createHeadlessTurnHost, resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import type { GameState, Settings } from '../../game/types';
import { resetWriterQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

type Mode = 'litrpg' | 'rpg' | 'dnd';
const ROWS: Array<{ bibleId: string; engineMode: Mode; seed: number }> = [
  { bibleId: 'summoned-pact', engineMode: 'litrpg', seed: 56000 },
  { bibleId: 'salt-road-heist', engineMode: 'rpg', seed: 56001 },
  { bibleId: 'cursed-keep', engineMode: 'dnd', seed: 56002 },
];
const HEADLESS = { dryRun: false, liveOpeningWriter: async (s: GameState) => mockLiveOpeningStructuredReply(s) };

function installNodeShims(): void {
  const g = globalThis as unknown as { localStorage?: Storage; window?: { localStorage: Storage } };
  if (g.localStorage) return;
  const store = new Map<string, string>();
  g.localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  } as Storage;
  if (!g.window) g.window = { localStorage: g.localStorage };
}

function baseSettings(): Settings {
  return {
    ...createDefaultSettings(),
    subscriptionTier: 'free',
    classicMemorableImages: false,
    visualMode: 'classic',
  } as Settings;
}

function liveNewGame(row: (typeof ROWS)[number]): GameState {
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const { state: raw, bible } = buildNewGameState({
    bibleId: row.bibleId,
    characterName: 'Jax',
    seed: row.seed,
    personality: 'cold-system',
    engineMode: row.engineMode,
    tabletopCreation: row.engineMode === 'dnd',
  });
  const picked = resolveOpeningHookPick(getCampaignBibleById(bible.id)!, raw.seed);
  const attached = attachOpeningInstance(raw, snapshotFromPickedHook(picked), picked?.text);
  return {
    ...attached,
    openingEstablishment: { ...attached.openingEstablishment!, sceneWritten: false },
  };
}

async function paintLive(row: (typeof ROWS)[number]): Promise<GameState> {
  const fresh = liveNewGame(row);
  if (row.engineMode === 'rpg') {
    return resolveTurnHeadless(fresh, baseSettings(), ORIGIN_QUICK_START_CHIP, HEADLESS);
  }
  const host = createHeadlessTurnHost(fresh, baseSettings(), HEADLESS);
  const painted = await host.paintLiveOpeningPage(fresh, baseSettings());
  expect(painted.failed, `${row.engineMode} page 1 painted`).toBe(false);
  return painted.state;
}

function idsInPrompt(text: string | null): string[] {
  const match = /actionId MUST be one of: ([^.]*)\./.exec(text ?? '');
  if (!match) return [];
  return match[1]!.split(',').map((s) => s.trim()).filter(Boolean);
}

describe('brief 111: the page-1 writer action ids are the live opening legal ids', () => {
  beforeAll(() => {
    installNodeShims();
  });

  for (const row of ROWS) {
    it(`${row.engineMode} ${row.seed}: writer-facing page 1 lists the live legal opening ids`, () => {
      resetWriterQueue();
      const state = liveNewGame(row);
      const live = legalOpeningOptions(state).map((o) => o.actionId);
      const prompted = idsInPrompt(openingWriterFacing(state));
      expect(prompted, `writer request ids vs live ${JSON.stringify(live)}; HERE=${state.currentLocation}`).toEqual(live);
    });

    it(`${row.engineMode} ${row.seed}: painted opening bind list equals the ids the writer was given`, async () => {
      resetWriterQueue();
      const fresh = liveNewGame(row);
      const prompted = idsInPrompt(openingWriterFacing(fresh));
      const painted = await paintLive(row);
      const live = legalOpeningOptions(painted).map((o) => o.actionId);
      expect(prompted, `prompt before paint vs painted live list ${JSON.stringify(live)}`).toEqual(live);
      const rail = idsInPrompt(formatOpeningPage1Rail(fresh));
      if (formatOpeningPage1Rail(fresh)) {
        expect(rail, 'page-1 rail ids').toEqual(live);
      }

      // The Search and System status rows come from the same rows collectSceneAffordances emits,
      // on the opening and on the turns after it, where a quest route can stand in for Search.
      let state = painted;
      for (let step = 0; step < 4; step++) {
        const affordances = collectSceneAffordances(state);
        const rows = openingSceneAffordanceRows(state);
        expect(rows.search, `step ${step}: Search row`).toEqual(
          affordances.find(isPlaceSearchAffordance) && {
            label: affordances.find(isPlaceSearchAffordance)!.label,
            actionId: affordances.find(isPlaceSearchAffordance)!.actionId,
            entityId: affordances.find(isPlaceSearchAffordance)!.entityId,
          },
        );
        const system = affordances.find((a) => isLitrpgSystemStatusAffordance(state, a));
        expect(rows.system, `step ${step}: System status row`).toEqual(
          system && { label: system.label, actionId: system.actionId, entityId: system.entityId },
        );
        const pick = state.offeredPad?.chips?.[0];
        if (!pick) break;
        state = await resolveTurnHeadless(state, baseSettings(), pick.actionId || pick.label, HEADLESS);
      }
    });
  }
});
