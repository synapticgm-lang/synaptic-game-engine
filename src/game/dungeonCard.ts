/**
 * 28i — Dungeon card, generated once when the player first enters a dungeon hub.
 * The engine owns the rooms, foes, mini-boss, chests, traps and secrets; the card is seeded from the
 * save seed (deterministic), stored on the place record and reused on return. Each turn inside, the
 * current room's facts go to the writer as an engine fact. Game-wide: the site structure (crypt, mine…)
 * comes from the hub name + blurb; creature families and biome rooms come from the world map (the
 * dungeon's settlement biome + region tags, neighbouring regions, nearby threat words such as undead)
 * via the shared table in src/data/dungeonBiomes.ts, falling back to the hub text when the map has no
 * cell for the site. Hub-bound catalog foes still win; rewards come from the mode's encounter catalog.
 */
import type { ActiveEncounter, GameState, PlaceRecord } from './types';
import type { ActiveDungeonState, MapNode, NodeHidden } from './mapEngine';
import { dungeonHereLabel, isDoorLockedFor, moveToNode } from './mapEngine';
import { attachDungeonLegend } from './legends';
import { seedDungeonRescue, seatRescueDwellers } from './dungeonRescue';
import {
  applyClearedSiteRecord,
  dungeonFromClearedRecord,
  recordClearedSite,
  shouldAutoCloseDungeon,
  stripDungeonFoes,
} from './dungeonLifecycle';
import { skillRanksOf } from './skillRanks';
import { recordGateTry, skillGateBlockedLine, skillLabel } from './skillGates';
import { MULTI_FLOOR_WORDS, generateInterior, type GeneratedRoom } from './interiorGenerator';
import { detectBiome } from './encounterBiomeMatrix';
import { createHashRng, turnRng } from './seededRng';
import { encountersForMode, type EncounterSeed } from '@/data/encounters';
import { hubsForBibleId, matchHub } from './outdoorHubs';
import { placeIdFromName } from './places';
import { INTERIOR_MAP_BLUEPRINT, milestoneAreaOpts, tierToAreaLevel } from './placeAuthority';
import { chestProfileForGrade, rollLoot } from './lootTableRegistry';
import { gainLootMoney, lootMoneyText } from './rules/coins';
import { openSeededLootable } from './looseItems';
import { milestoneXp, type MilestoneKind } from './xpRules';
import { applyCharacterXpGain } from './characterXp';
import { hidesPart } from './systemHousing';
import { CHEST_GRADE_LABELS, lootableLockedFor } from './dungeonSeed';
import { resolveLockAttempt } from './lockAttempt';
import { climbFloor } from './rules/litrpgFloors';
import { BIOME_FAMILIES, HUB_TEXT_BIOMES, THREAT_MODIFIERS, biomeKey, type ThreatModifier } from '@/data/dungeonBiomes';
import { ordinaryPlacement, rollLairShape, type LairKind } from './lairArchetype';
import { mobIsDesignatedBoss, siteClearWonHere } from './questHooks';
import {
  needsFirstFightSafety,
  openFirstFightGate,
  softenFirstFightEncounter,
} from './rules/firstFightChoice';
import { earlyTrashAc, earlyTrashHp, earlyTrashStrength } from './rules/earlyEncounter';

export const DUNGEON_CARD_BLUEPRINT = 'dungeon-card';

type Theme = { entry: string; rooms: string[]; miniBossRoom: string; cacheRoom: string; foe: string; boss: string; oneFloor?: true };

/** Engine room vocabulary by site kind (not story content). First match on hub name + blurb wins. */
const THEMES: Array<{ match: RegExp; theme: Theme }> = [
  {
    match: /\b(?:undercroft|crypt|catacomb|tomb|ossuary|cathedral|chapel|reliquary|grave|barrow)s?\b/i,
    theme: {
      entry: 'Stair Descent',
      rooms: ['Ossuary Passage', 'Bone Gallery', 'Flooded Crypt', 'Candle Vault', 'Collapsed Chapel', 'Charnel Hall', 'Sealed Niche Row'],
      miniBossRoom: "Warden's Crypt",
      cacheRoom: 'Offering Vault',
      foe: 'Crypt Ghoul',
      boss: 'Crypt Warden',
    },
  },
  {
    match: /\b(?:mine|delve|shaft|quarry|dig)s?\b/i,
    theme: {
      entry: 'Shaft Head',
      rooms: ['Timbered Tunnel', 'Ore Gallery', 'Flooded Drift', 'Collapsed Stope', 'Cart Junction', 'Echoing Cavern'],
      miniBossRoom: 'Deep Face',
      cacheRoom: 'Powder Store',
      foe: 'Tunnel Crawler',
      boss: 'Deep Foreman',
    },
  },
  {
    match: /\b(?:sewer|sump|drain|cistern|culvert|below-street)s?\b/i,
    theme: {
      entry: 'Grate Ladder',
      rooms: ['Overflow Channel', 'Brick Culvert', 'Sluice Chamber', 'Rat Warren', 'Silted Cistern', 'Pump Gallery'],
      miniBossRoom: 'Outfall Chamber',
      cacheRoom: "Smugglers' Nook",
      foe: 'Sewer Lurker',
      boss: 'Outfall Brute',
    },
  },
  {
    // T10Y — timber warehouse / store loft (salt-road, mercantile). Not the machine-works theme:
    // "warehouse" must not birth Coolant Trench / Scrap Drone in a pre-industrial Salt Road game.
    match: /\b(?:warehouse|storehouse|loft|rafters|catwalks)\b/i,
    theme: {
      entry: 'Loading Hatch',
      rooms: ['Crate Stack', 'Rope Loft', 'Catwalk Span', 'Glass Bay', 'Winch Gallery', 'Side Store'],
      miniBossRoom: 'Foreman Loft',
      cacheRoom: 'Locked Strong-room',
      foe: 'Warehouse Guard',
      boss: 'Floor Boss',
    },
  },
  {
    match: /\b(engine|machine|forge|factory|foundry|works|containment)\b/i,
    theme: {
      entry: 'Service Hatch',
      rooms: ['Gear Gallery', 'Coolant Trench', 'Boiler Walk', 'Cable Crawlway', 'Control Pit', 'Scrap Bay'],
      miniBossRoom: 'Core Chamber',
      cacheRoom: 'Parts Locker',
      foe: 'Scrap Drone',
      boss: 'Core Sentinel',
    },
  },
  {
    match: /\b(?:keep|castle|fort|ruin|tower|citadel|spire|stronghold)s?\b/i,
    theme: {
      entry: 'Broken Gate',
      rooms: ['Guard Passage', 'Fallen Hall', 'Armoury Ruin', 'Collapsed Stair', 'Cold Barracks', 'Well Chamber'],
      miniBossRoom: "Lord's Chamber",
      cacheRoom: 'Strongroom',
      foe: 'Ruin Skulker',
      boss: 'Ruin Captain',
    },
  },
  {
    match: /\b(?:cave|cavern|grotto|hollow|lair|den|burrow)s?\b/i,
    theme: {
      entry: 'Cave Mouth',
      rooms: ['Dripping Passage', 'Fungus Grotto', 'Bat Roost', 'Underground Pool', 'Narrow Squeeze', 'Crystal Hollow'],
      miniBossRoom: 'Deep Lair',
      cacheRoom: 'Hidden Ledge',
      foe: 'Cave Stalker',
      boss: 'Lair Beast',
    },
  },
  {
    // tt-build-camps — a road camp is a place on open ground: one level, its people in its tents and its leader's tent.
    match: /\bcamp\b/i,
    theme: {
      entry: 'Camp Edge',
      rooms: ['Fire Ring', 'Tent Row', 'Picket Line', 'Cook Fire', 'Lean-to', 'Wagon Circle'],
      miniBossRoom: "Leader's Tent",
      cacheRoom: 'Stash Tent',
      foe: 'Camp Guard',
      boss: 'Camp Leader',
      oneFloor: true,
    },
  },
];

