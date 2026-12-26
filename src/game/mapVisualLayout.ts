/**
 * Visual layout for the world map: collision-free labels, auto-fit viewBox, and
 * live-state place facts. Does not invent places, people, or quests.
 */
import { getWorldOutlineById } from '@/data/worldOutlines';
import type { GameState, NpcMemory, Quest } from './types';
import { isMetNpc } from './npcRecords';
import { resolvePlace } from './places';
import { findSettlement, normalizeLocationName } from './worldMapAuthority';
import { activeDrawerQuests } from './questPlay';
import type { MapSettlementNode, WorldMapLayout } from './worldMapLayout';

export interface MapAabb {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MapLabelPlacement {
  id: string;
  kind: 'region' | 'place';
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  fontSize: number;
  anchor: 'middle' | 'start' | 'end';
}

export interface MapViewBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type MapCartographyMode = 'parchment' | 'slate' | 'holo';

export type WorldMapPlaceStatus = 'Here' | 'Visited' | 'Seen / Rumoured';

export interface WorldMapPlaceFacts {
  id: string;
  name: string;
  kind: string;
  region: string;
  status: WorldMapPlaceStatus;
  npcs: string[];
  quests: string[];
  routes: string[];
}

export const MAP_FIT_FILL = 0.8;
export const MAP_FIT_FILL_MIN = 0.75;
export const MAP_FIT_FILL_MAX = 0.85;
/** Padding around framed content, as a fraction of the content size on each side. */
export const MAP_FIT_PAD = 0.12;

const REGION_FONT = 13;
const PLACE_FONT = 12;
const LABEL_GAP = 4;
const PIN_R = 20;
const REGION_TRACKING = 2.1;

const HOLO_THEMES = new Set([
  'cyborg-chassis',
  'neon-protocol',
  'phosphor-terminal',
  'glass-spire',
  'integration-blue',
]);

const SLATE_THEMES = new Set([
  'vampire-nocturne',
  'undead-ossuary',
  'infernal-pact',
  'dark-elf-umbrance',
  'ember-depths',
  'bone-reliquary',
  'noir-crimson',
  'phoenix-ashrise',
]);

export function aabbOverlap(a: MapAabb, b: MapAabb, gap = LABEL_GAP): boolean {
  return !(
    a.x + a.w + gap <= b.x
    || b.x + b.w + gap <= a.x
    || a.y + a.h + gap <= b.y
    || b.y + b.h + gap <= a.y
  );
}

export function estimateTextWidth(text: string, fontSize: number, tracking = 0): number {
  const n = Math.max(1, text.length);
  // Cinzel region headers and pill labels run wider than a plain 0.58em guess.
  return Math.max(fontSize, n * fontSize * 0.74 + tracking * Math.max(0, n - 1));
}

function boxFromAnchor(
  text: string,
  fontSize: number,
  x: number,
  y: number,
  anchor: MapLabelPlacement['anchor'],
  tracking = 0
): MapAabb {
  const w = estimateTextWidth(text, fontSize, tracking) + 14;
  const h = fontSize + 10;
  const left = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
  return { x: left, y: y - h + 2, w, h };
}

function pinBox(x: number, y: number, r = PIN_R): MapAabb {
  return { x: x - r, y: y - r, w: r * 2, h: r * 2 };
}

function overlapArea(a: MapAabb, b: MapAabb): number {
  const x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return x * y;
}

function collisionScore(box: MapAabb, occupied: MapAabb[]): number {
  return occupied.reduce((sum, o) => sum + overlapArea(box, o), 0);
}

function placeCandidates(px: number, py: number): Array<{ x: number; y: number; anchor: MapLabelPlacement['anchor'] }> {
  const out: Array<{ x: number; y: number; anchor: MapLabelPlacement['anchor'] }> = [];
  for (const d of [28, 40, 54, 70, 88]) {
    out.push({ x: px, y: py + d, anchor: 'middle' });
    out.push({ x: px, y: py - d + 10, anchor: 'middle' });
    out.push({ x: px + d, y: py + 4, anchor: 'start' });
    out.push({ x: px - d, y: py + 4, anchor: 'end' });
    out.push({ x: px + d * 0.7, y: py + d * 0.7, anchor: 'start' });
    out.push({ x: px - d * 0.7, y: py + d * 0.7, anchor: 'end' });
    out.push({ x: px + d * 0.7, y: py - d * 0.55, anchor: 'start' });
    out.push({ x: px - d * 0.7, y: py - d * 0.55, anchor: 'end' });
  }
  return out;
}

function regionCandidates(rx: number, ry: number): Array<{ x: number; y: number }> {
  const out: Array<{ x: number; y: number }> = [];
  for (const dy of [-88, -108, -128, -150, -172, 96, 118, 140, 162]) {
    for (const dx of [0, -48, 48, -96, 96, -140, 140]) {
      out.push({ x: rx + dx, y: ry + dy });
    }
  }
  return out;
}

function roadPoint(ax: number, ay: number, bx: number, by: number, t: number, bend = 0.16): { x: number; y: number } {
  const mx = (ax + bx) / 2;
  const my = (ay + by) / 2;
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  const ox = (-dy / len) * Math.min(42, len * bend);
  const oy = (dx / len) * Math.min(42, len * bend);
  const cx = mx + ox;
  const cy = my + oy;
  const u = 1 - t;
  return {
    x: u * u * ax + 2 * u * t * cx + t * t * bx,
    y: u * u * ay + 2 * u * t * cy + t * t * by,
  };
}

/** Thin boxes along known roads so region headers are not drawn across a route. */
export function worldMapRoadBoxes(layout: WorldMapLayout): MapAabb[] {
  const boxes: MapAabb[] = [];
  const addCurve = (ax: number, ay: number, bx: number, by: number, bend: number) => {
    for (let t = 0.18; t <= 0.82; t += 0.08) {
      const p = roadPoint(ax, ay, bx, by, t, bend);
      boxes.push({ x: p.x - 7, y: p.y - 7, w: 14, h: 14 });
    }
  };
  for (const road of layout.roads) {
    const a = layout.regions.find((r) => r.id === road.from);
    const b = layout.regions.find((r) => r.id === road.to);
    if (!a || !b) continue;
    addCurve(a.x, a.y, b.x, b.y, 0.16);
  }
  for (const route of layout.routes ?? []) {
    const a = layout.settlements.find((s) => s.id === route.from);
    const b = layout.settlements.find((s) => s.id === route.to);
    if (!a || !b) continue;
    addCurve(a.x, a.y, b.x, b.y, 0.12);
  }
  return boxes;
}

export function worldMapIconBoxes(layout: WorldMapLayout): MapAabb[] {
  const boxes = layout.settlements.map((s) => pinBox(s.x, s.y));
  if (layout.marker) boxes.push(pinBox(layout.marker.x, layout.marker.y, 18));
  return boxes;
}

function syncLabelBox(label: MapLabelPlacement): MapLabelPlacement {
  const box = labelPlacementBox(label);
  return { ...label, w: box.w, h: box.h };
}

function hitsOccupied(box: MapAabb, occupied: MapAabb[], gap = LABEL_GAP): boolean {
  return occupied.some((o) => aabbOverlap(box, o, gap));
}

/** Push overlapping labels apart until none share a box with labels, icons, or roads. */
function resolveLabelCollisions(labels: MapLabelPlacement[], pins: MapAabb[], roads: MapAabb[]): MapLabelPlacement[] {
  const next = labels.map((l) => ({ ...l }));
  for (let pass = 0; pass < 48; pass++) {
    let moved = false;
    for (let i = 0; i < next.length; i++) {
      for (let j = i + 1; j < next.length; j++) {
        const a = next[i]!;
        const b = next[j]!;
        const ba = labelPlacementBox(a);
        const bb = labelPlacementBox(b);
        if (!aabbOverlap(ba, bb)) continue;
        const acx = ba.x + ba.w / 2;
        const acy = ba.y + ba.h / 2;
        const bcx = bb.x + bb.w / 2;
        const bcy = bb.y + bb.h / 2;
        let dx = bcx - acx;
        let dy = bcy - acy;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) {
          dx = 0;
          dy = 1;
        }
        const len = Math.hypot(dx, dy) || 1;
        const push = 10;
        const ux = (dx / len) * push;
        const uy = (dy / len) * push;
        if (a.kind === 'region' && b.kind === 'place') {
          next[j] = syncLabelBox({ ...b, x: b.x + ux, y: b.y + uy });
        } else if (a.kind === 'place' && b.kind === 'region') {
          next[i] = syncLabelBox({ ...a, x: a.x - ux, y: a.y - uy });
        } else {
          next[i] = syncLabelBox({ ...a, x: a.x - ux / 2, y: a.y - uy / 2 });
          next[j] = syncLabelBox({ ...b, x: b.x + ux / 2, y: b.y + uy / 2 });
        }
        moved = true;
      }
    }
    for (let i = 0; i < next.length; i++) {
      const label = next[i]!;
      const box = labelPlacementBox(label);
      const blockers = label.kind === 'region' ? [...pins, ...roads] : pins;
      for (const pin of blockers) {
        if (!aabbOverlap(box, pin, 2)) continue;
        const lcx = box.x + box.w / 2;
        const lcy = box.y + box.h / 2;
        const pcx = pin.x + pin.w / 2;
        const pcy = pin.y + pin.h / 2;
        const dx = lcx - pcx || 0;
        const dy = lcy - pcy || -1;
        const len = Math.hypot(dx, dy) || 1;
        next[i] = syncLabelBox({ ...label, x: label.x + (dx / len) * 8, y: label.y + (dy / len) * 8 });
        moved = true;
      }
    }
    if (!moved) break;
  }
  return next;
}

