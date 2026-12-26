/**
 * Blueprint-first lazy town generator.
 * A settlement is pinned at world generation; streets, walls, river, and buildings
 * are generated on first discovery from the premade interior library.
 * Exterior footprints are computed from each chosen blueprint's ground-floor rooms.
 * Original TypeScript — no Watabou / SettleMaker code.
 */
import { createHashRng } from './seededRng';
import {
  footprintFromBlueprint,
  instantiateBlueprint,
  pickBlueprint,
  type BlueprintRef,
  type GroundFootprint,
} from './interiorLayoutLibrary';
import type { InteriorRoomSpec } from './mapEngine';

export type TownBuildingState = 'intact' | 'ruin' | 'restored' | 'destroyed';
export type TownArchetype = 'hamlet' | 'village' | 'town' | 'city' | 'port' | 'keep';

export interface TownBuilding {
  id: string;
  name: string;
  role: string;
  blueprint: BlueprintRef;
  rooms: InteriorRoomSpec[];
  footprint: GroundFootprint;
  x: number;
  y: number;
  rotation: number;
  state: TownBuildingState;
}

export interface TownStreet {
  id: string;
  points: Array<[number, number]>;
  kind: 'main' | 'lane' | 'alley';
}

export interface TownLayout {
  settlementId: string;
  name: string;
  seed: string;
  archetype: TownArchetype;
  width: number;
  height: number;
  walls: Array<[number, number]> | null;
  river: Array<[number, number]> | null;
  streets: TownStreet[];
  buildings: TownBuilding[];
  discovered: boolean;
}

export interface TownSeed {
  settlementId: string;
  name: string;
  kind?: string;
  biome?: string;
  worldSeed: string;
}

const ROLE_FAMILY: Record<string, string> = {
  inn: 'inn-tavern',
  tavern: 'inn-tavern',
  house: 'peasant-cottage',
  cottage: 'peasant-cottage',
  farm: 'farmhouse',
  shop: 'shop-with-living-above',
  smithy: 'shop-with-living-above',
  temple: 'temple',
  guild: 'guildhall',
  warehouse: 'warehouse',
  manor: 'manor',
  keep: 'tower-keep',
  hall: 'castle-hall',
  townhouse: 'townhouse',
  academy: 'academy-hall',
};

function archetypeOf(kind?: string, biome?: string): TownArchetype {
  const k = `${kind ?? ''} ${biome ?? ''}`.toLowerCase();
  if (/\bcity\b/.test(k)) return 'city';
  if (/\b(port|shore|coast|harbor)\b/.test(k)) return 'port';
  if (/\b(fort|keep)\b/.test(k)) return 'keep';
  if (/\bvillage\b/.test(k)) return 'village';
  if (/\b(hamlet|camp)\b/.test(k)) return 'hamlet';
  return 'town';
}

function buildingCount(archetype: TownArchetype): number {
  switch (archetype) {
    case 'hamlet':
      return 5;
    case 'village':
      return 8;
    case 'town':
      return 12;
    case 'city':
      return 18;
    case 'port':
      return 11;
    case 'keep':
      return 9;
    default: {
      const _never: never = archetype;
      return _never;
    }
  }
}

function rolesFor(archetype: TownArchetype): string[] {
  const base = ['inn', 'shop', 'smithy', 'temple', 'house', 'house', 'cottage', 'warehouse'];
  if (archetype === 'city') return [...base, 'guild', 'manor', 'townhouse', 'academy', 'hall', 'house', 'shop', 'inn', 'warehouse', 'temple'];
  if (archetype === 'keep') return ['keep', 'hall', 'house', 'house', 'shop', 'inn', 'temple', 'warehouse', 'cottage'];
  if (archetype === 'port') return [...base, 'warehouse', 'warehouse', 'inn'];
  if (archetype === 'village' || archetype === 'hamlet') return ['inn', 'house', 'cottage', 'farm', 'shop', 'house', 'cottage', 'farm'];
  return [...base, 'guild', 'townhouse', 'house', 'shop'];
}

function overlaps(a: TownBuilding, x: number, y: number, w: number, h: number): boolean {
  return !(x + w < a.x || a.x + a.footprint.width < x || y + h < a.y || a.y + a.footprint.height < y);
}

export function townSeedKey(seed: TownSeed): string {
  return `${seed.worldSeed}|town|${seed.settlementId}`;
}

