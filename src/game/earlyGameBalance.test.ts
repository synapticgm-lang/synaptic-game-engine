/**
 * Early-game balance: XP in the first beats, a starting purse that can buy a staple,
 * and L1 fight win rates with real tension. Offline and deterministic.
 */
import { describe, expect, it } from 'vitest';
import { buildNewGameState, stampOpening } from './fateAutoplay';
import { resolveTurnHeadless } from './resolveTurn';
import { createDefaultSettings } from './defaults';
import { simulateCombat, type EnemyStats } from './combat';
import { buyItem, ensuredShelf, merchantHere, MODE_SHOP_STOCK, modeBuyGp } from './merchant';
import { mulberry32, pinDice } from './seededRng';
import { enableAutoplayTestLab } from './testLab';
import { setActiveSubscriptionTier } from './subscriptionTiers';
import { originPad, settleOrigin } from './rules/rpgOrigin';
import { classOfferPad } from './rules/characterClass';
import { creationChips, tabletopCreationPending } from './tabletop/creationFlow';
import { sceneOptionCount } from './finalOptions';
import { earlyEnemyAttack } from './recoveryRules';
import { earlyTrashAc, earlyTrashHp, earlyTrashStrength } from './rules/earlyEncounter';
import { resolveEngineFight } from './engineFight';
import { initEncounterTerminal } from './encounterTerminalFsm';
import { applyTabletopSheet, PREGENS, resolveSheet } from './tabletop/characterBuild';
import { runArcDirectorBeforeGm, shouldSpawnCombat } from './arcDirector';
import { SEEK_FIGHT_CHIP } from './rules/wildlifeConfig';
import { milestoneXp } from './xpRules';
import type { EngineMode, GameState } from './types';

const SETTINGS = { ...createDefaultSettings(), subscriptionTier: 'free' as const };

function installLocalStorage(): void {
  const g = globalThis as unknown as { localStorage?: Storage };
  if (g.localStorage) return;
  const store = new Map<string, string>();
  g.localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
  } as Storage;
}

function start(mode: EngineMode, seed: number): GameState {
  installLocalStorage();
  pinDice(mulberry32(seed ^ 0xd1ce5));
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const bible = mode === 'litrpg'
    ? { bibleId: 'summoned-pact', personality: 'cold-system' }
    : mode === 'rpg'
      ? { bibleId: 'salt-road-heist', personality: 'cold-system' }
      : { bibleId: 'cursed-keep', personality: 'chilled-gm' };
  return stampOpening(buildNewGameState({
    bibleId: bible.bibleId,
    characterName: 'Jax',
    seed,
    personality: bible.personality,
    engineMode: mode,
    tabletopCreation: mode === 'dnd',
  }).state);
}

function setupLabels(state: GameState): string[] | null {
  const setup = originPad(state) ?? classOfferPad(state) ?? (tabletopCreationPending(state) ? creationChips(state) : null);
  return setup?.length ? setup : null;
}

async function settleSetup(state: GameState): Promise<GameState> {
  let s = state;
  for (let i = 0; i < 8 && setupLabels(s); i++) {
    const labels = setupLabels(s)!;
    s = await resolveTurnHeadless(s, SETTINGS, labels.find((l) => /^quick start$/i.test(l)) ?? labels[0]!, { dryRun: true });
  }
  return s;
}

function offered(state: GameState): string[] {
  return state.offeredPad?.choices?.length ? state.offeredPad.choices : (state.choices ?? []);
}

function liveHubFoe(state: GameState): EnemyStats {
  const lvl = state.character.level ?? 1;
  return {
    name: 'Hub trash',
    level: lvl,
    hp: earlyTrashHp(lvl),
    maxHp: earlyTrashHp(lvl),
    attack: earlyEnemyAttack(state, Math.max(1, Math.floor(earlyTrashStrength(lvl) / 2))),
    defense: 3,
    armorClass: earlyTrashAc(lvl),
    xpReward: 25,
    goldReward: 5,
  };
}

function storyWinRate(state: GameState, n: number, seed: number): number {
  let wins = 0;
  const foe = liveHubFoe(state);
  for (let i = 0; i < n; i++) {
    const rng = mulberry32((seed + i * 17) >>> 0);
    const fight = simulateCombat({ ...state, character: { ...state.character, hp: state.character.maxHp } }, foe, { rng });
    if (fight.victory) wins += 1;
  }
  return wins / n;
}

