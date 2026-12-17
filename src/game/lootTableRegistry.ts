/** Loot table registry: seeded drops, pity, biome filter. Catalog: data/encounters/D9_loot_tables.json. */
import type { CoinPurse, GameState, Item, ItemType, Rarity } from './types';
import { HOARD_COINS, INDIVIDUAL_COINS, crNumber, rollCoinTable } from './rules/coinTables';
import { purseCp } from './rules/coins';
import { rollLootRarityWithPity } from './dungeonSeed';
import { difficultyRow } from './difficultyRules';
import { createHashRng, sinHashUnit } from './seededRng';
import { weaponCategory, type WeaponCategory } from './checkRules';
import { resolveLocalAreaLevel, type AreaLevelSource } from './placeAuthority';
import lootTablesData from './data/encounters/D9_loot_tables.json';
import { magicItem, magicItemsAtRarity } from './rules/magicItems';
import { SRD_MONSTERS } from './rules/srdMonsters';
import { srdGearRow } from './tabletop/characterBuild';
import { modeBuyGp } from './merchant';
import { WORLD_MAX_CREATURE_LEVEL, itemLevelValueMult } from './rules/wildlifeConfig';

export interface LootEntry {
  id: string;
  category: 'currency' | 'crafting' | 'consumable' | 'equipment' | 'weapon-component' | 'progression' | 'quest-item';
  weight: number;
  quantity: string; // e.g. "8-18", "1-3"
  tags: string[];
}

export interface LootTable {
  rolls: number;
  entries: LootEntry[];
  guarantees: string[];
}

export interface ModeLootTables {
  currency: string;
  tables: {
    trash: LootTable;
    elite: LootTable;
    boss: LootTable;
  };
}

export interface LootCatalog {
  schemaVersion: string;
  catalogId: string;
  globalRules: {
    seededSelection: boolean;
    previewCategoriesBeforeEncounter: boolean;
    applyOnlyAfterTerminal: boolean;
    idempotentCommitRequired: boolean;
    duplicateUniqueConvertsTo: string;
    pityCounters: {
      eliteRareAfterMisses: number;
      bossBuildItemGuaranteed: boolean;
    };
    outcomeMultipliers: {
      victory: number;
      negotiated: number;
      partial: number;
      fled: number;
      defeat: number;
    };
  };
  modes: {
    litrpg: ModeLootTables;
    dnd: ModeLootTables;
    rpg: ModeLootTables;
    pyoa: ModeLootTables;
  };
}

// Validated catalog at module load time
const LOOT_CATALOG: LootCatalog = lootTablesData as LootCatalog;

// Pity counter tracking per save
interface PityCounters {
  eliteMisses: number;
  lastRareEncounter: number | null;
}

/**
 * Seeded random number generator for deterministic loot
 */

/**
 * Parse quantity string (e.g. "8-18") into random value using seed
 */
function parseQuantity(quantityStr: string, seed: string): number {
  if (!quantityStr.includes('-')) {
    return parseInt(quantityStr, 10);
  }
  
  const [min, max] = quantityStr.split('-').map(s => parseInt(s, 10));
  const range = max - min;
  return min + Math.floor(sinHashUnit(seed + '-qty') * (range + 1));
}

/**
 * Select entries from loot table using weighted seeded random
 */
function selectLootEntries(
  table: LootTable,
  seed: string,
  biome: string,
  pityCounters: PityCounters,
  turnIndex: number
): LootEntry[] {
  const selected: LootEntry[] = [];
  const totalWeight = table.entries.reduce((sum, e) => sum + e.weight, 0);
  
  for (let roll = 0; roll < table.rolls; roll++) {
    const rollSeed = `${seed}-roll${roll}`;
    const rand = sinHashUnit(rollSeed);
    let accumulated = 0;
    
    for (const entry of table.entries) {
      accumulated += entry.weight / totalWeight;
      
      if (rand <= accumulated) {
        // Apply biome filtering for biome-derived items
        if (entry.tags.includes('biome-derived')) {
          // Biome-specific filtering would go here
          // For now, accept all biome-derived items
        }
        
        selected.push(entry);
        break;
      }
    }
  }
  
  // Apply pity counter logic for rare equipment
  const hasRareEquipment = selected.some(e => 
    e.category === 'equipment' && e.tags.includes('rare')
  );
  
  if (!hasRareEquipment && table === LOOT_CATALOG.modes.litrpg.tables.elite) {
    pityCounters.eliteMisses++;
    
    if (pityCounters.eliteMisses >= LOOT_CATALOG.globalRules.pityCounters.eliteRareAfterMisses) {
      // Force add a rare equipment item
      const rareEntry = table.entries.find(e => 
        e.category === 'equipment' && e.tags.includes('rare')
      );
      if (rareEntry) {
        selected.push(rareEntry);
        pityCounters.eliteMisses = 0;
        pityCounters.lastRareEncounter = turnIndex;
      }
    }
  } else if (hasRareEquipment) {
    pityCounters.eliteMisses = 0;
    pityCounters.lastRareEncounter = turnIndex;
  }
  
  return selected;
}

