/**
 * Pass 51 — blocked deeds credit nothing, entry waits for arrival, rest either recovers or says why,
 * and action reading, scene scope, bounty names, and emergency answers stay with the settled turn.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings, createInitialState } from '../game/defaults';
import { parsePlayerIntent, parsePlayerSteps, sheetContextFromState } from '../game/intentParser';
import { stackUnequippedDuplicates } from '../game/inventory';
import { isLeaveSceneAction } from '../game/outdoorHubs';
import { findQuestTargets } from '../game/questTargets';
import { applyRestHeal, isSafeHubRest } from '../game/recoveryRules';
import { buildCompletedEventPacket } from '../game/completedEventPacket';
import { resolveTurnHeadless } from '../game/resolveTurn';
import { renderEmergencyScene } from '../game/scenePlan';
import { mergeSceneFacts } from '../game/sceneFacts';
import { offerHubSideJobs } from '../game/questGenerator';
import { resetWriterQueue } from './replayBank/writerQueue';
import type { EngineMode, GameState, Item, Quest } from '../game/types';

vi.setConfig({ testTimeout: 90_000 });
vi.mock('../game/aiService', async (orig) => (await import('./replayBank/writerQueue')).mockAiService(await orig()));

const settings = createDefaultSettings();

function scene(mode: EngineMode, place: string, people: string[], over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', mode, undefined, `pass51-${mode}`) as GameState;
  return {
    ...base,
    engineMode: mode,
    currentLocation: place,
    turn: 100,
    character: { ...base.character, name: 'Jax', hp: 17, maxHp: 31 },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    places: [{ id: 'p', name: place, description: 'A plain place.', kind: 'town', exits: ['Delve Mouth'] }],
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: people, props: [], lastBeat: '', updatedTurn: 100 },
    npcMemories: people.map((name) => ({ npcId: name.toLowerCase().replace(/ /g, '-'), npcName: name, disposition: 'neutral', facts: [], lastSeenTurn: 100, location: place, met: true, roleHint: 'local' })),
    ...over,
  } as unknown as GameState;
}

const play = (state: GameState, line: string) => resolveTurnHeadless(state, settings, line, { dryRun: true, typed: true });
const pageOf = (state: GameState) => [...(state.log ?? [])].reverse().find((row) => row.role === 'gm')?.content ?? '';
const thing = (name: string, over: Partial<Item> = {}): Item => ({ id: name.toLowerCase().replace(/ /g, '-'), name, rarity: 'Common', quantity: 1, itemType: 'misc', description: '', ...over } as Item);
const bag = (state: GameState) => (state.inventory ?? []).map((item) => `${item.name}x${item.quantity ?? 1}`).sort();
const quest = (id: string, steps: { text: string; done?: boolean; place?: string }[]): Quest => ({
  id, name: id, status: 'active', revealed: true, type: 'main', description: '',
  objectives: steps.map((step, i) => ({ id: `${id}-${i}`, description: step.text, completed: !!step.done, placeId: step.place ?? null })),
} as unknown as Quest);
const mine = (state: GameState, id: string) => (state.quests.find((row) => row.id === id)?.objectives ?? []).map((o) => (o.completed ? 1 : 0)).join('');

beforeAll(() => {
  const store = new Map<string, string>();
  const localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), clear: () => store.clear(), key: () => null, length: 0 };
  Object.assign(globalThis, { localStorage, window: { localStorage } });
});
beforeEach(() => resetWriterQueue());

const PLAZA = 'Spire Gate Plaza';
const CHAPEL = 'Stone Doors of the Side Chapel';
const plaza = (over: Partial<GameState> = {}) => scene('litrpg', PLAZA, ['Rhea Thatch'], { campaignBibleId: 'ascending-spire', ...over });
const ascent = () => quest('ascent', ['Enter the Spire', 'Survive Floor 1 laws', 'Defeat Floor Warden', 'Exit and register'].map((text) => ({ text, place: PLAZA })));

describe('Pass 51 — blocked deeds credit nothing, and entry waits for arrival', () => {
  it('Story RPG T222: a handover away from the chapel stays blocked and moves nothing', async () => {
    const away = scene('rpg', 'Embercourt feast', ['Rhea Fenwick'], {
      campaignBibleId: 'embercourt-oath',
      inventory: [thing('Invitation Medallion')],
      quests: [
        quest('shop', [{ text: 'Hear Rhea Fenwick', done: true }, { text: `Hand it over at ${CHAPEL}`, place: CHAPEL }]),
        quest('wager', [{ text: 'Take the package from Dara Hollin', done: true }, { text: 'Carry it safely past bandit country', done: true }, { text: `Hand it over at ${CHAPEL}`, place: CHAPEL }]),
      ],
    });
    const next = await play(away, `I hand it over at ${CHAPEL}.`);
    expect(next.completedEvent?.settledTurn?.eventOutcome).toBe('blocked');
    expect(next.completedEvent?.outcome).toBe('blocked');
    expect(mine(next, 'shop')).toBe('10');
    expect(mine(next, 'wager')).toBe('110');
    expect(bag(next)).toContain('Invitation Medallionx1');
    expect(pageOf(next)).not.toMatch(/handed it over/i);
  });

  it('a handover at the chapel with the receiver present transfers once and credits once', async () => {
    const there = scene('rpg', CHAPEL, ['Rhea Fenwick'], {
      campaignBibleId: 'embercourt-oath',
      inventory: [thing('Invitation Medallion'), thing('Hand Axe', { itemType: 'weapon' })],
      quests: [quest('shop', [{ text: 'Hear Rhea Fenwick', done: true }, { text: `Hand it over at ${CHAPEL}`, place: CHAPEL }])],
    });
    const next = await play(there, `I hand it over at ${CHAPEL}.`);
    expect(next.completedEvent?.outcome).not.toBe('blocked');
    expect(mine(next, 'shop')).toBe('11');
    expect(bag(next)).not.toContain('Invitation Medallionx1');
    expect(next.completedEvent?.settledTurn?.fact ?? '').toMatch(/handed it over/i);
    expect((next.completedEvent?.settledTurn?.fact ?? '').match(/handed it over/gi)?.length ?? 0).toBe(1);
  });

  it('LitRPG T112: setting out does not credit Enter the Spire; arrival does', async () => {
    const entered = await play(plaza({ quests: [ascent()] }), "I enter the Spire through the gate, showing my Climber's Tag.");
    expect(entered.journey?.to).toBe('Floor 1 Antechamber');
    expect(mine(entered, 'ascent')).toBe('0000');
    expect(entered.completedEvent?.settledTurn?.fact ?? '').not.toMatch(/entered the Spire/i);
    const arrived = await play(entered, 'Walk on');
    expect(arrived.currentLocation).toBe('Floor 1 Antechamber');
    expect(mine(arrived, 'ascent')).toBe('1000');
  });

  it('a failed find still takes no step', () => {
    const at = plaza({ quests: [ascent()] });
    expect(findQuestTargets(at, 'I enter the Spire.', true).receipts).toEqual([]);
  });
});

describe('Pass 51 — rest recovers, or it is blocked with a reason', () => {
  it('Tabletop T208: a long rest at Blighted Farm restores HP and is not a silent no-op', async () => {
    const farm = scene('dnd', 'Blighted Farm', ['Garth Elder'], { campaignBibleId: 'verdant-blight' });
    expect(isSafeHubRest(farm, 'I take a long rest for the night.')).toBe(true);
    const healed = applyRestHeal(farm, 'I take a long rest for the night.');
    expect(healed.blocked).toBeFalsy();
    expect(healed.state.character.hp).toBe(31);
    const next = await play(farm, 'I take a long rest for the night.');
    expect(next.character.hp).toBe(31);
    expect(next.completedEvent?.settledTurn?.kind).toBe('rest');
    expect(next.completedEvent?.settledTurn?.eventOutcome).not.toBe('blocked');
    expect(next.completedEvent?.settledTurn?.fact ?? '').toMatch(/31\/31/);
  });

  it('a long rest during a fight is blocked and does not claim recovery', async () => {
    const fight = scene('dnd', 'Blighted Farm', ['Garth Elder'], {
      campaignBibleId: 'verdant-blight',
      activeEncounter: { name: 'Opened-Grave Walker', level: 1, hp: 13, maxHp: 13, phase: 'engaged' } as never,
    });
    const rest = applyRestHeal(fight, 'I take a long rest for the night.');
    expect(rest.blocked).toBe(true);
    expect(rest.state.character.hp).toBe(17);
    expect(rest.receipt).toMatch(/fight/i);
    const next = await play(fight, 'I take a long rest for the night.');
    expect(next.character.hp).toBe(17);
    expect(next.completedEvent?.settledTurn?.eventOutcome).toBe('blocked');
    expect(next.completedEvent?.settledTurn?.fact ?? '').toMatch(/fight|could not rest/i);
  });

  it('LitRPG T76: a brief rest restores HP', async () => {
    const lit = plaza({ character: { ...plaza().character, name: 'Jax', hp: 15, maxHp: 31 } });
    expect(parsePlayerSteps('I take a brief rest.', sheetContextFromState(lit)).steps[0]?.action).toBe('rest');
    const next = await play(lit, 'I take a brief rest.');
    expect(next.completedEvent?.settledTurn?.kind).toBe('rest');
    expect(next.character.hp).toBeGreaterThan(15);
  });
});

describe('Pass 51 — action reading stays on the deed the player named', () => {
  it('Story RPG T127: scrap and take do not become Jerkin use, and identical items stack', async () => {
    const at = scene('rpg', 'Embercourt feast', ['Col Elder'], {
      campaignBibleId: 'embercourt-oath',
      inventory: [thing('Jerkin', { itemType: 'armor' }), thing('Jerkin', { id: 'jerkin-2', itemType: 'armor', quantity: 4 })],
    });
    expect(parsePlayerIntent('I search for scrap I could use.', at).kind).toBe('search');
    expect(parsePlayerSteps('I take the package from Col Elder.', sheetContextFromState(at)).steps[0]?.action).toBe('take');
    const searched = await play(at, 'I search for scrap I could use.');
    expect(searched.completedEvent?.actionId ?? '').not.toMatch(/use_item/);
    expect(bag(searched).filter((row) => row.startsWith('Jerkin')).length).toBe(1);
    expect(stackUnequippedDuplicates(at.inventory ?? []).map((item) => `${item.name}x${item.quantity}`)).toEqual(['Jerkinx5']);
  });

  it('LitRPG T132: exit and register is not a leave', async () => {
    expect(isLeaveSceneAction('I exit and register')).toBe(false);
    const next = await play(plaza(), 'I exit and register');
    expect(next.journey).toBeFalsy();
    expect(next.currentLocation).toBe(PLAZA);
  });

  it('Tabletop T64 and T206: asking villagers is a question, and persuade aims at the hostile who is here', async () => {
    const farm = scene('dnd', 'Blighted Farm', ['Garth Elder'], {
      campaignBibleId: 'verdant-blight',
      activeEncounter: { name: 'Opened-Grave Walker', level: 1, hp: 13, maxHp: 13, phase: 'engaged' } as never,
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Garth Elder', 'Opened-Grave Walker'], props: [], lastBeat: '', updatedTurn: 100, lastAddressee: 'Bertil Quill' },
    });
    expect(parsePlayerSteps('I press the villagers politely but firmly for the name of whoever is behind the blight.', sheetContextFromState(farm)).steps[0]?.action).toBe('ask_about');
    const asked = await play(farm, 'I press the villagers politely but firmly for the name of whoever is behind the blight.');
    expect(asked.completedEvent?.settledTurn?.kind).not.toBe('attack');
    const persuaded = await play({ ...farm, activeEncounter: farm.activeEncounter, sceneFacts: { ...farm.sceneFacts! } }, 'I persuade them to stand down.');
    expect(persuaded.completedEvent?.settledTurn?.speech?.addressee ?? persuaded.completedEvent?.settledTurn?.targets?.[0]).toMatch(/Opened-Grave Walker|Walker/i);
  });
});

describe('Pass 51 — scenes, bounty names, and emergency answers stay in their place', () => {
  it('props from another place do not merge into this scene, and a corpse stays where it fell', () => {
    const merged = mergeSceneFacts(
      { crowd: 'sparse', noise: 'quiet', present: [], props: ['Stone Doors of the Side Chapel'], lastBeat: '', updatedTurn: 10, propsPlace: CHAPEL },
      { crowd: 'sparse', noise: 'quiet', present: [], props: ['feast table'], lastBeat: '', updatedTurn: 11, propsPlace: 'Embercourt feast' },
    );
    expect(merged.props).toEqual(['feast table']);
    expect(merged.props).not.toContain('Stone Doors of the Side Chapel');
    const elsewhere = scene('litrpg', 'Cinderwake Trail', [], {
      sceneFacts: {
        crowd: 'none', noise: 'quiet', present: [], props: [], lastBeat: '', updatedTurn: 100,
        lastKill: { name: 'Road Thug', outcome: 'victory', turn: 90, remains: true, place: 'Old Mill Road' },
      },
    });
    const packet = buildCompletedEventPacket(elsewhere, 'Look around');
    expect(packet.lastKill).toBeUndefined();
    expect(packet.sceneBlock ?? '').not.toMatch(/Road Thug/);
    expect(packet.refEnum?.some((row) => row.klass === 'corpse')).toBe(false);
    expect(packet.infoSheet ?? '').toMatch(/Road Thug killed at Old Mill Road/);
    expect(packet.infoSheet ?? '').not.toMatch(/corpse|body/i);
  });

  it('Story RPG side jobs do not carry LitRPG bounty titles', () => {
    const hub = scene('rpg', 'Embercourt feast', ['Rhea Fenwick'], { campaignBibleId: 'embercourt-oath', currentLocation: 'Embercourt feast' });
    const offered = offerHubSideJobs(hub);
    const text = offered.quests.flatMap((row) => [row.name, ...(row.objectives ?? []).map((step) => step.description)]).join(' ');
    expect(text).not.toMatch(/Nature takes notice|Outsiders rejected|Dwindling supplies/);
  });

  it('Tabletop T169: an emergency page keeps the NPC answer', async () => {
    const shrine = scene('dnd', 'Choked Shrine', ['Baroness Mirelle'], { campaignBibleId: 'verdant-blight' });
    const asked = await play(shrine, "I ask Baroness Mirelle what they know about Baroness Mirelle's charge and where I should go next.");
    const record = asked.completedEvent?.settledTurn;
    const plan = asked.completedEvent?.scenePlan;
    expect(record?.speech?.answers?.[0]?.fact).toMatch(/Baroness Mirelle answers/i);
    expect(plan).toBeTruthy();
    const page = renderEmergencyScene(plan!, record);
    expect(page).toMatch(/Baroness Mirelle answers/i);
    expect(page).not.toBe('Jax asked Baroness Mirelle a question at Choked Shrine.');
  });
});
