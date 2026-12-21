/**
 * Queue j job j11 (D-146, under D-110 and D-114) — story place kinds live in one per-story table that
 * story-place registration reads; each atlas shore and landmark settlement has a kind; the shattered-coast
 * hubs Stonevein Quarry (ruin, so dungeon) and Salt-Stained Keep (dungeon site) have kind dungeon.
 * Through New Game (buildNewGameState) and the live turn (resolveTurnHeadless).
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ALL_CAMPAIGN_BIBLES } from '../../data/campaigns';
import { WORLD_OUTLINES } from '../../data/worldOutlines';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { hubsForBibleId } from '../../game/outdoorHubs';
import { placeKindAt } from '../../game/placeRegistry';
import { resolvePlace } from '../../game/places';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { applySaveRepair } from '../../game/saveMigration';
import { storyPlacesForBible } from '../../game/storyDataBoundary';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { PLACE_KINDS, type EngineMode, type GameState, type Settings } from '../../game/types';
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

const HUBLESS = ALL_CAMPAIGN_BIBLES.filter((b) => hubsForBibleId(b.id).length === 0);

function lookLabel(state: GameState): string {
  const chips = state.offeredPad?.chips ?? [];
  const chip = chips.find((c) => c.actionId.includes('INTENT_LOOK_AROUND')) ?? chips.find((c) => /look/i.test(c.label)) ?? chips[0];
  if (chip) return chip.label;
  return (state.choices ?? [])[0] ?? 'Look around';
}

describe('queue j11 — story places in hubless campaigns carry their authored kind (D-146)', () => {
  beforeAll(() => installNodeShims());

  it('must-fail-first: every story place registered for a hubless campaign has a kind on its record', () => {
    const missing: string[] = [];
    for (const bible of HUBLESS) {
      for (const p of storyPlacesForBible(bible)) {
        if (!p.kind || !(PLACE_KINDS as readonly string[]).includes(p.kind)) missing.push(`${bible.id}: ${p.name}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('must-fail-first: New Game records in hubless campaigns take the kind their source description gives', () => {
    const ember = newGame(56001, 'rpg', 'embercourt-oath');
    expect(ember.currentLocation).toBe('Iron Grate in the Cells');
    expect(resolvePlace(ember.places, 'Iron Grate in the Cells')?.kind).toBe('cell');
    expect(placeKindAt(ember, 'Iron Grate in the Cells')).toBe('cell');
    expect(resolvePlace(ember.places, 'Embercourt cells under the hall')?.kind).toBe('cell');
    expect(resolvePlace(ember.places, 'the road to Embercourt')?.kind).toBe('road');

    const lanterns = newGame(56001, 'rpg', 'twin-lanterns');
    expect(resolvePlace(lanterns.places, 'Straw-filled Stall')?.kind).toBe('inn');
    expect(resolvePlace(lanterns.places, 'the Twin Lanterns inn common room')?.kind).toBe('inn');
    expect(resolvePlace(lanterns.places, 'the road sign for Twin Lanterns')?.kind).toBe('road');

    const crown = newGame(56002, 'dnd', 'broken-crown-keep');
    expect(resolvePlace(crown.places, 'Clan Tents')?.kind).toBe('camp');
    expect(resolvePlace(crown.places, 'a camp outside Ernost Keep')?.kind).toBe('camp');
    expect(resolvePlace(crown.places, 'the undercroft stair of Ernost Keep')?.kind).toBe('dungeon');
    expect(resolvePlace(crown.places, 'Ernost Upper Floors')?.kind).toBe('dungeon');

    const ash = newGame(56000, 'rpg', 'ashline-convoy');
    expect(resolvePlace(ash.places, 'Ruts at the Back of the Line')?.kind).toBe('road');
    expect(resolvePlace(ash.places, 'Center of the Dark Camp')?.kind).toBe('camp');
    expect(resolvePlace(ash.places, 'a burned village on the Ashline')?.kind).toBe('dungeon');

    const mill = newGame(56000, 'dnd', 'millstone-road');
    expect(resolvePlace(mill.places, 'Ford Camp')?.kind).toBe('camp');
    expect(resolvePlace(mill.places, 'Muddy Road')?.kind).toBe('road');
    expect(resolvePlace(mill.places, 'Roadside Tavern')?.kind).toBe('inn');
    expect(resolvePlace(mill.places, 'Millstone Ford')?.kind).toBe('town');

    const still = newGame(56001, 'dnd', 'stillroot-veil');
    expect(resolvePlace(still.places, 'Stillroot Inn')?.kind).toBe('inn');
    expect(resolvePlace(still.places, "Peat-Cutters' Camp")?.kind).toBe('camp');

    const way = newGame(56002, 'rpg', 'wayfarers-map');
    expect(resolvePlace(way.places, 'an inn that is on no gazetteer')?.kind).toBe('inn');
    expect(resolvePlace(way.places, 'Muddy Fork in the Road')?.kind).toBe('road');
  });

  it('must-fail-first: the kind stays on the record after a live turn in a hubless campaign', async () => {
    const start = newGame(56001, 'rpg', 'embercourt-oath');
    const after = await resolveTurnHeadless(start, settings(), lookLabel(start), { dryRun: false });
    expect(placeKindAt(after, 'Iron Grate in the Cells')).toBe('cell');
    expect(resolvePlace(after.places, 'the road to Embercourt')?.kind).toBe('road');
  }, 120_000);

  it('hubless stories named by g2 are all outside the hub bank', () => {
    for (const id of ['millstone-road', 'broken-crown-keep', 'verdant-blight', 'stillroot-veil', 'embercourt-oath', 'ashline-convoy', 'twin-lanterns', 'wayfarers-map']) {
      expect(hubsForBibleId(id), id).toEqual([]);
      expect(HUBLESS.some((b) => b.id === id), id).toBe(true);
    }
  });
});

describe('queue j11 — atlas shores and landmarks, and the shattered-coast dungeon hubs (D-146)', () => {
  beforeAll(() => installNodeShims());

  it('must-fail-first: every atlas shore and landmark settlement authors a place kind', () => {
    const rows = WORLD_OUTLINES.flatMap((o) => o.settlements.filter((s) => s.kind === 'shore' || s.kind === 'landmark'));
    expect(rows.length).toBeGreaterThan(0);
    const missing = rows.filter((s) => {
      const k = (s as { placeKind?: string }).placeKind;
      return !k || !(PLACE_KINDS as readonly string[]).includes(k);
    });
    expect(missing.map((s) => s.name)).toEqual([]);
  });

  it('must-fail-first: shattered-coast records carry the authored kinds', () => {
    const coast = newGame(56002, 'dnd', 'shattered-coast');
    expect(resolvePlace(coast.places, 'Tide Road Inn')?.kind).toBe('inn');
    expect(resolvePlace(coast.places, 'Storm Landing')?.kind).toBe('town');
    expect(resolvePlace(coast.places, 'Lampwood Trailhead')?.kind).toBe('road');
    expect(resolvePlace(coast.places, 'Granite Switchback')?.kind).toBe('road');
    expect(resolvePlace(coast.places, 'Great Lift')?.kind).toBe('town');
    expect(placeKindAt(coast, 'Stonevein Quarry')).toBe('dungeon');
    expect(resolvePlace(coast.places, 'Stonevein Quarry')?.kind).toBe('dungeon');
    expect(placeKindAt(coast, 'Salt-Stained Keep')).toBe('dungeon');
    expect(resolvePlace(coast.places, 'Salt-Stained Keep')?.kind).toBe('dungeon');
    expect(resolvePlace(coast.places, 'Reedfen Docks')?.kind).toBe('town');
  });

  it('must-fail-first: atlas shores and landmarks on other outlines carry their kinds', () => {
    const kinds = new Map<string, string | undefined>();
    for (const [seed, mode, bible] of [
      [56000, 'litrpg', 'summoned-pact'],
      [56001, 'rpg', 'salt-road-heist'],
      [56002, 'dnd', 'cursed-keep'],
      [19054, 'litrpg', 'summoned-pact'],
      [1, 'litrpg', 'gatebreak-ward'],
    ] as Array<[number, EngineMode, string]>) {
      const st = newGame(seed, mode, bible);
      for (const p of st.places ?? []) {
        if (p.settlementKind === 'shore' || p.settlementKind === 'landmark') kinds.set(p.name, p.kind);
      }
    }
    expect(kinds.size).toBeGreaterThan(0);
    expect([...kinds.entries()].filter(([, k]) => !k).map(([n]) => n)).toEqual([]);
    if (kinds.has('Saddle Camp')) expect(kinds.get('Saddle Camp')).toBe('camp');
  });

  it('an old save takes the story, atlas and hub kinds on load', () => {
    for (const fresh of [
      newGame(56001, 'rpg', 'embercourt-oath'),
      newGame(56000, 'dnd', 'millstone-road'),
      newGame(56002, 'dnd', 'shattered-coast'),
      newGame(56001, 'rpg', 'twin-lanterns'),
    ]) {
      const old = { ...fresh, places: (fresh.places ?? []).map((p) => ({ ...p, kind: undefined })) } as GameState;
      const restored = applySaveRepair(old).state.places ?? [];
      const want = (fresh.places ?? []).map((p) => [p.name, p.kind ?? null]);
      const got = restored.map((p) => [p.name, p.kind ?? null]);
      expect(got).toEqual(want);
    }
  });
});