/**
 * Generate loot for an encounter aftermath
 */
export interface LootReceipt {
  items: Array<{
    id: string;
    category: string;
    quantity: number;
    tags: string[];
  }>;
  currency: {
    type: string;
    amount: number;
  };
  appliedMultiplier: number;
  pityCounterUpdate?: Partial<PityCounters>;
  /** 28d — engine rarity roll for the source profile (rollLoot), when a profile is given. */
  rarityRoll?: LootRollResult;
}

export function generateLoot(
  mode: 'litrpg' | 'dnd' | 'rpg' | 'pyoa',
  role: 'trash' | 'elite' | 'boss',
  outcome: 'victory' | 'negotiated' | 'partial' | 'fled' | 'defeat',
  biome: string,
  seed: string,
  state: GameState,
  /** 28d — source profile; adds the engine rarity roll (rollLoot) to the receipt. */
  profile?: LootProfile
): LootReceipt {
  const modeTables = LOOT_CATALOG.modes[mode];
  const table = modeTables.tables[role];
  const multiplier = LOOT_CATALOG.globalRules.outcomeMultipliers[outcome];
  
  // Initialize or load pity counters
  const pityCounters: PityCounters = {
    eliteMisses: (state as any).lootPityCounters?.eliteMisses ?? 0,
    lastRareEncounter: (state as any).lootPityCounters?.lastRareEncounter ?? null
  };
  
  // Select entries
  const selectedEntries = selectLootEntries(
    table,
    seed,
    biome,
    pityCounters,
    state.turnIndex
  );
  
  // Calculate quantities and apply multiplier
  const items = selectedEntries.map(entry => ({
    id: entry.id,
    category: entry.category,
    quantity: Math.max(1, Math.floor(parseQuantity(entry.quantity, seed + entry.id) * multiplier)),
    tags: entry.tags
  }));
  
  // Calculate currency
  const currencyEntries = selectedEntries.filter(e => e.category === 'currency');
  const totalCurrency = currencyEntries.reduce((sum, entry) => 
    sum + parseQuantity(entry.quantity, seed + entry.id), 0
  );
  
  return {
    items: items.filter(i => i.category !== 'currency'),
    currency: {
      type: modeTables.currency,
      amount: Math.floor(totalCurrency * multiplier)
    },
    appliedMultiplier: multiplier,
    pityCounterUpdate: pityCounters,
    rarityRoll: profile ? rollLoot({ profile, state, seed }) : undefined
  };
}

/**
 * Get loot preview categories before encounter (telegraph support)
 */
export function getLootPreview(
  mode: 'litrpg' | 'dnd' | 'rpg' | 'pyoa',
  role: 'trash' | 'elite' | 'boss'
): string[] {
  if (!LOOT_CATALOG.globalRules.previewCategoriesBeforeEncounter) {
    return [];
  }
  
  const table = LOOT_CATALOG.modes[mode].tables[role];
  const categories = new Set(table.entries.map(e => e.category));
  return Array.from(categories);
}

/**
 * Check if loot commit is idempotent (no duplicate unique items)
 */
export function validateLootCommit(
  receipt: LootReceipt,
  existingInventory: string[]
): { valid: boolean; conflicts: string[] } {
  if (!LOOT_CATALOG.globalRules.idempotentCommitRequired) {
    return { valid: true, conflicts: [] };
  }
  
  const uniqueItems = receipt.items.filter(i => i.tags.includes('unique'));
  const conflicts = uniqueItems
    .filter(item => existingInventory.includes(item.id))
    .map(item => item.id);
  
  return {
    valid: conflicts.length === 0,
    conflicts
  };
}