function shortPlaceName(name: string): string {
  const t = name.trim();
  return t.length > 20 ? `${t.slice(0, 18)}…` : t;
}

function regionHeader(name: string): string {
  const t = name.trim().toUpperCase();
  return t.length > 22 ? `${t.slice(0, 20)}…` : t;
}

/** Collision-free region headers and place pills for a live world-map layout. */
export function layoutWorldMapLabels(layout: WorldMapLayout): MapLabelPlacement[] {
  const icons = worldMapIconBoxes(layout);
  const roads = worldMapRoadBoxes(layout);
  const occupied: MapAabb[] = [...icons, ...roads];

  const labels: MapLabelPlacement[] = [];
  const currentId = layout.settlements.find((s) => layout.marker && s.x === layout.marker.x && s.y === layout.marker.y)?.id;

  const regions = layout.regions.filter((r) => r.revealed);
  for (const r of regions) {
    const text = regionHeader(r.name);
    let best: MapLabelPlacement | null = null;
    let bestScore = Number.POSITIVE_INFINITY;
    for (const c of regionCandidates(r.x, r.y)) {
      const box = boxFromAnchor(text, REGION_FONT, c.x, c.y, 'middle', REGION_TRACKING);
      const score = collisionScore(box, occupied) + (hitsOccupied(box, occupied) ? 1000 : 0);
      if (score === 0) {
        best = { id: `region:${r.id}`, kind: 'region', text, x: c.x, y: c.y, w: box.w, h: box.h, fontSize: REGION_FONT, anchor: 'middle' };
        bestScore = 0;
        break;
      }
      if (score < bestScore) {
        bestScore = score;
        best = { id: `region:${r.id}`, kind: 'region', text, x: c.x, y: c.y, w: box.w, h: box.h, fontSize: REGION_FONT, anchor: 'middle' };
      }
    }
    if (!best) continue;
    const box = boxFromAnchor(best.text, best.fontSize, best.x, best.y, best.anchor, REGION_TRACKING);
    labels.push(best);
    occupied.push(box);
  }

  const places = [...layout.settlements].sort((a, b) => {
    const rank = (s: MapSettlementNode) => (s.id === currentId ? 0 : s.fog === 'visited' ? 1 : 2);
    return rank(a) - rank(b) || a.name.localeCompare(b.name);
  });

  for (const s of places) {
    const text = shortPlaceName(s.name);
    let chosen: MapLabelPlacement | null = null;
    let chosenScore = Number.POSITIVE_INFINITY;
    for (const c of placeCandidates(s.x, s.y)) {
      const box = boxFromAnchor(text, PLACE_FONT, c.x, c.y, c.anchor);
      const score = collisionScore(box, occupied) + (hitsOccupied(box, occupied) ? 1000 : 0);
      if (score === 0) {
        chosen = { id: `place:${s.id}`, kind: 'place', text, x: c.x, y: c.y, w: box.w, h: box.h, fontSize: PLACE_FONT, anchor: c.anchor };
        chosenScore = 0;
        break;
      }
      if (score < chosenScore) {
        chosenScore = score;
        chosen = { id: `place:${s.id}`, kind: 'place', text, x: c.x, y: c.y, w: box.w, h: box.h, fontSize: PLACE_FONT, anchor: c.anchor };
      }
    }
    if (!chosen) continue;
    labels.push(chosen);
    occupied.push(boxFromAnchor(chosen.text, chosen.fontSize, chosen.x, chosen.y, chosen.anchor));
  }

  return resolveLabelCollisions(labels, icons, roads);
}