const DEFAULT_THEME: Theme = {
  entry: 'Entrance Stair',
  rooms: ['Narrow Passage', 'Pillared Hall', 'Dripping Chamber', 'Collapsed Corridor', 'Guard Room', 'Echoing Vault'],
  miniBossRoom: 'Inner Sanctum',
  cacheRoom: 'Hidden Cache',
  foe: 'Dungeon Lurker',
  boss: 'Dungeon Keeper',
};

export function isDungeonCard(d: ActiveDungeonState | null | undefined): boolean {
  return !!d && d.blueprintId === DUNGEON_CARD_BLUEPRINT;
}

function siteHub(state: GameState, site: string) {
  return matchHub(hubsForBibleId(state.campaignBibleId), site);
}

function themeFor(text: string): Theme | null {
  return THEMES.find((t) => t.match.test(text))?.theme ?? null;
}

/** Where the dungeon sits on the world map: biome of its cell, nearby threat modifiers, and the source. */
export interface DungeonBiomeContext {
  biome: string;
  modifiers: ThreatModifier[];
  source: 'map' | 'hub';
}

function biomeFromText(text: string): string | null {
  return HUB_TEXT_BIOMES.find((b) => b.match.test(text))?.biome ?? biomeKey(detectBiome(text));
}

function modifiersIn(text: string): ThreatModifier[] {
  return THREAT_MODIFIERS.filter((m) => m.match.test(text));
}

/**
 * Read the dungeon's map cell (atlas settlement or place record biome + its region's tags) and its
 * neighbours (connected regions' tags + their settlements' biome/quest tags). No map cell → hub name/blurb only.
 */
export function dungeonBiomeContext(state: GameState, name: string, blurb: string): DungeonBiomeContext {
  const atlas = state.worldAtlas;
  const key = name.toLowerCase();
  const place = findPlace(state, name);
  const settle = atlas?.settlements?.find(
    (s) => s.name.toLowerCase() === key || s.aliases?.some((a) => a.toLowerCase() === key)
  );
  const regionId = settle?.regionId ?? place?.regionId;
  const region = regionId ? atlas?.regions.find((r) => r.id === regionId) : undefined;
  const cellBiome = settle?.biome ?? place?.biome;
  if (atlas && (cellBiome || region)) {
    const near = (region?.connections ?? [])
      .map((id) => atlas.regions.find((r) => r.id === id))
      .filter((r): r is NonNullable<typeof r> => !!r);
    const nearIds = new Set([region?.id, ...near.map((r) => r.id)].filter(Boolean));
    const nearSettle = (atlas.settlements ?? []).filter((s) => nearIds.has(s.regionId) && s !== settle);
    const cellTags = [cellBiome, ...(region?.tags ?? [])];
    const nearTags = [...near.flatMap((r) => r.tags ?? []), ...nearSettle.map((s) => s.biome)];
    const biome =
      cellTags.map(biomeKey).find(Boolean) ??
      biomeFromText(`${name} ${blurb} ${settle?.blurb ?? ''}`) ??
      nearTags.map(biomeKey).find(Boolean) ??
      'underground';
    const text = [
      name,
      blurb,
      settle?.blurb ?? '',
      region ? `${region.name} ${region.blurb} ${(region.tags ?? []).join(' ')}` : '',
      // Neighbours contribute threat tags only (not their prose), so a forest next to a caldera stays a forest.
      ...near.map((r) => (r.tags ?? []).join(' ')),
      ...nearSettle.filter((s) => s.regionId === region?.id).map((s) => `${s.name} ${s.blurb}`),
      ...nearSettle.map((s) => (s.questTags ?? []).join(' ')),
    ].join(' ');
    return { biome, modifiers: modifiersIn(text), source: 'map' };
  }
  const text = `${name} ${blurb}`;
  return { biome: biomeFromText(text) ?? 'underground', modifiers: modifiersIn(text), source: 'hub' };
}

function pick<T>(list: T[], rng: () => number): T | undefined {
  return list.length ? list[Math.floor(rng() * list.length)] : undefined;
}

function foePool(state: GameState, tier: 'trash' | 'elite', hubId?: string): EncounterSeed[] {
  const all = encountersForMode(state.engineMode).filter((e) => e.tier === tier);
  const here = hubId ? all.filter((e) => e.hubId === hubId) : [];
  if (here.length) return here;
  const free = all.filter((e) => !e.hubId);
  return free.length ? free : all;
}

function findPlace(state: GameState, site: string): PlaceRecord | undefined {
  const id = placeIdFromName(site);
  const key = site.toLowerCase();
  return (state.places ?? []).find(
    (p) => p.id === id || p.name.toLowerCase() === key || p.aliases?.some((a) => a.toLowerCase() === key)
  );
}

/** Structural mix for one generated card. These rates are seeded defaults, not a measured balance pass. */
export type DungeonCardProfile = {
  needBoss: boolean;
  needCache: boolean;
  /** Share of ordinary rooms that hold one foe. Zero is a noncombat delve. */
  mobChance: number;
};

/**
 * One seeded draw from the `any` row in `LAIR_BOUNDS`. Danger does not force a boss.
 * `forceCombat` does. `mobChance` is the ordinary-room fraction, not a fixed 0 or 0.55.
 */
export function dungeonCardProfile(seed: string, danger: number, forceCombat: boolean): DungeonCardProfile {
  const shape = rollLairShape({
    kind: 'any',
    rng: createHashRng(seed, 'dungeon-profile'),
    danger,
    forceBoss: forceCombat,
  });
  return { needBoss: shape.boss, needCache: shape.sideChests > 0, mobChance: shape.mobFraction };
}

/** A live objective that can only be won by a fight at this site. */
export function siteNeedsFight(state: GameState, site: string): boolean {
  const name = site.trim().toLowerCase();
  if (!name) return false;
  return (state.quests ?? []).some(
    (q) =>
      q.status === 'active' &&
      (q.objectives ?? []).some((o) => {
        if (o.completed) return false;
        const text = o.description ?? '';
        if (siteClearWonHere(text, site, 'a lurker', true)) return true;
        const lower = text.toLowerCase();
        return lower.includes(name) && /\b(boss|mini-boss|stockboy)\b/.test(lower);
      })
  );
}