/**
 * Convert duplicate unique items to mode-specific currency
 */
export function convertDuplicateUniques(
  receipt: LootReceipt,
  mode: 'litrpg' | 'dnd' | 'rpg' | 'pyoa',
  existingInventory: string[]
): LootReceipt {
  const validation = validateLootCommit(receipt, existingInventory);
  
  if (validation.valid) {
    return receipt;
  }
  
  // Convert conflicting uniques to currency
  const currencyPerUnique = 100; // Base value, could be item-specific
  const additionalCurrency = validation.conflicts.length * currencyPerUnique;
  
  return {
    ...receipt,
    items: receipt.items.filter(item => !validation.conflicts.includes(item.id)),
    currency: {
      ...receipt.currency,
      amount: receipt.currency.amount + additionalCurrency
    }
  };
}

/**
 * Apply boss build item guarantee
 */
export function applyBossBuildGuarantee(
  receipt: LootReceipt,
  role: 'trash' | 'elite' | 'boss',
  buildTags: string[]
): LootReceipt {
  if (role !== 'boss' || !LOOT_CATALOG.globalRules.pityCounters.bossBuildItemGuaranteed) {
    return receipt;
  }
  
  const hasBuildItem = receipt.items.some(item => 
    buildTags.some(tag => item.tags.includes(tag))
  );
  
  if (hasBuildItem) {
    return receipt;
  }
  
  // Force add a build-relevant item
  // This would typically look at the player's active build and add a relevant drop
  // For now, return as-is (requires build system integration)
  return receipt;
}

// ─────────────────────────────────────────────────────────────────────────────
// 28d — LOOT-RESEARCH.md §4: one engine loot roll. Source profiles, SynapticGM treasure tables for D&D (dice shown),
// no duplicate Legendary, 80% class fit, shared difficulty table. The AI never rolls loot.
// Rarity curves + pity are the existing dungeonSeed rollLootRarityWithPity (no parallel system).
//
// D&D treasure: SynapticGM treasure tables (original) — coin purse, treasure cache and item rarity by level.
// 28e: our own dice, amounts, CR bands and rarity splits.
// ─────────────────────────────────────────────────────────────────────────────

export type LootProfile =
  | 'mob'
  | 'miniBoss'
  | 'boss'
  | 'chestBronze'
  | 'chestSilver'
  | 'chestGold'
  | 'rareEncounter'
  | 'rareSpawn';

export interface LootProfileRow {
  label: string;
  /** Rarity rolls before difficulty (Hard adds lootExtraBossRolls to boss). */
  rolls: number;
  /** Rarity tier step. Mini-boss / boss use the difficulty table's bossRarityTierBonus instead. */
  tierBonus: number;
  /** Chance (%) the whole drop is nothing (Diablo 2 NoDrop). */
  noDropPct: number;
  /** At least one item of this rarity or better. */
  floor: Rarity | null;
  /** Boss first kill: at least one item of this rarity or better. */
  firstKillFloor: Rarity | null;
  /** A rare encounter resets the dry-streak pity. */
  resetsPity: boolean;
  /** Maps onto the D9 catalog role (trash / elite / boss). */
  tableRole: 'trash' | 'elite' | 'boss';
  /** D&D: which 5e table. */
  dndTable: 'purse' | 'cache';
  /** DCC-style chest / box label (LitRPG shows it). */
  boxLabel?: 'Bronze' | 'Silver' | 'Gold';
  /** No item above this many rarity steps over the area tier (tier 1 + 1 = Rare), so a low path never drops endgame loot. */
  ceilingAboveTier?: number;
}

