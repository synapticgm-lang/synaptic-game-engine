/**
 * Pass 34 — one action plan, one settled event, one publication gate.
 * Full original failing inputs, including "fight" in LitRPG T15 and T82.
 * Offline only — no OpenRouter calls.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings, createInitialState } from '../game/defaults';
import { clampSystemHousing } from '../game/systemHousing';
import { buildCompletedEventPacket } from '../game/completedEventPacket';
import { sealSettledTurn } from '../game/turnPrimaryEvent';
import { engineOwnedWriterPage } from '../game/talkEnvelope';
import { finalizeWriterPage, runWriterTurnWithFightRetry, validateWriterDraft } from '../game/writerTurn';
import { parsePlayerIntent, parsePlayerSteps, sheetContextFromState } from '../game/intentParser';
import { resolveTurnHeadless } from '../game/resolveTurn';
import { quoteCommerceBasket } from '../game/commerceBasket';
import { livingHostileRoster } from '../game/hostileRoster';
import { resolveClaimedWork } from '../game/claimedWork';
import { setPublicationTraceSink, type PublicationTraceEvent } from '../game/publicationTrace';
import { enableAutoplayTestLab } from '../game/testLab';
import { setActiveSubscriptionTier } from '../game/subscriptionTiers';
import { applyTabletopSheet, resolveSheet } from '../game/tabletop/characterBuild';
import { DEFAULT_HOUSE_RULES } from '../game/rules/houseRules';
import type { GameState, Settings } from '../game/types';

vi.mock('../game/aiService', async (orig) => (await import('./replayBank/writerQueue')).mockAiService(await orig()));

const LIT_T15 = 'I push deeper, hunting for the next monster or Floor Warden to fight for XP.';
const LIT_T82 = 'I call out, "come out and fight me."';
const LIT_T99 = 'I look back over the climb so far: what I fought, what I spent, and how Hale Jessop regards me now.';
const TABLE_T99 = 'I look back over the road: who I met, what I promised, and how Edda Marl regards me now.';
const STORY_T84 = 'Ask Kellan Hart to inspect the finished forge work.';
const STORY_T44 = 'Ask Kellan Hart how my smithing is progressing and what I still need.';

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
      present: ['Lisle Moss', 'Sefa Coyne', 'Kellan Hart', 'Rhea Fenwick', 'Col Elder'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [
      { npcId: 'lisle-moss', npcName: 'Lisle Moss', disposition: 'neutral', facts: ['Lisle lives in the east house by the smithy.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'sefa-coyne', npcName: 'Sefa Coyne', disposition: 'neutral', facts: ['Iron costs 4 coin. Coal costs 2 coin.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'kellan-hart', npcName: 'Kellan Hart', disposition: 'neutral', facts: ['Kellan can take a delivery to the mill.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'rhea-fenwick', npcName: 'Rhea Fenwick', disposition: 'neutral', facts: ['Rhea sells iron and coal.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'col-elder', npcName: 'Col Elder', disposition: 'neutral', facts: ['Col keeps the hall stores.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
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
      present: ['Hale Jessop', 'Edda Marl', 'Bandit'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [
      { npcId: 'hale-jessop', npcName: 'Hale Jessop', disposition: 'neutral', facts: ['Hale watches the ford at dusk.'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'edda-marl', npcName: 'Edda Marl', disposition: 'neutral', facts: ['Edda lives in the mill house.'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'bandit', npcName: 'Bandit', disposition: 'neutral', facts: ['Bandit wants news of the road.'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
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
    activeEncounter: null,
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

describe('Pass 34 settlement — conversation, hostility, and look-backs', () => {
  it('ordinary talk with Kellan Hart and Col Elder settles a grounded response', () => {
    const hall = rpgHall('p34-talk', 2);
    for (const [line, who] of [['Talk to Kellan Hart.', 'Kellan Hart'], ['Talk to Col Elder.', 'Col Elder']] as const) {
      const sealed = sealSettledTurn(hall, line);
      expect(sealed.speech?.addressee).toBe(who);
      expect(sealed.speech?.answers?.length).toBeGreaterThan(0);
      expect(sealed.speech?.answers?.[0]?.respondent).toBe(who);
      expect(sealed.speech?.obligations?.length).toBeGreaterThan(0);
    }
  });

  it('subject questions resolve the asked subject', () => {
    const hall = rpgHall('p34-ask', 3);
    const table = tabletopReady('p34-edda', 3);
    const kellan = sealSettledTurn(hall, 'Ask Kellan Hart about the delivery.');
    const lisle = sealSettledTurn(hall, 'Ask Lisle Moss about the house.');
    const edda = sealSettledTurn(table, 'Ask Edda Marl about the house.');
    expect(kellan.speech?.answers?.[0]?.fact ?? '').toMatch(/delivery|mill/i);
    expect(lisle.speech?.answers?.[0]?.fact ?? '').toMatch(/house|smithy/i);
    expect(edda.speech?.answers?.[0]?.fact ?? '').toMatch(/house|mill/i);
  });

  it('harder forge work request and Lisle blade offer settle without inventing completion', () => {
    const hall = rpgHall('p34-offer', 8);
    const harder = sealSettledTurn(hall, 'Ask Kellan Hart for harder forge work.');
    const offer = sealSettledTurn(hall, 'I offer to repair Lisle Moss\'s blade.');
    expect(harder.speech?.answers?.length).toBeGreaterThan(0);
    expect(offer.kind).toBe('offer');
    expect(offer.speech?.answers?.length).toBeGreaterThan(0);
    expect(offer.fact ?? '').not.toMatch(/The trade is done/);
  });

  it('bargaining success and failure keep the resolved check', () => {
    const hall = rpgHall('p34-bargain', 9);
    const fail = sealSettledTurn(
      { ...hall, lastCheckResult: { label: 'Persuasion', d20s: [3], kept: 3, advState: 'normal', mods: [], total: 3, dc: 12, outcome: 'failure' } },
      'I offer to repair Lisle Moss\'s blade.',
    );
    const ok = sealSettledTurn(
      { ...hall, lastCheckResult: { label: 'Persuasion', d20s: [18], kept: 18, advState: 'normal', mods: [], total: 18, dc: 12, outcome: 'success' } },
      'I offer to repair Lisle Moss\'s blade.',
    );
    expect(fail.speech?.answers?.[0]?.kind).toBe('declines');
    expect(ok.speech?.answers?.[0]?.kind).not.toBe('declines');
  });

  it('an NPC named Bandit is not automatically hostile, and a hostile respondent can still be settled', () => {
    const table = tabletopReady('p34-bandit', 24);
    expect(livingHostileRoster(table).some((name) => /bandit/i.test(name))).toBe(false);
    const talk = sealSettledTurn(table, 'Talk to the Bandit about the road.');
    expect(talk.kind).not.toBe('attack');
    expect(talk.speech?.addressee).toBe('Bandit');
    expect(talk.speech?.answers?.[0]?.kind).not.toBe('refuses');
    const hostile = tabletopReady('p34-hostile', 24, {
      npcMemories: [
        { npcId: 'bandit', npcName: 'Bandit', disposition: 'hostile', facts: [], lastSeenTurn: 24, location: 'Greyhollow Inn', met: true },
        { npcId: 'edda-marl', npcName: 'Edda Marl', disposition: 'neutral', facts: ['Edda lives in the mill house.'], lastSeenTurn: 24, location: 'Greyhollow Inn', met: true },
      ],
    });
    expect(livingHostileRoster(hostile).some((name) => /bandit/i.test(name))).toBe(true);
    const asked = sealSettledTurn(hostile, 'Ask Bandit where the road goes.');
    expect(asked.speech?.answers?.length).toBeGreaterThan(0);
    expect(asked.speech?.answers?.[0]?.kind).not.toBe('no_living_respondent');
  });

  it('a dead or missing respondent does not speak, and bystanders cannot satisfy another obligation', () => {
    const table = tabletopReady('p34-dead', 24, {
      defeatedFoes: ['Bandit'],
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Bandit', 'Edda Marl'], props: [], lastBeat: '', updatedTurn: 24 },
    });
    const dead = sealSettledTurn(table, 'Talk to the Bandit about the road.');
    expect(dead.speech?.answers?.some((row) => row.kind === 'no_living_respondent' || row.respondent !== 'Bandit')).toBe(true);
    expect(dead.speech?.answers?.some((row) => row.respondent === 'Bandit' && row.kind !== 'no_living_respondent')).toBe(false);
    const hall = rpgHall('p34-multi', 4);
    const asked = sealSettledTurn(hall, 'Ask Kellan Hart about the delivery.');
    expect(asked.speech?.answers?.every((row) => row.respondent === 'Kellan Hart')).toBe(true);
    expect(asked.speech?.answers?.some((row) => row.respondent === 'Lisle Moss')).toBe(false);
  });

  it('LitRPG T99 Hale and Tabletop T99 Edda keep the record and the addressed response', () => {
    const floor = litrpgReady('p34-lit99', 99);
    const table = tabletopReady('p34-tab99', 99);
    const hale = sealSettledTurn(floor, LIT_T99);
    const edda = sealSettledTurn(table, TABLE_T99);
    expect(hale.kind).toBe('status-read');
    expect(hale.speech?.addressee).toBe('Hale Jessop');
    expect(hale.speech?.answers?.length).toBeGreaterThan(0);
    expect(hale.fact ?? '').toMatch(/./);
    expect(edda.kind).toBe('status-read');
    expect(edda.speech?.addressee).toBe('Edda Marl');
    expect(edda.speech?.answers?.length).toBeGreaterThan(0);
  });
});

describe('Pass 34 settlement — action plan', () => {
  it('LitRPG T15 movement seeking combat is not an attack', () => {
    const floor = litrpgReady('p34-t15', 15);
    expect(LIT_T15).toMatch(/fight/);
    expect(parsePlayerIntent(LIT_T15, floor).kind).not.toBe('attack');
    expect(parsePlayerSteps(LIT_T15, sheetContextFromState(floor)).steps.some((step) => step.action === 'attack')).toBe(false);
    expect(sealSettledTurn(floor, LIT_T15).kind).not.toBe('attack');
  });

  it('LitRPG T82 shouted challenge is speech, not attack', () => {
    const floor = litrpgReady('p34-t82', 82);
    expect(LIT_T82).toMatch(/fight/);
    expect(parsePlayerIntent(LIT_T82, floor).kind).not.toBe('attack');
    expect(parsePlayerSteps(LIT_T82, sheetContextFromState(floor)).steps.some((step) => step.action === 'attack')).toBe(false);
    const sealed = sealSettledTurn(floor, LIT_T82);
    expect(sealed.kind).not.toBe('attack');
    expect(sealed.speech?.missingRecipients).not.toBe(true);
  });

  it('genuine attacks stay attacks with or without a hostile, and quoted purpose clauses do not', () => {
    const floor = litrpgReady('p34-atk', 20);
    const armed = litrpgReady('p34-atk2', 20, {
      activeEncounter: { name: 'Spire Rat', hp: 6, maxHp: 6 },
      sceneFacts: { crowd: 'none', noise: 'loud', present: ['Spire Rat'], props: [], lastBeat: '', updatedTurn: 20 },
    });
    expect(parsePlayerIntent('I attack the nearest foe.', floor).kind).toBe('attack');
    expect(sealSettledTurn(floor, 'I attack the nearest foe.').kind).toBe('attack');
    expect(parsePlayerIntent('I attack the Spire Rat.', armed).kind).toBe('attack');
    expect(parsePlayerIntent('I tell Hale, "attack the rat".', floor).kind).not.toBe('attack');
    expect(parsePlayerIntent('I walk to the stair to fight for XP.', floor).kind).not.toBe('attack');
  });

  it('a multi-action second attack is retained', () => {
    const floor = litrpgReady('p34-multi-atk', 21);
    const steps = parsePlayerSteps('I draw my sword and attack the rat, then attack again.', sheetContextFromState(floor)).steps;
    expect(steps.filter((step) => step.action === 'attack').length).toBeGreaterThan(1);
  });
});

describe('Pass 34 settlement — claims, commerce, encounter, insight', () => {
  it('Story T84 with no crafted work cannot praise or inspect, and unrelated loot cannot authorize it', () => {
    const hall = rpgHall('p34-t84', 84, {
      inventory: [{ id: 'loot-knife', name: 'Skinning Knife', quantity: 1, rarity: 'Common' }],
    });
    expect(resolveClaimedWork(hall, STORY_T84).available).toBe(false);
    const sealed = sealSettledTurn(hall, STORY_T84);
    expect(sealed.fact ?? '').toMatch(/No crafted work|not on the record/i);
    const owned = engineOwnedWriterPage(hall, buildCompletedEventPacket(hall, STORY_T84, { typed: true }));
    expect(owned).not.toMatch(/clean work|fine work|laid out/i);
  });

  it('existing crafted work can be assessed', () => {
    const hall = rpgHall('p34-crafted', 84, {
      craftAttempt: { succeeded: true, source: 'craft', itemName: 'Iron Knife' },
      inventory: [{ id: 'iron-knife', name: 'Iron Knife', quantity: 1, rarity: 'Common' }],
    });
    expect(resolveClaimedWork(hall, STORY_T84).available).toBe(true);
  });

  it('Story T44 refusal is preserved', () => {
    const hall = rpgHall('p34-t44', 44, {
      lastCheckResult: { label: 'Persuasion', d20s: [2], kept: 2, advState: 'normal', mods: [], total: 2, dc: 12, outcome: 'failure' },
    });
    const sealed = sealSettledTurn(hall, STORY_T44);
    expect(sealed.speech?.addressee).toBe('Kellan Hart');
    expect(sealed.speech?.answers?.length).toBeGreaterThan(0);
  });

  it('commerce quotes iron 4, coal 2, and iron+coal 6 in either order', () => {
    expect(quoteCommerceBasket('What does iron cost?').total).toBe(4);
    expect(quoteCommerceBasket('What does coal cost?').total).toBe(2);
    expect(quoteCommerceBasket('What do iron and coal cost?').total).toBe(6);
    expect(quoteCommerceBasket('What do coal and iron cost?').total).toBe(6);
    const hall = rpgHall('p34-price', 19);
    const both = sealSettledTurn(hall, 'Ask Rhea Fenwick what iron and coal cost.');
    const flipped = sealSettledTurn(hall, 'Ask Rhea Fenwick what coal and iron cost.');
    expect(both.speech?.answers?.[0]?.kind).toBe('open');
    expect(flipped.speech?.answers?.[0]?.kind).toBe('open');
    expect(both.speech?.answers?.[0]?.context ?? '').toMatch(/6/);
    expect(flipped.speech?.answers?.[0]?.context ?? '').toMatch(/6/);
    expect(both.speech?.answers?.[0]?.context ?? '').toMatch(/iron/i);
    expect(both.speech?.answers?.[0]?.context ?? '').toMatch(/coal/i);
    expect(both.speech?.answers?.[0]?.fact ?? '').not.toMatch(/iron 4, coal 2; together 6 coin/);
  });

  it('zero funds and a partial basket do not settle a completed purchase', () => {
    const hall = rpgHall('p34-broke', 23, { gold: 0 });
    const buy = sealSettledTurn(hall, 'I buy iron and coal from Rhea Fenwick.');
    expect(buy.kind).toBe('buy');
    expect(buy.outcome).not.toBe('success');
    expect(buy.fact ?? '').toMatch(/6 coin/);
    const partial = sealSettledTurn(
      { ...hall, gold: 4, inventory: [{ id: 'iron', name: 'iron', quantity: 1, rarity: 'Common' }] },
      'I buy iron and coal from Rhea Fenwick.',
      { priorState: { ...hall, gold: 4 } },
    );
    expect(partial.outcome).not.toBe('success');
  });

  it('LitRPG T44/T55 cleared enemies are not active, and T17 lookout stays a look', () => {
    const cleared = litrpgReady('p34-clear', 44, {
      activeEncounter: null,
      sceneFacts: { crowd: 'none', noise: 'quiet', present: [], props: [], lastBeat: '', updatedTurn: 44 },
      defeatedFoes: ['Spire Rat'],
    });
    expect(livingHostileRoster(cleared)).toEqual([]);
    const look = sealSettledTurn(litrpgReady('p34-t17', 17), 'I look around for a lookout.');
    expect(look.kind).not.toBe('attack');
  });

  it('Insight success and failure stay distinct', () => {
    const table = tabletopReady('p34-insight', 38);
    const hit = sealSettledTurn(
      { ...table, lastCheckResult: { label: 'Insight', d20s: [16], kept: 16, advState: 'normal', mods: [], total: 16, dc: 12, outcome: 'success' } },
      'Read Edda Marl',
    );
    const miss = sealSettledTurn(
      { ...table, lastCheckResult: { label: 'Insight', d20s: [4], kept: 4, advState: 'normal', mods: [], total: 4, dc: 12, outcome: 'failure' } },
      'Read Edda Marl',
    );
    expect(hit.insight?.success).toBe(true);
    expect(miss.insight?.success).toBe(false);
    expect(hit.insight?.tell ?? hit.fact).not.toBe(miss.insight?.tell ?? miss.fact);
  });
});

describe('Pass 34 writer pipeline — mocked provider, real retry and finalize path', () => {
  const fixtures = [
    ['Talk to Kellan Hart.', 'Kellan Hart', 'Kellan can take a delivery to the mill.'],
    ['Talk to Col Elder.', 'Col Elder', 'Col keeps the hall stores.'],
    ['Ask Kellan Hart about the delivery.', 'Kellan Hart', 'Kellan can take a delivery to the mill.'],
  ] as const;

  it('a valid first draft is accepted', async () => {
    const hall = rpgHall('p34-first', 2);
    const line = 'Talk to Kellan Hart.';
    const packet = buildCompletedEventPacket(hall, line, { typed: true });
    const draft = 'Kellan Hart set the tally aside. "I can take a delivery to the mill," Kellan Hart said.';
    const done = await runWriterTurnWithFightRetry({
      firstRaw: draft,
      packet,
      check: draftCheck({ ...hall, completedEvent: packet }, line),
      rewrite: async () => draft,
    });
    expect(done.outcome).toBe('accepted');
    expect(done.prose).toMatch(/delivery to the mill/);
    expect(done.path).not.toBe('last-resort');
  });

  it('a valid repair is accepted after a draft that missed the settled response', async () => {
    const hall = rpgHall('p34-repair', 2);
    const line = 'Talk to Kellan Hart.';
    const packet = buildCompletedEventPacket(hall, line, { typed: true });
    const done = await runWriterTurnWithFightRetry({
      firstRaw: 'Kellan Hart stayed silent and gave no answer.',
      packet,
      check: draftCheck({ ...hall, completedEvent: packet }, line),
      rewrite: async () => 'Kellan Hart stayed silent and gave no answer.',
      repair: async () => 'Kellan Hart said, "I can take a delivery to the mill."',
    });
    expect(done.prose).toMatch(/delivery to the mill/);
    expect(done.path).not.toBe('last-resort');
  });

  it('a valid rewrite is accepted after an unusable first draft', async () => {
    const hall = rpgHall('p34-rewrite', 2);
    const line = 'Talk to Kellan Hart.';
    const packet = buildCompletedEventPacket(hall, line, { typed: true });
    const good = 'Kellan Hart set the tally aside. "I can take a delivery to the mill," Kellan Hart said.';
    const done = await runWriterTurnWithFightRetry({
      firstRaw: '',
      packet,
      check: draftCheck({ ...hall, completedEvent: packet }, line),
      rewrite: async () => good,
    });
    expect(done.prose).toMatch(/delivery to the mill|Kellan Hart/);
  });

  it('two unusable drafts, malformed protocol, and empty output fall back without reporting accepted remaining empty', async () => {
    const hall = rpgHall('p34-fail', 2);
    const line = 'Talk to Kellan Hart.';
    const packet = buildCompletedEventPacket(hall, line, { typed: true });
    for (const raw of ['', '{"speaker_tok":null}', '???']) {
      const done = await runWriterTurnWithFightRetry({
        firstRaw: raw,
        packet,
        check: draftCheck({ ...hall, completedEvent: packet }, line),
        rewrite: async () => raw,
      });
      expect(done.outcome).toBe('fallback');
      expect(done.path).toBe('last-resort');
      expect(done.prose).toMatch(/Kellan Hart/);
      expect(done.prose).not.toMatch(/was present in/);
    }
  });

  it('a short complete response can stand, and a wrong speaker beside the addressed name does not', async () => {
    const hall = rpgHall('p34-short', 2);
    const line = 'Talk to Kellan Hart.';
    const packet = buildCompletedEventPacket(hall, line, { typed: true });
    const short = 'Kellan Hart said, "I can take a delivery to the mill."';
    const issues = validateWriterDraft(short, draftCheck({ ...hall, completedEvent: packet }, line));
    expect(issues.some((issue) => issue.detail.startsWith('Too thin'))).toBe(false);
    const wrong = 'Lisle Moss stood by Kellan Hart. "The east house is quiet," Lisle Moss said.';
    const wrongIssues = validateWriterDraft(wrong, draftCheck({ ...hall, completedEvent: packet }, line));
    expect(wrongIssues.some((issue) => issue.mandatory)).toBe(true);
  });

  it('attributed dialogue that contradicts the settled response is rejected', () => {
    const hall = rpgHall('p34-contra', 3);
    const line = 'Ask Kellan Hart about the delivery.';
    const packet = buildCompletedEventPacket(hall, line, { typed: true });
    const bad = 'Kellan Hart said, "I have never heard of any delivery."';
    const issues = validateWriterDraft(bad, draftCheck({ ...hall, completedEvent: packet }, line));
    expect(issues.some((issue) => issue.code === 'response' || issue.mandatory)).toBe(true);
  });

  it('engine-owned rendering covers every conversation fixture', () => {
    const hall = rpgHall('p34-owned', 5);
    for (const [line, who] of fixtures) {
      const packet = buildCompletedEventPacket(hall, line, { typed: true });
      const owned = engineOwnedWriterPage(hall, packet);
      expect(owned).toMatch(new RegExp(who));
      expect(owned).not.toMatch(/was present in|in Ash Hall\.$/);
      const sealed = finalizeWriterPage({ ...hall, completedEvent: packet }, owned, line);
      expect(sealed).toMatch(new RegExp(who));
    }
  });

  it('good Kellan drafts survive without replacement', () => {
    const hall = rpgHall('p34-keep', 2);
    const line = 'Talk to Kellan Hart.';
    const packet = buildCompletedEventPacket(hall, line, { typed: true });
    const draft = 'Kellan Hart set the tally aside. "I can take a delivery to the mill," Kellan Hart said.';
    const page = finalizeWriterPage({ ...hall, completedEvent: packet }, draft, line);
    expect(page).toMatch(/delivery to the mill/);
    expect(page).toMatch(/tally aside/);
  });

  it('silence contradictions, T84 forge praise, and System-meta lines fail the contract', () => {
    const hall = rpgHall('p34-neg', 84);
    const talk = 'Talk to Kellan Hart.';
    const talkPacket = buildCompletedEventPacket(hall, talk, { typed: true });
    const silent = validateWriterDraft(
      'Kellan Hart stayed silent and gave no answer.',
      draftCheck({ ...hall, completedEvent: talkPacket }, talk),
    );
    expect(silent.some((issue) => issue.mandatory)).toBe(true);
    const paraphrase = validateWriterDraft(
      'Kellan Hart offered no reply and kept his peace.',
      draftCheck({ ...hall, completedEvent: talkPacket }, talk),
    );
    expect(paraphrase.some((issue) => issue.mandatory)).toBe(true);
    const spoken = validateWriterDraft(
      'Kellan Hart said, "I can take a delivery to the mill." The hall held still.',
      draftCheck({ ...hall, completedEvent: talkPacket }, talk),
    );
    expect(spoken.filter((issue) => issue.code === 'response')).toEqual([]);

    const t84 = buildCompletedEventPacket(hall, STORY_T84, { typed: true });
    const praise = validateWriterDraft(
      'Kellan Hart said, "That is clean work." Jax held out the finished forge work.',
      draftCheck({ ...hall, completedEvent: t84 }, STORY_T84),
    );
    expect(praise.some((issue) => issue.code === 'work' || issue.mandatory)).toBe(true);
    const honest = finalizeWriterPage(
      { ...hall, completedEvent: t84 },
      'Kellan Hart said, "I do not know." No crafted work is on the record to inspect.',
      STORY_T84,
    );
    expect(honest).not.toMatch(/clean work|held out the finished forge work/i);

    const floor = litrpgReady('p34-sys', 44);
    const wait = buildCompletedEventPacket(floor, 'I wait.', { typed: true });
    const meta = validateWriterDraft(
      'Jax waited. The System marked the move as done.',
      draftCheck({ ...floor, completedEvent: wait }, 'I wait.'),
    );
    expect(meta.some((issue) => issue.code === 'system' || issue.mandatory)).toBe(true);
    const scene = validateWriterDraft(
      'Jax waited on the stair. The dark held.',
      draftCheck({ ...floor, completedEvent: wait }, 'I wait.'),
    );
    expect(scene.some((issue) => issue.code === 'system')).toBe(false);
  });

  it('the real resolveTurn path publishes a settled talk page from the mocked writer', { timeout: 90_000 }, async () => {
    const { writerQueue, resetWriterQueue } = await import('./replayBank/writerQueue');
    resetWriterQueue();
    writerQueue.text = 'Kellan Hart set the tally aside. "I can take a delivery to the mill," Kellan Hart said.';
    const hall = rpgHall('p34-resolve', 2);
    const next = await resolveTurnHeadless(hall, settings(), 'Talk to Kellan Hart.', { dryRun: true, typed: true });
    const page = [...(next.log ?? [])].reverse().find((entry) => entry.role === 'gm')?.content ?? '';
    expect(page).toMatch(/Kellan Hart/);
    expect(page).not.toMatch(/was present in/);
    expect(writerQueue.openRouterCalls).toBe(0);
  });

  it('opt-in publication trace records source and never needs credentials', async () => {
    const events: PublicationTraceEvent[] = [];
    setPublicationTraceSink((event) => events.push(event));
    const hall = rpgHall('p34-trace', 2);
    const line = 'Talk to Kellan Hart.';
    const packet = buildCompletedEventPacket(hall, line, { typed: true });
    await runWriterTurnWithFightRetry({
      firstRaw: 'Kellan Hart set the tally aside. "I can take a delivery to the mill," Kellan Hart said.',
      packet,
      check: draftCheck({ ...hall, completedEvent: packet }, line),
      rewrite: async () => '',
    });
    setPublicationTraceSink(null);
    expect(events.some((event) => event.stage === 'publish')).toBe(true);
    expect(JSON.stringify(events)).not.toMatch(/api[_-]?key|Bearer /i);
  });
});
