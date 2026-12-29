/**
 * Pass 56 — a failed parley keeps the fight, tabletop XP stays cumulative,
 * a named load is taken from its holder, and chapel landmarks stay off the road.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings, createInitialState } from './defaults';
import { applyTabletopSheet, resolveSheet } from './tabletop/characterBuild';
import { resolveTurnHeadless } from './resolveTurn';
import { pinDice } from './seededRng';
import { applyCharacterXpGain } from './characterXp';
import { parsePlayerSteps, sheetContextFromState } from './intentParser';
import { pcWeaponName } from './tabletop/combatChips';
import { generateLibraryQuest } from './questGenerator';
import { buildCompletedEventPacket, formatWriterFacingEvent } from './completedEventPacket';
import { formatFactSheetForWriter, buildFactSheet } from './factSheet';
import { resolveStoryCraftTurn } from './storyCraft';
import { applyHostilePresentLeave } from './npcMemory';
import { UNDERWAY_HERE } from './locationName';
import { resetWriterQueue } from '../__tests__/replayBank/writerQueue';
import type { GameState, Item, Quest } from './types';

vi.setConfig({ testTimeout: 90_000 });
vi.mock('./aiService', async (orig) => (await import('../__tests__/replayBank/writerQueue')).mockAiService(await orig()));

const full = { ...createDefaultSettings(), combatResolveMode: 'full' as const };
const CHAPEL = 'Stone Doors of the Side Chapel';
const ROAD = UNDERWAY_HERE;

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
    turn: 40,
    seed: 'pass56',
    currentLocation: 'Greyhollow Inn',
    character: { ...base.character, name: 'Jax', hp: 40, maxHp: 40 },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    firstFightGateDone: true,
    combatResolveMode: 'full',
    ...over,
  } as GameState;
}

function story(over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', 'rpg', undefined, 'pass56-rpg') as GameState;
  return {
    ...base,
    engineMode: 'rpg',
    campaignBibleId: 'embercourt-oath',
    currentLocation: CHAPEL,
    turn: 100,
    seed: 'pass56-rpg',
    character: { ...base.character, name: 'Jax', hp: 24, maxHp: 31 },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    combatResolveMode: 'full',
    places: [
      { id: 'chapel', name: CHAPEL, description: 'Chapel doors.', kind: 'town', exits: ['Delve Mouth'], props: [{ label: 'chapel eaves', owner: 'place', fixed: true, takeable: false, level: 1, rarity: 'Common', turn: 1 }] },
      { id: 'delve', name: 'Delve Mouth', description: 'The mouth of the delve.', kind: 'wild', exits: [CHAPEL], props: [] },
    ],
    sceneFacts: {
      crowd: 'sparse',
      noise: 'quiet',
      present: [],
      props: ['The Stone Doors of the Side Chapel', 'chapel eaves'],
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

const bandit = {
  name: 'Bandit',
  level: 1,
  hp: 30,
  maxHp: 30,
  armorClass: 12,
  strength: 10,
  dexterity: 12,
  constitution: 10,
  xpReward: 25,
  goldReward: 0,
};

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
afterEach(() => pinDice(null));

describe('Pass 56 — a failed parley keeps the fight', () => {
  it('a failed parley leaves the encounter, pays no XP, and tells the writer it failed', async () => {
    let first = true;
    pinDice(() => (first ? ((first = false), 0.01) : 0.5));
    const live = fighter({
      activeEncounter: bandit as GameState['activeEncounter'],
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Bandit', 'Sister Cala'], props: [], lastBeat: '', updatedTurn: 39 },
      character: { ...fighter().character, xp: 0, level: 1 },
    });
    const xpBefore = live.character.xp ?? 0;
    const next = await resolveTurnHeadless(live, full, 'I parley with the Bandit.', { dryRun: true, typed: true });
    expect(next.turn).toBeGreaterThan(live.turn ?? 0);
    expect(next.activeEncounter?.name).toBe('Bandit');
    expect(next.roundCombat).toBeTruthy();
    expect(next.character.xp ?? 0).toBe(xpBefore);
    const fact = `${next.completedEvent?.settledTurn?.fact ?? ''} ${next.completedEvent?.engineResult ?? ''} ${(next.completedEvent?.readerStepResults ?? []).map((s) => s.reason).join(' ')}`;
    expect(fact).toMatch(/parley failed|refused terms|fight continued|forces the fight/i);
    expect(fact).not.toMatch(/accepted terms and stood down/);
  });
});

describe('Pass 56 — an attack does not make a bystander pull away', () => {
  it('a normal attack does not receipt pulls away', async () => {
    const live = fighter({
      activeEncounter: bandit as GameState['activeEncounter'],
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Bandit', 'Sister Cala'], props: [], lastBeat: '', updatedTurn: 39 },
    });
    const next = await resolveTurnHeadless(live, full, 'I attack the Bandit.', { dryRun: true, typed: true });
    const text = `${next.completedEvent?.engineResult ?? ''} ${(next.completedEvent?.readerStepResults ?? []).map((s) => s.reason).join(' ')} ${next.log?.slice(-1)[0]?.content ?? ''}`;
    expect(text).not.toMatch(/pulls away and will not stay to be handled/);
  });

  it('a named grab still makes that person pull away', () => {
    const live = fighter({
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Sefa'], props: [], lastBeat: '', updatedTurn: 39 },
      npcMemories: [{ npcId: 'sefa', npcName: 'Sefa', disposition: 'neutral', facts: [], lastSeenTurn: 39, met: true }],
    });
    const left = applyHostilePresentLeave(live, "I grab Sefa's arm and will not let go.");
    expect(left.receipts.join(' ')).toMatch(/pulls away and will not stay to be handled/);
  });
});

describe('Pass 56 — tabletop XP stays cumulative', () => {
  it('reaching level 2 keeps 300 XP and sets the next threshold to 900', () => {
    const c = fighter().character;
    const up = applyCharacterXpGain({ ...c, level: 1, xp: 280, xpToNext: 300 }, 25, 'dnd');
    expect(up.character.level).toBe(2);
    expect(up.character.xp).toBe(305);
    expect(up.character.xpToNext).toBe(900);
  });

  it('a remainder save is lifted onto the cumulative total before the next award', () => {
    const c = fighter().character;
    const up = applyCharacterXpGain({ ...c, level: 2, xp: 5, xpToNext: 600 }, 10, 'dnd');
    expect(up.character.level).toBe(2);
    expect(up.character.xp).toBe(315);
    expect(up.character.xpToNext).toBe(900);
  });
});

describe('Pass 56 — the package, the confront step, and the chapel name', () => {
  it("take Col Elder's package targets the package and puts it in the bag", async () => {
    const quest: Quest = {
      id: 'gen-hub-deliver',
      name: 'The sealed package',
      description: 'Carry the package.',
      status: 'active',
      type: 'side',
      giver: 'Col Elder',
      location: CHAPEL,
      objectives: [
        { id: 'take', description: 'Take the package from Col Elder', completed: false, people: ['Col Elder'], stepAction: 'other' },
        { id: 'carry', description: 'Carry it safely past bandit country', completed: false, stepAction: 'other' },
      ],
    };
    const hall = story({
      quests: [quest],
      inventory: [],
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Col Elder'], props: [], lastBeat: '', updatedTurn: 99, propsPlace: CHAPEL },
      npcMemories: [{ npcId: 'col-elder', npcName: 'Col Elder', disposition: 'neutral', facts: [], lastSeenTurn: 99, location: CHAPEL, met: true, roleHint: 'elder' }],
    });
    const steps = parsePlayerSteps("take Col Elder's package", sheetContextFromState(hall)).steps;
    expect(steps[0]?.target ?? '').toMatch(/package/i);
    expect(steps[0]?.target ?? '').not.toMatch(/Col Elder/i);
    const next = await resolveTurnHeadless(hall, full, "take Col Elder's package", { dryRun: true, typed: true });
    expect((next.inventory ?? []).some((item) => /package/i.test(item.name ?? ''))).toBe(true);
    expect(next.quests?.[0]?.objectives?.[0]?.completed).toBe(true);
    const fact = `${next.completedEvent?.settledTurn?.fact ?? ''} ${next.completedEvent?.engineResult ?? ''}`;
    expect(fact).not.toMatch(/found nothing to take|threat resisted/i);
  });

  it('Pickpocket Season confronts a creature, not the chapel doors', () => {
    const made = generateLibraryQuest(story({ currentLocation: 'Market Square' }), {
      blueprintId: 'MKT-01',
      giver: 'Col Elder',
      place: 'Market Square',
      targetPlace: CHAPEL,
      questId: 'mkt-01-pass56',
    });
    const steps = (made.quest?.objectives ?? []).map((o) => o.description).join(' | ');
    expect(steps).toMatch(/Confront the /);
    expect(steps).not.toMatch(/Confront the Stone Doors/);
    expect(steps).not.toMatch(/Stone Doors of the Side Chapel/);
  });

  it('a road writer payload does not list the chapel doors as cast or as the current objective', () => {
    const road = story({
      currentLocation: ROAD,
      turn: 109,
      quests: [{
        id: 'mkt-01-pass56',
        name: 'Pickpocket Season',
        description: 'Purses vanish.',
        status: 'active',
        type: 'side',
        revealed: true,
        objectives: [
          { id: 'confront', description: `Confront the ${CHAPEL}`, completed: false, stepAction: 'other' },
        ],
      }],
      journey: { from: CHAPEL, to: 'Delve Mouth', legsDone: 1, legsTotal: 3, terrain: 'road', hoursPerLeg: 2 } as GameState['journey'],
      sceneFacts: {
        crowd: 'none',
        noise: 'quiet',
        present: [],
        props: ['The Stone Doors of the Side Chapel', 'chapel eaves'],
        lastBeat: '',
        updatedTurn: 108,
        propsPlace: CHAPEL,
      },
    });
    const payload = writerPayload(road, 'Walk on');
    const cast = payload.split('\n').find((line) => line.startsWith('ALLOWED CAST:')) ?? '';
    expect(cast).not.toMatch(/Stone Doors|Chapel|Delve Mouth/);
    const questLine = payload.split('\n').filter((line) => /Pickpocket|Confront|objective|Quest/i.test(line)).join('\n');
    expect(questLine).not.toMatch(/Stone Doors of the Side Chapel/);
  });
});

describe('Pass 56 — Hand Axe, repair wording, Jerkin rows, and ordinary talk', () => {
  it('a carried Hand Axe is the weapon, not an Unarmed Strike', () => {
    const armed = story({
      inventory: [{ id: 'axe', name: 'Hand Axe', rarity: 'Common', quantity: 1, itemType: 'weapon' }],
    });
    expect(pcWeaponName(armed)).toBe('Handaxe');
  });

  it('practising repairing and sharpening the Hand Axe repairs it', () => {
    const forge = story({
      currentLocation: 'Town Forge',
      inventory: [{ id: 'axe', name: 'Hand Axe', rarity: 'Common', quantity: 1, itemType: 'weapon' }],
      places: [{ id: 'forge', name: 'Town Forge', description: 'A forge and anvil.', kind: 'town', exits: [] }],
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: [], props: ['forge', 'anvil'], lastBeat: '', updatedTurn: 100, propsPlace: 'Town Forge' },
    });
    const line = 'I practise repairing my Hand Axe and sharpening its edge with whatever tools are available here.';
    const repaired = resolveStoryCraftTurn(forge, line);
    expect(repaired?.fact ?? '').toMatch(/Hand Axe/);
    expect(repaired?.fact ?? '').toMatch(/repaired/);
  });

  it('split Jerkin rows name their rarity', () => {
    const bag: Item[] = [
      { id: 'j1', name: 'Jerkin', rarity: 'Common', quantity: 1, itemType: 'armor' },
      { id: 'j2', name: 'Jerkin', rarity: 'Uncommon', quantity: 1, itemType: 'armor' },
    ];
    const sheet = story({ inventory: bag });
    const packet = buildCompletedEventPacket(sheet, 'Look around');
    const facts = formatFactSheetForWriter(packet.factSheet ?? buildFactSheet(sheet, packet, 'Look around'));
    expect(facts).toMatch(/Common Jerkin/);
    expect(facts).toMatch(/Uncommon Jerkin/);
  });

  it('ordinary talk and a firm question stay talk', () => {
    const hall = fighter({
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Sister Cala'], props: [], lastBeat: '', updatedTurn: 39 },
    });
    const calm = parsePlayerSteps('I talk to Sister Cala about the road.', sheetContextFromState(hall)).steps;
    const firm = parsePlayerSteps('I say to Sister Cala, calmly but firmly: "That is not the whole truth. What are you leaving out?"', sheetContextFromState(hall)).steps;
    expect(calm[0]?.action).toBe('talk');
    expect(firm[0]?.action).not.toBe('intimidate');
    expect(firm[0]?.action).toBe('talk');
  });
});