export const LOOT_PROFILES: Readonly<Record<LootProfile, LootProfileRow>> = {
  mob: { label: 'Mob', rolls: 1, tierBonus: 0, noDropPct: 35, floor: null, firstKillFloor: null, resetsPity: false, tableRole: 'trash', dndTable: 'purse' },
  miniBoss: { label: 'Mini-boss', rolls: 2, tierBonus: 1, noDropPct: 0, floor: 'Uncommon', firstKillFloor: null, resetsPity: false, tableRole: 'elite', dndTable: 'purse' },
  boss: { label: 'Boss', rolls: 3, tierBonus: 1, noDropPct: 0, floor: 'Rare', firstKillFloor: 'Epic', resetsPity: false, tableRole: 'boss', dndTable: 'cache' },
  chestBronze: { label: 'Bronze chest', rolls: 1, tierBonus: 0, noDropPct: 0, floor: null, firstKillFloor: null, resetsPity: false, tableRole: 'trash', dndTable: 'cache', boxLabel: 'Bronze' },
  chestSilver: { label: 'Silver chest', rolls: 2, tierBonus: 0, noDropPct: 0, floor: null, firstKillFloor: null, resetsPity: false, tableRole: 'elite', dndTable: 'cache', boxLabel: 'Silver' },
  chestGold: { label: 'Gold chest', rolls: 3, tierBonus: 0, noDropPct: 0, floor: null, firstKillFloor: null, resetsPity: false, tableRole: 'boss', dndTable: 'cache', boxLabel: 'Gold' },
  rareEncounter: { label: 'Rare encounter', rolls: 1, tierBonus: 2, noDropPct: 0, floor: 'Epic', firstKillFloor: null, resetsPity: true, tableRole: 'elite', dndTable: 'cache' },
  rareSpawn: { label: 'Rare spawn', rolls: 1, tierBonus: 0, noDropPct: 0, floor: 'Uncommon', firstKillFloor: null, resetsPity: false, tableRole: 'elite', dndTable: 'purse', ceilingAboveTier: 1 },
};

/** Chest grade 1–3 (dungeonSeed HiddenLoot.grade) → profile. */
export function chestProfileForGrade(grade: number | undefined): LootProfile {
  return grade === 3 ? 'chestGold' : grade === 2 ? 'chestSilver' : 'chestBronze';
}

/** Encounter card → loot profile (boss / elite ids and sources; everything else is a mob). */
export function profileForEncounter(
  enc: { encounterId?: string; source?: string; forcedSpawnKey?: string; name?: string } | null | undefined
): LootProfile {
  const key = `${enc?.encounterId ?? ''} ${enc?.source ?? ''} ${enc?.forcedSpawnKey ?? ''}`;
  if (/boss/i.test(key)) return 'boss';
  if (/rare[-_ ]?encounter/i.test(key)) return 'rareEncounter';
  if (/rare[-_ ]?spawn/i.test(key)) return 'rareSpawn';
  if (/elite|mini[-_ ]?boss/i.test(key)) return 'miniBoss';
  return 'mob';
}

const LOOT_RARITIES: Rarity[] = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'];
const rarityIdx = (r: Rarity): number => LOOT_RARITIES.indexOf(r);

export type LootItemCategory = WeaponCategory | 'armour' | 'focus' | 'trinket';

const BASE_NAMES: Record<LootItemCategory, string> = {
  blade: 'Longsword',
  axe: 'Hand Axe',
  blunt: 'Mace',
  polearm: 'Spear',
  bow: 'Shortbow',
  firearm: 'Pistol',
  unarmed: 'Knuckle Wraps',
  armour: 'Jerkin',
  focus: 'Focus Charm',
  trinket: 'Pendant',
};

/** Named Legendaries — each drops once until the pool is exhausted (Hearthstone-style duplicate protection). */
export const LEGENDARY_POOL: ReadonlyArray<{ name: string; category: LootItemCategory }> = [
  { name: 'Dawnsplitter', category: 'blade' },
  { name: 'Oathkeeper Axe', category: 'axe' },
  { name: 'Stoneheart Maul', category: 'blunt' },
  { name: 'Windpiercer Spear', category: 'polearm' },
  { name: 'Hollowstring Bow', category: 'bow' },
  { name: 'The Last Word', category: 'firearm' },
  { name: 'Ironvow Wraps', category: 'unarmed' },
  { name: 'Aegis of Embers', category: 'armour' },
  { name: 'Starwell Focus', category: 'focus' },
  { name: 'Lodestar Pendant', category: 'trinket' },
];

/** Share of drops that fit the player's build (Diablo 3 Smart Loot uses 85%). */
export const CLASS_FIT_SHARE = 0.8;