function tabletopFight(state: GameState, foeName: string, seed: number, action: string) {
  pinDice(mulberry32(seed));
  const enc = initEncounterTerminal({
    name: foeName, level: 1, hp: 16, maxHp: 16, armorClass: 12,
    strength: 12, dexterity: 12, constitution: 12, xpReward: 25, goldReward: 5,
  }, state, { forcedSpawnKey: foeName, source: 'balance-test' });
  let live: GameState = {
    ...state,
    turn: 4,
    activeEncounter: enc,
    character: { ...state.character, hp: state.character.maxHp },
    sceneFacts: { ...(state.sceneFacts as GameState['sceneFacts']), present: [foeName] },
    openingEstablishment: { ...(state.openingEstablishment as GameState['openingEstablishment']), complete: true },
    firstFightGateDone: true,
    arcDirector: { ...(state.arcDirector ?? {}), encounterClearedReceipts: [{ name: 'prior scrap', turn: 1, outcome: 'victory' }] },
  };
  let rounds = 0;
  while (live.activeEncounter && live.character.hp > 0 && live.playPhase !== 'down' && rounds < 20) {
    rounds += 1;
    const fought = resolveEngineFight(live, action);
    if (!fought) break;
    live = fought.state;
  }
  return !live.activeEncounter && live.character.hp > 0 && live.playPhase !== 'down';
}

