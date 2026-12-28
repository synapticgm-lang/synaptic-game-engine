/** Overland trade routes between settlements. Land-only, editable, and stable across reloads. */
import type { WorldPoint, WorldRoadRecord } from './azgaarWorld';
import { distToPolyline, pointInAnyRing } from './fantasyCartography';

export type SettlementTier = 'hamlet' | 'town' | 'city' | 'site';

export interface TradeSettlement {
  id: string;
  kind: string;
  x: number;
  y: number;
}

const GRID = 12;
const TRADE_GROUP = 'trade';

export function settlementTier(kind: string): SettlementTier {
  const key = kind.toLowerCase();
  if (/\b(city|capital|fort|keep|castle)\b/.test(key)) return 'city';
  if (/\b(town|port|harbor|harbour)\b/.test(key)) return 'town';
  if (/\b(village|hamlet)\b/.test(key)) return 'hamlet';
  return 'site';
}

export function settlementStamp(kind: string): { w: number; h: number } {
  switch (settlementTier(kind)) {
    case 'city':
      return { w: 52, h: 40 };
    case 'town':
      return { w: 40, h: 32 };
    case 'hamlet':
      return { w: 30, h: 24 };
    case 'site':
      return { w: 28, h: 26 };
    default: {
      const exhaustive: never = settlementTier(kind);
      return exhaustive;
    }
  }
}

function onPassableLand(x: number, y: number, coasts: WorldPoint[][], lakes: WorldPoint[][]): boolean {
  if (coasts.length && !pointInAnyRing(x, y, coasts)) return false;
  if (lakes.some((lake) => pointInAnyRing(x, y, [lake]))) return false;
  if (coasts.some((ring) => distToPolyline(x, y, ring) < 7)) return false;
  return true;
}

function nearestLandCell(
  x: number,
  y: number,
  coasts: WorldPoint[][],
  lakes: WorldPoint[][]
): { x: number; y: number } | null {
  if (onPassableLand(x, y, coasts, lakes)) return { x, y };
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  for (let gy = GRID; gy < 1000; gy += GRID) {
    for (let gx = GRID; gx < 1000; gx += GRID) {
      if (!onPassableLand(gx, gy, coasts, lakes)) continue;
      const d = (gx - x) ** 2 + (gy - y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = { x: gx, y: gy };
      }
    }
  }
  return best;
}

function keyOf(x: number, y: number): string {
  return `${Math.round(x / GRID)}:${Math.round(y / GRID)}`;
}