/** The player's build: weapon proficiencies, else the equipped weapon, else the highest attribute. */
export function classFitCategories(state: GameState): LootItemCategory[] {
  const profs = state.character?.weaponProficiencies ?? [];
  if (profs.length) return [...profs, 'armour'];
  const held = (state.inventory ?? []).find((i) => i.equipped && /hand|weapon|main/i.test(i.slot ?? ''));
  if (held?.name) {
    const cat = weaponCategory(held.name);
    if (cat !== 'unarmed') return [cat, 'armour'];
  }
  const a = state.character?.attributes;
  const str = a?.STR ?? state.character?.strength ?? 10;
  const dex = a?.DEX ?? 10;
  const mind = Math.max(a?.INT ?? 10, a?.WIS ?? 10, a?.CHA ?? 10);
  if (mind > str && mind > dex) return ['focus', 'trinket'];
  if (dex > str) return ['blade', 'bow', 'armour'];
  return ['blade', 'axe', 'blunt', 'armour'];
}

function pickFrom<T>(list: readonly T[], rng: () => number): T {
  return list[Math.min(list.length - 1, Math.floor(rng() * list.length))]!;
}

function rollDie(sides: number, rng: () => number): number {
  return 1 + Math.min(sides - 1, Math.floor(rng() * sides));
}

function rollDice(n: number, sides: number, rng: () => number): { rolls: number[]; sum: number } {
  const rolls: number[] = [];
  for (let i = 0; i < n; i++) rolls.push(rollDie(sides, rng));
  return { rolls, sum: rolls.reduce((s, r) => s + r, 0) };
}

/**
 * Tabletop treasure. Items follow SRD 5.2.1 as written: a creature drops the Gear on its SRD stat block, and a
 * cache holds one Common magic item, priced from the SRD "Magic Item Rarities and Values" table (Common 100 GP,
 * halved for a consumable). The SRD has no treasure-by-CR tables, so coins come from our own in-house tables
 * (rules/coinTables.ts), scaled by CR.
 */
export const SRD_CACHE_ITEM = 'Potion of Healing';
export const SRD_COMMON_VALUE_GP = 100;

/** Which in-house coin table each profile rolls on in tabletop, and how many times. */
export const DND_COINS: Readonly<Record<LootProfile, { table: 'individual' | 'hoard'; times: number }>> = {
  mob: { table: 'individual', times: 1 },
  miniBoss: { table: 'individual', times: 2 },
  rareSpawn: { table: 'individual', times: 1 },
  boss: { table: 'hoard', times: 1 },
  rareEncounter: { table: 'hoard', times: 1 },
  chestBronze: { table: 'individual', times: 2 },
  chestSilver: { table: 'individual', times: 4 },
  chestGold: { table: 'hoard', times: 1 },
};

export interface LootRollResult {
  profile: LootProfile;
  items: Item[];
  /** Category of each item (same order) — class fit audit. */
  categories: LootItemCategory[];
  /** Engine gold from the roll as whole GP (tabletop in-house coin tables; 0 in other modes, where cards carry goldReward). */
  gold: number;
  /** Tabletop: the exact coins rolled (purse denominations). */
  coins?: CoinPurse;
  coin: 'gp' | 'pp';
  noDrop: boolean;
  /** D&D: every die shown. Other modes: empty. */
  dice: string[];
  /** Player-facing lines: D&D the dice; LitRPG/RPG/PYOA items with rarity only. */
  displayLines: string[];
  pityTier: 1 | 2 | 3 | 4;
  /** New dry-streak count for pityTier (null = unchanged). */
  nextPity: number | null;
}

