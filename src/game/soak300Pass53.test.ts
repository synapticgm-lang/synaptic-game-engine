/**
 * Pass 53 — typed round attacks, road camp settlement, Confront, and combatResolveMode.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings, createInitialState } from './defaults';
import { applyTabletopSheet, resolveSheet } from './tabletop/characterBuild';
import { commitTravel } from './travelJourney';
import { applyRestHeal, restBlockedReason } from './recoveryRules';
import { resolveTypedFreeText } from './typedFreeText';
import { resolveTurnHeadless } from './resolveTurn';
import { resolveEngineFight } from './engineFight';
import { initEncounterTerminal } from './encounterTerminalFsm';
import { interpretRoundTyped } from './tabletop/roundTyped';
import { usesRoundCombat } from './tabletop/roundFight';
import { resetWriterQueue } from '../__tests__/replayBank/writerQueue';
import type { GameState, RoundCombatState } from './types';

vi.setConfig({ testTimeout: 90_000 });
vi.mock('./aiService', async (orig) => (await import('../__tests__/replayBank/writerQueue')).mockAiService(await orig()));

const full = { ...createDefaultSettings(), combatResolveMode: 'full' as const };
const auto = { ...createDefaultSettings(), combatResolveMode: 'auto' as const };

function fighter(over: Partial<GameState> = {}): GameState {
  const s0 = createInitialState('Jax', 'dnd') as GameState;
  const sheet = resolveSheet({
    classId: 'fighter',
    speciesId: 'human',
    backgroundId: 'soldier',
    method: 'point-buy',
    baseScores: { STR: 15, DEX: 13, CON: 14, INT: 8, WIS: 12, CHA: 10 },
    kitId: 'A',
    source: 'build',
  });
  const base = applyTabletopSheet({ ...s0, engineMode: 'dnd' }, sheet);
  return {
    ...base,
    engineMode: 'dnd',
    campaignBibleId: 'cursed-keep',
    turn: 23,
    seed: 'pass53',
    currentLocation: 'Greyhollow Inn',
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    combatResolveMode: 'full',
    ...over,
  } as GameState;
}

function liveFight(over: Partial<GameState> = {}): GameState {
  const base = fighter(over);
  const enc = initEncounterTerminal({
    name: 'Hired Blade',
    level: 3,
    hp: 40,
    maxHp: 40,
    armorClass: 15,
    strength: 12,
    dexterity: 12,
    constitution: 12,
    xpReward: 50,
    goldReward: 0,
  }, base);
  const roundCombat: RoundCombatState = {
    encounterName: 'Hired Blade',
    round: 3,
    pcInitiative: 15,
    foes: [{ id: 'f1', name: 'Hired Blade', blockId: 'bandit', hp: 30, maxHp: 40, initiative: 10, conditions: [] }],
    pcConditions: [],
  };
  return { ...base, activeEncounter: enc, roundCombat, character: { ...base.character, hp: Math.max(1, base.character.maxHp - 4) } };
}

function road(mode: 'dnd' | 'litrpg', hp: number, maxHp: number): GameState {
  if (mode === 'dnd') {
    const start = fighter();
    const trip = commitTravel(start, 'Travel toward Blackspine Treeline');
    return {
      ...trip.state,
      character: { ...trip.state.character, name: 'Jax', hp, maxHp: trip.state.character.maxHp },
      journey: trip.state.journey ? { ...trip.state.journey, encounter: null } : trip.state.journey,
      activeEncounter: null,
      roundCombat: null,
    } as GameState;
  }
  const start = {
    ...createInitialState('Jax', 'litrpg', undefined, 'pass53-lit'),
    engineMode: 'litrpg',
    campaignBibleId: 'ascending-spire',
    currentLocation: 'Spire Gate Plaza',
    turn: 173,
    character: { ...createInitialState('Jax', 'litrpg').character, name: 'Jax', hp, maxHp },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
  } as GameState;
  const trip = commitTravel(start, 'Go to Floor 1 Antechamber');
  return {
    ...trip.state,
    character: { ...trip.state.character, name: 'Jax', hp, maxHp },
    journey: trip.state.journey ? { ...trip.state.journey, encounter: null } : trip.state.journey,
    activeEncounter: null,
  } as GameState;
}

beforeAll(() => {
  const store = new Map<string, string>();
  const localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: () => null,
    length: 0,
  };
  Object.assign(globalThis, { localStorage, window: { localStorage } });
});
beforeEach(() => resetWriterQueue());

describe('Pass 53 — typed attacks use the round weapon', () => {
  it('a typed attack on the foe already in the fight rolls the weapon and deals damage', async () => {
    const live = liveFight();
    const line = 'I attack the enemy I am fighting with my weapon.';
    const plan = interpretRoundTyped(live, line);
    expect(plan.clauses.some((c) => c.kind === 'srd' && c.action === 'attack')).toBe(true);
    expect(plan.facts.join(' ')).not.toMatch(/not here|no strike lands/i);
    const fought = resolveEngineFight(live, line);
    expect(fought).toBeTruthy();
    expect(fought!.receipts.join(' ')).toMatch(/Greatsword/i);
    expect(fought!.state.roundCombat?.foes[0]?.hp ?? 0).toBeLessThan(30);
    const next = await resolveTurnHeadless(live, full, line, { dryRun: true, typed: true });
    expect(next.completedEvent?.engineResult ?? '').toMatch(/Greatsword|greatsword/i);
    expect((next.rolls ?? []).some((roll) => /Athletics \/ strike/i.test(roll.raw ?? ''))).toBe(false);
  });

  it('a named swing at someone who is not here still does not hit the live foe', () => {
    const live = liveFight({
      npcMemories: [{
        npcId: 'maud',
        npcName: 'Maud',
        disposition: 'neutral',
        facts: [],
        lastSeenTurn: 1,
        location: 'Greyhollow Inn',
        present: false,
      }],
    });
    const before = live.roundCombat!.foes[0]!.hp;
    const swung = resolveEngineFight(live, 'Attack Maud');
    expect(swung!.state.roundCombat?.foes[0]?.hp ?? before).toBe(before);
  });
});

describe('Pass 53 — a healed road camp settles as rested', () => {
  it('Tabletop Make camp on the road heals and does not settle blocked', async () => {
    const start = fighter();
    const hurt = road('dnd', Math.max(1, start.character.maxHp - 6), start.character.maxHp);
    expect(hurt.journey).toBeTruthy();
    expect(applyRestHeal(hurt, 'Make camp').blocked).toBeFalsy();
    const camped = commitTravel(hurt, 'Make camp');
    expect(camped.state.character.hp).toBeGreaterThan(hurt.character.hp);
    const next = await resolveTurnHeadless(hurt, full, 'Make camp', { dryRun: true, typed: true });
    expect(next.character.hp).toBeGreaterThan(hurt.character.hp);
    expect(next.completedEvent?.settledTurn?.eventOutcome).not.toBe('blocked');
    expect(next.completedEvent?.outcome).not.toBe('blocked');
    expect(`${next.completedEvent?.engineResult ?? ''} ${next.completedEvent?.settledTurn?.fact ?? ''}`).not.toMatch(/not safe enough to rest|could not restore|strength had not/i);
  });

  it('LitRPG Make camp on the road heals and does not settle blocked', async () => {
    const hurt = road('litrpg', 23, 47);
    expect(restBlockedReason(hurt)).toBeNull();
    const next = await resolveTurnHeadless(hurt, full, 'Make camp', { dryRun: true, typed: true });
    expect(next.character.hp).toBeGreaterThan(23);
    expect(next.completedEvent?.settledTurn?.eventOutcome).not.toBe('blocked');
    expect(next.completedEvent?.outcome).not.toBe('blocked');
  });

  it('a camp broken by a road meeting stays blocked', async () => {
    const start = fighter();
    let broken: GameState | null = null;
    for (let turn = 1; turn <= 80 && !broken; turn++) {
      const base = road('dnd', Math.max(1, start.character.maxHp - 6), start.character.maxHp);
      const hurt = {
        ...base,
        turn,
        seed: `pass53-camp-${turn}`,
        journey: base.journey ? { ...base.journey, areaTier: 3, terrain: 'road', haunted: true, encounter: null } : base.journey,
      } as GameState;
      const camped = commitTravel(hurt, 'Make camp');
      if (/camp broken|there was no rest|rest is broken/i.test(`${camped.receipt ?? ''} ${(camped.extra ?? []).join(' ')} ${(camped.facts ?? []).join(' ')}`)) {
        broken = hurt;
      }
    }
    expect(broken).toBeTruthy();
    const next = await resolveTurnHeadless(broken!, full, 'Make camp', { dryRun: true, typed: true });
    expect(next.completedEvent?.settledTurn?.eventOutcome).toBe('blocked');
    expect(`${next.completedEvent?.engineResult ?? ''} ${next.completedEvent?.settledTurn?.fact ?? ''}`).toMatch(/camp broken|there was no rest|rest is broken|could not rest/i);
  });

  it('a brief rest during a fight is not done, and a peaceful LitRPG place can still rest', async () => {
    const lit = {
      ...createInitialState('Jax', 'litrpg', undefined, 'pass53-rest'),
      engineMode: 'litrpg',
      currentLocation: 'Spire Gate Plaza',
      turn: 76,
      character: { ...createInitialState('Jax', 'litrpg').character, name: 'Jax', hp: 12, maxHp: 31 },
      openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
      activeEncounter: initEncounterTerminal({
        name: 'Wolf', level: 1, hp: 11, maxHp: 11, armorClass: 12, strength: 12, dexterity: 12, constitution: 12, xpReward: 25, goldReward: 0,
      }, createInitialState('Jax', 'litrpg') as GameState),
    } as GameState;
    const steps = resolveTypedFreeText(lit, 'I take a brief rest.');
    expect(steps.receipts.join(' ')).toMatch(/not done: rest/i);
    expect(steps.receipts.some((line) => /^done: rest\b/i.test(line))).toBe(false);
    const town = { ...lit, activeEncounter: null };
    expect(restBlockedReason(town)).toBeNull();
    const rested = await resolveTurnHeadless(town, full, 'I take a brief rest.', { dryRun: true, typed: true });
    expect(rested.character.hp).toBeGreaterThan(12);
    const tableRoad = road('dnd', 4, fighter().character.maxHp);
    expect(restBlockedReason(tableRoad)).toMatch(/not safe enough to rest/i);
  });
});

describe('Pass 53 — Confront stays round by round when turn-by-turn combat is on', () => {
  it('Confront opens and continues a round fight instead of finishing it in one turn', async () => {
    const base = fighter({ turn: 31 });
    const enc = initEncounterTerminal({
      name: 'Stone Sentinel', level: 5, hp: 40, maxHp: 40, armorClass: 15, strength: 12, dexterity: 12, constitution: 12, xpReward: 50, goldReward: 0,
    }, base);
    const parked = { ...base, activeEncounter: enc, roundCombat: null } as GameState;
    const opened = await resolveTurnHeadless(parked, full, 'Confront Stone Sentinel', { dryRun: true, typed: true });
    const openedEngine = opened.completedEvent?.engineResult ?? '';
    expect(openedEngine).toMatch(/round 1 vs Stone Sentinel|VICTORY vs Stone Sentinel in 1 round/i);
    expect(openedEngine).not.toMatch(/VICTORY vs Stone Sentinel in [2-9] rounds/i);
    if (opened.activeEncounter) expect(opened.roundCombat).toBeTruthy();
    expect(opened.completedEvent?.settledTurn?.kind).toBe('attack');
    expect(openedEngine).not.toMatch(/Intimidation|Grapple/i);
    const named = initEncounterTerminal({
      name: 'Hired Blade', level: 3, hp: 40, maxHp: 40, armorClass: 15, strength: 12, dexterity: 12, constitution: 12, xpReward: 50, goldReward: 0,
    }, base);
    const namedTurn = await resolveTurnHeadless({ ...base, activeEncounter: named, roundCombat: null } as GameState, full, 'Confront Hired Blade', { dryRun: true, typed: true });
    expect(namedTurn.completedEvent?.settledTurn?.kind).toBe('attack');
    expect(namedTurn.completedEvent?.engineResult ?? '').not.toMatch(/Intimidation|Grapple/i);
    expect(namedTurn.completedEvent?.engineResult ?? '').toMatch(/Greatsword|greatsword|round 1 vs Hired Blade/i);
    const live = liveFight();
    const swung = resolveEngineFight(live, 'Confront Hired Blade');
    expect(swung!.receipts.join(' ')).toMatch(/Greatsword/i);
    expect(swung!.receipts.join(' ')).not.toMatch(/speak freely/i);
    expect(swung!.state.roundCombat?.foes[0]?.hp ?? 30).toBeLessThan(30);
    const liveTurn = await resolveTurnHeadless(live, full, 'Confront Hired Blade', { dryRun: true, typed: true });
    expect(liveTurn.roundCombat?.foes[0]?.hp ?? 30).toBeLessThan(30);
    expect(liveTurn.completedEvent?.settledTurn?.kind).toBe('attack');
    expect(liveTurn.completedEvent?.engineResult ?? '').toMatch(/Greatsword|greatsword/i);
  });
});

describe('Pass 53 — combatResolveMode chooses instant or turn-by-turn fights', () => {
  it('full keeps round combat for a built sheet, and auto settles the fight at once', async () => {
    const base = fighter({ turn: 40 });
    expect(usesRoundCombat({ ...base, combatResolveMode: 'full' })).toBe(true);
    expect(usesRoundCombat({ ...base, combatResolveMode: 'auto' })).toBe(false);
    const enc = initEncounterTerminal({
      name: 'Stone Sentinel', level: 5, hp: 40, maxHp: 40, armorClass: 15, strength: 12, dexterity: 12, constitution: 12, xpReward: 50, goldReward: 0,
    }, base);
    const parked = { ...base, activeEncounter: enc, roundCombat: null } as GameState;
    const turned = await resolveTurnHeadless(parked, full, 'Confront Stone Sentinel', { dryRun: true, typed: true });
    const turnedEngine = turned.completedEvent?.engineResult ?? '';
    expect(turnedEngine).toMatch(/round 1 vs Stone Sentinel|VICTORY vs Stone Sentinel in 1 round/i);
    if (turned.activeEncounter) expect(turned.roundCombat).toBeTruthy();
    const instant = await resolveTurnHeadless(parked, auto, 'Confront Stone Sentinel', { dryRun: true, typed: true });
    expect(instant.roundCombat ?? null).toBeNull();
    expect(instant.completedEvent?.engineResult ?? '').toMatch(/VICTORY|DEFEAT|fight is over|goes down/i);
    expect(instant.completedEvent?.engineResult ?? '').not.toMatch(/round 1 vs Stone Sentinel — the fight goes on/i);
  });
});