/** Build the card for a site. Deterministic from the save seed + site name. */
export function buildDungeonCard(
  state: GameState,
  site: string,
  explicit?: { lair?: LairKind }
): ActiveDungeonState {
  const hub = siteHub(state, site);
  const name = hub?.name ?? site;
  const siteTheme = themeFor(`${name} ${hub?.blurb ?? ''}`);
  const ctx = dungeonBiomeContext(state, name, hub?.blurb ?? '');
  const family = BIOME_FAMILIES[ctx.biome] ?? BIOME_FAMILIES.underground!;
  const threat = ctx.modifiers[0];
  const theme: Theme = siteTheme ?? {
    ...DEFAULT_THEME,
    rooms: [...family.rooms, ...DEFAULT_THEME.rooms.slice(0, 3)],
  };
  const seed = `${state.seed ?? state.saveId ?? 'dungeon'}:${name}`;
  const rng = createHashRng(seed, 'dungeon-card');
  const danger = Math.max(1, Math.min(4, Math.floor(hub?.threatTier ?? 2))) as 1 | 2 | 3 | 4;
  // Site danger, not the visitor's level. The stored card keeps this level later.
  const level = danger;

  const siteTag =
    ['crypt', 'mine', 'sewer', 'warehouse', 'engine', 'keep', 'cave', 'camp', 'any'][
      THEMES.findIndex((t) => t.theme === siteTheme)
    ] ?? 'any';
  // 28j — layout from the generic interior generator: seeded template pick, optional stacked floors
  // (stairs / ladders), seeded extra doors, optional secret room. Cached on the card / place record.
  const floors = siteTheme?.oneFloor ? 1 : danger >= 3 || MULTI_FLOOR_WORDS.test(`${name} ${hub?.blurb ?? ''}`) ? 2 : rng() < 0.3 ? 2 : 1;
  const camp = /\bcamp\b/i.test(name);
  const kind: LairKind = explicit?.lair ?? hub?.lairArchetype ?? (siteTag as LairKind);
  const shape = rollLairShape({
    kind,
    rng: createHashRng(seed, 'lair-shape'),
    danger,
    forceBoss: camp || siteNeedsFight(state, name),
    camp,
  });
  const gen = generateInterior({
    seed,
    key: name,
    kind: 'dungeon',
    tags: [siteTag],
    floors,
    needBoss: shape.boss,
    needCache: shape.sideChests > 0,
    secretChance: 0.6,
  });
  // A template may already mark a boss room. That room counts only when this shape asked for a boss.
  if (!shape.boss) {
    for (const room of gen.rooms) if (room.role === 'boss') room.role = 'room';
    for (const node of gen.nodes) {
      if (node.tags?.includes('role:boss')) node.tags = node.tags.map((t) => (t === 'role:boss' ? 'role:room' : t));
    }
    gen.bossId = undefined;
  }
  const secretOf = new Map(gen.secrets.map((x) => [x.fromId, x.id]));

  const middle = siteTheme ? [...theme.rooms, ...family.rooms] : [...theme.rooms];
  for (let i = middle.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [middle[i], middle[j]] = [middle[j]!, middle[i]!];
  }
  const spare = [...DEFAULT_THEME.rooms];
  const usedNames = new Set<string>();
  const nextRoomName = (): string => {
    const n = middle.find((m) => !usedNames.has(m)) ?? spare.find((m) => !usedNames.has(m)) ?? `Chamber ${usedNames.size + 1}`;
    usedNames.add(n);
    return n;
  };
  const floorWord = (f: number) => (f <= 1 ? 'Lower' : f === 2 ? 'Deep' : 'Deepest');
  let cacheNamed = false;
  // Template room labels are kept when they are real names; generic ones get the site theme's names.
  const genericLabel = (l?: string) => !l || / - (?:hex|sector|core hub)\b/i.test(l) || /^(?:entry|stairs?|chamber|hex \d+)$/i.test(l);
  const roomName = (r: GeneratedRoom): string => {
    if (r.role === 'entry') return theme.entry;
    if (!genericLabel(r.label) && r.role !== 'boss' && !usedNames.has(r.label!)) {
      usedNames.add(r.label!);
      return r.label!;
    }
    if (r.role === 'boss') return theme.miniBossRoom;
    if (r.role === 'stair') return r.via === 'ladder' ? 'Ladder Shaft' : 'Stairwell Down';
    if (r.role === 'secret') {
      const last = theme.cacheRoom.split(' ').pop();
      return `Hidden ${last}` === theme.cacheRoom ? `Sealed ${last}` : `Hidden ${last}`;
    }
    if (r.landing) return `${floorWord(r.floor)} Landing`;
    if (r.role === 'cache' && !cacheNamed) {
      cacheNamed = true;
      return theme.cacheRoom;
    }
    return nextRoomName();
  };

  const trash = foePool(state, 'trash', hub?.id);
  const elite = foePool(state, 'elite', hub?.id);
  const hubBound = (list: EncounterSeed[]) => !!hub?.id && list.some((e) => e.hubId === hub.id);
  const creature = (tier: 'trash' | 'elite'): string => {
    const base = pick(tier === 'trash' ? family.trash : family.elite, rng) ?? (tier === 'trash' ? theme.foe : theme.boss);
    if (!threat) return base;
    return `${tier === 'trash' ? pick(threat.prefixes, rng) ?? threat.prefixes[0] : threat.bossPrefix} ${base}`;
  };
  const trashFromHub = hubBound(trash);
  const eliteFromHub = hubBound(elite);
  if (typeof console !== 'undefined') {
    console.info(
      `[dungeon-card] ${name}: biome=${ctx.biome} source=${ctx.source}${ctx.modifiers.length ? ` modifiers=${ctx.modifiers.map((m) => m.tag).join(',')}` : ''}${trashFromHub ? ' trash=hub-cards' : ''}${eliteFromHub ? ' elite=hub-cards' : ''} templates=${gen.templateIds.join('+')} floors=${gen.floors}${gen.secrets.length ? ` secret-rooms=${gen.secrets.length}` : ''}`
    );
  }
  const foeRooms = gen.rooms.filter((r) => r.role === 'room' && !r.landing);
  const byMobOrder = [...foeRooms].sort(
    (a, b) => createHashRng(seed, 'mob-order', a.id)() - createHashRng(seed, 'mob-order', b.id)()
  );
  const placed = ordinaryPlacement(shape, foeRooms.length);
  // The lieutenant takes one ordinary slot inside the fraction, not a slot on top of it.
  // miniBoss off the boss room is only used when a boss room exists, so floor-clear and boss
  // objectives still key off that room. With no boss room the extra foe stays trash.
  const miniHost = placed.lieutenant > 0 ? byMobOrder[0]?.id : undefined;
  const lieutenantIsBossRole = !!miniHost && shape.boss;
  const trashRooms = lieutenantIsBossRole ? byMobOrder.filter((r) => r.id !== miniHost) : byMobOrder;
  const mobIds = new Set(trashRooms.slice(0, placed.trash + (lieutenantIsBossRole ? 0 : placed.lieutenant)).map((r) => r.id));
  // Side chests follow the rolled count. Cache, then secret, then an ordinary room. Not one per generated room.
  const sideHosts = new Set<string>();
  for (const r of [
    ...gen.rooms.filter((room) => room.role === 'cache'),
    ...gen.rooms.filter((room) => room.role === 'secret'),
    ...gen.rooms.filter((room) => room.role === 'room' && !room.landing),
  ]) {
    if (sideHosts.size >= shape.sideChests) break;
    sideHosts.add(r.id);
  }

  const nodes: MapNode[] = gen.nodes.map((g) => {
    const r = gen.rooms.find((x) => x.id === g.id)!;
    const id = g.id;
    const label = roomName(r);
    const hidden: NodeHidden = { traps: [], lootables: [], secrets: [], mobs: [] };
    const tags = ['dungeon-card', ...(g.tags ?? [])];
    if (r.role === 'entry') {
      tags.push('entry', `biome:${ctx.biome}`, `theme-source:${ctx.source}`, `layout:${gen.templateIds.join('+')}`);
      for (const m of ctx.modifiers) tags.push(`threat:${m.tag}`);
    }
    if (r.role === 'room' && !r.landing) {
      if (id === miniHost && lieutenantIsBossRole) {
        tags.push('combat');
        const card = pick(elite, rng);
        hidden.mobs.push({
          id: `${id}__${card?.id ?? 'elite'}`,
          name: eliteFromHub && card?.foeName ? card.foeName : creature('elite'),
          // Same role table as the boss room (durability and XP kind). Not the designated boss.
          level,
          role: 'miniBoss',
          spawned: false,
        });
      } else if (mobIds.has(id)) {
        tags.push('combat');
        const card = pick(trash, rng);
        hidden.mobs.push({
          id: `${id}__${card?.id ?? 'foe'}`,
          name: trashFromHub && card?.foeName ? card.foeName : creature('trash'),
          level,
          role: 'trash',
          spawned: false,
        });
      }
      if (sideHosts.has(id)) {
        hidden.lootables.push({
          id: `${id}_chest`,
          label: `${CHEST_GRADE_LABELS[shape.sideGrade]} chest`,
          opened: false,
          loot: { rarity: 'Common', qty: shape.sideGrade, grade: shape.sideGrade },
        });
      }
      if (rng() < 0.3) {
        hidden.traps.push({
          id: `${id}_trap`,
          dc: 10 + danger + Math.floor(rng() * 3),
          skillHint: 'perception',
          damage: 1 + danger + Math.floor(rng() * 3),
          revealed: false,
          disarmed: false,
        });
      }
      if (!secretOf.has(id) && rng() < 0.35) {
        hidden.secrets.push({ id: `${id}_secret`, clue: 'a loose stone with a hollow behind it', revealed: false });
      }
    }
    if (r.role === 'stair') {
      tags.push('stair');
      if (rng() < 0.5) {
        hidden.traps.push({ id: `${id}_trap`, dc: 10 + danger, skillHint: 'perception', damage: 1 + danger, revealed: false, disarmed: false });
      }
    }
    if (r.role === 'cache') {
      tags.push('cache');
      hidden.traps.push({
        id: `${id}_trap`,
        dc: 11 + danger,
        skillHint: 'perception',
        damage: 2 + danger,
        revealed: false,
        disarmed: false,
      });
      if (sideHosts.has(id)) {
        hidden.lootables.push({
          id: `${id}_chest`,
          label: `${CHEST_GRADE_LABELS[shape.sideGrade]} chest`,
          opened: false,
          loot: { rarity: 'Common', qty: shape.sideGrade, grade: shape.sideGrade },
        });
      }
      if (!secretOf.has(id)) hidden.secrets.push({ id: `${id}_secret`, clue: 'a false panel behind the shelves', revealed: false });
    }
    if (r.role === 'secret') {
      tags.push('secret-room');
      if (sideHosts.has(id)) {
        hidden.lootables.push({
          id: `${id}_chest`,
          label: `${CHEST_GRADE_LABELS[shape.sideGrade]} chest`,
          opened: false,
          loot: { rarity: 'Common', qty: shape.sideGrade, grade: shape.sideGrade },
        });
      }
    }
    if (r.role === 'boss') {
      tags.push('mini_boss');
      const card = pick(elite, rng);
      hidden.mobs.push({
        id: `${id}__${card?.id ?? 'miniboss'}`,
        name: eliteFromHub && card?.foeName ? card.foeName : creature('elite'),
        level: shape.foeLevel + 1,
        role: 'miniBoss',
        spawned: false,
      });
      hidden.lootables.push({
        id: `${id}_chest`,
        label: `${CHEST_GRADE_LABELS[shape.bossGrade]} chest`,
        opened: false,
        loot: { rarity: 'Common', qty: shape.bossGrade, grade: shape.bossGrade },
      });
    }
    const hiddenRoomId = secretOf.get(id);
    if (hiddenRoomId) {
      hidden.secrets.push({ id: `${id}_to_${hiddenRoomId}`, clue: 'a hidden door behind a loose panel', revealed: false, unlocksNodeId: hiddenRoomId });
    }
    return {
      ...g,
      name: label,
      description: `${label}, inside ${name}.`,
      tags,
      hidden,
    };
  });

  const entryZ = nodes.find((n) => n.id === gen.entryId)?.zLevel ?? -1;
  const built: ActiveDungeonState = {
    blueprintId: DUNGEON_CARD_BLUEPRINT,
    dungeonName: name,
    siteName: name,
    tier: 4,
    dangerTier: danger,
    // Foe levels use the site tier. This field stays the first visitor or the tier, whichever is higher.
    // The existing party ±3 clamp still runs when a chest opens. It is not retuned here.
    areaLevel: Math.max(Math.max(1, Math.floor(state.character?.level ?? 1)), tierToAreaLevel(danger)),
    currentZLevel: entryZ,
    currentNodeId: gen.entryId,
    visitedNodeIds: [gen.entryId],
    clearedNodeIds: [],
    nodes,
    dungeonRules: gen.bossId ? { bossNode: gen.bossId } : {},
  };
  return seedDungeonRescue(built, `${state.seed ?? state.saveId ?? 'dungeon'}:${name}`);
}

