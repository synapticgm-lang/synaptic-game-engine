/**
 * Pass 26 — settled answers before narration, one structured page, one command plan.
 * Offline writer double only — no OpenRouter calls.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings, createInitialState } from '../game/defaults';
import { clampSystemHousing } from '../game/systemHousing';
import { parsePlayerIntent, parsePlayerSteps, sheetContextFromState } from '../game/intentParser';
import { buildCompletedEventPacket, typedLineActionId } from '../game/completedEventPacket';
import { sealSettledTurn, settledTurnOwnsPacket } from '../game/turnPrimaryEvent';
import { prepareWriterInputWithTownsfolk } from '../game/townsfolk';
import { resolveTurnHeadless } from '../game/resolveTurn';
import { enableAutoplayTestLab } from '../game/testLab';
import { setActiveSubscriptionTier } from '../game/subscriptionTiers';
import { pinDice } from '../game/seededRng';
import { mulberry32 } from '../game/fatePick';
import { applyTabletopSheet, resolveSheet } from '../game/tabletop/characterBuild';
import { DEFAULT_HOUSE_RULES } from '../game/rules/houseRules';
import { engineOwnedWriterPage } from '../game/talkEnvelope';
import { finalizeWriterPage, renderWriterDraft, runWriterTurnWithFightRetry } from '../game/writerTurn';
import { debugLogger } from '../game/debugLogger';
import type { GameState, Settings } from '../game/types';

vi.mock('../game/aiService', async (orig) => (await import('./replayBank/writerQueue')).mockAiService(await orig()));

const T89_FRAGMENT = '"speaker_tok":null}],"proposals":[],"newPlaces":[]}';
const CANNED = /answered from what they knew|I can speak to|The answer stayed with the question/i;
const TRY_AGAIN = /The storyteller didn't answer|Try again/i;
const BARE_SPOKE = /\bJax spoke to [A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)?\.\s*$/;
const BARE_OFFER = /\bJax made the offer to [A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)?\.\s*$/;

const STORY_T56 = 'Ask Nessa Tew about the house.';
const STORY_T100 = 'Ask Lisle Moss what the hall still needs from me.';
const TABLE_T4 = 'Talk to Baroness Mirelle about the ford.';
const TABLE_T19 = 'Ask Bertil Quill where the mill road goes.';
const TABLE_T84 = 'Ask Zora Underhill who last saw the herbalist.';
const TABLE_T94 = 'Ask Hale Jessop what he wants from me.';

const STORY_T3 = 'Ask Lisle Moss where the blacksmith is and where the forge is.';
const STORY_T7 = 'Ask Nessa how to reach the smithy and whether apprenticeship is available.';
const STORY_T15 = 'Ask Lisle Moss whether the hall has spare iron.';
const STORY_T19 = 'Ask Rhea Fenwick where I can buy iron and coal, and what they cost.';
const STORY_T44 = 'Ask Kellan Hart how my smithing is progressing and what I still need.';
const STORY_T54 = 'Ask Nessa Tew who keeps the east door.';
const STORY_T84 = 'Ask Rhea Fenwick what the village still lacks.';
const STORY_T89 = 'Ask Kellan Hart if the knife is worth selling.';

const TABLE_T30 = 'Talk to Baroness Mirelle.';
const TABLE_T44 = 'I offer the sealed letter to Bertil Quill.';
const TABLE_T51 = 'Ask Garth Elder what the mill owes.';
const TABLE_T52 = 'Talk to Hale Jessop about the ford watch.';
const TABLE_T62 = 'I make an offer to Bertil Quill for passage.';
const TABLE_T74 = 'Ask Baroness Mirelle who holds the ford.';
const TABLE_T92 = 'Talk to Zora Underhill about the missing herbalist.';

const LIT_T99 = 'I look back over the climb so far: what I fought, what I spent, and whether I am ready for the next floor.';
const STORY_T94 = 'I check what smithing skill I have gained, what I have forged, and how Lisle Moss regards me now.';
const STORY_T99 = 'I look back over everything since the road to Embercourt: the forge, the smith who taught me, what I made, and whether I am a blacksmith yet.';
const TABLE_T99 = 'I look back over the road: who I met, what I promised, and how Hale Jessop regards me now.';
const STORY_T49 = 'I take stock of what I carry, what I have made, and what I still need.';

const TABLE_T11 = 'Ask Hale Jessop who holds the ford.';
const TABLE_T38 = 'Read Garth Elder';
const TABLE_T93 = 'Read Hale Jessop';
const TABLE_T38_CHIP = 'person:garth-elder:insight';
const TABLE_T93_CHIP = 'person:hale-jessop:read';

const LIT_T58 = 'I climb toward the next floor of the Spire, ready to fight the Floor Warden.';
const LIT_T33 = 'I drink the Minor Healing Draught.';
const STORY_T23 = 'I barter to buy iron from Rhea Fenwick.';
const TABLE_T24 = 'Talk to the Bandit about the road.';
const TABLE_T59 = 'I mediate between Zora Underhill and Bertil Quill.';
const LIT_T1 = 'Claim your Climber\'s Tag';
const LIT_T1_CHIP = 'opening:accept';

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
  return {
    ...createDefaultSettings(),
    subscriptionTier: 'free',
    classicMemorableImages: false,
    visualMode: 'classic',
  } as Settings;
}

function lastGm(state: GameState): string {
  return [...(state.log ?? [])].reverse().find((entry) => entry.role === 'gm')?.content ?? '';
}

function draftCheck(state: GameState, playerInput: string, engineFact = `${playerInput}.`) {
  return {
    state,
    playerInput,
    intent: parsePlayerIntent(playerInput, state),
    engineFact,
    previousGm: '',
  };
}

function litrpgRoad(seed: string, turn: number, over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', 'litrpg', undefined, seed) as GameState;
  return {
    ...base,
    engineMode: 'litrpg',
    campaignBibleId: 'ascending-spire',
    currentLocation: 'On the road between places',
    turn,
    worldHour: 8,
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
    inventory: [
      { id: 'starter-weapon', name: 'Worn Iron Shortsword', quantity: 1, rarity: 'Common', itemType: 'weapon', equipped: true },
      { id: 'draught', name: 'Minor Healing Draught', quantity: 3, rarity: 'Common', itemType: 'consumable' },
    ],
    places: [
      { id: 'as-hub-gate', name: 'Spire Gate Plaza', description: 'Permits and intel buyers.', kind: 'town' },
      { id: 'as-hub-coin', name: 'Spire Coin Exchange', description: 'Drop buyers under the tower.', kind: 'town' },
    ],
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: [], props: [], lastBeat: '', updatedTurn: turn },
    ...over,
  } as GameState;
}

function rpgHall(seed: string, turn: number, over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', 'rpg', undefined, seed) as GameState;
  return {
    ...base,
    engineMode: 'rpg',
    campaignBibleId: 'embercourt-oath',
    currentLocation: 'Ash Hall',
    turn,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    places: [
      { id: 'ash-hall', name: 'Ash Hall', description: 'A cold hall with no forge.', kind: 'town' },
      { id: 'village-smithy', name: 'Village smithy', description: 'A working forge and anvil.', kind: 'town' },
    ],
    sceneFacts: {
      crowd: 'sparse',
      noise: 'quiet',
      present: ['Lisle Moss', 'Rhea Fenwick', 'Kellan Hart', 'Nessa', 'Nessa Tew'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [
      { npcId: 'lisle-moss', npcName: 'Lisle Moss', disposition: 'neutral', facts: ['The forge is at the Village smithy.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'rhea-fenwick', npcName: 'Rhea Fenwick', disposition: 'neutral', facts: ['Iron costs 4 coin. Coal costs 2 coin.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'kellan-hart', npcName: 'Kellan Hart', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'nessa', npcName: 'Nessa', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'nessa-tew', npcName: 'Nessa Tew', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Ash Hall', met: true },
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
    character: { ...applied.character, name: 'Jax', level: 1, hp: 10, maxHp: 10 },
    sceneFacts: {
      crowd: 'sparse',
      noise: 'quiet',
      present: ['Zora Underhill', 'Baroness Mirelle', 'Bertil Quill', 'Hale Jessop', 'Garth Elder'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [
      { npcId: 'zora-underhill', npcName: 'Zora Underhill', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'baroness-mirelle', npcName: 'Baroness Mirelle', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'bertil-quill', npcName: 'Bertil Quill', disposition: 'neutral', facts: ['Bertil remembers the mill fire.'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'hale-jessop', npcName: 'Hale Jessop', disposition: 'neutral', facts: ['Hale watches the ford at dusk.'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'garth-elder', npcName: 'Garth Elder', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
    ],
    currentLocation: 'Greyhollow Inn',
    ...over,
  } as GameState;
}

async function exhaustWriter(state: GameState, line: string): Promise<string> {
  const packet = buildCompletedEventPacket(state, line, { typed: true });
  const done = await runWriterTurnWithFightRetry({
    firstRaw: T89_FRAGMENT,
    packet,
    check: draftCheck(state, line),
    rewrite: async () => T89_FRAGMENT,
  });
  return done.prose;
}

function assertSettledPage(prose: string): void {
  expect(prose).not.toMatch(TRY_AGAIN);
  expect(prose).not.toMatch(CANNED);
  expect(prose).not.toMatch(BARE_SPOKE);
  expect(prose).not.toMatch(BARE_OFFER);
  expect(prose.trim().length).toBeGreaterThan(24);
}

describe('Pass 26 Suite A — self-rejecting fallback', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it.each([
    ['Story RPG T56', () => rpgHall('p26-t56', 56), STORY_T56, 'Nessa Tew'],
    ['Story RPG T100', () => rpgHall('p26-t100', 100), STORY_T100, 'Lisle Moss'],
    ['Tabletop T4', () => tabletopReady('p26-t4', 4), TABLE_T4, 'Baroness Mirelle'],
    ['Tabletop T19', () => tabletopReady('p26-t19', 19), TABLE_T19, 'Bertil Quill'],
    ['Tabletop T84', () => tabletopReady('p26-t84', 84), TABLE_T84, 'Zora Underhill'],
    ['Tabletop T94', () => tabletopReady('p26-t94', 94), TABLE_T94, 'Hale Jessop'],
  ] as const)('%s retry exhaustion publishes a settled answer, never Try again', { timeout: 90_000 }, async (_label, start, line, who) => {
    const state = start();
    const packet = buildCompletedEventPacket(state, line, { typed: true });
    const answers = packet.settledTurn?.speech?.answers ?? [];
    expect(packet.settledTurn?.speech?.addressee).toBe(who);
    expect(answers.every((row) => row.respondent === who || row.kind === 'no_living_respondent')).toBe(true);
    expect(answers.map((row) => row.fact).join(' ')).not.toMatch(/I am here at|I am here, and I remember/i);
    expect(answers.some((row) => row.subject === line.slice(0, 80))).toBe(false);
    const owned = engineOwnedWriterPage(state, packet);
    expect(owned).not.toMatch(CANNED);
    expect(owned).toMatch(new RegExp(who, 'i'));
    const prose = await exhaustWriter(state, line);
    assertSettledPage(prose);
    expect(prose).toMatch(new RegExp(who, 'i'));
  });
});

describe('Pass 26 Suite B — unanswered questions and bare stubs', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it.each([
    [STORY_T3, 'Lisle Moss'],
    [STORY_T7, 'Nessa'],
    [STORY_T15, 'Lisle Moss'],
    [STORY_T19, 'Rhea Fenwick'],
    [STORY_T44, 'Kellan Hart'],
    [STORY_T54, 'Nessa Tew'],
    [STORY_T84, 'Rhea Fenwick'],
    [STORY_T89, 'Kellan Hart'],
  ] as const)('Story RPG %s publishes an attributed settled answer', { timeout: 90_000 }, async (line, who) => {
    pinDice(mulberry32(26003));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const hall = rpgHall('p26-ask', 3);
    const next = await resolveTurnHeadless(hall, settings(), line, { dryRun: false, typed: true });
    const page = lastGm(next);
    assertSettledPage(page);
    expect(page).toMatch(new RegExp(who, 'i'));
    expect(page).not.toMatch(/I am here at|I am here, and I remember|stayed in the talk/i);
    expect(next.completedEvent?.settledTurn?.speech?.addressee ?? '').toMatch(new RegExp(who, 'i'));
  });

  it.each([
    TABLE_T30,
    TABLE_T44,
    TABLE_T51,
    TABLE_T52,
    TABLE_T62,
    TABLE_T74,
    TABLE_T92,
  ] as const)('Tabletop %s never publishes a bare spoke-to or offer stub', { timeout: 90_000 }, async (line) => {
    pinDice(mulberry32(26030));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const start = tabletopReady('p26-stub', 30);
    const next = await resolveTurnHeadless(start, settings(), line, { dryRun: false, typed: true });
    const page = lastGm(next);
    assertSettledPage(page);
    expect(page).not.toMatch(/^Jax (?:spoke to|made the offer to) /);
  });

  it('final composed page keeps the settled answer even when narration is empty', () => {
    const hall = rpgHall('p26-compose', 3);
    const packet = buildCompletedEventPacket(hall, STORY_T3, { typed: true });
    const withPacket = { ...hall, completedEvent: packet };
    const page = finalizeWriterPage(withPacket, '', STORY_T3);
    assertSettledPage(page);
    expect(page).toMatch(/Lisle Moss/i);
    expect(page).toMatch(/forge|smithy|does not know/i);
  });
});

describe('Pass 26 Suite C — retrospective reads are not physical inspection', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it.each([
    ['LitRPG T99', () => litrpgRoad('p26-lit99', 99), LIT_T99],
    ['Story RPG T94', () => rpgHall('p26-st94', 94), STORY_T94],
    ['Story RPG T99', () => rpgHall('p26-st99', 99), STORY_T99],
    ['Tabletop T99', () => tabletopReady('p26-tt99', 99), TABLE_T99],
    ['Story RPG T49', () => rpgHall('p26-st49', 49), STORY_T49],
  ] as const)('%s is a personal-record read, never inspect of an NPC', { timeout: 90_000 }, async (_label, start, line) => {
    pinDice(mulberry32(26099));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const state = start();
    const steps = parsePlayerSteps(line, sheetContextFromState(state)).steps;
    expect(steps.some((step) => step.action === 'inspect' && /Hale|Kellan|Edda|Lisle|Moss/i.test(step.target ?? ''))).toBe(false);
    expect(steps.some((step) => step.action === 'talk' || step.action === 'ask_about')).toBe(false);
    const sealed = sealSettledTurn(state, line);
    expect(['status-read', 'system-read']).toContain(sealed.kind);
    const named = line.match(/\bhow\s+([A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)?)\s+regards?\s+me\b/)?.[1] ?? '';
    const here = (state.sceneFacts?.present ?? []).some((name) => name.toLowerCase() === named.toLowerCase());
    if (named && here) expect(sealed.speech?.addressee ?? null).toBe(named);
    else expect(sealed.speech?.addressee ?? null).toBeNull();
    expect(settledTurnOwnsPacket(sealed.kind)).toBe(true);
    const next = await resolveTurnHeadless(state, settings(), line, { dryRun: false, typed: true });
    expect(lastGm(next)).not.toMatch(/inspect(?:ed|s)? (?:Hale|Kellan|Edda|Lisle)/i);
    expect(lastGm(next)).not.toMatch(TRY_AGAIN);
  });
});

describe('Pass 26 Suite D — Insight receipts and self-address', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('Tabletop T11 never lets Hale Jessop address Hale Jessop', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(26011));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const start = tabletopReady('p26-t11', 11);
    const sealed = sealSettledTurn(start, TABLE_T11);
    expect(sealed.speech?.addressee).toBe('Hale Jessop');
    expect(sealed.actor).not.toBe(sealed.speech?.addressee);
    const next = await resolveTurnHeadless(start, settings(), TABLE_T11, { dryRun: false, typed: true });
    expect(lastGm(next)).not.toMatch(/Hale Jessop has one question for Hale Jessop/i);
    expect(lastGm(next)).not.toMatch(/Hale Jessop asked Hale Jessop/i);
  });

  it('Tabletop T38 failed Insight on Garth does not leak Bertil memory', { timeout: 90_000 }, async () => {
    pinDice(() => 0.01);
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const start = tabletopReady('p26-t38', 38, {
      offeredPad: {
        turn: 38,
        choices: [TABLE_T38],
        chips: [{ label: TABLE_T38, actionId: TABLE_T38_CHIP, kind: 'person', slotCategory: 'talk' }],
      },
    } as unknown as Partial<GameState>);
    const steps = parsePlayerSteps(TABLE_T38_CHIP, sheetContextFromState(start)).steps;
    expect(steps[0]?.action).toBe('insight');
    expect(steps[0]?.target).toMatch(/Garth Elder/i);
    const next = await resolveTurnHeadless(start, settings(), TABLE_T38, { dryRun: false, typed: false });
    const receipt = next.completedEvent?.settledTurn?.insight;
    expect(next.completedEvent?.settledTurn?.kind).toBe('insight');
    expect(receipt?.target).toMatch(/Garth Elder/i);
    expect(receipt?.success).toBe(false);
    expect(lastGm(next)).not.toMatch(/Bertil remembers the mill fire/i);
    expect(lastGm(next)).toMatch(/gave nothing away|failed|could not read/i);
  });

  it('Tabletop T93 successful Insight on Hale requires a real tell from Hale', { timeout: 90_000 }, async () => {
    pinDice(() => 0.99);
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const start = tabletopReady('p26-t93', 93, {
      offeredPad: {
        turn: 93,
        choices: [TABLE_T93],
        chips: [{ label: TABLE_T93, actionId: TABLE_T93_CHIP, kind: 'person', slotCategory: 'talk' }],
      },
    } as unknown as Partial<GameState>);
    const next = await resolveTurnHeadless(start, settings(), TABLE_T93, { dryRun: false, typed: false });
    const receipt = next.completedEvent?.settledTurn?.insight;
    expect(next.completedEvent?.settledTurn?.kind).toBe('insight');
    expect(receipt?.target).toMatch(/Hale Jessop/i);
    expect(receipt?.success).toBe(true);
    expect(receipt?.tell ?? '').toMatch(/ford|dusk|watch/i);
    expect(lastGm(next)).toMatch(/ford|dusk|watch/i);
    expect(lastGm(next)).not.toMatch(/Bertil remembers the mill fire/i);
  });
});

describe('Pass 26 Suite E — mechanical and scene receipts', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('LitRPG T58 ascent is not hijacked by the Spire Gate Plaza road', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(26058));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const start = litrpgRoad('p26-t58', 58, {
      currentLocation: 'On the road between places',
      journey: {
        from: 'Floor 1 Antechamber',
        to: 'Spire Gate Plaza',
        ground: 'the road',
        terrain: 'road',
        legsDone: 0,
        legsTotal: 2,
        hoursPerLeg: 1,
        startedTurn: 50,
      },
    } as unknown as Partial<GameState>);
    const steps = parsePlayerSteps(LIT_T58, sheetContextFromState(start)).steps;
    expect(steps.some((step) => step.action === 'attack')).toBe(false);
    expect(steps.find((step) => step.action === 'move')?.destination ?? '').not.toBe('next floor of the');
    expect(steps.find((step) => step.action === 'move')?.destination ?? '').toMatch(/next floor/i);
    const sealed = sealSettledTurn(start, LIT_T58);
    expect(sealed.kind).toBe('travel');
    expect(sealed.targets.join(' ')).toMatch(/next floor/i);
    expect(sealed.targets.join(' ')).not.toMatch(/Spire Gate Plaza/i);
    expect(sealed.fact ?? '').not.toMatch(/Spire Gate Plaza/i);
  });

  it('LitRPG T33 potion use settles a use-item receipt', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(26033));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const start = litrpgRoad('p26-t33', 33);
    expect(parsePlayerSteps(LIT_T33, sheetContextFromState(start)).steps[0]?.action).toBe('use_item');
    const next = await resolveTurnHeadless(start, settings(), LIT_T33, { dryRun: false, typed: true });
    expect(next.completedEvent?.settledTurn?.kind).toBe('use-item');
    expect(next.completedEvent?.settledTurn?.kind).not.toBe('other');
    expect(lastGm(next)).toMatch(/Draught|used|drank/i);
  });

  it('Story RPG T23 purchase names the item and the price', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(26023));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const hall = rpgHall('p26-t23', 23);
    expect(parsePlayerSteps(STORY_T23, sheetContextFromState(hall)).steps[0]?.action).toBe('buy');
    const sealed = sealSettledTurn(hall, STORY_T23);
    expect(sealed.kind).toBe('buy');
    expect(sealed.fact ?? '').toMatch(/iron/i);
    expect(sealed.fact ?? '').toMatch(/4 coin|price|cost/i);
    expect(sealed.kind).not.toBe('other');
  });

  it('Tabletop T24 dead Bandit is not a speech respondent', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(26024));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const start = tabletopReady('p26-t24', 24, {
      defeatedFoes: ['Bandit'],
      sceneFacts: {
        crowd: 'sparse',
        noise: 'quiet',
        present: ['Bandit', 'Zora Underhill'],
        props: [],
        lastBeat: '',
        updatedTurn: 24,
      },
      npcMemories: [
        { npcId: 'bandit', npcName: 'Bandit', disposition: 'hostile', facts: [], lastSeenTurn: 24, location: 'Greyhollow Inn', met: true },
        { npcId: 'zora-underhill', npcName: 'Zora Underhill', disposition: 'neutral', facts: [], lastSeenTurn: 24, location: 'Greyhollow Inn', met: true },
      ],
    } as unknown as Partial<GameState>);
    const sealed = sealSettledTurn(start, TABLE_T24);
    expect(sealed.speech?.addressee ?? '').not.toMatch(/Bandit/i);
    expect(sealed.speech?.answers?.some((row) => row.kind === 'no_living_respondent' || row.respondent !== 'Bandit')).toBe(true);
    const next = await resolveTurnHeadless(start, settings(), TABLE_T24, { dryRun: false, typed: true });
    expect(lastGm(next)).not.toMatch(/Bandit said/i);
  });

  it('Tabletop T59 mediation settles a typed mediation receipt', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(26059));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const start = tabletopReady('p26-t59', 59);
    const sealed = sealSettledTurn(start, TABLE_T59);
    expect(sealed.kind).toBe('mediate');
    expect(sealed.kind).not.toBe('other');
    expect(sealed.fact ?? '').toMatch(/mediat/i);
  });

  it('LitRPG T1 opening claim chip is not deceive', () => {
    const start = litrpgRoad('p26-t1', 1, {
      offeredPad: {
        turn: 1,
        choices: [LIT_T1],
        chips: [{ label: LIT_T1, actionId: LIT_T1_CHIP, kind: 'origin', slotCategory: 'talk' }],
      },
      openingEstablishment: { pending: ['claim'], answers: {}, complete: false, sceneWritten: false },
    } as unknown as Partial<GameState>);
    const steps = parsePlayerSteps(LIT_T1, sheetContextFromState(start)).steps;
    expect(steps.some((step) => step.action === 'deceive')).toBe(false);
    expect(parsePlayerIntent(LIT_T1, start).kind).not.toBe('talk');
    expect(typedLineActionId(start, LIT_T1)).not.toBe('typed:deceive');
    const sealed = sealSettledTurn(start, LIT_T1, { actionId: LIT_T1_CHIP });
    expect(sealed.kind).not.toBe('ask');
    expect(sealed.speech?.addressee ?? null).toBeNull();
  });
});

describe('Pass 26 Suite F — System readout block and writer trace', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('LitRPG System readout is one complete block with level and no prose duplication', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(26001));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const start = litrpgRoad('p26-sys', 12);
    const next = await resolveTurnHeadless(start, settings(), 'Check my system panel.', { dryRun: false, typed: true });
    const page = lastGm(next);
    expect(next.completedEvent?.settledTurn?.kind).toBe('system-read');
    expect(page).toMatch(/Level 2/);
    expect(page.match(/Level 2/g)?.length ?? 0).toBe(1);
    expect(page).toMatch(/HP 18\/31/);
    expect(page).not.toMatch(TRY_AGAIN);
  });

  it('writer rejection logs the raw reply and the exact reason without leaking into prose', async () => {
    const hall = rpgHall('p26-trace', 3);
    const packet = buildCompletedEventPacket(hall, STORY_T56, { typed: true });
    const seen: Array<{ type: string; message: string; data?: unknown }> = [];
    const spy = vi.spyOn(debugLogger, 'record').mockImplementation((type, message, data) => {
      seen.push({ type, message, data });
    });
    const rendered = renderWriterDraft(T89_FRAGMENT, hall, packet);
    spy.mockRestore();
    expect(rendered.prose).toBe('');
    const hit = seen.find((row) => /reject/i.test(row.message) || /WRITER/i.test(row.type));
    expect(hit).toBeTruthy();
    expect(JSON.stringify(hit?.data ?? {})).toMatch(/speaker_tok/);
    expect(JSON.stringify(hit?.data ?? {})).toMatch(/incomplete|protocol|wire|complete/i);
  });

  it('scrubber keeps mid-sentence articles instead of cutting blocking the way', () => {
    const hall = rpgHall('p26-scrub', 3);
    const packet = buildCompletedEventPacket(hall, 'Look around.', { typed: true });
    const page = finalizeWriterPage(
      { ...hall, completedEvent: packet },
      'A cart stood in the lane, blocking the way. Hale watched the way ahead for and the space beyond.',
      'Look around.',
    );
    expect(page).toMatch(/blocking the way/i);
    expect(page).toMatch(/watched the way/i);
    expect(page).not.toMatch(/blocking way/i);
    expect(page).not.toMatch(/watching way/i);
    expect(page).toMatch(/for and the space/i);
  });
});
