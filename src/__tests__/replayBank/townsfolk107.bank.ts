/**
 * Brief 107 (D-108) — every place that is not a dungeon has townsfolk.
 * 43c probe: on arrival after travel the previous turn's street map (`local-area`, "On the road between
 * places") or a hall's `interior-plan` is still set when `seedTownsfolkHere` runs, and any set map counted
 * as a dungeon, so Cathedral Close was recorded with nobody. Only an explorable dungeon blocks seeding.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings, createInitialState } from '../../game/defaults';
import { openDungeonCard } from '../../game/dungeonCard';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { sheetPlaceFor } from '../../game/npcSheet';
import { isExplorableDungeon } from '../../game/placeAuthority';
import { resolvePlace } from '../../game/places';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { seedTownsfolkHere } from '../../game/townsfolk';
import { isRoadLabel } from '../../game/travelJourney';
import type { GameState, Settings } from '../../game/types';
import { resetWriterQueue, writerQueue } from './writerQueue';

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

function settings(): Settings {
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  return {
    ...createDefaultSettings(),
    subscriptionTier: 'free',
    classicMemorableImages: false,
    visualMode: 'classic',
  } as Settings;
}

function litrpg56000(): GameState {
  const { state } = buildNewGameState({
    bibleId: 'summoned-pact',
    characterName: 'Jax',
    seed: 56000,
    personality: 'cold-system',
    engineMode: 'litrpg',
  });
  return stampOpening(state);
}

function tabletop56002(): GameState {
  const { state } = buildNewGameState({
    bibleId: 'cursed-keep',
    characterName: 'Jax',
    seed: 56002,
    personality: 'chilled-gm',
    engineMode: 'dnd',
    tabletopCreation: true,
  });
  return stampOpening(state);
}

async function pick(state: GameState, actionId: string): Promise<GameState> {
  const chip = (state.offeredPad?.chips ?? []).find((c) => c.actionId === actionId);
  if (!chip) throw new Error(`fixture setup: no ${actionId} on ${JSON.stringify(state.offeredPad?.chips)}`);
  const next = await resolveTurnHeadless(state, settings(), chip.label, { dryRun: false });
  expect(writerQueue.openRouterCalls).toBe(0);
  return next;
}

function townsfolkAt(state: GameState, place: string): string[] {
  return (state.npcMemories ?? [])
    .filter((m) => m.npcId.startsWith('town-') && m.location === place)
    .map((m) => m.npcName);
}

function mapKind(state: GameState): string {
  return state.activeDungeon?.blueprintId ?? 'none';
}

describe('brief 107 — only an explorable dungeon stops townsfolk (D-108)', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: LitRPG 56000 Cathedral Close has townsfolk on arrival', async () => {
    resetWriterQueue();
    const onRoad = await pick(litrpg56000(), 'exit:sp-hub-cathedral-close:travel');
    expect(isRoadLabel(onRoad.currentLocation)).toBe(true);
    const arrived = await pick(onRoad, 'journey:onward');
    expect(arrived.currentLocation).toBe('Cathedral Close');
    expect(townsfolkAt(arrived, 'Cathedral Close'), `map set on arrival: ${mapKind(arrived)}`).not.toHaveLength(0);
  });

  it('must-fail-first: tabletop 56002 the first settled place after travel has townsfolk', async () => {
    resetWriterQueue();
    const onRoad = await pick(tabletop56002(), 'exit:ck-hub-inn:travel');
    expect(isRoadLabel(onRoad.currentLocation)).toBe(true);
    const arrived = await pick(onRoad, 'journey:onward');
    const here = arrived.currentLocation ?? '';
    expect(isRoadLabel(here)).toBe(false);
    expect(arrived.journey == null || arrived.journey.legsDone >= arrived.journey.legsTotal).toBe(true);
    expect(townsfolkAt(arrived, here), `map set on arrival at ${here}: ${mapKind(arrived)}`).not.toHaveLength(0);
  });

  it('guard: an explorable dungeon still seeds nobody and makes no place record (D-107)', () => {
    const s0 = createInitialState(undefined, 'dnd') as GameState;
    const base = {
      ...s0,
      engineMode: 'dnd',
      campaignBibleId: 'cursed-keep',
      turn: 6,
      activeEncounter: null,
      openingEstablishment: { pending: [], answers: {}, ...(s0.openingEstablishment ?? {}), complete: true },
      character: { ...s0.character, name: 'Jax' },
      currentLocation: 'Keep Gate',
    } as unknown as GameState;
    const opened = openDungeonCard(base, 'Keep Gate');
    const room = opened.currentLocation ?? '';
    expect(isExplorableDungeon(opened.activeDungeon)).toBe(true);
    expect(sheetPlaceFor(opened, room)).toBe('town');
    const seeded = seedTownsfolkHere(opened);
    expect(townsfolkAt(seeded, room)).toEqual([]);
    expect(seeded.npcMemories ?? []).toEqual(opened.npcMemories ?? []);
    // D-107: the room has no place record, so nothing is flagged and no record is made for it.
    expect(resolvePlace(opened.places, room)).toBeFalsy();
    expect(seeded.places).toEqual(opened.places);
  });
});
