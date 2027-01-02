import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { draftContradictsSettledObjects } from '../game/claimedWork';
import { buildCompletedEventPacket, formatWriterFacingEvent } from '../game/completedEventPacket';
import { createInitialState } from '../game/defaults';
import { parsePlayerIntent } from '../game/intentParser';
import { deedActionSatisfied } from '../game/questDeed';
import { applyTabletopQuestTurn, placeTabletopQuestTargets } from '../game/tabletopQuestProgress';
import { tokenBeatSchemaFor } from '../game/tokenBeatSchema';
import { runWriterTurnWithFightRetry } from '../game/writerTurn';
import { resetWriterQueue } from './replayBank/writerQueue';
import type { EngineMode, GameState } from '../game/types';

vi.mock('../game/aiService', async (orig) => (await import('./replayBank/writerQueue')).mockAiService(await orig()));

function scene(mode: EngineMode, turn: number, place: string, present: string[], over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', mode, undefined, `pass46-${mode}`) as GameState;
  return {
    ...base,
    engineMode: mode,
    currentLocation: place,
    turn,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    places: [{ id: 'p', name: place, description: 'A plain place.', kind: 'town' }],
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present, props: [], lastBeat: '', updatedTurn: turn },
    npcMemories: present.map((name) => ({ npcId: name.toLowerCase().replace(/ /g, '-'), npcName: name, disposition: 'neutral', facts: [], lastSeenTurn: turn, location: place, met: true })),
    ...over,
  } as unknown as GameState;
}

type Line = { fn: string; text: string; speaker_tok?: string };
const wire = (lines: Line[], refs: { tok: string; id: string; use: string }[] = []) => JSON.stringify({ refs, lines });

async function publish(state: GameState, line: string, first: string, second = first) {
  const packet = buildCompletedEventPacket(state, line, { typed: true });
  const settled = { ...state, completedEvent: packet };
  const asked: string[] = [];
  const check = { state: settled, playerInput: line, intent: parsePlayerIntent(line, settled), engineFact: packet.engineResult ?? line, previousGm: '' };
  const turn = await runWriterTurnWithFightRetry({ firstRaw: first, packet, check, rewrite: async (problem) => { asked.push(problem); return second; } });
  return { turn, asked, packet };
}

beforeAll(() => {
  const store = new Map<string, string>();
  const localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), clear: () => store.clear(), key: () => null, length: 0 };
  Object.assign(globalThis, { localStorage, window: { localStorage } });
});
beforeEach(() => resetWriterQueue());

const LEAD: Line = { fn: 'action', text: 'Jax crossed the wet stones and stopped.' };

