/**
 * Architectural prop placement for Fantasy interiors.
 * Hearths sit on solid walls, counters tuck into corners, stairs hug a wall,
 * and room function decides which props belong — never a floating grid.
 */
import type { InteriorRoomSpec } from '@/data/interiorLayouts';
import { sharedWall } from '@/game/floorPlan';
import type { FantasyMapAssetId } from '@/data/fantasyMapAssets';

export type WallSide = 'top' | 'right' | 'bottom' | 'left';

export interface RoomDoor {
  side: WallSide;
  /** 0–1 along the wall, from the room's origin corner. */
  t: number;
}

export interface LaidProp {
  id: FantasyMapAssetId;
  x: number;
  y: number;
  w: number;
  h: number;
  rotate: number;
}

export interface RoomBox {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  links: string[];
}

function rankProp(id: FantasyMapAssetId): number {
  if (id === 'prop-bar' || id === 'prop-shop' || id === 'prop-stairs' || id === 'prop-forge') return 0;
  if (id === 'prop-hearth' || id === 'prop-bed') return 1;
  if (id === 'prop-barrels') return 2;
  return 3;
}

type RoomRole =
  | 'vestibule'
  | 'trapdoor'
  | 'stairs'
  | 'hearth'
  | 'taproom'
  | 'kitchen'
  | 'shop'
  | 'store'
  | 'bedroom'
  | 'forge'
  | 'hall';

const SIDES: WallSide[] = ['top', 'right', 'bottom', 'left'];

export function classifyRoomRole(label: string): RoomRole {
  const text = label.toLowerCase();
  if (/\b(door|entry|foyer|vestibule|porch|gate)\b/.test(text) && !/trap/.test(text)) return 'vestibule';
  if (/trapdoor|trap door|hatch/.test(text)) return 'trapdoor';
  if (/stair|ladder|lift/.test(text)) return 'stairs';
  if (/forge|smith/.test(text)) return 'forge';
  if (/bed|guest|chamber|quarters|bunk|private/.test(text)) return 'bedroom';
  if (/kitchen/.test(text)) return 'kitchen';
  if (/bar|tap|common|tavern|inn/.test(text)) return 'taproom';
  if (/shop|counter/.test(text)) return 'shop';
  if (/store|storage|warehouse|cellar/.test(text)) return 'store';
  if (/hearth/.test(text)) return 'hearth';
  return 'hall';
}

export function dungeonPropsForRoom(label: string): FantasyMapAssetId[] {
  const text = label.toLowerCase();
  if (/\b(store|storage|cellar|crypt|vault|armory|cache)\b/.test(text)) return ['prop-barrels'];
  return [];
}

export function fantasyPropsForRoom(label: string): FantasyMapAssetId[] {
  switch (classifyRoomRole(label)) {
    case 'vestibule':
      return [];
    case 'trapdoor':
      return ['prop-barrels'];
    case 'stairs':
      return ['prop-stairs'];
    case 'hearth':
      return ['prop-hearth'];
    case 'taproom':
      return ['prop-bar', 'prop-table'];
    case 'kitchen':
      return ['prop-table'];
    case 'shop':
      return ['prop-shop', 'prop-barrels'];
    case 'store':
      return ['prop-barrels'];
    case 'bedroom':
      return ['prop-bed'];
    case 'forge':
      return ['prop-forge', 'prop-barrels'];
    case 'hall':
      return ['prop-table'];
    default: {
      const _never: never = classifyRoomRole(label);
      return _never;
    }
  }
}

function wallLength(room: RoomBox, side: WallSide): number {
  return side === 'top' || side === 'bottom' ? room.w : room.h;
}

function doorsOnSide(doors: RoomDoor[], side: WallSide): RoomDoor[] {
  return doors.filter((d) => d.side === side);
}

function wallIsClear(doors: RoomDoor[], side: WallSide, t0: number, t1: number): boolean {
  return doorsOnSide(doors, side).every((d) => d.t < t0 - 0.08 || d.t > t1 + 0.08);
}