export function labelPlacementBox(label: MapLabelPlacement): MapAabb {
  return boxFromAnchor(label.text, label.fontSize, label.x, label.y, label.anchor, label.kind === 'region' ? REGION_TRACKING : 0);
}

export function worldMapLabelCollisions(labels: MapLabelPlacement[]): Array<[string, string]> {
  const hits: Array<[string, string]> = [];
  for (let i = 0; i < labels.length; i++) {
    for (let j = i + 1; j < labels.length; j++) {
      const a = labels[i]!;
      const b = labels[j]!;
      if (aabbOverlap(labelPlacementBox(a), labelPlacementBox(b))) hits.push([a.id, b.id]);
    }
  }
  return hits;
}

/** Label boxes against each other, place icons, and road corridors. */
export function worldMapVisualCollisions(layout: WorldMapLayout, labels: MapLabelPlacement[]): string[] {
  const hits = worldMapLabelCollisions(labels).map(([a, b]) => `${a}|${b}`);
  const icons = worldMapIconBoxes(layout);
  const roads = worldMapRoadBoxes(layout);
  for (const label of labels) {
    const box = labelPlacementBox(label);
    icons.forEach((icon, i) => {
      if (aabbOverlap(box, icon, 2)) hits.push(`${label.id}|icon:${i}`);
    });
    if (label.kind === 'region') {
      roads.forEach((road, i) => {
        if (aabbOverlap(box, road, 1)) hits.push(`${label.id}|road:${i}`);
      });
    }
  }
  return hits;
}