describe('Pass 46 — spoken words reach the page or are asked for, on any kind of line', () => {
  const board = (turn: number, who: string) => scene('litrpg', turn, 'Ranking Board', [who]);

  it.each([
    ['T12', 'Rhea Thatch', 'Rhea Thatch looked them over. "You\'re a long way from the board. People who come this far usually want something. So?', 'People who come this far usually want something. So?"'],
    ['T21', 'Idra Cotter', '"Well. You stood a little straighter just now," she said. "Price first, though. Why are you here?"', '"Price first, though. Why are you here?"'],
    ['T53', 'Wenna Ingram', 'Jax waited, and Wenna Ingram said, "In your own words. Not the board\'s. What do you believe?"', '"In your own words. Not the board\'s. What do you believe?"'],
    ['T82', 'Peace', '"Look all you like," Peace said. "You\'ll not find more than I\'ve already said."', '"You\'ll not find more than I\'ve already said."'],
  ])('%s publishes the first draft with the quote', async (_t, who, text, kept) => {
    for (const fn of ['react', 'hook']) {
      const { turn, asked } = await publish(board(12, who), 'Look around', wire([LEAD, { fn: 'react', text: `${who} was by the wall.` }, { fn, text }]));
      expect(turn.prose).toContain(kept);
      expect(asked).toEqual([]);
    }
  });

  it.each(['react', 'hook', 'action', 'place'])('a quote refused on a %s line is asked for by its words', async (fn) => {
    const bad = `Rhea Thatch said, "Ask Captain Dorrin Vale about the gate."`;
    const good = 'Rhea Thatch said, "Ask somebody else about the gate."';
    const rest: Line[] = [LEAD, { fn: 'react', text: 'Rhea Thatch stood by the wall.' }];
    const { turn, asked } = await publish(board(12, 'Rhea Thatch'), 'Look around', wire([...rest, { fn, text: bad }]), wire([...rest, { fn, text: good }]));
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain('Ask Captain Dorrin Vale about the gate.');
    expect(turn.prose).toContain('Ask somebody else about the gate.');
    expect(turn.prose).not.toContain('Dorrin');
  });

  it('T67, T91: a line the reader already read is asked for once and never costs the page', async () => {
    const old = "The rite's done, so you're ours now. I'll ask again: do you know where Lowgate sits?";
    const state = board(67, 'Hale Oakley');
    const heard = { ...state, places: [...state.places!, { id: 'low', name: 'Lowgate', description: 'A low arch.', kind: 'town' }], npcMemories: state.npcMemories!.map((m) => ({ ...m, said: [{ turn: 60, line: old }] })) } as unknown as GameState;
    const tok = [{ tok: 't2', id: 'present:hale-oakley', use: 'speaker' }];
    const draft = wire([LEAD, { fn: 'react', text: 'Hale Oakley folded his arms.' }, { fn: 'speech', text: old, speaker_tok: 't2' }], tok);
    const { turn, asked } = await publish(heard, 'Look around', draft);
    expect(asked).toHaveLength(1);
    expect(turn.outcome).toBe('accepted');
    expect(turn.prose).toContain('Hale Oakley folded his arms.');
    expect(turn.prose).not.toContain('Lowgate');
  });

  it('still leaves out words the draft gives the player, without a rewrite', async () => {
    for (const text of ['Jax said, "I never wanted any of it."', '"I never wanted any of it," Jax muttered.', 'Jax leaned in and said, "I never wanted any of it."']) {
      const { turn, asked } = await publish(board(12, 'Rhea Thatch'), 'Look around', wire([LEAD, { fn: 'react', text: 'Rhea Thatch stood by the wall.' }, { fn: 'react', text }]));
      expect(turn.prose).not.toContain('I never wanted any of it');
      expect(asked).toEqual([]);
    }
  });

  it('asks whose words they are when a quote only follows a sentence about Jax', async () => {
    const { asked } = await publish(board(53, 'Wenna Ingram'), 'Look around', wire([LEAD, { fn: 'react', text: 'Wenna Ingram stood by the wall.' }, { fn: 'react', text: 'Jax waited. "In your own words. What do you believe?"' }]));
    expect(asked[0]).toContain('In your own words. What do you believe?');
    expect(asked[0]).toContain('Name who says it');
  });

  it('a quoted name is not speech', async () => {
    const { asked } = await publish(board(12, 'Rhea Thatch'), 'Look around', wire([LEAD, { fn: 'react', text: 'Rhea Thatch stood by the wall.' }, { fn: 'hook', text: 'The sign read "the Bell" over Captain Dorrin Vale and his men.' }]));
    expect(asked).toEqual([]);
  });
});

describe('Pass 46 — one bad line does not take its neighbours with it', () => {
  const hall = () => scene('litrpg', 61, 'Spire Gate Plaza', []);

  it('keeps an arrival line with a small slip when another line is refused', async () => {
    const { turn } = await publish(hall(), 'Look around', wire([
      { fn: 'place', text: 'By nightfall the road ended at Spire Gate Plaza, where a bronze door is set in the wall.' },
      LEAD,
      { fn: 'hook', text: 'Captain Dorrin Vale raised a hand.' },
    ]));
    expect(turn.prose).toContain('the road ended at Spire Gate Plaza');
    expect(turn.prose).not.toContain('Dorrin');
  });
});

describe('Pass 46 — a sentence that says no work happened is not a claim', () => {
  const hall = (turn: number) => scene('rpg', turn, 'Ash Hall', ['Kellan Hart', 'Lisle Moss']);
  const INSPECT = 'Ask Kellan Hart to inspect the finished forge work.';
  const PROGRESS = 'Ask Kellan Hart how my smithing is coming along.';
  const FORGE = 'I heat the iron and hammer it into a knife blade.';

  it.each([
    [INSPECT, 'Jax held out empty hands, because there was no forged work to show.'],
    [INSPECT, 'Jax turned the finished work over in his mind, though no work had ever been made.'],
    [PROGRESS, 'Kellan Hart said, "I\'ve never stood at a forge with you. I watch letters, not hammers. A steady hand. An eye for good metal. And patience."'],
    [PROGRESS, 'Kellan Hart said, "You\'ll need a steady hand and a feel for iron."'],
    [FORGE, 'Jax worked at the iron blade, but there was no anvil and no fire at the Stone Doors of the Side Chapel. The metal stayed as it was, cold and unshaped.'],
  ])('accepts %s: %s', (line, draft) => {
    expect(draftContradictsSettledObjects(hall(84), line, draft)).toBe(false);
  });

  it.each([
    [INSPECT, 'Jax had no forge, but he laid the finished work out on the bench.'],
    [INSPECT, 'Kellan Hart inspected the finished work and said nothing.'],
    [INSPECT, 'Kellan Hart said, "You\'ve got steady hands. I can see it."'],
    [INSPECT, 'Jax held out the forged work, because there was no doubt it was good.'],
    [FORGE, 'Jax hammered the iron into a knife blade. No one spoke.'],
  ])('still rejects %s: %s', (line, draft) => {
    expect(draftContradictsSettledObjects(hall(84), line, draft)).toBe(true);
  });
});

