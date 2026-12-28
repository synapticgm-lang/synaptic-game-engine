/**
 * Blueprint-first lazy town generator.
 * A settlement is pinned at world generation; streets, walls, river, and buildings
 * are generated on first discovery from the premade interior library.
 * Exterior footprints are computed from each chosen blueprint's ground-floor rooms.
 * Original TypeScript — no Watabou / SettleMaker code.
 */
import { createHashRng } from './seededRng';
import { catmullRom } from './fantasyCartography';
import {
  footprintFromBlueprint,
  instantiateBlueprint,
  pickBlueprint,
  type BlueprintRef,
  type GroundFootprint,
} from './interiorLayoutLibrary';
import type { InteriorRoomSpec } from './mapEngine';
import { planCitygenTown } from './citygenTown';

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

export interface TownPlot {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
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
  /** Buildable empty squares. Missing on older saves. */
  plots?: TownPlot[];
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
  const width = archetype === 'city' ? 280 : archetype === 'hamlet' ? 160 : 236;
  const height = archetype === 'city' ? 224 : archetype === 'hamlet' ? 128 : 196;
  const count = buildingCount(archetype);
  const roles = rolesFor(archetype);
  const buildings: TownBuilding[] = [];
  const city = planCitygenTown({
    seed: townSeedKey(seed),
    archetype,
    biome: seed.biome,
    width,
    height,
  });
  const streets: TownStreet[] = city.streets.length
    ? city.streets
    : [
        {
          id: 'main',
          points: bowed(
            [
              [8, height * 0.52],
              [width * 0.5, height * 0.5],
              [width - 8, height * 0.51],
            ],
            rng,
            9
          ),
          kind: 'main',
        },
      ];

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
          [12, height * 0.1],
          [width * 0.18, height * 0.15],
          [width * 0.38, height * 0.09],
          [width * 0.58, height * 0.155],
          [width * 0.78, height * 0.095],
          [width - 12, height * 0.14],
        ]
      : null;
  if (river) {
    const riverPts = curveSamples(river);
    const crosses = streets.some((street) =>
      curveSamples(street.points).some(([sx, sy]) => riverPts.some(([rx, ry]) => Math.hypot(sx - rx, sy - ry) < 8))
    );
    if (!crosses) {
      const host = streets[0]?.points[Math.floor((streets[0]?.points.length ?? 1) / 2)] ?? [width * 0.5, height * 0.5];
      streets.push({
        id: 'cross',
        points: bowed(
          [
            [host[0], host[1]],
            [width * 0.47, height * 0.3],
            [width * 0.53, height * 0.12],
          ],
          rng,
          7
        ),
        kind: 'lane',
      });
    } else if (!streets.some((s) => s.id === 'cross')) {
      const hit = streets.find((street) =>
        curveSamples(street.points).some(([sx, sy]) => riverPts.some(([rx, ry]) => Math.hypot(sx - rx, sy - ry) < 8))
      );
      if (hit) hit.id = 'cross';
    }
  }
  const keepout = townKeepout(width, height, streets, river);
  const usedLots = new Set<string>();

  for (let i = 0; i < count; i++) {
    const role = roles[i % roles.length]!;
    const familyId = ROLE_FAMILY[role] ?? 'peasant-cottage';
    const blueprint = pickBlueprint({ seed: townSeedKey(seed), key: `${role}-${i}`, familyId });
    const rooms = instantiateBlueprint(blueprint);
    const footprint = footprintFromBlueprint(rooms);
    const scale = 4.05;
    const fw = Math.max(16, footprint.width * scale);
    const fh = Math.max(14, footprint.height * scale);
    const cityLot = city.lots.find((lot) => {
      if (usedLots.has(lot.id)) return false;
      const x = lot.x + Math.max(0, (lot.w - fw) / 2);
      const y = lot.y + Math.max(0, (lot.h - fh) / 2);
      if (hitsTownKeepout(keepout, x, y, fw, fh)) return false;
      if (buildings.some((b) => overlaps(b, x, y, fw, fh))) return false;
      return true;
    });
    let lot = cityLot
      ? { x: cityLot.x + Math.max(0, (cityLot.w - fw) / 2), y: cityLot.y + Math.max(0, (cityLot.h - fh) / 2) }
      : placeFrontingLot(fw, fh, width, height, streets, keepout, buildings, rng);
    if (cityLot) usedLots.add(cityLot.id);
    if (!lot && scale > 3.4) {
      const shrink = 3.7;
      const sw = Math.max(14, footprint.width * shrink);
      const sh = Math.max(12, footprint.height * shrink);
      lot = placeFrontingLot(sw, sh, width, height, streets, keepout, buildings, rng);
      if (lot) {
        buildings.push({
          id: `${seed.settlementId}-b${i}`,
          name: `${role[0]!.toUpperCase()}${role.slice(1)} ${i + 1}`,
          role,
          blueprint,
          rooms,
          footprint: { ...footprint, width: sw, height: sh },
          x: lot.x,
          y: lot.y,
          rotation: 0,
          state: 'intact',
        });
        continue;
      }
    }
    if (!lot) {
      const sw = Math.max(14, fw * 0.86);
      const sh = Math.max(12, fh * 0.86);
      lot = placeFrontingLot(sw, sh, width, height, streets, keepout, buildings, rng);
      if (!lot) continue;
      buildings.push({
        id: `${seed.settlementId}-b${i}`,
        name: `${role[0]!.toUpperCase()}${role.slice(1)} ${i + 1}`,
        role,
        blueprint,
        rooms,
        footprint: { ...footprint, width: sw, height: sh },
        x: lot.x,
        y: lot.y,
        rotation: 0,
        state: 'intact',
      });
      continue;
    }
    buildings.push({
      id: `${seed.settlementId}-b${i}`,
      name: `${role[0]!.toUpperCase()}${role.slice(1)} ${i + 1}`,
      role,
      blueprint,
      rooms,
      footprint: { ...footprint, width: fw, height: fh },
      x: lot.x,
      y: lot.y,
      rotation: 0,
      state: 'intact',
    });
  }

  for (let i = 0; i < count; i++) {
    const id = `${seed.settlementId}-b${i}`;
    if (buildings.some((b) => b.id === id)) continue;
    const role = roles[i % roles.length]!;
    const familyId = ROLE_FAMILY[role] ?? 'peasant-cottage';
    const blueprint = pickBlueprint({ seed: townSeedKey(seed), key: `${role}-${i}`, familyId });
    const rooms = instantiateBlueprint(blueprint);
    const footprint = footprintFromBlueprint(rooms);
    const sw = Math.max(14, footprint.width * 3.5);
    const sh = Math.max(12, footprint.height * 3.5);
    let lot = placeFrontingLot(sw, sh, width, height, streets, keepout, buildings, rng);
    if (!lot) {
      outer: for (let gy = 12; gy <= height - sh - 12; gy += 3) {
        for (let gx = 12; gx <= width - sw - 12; gx += 3) {
          if (gx < 10 || gy < 10 || gx + sw > width - 10 || gy + sh > height - 10) continue;
          if (hitsSamples(keepout.streets, gx, gy, sw, sh, 8)) continue;
          if (hitsSamples(keepout.river, gx, gy, sw, sh, 10)) continue;
          if (gx + sw > width - 34 && gy + sh > height - 34) continue;
          if (buildings.some((b) => overlaps(b, gx - 2, gy - 2, sw + 4, sh + 4))) continue;
          lot = { x: gx, y: gy };
          break outer;
        }
      }
    }
    if (!lot) continue;
    buildings.push({
      id,
      name: `${role[0]!.toUpperCase()}${role.slice(1)} ${i + 1}`,
      role,
      blueprint,
      rooms,
      footprint: { ...footprint, width: sw, height: sh },
      x: lot.x,
      y: lot.y,
      rotation: 0,
      state: 'intact',
    });
  }

  const plots = placeEmptyPlots(seed.settlementId, width, height, buildings, rng, streets, river);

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
    plots,
    discovered: true,
  };
}