function pickSolidWall(room: RoomBox, doors: RoomDoor[], exterior: Record<WallSide, boolean>, preferExterior: boolean): WallSide {
  const ranked = [...SIDES].sort((a, b) => {
    const score = (side: WallSide) => {
      const clear = wallIsClear(doors, side, 0.2, 0.8) ? 4 : 0;
      const ext = exterior[side] ? (preferExterior ? 3 : 1) : 0;
      const len = wallLength(room, side) / Math.max(room.w, room.h);
      return clear + ext + len;
    };
    return score(b) - score(a);
  });
  return ranked[0] ?? 'left';
}

function pickCorner(doors: RoomDoor[], exterior: Record<WallSide, boolean>): { a: WallSide; b: WallSide } {
  const corners: Array<{ a: WallSide; b: WallSide }> = [
    { a: 'top', b: 'left' },
    { a: 'top', b: rightSafe() },
    { a: 'bottom', b: 'left' },
    { a: 'bottom', b: 'right' },
  ];
  const ranked = corners.sort((p, q) => cornerScore(q, doors, exterior) - cornerScore(p, doors, exterior));
  return ranked[0] ?? { a: 'top', b: 'left' };
}

function rightSafe(): WallSide {
  return 'right';
}

function cornerScore(corner: { a: WallSide; b: WallSide }, doors: RoomDoor[], exterior: Record<WallSide, boolean>): number {
  const clear = (wallIsClear(doors, corner.a, 0, 0.45) ? 2 : 0) + (wallIsClear(doors, corner.b, 0, 0.45) ? 2 : 0);
  const ext = (exterior[corner.a] ? 1 : 0) + (exterior[corner.b] ? 1 : 0);
  return clear + ext;
}

function inset(room: { x: number; y: number; w: number; h: number }, pad: number) {
  return { x: room.x + pad, y: room.y + pad, w: Math.max(8, room.w - pad * 2), h: Math.max(8, room.h - pad * 2) };
}

function againstWall(
  room: { x: number; y: number; w: number; h: number },
  side: WallSide,
  pw: number,
  ph: number,
  along = 0.5,
  pad = 6
): { x: number; y: number } {
  const inner = inset(room, pad);
  switch (side) {
    case 'top':
      return { x: inner.x + (inner.w - pw) * along, y: inner.y };
    case 'bottom':
      return { x: inner.x + (inner.w - pw) * along, y: inner.y + inner.h - ph };
    case 'left':
      return { x: inner.x, y: inner.y + (inner.h - ph) * along };
    case 'right':
      return { x: inner.x + inner.w - pw, y: inner.y + (inner.h - ph) * along };
    default: {
      const _never: never = side;
      return _never;
    }
  }
}

/** Native hearth art is a horizontal fireplace facing down into the room. */
function hearthRotation(side: WallSide): number {
  switch (side) {
    case 'top':
      return 0;
    case 'right':
      return 90;
    case 'bottom':
      return 180;
    case 'left':
      return 270;
    default: {
      const _never: never = side;
      return _never;
    }
  }
}

/** Swap the draw box for 90°/270° stamps so the visual footprint stays flush to the wall. */
export function orientedStampBox(
  x: number,
  y: number,
  w: number,
  h: number,
  rotate: number
): { x: number; y: number; w: number; h: number } {
  const turn = ((rotate % 360) + 360) % 360;
  if (turn !== 90 && turn !== 270) return { x, y, w, h };
  const cx = x + w / 2;
  const cy = y + h / 2;
  return { x: cx - h / 2, y: cy - w / 2, w: h, h: w };
}

/** Native bar art opens toward the bottom-right; add 180 so the pocket faces the corner walls. */
function counterRotation(corner: { a: WallSide; b: WallSide }): number {
  if (corner.a === 'top' && corner.b === 'left') return 180;
  if (corner.a === 'top' && corner.b === 'right') return 270;
  if (corner.a === 'bottom' && corner.b === 'right') return 0;
  return 90;
}

