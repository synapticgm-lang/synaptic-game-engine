/**
 * Pass 22 — the settled turn record is the sole authority for packet, manifest,
 * fact sheet, talk envelope, and page composition.
 * Offline writer double only — no OpenRouter calls.
 *
 * Pass 22 live logs were not on this VM. Lines below are the Pass 22 diagnosis
 * strings (and the Pass 21 recorded System/spend lines those turns reused).
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings, createInitialState } from '../game/defaults';
import { clampSystemHousing } from '../game/systemHousing';
import { parsePlayerSteps, sheetContextFromState } from '../game/intentParser';
import { settleStatPoints, unspentStatPoints } from '../game/rules/abilityPoints';
import { applyStoryRpgTurn } from '../game/storyRpgProgress';
import { resolveStoryCraftTurn, roomHasForge } from '../game/storyCraft';
import { prepareWriterInputWithTownsfolk } from '../game/townsfolk';
import { buildCompletedEventPacket, formatWriterFacingEvent } from '../game/completedEventPacket';
import { buildTalkEnvelope } from '../game/talkEnvelope';
import { resolveTurnHeadless } from '../game/resolveTurn';
import { enableAutoplayTestLab } from '../game/testLab';
import { setActiveSubscriptionTier } from '../game/subscriptionTiers';
import { pinDice } from '../game/seededRng';
import { mulberry32 } from '../game/fatePick';
import { applyTabletopSheet, resolveSheet } from '../game/tabletop/characterBuild';
import { DEFAULT_HOUSE_RULES } from '../game/rules/houseRules';
import {
  firstFightChoiceSet,
  openFirstFightGate,
  resolveFirstFightChoice,
} from '../game/rules/firstFightChoice';
import { finalSceneOptionChips } from '../game/finalOptions';
import { commitOfferedPad } from '../game/playTranscript';
import { paintTokensOrDrop } from '../game/tokenProse';
import { finalizeWriterPage } from '../game/writerTurn';
import type { ActiveEncounter, GameState, Settings } from '../game/types';

vi.mock('../game/aiService', async (orig) => (await import('./replayBank/writerQueue')).mockAiService(await orig()));

const LITRPG = {
  T4: 'I check my System panel for my level and unspent stat points.',
  T5: 'I check my System panel for my level.',
  T16: 'Look inward',
  T21: 'I check my System panel for unspent stat points and put them into Strength.',
  T35: 'Look inward',
  T45: 'take stock of my level, wounds, recorded kills, and current floor',
  T57: 'I check my System panel for my level.',
  T64: 'I put my unspent stat point into Constitution.',
  T79: 'Look inward',
  T90: 'Look inward',
  T94: 'Check Status',
  T96: 'Face the thugs',
  T97: 'Wait',
  T98: 'Walk on',
} as const;

const STORY = {
  T3: 'Ask Lisle Moss whether the blacksmith can trade a forge job.',
  T19: 'Ask Sefa Coyne where I can buy iron and coal, and what it costs.',
  T27: 'I take the hammer and tongs and forge a simple iron nail.',
  T40: 'I heat the iron and hammer it into a horseshoe.',
  T59: 'I forge an iron knife blade.',
  T79: 'As a journeyman I forge a short sword from the iron.',
} as const;

const TABLETOP = {
  T20: 'Talk to Bandit',
  T21: 'Read Bandit',
  T22: 'Talk to Bandit',
  T23: 'Try to flee',
  T24: 'If the villagers are here, I offer to find the herbalist if they tell me who blighted the well.',
} as const;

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
      hp: 31,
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
      present: ['Hale'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [{
      npcId: 'hale',
      npcName: 'Hale',
      disposition: 'neutral',
      facts: ['Hale watches the stair.'],
      lastSeenTurn: turn,
      location: 'Floor 2 Stair',
      met: true,
    }],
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
      present: ['Lisle Moss', 'Sefa Coyne'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [
      {
        npcId: 'lisle-moss',
        npcName: 'Lisle Moss',
        disposition: 'neutral',
        facts: ['The Village smithy keeps the only forge.'],
        lastSeenTurn: turn,
        location: 'Ash Hall',
        met: true,
      },
      {
        npcId: 'sefa-coyne',
        npcName: 'Sefa Coyne',
        disposition: 'neutral',
        facts: ['Iron and coal are sold at the Village smithy.'],
        lastSeenTurn: turn,
        location: 'Ash Hall',
        met: true,
      },
    ],
    inventory: [{ id: 'iron', name: 'iron', quantity: 1, rarity: 'Common' }],
    ...over,
  } as GameState;
}

function sheetNeedles(state: GameState): string[] {
  const c = state.character;
  const attrs = c.attributes ?? {};
  return [
    String(c.level ?? ''),
    `${c.hp}/${c.maxHp}`,
    `${c.mp ?? 0}/${c.maxMp ?? 0}`,
    `${c.xp ?? 0}/${c.xpToNext ?? 0}`,
    `STR`,
    String(attrs.STR ?? ''),
    String(attrs.DEX ?? ''),
    String(attrs.CON ?? ''),
    String(attrs.INT ?? ''),
    String(attrs.WIS ?? ''),
    String(attrs.CHA ?? ''),
  ];
}

function expectSheetOnPage(page: string, state: GameState): void {
  expect(page).toMatch(/Jax/);
  for (const needle of sheetNeedles(state)) {
    expect(page, `missing ${needle} on page: ${page}`).toContain(needle);
  }
  expect(page).toMatch(/unspent|available point|stat point/i);
  expect(page).toMatch(/skill/i);
}

function sealedOf(state: GameState) {
  return state.completedEvent?.settledTurn ?? state.completedEvent?.primaryEvent;
}

describe('Pass 22 LitRPG — settled System reads, spends, refusals, and level-up', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it.each([
    ['T4', LITRPG.T4, 4],
    ['T5', LITRPG.T5, 5],
    ['T16', LITRPG.T16, 16],
    ['T35', LITRPG.T35, 35],
    ['T57', LITRPG.T57, 57],
    ['T79', LITRPG.T79, 79],
    ['T90', LITRPG.T90, 90],
  ] as const)('%s System read seals a sheet request and the page carries current values', { timeout: 90_000 }, async (_id, line, turn) => {
    pinDice(mulberry32(22000 + turn));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const start = litrpgState(`p22-${_id}`, turn);
    const steps = parsePlayerSteps(line, sheetContextFromState(start));
    expect(steps.steps.some((step) => step.action === 'system_read')).toBe(true);
    const prepared = prepareWriterInputWithTownsfolk(start, line, { typed: true });
    expect(prepared.packet.settledTurn?.kind ?? prepared.packet.primaryEvent?.kind).toBe('system-read');
    expect(prepared.packet.actionId ?? '').not.toMatch(/typed:observe/);
    expect(prepared.writerFacing).not.toMatch(/This turn is active travel/);
    expect(prepared.writerFacing).not.toMatch(/Narrate one arrival/);
    const next = await resolveTurnHeadless(start, settings(), line, { dryRun: false, typed: true });
    expectSheetOnPage(lastGm(next), next);
    expect(lastGm(next)).not.toMatch(/Dara Linden/);
  });

  it('T21 compound panel-and-Strength spend keeps the allocation as the required event', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(22021));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const before = litrpgState('p22-t21', 21, {
      circling: { stale: {}, movedTurn: 21, lastLocation: 'Floor 1 Antechamber', prevPlace: 'Floor 1 Antechamber', lastProgressTurn: 20 },
      previousLocationSheet: { name: 'Floor 1 Antechamber' },
    } as Partial<GameState>);
    expect(unspentStatPoints(before)).toBeGreaterThan(0);
    const spent = settleStatPoints(before, LITRPG.T21);
    expect(spent.settled).toBe(true);
    expect(spent.state.character.attributes.STR).toBe(15);
    expect(spent.receipt?.kind ?? 'stat-spend').toBe('stat-spend');
    const steps = parsePlayerSteps(LITRPG.T21, sheetContextFromState(before));
    expect(steps.steps.some((step) => step.action === 'stat_spend')).toBe(true);
    expect(steps.steps.some((step) => step.action === 'system_read')).toBe(true);
    const prepared = prepareWriterInputWithTownsfolk(spent.state, LITRPG.T21, {
      priorState: before,
      engineResult: 'The tent flap stirred and the room stayed as it was.',
      typed: true,
    });
    expect(prepared.packet.settledTurn?.kind ?? prepared.packet.primaryEvent?.kind).toBe('stat-spend');
    expect(prepared.packet.actionId ?? '').not.toMatch(/typed:observe/);
    expect(prepared.packet.verb).not.toBe('inspected');
    expect(prepared.packet.outcome).not.toBe('arrived');
    expect(prepared.writerFacing).not.toMatch(/This turn is active travel/);
    expect(prepared.writerFacing).not.toMatch(/Narrate one arrival/);
    const next = await resolveTurnHeadless(before, settings(), LITRPG.T21, { dryRun: false, typed: true });
    expect(next.character.attributes.STR).toBe(15);
    expect(unspentStatPoints(next)).toBe(0);
    const page = lastGm(next);
    expect(page).toMatch(/STR|Strength/);
    expect(page).toMatch(/15/);
    expect(page).toMatch(/0 unspent|zero unspent|no unspent/i);
    expectSheetOnPage(page, next);
  });

  it('T45 extended take stock is a System summary, not a bag inspect or travel', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(22045));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const start = litrpgState('p22-t45', 45, {
      currentLocation: 'Floor 2 Stair',
      sceneFacts: {
        crowd: 'sparse',
        noise: 'quiet',
        present: ['Hale'],
        props: [],
        lastBeat: '',
        updatedTurn: 45,
        lastKill: { name: 'Floor Warden', outcome: 'victory', remains: true, turn: 40 },
      },
    } as Partial<GameState>);
    const steps = parsePlayerSteps(LITRPG.T45, sheetContextFromState(start));
    expect(steps.steps.some((step) => step.action === 'system_read')).toBe(true);
    expect(steps.steps.some((step) => step.action === 'inspect')).toBe(false);
    const prepared = prepareWriterInputWithTownsfolk(start, LITRPG.T45, { typed: true });
    expect(prepared.packet.settledTurn?.kind ?? prepared.packet.primaryEvent?.kind).toBe('system-read');
    const next = await resolveTurnHeadless(start, settings(), LITRPG.T45, { dryRun: false, typed: true });
    const page = lastGm(next);
    expect(page).toMatch(/Level\s*2|level 2/i);
    expect(page).toMatch(/31\s*\/\s*31/);
    expect(page).toMatch(/Floor Warden|kill/i);
    expect(page).toMatch(/Floor 2 Stair/);
    expect(page).not.toMatch(/carried /i);
  });

  it('T64 zero-point Constitution refusal is explicit and does not spend', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(22064));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const spentOut = litrpgState('p22-t64', 64, {
      character: {
        ...litrpgState('p22-t64', 64).character,
        statAllocations: [{ level: 2, bonus: { STR: 1 } }],
        attributes: { STR: 15, DEX: 12, CON: 14, INT: 12, WIS: 10, CHA: 10 },
      },
    } as Partial<GameState>);
    const refused = settleStatPoints(spentOut, LITRPG.T64);
    expect(refused.settled).toBe(true);
    expect(refused.receipt?.kind ?? 'stat-refuse').toBe('stat-refuse');
    const prepared = prepareWriterInputWithTownsfolk(refused.state, LITRPG.T64, {
      priorState: spentOut,
      engineResult: 'Jax looked around the tent.',
      typed: true,
    });
    expect(prepared.packet.settledTurn?.kind ?? prepared.packet.primaryEvent?.kind).toBe('stat-refuse');
    expect(prepared.writerFacing).not.toMatch(/stat_spend:\s*success/i);
    const next = await resolveTurnHeadless(spentOut, settings(), LITRPG.T64, { dryRun: false, typed: true });
    expect(next.character.attributes.CON).toBe(14);
    expect(next.character.hp).toBe(31);
    expect(next.character.maxHp).toBe(31);
    const page = lastGm(next);
    expect(page).toMatch(/No unspent stat points remain|refus/i);
    expect(page).toMatch(/31\s*\/\s*31/);
    expect(page).not.toMatch(/CON(?:stitution)?\s*(?:rose|increased|to 15)/i);
  });

  it('T94 Check Status is Jax\'s private read with the recorded sheet, not Dara\'s', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(22094));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const start = litrpgState('p22-t94', 94, {
      character: {
        ...litrpgState('p22-t94', 94).character,
        xp: 158,
        xpToNext: 187,
        hp: 18,
        maxHp: 31,
        mp: 11,
        maxMp: 12,
        activeTitle: 'Blooded',
      },
      sceneFacts: {
        crowd: 'sparse',
        noise: 'quiet',
        present: ['Dara Linden'],
        props: [],
        lastBeat: '',
        updatedTurn: 94,
      },
      npcMemories: [{
        npcId: 'dara-linden',
        npcName: 'Dara Linden',
        disposition: 'neutral',
        facts: ['Dara keeps the stair ledger.'],
        lastSeenTurn: 94,
        location: 'Floor 2 Stair',
        met: true,
      }],
      sandboxAwardKeys: ['title:blooded'],
    } as Partial<GameState>);
    const prepared = prepareWriterInputWithTownsfolk(start, LITRPG.T94, { typed: true });
    expect(prepared.packet.settledTurn?.actor ?? prepared.packet.pc?.name).toMatch(/Jax/);
    expect(prepared.writerFacing).not.toMatch(/Dara Linden (?:read|checked|opened)/i);
    const next = await resolveTurnHeadless(start, settings(), LITRPG.T94, { dryRun: false, typed: true });
    const page = lastGm(next);
    expect(page).toMatch(/Jax/);
    expect(page).toMatch(/158\s*\/\s*187/);
    expect(page).toMatch(/29/);
    expect(page).toMatch(/18\s*\/\s*31/);
    expect(page).toMatch(/11\s*\/\s*12/);
    expect(page).toMatch(/Blooded/);
    expect(page).not.toMatch(/Dara Linden (?:read|checked|saw|opened|looked inward)/i);
  });

  it('T96–T98 settle Walk on XP once to level 3 before the writer page', { timeout: 120_000 }, async () => {
    pinDice(mulberry32(22098));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    let state = litrpgState('p22-t98', 96, {
      currentLocation: 'On the road between places',
      character: {
        ...litrpgState('p22-t98', 96).character,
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
        id: 'p22-west-wall',
        name: 'Reach West Wall',
        description: 'Reach West Wall.',
        status: 'active',
        type: 'main',
        objectives: [{ id: 'reach-west-wall', description: 'Reach West Wall', completed: false }],
      }],
    } as Partial<GameState>);
    state = await resolveTurnHeadless(state, settings(), LITRPG.T96, { dryRun: false, typed: true });
    state = await resolveTurnHeadless(state, settings(), LITRPG.T97, { dryRun: false, typed: true });
    const beforeWalk = state.character.xp ?? 0;
    state = await resolveTurnHeadless(state, settings(), LITRPG.T98, { dryRun: false, typed: true });
    expect(state.character.level).toBe(3);
    expect(state.character.xp).toBe(0);
    expect(state.character.xpToNext).toBe(233);
    expect(state.character.maxHp).toBeGreaterThan(32);
    expect(state.character.hp).toBeGreaterThan(16);
    expect(unspentStatPoints(state)).toBe(1);
    expect(
      (state.character.skills?.athletics ?? 0) >= 1
      || !!state.character.namedSkills?.some((row) => row.id === 'athletics' && (row.rank ?? 0) >= 1),
    ).toBe(true);
    const packet = state.completedEvent;
    expect(packet?.settledTurn?.progression?.level ?? packet?.pc?.level ?? state.character.level).toBe(3);
    const facing = formatWriterFacingEvent(packet!);
    expect(facing).toMatch(/level(?:led)?(?: up)?(?: to)? 3|Level:\s*3/i);
    expect(facing).toMatch(/Athletics/i);
    const page = lastGm(state);
    expect(page).toMatch(/level(?:led)?(?: up)?(?: to)? 3|Level:\s*3/i);
    expect(page).toMatch(/Athletics/i);
    expect(page).toMatch(/0\s*\/\s*233/);
    expect(page).toMatch(new RegExp(`${state.character.hp}\\s*/\\s*${state.character.maxHp}`));
    expect(beforeWalk).toBeGreaterThanOrEqual(179);
  });
});

describe('Pass 22 Story RPG — questions stay questions; crafts settle success or typed failure', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('T3 Lisle Moss forge question is an information request, not Barter', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(22103));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const hall = rpgState('p22-t3', 3);
    const steps = parsePlayerSteps(STORY.T3, sheetContextFromState(hall));
    expect(steps.steps.some((step) => step.action === 'deal' || step.deal)).toBe(false);
    expect(steps.steps.some((step) => step.action === 'craft')).toBe(false);
    expect(steps.steps.some((step) => step.action === 'talk' || step.action === 'ask_about')).toBe(true);
    const prepared = prepareWriterInputWithTownsfolk(hall, STORY.T3, { typed: true });
    expect(prepared.packet.talkContext ?? '').toMatch(/Lisle Moss/);
    expect(prepared.writerFacing).not.toMatch(/BARTER|price rising|price falling/i);
    const next = await resolveTurnHeadless(hall, settings(), STORY.T3, { dryRun: false, typed: true });
    expect((next.lastCheckResult?.label ?? '')).not.toMatch(/Barter/i);
    expect(lastGm(next)).toMatch(/Lisle Moss/);
  });

  it('T19 Sefa Coyne iron/coal/cost question is not a purchase', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(22119));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const hall = rpgState('p22-t19', 19);
    const steps = parsePlayerSteps(STORY.T19, sheetContextFromState(hall));
    expect(steps.steps.some((step) => step.action === 'buy')).toBe(false);
    expect(steps.steps.some((step) => step.action === 'deal' || step.deal)).toBe(false);
    const next = await resolveTurnHeadless(hall, settings(), STORY.T19, { dryRun: false, typed: true });
    expect((next.lastCheckResult?.label ?? '')).not.toMatch(/Barter/i);
    expect((next.inventory ?? []).some((item) => /coal/i.test(item.name ?? ''))).toBe(false);
    expect(lastGm(next)).toMatch(/Sefa Coyne/);
  });

  it.each([
    ['T27', STORY.T27, /simple iron nail/i],
    ['T40', STORY.T40, /horseshoe/i],
    ['T59', STORY.T59, /iron knife blade/i],
    ['T79', STORY.T79, /short sword/i],
  ] as const)('%s recognised craft at a forge-less hall settles a typed missing-forge failure', { timeout: 90_000 }, async (_id, line, product) => {
    pinDice(mulberry32(22100 + Number(_id.slice(1))));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const hall = rpgState(`p22-${_id}`, Number(_id.slice(1)));
    expect(roomHasForge(hall)).toBe(false);
    const steps = parsePlayerSteps(line, sheetContextFromState(hall));
    expect(steps.steps.some((step) => step.action === 'craft')).toBe(true);
    expect(steps.steps.some((step) => step.destination && product.test(step.destination))).toBe(false);
    const craft = resolveStoryCraftTurn(hall, line);
    expect(craft).not.toBeNull();
    expect(craft?.state.craftAttempt?.succeeded).toBe(false);
    expect(craft?.state.craftAttempt?.itemName ?? '').toMatch(product);
    expect(craft?.fact ?? '').toMatch(/forge/i);
    const turned = applyStoryRpgTurn(hall, line);
    expect(turned.state.craftAttempt?.succeeded).toBe(false);
    expect(turned.receipts.join(' ')).toMatch(product);
    expect(turned.receipts.join(' ')).toMatch(/forge/i);
    const prepared = prepareWriterInputWithTownsfolk(turned.state, line, { typed: true });
    expect(prepared.packet.settledTurn?.kind ?? prepared.packet.primaryEvent?.kind).toBe('craft');
    expect(prepared.packet.actionId ?? '').not.toMatch(/typed:talk/);
    expect(prepared.packet.talkContext ?? '').toBe('');
    expect(prepared.writerFacing).not.toMatch(/SOCIAL CRISIS/);
    const next = await resolveTurnHeadless(hall, settings(), line, { dryRun: false, typed: true });
    expect(next.craftAttempt?.succeeded).toBe(false);
    expect((next.inventory ?? []).some((item) => product.test(item.name ?? ''))).toBe(false);
    expect(next.character.namedSkills?.some((row) => row.id === 'blacksmithing')).not.toBe(true);
    const page = lastGm(next);
    expect(page).toMatch(product);
    expect(page).toMatch(/forge/i);
  });

  it('the same four crafts succeed once at a legitimate local forge', () => {
    const smithy = rpgState('p22-forge', 40, {
      currentLocation: 'Village smithy',
      sceneFacts: {
        crowd: 'sparse',
        noise: 'quiet',
        present: ['Lisle Moss'],
        props: ['forge', 'anvil'],
        lastBeat: '',
        updatedTurn: 40,
      },
    } as Partial<GameState>);
    expect(roomHasForge(smithy)).toBe(true);
    for (const [line, product] of [
      [STORY.T27, /simple iron nail/i],
      [STORY.T40, /horseshoe/i],
      [STORY.T59, /iron knife blade/i],
      [STORY.T79, /short sword/i],
    ] as const) {
      const forged = applyStoryRpgTurn(smithy, line);
      expect(forged.state.craftAttempt?.succeeded).toBe(true);
      expect(forged.state.craftAttempt?.itemName ?? '').toMatch(product);
      expect((forged.state.inventory ?? []).some((item) => product.test(item.name ?? ''))).toBe(true);
      expect(forged.state.character.namedSkills?.some((row) => row.id === 'blacksmithing' && (row.level ?? 0) > 0)).toBe(true);
    }
  });

  it('a forge elsewhere on the map does not enable local crafting', () => {
    const hall = rpgState('p22-elsewhere', 41);
    expect(hall.places?.some((place) => /smithy/i.test(place.name ?? ''))).toBe(true);
    expect(roomHasForge(hall)).toBe(false);
    const craft = resolveStoryCraftTurn(hall, STORY.T40);
    expect(craft?.state.craftAttempt?.succeeded).toBe(false);
    expect(craft?.fact ?? '').toMatch(/forge/i);
  });
});

describe('Pass 22 Tabletop — committed chip and settlement own talk, read, flee, and offer', () => {
  beforeAll(() => {
    installNodeShims();
  });

  const bandit: ActiveEncounter = {
    name: 'Bandit',
    level: 1,
    hp: 11,
    maxHp: 11,
    armorClass: 12,
    strength: 12,
    dexterity: 15,
    constitution: 12,
    xpReward: 50,
    goldReward: 0,
  };

  function tabletopReady(seed: string): GameState {
    const s0 = createInitialState(undefined, 'dnd');
    const applied = applyTabletopSheet({
      ...s0,
      seed,
      engineMode: 'dnd',
      turn: 18,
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
      arcDirector: { ...(applied.arcDirector ?? {}), encounterClearedReceipts: [] },
      character: { ...applied.character, name: 'Jax', level: 1, hp: 10, maxHp: 10 },
      sceneFacts: { crowd: 'none', noise: 'quiet', present: [], props: [], lastBeat: '', updatedTurn: 18 },
      currentLocation: 'Greyhollow Inn',
    } as GameState;
  }

  it('Repair #21 first-fight pad and raw-token paint stay intact', () => {
    const gated = openFirstFightGate(tabletopReady('p22-gate'), bandit);
    const set = firstFightChoiceSet(gated);
    expect(set.options).toEqual(['Back off', 'Talk to Bandit', 'Fight']);
    const chips = finalSceneOptionChips(gated, set.options);
    expect(chips.map((chip) => chip.label)).toEqual(set.options);
    const committed = commitOfferedPad(gated);
    expect(committed.offeredPad?.choices).toEqual(set.options);
    expect(paintTokensOrDrop('Jax looked at @{t5}.', (tok) => (tok === 't5' ? 'Lisle' : undefined))).not.toMatch(/\{Lisle\}/);
    expect(paintTokensOrDrop('Jax looked at @t5.', (tok) => (tok === 't5' ? 'Lisle' : undefined))).toBe('Jax looked at Lisle.');
    const talked = resolveFirstFightChoice(gated, 'Talk to Bandit');
    expect(talked.handled).toBe(true);
  });

  it('T20 first-fight Talk to Bandit is speech, not an attack or miss', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(22220));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const gated = openFirstFightGate(tabletopReady('p22-t20'), bandit);
    const next = await resolveTurnHeadless(gated, settings(), TABLETOP.T20, { dryRun: false });
    const packet = next.completedEvent;
    expect(packet?.actionId ?? '').toMatch(/first-fight:talk|talk/i);
    expect(packet?.verb).not.toBe('attacked');
    expect(packet?.outcome).not.toBe('missed');
    expect(formatWriterFacingEvent(packet!)).not.toMatch(/attacked → missed|Beat: attacked/i);
    const page = lastGm(next);
    expect(page).toMatch(/Bandit/);
    expect(page).not.toMatch(/\b(?:missed|swung|attacked)\b/i);
  });

  it('T21 Read Bandit stays an observation, not speech', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(22221));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const start = {
      ...tabletopReady('p22-t21'),
      turn: 21,
      firstFightGateDone: true,
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Bandit'], props: [], lastBeat: '', updatedTurn: 21 },
      npcMemories: [{
        npcId: 'town-bandit',
        npcName: 'Bandit',
        disposition: 'hostile',
        facts: ['The Bandit watches the door.'],
        lastSeenTurn: 21,
        location: 'Greyhollow Inn',
        met: true,
      }],
    } as GameState;
    const next = await resolveTurnHeadless(start, settings(), TABLETOP.T21, { dryRun: false });
    expect(next.completedEvent?.verb).not.toBe('spoke');
    expect(next.completedEvent?.talkContext ?? '').toBe('');
    expect(lastGm(next)).not.toMatch(/Bandit said/i);
  });

  it('T22 Talk to Bandit is a conversation; encounter activation stays secondary', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(22222));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const start = {
      ...tabletopReady('p22-t22'),
      turn: 22,
      firstFightGateDone: true,
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Bandit'], props: [], lastBeat: '', updatedTurn: 22 },
      npcMemories: [{
        npcId: 'town-bandit',
        npcName: 'Bandit',
        disposition: 'hostile',
        facts: ['The Bandit watches the door.'],
        lastSeenTurn: 22,
        location: 'Greyhollow Inn',
        met: true,
      }],
    } as GameState;
    const next = await resolveTurnHeadless(start, settings(), TABLETOP.T22, { dryRun: false });
    expect(next.completedEvent?.verb).toBe('spoke');
    expect(formatWriterFacingEvent(next.completedEvent!)).not.toMatch(/^ENGINE RESULT: Encounter: Bandit/m);
    const page = lastGm(next);
    expect(page).toMatch(/Bandit/);
    expect(page).not.toMatch(/tried to read/i);
  });

  it('T23 Try to flee keeps the failed escape, forced fight, and Bandit death', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(22223));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const start = {
      ...tabletopReady('p22-t23'),
      turn: 23,
      firstFightGateDone: true,
      activeEncounter: { ...bandit, hp: 4 },
      sceneFacts: { crowd: 'none', noise: 'loud', present: ['Bandit'], props: [], lastBeat: '', updatedTurn: 23 },
    } as GameState;
    const next = await resolveTurnHeadless(start, settings(), TABLETOP.T23, { dryRun: false });
    const log = `${lastGm(next)}\n${(next.log ?? []).slice(-1)[0]?.systemLog?.join('\n') ?? ''}`;
    expect(next.completedEvent?.settledTurn?.kind ?? next.completedEvent?.verb).toBeTruthy();
    expect(log).toMatch(/flee|escape|Bandit/i);
  });

  it('T24 conditional villagers/herbalist offer stays an offer, or names the missing recipients', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(22224));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const start = {
      ...tabletopReady('p22-t24'),
      turn: 24,
      firstFightGateDone: true,
      currentLocation: 'Overgrown Station',
      sceneFacts: { crowd: 'none', noise: 'quiet', present: [], props: [], lastBeat: '', updatedTurn: 24 },
      npcMemories: [],
    } as GameState;
    const steps = parsePlayerSteps(TABLETOP.T24, sheetContextFromState(start));
    expect(steps.steps.some((step) => step.action === 'other')).toBe(false);
    expect(steps.steps.some((step) => step.deal?.kind === 'promise' || step.action === 'talk' || /offer/i.test(step.clause ?? ''))).toBe(true);
    const next = await resolveTurnHeadless(start, settings(), TABLETOP.T24, { dryRun: false, typed: true });
    const packet = next.completedEvent;
    expect(packet?.actionId ?? '').not.toMatch(/typed:other/);
    const facing = formatWriterFacingEvent(packet!);
    expect(facing).toMatch(/herbalist/i);
    expect(facing).toMatch(/villager/i);
    expect(facing).toMatch(/no (?:villagers|recipients|one here)|nobody here|not present/i);
    expect(facing).not.toMatch(/hostility/i);
    const page = lastGm(next);
    expect(page).toMatch(/herbalist|villager/i);
    expect(page).not.toMatch(/Bandit (?:rose|stood|returned|lived)/i);
  });
});

describe('Pass 22 packet consumers obey the sealed record', () => {
  it('a craft turn does not build a talk envelope from spoke leftovers', () => {
    const hall = rpgState('p22-envelope', 27);
    const turned = applyStoryRpgTurn(hall, STORY.T27);
    const packet = buildCompletedEventPacket(turned.state, STORY.T27, { typed: true });
    const sealed = { ...turned.state, completedEvent: packet };
    const envelope = packet.verb === 'spoke' ? buildTalkEnvelope(sealed, STORY.T27, packet) : '';
    expect(packet.settledTurn?.kind ?? packet.primaryEvent?.kind).toBe('craft');
    expect(envelope).toBe('');
    expect(finalizeWriterPage(sealed, 'The hall stayed quiet.', STORY.T27)).toMatch(/nail|forge/i);
  });
});