export function townRiverPoints(town: Pick<TownLayout, 'river' | 'width' | 'height'>): Array<[number, number]> {
  if (town.river?.length) return town.river;
  return [
    [12, town.height * 0.18],
    [town.width * 0.16, town.height * 0.36],
    [town.width * 0.1, town.height * 0.58],
    [town.width * 0.18, town.height * 0.78],
    [town.width * 0.12, town.height - 12],
  ];
}

function curveSamples(points: Array<[number, number]>): Array<[number, number]> {
  return catmullRom(
    points.map(([x, y]) => ({ x, y })),
    12,
    false
  ).map((p) => [p.x, p.y]);
}

function streetSamples(streets: TownStreet[]): Array<[number, number]> {
  return streets.flatMap((street) => curveSamples(street.points));
}

function riverSamples(river: Array<[number, number]> | null): Array<[number, number]> {
  if (!river?.length) return [];
  return curveSamples(river);
}

interface TownKeepout {
  streets: Array<[number, number]>;
  river: Array<[number, number]>;
  width: number;
  height: number;
}

function townKeepout(
  width: number,
  height: number,
  streets: TownStreet[],
  river: Array<[number, number]> | null
): TownKeepout {
  return { streets: streetSamples(streets), river: riverSamples(river), width, height };
}

