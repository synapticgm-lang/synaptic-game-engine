import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { draftContradictsSettledObjects } from '../game/claimedWork';
import { buildCompletedEventPacket, formatWriterFacingEvent } from '../game/completedEventPacket';
import { createDefaultSettings, createInitialState } from '../game/defaults';
import { parsePlayerIntent } from '../game/intentParser';
import { candidateIssues } from '../game/publishScene';
import { resolveTurnHeadless } from '../game/resolveTurn';
import { addressedCastName } from '../game/talkEnvelope';
import { renderWriterDraft, runWriterTurnWithFightRetry } from '../game/writerTurn';
import { resetWriterQueue, writerQueue } from './replayBank/writerQueue';
import type { EngineMode, GameState } from '../game/types';

vi.mock('../game/aiService', async (orig) => (await import('./replayBank/writerQueue')).mockAiService(await orig()));

function scene(mode: EngineMode, turn: number, place: string, present: string[], over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', mode, undefined, `pass45-${mode}`) as GameState;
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

function road(turn: number, encounter: object): GameState {
  return scene('litrpg', turn, 'On the road between places', [], {
    journey: {
      from: 'the back streets', to: 'Spire Gate Plaza', origin: 'the back streets', legsDone: 1, legsTotal: 3, underway: true,
      ground: 'Back streets', areaTier: 1, encounter: { level: 1, stretch: 1, dangerous: false, ...encounter },
    } as unknown as GameState['journey'],
  });
}

type Line = { fn: string; text: string; speaker_tok?: string };
const wire = (refs: { tok: string; id: string; use: string }[], lines: Line[]) => JSON.stringify({ refs, lines });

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

const T43 = "This here road belongs to my crew. Pay the toll to pass, and we'll let you walk on.";
const T54 = "Road's not free tonight. Drop a coin and you pass. Else you pay the hard way.";
const THUG_ROAD: Line[] = [
  { fn: 'action', text: 'Jax walked on down the wet lane between the shuttered houses.' },
  { fn: 'react', text: 'The thugs spread across the lane and blocked the way.' },
];

describe('Pass 45 — a spoken line is on the page whole or the draft is not finished', () => {
  const slips: [string, (words: string) => string][] = [
    ['no speaker', (w) => wire([], [...THUG_ROAD, { fn: 'speech', text: w }])],
    ['an unnamed thug in the tag', (w) => wire([], [...THUG_ROAD, { fn: 'speech', text: `The biggest one said, "${w}"` }])],
    ['an id for one of the group', (w) => wire([{ tok: 't77', id: 'present:thug', use: 'speaker' }], [...THUG_ROAD, { fn: 'speech', text: w, speaker_tok: 't77' }])],
    ['a token that is a place', (w) => wire([], [...THUG_ROAD, { fn: 'speech', text: w, speaker_tok: 't1' }])],
  ];
  for (const [turnNo, words] of [[43, T43], [54, T54]] as const) {
    it.each(slips)(`LitRPG T${turnNo} keeps the toll demand when the writer gives %s`, async (_why, draft) => {
      const { turn, asked } = await publish(road(turnNo, { kind: 'thugs', count: 2 }), 'Walk on', draft(words));
      expect(turn.prose).toContain(words);
      expect(asked).toEqual([]);
    });
  }

  it('gives a led group\'s words to the leader', async () => {
    const lines = [THUG_ROAD[0]!, { fn: 'react', text: 'Somebody stepped out and blocked the way.' }, { fn: 'speech', text: T43 }];
    const { turn } = await publish(road(43, { kind: 'thugs', count: 3, name: 'Elric Crane' }), 'Walk on', wire([], lines));
    expect(turn.prose).toContain(`Elric Crane said, "${T43}"`);
  });

  it.each([['Bandit'], ['Hollow Road Captain']])('keeps what a live foe (%s) says in a fight', async (name) => {
    const words = 'Drop the blade and you can keep your boots.';
    const state = scene('litrpg', 30, 'Mill Lane', [], {
      activeEncounter: { name, hp: 12, maxHp: 12, level: 1, canSpeak: true } as unknown as GameState['activeEncounter'],
    });
    const foe = buildCompletedEventPacket(state, 'Look around', { typed: true }).refEnum!.find((r) => r.id.startsWith('encounter:'))!;
    const lead: Line[] = [{ fn: 'action', text: 'Jax kept his shoulder to the wall and watched the lane.' }, { fn: 'react', text: 'Boots scraped on the wet stone in front of him.' }];
    for (const draft of [
      wire([], [...lead, { fn: 'speech', text: words }]),
      wire([{ tok: foe.tok, id: foe.id, use: 'speaker' }], [...lead, { fn: 'speech', text: words, speaker_tok: foe.tok }]),
    ]) {
      const { turn, asked } = await publish(state, 'Look around', draft);
      expect(turn.prose).toContain(`said, "${words}"`);
      expect(asked).toEqual([]);
    }
  });

  it.each([
    ['no speaker', undefined, 'present:ysolde'],
    ['an unregistered id', 't55', 'present:ysolde'],
    ['her role as the id', 't55', 'present:traveler'],
  ])('LitRPG T6 keeps Ysolde\'s request with %s', async (_why, tok, id) => {
    const ask = 'Would you mind some company as far as the plaza? The lanes feel long alone.';
    const lines: Line[] = [
      { fn: 'action', text: 'Jax walked on past the shuttered houses.' },
      { fn: 'react', text: 'Ysolde fell in beside him and matched his pace.' },
      { fn: 'speech', text: ask, ...(tok ? { speaker_tok: tok } : {}) },
    ];
    const { turn, asked } = await publish(road(6, { kind: 'traveler', name: 'Ysolde' }), 'Walk on', wire(tok ? [{ tok, id, use: 'speaker' }] : [], lines));
    expect(turn.prose).toContain(`Ysolde said, "${ask}"`);
    expect(asked).toEqual([]);
  });

  const LOOK_BACK = 'I look back over the road: what I asked for, what I refused, and how Baroness Mirelle regards me now.';
  const table = () => scene('dnd', 99, 'Tavern common room', ['Baroness Mirelle', 'Faye Hart']);
  const REPLY = "You've done right by this table so far, Jax. Keep it that way and we'll get along.";

  it.each([
    ['after narration about her', [{ fn: 'action', text: "Jax counted what he'd asked for." }, { fn: 'react', text: 'Baroness Mirelle set down her cup.' }]],
    ['right after Jax asks', [{ fn: 'react', text: 'Baroness Mirelle set down her cup.' }, { fn: 'action', text: 'Jax asked where he stood with Baroness Mirelle.' }]],
  ])('Tabletop T99 keeps the Baroness\'s reply %s', async (_why, lead) => {
    const { turn, asked } = await publish(table(), LOOK_BACK, wire([], [...lead, { fn: 'speech', text: REPLY }]));
    expect(turn.prose).toContain(`Baroness Mirelle said, "${REPLY}"`);
    expect(asked).toEqual([]);
  });

  it('an apostrophe is not a reply', () => {
    const packet = buildCompletedEventPacket(table(), LOOK_BACK, { typed: true });
    const state = { ...table(), completedEvent: packet };
    expect(candidateIssues(state, packet, "Jax counted what he'd asked for. Baroness Mirelle set down her cup.")).toContain('The addressed person must answer in their own words.');
    expect(candidateIssues(state, packet, "Jax counted what he'd asked for. Baroness Mirelle set down her cup. 'You've done well enough,' she said.")).toEqual([]);
  });

  it('asks for one rewrite, naming the lost line, when the line cannot be used', async () => {
    const hall = scene('rpg', 20, 'Ash Hall', ['Kellan Hart']);
    const lead: Line[] = [{ fn: 'action', text: 'Jax crossed the hall and looked at the cold bench.' }, { fn: 'react', text: 'Kellan Hart watched him from the far wall.' }];
    const speaker = [{ tok: 't55', id: 'present:kellan-hart', use: 'speaker' }];
    const bad = wire(speaker, [...lead, { fn: 'speech', text: 'You owe me forty-seven crowns, and I have not forgotten it.', speaker_tok: 't55' }]);
    const good = wire(speaker, [...lead, { fn: 'speech', text: 'You owe me, and I have not forgotten it.', speaker_tok: 't55' }]);
    const { turn, asked } = await publish(hall, 'Look around', bad, good);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain('You owe me forty-seven crowns, and I have not forgotten it.');
    expect(turn.prose).toContain('Kellan Hart said, "You owe me, and I have not forgotten it."');
  });

  it('a tag in the middle of a line is not a lost line', async () => {
    const lines: Line[] = [{ fn: 'action', text: 'Jax crossed the hall and looked at the cold bench.' }, { fn: 'speech', text: 'Kellan Hart set down a bowl. "Well," he said. "You came back."', speaker_tok: 't55' }];
    const { turn, asked } = await publish(scene('rpg', 20, 'Ash Hall', ['Kellan Hart']), 'Look around', wire([{ tok: 't55', id: 'present:kellan-hart', use: 'speaker' }], lines));
    expect(turn.prose).toContain('"Well," he said. "You came back."');
    expect(asked).toEqual([]);
  });

  it('never hands an absent person\'s line to somebody else', async () => {
    const lines: Line[] = [{ fn: 'action', text: 'Jax crossed the hall and looked at the cold bench.' }, { fn: 'react', text: 'Kellan Hart watched him from the far wall.' }, { fn: 'speech', text: 'I say he goes free.', speaker_tok: 't55' }];
    const { turn, asked } = await publish(scene('rpg', 20, 'Ash Hall', ['Kellan Hart']), 'Look around', wire([{ tok: 't55', id: 'present:hale-jessop', use: 'speaker' }], lines));
    expect(asked[0]).toContain('I say he goes free.');
    expect(turn.prose).not.toContain('I say he goes free.');
  });

  it('still leaves out words the draft invents for the player, without a rewrite', async () => {
    const lines: Line[] = [{ fn: 'action', text: 'Jax crossed the hall and looked at the cold bench.' }, { fn: 'react', text: 'Kellan Hart watched him from the far wall.' }, { fn: 'speech', text: 'Jax said, "I never wanted any of it."' }];
    const { turn, asked } = await publish(scene('rpg', 20, 'Ash Hall', ['Kellan Hart']), 'Look around', wire([], lines));
    expect(turn.prose).not.toContain('I never wanted any of it');
    expect(asked).toEqual([]);
  });

  it('keeps the toll through the whole turn', async () => {
    writerQueue.text = slips[2]![1](T43);
    const next = await resolveTurnHeadless(road(43, { kind: 'thugs', count: 2 }), createDefaultSettings(), 'Look around', { dryRun: false, typed: true });
    const gm = [...(next.log ?? [])].reverse().find((row) => row.role === 'gm');
    expect(gm?.content).toContain(T43);
  });

  it('"He said" and "One said" do not name an absent speaker', () => {
    const state = road(43, { kind: 'thugs', count: 2 });
    const packet = buildCompletedEventPacket(state, 'Walk on', { typed: true });
    for (const who of ['He', 'One', 'The Thug']) expect(candidateIssues(state, packet, `The thugs blocked the lane. ${who} said, "Pay up."`)).toEqual([]);
    expect(candidateIssues(state, packet, 'The thugs blocked the lane. Hale Jessop said, "Pay up."')).toContain('An absent speaker cannot take the page.');
  });
});

describe('Pass 45 — a true denial is not a false claim', () => {
  const hall = (turn: number) => scene('rpg', turn, 'Ash Hall', ['Kellan Hart', 'Lisle Moss']);
  const INSPECT = 'Ask Kellan Hart to inspect the finished forge work.';
  const SELL = 'I offer to sell Lisle Moss the knife I forged.';
  const FORGE = 'I heat the iron and hammer it into a horseshoe.';
  const REPAIR = 'I repair the dented shield.';

  it.each([
    [INSPECT, 'Kellan Hart looked at the bare bench. "There\'s no work here, Jax. You never forged a blade in this hall."'],
    [INSPECT, 'Jax had not finished any forge work, so there was nothing for Kellan Hart to inspect.'],
    [INSPECT, 'Kellan Hart looked at Jax\'s hands. "You\'ve got steady hands, but you\'ve made nothing yet."'],
    [INSPECT, '"I can\'t call it good work when I can\'t see it," Kellan Hart said.'],
    [INSPECT, 'Kellan Hart said, "No blade, no judgement. That\'s the honest truth of it."'],
    [INSPECT, 'Kellan Hart said, "I never saw you hammer it, Jax."'],
    [SELL, 'Jax offered to sell Lisle Moss the knife, but his belt was bare. "What knife?" Lisle Moss said.'],
    [SELL, 'Lisle Moss held out a hand for the knife. Jax didn\'t have one to give.'],
    [SELL, 'Lisle Moss never bought the knife. There wasn\'t one.'],
    [FORGE, 'Without a fire, Jax never hammered the iron into a horseshoe.'],
    [REPAIR, 'The dented shield stayed dented. The repair never started.'],
  ])('publishes the first draft for %s: %s', async (line, draft) => {
    const { turn, asked } = await publish(hall(84), line, draft);
    expect(asked).toEqual([]);
    expect(turn.outcome).toBe('accepted');
    expect(turn.prose).toBe(draft);
  });

  it.each([
    [INSPECT, 'Kellan Hart inspected the finished work and nodded.'],
    [INSPECT, 'Jax had no forge, but he laid the finished work out on the bench.'],
    [INSPECT, 'Kellan Hart said, "No doubt about it, that is fine work."'],
    [INSPECT, 'Kellan Hart said, "I saw you hammer it. It\'s sharp."'],
    [SELL, 'Lisle Moss bought the knife.'],
    [SELL, 'Without a word, Lisle Moss turned the knife over and named a price.'],
    [FORGE, 'Jax hammered the iron into a horseshoe.'],
    [REPAIR, 'The repair held, and the dented shield shone.'],
  ])('still rejects the false claim for %s: %s', (line, draft) => {
    expect(draftContradictsSettledObjects(hall(84), line, draft)).toBe(true);
  });

  it('the emergency page reads like a sentence and says it once', async () => {
    const bad = 'Kellan Hart inspected the finished work and nodded.';
    const { turn } = await publish(hall(84), INSPECT, bad);
    expect(turn.outcome).toBe('fallback');
    expect(turn.prose).toContain('Jax had no finished work to show Kellan Hart, so there was nothing to look over.');
    expect(turn.prose).not.toMatch(/on the record|of that kind|Nothing was shown/i);
  });
});

describe('Pass 45 — a challenge goes to the person it names first', () => {
  const inn = (present = ['the innkeep', 'Merek Sallow', 'Faye Hart', 'Hale Jessop']) => scene('dnd', 69, 'Greyhollow Inn', present);

  it.each([
    'I challenge Faye Hart about the Shrine.',
    'I challenge Faye Hart about what Merek Sallow said of the Shrine.',
    'I confront Faye Hart over the Shrine and what Merek Sallow told me.',
    'I press Faye Hart for a straight answer about the Shrine.',
    'I accuse Faye Hart of lying about Merek Sallow and the Shrine.',
    'I question Faye Hart about Merek Sallow.',
    'I call Faye Hart on the lie about the Shrine.',
  ])('T69 %s', (line) => {
    const state = inn();
    const packet = buildCompletedEventPacket(state, line, { typed: true });
    expect(packet.settledTurn?.speech?.addressee).toBe('Faye Hart');
    expect(packet.target).toBe('Faye Hart');
    expect(addressedCastName(state, line)).toBe('Faye Hart');
    const tok = packet.refEnum?.find((r) => r.display === 'Faye Hart')?.tok;
    const merek = packet.refEnum?.find((r) => r.display === 'Merek Sallow')?.tok;
    const facing = formatWriterFacingEvent(packet);
    expect(tok).toBeTruthy();
    expect(facing).toContain(`@${tok}`);
    expect(facing).not.toMatch(new RegExp(`SPEAKER TOKEN: @${merek}\\b`));
  });

  it('does not swap in a bystander with the same last name when she is not here', () => {
    const state = inn(['Merek Sallow', 'Nessa Hart']);
    const packet = buildCompletedEventPacket(state, 'I confront Faye Hart about the Shrine.', { typed: true });
    expect(addressedCastName(state, 'I confront Faye Hart about the Shrine.')).toBe('');
    expect(packet.settledTurn?.speech?.addressee ?? null).toBeNull();
    expect(packet.target).toBe('Faye Hart');
  });

  it('a request that names two people still goes to the one asked', () => {
    const packet = buildCompletedEventPacket(inn(), 'Persuade Merek Sallow to vouch for me with Faye Hart.', { typed: true });
    expect(packet.settledTurn?.speech?.addressee).toBe('Merek Sallow');
  });
});

describe('Pass 45 — rendering helper stays read-only', () => {
  it('reports nothing lost on a clean draft', () => {
    const state = scene('rpg', 20, 'Ash Hall', ['Kellan Hart']);
    const packet = buildCompletedEventPacket(state, 'Look around', { typed: true });
    const draft = renderWriterDraft('Kellan Hart looked up. "The hall stays open until dusk, Jax."', { ...state, completedEvent: packet }, packet);
    expect(draft.prose).toContain('The hall stays open until dusk, Jax.');
    expect(draft.lostSpeech).toBeUndefined();
  });
});