describe('early-game XP, purse, and fight curve', () => {
  it('Story RPG origin grants SRD background coin enough for a starter staple', () => {
    const open = start('rpg', 56000);
    expect(open.gold ?? 0).toBe(0);
    const settled = settleOrigin({ ...open, openingEstablishment: { ...(open.openingEstablishment as object), complete: true } } as GameState, 'Quick start');
    expect(settled.state.gold).toBeGreaterThanOrEqual(8);
    const staple = MODE_SHOP_STOCK.rpg.find((r) => r.itemType === 'consumable')!;
    const price = modeBuyGp('rpg', staple.itemType, staple.rarity)!;
    expect(settled.state.gold).toBeGreaterThanOrEqual(price);
    const bought = buyItem(settled.state, staple.name, 1);
    expect(bought.ok, bought.reason).toBe(true);
  });

  it('tabletop opening town has a trader and the starting purse buys a staple', async () => {
    let s = await settleSetup(start('dnd', 56000));
    expect(s.gold ?? 0).toBeGreaterThan(0);
    s = await resolveTurnHeadless(s, SETTINGS, 'Travel toward Greyhollow Inn', { dryRun: true });
    s = await resolveTurnHeadless(s, SETTINGS, 'Walk on', { dryRun: true });
    expect(s.currentLocation).toMatch(/Greyhollow Inn/i);
    const trader = merchantHere(s);
    expect(trader, 'inn or apothecary trader should be present in town').toBeTruthy();
    const live = ensuredShelf(s);
    expect(live?.rows.length).toBeGreaterThan(0);
    const staple = [...(live!.rows)].sort((a, b) => a.price - b.price)[0]!;
    const bought = buyItem(live!.state, staple.name, 1);
    expect(bought.ok, bought.reason).toBe(true);
  }, 30_000);

  it('Story RPG talk and scout pay XP in the opening beats', async () => {
    let s = await settleSetup(start('rpg', 56000));
    expect(s.character.xp ?? 0).toBe(0);
    const scout = offered(s).find((l) => /scout/i.test(l)) ?? 'Scout the caravan camp from cover';
    s = await resolveTurnHeadless(s, SETTINGS, scout, { dryRun: true });
    const afterScout = s.character.xp ?? 0;
    const talk = offered(s).find((l) => /^Talk to /i.test(l)) ?? 'Talk to Vessa';
    s = await resolveTurnHeadless(s, SETTINGS, talk, { dryRun: true });
    expect(afterScout).toBeGreaterThan(0);
    expect(s.character.xp ?? 0).toBeGreaterThan(afterScout);
  }, 30_000);

  it('tabletop seek-fight can spawn before turn 8 and a won fight pays CR XP', async () => {
    let s = await settleSetup(start('dnd', 56000));
    expect(s.turn).toBeLessThan(8);
    expect(s.character.xp ?? 0).toBe(0);
    expect(shouldSpawnCombat(s, SEEK_FIGHT_CHIP)).toBe(true);
    const directed = runArcDirectorBeforeGm(s, SEEK_FIGHT_CHIP);
    expect(
      directed.state.activeEncounter || directed.state.sceneFacts?.pendingEncounter || directed.state.pendingFirstFight,
    ).toBeTruthy();
    expect(milestoneXp('dnd', 'encounter', { cr: '1/8' }).amount).toBe(25);
    expect(milestoneXp('dnd', 'questStep', { level: 1 }).amount).toBe(0);

    s = await resolveTurnHeadless(s, SETTINGS, 'Travel toward Greyhollow Inn', { dryRun: true });
    s = await resolveTurnHeadless(s, SETTINGS, 'Walk on', { dryRun: true });
    s = await resolveTurnHeadless(s, SETTINGS, SEEK_FIGHT_CHIP, { dryRun: true, typed: true });
    for (let i = 0; i < 6 && !offered(s).some((l) => /^Fight$/i.test(l)) && !s.activeEncounter; i++) {
      const wait = offered(s).find((l) => /wait|look around|search|talk/i.test(l)) ?? offered(s)[0] ?? 'Wait';
      s = await resolveTurnHeadless(s, SETTINGS, wait, { dryRun: true });
    }
    expect(s.turn).toBeLessThanOrEqual(8);
    expect(offered(s).some((l) => /^Fight$/i.test(l)) || !!s.activeEncounter).toBe(true);
    if (!s.activeEncounter) {
      s = await resolveTurnHeadless(s, SETTINGS, 'Fight', { dryRun: true });
    }
    for (let i = 0; i < 16 && (s.activeEncounter || s.roundCombat) && (s.character.hp ?? 0) > 0; i++) {
      const attack = offered(s).find((l) => /attack|press the attack|strike|cast /i.test(l))
        ?? `Attack ${s.activeEncounter?.name ?? 'the foe'}`;
      s = await resolveTurnHeadless(s, SETTINGS, attack, { dryRun: true, typed: true });
    }
    expect(s.character.xp ?? 0).toBeGreaterThan(0);
    expect(s.turn).toBeLessThanOrEqual(8);
  }, 60_000);

  it('LitRPG and Story RPG L1 hub fights land in the 75–88% band and spend HP', async () => {
    for (const mode of ['litrpg', 'rpg'] as const) {
      const s = await settleSetup(start(mode, 56000));
      const rate = storyWinRate(s, 200, 56000);
      expect(rate, `${mode} win rate ${rate}`).toBeGreaterThanOrEqual(0.75);
      expect(rate, `${mode} win rate ${rate}`).toBeLessThanOrEqual(0.88);
      let dmg = 0;
      const foe = liveHubFoe(s);
      for (let i = 0; i < 40; i++) {
        const fight = simulateCombat(
          { ...s, character: { ...s.character, hp: s.character.maxHp } },
          foe,
          { rng: mulberry32((56000 + i * 17) >>> 0) },
        );
        dmg += fight.damageReceived;
      }
      expect(dmg / 40).toBeGreaterThan(5);
    }
  }, 30_000);

  it('tabletop L1 sensible fights stay fair across the four pregens', async () => {
    const base = await settleSetup(start('dnd', 56000));
    const rates: number[] = [];
    for (const p of PREGENS) {
      const sheet = resolveSheet({
        classId: p.picks.classId,
        speciesId: p.picks.speciesId,
        backgroundId: p.picks.backgroundId,
        method: 'standard-array',
        kitId: 'A',
        source: 'build',
        baseScores: { STR: 15, DEX: 14, CON: 13, INT: 12, WIS: 10, CHA: 8 },
      });
      const s = applyTabletopSheet(base, sheet);
      const caster = p.picks.classId === 'wizard' || p.picks.classId === 'cleric';
      const foe = (s.character.maxHp ?? 0) <= 10 ? 'Bandit' : 'Goblin Warrior';
      const action = p.picks.classId === 'wizard' ? 'Cast Fire Bolt' : `Attack ${foe}`;
      let wins = 0;
      const n = 80;
      for (let i = 0; i < n; i++) {
        if (tabletopFight(s, foe, 2000 + i * 19, action)) wins += 1;
      }
      const rate = wins / n;
      rates.push(rate);
      expect(rate, `${p.label} ${rate}`).toBeGreaterThanOrEqual(0.6);
      expect(rate, `${p.label} ${rate}`).toBeLessThanOrEqual(0.95);
    }
    const mean = rates.reduce((a, b) => a + b, 0) / rates.length;
    expect(mean).toBeGreaterThanOrEqual(0.75);
    expect(mean).toBeLessThanOrEqual(0.88);
  }, 30_000);

  it('scene pads stay 4 / 4 / 3 after opening setup', async () => {
    for (const mode of ['litrpg', 'rpg', 'dnd'] as const) {
      const s = await settleSetup(start(mode, 56000));
      const labels = offered(s).filter((l) => !/^Origin:/i.test(l) && !/^Choose /i.test(l));
      if (labels.length) expect(labels.length).toBe(sceneOptionCount(mode));
    }
  }, 30_000);
});