function makeItem(
  rarity: Rarity,
  state: GameState,
  owned: Set<string>,
  rng: () => number,
  fit: LootItemCategory[],
  dnd: boolean,
  id: string,
  profile: LootProfile
): { item: Item; category: LootItemCategory } {
  const all = (Object.keys(BASE_NAMES) as LootItemCategory[]).filter((c) => !(dnd && c === 'firearm'));
  const fitList = fit.filter((c) => all.includes(c));
  const offList = all.filter((c) => !fitList.includes(c));
  const wantFit = fitList.length > 0 && (offList.length === 0 || rng() < CLASS_FIT_SHARE);
  let category = pickFrom(wantFit ? fitList : offList, rng);
  let finalRarity = rarity;
  let name = '';
  if (rarity === 'Legendary') {
    const free = LEGENDARY_POOL.filter((l) => !owned.has(l.name.toLowerCase()) && !(dnd && l.category === 'firearm'));
    const pref = free.filter((l) => l.category === category);
    const pick = pref[0] ?? free[0];
    if (pick) {
      name = pick.name;
      category = pick.category;
      owned.add(pick.name.toLowerCase());
    } else {
      // Pool exhausted: no duplicate Legendary — salvage to Epic.
      finalRarity = 'Epic';
    }
  }
  if (!name && dnd && state.character?.srd) {
    const srd = magicItemsAtRarity(finalRarity);
    if (srd.length) return { item: magicItem(pickFrom(srd, rng), id, `Engine loot (${LOOT_PROFILES[profile].label})`), category };
  }
  // T10Z — plain base noun only; rarity lives on `item.rarity` (STATUS `[Uncommon] Pistol`).
  // Prefixing Fine/Worn made CAST scrub treat "the Fine Pistol" as a mad-lib person token.
  if (!name) name = BASE_NAMES[category];
  // OPT-6: every generated drop carries itemType + baseValue at source (mode table; tabletop sell still uses SRD half-cost).
  const itemType: ItemType = category === 'armour' ? 'armor' : category === 'focus' || category === 'trinket' ? 'accessory' : 'weapon';
  const fromMode = modeBuyGp(state.engineMode, itemType, finalRarity) ?? 0;
  const baseValue = fromMode > 0 ? fromMode : ({ Common: 1, Uncommon: 5, Rare: 20, Epic: 75, Legendary: 250 } as Record<Rarity, number>)[finalRarity];
  return {
    item: { id, name, rarity: finalRarity, quantity: 1, itemType, baseValue, provenance: `Engine loot (${LOOT_PROFILES[profile].label})` },
    category,
  };
}

export interface TreasureScale {
  areaLevel: number;
  partyLevel: number;
  source: AreaLevelSource;
  /** Loot tier 1–4: L1–3 → 1, L4–6 → 2, L7–9 → 3, L10+ → 4. */
  tier: 1 | 2 | 3 | 4;
  /** Gold multiplier 1 + 0.15 × (area level − 1), capped at 3. */
  goldMult: number;
}

/** 28m — every loot source scales gold + tier from the local area level (clamped to party ±3). */
export function treasureScale(state: GameState): TreasureScale {
  const area = resolveLocalAreaLevel(state);
  const tier = Math.max(1, Math.min(4, 1 + Math.floor((area.level - 1) / 3))) as 1 | 2 | 3 | 4;
  const goldMult = Math.min(3, 1 + 0.15 * (area.level - 1));
  return { areaLevel: area.level, partyLevel: area.partyLevel, source: area.source, tier, goldMult };
}

export function scaleTreasureGold(state: GameState, baseGold: number): number {
  if (!Number.isFinite(baseGold) || baseGold <= 0) return 0;
  return Math.round(baseGold * treasureScale(state).goldMult);
}

/**
 * The one engine loot roll. Seeded; runs when an encounter resolves (kills) or a chest is opened.
 * LitRPG / RPG / PYOA: profile rolls on the tier curves with pity. D&D: SynapticGM coin purse / treasure cache with dice shown.
 */