function inCorner(
  room: { x: number; y: number; w: number; h: number },
  corner: { a: WallSide; b: WallSide },
  pw: number,
  ph: number,
  pad = 6
): { x: number; y: number } {
  const inner = inset(room, pad);
  const left = corner.b === 'left' || corner.a === 'left';
  const top = corner.a === 'top' || corner.b === 'top';
  return {
    x: left ? inner.x : inner.x + inner.w - pw,
    y: top ? inner.y : inner.y + inner.h - ph,
  };
}

/** True when a door swing hits the solid counter, not the open barkeep pocket. */
function barHitsDoor(
  room: { x: number; y: number; w: number; h: number },
  doors: RoomDoor[],
  x: number,
  y: number,
  w: number,
  h: number,
  corner: { a: WallSide; b: WallSide }
): boolean {
  const left = corner.b === 'left' || corner.a === 'left';
  const top = corner.a === 'top' || corner.b === 'top';
  const counter = {
    x: left ? x + w * 0.42 : x,
    y: top ? y + h * 0.42 : y,
    w: w * 0.58,
    h: h * 0.58,
  };
  return overlapsDoor(room, doors, counter.x, counter.y, counter.w, counter.h);
}

function overlapsDoor(
  room: { x: number; y: number; w: number; h: number },
  doors: RoomDoor[],
  x: number,
  y: number,
  w: number,
  h: number
): boolean {
  for (const door of doors) {
    const cx = room.x + (door.side === 'left' ? 0 : door.side === 'right' ? room.w : door.t * room.w);
    const cy = room.y + (door.side === 'top' ? 0 : door.side === 'bottom' ? room.h : door.t * room.h);
    const dx = Math.max(x, Math.min(cx, x + w));
    const dy = Math.max(y, Math.min(cy, y + h));
    if (Math.hypot(cx - dx, cy - dy) < 12) return true;
  }
  return false;
}

