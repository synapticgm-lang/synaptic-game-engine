/**
 * Azgaar generation model → SynapticGM saved world geography.
 * Runs once per world seed. Later edits mutate the saved geography; they never
 * regenerate the map from the seed.
 */
import type { WorldAtlasState } from './types';

export interface WorldPoint {
  x: number;
  y: number;
}

export interface WorldRiverRecord {
  id: string;
  name: string;
  points: WorldPoint[];
  width: number;
}

export interface WorldRoadRecord {
  id: string;
  points: WorldPoint[];
  group: string;
}

export interface WorldBorderRecord {
  id: string;
  points: WorldPoint[];
}

export interface WorldBiomeCell {
  id: string;
  biome: number;
  height: number;
  land: boolean;
  points: WorldPoint[];
}

export interface WorldGeography {
  source: 'azgaar';
  version: 1;
  seed: string;
  template: string;
  width: number;
  height: number;
  coasts: WorldPoint[][];
  lakes: WorldPoint[][];
  rivers: WorldRiverRecord[];
  roads: WorldRoadRecord[];
  borders: WorldBorderRecord[];
  cells: WorldBiomeCell[];
  regionAnchors: Record<string, WorldPoint>;
  settlementAnchors: Record<string, WorldPoint>;
}

const MAP = 1000;
const PAD = 36;

type AzgaarPack = {
  cells: {
    i: number[];
    p: [number, number][];
    h: ArrayLike<number>;
    biome: ArrayLike<number>;
    state: ArrayLike<number>;
    c?: number[][];
    v?: number[][];
  };
  vertices: { p: [number, number][]; x?: number[]; y?: number[]; c?: number[][] };
  features: Array<{ i: number; land: boolean; type: string; vertices: number[]; border?: boolean } | undefined>;
  rivers: Array<{ i: number; name?: string; points?: Array<[number, number] | [number, number, number]>; width?: number; cells?: number[] }>;
  routes: Array<{ i: number; group: string; points: Array<[number, number] | [number, number, number]> }>;
  states: Array<{ i: number; removed?: boolean }>;
};

let queue: Promise<unknown> = Promise.resolve();

function templateForOutline(outlineId: string): string {
  if (/isle|island|crescent|shatter|reef|archipelago/.test(outlineId)) return 'highIsland';
  if (/coast|shore|harbor/.test(outlineId)) return 'peninsula';
  if (/metro|city|grid/.test(outlineId)) return 'continents';
  if (/march|spine|valley|frontier/.test(outlineId)) return 'continents';
  return 'highIsland';
}

function installShims(): void {
  const g = globalThis as Record<string, unknown>;
  if (typeof g.window === 'undefined') g.window = g;
  if (typeof g.document === 'undefined') {
    g.document = {
      readyState: 'complete',
      addEventListener() {},
      getElementById() {
        return null;
      },
      querySelector() {
        return null;
      },
      createElement() {
        return {};
      },
      head: { append() {} },
    };
  }
  if (typeof g.localStorage === 'undefined') {
    g.localStorage = { getItem: () => null, setItem() {}, removeItem() {}, length: 0, clear() {}, key: () => null };
  }
  g.location ??= new URL('http://localhost/');
}

function project(x: number, y: number, graphW: number, graphH: number): WorldPoint {
  const innerW = MAP - PAD * 2;
  const innerH = MAP - PAD * 2;
  return {
    x: Math.round((PAD + (x / graphW) * innerW) * 10) / 10,
    y: Math.round((PAD + (y / graphH) * innerH) * 10) / 10,
  };
}

function ringFromFeature(
  feature: { vertices: number[] },
  vertices: { p: [number, number][] },
  graphW: number,
  graphH: number
): WorldPoint[] {
  const pts: WorldPoint[] = [];
  for (const vi of feature.vertices) {
    const p = vertices.p[vi];
    if (!p) continue;
    pts.push(project(p[0], p[1], graphW, graphH));
  }
  return pts;
}

