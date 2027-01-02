import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { bonusActionGranted } from '../game/actionEconomy';
import { draftContradictsSettledObjects } from '../game/claimedWork';
import { buildCompletedEventPacket } from '../game/completedEventPacket';
import { createDefaultSettings, createInitialState } from '../game/defaults';
import { parsePlayerIntent, parsePlayerSteps, sheetContextFromState } from '../game/intentParser';
import { itemKinds, resolveCarriedItem } from '../game/itemResolver';
import { buildWriterRequest } from '../game/masterPrompt';
import { soughtPlaceNeed } from '../game/placeSeek';
import { deedActionSatisfied } from '../game/questDeed';
import { resolveTurnHeadless } from '../game/resolveTurn';
import { renderEmergencyScene, type ScenePlan } from '../game/scenePlan';
import { worldClock } from '../game/travelJourney';
import { clauseToThirdPerson } from '../game/writerCueLines';
import { runWriterTurnWithFightRetry } from '../game/writerTurn';
import { resetWriterQueue } from './replayBank/writerQueue';
import type { EngineMode, GameState, Item, Quest } from '../game/types';
import type { SettledTurnRecord } from '../game/turnPrimaryEvent';

vi.mock('../game/aiService', async (orig) => (await import('./replayBank/writerQueue')).mockAiService(await orig()));

const ROAD_LABEL = /on the road between places/i;
const settings = createDefaultSettings();

