/**
 * Order WM-a: a deterministic world-map layout from the atlas (regions + their connections) and the map authority's
 * settlements. Pure: the same atlas gives the same layout on every load. Fog comes from the atlas (revealed) and the
 * place records (visited); the marker from the current place or the journey step. No second store of places.
 */
import type { GameState, PlaceRecord, TravelJourney, WorldAtlasState } from './types';
import { normalizeLocationName } from './worldMapAuthority';
import { hashSeed } from './seededRng';
import type { WorldBorderRecord, WorldPoint, WorldRiverRecord, WorldRoadRecord } from './azgaarWorld';
import { pointInAnyRing, rectOnSameLand } from './fantasyCartography';
import { withTradeRoads } from './worldTradeRoads';

export const WORLD_MAP_SIZE = { width: 1000, height: 1000 } as const;
const RING = 210;
const SETTLE_R = 70;

export interface MapRegionNode { id: string; name: string; x: number; y: number; revealed: boolean; current: boolean }
export interface MapSettlementNode {
  id: string;
  name: string;
  regionId: string;
  kind: string;
  biome: string;
  x: number;
  y: number;
  /** visited: full; seen: greyed (its region is revealed, the player has not been there). */
  fog: 'visited' | 'seen';
}
export interface MapRoad { from: string; to: string; known: boolean }
export interface WorldMapLayout {
  width: number;
  height: number;
  regions: MapRegionNode[];
  settlements: MapSettlementNode[];
  roads: MapRoad[];
  marker: { x: number; y: number } | null;
  coasts?: WorldPoint[][];
  lakes?: WorldPoint[][];
  rivers?: WorldRiverRecord[];
  geoRoads?: WorldRoadRecord[];
  borders?: WorldBorderRecord[];
}

const GRID_PAD = 90;
function authoredPositions(atlas: WorldAtlasState): Map<string, { x: number; y: number }> | null {
  if (!atlas.regions.every((r) => typeof r.x === 'number' && typeof r.y === 'number')) return null;
  const out = new Map<string, { x: number; y: number }>();
  for (const r of atlas.regions) {
    const x = GRID_PAD + ((r.x ?? 5) / 10) * (WORLD_MAP_SIZE.width - GRID_PAD * 2);
    const y = GRID_PAD + ((r.y ?? 5) / 10) * (WORLD_MAP_SIZE.height - GRID_PAD * 2);
    out.set(r.id, { x: Math.round(x), y: Math.round(y) });
  }
  return out;
}

/** Region centres: authored 0–10 layout when present; otherwise rings by hops from the starting region. */
function regionPositions(atlas: WorldAtlasState, startId: string): Map<string, { x: number; y: number }> {
  const authored = authoredPositions(atlas);
  if (authored) return authored;
  const byId = new Map(atlas.regions.map((r) => [r.id, r]));
  const depth = new Map<string, number>();
  const queue = [byId.has(startId) ? startId : [...byId.keys()].sort()[0]!];
  depth.set(queue[0]!, 0);
  while (queue.length) {
    const id = queue.shift()!;
    for (const n of [...(byId.get(id)?.connections ?? [])].sort()) {
      if (byId.has(n) && !depth.has(n)) {
        depth.set(n, depth.get(id)! + 1);
        queue.push(n);
      }
    }
  }
  let far = Math.max(0, ...depth.values());
  for (const id of [...byId.keys()].sort()) if (!depth.has(id)) depth.set(id, ++far);
  const rings = new Map<number, string[]>();
  for (const [id, d] of depth) rings.set(d, [...(rings.get(d) ?? []), id]);
  const turn = (hashSeed(atlas.outlineId) % 360) * (Math.PI / 180);
  const maxD = Math.max(1, ...rings.keys());
  const ring = Math.min(RING, (WORLD_MAP_SIZE.width / 2 - SETTLE_R - 40) / maxD);
  const cx = WORLD_MAP_SIZE.width / 2;
  const cy = WORLD_MAP_SIZE.height / 2;
  const out = new Map<string, { x: number; y: number }>();
  for (const [d, ids] of rings) {
    ids.sort();
    ids.forEach((id, i) => {
      const a = turn + (2 * Math.PI * i) / ids.length + d * 0.5;
      out.set(id, { x: Math.round(cx + Math.cos(a) * ring * d), y: Math.round(cy + Math.sin(a) * ring * d) });
    });
  }
  return out;
}

