/**
 * Queue g job g3 — brief 31 follow-ups under D-110 / D-111, part 2: atlas-only settlements and places the writer registers.
 * The kind on the record comes from its own source data, never from words in the name.
 * Atlas: every LitRPG / RPG / tabletop game seeds the world outline's settlements as records; their authored settlement
 * kind (city, town, village, district, fort, ruin, shore, landmark) never reached `PlaceRecord.kind`, so a ruin of
 * abandoned shafts got the town band (D-114).
 * Writer: `newPlaces[].kind` was a free string, read only for closed / sealed, so a crypt the writer introduced was a town.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { openRouterChatBody } from '../../game/openRouterChat';
import { hubsForBibleId, matchHub } from '../../game/outdoorHubs';
import { placeKindAt } from '../../game/placeRegistry';
import { resolvePlace } from '../../game/places';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { ORIGIN_QUICK_START_CHIP } from '../../game/rules/rpgOrigin';
import { applySaveRepair } from '../../game/saveMigration';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { WRITER_PLACE_KINDS, type EngineMode, type GameState, type Settings } from '../../game/types';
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

const settings = (): Settings =>
  ({ ...createDefaultSettings(), subscriptionTier: 'free', classicMemorableImages: false, visualMode: 'classic' }) as Settings;

function newGame(seed: number, engineMode: EngineMode, bibleId: string): GameState {
  resetWriterQueue();
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  return stampOpening(buildNewGameState({ bibleId, characterName: 'Jax', seed, personality: 'cold-system', engineMode }).state);
}

async function atWaystation(): Promise<GameState> {
  const state = await resolveTurnHeadless(newGame(56001, 'rpg', 'salt-road-heist'), settings(), ORIGIN_QUICK_START_CHIP, { dryRun: false });
  expect(state.currentLocation).toBe('Salt Road Waystation');
  return state;
}

/** Atlas settlement records the campaign's hub bank does not also author. */
function atlasOnly(state: GameState, settlementKind: string) {
  const hubs = hubsForBibleId(state.campaignBibleId);
  return (state.places ?? []).filter((p) => p.settlementKind === settlementKind && !matchHub(hubs, p.name));
}

const townsfolkAt = (state: GameState, place: string) =>
  (state.npcMemories ?? []).filter((m) => m.npcId?.startsWith('town-') && m.location === place);

function lookLabel(state: GameState): string {
  const chip = (state.offeredPad?.chips ?? []).find((c) => c.actionId.includes('INTENT_LOOK_AROUND'));
  if (!chip) throw new Error(`fixture setup: no Look around on pad ${JSON.stringify(state.offeredPad?.chips ?? [])}`);
  return chip.label;
}

const writerBody = (newPlaces: Array<{ name: string; kind: string; exitsTo: string[] }>) =>
  JSON.stringify({ refs: [], lines: [{ fn: 'react', text: 'Dust settled on the boards.', speaker_tok: null }], newPlaces });

