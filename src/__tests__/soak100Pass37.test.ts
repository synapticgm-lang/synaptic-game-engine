/**
 * Pass 37 — empty token renders, answered-lead rewrites, and remaining publication faults.
 * Offline only — no OpenRouter calls.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '../game/defaults';
import { clampSystemHousing } from '../game/systemHousing';
import { buildCompletedEventPacket, inventedPersonName } from '../game/completedEventPacket';
import { composeSettledPage, sealSettledTurn } from '../game/turnPrimaryEvent';
import { spokenLinesCoverObligations } from '../game/talkEnvelope';
import { renderWriterDraft, finalizeWriterPage, validateWriterDraft, writerDraftProblems } from '../game/writerTurn';
import { parsePlayerIntent, stripUnauthorizedNpcSpeech } from '../game/intentParser';
import { applySaveRepair } from '../game/saveMigration';
import { syncActiveTitle } from '../game/rules/titles';
import { enableAutoplayTestLab } from '../game/testLab';
import { setActiveSubscriptionTier } from '../game/subscriptionTiers';
import { applyTabletopSheet, resolveSheet } from '../game/tabletop/characterBuild';
import { DEFAULT_HOUSE_RULES } from '../game/rules/houseRules';
import type { GameState } from '../game/types';

vi.mock('../game/aiService', async (orig) => (await import('./replayBank/writerQueue')).mockAiService(await orig()));

const T2_RAW = '{"refs":[{"tok":"t4","id":"here","use":"place"},{"tok":"t5","id":"present:zora-underhill","use":"speaker"}],"lines":[{"fn":"action","text":"Jax spoke to @t5 in the morning light at the @t4, and she listened without looking up from her gate.","speaker_tok":null},{"fn":"speech","text":"I heard the blight has crept past the river ford. If a story has reached your ears, I would hear it straight. Speak, and I will tell you what I know and what I only guess.","speaker_tok":"t5"},{"fn":"hook","text":"@t5 kept her hand on the gate post and watched Jax\'s face as she finished.","speaker_tok":null}],"proposals":[],"newPlaces":[]}';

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

function rpgHall(seed: string, turn: number, over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', 'rpg', undefined, seed) as GameState;
  return {
    ...base,
    engineMode: 'rpg',
    campaignBibleId: 'embercourt-oath',
    currentLocation: 'Ash Hall',
    turn,
    gold: 0,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: {
      crowd: 'sparse',
      noise: 'quiet',
      present: ['Lisle Moss', 'Dara Hollin', 'Kellan Hart'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [
      { npcId: 'lisle-moss', npcName: 'Lisle Moss', disposition: 'unknown', facts: ['Lisle lives in the east house by the smithy.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'dara-hollin', npcName: 'Dara Hollin', disposition: 'neutral', facts: ['Dara keeps the mill tally.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'kellan-hart', npcName: 'Kellan Hart', disposition: 'neutral', facts: ['Kellan can take a delivery to the mill.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
    ],
    ...over,
  } as GameState;
}

function tabletopFord(seed: string, turn: number, over: Partial<GameState> = {}): GameState {
  const s0 = createInitialState(undefined, 'dnd');
  const applied = applyTabletopSheet({
    ...s0,
    seed,
    engineMode: 'dnd',
    turn,
    houseRules: { ...DEFAULT_HOUSE_RULES, choiceCountLimit: 3 },
  }, resolveSheet({
    classId: 'rogue',
    speciesId: 'halfling',
    backgroundId: 'criminal',
    method: 'point-buy',
    baseScores: { STR: 8, DEX: 15, CON: 14, INT: 10, WIS: 12, CHA: 10 },
    kitId: 'A',
    source: 'build',
  }));
  return {
    ...applied,
    companions: [],
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    firstFightGateDone: true,
    character: { ...applied.character, name: 'Jax' },
    currentLocation: 'the river ford',
    sceneFacts: {
      crowd: 'sparse',
      noise: 'quiet',
      present: ['Zora Underhill', 'Baroness Mirelle'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [
      { npcId: 'zora-underhill', npcName: 'Zora Underhill', disposition: 'neutral', facts: ['Zora watches the ford gate.'], lastSeenTurn: turn, location: 'the river ford', met: true },
      { npcId: 'baroness-mirelle', npcName: 'Baroness Mirelle', disposition: 'neutral', facts: ['The river ford stays watched.'], lastSeenTurn: turn, location: 'the river ford', met: true },
    ],
    ...over,
  } as GameState;
}

function litrpgReady(seed: string, turn: number, over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', 'litrpg', undefined, seed) as GameState;
  return {
    ...base,
    engineMode: 'litrpg',
    campaignBibleId: 'ascending-spire',
    currentLocation: 'On the road between places',
    turn,
    gold: 0,
    character: { ...base.character, name: 'Jax', level: 2, xp: 46, xpToNext: 187, hp: 18, maxHp: 31, mp: 12, maxMp: 12 },
    inventory: [
      { id: 'starter-weapon', name: 'Worn Iron Shortsword', quantity: 1, rarity: 'Common', itemType: 'weapon', equipped: true },
    ],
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

function draftCheck(state: GameState, playerInput: string) {
  return {
    state: { ...state, completedEvent: state.completedEvent ?? buildCompletedEventPacket(state, playerInput, { typed: true }) },
    playerInput,
    intent: parsePlayerIntent(playerInput, state),
    engineFact: playerInput,
    previousGm: '',
  };
}

beforeAll(() => {
  installNodeShims();
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
});

describe('Pass 37 — valid token JSON renders instead of emptying', () => {
  it('paints the T2 river-ford draft with drifted toks and use speaker', () => {
    const table = tabletopFord('p37-t2', 2);
    const line = 'Talk to Zora Underhill.';
    const packet = buildCompletedEventPacket(table, line, { typed: true });
    const rendered = renderWriterDraft(T2_RAW, { ...table, completedEvent: packet }, packet);
    expect(rendered.prose.trim().length).toBeGreaterThan(24);
    expect(rendered.prose).toMatch(/Zora Underhill/);
    expect(rendered.prose).toMatch(/I will tell you what I know/);
    expect(rendered.prose).not.toMatch(/I am listening/);
    expect(spokenLinesCoverObligations(rendered.speech ?? [], packet, rendered.prose)).toBe(true);
  });

  it('paints the same registered ids when use is addressed', () => {
    const lit = litrpgReady('p37-t99', 99);
    const line = 'Talk to Hale Jessop.';
    const packet = buildCompletedEventPacket(lit, line, { typed: true });
    const hale = packet.refEnum.find((row) => /Hale Jessop/i.test(row.display));
    const here = packet.refEnum.find((row) => row.id === 'here');
    expect(hale && here).toBeTruthy();
    const raw = JSON.stringify({
      refs: [
        { tok: 't8', id: here!.id, use: 'place' },
        { tok: 't9', id: hale!.id, use: 'addressed' },
      ],
      lines: [
        { fn: 'action', text: 'Jax spoke to @t9 on the road at @t8.' },
        { fn: 'speech', text: 'I heard the blight has crept past the river ford. Speak, and I will tell you what I know and what I only guess.', speaker_tok: 't9' },
        { fn: 'hook', text: '@t9 waited for the next word.' },
      ],
    });
    const rendered = renderWriterDraft(raw, { ...lit, completedEvent: packet }, packet);
    expect(rendered.prose.trim().length).toBeGreaterThan(24);
    expect(rendered.prose).toMatch(/Hale Jessop/);
    expect(rendered.prose).toMatch(/I will tell you what I know/);
    expect(spokenLinesCoverObligations(rendered.speech ?? [], packet, rendered.prose)).toBe(true);
  });

  it('still rejects an ungrounded location claim on an open talk reply', () => {
    const table = tabletopFord('p37-claim', 8);
    const line = 'Talk to Zora Underhill.';
    const packet = buildCompletedEventPacket(table, line, { typed: true });
    const raw = JSON.stringify({
      refs: [
        { tok: 't1', id: 'here', use: 'place' },
        { tok: 't3', id: 'present:zora-underhill', use: 'speaker' },
      ],
      lines: [
        { fn: 'action', text: 'Jax spoke to @t3 at the @t1.' },
        { fn: 'speech', text: 'The ledger is under the bench.', speaker_tok: 't3' },
        { fn: 'hook', text: '@t3 waited.' },
      ],
    });
    const rendered = renderWriterDraft(raw, { ...table, completedEvent: packet }, packet);
    expect(rendered.prose.trim()).toBe('');
    expect(spokenLinesCoverObligations([{ speaker: 'Zora Underhill', words: 'The ledger is under the bench.' }], packet, 'Zora Underhill said, "The ledger is under the bench."')).toBe(false);
  });
});

describe('Pass 37 — answered stays when the quote is already on the page', () => {
  it('does not rewrite answered plainly into said nothing beside live speech', () => {
    const table = tabletopFord('p37-t13', 13);
    const line = 'Talk to Baroness Mirelle.';
    const packet = buildCompletedEventPacket(table, line, { typed: true });
    const draft = 'Jax spoke to Baroness Mirelle at the river ford, and she answered plainly. Baroness Mirelle said, "You see the green in the water."';
    const stripped = stripUnauthorizedNpcSpeech(draft, line, 'Jax', line, ['Baroness Mirelle']);
    expect(stripped).toMatch(/answered plainly/);
    expect(stripped).not.toMatch(/said nothing/i);
    const issues = validateWriterDraft(stripped, draftCheck({ ...table, completedEvent: packet }, line));
    expect(issues.filter((issue) => issue.mandatory && /silent|said nothing/i.test(issue.detail))).toEqual([]);
    const page = finalizeWriterPage({ ...table, completedEvent: packet }, draft, line);
    expect(page).toMatch(/You see the green in the water/);
    expect(page).not.toMatch(/said nothing plainly/i);
  });

  it('still rewrites a bare answered with no quote to said nothing', () => {
    const out = stripUnauthorizedNpcSpeech(
      "Silas went still in Jax's grip, and then he answered. The pew creaked.",
      'I grab Silas by the collar. "Pick your head up, Thorne."',
      'Jax',
    );
    expect(out).not.toMatch(/\banswered\b/i);
    expect(out).toMatch(/said nothing/i);
    expect(out).toMatch(/pew creaked/i);
  });
});

describe('Pass 37 — roster, cast, receipts, and title state', () => {
  it('never treats contractions or pronouns as absent NPC speakers', () => {
    const hall = rpgHall('p37-roster', 8);
    const line = 'Talk to Lisle Moss.';
    const packet = buildCompletedEventPacket(hall, line, { typed: true });
    const contraction = 'I\'ve speaks but is not here. Lisle Moss said, "The east house is still standing."';
    const pronoun = 'You speaks but is not here. Lisle Moss said, "The east house is still standing."';
    expect(writerDraftProblems(contraction, draftCheck({ ...hall, completedEvent: packet }, line)).join(' ')).not.toMatch(/Absent speaker: I've/i);
    expect(writerDraftProblems(pronoun, draftCheck({ ...hall, completedEvent: packet }, line)).join(' ')).not.toMatch(/Absent speaker: You/i);
  });

  it('does not flag words from the current place as an unknown cast member', () => {
    const hall = rpgHall('p37-chapel', 65, {
      currentLocation: 'Stone Doors of the Side Chapel',
      places: [{ id: 'chapel', name: 'Stone Doors of the Side Chapel' }],
    });
    const prose = 'Jax waited by the Stone Doors. The chapel stayed quiet.';
    expect(inventedPersonName(hall, prose)).toBe('');
    expect(writerDraftProblems(prose, draftCheck(hall, 'Look around')).join(' ')).not.toMatch(/Stone Doors is not in the scene or world cast/);
  });

  it('never publishes No token or a duplicated offer receipt', () => {
    const hall = rpgHall('p37-offer', 68);
    const cue = 'Dara Hollin took your offer of help with: the mill debt';
    const line = 'Offer to help Dara Hollin';
    const packet = buildCompletedEventPacket(hall, line, { typed: true, questCues: [cue] });
    const sealed = sealSettledTurn(hall, line, { questCues: [cue] });
    const factHits = `${sealed.fact ?? ''} ${(sealed.pageSlots ?? []).join(' ')}`.match(/took your offer of help with/gi) ?? [];
    expect(factHits.length).toBeLessThanOrEqual(2);
    expect((sealed.pageSlots ?? []).filter((slot) => /took your offer of help with/i.test(slot))).toHaveLength(1);
    const leaked = 'Lisle Moss stood by chances? No token. Lisle Moss said, "The east house is still standing."';
    const talk = 'Talk to Lisle Moss.';
    const talkPacket = buildCompletedEventPacket(hall, talk, { typed: true });
    expect(finalizeWriterPage({ ...hall, completedEvent: talkPacket }, leaked, talk)).not.toMatch(/No token/);
    const doubled = `${cue}. ${cue}. Dara Hollin said, "Then we start at the mill."`;
    const page = composeSettledPage({ ...hall, completedEvent: packet }, doubled);
    expect(page.match(/took your offer of help with/gi)?.length ?? 0).toBe(1);
    expect(finalizeWriterPage({ ...hall, completedEvent: packet }, doubled, line)).not.toMatch(/took your offer of help with:[\s\S]*took your offer of help with:/i);
  });

  it('syncs LitRPG activeTitle when a title is earned and displayed', () => {
    const lit = litrpgReady('p37-title', 12, {
      sandboxAwardKeys: ['achv:first-kill', 'title:blooded'],
      character: { ...litrpgReady('p37-title', 12).character, activeTitle: undefined },
    });
    expect(lit.character.activeTitle ?? null).toBeNull();
    const synced = syncActiveTitle(lit);
    expect(synced.character.activeTitle).toBe('Blooded');
    expect(applySaveRepair(lit).state.character?.activeTitle).toBe('Blooded');
  });
});