function hereLabel(d: ActiveDungeonState): string {
  const node = d.nodes.find((n) => n.id === d.currentNodeId);
  return dungeonHereLabel(d.dungeonName, node?.name);
}

/** Enter a dungeon site: reuse the stored card (back at the entry room) or build it once. */
export function openDungeonCard(state: GameState, site: string): GameState {
  const hubName = siteHub(state, site)?.name ?? site;
  const place = findPlace(state, hubName);
  const id = place?.id ?? placeIdFromName(hubName);
  const cleared = state.clearedSites?.[id] ?? state.clearedSites?.[placeIdFromName(hubName)];
  const active = state.activeDungeon;
  if (active && isDungeonCard(active) && (active.siteName ?? active.dungeonName) === hubName) {
    const places = place
      ? (state.places ?? []).map((p) =>
          p.id === place.id ? { ...p, allowsDungeon: true, dungeonRef: active.dungeonName, dungeonCard: active } : p
        )
      : [
          ...(state.places ?? []),
          {
            id,
            name: hubName,
            allowsDungeon: true,
            dungeonRef: active.dungeonName,
            dungeonCard: active,
            arcStatus: cleared ? 'cleared' as const : 'open' as const,
            mapScale: 'street' as const,
          },
        ];
    return { ...state, places, activeDungeon: active };
  }
  let card: ActiveDungeonState;
  let built = false;
  if (cleared) {
    card = place?.dungeonCard
      ? applyClearedSiteRecord(place.dungeonCard, cleared)
      : dungeonFromClearedRecord(cleared);
    card = {
      ...card,
      currentNodeId: 'r0',
      currentZLevel: card.nodes.find((n) => n.id === 'r0')?.zLevel ?? card.currentZLevel,
    };
  } else {
    const stored = place?.dungeonCard;
    built = !stored;
    card = stored
      ? { ...stored, currentNodeId: 'r0', currentZLevel: stored.nodes.find((n) => n.id === 'r0')?.zLevel ?? -1 }
      : buildDungeonCard(state, hubName);
    if (card.cleared) card = stripDungeonFoes(card);
  }
  const places = place
    ? (state.places ?? []).map((p) => (p.id === place.id ? { ...p, allowsDungeon: true, dungeonRef: card.dungeonName, dungeonCard: card } : p))
    : [
        ...(state.places ?? []),
        { id, name: hubName, allowsDungeon: true, dungeonRef: card.dungeonName, dungeonCard: card, arcStatus: cleared ? 'cleared' as const : 'open' as const, mapScale: 'street' as const },
      ];
  let next: GameState = {
    ...state,
    activeDungeon: card,
    places,
    currentLocation: hereLabel(card),
    locationSheet: state.locationSheet
      ? { ...state.locationSheet, name: hereLabel(card), mapScale: 'dungeon' }
      : state.locationSheet,
    sceneFacts: { ...(state.sceneFacts ?? {}), indoor: true } as GameState['sceneFacts'],
  };
  if (built) next = attachDungeonLegend(next, card);
  return seatRescueDwellers(next);
}