function expandBounds(b: MapAabb | null, x: number, y: number, pad: number): MapAabb {
  const next = { x: x - pad, y: y - pad, w: pad * 2, h: pad * 2 };
  if (!b) return next;
  const x1 = Math.min(b.x, next.x);
  const y1 = Math.min(b.y, next.y);
  const x2 = Math.max(b.x + b.w, next.x + next.w);
  const y2 = Math.max(b.y + b.h, next.y + next.h);
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

function expandAabb(b: MapAabb | null, box: MapAabb): MapAabb {
  if (!b) return { ...box };
  const x1 = Math.min(b.x, box.x);
  const y1 = Math.min(b.y, box.y);
  const x2 = Math.max(b.x + b.w, box.x + box.w);
  const y2 = Math.max(b.y + b.h, box.y + box.h);
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/** Bounding box of revealed regions, settlements, labels, and the player pin. */
export function worldMapContentBounds(layout: WorldMapLayout, labels: MapLabelPlacement[] = []): MapAabb {
  let bounds: MapAabb | null = null;
  for (const r of layout.regions.filter((x) => x.revealed)) bounds = expandBounds(bounds, r.x, r.y, 56);
  for (const s of layout.settlements) bounds = expandBounds(bounds, s.x, s.y, 24);
  if (layout.marker) bounds = expandBounds(bounds, layout.marker.x, layout.marker.y, 18);
  for (const label of labels) bounds = expandAabb(bounds, labelPlacementBox(label));
  if (!bounds) return { x: 0, y: 0, w: layout.width, h: layout.height };
  return bounds;
}

/**
 * ViewBox that frames active nodes so the longer content axis fills `fill` of the view
 * (default 80%, inside the 75–85% band). Matches the viewport aspect when given.
 */
export function fitWorldMapViewBox(
  layout: WorldMapLayout,
  labels: MapLabelPlacement[] = [],
  viewport?: { width: number; height: number },
  fill = MAP_FIT_FILL
): MapViewBox {
  const clamped = Math.min(MAP_FIT_FILL_MAX, Math.max(MAP_FIT_FILL_MIN, fill));
  const bounds = worldMapContentBounds(layout, labels);
  const contentW = Math.max(64, bounds.w);
  const contentH = Math.max(64, bounds.h);
  const padScale = 1 + MAP_FIT_PAD * 2;
  let width = Math.max(contentW / clamped, contentW * padScale);
  let height = Math.max(contentH / clamped, contentH * padScale);
  if (viewport && viewport.width > 0 && viewport.height > 0) {
    const aspect = viewport.width / viewport.height;
    if (width / height < aspect) width = height * aspect;
    else height = width / aspect;
  }
  const cx = bounds.x + bounds.w / 2;
  const cy = bounds.y + bounds.h / 2;
  return { x: cx - width / 2, y: cy - height / 2, width, height };
}

export function viewBoxFillRatio(bounds: MapAabb, view: MapViewBox): number {
  if (view.width <= 0 || view.height <= 0) return 0;
  return Math.max(bounds.w / view.width, bounds.h / view.height);
}

/**
 * Scale and centre content inside a canvas so the tighter axis fills `fill`
 * (default 80%). `maxScale` keeps sparse street cards from blowing up.
 */
export function fitContentInCanvas(
  bounds: MapAabb,
  canvasW: number,
  canvasH: number,
  fill = MAP_FIT_FILL,
  maxScale = 2.4
): { scale: number; tx: number; ty: number } {
  const clamped = Math.min(MAP_FIT_FILL_MAX, Math.max(MAP_FIT_FILL_MIN, fill));
  if (bounds.w <= 0 || bounds.h <= 0 || canvasW <= 0 || canvasH <= 0) {
    return { scale: 1, tx: 0, ty: 0 };
  }
  const scale = Math.min(maxScale, (canvasW * clamped) / bounds.w, (canvasH * clamped) / bounds.h);
  return {
    scale,
    tx: (canvasW - bounds.w * scale) / 2 - bounds.x * scale,
    ty: (canvasH - bounds.h * scale) / 2 - bounds.y * scale,
  };
}

export function contentFillRatio(
  bounds: MapAabb,
  canvasW: number,
  canvasH: number,
  fit: { scale: number }
): number {
  if (canvasW <= 0 || canvasH <= 0) return 0;
  return Math.max((bounds.w * fit.scale) / canvasW, (bounds.h * fit.scale) / canvasH);
}

export interface StreetPlacePoint {
  id: string;
  x: number;
  y: number;
}

export interface StreetPlaceLayout {
  cardW: number;
  cardH: number;
  places: Record<string, { x: number; y: number }>;
}

function minPositiveDelta(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  let min = Infinity;
  for (let i = 1; i < sorted.length; i++) {
    const d = sorted[i]! - sorted[i - 1]!;
    if (d > 1) min = Math.min(min, d);
  }
  return min;
}

/**
 * Place local-area cards on the canvas so neighbouring labels keep a gap.
 * Shrinks the card only when the panel cannot hold the default width.
 */
export function layoutStreetPlaces(
  points: StreetPlacePoint[],
  canvasW: number,
  canvasH: number
): StreetPlaceLayout {
  const cardH = 56;
  let cardW = Math.min(148, Math.max(88, Math.floor(canvasW / 3.45)));
  const places: Record<string, { x: number; y: number }> = {};
  if (points.length === 0 || canvasW <= 0 || canvasH <= 0) return { cardW, cardH, places };

  const pad = 16;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = Math.max(0, maxX - minX);
  const spanY = Math.max(0, maxY - minY);
  const minDx = minPositiveDelta(xs);
  const minDy = minPositiveDelta(ys);

  const fitScale = () => {
    const sx = spanX > 0 ? (canvasW - pad * 2 - cardW) / spanX : 1.4;
    const sy = spanY > 0 ? (canvasH - pad * 2 - cardH - 28) / spanY : 1.4;
    return Math.max(0.35, Math.min(1.8, sx, sy));
  };

  let scale = fitScale();
  while (cardW > 88 && minDx < Infinity && minDx * scale < cardW + 8) {
    cardW -= 4;
    scale = fitScale();
  }

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  for (const p of points) {
    places[p.id] = {
      x: canvasW / 2 + (p.x - cx) * scale,
      y: canvasH / 2 + (p.y - cy) * scale,
    };
  }
  void minDy;
  return { cardW, cardH, places };
}

export function streetPlaceCollisions(layout: StreetPlaceLayout): string[] {
  const ids = Object.keys(layout.places);
  const hits: string[] = [];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = layout.places[ids[i]!]!;
      const b = layout.places[ids[j]!]!;
      const ax = a.x - layout.cardW / 2;
      const ay = a.y - 8;
      const bx = b.x - layout.cardW / 2;
      const by = b.y - 8;
      const ox = Math.min(ax + layout.cardW, bx + layout.cardW) - Math.max(ax, bx);
      const oy = Math.min(ay + layout.cardH, by + layout.cardH) - Math.max(ay, by);
      if (ox > 1 && oy > 1) hits.push(`${ids[i]}|${ids[j]}`);
    }
  }
  return hits;
}

