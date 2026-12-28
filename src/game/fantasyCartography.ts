/** Shared geometry for Fantasy cartography: smooth coasts, curved lanes, and label packing. */

export interface CartPoint {
  x: number;
  y: number;
}

export function hash01(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export function hashId(id: string): number {
  let n = 0;
  for (let i = 0; i < id.length; i++) n = (n * 33 + id.charCodeAt(i)) % 10000;
  return n;
}

function catmullPoint(p0: CartPoint, p1: CartPoint, p2: CartPoint, p3: CartPoint, t: number): CartPoint {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

/** Sample a Catmull-Rom spline. Closed rings wrap; open polylines clamp at the ends. */
export function catmullRom(points: CartPoint[], samplesPerSeg = 8, closed = false): CartPoint[] {
  if (points.length === 0) return [];
  if (points.length === 1) return [{ ...points[0]! }];
  const pts = closed ? points : [points[0]!, ...points, points[points.length - 1]!];
  const out: CartPoint[] = [];
  for (let i = closed ? 0 : 1; i < (closed ? pts.length : pts.length - 2); i++) {
    const p0 = pts[(i - 1 + pts.length) % pts.length]!;
    const p1 = pts[i % pts.length]!;
    const p2 = pts[(i + 1) % pts.length]!;
    const p3 = pts[(i + 2) % pts.length]!;
    for (let s = 0; s < samplesPerSeg; s++) out.push(catmullPoint(p0, p1, p2, p3, s / samplesPerSeg));
  }
  if (!closed) out.push({ ...points[points.length - 1]! });
  return out;
}

/** SVG path of cubic segments through a Catmull-Rom spline. */
export function catmullPath(points: CartPoint[], closed = false): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0]!.x.toFixed(1)} ${points[0]!.y.toFixed(1)}`;
  const ring = closed ? points : points;
  const n = ring.length;
  const at = (i: number) => {
    if (closed) return ring[(i + n) % n]!;
    if (i < 0) return ring[0]!;
    if (i >= n) return ring[n - 1]!;
    return ring[i]!;
  };
  let d = `M ${ring[0]!.x.toFixed(1)} ${ring[0]!.y.toFixed(1)}`;
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  if (closed) d += ' Z';
  return d;
}

export function polylinePath(points: Array<[number, number]>, closed = false): string {
  return catmullPath(
    points.map(([x, y]) => ({ x, y })),
    closed
  );
}

/**
 * Organic island coast around the live region/settlement nodes.
 * Control points are radially sampled, wobbled, then splined — never a 10-gon of straight edges.
 */
export function organicCoastPoints(
  nodes: Array<{ x: number; y: number }>,
  width: number,
  height: number,
  seed = 17
): CartPoint[] {
  if (!nodes.length) return [];
  const cx = nodes.reduce((s, p) => s + p.x, 0) / nodes.length;
  const cy = nodes.reduce((s, p) => s + p.y, 0) / nodes.length;
  const pad = 78;
  const steps = 56;
  const ring: CartPoint[] = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    let reach = 210;
    for (const p of nodes) {
      const dx = p.x - cx;
      const dy = p.y - cy;
      const d = Math.hypot(dx, dy) + 128;
      const pa = Math.atan2(dy, dx);
      const da = Math.abs(Math.atan2(Math.sin(a - pa), Math.cos(a - pa)));
      if (da < 1.05) reach = Math.max(reach, d * (1 - da * 0.28));
    }
    const wobble =
      34 * Math.sin(a * 3 + seed * 0.11) +
      22 * Math.cos(a * 5 + 0.7) +
      14 * Math.sin(a * 8 + seed * 0.03) +
      9 * Math.cos(a * 13 + 1.4) +
      8 * (hash01(seed + i * 3.1) - 0.5);
    const rx = Math.min(width / 2 - pad, reach + wobble);
    const ry = Math.min(height / 2 - pad, reach * 0.9 + wobble * 0.85);
    ring.push({
      x: Math.max(pad, Math.min(width - pad, cx + Math.cos(a) * rx)),
      y: Math.max(pad, Math.min(height - pad, cy + Math.sin(a) * ry)),
    });
  }
  return catmullRom(ring, 5, true);
}

export function organicCoastPath(nodes: Array<{ x: number; y: number }>, width: number, height: number, seed = 17): string {
  const ring = organicCoastPoints(nodes, width, height, seed);
  if (!ring.length) return '';
  return ring.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') + ' Z';
}

export function islandPath(cx: number, cy: number, rx: number, ry: number, seed = 3): string {
  const ring: CartPoint[] = [];
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const wobble = 1 + 0.12 * Math.sin(a * 3 + seed) + 0.08 * Math.cos(a * 5);
    ring.push({ x: cx + Math.cos(a) * rx * wobble, y: cy + Math.sin(a) * ry * wobble });
  }
  return catmullPath(ring, true);
}

export interface LabelBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function boxesOverlap(a: LabelBox, b: LabelBox, pad = 0): boolean {
  return !(a.x + a.w + pad < b.x || b.x + b.w + pad < a.x || a.y + a.h + pad < b.y || b.y + b.h + pad < a.y);
}

export function distToPolyline(x: number, y: number, points: CartPoint[]): number {
  if (!points.length) return Infinity;
  if (points.length === 1) return Math.hypot(x - points[0]!.x, y - points[0]!.y);
  let best = Infinity;
  const last = points.length - 1;
  const closed = points.length > 2 && Math.hypot(points[0]!.x - points[last]!.x, points[0]!.y - points[last]!.y) > 0.4;
  const segs = closed ? points.length : last;
  for (let i = 0; i < segs; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / len2));
    best = Math.min(best, Math.hypot(x - (a.x + dx * t), y - (a.y + dy * t)));
  }
  return best;
}

export function nearestOnRings(p: CartPoint, rings: CartPoint[][]): CartPoint | null {
  return nearestPointOnRings(p, rings);
}

function nearestPointOnSegment(p: CartPoint, a: CartPoint, b: CartPoint): CartPoint {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return { x: a.x + dx * t, y: a.y + dy * t };
}

export function nearestPointOnRings(p: CartPoint, rings: CartPoint[][]): CartPoint | null {
  let best: CartPoint | null = null;
  let bestD = Infinity;
  for (const ring of rings) {
    if (ring.length === 1) {
      const d = Math.hypot(p.x - ring[0]!.x, p.y - ring[0]!.y);
      if (d < bestD) {
        bestD = d;
        best = { ...ring[0]! };
      }
      continue;
    }
    for (let i = 0; i < ring.length; i++) {
      const hit = nearestPointOnSegment(p, ring[i]!, ring[(i + 1) % ring.length]!);
      const d = Math.hypot(p.x - hit.x, p.y - hit.y);
      if (d < bestD) {
        bestD = d;
        best = hit;
      }
    }
  }
  return best;
}

export function riverMouthReached(
  p: CartPoint,
  coasts: CartPoint[][],
  lakes: CartPoint[][],
  tol = 5
): boolean {
  if (coasts.some((ring) => distToPolyline(p.x, p.y, ring) <= tol)) return true;
  if (lakes.some((ring) => pointInAnyRing(p.x, p.y, [ring]) || distToPolyline(p.x, p.y, ring) <= tol)) return true;
  return false;
}

function lakeMouth(p: CartPoint, lakes: CartPoint[][], tol = 5): boolean {
  return lakes.some((ring) => pointInAnyRing(p.x, p.y, [ring]) || distToPolyline(p.x, p.y, ring) <= tol);
}

function leavesLandAhead(p: CartPoint, dx: number, dy: number, coasts: CartPoint[][], dist = 6): boolean {
  if (!coasts.length) return false;
  return !pointInAnyRing(p.x + dx * dist, p.y + dy * dist, coasts);
}

function mouthOnShore(p: CartPoint, coasts: CartPoint[][], lakes: CartPoint[][]): boolean {
  return riverMouthReached(p, coasts, lakes, 2.4) || lakeMouth(p, lakes, 2.4);
}

function walkTowardShore(
  points: CartPoint[],
  target: CartPoint,
  coasts: CartPoint[][],
  lakes: CartPoint[][],
  maxDist: number
): CartPoint[] | null {
  const end = points[points.length - 1]!;
  const gap = Math.hypot(target.x - end.x, target.y - end.y);
  if (gap <= 0.8) return points;
  if (gap > maxDist) return null;
  const course = points.map((p) => ({ ...p }));
  const steps = Math.max(1, Math.ceil(gap / 3));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const next = { x: end.x + (target.x - end.x) * t, y: end.y + (target.y - end.y) * t };
    const onLand = !coasts.length || pointInAnyRing(next.x, next.y, coasts) || mouthOnShore(next, coasts, lakes);
    if (!onLand && i < steps) return null;
    course.push(next);
  }
  const shore = nearestPointOnRings(course[course.length - 1]!, [...coasts, ...lakes]);
  if (shore) course[course.length - 1] = shore;
  return course;
}

/** Carry a river mouth to the coast or a lake along land, without jumping a bay or inventing a long new course. */
export function extendRiverToWater(points: CartPoint[], coasts: CartPoint[][], lakes: CartPoint[][]): CartPoint[] {
  if (points.length < 2) return points;
  const shores = [...coasts, ...lakes];
  const end = points[points.length - 1]!;
  const shore = nearestPointOnRings(end, shores);
  if (!shore) return points;
  const gap = Math.hypot(shore.x - end.x, shore.y - end.y);
  if (gap <= 0.8 && mouthOnShore(end, coasts, lakes)) return points;
  if (gap <= 0.8) {
    const inland = points[points.length - 2]!;
    const dx = end.x - inland.x;
    const dy = end.y - inland.y;
    const len = Math.hypot(dx, dy) || 1;
    const nudged = { x: end.x + (dx / len) * 3.4, y: end.y + (dy / len) * 3.4 };
    const hit = nearestPointOnRings(nudged, shores) ?? shore;
    return [...points.slice(0, -1), hit];
  }
  const alongLand = walkTowardShore(points, shore, coasts, lakes, 72);
  if (alongLand) return alongLand;
  const prev = points[points.length - 2]!;
  let dx = end.x - prev.x;
  let dy = end.y - prev.y;
  const len = Math.hypot(dx, dy) || 1;
  dx /= len;
  dy /= len;
  const course = points.map((p) => ({ ...p }));
  let cursor = { ...end };
  for (let step = 0; step < 24; step++) {
    cursor = { x: cursor.x + dx * 3, y: cursor.y + dy * 3 };
    const leftLand = coasts.length > 0 && !pointInAnyRing(cursor.x, cursor.y, coasts);
    if (mouthOnShore(cursor, coasts, lakes) || lakeMouth(cursor, lakes, 4) || leftLand || leavesLandAhead(cursor, dx, dy, coasts, 3)) {
      const hit = nearestPointOnRings(cursor, shores);
      if (hit && Math.hypot(hit.x - cursor.x, hit.y - cursor.y) <= 18) return [...course, hit];
      course.push(cursor);
      return course;
    }
    if (!coasts.length || pointInAnyRing(cursor.x, cursor.y, coasts)) course.push(cursor);
    else break;
  }
  if (gap <= 36) return [...points.slice(0, -1), shore];
  return points;
}

function labelFits(c: { x: number; y: number }, size: { w: number; h: number }, occupied: LabelBox[]): boolean {
  const box = { x: c.x - size.w / 2, y: c.y - size.h / 2, w: size.w, h: size.h };
  return !occupied.some((o) => boxesOverlap(box, o, 2.4));
}

/** Pick a label origin that misses occupied boxes, spiraling out if the first seats collide. */
export function pickClearLabel(
  candidates: Array<{ x: number; y: number }>,
  size: { w: number; h: number },
  occupied: LabelBox[],
  accept?: (c: { x: number; y: number }) => boolean,
  maxRadius = 120
): { x: number; y: number } {
  const allowed = (c: { x: number; y: number }) => !accept || accept(c);
  for (const c of candidates) {
    if (allowed(c) && labelFits(c, size, occupied)) return c;
  }
  const origin = candidates.find(allowed) ?? candidates[0] ?? { x: 0, y: 0 };
  for (let radius = 14; radius <= maxRadius; radius += 10) {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const c = { x: origin.x + Math.cos(a) * radius, y: origin.y + Math.sin(a) * radius * 0.82 };
      if (allowed(c) && labelFits(c, size, occupied)) return c;
    }
  }
  let best = origin;
  let bestHits = Infinity;
  for (const c of candidates) {
    if (!allowed(c)) continue;
    const box = { x: c.x - size.w / 2, y: c.y - size.h / 2, w: size.w, h: size.h };
    const hits = occupied.filter((o) => boxesOverlap(box, o, 2.4)).length;
    if (hits < bestHits) {
      bestHits = hits;
      best = c;
    }
  }
  return best;
}

/** Nudge already chosen labels apart when two plaques still collide. */
export function separateLabels(
  labels: Array<{ x: number; y: number; w: number; h: number }>,
  bounds?: { width: number; height: number }
): Array<{ x: number; y: number }> {
  const placed = labels.map((l) => ({ ...l }));
  for (let pass = 0; pass < 8; pass++) {
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i]!;
        const b = placed[j]!;
        if (!boxesOverlap(a, b, 3)) continue;
        const dx = b.x + b.w / 2 - (a.x + a.w / 2);
        const dy = b.y + b.h / 2 - (a.y + a.h / 2);
        const pushX = (a.w + b.w) / 2 + 6 - Math.abs(dx);
        const pushY = (a.h + b.h) / 2 + 6 - Math.abs(dy);
        if (pushX < pushY) {
          const dir = dx === 0 ? 1 : Math.sign(dx);
          b.x += dir * pushX;
        } else {
          const dir = dy === 0 ? 1 : Math.sign(dy);
          b.y += dir * pushY;
        }
        if (bounds) {
          b.x = Math.max(8, Math.min(bounds.width - b.w - 8, b.x));
          b.y = Math.max(8, Math.min(bounds.height - b.h - 8, b.y));
        }
      }
    }
  }
  return placed.map((l) => ({ x: l.x + l.w / 2, y: l.y + l.h / 2 }));
}

/** Walk from an inland point to the nearest coast, then a short way into the sea. */
export function coastMouth(
  from: CartPoint,
  ring: CartPoint[],
  overshoot = 28
): CartPoint {
  if (!ring.length) return from;
  let best = ring[0]!;
  let bestD = Infinity;
  for (const p of ring) {
    const d = Math.hypot(p.x - from.x, p.y - from.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  const dx = best.x - from.x;
  const dy = best.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: best.x + (dx / len) * overshoot, y: best.y + (dy / len) * overshoot };
}

export function pointInRing(x: number, y: number, ring: CartPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    const hit = a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y + 1e-6) + a.x;
    if (hit) inside = !inside;
  }
  return inside;
}

export function pointInAnyRing(x: number, y: number, rings: CartPoint[][]): boolean {
  return rings.some((ring) => ring.length > 2 && pointInRing(x, y, ring));
}

export function ringIndexAt(x: number, y: number, rings: CartPoint[][]): number {
  return rings.findIndex((ring) => ring.length > 2 && pointInRing(x, y, ring));
}

/** True when every sample of the rect sits on the same land ring. */
export function rectOnSameLand(
  x: number,
  y: number,
  w: number,
  h: number,
  rings: CartPoint[][],
  inset = 2
): boolean {
  if (!rings.length) return true;
  let ring = -1;
  for (let gy = 0; gy <= 6; gy++) {
    for (let gx = 0; gx <= 6; gx++) {
      const px = x + inset + ((w - inset * 2) * gx) / 6;
      const py = y + inset + ((h - inset * 2) * gy) / 6;
      const at = ringIndexAt(px, py, rings);
      if (at < 0) return false;
      if (ring < 0) ring = at;
      else if (at !== ring) return false;
    }
  }
  return ring >= 0;
}

export function coastPathFromRings(rings: CartPoint[][]): string {
  return rings
    .filter((ring) => ring.length > 2)
    .map((ring) => `${ring.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(' ')} Z`)
    .join(' ');
}

export function smoothCoastPath(nodes: Array<{ x: number; y: number }>, width: number, height: number, seed = 17): string {
  return catmullPath(organicCoastPoints(nodes, width, height, seed), true);
}