function simplify(points: WorldPoint[], step: number): WorldPoint[] {
  if (points.length <= 8) return points;
  const out: WorldPoint[] = [];
  for (let i = 0; i < points.length; i += step) out.push(points[i]!);
  const last = points[points.length - 1]!;
  const tail = out[out.length - 1]!;
  if (tail.x !== last.x || tail.y !== last.y) out.push(last);
  return out;
}

function pointInRing(ring: WorldPoint[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    const hit = a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y + 0.00001) + a.x;
    if (hit) inside = !inside;
  }
  return inside;
}

function landCells(pack: AzgaarPack, graphW: number, graphH: number): Array<WorldPoint & { i: number }> {
  const out: Array<WorldPoint & { i: number }> = [];
  for (const i of pack.cells.i) {
    if ((pack.cells.h[i] ?? 0) < 20) continue;
    const poly = pack.cells.p[i];
    if (!poly) continue;
    out.push({ i, ...project(poly[0], poly[1], graphW, graphH) });
  }
  return out;
}

function onLand(coasts: WorldPoint[][], x: number, y: number): boolean {
  return coasts.some((ring) => ring.length > 2 && pointInRing(ring, x, y));
}

function stampFitsLand(
  coasts: WorldPoint[][],
  cx: number,
  cy: number,
  w: number,
  h: number,
  inset = 4,
  ox = -w / 2,
  oy = -h / 2
): boolean {
  if (!coasts.length) return true;
  if (!onLand(coasts, cx, cy)) return false;
  const x = cx + ox;
  const y = cy + oy;
  let ring = -1;
  for (let gy = 0; gy <= 6; gy++) {
    for (let gx = 0; gx <= 6; gx++) {
      const px = x + inset + ((w - inset * 2) * gx) / 6;
      const py = y + inset + ((h - inset * 2) * gy) / 6;
      const at = coasts.findIndex((coast) => coast.length > 2 && pointInRing(coast, px, py));
      if (at < 0) return false;
      if (ring < 0) ring = at;
      else if (at !== ring) return false;
    }
  }
  return ring >= 0;
}

function nearestLand(
  land: Array<WorldPoint & { i: number }>,
  x: number,
  y: number,
  used: Set<number>,
  coasts: WorldPoint[][] = [],
  stamp?: { w: number; h: number; ox?: number; oy?: number }
): WorldPoint {
  const fits = (cell: WorldPoint) =>
    !stamp || stampFitsLand(coasts, cell.x, cell.y, stamp.w, stamp.h, 4, stamp.ox, stamp.oy);
  const pick = (requireFit: boolean) => {
    let best: (WorldPoint & { i: number }) | null = null;
    let bestD = Infinity;
    for (const cell of land) {
      if (used.has(cell.i)) continue;
      if (requireFit && !fits(cell)) continue;
      const d = (cell.x - x) ** 2 + (cell.y - y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = cell;
      }
    }
    return best;
  };
  const best = pick(true) ?? pick(false) ?? land[0]!;
  used.add(best.i);
  return { x: best.x, y: best.y };
}

function distToRing(p: WorldPoint, ring: WorldPoint[]): number {
  let best = Infinity;
  for (const q of ring) {
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (d < best) best = d;
  }
  return best;
}

function nearestOnRings(p: WorldPoint, rings: WorldPoint[][]): WorldPoint | null {
  let best: WorldPoint | null = null;
  let bestD = Infinity;
  for (const ring of rings) {
    for (const q of ring) {
      const d = Math.hypot(p.x - q.x, p.y - q.y);
      if (d < bestD) {
        bestD = d;
        best = q;
      }
    }
  }
  return best;
}

function reachesWater(p: WorldPoint, coasts: WorldPoint[][], lakes: WorldPoint[][], tol = 24): boolean {
  if (coasts.some((ring) => distToRing(p, ring) <= tol)) return true;
  if (lakes.some((ring) => pointInRing(ring, p.x, p.y) || distToRing(p, ring) <= tol)) return true;
  return false;
}

function clipRoadToLand(points: WorldPoint[], coasts: WorldPoint[][]): WorldPoint[][] {
  if (!coasts.length) return points.length >= 2 ? [points] : [];
  const runs: WorldPoint[][] = [];
  let run: WorldPoint[] = [];
  for (const p of points) {
    if (onLand(coasts, p.x, p.y)) {
      run.push(p);
    } else if (run.length) {
      if (run.length >= 2) runs.push(run);
      run = [];
    }
  }
  if (run.length >= 2) runs.push(run);
  return runs;
}

