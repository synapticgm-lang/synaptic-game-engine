/**
 * citygen/core → SynapticGM town streets and lots.
 * Generation runs once; later edits mutate the saved TownLayout.
 */
import { generateCity, type TownCharacter } from '../vendor/citygen/core';
import { hashSeed } from './seededRng';
import type { TownArchetype, TownStreet } from './townLayoutGenerator';

export interface TownLot {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  yaw: number;
}

export interface CitygenTownPlan {
  streets: TownStreet[];
  lots: TownLot[];
}

function characterFor(archetype: TownArchetype, biome?: string): TownCharacter {
  const text = `${archetype} ${biome ?? ''}`.toLowerCase();
  if (/\b(river|coast|port|wetland|canal)\b/.test(text) || archetype === 'port') return 'river';
  if (archetype === 'city') return 'city';
  if (archetype === 'keep' || /\bhill\b/.test(text)) return 'hill';
  if (archetype === 'town') return 'crossroads';
  if (archetype === 'hamlet' || archetype === 'village') return 'village';
  return 'village';
}

function streetKind(width: number): TownStreet['kind'] {
  if (width >= 10) return 'main';
  if (width >= 6) return 'lane';
  return 'alley';
}

/** Organic streets and lots for one settlement. Coordinates are mapped into the town canvas. */
export function planCitygenTown(opts: {
  seed: string;
  archetype: TownArchetype;
  biome?: string;
  width: number;
  height: number;
}): CitygenTownPlan {
  const pad = 14;
  const cityW = Math.max(90, opts.width - pad * 2);
  const cityD = Math.max(80, opts.height - pad * 2);
  const city = generateCity({
    seed: hashSeed(opts.seed) || 1,
    character: characterFor(opts.archetype, opts.biome),
    width: cityW,
    depth: cityD,
    block: opts.archetype === 'city' ? 34 : opts.archetype === 'hamlet' ? 42 : 38,
    irregular: 0.72,
    curvy: 0.62,
    culdesacs: opts.archetype === 'city' ? 0.15 : 0.28,
    density: 0.92,
    core: opts.archetype === 'city' ? 0.58 : 0.46,
    lots: 0.92,
    parks: 0.04,
    parking: 0,
    crossings: false,
    trees: false,
    minHeight: 4,
    maxHeight: 12,
  });
  const samples = city.layout.roads.flatMap((road) => road.samples);
  const minX = samples.length ? Math.min(...samples.map((s) => s.x)) : -cityW / 2;
  const maxX = samples.length ? Math.max(...samples.map((s) => s.x)) : cityW / 2;
  const minZ = samples.length ? Math.min(...samples.map((s) => s.z)) : -cityD / 2;
  const maxZ = samples.length ? Math.max(...samples.map((s) => s.z)) : cityD / 2;
  const spanX = Math.max(1, maxX - minX);
  const spanZ = Math.max(1, maxZ - minZ);
  const sx = (opts.width - pad * 2) / spanX;
  const sy = (opts.height - pad * 2) / spanZ;
  const mapX = (x: number) => Math.max(4, Math.min(opts.width - 4, pad + (x - minX) * sx));
  const mapY = (z: number) => Math.max(4, Math.min(opts.height - 4, pad + (z - minZ) * sy));

  const streets: TownStreet[] = city.layout.roads
    .map((road, i) => {
      const samples = road.samples.filter((_, idx) => idx % 2 === 0 || idx === road.samples.length - 1);
      const points = samples.map((s) => [mapX(s.x), mapY(s.z)] as [number, number]);
      return {
        id: i === 0 ? 'main' : i === 1 ? 'cross' : `street-${i}`,
        points,
        kind: streetKind(road.half * 2),
      };
    })
    .filter((street) => street.points.length >= 2);

  const lots: TownLot[] = city.buildings.map((b, i) => {
    const w = Math.max(8, b.width * sx);
    const h = Math.max(8, b.depth * sy);
    return {
      id: `lot-${i}`,
      x: mapX(b.x) - w / 2,
      y: mapY(b.z) - h / 2,
      w,
      h,
      yaw: b.yaw,
    };
  });

  if (!lots.length) {
    for (const block of city.blocks) {
      const [cx, cz] = block.shape.centre;
      lots.push({
        id: `block-${block.shape.key}`,
        x: mapX(cx) - 10,
        y: mapY(cz) - 8,
        w: 20,
        h: 16,
        yaw: 0,
      });
    }
  }

  return { streets, lots };
}
