/**
 * Pass 25 — one action plan, receipt-driven settlement, closed writer acceptance,
 * conversational obligations, and typed role/language rendering.
 * Offline writer double only — no OpenRouter calls.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings, createInitialState } from '../game/defaults';
import { clampSystemHousing } from '../game/systemHousing';
import {
  craftProductFromClause,
  parsePlayerIntent,
  parsePlayerSteps,
  sheetContextFromState,
} from '../game/intentParser';
import {
  buildCompletedEventPacket,
  resolveActionIdFromState,
  typedLineActionId,
} from '../game/completedEventPacket';
import { sealSettledTurn, settledTurnOwnsPacket } from '../game/turnPrimaryEvent';
import { prepareWriterInputWithTownsfolk } from '../game/townsfolk';
import { classifySocialSkillAttempt } from '../game/socialSkillAttempt';
import { resolveStoryCraftTurn, roomHasForge } from '../game/storyCraft';
import { buildSealedManifest } from '../game/sealedManifest';
import { resolveTurnHeadless } from '../game/resolveTurn';
import { enableAutoplayTestLab } from '../game/testLab';
import { setActiveSubscriptionTier } from '../game/subscriptionTiers';
import { pinDice } from '../game/seededRng';
import { mulberry32 } from '../game/fatePick';
import { applyTabletopSheet, resolveSheet } from '../game/tabletop/characterBuild';
import { DEFAULT_HOUSE_RULES } from '../game/rules/houseRules';
import { commitTravel } from '../game/travelJourney';
import {
  acceptTokenOrLedgerStory,
  extractTokenCandidates,
  stripStrayAtWords,
} from '../game/tokenProse';
import { readWireBeat } from '../game/tokenBeatSchema';
import {
  renderWriterDraft,
  runWriterTurn,
  runWriterTurnWithFightRetry,
  validateWriterDraft,
} from '../game/writerTurn';
import { spokenLinesCoverObligations } from '../game/talkEnvelope';
import type { GameState, Settings } from '../game/types';

vi.mock('../game/aiService', async (orig) => (await import('./replayBank/writerQueue')).mockAiService(await orig()));

const T24_TRAVEL = 'Travel toward Spire Coin Exchange';
const T24_CHIP = 'exit:as-hub-coin:travel';
const T27_ATTACK = 'I challenge whatever is guarding this part of Spire Coin Exchange and strike first, going all out.';
const T9_DRAW = 'I draw my weapon and attack the nearest monster, striking hard and pressing the fight.';
const T69_REPAIR = 'I repair a dented shield or a broken tool for Rhea Fenwick at the forge.';
const T99_LOOKBACK = 'I look back over everything since the road to Embercourt: the forge, the smith who taught me, what I made, and whether I am a blacksmith yet.';
const T94_CHECK = 'I check what smithing skill I have gained, what I have forged, and how Lisle Moss regards me now.';
const T3_ASK = 'Ask Lisle Moss where the blacksmith is and where the forge is.';
const T7_ASK = 'Ask Nessa how to reach the smithy and whether apprenticeship is available.';
const T19_ASK = 'Ask Rhea Fenwick where I can buy iron and coal, and what they cost.';
const T44_ASK = 'Ask Kellan Hart how my smithing is progressing and what I still need.';
const T64_OFFER = 'I offer to sell the knife to Kellan Hart and ask what it is worth.';
const T82_POINT = 'Point me at the strongest thing on this floor.';
const T24_OFFER = 'I promise Zora Underhill that I will help find the missing herbalist.';
const T89_FRAGMENT = '"speaker_tok":null}],"proposals":[],"newPlaces":[]}';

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
      present: ['Lisle Moss', 'Rhea Fenwick', 'Kellan Hart', 'Nessa'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [
      { npcId: 'lisle-moss', npcName: 'Lisle Moss', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'rhea-fenwick', npcName: 'Rhea Fenwick', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'kellan-hart', npcName: 'Kellan Hart', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'nessa', npcName: 'Nessa', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Ash Hall', met: true },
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
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Zora Underhill'], props: [], lastBeat: '', updatedTurn: turn },
    npcMemories: [
      { npcId: 'zora-underhill', npcName: 'Zora Underhill', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
    ],
    currentLocation: 'Greyhollow Inn',
    ...over,
  } as GameState;
}

describe('Pass 25 Suite A — action planning and settlement', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('A1 LitRPG T24 travel chip containing Exchange stays travel, never Barter', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(25024));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const start = litrpgRoad('p25-t24', 24, {
      currentLocation: 'Spire Gate Plaza',
      offeredPad: {
        turn: 24,
        choices: [T24_TRAVEL],
        chips: [{ label: T24_TRAVEL, actionId: T24_CHIP, kind: 'exit', slotCategory: 'move' }],
      },
    } as Partial<GameState>);
    expect(resolveActionIdFromState(start, T24_TRAVEL)).toBe(T24_CHIP);
    const steps = parsePlayerSteps(T24_TRAVEL, sheetContextFromState(start)).steps;
    expect(steps).toHaveLength(1);
    expect(steps[0]?.action).toBe('move');
    expect(steps[0]?.deal).toBeFalsy();
    expect(steps[0]?.destination ?? '').toMatch(/Spire Coin Exchange|as-hub-coin/i);
    expect(classifySocialSkillAttempt(start, T24_TRAVEL)).toBeNull();
    const sealed = sealSettledTurn(start, T24_TRAVEL, { actionId: T24_CHIP });
    expect(sealed.kind).toBe('travel');
    expect(settledTurnOwnsPacket(sealed.kind)).toBe(true);
    expect(sealed.speech).toBeUndefined();
    expect(sealed.fact ?? '').not.toMatch(/offer/i);
    const prepared = prepareWriterInputWithTownsfolk(start, T24_TRAVEL, { typed: false });
    expect(prepared.packet.actionId).toBe(T24_CHIP);
    expect(prepared.packet.settledTurn?.kind).toBe('travel');
    expect(prepared.packet.talkContext ?? '').toBe('');
    expect(prepared.writerFacing).not.toMatch(/\bTALK:/);
    const traveled = commitTravel(start, T24_TRAVEL);
    expect(traveled.outcome).toBe('set out');
    expect(traveled.state.journey?.to).toMatch(/Spire Coin Exchange/);
    expect(traveled.state.journey?.legsDone).toBe(1);
    expect(traveled.state.journey?.legsTotal).toBe(2);
    expect((traveled.state.worldHour ?? 0) - (start.worldHour ?? 0)).toBeCloseTo(0.5);
    const next = await resolveTurnHeadless(start, settings(), T24_TRAVEL, { dryRun: false, typed: false });
    expect(next.completedEvent?.actionId).toBe(T24_CHIP);
    expect(next.completedEvent?.settledTurn?.kind).toBe('travel');
    expect((next.lastCheckResult?.label ?? '')).not.toMatch(/Barter/i);
    expect(next.completedEvent?.talkContext ?? '').toBe('');
    expect(next.sealedManifest?.gist ?? '').not.toMatch(/offer/i);
    expect(next.sealedManifest?.gist ?? '').toMatch(/Spire Coin Exchange|journey|set out|still ahead/i);
    expect(lastGm(next)).not.toMatch(/made the offer/i);
    expect(lastGm(next)).not.toMatch(/Barter/i);
  });

  it.each([
    ['no hostile', false],
    ['hostile present', true],
  ] as const)('A2 LitRPG T27 combat at Spire Coin Exchange is attack (%s)', { timeout: 90_000 }, async (_label, hostile) => {
    pinDice(mulberry32(25027));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const start = litrpgRoad('p25-t27', 27, {
      currentLocation: 'Spire Coin Exchange',
      activeEncounter: hostile
        ? { name: 'Ash Guard', hp: 12, maxHp: 12, level: 2, armorClass: 12 }
        : undefined,
      sceneFacts: {
        crowd: 'sparse',
        noise: 'quiet',
        present: hostile ? ['Ash Guard'] : [],
        props: [],
        lastBeat: '',
        updatedTurn: 27,
      },
    } as Partial<GameState>);
    const steps = parsePlayerSteps(T27_ATTACK, sheetContextFromState(start)).steps;
    expect(steps.some((step) => step.action === 'deal')).toBe(false);
    expect(steps.filter((step) => step.action === 'attack')).toHaveLength(1);
    expect(classifySocialSkillAttempt(start, T27_ATTACK)).toBeNull();
    const sealed = sealSettledTurn(start, T27_ATTACK);
    expect(sealed.kind).toBe('attack');
    expect(sealed.actionId).toMatch(/typed:attack/);
    expect(sealed.speech).toBeUndefined();
    expect(sealed.fact ?? '').not.toMatch(/offer/i);
    if (!hostile) expect(sealed.fact ?? '').toMatch(/no hostile/i);
    const prepared = prepareWriterInputWithTownsfolk(start, T27_ATTACK, { typed: true });
    expect(prepared.packet.actionId ?? '').toMatch(/typed:attack/);
    expect(prepared.packet.talkContext ?? '').toBe('');
    const next = await resolveTurnHeadless(start, settings(), T27_ATTACK, { dryRun: false, typed: true });
    expect(next.completedEvent?.settledTurn?.kind).toBe('attack');
    expect((next.lastCheckResult?.label ?? '')).not.toMatch(/Barter/i);
    expect(lastGm(next)).not.toMatch(/made the offer/i);
  });

  it('A3 LitRPG T9 draw weapon is attack preparation, never item use', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(25009));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const start = litrpgRoad('p25-t9', 9);
    const steps = parsePlayerSteps(T9_DRAW, sheetContextFromState(start)).steps;
    expect(steps.some((step) => step.action === 'use_item')).toBe(false);
    expect(steps.filter((step) => step.action === 'attack')).toHaveLength(1);
    expect(steps.some((step) => /road between places/i.test(step.target ?? ''))).toBe(false);
    expect(parsePlayerIntent('I draw my weapon', start).kind).not.toBe('use_item');
    const sealed = sealSettledTurn(start, T9_DRAW);
    expect(sealed.kind).toBe('attack');
    expect(sealed.fact ?? '').not.toMatch(/used an item|healing|draught/i);
    expect(sealed.fact ?? '').toMatch(/no hostile|does not land|attack/i);
    const next = await resolveTurnHeadless(start, settings(), T9_DRAW, { dryRun: false, typed: true });
    expect(next.completedEvent?.settledTurn?.kind).toBe('attack');
    expect(next.inventory?.find((item) => /Minor Healing Draught/i.test(item.name))?.quantity).toBe(3);
    expect(next.completedEvent?.consumedItem ?? '').toBe('');
    expect(lastGm(next)).not.toMatch(/draught|drank|used an item/i);
  });

  it('A4 Story RPG T69 repair at the forge stays a craft of the dented shield', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(25069));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const hall = rpgHall('p25-t69', 69);
    expect(roomHasForge(hall)).toBe(false);
    const steps = parsePlayerSteps(T69_REPAIR, sheetContextFromState(hall)).steps;
    expect(steps.some((step) => step.action === 'craft')).toBe(true);
    expect(steps.some((step) => step.action === 'talk' || step.action === 'ask_about')).toBe(false);
    expect(craftProductFromClause(T69_REPAIR, sheetContextFromState(hall).items) ?? '').toMatch(/dented shield/i);
    expect(steps.find((step) => step.action === 'craft')?.target ?? '').toMatch(/dented shield/i);
    const craft = resolveStoryCraftTurn(hall, T69_REPAIR);
    expect(craft).not.toBeNull();
    expect(craft?.state.craftAttempt?.itemName ?? '').toMatch(/dented shield/i);
    const sealed = sealSettledTurn(hall, T69_REPAIR);
    expect(sealed.kind).toBe('craft');
    expect(settledTurnOwnsPacket('other')).toBe(true);
    const manifest = buildSealedManifest(hall, T69_REPAIR);
    expect(manifest.gist).not.toMatch(/vigil|SOCIAL CRISIS/i);
    expect(manifest.gist).toMatch(/dented shield|repair|forge/i);
    const next = await resolveTurnHeadless(hall, settings(), T69_REPAIR, { dryRun: false, typed: true });
    expect(next.completedEvent?.settledTurn?.kind).toBe('craft');
    expect(next.inventory?.some((item) => /shield/i.test(item.name))).toBe(false);
    expect(lastGm(next)).toMatch(/dented shield/i);
    expect(lastGm(next)).not.toMatch(/SOCIAL CRISIS/);

    const forge = rpgHall('p25-t69-forge', 69, {
      currentLocation: 'Village smithy',
      inventory: [{ id: 'shield', name: 'dented shield', quantity: 1, rarity: 'Common' }],
      sceneFacts: {
        crowd: 'sparse',
        noise: 'quiet',
        present: ['Rhea Fenwick'],
        props: ['forge', 'anvil'],
        lastBeat: '',
        updatedTurn: 69,
      },
    });
    expect(roomHasForge(forge)).toBe(true);
    const repaired = resolveStoryCraftTurn(forge, T69_REPAIR);
    expect(repaired).not.toBeNull();
    expect(repaired?.state.craftAttempt?.itemName ?? '').toMatch(/dented shield/i);
    expect(repaired?.state.craftAttempt?.succeeded).toBe(true);
  });

  it('A5 Story RPG T99 retrospective smithing query is a state read, never craft', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(25099));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const hall = rpgHall('p25-t99', 99);
    const steps = parsePlayerSteps(T99_LOOKBACK, sheetContextFromState(hall)).steps;
    expect(steps.some((step) => step.action === 'craft')).toBe(false);
    expect(craftProductFromClause(T99_LOOKBACK, [])).toBeNull();
    expect(steps.some((step) => /who taught me/i.test(step.target ?? ''))).toBe(false);
    expect(resolveStoryCraftTurn(hall, T99_LOOKBACK)).toBeNull();
    const sealed = sealSettledTurn(hall, T99_LOOKBACK);
    expect(['status-read', 'system-read']).toContain(sealed.kind);
    expect(sealed.craft).toBeUndefined();
    expect(sealed.fact ?? '').not.toMatch(/who taught me|not forged/i);
    const next = await resolveTurnHeadless(hall, settings(), T99_LOOKBACK, { dryRun: false, typed: true });
    expect(next.craftAttempt).toBeFalsy();
    expect(lastGm(next)).not.toMatch(/who taught me/i);
    expect(lastGm(next)).not.toMatch(/no forge here/i);
  });

  it.each([true, false])('A6 Story RPG T94 personal check is a state read (Lisle present=%s)', { timeout: 90_000 }, async (present) => {
    pinDice(mulberry32(25094));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const hall = rpgHall('p25-t94', 94, {
      sceneFacts: {
        crowd: 'sparse',
        noise: 'quiet',
        present: present ? ['Lisle Moss'] : [],
        props: [],
        lastBeat: '',
        updatedTurn: 94,
      },
      npcMemories: present
        ? [{ npcId: 'lisle-moss', npcName: 'Lisle Moss', disposition: 'neutral', facts: [], lastSeenTurn: 94, location: 'Ash Hall', met: true }]
        : [{ npcId: 'lisle-moss', npcName: 'Lisle Moss', disposition: 'neutral', facts: [], lastSeenTurn: 90, location: 'Village smithy', met: true }],
    });
    const steps = parsePlayerSteps(T94_CHECK, sheetContextFromState(hall)).steps;
    expect(steps.some((step) => step.action === 'talk' || step.action === 'ask_about' || step.action === 'deal')).toBe(false);
    expect(typedLineActionId(hall, T94_CHECK)).not.toBe('typed:talk');
    const sealed = sealSettledTurn(hall, T94_CHECK);
    expect(['status-read', 'system-read']).toContain(sealed.kind);
    expect(settledTurnOwnsPacket(sealed.kind)).toBe(true);
    if (present) expect(sealed.speech?.addressee ?? null).toBe('Lisle Moss');
    else expect(sealed.speech?.addressee ?? null).toBeNull();
    const prepared = prepareWriterInputWithTownsfolk(hall, T94_CHECK, { typed: true });
    if (!present) expect(prepared.packet.talkContext ?? '').toBe('');
    expect(prepared.packet.actionId ?? '').not.toMatch(/typed:talk/);
    const manifest = buildSealedManifest(hall, T94_CHECK);
    expect(manifest.gist).not.toMatch(/SOCIAL CRISIS|vigil/i);
    const next = await resolveTurnHeadless(hall, settings(), T94_CHECK, { dryRun: false, typed: true });
    if (!present) expect(next.completedEvent?.talkContext ?? '').toBe('');
    expect(next.completedEvent?.actionId ?? '').not.toMatch(/typed:talk/);
    expect(lastGm(next)).not.toMatch(/price/i);
  });
});

describe('Pass 25 Suite B — conversational obligations', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it.each([
    [T3_ASK, 'Lisle Moss', [/blacksmith/i, /forge/i]],
    [T7_ASK, 'Nessa', [/smithy/i, /apprentice/i]],
    [T19_ASK, 'Rhea Fenwick', [/iron/i, /coal/i]],
    [T44_ASK, 'Kellan Hart', [/smith/i, /need|remain/i]],
    [T82_POINT, 'Dara Linden', [/strongest/i]],
  ] as const)('%s binds %s and records answer obligations', { timeout: 90_000 }, async (line, who, subjects) => {
    pinDice(mulberry32(25003));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const hall = line === T82_POINT
      ? litrpgRoad('p25-t82', 82, {
        currentLocation: 'Floor 2 Stair',
        sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Dara Linden'], props: [], lastBeat: '', updatedTurn: 82 },
        npcMemories: [{ npcId: 'dara-linden', npcName: 'Dara Linden', disposition: 'neutral', facts: [], lastSeenTurn: 82, location: 'Floor 2 Stair', met: true }],
        companions: [{ id: 'dara-linden', name: 'Dara Linden', type: 'party', role: 'companion', hp: 12, maxHp: 12, maintenanceCost: '', assignment: '', notes: '' }],
      } as Partial<GameState>)
      : rpgHall('p25-ask', 3);
    const prepared = prepareWriterInputWithTownsfolk(hall, line, { typed: true });
    expect(prepared.packet.settledTurn?.speech?.addressee).toBe(who);
    expect(prepared.packet.settledTurn?.speech?.question).toBe(true);
    const obligations = prepared.packet.settledTurn?.speech?.obligations ?? [];
    expect(obligations.length).toBeGreaterThan(0);
    expect(obligations.every((row) => row.respondent === who)).toBe(true);
    for (const subject of subjects) {
      expect(obligations.map((row) => row.subject).join(' ')).toMatch(subject);
    }
    expect(prepared.packet.talkContext ?? '').toMatch(new RegExp(`ADDRESSEE:\\s*${who}`));
    expect(prepared.packet.talkContext ?? '').toMatch(/OBLIGATION|spoken answer|SETTLED ANSWER/i);
  });

  it('T64 offer and appraisal both survive, and a missing knife is not swapped for the Hand Axe', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(25064));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const hall = rpgHall('p25-t64', 64);
    const prepared = prepareWriterInputWithTownsfolk(hall, T64_OFFER, { typed: true });
    expect(prepared.packet.settledTurn?.kind).toBe('offer');
    expect(prepared.packet.settledTurn?.speech?.addressee).toBe('Kellan Hart');
    expect(prepared.packet.settledTurn?.speech?.question).toBe(true);
    const obligations = prepared.packet.settledTurn?.speech?.obligations ?? [];
    expect(obligations.some((row) => /worth|price|apprais/i.test(row.subject))).toBe(true);
    expect(prepared.packet.settledTurn?.targets.join(' ') ?? '').not.toMatch(/Hand Axe/i);
    expect(prepared.writerFacing).not.toMatch(/sell the Hand Axe|offer(?:ed)? the Hand Axe|Hand Axe is worth/i);
    const next = await resolveTurnHeadless(hall, settings(), T64_OFFER, { dryRun: false, typed: true });
    expect(next.inventory?.some((item) => /Hand Axe/i.test(item.name))).toBe(true);
    expect(next.completedEvent?.settledTurn?.speech?.addressee).toBe('Kellan Hart');
  });

  it('controlled writer beats fail unless the addressed NPC gives a grounded spoken answer', () => {
    const hall = rpgHall('p25-beats', 3);
    const packet = buildCompletedEventPacket(hall, T3_ASK, { typed: true });
    const whoTok = (packet.refEnum ?? []).find((row) => /Lisle Moss/i.test(row.display))?.tok ?? 't1';
    const otherTok = (packet.refEnum ?? []).find((row) => /Rhea Fenwick/i.test(row.display))?.tok ?? 't2';
    const beat = (speaker: string, text: string) => JSON.stringify({
      refs: [
        { tok: whoTok, id: `npc:lisle-moss`, use: 'speaker' },
        { tok: otherTok, id: `npc:rhea-fenwick`, use: 'actor' },
      ],
      lines: [
        { fn: 'place', text: 'The hall stayed cold and quiet.', speaker_tok: null },
        { fn: 'speech', text, speaker_tok: speaker },
        { fn: 'hook', text: 'Ash ticked in the empty grate.', speaker_tok: null },
      ],
    });
    const drafts = [
      beat(whoTok, ''),
      JSON.stringify({
        refs: [{ tok: whoTok, id: 'npc:lisle-moss', use: 'speaker' }],
        lines: [
          { fn: 'place', text: 'The hall stayed cold and quiet.', speaker_tok: null },
          { fn: 'react', text: 'Lisle Moss looked up and said nothing.', speaker_tok: null },
          { fn: 'hook', text: 'Ash ticked in the empty grate.', speaker_tok: null },
        ],
      }),
      beat(whoTok, 'Where is the blacksmith and where is the forge?'),
      beat(otherTok, 'The blacksmith works beside the east forge.'),
      beat(whoTok, 'Why do you ask me that?'),
      beat(whoTok, 'The blacksmith is here.'),
      beat(whoTok, 'The blacksmith works iron by the river, and the forge sits in the smithy yard.'),
    ];
    const accepted = drafts.map((raw) => renderWriterDraft(raw, { ...hall, completedEvent: packet }, packet));
    const check = {
      state: { ...hall, completedEvent: packet },
      playerInput: T3_ASK,
      intent: parsePlayerIntent(T3_ASK, hall),
      engineFact: packet.settledTurn?.fact ?? T3_ASK,
      previousGm: '',
    };
    expect(accepted.slice(0, 6).every((draft) => {
      if (!draft.prose) return true;
      return validateWriterDraft(draft.prose, { ...check, speech: draft.speech }).some((issue) => issue.mandatory)
        || !spokenLinesCoverObligations(draft.speech ?? [], packet, draft.prose);
    })).toBe(true);
    expect(accepted[6]?.prose).toMatch(/Lisle Moss/i);
    expect(accepted[6]?.prose).toMatch(/blacksmith|forge|smithy/i);
    expect(spokenLinesCoverObligations(accepted[6]?.speech ?? [], packet, accepted[6]?.prose ?? '')).toBe(true);
  });

  it('retry exhaustion publishes an engine-owned grounded answer, never an unanswered draft', async () => {
    const hall = rpgHall('p25-fallback', 3);
    const packet = buildCompletedEventPacket(hall, T3_ASK, { typed: true });
    const done = await runWriterTurnWithFightRetry({
      firstRaw: T89_FRAGMENT,
      packet,
      check: draftCheck(hall, T3_ASK),
      rewrite: async () => T89_FRAGMENT,
    });
    expect(done.prose).toMatch(/Lisle Moss/i);
    expect(done.prose).toMatch(/blacksmith|forge|does not know|Village smithy/i);
    expect(done.prose).not.toMatch(/answered from what they knew|I can speak to|The answer stayed with the question/i);
    expect(done.prose).not.toMatch(/speaker_tok|proposals|newPlaces/);
    expect(done.prose).not.toBe(T89_FRAGMENT);
  });
});

describe('Pass 25 Suite C — structured-output isolation', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('T89 truncated JSON never becomes prose, salvage, or a published page', async () => {
    const hall = rpgHall('p25-t89', 89);
    const packet = buildCompletedEventPacket(hall, 'Look around', { typed: true });
    expect(() => JSON.parse(T89_FRAGMENT)).toThrow();
    expect(readWireBeat(T89_FRAGMENT)).toBeNull();
    expect(extractTokenCandidates(T89_FRAGMENT).some((cand) => cand.includes('speaker_tok'))).toBe(false);
    const accepted = acceptTokenOrLedgerStory(T89_FRAGMENT, hall, packet, { lenient: true, noLedgerFallback: true });
    expect(accepted.prose).toBe('');
    expect(renderWriterDraft(T89_FRAGMENT, hall, packet).prose).toBe('');
    const turn = runWriterTurn({
      firstRaw: T89_FRAGMENT,
      packet,
      check: draftCheck(hall, 'Look around'),
    });
    expect(turn.prose).not.toMatch(/speaker_tok|proposals|newPlaces/);
    const done = await runWriterTurnWithFightRetry({
      firstRaw: T89_FRAGMENT,
      packet,
      check: draftCheck(hall, 'Look around'),
      rewrite: async () => T89_FRAGMENT,
    });
    expect(done.prose).not.toMatch(/speaker_tok|proposals|newPlaces/);
    expect(done.prose === '' || done.prose.length >= 24).toBe(true);
  });

  it('truncated or invalid WireBeat prefixes and suffixes never publish', () => {
    const hall = rpgHall('p25-trunc', 89);
    const packet = buildCompletedEventPacket(hall, 'Look around', { typed: true });
    const valid = JSON.stringify({
      refs: [{ tok: 't1', id: 'here', use: 'place' }],
      lines: [
        { fn: 'place', text: 'The hall stayed cold and quiet.', speaker_tok: null },
        { fn: 'action', text: 'Jax looked around the empty benches.', speaker_tok: null },
        { fn: 'hook', text: 'Ash ticked in the empty grate.', speaker_tok: null },
      ],
    });
    const samples = [
      ...Array.from({ length: 8 }, (_, i) => valid.slice(0, 12 + i * 7)),
      ...Array.from({ length: 8 }, (_, i) => valid.slice(10 + i * 5)),
      valid.slice(1),
      valid.slice(0, -1),
      `${valid}{"proposals":[]}`,
      JSON.stringify({ refs: [], lines: [{ fn: 'speech', text: 'Hello there.', speaker_tok: 'missing' }] }),
    ];
    for (const raw of samples) {
      const accepted = acceptTokenOrLedgerStory(raw, hall, packet, { lenient: true, noLedgerFallback: true });
      if (!readWireBeat((() => { try { return JSON.parse(raw); } catch { return null; } })())) {
        expect(accepted.prose, raw.slice(0, 40)).toBe('');
      }
      expect(accepted.prose).not.toMatch(/speaker_tok|proposals|newPlaces/);
    }
  });
});

describe('Pass 25 Suite D — tabletop roles and language rendering', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('D1 T24 offer to Zora about the missing herbalist keeps Zora as recipient', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(25124));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const start = tabletopReady('p25-offer', 24, {
      npcMemories: [
        { npcId: 'zora-underhill', npcName: 'Zora Underhill', disposition: 'neutral', facts: [], lastSeenTurn: 24, location: 'Greyhollow Inn', met: true },
        { npcId: 'ghost-herbalist', npcName: 'Missing Herbalist', disposition: 'neutral', facts: [], lastSeenTurn: 1, met: true },
      ],
    });
    const sealed = sealSettledTurn(start, T24_OFFER);
    expect(sealed.kind).toBe('offer');
    expect(sealed.speech?.addressee).toBe('Zora Underhill');
    expect(sealed.speech?.missingRecipients).toBe(false);
    expect(sealed.fact ?? '').not.toMatch(/No villagers|Nobody is present|was present to answer|offered a trade/i);
    const next = await resolveTurnHeadless(start, settings(), T24_OFFER, { dryRun: false, typed: true });
    expect(next.completedEvent?.settledTurn?.speech?.addressee).toBe('Zora Underhill');
    expect(lastGm(next)).toMatch(/Zora Underhill/);
    expect(lastGm(next)).not.toMatch(/No villagers are here|was present to answer|offered a trade/i);

    const zoraGone = tabletopReady('p25-offer-gone', 24, {
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Missing Herbalist'], props: [], lastBeat: '', updatedTurn: 24 },
      npcMemories: [
        { npcId: 'zora-underhill', npcName: 'Zora Underhill', disposition: 'neutral', facts: [], lastSeenTurn: 20, location: 'Old Mill', met: true },
        { npcId: 'ghost-herbalist', npcName: 'Missing Herbalist', disposition: 'neutral', facts: [], lastSeenTurn: 24, location: 'Greyhollow Inn', met: true },
      ],
    });
    const blocked = sealSettledTurn(zoraGone, T24_OFFER);
    expect(blocked.kind).toBe('offer');
    expect(blocked.speech?.missingRecipients).toBe(true);
    expect(blocked.speech?.addressee ?? null).toBeNull();
  });

  it('D2 T61 loot realization rejects foreign script and uses a grammatical armor noun', () => {
    const start = tabletopReady('p25-loot', 61, {
      inventory: [
        { id: 'armor', name: 'Leather Armor', quantity: 1, rarity: 'Common', itemType: 'armor' },
        { id: 'bow', name: 'Light Crossbow', quantity: 1, rarity: 'Common', itemType: 'weapon' },
        { id: 'scim', name: 'Scimitar', quantity: 1, rarity: 'Common', itemType: 'weapon' },
      ],
    });
    const packet = buildCompletedEventPacket(start, 'I attack', { typed: true, loot: ['Leather Armor', 'Light Crossbow', 'Scimitar'] });
    const foreign = JSON.stringify({
      refs: [{ tok: 't1', id: 'here', use: 'place' }],
      lines: [
        { fn: 'place', text: 'The inn stayed dim after the fight.', speaker_tok: null },
        { fn: 'action', text: 'Jax took the قبضه of the fallen blade.', speaker_tok: null },
        { fn: 'hook', text: 'A leather armor lay beside the Light Crossbow.', speaker_tok: null },
      ],
    });
    const accepted = acceptTokenOrLedgerStory(foreign, start, packet, { lenient: true, noLedgerFallback: true });
    expect(accepted.prose).not.toMatch(/قبضه/);
    expect(accepted.prose).not.toMatch(/\bA leather armor\b/);
    const named = JSON.stringify({
      refs: [{ tok: 't1', id: 'here', use: 'place' }],
      lines: [
        { fn: 'place', text: 'The inn stayed dim after the fight.', speaker_tok: null },
        { fn: 'action', text: 'Jax greeted Zora Underhill and lifted the leather armor.', speaker_tok: null },
        { fn: 'hook', text: 'The Light Crossbow rested by the door.', speaker_tok: null },
      ],
    });
    const ok = acceptTokenOrLedgerStory(named, start, packet, { lenient: true, noLedgerFallback: true });
    expect(ok.prose === '' || /leather armor/i.test(ok.prose)).toBe(true);
  });

  it('D3 unresolved @? possessives never become empty owner spans', () => {
    const hall = rpgHall('p25-at', 94);
    const packet = buildCompletedEventPacket(hall, 'Look around', { typed: true });
    expect(stripStrayAtWords("and @?'s crew")).toMatch(/@\?/);
    const raw = JSON.stringify({
      refs: [{ tok: 't1', id: 'here', use: 'place' }],
      lines: [
        { fn: 'place', text: 'The hall stayed cold and quiet.', speaker_tok: null },
        { fn: 'action', text: "Jax watched @?'s crew by the door.", speaker_tok: null },
        { fn: 'hook', text: 'Ash ticked in the empty grate.', speaker_tok: null },
      ],
    });
    const accepted = acceptTokenOrLedgerStory(raw, hall, packet, { lenient: true, noLedgerFallback: true });
    expect(accepted.prose).not.toMatch(/and 's crew/);
    expect(accepted.prose).not.toMatch(/@\?'s crew/);
    const missing = JSON.stringify({
      refs: [{ tok: 't9', id: 'npc:does-not-exist', use: 'actor' }],
      lines: [
        { fn: 'place', text: 'The hall stayed cold and quiet.', speaker_tok: null },
        { fn: 'action', text: "Jax watched @t9's crew by the door.", speaker_tok: null },
        { fn: 'hook', text: 'Ash ticked in the empty grate.', speaker_tok: null },
      ],
    });
    const gone = acceptTokenOrLedgerStory(missing, hall, packet, { lenient: true, noLedgerFallback: true });
    expect(gone.prose).not.toMatch(/'s crew/);
  });

  it('D4 unresolved flee targets never publish a missing opponent span', () => {
    const start = tabletopReady('p25-flee', 60, {
      activeEncounter: { name: 'Bandit', hp: 8, maxHp: 8, level: 1, armorClass: 12 },
    } as Partial<GameState>);
    const packet = buildCompletedEventPacket(start, 'Try to flee', { typed: true });
    const raw = JSON.stringify({
      refs: [{ tok: 't1', id: 'here', use: 'place' }],
      lines: [
        { fn: 'place', text: 'The inn doorway stood open to the street.', speaker_tok: null },
        { fn: 'action', text: 'Jax broke away from @? and got clear.', speaker_tok: null },
        { fn: 'hook', text: 'Boots scraped on the boards behind.', speaker_tok: null },
      ],
    });
    const accepted = acceptTokenOrLedgerStory(raw, start, packet, { lenient: true, noLedgerFallback: true });
    expect(accepted.prose).not.toMatch(/broke away from and got clear/);
    expect(accepted.prose).not.toMatch(/@\?/);
  });
});