/** Shortest land path. Returns null when the settlements sit on separate shores. */
export function landRoute(
  from: WorldPoint,
  to: WorldPoint,
  coasts: WorldPoint[][],
  lakes: WorldPoint[][] = []
): WorldPoint[] | null {
  if (!coasts.length) return [from, to];
  const start = nearestLandCell(from.x, from.y, coasts, lakes);
  const goal = nearestLandCell(to.x, to.y, coasts, lakes);
  if (!start || !goal) return null;
  const open: Array<{ x: number; y: number; g: number; f: number }> = [];
  const came = new Map<string, string>();
  const bestG = new Map<string, number>();
  const nodes = new Map<string, WorldPoint>();
  const startKey = keyOf(start.x, start.y);
  const goalKey = keyOf(goal.x, goal.y);
  nodes.set(startKey, { x: start.x, y: start.y });
  open.push({ x: start.x, y: start.y, g: 0, f: Math.hypot(goal.x - start.x, goal.y - start.y) });
  bestG.set(startKey, 0);
  const dirs = [
    [GRID, 0],
    [-GRID, 0],
    [0, GRID],
    [0, -GRID],
    [GRID, GRID],
    [GRID, -GRID],
    [-GRID, GRID],
    [-GRID, -GRID],
  ];
  let guard = 0;
  while (open.length && guard < 8000) {
    guard += 1;
    open.sort((a, b) => a.f - b.f);
    const current = open.shift()!;
    const currentKey = keyOf(current.x, current.y);
    if (currentKey === goalKey || Math.hypot(current.x - goal.x, current.y - goal.y) <= GRID) {
      const path: WorldPoint[] = [{ x: to.x, y: to.y }];
      let walk: string | undefined = currentKey;
      nodes.set(currentKey, { x: current.x, y: current.y });
      while (walk) {
        const node = nodes.get(walk);
        if (node) path.push(node);
        walk = came.get(walk);
      }
      path.push({ x: from.x, y: from.y });
      path.reverse();
      return simplifyRoute(path, coasts, lakes);
    }
    for (const [dx, dy] of dirs) {
      const nx = current.x + dx!;
      const ny = current.y + dy!;
      if (nx < 8 || ny < 8 || nx > 992 || ny > 992) continue;
      if (!onPassableLand(nx, ny, coasts, lakes)) continue;
      const step = Math.hypot(dx!, dy!);
      const coastPenalty = coasts.some((ring) => distToPolyline(nx, ny, ring) < 16) ? 8 : 0;
      const g = current.g + step + coastPenalty;
      const nk = keyOf(nx, ny);
      if (g >= (bestG.get(nk) ?? Infinity)) continue;
      bestG.set(nk, g);
      came.set(nk, currentKey);
      nodes.set(nk, { x: nx, y: ny });
      open.push({ x: nx, y: ny, g, f: g + Math.hypot(goal.x - nx, goal.y - ny) });
    }
  }
  return null;
}

function simplifyRoute(points: WorldPoint[], coasts: WorldPoint[][], lakes: WorldPoint[][]): WorldPoint[] {
  if (points.length <= 2) return points;
  const kept: WorldPoint[] = [points[0]!];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = kept[kept.length - 1]!;
    const next = points[i + 1]!;
    const mid = points[i]!;
    const straight =
      onPassableLand((prev.x + next.x) / 2, (prev.y + next.y) / 2, coasts, lakes) &&
      onPassableLand(prev.x * 0.7 + next.x * 0.3, prev.y * 0.7 + next.y * 0.3, coasts, lakes);
    if (!straight) kept.push(mid);
  }
  kept.push(points[points.length - 1]!);
  return kept;
}

function tradeId(a: string, b: string): string {
  return `trade-${[a, b].sort().join('--')}`;
}

function connectedNetwork(settlements: TradeSettlement[], coasts: WorldPoint[][], lakes: WorldPoint[][]): WorldRoadRecord[] {
  const hubs = settlements.filter((s) => {
    const tier = settlementTier(s.kind);
    return tier === 'city' || tier === 'town' || tier === 'hamlet';
  });
  if (hubs.length < 2) return [];
  const roads: WorldRoadRecord[] = [];
  const linked = new Set<string>([hubs[0]!.id]);
  const remaining = new Set(hubs.slice(1).map((s) => s.id));
  while (remaining.size) {
    let best: { from: TradeSettlement; to: TradeSettlement; path: WorldPoint[]; dist: number } | null = null;
    for (const from of hubs.filter((s) => linked.has(s.id))) {
      for (const toId of remaining) {
        const to = hubs.find((s) => s.id === toId)!;
        const path = landRoute(from, to, coasts, lakes);
        if (!path) continue;
        const dist = pathLength(path);
        if (!best || dist < best.dist) best = { from, to, path, dist };
      }
    }
    if (!best) break;
    roads.push({ id: tradeId(best.from.id, best.to.id), group: TRADE_GROUP, points: best.path });
    linked.add(best.to.id);
    remaining.delete(best.to.id);
  }
  return roads;
}

function pathLength(points: WorldPoint[]): number {
  let n = 0;
  for (let i = 1; i < points.length; i++) n += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y);
  return n;
}