describe('queue g3 — atlas-only settlements carry the kind the atlas authored (D-110, D-114)', () => {
  beforeAll(() => installNodeShims());

  it('must-fail-first: RPG 56001 typed travel to an atlas ruin arrives at an empty place', async () => {
    const start = await atWaystation();
    const ruin = atlasOnly(start, 'ruin')[0];
    expect(ruin, 'the RPG 56001 atlas has a ruin the hub bank does not author').toBeTruthy();

    let state = await resolveTurnHeadless(start, settings(), `Travel toward ${ruin!.name}`, { dryRun: false, typed: true });
    expect(state.journey?.to).toBe(ruin!.name);
    for (let i = 0; i < 10 && state.currentLocation !== ruin!.name; i++) {
      const chips = state.offeredPad?.chips ?? [];
      const step = chips.find((c) => c.actionId === 'journey:onward') ?? chips.find((c) => /^journey:meeting:.*:slip$/.test(c.actionId));
      expect(step, `way on at step ${i + 1}: ${JSON.stringify(chips)}`).toBeTruthy();
      state = await resolveTurnHeadless(state, settings(), step!.label, { dryRun: false });
    }
    expect(state.currentLocation).toBe(ruin!.name);
    expect(resolvePlace(state.places, ruin!.name)?.townsfolkSeeded).toBe(true);
    expect(placeKindAt(state, ruin!.name)).toBe('dungeon');
    expect(townsfolkAt(state, ruin!.name)).toEqual([]);
  }, 180_000);

  // Re-approved under D-146: shores and landmarks now author a kind, and the Stonevein Quarry hub is a dungeon (its atlas kind is ruin).
  it('a settled atlas kind is a town; shores and landmarks carry their authored kind (D-146); Stonevein Quarry is a dungeon (D-146)', () => {
    const coast = newGame(56002, 'dnd', 'shattered-coast');
    expect(resolvePlace(coast.places, 'Reedfen Docks')?.kind).toBe('town');
    expect(resolvePlace(coast.places, 'Storm Landing')?.kind).toBe('town');
    expect(resolvePlace(coast.places, 'Tide Road Inn')?.kind).toBe('inn');
    const quarry = resolvePlace(coast.places, 'Stonevein Quarry');
    expect(quarry?.settlementKind).toBe('ruin');
    expect(quarry?.kind).toBe('dungeon');
    expect(placeKindAt(coast, 'Stonevein Quarry')).toBe('dungeon');
  });

  it('an old save takes atlas kinds on load, and a hub record keeps its own', () => {
    const rpg = newGame(56001, 'rpg', 'salt-road-heist');
    expect(atlasOnly(rpg, 'ruin').map((p) => p.kind)).toContain('dungeon');
    for (const fresh of [rpg, newGame(56002, 'dnd', 'shattered-coast')]) {
      const old = { ...fresh, places: (fresh.places ?? []).map((p) => ({ ...p, kind: undefined })) } as GameState;
      expect(applySaveRepair(old).state.places).toEqual(fresh.places);
    }
  });
});

describe('queue g3 — a place the writer registers carries the kind the writer typed (D-110)', () => {
  beforeAll(() => installNodeShims());

  it("the writer's newPlaces kind is a closed list: the place kinds plus closed / sealed", () => {
    const body = openRouterChatBody('deepseek/test', 'sys', 'prompt', 100, { tokenProse: true }) as {
      response_format: { json_schema: { schema: { properties: { newPlaces: { items: { properties: { kind: { enum?: string[] } } } } } } } };
    };
    expect(body.response_format.json_schema.schema.properties.newPlaces.items.properties.kind.enum).toEqual([...WRITER_PLACE_KINDS]);
  });

  it('must-fail-first: RPG 56001 a crypt the writer registers off the Waystation is a dungeon record', async () => {
    const start = await atWaystation();
    writerQueue.text = writerBody([{ name: 'Sunken Toll Crypt', kind: 'dungeon', exitsTo: ['Salt Road Waystation'] }]);
    const after = await resolveTurnHeadless(start, settings(), lookLabel(start), { dryRun: false });
    expect(resolvePlace(after.places, 'Sunken Toll Crypt')?.exits).toContain('Salt Road Waystation');
    expect(placeKindAt(after, 'Sunken Toll Crypt')).toBe('dungeon');
  }, 120_000);

  it("a writer row naming a place that already has a record leaves that record's kind alone", async () => {
    const start = await atWaystation();
    writerQueue.text = writerBody([
      { name: 'Salt Road Waystation', kind: 'dungeon', exitsTo: [] },
      { name: 'Consul Caravan Camp', kind: 'town', exitsTo: [] },
    ]);
    const after = await resolveTurnHeadless(start, settings(), lookLabel(start), { dryRun: false });
    expect(placeKindAt(after, 'Salt Road Waystation')).toBe(placeKindAt(start, 'Salt Road Waystation'));
    expect(placeKindAt(after, 'Consul Caravan Camp')).toBe('camp');
  }, 120_000);

  it('must-fail-first (g3 review): a writer row whose kind is off the newPlaces list registers nothing', async () => {
    const start = await atWaystation();
    writerQueue.text = writerBody([
      { name: 'Tanner Lane', kind: 'street', exitsTo: ['Salt Road Waystation'] },
      { name: 'Sunken Toll Crypt', kind: 'dungeon', exitsTo: ['Salt Road Waystation'] },
    ]);
    const after = await resolveTurnHeadless(start, settings(), lookLabel(start), { dryRun: false });
    expect(resolvePlace(after.places, 'Tanner Lane')).toBeNull();
    expect(placeKindAt(after, 'Sunken Toll Crypt')).toBe('dungeon');
  }, 120_000);
});
