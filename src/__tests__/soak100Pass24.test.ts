/**
 * Pass 24 — non-talk acts stay typed, level-up slots stay clean System text,
 * and talk/read/persuasion keep the settled addressee and outcome.
 * Offline writer double only — no OpenRouter calls.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings, createInitialState } from '../game/defaults';
import { clampSystemHousing } from '../game/systemHousing';
import { parsePlayerIntent, parsePlayerSteps, sheetContextFromState } from '../game/intentParser';
import { typedLineActionId } from '../game/completedEventPacket';
import { sealSettledTurn } from '../game/turnPrimaryEvent';
import { prepareWriterInputWithTownsfolk } from '../game/townsfolk';
import { classifySocialSkillAttempt } from '../game/socialSkillAttempt';
import { resolveStoryCraftTurn, roomHasForge } from '../game/storyCraft';
import { unspentStatPoints } from '../game/rules/abilityPoints';
import { resolveTurnHeadless } from '../game/resolveTurn';
import { enableAutoplayTestLab } from '../game/testLab';
import { setActiveSubscriptionTier } from '../game/subscriptionTiers';
import { pinDice } from '../game/seededRng';
import { mulberry32 } from '../game/fatePick';
import { applyTabletopSheet, resolveSheet } from '../game/tabletop/characterBuild';
import { DEFAULT_HOUSE_RULES } from '../game/rules/houseRules';
import type { GameState, Settings } from '../game/types';

vi.mock('../game/aiService', async (orig) => (await import('./replayBank/writerQueue')).mockAiService(await orig()));

const REST = 'I catch my breath, drink a healing potion';
const REST_ONLY = 'I rest and recover';
const STRIKE = 'I strike the nearest foe';
const SWING_DARA = 'I swing at Dara Linden';
const TRAVEL = 'I travel toward the West Wall';
const REPAIR = 'I repair a dented shield or a broken tool for Rhea Fenwick';
const SELF_CHECK = 'I check myself';
const ASK_LISLE = 'Ask Lisle Moss whether the blacksmith can trade a forge job.';
const ASK_SEFA = 'Ask Sefa Coyne where I can buy iron and coal, and what it costs.';
const READ_BANDIT = 'Read Bandit';
const PERSUADE = 'I try to persuade the Bandit to let me pass';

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

function litrpgState(seed: string, turn: number, over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', 'litrpg', undefined, seed) as GameState;
  return {
    ...base,
    engineMode: 'litrpg',
    campaignBibleId: 'summoned-pact',
    currentLocation: 'Floor 2 Stair',
    turn,
    character: {
      ...base.character,
      name: 'Jax',
      level: 2,
      xp: 46,
      xpToNext: 187,
      mp: 12,
      maxMp: 12,
      classId: 'paladin',
      statAllocations: [],
      attributes: { STR: 14, DEX: 12, CON: 14, INT: 12, WIS: 10, CHA: 10 },
      hp: 18,
      maxHp: 31,
      namedSkills: [{ id: 'athletics', rank: 1, uses: 1, level: 1, xp: 0 }],
    },
    systemHousing: clampSystemHousing({
      housing: 'private_window',
      parts: { level: true, experience: true, health: true, power_pool: true, skills: true } as never,
    }),
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: {
      crowd: 'sparse',
      noise: 'quiet',
      present: ['Hale Oakley'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [{
      npcId: 'hale-oakley',
      npcName: 'Hale Oakley',
      disposition: 'neutral',
      facts: ['Hale watches the stair.'],
      lastSeenTurn: turn,
      location: 'Floor 2 Stair',
      met: true,
    }],
    inventory: [{ id: 'heal-pot', name: 'healing potion', quantity: 1, rarity: 'Common' }],
    ...over,
  } as GameState;
}

function rpgState(seed: string, turn: number, over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', 'rpg', undefined, seed) as GameState;
  return {
    ...base,
    engineMode: 'rpg',
    campaignBibleId: 'embercourt-oath',
    currentLocation: 'Ash Hall',
    turn,
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    places: [
      { id: 'ash-hall', name: 'Ash Hall', description: 'A cold hall with no forge.', kind: 'town' },
      { id: 'village-smithy', name: 'Village smithy', description: 'A working forge and anvil.', kind: 'town' },
    ],
    sceneFacts: {
      crowd: 'sparse',
      noise: 'quiet',
      present: ['Lisle Moss', 'Sefa Coyne', 'Rhea Fenwick'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [
      { npcId: 'lisle-moss', npcName: 'Lisle Moss', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'sefa-coyne', npcName: 'Sefa Coyne', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'rhea-fenwick', npcName: 'Rhea Fenwick', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Ash Hall', met: true },
    ],
    inventory: [{ id: 'iron', name: 'iron', quantity: 1, rarity: 'Common' }],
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
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Bandit', 'Mira Cole'], props: [], lastBeat: '', updatedTurn: turn },
    npcMemories: [
      { npcId: 'town-bandit', npcName: 'Bandit', disposition: 'hostile', facts: ['The Bandit watches the door.'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'mira-cole', npcName: 'Mira Cole', disposition: 'neutral', facts: ['Mira keeps the bar.'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
    ],
    currentLocation: 'Greyhollow Inn',
    ...over,
  } as GameState;
}

function assertNonTalk(state: GameState, line: string, kind: string): void {
  const prepared = prepareWriterInputWithTownsfolk(state, line, { typed: true });
  expect(typedLineActionId(state, line), line).not.toBe('typed:talk');
  expect(parsePlayerIntent(line, state).kind, line).not.toBe('talk');
  expect(prepared.packet.settledTurn?.kind, line).toBe(kind);
  expect(prepared.packet.actionId ?? '', line).not.toMatch(/typed:talk/);
  expect(prepared.packet.verb, line).not.toBe('spoke');
  expect(prepared.packet.outcome, line).not.toBe('spoke');
  expect(prepared.packet.talkContext ?? '', line).toBe('');
  expect(prepared.writerFacing, line).not.toMatch(/SOCIAL CRISIS/);
  expect(prepared.writerFacing, line).not.toMatch(/\bTALK:/);
}

describe('Pass 24 non-talk acts never settle as talk, barter, or social crisis', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it.each([
    [REST, 'use-item'],
    [REST_ONLY, 'rest'],
  ] as const)('%s settles as %s, never typed talk', { timeout: 90_000 }, async (line, kind) => {
    pinDice(mulberry32(24033));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const start = litrpgState('p24-rest', 33);
    const steps = parsePlayerSteps(line, sheetContextFromState(start)).steps;
    expect(steps.some((step) => step.action === 'use_item' || step.action === 'rest')).toBe(true);
    assertNonTalk(start, line, kind);
    const next = await resolveTurnHeadless(start, settings(), line, { dryRun: false, typed: true });
    expect(next.completedEvent?.settledTurn?.kind).toBe(kind);
    expect(next.completedEvent?.actionId ?? '').not.toMatch(/typed:talk/);
    expect(next.completedEvent?.verb).not.toBe('spoke');
    expect(next.completedEvent?.talkContext ?? '').toBe('');
    expect(lastGm(next)).not.toMatch(/Jax (?:spoke|put the question)/i);
    expect(lastGm(next)).not.toMatch(/SOCIAL CRISIS/);
  });

  it('an attack with no hostile present is a typed attack failure, never speech', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(24015));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const start = litrpgState('p24-strike', 15);
    expect(start.activeEncounter).toBeFalsy();
    assertNonTalk(start, STRIKE, 'attack');
    const sealed = sealSettledTurn(start, STRIKE);
    expect(sealed.kind).toBe('attack');
    expect(sealed.outcome).toBe('failure');
    expect(sealed.fact ?? '').toMatch(/no hostile/i);
    expect(sealed.targets.join(' ')).not.toMatch(/Hale Oakley/);
    const next = await resolveTurnHeadless(start, settings(), STRIKE, { dryRun: false, typed: true });
    expect(next.completedEvent?.settledTurn?.kind).toBe('attack');
    expect(next.completedEvent?.verb).not.toBe('spoke');
    expect(lastGm(next)).not.toMatch(/Jax (?:lifted their voice|spoke)/i);
    expect(lastGm(next)).not.toMatch(/You keep asking me what I saw/i);
  });

  it('a generic attack never redirects onto companion Dara Linden', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(24088));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const start = litrpgState('p24-dara', 88, {
      companions: [{
        id: 'dara-linden',
        name: 'Dara Linden',
        type: 'party',
        role: 'companion',
        hp: 12,
        maxHp: 12,
        maintenanceCost: '',
        assignment: '',
        notes: '',
      }],
      sceneFacts: {
        crowd: 'sparse',
        noise: 'quiet',
        present: ['Dara Linden', 'Hale Oakley'],
        props: [],
        lastBeat: '',
        updatedTurn: 88,
      },
    });
    const generic = sealSettledTurn(start, 'I attack');
    expect(generic.kind).toBe('attack');
    expect(generic.targets.join(' ')).not.toMatch(/Dara Linden/);
    const named = sealSettledTurn(start, SWING_DARA);
    expect(named.kind).toBe('attack');
    expect(named.outcome).not.toBe('success');
    expect(named.fact ?? '').toMatch(/Dara Linden/);
    expect(named.fact ?? '').toMatch(/not a hostile|companion|friendly/i);
    const prepared = prepareWriterInputWithTownsfolk(start, SWING_DARA, { typed: true });
    expect(prepared.packet.verb).not.toBe('spoke');
    expect(prepared.packet.talkContext ?? '').toBe('');
    const next = await resolveTurnHeadless(start, settings(), SWING_DARA, { dryRun: false, typed: true });
    expect(next.activeEncounter?.name ?? '').not.toMatch(/Dara Linden/);
    expect(next.completedEvent?.settledTurn?.kind).toBe('attack');
    expect(lastGm(next)).not.toMatch(/Jax (?:spoke|put the question)/i);
  });

  it('travel settles as move and never rolls Barter', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(24024));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const start = litrpgState('p24-travel', 24, {
      currentLocation: 'On the road between places',
      journey: {
        from: 'Cinderflow Road',
        to: 'West Wall',
        ground: 'On the road between places',
        terrain: 'road',
        legsTotal: 1,
        legsDone: 0,
        hoursPerLeg: 2,
        startedTurn: 23,
        encounter: null,
      },
    } as Partial<GameState>);
    expect(classifySocialSkillAttempt(start, TRAVEL)).toBeNull();
    assertNonTalk(start, TRAVEL, 'travel');
    const next = await resolveTurnHeadless(start, settings(), TRAVEL, { dryRun: false, typed: true });
    expect(next.completedEvent?.settledTurn?.kind).toBe('travel');
    expect((next.lastCheckResult?.label ?? '')).not.toMatch(/Barter/i);
    expect(lastGm(next)).not.toMatch(/Jax made the offer/i);
    expect(lastGm(next)).not.toMatch(/Barter/i);
  });

  it('Story RPG T69 repair settles a typed missing-forge receipt naming the dented shield', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(24069));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const hall = rpgState('p24-t69', 69);
    expect(roomHasForge(hall)).toBe(false);
    const steps = parsePlayerSteps(REPAIR, sheetContextFromState(hall)).steps;
    expect(steps.some((step) => step.action === 'craft')).toBe(true);
    expect(steps.find((step) => step.action === 'craft')?.target ?? '').toMatch(/^dented shield$/i);
    const craft = resolveStoryCraftTurn(hall, REPAIR);
    expect(craft).not.toBeNull();
    expect(craft?.state.craftAttempt?.itemName ?? '').toMatch(/^dented shield$/i);
    const prepared = prepareWriterInputWithTownsfolk(hall, REPAIR, { typed: true });
    expect(prepared.packet.settledTurn?.kind).toBe('craft');
    expect(prepared.packet.actionId ?? '').toMatch(/typed:craft/);
    expect(prepared.packet.verb).not.toBe('spoke');
    expect(prepared.packet.talkContext ?? '').toBe('');
    expect(prepared.writerFacing).not.toMatch(/SOCIAL CRISIS/);
    expect(prepared.writerFacing).toMatch(/dented shield/i);
    expect(prepared.writerFacing).not.toMatch(/I repair a dented shield or a broken tool/i);
    const next = await resolveTurnHeadless(hall, settings(), REPAIR, { dryRun: false, typed: true });
    expect(next.completedEvent?.settledTurn?.kind).toBe('craft');
    expect(next.completedEvent?.actionId ?? '').not.toMatch(/typed:talk/);
    expect(lastGm(next)).toMatch(/dented shield/i);
    expect(lastGm(next)).toMatch(/no forge here/i);
    expect(lastGm(next)).not.toMatch(/SOCIAL CRISIS/);
    expect(lastGm(next)).not.toMatch(/I repair a dented shield or a broken tool/i);
  });

  it('Story RPG T94 self-check stays observation, never barter or talk', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(24094));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const hall = rpgState('p24-t94', 94, {
      sceneFacts: {
        crowd: 'sparse',
        noise: 'quiet',
        present: ['Col'],
        props: [],
        lastBeat: '',
        updatedTurn: 94,
      },
      npcMemories: [{
        npcId: 'col',
        npcName: 'Col',
        disposition: 'neutral',
        facts: ['Col sells passage.'],
        lastSeenTurn: 94,
        location: 'Ash Hall',
        met: true,
      }],
    });
    expect(classifySocialSkillAttempt(hall, SELF_CHECK)).toBeNull();
    assertNonTalk(hall, SELF_CHECK, 'observe');
    const next = await resolveTurnHeadless(hall, settings(), SELF_CHECK, { dryRun: false, typed: true });
    expect(next.completedEvent?.settledTurn?.kind).toBe('observe');
    expect((next.lastCheckResult?.label ?? '')).not.toMatch(/Barter/i);
    expect(next.completedEvent?.talkContext ?? '').toBe('');
    expect(lastGm(next)).not.toMatch(/price/i);
  });
});

describe('Pass 24 LitRPG T98 level-up slots are clean System text', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('Walk on to level 3 prints System text without stray bangs or a duplicated skill name', { timeout: 120_000 }, async () => {
    pinDice(mulberry32(24098));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    let state = litrpgState('p24-t98', 96, {
      currentLocation: 'On the road between places',
      character: {
        ...litrpgState('p24-t98', 96).character,
        xp: 179,
        xpToNext: 187,
        hp: 16,
        maxHp: 32,
        namedSkills: [],
        skills: { thievery: 1 },
        skillsGrantedThrough: 2,
        statAllocations: [{ level: 2, bonus: { STR: 1 } }],
        attributes: { STR: 15, DEX: 12, CON: 14, INT: 12, WIS: 10, CHA: 10 },
      },
      journey: {
        from: 'Cinderflow Road',
        to: 'West Wall',
        ground: 'On the road between places',
        terrain: 'road',
        legsTotal: 1,
        legsDone: 0,
        hoursPerLeg: 2,
        startedTurn: 95,
        encounter: null,
      },
      quests: [{
        id: 'p24-west-wall',
        name: 'Reach West Wall',
        description: 'Reach West Wall.',
        status: 'active',
        type: 'main',
        objectives: [{ id: 'reach-west-wall', description: 'Reach West Wall', completed: false }],
      }],
    } as Partial<GameState>);
    state = await resolveTurnHeadless(state, settings(), 'Face the thugs', { dryRun: false, typed: true });
    state = await resolveTurnHeadless(state, settings(), 'Wait', { dryRun: false, typed: true });
    state = await resolveTurnHeadless(state, settings(), 'Walk on', { dryRun: false, typed: true });
    expect(state.character.level).toBe(3);
    expect(unspentStatPoints(state)).toBe(1);
    const slots = (state.completedEvent?.settledTurn?.pageSlots ?? []).join(' ');
    const page = lastGm(state);
    expect(slots).not.toMatch(/!\s*!\s*!/);
    expect(page).not.toMatch(/!\s*!\s*!/);
    expect(slots).not.toMatch(/Athletics athletics/i);
    expect(page).not.toMatch(/Athletics athletics/i);
    expect(slots).toMatch(/Athletics rank 1/i);
    expect(page).toMatch(/Athletics rank 1/i);
    expect(slots).toMatch(/Level 3/);
    expect(page).toMatch(/level(?:led)?(?: up)?(?: to)? 3|Level:\s*3/i);
  });
});

describe('Pass 24 questions, Read turns, and failed persuasion keep the settled speaker and outcome', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it.each([
    [ASK_LISLE, 'Lisle Moss', 'Sefa Coyne'],
    [ASK_SEFA, 'Sefa Coyne', 'Lisle Moss'],
  ] as const)('%s binds %s as the respondent and requires a spoken answer', { timeout: 90_000 }, async (line, who, other) => {
    pinDice(mulberry32(24003));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const hall = rpgState('p24-ask', 3);
    const prepared = prepareWriterInputWithTownsfolk(hall, line, { typed: true });
    expect(prepared.packet.settledTurn?.kind).toBe('ask');
    expect(prepared.packet.settledTurn?.speech?.addressee).toBe(who);
    expect(prepared.packet.settledTurn?.speech?.question).toBe(true);
    expect(prepared.packet.talkContext ?? '').toMatch(new RegExp(`ADDRESSEE:\\s*${who}`));
    expect(prepared.packet.talkContext ?? '').toMatch(/addressedNpcMustRespond:\s*true|SPEAKER:/);
    expect(prepared.packet.talkContext ?? '').toMatch(/spoken answer/i);
    expect(prepared.packet.talkContext ?? '').not.toMatch(new RegExp(`ADDRESSEE:\\s*${other}`));
    const next = await resolveTurnHeadless(hall, settings(), line, { dryRun: false, typed: true });
    expect(next.completedEvent?.settledTurn?.speech?.addressee).toBe(who);
    expect(next.sealedManifest?.requiredFacts.join(' ') ?? '').toMatch(new RegExp(`Addressee:\\s*${who}`));
    expect(lastGm(next)).toMatch(new RegExp(who));
    expect(next.completedEvent?.talkContext ?? '').toMatch(/spoken answer/i);
  });

  it('Tabletop Read Bandit stays observation and never attaches a talk envelope', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(24005));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const start = tabletopReady('p24-read', 5);
    const prepared = prepareWriterInputWithTownsfolk(start, READ_BANDIT, { typed: true });
    expect(prepared.packet.settledTurn?.kind).toBe('insight');
    expect(prepared.packet.verb).not.toBe('spoke');
    expect(prepared.packet.talkContext ?? '').toBe('');
    expect(prepared.writerFacing).not.toMatch(/\bTALK:/);
    const next = await resolveTurnHeadless(start, settings(), READ_BANDIT, { dryRun: false, typed: true });
    expect(next.completedEvent?.settledTurn?.kind).toBe('insight');
    expect(next.completedEvent?.verb).not.toBe('spoke');
    expect(next.completedEvent?.talkContext ?? '').toBe('');
  });

  it('a failed persuasion records refused on the settled record and talk envelope', { timeout: 90_000 }, async () => {
    pinDice(() => 0);
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const start = tabletopReady('p24-persuade', 34);
    const next = await resolveTurnHeadless(start, settings(), PERSUADE, { dryRun: false, typed: true });
    expect(next.lastCheckResult?.outcome ?? 'failure').toBe('failure');
    expect(next.completedEvent?.settledTurn?.outcome).toBe('refusal');
    expect(next.completedEvent?.talkContext ?? '').toMatch(/refused/i);
    expect(lastGm(next)).not.toMatch(/\b(?:agrees|agreed|of course|happy to)\b/i);
  });
});
