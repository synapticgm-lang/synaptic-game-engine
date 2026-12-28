/**
 * Pass 49 — root fixes for the faults a 3×300 live soak still showed: quest credit for acts that never took the step,
 * place titles split into people, misread trips and searches, journeys ended by looking, a boss no code ever placed,
 * bag contradictions, and a page printed twice.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { bagIssue, contradictedObject, missingObjectIssue } from '../game/claimedWork';
import { buildCompletedEventPacket, polishStoryJoins } from '../game/completedEventPacket';
import { createDefaultSettings, createInitialState } from '../game/defaults';
import { attackObject, parsePlayerIntent } from '../game/intentParser';
import { validateActionHard } from '../game/actionValidation';
import { isNeverCastTitle, isPieceOfTitle } from '../game/neverCast';
import { openingCastNames } from '../game/openingEstablishment';
import { extractNamesFromHookText } from '../game/openingPin';
import { soughtPlaceFact, staysPut, typedDestination } from '../game/placeSeek';
import { asksAboutSomethingElse, deedActionSatisfied } from '../game/questDeed';
import { findQuestTargets } from '../game/questTargets';
import { resolveTurnHeadless } from '../game/resolveTurn';
import { commitTravel } from '../game/travelJourney';
import { sheetFromState, type SettledTurnRecord } from '../game/turnPrimaryEvent';
import { recordNpcTreatmentFromAction } from '../game/npcMemory';
import { stanceEventFromAction } from '../game/npcStance';
import { runWriterTurnWithFightRetry } from '../game/writerTurn';
import { resetWriterQueue } from './replayBank/writerQueue';
import type { EngineMode, GameState, Item, Quest } from '../game/types';

vi.setConfig({ testTimeout: 90_000 });
vi.mock('../game/aiService', async (orig) => (await import('./replayBank/writerQueue')).mockAiService(await orig()));

const settings = createDefaultSettings();

function scene(mode: EngineMode, turn: number, place: string, people: string[], over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', mode, undefined, `pass49-${mode}`) as GameState;
  return {
    ...base,
    engineMode: mode,
    currentLocation: place,
    turn,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    places: [{ id: 'p', name: place, description: 'A plain place.', kind: 'town' }],
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: people, props: [], lastBeat: '', updatedTurn: turn },
    npcMemories: people.map((name) => ({ npcId: name.toLowerCase().replace(/ /g, '-'), npcName: name, disposition: 'neutral', facts: [], lastSeenTurn: turn, location: place, met: true })),
    ...over,
  } as unknown as GameState;
}

const play = (state: GameState, line: string) => resolveTurnHeadless(state, settings, line, { dryRun: true, typed: true });
const settledOf = (state: GameState): SettledTurnRecord => state.completedEvent!.settledTurn!;
const thing = (name: string, over: Partial<Item> = {}): Item => ({ id: name.toLowerCase().replace(/ /g, '-'), name, rarity: 'Common', quantity: 1, itemType: 'misc', description: '', ...over } as Item);

function quest(id: string, steps: { text: string; done?: boolean; place?: string; people?: string[] }[], over: Partial<Quest> = {}): Quest {
  return {
    id, name: id, status: 'active', revealed: true, type: 'main', description: '',
    objectives: steps.map((step, i) => ({ id: `${id}-${i}`, description: step.text, completed: !!step.done, placeId: step.place ?? null, people: step.people })),
    ...over,
  } as unknown as Quest;
}

type Line = { fn: string; text: string; speaker_tok?: string };
const wire = (lines: Line[], refs: { tok: string; id: string; use: string }[] = []) => JSON.stringify({ refs, lines });
async function publish(state: GameState, line: string, first: string, second = first) {
  const packet = buildCompletedEventPacket(state, line, { typed: true });
  const settled = { ...state, completedEvent: packet };
  const asked: string[] = [];
  const check = { state: settled, playerInput: line, intent: parsePlayerIntent(line, settled), engineFact: packet.engineResult ?? line, previousGm: '' };
  const turn = await runWriterTurnWithFightRetry({ firstRaw: first, packet, check, rewrite: async (problem) => { asked.push(problem); return second; } });
  return { turn, asked };
}

beforeAll(() => {
  const store = new Map<string, string>();
  const localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), clear: () => store.clear(), key: () => null, length: 0 };
  Object.assign(globalThis, { localStorage, window: { localStorage } });
});
beforeEach(() => resetWriterQueue());

const PLAZA = 'Spire Gate Plaza';
const HIGH_TABLE = 'Shadow Behind the High Table';
const plaza = (over: Partial<GameState> = {}) => scene('litrpg', 100, PLAZA, ['Rhea Thatch'], { campaignBibleId: 'ascending-spire', ...over });
const feast = (over: Partial<GameState> = {}) => scene('rpg', 100, 'Embercourt feast', ['Dara Hollin', 'Hobb Rowan'], { campaignBibleId: 'embercourt-oath', ...over });
const moot = (over: Partial<GameState> = {}) => scene('dnd', 100, 'Village Moot', ['Hale Jessop'], { campaignBibleId: 'greenmark', ...over });
const wager = (done: number) => quest('wager', [
  { text: 'Take the package from Dara Hollin', done: done > 0, people: ['Dara Hollin'] },
  { text: 'Carry it safely past bandit country', done: done > 1 },
  { text: 'Hand it over at Stone Doors of the Side Chapel', done: done > 2 },
]);
const ascent = (done: number) => quest('ascent', ['Enter the Spire', 'Survive Floor 1 laws', 'Defeat Floor Warden', 'Exit and register'].map((text, i) => ({ text, done: i < done, place: PLAZA })));
const mine = (state: GameState, id: string) => (state.quests.find((row) => row.id === id)?.objectives ?? []).map((o) => (o.completed ? 1 : 0)).join('');
const road = (over: Record<string, unknown> = {}) => plaza({
  currentLocation: 'On the road between places',
  journey: { from: 'Lowgate', to: PLAZA, ground: 'Back streets', terrain: 'streets', legsTotal: 2, legsDone: 1, hoursPerLeg: 0.25, startedTurn: 99, ...over } as never,
});

describe('Pass 49 item 1 — a quest step is credited only for its own act, and the page is told', () => {
  it('Story RPG T69: a failed repair for Dara Hollin does not take her package', async () => {
    const next = await play(feast({ quests: [wager(0)] }), 'I repair a dented shield or a broken tool for Dara Hollin at the forge.');
    expect(mine(next, 'wager')).toBe('000');
    expect(settledOf(next).outcome).toBe('failure');
    expect(next.character.xp ?? 0).toBe(0);
  });

  it('Story RPG T107: looking for a forge does not carry a package past anything', async () => {
    expect(mine(await play(feast({ quests: [wager(1)] }), 'I look for a forge.'), 'wager')).toBe('100');
  });

  it('Story RPG T144: arriving is not handing over, and the handover itself is credited and told', async () => {
    const there = () => feast({ currentLocation: 'Stone Doors of the Side Chapel', quests: [wager(2)] });
    expect(mine(await play(there(), 'I look around.'), 'wager')).toBe('110');
    const given = await play(there(), 'I hand over the package.');
    expect(mine(given, 'wager')).toBe('111');
    expect(settledOf(given).fact).toMatch(/handed it over/i);
    expect(settledOf(given).eventOutcome).not.toBe('blocked');
  });

  it.each([
    ['T208', [{ text: 'Learn where the Skeleton threatens Village Moot', done: true }, { text: 'Confront the Skeleton' }], 'Ask Hale Jessop about the gate.', '10'],
    ['T209', [{ text: 'Confront the Skeleton', done: true }, { text: 'Report back to Zora' }], 'Ask Hale Jessop about shelter.', '10'],
    ['T298', [{ text: 'Take the package from Hale Jessop' }], 'Ask Hale Jessop about shelter.', '0'],
  ])('Tabletop %s: a question about something else credits nothing', async (_turn, steps, line, after) => {
    expect(mine(await play(moot({ quests: [quest('z', steps)] }), line), 'z')).toBe(after);
  });

  it('Tabletop T168: reading the Baroness is not bringing proof', () => {
    expect(deedActionSatisfied('Bring proof to the Baroness', 'I read the Baroness.')).toBe(false);
    expect(deedActionSatisfied('Bring proof to the Baroness', 'I show the Baroness the evidence.')).toBe(true);
  });

  it('a failed act takes no step, whatever its words say', () => {
    const at = feast({ quests: [{ ...wager(0), objectives: wager(0).objectives!.map((o, i) => (i ? o : { ...o, target: { kind: 'person', name: 'Dara Hollin' } })) } as Quest] });
    expect(findQuestTargets(at, 'I take the package from Dara Hollin.', true).receipts).toEqual([]);
    expect(findQuestTargets(at, 'I take the package from Dara Hollin.').receipts).toHaveLength(1);
  });

  it('LitRPG T112: entering the Spire moves the player through its gate, and only then is it credited', async () => {
    const next = await play(plaza({ quests: [ascent(0)] }), 'I enter the Spire.');
    expect(next.journey?.to).toBe('Floor 1 Antechamber');
    expect(mine(next, 'ascent')).toBe('0000');
    expect(settledOf(next).fact).toMatch(/set out toward Floor 1 Antechamber/);
    expect(settledOf(next).fact).not.toMatch(/entered the Spire/);
    const arrived = await play(next, 'Walk on');
    expect(arrived.currentLocation).toBe('Floor 1 Antechamber');
    expect(mine(arrived, 'ascent')).toBe('1000');
  });

  it('a topic is only the step when it shares something with it', () => {
    expect(asksAboutSomethingElse('Ask Hale about shelter', ['Take the package from Hale'])).toBe(true);
    expect(asksAboutSomethingElse('Ask Hale about the package', ['Take the package from Hale'])).toBe(false);
  });
});

describe('Pass 49 item 2 — a title is never split into people', () => {
  const known = () => feast({ places: [{ id: 'h', name: HIGH_TABLE, description: '', kind: 'town' }] as never });

  it('neither half of a place title can be cast', () => {
    for (const half of ['Shadow Behind', 'High Table']) {
      expect(isPieceOfTitle(half, HIGH_TABLE)).toBe(true);
      expect(isNeverCastTitle(half, known())).toBe(true);
    }
  });

  it('a quest step or a quest name protects its title too', () => {
    const state = feast({ quests: [quest('x', [{ text: 'Wait', place: HIGH_TABLE }], { name: 'Whispers Under the Broken Crown' })] });
    expect(isNeverCastTitle('High Table', state)).toBe(true);
    expect(isNeverCastTitle('Broken Crown', state)).toBe(true);
  });

  it('a person inside a title is still a person', () => {
    expect(isPieceOfTitle('Mira Keene', 'A Word with Mira Keene')).toBe(false);
    expect(isPieceOfTitle('Dara Hollin', "Dara Hollin's Wager at the Gate")).toBe(false);
    expect(isPieceOfTitle('Dara Hollin', 'Dara Hollin and the Lost Ring')).toBe(false);
    expect(isNeverCastTitle('Dara Hollin', known())).toBe(false);
  });

  it('the opening card seats its people and not the place it is set in', () => {
    const hook = `Location: ${HIGH_TABLE}\nWho is here: Elara Cinderlane\nWhy this: Elara Cinderlane waits by the ${HIGH_TABLE}.`;
    expect(extractNamesFromHookText(hook).length).toBeGreaterThan(0);
    const state = known();
    const names = openingCastNames({ ...state, openingEstablishment: { ...state.openingEstablishment!, pickedHook: hook } } as GameState);
    expect(names).toContain('Elara Cinderlane');
    expect(names).not.toContain('Shadow Behind');
    expect(names).not.toContain('High Table');
  });
});

describe('Pass 49 item 3 — the line is read by its own verb and object', () => {
  it.each([
    ['I travel to Delve Mouth to look for iron.', 'Delve Mouth'],
    ['I travel to Lowgate to buy materials.', 'Lowgate'],
    ['I head to the Echoing Tunnel for a forge.', 'Echoing Tunnel'],
  ])('"%s" goes to %s', (line, dest) => expect(typedDestination(line)).toBe(dest));

  it('LitRPG T231: a trip to an unknown camp never becomes a trip to another camp', async () => {
    const next = await play(plaza(), 'I travel to Saddle Camp.');
    expect(next.journey ?? null).toBeNull();
    expect(settledOf(next)).toMatchObject({ outcome: 'failure', fact: `Jax did not reach Saddle Camp. Jax is still at ${PLAZA}.` });
  });

  it('Story RPG T117 and T129: naming a place in a look or a question is not walking there', async () => {
    expect(staysPut('I look around Echoing Tunnel for a forge.')).toBe(true);
    const places = [{ id: 'a', name: 'Embercourt feast', description: '', kind: 'town' }, { id: 's', name: 'Store entrance', description: '', kind: 'town' }] as never;
    const next = await play(feast({ places }), 'I ask Hobb Rowan where I can find the Store entrance.');
    expect(next.currentLocation).toBe('Embercourt feast');
    expect(settledOf(next).kind).toBe('ask');
  });

  it('LitRPG T267: a hunt near a friend is aimed at the monster', async () => {
    expect(attackObject('I attack a hostile monster near Rhea Thatch')).toBe('hostile monster');
    const near = await play(plaza(), 'I attack a hostile monster near Rhea Thatch.');
    expect(settledOf(near).fact).not.toContain('Rhea Thatch');
    const meant = await play(plaza(), 'I attack Rhea Thatch.');
    expect(settledOf(meant).fact).toContain('Rhea Thatch');
  });

  it.each(['I attack a hostile monster near Rhea Thatch.', 'Attack the nearest foe', 'I attack.'])('"%s" never makes the friend standing here an enemy', (line) => {
    const rows = plaza().npcMemories!;
    expect(recordNpcTreatmentFromAction(rows, line, 101, ['Rhea Thatch'])[0]!.disposition).toBe('neutral');
    expect(stanceEventFromAction(plaza(), line)).toBeNull();
  });

  it.each(['I attack Rhea Thatch.', 'I attack Rhea.', 'I attack her.'])('"%s" does', (line) => {
    const rows = plaza().npcMemories!;
    expect(recordNpcTreatmentFromAction(rows, line, 101, ['Rhea Thatch'])[0]!.disposition).toBe('hostile');
  });

  it('Tabletop T112: looking at a ford from elsewhere says it is not here', async () => {
    const ford = 'a river ford turning green';
    const next = await play(moot({ quests: [quest('z', [{ text: `Study the signs at ${ford}`, place: ford }])] }), `I examine ${ford}.`);
    expect(settledOf(next).fact).toMatch(/ford turning green is not here/i);
    expect(mine(next, 'z')).toBe('0');
  });

  it('Tabletop T295: the plants near Hale are not Hale', async () => {
    expect(settledOf(await play(moot(), 'I examine the plants near Hale Jessop.')).fact).not.toContain('Hale Jessop');
  });

  it('Story RPG T207: scrap that is looked for is not a claim to carry it, and a real false claim is still refused', () => {
    expect(validateActionHard('I search for scrap metal, then use scrap metal to practise.', feast()).valid).toBe(true);
    expect(validateActionHard('I use a crossbow on the door.', feast()).valid).toBe(false);
  });

  it('Story RPG: sharpening a carried axe is work on the axe', async () => {
    const next = await play(feast({ inventory: [thing('Hand Axe', { itemType: 'weapon' })] }), 'I sharpen my Hand Axe with a whetstone.');
    expect(settledOf(next)).toMatchObject({ kind: 'craft', outcome: 'failure' });
  });

  it('a forge search names the known place that has one', () => {
    const places = [{ id: 's', name: 'Ember Row', description: 'A smithy with a hot forge.', kind: 'town' }] as never;
    expect(soughtPlaceFact(feast({ places }), 'I look for a forge.', 'Embercourt feast')).toBe('There is no forge at Embercourt feast. Ember Row has one.');
  });
});

describe('Pass 49 item 4 — journeys end by travelling, and the Floor Warden can be fought', () => {
  it.each(['I check my status.', 'I look toward the gate.', 'I ask Rhea Thatch about the road.'])('"%s" does not finish the last leg', async (line) => {
    const next = await play(road(), line);
    expect(next.journey?.to).toBe(PLAZA);
    expect(next.currentLocation).not.toBe(PLAZA);
  });

  it('walking on still finishes it', () => {
    expect(commitTravel(road(), 'Walk on').arrived).toBe(true);
  });

  it('the Floor Warden stands on its floor, the fight is real, and winning takes the step', async () => {
    const strong = plaza({ currentLocation: 'Floor 1 Antechamber', quests: [ascent(1)] });
    const next = await play(strong, 'I defeat Floor Warden.');
    expect(next.sceneFacts?.lastKill?.name ?? next.activeEncounter?.name).toBe('Floor Warden');
    const won = next.sceneFacts?.lastKill?.outcome === 'victory';
    expect(mine(next, 'ascent')).toBe(won ? '1110' : '1000');
  });

  it('elsewhere the player is told where it is', async () => {
    const next = await play(plaza({ quests: [ascent(2)] }), 'I defeat Floor Warden.');
    expect(mine(next, 'ascent')).toBe('1100');
    expect(JSON.stringify(next.completedEvent)).toContain('Floor Warden is not here. It holds Floor 1 Antechamber.');
  });

  it('Tabletop T192: confronting a Skeleton is a fight', async () => {
    const next = await play(moot({ quests: [quest('z', [{ text: 'Confront the Skeleton' }])] }), 'I confront the Skeleton.');
    expect(settledOf(next).kind).toBe('attack');
  });
});

describe('Pass 49 item 5 — the bag is what the ledger says, and a rewrite is told which thing is missing', () => {
  const line = 'I forge a longsword from iron.';

  it('the reason names the object, on both drafts', async () => {
    const state = feast({ inventory: [thing('Jerkin')] });
    const draft = 'Jax lifted the iron and set it on the bench.';
    expect(contradictedObject(state, line, draft)).toMatch(/iron/i);
    expect(missingObjectIssue(state, line, draft)).toMatch(/Jax does not have "iron"/i);
    const { asked } = await publish(state, line, draft, 'Jax looked at the bare bench.');
    expect(asked[0]).toMatch(/"iron"/i);
  });

  const carrying = () => feast({ inventory: [thing('Jerkin', { quantity: 3 }), thing('Invitation Medallion')] });
  it.each([
    ['T178', 'The jerkin was gone.', /still carries the Jerkin/],
    ['T15', "Hobb Rowan was turning Jax's Invitation Medallion over.", /still carries the Invitation Medallion/],
    ['T262', 'Jax slipped the goblet into their coat.', /"goblet"/],
    ['T140', 'Jax picked up a jerkin from the bench.', /another "jerkin"/],
  ])('Story RPG %s: %s', (_turn, prose, issue) => expect(bagIssue(carrying(), prose, [])).toMatch(issue));

  it('a real find, a thing that is carried and an attempt are all left alone', () => {
    expect(bagIssue(carrying(), 'Jax picked up a jerkin from the bench.', ['Jerkin'])).toBeNull();
    expect(bagIssue(carrying(), 'Jax tucked the medallion into their coat.', [])).toBeNull();
    expect(bagIssue(carrying(), 'Jax almost slipped the goblet into their coat.', [])).toBeNull();
    expect(bagIssue(carrying(), 'Hobb said, "The jerkin was gone."', [])).toBeNull();
  });

  it('the stall: a quest object can be used for its step though the bag never lists it', async () => {
    const step = 'Distract the high steward long enough to switch the jeweled goblet on the high table.';
    const at = feast({ currentLocation: HIGH_TABLE, quests: [quest('toast', [{ text: step, place: HIGH_TABLE }])] });
    const next = await play(at, 'I use the clean goblet to replace the poisoned one.');
    expect(mine(next, 'toast')).toBe('1');
    expect(settledOf(next).outcome).toBe('success');
    expect(settledOf(next).fact).toMatch(/switch the jeweled goblet/);
  });
});

describe('Pass 49 item 6 — no page is printed twice, and the sheet has one rank', () => {
  it('Tabletop T99: travelling with a foe engaged is a turn of its own', async () => {
    const at = moot({ activeEncounter: { name: 'Skeleton', level: 1, hp: 13, maxHp: 13, phase: 'engaged' } as never });
    const next = await play(at, 'Travel to a river ford turning green');
    expect(next.turn).toBe(at.turn + 1);
    expect(settledOf(next).fact).toBe('Skeleton blocks the way. Jax is still at Village Moot.');
  });

  it('LitRPG T270: the readout shows the skill level the rank-up told', () => {
    const state = plaza();
    const skilled = { ...state, character: { ...state.character, skills: {}, namedSkills: [{ id: 'searching', rank: 1, level: 2, uses: 4 }] } } as GameState;
    expect(sheetFromState(skilled).skills).toEqual(['Searching rank 2']);
  });

  it('Story RPG T23: a surname is not written twice', () => {
    expect(polishStoryJoins(feast(), 'Hobb Rowan Rowan nodded.')).toBe('Hobb Rowan nodded.');
  });
});
