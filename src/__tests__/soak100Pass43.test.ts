import { beforeAll, describe, expect, it, vi } from 'vitest';
import { proseClaimsUngroundedWork } from '../game/claimedWork';
import { buildCompletedEventPacket } from '../game/completedEventPacket';
import { createDefaultSettings, createInitialState } from '../game/defaults';
import { mulberry32 } from '../game/fatePick';
import { givePcTheirQuote, parsePlayerIntent, stripUnauthorizedNpcSpeech } from '../game/intentParser';
import { resolveTurnHeadless } from '../game/resolveTurn';
import { pinDice } from '../game/seededRng';
import { settledChangeReceipt } from '../game/settledReceipt';
import { setActiveSubscriptionTier } from '../game/subscriptionTiers';
import { enableAutoplayTestLab } from '../game/testLab';
import type { EngineMode, GameState } from '../game/types';
import { finishCommittedProse, runWriterTurnWithFightRetry } from '../game/writerTurn';
import { writerQueue } from './replayBank/writerQueue';

vi.mock('../game/aiService', async (orig) => (await import('./replayBank/writerQueue')).mockAiService(await orig()));

function scene(mode: EngineMode, turn: number, place: string, present: string[], over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', mode, undefined, `pass43-${mode}`) as GameState;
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

function turnOf(state: GameState, line: string) {
  const packet = buildCompletedEventPacket(state, line, { typed: true });
  const settled = { ...state, completedEvent: packet };
  return { packet, settled, check: { state: settled, playerInput: line, intent: parsePlayerIntent(line, settled), engineFact: packet.engineResult ?? line, previousGm: '' } };
}

/** The page after rendering, before finalisation. */
function rendered(state: GameState, line: string, draft: string): string {
  const { packet, check } = turnOf(state, line);
  return finishCommittedProse(draft, check, packet);
}

async function published(state: GameState, line: string, first: string, second = first): Promise<string> {
  const { packet, settled, check } = turnOf(state, line);
  const args = { firstRaw: first, packet, check, rewrite: async () => second } as Parameters<typeof runWriterTurnWithFightRetry>[0];
  return (await runWriterTurnWithFightRetry(args)).prose;
}

const THUGS = { kind: 'thugs', level: 1, stretch: 1, dangerous: false, count: 2 };
const road = (turn: number, present: string[] = []): GameState => {
  const state = scene('litrpg', turn, 'On the road between places', present, {
    journey: { from: 'the back streets', to: 'Spire Gate Plaza', origin: 'the back streets', legsDone: 1, legsTotal: 3, underway: true, ground: 'Back streets', areaTier: 1, encounter: THUGS } as unknown as GameState['journey'],
  });
  return { ...state, campaignBibleId: 'ascending-spire', gold: 0, character: { ...state.character, level: 2, xp: 46, xpToNext: 187, hp: 31, maxHp: 31 } };
};

describe('Pass 43 — a settled turn always publishes', () => {
  beforeAll(() => {
    const store = new Map<string, string>();
    const localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), clear: () => store.clear(), key: () => null, length: 0 };
    Object.assign(globalThis, { localStorage, window: { localStorage } });
  });

  async function play(line: string, page: string) {
    pinDice(mulberry32(5));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    writerQueue.text = page;
    const start = road(55);
    let next = start;
    // Turn-by-turn combat takes one round per Face. Keep facing until the fight ends.
    const fight = /^Face the thugs$/i.test(line);
    for (let i = 0; i < (fight ? 12 : 1); i++) {
      const action = fight && i > 0
        ? ((next.offeredPad?.chips ?? []).find((c) => /attack/i.test(c.actionId) || /press the attack/i.test(c.label))?.label ?? 'Press the attack')
        : line;
      next = await resolveTurnHeadless(next, createDefaultSettings(), action, { dryRun: false, typed: true }) as GameState;
      if (!fight || !next.activeEncounter) break;
    }
    return { start, next, gm: [...(next.log ?? [])].reverse().find((row) => row.role === 'gm')?.content ?? '' };
  }

  it.each([
    ['T55 fight and loot ending', 'The last thug dropped onto the wet stones of the back streets, and Jax stood over them breathing hard. They picked a Longsword up from beside the body and slid it into their bag. The street was empty again.', /The last thug dropped onto the wet stones/],
    ['a writer page with nothing usable', 'Rain fell.', /won the fight/],
  ])('%s keeps the fight and its choices', async (_name, page, kept) => {
    const { start, next, gm } = await play('Face the thugs', page);
    expect(gm).toMatch(kept);
    expect(gm).not.toMatch(/didn't answer/);
    expect(next.choices).not.toContain('Try again');
    expect(next.turn).toBeGreaterThan(start.turn);
    expect(next.activeEncounter ?? null).toBeNull();
    expect(next.character.xp).toBeGreaterThan(start.character.xp);
    expect(next.inventory.length).toBeGreaterThan(start.inventory.length);
  }, 60_000);

  it('a turn that settled nothing still offers Try again', async () => {
    const { next, gm } = await play('I hum a tune', 'Rain fell.');
    expect(gm).not.toMatch(/didn't answer|I am listening/);
    expect(gm.length).toBeGreaterThan(12);
    expect(next.turn).toBe(56);
  }, 60_000);

  it('the receipt names each settled change once, and nothing when nothing changed', () => {
    const before = road(55);
    expect(settledChangeReceipt(before, { ...before })).toBe('');
    const after = {
      ...before,
      gold: 5,
      character: { ...before.character, hp: 20, xp: 73 },
      inventory: [...before.inventory, { id: 'l', name: 'Longsword', quantity: 1, rarity: 'Common', itemType: 'weapon' }],
      sceneFacts: { ...before.sceneFacts, lastKill: { name: 'the thugs', outcome: 'victory', turn: 55, remains: true } },
    } as unknown as GameState;
    expect(settledChangeReceipt(before, after)).toBe('Jax won the fight against the thugs. Jax was hurt. Jax took Longsword. Jax gained 5 gold. Jax gained experience.');
    expect(settledChangeReceipt(before, after, 'Jax took Longsword.')).not.toMatch(/Longsword/);
  });
});

describe('Pass 43 — unrecorded work is never treated as real', () => {
  const chapel = scene('rpg', 84, 'Side Chapel', ['Col Elder']);
  const show = 'show Col Elder the forge work';
  const look = 'Look around';
  it.each([
    [show, 'Col Elder looked the displayed work over at length, turning it in her hands.', true],
    [show, 'Col Elder said, "I\'d pass it on to a customer without a word of apology — and that\'s the whole of my honest judgement, Jax."', true],
    [look, 'Jax turned the iron knife blade over in their hands.', true],
    [look, 'Jax held up a steel hinge.', true],
    [show, 'Col Elder said, "I can\'t judge it, Jax."', false],
    [show, 'Col Elder said, "I\'ll look at it when you bring it."', false],
    [show, 'Col Elder said, "This is a chapel, Jax."', false],
    [show, 'Jax asked Col Elder to judge the forge work. Col Elder looked at Jax\'s empty hands.', false],
    [show, 'Col Elder looked at the bare bench where the work should have been.', false],
    [show, 'Col Elder went back to the work of trimming candles.', false],
    [look, 'Jax held the iron blade ready.', false],
    [look, 'Jax turned toward the iron hinges of the gate and pushed.', false],
    [look, 'Kellan turned the bread over on the griddle beside an iron knife.', false],
  ])('%s | %s', (line, prose, flagged) => {
    expect(proseClaimsUngroundedWork(chapel, line, prose)).toBe(flagged);
  });

  it('T84 does not publish the judgement', async () => {
    const page = await published(chapel, show, 'No crafted work is on the record to inspect. Jax spread open their bare hands at the Stone Doors of the Side Chapel, showing Col Elder there was nothing held in them to judge. Col Elder looked the displayed work over at length, turning it in her hands, then said, "I\'d pass it on to a customer without a word of apology — and that\'s the whole of my honest judgement, Jax."');
    expect(page).not.toMatch(/displayed work|pass it on|honest judgement/);
  });

  it('T59 does not publish an unforged blade', async () => {
    const hall = scene('rpg', 59, 'Ash Hall', ['Kellan Hart']);
    const page = await published(hall, 'I forge an iron knife blade.', 'Jax turned the iron knife blade over in their hands. Kellan Hart said, "Hold that iron still."');
    expect(page).not.toMatch(/turned the iron knife blade|Hold that iron/);
  });
});

describe('Pass 43 — rendering never cuts inside a sentence', () => {
  const T64 = 'Dara Linden watched Jax\'s face and said nothing about the System.';
  // The engine opened the reply slot for Dara, so the strip judges every speaker against her.
  const heard = (draft: string, foes = false) =>
    stripUnauthorizedNpcSpeech(draft, 'Ask Dara about work', 'Jax', 'NPC reaction slot open for Dara Linden.', ['Dara Linden'], [], foes);

  it('T64 stays whole', () => {
    expect(rendered(scene('litrpg', 64, 'Spire Gate Plaza', ['Dara Linden']), 'Look around', T64)).toContain(T64);
  });

  it.each([
    'Dara looked up and said, "I have work for you, if you want it." A lamp burned low on the stone ledge.',
    'Dara Linden looked up and, after a moment, said, "I have work for you." A lamp burned low on the stone ledge.',
  ])('T53 stays whole: %s', (draft) => {
    expect(heard(draft)).toBe(draft);
  });

  it.each([
    'The biggest one stepped in and said, "Ten coin to walk this road." His friends spread out.',
    'The thugs blocked the lane. "Ten coin or your teeth."',
  ])('T43 / T95 keeps the toll demand: %s', (draft) => {
    expect(rendered(road(43), 'Look around', draft)).toContain(draft);
    expect(heard(draft, true)).toBe(draft);
  });

  it('drops an absent speaker as a whole sentence', () => {
    expect(heard('Morgan looked up and said, "I have work for you." A lamp burned low on the stone ledge.')).toBe('A lamp burned low on the stone ledge.');
    expect(heard('Captain Morgan stepped in and said, "Ten coin." The lamp burned low.', true)).toBe('The lamp burned low.');
  });

  it('still drops invented player speech', () => {
    const page = rendered(scene('rpg', 53, 'Side Chapel', ['Dara Linden']), 'Look around', 'Dara Linden watched the door. Jax sighed. "Well, this is quiet." A lamp burned low.');
    expect(page).not.toMatch(/this is quiet/);
  });

  it('gives the player their own quote without leaving half of the thief\'s sentence', () => {
    expect(givePcTheirQuote('Dara looked up and said, "Where is the well?" The lamp burned.', 'I say "Where is the well?"', 'Jax')).toBe('Jax said, "Where is the well?" The lamp burned.');
  });

  const REPLY = '"Nothing forged, Jax, and nothing paid. We\'ve been over this."';
  it.each([
    `Jax counted what was made. Col Elder folded her arms. ${REPLY}`,
    `Jax counted what was made. She folded her arms. ${REPLY}`,
    `${REPLY} Col Elder said.`,
  ])('T94 keeps the real reply: %s', async (draft) => {
    const chapel = scene('rpg', 94, 'Side Chapel', ['Col Elder']);
    const page = await published(chapel, 'Ask Col Elder what smithing skill I have.', 'Col Elder waited.', draft);
    expect(page).toMatch(/Nothing forged, Jax, and nothing paid/);
    expect(page).not.toMatch(/I am listening/);
  });
});