function scene(mode: EngineMode, turn: number, place: string, people: string[], over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', mode, undefined, `pass48-${mode}`) as GameState;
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

const withHp = (state: GameState, hp: number): GameState => ({ ...state, character: { ...state.character, hp } });
const play = (state: GameState, line: string) => resolveTurnHeadless(state, settings, line, { dryRun: true, typed: true });
const settledOf = (state: GameState): SettledTurnRecord => state.completedEvent!.settledTurn!;
const promptOf = (state: GameState) => {
  const { systemPrompt, userPrompt } = buildWriterRequest(state, '', settings);
  return `${systemPrompt}\n${userPrompt}`;
};
const thing = (name: string, over: Partial<Item> = {}): Item => ({ id: name.toLowerCase().replace(/ /g, '-'), name, rarity: 'Common', quantity: 1, itemType: 'misc', description: '', ...over } as Item);
const count = (state: GameState, name: string) => state.inventory.filter((item) => item.name === name).reduce((sum, item) => sum + (item.quantity ?? 1), 0);

function quest(id: string, steps: { text: string; done?: boolean; place?: string; people?: string[] }[], over: Partial<Quest> = {}): Quest {
  return {
    id, name: id, status: 'active', revealed: true, type: 'main', description: '',
    objectives: steps.map((step, i) => ({ id: `${id}-${i}`, description: step.text, completed: !!step.done, placeId: step.place ?? null, people: step.people })),
    ...over,
  } as unknown as Quest;
}
const ticks = (state: GameState) => state.quests.map((row) => (row.objectives ?? []).map((o) => (o.completed ? 1 : 0)).join('')).join('|');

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
vi.setConfig({ testTimeout: 90_000 });

describe('Pass 48 item 1 — a carried item is found by what it is', () => {
  const bag = [
    thing('Minor Healing Draught', { quantity: 3 }), thing('Worn Iron Shortsword', { itemType: 'weapon' }), thing('Belt Knife', { itemType: 'weapon' }),
    thing('Travel Satchel'), thing('Trail Ration'), thing('Round Buckler'),
  ];

  it.each([
    ['I drink a healing potion.', 'Minor Healing Draught'],
    ['Use a health elixir', 'Minor Healing Draught'],
    ['I quaff one of my potions', 'Minor Healing Draught'],
    ['draw my sword', 'Worn Iron Shortsword'],
    ['ready the knife', 'Belt Knife'],
    ['open my bag', 'Travel Satchel'],
    ['eat some food', 'Trail Ration'],
    ['use my shield', 'Round Buckler'],
  ])('%s -> %s', (line, name) => expect(resolveCarriedItem(bag, line)?.name).toBe(name));

  it.each(['I drink the mystery draught.', 'I use the silver key.', 'I drink a fire potion.'])('%s names nothing carried', (line) => {
    expect(resolveCarriedItem(bag, line)).toBeNull();
  });

  it('a sword is not a knife, and gear that mentions health is not a potion', () => {
    expect(resolveCarriedItem([thing('Belt Knife', { itemType: 'weapon' })], 'draw my sword')).toBeNull();
    expect(itemKinds(thing('Healer’s Mace', { itemType: 'weapon', description: 'Heals 1d4.' })).has('healing')).toBe(false);
  });

  it('any drinkable grants the potion bonus action, whatever it is called', () => {
    expect(bonusActionGranted({ inventory: [{ name: 'Minor Healing Draught', quantity: 1 }] })).toBe(true);
    expect(bonusActionGranted({ inventory: [{ name: 'Iron Bar', quantity: 1 }] })).toBe(false);
  });

  it.each(['litrpg', 'rpg', 'dnd'] as const)('%s: drinking heals, spends exactly one, and is the settled fact', async (mode) => {
    const start = withHp(scene(mode, 138, 'Spire Gate Plaza', [], { inventory: [thing('Minor Healing Draught', { quantity: 3, itemType: 'consumable', description: 'Restores 2d4+2 HP.' })] }), 5);
    const next = await play(start, 'I drink a healing potion.');
    expect(count(next, 'Minor Healing Draught')).toBe(2);
    expect(next.character.hp).toBeGreaterThan(5);
    expect(settledOf(next)).toMatchObject({ kind: 'use-item', outcome: 'success' });
    expect(settledOf(next).fact).toMatch(/Minor Healing Draught/);
  });

  it('with none left the player is told so, and the turn is not spent', async () => {
    const next = await play(withHp(scene('litrpg', 138, 'Spire Gate Plaza', [], { inventory: [] }), 5), 'I drink a healing potion.');
    expect(next.character.hp).toBe(5);
    expect(next.turn).toBe(138);
    expect(next.log[next.log.length - 1]?.content).toBe('You have no healing potion.');
  });
});

describe('Pass 48 item 2 — one named reward box opens', () => {
  const box = (tier: string, quantity = 1) => ({ ...thing(`${tier} Reward Box`, { quantity }), id: `reward-box:${tier.toLowerCase()}` });
  const open = (line: string, ...inventory: Item[]) => play(scene('litrpg', 133, 'Spire Gate Plaza', [], { inventory }), line);

  it('opens one Bronze box, leaves the other and the Silver, and says so', async () => {
    const next = await open('I open my Bronze Reward Box.', box('Silver'), box('Bronze', 2));
    expect(count(next, 'Bronze Reward Box')).toBe(1);
    expect(count(next, 'Silver Reward Box')).toBe(1);
    expect(settledOf(next).fact).toMatch(/^Jax opened one bronze reward box/);
    expect(settledOf(next).fact).toContain('1 more bronze reward box is still sealed.');
    expect(settledOf(next).fact).not.toMatch(/silver/i);
  });

  it('the last box leaves the bag', async () => {
    const next = await open('I open my Silver Reward Box.', box('Silver'), box('Bronze', 2));
    expect(count(next, 'Silver Reward Box')).toBe(0);
    expect(count(next, 'Bronze Reward Box')).toBe(2);
  });
});

describe('Pass 48 item 3 — a knockout moves the player once, everywhere', () => {
  const journey = { from: 'Lowgate', to: 'Spire Gate Plaza', ground: 'Back streets', terrain: 'streets', legsTotal: 4, legsDone: 1, hoursPerLeg: 1, startedTurn: 100 };
  const thugs = { name: 'thugs', level: 9, hp: 400, maxHp: 400, strength: 30, constitution: 30, phase: 'engaged', count: 4 };
  const road = (mode: EngineMode, over: Partial<GameState> = {}) => scene(mode, 103, 'On the road between places', [], { journey, ...over } as never);

  it.each(['litrpg', 'rpg'] as const)('%s: wakes at the hub with the trip over, and stays there', async (mode) => {
    const start = withHp(road(mode, { activeEncounter: thugs, lastSafeHub: 'Spire Gate Plaza', gold: 40 } as never), 3);
    let woke = start;
    // One attack is one round. Keep attacking until the knockout ends the trip.
    for (let i = 0; i < 16; i++) {
      woke = await play(woke, 'Attack the thugs');
      if ((woke.journey ?? null) == null && woke.currentLocation === 'Spire Gate Plaza') break;
    }
    expect(woke.currentLocation).toBe('Spire Gate Plaza');
    expect(woke.journey ?? null).toBeNull();
    expect(settledOf(woke).fact).toMatch(/^Jax lost the fight against thugs\. .*Jax woke later at Spire Gate Plaza/);
    expect(settledOf(woke).fact).not.toMatch(/\byour?\b/i);
    expect(woke.sceneFacts?.lastKill).toMatchObject({ outcome: 'defeat', remains: false });

    const prompt = promptOf(woke);
    expect(prompt).not.toMatch(ROAD_LABEL);
    expect(prompt).toContain('Narrate the waking at Spire Gate Plaza; no walk, trip or arrival on foot.');
    expect(prompt).not.toContain('walked the last stretch');

    const after = await play(woke, 'I look around.');
    expect(after.currentLocation).toBe('Spire Gate Plaza');
    expect(after.lifelineFact ?? null).toBeNull();
    expect(settledOf(after).fact).toContain('Spire Gate Plaza');
  });

  it.each(['I look around.', 'Travel on', 'Ask Mara where we are.'])('on the road, "%s" gives the writer the ground and never the map label', async (line) => {
    const start = road('litrpg', { npcMemories: scene('litrpg', 103, 'On the road between places', ['Mara']).npcMemories });
    const next = await play(start, line);
    expect(promptOf(next)).not.toMatch(ROAD_LABEL);
    if (next.journey) expect(promptOf(next)).toContain('the back streets');
    expect(JSON.stringify(settledOf(next))).not.toMatch(ROAD_LABEL);
  });
});

describe('Pass 48 item 4 — looking for a place, and who can answer', () => {
  it.each(['I search for a forge.', 'I look for somewhere to practise blacksmithing.', 'Locate the smithy', 'I try to find an anvil'])('"%s" is a place search', async (line) => {
    expect(soughtPlaceNeed(line)).toBe('forge');
    const next = await play(scene('rpg', 107, 'Ash Hall', []), line);
    expect(settledOf(next).kind).not.toBe('craft');
    expect(settledOf(next).fact).toContain('There is no forge at Ash Hall.');
  });

  it('a known forge elsewhere is named, and one here is found', async () => {
    const hall = scene('rpg', 107, 'Ash Hall', []);
    const known = { ...hall, places: [...hall.places!, { id: 'f', name: 'Cinder Row', description: 'A row with a working forge.', kind: 'town' }] } as GameState;
    expect(settledOf(await play(known, 'I search for a forge.')).fact).toContain('Cinder Row has one.');
    expect(settledOf(await play({ ...known, currentLocation: 'Cinder Row' }, 'I search for a forge.')).fact).toContain('There is a forge at Cinder Row.');
  });

  it('forging is still forging', () => {
    expect(soughtPlaceNeed('I forge a knife blade.')).toBeNull();
    const state = scene('rpg', 107, 'Ash Hall', []);
    expect(parsePlayerSteps('I forge a knife blade.', sheetContextFromState(state)).steps.map((step) => step.action)).toContain('craft');
  });

  it('a place never speaks', async () => {
    const start = scene('dnd', 288, 'Mire Bridge', [], { places: [{ id: 'p', name: 'Mire Bridge', description: 'A bridge.', kind: 'town' }, { id: 'q', name: 'Old Toll House', description: 'A toll post.', kind: 'town' }] as never });
    const settled = settledOf(await play(start, 'Ask Old Toll House about the road.'));
    expect(settled.fact).toBe('Jax spoke to Old Toll House, which cannot speak. No living person is here to answer.');
    expect((settled.speech?.answers ?? []).filter((row) => /gave an answer/.test(row.fact ?? ''))).toEqual([]);
  });

  it('a question with nobody named goes to whoever is here', async () => {
    const settled = settledOf(await play(scene('rpg', 107, 'Ash Hall', ['Nessa Tew']), 'I ask where the forge is.'));
    expect(settled.speech?.addressee).toBe('Nessa Tew');
    expect(settled.fact ?? '').not.toMatch(/nobody|no one/i);
  });
});

describe('Pass 48 item 5 — marching never walks the player to death in one leg', () => {
  it.each([[4, 8], [4, 12], [5, 8], [5, 12]])('exhaustion %i after %i hours on the road makes camp', async (exhaustion, hours) => {
    const inn = scene('dnd', 9, 'Greyhollow Inn', [], { campaignBibleId: 'cursed-keep', worldAtlas: null, places: [] } as never);
    const start = { ...inn, character: { ...inn.character, exhaustion }, roadDay: { since: worldClock(inn), hours } } as GameState;
    const next = await play(start, 'Travel toward Blackspine Treeline');
    expect(next.playPhase).not.toBe('ended');
    expect(next.character.hp).toBeGreaterThan(0);
    expect(next.character.exhaustion ?? 0).toBeLessThan(6);
  });

  it('a dead state takes no further turns and prints no further pages', async () => {
    const live = scene('dnd', 118, 'Village Moot', []);
    const dead = { ...live, playPhase: 'ended', character: { ...live.character, hp: 0, exhaustion: 6 } } as GameState;
    const next = await play(dead, 'I look around.');
    expect(next.turn).toBe(dead.turn);
    expect(next.log).toHaveLength(dead.log.length);
    expect(next.completedEvent).toBe(dead.completedEvent);
  });
});

describe('Pass 48 item 6 — a deed credits the step it completes', () => {
  const goblet = () => quest('banquet', [{ text: 'Switch the goblet before the toast' }]);

  it('Story RPG: the deed completes an authored step that names no place, and the page is told', async () => {
    const next = await play(scene('rpg', 60, 'Ash Hall', [], { quests: [goblet()] }), 'I switch the goblet before the toast.');
    expect(ticks(next)).toBe('1');
    expect(settledOf(next).fact).toMatch(/Jax switched the goblet before the toast/);
  });

  it('Story RPG: looking around is not the deed', async () => {
    expect(ticks(await play(scene('rpg', 60, 'Ash Hall', [], { quests: [goblet()] }), 'I look around.'))).toBe('0');
  });

  it('an old failed check does not block this turn', async () => {
    const stale = scene('rpg', 60, 'Ash Hall', [], { quests: [goblet()], lastCheckResult: { outcome: 'failure' } as never });
    expect(ticks(await play(stale, 'I switch the goblet before the toast.'))).toBe('1');
  });

  it('Tabletop: handing over proof counts in any of these words, and asking about it does not', () => {
    const step = 'Bring proof to the Baroness';
    for (const line of ['I give Baroness Mirelle the proof I found.', 'I show the Baroness the evidence and ask for my pay.', 'I present what I learned to the Baroness.']) {
      expect(deedActionSatisfied(step, line)).toBe(true);
    }
    expect(deedActionSatisfied(step, 'I ask the Baroness about the proof.')).toBe(false);
  });

  it.each([['Find the missing herbalist', 'Jax found the missing herbalist.'], ['Bring proof to the Baroness', 'Jax brought proof to the Baroness.'], ['Defeat the Floor Warden', 'Jax defeated the Floor Warden.'], ['Learn one scandal', 'Jax learned one scandal.']])('"%s" is told as "%s"', (step, told) => {
    expect(clauseToThirdPerson(`${step[0]!.toLowerCase()}${step.slice(1)}`, 'Jax')).toBe(told);
  });
});

describe('Pass 48 item 7 — uncarried things, and why pages are lost', () => {
  const BLADE = 'I heat the iron and hammer it into a knife blade.';
  const hall = (inventory: Item[] = []) => scene('rpg', 59, 'Ash Hall', [], { inventory: [thing('Hand Axe', { itemType: 'weapon' }), ...inventory] });

  it.each([
    'Jax stood in the yard, holding the blade up to the light.',
    'Jax carried the unfinished blade to the wall.',
    'Jax waited, still gripping the iron in one hand.',
    'Jax raised the shield.',
  ])('rejects: %s', (draft) => expect(draftContradictsSettledObjects(hall(), BLADE, draft)).toBe(true));

  it.each([
    ['a blade is carried', [thing('Longsword', { itemType: 'weapon' })], 'Jax stood in the yard, holding the blade up to the light.'],
    ['a shield is carried', [thing('Round Buckler')], 'Jax raised the shield.'],
    ['it is only thought of', [], 'Jax turned the iron over in their mind.'],
    ['it is somebody else\'s', [], 'Jax watched. Kellan Hart held the shield.'],
  ])('allows it when %s', (_why, inventory, draft) => expect(draftContradictsSettledObjects(hall(inventory as Item[]), BLADE, draft)).toBe(false));

  it('the rewrite is told which name does not belong, and the good second draft is published', async () => {
    const speech = (text: string) => wire([
      { fn: 'action', text: 'Jax crossed the hall.' }, { fn: 'react', text: '@t2 looked up.' }, { fn: 'speech', text, speaker_tok: 't2' },
    ], [{ tok: 't2', id: 'present:kellan-hart', use: 'speaker' }]);
    const { turn, asked } = await publish(scene('rpg', 153, 'Ash Hall', ['Kellan Hart']), 'Talk to Kellan Hart', speech('I sent word to Orsolya about it last night.'), speech('I sent word about it last night.'));
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain('"Orsolya" is not a name in this scene. Say the same thing without it.');
    expect(turn.outcome).toBe('accepted');
    expect(turn.prose).toContain('I sent word about it last night.');
  });

  it('the rewrite is told the mechanical fact, not that there is one', async () => {
    const { asked } = await publish(scene('litrpg', 219, 'Spire Gate Plaza', []), 'I look around.', 'Jax looked around the plaza. Jax drank a healing potion and felt better.', 'Jax looked around the plaza.');
    expect(asked[0] ?? '').not.toContain('contradicts a settled mechanical fact');
    expect(asked[0]).toContain('Nothing was drunk this turn. Minor Healing Draught is still full.');
  });

  it('an emergency page never says the player stayed on a turn they moved', () => {
    const plan = { actor: 'Jax', place: 'Floor 1 Antechamber', facts: [], object: { status: 'none' }, systemDisplay: [] } as unknown as ScenePlan;
    expect(renderEmergencyScene(plan, { secondary: { travel: 'Spire Gate Plaza → Floor 1 Antechamber' } } as SettledTurnRecord)).toBe('Jax came to Floor 1 Antechamber.');
    expect(renderEmergencyScene(plan, { secondary: {} } as SettledTurnRecord)).toBe('Jax stayed at Floor 1 Antechamber.');
  });
});