const visitedKeys = (places: readonly PlaceRecord[]) =>
  new Set(places.filter((p) => p.lastVisitedTurn != null || p.arcStatus === 'visited' || p.arcStatus === 'cleared').map((p) => normalizeLocationName(p.name)));

function stampRectFits(
  coasts: WorldPoint[][],
  x: number,
  y: number,
  w: number,
  h: number,
  inset = 4
): boolean {
  return rectOnSameLand(x, y, w, h, coasts, inset);
}

function stampFitsCoasts(
  coasts: WorldPoint[][],
  cx: number,
  cy: number,
  w: number,
  h: number,
  inset = 4,
  ox = -w / 2,
  oy = -h / 2
): boolean {
  return stampRectFits(coasts, cx + ox, cy + oy, w, h, inset);
}

function snapPinToLand(
  coasts: WorldPoint[][],
  x: number,
  y: number,
  w: number,
  h: number,
  taken: Array<{ x: number; y: number }>,
  ox = -w / 2,
  oy = -h / 2,
  gap = 36
): { x: number; y: number } {
  if (!coasts.length) return { x, y };
  const clear = (px: number, py: number) =>
    stampFitsCoasts(coasts, px, py, w, h, 2, ox, oy) && taken.every((other) => Math.hypot(other.x - px, other.y - py) > gap);
  if (clear(x, y)) return { x, y };
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  for (let gy = 48; gy <= WORLD_MAP_SIZE.height - 48; gy += 8) {
    for (let gx = 48; gx <= WORLD_MAP_SIZE.width - 48; gx += 8) {
      if (!stampFitsCoasts(coasts, gx, gy, w, h, 2, ox, oy)) continue;
      if (taken.some((other) => Math.hypot(other.x - gx, other.y - gy) <= gap)) continue;
      const d = (gx - x) ** 2 + (gy - y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = { x: gx, y: gy };
      }
    }
  }
  if (best) return best;
  if (gap > 36) return snapPinToLand(coasts, x, y, w, h, taken, ox, oy, 36);
  return { x, y };
}

function clipRoadRuns(points: WorldPoint[], coasts: WorldPoint[][]): WorldPoint[][] {
  if (!coasts.length) return points.length >= 2 ? [points] : [];
  const runs: WorldPoint[][] = [];
  let run: WorldPoint[] = [];
  for (const p of points) {
    if (pointInAnyRing(p.x, p.y, coasts)) run.push(p);
    else if (run.length) {
      if (run.length >= 2) runs.push(run);
      run = [];
    }
  }
  if (run.length >= 2) runs.push(run);
  return runs;
}