/** Full street / wall / river / building layout. Deterministic from world seed + settlement id. */
export function generateTownLayout(seed: TownSeed): TownLayout {
  const rng = createHashRng(townSeedKey(seed), 'layout');
  const archetype = archetypeOf(seed.kind, seed.biome);
  const width = archetype === 'city' ? 220 : archetype === 'hamlet' ? 120 : 160;
  const height = archetype === 'city' ? 180 : archetype === 'hamlet' ? 100 : 140;
  const count = buildingCount(archetype);
  const roles = rolesFor(archetype);
  const buildings: TownBuilding[] = [];
  const streets: TownStreet[] = [
    { id: 'main', points: [[8, height / 2], [width - 8, height / 2]], kind: 'main' },
    { id: 'cross', points: [[width / 2, 8], [width / 2, height - 8]], kind: 'main' },
  ];
  if (archetype !== 'hamlet') {
    streets.push({ id: 'lane-n', points: [[16, height * 0.28], [width - 16, height * 0.28]], kind: 'lane' });
    streets.push({ id: 'lane-s', points: [[16, height * 0.72], [width - 16, height * 0.72]], kind: 'lane' });
  }

  for (let i = 0; i < count; i++) {
    const role = roles[i % roles.length]!;
    const familyId = ROLE_FAMILY[role] ?? 'peasant-cottage';
    const blueprint = pickBlueprint({ seed: townSeedKey(seed), key: `${role}-${i}`, familyId });
    const rooms = instantiateBlueprint(blueprint);
    const footprint = footprintFromBlueprint(rooms);
    const scale = 2.4;
    const fw = Math.max(8, footprint.width * scale);
    const fh = Math.max(8, footprint.height * scale);
    let placed = false;
    for (let attempt = 0; attempt < 40 && !placed; attempt++) {
      const x = 10 + rng() * (width - fw - 20);
      const y = 10 + rng() * (height - fh - 20);
      if (buildings.some((b) => overlaps(b, x, y, fw, fh))) continue;
      buildings.push({
        id: `${seed.settlementId}-b${i}`,
        name: `${role[0]!.toUpperCase()}${role.slice(1)} ${i + 1}`,
        role,
        blueprint,
        rooms,
        footprint: { ...footprint, width: fw, height: fh },
        x,
        y,
        rotation: 0,
        state: 'intact',
      });
      placed = true;
    }
  }

  const walls: Array<[number, number]> | null =
    archetype === 'city' || archetype === 'keep' || archetype === 'town'
      ? [
          [4, 4],
          [width - 4, 4],
          [width - 4, height - 4],
          [4, height - 4],
          [4, 4],
        ]
      : null;
  const river: Array<[number, number]> | null =
    /\b(river|coast|port|wetland|canal)\b/i.test(`${seed.biome ?? ''} ${seed.kind ?? ''}`)
      ? [
          [0, height * 0.15],
          [width * 0.35, height * 0.22],
          [width * 0.7, height * 0.12],
          [width, height * 0.2],
        ]
      : null;

  return {
    settlementId: seed.settlementId,
    name: seed.name,
    seed: townSeedKey(seed),
    archetype,
    width,
    height,
    walls,
    river,
    streets,
    buildings,
    discovered: true,
  };
}

export function buildingFootprintPolygon(building: TownBuilding): Array<[number, number]> {
  return building.footprint.boxes.flatMap((box) => {
    const x = building.x + box.x * (building.footprint.width / Math.max(0.01, building.footprint.maxX - building.footprint.minX || 1));
    const y = building.y + box.y * (building.footprint.height / Math.max(0.01, building.footprint.maxY - building.footprint.minY || 1));
    return [[x, y]] as Array<[number, number]>;
  });
}

/** True when every exterior box matches the blueprint ground-floor rooms (same count, same relative sizes). */
export function exteriorMatchesBlueprint(building: TownBuilding): boolean {
  const rooms = instantiateBlueprint(building.blueprint);
  const fp = footprintFromBlueprint(rooms);
  if (fp.boxes.length !== building.footprint.boxes.length) return false;
  return fp.boxes.every((box, i) => {
    const other = building.footprint.boxes[i]!;
    return Math.abs(box.w - other.w) < 0.05 && Math.abs(box.h - other.h) < 0.05;
  });
}