function hitsSamples(samples: Array<[number, number]>, x: number, y: number, w: number, h: number, pad: number): boolean {
  return samples.some(([sx, sy]) => sx > x - pad && sx < x + w + pad && sy > y - pad && sy < y + h + pad);
}

function hitsStreet(samples: Array<[number, number]>, x: number, y: number, w: number, h: number): boolean {
  return hitsSamples(samples, x, y, w, h, 12);
}

function hitsTownKeepout(keepout: TownKeepout, x: number, y: number, w: number, h: number): boolean {
  if (x < 10 || y < 10 || x + w > keepout.width - 10 || y + h > keepout.height - 10) return true;
  if (hitsStreet(keepout.streets, x, y, w, h)) return true;
  if (hitsSamples(keepout.river, x, y, w, h, 12)) return true;
  const cx = keepout.width / 2;
  const cy = keepout.height / 2;
  if (x < cx + 16 && x + w > cx - 16 && y < cy + 14 && y + h > cy - 14) return true;
  if (x + w > keepout.width - 34 && y + h > keepout.height - 34) return true;
  return false;
}

function hitsPlotKeepout(keepout: TownKeepout, x: number, y: number, w: number, h: number): boolean {
  if (x < 20 || y < 18 || x + w > keepout.width - 20 || y + h > keepout.height - 18) return true;
  if (hitsSamples(keepout.streets, x, y, w, h, 11)) return true;
  if (hitsSamples(keepout.river, x, y, w, h, 11)) return true;
  const cx = keepout.width / 2;
  const cy = keepout.height / 2;
  if (x < cx + 16 && x + w > cx - 16 && y < cy + 14 && y + h > cy - 14) return true;
  if (x + w > keepout.width - 34 && y + h > keepout.height - 34) return true;
  if (x < 46 && y + h > keepout.height - 46) return true;
  return false;
}

function nearestStreet(
  streets: TownStreet[],
  x: number,
  y: number
): { x: number; y: number; tx: number; ty: number; dist: number } | null {
  let best: { x: number; y: number; tx: number; ty: number; dist: number } | null = null;
  for (const street of streets) {
    for (let i = 0; i < street.points.length - 1; i++) {
      const [x1, y1] = street.points[i]!;
      const [x2, y2] = street.points[i + 1]!;
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len2));
      const px = x1 + dx * t;
      const py = y1 + dy * t;
      const dist = Math.hypot(x - px, y - py);
      if (!best || dist < best.dist) {
        const len = Math.hypot(dx, dy) || 1;
        best = { x: px, y: py, tx: dx / len, ty: dy / len, dist };
      }
    }
  }
  return best;
}