/** Place room props in pixel space using wall, door, and function rules. */
export function layoutRoomProps(
  room: { x: number; y: number; w: number; h: number; label: string },
  doors: RoomDoor[],
  exterior: Record<WallSide, boolean>,
  propIds?: FantasyMapAssetId[]
): LaidProp[] {
  const role = classifyRoomRole(room.label);
  const ids = [...(propIds ?? fantasyPropsForRoom(room.label))].sort((a, b) => rankProp(a) - rankProp(b));
  if (!ids.length || room.w < 28 || room.h < 28) return [];
  const span = Math.min(room.w, room.h);
  const laid: LaidProp[] = [];

  const push = (id: FantasyMapAssetId, x: number, y: number, w: number, h: number, rotate = 0) => {
    laid.push({ id, x, y, w, h, rotate });
  };
  const hitsLaid = (x: number, y: number, w: number, h: number) =>
    laid.some((p) => !(x + w < p.x + 4 || p.x + p.w < x + 4 || y + h < p.y + 4 || p.y + p.h < y + 4));

  for (const id of ids) {
    if (id === 'prop-hearth') {
      const ranked = [...SIDES].sort((a, b) => {
        const score = (side: WallSide) =>
          (side === 'bottom' ? 20 : side === 'top' ? 8 : 0) +
          (wallIsClear(doors, side, 0.2, 0.8) ? 2 : 0) +
          (exterior[side] ? 1 : 0) +
          wallLength(room, side) / Math.max(room.w, room.h);
        return score(b) - score(a);
      });
      let placed = false;
      for (const side of ranked) {
        const alongWall = side === 'left' || side === 'right';
        const pw = alongWall ? Math.min(span * 0.28, room.w * 0.26) : Math.min(span * 0.62, room.w * 0.55);
        const ph = alongWall ? Math.min(span * 0.62, room.h * 0.55) : Math.min(span * 0.2, room.h * 0.18);
        for (const along of [0.5, 0.62, 0.38, 0.74, 0.26, 0.82, 0.18]) {
          if (!wallIsClear(doors, side, along - 0.16, along + 0.16)) continue;
          const pos = againstWall(room, side, pw, ph, along, -2.4);
          if (hitsLaid(pos.x, pos.y, pw, ph) || overlapsDoor(room, doors, pos.x, pos.y, pw, ph)) continue;
          push(id, pos.x, pos.y, pw, ph, hearthRotation(side));
          placed = true;
          break;
        }
        if (placed) break;
      }
      continue;
    }
    if (id === 'prop-bar' || id === 'prop-shop') {
      const corners: Array<{ a: WallSide; b: WallSide }> = [
        { a: 'top', b: 'left' },
        { a: 'top', b: 'right' },
        { a: 'bottom', b: 'left' },
        { a: 'bottom', b: 'right' },
      ];
      if (id !== 'prop-bar') {
        corners.sort((p, q) => cornerScore(q, doors, exterior) - cornerScore(p, doors, exterior));
      }
      const pw = Math.min(span * 0.46, room.w * 0.42);
      const ph = Math.min(span * 0.46, room.h * 0.42);
      let seated = false;
      for (const corner of corners) {
        const base = inCorner(room, corner, pw, ph, id === 'prop-bar' ? -8 : 6);
        const left = corner.b === 'left';
        const top = corner.a === 'top';
        const slides =
          id === 'prop-bar'
            ? [
                base,
                { x: base.x + (left ? 10 : -10), y: base.y },
                { x: base.x, y: base.y + (top ? 10 : -10) },
              ]
            : [
                base,
                { x: base.x + (left ? 18 : -18), y: base.y },
                { x: base.x, y: base.y + (top ? 18 : -18) },
              ];
        for (const pos of slides) {
          const blocked =
            id === 'prop-bar'
              ? barHitsDoor(room, doors, pos.x, pos.y, pw, ph, corner)
              : overlapsDoor(room, doors, pos.x, pos.y, pw, ph);
          if (hitsLaid(pos.x, pos.y, pw, ph) || blocked) continue;
          push(id, pos.x, pos.y, pw, ph, id === 'prop-bar' ? counterRotation(corner) : 0);
          seated = true;
          break;
        }
        if (seated) break;
      }
      continue;
    }
    if (id === 'prop-stairs') {
      const corner = pickCorner(doors, exterior);
      const pw = Math.min(span * 0.62, room.w - 14);
      const ph = Math.min(span * 0.62, room.h - 14);
      const pos = inCorner(room, corner, pw, ph);
      push(id, pos.x, pos.y, pw, ph, 0);
      continue;
    }
    if (id === 'prop-bed') {
      const side = pickSolidWall(room, doors, exterior, false);
      const pw = Math.min(span * 0.42, room.w * 0.4);
      const ph = Math.min(span * 0.7, room.h * 0.62);
      const pos = againstWall(room, side, pw, ph, 0.5);
      push(id, pos.x, pos.y, pw, ph, side === 'left' || side === 'right' ? 0 : 90);
      continue;
    }
    if (id === 'prop-forge') {
      const side = pickSolidWall(room, doors, exterior, true);
      const pw = Math.min(span * 0.4, room.w * 0.36);
      const ph = Math.min(span * 0.4, room.h * 0.36);
      const pos = againstWall(room, side, pw, ph, 0.5);
      push(id, pos.x, pos.y, pw, ph, 0);
      continue;
    }
    if (id === 'prop-barrels') {
      const corner = pickCorner(doors, exterior);
      const pw = Math.min(span * 0.46, room.w * 0.42);
      const ph = Math.min(span * 0.46, room.h * 0.42);
      const pos = inCorner(room, corner, pw, ph);
      if (role === 'vestibule') continue;
      push(id, pos.x, pos.y, pw, ph, 0);
      continue;
    }
    if (id === 'prop-table') {
      const pw = Math.min(span * 0.42, room.w * 0.38);
      const ph = pw;
      const spots =
        role === 'taproom' && room.w > 90
          ? [
              { x: room.x + room.w * 0.38, y: room.y + room.h * 0.4, w: pw, h: ph },
              { x: room.x + room.w * 0.6, y: room.y + room.h * 0.58, w: pw * 0.86, h: ph * 0.86 },
              { x: room.x + room.w * 0.42, y: room.y + room.h * 0.62, w: pw * 0.8, h: ph * 0.8 },
            ]
          : [{ x: room.x + (room.w - pw) / 2, y: room.y + (room.h - ph) / 2 + Math.min(10, room.h * 0.06), w: pw, h: ph }];
      for (const spot of spots) {
        const candidates = [
          spot,
          { x: room.x + room.w * 0.62, y: room.y + room.h * 0.36, w: spot.w, h: spot.h },
          { x: room.x + room.w * 0.28, y: room.y + room.h * 0.58, w: spot.w * 0.86, h: spot.h * 0.86 },
          { x: room.x + room.w * 0.55, y: room.y + room.h * 0.22, w: spot.w * 0.8, h: spot.h * 0.8 },
          { x: room.x + room.w * 0.18, y: room.y + room.h * 0.22, w: Math.min(spot.w, room.w * 0.36), h: Math.min(spot.h, room.h * 0.36) },
          { x: room.x + room.w * 0.52, y: room.y + room.h * 0.52, w: Math.min(spot.w, room.w * 0.34), h: Math.min(spot.h, room.h * 0.34) },
          { x: room.x + room.w * 0.22, y: room.y + room.h * 0.5, w: Math.min(spot.w, room.w * 0.32), h: Math.min(spot.h, room.h * 0.32) },
          { x: room.x + room.w * 0.34, y: room.y + room.h * 0.34, w: Math.min(spot.w, room.w * 0.3), h: Math.min(spot.h, room.h * 0.3) },
          { x: room.x + 8, y: room.y + room.h * 0.42, w: Math.min(spot.w, room.w * 0.28), h: Math.min(spot.h, room.h * 0.28) },
        ];
        const fits = (c: { x: number; y: number; w: number; h: number }) =>
          c.x >= room.x + 6 &&
          c.y >= room.y + 6 &&
          c.x + c.w <= room.x + room.w - 6 &&
          c.y + c.h <= room.y + room.h - 6 &&
          !overlapsDoor(room, doors, c.x, c.y, c.w, c.h) &&
          !hitsLaid(c.x, c.y, c.w, c.h);
        let free = candidates.find(fits);
        if (!free) {
          const tw = Math.min(spot.w, room.w * 0.28);
          const th = Math.min(spot.h, room.h * 0.28);
          outer: for (let gy = 0; gy <= 4; gy++) {
            for (let gx = 0; gx <= 4; gx++) {
              const c = {
                x: room.x + 8 + gx * ((room.w - tw - 16) / 4),
                y: room.y + 8 + gy * ((room.h - th - 16) / 4),
                w: tw,
                h: th,
              };
              if (fits(c)) {
                free = c;
                break outer;
              }
            }
          }
        }
        if (free) push(id, free.x, free.y, free.w, free.h, 0);
      }
    }
  }
  if (role === 'taproom') {
    const tw = Math.min(52, span * 0.2);
    for (let gy = 0; gy <= 3; gy++) {
      for (let gx = 0; gx <= 3; gx++) {
        if (laid.filter((p) => p.id === 'prop-table').length >= 3) break;
        const c = {
          x: room.x + 10 + gx * ((room.w - tw - 20) / 3),
          y: room.y + 18 + gy * ((room.h - tw - 28) / 3),
          w: tw,
          h: tw,
        };
        if (
          c.x >= room.x + 6 &&
          c.y >= room.y + 6 &&
          c.x + c.w <= room.x + room.w - 6 &&
          c.y + c.h <= room.y + room.h - 6 &&
          !overlapsDoor(room, doors, c.x, c.y, c.w, c.h) &&
          !hitsLaid(c.x, c.y, c.w, c.h)
        ) {
          push('prop-table', c.x, c.y, c.w, c.h, 0);
        }
      }
    }
  }
  return laid;
}

