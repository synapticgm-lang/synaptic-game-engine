/**
 * Engine-level Monte Carlo. Every roll, drop, XP award and shop price comes from
 * the live modules — this file only loops seeds and records the results.
 */
import { applyCharacterXpGain } from '../../src/game/characterXp';
import { simulateCombat, type EnemyStats } from '../../src/game/combat';
import { rollLoot } from '../../src/game/lootTableRegistry';
import { buyItem, getSellPrice, merchantStock, sellItem, MODE_SHOP_STOCK } from '../../src/game/merchant';
import { purseGold, tabletopCoins } from '../../src/game/rules/coins';
import { SRD_MONSTERS } from '../../src/game/rules/srdMonsters';
import { mulberry32 } from '../../src/game/seededRng';
import type { GameState, Rarity } from '../../src/game/types';
import { milestoneXp } from '../../src/game/xpRules';
import { startLabGame } from './host';
import { LAB_MODES, type CombatSimSummary, type EconomySimSummary, type EngineSimResult, type LabMode } from './types';

const RARITIES: Rarity[] = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'];

function emptyRarity(): Record<string, number> {
  return Object.fromEntries(RARITIES.map((r) => [r, 0]));
}

/** Early trash foe built from the live dungeon spawn numbers (ledgerCombat.spawnRoomEncounter). */
export function earlyTrashFoe(level = 1): EnemyStats {
  const maxHp = 14 + level * 2;
  return {
    name: 'Keep trash',
    level,
    hp: maxHp,
    maxHp,
    attack: 3,
    defense: 10,
    armorClass: 10 + Math.min(4, level),
    xpReward: 25,
    goldReward: 5,
    lootProfile: 'mob',
    creatureLevel: level,
  };
}

/** Tabletop early foe from the SRD 5.2 monster table (first matching low-CR block). */
export function srdEarlyFoe(): EnemyStats {
  const block = SRD_MONSTERS.find((m) => m.cr === '1/4' || m.cr === '1/8' || m.cr === '1') ?? SRD_MONSTERS[0]!;
  return {
    name: block.name,
    level: 1,
    hp: block.hp,
    maxHp: block.hp,
    attack: Math.max(1, block.attack.toHit),
    defense: block.ac,
    armorClass: block.ac,
    xpReward: 50,
    goldReward: 0,
    lootProfile: 'mob',
    cr: block.cr,
    creatureLevel: 1,
  };
}

function foeFor(mode: LabMode): EnemyStats {
  return mode === 'dnd' ? srdEarlyFoe() : earlyTrashFoe(1);
}

function goldOf(state: GameState): number {
  if (state.engineMode === 'dnd') return purseGold(tabletopCoins(state));
  return state.gold ?? 0;
}

function shopName(mode: LabMode, state: GameState): string | null {
  if (mode === 'litrpg' || mode === 'rpg') return MODE_SHOP_STOCK[mode][0]?.name ?? null;
  const stock = merchantStock(String(state.seed || 'shop'));
  return stock[0]?.name ?? null;
}

export function runEngineSims(opts: { sims: number; seed: number; modes?: LabMode[] }): EngineSimResult {
  const modes = opts.modes ?? [...LAB_MODES];
  const combat: CombatSimSummary[] = [];
  const economy: EconomySimSummary[] = [];
  const xpCurve: EngineSimResult['xpCurve'] = [];

  for (const mode of modes) {
    const rarity = emptyRarity();
    let wins = 0;
    let rounds = 0;
    let damage = 0;
    let gold = 0;
    let xp = 0;
    let startGoldSum = 0;
    let endGoldSum = 0;
    let buys = 0;
    let sells = 0;
    let failedBuys = 0;
    let levelSum = 0;
    let xpSum = 0;

    for (let i = 0; i < opts.sims; i++) {
      const seed = (opts.seed + i * 17 + mode.length * 101) >>> 0;
      const rng = mulberry32(seed);
      const state = startLabGame(mode, seed);
      const foe = foeFor(mode);
      const fight = simulateCombat(state, foe, { rng });
      if (fight.victory) wins += 1;
      rounds += fight.rounds;
      damage += fight.damageReceived;
      gold += fight.goldGained;
      xp += fight.xpGained;
      for (const item of fight.loot ?? []) {
        rarity[item.rarity] = (rarity[item.rarity] ?? 0) + 1;
      }

      const drop = rollLoot({
        profile: 'mob',
        state,
        seed: `${seed}:loot`,
        rng: mulberry32(seed ^ 0x1007),
        creatureLevel: 1,
        foeName: foe.name,
        cr: foe.cr ?? null,
      });
      for (const item of drop.items ?? []) {
        rarity[item.rarity] = (rarity[item.rarity] ?? 0) + 1;
      }

      const award = milestoneXp(mode, 'encounter', {
        level: state.character.level,
        foeLevel: 1,
        cr: foe.cr ?? null,
      });
      const progressed = applyCharacterXpGain(state.character, award.amount, mode);
      levelSum += progressed.character.level;
      xpSum += progressed.character.xp;

      const startGold = goldOf(state);
      startGoldSum += startGold;
      let purse = { ...state, gold: startGold + (fight.goldGained || 0) + (drop.gold ?? 0) };
      const buyName = shopName(mode, purse);
      if (buyName) {
        const bought = buyItem(purse, buyName, 1);
        if (bought.ok && bought.newState) {
          buys += 1;
          purse = bought.newState;
        } else {
          failedBuys += 1;
        }
      }
      const sellable = (purse.inventory ?? []).find((it) => !it.equipped);
      if (sellable) {
        const sold = sellItem(purse, sellable.id);
        if (sold.ok && sold.newState) {
          sells += 1;
          purse = sold.newState;
        } else {
          void getSellPrice(sellable);
        }
      }
      endGoldSum += goldOf(purse);
    }

    const n = Math.max(1, opts.sims);
    combat.push({
      mode,
      fights: opts.sims,
      wins,
      winRate: wins / n,
      meanRounds: rounds / n,
      meanDamageTaken: damage / n,
      meanGold: gold / n,
      meanXp: xp / n,
      rarity,
    });
    economy.push({
      mode,
      trials: opts.sims,
      meanStartGold: startGoldSum / n,
      meanEndGold: endGoldSum / n,
      buys,
      sells,
      failedBuys,
    });
    xpCurve.push({
      mode,
      awards: opts.sims,
      meanLevel: levelSum / n,
      meanXp: xpSum / n,
    });
  }

  return { combat, economy, xpCurve };
}