export function worldMapLayout(
  atlas: WorldAtlasState | null | undefined,
  places: readonly PlaceRecord[] = [],
  currentLocation = '',
  journey?: TravelJourney | null
): WorldMapLayout | null {
  if (!atlas?.regions?.length) return null;
  // Rooted at the outline's first region, not the player's: the layout must not move as the player travels.
  const coasts = atlas.geography?.coasts ?? [];
  const taken: Array<{ x: number; y: number }> = [];
  const rawPos = atlas.geography?.regionAnchors
    ? new Map(Object.entries(atlas.geography.regionAnchors))
    : regionPositions(atlas, atlas.regions[0]!.id);
  const pos = new Map<string, { x: number; y: number }>();
  for (const region of atlas.regions) {
    const raw = rawPos.get(region.id) ?? { x: WORLD_MAP_SIZE.width / 2, y: WORLD_MAP_SIZE.height / 2 };
    const snapped = snapPinToLand(coasts, raw.x, raw.y, 56, 48, taken);
    taken.push(snapped);
    pos.set(region.id, snapped);
  }
  const revealed = new Set(atlas.regions.filter((r) => r.revealed).map((r) => r.id));
  const regions: MapRegionNode[] = atlas.regions.map((r) => ({
    id: r.id,
    name: r.name,
    ...pos.get(r.id)!,
    revealed: r.revealed,
    current: r.id === atlas.currentRegionId,
  }));
  const seen = new Set<string>();
  const roads: MapRoad[] = [];
  for (const r of atlas.regions) {
    for (const n of r.connections) {
      const key = [r.id, n].sort().join('|');
      if (seen.has(key) || !pos.has(n)) continue;
      seen.add(key);
      if (!revealed.has(r.id) && !revealed.has(n)) continue;
      roads.push({ from: r.id, to: n, known: revealed.has(r.id) && revealed.has(n) });
    }
  }
  const visited = visitedKeys(places);
  const settlements: MapSettlementNode[] = [];
  const perRegion = new Map<string, number>();
  const all = [...(atlas.settlements ?? [])].sort((a, b) => a.id.localeCompare(b.id));
  for (const s of all) perRegion.set(s.regionId, (perRegion.get(s.regionId) ?? 0) + 1);
  const index = new Map<string, number>();
  for (const s of all) {
    const i = index.get(s.regionId) ?? 0;
    index.set(s.regionId, i + 1);
    if (!revealed.has(s.regionId)) continue;
    const c = pos.get(s.regionId);
    if (!c) continue;
    const n = perRegion.get(s.regionId) ?? 1;
    const a = (2 * Math.PI * i) / n + (hashSeed(s.regionId) % 360) * (Math.PI / 180);
    const names = [s.name, ...(s.aliases ?? [])].map(normalizeLocationName);
    const pinned = atlas.geography?.settlementAnchors?.[s.id];
    const raw = {
      x: pinned?.x ?? c.x + Math.cos(a) * SETTLE_R * (n > 1 ? 1 : 0),
      y: pinned?.y ?? c.y + Math.sin(a) * SETTLE_R * (n > 1 ? 1 : 0),
    };
    const snapped = snapPinToLand(coasts, raw.x, raw.y, 116, 84, taken, -58, -50, 72);
    taken.push(snapped);
    settlements.push({
      id: s.id,
      name: s.name,
      regionId: s.regionId,
      kind: s.kind,
      biome: s.biome,
      x: Math.round(snapped.x),
      y: Math.round(snapped.y),
      fog: names.some((k) => visited.has(k)) ? 'visited' : 'seen',
    });
  }
  const at = (name: string) => {
    const k = normalizeLocationName(name ?? '');
    if (!k) return null;
    const s = (atlas.settlements ?? []).find((x) => [x.name, ...(x.aliases ?? [])].some((n) => normalizeLocationName(n) === k));
    return s ? settlements.find((x) => x.id === s.id) ?? null : null;
  };
  let marker: WorldMapLayout['marker'] = null;
  if (journey && journey.legsTotal > 0) {
    const a = at(journey.from);
    const b = at(journey.to);
    if (a && b) {
      const t = Math.min(1, Math.max(0, journey.legsDone / journey.legsTotal));
      marker = { x: Math.round(a.x + (b.x - a.x) * t), y: Math.round(a.y + (b.y - a.y) * t) };
    }
  }
  if (!marker) {
    const here = at(currentLocation);
    const c = here ?? regions.find((r) => r.current);
    if (c) marker = { x: c.x, y: c.y };
  }
  if (marker && coasts.length && !stampFitsCoasts(coasts, marker.x, marker.y, 28, 28, 4)) {
    const snapped = snapPinToLand(coasts, marker.x, marker.y, 28, 28, []);
    marker = { x: Math.round(snapped.x), y: Math.round(snapped.y) };
  }
  const storedRoads = atlas.geography?.coasts?.length
    ? withTradeRoads(
        atlas.geography.roads ?? [],
        (atlas.settlements ?? []).flatMap((s) => {
          const placed = settlements.find((node) => node.id === s.id);
          const anchor = atlas.geography?.settlementAnchors?.[s.id];
          const x = placed?.x ?? anchor?.x;
          const y = placed?.y ?? anchor?.y;
          return typeof x === 'number' && typeof y === 'number' ? [{ id: s.id, kind: s.kind, x, y }] : [];
        }),
        atlas.geography.coasts,
        atlas.geography.lakes ?? []
      )
    : (atlas.geography?.roads ?? []);
  const geoRoads = storedRoads.flatMap((road, ri) =>
    clipRoadRuns(road.points, coasts).map((points, idx) => ({
      ...road,
      id: idx === 0 ? road.id : `${road.id}-land-${ri}-${idx}`,
      points,
    }))
  );
  return {
    ...WORLD_MAP_SIZE,
    regions,
    settlements,
    roads,
    marker,
    coasts: atlas.geography?.coasts,
    lakes: atlas.geography?.lakes,
    rivers: atlas.geography?.rivers,
    geoRoads,
    borders: atlas.geography?.borders,
  };
}

/** The layout for a game state (atlas, place records, where the player is, the journey). */
export function worldMapLayoutFor(state: GameState): WorldMapLayout | null {
  return worldMapLayout(state.worldAtlas, state.places ?? [], state.currentLocation ?? '', state.journey);
}
