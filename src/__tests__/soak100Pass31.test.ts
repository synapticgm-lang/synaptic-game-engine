/**
 * Pass 31 — meta closers, talk/trade/encounter stubs, travel stutter, and remaining state-to-prose faults.
 * Astra's 6-rule writer prompt stays intact. Offline only — no OpenRouter calls.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createDefaultSettings, createInitialState } from '../game/defaults';
import { clampSystemHousing } from '../game/systemHousing';
import { buildCompletedEventPacket, polishStoryJoins } from '../game/completedEventPacket';
import { sealSettledTurn, composeSettledPage } from '../game/turnPrimaryEvent';
import { engineOwnedWriterPage, spokenLinesCoverObligations } from '../game/talkEnvelope';
import { assembleWriterSystemPrompt } from '../game/masterPrompt';
import { finalizeWriterPage, writerDraftProblems } from '../game/writerTurn';
import { parsePlayerIntent, parsePlayerSteps, sheetContextFromState } from '../game/intentParser';
import { enableAutoplayTestLab } from '../game/testLab';
import { setActiveSubscriptionTier } from '../game/subscriptionTiers';
import { applyTabletopSheet, resolveSheet } from '../game/tabletop/characterBuild';
import { DEFAULT_HOUSE_RULES } from '../game/rules/houseRules';
import { UNDERWAY_HERE } from '../game/locationName';
import type { GameState, Settings } from '../game/types';

const META = /The moment stayed with what was settled|The turn stayed with the settled facts|spoke with Jax/i;
const STUB = /answered Jax|heard the offer|Jax waited\.\s*The turn stayed/i;
const ROAD_DEST = /toward the road\b|headed for the road\b|road toward the road|walked away from the road toward the road/i;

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
      { npcId: 'kellan-hart', npcName: 'Kellan Hart', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Ash Hall', met: true },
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
      present: ['Baroness Mirelle', 'Hale Jessop', 'Faye Hart', 'Bandit'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [
      { npcId: 'baroness-mirelle', npcName: 'Baroness Mirelle', disposition: 'neutral', facts: ['Manner: addressed', 'addressed'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'hale-jessop', npcName: 'Hale Jessop', disposition: 'neutral', facts: ['Hale watches the ford at dusk.'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'faye-hart', npcName: 'Faye Hart', disposition: 'neutral', facts: ['Faye promised to watch the river road.'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'bandit', npcName: 'Bandit', disposition: 'hostile', facts: [], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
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
      attributes: { STR: 14, DEX: 12, CON: 13, INT: 10, WIS: 11, CHA: 10 },
    },
    systemHousing: clampSystemHousing({
      housing: 'private_window',
      parts: { level: true, experience: true, health: true, power_pool: true, skills: true } as never,
    }),
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    ...over,
  } as GameState;
}

function draftCheck(state: GameState, playerInput: string, engineFact = '') {
  return {
    state,
    playerInput,
    intent: parsePlayerIntent(playerInput, state),
    engineFact: engineFact || state.completedEvent?.engineResult || playerInput,
    previousGm: '',
  };
}

describe('Pass 31 Suite A — six-rule prompt stays intact', () => {
  beforeAll(() => {
    installNodeShims();
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
  });

  it('live prompt is still the six rules and stays within 450–650 words', () => {
    const prompt = assembleWriterSystemPrompt(rpgHall('p31-prompt', 1), settings());
    expect(wordCount(prompt)).toBeGreaterThanOrEqual(450);
    expect(wordCount(prompt)).toBeLessThanOrEqual(650);
    expect(prompt).toMatch(/six rules|Rule 1|1\./i);
  });
});

describe('Pass 31 Suite B — meta closers and talk/trade/encounter stubs', () => {
  it('engine-owned pages never emit settled-fact closers or spoke-with stubs', () => {
    const hall = rpgHall('p31-owned', 3);
    const talk = engineOwnedWriterPage(hall, buildCompletedEventPacket(hall, 'Ask Lisle Moss where the Embercourt smithy is.', { typed: true }));
    const empty = engineOwnedWriterPage(hall, buildCompletedEventPacket(hall, 'Talk to Kellan Hart.', { typed: true }));
    const wait = engineOwnedWriterPage(hall, buildCompletedEventPacket(hall, 'I nod once.', { typed: true }));
    for (const page of [talk, empty]) {
      expect(page).not.toMatch(META);
      expect(page).not.toMatch(/answered Jax/i);
      expect(page).toMatch(/[.!?]"?$/);
    }
    expect(wait).not.toMatch(META);
    expect(wait).not.toMatch(/answered Jax|waited on|held still|undefined/i);
    if (wait) expect(wait).toMatch(/[.!?]"?$/);
    expect(talk).toMatch(/Lisle Moss/);
    expect(empty).toMatch(/Kellan Hart/);
    expect(empty).not.toMatch(/I am here at|I am here, and I remember|stayed in the talk|stayed in sight|stayed as it was|is still here/i);
  });

  it('valid talk and insight prose survives finalize without a speech-only fallback', () => {
    const hall = rpgHall('p31-talk', 54);
    const ask = 'Ask Lisle Moss where the Embercourt smithy is.';
    const askDraft = 'Lisle Moss looked up from the bench. "The forge is at the Village smithy," Lisle Moss said.';
    const askPage = finalizeWriterPage(
      { ...hall, completedEvent: buildCompletedEventPacket(hall, ask, { typed: true }) },
      askDraft,
      ask,
    );
    expect(askPage).toMatch(/Village smithy/);
    expect(askPage).not.toMatch(META);
    expect(askPage).not.toMatch(STUB);

    const table = tabletopReady('p31-insight', 14, {
      lastCheckResult: { label: 'Insight', d20s: [15], kept: 15, advState: 'normal', mods: [], total: 15, dc: 12, outcome: 'success' },
    });
    const read = 'Read Baroness Mirelle';
    const insightDraft = 'Jax studied Baroness Mirelle. She kept her shoulders square and watched the door.';
    const packet = buildCompletedEventPacket(table, read, { typed: true });
    expect(writerDraftProblems(insightDraft, draftCheck({ ...table, completedEvent: packet }, read, 'Insight success')).join(' ')).not.toMatch(/Read lock/i);
    const insightPage = finalizeWriterPage({ ...table, completedEvent: packet }, insightDraft, read);
    expect(insightPage).toMatch(/shoulders square|watched the door/);
    expect(insightPage).not.toMatch(META);
    expect(insightPage).not.toMatch(/spoke with Jax|answered Jax/i);
  });

  it('quoted talk already on the page covers a settled reply without typed speech lines', () => {
    const hall = rpgHall('p31-quote-cover', 3);
    const line = 'Talk to Kellan Hart.';
    const packet = buildCompletedEventPacket(hall, line, { typed: true });
    const draft = 'Kellan Hart looked up from the bench. "I have nothing established to add," Kellan Hart said. "I do not know."';
    expect(spokenLinesCoverObligations([], packet, draft)).toBe(true);
    expect(spokenLinesCoverObligations([], packet, 'Lisle Moss said, "I do not know."')).toBe(false);
    expect(packet.settledTurn?.speech?.answers?.length).toBeGreaterThan(0);
    const page = finalizeWriterPage({ ...hall, completedEvent: packet }, draft, line);
    expect(page).toMatch(/do not know|nothing established/i);
    expect(page).not.toMatch(META);
    expect(page).not.toMatch(STUB);
  });

  it('a completed trade narrates the trade and never heard the offer', () => {
    const before = rpgHall('p31-trade', 64, { gold: 12 });
    const after = {
      ...before,
      gold: 8,
      inventory: [
        ...(before.inventory ?? []),
        { id: 'iron', name: 'iron', quantity: 1, rarity: 'Common' },
      ],
    } as GameState;
    const line = 'I offer Lisle Moss a trade for the iron.';
    const sealed = sealSettledTurn(after, line, {
      priorState: before,
      engineResult: 'Trade succeeded with Lisle Moss.',
    });
    expect(sealed.fact ?? '').toMatch(/trade|traded|bought|iron/i);
    expect(sealed.fact ?? '').not.toMatch(/heard the offer/i);
    const page = finalizeWriterPage(
      { ...after, completedEvent: buildCompletedEventPacket(after, line, { typed: true, priorState: before, engineResult: 'Trade succeeded with Lisle Moss.' }) },
      'Lisle Moss set the iron on the bench and took the coin.',
      line,
    );
    expect(page).toMatch(/iron|trade|traded|coin/i);
    expect(page).not.toMatch(/heard the offer/i);
    expect(page).not.toMatch(META);
  });

  it('a wait with hostiles keeps Bryn Gable and the thugs on the page', () => {
    const wait = litrpgReady('p31-wait', 82, {
      currentLocation: 'the back streets',
      activeEncounter: { name: 'Street Thug', hp: 8, maxHp: 8 },
      sceneFacts: {
        crowd: 'sparse',
        noise: 'loud',
        present: ['Bryn Gable', 'Street Thug', 'Alley Thug'],
        props: [],
        lastBeat: '',
        updatedTurn: 82,
      },
      npcMemories: [
        { npcId: 'bryn', npcName: 'Bryn Gable', disposition: 'neutral', facts: ['Bryn watches the lane.'], lastSeenTurn: 82, location: 'the back streets', met: true },
        { npcId: 'thug-a', npcName: 'Street Thug', disposition: 'hostile', facts: [], lastSeenTurn: 82, location: 'the back streets', met: true },
        { npcId: 'thug-b', npcName: 'Alley Thug', disposition: 'hostile', facts: [], lastSeenTurn: 82, location: 'the back streets', met: true },
      ],
    });
    const sealed = sealSettledTurn(wait, 'I wait.');
    const owned = engineOwnedWriterPage(wait, buildCompletedEventPacket(wait, 'I wait.', { typed: true }));
    const kept = finalizeWriterPage(
      { ...wait, completedEvent: buildCompletedEventPacket(wait, 'I wait.', { typed: true }) },
      'Bryn Gable watched the two thugs. The lane stayed tense.',
      'I wait.',
    );
    for (const text of [sealed.fact ?? '', owned, kept]) {
      expect(text).not.toMatch(META);
      expect(text).not.toMatch(/^Jax waited\./i);
    }
    expect(owned).toMatch(/Bryn Gable|Street Thug|Alley Thug|thug/i);
    expect(kept).toMatch(/Bryn Gable/);
    expect(kept).toMatch(/thug/i);
  });
});

describe('Pass 31 Suite C — departure stutter and road destinations', () => {
  it('travel pages do not stutter set-out boilerplate or name the road as the destination', () => {
    const road = litrpgReady('p31-road', 61, {
      currentLocation: UNDERWAY_HERE,
      journey: {
        from: 'Spire Gate Plaza',
        to: 'Floor 1 Antechamber',
        origin: 'Spire Gate Plaza',
        ground: 'road',
        terrain: 'road',
        legsDone: 1,
        legsTotal: 2,
        hoursPerLeg: 1,
        startedTurn: 50,
      },
    });
    const line = 'I walk on toward Floor 1 Antechamber.';
    const packet = buildCompletedEventPacket(road, line, { typed: true });
    const composed = composeSettledPage({ ...road, completedEvent: packet }, 'Jax set out. The road bent ahead.');
    const page = finalizeWriterPage(
      { ...road, completedEvent: packet },
      'Jax set out. The road toward the road bent ahead.',
      line,
    );
    const polished = polishStoryJoins(road, 'The road toward the road bent ahead. Jax walked away from the road toward the road. Jax headed for the road.');
    for (const text of [composed, page, polished]) {
      expect(text).not.toMatch(ROAD_DEST);
      expect(text).not.toMatch(/Jax set out toward Floor 1 Antechamber\. Floor 1 Antechamber is still ahead\. Jax set out\./);
      expect((text.match(/\bJax set out\b/gi) ?? []).length).toBeLessThanOrEqual(1);
    }
    expect(composed).toMatch(/Floor 1 Antechamber/);
    expect(page).toMatch(/Floor 1 Antechamber/);
  });
});

describe('Pass 31 Suite D — look-back, spoken read, loot, and assembly', () => {
  it('a look-back with any present named NPC lets that NPC answer', () => {
    const table = tabletopReady('p31-look', 99);
    const look = 'I look back over the road: who I met, what I promised, and how Baroness Mirelle regards me now.';
    const sealed = sealSettledTurn(table, look);
    const page = finalizeWriterPage(
      { ...table, completedEvent: buildCompletedEventPacket(table, look, { typed: true }) },
      `${sealed.fact ?? ''} Baroness Mirelle said, "I regard Jax as neutral."`,
      look,
    );
    expect(sealed.fact ?? '').not.toMatch(/I am here, and I remember/);
    expect(page).toMatch(/Baroness Mirelle/);
    expect(page).toMatch(/regard/);
    expect(page).not.toMatch(/I am here, and I remember/);

    const withName = 'I look back over events with Baroness Mirelle.';
    const withSeal = sealSettledTurn(table, withName);
    const withPage = finalizeWriterPage(
      { ...table, completedEvent: buildCompletedEventPacket(table, withName, { typed: true }) },
      `${withSeal.fact ?? ''} Baroness Mirelle said, "I do not know."`,
      withName,
    );
    expect(withPage).toMatch(/do not know|no established/i);
    expect(withPage).toMatch(/Baroness Mirelle/);
    expect(withPage).not.toMatch(/I am here, and I remember/);
  });

  it('an insight observation is never wrapped as spoken dialogue', () => {
    const read = litrpgReady('p31-spoken-read', 99, {
      currentLocation: 'Spire Gate Plaza',
      lastCheckResult: { label: 'Insight', d20s: [4], kept: 4, advState: 'normal', mods: [], total: 4, dc: 12, outcome: 'failure' },
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Hale Oakley'], props: [], lastBeat: '', updatedTurn: 99 },
      npcMemories: [{ npcId: 'hale', npcName: 'Hale Oakley', disposition: 'neutral', facts: ['Hale watches the plaza gate.'], lastSeenTurn: 99, location: 'Spire Gate Plaza', met: true }],
    });
    const page = finalizeWriterPage(
      { ...read, completedEvent: buildCompletedEventPacket(read, 'Read Hale Oakley', { typed: true }) },
      'Hale Oakley said, "Hale Oakley gave nothing away." The plaza stayed quiet.',
      'Read Hale Oakley',
    );
    expect(page).toMatch(/gave nothing away|could not read|Hale Oakley/i);
    expect(page).not.toMatch(/said,\s*["“][^"”]*gave nothing away/i);
  });

  it('granted body loot is named on the settled page', () => {
    const before = tabletopReady('p31-loot', 23, {
      inventory: [{ id: 'axe', name: 'Hand Axe', quantity: 1, rarity: 'Common' }],
      sceneFacts: {
        crowd: 'sparse',
        noise: 'quiet',
        present: [],
        props: [],
        lastBeat: '',
        updatedTurn: 23,
        lastKill: { name: 'Bandit', outcome: 'victory', turn: 22, remains: true },
      },
    });
    const after = {
      ...before,
      gold: 4,
      inventory: [
        { id: 'axe', name: 'Hand Axe', quantity: 1, rarity: 'Common' },
        { id: 'armor', name: 'leather armor', quantity: 1, rarity: 'Common' },
        { id: 'bow', name: 'light crossbow', quantity: 1, rarity: 'Common' },
      ],
    } as GameState;
    const line = 'I loot the body of the Bandit.';
    const sealed = sealSettledTurn(after, line, { priorState: before });
    const page = finalizeWriterPage(
      { ...after, completedEvent: buildCompletedEventPacket(after, line, { typed: true, priorState: before }) },
      'Jax took it off the body.',
      line,
    );
    expect(sealed.fact ?? '').toMatch(/leather armor|light crossbow/i);
    expect(page).toMatch(/leather armor/i);
    expect(page).toMatch(/light crossbow/i);
  });

  it('silence lines drop when the addressed NPC already spoke, and push deeper stays exploration', () => {
    const hall = rpgHall('p31-silence', 8);
    const talk = finalizeWriterPage(
      { ...hall, completedEvent: buildCompletedEventPacket(hall, 'Talk to Faye Hart.', { typed: true }) },
      'Faye Hart said, "I promised to watch the river road."',
      'Talk to Faye Hart.',
    );
    expect(talk).toMatch(/river road/);

    const push = litrpgReady('p31-push', 15, {
      activeEncounter: { name: 'Floor Rat', hp: 6, maxHp: 6 },
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Floor Rat'], props: [], lastBeat: '', updatedTurn: 15 },
    });
    expect(parsePlayerIntent('I push deeper.', push).kind).not.toBe('attack');
    expect(parsePlayerIntent('I push deeper.', push).kind).not.toBe('talk');
    expect(parsePlayerSteps('I push deeper.', sheetContextFromState(push)).steps.some((step) => step.action === 'attack')).toBe(false);
    const sealed = sealSettledTurn(push, 'I push deeper.');
    expect(sealed.kind).not.toBe('attack');
    expect(sealed.fact ?? '').not.toMatch(/attack|swing|hit/i);
  });

  it('System meta lines stay off the sealed page', () => {
    const hall = rpgHall('p31-meta', 24);
    const packet = buildCompletedEventPacket(hall, 'I wait.', { typed: true });
    const state = { ...hall, completedEvent: packet };
    expect(finalizeWriterPage(state, 'Jax walked on. System: path confirmed.', 'I wait.')).not.toMatch(/path confirmed/i);
    expect(finalizeWriterPage(state, 'The System recorded the arrival at the plaza.', 'I wait.')).not.toMatch(/System recorded the arrival/i);
    expect(finalizeWriterPage(state, "The system's voice was flat as the panel closed.", 'I wait.')).not.toMatch(/system's voice was flat/i);
  });
});