/**
 * The site's card without going in: the one the player is in, else the stored one, else built once now and
 * stored on its place, so whoever opens it later (the player, another quest) gets the same rooms.
 */
export function ensureDungeonCard(state: GameState, site: string): { state: GameState; card: ActiveDungeonState } {
  const hubName = siteHub(state, site)?.name ?? site;
  const active = state.activeDungeon;
  if (active && isDungeonCard(active) && (active.siteName ?? active.dungeonName) === hubName) return { state, card: active };
  const stored = findPlace(state, hubName)?.dungeonCard;
  if (stored) return { state, card: stored };
  const card = buildDungeonCard(state, hubName);
  const place = findPlace(state, hubName);
  const places = place
    ? (state.places ?? []).map((p) => (p.id === place.id ? { ...p, allowsDungeon: true, dungeonRef: card.dungeonName, dungeonCard: card } : p))
    : [
        ...(state.places ?? []),
        { id: placeIdFromName(hubName), name: hubName, allowsDungeon: true, dungeonRef: card.dungeonName, dungeonCard: card, arcStatus: 'open' as const, mapScale: 'street' as const },
      ];
  return { state: attachDungeonLegend({ ...state, places }, card), card };
}

/**
 * The Map at a cave / mine / crypt before the player goes in: the same card `openDungeonCard`
 * would open (stored or built), drawn as a plan with nothing seeded.
 */
export function previewDungeonCard(state: GameState, site: string): ActiveDungeonState {
  const hubName = siteHub(state, site)?.name ?? site;
  const card = findPlace(state, hubName)?.dungeonCard ?? buildDungeonCard(state, hubName);
  const entryId = card.nodes.find((n) => n.id === 'r0')?.id ?? card.currentNodeId;
  const entry = card.nodes.find((n) => n.id === entryId);
  // Map UI stamps underground cards as interior-plan (29z9h). Floating-room FPs are owned by
  // drawnPlanIssues (building:false when underground), not by rebadging the blueprint.
  return {
    ...card,
    blueprintId: INTERIOR_MAP_BLUEPRINT,
    siteName: site,
    currentNodeId: entryId,
    currentZLevel: entry?.zLevel ?? card.currentZLevel,
    visitedNodeIds: [entryId],
    clearedNodeIds: [],
    nodes: card.nodes.map((n) => {
      const tags = (n.tags ?? []).filter((t) => t !== 'here' && t !== 'interior' && t !== 'underground');
      return {
        ...n,
        hidden: undefined,
        tags: [...tags, 'interior', 'underground', ...(n.id === entryId ? ['here', 'entry'] : [])],
      };
    }),
  };
}

/** Store the card on its place record and clear activeDungeon (the player left). */
export function parkDungeonCard(state: GameState, opts?: { toSite?: boolean }): GameState {
  const d = state.activeDungeon;
  if (!d || !isDungeonCard(d)) return state;
  const site = d.siteName ?? d.dungeonName;
  const cleared = !!d.cleared || shouldAutoCloseDungeon({ activeDungeon: d } as GameState);
  const parked = cleared ? stripDungeonFoes({ ...d, cleared: true }) : d;
  const place = findPlace(state, site);
  const key = placeIdFromName(site);
  const places = place
    ? (state.places ?? []).map((p) =>
        p.id === place.id
          ? {
              ...p,
              dungeonCard: parked,
              lastVisitedTurn: state.turn,
              ...(cleared ? { arcStatus: 'cleared' as const } : {}),
            }
          : p
      )
    : [
        ...(state.places ?? []),
        {
          id: key,
          name: site,
          allowsDungeon: true,
          dungeonRef: d.dungeonName,
          dungeonCard: parked,
          arcStatus: cleared ? 'cleared' as const : 'visited' as const,
          mapScale: 'street' as const,
        },
      ];
  const clearedSites =
    cleared
      ? { ...(state.clearedSites ?? {}), [key]: recordClearedSite(parked) }
      : state.clearedSites;
  return {
    ...state,
    activeDungeon: null,
    places,
    clearedSites,
    currentLocation: opts?.toSite ? site : state.currentLocation,
    sceneFacts: { ...(state.sceneFacts ?? {}), indoor: opts?.toSite ? false : state.sceneFacts?.indoor } as GameState['sceneFacts'],
  };
}

function currentNode(d: ActiveDungeonState): MapNode | undefined {
  return d.nodes.find((n) => n.id === d.currentNodeId);
}

function withNode(d: ActiveDungeonState, nodeId: string, fn: (h: NodeHidden) => NodeHidden): ActiveDungeonState {
  return { ...d, nodes: d.nodes.map((n) => (n.id === nodeId && n.hidden ? { ...n, hidden: fn(n.hidden) } : n)) };
}

function mod(score: number | undefined): number {
  return Math.floor(((score ?? 10) - 10) / 2);
}

/**
 * D&D shows the maths as an engine check line (the shape STATUS keeps) and the result on its own line;
 * other modes show results only.
 */
export function rollLines(
  state: GameState,
  check: string,
  what: string,
  roll: number,
  m: number,
  dc: number,
  ok: boolean,
  result: string
): string[] {
  if (state.engineMode === 'dnd') {
    return [
      `${check} check: d20 ${roll} ${m >= 0 ? '+' : '−'} ${Math.abs(m)} vs DC ${dc} — ${ok ? 'success' : 'failure'}`,
      `Dungeon: ${what} — ${result}`,
    ];
  }
  return [`Dungeon: ${what} — ${result}`];
}

function payDungeonXp(state: GameState, kind: MilestoneKind, key: string, label: string): { state: GameState; receipts: string[] } {
  if ((state.sandboxAwardKeys ?? []).includes(key)) return { state, receipts: [] };
  const r = milestoneXp(state.engineMode, kind, { level: state.character.level, strictness: state.gmStrictness, ...milestoneAreaOpts(state) });
  const keys = [...(state.sandboxAwardKeys ?? []), key];
  if (r.amount <= 0) return { state: { ...state, sandboxAwardKeys: keys }, receipts: [] };
  const leveled = applyCharacterXpGain(state.character, r.amount, state.engineMode, state.systemHousing);
  const xpLine = hidesPart(state.systemHousing, 'experience') ? [] : [`XP Gained: ${r.amount} (${label}${r.detail ? ` — ${r.detail}` : ''})`];
  return {
    state: { ...state, character: leveled.character, sandboxAwardKeys: keys },
    receipts: [...xpLine, ...leveled.notes],
  };
}