export function buildTradeRoads(
  settlements: TradeSettlement[],
  coasts: WorldPoint[][],
  lakes: WorldPoint[][] = []
): WorldRoadRecord[] {
  return connectedNetwork(settlements, coasts, lakes);
}

export function tradeRoadsOf(roads: readonly WorldRoadRecord[] | undefined): WorldRoadRecord[] {
  return (roads ?? []).filter((road) => road.group === TRADE_GROUP);
}

function hubsOf(settlements: TradeSettlement[]): TradeSettlement[] {
  return settlements.filter((s) => {
    const tier = settlementTier(s.kind);
    return tier === 'city' || tier === 'town' || tier === 'hamlet';
  });
}

function linkedIds(roads: readonly WorldRoadRecord[]): Set<string> {
  const ids = new Set<string>();
  for (const road of tradeRoadsOf(roads)) {
    const body = road.id.startsWith('trade-') ? road.id.slice(6) : road.id;
    const [a, b] = body.split('--');
    if (a) ids.add(a);
    if (b) ids.add(b);
  }
  return ids;
}

export function withTradeRoads(
  roads: readonly WorldRoadRecord[],
  settlements: TradeSettlement[],
  coasts: WorldPoint[][],
  lakes: WorldPoint[][] = []
): WorldRoadRecord[] {
  const existing = tradeRoadsOf(roads);
  if (!existing.length) return [...roads, ...buildTradeRoads(settlements, coasts, lakes)];
  const linked = linkedIds(roads);
  const hubs = hubsOf(settlements);
  const missing = hubs.filter((s) => !linked.has(s.id));
  if (!missing.length) return [...roads];
  const next = [...roads];
  const known = hubs.filter((s) => linked.has(s.id));
  for (const settlement of missing) {
    let best: { to: TradeSettlement; path: WorldPoint[]; dist: number } | null = null;
    for (const other of known) {
      const path = landRoute(settlement, other, coasts, lakes);
      if (!path) continue;
      const dist = pathLength(path);
      if (!best || dist < best.dist) best = { to: other, path, dist };
    }
    if (!best) continue;
    next.push({ id: tradeId(settlement.id, best.to.id), group: TRADE_GROUP, points: best.path });
    known.push(settlement);
  }
  return next;
}

export interface RiverCrossing {
  x: number;
  y: number;
}

function segmentsCross(a: WorldPoint, b: WorldPoint, c: WorldPoint, d: WorldPoint): WorldPoint | null {
  const den = (a.x - b.x) * (c.y - d.y) - (a.y - b.y) * (c.x - d.x);
  if (Math.abs(den) < 1e-6) return null;
  const t = ((a.x - c.x) * (c.y - d.y) - (a.y - c.y) * (c.x - d.x)) / den;
  const u = ((a.x - c.x) * (a.y - b.y) - (a.y - c.y) * (a.x - b.x)) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
}

export function riverCrossings(road: WorldPoint[], rivers: Array<{ points: WorldPoint[] }>): RiverCrossing[] {
  const hits: RiverCrossing[] = [];
  for (let i = 1; i < road.length; i++) {
    const a = road[i - 1]!;
    const b = road[i]!;
    for (const river of rivers) {
      for (let j = 1; j < river.points.length; j++) {
        const hit = segmentsCross(a, b, river.points[j - 1]!, river.points[j]!);
        if (hit && hits.every((other) => Math.hypot(other.x - hit.x, other.y - hit.y) > 10)) hits.push(hit);
      }
    }
  }
  return hits;
}

export function roadPointFogged(
  point: WorldPoint,
  regions: Array<{ x: number; y: number; revealed: boolean }>
): boolean {
  if (!regions.length) return false;
  let best = regions[0]!;
  let bestD = Infinity;
  for (const region of regions) {
    const d = Math.hypot(region.x - point.x, region.y - point.y);
    if (d < bestD) {
      bestD = d;
      best = region;
    }
  }
  return !best.revealed;
}
