/**
 * Brief 43 (D10, D-107) — the townsfolk-seeded flag lives on PlaceRecord; `townsfolkPlaces` is gone.
 * Path from the 43 probe: summoned-pact, travel to Cathedral Close (`exit:sp-hub-cathedral-close:travel`,
 * then `journey:onward`), LitRPG 56000 and tabletop 56002.
 * D-109 — the starting place gets townsfolk from the first scene, except an alone opening (first return).
 * D-110 — the townsfolk band comes from the place record's kind, never from words in its name.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { resolvePlace } from '../../game/places';
import { placeIdFromName } from '../../game/placeUtils';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { ORIGIN_QUICK_START_CHIP } from '../../game/rules/rpgOrigin';
import { applySaveRepair } from '../../game/saveMigration';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { seedTownsfolkHere } from '../../game/townsfolk';
import type { EngineMode, GameState, PlaceRecord, Settings } from '../../game/types';
import { resetWriterQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

const ROAD = 'On the road between places';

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

function baseSettings(): Settings {
  return {
    ...createDefaultSettings(),
    subscriptionTier: 'free',
    classicMemorableImages: false,
    visualMode: 'classic',
  } as Settings;
}

function newGame(seed: number, engineMode: EngineMode, bibleId = 'summoned-pact'): GameState {
  resetWriterQueue();
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const { state } = buildNewGameState({
    bibleId,
    characterName: 'Jax',
    seed,
    personality: 'cold-system',
    engineMode,
  });
  return stampOpening(state);
}

async function pick(state: GameState, actionId: string): Promise<GameState> {
  const chip = (state.offeredPad?.chips ?? []).find((c) => c.actionId === actionId);
  if (!chip) throw new Error(`fixture setup: no ${actionId} on pad ${JSON.stringify(state.offeredPad?.chips ?? [])}`);
  return resolveTurnHeadless(state, baseSettings(), chip.label, { dryRun: false });
}

const townsfolk = (state: GameState) => (state.npcMemories ?? []).filter((m) => m.npcId.startsWith('town-'));
const flagged = (state: GameState) => (state.places ?? []).filter((p) => p.townsfolkSeeded).map((p) => p.id);
const openingRecord = (state: GameState) => resolvePlace(state.places, state.circling?.openingPlace ?? '');
const townsfolkAt = (state: GameState, id: string | undefined) =>
  townsfolk(state).filter((m) => !!id && resolvePlace(state.places, m.location ?? '')?.id === id);

describe('brief 43 — one place store, step 1: townsfolk-seeded flag on PlaceRecord', () => {
  beforeAll(() => {
    installNodeShims();
  });

  // Names are the ones the base (before brief 43) seeds on this turn: D-107 point 5 keeps them.
  for (const [label, seed, mode, people] of [
    ['LitRPG 56000', 56000, 'litrpg', ['Nessa Ashford', 'Alden Dunmore', 'Sefa Oakley']],
    ['tabletop 56002', 56002, 'dnd', ['Agna Dunmore']],
  ] as const) {
    it(`must-fail-first: ${label} travel to Cathedral Close flags its record, not a list`, async () => {
      let state = newGame(seed, mode);
      state = await pick(state, 'exit:sp-hub-cathedral-close:travel');
      state = await pick(state, 'journey:onward');
      expect(state.currentLocation).toBe('Cathedral Close');

      const close = resolvePlace(state.places, 'Cathedral Close');
      expect(close?.townsfolkSeeded).toBe(true);
      expect(townsfolk(state).filter((m) => m.location === 'Cathedral Close').map((m) => m.npcName)).toEqual([...people]);

      // D-109: the player left on turn 1, before a settled call at the opening place, so it waits for a return.
      const opening = openingRecord(state);
      expect(opening).toBeTruthy();
      expect(opening?.townsfolkSeeded).toBeFalsy();
      expect(townsfolkAt(state, opening!.id)).toEqual([]);
      expect(flagged(state)).toEqual([close!.id]);

      const again = await pick(state, 'object:place:Cathedral Close:search');
      expect(again.currentLocation).toBe('Cathedral Close');
      expect(townsfolk(again)).toEqual(townsfolk(state));
      expect(flagged(again).sort()).toEqual(flagged(state).sort());

      // D-136: the road may be recorded as known of, but it is never a visited, mapped place.
      const road = resolvePlace(again.places, ROAD);
      expect(road == null || (road.knownOf === true && road.lastVisitedTurn == null)).toBe(true);
      expect('townsfolkPlaces' in again).toBe(false);
    }, 120_000);
  }

  // D-109: the starting place gets townsfolk from the first scene unless the opening says the player is alone.
  for (const [label, bibleId, stayId] of [
    ['tabletop cursed-keep 56002 Keep Gate', 'cursed-keep', 'INTENT_LOOK_AROUND'],
    ['tabletop summoned-pact 56002 Contract Hall', 'summoned-pact', 'opening:accept'],
  ] as const) {
    it(`must-fail-first: ${label} has townsfolk on turn 1 (D-109)`, async () => {
      const start = newGame(56002, 'dnd', bibleId);
      expect(start.openingEstablishment?.aloneArrival).toBe(false);
      const state = await pick(start, stayId);
      expect(state.currentLocation).toBe(start.currentLocation);
      const opening = openingRecord(state);
      expect(opening?.townsfolkSeeded).toBe(true);
      expect(townsfolkAt(state, opening?.id).length).toBeGreaterThan(0);
    }, 120_000);
  }

  it('must-fail-first: LitRPG 56000 summoned-pact alone opening stays quiet, then has townsfolk on the first return (D-109)', async () => {
    let state = newGame(56000, 'litrpg');
    expect(state.openingEstablishment?.aloneArrival).toBe(true);
    const start = state.currentLocation;
    for (const stay of ['INTENT_LOOK_AROUND', `object:place:${start}:search`]) {
      state = await pick(state, stay);
      expect(state.currentLocation).toBe(start);
      expect(openingRecord(state)?.townsfolkSeeded).toBeFalsy();
      expect(townsfolkAt(state, openingRecord(state)?.id)).toEqual([]);
    }
    state = await pick(state, 'exit:sp-hub-cathedral-close:travel');
    expect(state.currentLocation).toBe(ROAD);
    state = await pick(state, 'journey:turn-back');
    expect(state.currentLocation).toBe(start);
    expect(openingRecord(state)?.townsfolkSeeded).toBe(true);
    expect(townsfolkAt(state, openingRecord(state)?.id).length).toBeGreaterThan(0);
  }, 120_000);

  // D-110: the band comes from the place record's kind, never from words in the place name.
  it('must-fail-first: RPG salt-road-heist 56001 Salt Road Waystation has townsfolk on the Quick start turn (D-110)', async () => {
    const start = newGame(56001, 'rpg', 'salt-road-heist');
    expect(start.currentLocation).toBe('Salt Road Waystation');
    const state = await resolveTurnHeadless(start, baseSettings(), ORIGIN_QUICK_START_CHIP, { dryRun: false });
    expect(state.currentLocation).toBe('Salt Road Waystation');
    const waystation = resolvePlace(state.places, 'Salt Road Waystation');
    expect(waystation?.id).toBe('place_salt-road-waystation');
    expect(waystation?.townsfolkSeeded).toBe(true);
    expect(townsfolkAt(state, waystation?.id).length).toBeGreaterThan(0);
  }, 120_000);

  it('must-fail-first: a record whose name reads as a cell or a garden gets the band its kind gives (D-110)', () => {
    const fresh = newGame(56001, 'rpg', 'salt-road-heist');
    const at = (name: string, kind: PlaceRecord['kind']): GameState => ({
      ...fresh,
      currentLocation: name,
      places: [...(fresh.places ?? []), { id: placeIdFromName(name), name, aliases: [name], kind }],
    });
    const cells = seedTownsfolkHere(at('Old Road Cells', 'town'));
    const people = townsfolkAt(cells, placeIdFromName('Old Road Cells'));
    expect(people.length).toBeGreaterThan(0);
    expect(people.map((m) => m.sheet?.place)).toEqual(people.map(() => 'town'));

    const garden = seedTownsfolkHere(at('Quiet Garden', 'dungeon'));
    expect(resolvePlace(garden.places, 'Quiet Garden')?.townsfolkSeeded).toBe(true);
    expect(townsfolkAt(garden, placeIdFromName('Quiet Garden'))).toEqual([]);
  });

  it('an old save without place kinds takes them from the hub bank on load (D-110)', () => {
    const fresh = newGame(56000, 'litrpg');
    expect(resolvePlace(fresh.places, 'Cathedral Undercroft')?.kind).toBe('dungeon');
    const old = { ...fresh, places: (fresh.places ?? []).map((p) => ({ ...p, kind: undefined })) } as GameState;
    const loaded = applySaveRepair(old).state;
    expect(resolvePlace(loaded.places, 'Cathedral Undercroft')?.kind).toBe('dungeon');
    expect(resolvePlace(loaded.places, 'Cathedral Close')?.kind).toBeUndefined();
    // D-136: load also records discovery on the place records; compare everything else.
    const withoutDiscovery = (places: PlaceRecord[] | undefined) =>
      (places ?? []).map((p) => {
        const rest: Partial<PlaceRecord> = { ...p };
        delete rest.discovered;
        delete rest.knownOf;
        delete rest.knownOrder;
        delete rest.discoveredKeys;
        return rest;
      });
    expect(JSON.parse(JSON.stringify(withoutDiscovery(loaded.places)))).toEqual(JSON.parse(JSON.stringify(withoutDiscovery(fresh.places))));
    expect((loaded.places ?? []).map((p) => p.kind)).toEqual((fresh.places ?? []).map((p) => p.kind));
  });

  it('must-fail-first: an old save moves townsfolkPlaces onto the records and drops the array', () => {
    const fresh = newGame(56000, 'litrpg');
    const old = { ...fresh, townsfolkPlaces: ['cathedral close', 'on the road between places'] } as GameState;
    const loaded = applySaveRepair(old).state;
    expect(resolvePlace(loaded.places, 'Cathedral Close')?.townsfolkSeeded).toBe(true);
    expect(flagged(loaded)).toEqual([resolvePlace(loaded.places, 'Cathedral Close')!.id]);
    expect(resolvePlace(loaded.places, ROAD)).toBeNull();
    expect(loaded.places?.length).toBe(fresh.places?.length);
    expect('townsfolkPlaces' in loaded).toBe(false);
  });
});
