/**
 * Premade interior blueprints: load, validate, flip/rotate/retheme, stair-align.
 * Geometry stays data; visual skins never live here.
 */
import type { InteriorRoomSpec } from './mapEngine';
import {
  INTERIOR_LAYOUT_FAMILIES,
  allInteriorLayouts,
  interiorLayoutFamily,
  type InteriorLayoutFamily,
} from '@/data/interiorLayouts';
import type { MapTransform } from '@/data/worldMapTweaks';
import { createHashRng } from './seededRng';

export type InteriorTransform = MapTransform;

export interface BlueprintRef {
  familyId: string;
  variant: number;
  transform: InteriorTransform;
  retheme?: Record<string, string>;
}

export interface GroundFootprint {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  /** Axis-aligned boxes of ground-floor rooms after transform, origin at minX/minY. */
  boxes: Array<{ x: number; y: number; w: number; h: number }>;
  /** Closed polygon of the union outline (rectilinear). */
  polygon: Array<[number, number]>;
}

const TRANSFORMS: InteriorTransform[] = ['none', 'flipX', 'flipY', 'rot90', 'rot180', 'rot270'];

function cloneRooms(rooms: InteriorRoomSpec[]): InteriorRoomSpec[] {
  return rooms.map((r) => ({
    ...r,
    links: [...r.links],
    edgeKinds: r.edgeKinds ? { ...r.edgeKinds } : undefined,
  }));
}

function bounds(rooms: InteriorRoomSpec[]): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of rooms) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.w);
    maxY = Math.max(maxY, r.y + r.h);
  }
  return { minX, minY, maxX, maxY };
}

function applyTransform(rooms: InteriorRoomSpec[], transform: InteriorTransform): InteriorRoomSpec[] {
  if (transform === 'none') return rooms;
  const b = bounds(rooms);
  return rooms.map((r) => {
    const x2 = r.x + r.w;
    const y2 = r.y + r.h;
    switch (transform) {
      case 'flipX':
        return { ...r, x: b.minX + (b.maxX - x2) };
      case 'flipY':
        return { ...r, y: b.minY + (b.maxY - y2) };
      case 'rot180':
        return { ...r, x: b.minX + (b.maxX - x2), y: b.minY + (b.maxY - y2) };
      case 'rot90': {
        const nx = b.minX + (b.maxY - y2);
        const ny = b.minY + (r.x - b.minX);
        return { ...r, x: nx, y: ny, w: r.h, h: r.w };
      }
      case 'rot270': {
        const nx = b.minX + (r.y - b.minY);
        const ny = b.minY + (b.maxX - x2);
        return { ...r, x: nx, y: ny, w: r.h, h: r.w };
      }
      default:
        return r;
    }
  });
}

function applyRetheme(rooms: InteriorRoomSpec[], retheme?: Record<string, string>): InteriorRoomSpec[] {
  if (!retheme) return rooms;
  return rooms.map((r) => {
    let label = r.label;
    for (const [from, to] of Object.entries(retheme)) {
      label = label.replace(new RegExp(from, 'ig'), to);
    }
    return { ...r, label };
  });
}

function overlapArea(a: InteriorRoomSpec, b: InteriorRoomSpec): { ox: number; oy: number } {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return { ox, oy };
}

function roomsOverlap(a: InteriorRoomSpec, b: InteriorRoomSpec, eps = 0.05): boolean {
  const { ox, oy } = overlapArea(a, b);
  return ox > eps && oy > eps;
}

function isStairRoom(r: InteriorRoomSpec): boolean {
  return /stair|ladder|hatch|lift/i.test(`${r.label} ${r.id}`);
}

function overlapRect(a: InteriorRoomSpec, b: InteriorRoomSpec): { x: number; y: number; w: number; h: number } | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x;
  const h = Math.min(a.y + a.h, b.y + b.h) - y;
  if (w <= 0.05 || h <= 0.05) return null;
  return { x, y, w, h };
}

/** Cut the overlapping slab out of `host` so a stair can occupy that column. */
function shrinkAwayFrom(host: InteriorRoomSpec, stair: InteriorRoomSpec): boolean {
  const hit = overlapRect(host, stair);
  if (!hit) return true;
  const left = hit.x - host.x;
  const right = host.x + host.w - (hit.x + hit.w);
  const top = hit.y - host.y;
  const bottom = host.y + host.h - (hit.y + hit.h);
  const keep = Math.max(left, right, top, bottom);
  if (keep < 0.35) return false;
  if (keep === left) host.w = left;
  else if (keep === right) {
    host.x = hit.x + hit.w;
    host.w = right;
  } else if (keep === top) host.h = top;
  else {
    host.y = hit.y + hit.h;
    host.h = bottom;
  }
  return host.w >= 0.35 && host.h >= 0.35;
}