export function rollLoot(input: {
  profile: LootProfile;
  state: GameState;
  seed: string;
  /** Loot tier 1–4 (defaults to the local area level via treasureScale). */
  tier?: number;
  cr?: string | number | null;
  /** Tabletop: the defeated creature, whose SRD stat block Gear is its drop. */
  foeName?: string;
  firstKill?: boolean;
  rng?: () => number;
  /**
   * XP-D1 OPEN5 — the defeated table creature's level. LitRPG / Story RPG creature drops (mob / miniBoss / boss /
   * rare*) get itemLevel = creatureLevel ± 2. Chests keep the area-level rule; tabletop ignores it.
   */
  creatureLevel?: number;
  /** Brief 104 — a chain bonus roll lifts each rolled rarity this many tiers, never above maxRarity (tabletop ignores it). */
  rarityStep?: number;
  maxRarity?: Rarity;
}): LootRollResult {
  const { profile, state } = input;
  const row = LOOT_PROFILES[profile];
  const diff = difficultyRow(state.gmStrictness);
  const rng = input.rng ?? createHashRng(input.seed, 'loot', profile);
  const dnd = state.engineMode === 'dnd';
  const scale = treasureScale(state);
  const level = scale.areaLevel;
  const baseTier = Math.max(1, Math.min(4, Math.floor(Number(input.tier ?? scale.tier) || 1))) as 1 | 2 | 3 | 4;
  const owned = new Set(
    (state.inventory ?? []).filter((i) => i.rarity === 'Legendary').map((i) => i.name.toLowerCase())
  );
  const fit = classFitCategories(state);
  const isBoss = profile === 'boss';
  const items: Item[] = [];
  const categories: LootItemCategory[] = [];
  const dice: string[] = [];
  const pityBefore = state.lootPity?.byTier?.[baseTier] ?? 0;
  const result = (extra: Partial<LootRollResult>): LootRollResult => ({
    profile,
    items,
    categories,
    gold: 0,
    coin: 'gp',
    noDrop: false,
    dice,
    displayLines: [],
    pityTier: baseTier,
    nextPity: null,
    ...extra,
  });
  const push = (rarity: Rarity) => {
    const made = makeItem(rarity, state, owned, rng, fit, dnd, `loot-${input.seed}-${items.length}`, profile);
    items.push(made.item);
    categories.push(made.category);
  };

  if (dnd) {
    const provenance = `Engine loot (${LOOT_PROFILES[profile].label})`;
    const block = input.foeName ? SRD_MONSTERS.find((b) => b.match.test(input.foeName!)) : undefined;
    const crRead = crNumber(input.cr ?? block?.cr ?? null);
    const coinPlan = DND_COINS[profile];
    // A chest or hoard always holds coin, scaled by the area level when no creature owns it. Otherwise only a
    // creature that carries a purse drops coins; beasts and the dead carry none, and a bare ground search has no
    // carrier. Unmatched foes are humanoid, as their engine stat block is.
    const container = profile.startsWith('chest');
    const carriesPurse = !!input.foeName && (!block || block.kind === 'humanoid');
    const coinCr = input.foeName ? crRead : level;
    const coinRoll = coinPlan.table === 'hoard' || container || carriesPurse
      ? rollCoinTable(coinPlan.table === 'hoard' ? HOARD_COINS : INDIVIDUAL_COINS, coinCr, rng, coinPlan.times)
      : null;
    const coins = coinRoll && purseCp(coinRoll.coins) > 0 ? coinRoll.coins : undefined;
    const gold = coinRoll?.gold ?? 0;
    if (row.dndTable === 'purse') {
      const gear = block?.gear ?? [];
      gear.forEach((name, i) => {
        const row = srdGearRow(name, 1, `loot-${input.seed}-${i}`, provenance);
        items.push(row);
        categories.push(row.itemType === 'weapon' ? (/bow|crossbow/i.test(name) ? 'bow' : 'blade') : 'armour');
      });
      if (gear.length) dice.push(`Gear (SRD stat block): ${gear.join(', ')}`);
      if (coinRoll) dice.push(...coinRoll.lines);
      return result({ gold, coins, coin: 'gp', displayLines: [...dice] });
    }
    items.push({ ...magicItem(SRD_CACHE_ITEM, `loot-${input.seed}-0`, provenance), baseValue: SRD_COMMON_VALUE_GP });
    categories.push('trinket');
    dice.push(`Treasure: ${SRD_CACHE_ITEM} (SRD Common magic item, ${SRD_COMMON_VALUE_GP / 2} GP as a consumable)`);
    if (coinRoll) dice.push(...coinRoll.lines);
    return result({ gold, coins, coin: 'gp', displayLines: [...dice] });
  }

  // LitRPG / RPG / PYOA — profile rolls on the existing tier curves with pity.
  if (row.noDropPct > 0 && rng() * 100 < row.noDropPct) {
    return result({ noDrop: true });
  }
  const rpg = state.engineMode === 'rpg';
  // T10LOOT — Story RPG only: rarity follows foe tier; one item per fight (non-boss); Epic/Legendary from bosses.
  // LitRPG / PYOA / D&D paths above stay unchanged.
  const bonus = profile === 'boss' || profile === 'miniBoss' ? diff.bossRarityTierBonus : row.tierBonus;
  const tier = Math.min(4, baseTier + bonus);
  const rawRolls = row.rolls + (isBoss ? diff.lootExtraBossRolls : 0);
  const rolls =
    rpg && !isBoss && (profile === 'mob' || profile === 'miniBoss' || profile === 'rareSpawn' || profile === 'rareEncounter')
      ? 1
      : rawRolls;
  let pity = pityBefore;
  const rarities: Rarity[] = [];
  for (let i = 0; i < rolls; i++) {
    const r = rollLootRarityWithPity(tier, rng, pity, diff.pityThresholdScale);
    pity = r.nextPity;
    rarities.push(r.rarity);
  }
  const floor = isBoss && input.firstKill && row.firstKillFloor ? row.firstKillFloor : row.floor;
  if (floor && !rarities.some((r) => rarityIdx(r) >= rarityIdx(floor))) {
    rarities[0] = floor;
  }
  if (row.ceilingAboveTier != null) {
    const cap = LOOT_RARITIES[Math.min(LOOT_RARITIES.length - 1, baseTier + row.ceilingAboveTier)]!;
    for (let i = 0; i < rarities.length; i++) {
      if (rarityIdx(rarities[i]!) > rarityIdx(cap)) rarities[i] = cap;
    }
  }
  if (rpg) {
    // Ordinary goons → Common/Uncommon; named/elite → Rare max; bosses keep Epic/Legendary.
    const rpgCap: Rarity | null =
      profile === 'mob'
        ? 'Uncommon'
        : profile === 'miniBoss' || profile === 'rareSpawn' || profile === 'rareEncounter'
          ? 'Rare'
          : null;
    if (rpgCap) {
      for (let i = 0; i < rarities.length; i++) {
        if (rarityIdx(rarities[i]!) > rarityIdx(rpgCap)) rarities[i] = rpgCap;
      }
    }
  }
  if (input.rarityStep) {
    const top = rarityIdx(input.maxRarity ?? LOOT_RARITIES[LOOT_RARITIES.length - 1]!);
    for (let i = 0; i < rarities.length; i++) {
      const lifted = Math.min(top, rarityIdx(rarities[i]!) + input.rarityStep);
      if (lifted > rarityIdx(rarities[i]!)) rarities[i] = LOOT_RARITIES[lifted]!;
    }
  }
  if (rarities.some((r) => r === 'Epic' || r === 'Legendary')) pity = 0;
  if (row.resetsPity) pity = 0;
  for (const r of rarities) push(r);
  // OPEN5 — a creature's drop is as strong as the creature: itemLevel = creatureLevel + d(-2..+2), value follows.
  if (
    input.creatureLevel != null
    && Number.isFinite(input.creatureLevel)
    && (state.engineMode === 'litrpg' || state.engineMode === 'rpg')
    && (profile === 'mob' || profile === 'miniBoss' || profile === 'boss' || profile === 'rareSpawn' || profile === 'rareEncounter')
  ) {
    const base = Math.max(1, Math.floor(input.creatureLevel));
    const cap = WORLD_MAX_CREATURE_LEVEL + 2;
    for (let i = 0; i < items.length; i++) {
      const jitter = rollDie(5, rng) - 3; // -2..+2
      const itemLevel = Math.max(1, Math.min(cap, base + jitter));
      const it = items[i]!;
      items[i] = {
        ...it,
        itemLevel,
        ...(typeof it.baseValue === 'number' ? { baseValue: Math.max(1, Math.round(it.baseValue * itemLevelValueMult(itemLevel))) } : {}),
      };
    }
  }
  return result({
    displayLines: formatLootDisplayLines(items, row.boxLabel),
    nextPity: pity,
  });
}

