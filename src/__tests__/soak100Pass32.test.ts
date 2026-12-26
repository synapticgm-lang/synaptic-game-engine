/**
 * Pass 32 — invented dialogue, receipt leaks, and the last state-to-prose faults.
 * Astra's 6-rule writer prompt stays intact. Offline only — no OpenRouter calls.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createDefaultSettings, createInitialState } from '../game/defaults';
import { clampSystemHousing } from '../game/systemHousing';
import { buildCompletedEventPacket, polishStoryJoins } from '../game/completedEventPacket';
import { sealSettledTurn, composeSettledPage } from '../game/turnPrimaryEvent';
import { engineOwnedWriterPage } from '../game/talkEnvelope';
import { assembleWriterSystemPrompt } from '../game/masterPrompt';
import { finalizeWriterPage } from '../game/writerTurn';
import { parsePlayerIntent, parsePlayerSteps, sheetContextFromState } from '../game/intentParser';
import { enableAutoplayTestLab } from '../game/testLab';
import { setActiveSubscriptionTier } from '../game/subscriptionTiers';
import { applyTabletopSheet, resolveSheet } from '../game/tabletop/characterBuild';
import { DEFAULT_HOUSE_RULES } from '../game/rules/houseRules';
import type { GameState, Settings } from '../game/types';

const PLACEHOLDER = /I am here at|I am here, and I remember/i;
const CLOSERS = /stayed in the talk|stayed in sight|stayed as it was|is still here/i;
const HISTORY = /Talked\s*\/\s*asked\s*\(T\d+\)/i;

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

function settings(): Settings {
  return { ...createDefaultSettings(), apiKey: '', textProvider: 'gemini', textModel: '' } as Settings;
}

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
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
    places: [
      { id: 'ash-hall', name: 'Ash Hall', description: 'A cold hall with no forge.', kind: 'town' },
      { id: 'village-smithy', name: 'Village smithy', description: 'A working forge and anvil.', kind: 'town' },
    ],
    sceneFacts: {
      crowd: 'sparse',
      noise: 'quiet',
      present: ['Lisle Moss', 'Sefa Coyne', 'Faye Hart', 'Kellan Hart'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [
      { npcId: 'lisle-moss', npcName: 'Lisle Moss', disposition: 'neutral', facts: ['The forge is at the Village smithy.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'sefa-coyne', npcName: 'Sefa Coyne', disposition: 'neutral', facts: ['Iron costs 4 coin. Coal costs 2 coin.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'faye-hart', npcName: 'Faye Hart', disposition: 'neutral', facts: ['Faye promised to watch the river road.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'kellan-hart', npcName: 'Kellan Hart', disposition: 'neutral', facts: ['Talked / asked (T2)'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
    ],
    inventory: [{ id: 'axe', name: 'Hand Axe', quantity: 1, rarity: 'Common' }],
    ...over,
  } as GameState;
}

function tabletopReady(seed: string, turn: number, over: Partial<GameState> = {}): GameState {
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
    gold: 0,
    character: { ...applied.character, name: 'Jax', level: 1, hp: 10, maxHp: 10 },
    currentLocation: 'Greyhollow Inn',
    sceneFacts: {
      crowd: 'sparse',
      noise: 'quiet',
      present: ['Baroness Mirelle', 'Hale Jessop', 'Heleda Thatch', 'Faye Hart'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [
      { npcId: 'baroness-mirelle', npcName: 'Baroness Mirelle', disposition: 'neutral', facts: ['Manner: addressed'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'hale-jessop', npcName: 'Hale Jessop', disposition: 'neutral', facts: ['Hale watches the ford at dusk.'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'heleda-thatch', npcName: 'Heleda Thatch', disposition: 'neutral', facts: ['Talked / asked (T63)'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'faye-hart', npcName: 'Faye Hart', disposition: 'neutral', facts: ['Faye promised to watch the river road.'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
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
    currentLocation: 'Floor 1 Antechamber',
    turn,
    gold: 0,
    character: {
      ...base.character,
      name: 'Jax',
      level: 2,
      xp: 46,
      xpToNext: 187,
      hp: 18,
      maxHp: 31,
      mp: 12,
      maxMp: 12,
    },
    systemHousing: clampSystemHousing({
      housing: 'private_window',
      parts: { level: true, experience: true, health: true, power_pool: true, skills: true } as never,
    }),
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: [], props: [], lastBeat: '', updatedTurn: turn },
    ...over,
  } as GameState;
}

describe('Pass 32 Suite A — six-rule prompt stays intact', () => {
  beforeAll(() => {
    installNodeShims();
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
  });

  it('live prompt is still the six rules and stays within 450–650 words', () => {
    const prompt = assembleWriterSystemPrompt(rpgHall('p32-prompt', 1), settings());
    expect(wordCount(prompt)).toBeGreaterThanOrEqual(450);
    expect(wordCount(prompt)).toBeLessThanOrEqual(650);
    expect(prompt).toMatch(/six rules|Rule 1|1\./i);
  });
});

describe('Pass 32 Suite B — no invented dialogue or canned closers', () => {
  it('settlement and owned pages never invent placeholder speech or robotic closers', () => {
    const hall = rpgHall('p32-owned', 3);
    const talk = sealSettledTurn(hall, 'Talk to Kellan Hart.');
    const ask = sealSettledTurn(hall, 'Ask Kellan Hart whether the mill wheel still turns.');
    const look = sealSettledTurn(tabletopReady('p32-look', 99), 'I look back over the road: who I met, what I promised, and how Baroness Mirelle regards me now.');
    const ownedTalk = engineOwnedWriterPage(hall, buildCompletedEventPacket(hall, 'Talk to Kellan Hart.', { typed: true }));
    const ownedAsk = engineOwnedWriterPage(hall, buildCompletedEventPacket(hall, 'Ask Kellan Hart whether the mill wheel still turns.', { typed: true }));
    const ownedWait = engineOwnedWriterPage(hall, buildCompletedEventPacket(hall, 'I nod once.', { typed: true }));
    for (const text of [talk.fact ?? '', ask.fact ?? '', look.fact ?? '', ownedTalk, ownedAsk, ownedWait]) {
      expect(text).not.toMatch(PLACEHOLDER);
      expect(text).not.toMatch(CLOSERS);
      expect(text).not.toMatch(HISTORY);
    }
    expect(talk.speech?.answers ?? []).toEqual([]);
    expect(ask.speech?.answers ?? []).toEqual([]);
  });

  it('normal talk, ask, and bargain drafts with real writer dialogue stay untouched', () => {
    const hall = rpgHall('p32-pass', 29);
    const talk = 'Talk to Faye Hart.';
    const talkDraft = 'Faye Hart looked up from the bench. "The river road stays watched," Faye Hart said.';
    const talkPage = finalizeWriterPage(
      { ...hall, completedEvent: buildCompletedEventPacket(hall, talk, { typed: true }) },
      talkDraft,
      talk,
    );
    expect(talkPage).toMatch(/river road stays watched/);
    expect(talkPage).not.toMatch(PLACEHOLDER);
    expect(talkPage.startsWith('Faye Hart looked up')).toBe(true);

    const ask = 'Ask Lisle Moss where the Embercourt smithy is.';
    const askDraft = 'Lisle Moss set down the hammer. "The smithy is past the well, through the east gate," Lisle Moss said.';
    const askPage = finalizeWriterPage(
      { ...hall, completedEvent: buildCompletedEventPacket(hall, ask, { typed: true }) },
      askDraft,
      ask,
    );
    expect(askPage).toMatch(/east gate/);
    expect(askPage).not.toMatch(PLACEHOLDER);
    expect(askPage).not.toMatch(/^Lisle Moss said,/);

    const table = tabletopReady('p32-bargain', 29);
    const bargain = 'Persuade Heleda Thatch to lower the price.';
    const bargainDraft = 'Heleda Thatch tapped the ledger. "I can spare two coin if you carry the parcel to the ford," Heleda Thatch said.';
    const bargainPage = finalizeWriterPage(
      { ...table, completedEvent: buildCompletedEventPacket(table, bargain, { typed: true }) },
      bargainDraft,
      bargain,
    );
    expect(bargainPage).toMatch(/spare two coin/);
    expect(bargainPage).not.toMatch(PLACEHOLDER);
    expect(bargainPage).not.toMatch(HISTORY);
    expect(bargainPage.startsWith('Heleda Thatch tapped')).toBe(true);
  });
});

describe('Pass 32 Suite C — history labels, insight receipts, and silence beside speech', () => {
  it('internal Talked / asked labels never enter bargain prose', () => {
    const table = tabletopReady('p32-history', 64);
    const line = 'Offer Heleda Thatch a trade.';
    const sealed = sealSettledTurn(table, line);
    const page = finalizeWriterPage(
      { ...table, completedEvent: buildCompletedEventPacket(table, line, { typed: true }) },
      'Heleda Thatch said, "I will consider it, if the parcel reaches the ford."',
      line,
    );
    expect(sealed.fact ?? '').not.toMatch(HISTORY);
    expect((sealed.speech?.answers ?? []).map((row) => row.fact).join(' ')).not.toMatch(HISTORY);
    expect(page).not.toMatch(HISTORY);
    expect(page).toMatch(/parcel reaches the ford/);
  });

  it('a writer insight page is not prepended with a bare read receipt', () => {
    const table = tabletopReady('p32-read', 3, {
      lastCheckResult: { label: 'Insight', d20s: [15], kept: 15, advState: 'normal', mods: [], total: 15, dc: 12, outcome: 'success' },
    });
    const read = 'Read Baroness Mirelle';
    const draft = 'Jax studied Baroness Mirelle. She kept her shoulders square and watched the door.';
    const packet = buildCompletedEventPacket(table, read, { typed: true });
    const composed = composeSettledPage({ ...table, completedEvent: packet }, draft);
    const page = finalizeWriterPage({ ...table, completedEvent: packet }, draft, read);
    for (const text of [composed, page]) {
      expect(text).toMatch(/shoulders square|watched the door/);
      expect(text).not.toMatch(/^Jax read Baroness Mirelle\./);
    }
  });

  it('gave nothing away drops when that person speaks on the same page', () => {
    const hall = rpgHall('p32-silence', 99);
    const page = finalizeWriterPage(
      { ...hall, completedEvent: buildCompletedEventPacket(hall, 'Talk to Faye Hart.', { typed: true }) },
      'Faye Hart gave nothing away. Faye Hart gave nothing away. Faye Hart said, "The river road stays watched."',
      'Talk to Faye Hart.',
    );
    expect(page).toMatch(/river road stays watched/);
    expect(page).not.toMatch(/gave nothing away/);
  });
});

describe('Pass 32 Suite D — push deeper, loot grammar, System meta, and look-back', () => {
  it('LitRPG push deeper with no hostile stays exploration', () => {
    const floor = litrpgReady('p32-push', 15);
    expect(parsePlayerIntent('I push deeper.', floor).kind).not.toBe('attack');
    expect(parsePlayerSteps('I push deeper.', sheetContextFromState(floor)).steps.some((step) => step.action === 'attack')).toBe(false);
    const sealed = sealSettledTurn(floor, 'I push deeper.');
    expect(sealed.kind).not.toBe('attack');
    expect(sealed.fact ?? '').not.toMatch(/No hostile is here|attack does not land/i);
    const page = finalizeWriterPage(
      { ...floor, completedEvent: buildCompletedEventPacket(floor, 'I push deeper.', { typed: true }) },
      'Jax pushed deeper into the antechamber. The stair stayed dark.',
      'I push deeper.',
    );
    expect(page).not.toMatch(/No hostile is here|attack does not land/i);
  });

  it('loot prose does not produce lay in leather armor', () => {
    const hall = rpgHall('p32-loot', 23);
    expect(polishStoryJoins(hall, 'On the body lay leather armor and a light crossbow.')).toMatch(/On the body lay leather armor/);
    expect(polishStoryJoins(hall, 'On the body lay leather armor and a light crossbow.')).not.toMatch(/lay in leather armor/);
    expect(polishStoryJoins(hall, 'On the body lay in leather armor and a light crossbow.')).not.toMatch(/lay in leather armor/);
  });

  it('System kill and bounty meta lines stay off the sealed page', () => {
    const hall = litrpgReady('p32-meta', 44);
    expect(polishStoryJoins(hall, 'Jax won the fight. The System tallied the kill and paid out eight experience.')).not.toMatch(/tallied the kill|paid out eight experience/i);
    expect(polishStoryJoins(hall, 'The stair stayed dark. System bounty, Outsiders rejected.')).not.toMatch(/System bounty|Outsiders rejected/i);
  });

  it('a look-back keeps the writer reply and never invents a memory placeholder', () => {
    const table = tabletopReady('p32-lookback', 99);
    const look = 'I look back over the road: who I met, what I promised, and how Baroness Mirelle regards me now.';
    const sealed = sealSettledTurn(table, look);
    const page = finalizeWriterPage(
      { ...table, completedEvent: buildCompletedEventPacket(table, look, { typed: true }) },
      `${sealed.fact ?? ''} Baroness Mirelle said, "You kept the ford watch, and I have not forgotten."`,
      look,
    );
    expect(sealed.fact ?? '').not.toMatch(PLACEHOLDER);
    expect(page).toMatch(/You kept the ford watch/);
    expect(page).not.toMatch(PLACEHOLDER);

    const hall = rpgHall('p32-story-look', 94);
    const storyLook = 'I check what smithing skill I have gained, what I have forged, and how Lisle Moss regards me now.';
    const storySeal = sealSettledTurn(hall, storyLook);
    const storyPage = finalizeWriterPage(
      { ...hall, completedEvent: buildCompletedEventPacket(hall, storyLook, { typed: true }) },
      `${storySeal.fact ?? ''} Lisle Moss said, "The nails held, and the hall still needs a smith."`,
      storyLook,
    );
    expect(storySeal.fact ?? '').not.toMatch(PLACEHOLDER);
    expect(storyPage).toMatch(/nails held/);
    expect(storyPage).not.toMatch(PLACEHOLDER);
  });
});