export function mapCartographyMode(
  themeKey?: string | null,
  frameFamily?: string | null,
  outlineSetting?: string | null
): MapCartographyMode {
  const key = (themeKey ?? '').trim();
  if (frameFamily === 'tech' || HOLO_THEMES.has(key) || outlineSetting === 'modern') return 'holo';
  if (SLATE_THEMES.has(key) || frameFamily === 'gothic') return 'slate';
  return 'parchment';
}

export function readDocumentCartographyMode(outlineId?: string | null): MapCartographyMode {
  if (typeof document === 'undefined') {
    const setting = outlineId ? getWorldOutlineById(outlineId)?.setting : undefined;
    return mapCartographyMode(undefined, undefined, setting);
  }
  const root = document.documentElement;
  const setting = outlineId ? getWorldOutlineById(outlineId)?.setting : undefined;
  return mapCartographyMode(root.dataset.sgmTheme, root.dataset.sgmFrameFamily, setting);
}

export function curvedRoadPath(ax: number, ay: number, bx: number, by: number, bend = 0.16): string {
  const mx = (ax + bx) / 2;
  const my = (ay + by) / 2;
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  const ox = (-dy / len) * Math.min(42, len * bend);
  const oy = (dx / len) * Math.min(42, len * bend);
  return `M ${ax} ${ay} Q ${mx + ox} ${my + oy} ${bx} ${by}`;
}