export function doorsForRoom(room: InteriorRoomSpec, rooms: InteriorRoomSpec[]): RoomDoor[] {
  const doors: RoomDoor[] = [];
  for (const tid of room.links) {
    const other = rooms.find((r) => r.id === tid);
    if (!other) continue;
    const wall = sharedWall({ x: room.x, y: room.y, w: room.w, h: room.h }, { x: other.x, y: other.y, w: other.w, h: other.h }, 0.35);
    if (!wall) continue;
    if (wall.side === 'left' || wall.side === 'right') {
      const mid = (wall.y1 + wall.y2) / 2;
      doors.push({ side: wall.side, t: (mid - room.y) / Math.max(0.01, room.h) });
    } else {
      const mid = (wall.x1 + wall.x2) / 2;
      doors.push({ side: wall.side, t: (mid - room.x) / Math.max(0.01, room.w) });
    }
  }
  if (room.entry) doors.push({ side: 'bottom', t: 0.5 });
  return doors;
}

export function exteriorWallsForRoom(room: InteriorRoomSpec, rooms: InteriorRoomSpec[]): Record<WallSide, boolean> {
  const flags: Record<WallSide, boolean> = { top: true, right: true, bottom: true, left: true };
  for (const other of rooms) {
    if (other.id === room.id || other.z !== room.z) continue;
    const wall = sharedWall({ x: room.x, y: room.y, w: room.w, h: room.h }, { x: other.x, y: other.y, w: other.w, h: other.h }, 0.35);
    if (wall) flags[wall.side] = false;
  }
  return flags;
}

