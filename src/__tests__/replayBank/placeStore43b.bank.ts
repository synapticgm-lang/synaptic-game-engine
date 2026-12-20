/**
 * Brief 43b (D10, D-136) — discovered places join the one place store (PlaceRecord).
 * A place can be recorded as known of before the player goes there; it is properly on the map only once visited.
 * Raw internal ids such as place_... are never shown to the player or written by the writer.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { getCampaignBibleById } from '@/data/campaigns';
import { createDefaultSettings } from '../../game/defaults';
import { attachOpeningInstance, snapshotFromPickedHook } from '../../game/openingInstance';
import { resolveOpeningHookPick } from '../../game/openingEstablishment';
import { planDirector } from '../../game/director';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { discoverLocation, isLocationDiscovered } from '../../game/locationDiscovery';
import { discoveredPlaceKeys, resolvePlace } from '../../game/places';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { applySaveRepair } from '../../game/saveMigration';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { resolveNextLocation } from '../../game/travelAuthority';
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
  const { state } = buildNewGameState({ bibleId, characterName: 'Jax', seed, personality: 'cold-system', engineMode });
  return stampOpening(state);
}

async function pick(state: GameState, actionId: string): Promise<GameState> {
  const chip = (state.offeredPad?.chips ?? []).find((c) => c.actionId === actionId);
  if (!chip) throw new Error(`fixture setup: no ${actionId} on pad ${JSON.stringify(state.offeredPad?.chips ?? [])}`);
  return resolveTurnHeadless(state, baseSettings(), chip.label, { dryRun: false });
}

type Known = PlaceRecord & { discovered?: boolean; knownOf?: boolean };
const rec = (state: GameState, ref: string) =>
  (resolvePlace(state.places, ref) ??
    (state.places ?? []).find((p) => p.name.toLowerCase() === ref.toLowerCase() || p.id === ref) ??
    null) as Known | null;
const legacy = (state: GameState) => 'discoveredLocations' in state;
const visited = (p: PlaceRecord | null) => !!p && (p.lastVisitedTurn != null || p.arcStatus === 'visited' || p.arcStatus === 'cleared');
const RAW_ID = /\bplace_[a-z0-9-]+|\b[a-z]+-hub-[a-z0-9-]+\b/i;

describe('brief 43b — discovered places live on PlaceRecord (D-136)', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: LitRPG 56000 travel records the road as known of, and Cathedral Close as visited, on the place records', async () => {
    let state = newGame(56000, 'litrpg');
    expect(legacy(state)).toBe(false);

    state = await pick(state, 'exit:sp-hub-cathedral-close:travel');
    expect(state.currentLocation).toBe(ROAD);
    const road = rec(state, ROAD);
    expect(road?.discovered).toBe(true);
    expect(road?.knownOf).toBe(true);
    expect(visited(road)).toBe(false);
    expect(legacy(state)).toBe(false);

    const close = rec(state, 'Cathedral Close');
    expect(visited(close)).toBe(false);

    state = await pick(state, 'journey:onward');
    expect(state.currentLocation).toBe('Cathedral Close');
    const arrived = rec(state, 'Cathedral Close');
    expect(arrived?.discovered).toBe(true);
    expect(arrived?.knownOf).toBeFalsy();
    expect(visited(arrived)).toBe(true);
    expect(legacy(state)).toBe(false);
  }, 120_000);

  it('must-fail-first: New Game keeps the bible start as known on a place record in all three modes', () => {
    for (const [seed, mode, bible, key] of [
      [56000, 'litrpg', 'summoned-pact', 'place_the-sevenfold-circle-under-valespire-cathedral'],
      [56001, 'rpg', 'salt-road-heist', 'place_where-this-tale-opens'],
      [56002, 'dnd', 'cursed-keep', 'place_greyhollow-at-the-inn'],
    ] as const) {
      const start = newGame(seed, mode, bible);
      expect(isLocationDiscovered(start, key), `${mode} ${key}`).toBe(true);
      expect(discoveredPlaceKeys(start), `${mode}`).toContain(key);
      expect(legacy(start)).toBe(false);
      for (const p of start.places ?? []) {
        expect(p.name).not.toMatch(RAW_ID);
        // The opening placeholder "where this tale opens" is stored under the opening place's own name.
        expect(p.name.toLowerCase(), `${mode}`).not.toBe('where this tale opens');
      }
    }
  });

  it('must-fail-first: the live opening puts the opening placeholder discovery on the place the opening starts in', () => {
    const raw = newGame(56001, 'rpg', 'salt-road-heist');
    const picked = resolveOpeningHookPick(getCampaignBibleById('salt-road-heist')!, raw.seed);
    const attached = attachOpeningInstance(raw, snapshotFromPickedHook(picked), picked?.text);
    const here = (attached.currentLocation ?? '').toLowerCase();
    expect(here).not.toBe('');
    const holder = (attached.places ?? []).find((p) => (p.discoveredKeys ?? []).includes('place_where-this-tale-opens'));
    expect(holder?.name.toLowerCase()).toBe(here);
    expect(holder?.discovered).toBe(true);
    for (const p of attached.places ?? []) expect(p.name.toLowerCase()).not.toBe('where this tale opens');
  });

  it('must-fail-first: a place only mentioned is known of and not on the map until visited', () => {
    const start = newGame(56002, 'dnd', 'cursed-keep');
    const mentioned = discoverLocation(start, 'Lowgate');
    const lowgate = rec(mentioned, 'Lowgate');
    expect(isLocationDiscovered(mentioned, 'Lowgate')).toBe(true);
    expect(lowgate?.discovered).toBe(true);
    expect(visited(lowgate)).toBe(false);
    expect(legacy(mentioned)).toBe(false);

    const unheard = (start.worldAtlas?.settlements ?? []).find((s) => !isLocationDiscovered(start, s.id) && s.name !== 'Lowgate');
    if (unheard) expect(isLocationDiscovered(mentioned, unheard.id)).toBe(false);
  });

  it('must-fail-first: the director lead never names a raw place id', () => {
    const start = newGame(56002, 'dnd', 'broken-crown-keep');
    const state = {
      ...start,
      currentLocation: 'Ernost gatehouse',
      discoveredLocations: ['place_the-sevenfold-circle-under-valespire-cathedral', 'place_where-this-tale-opens'],
      places: [
        { id: 'place_ernost-gatehouse', name: 'Ernost gatehouse', arcStatus: 'closed', closed: true, exits: [], lastVisitedTurn: 40 },
      ],
      progressGovernor: { lastProgressTurn: 1, recentDeltas: [], turnsSinceProgress: 20 },
      turn: 40,
    } as unknown as GameState;
    const loaded = applySaveRepair(state).state;
    const planned = planDirector(loaded);
    const shown = JSON.stringify({
      plan: planned.plan,
      receipts: planned.receipts,
      nudge: planned.state.circling?.lastNudge,
      fired: planned.state.circling?.firedNudges,
    });
    expect(shown).not.toMatch(RAW_ID);
    for (const p of loaded.places ?? []) expect(p.name).not.toMatch(RAW_ID);
  });

  it('must-fail-first: a proposed location that is a raw discovered id resolves to a display name', () => {
    const start = newGame(56000, 'litrpg');
    const old = { ...start, discoveredLocations: ['place_the-sevenfold-circle-under-valespire-cathedral'] } as unknown as GameState;
    const loaded = applySaveRepair(old).state;
    const next = resolveNextLocation(loaded, { proposed: 'place_the-sevenfold-circle-under-valespire-cathedral' });
    expect(next).not.toMatch(RAW_ID);
  });

  it('must-fail-first: an old save moves discoveredLocations onto place records and drops the array', () => {
    const fresh = newGame(56000, 'litrpg');
    const old = {
      ...fresh,
      discoveredLocations: ['place_the-sevenfold-circle-under-valespire-cathedral', 'place_on-the-road-between-places', 'place_cathedral-close', 'sp-hub-lowmarket'],
    } as unknown as GameState;
    const loaded = applySaveRepair(old).state;
    expect(legacy(loaded)).toBe(false);
    expect(rec(loaded, 'Cathedral Close')?.discovered).toBe(true);
    expect(rec(loaded, 'Lowmarket')?.discovered).toBe(true);
    expect(rec(loaded, ROAD)?.knownOf).toBe(true);
    expect(isLocationDiscovered(loaded, 'place_the-sevenfold-circle-under-valespire-cathedral')).toBe(true);
    for (const p of loaded.places ?? []) expect(p.name).not.toMatch(RAW_ID);
  });
});
