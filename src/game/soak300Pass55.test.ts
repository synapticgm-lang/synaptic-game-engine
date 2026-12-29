/**
 * Pass 55 — a finished fight clears its rounds, place-bound props stay at their place,
 * Story RPG full combat is turn by turn, and the smaller Story RPG deeds reach the bag and the writer.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings, createInitialState } from './defaults';
import { applyTabletopSheet, resolveSheet } from './tabletop/characterBuild';
import { resolveEngineFight } from './engineFight';
import { tickEncounterTerminal } from './encounterTerminalFsm';
import { usesRoundCombat } from './tabletop/roundFight';
import { resolveTypedFreeText } from './typedFreeText';
import { resolveTurnHeadless } from './resolveTurn';
import { buildCompletedEventPacket, formatWriterFacingEvent } from './completedEventPacket';
import { formatFactSheetForWriter, buildFactSheet } from './factSheet';
import { propsHere } from './sceneFacts';
import { stackUnequippedDuplicates } from './inventory';
import { applyTabletopQuestTurn, placeTabletopQuestTargets } from './tabletopQuestProgress';
import { resolveStoryCraftTurn } from './storyCraft';
import { UNDERWAY_HERE } from './locationName';
import { resetWriterQueue } from '../__tests__/replayBank/writerQueue';
import type { GameState, Item, Quest } from './types';

vi.setConfig({ testTimeout: 90_000 });
vi.mock('./aiService', async (orig) => (await import('../__tests__/replayBank/writerQueue')).mockAiService(await orig()));

const full = { ...createDefaultSettings(), combatResolveMode: 'full' as const };
const CHAPEL = 'Stone Doors of the Side Chapel';
const DOORS = 'The Stone Doors of the Side Chapel';
const ROAD = UNDERWAY_HERE;
const DELVE = 'Delve Mouth';

function fighter(over: Partial<GameState> = {}): GameState {
  const s0 = createInitialState('Jax', 'dnd') as GameState;
  const sheet = resolveSheet({
    classId: 'fighter',
    speciesId: 'human',
    backgroundId: 'soldier',
    method: 'point-buy',
    baseScores: { STR: 15, DEX: 8, CON: 14, INT: 8, WIS: 12, CHA: 10 },
    kitId: 'A',
    source: 'build',
  });
  const base = applyTabletopSheet({ ...s0, engineMode: 'dnd' }, sheet);
  return {
    ...base,
    engineMode: 'dnd',
    campaignBibleId: 'cursed-keep',
    turn: 28,
    seed: 'pass55',
    currentLocation: 'Greyhollow Inn',
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    combatResolveMode: 'full',
    ...over,
  } as GameState;
}

function story(over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', 'rpg', undefined, 'pass55-rpg') as GameState;
  return {
    ...base,
    engineMode: 'rpg',
    campaignBibleId: 'embercourt-oath',
    currentLocation: CHAPEL,
    turn: 100,
    seed: 'pass55-rpg',
    character: { ...base.character, name: 'Jax', hp: 24, maxHp: 31 },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    combatResolveMode: 'full',
    places: [
      { id: 'chapel', name: CHAPEL, description: 'Chapel doors.', kind: 'town', exits: [DELVE], props: [{ label: 'chapel eaves', owner: 'place', fixed: true, takeable: false, level: 1, rarity: 'Common', turn: 1 }] },
      { id: 'delve', name: DELVE, description: 'The mouth of the delve.', kind: 'wild', exits: [CHAPEL], props: [] },
    ],
    sceneFacts: {
      crowd: 'sparse',
      noise: 'quiet',
      present: [],
      props: [DOORS, 'chapel eaves'],
      lastBeat: '',
      updatedTurn: 99,
      propsPlace: CHAPEL,
    },
    ...over,
  } as GameState;
}

function writerPayload(state: GameState, action: string): string {
  const packet = buildCompletedEventPacket(state, action);
  const sheet = packet.factSheet ?? buildFactSheet(state, packet, action);
  return `${formatWriterFacingEvent(packet)}\n${formatFactSheetForWriter(sheet)}\n${packet.sceneBlock ?? ''}`;
}

beforeAll(() => {
  const store = new Map<string, string>();
  const localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: () => null,
    length: 0,
  };
  Object.assign(globalThis, { localStorage, window: { localStorage } });
});
beforeEach(() => resetWriterQueue());

describe('Pass 55 — a finished fight clears its rounds', () => {
  const enc = {
    name: 'Bandit',
    level: 1,
    hp: 11,
    maxHp: 11,
    armorClass: 12,
    strength: 10,
    dexterity: 12,
    constitution: 10,
    xpReward: 25,
    goldReward: 0,
  };

  it('T28: a successful parley clears roundCombat, and the receipt names the Bandit', () => {
    const live = fighter({
      activeEncounter: enc as GameState['activeEncounter'],
      roundCombat: { encounterName: 'Bandit', round: 1, foes: [{ name: 'Bandit', hp: 11, maxHp: 11 }] } as GameState['roundCombat'],
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Sister Cala', 'Bandit'], props: [], lastBeat: '', updatedTurn: 27, lastAddressee: 'Sister Cala' },
    });
    const cleared = tickEncounterTerminal(live, 'I persuade the Bandit to stand down.', { parleySucceeded: true });
    expect(cleared.state.activeEncounter).toBeNull();
    expect(cleared.state.roundCombat ?? null).toBeNull();
    const steps = resolveTypedFreeText(live, 'I persuade the Bandit to stand down.');
    expect(steps.receipts.join(' ')).toMatch(/Bandit/);
    expect(steps.receipts.join(' ')).not.toMatch(/Sister Cala/);
    expect(steps.receipts.join(' ')).not.toMatch(/pulls away/);
  });

  it('an attack with no hostile clears leftover rounds and does not stay in combat', async () => {
    const stuck = fighter({
      activeEncounter: null,
      roundCombat: { encounterName: 'Bandit', round: 2, foes: [] } as unknown as GameState['roundCombat'],
    });
    const fought = resolveEngineFight(stuck, 'I attack.');
    expect(fought).toBeNull();
    const next = await resolveTurnHeadless(stuck, full, 'I attack.', { dryRun: true, typed: true });
    expect(next.roundCombat ?? null).toBeNull();
    expect(next.activeEncounter ?? null).toBeNull();
    const fact = `${next.completedEvent?.settledTurn?.fact ?? ''} ${next.completedEvent?.engineResult ?? ''}`;
    expect(fact).toMatch(/No hostile is here/);
  });
});

describe('Pass 55 — chapel props stay at the chapel', () => {
  it('walks chapel to the road to Delve Mouth and keeps the doors out of the writer payload off-site', () => {
    const chapel = story();
    expect(propsHere(chapel).join(' ')).toMatch(/Stone Doors of the Side Chapel/);
    expect(writerPayload(chapel, 'Look around')).toMatch(/Stone Doors of the Side Chapel/);

    const road = story({
      currentLocation: ROAD,
      turn: 109,
      journey: { from: CHAPEL, to: DELVE, legsDone: 1, legsTotal: 3, terrain: 'road', hoursPerLeg: 2 } as GameState['journey'],
      sceneFacts: {
        crowd: 'none',
        noise: 'quiet',
        present: [],
        props: [DOORS, 'chapel eaves'],
        lastBeat: '',
        updatedTurn: 108,
        propsPlace: CHAPEL,
      },
    });
    const roadPayload = writerPayload(road, 'Walk on');
    const roadScene = roadPayload.split('\n').filter((line) => /^(ITEMS:|Features:)/.test(line)).join('\n');
    expect(propsHere(road)).toEqual([]);
    // The road may still name the place the trip left. The doors and eaves are not scenery here.
    expect(roadPayload).not.toMatch(/The Stone Doors of the Side Chapel/);
    expect(roadPayload).not.toMatch(/chapel eaves/);
    expect(roadScene).not.toMatch(/Stone Doors of the Side Chapel/);
    expect(roadScene).not.toMatch(/chapel eaves/);

    const delve = story({
      currentLocation: DELVE,
      turn: 294,
      journey: undefined,
      sceneFacts: {
        crowd: 'sparse',
        noise: 'quiet',
        present: [],
        props: [DOORS, 'chapel eaves'],
        lastBeat: '',
        updatedTurn: 293,
        propsPlace: DELVE,
      },
      locationSheet: {
        name: DELVE,
        climate: '',
        timeOfDay: '',
        interactables: [{ name: DOORS } as never],
        exits: [],
        presentNpcIds: [],
      },
    });
    const delvePayload = writerPayload(delve, 'Look around');
    const delveScene = delvePayload.split('\n').filter((line) => /^(ITEMS:|Features:)/.test(line)).join('\n');
    expect(propsHere(delve)).toEqual([]);
    expect(delvePayload).not.toMatch(/The Stone Doors of the Side Chapel/);
    expect(delvePayload).not.toMatch(/chapel eaves/);
    expect(delveScene).not.toMatch(/Stone Doors of the Side Chapel/);
    expect(delveScene).not.toMatch(/chapel eaves/);
  });
});

describe('Pass 55 — Story RPG full combat is turn by turn', () => {
  it('T135: one Story RPG attack opens a round and does not finish the fight', async () => {
    const rpg = story({
      currentLocation: 'Ash Hall',
      combatResolveMode: 'full',
      activeEncounter: {
        name: 'Bandit',
        level: 3,
        hp: 40,
        maxHp: 40,
        armorClass: 16,
        strength: 12,
        dexterity: 12,
        constitution: 12,
        xpReward: 50,
        goldReward: 0,
      } as GameState['activeEncounter'],
    });
    expect(usesRoundCombat(rpg)).toBe(true);
    expect(usesRoundCombat({ ...rpg, combatResolveMode: 'auto' })).toBe(false);
    const next = await resolveTurnHeadless(rpg, full, 'I attack the Bandit.', { dryRun: true, typed: true });
    expect(next.activeEncounter?.name).toBe('Bandit');
    expect(next.roundCombat).toBeTruthy();
    expect(next.activeEncounter?.hp ?? 0).toBeGreaterThan(0);
    const engine = `${next.completedEvent?.engineResult ?? ''} ${(next.completedEvent as { readerStepResults?: unknown }) ? '' : ''}`;
    expect(`${engine} ${next.log?.slice(-1)[0]?.content ?? ''}`).toMatch(/round 1|fight goes on|Bandit/i);
  });
});

describe('Pass 55 — Story RPG package, repair, travel receipt, and Jerkin stack', () => {
  it('taking the package from Col Elder puts the package in the bag', () => {
    const quest: Quest = {
      id: 'gen-hub-deliver',
      name: 'The sealed package',
      description: 'Carry the package.',
      status: 'active',
      type: 'side',
      giver: 'Col Elder',
      location: 'Ash Hall',
      objectives: [
        { id: 'take', description: 'Take the package from Col Elder', completed: false, people: ['Col Elder'], stepAction: 'other' },
        { id: 'carry', description: 'Carry it safely past bandit country', completed: false, stepAction: 'other' },
      ],
    };
    const hall = story({
      currentLocation: 'Ash Hall',
      quests: [quest],
      inventory: [],
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Col Elder'], props: [], lastBeat: '', updatedTurn: 100 },
      npcMemories: [{ npcId: 'col-elder', npcName: 'Col Elder', disposition: 'neutral', facts: [], lastSeenTurn: 100, location: 'Ash Hall', met: true, roleHint: 'elder' }],
    });
    const placed = placeTabletopQuestTargets(hall);
    const taken = applyTabletopQuestTurn(placed, 'I take the package from Col Elder.');
    expect((taken.state.inventory ?? []).some((item) => /package/i.test(item.name ?? ''))).toBe(true);
    expect(taken.state.quests?.[0]?.objectives?.[0]?.completed).toBe(true);
  });

  it('practising repair of the Hand Axe names the repair for the writer', () => {
    const forge = story({
      currentLocation: 'Town Forge',
      inventory: [{ id: 'axe', name: 'Hand Axe', rarity: 'Common', quantity: 1, itemType: 'weapon' }],
      places: [{ id: 'forge', name: 'Town Forge', description: 'A forge and anvil.', kind: 'town', exits: [] }],
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: [], props: ['forge', 'anvil'], lastBeat: '', updatedTurn: 100, propsPlace: 'Town Forge' },
    });
    const repaired = resolveStoryCraftTurn(forge, 'Practising repair of the Hand Axe');
    expect(repaired?.fact ?? '').toMatch(/Hand Axe/);
    expect(repaired?.fact ?? '').toMatch(/repaired/);
    const packet = buildCompletedEventPacket(repaired!.state, 'Practising repair of the Hand Axe');
    const facing = formatWriterFacingEvent(packet);
    expect(`${facing} ${packet.settledTurn?.fact ?? ''} ${packet.engineResult ?? ''}`).toMatch(/Hand Axe/);
    expect(`${facing} ${packet.settledTurn?.fact ?? ''}`).toMatch(/repair/i);
  });

  it('T182: Travel on that arrives is not logged as an unplaced move', async () => {
    const arrived = story({
      currentLocation: DELVE,
      journey: undefined,
      turn: 182,
    });
    const steps = resolveTypedFreeText(arrived, 'Travel on');
    expect(steps.receipts.join(' ')).not.toMatch(/unplaced move/);
    expect(steps.receipts.join(' ')).not.toMatch(/not done: other/);
    const next = await resolveTurnHeadless(arrived, full, 'Travel on', { dryRun: true, typed: true });
    const receipt = `${(next.completedEvent?.readerStepResults ?? []).map((step) => `${step.tried} ${step.reason}`).join(' ')} ${next.completedEvent?.settledTurn?.fact ?? ''}`;
    expect(receipt).not.toMatch(/unplaced move/);
    expect(receipt).not.toMatch(/not done: other/);
  });

  it('Jerkin x3 and a separate Jerkin become one stack', () => {
    const bag: Item[] = [
      { id: 'j1', name: 'Jerkin', rarity: 'Common', quantity: 3, itemType: 'armor' },
      { id: 'j2', name: 'Jerkin', rarity: 'Common', quantity: 1 },
    ];
    const stacked = stackUnequippedDuplicates(bag);
    expect(stacked).toHaveLength(1);
    expect(stacked[0]?.quantity).toBe(4);
    const sheet = story({ inventory: bag });
    const packet = buildCompletedEventPacket(sheet, 'Look around');
    const facts = formatFactSheetForWriter(packet.factSheet ?? buildFactSheet(sheet, packet, 'Look around'));
    expect(facts).toMatch(/Jerkin x4/);
    expect(facts).not.toMatch(/Jerkin x3/);
    expect(facts).toMatch(/Common Jerkin x4/);
  });
});