function placeFrontingLot(
  fw: number,
  fh: number,
  width: number,
  height: number,
  streets: TownStreet[],
  keepout: TownKeepout,
  buildings: TownBuilding[],
  rng: () => number,
  plots: TownPlot[] = []
): { x: number; y: number } | null {
  const samples = streetSamples(streets);
  const trySeat = (x: number, y: number) => {
    if (hitsTownKeepout(keepout, x, y, fw, fh)) return false;
    if (buildings.some((b) => overlaps(b, x - 6, y - 6, fw + 12, fh + 12))) return false;
    if (plots.some((p) => !(x + fw + 3 < p.x || p.x + p.w + 3 < x || y + fh + 3 < p.y || p.y + p.h + 3 < y))) return false;
    const near = nearestStreet(streets, x + fw / 2, y + fh / 2);
    if (!near || near.dist > 38) return false;
    return true;
  };
  for (let i = 0; i < samples.length; i += 2) {
    const [sx, sy] = samples[(i + Math.floor(rng() * 5)) % samples.length]!;
    const near = nearestStreet(streets, sx, sy);
    if (!near) continue;
    const nx = -near.ty;
    const ny = near.tx;
    for (const side of rng() > 0.5 ? [1, -1] : [-1, 1]) {
      const gap = 11 + rng() * 3;
      const cx = sx + nx * side * (gap + fh / 2);
      const cy = sy + ny * side * (gap + fh / 2);
      const x = cx - fw / 2;
      const y = cy - fh / 2;
      if (trySeat(x, y)) return { x, y };
    }
  }
  for (let gy = 12; gy <= height - fh - 12; gy += 5) {
    for (let gx = 12; gx <= width - fw - 12; gx += 5) {
      if (trySeat(gx, gy)) return { x: gx, y: gy };
    }
  }
  return null;
}

function bowed(points: Array<[number, number]>, rng: () => number, amp: number): Array<[number, number]> {
  return points.map(([x, y], i) => {
    if (i === 0 || i === points.length - 1) return [x, y];
    return [x + (rng() - 0.5) * amp * 2, y + (rng() - 0.5) * amp * 2];
  });
}

function placeEmptyPlots(
  settlementId: string,
  width: number,
  height: number,
  buildings: TownBuilding[],
  rng: () => number,
  streets: TownStreet[] = [],
  river: Array<[number, number]> | null = null
): TownPlot[] {
  const plots: TownPlot[] = [];
  const count = width >= 200 ? 4 : 3;
  const keepout = townKeepout(width, height, streets, river);
  for (let i = 0; i < count; i++) {
    const w = 13 + rng() * 4;
    const h = 11 + rng() * 3;
    let seated = false;
    for (let attempt = 0; attempt < 80 && !seated; attempt++) {
      const x = 12 + rng() * (width - w - 24);
      const y = 12 + rng() * (height - h - 24);
      const hitBuilding = buildings.some((b) => overlaps(b, x - 3, y - 3, w + 6, h + 6));
      const hitPlot = plots.some((p) => !(x + w < p.x || p.x + p.w < x || y + h < p.y || p.y + p.h < y));
      if (hitBuilding || hitPlot || hitsPlotKeepout(keepout, x, y, w, h)) continue;
      plots.push({ id: `${settlementId}-plot-${i}`, x, y, w, h });
      seated = true;
    }
    if (seated) continue;
    for (let gy = 12; gy <= height - h - 12 && !seated; gy += 4) {
      for (let gx = 12; gx <= width - w - 12 && !seated; gx += 4) {
        const hitBuilding = buildings.some((b) => overlaps(b, gx - 3, gy - 3, w + 6, h + 6));
        const hitPlot = plots.some((p) => !(gx + w < p.x || p.x + p.w < gx || gy + h < p.y || p.y + p.h < gy));
        if (hitBuilding || hitPlot || hitsPlotKeepout(keepout, gx, gy, w, h)) continue;
        plots.push({ id: `${settlementId}-plot-${i}`, x: gx, y: gy, w, h });
        seated = true;
      }
    }
  }
  return plots;
}

/** Plots stored on the layout, or a deterministic set for older saves that predate Empty Plots. */
export function plotsForTown(town: TownLayout): TownPlot[] {
  if (town.plots?.length) return town.plots;
  return placeEmptyPlots(
    town.settlementId,
    town.width,
    town.height,
    town.buildings,
    createHashRng(town.seed, 'plots'),
    town.streets,
    town.river
  );
}

export function townBuildingFront(
  town: TownLayout,
  building: TownBuilding
): { x: number; y: number; nx: number; ny: number } | null {
  const near = nearestStreet(town.streets, building.x + building.footprint.width / 2, building.y + building.footprint.height / 2);
  if (!near) return null;
  const cx = building.x + building.footprint.width / 2;
  const cy = building.y + building.footprint.height / 2;
  const vx = near.x - cx;
  const vy = near.y - cy;
  const len = Math.hypot(vx, vy) || 1;
  return { x: near.x, y: near.y, nx: vx / len, ny: vy / len };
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