function extractGeography(
  pack: AzgaarPack,
  seed: string,
  template: string,
  graphW: number,
  graphH: number,
  atlas: WorldAtlasState
): WorldGeography {
  const coasts = pack.features
    .filter((f): f is NonNullable<typeof f> => !!f && f.land && f.vertices?.length > 2)
    .map((f) => simplify(ringFromFeature(f, pack.vertices, graphW, graphH), 1))
    .filter((ring) => ring.length > 2)
    .sort((a, b) => b.length - a.length);
  const lakes = pack.features
    .filter((f): f is NonNullable<typeof f> => !!f && !f.land && f.type === 'lake' && f.vertices?.length > 2)
    .map((f) => simplify(ringFromFeature(f, pack.vertices, graphW, graphH), 1))
    .filter((ring) => ring.length > 2);
  const rivers: WorldRiverRecord[] = [];
  for (const river of pack.rivers ?? []) {
    const fromCells: WorldPoint[] = [];
    for (const cell of river.cells ?? []) {
      if (cell < 0) continue;
      const center = pack.cells.p[cell];
      if (!center) continue;
      const height = pack.cells.h[cell] ?? 0;
      fromCells.push(project(center[0], center[1], graphW, graphH));
      if (height < 20) break;
    }
    const raw = (river.points ?? []).map((pt) => project(pt[0], pt[1], graphW, graphH));
    const source = fromCells.length >= 2 ? fromCells : raw;
    const points = source.filter((p) => !coasts.length || onLand(coasts, p.x, p.y) || reachesWater(p, coasts, lakes, 18));
    if (points.length < 2) continue;
    const mouth = points[points.length - 1]!;
    if (!reachesWater(mouth, coasts, lakes, 22)) {
      const shore = nearestOnRings(mouth, [...coasts, ...lakes]);
      if (shore) points.push(shore);
    }
    const end = points[points.length - 1]!;
    if (!reachesWater(end, coasts, lakes, 28) && points.length < 8) continue;
    rivers.push({
      id: `river-${river.i}`,
      name: river.name ?? `River ${river.i}`,
      points: simplify(points, points.length > 40 ? 2 : 1),
      width: Math.max(1.4, Math.min(7, river.width ?? 2.2)),
    });
  }
  const borders: WorldBorderRecord[] = [];
  const seenBorder = new Set<string>();
  for (const i of pack.cells.i) {
    const state = pack.cells.state[i] ?? 0;
    if ((pack.cells.h[i] ?? 0) < 20 || state <= 0) continue;
    const a = pack.cells.p[i];
    if (!a) continue;
    for (const j of pack.cells.i) {
      if (j <= i) continue;
      const other = pack.cells.state[j] ?? 0;
      if (other <= 0 || other === state || (pack.cells.h[j] ?? 0) < 20) continue;
      const b = pack.cells.p[j];
      if (!b) continue;
      const dx = a[0] - b[0];
      const dy = a[1] - b[1];
      if (dx * dx + dy * dy > 48 * 48) continue;
      const key = `${Math.min(state, other)}-${Math.max(state, other)}-${i}-${j}`;
      if (seenBorder.has(key)) continue;
      seenBorder.add(key);
      borders.push({
        id: `border-${state}-${other}-${i}-${j}`,
        points: [project(a[0], a[1], graphW, graphH), project(b[0], b[1], graphW, graphH)],
      });
      if (borders.length >= 80) break;
    }
    if (borders.length >= 80) break;
  }
  const roads: WorldRoadRecord[] = (pack.routes ?? [])
    .filter((route) => route.group !== 'searoutes' && route.points?.length > 1)
    .flatMap((route) => {
      const projected = simplify(
        route.points.map((pt) => project(pt[0], pt[1], graphW, graphH)),
        2
      );
      return clipRoadToLand(projected, coasts).map((points, idx) => ({
        id: idx === 0 ? `route-${route.i}` : `route-${route.i}-${idx}`,
        group: route.group,
        points,
      }));
    });
  const cells: WorldBiomeCell[] = [];
  for (const i of pack.cells.i) {
    const poly = pack.cells.p[i];
    if (!poly) continue;
    const height = pack.cells.h[i] ?? 0;
    cells.push({
      id: `cell-${i}`,
      biome: pack.cells.biome[i] ?? 0,
      height,
      land: height >= 20,
      points: [],
    });
  }
  const land = landCells(pack, graphW, graphH);
  const used = new Set<number>();
  const regionAnchors: Record<string, WorldPoint> = {};
  for (const region of atlas.regions) {
    const ax = PAD + ((region.x ?? 5) / 10) * (MAP - PAD * 2);
    const ay = PAD + ((region.y ?? 5) / 10) * (MAP - PAD * 2);
    regionAnchors[region.id] = land.length
      ? nearestLand(land, ax, ay, used, coasts, { w: 56, h: 48 })
      : { x: ax, y: ay };
  }
  const settlementAnchors: Record<string, WorldPoint> = {};
  const perRegion = new Map<string, number>();
  for (const settlement of atlas.settlements ?? []) {
    const n = perRegion.get(settlement.regionId) ?? 0;
    perRegion.set(settlement.regionId, n + 1);
    const anchor = regionAnchors[settlement.regionId] ?? { x: MAP / 2, y: MAP / 2 };
    const angle = n * 1.7;
    const guess = { x: anchor.x + Math.cos(angle) * 28, y: anchor.y + Math.sin(angle) * 28 };
    settlementAnchors[settlement.id] = land.length
      ? nearestLand(land, guess.x, guess.y, used, coasts, { w: 116, h: 84, ox: -58, oy: -50 })
      : guess;
  }
  return {
    source: 'azgaar',
    version: 1,
    seed,
    template,
    width: MAP,
    height: MAP,
    coasts,
    lakes,
    rivers: rivers.sort((a, b) => b.points.length - a.points.length).slice(0, 12),
    roads: roads.slice(0, 40),
    borders,
    cells,
    regionAnchors,
    settlementAnchors,
  };
}

