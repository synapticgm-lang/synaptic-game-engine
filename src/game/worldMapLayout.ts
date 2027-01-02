/**
 * Order WM-a: a deterministic world-map layout from the atlas (regions + their connections) and the map authority's
 * settlements. Pure: the same atlas gives the same layout on every load. Fog comes from the atlas (revealed) and the
 * place records (visited); the marker from the current place or the journey step. No second store of places.
 */
import type { GameState, PlaceRecord, TravelJourney, WorldAtlasState } from './types';
import { findSettlement, normalizeLocationName } from './worldMapAuthority';
import { hashSeed } from './seededRng';
import { dungeonRoomPlace, isPlaceVisited, resolvePlace } from './places';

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
/** Route between two settlements the player has actually visited. */
export interface MapVisitedRoute { from: string; to: string }
export interface WorldMapLayout {
  width: number;
  height: number;
  regions: MapRegionNode[];
  settlements: MapSettlementNode[];
  roads: MapRoad[];
  routes: MapVisitedRoute[];
  marker: { x: number; y: number } | null;
  /** Player-facing label for the pin (settlement, hub, or current place). */
  currentLabel: string;
}

/** Region centres: rings by hops from the starting region, order inside a ring by id, turned by the outline's seed. */
function regionPositions(atlas: WorldAtlasState, startId: string): Map<string, { x: number; y: number }> {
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

function placeNameKeys(p: PlaceRecord): string[] {
  return [p.name, p.id, ...(p.aliases ?? [])].map(normalizeLocationName).filter(Boolean);
}

function settlementNameKeys(s: { id: string; name: string; aliases?: string[] }): string[] {
  return [s.name, s.id, ...(s.aliases ?? [])].map(normalizeLocationName).filter(Boolean);
}

/** A settlement is visited only when a matching place record is actually visited. Known-of is not enough. */
export function settlementIsVisited(
  settlement: { id: string; name: string; aliases?: string[] },
  places: readonly PlaceRecord[]
): boolean {
  const keys = new Set(settlementNameKeys(settlement));
  return places.some((p) => isPlaceVisited(p) && placeNameKeys(p).some((k) => keys.has(k)));
}

/**
 * Where the world-map pin should sit: the current settlement or its parent hub,
 * never a room label or a known-of-only name that was never visited.
 */
export function mapPinLocationName(state: Pick<GameState, 'currentLocation' | 'places' | 'worldAtlas' | 'activeDungeon' | 'journey'>): string {
  const raw = (state.currentLocation ?? '').trim();
  if (state.journey && (state.journey.legsTotal ?? 0) > 0) return raw;
  const roomHead = dungeonRoomPlace(state, raw);
  const lookup = roomHead || raw;
  const place = resolvePlace(state.places, lookup);
  if (place?.parentHub?.trim()) return place.parentHub.trim();
  if (place && findSettlement(state.worldAtlas, place.name)) return place.name;
  if (findSettlement(state.worldAtlas, lookup)) return lookup;
  if (place?.name) return place.name;
  return lookup;
}

/** Display-only: keep the player's current region and pin settlement on the map without writing the save. */
export function displayAtlasForMap(state: GameState): WorldAtlasState | null | undefined {
  const atlas = state.worldAtlas;
  if (!atlas?.regions?.length) return atlas;
  const pin = mapPinLocationName(state);
  const settlement = findSettlement(atlas, pin);
  const reveal = new Set<string>();
  if (atlas.currentRegionId) reveal.add(atlas.currentRegionId);
  if (settlement?.regionId) reveal.add(settlement.regionId);
  const loc = normalizeLocationName(state.currentLocation ?? '');
  const namedRegion = atlas.regions.find((r) => r.id === loc || normalizeLocationName(r.name) === loc);
  if (namedRegion) reveal.add(namedRegion.id);
  if (![...reveal].some((id) => atlas.regions.some((r) => r.id === id && !r.revealed))) return atlas;
  return {
    ...atlas,
    regions: atlas.regions.map((r) => (reveal.has(r.id) ? { ...r, revealed: true } : r)),
  };
}

function visitedRoutesFor(settlements: MapSettlementNode[], atlas: WorldAtlasState): MapVisitedRoute[] {
  const visited = settlements.filter((s) => s.fog === 'visited');
  const connected = new Map<string, Set<string>>();
  for (const r of atlas.regions) {
    connected.set(r.id, new Set([r.id, ...r.connections]));
  }
  const routes: MapVisitedRoute[] = [];
  for (let i = 0; i < visited.length; i++) {
    for (let j = i + 1; j < visited.length; j++) {
      const a = visited[i]!;
      const b = visited[j]!;
      const linked = a.regionId === b.regionId || connected.get(a.regionId)?.has(b.regionId);
      if (!linked) continue;
      const [from, to] = [a.id, b.id].sort();
      routes.push({ from: from!, to: to! });
    }
  }
  return routes;
}

export function worldMapLayout(
  atlas: WorldAtlasState | null | undefined,
  places: readonly PlaceRecord[] = [],
  currentLocation = '',
  journey?: TravelJourney | null
): WorldMapLayout | null {
  if (!atlas?.regions?.length) return null;
  // Rooted at the outline's first region, not the player's: the layout must not move as the player travels.
  const pos = regionPositions(atlas, atlas.regions[0]!.id);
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
    settlements.push({
      id: s.id,
      name: s.name,
      regionId: s.regionId,
      kind: s.kind,
      biome: s.biome,
      x: Math.round(c.x + Math.cos(a) * SETTLE_R * (n > 1 ? 1 : 0)),
      y: Math.round(c.y + Math.sin(a) * SETTLE_R * (n > 1 ? 1 : 0)),
      fog: settlementIsVisited(s, places) ? 'visited' : 'seen',
    });
  }
  const at = (name: string) => {
    const found = findSettlement(atlas, name ?? '');
    return found ? settlements.find((x) => x.id === found.id) ?? null : null;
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
    const c = here ?? regions.find((r) => r.current && r.revealed) ?? regions.find((r) => r.current);
    if (c) marker = { x: c.x, y: c.y };
  }
  const currentLabel = (currentLocation ?? '').trim()
    || settlements.find((s) => marker && s.x === marker.x && s.y === marker.y)?.name
    || regions.find((r) => r.current)?.name
    || '';
  return {
    ...WORLD_MAP_SIZE,
    regions,
    settlements,
    roads,
    routes: visitedRoutesFor(settlements, atlas),
    marker,
    currentLabel,
  };
}

/**
 * Honest world-map view from live game state.
 * Never marks a known-of or undiscovered settlement as visited, and never drops the current pin.
 */
export function worldMapViewFor(state: GameState): WorldMapLayout | null {
  const atlas = displayAtlasForMap(state);
  const pin = mapPinLocationName(state);
  const journey = state.journey
    ? {
        ...state.journey,
        from: findSettlement(atlas, state.journey.from)?.name ?? state.journey.from,
        to: findSettlement(atlas, state.journey.to)?.name ?? state.journey.to,
      }
    : state.journey;
  return worldMapLayout(atlas, state.places ?? [], pin, journey);
}

/** The layout for a game state (atlas, place records, where the player is, the journey). */
export function worldMapLayoutFor(state: GameState): WorldMapLayout | null {
  return worldMapViewFor(state);
}