/** Collapse duplicate name+rarity into `Jerkin x2` for STATUS / display lines. */
export function formatLootDisplayLines(
  items: ReadonlyArray<{ name: string; rarity: Rarity }>,
  boxLabel?: 'Bronze' | 'Silver' | 'Gold'
): string[] {
  const prefix = boxLabel ? `${boxLabel} chest: ` : '';
  const order: string[] = [];
  const counts = new Map<string, { rarity: Rarity; name: string; n: number }>();
  for (const i of items) {
    const key = `${i.rarity}\0${i.name}`;
    const cur = counts.get(key);
    if (cur) cur.n += 1;
    else {
      counts.set(key, { rarity: i.rarity, name: i.name, n: 1 });
      order.push(key);
    }
  }
  return order.map((k) => {
    const c = counts.get(k)!;
    const tag = `[${c.rarity}] ${c.name}`;
    return `${prefix}${c.n > 1 ? `${tag} x${c.n}` : tag}`;
  });
}

/** One STATUS loot line with x2 collapse (no internal fight-loot clause). */
export function formatLootStatusLine(items: ReadonlyArray<{ name: string; rarity: Rarity }>): string {
  const parts = formatLootDisplayLines(items);
  return parts.length ? `Loot: ${parts.join(', ')}` : '';
}
