import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { draftContradictsSettledObjects } from '../game/claimedWork';
import { buildCompletedEventPacket, formatWriterFacingEvent } from '../game/completedEventPacket';
import { createDefaultSettings, createInitialState } from '../game/defaults';
import { formatInfoSheet } from '../game/infoSheet';
import { parsePlayerIntent } from '../game/intentParser';
import { buildWriterRequest } from '../game/masterPrompt';
import { candidateIssues } from '../game/publishScene';
import { resolveTurnHeadless } from '../game/resolveTurn';
import { speaksAsPlayer } from '../game/speakerVoice';
import { resolveStoryCraftTurn } from '../game/storyCraft';
import { formatTalkWriterFacing } from '../game/talkEnvelope';
import { prepareWriterInputWithTownsfolk } from '../game/townsfolk';
import { runWriterTurnWithFightRetry } from '../game/writerTurn';
import { resetWriterQueue, writerQueue } from './replayBank/writerQueue';
import type { EngineMode, GameState } from '../game/types';

/** The prompt of each writer call the live turn made. */
const { prompts } = vi.hoisted(() => ({ prompts: [] as string[] }));
vi.mock('../game/aiService', async (orig) => {
  const mock = (await import('./replayBank/writerQueue')).mockAiService(await orig());
  return {
    ...mock,
    callGm: async (state: unknown, payload: string, ...rest: unknown[]) => {
      prompts.push((rest[5] as { userPrompt?: string } | undefined)?.userPrompt ?? '');
      return mock.callGm(state, payload, ...rest);
    },
  };
});

type Person = string | { name: string; job: string };