async function runAzgaar(seed: string, template: string): Promise<{ pack: AzgaarPack; graphW: number; graphH: number }> {
  installShims();
  const previousRandom = Math.random;
  try {
    await import('@azgaar/model/globals');
    const { Options } = await import('@azgaar/model/options/options-model');
    const g = globalThis as Record<string, unknown> & {
      options?: ReturnType<typeof Options.getDefaultOptions>;
      pack: AzgaarPack;
      grid: unknown;
    };
    g.options = Options.getDefaultOptions();
    g.options.map.seed = seed;
    g.options.generation.template = template;
    const graphW = 1280;
    const graphH = 800;
    g.options.map.graph = { ...g.options.map.graph, width: graphW, height: graphH, points: 8000 };
    g.grid = undefined;
    g.pack = {} as AzgaarPack;
    const { GenerationPipeline } = await import('@azgaar/model/generation-pipeline');
    await GenerationPipeline.run({});
    return { pack: g.pack, graphW, graphH };
  } finally {
    Math.random = previousRandom;
  }
}

/** Generate Azgaar geography once. Concurrent callers share one queue because the model uses globals. */
export function generateWorldGeography(atlas: WorldAtlasState, worldSeed: string): Promise<WorldGeography> {
  const seed = `${worldSeed}|${atlas.outlineId}`;
  const template = templateForOutline(atlas.outlineId);
  const job = queue.then(async () => {
    const { pack, graphW, graphH } = await runAzgaar(seed, template);
    return extractGeography(pack, seed, template, graphW, graphH, atlas);
  });
  queue = job.then(
    () => undefined,
    () => undefined
  );
  return job;
}

/** Attach saved geography if the atlas does not already have it. Never regenerates an existing geography. */
export async function ensureWorldGeography(atlas: WorldAtlasState, worldSeed: string): Promise<WorldAtlasState> {
  if (atlas.geography?.coasts?.length) return atlas;
  const geography = await generateWorldGeography(atlas, worldSeed);
  return { ...atlas, geography };
}