function nearestUnexploredStep(d: ActiveDungeonState, ranks?: Partial<Record<string, number>>): string | null {
  const start = d.currentNodeId;
  const prev = new Map<string, string>();
  const queue = [start];
  const seen = new Set([start]);
  while (queue.length) {
    const id = queue.shift()!;
    if (id !== start && !d.visitedNodeIds.includes(id)) {
      let step = id;
      while (prev.get(step) !== start) step = prev.get(step)!;
      return step;
    }
    for (const next of d.nodes.find((n) => n.id === id)?.connections ?? []) {
      if (seen.has(next) || isDoorLockedFor(d, next, ranks)) continue;
      seen.add(next);
      prev.set(next, id);
      queue.push(next);
    }
  }
  return null;
}

function liveFoe(node: MapNode | undefined) {
  return (node?.hidden?.mobs ?? []).find((m) => !m.defeated);
}

function spawnFoe(state: GameState, mob: NodeHidden['mobs'][number]): GameState {
  const d = state.activeDungeon!;
  const node = currentNode(d)!;
  const catalogId = mob.id.split('__')[1];
  const card = catalogId ? encountersForMode(state.engineMode).find((e) => e.id === catalogId) : undefined;
  const mini = mob.role === 'miniBoss';
  const level = Math.max(1, mob.level);
  const maxHp = mob.hpRemaining && mob.hpRemaining > 0 ? mob.hpRemaining : earlyTrashHp(level, mini ? 'miniBoss' : undefined);
  const encounter: ActiveEncounter = {
    name: mob.name,
    level,
    hp: maxHp,
    maxHp,
    armorClass: earlyTrashAc(level) + (mini ? 1 : 0),
    strength: earlyTrashStrength(level) + (mini ? 2 : 0),
    dexterity: 10,
    constitution: 10 + level,
    xpReward: card?.xpReward ?? 0,
    goldReward: card?.goldReward ?? 0,
    encounterId: `${d.dungeonName}:${node.id}:${mob.id}`,
    source: mini ? 'dungeon mini-boss' : 'dungeon room',
  };
  const dungeon = withNode(d, node.id, (h) => ({
    ...h,
    mobs: h.mobs.map((m) => (m.id === mob.id ? { ...m, spawned: true } : m)),
  }));
  const withDungeon = { ...state, activeDungeon: dungeon };
  // T10TABFIGHT — first solo L1 tabletop fight: telegraph triad before going live.
  // Re-entry of an already-parked/wounded foe is not the first telegraph — go live.
  const reengagingParked =
    !!mob.spawned || (typeof mob.hpRemaining === 'number' && mob.hpRemaining > 0);
  if (needsFirstFightSafety(withDungeon) && !reengagingParked) {
    return openFirstFightGate(withDungeon, softenFirstFightEncounter(encounter, withDungeon));
  }
  return { ...withDungeon, activeEncounter: encounter };
}

/** The current room's card facts for the writer (one line). */
export function dungeonRoomFacts(state: GameState): string {
  const d = state.activeDungeon;
  if (!d || !isDungeonCard(d)) return '';
  const node = currentNode(d);
  if (!node) return '';
  const h = node.hidden;
  const bits: string[] = [`Dungeon room: ${node.name}, inside ${d.dungeonName}.`];
  const foe = liveFoe(node);
  if (foe) bits.push(`${foe.name} is here${mobIsDesignatedBoss(d, node.id, foe.role) ? ' (the mini-boss)' : ''}.`);
  else if ((h?.mobs ?? []).length) bits.push('The room is cleared; its foe lies dead.');
  const ranks = skillRanksOf(state.character);
  for (const l of h?.lootables ?? []) {
    const lock = !l.opened && l.lock
      ? lootableLockedFor(l, ranks)
        ? `, locked (needs ${skillLabel(l.lock.skill)} ${l.lock.rank}; it stays shut)`
        : `, locked (the player's ${skillLabel(l.lock.skill)} can open it)`
      : '';
    bits.push(`A ${l.label}, ${l.opened ? 'already opened' : 'closed'}${lock}.`);
  }
  for (const t of h?.traps ?? []) if (t.revealed) bits.push(`A trap here is ${t.disarmed ? 'sprung' : 'spotted'}.`);
  for (const s of h?.secrets ?? []) if (s.revealed) bits.push(`Found: ${s.clue}.`);
  const ways = roomWays(d, node).map((n) => `${n.name}${d.visitedNodeIds.includes(n.id) ? '' : ' (unexplored)'}`);
  if (ways.length) bits.push(`Ways on: ${ways.join(', ')}.`);
  return bits.join(' ');
}

/**
 * Back the way the player came: the most recently first-visited room joined to this one (one with no live foe
 * first), else out of the dungeon to its site. The room's foe is not moved; a foe in the room fled into meets the player.
 */
function retreatFromRoom(state: GameState): { state: GameState; receipt: string } {
  const d = state.activeDungeon!;
  const node = currentNode(d)!;
  const ranks = skillRanksOf(state.character);
  const ways = [...d.visitedNodeIds]
    .reverse()
    .filter((id) => id !== node.id && node.connections.includes(id) && !isDoorLockedFor(d, id, ranks));
  const back = ways.find((id) => !liveFoe(d.nodes.find((n) => n.id === id))) ?? ways[0];
  const moved = back ? moveToNode(d, back, ranks) : d;
  if (!back || moved.currentNodeId === node.id) {
    return { state: parkDungeonCard(state, { toSite: true }), receipt: `Dungeon: you got out of ${d.dungeonName}; ${liveFoe(node)?.name ?? 'the foe'} stayed in ${node.name}.` };
  }
  let next: GameState = { ...state, activeDungeon: moved, currentLocation: hereLabel(moved) };
  if (next.locationSheet) next = { ...next, locationSheet: { ...next.locationSheet, name: hereLabel(moved) } };
  return { state: next, receipt: `Dungeon: you fell back into ${currentNode(moved)!.name}; ${liveFoe(node)?.name ?? 'the foe'} stayed in ${node.name}.` };
}

function roomWays(d: ActiveDungeonState, node: MapNode): MapNode[] {
  return node.connections.map((id) => d.nodes.find((n) => n.id === id)).filter((n): n is MapNode => !!n);
}

/** The current room's ways on, as the room facts name them; null when the player is in no card room. */
export function dungeonRoomWays(state: GameState): string[] | null {
  const d = state.activeDungeon;
  if (!d || !isDungeonCard(d)) return null;
  const node = currentNode(d);
  return node ? roomWays(d, node).map((n) => n.name) : null;
}

/** Chips for the room: its own actions, the next unexplored room, and the way out. */
export function dungeonCardChoices(state: GameState): string[] {
  const d = state.activeDungeon;
  if (!d || !isDungeonCard(d) || state.activeEncounter) return [];
  const node = currentNode(d);
  const out: string[] = [];
  const foe = liveFoe(node);
  if (foe) out.push(`Fight the ${foe.name}`);
  if (!foe) {
    const chest = (node?.hidden?.lootables ?? []).find((l) => !l.opened);
    if (chest && !lootableLockedFor(chest, skillRanksOf(state.character))) {
      out.push(chest.lock ? `Pick the lock on the ${chest.label}` : `Open the ${chest.label}`);
    }
    const searched = (state.sandboxAwardKeys ?? []).includes(`dungeon-search:${d.dungeonName}:${node?.id}`);
    if (!searched && (node?.id !== 'r0' || (node?.hidden?.secrets ?? []).some((x) => !x.revealed))) out.push(`Search the ${node?.name}`);
  }
  if (nearestUnexploredStep(d, skillRanksOf(state.character))) out.push('Next unexplored room');
  for (const dweller of d.dwell ?? []) {
    if (dweller.kind === 'captive' && dweller.status === 'held' && dweller.nodeId === node?.id) {
      out.push(`Free ${dweller.name}`);
    }
  }
  out.push('Head back to the exit');
  return out;
}

