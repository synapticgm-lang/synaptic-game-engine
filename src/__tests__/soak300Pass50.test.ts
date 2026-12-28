/**
 * Pass 50 — architectural repair. One action plan, registered cast only, settled events before quest credit,
 * and a page that cannot be the previous page. Writer text cannot change the committed world.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { sanitizePhantomCast } from '../game/castSanitize';
import { createDefaultSettings, createInitialState } from '../game/defaults';
import { parsePlayerIntent, parsePlayerSteps, sheetContextFromState } from '../game/intentParser';
import { harvestNarrativePeople } from '../game/narrativeHarvest';
import { findQuestTargets } from '../game/questTargets';
import { resolveTurnHeadless } from '../game/resolveTurn';
import { applySaveRepair } from '../game/saveMigration';
import { harvestVignetteIntoSceneFacts } from '../game/vignetteLock';
import { resetWriterQueue, writerQueue } from './replayBank/writerQueue';
import type { EngineMode, GameState, Item, Quest } from '../game/types';

vi.setConfig({ testTimeout: 90_000 });
vi.mock('../game/aiService', async (orig) => (await import('./replayBank/writerQueue')).mockAiService(await orig()));

const settings = createDefaultSettings();

function scene(mode: EngineMode, turn: number, place: string, people: string[], over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', mode, undefined, `pass50-${mode}`) as GameState;
  return {
    ...base,
    engineMode: mode,
    currentLocation: place,
    turn,
    character: { ...base.character, name: 'Jax', hp: 15, maxHp: 31 },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    places: [{ id: 'p', name: place, description: 'A plain place.', kind: 'town' }],
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: people, props: [], lastBeat: '', updatedTurn: turn },
    npcMemories: people.map((name) => ({ npcId: name.toLowerCase().replace(/ /g, '-'), npcName: name, disposition: 'neutral', facts: [], lastSeenTurn: turn, location: place, met: true, roleHint: 'local' })),
    ...over,
  } as unknown as GameState;
}

const play = (state: GameState, line: string) => resolveTurnHeadless(state, settings, line, { dryRun: true, typed: true });
const pageOf = (state: GameState) => [...(state.log ?? [])].reverse().find((row) => row.role === 'gm')?.content ?? '';
const thing = (name: string, over: Partial<Item> = {}): Item => ({ id: name.toLowerCase().replace(/ /g, '-'), name, rarity: 'Common', quantity: 1, itemType: 'misc', description: '', ...over } as Item);
const bag = (state: GameState) => (state.inventory ?? []).map((item) => `${item.name}x${item.quantity ?? 1}`).sort();

function quest(id: string, steps: { text: string; done?: boolean; place?: string }[]): Quest {
  return {
    id, name: id, status: 'active', revealed: true, type: 'main', description: '',
    objectives: steps.map((step, i) => ({ id: `${id}-${i}`, description: step.text, completed: !!step.done, placeId: step.place ?? null })),
  } as unknown as Quest;
}

const mine = (state: GameState, id: string) => (state.quests.find((row) => row.id === id)?.objectives ?? []).map((o) => (o.completed ? 1 : 0)).join('');

beforeAll(() => {
  const store = new Map<string, string>();
  const localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), clear: () => store.clear(), key: () => null, length: 0 };
  Object.assign(globalThis, { localStorage, window: { localStorage } });
});
beforeEach(() => resetWriterQueue());

const PLAZA = 'Spire Gate Plaza';
const HIGH_TABLE = 'Shadow Behind the High Table';
const plaza = (over: Partial<GameState> = {}) => scene('litrpg', 100, PLAZA, ['Rhea Thatch'], { campaignBibleId: 'ascending-spire', ...over });
const feast = (over: Partial<GameState> = {}) => scene('rpg', 100, 'Embercourt feast', ['Rhea Fenwick', 'Garth Hask'], { campaignBibleId: 'embercourt-oath', ...over });
const moot = (over: Partial<GameState> = {}) => scene('dnd', 100, 'Village Moot', ['Hale Jessop'], { campaignBibleId: 'greenmark', ...over });
const ascent = (done: number) => quest('ascent', ['Enter the Spire', 'Survive Floor 1 laws', 'Defeat Floor Warden', 'Exit and register'].map((text, i) => ({ text, done: i < done, place: PLAZA })));

describe('Pass 50 stage 1 — only registered systems create people', () => {
  it('Story RPG T19 and T58: Iron and Funny are not minted from dialogue', () => {
    const open = feast({
      sceneFacts: {
        crowd: 'sparse', noise: 'quiet', present: ['Rhea Fenwick', 'Garth Hask'], props: [], lastBeat: '', updatedTurn: 20,
        openVignette: { id: 'arg', hubId: 'feast', hubName: 'Embercourt feast', kind: 'argument', cast: ['Rhea Fenwick'], props: [], openedTurn: 19, status: 'open' },
      },
    });
    const prose = 'Rhea Fenwick said, "Iron at the Embercourt feast is not a person." Garth Hask said, "Funny you should come to me."';
    const vignette = harvestVignetteIntoSceneFacts(open.sceneFacts!, prose, 21, { id: 'feast', name: 'Embercourt feast' });
    expect(vignette.present).toEqual(['Rhea Fenwick', 'Garth Hask']);
    expect(vignette.openVignette?.cast ?? []).not.toContain('Iron');
    expect(vignette.openVignette?.cast ?? []).not.toContain('Funny');
    expect(vignette.openVignette?.cast ?? []).not.toContain('Embercourt');
    const harvested = harvestNarrativePeople({ ...open, sceneFacts: vignette }, prose, 21);
    expect(harvested.state.sceneFacts?.present ?? []).not.toContain('Iron');
    expect(harvested.state.sceneFacts?.present ?? []).not.toContain('Funny');
    expect(harvested.people).not.toContain('Iron');
  });

  it('a contaminated save drops unverified names and keeps a generated person, twice', () => {
    const dirty = feast({
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Rhea Fenwick', 'Iron', 'Funny', 'High Table', 'Mara'], props: [], lastBeat: '', updatedTurn: 60 },
      npcMemories: [
        { npcId: 'rhea', npcName: 'Rhea Fenwick', disposition: 'neutral', facts: [], lastSeenTurn: 20, location: 'Embercourt feast', met: true, roleHint: 'guest' },
        { npcId: 'mara', npcName: 'Mara', disposition: 'neutral', facts: [], lastSeenTurn: 40, location: 'Embercourt feast', met: true, roleHint: 'guard' },
        { npcId: 'iron', npcName: 'Iron', disposition: 'neutral', facts: [], lastSeenTurn: 21, location: 'Embercourt feast', met: true },
        { npcId: 'funny', npcName: 'Funny', disposition: 'neutral', facts: [], lastSeenTurn: 59, location: 'Embercourt feast', met: true },
      ],
    });
    const once = applySaveRepair(dirty);
    expect(once.state.sceneFacts?.present).toEqual(['Rhea Fenwick', 'Mara']);
    expect(once.state.npcMemories?.find((row) => row.npcName === 'Iron')?.present).toBe(false);
    const twice = applySaveRepair(once.state);
    expect(twice.state.sceneFacts?.present).toEqual(['Rhea Fenwick', 'Mara']);
    expect(sanitizePhantomCast(twice.state).changed).toBe(false);
  });
});

describe('Pass 50 stage 2 — one action router', () => {
  it('Tabletop T101: a long rest is rest, and a safe hub restores HP', async () => {
    const line = 'I take a long rest for the night.';
    const steps = parsePlayerSteps(line, sheetContextFromState(moot())).steps;
    expect(steps[0]?.action).toBe('rest');
    expect(parsePlayerIntent(line, moot()).kind).toBe('rest');
    const next = await play(moot(), line);
    expect(next.turn).toBe(101);
    expect(next.completedEvent?.settledTurn?.kind).toBe('rest');
    expect(next.character.hp).toBe(31);
    expect(pageOf(next)).not.toMatch(/found nothing to take/i);
  });

  it('the same rest line at the ford is still rest, not loot', async () => {
    const ford = scene('dnd', 100, 'a river ford turning green', ['Baroness Mirelle'], { campaignBibleId: 'greenmark' });
    const next = await play(ford, 'I take a long rest for the night.');
    expect(next.completedEvent?.settledTurn?.kind).toBe('rest');
    expect(bag(next)).toEqual(bag(ford));
  });

  it('Story RPG T127: searching for scrap is a search and does not add a Jerkin', async () => {
    const at = feast({ inventory: [thing('Hand Axe', { itemType: 'weapon' }), thing('Jerkin', { itemType: 'armor' })] });
    expect(parsePlayerIntent('I search for scrap metal.', at).kind).toBe('search');
    const next = await play(at, 'I search for scrap metal.');
    expect(next.completedEvent?.settledTurn?.fact).toMatch(/searched for scrap metal/i);
    expect(bag(next)).toEqual(['Hand Axex1', 'Jerkinx1']);
  });

  it('LitRPG T117: looking for stairs is a search, not persuasion', async () => {
    const floor = plaza({ currentLocation: 'Floor 1 Antechamber' });
    expect(parsePlayerIntent('I look for stairs or a passage deeper into the Spire.', floor).kind).toBe('search');
    const next = await play(floor, 'I look for stairs or a passage deeper into the Spire.');
    expect(next.currentLocation).toBe('Floor 1 Antechamber');
    expect(next.completedEvent?.settledTurn?.fact).toMatch(/searched for stairs/i);
  });

  it('Try to flee and Parley keep their own attempt when the fight follows', async () => {
    const fight = () => moot({ activeEncounter: { name: 'Skeleton', level: 1, hp: 13, maxHp: 13, phase: 'engaged' } as never });
    const fled = await play(fight(), 'Try to flee');
    expect(fled.completedEvent?.settledTurn?.kind).toBe('flee');
    expect(fled.completedEvent?.settledTurn?.fact).toMatch(/flee|fled/i);
    const talked = await play(fight(), 'Parley');
    expect(talked.completedEvent?.settledTurn?.fact).toMatch(/parley/i);
    expect(talked.completedEvent?.settledTurn?.kind).not.toBe('attack');
  });

  it('a real take still takes, and travel still reads the destination first', () => {
    expect(parsePlayerIntent('I take the package.', feast()).kind).toBe('search');
    expect(parsePlayerSteps('I travel to Delve Mouth to look for iron.', { people: [], places: ['Delve Mouth'], items: [] }).steps[0]?.destination).toMatch(/Delve Mouth/i);
  });
});

describe('Pass 50 stage 3 — quest credit follows the settled event', () => {
  it('LitRPG T112: the long Spire line moves Jax, credits entry, and the Floor Warden is there on arrival', async () => {
    const before = plaza({
      quests: [ascent(0)],
      log: [{ id: 'gm-100', turn: 100, role: 'gm', content: 'Jax stood in the rain at the edge of the plaza.', timestamp: 1 }],
    });
    const entered = await play(before, "I enter the Spire through the gate, showing my Climber's Tag.");
    expect(entered.turn).toBe(101);
    expect(entered.journey?.to).toBe('Floor 1 Antechamber');
    expect(entered.currentLocation).not.toBe(PLAZA);
    expect(mine(entered, 'ascent')).toBe('0000');
    expect(pageOf(entered)).not.toBe(pageOf(before));
    expect(pageOf(entered)).not.toMatch(/entered the Spire/i);
    const arrived = await play(entered, 'Walk on');
    expect(arrived.currentLocation).toBe('Floor 1 Antechamber');
    expect(mine(arrived, 'ascent')).toBe('1000');
    expect(arrived.activeEncounter?.name).toBe('Floor Warden');
  });

  it('a blocked entry does not credit the Spire step', () => {
    const at = plaza({ quests: [ascent(0)] });
    expect(findQuestTargets(at, "I enter the Spire through the gate, showing my Climber's Tag.", true).receipts).toEqual([]);
  });

  it('Story RPG T262: handing the Medallion over transfers it, and a failed act does neither', async () => {
    const there = feast({
      currentLocation: HIGH_TABLE,
      inventory: [thing('Invitation Medallion'), thing('Hand Axe', { itemType: 'weapon' }), thing('Jerkin', { itemType: 'armor' })],
      quests: [quest('favour', [{ text: 'Hear Kellan Hart', done: true }, { text: 'Hand it over at Shadow Behind the High Table', place: HIGH_TABLE }])],
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Kellan Hart', 'Lisle Moss'], props: [], lastBeat: '', updatedTurn: 100 },
      npcMemories: ['Kellan Hart', 'Lisle Moss'].map((name) => ({ npcId: name.toLowerCase().replace(/ /g, '-'), npcName: name, disposition: 'neutral', facts: [], lastSeenTurn: 100, location: HIGH_TABLE, met: true, roleHint: 'local' })),
    });
    const failed = findQuestTargets(there, 'I hand it over at Shadow Behind the High Table.', true);
    expect(failed.receipts).toEqual([]);
    expect(bag(failed.state)).toContain('Invitation Medallionx1');
    const given = await play(there, 'I hand it over at Shadow Behind the High Table.');
    expect(mine(given, 'favour')).toBe('11');
    expect(bag(given)).not.toContain('Invitation Medallionx1');
    expect(bag(given)).toEqual(['Hand Axex1', 'Jerkinx1']);
  });

  it('Story RPG T223: searching a room does not carry a load past anything', async () => {
    const carrying = feast({
      quests: [quest('wager', [
        { text: 'Take the package from Dara Hollin', done: true },
        { text: 'Carry it safely past bandit country' },
        { text: 'Hand it over at Stone Doors of the Side Chapel' },
      ])],
    });
    expect(mine(await play(carrying, 'I search the room for a forge.'), 'wager')).toBe('100');
  });

  it('Story RPG T112: the bag still holds the Hand Axe and the Jerkin after a look', async () => {
    const at = feast({ inventory: [thing('Hand Axe', { itemType: 'weapon' }), thing('Jerkin', { itemType: 'armor' })] });
    const next = await play(at, 'I look around.');
    expect(bag(next)).toEqual(['Hand Axex1', 'Jerkinx1']);
  });
});

describe('Pass 50 stages 4 and 5 — one record, and the page shows what settled', () => {
  it('a level-up is on the engine readout of the turn that earned it', async () => {
    const near = plaza({
      character: { ...plaza().character, name: 'Jax', level: 1, xp: 149, xpToNext: 150, hp: 31, maxHp: 31 },
      quests: [ascent(0)],
    });
    const setOut = await play(near, 'I enter the Spire.');
    expect(setOut.character.level).toBe(1);
    const next = await play(setOut, 'Walk on');
    expect(next.character.level).toBe(2);
    expect(next.completedEvent?.scenePlan?.systemDisplay?.join(' ')).toMatch(/reached level 2/);
    expect(pageOf(next)).toMatch(/reached level 2/);
  });

  it('changing the writer page cannot change inventory, place, or quests', async () => {
    const at = feast({ inventory: [thing('Hand Axe', { itemType: 'weapon' }), thing('Jerkin', { itemType: 'armor' })] });
    const first = await play(at, 'I look around.');
    writerQueue.text = '';
    const second = await play(at, 'I look around.');
    expect(bag(second)).toEqual(bag(first));
    expect(second.currentLocation).toBe(first.currentLocation);
    expect(second.quests).toEqual(first.quests);
    const rewritten = harvestNarrativePeople(first, 'Iron took the Hand Axe and Funny put on the Jerkin. Jax reached level 9.', first.turn);
    expect(bag(rewritten.state)).toEqual(bag(first));
    expect(rewritten.state.currentLocation).toBe(first.currentLocation);
    expect(rewritten.state.character.level).toBe(first.character.level);
    expect(rewritten.state.sceneFacts?.present ?? []).not.toContain('Iron');
  });

  it('the deleted prose-to-cast path cannot return under its old name', () => {
    const vignette = readFileSync(resolve('src/game/vignetteLock.ts'), 'utf8');
    const harvest = readFileSync(resolve('src/game/narrativeHarvest.ts'), 'utf8');
    expect(vignette).not.toMatch(/extractCastFromProse|extractPropMentions/);
    expect(harvest).toMatch(/cannot seat someone who was not already here/);
    const publish = readFileSync(resolve('src/game/publishScene.ts'), 'utf8');
    expect(publish).not.toMatch(/bagIssue|missingObjectIssue/);
  });
});