/** Patron stools sit on the outward faces of a corner bar, opposite the barkeep pocket. */
export function patronStoolsForBar(bar: LaidProp): Array<{ x: number; y: number; r: number }> {
  const turn = ((bar.rotate % 360) + 360) % 360;
  const r = Math.max(3.2, Math.min(bar.w, bar.h) * 0.07);
  if (turn === 180) {
    return [
      { x: bar.x + bar.w * 0.38, y: bar.y + bar.h + r * 1.3, r },
      { x: bar.x + bar.w * 0.68, y: bar.y + bar.h + r * 1.3, r },
      { x: bar.x + bar.w + r * 1.3, y: bar.y + bar.h * 0.42, r },
      { x: bar.x + bar.w + r * 1.3, y: bar.y + bar.h * 0.7, r },
    ];
  }
  if (turn === 270) {
    return [
      { x: bar.x - r * 1.3, y: bar.y + bar.h * 0.38, r },
      { x: bar.x - r * 1.3, y: bar.y + bar.h * 0.68, r },
      { x: bar.x + bar.w * 0.42, y: bar.y + bar.h + r * 1.3, r },
      { x: bar.x + bar.w * 0.7, y: bar.y + bar.h + r * 1.3, r },
    ];
  }
  if (turn === 0) {
    return [
      { x: bar.x + bar.w * 0.38, y: bar.y - r * 1.3, r },
      { x: bar.x + bar.w * 0.68, y: bar.y - r * 1.3, r },
      { x: bar.x - r * 1.3, y: bar.y + bar.h * 0.42, r },
      { x: bar.x - r * 1.3, y: bar.y + bar.h * 0.7, r },
    ];
  }
  return [
    { x: bar.x + bar.w + r * 1.3, y: bar.y + bar.h * 0.38, r },
    { x: bar.x + bar.w + r * 1.3, y: bar.y + bar.h * 0.68, r },
    { x: bar.x + bar.w * 0.42, y: bar.y - r * 1.3, r },
    { x: bar.x + bar.w * 0.7, y: bar.y - r * 1.3, r },
  ];
}

export function layoutInteriorRoomProps(
  room: InteriorRoomSpec,
  rooms: InteriorRoomSpec[],
  pixel: { x: number; y: number; w: number; h: number },
  building = true
): LaidProp[] {
  return layoutRoomProps(
    { ...pixel, label: room.label },
    doorsForRoom(room, rooms),
    exteriorWallsForRoom(room, rooms),
    building ? undefined : dungeonPropsForRoom(room.label)
  );
}