export type LandmarkIconKind =
  | 'town'
  | 'city'
  | 'fort'
  | 'ruin'
  | 'village'
  | 'shore'
  | 'tavern'
  | 'smithy'
  | 'well'
  | 'camp'
  | 'dungeon'
  | 'district';

export function landmarkIconKind(kind: string, biome = '', placeKind = ''): LandmarkIconKind {
  const k = `${kind} ${biome} ${placeKind}`.toLowerCase();
  if (/\b(inn|tavern)\b/.test(k)) return 'tavern';
  if (/\b(smith|forge|anvil)\b/.test(k)) return 'smithy';
  if (/\bwell\b/.test(k)) return 'well';
  if (/\bcamp\b/.test(k)) return 'camp';
  if (/\b(dungeon|mine|delve)\b/.test(k) || kind === 'ruin') return kind === 'ruin' ? 'ruin' : 'dungeon';
  if (kind === 'fort') return 'fort';
  if (kind === 'city') return 'city';
  if (kind === 'town') return 'town';
  if (kind === 'village') return 'village';
  if (kind === 'shore') return 'shore';
  if (kind === 'district') return 'district';
  if (kind === 'landmark') return 'camp';
  return 'town';
}

function nameKeys(name: string, aliases: string[] = []): string[] {
  return [name, ...aliases].map(normalizeLocationName).filter(Boolean);
}

function namesMatch(a: string, b: string): boolean {
  const ka = normalizeLocationName(a);
  const kb = normalizeLocationName(b);
  return !!ka && !!kb && (ka === kb || ka.includes(kb) || kb.includes(ka));
}

