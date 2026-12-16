/**
 * Queue g job g4: the place a person's sheet is picked for comes from the place record's kind (D-110), never from words in
 * the place name. `npcSheet.ts` `sheetPlaceFor` read "road" in "Salt Road Waystation" (a town record, D-111), so the
 * people met there were sheeted as road walkers while the Waystation's own townsfolk got the town band (D-115).
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { openDungeonCard } from '../../game/dungeonCard';
import { sheetPlaceFor } from '../../game/npcSheet';
import { placeKindAt } from '../../game/placeRegistry';
import { seat } from '../../game/presentAuthority';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { ORIGIN_QUICK_START_CHIP } from '../../game/rules/rpgOrigin';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { UNDERWAY_HERE } from '../../game/travelJourney';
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

const sheeted = (state: GameState) => (state.npcMemories ?? []).filter((m) => m.sheet);

describe('queue g4 — a sheet is picked for the place record\'s kind, not the place name (D-110, D-115)', () => {
  beforeAll(() => installNodeShims());

  it('must-fail-first: RPG 56001 a newcomer seated at Salt Road Waystation is sheeted for its town kind, not "road"', async () => {
    const start = await resolveTurnHeadless(newGame(56001, 'rpg', 'salt-road-heist'), settings(), ORIGIN_QUICK_START_CHIP, { dryRun: false });
    expect(start.currentLocation).toBe('Salt Road Waystation');
    expect(placeKindAt(start, 'Salt Road Waystation')).toBe('town');
    const look = (start.offeredPad?.chips ?? []).find((c) => c.actionId === 'INTENT_LOOK_AROUND');
    expect(look, `Look around on ${JSON.stringify(start.offeredPad?.chips ?? [])}`).toBeTruthy();
    const after = await resolveTurnHeadless(seat(start, 'Wenna Hale'), settings(), look!.label, { dryRun: false });
    const people = sheeted(after).filter((m) => m.npcName === 'Wenna Hale' || m.location === 'Salt Road Waystation');
    expect(people.map((m) => m.npcName)).toEqual(expect.arrayContaining(['Wenna Hale', 'Sefa Elder']));
    expect(people.map((m) => `${m.npcName}: ${m.sheet!.place}`)).toEqual(people.map((m) => `${m.npcName}: town`));
  }, 120_000);

  it('the sheet place reads the record: an inn, a camp and an atlas ruin keep their authored kinds', () => {
    const keep = newGame(56002, 'dnd', 'cursed-keep');
    expect(placeKindAt(keep, 'Greyhollow Inn')).toBe('inn');
    expect(sheetPlaceFor(keep, 'Greyhollow Inn')).toBe('inn');
    const rpg = newGame(56001, 'rpg', 'salt-road-heist');
    expect(sheetPlaceFor(rpg, 'Consul Caravan Camp')).toBe('camp');
    expect(sheetPlaceFor(rpg, 'Vent Camp')).toBe('dungeon');
    expect(sheetPlaceFor(rpg, 'Salt Road Waystation')).toBe('town');
  });

  it('the trip HERE is the road, and a dungeon room is its dungeon record', () => {
    const rpg = newGame(56001, 'rpg', 'salt-road-heist');
    const underway = { ...rpg, journey: { from: 'Salt Road Waystation', to: 'Vent Camp', legsDone: 1, legsTotal: 4 } } as GameState;
    expect(sheetPlaceFor(underway, UNDERWAY_HERE)).toBe('road');
    const lit = newGame(56000, 'litrpg', 'summoned-pact');
    const inside = openDungeonCard({ ...lit, currentLocation: 'Cathedral Undercroft' } as GameState, 'Cathedral Undercroft');
    expect(inside.currentLocation).not.toBe('Cathedral Undercroft');
    expect(sheetPlaceFor(inside)).toBe(placeKindAt(inside, 'Cathedral Undercroft'));
    expect(sheetPlaceFor(inside)).toBe('dungeon');
  });
});