describe('Pass 46 — the writer is told who can speak and what is settled', () => {
  type Schema = { properties: { lines: { items: { anyOf?: Schema['properties']['lines']['items'][]; properties: { fn: { enum: string[] }; speaker_tok: { enum?: string[] } } } } } };
  const items = (state: GameState, line: string) => {
    const packet = buildCompletedEventPacket(state, line, { typed: true });
    return { packet, item: (tokenBeatSchemaFor({ ...state, completedEvent: packet }) as unknown as Schema).properties.lines.items };
  };

  it('a spoken line must name somebody here', () => {
    const { packet, item } = items(scene('rpg', 20, 'Ash Hall', ['Kellan Hart']), 'Look around');
    const speech = item.anyOf!.find((row) => row.properties.fn.enum.includes('speech'))!;
    const tok = packet.refEnum!.find((r) => r.display === 'Kellan Hart')!.tok;
    expect(speech.properties.fn.enum).toEqual(['speech']);
    expect(speech.properties.speaker_tok).toEqual({ type: 'string', enum: [tok] });
  });

  it('T6: with nobody here there is no speech line and no stranger', () => {
    const { packet, item } = items(scene('litrpg', 6, 'Spire Gate Plaza', []), 'Look around');
    expect(item.anyOf).toBeUndefined();
    expect(item.properties.fn.enum).not.toContain('speech');
    expect(formatWriterFacingEvent(packet)).toContain('nobody new walks up');
  });

  it('an open answer is not written down as silence', () => {
    const facing = formatWriterFacingEvent(buildCompletedEventPacket(scene('rpg', 3, 'Ash Hall', ['Lisle Moss']), 'Ask Lisle Moss about the road.', { typed: true }));
    expect(facing).not.toMatch(/unresolved/);
    expect(facing).not.toContain('what came of it');
    expect(facing).toContain('Lisle Moss: open in-character reply');
    expect(facing).toContain("are not Lisle Moss's to claim");
  });

  it('Tabletop T49: looking back on the people met names them, and a miss is asked for once', async () => {
    const state = scene('dnd', 49, 'Blighted Farm', ['Greyhollow Yard Tough', 'Peace']);
    const line = 'I take stock of everyone I have spoken to so far.';
    const thin = wire([LEAD, { fn: 'react', text: 'Jax thought of the Greyhollow Yard Tough and his hard stare.' }]);
    const full = wire([LEAD, { fn: 'react', text: 'Jax thought of the Greyhollow Yard Tough, and of Peace, who had said little.' }]);
    const { turn, asked, packet } = await publish(state, line, thin, full);
    expect(packet.settledTurn?.lookedBackOn).toEqual(['Greyhollow Yard Tough', 'Peace']);
    expect(formatWriterFacingEvent(packet)).toContain('naming Greyhollow Yard Tough, Peace');
    expect(asked[0]).toContain('Peace');
    expect(turn.prose).toContain('and of Peace');
    const kept = await publish(state, line, thin, thin);
    expect(kept.turn.outcome).toBe('accepted');
    expect(kept.turn.prose).toContain('Greyhollow Yard Tough');
  });
});

describe('Pass 46 — entering is a deed', () => {
  const plaza = () => placeTabletopQuestTargets(scene('litrpg', 58, 'Spire Gate Plaza', ['Dara Hollin'], {
    quests: [{
      id: 'first-ascent', name: 'First Ascent', description: 'Clear Floor 1.', status: 'active', revealed: true, type: 'main', location: 'Spire Gate Plaza',
      objectives: ['Enter the Spire', 'Survive Floor 1 laws'].map((description, i) => ({ id: `fa-${i}`, description, completed: false })),
    }] as unknown as GameState['quests'],
  }));

  it.each(['Look around', 'Examine the gate', 'Read the notice', 'I watch the gate', 'Ask Dara Hollin when the gate opens'])('T58: "%s" does not enter the Spire', (act) => {
    expect(applyTabletopQuestTurn(plaza(), act).receipts.join(' ')).not.toContain('Enter the Spire');
  });

  it.each(['Enter the Spire', 'I walk into the Spire'])('"%s" does', (act) => {
    expect(applyTabletopQuestTurn(plaza(), act).receipts.join(' ')).not.toContain('Enter the Spire');
    const entered = { ...plaza(), currentLocation: 'Floor 1 Antechamber' };
    expect(applyTabletopQuestTurn(entered, act, 'Spire Gate Plaza').receipts.join(' ')).toContain('Enter the Spire');
    expect(deedActionSatisfied('Enter the Spire', act)).toBe(true);
  });
});
