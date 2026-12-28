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
  if (archetype === 'port' || /\b(port|coast|canal)\b/.test(text)) return 'river';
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

function wanderStreet(points: Array<[number, number]>, seed: number, amp: number): Array<[number, number]> {
  if (points.length < 3) return points;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const dx = last[0] - first[0];
  const dy = last[1] - first[1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const phase = (seed % 360) * (Math.PI / 180);
  return points.map((point, i) => {
    if (i === 0 || i === points.length - 1) return point;
    const t = i / (points.length - 1);
    const wave = Math.sin(t * Math.PI) * amp * Math.sin(phase + t * 4.2);
    return [point[0] + nx * wave, point[1] + ny * wave];
  });
}

/** Organic streets and lots for one settlement. Coordinates are mapped into the town canvas. */
export function planCitygenTown(opts: {
  seed: string;
  archetype: TownArchetype;
  biome?: string;
  width: number;
  height: number;
}): CitygenTownPlan {
  const pad = 18;
  const cityW = Math.max(90, opts.width - pad * 2);
  const cityD = Math.max(80, opts.height - pad * 2);
  const city = generateCity({
    seed: hashSeed(opts.seed) || 1,
    character: characterFor(opts.archetype, opts.biome),
    width: cityW,
    depth: cityD,
    block: opts.archetype === 'city' ? 32 : opts.archetype === 'hamlet' ? 40 : 34,
    irregular: 0.84,
    curvy: 0.82,
    culdesacs: opts.archetype === 'city' ? 0.22 : 0.42,
    density: 0.88,
    core: opts.archetype === 'city' ? 0.52 : 0.38,
    lots: 0.9,
    parks: 0.05,
    parking: 0,
    crossings: false,
    trees: false,
    minHeight: 4,
    maxHeight: 12,
    angle: 0.34 + ((hashSeed(opts.seed) % 17) - 8) * 0.018,
    crossStreet: true,
  });
  const samples = city.layout.roads.flatMap((road) => road.samples);
  const minX = samples.length ? Math.min(...samples.map((s) => s.x)) : -cityW / 2;
  const maxX = samples.length ? Math.max(...samples.map((s) => s.x)) : cityW / 2;
  const minZ = samples.length ? Math.min(...samples.map((s) => s.z)) : -cityD / 2;
  const maxZ = samples.length ? Math.max(...samples.map((s) => s.z)) : cityD / 2;
  const spanX = Math.max(1, maxX - minX);
  const spanZ = Math.max(1, maxZ - minZ);
  const scale = Math.min((opts.width - pad * 2) / spanX, (opts.height - pad * 2) / spanZ);
  const ox = pad + ((opts.width - pad * 2) - spanX * scale) / 2;
  const oy = pad + ((opts.height - pad * 2) - spanZ * scale) / 2;
  const mapX = (x: number) => ox + (x - minX) * scale;
  const mapY = (z: number) => oy + (z - minZ) * scale;

  const streets: TownStreet[] = city.layout.roads
    .map((road, i) => {
      const raw = road.samples.map((s) => [mapX(s.x), mapY(s.z)] as [number, number]);
      const kind = streetKind(road.half * 2);
      return {
        id: i === 0 ? 'main' : i === 1 ? 'cross' : `street-${i}`,
        points: wanderStreet(raw, hashSeed(`${opts.seed}|${i}`), kind === 'main' ? 6.4 : kind === 'lane' ? 4.2 : 2.8),
        kind,
      };
    })
    .filter((street) => street.points.length >= 2);

  const lots: TownLot[] = city.buildings.map((b, i) => {
    const w = Math.max(10, b.width * scale);
    const h = Math.max(10, b.depth * scale);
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