function scene(mode: EngineMode, turn: number, place: string, people: Person[], over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', mode, undefined, `pass47-${mode}`) as GameState;
  const present = people.map((row) => (typeof row === 'string' ? { name: row, job: '' } : row));
  return {
    ...base,
    engineMode: mode,
    currentLocation: place,
    turn,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    places: [{ id: 'p', name: place, description: 'A plain place.', kind: 'town' }],
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: present.map((row) => row.name), props: [], lastBeat: '', updatedTurn: turn },
    npcMemories: present.map(({ name, job }) => ({ npcId: name.toLowerCase().replace(/ /g, '-'), npcName: name, disposition: 'neutral', facts: [], lastSeenTurn: turn, location: place, met: true, ...(job ? { roleHint: job } : {}) })),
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

const slug = (name: string) => name.toLowerCase().replace(/ /g, '-');
/** A whole page on which `who` says `words`, on a speech line of their own. */
function says(who: string, words: string): string {
  return wire([
    { fn: 'action', text: 'Jax stopped in front of them and waited.' },
    { fn: 'react', text: `${who} looked up.` },
    { fn: 'speech', text: words, speaker_tok: 't2' },
  ], [{ tok: 't2', id: `present:${slug(who)}`, use: 'speaker' }]);
}

describe('Pass 47 — the writer is told what is whose', () => {
  const live = (line: string) => prepareWriterInputWithTownsfolk(scene('dnd', 45, 'Village Moot', [{ name: 'Edda Marl', job: 'keeper' }]), line);

  it('the attempt is owned by the player and the speech slot is the answer to it', () => {
    const { state } = live('I tell Edda Marl I am no buyer. Will you stand with me?');
    const { userPrompt } = buildWriterRequest(state, '', createDefaultSettings());
    expect(userPrompt.match(/PLAYER ATTEMPT:/g)).toHaveLength(1);
    expect(userPrompt).toContain('the attempt is Jax\'s, so "I" and "my" in it mean Jax');
    expect(userPrompt).toMatch(/"fn":"speech","speaker_tok":"t\d+","text":"<what @t\d+ says back to Jax now:/);
  });

  it('what a rewrite must fix reaches the model, once, and only on the rewrite', () => {
    const { state, packet } = live('Ask Edda Marl about the blight.');
    const problem = "Edda Marl's line was left off the page.";
    // Text added to the payload never reached the prompt: the prompt is built from the packet.
    expect(buildWriterRequest(state, `${formatTalkWriterFacing(packet, state)}\n\n${problem}`, createDefaultSettings()).userPrompt).not.toContain(problem);
    const again = { ...state, completedEvent: { ...packet, rewriteRequest: problem } };
    expect(buildWriterRequest(again, '', createDefaultSettings()).userPrompt.split(problem)).toHaveLength(2);
    expect(formatWriterFacingEvent(packet)).not.toContain('REWRITE:');
  });

  it('the live turn sends the second call with the reason the first draft failed', { timeout: 90_000 }, async () => {
    prompts.length = 0;
    writerQueue.text = 'Jax waited by the wall. Kellan Hart said nothing.';
    const hall = scene('rpg', 20, 'Ash Hall', ['Kellan Hart']);
    const next = await resolveTurnHeadless(hall, createDefaultSettings(), 'Talk to Kellan Hart.', { dryRun: false, typed: true });
    expect(prompts).toHaveLength(2);
    expect(prompts[0]).not.toContain('REWRITE:');
    expect(prompts[1]).toMatch(/REWRITE:[^\n]*\nThe addressed person must answer in their own words\./);
    expect(next.completedEvent?.rewriteRequest).toBeUndefined();
  });
});

describe('Pass 47 — a person here speaks as themselves', () => {
  const OFFER = 'I offer Baroness Mirelle half now, half when the herbalist is found.';
  const PLEA = 'I tell Edda Marl I am no buyer. I came about the blight and Lowgate. Will you stand with me?';
  const cases: [string, EngineMode, Person, string, string, string][] = [
    ['Story T16', 'rpg', 'Nessa Tew', 'Talk to Nessa Tew', "You think the smith would still have what? Finish that. I said I'd haul and sweat, and I meant it. But I'm not taking work without hearing the whole of it. What's the catch, Nessa?", 'The catch is the hours. You would start before dawn.'],
    ['Tabletop T29', 'dnd', 'Baroness Mirelle', OFFER, "Half now, half when the herbalist is found. That's my offer, and it won't get bigger.", 'Half now is too much. You will have a third.'],
    ['Tabletop T36', 'dnd', { name: 'Zora Underhill', job: 'gatekeeper' }, 'Talk to Zora Underhill', "My word alone is a stranger's word. Yours is a gatekeeper's.", 'My word holds at this gate. Yours is new here.'],
    ['Tabletop T41', 'dnd', { name: 'Edda Marl', job: 'keeper' }, 'Talk to Edda Marl', 'You talk a good deal, keeper, so talk to that. What do you know of it?', 'I know enough of it to keep my door shut.'],
    ['Tabletop T45', 'dnd', { name: 'Edda Marl', job: 'keeper' }, PLEA, "You want it plain, so here it is. I am no buyer. I came about the blight and Lowgate. The Baroness's coin is not mine to hand out. If you will not stand with me, say so straight, and I will stop asking.", 'I have a house to keep. I will not stand in a field with you.'],
  ];

  it.each(cases)('%s: asks for the person\'s own answer and never prints the player\'s', async (_t, mode, who, line, bad, good) => {
    const name = typeof who === 'string' ? who : who.name;
    const { turn, asked } = await publish(scene(mode, 45, 'Village Moot', [who]), line, says(name, bad), says(name, good));
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain(`${name} answers the player, as ${name}`);
    expect(turn.outcome).toBe('accepted');
    expect(turn.prose).toContain(good);
    expect(turn.prose).not.toContain(bad.split('. ').pop()!);
  });

  it.each(cases)('%s: the honest answer passes on the first draft', async (_t, mode, who, line, _bad, good) => {
    const name = typeof who === 'string' ? who : who.name;
    const { turn, asked } = await publish(scene(mode, 45, 'Village Moot', [who]), line, says(name, good));
    expect(asked).toEqual([]);
    expect(turn.prose).toContain(good);
  });

  it.each([
    ["I'm the smith here, Kellan Hart.", ['kellan hart', 'kellan', 'smith'], 'Who are you?'],
    ['Kellan Hart, and I keep this forge. Who are you?', ['kellan hart', 'kellan'], 'I ask his name.'],
    ['Tew, Nessa Tew.', ['nessa tew', 'nessa', 'tew'], 'I ask her name.'],
    ['Nessa, and you?', ['nessa tew', 'nessa'], 'Greet her.'],
    ['I, Nessa Tew, swear it.', ['nessa tew', 'nessa'], 'Ask her to swear.'],
    ['Edda Marl, at your service.', ['edda marl', 'edda', 'keeper'], 'Talk to Edda Marl'],
    ['Where are you headed, traveler?', ['traveler'], 'Walk on'],
    ["I've been a smith, keeper, and clerk in my time.", ['edda marl', 'keeper'], 'Ask what she did before.'],
    ["You're a merchant too, by the look of you.", ['edda marl', 'merchant'], 'Talk to Edda Marl'],
    ["You're a keeper, you say. Then keep quiet.", ['edda marl', 'keeper'], 'I tell her I am a keeper from the north.'],
    ['Half now, half when the herbalist is found. Agreed.', ['baroness mirelle'], 'I offer half now, half when the herbalist is found.'],
    ['You came about the blight and Lowgate, and you want me to stand with you.', ['edda marl'], 'I came about the blight and Lowgate. Will you stand with me?'],
    ['"I came about the blight and Lowgate," is it? So did the last one.', ['edda marl'], 'I came about the blight and Lowgate.'],
    ['The road to the old mill is shut.', ['edda marl'], 'I ask Edda Marl if the road to the old mill is shut.'],
    ["I'll carry it. Jax, take the other end.", ['nessa tew', 'nessa'], 'Ask Nessa Tew to carry it.'],
  ])('leaves alone: %s', (words, own, action) => {
    expect(speaksAsPlayer(words, own, action)).toBe(false);
  });

  it('a surname two people share does not name the speaker', async () => {
    const { asked } = await publish(scene('rpg', 20, 'Ash Hall', ['Kellan Hart', 'Faye Hart']), 'Talk to Kellan Hart', says('Kellan Hart', 'You should ask the other one, Hart.'));
    expect(asked).toEqual([]);
  });
});

describe('Pass 47 — ordinary speech is not a writer leak', () => {
  const state = scene('dnd', 45, 'Village Moot', ['Edda Marl']);
  const leak = (prose: string) => candidateIssues(state, buildCompletedEventPacket(state, 'Talk to Edda Marl', { typed: true }), prose).includes('The draft still carries a writer leak.');

  it.each([
    'Edda Marl said, "I already told you the name is a jest."',
    'Edda Marl said, "I already told you. Must I say it again?"',
    '"I already told Zora. Why would I lie?" Edda Marl said.',
    'Edda Marl said, “What did I already tell you?”',
  ])('passes %s', (prose) => expect(leak(prose)).toBe(false));

  it.each([
    'Edda Marl said, "The ford is watched." I already told Edda Marl? No.',
    'Edda Marl looked at @t4 and said, "Sit."',
    'WRITER_MARKER Edda Marl said, "Sit."',
  ])('still stops %s', (prose) => expect(leak(prose)).toBe(true));

  it('T45 publishes the first draft', async () => {
    const { turn, asked } = await publish(state, 'Talk to Edda Marl', says('Edda Marl', 'I already told you the name is a jest.'));
    expect(asked).toEqual([]);
    expect(turn.prose).toContain('I already told you the name is a jest.');
  });
});

describe('Pass 47 — a craft claim is the verb and the thing it is done to', () => {
  const bag = (...names: string[]) => names.map((name, i) => ({ id: `i${i}`, name, quantity: 1, rarity: 'Common', itemType: 'misc' })) as unknown as GameState['inventory'];
  const hall = (itemName?: string, inventory = bag('Invitation Medallion', 'Hand Axe', 'Jerkin')) => scene('rpg', 64, 'Ash Hall', ['Kellan Hart'], {
    inventory,
    ...(itemName ? { craftAttempt: { turn: 64, succeeded: false, source: 'craft', itemName } } : {}),
  } as Partial<GameState>);
  const SELL = 'Offer to sell or trade Kellan Hart the knife I forged, and ask what it is worth.';
  const SHOE = 'I bend cold metal into a horseshoe.';
  const BLADE = 'I heat the iron and hammer it into a knife blade.';
  const T64_FIRST = 'Jax held out empty hands toward Kellan Hart and offered to sell or trade the knife they had forged, asking what it was worth. Kellan Hart said, "I can\'t put a coin on a knife I\'ve never seen."';
  const T64_SECOND = 'Kellan Hart looked at Jax\'s empty hands. "A forged knife, you say. I\'ll not pay coin for a blade I haven\'t seen. But I\'ll tell you plain: a good made knife sells for a fair price on the road, and I\'d trade work or a favour for one. Show it to me and we\'ll talk worth."';
  const T40 = 'Jax turned the Hand Axe over in their hands, looking for a way to bend cold metal into a horseshoe. There was no forge in Embercourt’s outer hall, no fire hot enough, and no anvil.';
  const T59 = 'Jax turned the iron over in their bare hands, looking for a way to beat it into a blade, but the Embercourt yard at first torch had no forge.';

  it.each([
    ['T64 first draft', undefined, SELL, T64_FIRST],
    ['T64 second draft', undefined, SELL, T64_SECOND],
    ['T40', 'horseshoe', SHOE, T40],
    ['a carried thing in hand while the missing one is named', 'horseshoe', SHOE, 'Jax held up the Hand Axe and thought of a horseshoe.'],
    ['having none of the metal', 'knife blade', BLADE, 'Jax turned the iron over in their mind, but there was no iron to be had.'],
    ['iron that is part of something', 'knife blade', BLADE, 'Jax gripped the iron gate and looked for a forge.'],
    ['somebody else\'s iron', 'knife blade', BLADE, 'Jax watched. Kellan Hart turned the iron over on the bench.'],
  ])('publishes the first draft: %s', async (_why, itemName, line, draft) => {
    const { turn, asked } = await publish(hall(itemName), line, draft);
    expect(asked).toEqual([]);
    expect(turn.prose).toBe(draft);
  });

  it.each([
    ['T59', 'knife blade', BLADE, T59],
    ['T59 with no craft record', undefined, BLADE, T59],
    ['the missing knife held out', undefined, SELL, 'Jax held out the knife to Kellan Hart.'],
    ['an offer that turns into a sale', undefined, SELL, 'Jax offered to trade and sold the knife to Kellan Hart.'],
    ['empty hands that then hold it', undefined, SELL, 'Jax held out empty hands. Then Jax laid the knife on the bench.'],
    ['a horseshoe made with a carried axe near', 'horseshoe', SHOE, 'Jax held the Hand Axe and hammered the metal into a horseshoe.'],
    ['a failed repair of a carried thing', 'Hand Axe', 'I repair the Hand Axe.', 'Jax repaired the Hand Axe at the bench.'],
  ])('still rejects %s', (_why, itemName, line, draft) => {
    expect(draftContradictsSettledObjects(hall(itemName), line, draft)).toBe(true);
  });

  it('iron that is carried may be handled', () => {
    expect(draftContradictsSettledObjects(hall('knife blade', bag('Iron Bar')), BLADE, T59)).toBe(false);
  });

  it('the settled fact says the iron is not there either', () => {
    expect(resolveStoryCraftTurn(hall(), BLADE)?.fact).toMatch(/There is no forge here, and Jax carries no iron\.$/);
    expect(resolveStoryCraftTurn(hall(undefined, bag('Iron Bar')), BLADE)?.fact).toMatch(/There is no forge here\.$/);
  });
});

describe('Pass 47 — small slips with one owner', () => {
  it('Story T51: a full stop and a comma never sit together', async () => {
    const { turn } = await publish(scene('rpg', 51, 'Ash Hall', ['Kellan Hart']), 'Talk to Kellan Hart', wire([
      { fn: 'action', text: 'Jax crossed the hall.' },
      { fn: 'speech', text: '@t2 turned a cold stare on them., @t2 said, "Say what you came to say."', speaker_tok: 't2' },
    ], [{ tok: 't2', id: 'present:kellan-hart', use: 'speaker' }]));
    expect(turn.prose).toContain('on them. Kellan Hart said, "Say what you came to say."');
  });

  it.each([
    ['escape', 'Jax fled from Sleepless Walker'],
    ['defeat', 'Jax lost the fight with Sleepless Walker'],
    ['victory', 'Sleepless Walker killed'],
  ] as const)('Tabletop T99: the diary says who did what after %s', (outcome, fact) => {
    const base = scene('dnd', 99, 'Village Moot', ['Faye Hart']);
    const state = { ...base, sceneFacts: { ...base.sceneFacts!, lastKill: { name: 'Sleepless Walker', outcome, turn: 95, remains: false } } } as GameState;
    expect(formatInfoSheet(state)).toContain(fact);
    expect(formatInfoSheet(state)).not.toMatch(/Walker escape/);
  });
});