function placeOverlapping(mover: InteriorRoomSpec, anchor: InteriorRoomSpec): { x: number; y: number } {
  const w = Math.min(mover.w, Math.max(0.4, anchor.w));
  const h = Math.min(mover.h, Math.max(0.4, anchor.h));
  mover.w = w;
  mover.h = h;
  return {
    x: anchor.x + Math.max(0, (anchor.w - w) / 2),
    y: anchor.y + Math.max(0, (anchor.h - h) / 2),
  };
}

/** Shift stair / hatch rooms so multi-storey vertical links share XY footprint. */
export function alignStairs(rooms: InteriorRoomSpec[]): InteriorRoomSpec[] {
  const out = cloneRooms(rooms);
  const byId = new Map(out.map((r) => [r.id, r]));
  const seen = new Set<string>();
  const stairPairs: Array<[InteriorRoomSpec, InteriorRoomSpec]> = [];
  for (const r of out) {
    for (const t of r.links) {
      const o = byId.get(t);
      if (!o || o.z === r.z) continue;
      const kind = r.edgeKinds?.[t] ?? o.edgeKinds?.[r.id];
      const stairish = kind === 'stairs' || isStairRoom(r) || isStairRoom(o);
      if (!stairish) continue;
      const key = r.id < o.id ? `${r.id}|${o.id}` : `${o.id}|${r.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      stairPairs.push([r, o]);
    }
  }
  for (const [a, b] of stairPairs) {
    const { ox, oy } = overlapArea(a, b);
    if (ox > 0.2 && oy > 0.2) continue;
    const mover = isStairRoom(a) && !isStairRoom(b) ? a : isStairRoom(b) && !isStairRoom(a) ? b : a.w * a.h <= b.w * b.h ? a : b;
    const anchor = mover === a ? b : a;
    const alreadyAligned = out.some((r) => {
      if (r.id === mover.id || r.z !== anchor.z) return false;
      if (!mover.links.includes(r.id)) return false;
      const hit = overlapArea(mover, r);
      return hit.ox > 0.2 && hit.oy > 0.2;
    });
    if (alreadyAligned) continue;
    const next = placeOverlapping(mover, anchor);
    mover.x = next.x;
    mover.y = next.y;
    const blockers = out.filter((r) => r.id !== mover.id && r.z === mover.z && roomsOverlap(mover, r));
    for (const host of blockers) {
      if (!shrinkAwayFrom(host, mover)) {
        // Last resort: park the stair on the anchor origin and shrink whatever still collides.
        mover.x = anchor.x;
        mover.y = anchor.y;
        shrinkAwayFrom(host, mover);
      }
    }
  }
  return out;
}

export function instantiateBlueprint(ref: BlueprintRef): InteriorRoomSpec[] {
  const family = interiorLayoutFamily(ref.familyId);
  if (!family) throw new Error(`unknown interior family ${ref.familyId}`);
  const raw = (family.variants[ref.variant] ?? family.variants[0]!) as InteriorRoomSpec[];
  const transformed = applyRetheme(applyTransform(cloneRooms(raw), ref.transform), ref.retheme);
  return normalizeScale(alignStairs(transformed)).map((r) => ({
    ...r,
    edgeKinds: r.edgeKinds
      ? (Object.fromEntries(
          Object.entries(r.edgeKinds).map(([k, v]) => [k, v === 'stairs' || v === 'secret' || v === 'damaged' ? v : 'door'])
        ) as InteriorRoomSpec['edgeKinds'])
      : undefined,
  }));
}

/** Keep authored proportions, but bring Gemini-scale plans into the engine's ~1–6 unit rooms. */
function normalizeScale(rooms: InteriorRoomSpec[]): InteriorRoomSpec[] {
  const b = bounds(rooms);
  const span = Math.max(b.maxX - b.minX, b.maxY - b.minY, 0.01);
  if (span <= 8) return rooms;
  const s = 6 / span;
  return rooms.map((r) => ({
    ...r,
    x: (r.x - b.minX) * s,
    y: (r.y - b.minY) * s,
    w: r.w * s,
    h: r.h * s,
  }));
}

export function groundFloorRooms(rooms: InteriorRoomSpec[]): InteriorRoomSpec[] {
  const zs = rooms.map((r) => r.z);
  const ground = zs.includes(0) ? 0 : Math.min(...zs);
  return rooms.filter((r) => r.z === ground && !r.isSecret);
}

export function footprintFromBlueprint(rooms: InteriorRoomSpec[]): GroundFootprint {
  const ground = groundFloorRooms(rooms);
  const b = bounds(ground);
  const boxes = ground.map((r) => ({ x: r.x - b.minX, y: r.y - b.minY, w: r.w, h: r.h }));
  const polygon: Array<[number, number]> = [
    [0, 0],
    [b.maxX - b.minX, 0],
    [b.maxX - b.minX, b.maxY - b.minY],
    [0, b.maxY - b.minY],
  ];
  return {
    minX: b.minX,
    minY: b.minY,
    maxX: b.maxX,
    maxY: b.maxY,
    width: b.maxX - b.minX,
    height: b.maxY - b.minY,
    boxes,
    polygon,
  };
}

export function pickBlueprint(opts: {
  seed: string;
  key: string;
  familyId?: string;
  tags?: string[];
}): BlueprintRef {
  const rng = createHashRng(opts.seed, opts.key, 'blueprint');
  const families = opts.familyId
    ? INTERIOR_LAYOUT_FAMILIES.filter((f) => f.id === opts.familyId)
    : INTERIOR_LAYOUT_FAMILIES;
  const family = families[Math.min(families.length - 1, Math.floor(rng() * families.length))] ?? INTERIOR_LAYOUT_FAMILIES[0]!;
  const variant = Math.min(family.variants.length - 1, Math.floor(rng() * family.variants.length));
  const transform = TRANSFORMS[Math.min(TRANSFORMS.length - 1, Math.floor(rng() * TRANSFORMS.length))]!;
  return { familyId: family.id, variant, transform };
}

export function familyForPlace(place: string): InteriorLayoutFamily | undefined {
  const n = (place ?? '').toLowerCase();
  const rules: Array<[RegExp, string]> = [
    [/\b(inn|tavern|alehouse|taproom)\b/, 'inn-tavern'],
    [/\b(cottage|hovel)\b/, 'peasant-cottage'],
    [/\b(farmhouse|farm)\b/, 'farmhouse'],
    [/\b(townhouse|row house)\b/, 'townhouse'],
    [/\b(shop|smithy|bakery|apothecary)\b/, 'shop-with-living-above'],
    [/\b(manor|mansion)\b/, 'manor'],
    [/\b(palace|court)\b/, 'palace-court'],
    [/\b(castle|keep|hall)\b/, 'castle-hall'],
    [/\b(tower|spire)\b/, 'tower-keep'],
    [/\b(wizard.?tower)\b/, 'wizard-tower'],
    [/\b(temple|chapel|church)\b/, 'temple'],
    [/\b(monastery|abbey)\b/, 'monastery'],
    [/\b(guildhall|guild)\b/, 'guildhall'],
    [/\b(warehouse)\b/, 'warehouse'],
    [/\b(prison|jail)\b/, 'prison'],
    [/\b(mine|delve)\b/, 'mine'],
    [/\b(sewer)\b/, 'sewer'],
    [/\b(crypt)\b/, 'necromancer-crypt'],
    [/\b(academy|school)\b/, 'academy-hall'],
    [/\b(hospital|infirmary)\b/, 'hospital'],
    [/\b(bunker)\b/, 'bunker'],
    [/\b(galleon|warship|large ship|frigate)\b/, 'large-ship'],
    [/\b(train|carriage)\b/, 'train'],
    [/\b(flat|apartment)\b/, 'modern-flat'],
    [/\b(suburban)\b/, 'suburban-house'],
    [/\b(office)\b/, 'office-floor'],
    [/\b(starship|spaceship)\b/, 'station-starship'],
  ];
  for (const [re, id] of rules) {
    if (re.test(n)) return interiorLayoutFamily(id);
  }
  return undefined;
}

export function listInteriorFamilies(): InteriorLayoutFamily[] {
  return INTERIOR_LAYOUT_FAMILIES;
}

export { allInteriorLayouts, interiorLayoutFamily };