function npcAtPlace(npc: NpcMemory, placeName: string, aliases: string[]): boolean {
  const loc = (npc.location ?? '').trim();
  if (!loc) return false;
  const keys = nameKeys(placeName, aliases);
  const locKey = normalizeLocationName(loc);
  return keys.some((k) => k === locKey || namesMatch(k, locKey));
}

function questAtPlace(quest: Quest, placeName: string, aliases: string[]): boolean {
  const keys = nameKeys(placeName, aliases);
  const spots = [quest.location, quest.leadsTo, quest.locationRef].map((s) => (s ?? '').trim()).filter(Boolean);
  return spots.some((spot) => keys.some((k) => k === normalizeLocationName(spot) || namesMatch(k, spot)));
}

function currentSettlementId(layout: WorldMapLayout): string | null {
  return layout.settlements.find((s) => layout.marker && s.x === layout.marker.x && s.y === layout.marker.y)?.id ?? null;
}

/** Live-state facts for one mapped settlement. Empty lists stay empty — nothing is invented. */
export function worldMapPlaceFacts(
  state: GameState | null | undefined,
  layout: WorldMapLayout | null | undefined,
  settlementId: string
): WorldMapPlaceFacts | null {
  if (!state || !layout) return null;
  const settlement = layout.settlements.find((s) => s.id === settlementId);
  if (!settlement) return null;
  const atlasSettlement = findSettlement(state.worldAtlas, settlement.id) ?? findSettlement(state.worldAtlas, settlement.name);
  const aliases = atlasSettlement?.aliases ?? [];
  const regionName = layout.regions.find((r) => r.id === settlement.regionId)?.name ?? '';
  const hereId = currentSettlementId(layout);
  const status: WorldMapPlaceStatus = settlement.id === hereId
    ? 'Here'
    : settlement.fog === 'visited'
      ? 'Visited'
      : 'Seen / Rumoured';

  const npcs = (state.npcMemories ?? [])
    .filter((m) => isMetNpc(m) && npcAtPlace(m, settlement.name, aliases))
    .map((m) => m.npcName)
    .filter(Boolean);

  const quests = activeDrawerQuests(state)
    .filter((q) => questAtPlace(q, settlement.name, aliases))
    .map((q) => q.name)
    .filter(Boolean);

  const routeIds = new Set<string>();
  for (const route of layout.routes ?? []) {
    if (route.from === settlement.id) routeIds.add(route.to);
    if (route.to === settlement.id) routeIds.add(route.from);
  }
  const region = state.worldAtlas?.regions.find((r) => r.id === settlement.regionId);
  const linkedRegions = new Set([settlement.regionId, ...(region?.connections ?? [])]);
  for (const other of layout.settlements) {
    if (other.id === settlement.id) continue;
    if (linkedRegions.has(other.regionId) && (other.fog === 'visited' || other.fog === 'seen')) {
      routeIds.add(other.id);
    }
  }
  const routes = [...routeIds]
    .map((id) => layout.settlements.find((s) => s.id === id)?.name)
    .filter((n): n is string => !!n)
    .sort((a, b) => a.localeCompare(b));

  const place = resolvePlace(state.places, settlement.name);
  const kind = place?.kind || place?.settlementKind || settlement.kind;

  return {
    id: settlement.id,
    name: settlement.name,
    kind,
    region: regionName,
    status,
    npcs: [...new Set(npcs)],
    quests: [...new Set(quests)],
    routes,
  };
}

export function worldMapPlaceFactsFor(
  state: GameState | null | undefined,
  layout: WorldMapLayout | null | undefined
): Record<string, WorldMapPlaceFacts> {
  const out: Record<string, WorldMapPlaceFacts> = {};
  if (!state || !layout) return out;
  for (const s of layout.settlements) {
    const facts = worldMapPlaceFacts(state, layout, s.id);
    if (facts) out[s.id] = facts;
  }
  return out;
}

export function settlementHasQuestMarker(
  facts: Record<string, WorldMapPlaceFacts> | undefined,
  settlementId: string
): boolean {
  return (facts?.[settlementId]?.quests.length ?? 0) > 0;
}