const EXIT_RE = /\b(head back to the exit|leave the dungeon|exit the dungeon|climb (?:back )?out)\b/i;
const NEXT_RE = /\b(next unexplored room|go deeper|press on|explore (?:on|further|deeper))\b/i;
const SEARCH_RE = /\b(search|look for (?:secrets|hidden))\b/i;
const OPEN_RE = /\b(open|loot|pry|pick the lock|unlock|crack)\b.*\b(chest|cache|coffer)\b/i;
const FIGHT_RE = /\b(fight|attack|engage|strike)\b/i;

/**
 * Run the card for this turn (after the arc director and any move). Returns receipts; lines starting
 * "Dungeon" are engine facts for the writer.
 */
export function advanceDungeonCard(
  state: GameState,
  playerInput: string,
  arcReceipts: string[] = []
): { state: GameState; receipts: string[] } {
  let next = state;
  const receipts: string[] = [];
  const d0 = next.activeDungeon;
  // Seeded (non-card) dungeons: chests roll by code and land on the floor for pickup.
  if (!d0 || !isDungeonCard(d0)) return openSeededLootable(state, playerInput);
  const input = (playerInput ?? '').trim();

  // Left by travel: the place is no longer this dungeon's room → park the card.
  const node0 = currentNode(d0);
  if (node0 && !(next.currentLocation ?? '').toLowerCase().includes(node0.name.toLowerCase())) {
    return { state: parkDungeonCard(next), receipts };
  }

  // First entry milestone (once per dungeon per save).
  const entry = payDungeonXp(next, 'dungeonEntry', `dungeon-entry:${d0.dungeonName}`, `entered ${d0.dungeonName}`);
  next = entry.state;
  receipts.push(...entry.receipts);

  // Fight settled this turn inside the room → mark the foe, room cleared, mini-boss down.
  {
    const d = next.activeDungeon!;
    const node = currentNode(d)!;
    const foe = liveFoe(node);
    if (foe && !next.activeEncounter && arcReceipts.some((r) => r.startsWith(`Encounter cleared: ${foe.name} (victory)`))) {
      next = {
        ...next,
        activeDungeon: withNode(d, node.id, (h) => ({
          ...h,
          mobs: h.mobs.map((m) => (m.id === foe.id ? { ...m, spawned: true, defeated: true, hpRemaining: null } : m)),
        })),
      };
      if (mobIsDesignatedBoss(d, node.id, foe.role)) {
        receipts.push(`Dungeon: the mini-boss ${foe.name} is down.`);
        const climbed = climbFloor(next, d.dungeonName, foe.name);
        next = climbed.state;
        receipts.push(...climbed.receipts);
      }
      const after = currentNode(next.activeDungeon!);
      if (!liveFoe(after)) {
        next = {
          ...next,
          activeDungeon: {
            ...next.activeDungeon!,
            clearedNodeIds: Array.from(new Set([...(next.activeDungeon!.clearedNodeIds ?? []), node.id])),
          },
        };
        receipts.push(`Dungeon: ${node.name} is cleared.`);
        const paid = payDungeonXp(next, 'roomCleared', `dungeon-room:${d.dungeonName}:${node.id}`, `cleared ${node.name}`);
        next = paid.state;
        receipts.push(...paid.receipts);
      }
      if (next.activeDungeon!.nodes.every((n) => !liveFoe(n))) {
        receipts.push(`Dungeon: every foe in ${d.dungeonName} is down.`);
        const all = payDungeonXp(next, 'dungeonCleared', `dungeon-cleared:${d.dungeonName}`, `cleared ${d.dungeonName}`);
        next = all.state;
        receipts.push(...all.receipts);
      }
    }
  }

  let walkedIn = false;
  // Got away this turn from the room's foe → the player is out of its room; the foe stays behind.
  {
    const node = currentNode(next.activeDungeon!)!;
    const foe = liveFoe(node);
    const escaped = !!foe && !next.activeEncounter
      && arcReceipts.some((r) => r.startsWith(`Encounter cleared: ${foe.name}`) && /\bescape/i.test(r));
    if (escaped) {
      const out = retreatFromRoom(next);
      next = out.state;
      receipts.push(out.receipt);
      if (!next.activeDungeon) return { state: next, receipts };
      walkedIn = true;
    }
  }

  const attrs = next.character.attributes as unknown as Record<string, number | undefined> | undefined;
  const d = next.activeDungeon!;
  const node = currentNode(d)!;
  const foeHere = liveFoe(node);

  if (EXIT_RE.test(input) && !next.activeEncounter) {
    receipts.push(`Dungeon: you climbed back out of ${d.dungeonName}.`);
    return { state: parkDungeonCard(next, { toSite: true }), receipts };
  }

  if (NEXT_RE.test(input) || node.connections.some((id) => {
    const n = d.nodes.find((x) => x.id === id);
    return !!n && new RegExp(`\\b${n.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(input);
  })) {
    if (next.activeEncounter) {
      receipts.push(`Dungeon: ${next.activeEncounter.name} blocks the way on.`);
    } else {
      const named = node.connections.find((id) => {
        const n = d.nodes.find((x) => x.id === id);
        return !!n && input.toLowerCase().includes(n.name.toLowerCase());
      });
      const ranks = skillRanksOf(next.character);
      const lockedDoor = named && isDoorLockedFor(d, named, ranks) ? d.nodes.find((n) => n.id === named) : undefined;
      const target = lockedDoor ? null : named ?? nearestUnexploredStep(d, ranks);
      if (lockedDoor?.hidden?.doorLock) {
        receipts.push(`Dungeon: ${skillGateBlockedLine(`The door to ${lockedDoor.name}`, lockedDoor.hidden.doorLock, next)}`);
        next = recordGateTry(next, { id: `door:${lockedDoor.id}`, label: `door to ${lockedDoor.name}`, lock: lockedDoor.hidden.doorLock });
      }
      if (target) {
        const moved = moveToNode(d, target, ranks);
        next = { ...next, activeDungeon: moved, currentLocation: hereLabel(moved) };
        if (next.locationSheet) next = { ...next, locationSheet: { ...next.locationSheet, name: hereLabel(moved) } };
        const room = currentNode(moved)!;
        walkedIn = true;
        receipts.push(`Dungeon: you moved into ${room.name}.`);
        const trap = (room.hidden?.traps ?? []).find((t) => !t.revealed);
        if (trap) {
          const roll = Math.floor(turnRng(state, 'trap', room.id)() * 20) + 1;
          const m = mod(attrs?.WIS);
          const ok = roll + m >= trap.dc;
          const dmg = ok ? 0 : trap.damage ?? 2;
          const hpBefore = next.character.hp;
          const hp = Math.max(1, hpBefore - dmg);
          next = {
            ...next,
            character: { ...next.character, hp },
            activeDungeon: withNode(next.activeDungeon!, room.id, (h) => ({
              ...h,
              traps: h.traps.map((t) => (t.id === trap.id ? { ...t, revealed: true, disarmed: !ok } : t)),
            })),
          };
          receipts.push(
            ...rollLines(next, 'Trap', 'trap', roll, m, trap.dc, ok, ok ? 'you spotted a trap and stepped around it.' : `a trap went off; you took ${dmg} damage.`)
          );
          if (dmg > 0) receipts.push(`HP: ${hpBefore} → ${hp}`);
        }
      }
    }
  } else if (OPEN_RE.test(input)) {
    const chest = (node.hidden?.lootables ?? []).find((l) => !l.opened);
    if (foeHere) {
      receipts.push(`Dungeon: ${foeHere.name} stands between you and the chest.`);
    } else if (!chest) {
      receipts.push(`Dungeon: there is no closed chest in ${node.name}.`);
    } else if (chest.lock) {
      // LK-1: key / pick / refuse through the shared lock path; rank gate only if pick never ran.
      const lockTry = resolveLockAttempt(next, input);
      if (lockTry) {
        next = lockTry.state;
        receipts.push(...lockTry.receipts);
        if (lockTry.opened) {
          const opened = (next.activeDungeon?.nodes.find((n) => n.id === node.id)?.hidden?.lootables ?? []).find((l) => l.id === chest.id);
          if (opened?.opened) {
            const grade = chest.loot.grade ?? 1;
            const loot = rollLoot({ profile: chestProfileForGrade(grade), state: next, seed: `${next.seed ?? 'seed'}:${d.dungeonName}:${chest.id}` });
            next = gainLootMoney({
              ...next,
              inventory: [...(next.inventory ?? []), ...loot.items],
              lootPity: loot.nextPity != null
                ? { byTier: { ...(next.lootPity?.byTier ?? {}), [loot.pityTier]: loot.nextPity } }
                : next.lootPity,
            }, loot.gold, loot.coins);
            const money = lootMoneyText(loot.gold, loot.coins);
            receipts.push(`Dungeon: you opened the ${chest.label}.`);
            if (loot.items.length) receipts.push(`Loot: ${loot.items.map((i) => `[${i.rarity}] ${i.name}`).join(', ')}`);
            if (money) receipts.push(`Gold Gained: ${money}`);
            if (next.engineMode === 'dnd') receipts.push(...loot.displayLines);
            if (!loot.items.length && !money) receipts.push(`Dungeon: the ${chest.label} was empty.`);
          }
        } else if (!lockTry.refused && lootableLockedFor(chest, skillRanksOf(next.character))) {
          receipts.push(`Dungeon: ${skillGateBlockedLine(`The ${chest.label}`, chest.lock, next)}`);
          next = recordGateTry(next, { id: chest.id, label: chest.label, lock: chest.lock });
        }
      } else if (lootableLockedFor(chest, skillRanksOf(next.character))) {
        receipts.push(`Dungeon: ${skillGateBlockedLine(`The ${chest.label}`, chest.lock, next)}`);
        next = recordGateTry(next, { id: chest.id, label: chest.label, lock: chest.lock });
      }
    } else {
      const grade = chest.loot.grade ?? 1;
      const loot = rollLoot({ profile: chestProfileForGrade(grade), state: next, seed: `${next.seed ?? 'seed'}:${d.dungeonName}:${chest.id}` });
      next = gainLootMoney({
        ...next,
        inventory: [...(next.inventory ?? []), ...loot.items],
        lootPity: loot.nextPity != null
          ? { byTier: { ...(next.lootPity?.byTier ?? {}), [loot.pityTier]: loot.nextPity } }
          : next.lootPity,
        activeDungeon: withNode(d, node.id, (h) => ({
          ...h,
          lootables: h.lootables.map((l) => (l.id === chest.id ? { ...l, opened: true } : l)),
        })),
      }, loot.gold, loot.coins);
      const money = lootMoneyText(loot.gold, loot.coins);
      receipts.push(`Dungeon: you opened the ${chest.label}.`);
      if (loot.items.length) receipts.push(`Loot: ${loot.items.map((i) => `[${i.rarity}] ${i.name}`).join(', ')}`);
      if (money) receipts.push(`Gold Gained: ${money}`);
      if (next.engineMode === 'dnd') receipts.push(...loot.displayLines);
      if (!loot.items.length && !money) receipts.push(`Dungeon: the ${chest.label} was empty.`);
    }
  } else if (SEARCH_RE.test(input) && !foeHere) {
    const key = `dungeon-search:${d.dungeonName}:${node.id}`;
    const secret = (node.hidden?.secrets ?? []).find((s) => !s.revealed);
    next = { ...next, sandboxAwardKeys: Array.from(new Set([...(next.sandboxAwardKeys ?? []), key])) };
    if (secret) {
      const roll = Math.floor(turnRng(state, 'secret', node.id)() * 20) + 1;
      const m = mod(attrs?.INT);
      const dc = 10 + (d.dangerTier ?? 2);
      const ok = roll + m >= dc;
      if (ok) {
        const loot = rollLoot({ profile: 'chestBronze', state: next, seed: `${next.seed ?? 'seed'}:${d.dungeonName}:${secret.id}` });
        next = gainLootMoney({
          ...next,
          inventory: [...(next.inventory ?? []), ...loot.items],
          activeDungeon: withNode(next.activeDungeon!, node.id, (h) => ({
            ...h,
            secrets: h.secrets.map((s) => (s.id === secret.id ? { ...s, revealed: true } : s)),
          })),
        }, loot.gold, loot.coins);
        const hiddenRoom = secret.unlocksNodeId ? next.activeDungeon!.nodes.find((n) => n.id === secret.unlocksNodeId) : undefined;
        if (hiddenRoom) {
          // 28j — a found secret opens its hidden room onto the door graph (both ways).
          next = {
            ...next,
            activeDungeon: {
              ...next.activeDungeon!,
              nodes: next.activeDungeon!.nodes.map((n) =>
                n.id === node.id
                  ? { ...n, connections: Array.from(new Set([...n.connections, hiddenRoom.id])) }
                  : n.id === hiddenRoom.id
                    ? { ...n, connections: Array.from(new Set([...n.connections, node.id])) }
                    : n
              ),
            },
          };
        }
        receipts.push(...rollLines(next, 'Search', `search of ${node.name}`, roll, m, dc, true, `you found ${secret.clue}${hiddenRoom ? ` — a way into ${hiddenRoom.name}` : ''}.`));
        if (loot.items.length) receipts.push(`Loot: ${loot.items.map((i) => `[${i.rarity}] ${i.name}`).join(', ')}`);
        const money = lootMoneyText(loot.gold, loot.coins);
        if (money) receipts.push(`Gold Gained: ${money}`);
        if (next.engineMode === 'dnd') receipts.push(...loot.displayLines);
      } else {
        receipts.push(...rollLines(next, 'Search', `search of ${node.name}`, roll, m, dc, false, 'you found nothing.'));
      }
    } else {
      receipts.push(`Dungeon: you searched ${node.name} and found nothing hidden.`);
    }
  }

  // A foe in the current room: spawn it on arrival (a foe the player got away from is still there when they walk back in), or re-engage when the player picks the fight.
  if (!next.activeEncounter) {
    const room = currentNode(next.activeDungeon!)!;
    const foe = liveFoe(room);
    if (foe && (!foe.spawned || walkedIn || FIGHT_RE.test(input))) {
      next = spawnFoe(next, foe);
      receipts.push(`Dungeon: ${foe.name} is here in ${room.name}${foe.role === 'miniBoss' ? ' — the mini-boss' : ''}.`);
    }
  }

  const facts = dungeonRoomFacts(next);
  if (facts) receipts.push(facts);
  return { state: next, receipts };
}
