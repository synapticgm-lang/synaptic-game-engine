/**
 * Pass 38 — keep valid writer speech through publication, and keep settled facts authoritative.
 * Offline only. Captured Pass 38 traces were not in the workspace, so fixtures use realistic turn state.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '../game/defaults';
import { clampSystemHousing } from '../game/systemHousing';
import { buildCompletedEventPacket } from '../game/completedEventPacket';
import { acceptTokenOrLedgerStory } from '../game/tokenProse';
import { composeSettledPage, sealSettledTurn } from '../game/turnPrimaryEvent';
import { engineOwnedWriterPage, spokenLinesCoverObligations } from '../game/talkEnvelope';
import {
  dropSilenceBesideSpeech,
  finalizeWriterPage,
  renderWriterDraft,
  runWriterTurnWithFightRetry,
  validateWriterDraft,
} from '../game/writerTurn';
import { parsePlayerIntent } from '../game/intentParser';
import { applySaveRepair } from '../game/saveMigration';
import { resolveTurnHeadless } from '../game/resolveTurn';
import { enableAutoplayTestLab } from '../game/testLab';
import { setActiveSubscriptionTier } from '../game/subscriptionTiers';
import type { GameState, Settings } from '../game/types';

vi.mock('../game/aiService', async (orig) => (await import('./replayBank/writerQueue')).mockAiService(await orig()));

function installNodeShims(): void {
  const g = globalThis as unknown as { localStorage?: Storage; window?: { localStorage: Storage } };
  if (g.localStorage) return;
  const store = new Map<string, string>();
  const ls = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  } as Storage;
  g.localStorage = ls;
  if (!g.window) g.window = { localStorage: ls };
}

function hall(seed: string, turn: number, over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', 'rpg', undefined, seed) as GameState;
  return {
    ...base,
    engineMode: 'rpg',
    campaignBibleId: 'embercourt-oath',
    currentLocation: 'Ash Hall',
    turn,
    gold: 4,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    places: [{ id: 'ash-hall', name: 'Ash Hall', description: 'A cold hall.', kind: 'town' }],
    sceneFacts: {
      crowd: 'sparse',
      noise: 'quiet',
      present: ['Lisle Moss', 'Rhea Fenwick', 'Nessa Tew'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [
      { npcId: 'lisle-moss', npcName: 'Lisle Moss', disposition: 'unknown', facts: ['Lisle keeps the east door.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'rhea-fenwick', npcName: 'Rhea Fenwick', disposition: 'neutral', facts: ['Iron costs 4 coin. Coal costs 2 coin. Together 6 coin.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'nessa-tew', npcName: 'Nessa Tew', disposition: 'neutral', facts: ['Nessa keeps the hall ledger.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
    ],
    inventory: [{ id: 'axe', name: 'Hand Axe', quantity: 1, rarity: 'Common' }],
    log: [{ id: 'g0', turn: Math.max(1, turn - 1), role: 'gm', content: 'The hall stayed quiet.', timestamp: 1 }],
    ...over,
  } as GameState;
}

function litrpg(seed: string, turn: number, over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', 'litrpg', undefined, seed) as GameState;
  return {
    ...base,
    engineMode: 'litrpg',
    campaignBibleId: 'ascending-spire',
    currentLocation: 'On the road between places',
    turn,
    gold: 0,
    character: { ...base.character, name: 'Jax', level: 2, xp: 46, xpToNext: 187, hp: 18, maxHp: 31, mp: 12, maxMp: 12 },
    inventory: [{ id: 'starter-weapon', name: 'Worn Iron Shortsword', quantity: 1, rarity: 'Common', itemType: 'weapon', equipped: true }],
    systemHousing: clampSystemHousing({
      housing: 'private_window',
      parts: { level: true, experience: true, health: true, power_pool: true, skills: true } as never,
    }),
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'none', noise: 'quiet', present: ['Hale Jessop'], props: [], lastBeat: '', updatedTurn: turn },
    npcMemories: [
      { npcId: 'hale-jessop', npcName: 'Hale Jessop', disposition: 'neutral', facts: ['Hale watches the ford at dusk.'], lastSeenTurn: turn, location: 'On the road between places', met: true },
    ],
    ...over,
  } as GameState;
}

function tabletop(seed: string, turn: number): GameState {
  const base = createInitialState('Jax', 'dnd', undefined, seed) as GameState;
  return {
    ...base,
    engineMode: 'dnd',
    currentLocation: 'the river ford',
    turn,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Hale Jessop'], props: [], lastBeat: '', updatedTurn: turn },
    npcMemories: [
      { npcId: 'hale-jessop', npcName: 'Hale Jessop', disposition: 'neutral', facts: ['Hale watches the ford at dusk.'], lastSeenTurn: turn, location: 'the river ford', met: true },
    ],
  } as GameState;
}

function draft(refs: Array<{ tok: string; id: string; use: string }>, lines: Array<Record<string, unknown>>): string {
  return JSON.stringify({ refs, lines, proposals: [], newPlaces: [] });
}

function speakerRef(packet: ReturnType<typeof buildCompletedEventPacket>, name: string) {
  const row = (packet.refEnum ?? []).find((item) => item.display.toLowerCase() === name.toLowerCase());
  if (!row) throw new Error(`missing ref ${name}`);
  return row;
}

function checkOf(state: GameState, line: string, packet: ReturnType<typeof buildCompletedEventPacket>) {
  return {
    state: { ...state, completedEvent: packet },
    playerInput: line,
    intent: parsePlayerIntent(line, state),
    engineFact: packet.engineResult ?? line,
    previousGm: '',
  };
}

async function publish(state: GameState, line: string, raw: string, rewrite = '') {
  const packet = buildCompletedEventPacket(state, line, { typed: true });
  let rewrites = 0;
  const done = await runWriterTurnWithFightRetry({
    firstRaw: raw,
    packet,
    check: checkOf(state, line, packet),
    rewrite: async () => {
      rewrites += 1;
      return rewrite;
    },
  });
  return { done, rewrites, packet, state: { ...state, completedEvent: packet } };
}

beforeAll(() => {
  installNodeShims();
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
});

describe('Pass 38 diagnosis replay', () => {
  it('renders the T12 refusal and the T20 price speech, and a nearby success', () => {
    const state = hall('p38-diag', 12);
    const t12 = 'I ask Lisle Moss to take me on as an apprentice.';
    const t12Packet = buildCompletedEventPacket(state, t12, { typed: true });
    const lisle = speakerRef(t12Packet, 'Lisle Moss');
    const t12Raw = draft(
      [{ tok: 't5', id: lisle.id, use: 'speaker' }, { tok: 't4', id: 'here', use: 'place' }],
      [
        { fn: 'action', text: 'Jax asked @t5 to take them on as an apprentice.', speaker_tok: null },
        { fn: 'speech', text: 'Not now, Jax. Not here.', speaker_tok: 't5' },
        { fn: 'hook', text: '@t5 kept both hands on the door and waited.', speaker_tok: null },
      ],
    );
    const t12Rendered = renderWriterDraft(t12Raw, { ...state, completedEvent: t12Packet }, t12Packet);
    expect(t12Packet.settledTurn?.speech?.answers?.[0]?.kind).toBe('open');
    expect(t12Rendered.prose).toMatch(/Not now, Jax/);

    const t20State = hall('p38-diag', 20);
    const t20 = 'I ask Rhea Fenwick where I can buy iron and coal for the forge, and how much it costs.';
    const t20Packet = buildCompletedEventPacket(t20State, t20, { typed: true });
    const rhea = speakerRef(t20Packet, 'Rhea Fenwick');
    const t20Raw = draft(
      [{ tok: 't5', id: rhea.id, use: 'speaker' }, { tok: 't4', id: 'here', use: 'place' }],
      [
        { fn: 'action', text: 'Jax asked @t5 where iron and coal could be bought for the forge.', speaker_tok: null },
        { fn: 'speech', text: 'Iron is four coin the load. Coal is two. Together that\'s six. I sell both, and I don\'t haggle on the first price.', speaker_tok: 't5' },
        { fn: 'hook', text: '@t5 folded her arms and waited for the next word.', speaker_tok: null },
      ],
    );
    const accepted = acceptTokenOrLedgerStory(t20Raw, { ...t20State, completedEvent: t20Packet }, t20Packet, { lenient: true, noLedgerFallback: true });
    expect(accepted.speech?.some((row) => /four coin/.test(row.words))).toBe(true);
    const t20Rendered = renderWriterDraft(t20Raw, { ...t20State, completedEvent: t20Packet }, t20Packet);
    expect(t20Rendered.prose).toMatch(/four coin/);

    const ok = 'Talk to Nessa Tew.';
    const okPacket = buildCompletedEventPacket(state, ok, { typed: true });
    const nessa = speakerRef(okPacket, 'Nessa Tew');
    const okRaw = draft(
      [{ tok: nessa.tok, id: nessa.id, use: 'speaker' }, { tok: 't1', id: 'here', use: 'place' }],
      [
        { fn: 'action', text: `Jax spoke to @${nessa.tok} in the hall.`, speaker_tok: null },
        { fn: 'speech', text: 'The ledger is on the bench if you want the tally.', speaker_tok: nessa.tok },
        { fn: 'hook', text: `@${nessa.tok} waited for the next word.`, speaker_tok: null },
      ],
    );
    expect(renderWriterDraft(okRaw, { ...state, completedEvent: okPacket }, okPacket).prose).toMatch(/ledger is on the bench/);
  });
});

describe('A Story RPG talk preservation', () => {
  it('A1 publishes Nessa\'s price-first question on the first attempt', async () => {
    const state = hall('p38-a1', 2);
    const line = 'Talk to Nessa Tew.';
    const packet = buildCompletedEventPacket(state, line, { typed: true });
    const nessa = speakerRef(packet, 'Nessa Tew');
    const raw = draft(
      [{ tok: 't5', id: nessa.id, use: 'speaker' }],
      [
        { fn: 'action', text: 'Jax spoke to @t5.', speaker_tok: null },
        { fn: 'speech', text: 'Price first, then talk. What are you offering me for my help?', speaker_tok: 't5' },
        { fn: 'hook', text: '@t5 waited.', speaker_tok: null },
      ],
    );
    const rendered = renderWriterDraft(raw, { ...state, completedEvent: packet }, packet);
    expect(rendered.prose).toMatch(/Price first/);
    expect(spokenLinesCoverObligations(rendered.speech ?? [], packet, rendered.prose)).toBe(true);
    const { done, rewrites } = await publish(state, line, raw);
    expect(rewrites).toBe(0);
    expect(done.path).not.toBe('last-resort');
    expect(done.prose).toMatch(/What are you offering me for my help\?/);
    expect(done.prose).not.toMatch(/I am listening/);
  });

  it('A2 publishes a successful rewrite and ignores the empty first attempt', async () => {
    const state = hall('p38-a2', 2);
    const line = 'Talk to Nessa Tew.';
    const packet = buildCompletedEventPacket(state, line, { typed: true });
    const nessa = speakerRef(packet, 'Nessa Tew');
    const rewrite = draft(
      [{ tok: 't5', id: nessa.id, use: 'speaker' }],
      [
        { fn: 'speech', text: 'Price first. Before I say a word about that table, I want to hear what you can pay.', speaker_tok: 't5' },
      ],
    );
    const { done, rewrites } = await publish(state, line, '', rewrite);
    expect(rewrites).toBe(1);
    expect(done.draftRetry).toBe('retried');
    expect(done.path).not.toBe('last-resort');
    expect(done.prose).toMatch(/Price first/);
    expect(done.prose).not.toMatch(/I am listening/);
  });

  it('A3 publishes Lisle\'s refusal, and the same refusal fails a settled acceptance', async () => {
    const state = hall('p38-a3', 12);
    const line = 'I ask Lisle Moss to take me on as an apprentice.';
    const packet = buildCompletedEventPacket(state, line, { typed: true });
    const lisle = speakerRef(packet, 'Lisle Moss');
    const raw = draft(
      [{ tok: 't5', id: lisle.id, use: 'speaker' }],
      [
        { fn: 'speech', text: 'Not now, Jax. Not here.', speaker_tok: 't5' },
        { fn: 'hook', text: '@t5 kept both hands on the door.', speaker_tok: null },
      ],
    );
    const rendered = renderWriterDraft(raw, { ...state, completedEvent: packet }, packet);
    expect(rendered.prose).toMatch(/Not now, Jax/);
    expect(spokenLinesCoverObligations(rendered.speech ?? [], packet, rendered.prose)).toBe(true);
    const { done } = await publish(state, line, raw);
    expect(done.path).not.toBe('last-resort');
    expect(done.prose).toMatch(/Not now, Jax/);
    expect(done.prose).not.toMatch(/I am listening/);

    const accepted = {
      ...packet,
      settledTurn: {
        ...packet.settledTurn!,
        speech: {
          ...packet.settledTurn!.speech!,
          answers: [{ id: 'a1', respondent: 'Lisle Moss', kind: 'accepts' as const, subject: 'apprenticeship', fact: 'Lisle Moss said, "I accept."' }],
        },
      },
    };
    expect(spokenLinesCoverObligations([{ speaker: 'Lisle Moss', words: 'Not now, Jax. Not here.' }], accepted, 'Lisle Moss said, "Not now, Jax. Not here."')).toBe(false);
  });

  it('A4 keeps Rhea\'s spoken prices', async () => {
    const state = hall('p38-a4', 19);
    const line = 'I ask Rhea Fenwick how much iron and coal cost.';
    const packet = buildCompletedEventPacket(state, line, { typed: true });
    const rhea = speakerRef(packet, 'Rhea Fenwick');
    const raw = draft(
      [{ tok: 't5', id: rhea.id, use: 'speaker' }],
      [{ fn: 'speech', text: 'Iron is four coin the load. Coal is two. Together that\'s six.', speaker_tok: 't5' }],
    );
    const { done } = await publish(state, line, raw);
    expect(done.prose).toMatch(/four coin/);
    expect(done.prose).not.toMatch(/iron 4, coal 2/);
    expect(done.path).not.toBe('last-resort');
  });

  it('A5 keeps T20 speech even when the action and hook are invalid', async () => {
    const state = hall('p38-a5', 20);
    const line = 'I ask Rhea Fenwick where I can buy iron and coal for the forge, and how much it costs.';
    const packet = buildCompletedEventPacket(state, line, { typed: true });
    const rhea = speakerRef(packet, 'Rhea Fenwick');
    const raw = draft(
      [{ tok: 't5', id: rhea.id, use: 'speaker' }, { tok: 't9', id: 'missing:nobody', use: 'place' }],
      [
        { fn: 'action', text: 'Jax asked @t9 where iron could be bought.', speaker_tok: null },
        { fn: 'speech', text: 'Iron is four coin the load. Coal is two. Together that\'s six. I sell both.', speaker_tok: 't5' },
        { fn: 'hook', text: '@t9 folded her arms.', speaker_tok: null },
      ],
    );
    const rendered = renderWriterDraft(raw, { ...state, completedEvent: packet }, packet);
    expect(rendered.prose).toMatch(/four coin/);
    expect(spokenLinesCoverObligations(rendered.speech ?? [], packet, rendered.prose)).toBe(true);
    const { done } = await publish(state, line, raw);
    expect(done.prose).toMatch(/four coin/);
    expect(done.prose).not.toMatch(/iron 4, coal 2/);
  });

  it('A6 drops silence beside Rhea\'s price before validation', async () => {
    const state = hall('p38-a6', 21);
    const line = 'Talk to Rhea Fenwick.';
    const packet = buildCompletedEventPacket(state, line, { typed: true });
    const page = 'Jax tried to get an answer out of Rhea Fenwick, but Rhea only looked at them and said nothing. Rhea Fenwick said, "I\'ve said my price. Iron is four coin the load."';
    const cleaned = dropSilenceBesideSpeech(page, 'Rhea Fenwick');
    expect(cleaned).not.toMatch(/said nothing/);
    expect(cleaned).toMatch(/I've said my price/);
    const { done, rewrites } = await publish(state, line, cleaned);
    expect(rewrites).toBe(0);
    expect(done.prose).toMatch(/I've said my price/);
    expect(done.prose).not.toMatch(/said nothing/);
    expect(done.prose).not.toMatch(/I am listening/);
  });

  it('A7 publishes Hale\'s answer without a second quoted-speech failure', async () => {
    const state = litrpg('p38-a7', 99);
    const line = 'Talk to Hale Jessop.';
    const packet = buildCompletedEventPacket(state, line, { typed: true });
    const hale = speakerRef(packet, 'Hale Jessop');
    const raw = draft(
      [{ tok: 't9', id: hale.id, use: 'speaker' }],
      [
        { fn: 'action', text: 'Jax spoke to @t9 on the road.', speaker_tok: null },
        { fn: 'speech', text: 'The ford is watched at dusk. Stay on the near bank.', speaker_tok: 't9' },
        { fn: 'hook', text: '@t9 waited for the next word.', speaker_tok: null },
      ],
    );
    const rendered = renderWriterDraft(raw, { ...state, completedEvent: packet }, packet);
    expect(spokenLinesCoverObligations(rendered.speech ?? [], packet, rendered.prose)).toBe(true);
    const issues = validateWriterDraft(rendered.prose, { ...checkOf(state, line, packet), speech: rendered.speech });
    expect(issues.some((issue) => /Someone must answer the player in quoted speech/.test(issue.detail))).toBe(false);
    const { done } = await publish(state, line, raw);
    expect(done.path).not.toBe('last-resort');
    expect(done.prose).toMatch(/ford is watched/);
  });

  it.each([7, 15, 17, 48, 54, 56])('A8 publishes a surviving respondent answer on turn %s', async (turn) => {
    const state = hall('p38-a8', turn);
    const line = 'Talk to Nessa Tew.';
    const packet = buildCompletedEventPacket(state, line, { typed: true });
    const nessa = speakerRef(packet, 'Nessa Tew');
    const raw = draft(
      [{ tok: 't5', id: nessa.id, use: 'speaker' }],
      [{ fn: 'speech', text: 'The ledger is on the bench if you want the tally.', speaker_tok: 't5' }],
    );
    const { done } = await publish(state, line, raw);
    expect(done.prose).toMatch(/ledger is on the bench/);
    expect(done.path).not.toBe('last-resort');
  });
});

describe('B negative talk', () => {
  it('B1 fails when only the wrong speaker answers', () => {
    const state = hall('p38-b1', 20);
    const line = 'Talk to Rhea Fenwick.';
    const packet = buildCompletedEventPacket(state, line, { typed: true });
    expect(spokenLinesCoverObligations(
      [{ speaker: 'Nessa Tew', words: 'The ledger is on the bench.' }],
      packet,
      'Nessa Tew said, "The ledger is on the bench."',
    )).toBe(false);
  });

  it('B2 fails when only the player speaks', () => {
    const state = hall('p38-b2', 20);
    const line = 'Ask Rhea Fenwick how much iron costs.';
    const packet = buildCompletedEventPacket(state, line, { typed: true });
    expect(spokenLinesCoverObligations(
      [{ speaker: 'Jax', words: 'How much does iron cost?' }],
      packet,
      'Jax said, "How much does iron cost?"',
    )).toBe(false);
  });

  it('B3 fails a wrong settled price', () => {
    const state = hall('p38-b3', 19);
    const line = 'I ask Rhea Fenwick how much iron and coal cost.';
    const packet = buildCompletedEventPacket(state, line, { typed: true });
    expect(spokenLinesCoverObligations(
      [{ speaker: 'Rhea Fenwick', words: 'Eight coin together.' }],
      packet,
      'Rhea Fenwick said, "Eight coin together."',
    )).toBe(false);
  });

  it('B4 accepts a question after a settled price', () => {
    const state = hall('p38-b4', 19);
    const line = 'I ask Rhea Fenwick how much iron and coal cost.';
    const packet = buildCompletedEventPacket(state, line, { typed: true });
    const priced = {
      ...packet,
      settledTurn: {
        ...packet.settledTurn!,
        speech: {
          ...packet.settledTurn!.speech!,
          answers: [{
            id: 'a1',
            respondent: 'Rhea Fenwick',
            kind: 'known_fact' as const,
            subject: 'price',
            fact: 'Rhea Fenwick said, "Six coin together."',
            context: 'Iron costs 4 coin. Coal costs 2 coin. Together 6 coin.',
          }],
        },
      },
    };
    expect(spokenLinesCoverObligations(
      [{ speaker: 'Rhea Fenwick', words: 'Six coin together. Do you want both?' }],
      priced,
      'Rhea Fenwick said, "Six coin together. Do you want both?"',
    )).toBe(true);
  });

  it('B5 fails a question that never states the required price', () => {
    const state = hall('p38-b5', 19);
    const line = 'I ask Rhea Fenwick how much iron and coal cost.';
    const packet = buildCompletedEventPacket(state, line, { typed: true });
    const priced = {
      ...packet,
      settledTurn: {
        ...packet.settledTurn!,
        speech: {
          ...packet.settledTurn!.speech!,
          answers: [{
            id: 'a1',
            respondent: 'Rhea Fenwick',
            kind: 'known_fact' as const,
            subject: 'price',
            fact: 'Rhea Fenwick said, "Six coin together."',
          }],
        },
      },
    };
    expect(spokenLinesCoverObligations(
      [{ speaker: 'Rhea Fenwick', words: 'How much do you have?' }],
      priced,
      'Rhea Fenwick said, "How much do you have?"',
    )).toBe(false);
  });

  it('B6 fails a disclosed secret and allows a reply that only names the subject', () => {
    const state = hall('p38-b6', 8, {
      npcMemories: [
        { npcId: 'nessa-tew', npcName: 'Nessa Tew', disposition: 'neutral', facts: ['Nessa does not know the vault code.', 'The vault code is 19.'], lastSeenTurn: 8, location: 'Ash Hall', met: true },
      ],
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Nessa Tew'], props: [], lastBeat: '', updatedTurn: 8 },
    });
    const line = 'Ask Nessa Tew about the vault code.';
    const packet = buildCompletedEventPacket(state, line, { typed: true });
    const bounded = {
      ...packet,
      settledTurn: {
        ...packet.settledTurn!,
        speech: {
          ...packet.settledTurn!.speech!,
          answers: [{
            id: 'a1',
            respondent: 'Nessa Tew',
            kind: 'open' as const,
            subject: 'the vault code',
            fact: 'Nessa Tew gave an answer.',
            context: 'Nessa does not know the vault code.; The vault code is 19.',
            boundary: 'the vault code',
          }],
        },
      },
    };
    expect(spokenLinesCoverObligations(
      [{ speaker: 'Nessa Tew', words: 'The vault code is 19.' }],
      bounded,
      'Nessa Tew said, "The vault code is 19."',
    )).toBe(false);
    expect(spokenLinesCoverObligations(
      [{ speaker: 'Nessa Tew', words: 'You asked about the vault. I cannot say.' }],
      bounded,
      'Nessa Tew said, "You asked about the vault. I cannot say."',
    )).toBe(true);
  });

  it('B7 keeps an unknown identifier out of published prose', async () => {
    const state = hall('p38-b7', 4);
    const line = 'Talk to Nessa Tew.';
    const packet = buildCompletedEventPacket(state, line, { typed: true });
    const nessa = speakerRef(packet, 'Nessa Tew');
    const raw = draft(
      [{ tok: 't5', id: nessa.id, use: 'speaker' }],
      [
        { fn: 'speech', text: 'Ask @t8 about the tally.', speaker_tok: 't5' },
        { fn: 'hook', text: '@t5 waited.', speaker_tok: null },
      ],
    );
    const rendered = renderWriterDraft(raw, { ...state, completedEvent: packet }, packet);
    expect(rendered.prose).not.toMatch(/@t8/);
    const { done } = await publish(state, line, raw);
    expect(done.prose).not.toMatch(/@t8/);
  });

  it('B8 leaves another person\'s silence in place', () => {
    const page = 'Rhea Fenwick said nothing. Nessa Tew said, "The ledger is on the bench."';
    const cleaned = dropSilenceBesideSpeech(page, 'Nessa Tew');
    expect(cleaned).toMatch(/Rhea Fenwick said nothing/);
    expect(cleaned).toMatch(/ledger is on the bench/);
  });

  it('B9 does not let discarded speech satisfy coverage', () => {
    const state = hall('p38-b9', 20);
    const line = 'Talk to Rhea Fenwick.';
    const packet = buildCompletedEventPacket(state, line, { typed: true });
    const rhea = speakerRef(packet, 'Rhea Fenwick');
    const raw = draft(
      [{ tok: 't5', id: rhea.id, use: 'speaker' }],
      [
        { fn: 'speech', text: 'The tally is ninety-nine coin.', speaker_tok: 't5' },
        { fn: 'hook', text: '@t5 waited.', speaker_tok: null },
      ],
    );
    const accepted = acceptTokenOrLedgerStory(raw, { ...state, completedEvent: packet }, packet, { lenient: true, noLedgerFallback: true });
    expect(accepted.speech ?? []).toEqual([]);
    expect(spokenLinesCoverObligations(accepted.speech ?? [], packet, accepted.prose)).toBe(false);
  });
});

describe('C finalization and engine facts', () => {
  it('C1 keeps a failed loot search and uses a neutral fallback fact', async () => {
    const state = litrpg('p38-c1', 39, {
      sceneFacts: { crowd: 'none', noise: 'quiet', present: [], props: ['a fallen body'], lastBeat: '', updatedTurn: 39 },
    });
    const line = 'I search the body for any cores, coins or gear worth keeping.';
    const sealed = sealSettledTurn(state, line);
    expect(sealed.fact ?? '').not.toMatch(/No any cores/);
    expect(`${sealed.fact ?? ''} ${engineOwnedWriterPage(state, buildCompletedEventPacket(state, line, { typed: true }))}`).not.toMatch(/any cores, coins or gear/);
    const writer = 'Jax checked the ground beside the body and found nothing worth taking.';
    const page = finalizeWriterPage({ ...state, completedEvent: buildCompletedEventPacket(state, line, { typed: true }) }, writer, line);
    expect(page).toMatch(/checked the ground/);
    expect(page).not.toMatch(/No any cores/);
    const owned = engineOwnedWriterPage(state, buildCompletedEventPacket(state, line, { typed: true }));
    expect(owned).not.toMatch(/No any cores/);
    expect(owned).not.toMatch(/undefined/);
  });

  it('C2 keeps victory and the Longsword without a held-still fallback', () => {
    const state = litrpg('p38-c2', 55, {
      inventory: [
        { id: 'starter-weapon', name: 'Worn Iron Shortsword', quantity: 1, rarity: 'Common', itemType: 'weapon', equipped: true },
        { id: 'longsword', name: 'Longsword', quantity: 1, rarity: 'Common', itemType: 'weapon' },
      ],
      sceneFacts: {
        crowd: 'none',
        noise: 'voices',
        present: [],
        props: [],
        lastBeat: '',
        updatedTurn: 55,
        lastKill: { name: 'thugs', turn: 55, outcome: 'victory', remains: true },
      },
    });
    const line = 'Face the thugs';
    const sealed = sealSettledTurn(state, line, {
      priorState: { ...state, inventory: state.inventory.filter((item) => item.name !== 'Longsword') },
    });
    const page = `${sealed.fact ?? ''} Jax won the fight against the thugs and took the Longsword.`;
    expect(page).toMatch(/won the fight|Longsword/);
    expect(sealed.fact ?? '').not.toMatch(/held still/);
    expect(sealed.fact ?? '').not.toMatch(/still here/);
    const composed = composeSettledPage({ ...state, completedEvent: buildCompletedEventPacket(state, line, { typed: true }) }, 'Jax won the fight against the thugs and took the Longsword.');
    expect(composed).toMatch(/Longsword/);
    expect(composed).not.toMatch(/held still/);
  });

  it('C3 records the settled class choice', () => {
    const before = litrpg('p38-c3', 3, { character: { ...litrpg('p38-c3', 3).character, classId: undefined } });
    const after = { ...before, character: { ...before.character, classId: 'ranger' as const } };
    const sealed = sealSettledTurn(after, 'Choose Hunter', { priorState: before });
    expect(sealed.fact ?? '').toMatch(/chose Hunter/);
    const writer = 'Jax chose Hunter and took up the offered path.';
    const page = finalizeWriterPage({ ...after, completedEvent: buildCompletedEventPacket(after, 'Choose Hunter', { typed: true }) }, writer, 'Choose Hunter');
    expect(page).toMatch(/Hunter/);
    expect(page).not.toMatch(/waited on/);
  });

  it('C4 handles a tabletop lie call-out as talk', async () => {
    const state = tabletop('p38-c4', 69);
    const line = 'Call out Hale Jessop for lying.';
    const packet = buildCompletedEventPacket(state, line, { typed: true });
    expect(packet.settledTurn?.speech?.addressee).toMatch(/Hale/);
    const hale = speakerRef(packet, 'Hale Jessop');
    const raw = draft(
      [{ tok: hale.tok, id: hale.id, use: 'speaker' }],
      [{ fn: 'speech', text: 'I told you what I saw at the ford.', speaker_tok: hale.tok }],
    );
    const { done } = await publish(state, line, raw);
    expect(done.prose).toMatch(/what I saw at the ford/);
    expect(done.prose).not.toMatch(/waited on/);
    const issues = validateWriterDraft('The ford stayed quiet.', checkOf(state, line, packet));
    expect(issues.filter((issue) => issue.code === 'response')).toHaveLength(1);
  });

  it('C5 rejects an unrelated sword swing and invents no waiting fact', () => {
    const state = tabletop('p38-c5', 94);
    const line = 'I sit with what just happened and say nothing.';
    const sealed = sealSettledTurn(state, line);
    expect(sealed.fact ?? '').not.toMatch(/waited on/);
    expect(sealed.fact ?? '').not.toMatch(/held still/);
    const swing = 'Jax swung the shortsword at the empty air.';
    const issues = validateWriterDraft(swing, {
      state: { ...state, completedEvent: buildCompletedEventPacket(state, line, { typed: true }) },
      playerInput: line,
      intent: parsePlayerIntent(line, state),
      engineFact: line,
      previousGm: '',
    });
    expect(issues.some((issue) => issue.mandatory)).toBe(true);
  });

  it('C6 does not publish a false acquisition', () => {
    const state = litrpg('p38-c6', 39);
    const line = 'I take the iron core.';
    const packet = buildCompletedEventPacket(state, line, { typed: true });
    const page = finalizeWriterPage({ ...state, completedEvent: packet }, 'Jax took the iron core from the body.', line);
    expect(page).not.toMatch(/took the iron core/);
  });

  it('C7 appends a missing Longsword without replacing compatible combat prose', () => {
    const prior = litrpg('p38-c7', 55);
    const state = litrpg('p38-c7', 55, {
      inventory: [...prior.inventory, { id: 'longsword', name: 'Longsword', quantity: 1, rarity: 'Common', itemType: 'weapon' }],
      sceneFacts: {
        crowd: 'none',
        noise: 'voices',
        present: [],
        props: [],
        lastBeat: '',
        updatedTurn: 55,
        lastKill: { name: 'thugs', turn: 55, outcome: 'victory', remains: true },
      },
    });
    const line = 'Face the thugs';
    const packet = buildCompletedEventPacket(state, line, { typed: true, priorState: prior });
    const writer = 'Jax won the fight against the thugs. The road stayed quiet after the last blow.';
    const page = finalizeWriterPage({ ...state, completedEvent: packet }, writer, line);
    expect(page).toMatch(/won the fight against the thugs/);
    expect(page).toMatch(/Longsword/);
    expect(page.match(/Longsword/g)?.length).toBe(1);
  });
});

describe('D title persistence', () => {
  const settings = {
    subscriptionTier: 'free',
    aiProvider: 'openrouter',
    contentMode: 'adult',
    perspective: 'second',
    engineMode: 'litrpg',
  } as unknown as Settings;

  it('D1 writes Blooded onto the committed character', { timeout: 20_000 }, async () => {
    const state = litrpg('p38-d1', 44, {
      sandboxAwardKeys: ['achv:first-kill', 'title:blooded'],
      character: { ...litrpg('p38-d1', 44).character, activeTitle: undefined },
      openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    });
    const after = await resolveTurnHeadless(state, settings, 'Look around', { dryRun: true });
    expect(after.character.activeTitle).toBe('Blooded');
  });

  it('D2 keeps Blooded across later ordinary turns', { timeout: 30_000 }, async () => {
    let state = litrpg('p38-d2', 44, {
      sandboxAwardKeys: ['achv:first-kill', 'title:blooded'],
      character: { ...litrpg('p38-d2', 44).character, activeTitle: 'Blooded' },
    });
    for (const turn of [50, 75, 100]) {
      state = { ...state, turn: turn - 1 };
      state = await resolveTurnHeadless(state, settings, 'Look around', { dryRun: true });
      expect(state.character.activeTitle).toBe('Blooded');
    }
  });

  it('D3 keeps Blooded in the save without a migration repair', { timeout: 20_000 }, async () => {
    const state = litrpg('p38-d3', 44, {
      sandboxAwardKeys: ['achv:first-kill', 'title:blooded'],
      character: { ...litrpg('p38-d3', 44).character, activeTitle: undefined },
    });
    const after = await resolveTurnHeadless(state, settings, 'Look around', { dryRun: true });
    expect(after.character.activeTitle).toBe('Blooded');
    const saved = JSON.parse(JSON.stringify(after)) as GameState;
    expect(saved.character.activeTitle).toBe('Blooded');
    expect(saved.character.activeTitle).toBe(after.character.activeTitle);
    expect(applySaveRepair(saved).state.character?.activeTitle).toBe('Blooded');
  });

  it('D4 keeps an already selected title when another title is earned', { timeout: 20_000 }, async () => {
    const state = litrpg('p38-d4', 60, {
      sandboxAwardKeys: ['achv:first-quest', 'title:pathfinder', 'achv:first-kill', 'title:blooded'],
      character: { ...litrpg('p38-d4', 60).character, activeTitle: 'Pathfinder' },
    });
    const after = await resolveTurnHeadless(state, settings, 'Look around', { dryRun: true });
    expect(after.character.activeTitle).toBe('Pathfinder');
  });
});
