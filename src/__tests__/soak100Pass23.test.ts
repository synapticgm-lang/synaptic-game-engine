/**
 * Pass 23 — turn-scoped craft receipts, genuine craft matching, one in-world sheet,
 * level-up after an earlier blocked craft, and no blank entity names.
 * Offline writer double only — no OpenRouter calls.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings, createInitialState } from '../game/defaults';
import { clampSystemHousing } from '../game/systemHousing';
import { craftProductFromClause, parsePlayerSteps, sheetContextFromState } from '../game/intentParser';
import { resolveStoryCraftTurn } from '../game/storyCraft';
import { sealSettledTurn } from '../game/turnPrimaryEvent';
import { settleStatPoints, unspentStatPoints } from '../game/rules/abilityPoints';
import { resolveTurnHeadless } from '../game/resolveTurn';
import { enableAutoplayTestLab } from '../game/testLab';
import { setActiveSubscriptionTier } from '../game/subscriptionTiers';
import { pinDice } from '../game/seededRng';
import { mulberry32 } from '../game/fatePick';
import { scrubInventedPersonNames } from '../game/completedEventPacket';
import { forcedAttemptSentence, terminalFightOutcome } from '../game/engineResult';
import { paintTokensOrDrop } from '../game/tokenProse';
import type { GameState, Settings } from '../game/types';

vi.mock('../game/aiService', async (orig) => (await import('./replayBank/writerQueue')).mockAiService(await orig()));

const BUY = 'I buy iron and coal from Lisle Moss if they sell it';
const SHOW = 'I show Lisle Moss the work I have done';
const REPAIR = 'I repair a dented shield or a broken tool for Rhea Fenwick';
const FORGE = 'I forge an iron knife blade.';
const BOX = 'Open the Bronze Reward Box';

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
    inventory: [{ id: 'bronze-box', name: 'Bronze Reward Box', quantity: 1, rarity: 'Common' }],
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
      { npcId: 'rhea-fenwick', npcName: 'Rhea Fenwick', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Ash Hall', met: true },
    ],
    inventory: [{ id: 'iron', name: 'iron', quantity: 1, rarity: 'Common' }],
    ...over,
  } as GameState;
}

function sheetCount(page: string, needle: string): number {
  return page.split(needle).length - 1;
}

describe('Pass 23 stale craft receipts stay on the turn that settled them', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('a stale craftAttempt does not reseal Look around as a blocked forge', () => {
    const state = litrpgState('p23-stale', 40, {
      craftAttempt: { turn: 12, succeeded: false, source: 'craft', itemName: 'Bronze Reward Box' },
    });
    const sealed = sealSettledTurn(state, 'Look around');
    expect(sealed.kind).not.toBe('craft');
    expect(sealed.fact ?? '').not.toMatch(/was forged/i);
    expect(sealed.targets.join(' ')).not.toMatch(/Bronze Reward Box/);
  });

  it('Story RPG craft failure does not leak onto the next talk turn', { timeout: 120_000 }, async () => {
    pinDice(mulberry32(23001));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const hall = rpgState('p23-leak', 27);
    const crafted = await resolveTurnHeadless(hall, settings(), FORGE, { dryRun: false, typed: true });
    expect(lastGm(crafted)).toMatch(/iron knife blade/i);
    expect(lastGm(crafted)).toMatch(/no forge here/i);
    const talked = await resolveTurnHeadless(crafted, settings(), 'Talk to Lisle Moss', { dryRun: false });
    expect(talked.craftAttempt?.source === 'craft' && talked.craftAttempt.turn === talked.turn).toBe(false);
    expect(talked.completedEvent?.settledTurn?.kind).not.toBe('craft');
    expect(lastGm(talked)).not.toMatch(/No .+ was forged/i);
    expect(talked.completedEvent?.verb).toBe('spoke');
  });

  it('LitRPG opening a reward box does not make the next look a failed forge', { timeout: 120_000 }, async () => {
    pinDice(mulberry32(23002));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const start = litrpgState('p23-box', 8);
    const opened = await resolveTurnHeadless(start, settings(), BOX, { dryRun: false, typed: true });
    const looked = await resolveTurnHeadless(opened, settings(), 'Look around', { dryRun: false, typed: true });
    expect(looked.completedEvent?.settledTurn?.kind).not.toBe('craft');
    expect(lastGm(looked)).not.toMatch(/Bronze Reward Box was forged|No Bronze Reward Box/i);
    expect(looked.completedEvent?.outcome).not.toBe('blocked');
  });
});

describe('Pass 23 only genuine craft lines match craft, and the product is a noun phrase', () => {
  it('buying, showing, opening a box, talking, and attacking are not crafts', () => {
    const hall = rpgState('p23-match', 23);
    const ctx = sheetContextFromState(hall);
    for (const line of [BUY, SHOW, BOX, 'Talk to Lisle Moss', 'Attack Lisle Moss', 'Take the Bronze Reward Box']) {
      const steps = parsePlayerSteps(line, ctx).steps;
      expect(steps.some((step) => step.action === 'craft'), line).toBe(false);
      expect(craftProductFromClause(line, ['Bronze Reward Box', 'iron']), line).toBeNull();
      expect(resolveStoryCraftTurn(hall, line), line).toBeNull();
    }
  });

  it('LitRPG reward-box lines never settle as Story RPG smithing', () => {
    const state = litrpgState('p23-litrpg-box', 9);
    const sealed = sealSettledTurn(state, BOX);
    expect(sealed.kind).not.toBe('craft');
    expect(resolveStoryCraftTurn(state, BOX)).toBeNull();
  });

  it('T69 repair names the dented shield, never the raw player sentence', () => {
    const hall = rpgState('p23-repair', 69);
    const product = craftProductFromClause(REPAIR, ['dented shield']);
    expect(product).toMatch(/^dented shield$/i);
    expect(product ?? '').not.toMatch(/^I\b/);
    const steps = parsePlayerSteps(REPAIR, sheetContextFromState(hall)).steps;
    expect(steps.some((step) => step.action === 'craft')).toBe(true);
    expect(steps.find((step) => step.action === 'craft')?.target ?? '').toMatch(/dented shield/i);
    expect(steps.find((step) => step.action === 'craft')?.target ?? '').not.toMatch(/^I repair/i);
    const settled = resolveStoryCraftTurn(hall, REPAIR);
    expect(settled).not.toBeNull();
    expect(settled?.fact ?? '').toMatch(/dented shield/i);
    expect(settled?.fact ?? '').not.toMatch(/I repair a dented shield/i);
  });
});

describe('Pass 23 LitRPG compound spend prints one in-world sheet', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('T21 spend and sheet read compose the sheet once, in Jax\'s name', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(23021));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const before = litrpgState('p23-t21', 21, {
      circling: { stale: {}, movedTurn: 21, lastLocation: 'Floor 1 Antechamber', prevPlace: 'Floor 1 Antechamber', lastProgressTurn: 20 },
    } as Partial<GameState>);
    const spent = settleStatPoints(before, 'I check my System panel for unspent stat points and put them into Strength.');
    expect(spent.receipt?.fact ?? spent.fact ?? '').not.toMatch(/\bThe player\b/);
    expect(spent.receipt?.fact ?? '').toMatch(/Jax/);
    const next = await resolveTurnHeadless(before, settings(), 'I check my System panel for unspent stat points and put them into Strength.', { dryRun: false, typed: true });
    const page = lastGm(next);
    expect(page).not.toMatch(/\bThe player\b/);
    expect(page).toMatch(/Jax/);
    expect(next.character.attributes.STR).toBe(15);
    expect(unspentStatPoints(next)).toBe(0);
    expect(sheetCount(page, 'Jax read the System.')).toBe(1);
    expect(sheetCount(page, `Level ${next.character.level}.`)).toBe(1);
    expect(page).toMatch(new RegExp(`HP ${next.character.hp}/${next.character.maxHp}`));
    expect(page).toMatch(new RegExp(`XP ${next.character.xp}/${next.character.xpToNext}`));
  });
});

describe('Pass 23 T98 level-up survives an earlier blocked craft receipt', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('Walk on to level 3 still composes the level-up after a stale forge receipt', { timeout: 120_000 }, async () => {
    pinDice(mulberry32(23098));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    let state = litrpgState('p23-t98', 96, {
      currentLocation: 'On the road between places',
      craftAttempt: { turn: 40, succeeded: false, source: 'craft', itemName: 'Bronze Reward Box' },
      character: {
        ...litrpgState('p23-t98', 96).character,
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
        id: 'p23-west-wall',
        name: 'Reach West Wall',
        description: 'Reach West Wall.',
        status: 'active',
        type: 'main',
        objectives: [{ id: 'reach-west-wall', description: 'Reach West Wall', completed: false }],
      }],
    } as Partial<GameState>);
    state = await resolveTurnHeadless(state, settings(), 'Face the thugs', { dryRun: false, typed: true });
    expect(lastGm(state)).not.toMatch(/was forged/i);
    state = await resolveTurnHeadless(state, settings(), 'Wait', { dryRun: false, typed: true });
    expect(lastGm(state)).not.toMatch(/was forged/i);
    state = await resolveTurnHeadless(state, settings(), 'Walk on', { dryRun: false, typed: true });
    expect(state.character.level).toBe(3);
    expect(state.character.xp).toBe(0);
    expect(state.character.xpToNext).toBe(233);
    expect(unspentStatPoints(state)).toBe(1);
    expect(
      (state.character.skills?.athletics ?? 0) >= 1
      || !!state.character.namedSkills?.some((row) => row.id === 'athletics' && (row.rank ?? 0) >= 1),
    ).toBe(true);
    const page = lastGm(state);
    expect(page).not.toMatch(/was forged|Bronze Reward Box/i);
    expect(page).toMatch(/level(?:led)?(?: up)?(?: to)? 3|Level:\s*3/i);
    expect(page).toMatch(/Athletics/i);
    expect(page).toMatch(/0\s*\/\s*233/);
    expect(page).toMatch(/1 unspent stat point/i);
    expect(page).toMatch(new RegExp(`${state.character.hp}\\s*/\\s*${state.character.maxHp}`));
    expect(state.completedEvent?.settledTurn?.kind).not.toBe('craft');
  });
});

describe('Pass 23 tabletop lines keep the entity name', () => {
  it('a defeated foe name stays on the corpse line', () => {
    const state = {
      ...createInitialState('Jax', 'dnd', undefined, 'p23-name'),
      engineMode: 'dnd',
      character: { ...createInitialState('Jax', 'dnd', undefined, 'p23-name').character, name: 'Jax' },
      defeatedFoes: ['Rusk Hale'],
      sceneFacts: {
        crowd: 'none',
        noise: 'quiet',
        present: [],
        props: [],
        lastBeat: '',
        updatedTurn: 47,
        lastKill: { name: 'Rusk Hale', turn: 46, outcome: 'victory' },
      },
    } as unknown as GameState;
    const page = scrubInventedPersonNames(state, 'The body of Rusk Hale lay still. Jax waited.');
    expect(page).toMatch(/body of Rusk Hale lay still/);
    expect(page).not.toMatch(/body of lay still/);
  });

  it('a failed flee names the foe instead of leaving a blank subject', () => {
    const blank = forcedAttemptSentence(
      { outcome: 'victory', foe: '', foeDisplay: '', rounds: '', forced: true, forcedBy: 'flee' },
      { who: 'Jax', him: 'them' },
    );
    expect(blank).not.toMatch(/but would not let/);
    expect(blank).not.toMatch(/but\s+would not/);
    const fight = terminalFightOutcome('Fight: VICTORY vs Ash Wolf in 2 rounds. Flee check: d20 4 — failure. Ash Wolf forces the fight.');
    expect(fight?.foe).toBe('Ash Wolf');
    const named = forcedAttemptSentence({ ...fight!, forced: true, forcedBy: 'flee' }, { who: 'Jax', him: 'them' });
    expect(named).toMatch(/Ash Wolf/);
    expect(named).not.toMatch(/but would not let/);
  });

  it('an empty token display drops the sentence instead of leaving a hole', () => {
    const painted = paintTokensOrDrop('The body of @t2 lay still.', () => '');
    expect(painted).not.toMatch(/body of lay still/);
    expect(painted).not.toMatch(/body of\s+lay/);
  });
});
