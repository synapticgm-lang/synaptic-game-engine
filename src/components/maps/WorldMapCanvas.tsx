import React from 'react';
import type { WorldMapLayout } from '@/game/worldMapLayout';
import { MAP_SKIN_PALETTE, type MapSkinId } from '@/game/mapSkin';
import {
  boxesOverlap,
  catmullPath,
  coastMouth,
  coastPathFromRings,
  distToPolyline,
  extendRiverToWater,
  hash01,
  hashId,
  islandPath,
  organicCoastPoints,
  pickClearLabel,
  pointInAnyRing,
  rectOnSameLand,
  separateLabels,
  smoothCoastPath,
  type CartPoint,
  type LabelBox,
} from '@/game/fantasyCartography';
import { fantasyMapAssetUrl } from '@/data/fantasyMapAssets';
import type { PlayerMapMarker } from '@/game/mapMarkers';
import { riverCrossings, roadPointFogged, settlementStamp, settlementTier } from '@/game/worldTradeRoads';
import { FantasyMapDefs, FantasyStamp, useFantasyMapArt, useRasterTexture } from './fantasyMapArt';
import { MapMarkerLayer } from './MapMarkerLayer';

interface Props {
  layout: WorldMapLayout;
  skin: MapSkinId;
  view: { x: number; y: number; k: number };
  picked: string | null;
  onPick: (id: string) => void;
  markers?: PlayerMapMarker[];
  onMarkerPick?: (id: string) => void;
  selectedMarkerId?: string | null;
  onMapClick?: (point: { x: number; y: number }) => void;
}

function hash(n: number): number {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
}

function coastPath(layout: WorldMapLayout): string {
  const pts = layout.regions.map((r) => ({ x: r.x, y: r.y }));
  if (!pts.length) return '';
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  const ring: Array<{ x: number; y: number }> = [];
  const steps = 36;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    let reach = 180;
    for (const p of pts) {
      const dx = p.x - cx;
      const dy = p.y - cy;
      const d = Math.hypot(dx, dy) + 110;
      const pa = Math.atan2(dy, dx);
      const da = Math.abs(Math.atan2(Math.sin(a - pa), Math.cos(a - pa)));
      if (da < 0.9) reach = Math.max(reach, d * (1 - da * 0.35));
    }
    const wobble = 18 * Math.sin(a * 3 + 0.4) + 10 * Math.cos(a * 5);
    ring.push({ x: cx + Math.cos(a) * (reach + wobble), y: cy + Math.sin(a) * (reach * 0.86 + wobble) });
  }
  return ring.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') + ' Z';
}

function mountains(x: number, y: number, ink: string, seed: number) {
  const peaks = [0, 1, 2].map((i) => {
    const ox = (i - 1) * 11;
    const h = 12 + hash(seed + i) * 7;
    return { ox, h, pts: `${x + ox},${y - h} ${x + ox - 8},${y + 5} ${x + ox + 8},${y + 5}` };
  });
  return (
    <g opacity={0.92}>
      {peaks.map((peak, i) => (
        <g key={i}>
          <polygon points={peak.pts} fill="#d8c49a" fillOpacity={0.35} stroke={ink} strokeWidth={1.05} />
          <path
            d={`M ${x + peak.ox - 3} ${y + 2} L ${x + peak.ox} ${y - peak.h + 3} M ${x + peak.ox + 1} ${y - 1} L ${x + peak.ox + 4} ${y + 3}`}
            fill="none"
            stroke={ink}
            strokeWidth={0.55}
            opacity={0.7}
          />
        </g>
      ))}
    </g>
  );
}

function hills(x: number, y: number, ink: string, seed: number) {
  return (
    <g opacity={0.88}>
      {[0, 1, 2].map((i) => {
        const ox = (i - 1) * 9;
        const h = 5 + hash(seed + i) * 3;
        return (
          <path
            key={i}
            d={`M ${x + ox - 8} ${y + 3} Q ${x + ox} ${y - h} ${x + ox + 8} ${y + 3}`}
            fill="none"
            stroke={ink}
            strokeWidth={1}
          />
        );
      })}
    </g>
  );
}

function forest(x: number, y: number, ink: string, seed: number) {
  return (
    <g opacity={0.9}>
      {[0, 1, 2, 3].map((i) => {
        const ox = (hash(seed + i) - 0.5) * 16;
        const oy = (hash(seed + i + 9) - 0.5) * 10;
        return (
          <g key={i}>
            <polygon
              points={`${x + ox},${y + oy - 6} ${x + ox - 4},${y + oy + 2} ${x + ox + 4},${y + oy + 2}`}
              fill="#cbb98a"
              fillOpacity={0.45}
              stroke={ink}
              strokeWidth={0.85}
            />
            <line x1={x + ox} y1={y + oy + 2} x2={x + ox} y2={y + oy + 5} stroke={ink} strokeWidth={0.8} />
          </g>
        );
      })}
    </g>
  );
}

function cottage(x: number, y: number, w: number, h: number, ink: string, roof = '#b98458') {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill="#e6d3a8" stroke={ink} strokeWidth={0.9} />
      <polygon points={`${x - 1.2},${y} ${x + w / 2},${y - h * 0.72} ${x + w + 1.2},${y}`} fill={roof} stroke={ink} strokeWidth={0.8} />
    </g>
  );
}

function InkedSettlement({ x, y, kind, ink }: { x: number; y: number; kind: string; ink: string }) {
  const tier = settlementTier(kind);
  if (/\b(landmark|ruin|shore)\b/i.test(kind) && tier === 'site') {
    return (
      <g>
        <rect x={x - 4.5} y={y - 13} width={9} height={17} fill="#e6d3a8" stroke={ink} strokeWidth={1.1} />
        <polygon points={`${x - 6.5},${y - 13} ${x},${y - 20} ${x + 6.5},${y - 13}`} fill="#c4a574" stroke={ink} strokeWidth={1} />
        <rect x={x - 1.5} y={y - 4} width={3} height={4.2} fill={ink} opacity={0.7} />
      </g>
    );
  }
  if (tier === 'city') {
    return (
      <g data-settlement-tier="city">
        <path d={`M ${x - 24} ${y + 8} V ${y - 4} H ${x - 20} V ${y - 10} H ${x - 16} V ${y - 4} H ${x + 16} V ${y - 10} H ${x + 20} V ${y - 4} H ${x + 24} V ${y + 8} Z`} fill="#e6d3a8" stroke={ink} strokeWidth={1.2} />
        <rect x={x - 8} y={y - 8} width={16} height={16} fill="#e6d3a8" stroke={ink} strokeWidth={1.05} />
        <rect x={x - 4} y={y - 20} width={8} height={14} fill="#e6d3a8" stroke={ink} strokeWidth={1} />
        <polygon points={`${x - 6},${y - 20} ${x},${y - 28} ${x + 6},${y - 20}`} fill="#a56b45" stroke={ink} strokeWidth={0.95} />
        <rect x={x - 2} y={y + 1} width={4} height={7} fill={ink} opacity={0.65} />
        <rect x={x - 18} y={y - 1} width={5} height={6} fill="#c4a574" stroke={ink} strokeWidth={0.7} />
        <rect x={x + 13} y={y - 1} width={5} height={6} fill="#c4a574" stroke={ink} strokeWidth={0.7} />
      </g>
    );
  }
  if (tier === 'town') {
    return (
      <g data-settlement-tier="town">
        {cottage(x - 16, y - 1, 10, 8, ink)}
        {cottage(x - 4, y - 3, 12, 10, ink, '#a56b45')}
        {cottage(x + 9, y, 9, 7, ink, '#c4a574')}
        <rect x={x - 1.4} y={y - 16} width={3.2} height={12} fill="#e6d3a8" stroke={ink} strokeWidth={0.85} />
        <polygon points={`${x - 3.2},${y - 16} ${x + 0.2},${y - 22} ${x + 3.6},${y - 16}`} fill="#8d5a38" stroke={ink} strokeWidth={0.8} />
      </g>
    );
  }
  return (
    <g data-settlement-tier="hamlet">
      {cottage(x - 12, y - 1, 9, 7, ink)}
      {cottage(x - 2, y - 3, 10, 8, ink, '#a56b45')}
      {cottage(x + 7, y, 8, 6.5, ink, '#c4a574')}
    </g>
  );
}

function regionBiome(name: string, seed: number): 'mountain' | 'forest' | 'hills' | 'wetland' {
  const text = name.toLowerCase();
  if (/ash|caldera|cliff|peak|mountain|ridge|crag/.test(text)) return 'mountain';
  if (/wood|forest|mist|grove/.test(text)) return 'forest';
  if (/reed|flat|marsh|wet|fen/.test(text)) return 'wetland';
  return seed % 3 === 0 ? 'mountain' : seed % 3 === 1 ? 'forest' : 'hills';
}

function nearAny(x: number, y: number, nodes: Array<{ x: number; y: number }>, r: number): boolean {
  return nodes.some((n) => Math.hypot(n.x - x, n.y - y) < r);
}

function labelInsideLand(
  c: { x: number; y: number },
  size: { w: number; h: number },
  rings: CartPoint[][],
  map: { width: number; height: number }
): boolean {
  const corners: Array<[number, number]> = [
    [c.x, c.y],
    [c.x - size.w / 2, c.y - size.h / 2],
    [c.x + size.w / 2, c.y - size.h / 2],
    [c.x - size.w / 2, c.y + size.h / 2],
    [c.x + size.w / 2, c.y + size.h / 2],
  ];
  if (!rectOnSameLand(c.x - size.w / 2, c.y - size.h / 2, size.w, size.h, rings, 1)) return false;
  return corners.every(([x, y]) => {
    const dx = x - map.width / 2;
    const dy = y - map.height / 2;
    const len = Math.hypot(dx, dy) || 1;
    return pointInAnyRing(x + (dx / len) * 18, y + (dy / len) * 18, rings);
  });
}

function stampFitsLand(x: number, y: number, w: number, h: number, rings: CartPoint[][], inset = 4): boolean {
  return rectOnSameLand(x, y, w, h, rings, inset);
}

function clampMapLabel(
  at: { x: number; y: number },
  size: { w: number; h: number },
  map: { width: number; height: number }
): { x: number; y: number } {
  const pad = 36;
  return {
    x: Math.max(pad + size.w / 2, Math.min(map.width - pad - size.w / 2, at.x)),
    y: Math.max(pad + size.h / 2, Math.min(map.height - pad - size.h / 2, at.y)),
  };
}

function labelCandidates(
  points: Array<{ x: number; y: number }>,
  size: { w: number; h: number },
  rings: CartPoint[][],
  map: { width: number; height: number }
): Array<{ x: number; y: number }> {
  const clamped = points.map((c) => clampMapLabel(c, size, map));
  const inland = clamped.filter((c) => labelInsideLand(c, size, rings, map));
  return inland.length ? inland : clamped;
}

function roadStaysOnLand(
  a: { x: number; y: number },
  b: { x: number; y: number },
  mx: number,
  my: number,
  rings: CartPoint[][]
): boolean {
  if (!rings.length) return true;
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const x = (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * mx + t * t * b.x;
    const y = (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * my + t * t * b.y;
    if (!pointInAnyRing(x, y, rings)) return false;
  }
  return true;
}

function worldRiverCourse(
  regions: WorldMapLayout['regions'],
  ring: CartPoint[],
  width: number,
  height: number
): CartPoint[] {
  if (regions.length < 2 || !ring.length) return [];
  const ordered = [...regions].sort((a, b) => a.y - b.y || a.x - b.x);
  const source = ordered[0]!;
  const spine: CartPoint[] = [{ x: source.x - 8, y: Math.max(height * 0.22, source.y - 28) }];
  for (const region of ordered) {
    const prev = spine[spine.length - 1]!;
    if (region.y < prev.y + 28) continue;
    if (Math.abs(region.x - prev.x) > width * 0.34 && spine.length > 1) continue;
    spine.push({ x: region.x + 18, y: region.y + 10 });
  }
  if (spine.length < 2) {
    spine.push({ x: ordered[ordered.length - 1]!.x, y: ordered[ordered.length - 1]!.y + 20 });
  }
  const last = spine[spine.length - 1]!;
  const mouth = coastMouth(last, ring, 0);
  const mid = {
    x: last.x + (mouth.x - last.x) * 0.55,
    y: last.y + (mouth.y - last.y) * 0.55,
  };
  return [...spine, mid, mouth];
}

/** Genre-skinned world cartography. Geometry comes from WorldMapLayout only. */
export const WorldMapCanvas: React.FC<Props> = ({ layout, skin, view, picked, onPick, markers = [], onMarkerPick, selectedMarkerId, onMapClick }) => {
  const p = MAP_SKIN_PALETTE[skin];
  const fantasy = skin === 'fantasy';
  useFantasyMapArt(fantasy);
  const parchmentHref = useRasterTexture(fantasyMapAssetUrl('parchment'), layout.width, layout.height, fantasy);
  const regionName = (id: string) => layout.regions.find((r) => r.id === id);
  const coastNodes = [...layout.regions, ...layout.settlements];
  const savedCoasts = (layout.coasts ?? []).filter((ring) => ring.length > 2);
  const coast = savedCoasts.length
    ? coastPathFromRings(savedCoasts)
    : fantasy
      ? smoothCoastPath(coastNodes, layout.width, layout.height)
      : coastPath(layout);
  const coastRings = savedCoasts.length
    ? savedCoasts
    : fantasy
      ? [organicCoastPoints(coastNodes, layout.width, layout.height)]
      : [];
  const coastRing = coastRings[0] ?? [];
  const painted = skin === 'fantasy' || skin === 'gothic';
  const riverPts = layout.rivers?.[0]?.points?.length
    ? layout.rivers[0]!.points
    : fantasy
      ? worldRiverCourse(layout.regions, coastRing, layout.width, layout.height)
      : [];
  const drawnRivers = (layout.rivers ?? []).map((river) => {
    if (river.points.length < 2) return river;
    return { ...river, points: extendRiverToWater(river.points, coastRings, layout.lakes ?? []) };
  });
  const riverLines = drawnRivers.map((river) => river.points);
  const lakeRings = layout.lakes ?? [];
  const terrainIcons: Array<{
    key: string;
    kind: 'mountain' | 'hills' | 'forest';
    x: number;
    y: number;
    w: number;
    h: number;
    seed: number;
    opacity: number;
  }> = [];
  const iconFits = (x: number, y: number, w: number, h: number) => {
    const sx = x - w / 2;
    const sy = y - h / 2;
    if (coastRings.length && !stampFitsLand(sx, sy, w, h, coastRings, 10)) return false;
    if (layout.settlements.some((s) => Math.hypot(s.x - x, s.y - y) < settlementStamp(s.kind).w * 0.7 + 16)) return false;
    if (terrainIcons.some((icon) => Math.hypot(icon.x - x, icon.y - y) < (icon.w + w) * 0.42)) return false;
    if (riverLines.some((line) => distToPolyline(x, y, line) < Math.max(w, h) * 0.55 + 10)) return false;
    if (lakeRings.some((lake) => pointInAnyRing(x, y, [lake]) || distToPolyline(x, y, lake) < 12)) return false;
    if (coastRings.some((ring) => distToPolyline(x, y, ring) < 16)) return false;
    return true;
  };
  if (fantasy && coastRing.length) {
    const pushIcon = (x: number, y: number, kind: 'mountain' | 'hills' | 'forest', seed: number, opacity: number, key: string) => {
      const w = kind === 'mountain' ? 34 : kind === 'forest' ? 26 : 28;
      const h = kind === 'mountain' ? 24 : kind === 'forest' ? 20 : 14;
      if (!iconFits(x, y, w, h)) return;
      terrainIcons.push({ key, kind, x, y, w, h, seed, opacity });
    };
    layout.regions.forEach((region, ri) => {
      const biome = region.y < layout.height * 0.28 ? 'mountain' : regionBiome(region.name, hashId(region.id));
      const opacity = region.revealed ? 0.94 : 0.62;
      const kind = biome === 'mountain' ? 'mountain' : biome === 'forest' ? 'forest' : 'hills';
      pushIcon(region.x + 18, region.y - 16, kind, ri + 3, opacity, `biome-${ri}`);
      pushIcon(region.x - 22, region.y + 14, kind === 'mountain' ? 'hills' : kind, ri + 11, opacity * 0.92, `biome-b-${ri}`);
      if (biome === 'hills') pushIcon(region.x + 26, region.y + 22, 'forest', ri + 19, opacity * 0.88, `copse-${ri}`);
    });
    const northY = layout.height * 0.27;
    for (let i = 0; i < 7; i++) {
      const x = layout.width * (0.3 + i * 0.07);
      const y = northY + (hash01(i + 21) - 0.5) * 28;
      pushIcon(x, y, 'mountain', i + 21, 0.92, `north-${i}`);
    }
    let fill = 0;
    for (let gy = 150; gy < layout.height - 150; gy += 72) {
      for (let gx = 150; gx < layout.width - 150; gx += 72) {
        const x = gx + (hash01(fill + 3) - 0.5) * 22;
        const y = gy + (hash01(fill + 8) - 0.5) * 22;
        fill += 1;
        pushIcon(x, y, hash01(fill) > 0.45 ? 'forest' : 'hills', fill + 40, 0.86, `fill-${fill}`);
      }
    }
  }
  const occupied: LabelBox[] = [
    ...layout.settlements.map((s) => {
      const stamp = settlementStamp(s.kind);
      return { x: s.x - stamp.w / 2, y: s.y - stamp.h / 2 - 4, w: stamp.w, h: stamp.h + 4 };
    }),
    ...layout.regions.map((r) => ({ x: r.x - 18, y: r.y - 18, w: 36, h: 36 })),
    ...terrainIcons.map((icon) => ({ x: icon.x - icon.w / 2, y: icon.y - icon.h / 2, w: icon.w, h: icon.h })),
  ];
  const placedLabels: LabelBox[] = [];
  const settlementLabelAt = new Map<string, { x: number; y: number; w: number; h: number }>();
  const regionLabelAt = new Map<string, { x: number; y: number; w: number; h: number } | null>();
  if (fantasy) {
    for (const s of layout.settlements) {
      const size = { w: Math.max(72, s.name.length * 9.2), h: 24 };
      const at = clampMapLabel(
        pickClearLabel(
          labelCandidates(
            [
              { x: s.x + (s.x < layout.width / 2 ? 42 : -42), y: s.y + 16 },
              { x: s.x, y: s.y + 28 },
              { x: s.x, y: s.y - 30 },
              { x: s.x + 40, y: s.y + 18 },
              { x: s.x - 40, y: s.y + 18 },
              { x: s.x + 64, y: s.y + 52 },
              { x: s.x - 64, y: s.y + 52 },
              { x: s.x + 64, y: s.y - 48 },
              { x: s.x - 64, y: s.y - 48 },
              { x: s.x, y: s.y + 82 },
              { x: s.x, y: s.y - 86 },
              { x: s.x + (s.x < layout.width / 2 ? 110 : -110), y: s.y - 28 },
              { x: s.x + (s.x < layout.width / 2 ? 110 : -110), y: s.y + 40 },
            ],
            size,
            coastRings,
            layout
          ),
          size,
          [...occupied, ...placedLabels]
        ),
        size,
        layout
      );
      const box = { x: at.x - size.w / 2, y: at.y - size.h / 2, w: size.w, h: size.h };
      placedLabels.push(box);
      settlementLabelAt.set(s.id, { x: at.x, y: at.y, w: size.w, h: size.h });
    }
    for (const r of layout.regions.filter((region) => region.revealed)) {
      const size = { w: Math.max(84, r.name.length * 12.4), h: 28 };
      const at = clampMapLabel(
        pickClearLabel(
          labelCandidates(
            [
              { x: r.x, y: r.y - 86 },
              { x: r.x, y: r.y + 78 },
              { x: r.x - 70, y: r.y - 40 },
              { x: r.x + 70, y: r.y - 40 },
              { x: r.x, y: r.y + 36 },
              { x: r.x - 96, y: r.y + 52 },
              { x: r.x + 96, y: r.y + 52 },
              { x: r.x, y: r.y - 112 },
              { x: r.x, y: r.y - 48 },
              { x: layout.width / 2, y: r.y },
            ],
            size,
            coastRings,
            layout
          ),
          size,
          [...occupied, ...placedLabels]
        ),
        size,
        layout
      );
      placedLabels.push({ x: at.x - size.w / 2, y: at.y - size.h / 2, w: size.w, h: size.h });
      regionLabelAt.set(r.id, { x: at.x, y: at.y, w: size.w, h: size.h });
    }
    for (const r of layout.regions.filter((region) => !region.revealed)) {
      const size = { w: Math.max(84, 'Unknown'.length * 12.4), h: 28 };
      const candidates = labelCandidates(
        [
          { x: r.x, y: r.y - 86 },
          { x: r.x, y: r.y + 78 },
          { x: r.x - 70, y: r.y - 40 },
          { x: r.x + 70, y: r.y - 40 },
          { x: r.x, y: r.y + 36 },
          { x: r.x - 96, y: r.y + 52 },
          { x: r.x + 96, y: r.y + 52 },
          { x: r.x, y: r.y - 112 },
        ],
        size,
        coastRings,
        layout
      ).filter((c) => !coastRings.length || stampFitsLand(c.x - size.w / 2, c.y - size.h / 2, size.w, size.h, coastRings, 2));
      if (!candidates.length) {
        regionLabelAt.set(r.id, null);
        continue;
      }
      const at = clampMapLabel(pickClearLabel(candidates, size, [...occupied, ...placedLabels]), size, layout);
      const box = { x: at.x - size.w / 2, y: at.y - size.h / 2, w: size.w, h: size.h };
      const hitsOther = placedLabels.some((other) => boxesOverlap(box, other, 8));
      if (hitsOther || (coastRings.length && !stampFitsLand(at.x - size.w / 2, at.y - size.h / 2, size.w, size.h, coastRings, 2))) {
        regionLabelAt.set(r.id, null);
        continue;
      }
      placedLabels.push(box);
      regionLabelAt.set(r.id, { x: at.x, y: at.y, w: size.w, h: size.h });
    }
    const separated = separateLabels(placedLabels, { width: layout.width, height: layout.height });
    let cursor = 0;
    for (const s of layout.settlements) {
      const current = settlementLabelAt.get(s.id);
      const next = separated[cursor++];
      if (current && next) {
        const clamped = clampMapLabel(next, current, layout);
        settlementLabelAt.set(s.id, { ...current, x: clamped.x, y: clamped.y });
      }
    }
    for (const r of layout.regions.filter((region) => region.revealed)) {
      const current = regionLabelAt.get(r.id);
      const next = separated[cursor++];
      if (current && next) {
        const clamped = clampMapLabel(next, current, layout);
        regionLabelAt.set(r.id, { ...current, x: clamped.x, y: clamped.y });
      }
    }
    for (const r of layout.regions.filter((region) => !region.revealed)) {
      const current = regionLabelAt.get(r.id);
      if (!current) continue;
      const next = separated[cursor++];
      if (next) {
        const clamped = clampMapLabel(next, current, layout);
        regionLabelAt.set(r.id, { ...current, x: clamped.x, y: clamped.y });
      }
    }
    const kept: LabelBox[] = [];
    for (const s of layout.settlements) {
      const current = settlementLabelAt.get(s.id);
      if (!current) continue;
      kept.push({ x: current.x - current.w / 2, y: current.y - current.h / 2, w: current.w, h: current.h });
    }
    for (const r of layout.regions.filter((region) => region.revealed)) {
      const current = regionLabelAt.get(r.id);
      if (!current) continue;
      kept.push({ x: current.x - current.w / 2, y: current.y - current.h / 2, w: current.w, h: current.h });
    }
    for (const r of layout.regions.filter((region) => !region.revealed)) {
      const current = regionLabelAt.get(r.id);
      if (!current) continue;
      const box = { x: current.x - current.w / 2, y: current.y - current.h / 2, w: current.w, h: current.h };
      if (kept.some((other) => boxesOverlap(box, other, 8))) {
        regionLabelAt.set(r.id, null);
        continue;
      }
      kept.push(box);
    }
  }
  return (
    <svg
      className="h-full w-full touch-none select-none"
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="World map"
      data-skin={skin}
      data-testid="world-map-canvas"
      style={{ background: p.background, fontFamily: p.font }}
    >
      <defs>
        {fantasy && <FantasyMapDefs prefix="world-fantasy" parchment={220} />}
        <pattern id={`parchment-${skin}`} width="22" height="22" patternUnits="userSpaceOnUse">
          <rect width="22" height="22" fill={p.background} />
          <circle cx="4" cy="6" r="0.7" fill={p.muted} opacity="0.28" />
          <circle cx="15" cy="14" r="0.5" fill={p.ink} opacity="0.14" />
          <path d="M0 18 Q6 16 12 19 T22 17" fill="none" stroke={p.muted} strokeWidth="0.4" opacity="0.25" />
        </pattern>
        <pattern id={`hatch-${skin}`} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
          <line x1="0" y1="0" x2="0" y2="8" stroke={p.ink} strokeWidth="0.7" opacity="0.35" />
        </pattern>
        <filter id={`paper-${skin}`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" result="n" />
          <feColorMatrix type="saturate" values="0" />
          <feBlend in="SourceGraphic" in2="n" mode="multiply" />
        </filter>
        <radialGradient id={`fog-${skin}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={p.fog} stopOpacity="0.05" />
          <stop offset="100%" stopColor={p.fog} stopOpacity="0.55" />
        </radialGradient>
        {fantasy && (
          <>
            <filter id="world-fantasy-coast-soft" x="-8%" y="-8%" width="116%" height="116%">
              <feGaussianBlur stdDeviation="9" />
            </filter>
            <filter id="world-fantasy-fog" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="46" />
            </filter>
            <radialGradient id="world-fantasy-fog-ink" cx="50%" cy="38%" r="74%">
              <stop offset="0%" stopColor="#2a1e14" stopOpacity="0.62" />
              <stop offset="42%" stopColor="#3a2a1c" stopOpacity="0.46" />
              <stop offset="74%" stopColor="#4a3826" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#5c4630" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="world-fantasy-fog-cloud" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#241910" stopOpacity="0.72" />
              <stop offset="38%" stopColor="#342618" stopOpacity="0.46" />
              <stop offset="68%" stopColor="#4a3824" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#5c4630" stopOpacity="0" />
            </radialGradient>
            <filter id="world-fantasy-wash" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="28" />
            </filter>
            <radialGradient id="world-fantasy-vignette" cx="50%" cy="48%" r="68%">
              <stop offset="55%" stopColor="#3b2a18" stopOpacity="0" />
              <stop offset="100%" stopColor="#3b2a18" stopOpacity="0.32" />
            </radialGradient>
            <radialGradient id="world-fantasy-depth" cx="50%" cy="50%" r="62%">
              <stop offset="42%" stopColor="#6d8c8e" stopOpacity="0" />
              <stop offset="100%" stopColor="#3d5c60" stopOpacity="0.38" />
            </radialGradient>
            <linearGradient id="world-fantasy-wash-forest" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#6d7a3c" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#8a7a42" stopOpacity="0.08" />
            </linearGradient>
          </>
        )}
        {coast && <clipPath id={`land-${skin}`}><path d={coast} /></clipPath>}
        {fantasy && layout.regions.some((r) => !r.revealed) && (
          <mask id="world-fantasy-fog-mask" maskUnits="userSpaceOnUse">
            <rect width={layout.width} height={layout.height} fill="#000" />
            <g filter="url(#world-fantasy-fog)">
              {layout.regions
                .filter((r) => !r.revealed)
                .map((r) => (
                  <ellipse key={`fog-mask-${r.id}`} cx={r.x} cy={r.y} rx={248} ry={196} fill="#fff" />
                ))}
            </g>
          </mask>
        )}
      </defs>
      <rect
        width={layout.width}
        height={layout.height}
        fill={fantasy ? '#d8c49a' : skin === 'scifi' ? p.background : `url(#parchment-${skin})`}
        filter={!fantasy && painted ? `url(#paper-${skin})` : undefined}
      />
      {skin === 'scifi' && (
        <g opacity={0.28} stroke={p.road} strokeWidth={0.6}>
          {Array.from({ length: 21 }, (_, i) => (
            <line key={`gx-${i}`} x1={i * 50} y1={0} x2={i * 50} y2={layout.height} />
          ))}
          {Array.from({ length: 21 }, (_, i) => (
            <line key={`gy-${i}`} x1={0} y1={i * 50} x2={layout.width} y2={i * 50} />
          ))}
        </g>
      )}
      {skin === 'modern' && (
        <g opacity={0.18} stroke={p.ink} strokeWidth={0.5}>
          {Array.from({ length: 11 }, (_, i) => (
            <line key={`mx-${i}`} x1={i * 100} y1={0} x2={i * 100} y2={layout.height} />
          ))}
          {Array.from({ length: 11 }, (_, i) => (
            <line key={`my-${i}`} x1={0} y1={i * 100} x2={layout.width} y2={i * 100} />
          ))}
        </g>
      )}
      <g
        transform={`translate(${layout.width / 2} ${layout.height / 2}) scale(${view.k}) translate(${-layout.width / 2 + view.x} ${-layout.height / 2 + view.y})`}
        onClick={(e) => {
          if (!onMapClick) return;
          const g = e.currentTarget;
          const svg = g.ownerSVGElement;
          const ctm = g.getScreenCTM();
          if (!svg || !ctm) return;
          const pt = svg.createSVGPoint();
          pt.x = e.clientX;
          pt.y = e.clientY;
          const loc = pt.matrixTransform(ctm.inverse());
          onMapClick({ x: loc.x, y: loc.y });
        }}
      >
        {fantasy ? (
          <>
            <image href={parchmentHref} x={0} y={0} width={layout.width} height={layout.height} preserveAspectRatio="none" />
            <rect width={layout.width} height={layout.height} fill="url(#world-fantasy-sea)" />
            <rect width={layout.width} height={layout.height} fill="url(#world-fantasy-depth)" />
            {Array.from({ length: 14 }, (_, i) => (
              <path
                key={`wave-${i}`}
                d={`M 20 ${70 + i * 64} Q ${layout.width * 0.25} ${58 + i * 64} ${layout.width * 0.5} ${74 + i * 64} T ${layout.width - 20} ${66 + i * 64}`}
                fill="none"
                stroke="#3d5c60"
                strokeWidth={1.1}
                opacity={0.18}
              />
            ))}
          </>
        ) : (
          <rect width={layout.width} height={layout.height} fill={p.water} opacity={skin === 'scifi' ? 0.45 : 0.72} />
        )}
        {painted && !fantasy && <rect width={layout.width} height={layout.height} fill={`url(#hatch-${skin})`} opacity={0.55} />}
        {fantasy && coast && (
          <>
            <path d={coast} fill="#9bb6b4" opacity={0.55} filter="url(#world-fantasy-coast-soft)" />
            <path d={coast} fill="none" stroke="#d7c79a" strokeWidth={10} opacity={0.28} />
            <path d={coast} fill="none" stroke="#7ea0a4" strokeWidth={1.4} strokeDasharray="5 7" opacity={0.55} />
            <path d={coast} fill="none" stroke="#c5d5d2" strokeWidth={0.8} strokeDasharray="2 9" opacity={0.4} transform="translate(3 2)" />
            <path d={islandPath(layout.width * 0.16, layout.height * 0.78, 54, 36, 4)} fill="#e2d0a4" stroke="#3b2a18" strokeWidth={1.6} />
          </>
        )}
        {coast && (
          <>
            <path d={coast} fill={fantasy ? '#e2d0a4' : p.land} stroke={fantasy ? '#3b2a18' : p.ink} strokeWidth={painted ? (fantasy ? 2.2 : 3.2) : 1.6} />
            {painted && <path d={coast} fill="none" stroke={p.ink} strokeWidth={fantasy ? 8 : 8} opacity={fantasy ? 0.1 : 0.12} />}
          </>
        )}
        {fantasy && coast && (
          <g clipPath={`url(#land-${skin})`}>
            <image href={parchmentHref} x={0} y={0} width={layout.width} height={layout.height} preserveAspectRatio="none" />
            <ellipse cx={layout.width * 0.5} cy={layout.height * 0.52} rx={layout.width * 0.34} ry={layout.height * 0.3} fill="#c4a066" opacity={0.16} filter="url(#world-fantasy-wash)" />
            {layout.regions.map((r) => {
              const seed = hashId(r.id);
              const biome = regionBiome(r.name, seed);
              const wash =
                biome === 'forest' ? '#5f7034' : biome === 'mountain' ? '#8a6844' : biome === 'wetland' ? '#5d7a66' : '#b89258';
              return (
                <ellipse
                  key={`wash-${r.id}`}
                  cx={r.x}
                  cy={r.y}
                  rx={280}
                  ry={220}
                  fill={wash}
                  opacity={r.revealed ? 0.34 : 0.16}
                  filter="url(#world-fantasy-wash)"
                />
              );
            })}
            {terrainIcons.map((icon) => (
              <g key={icon.key} opacity={icon.opacity}>
                {icon.kind === 'mountain' && mountains(icon.x, icon.y, '#3b2a18', icon.seed)}
                {icon.kind === 'hills' && hills(icon.x, icon.y, '#3b2a18', icon.seed)}
                {icon.kind === 'forest' && forest(icon.x, icon.y, '#3b2a18', icon.seed)}
              </g>
            ))}
          </g>
        )}
        {fantasy && layout.regions.some((r) => !r.revealed) && (
          <g clipPath={`url(#land-${skin})`} pointerEvents="none" mask="url(#world-fantasy-fog-mask)">
            <rect width={layout.width} height={layout.height} fill="url(#world-fantasy-fog-ink)" />
            {layout.regions
              .filter((r) => !r.revealed)
              .flatMap((r, i) => [
                <ellipse key={`fog-cloud-${r.id}`} cx={r.x} cy={r.y} rx={250} ry={190} fill="url(#world-fantasy-fog-cloud)" />,
                <ellipse
                  key={`fog-cloud-b-${r.id}`}
                  cx={r.x + (i % 2 === 0 ? 46 : -38)}
                  cy={r.y + (i % 2 === 0 ? -28 : 34)}
                  rx={168}
                  ry={124}
                  fill="url(#world-fantasy-fog-cloud)"
                  opacity={0.85}
                />,
                <ellipse
                  key={`fog-cloud-c-${r.id}`}
                  cx={r.x + (i % 2 === 0 ? -52 : 40)}
                  cy={r.y + 22}
                  rx={132}
                  ry={98}
                  fill="#241910"
                  opacity={0.28}
                  filter="url(#world-fantasy-fog)"
                />,
              ])}
          </g>
        )}
        {(drawnRivers.length ? drawnRivers : riverPts.length >= 2 ? [{ id: 'river-main', points: riverPts, width: 3.2, name: '' }] : []).map((river) =>
          river.points.length >= 2 ? (
            <g key={river.id}>
              <path d={catmullPath(river.points)} fill="none" stroke="#c4b48a" strokeWidth={Math.max(8, river.width * 3.4)} strokeLinecap="round" opacity={0.55} />
              <path d={catmullPath(river.points)} fill="none" stroke="#2f5558" strokeWidth={Math.max(3.2, river.width * 1.6)} strokeLinecap="round" opacity={0.92} />
            </g>
          ) : null
        )}
        {(layout.lakes ?? []).map((lake, i) =>
          lake.length > 2 ? (
            <path
              key={`lake-${i}`}
              d={`${lake.map((p, n) => `${n === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')} Z`}
              fill="#6f8f90"
              opacity={0.7}
            />
          ) : null
        )}
        <g clipPath={coast ? `url(#land-${skin})` : undefined}>
        {(layout.geoRoads ?? [])
          .filter((road) => road.group !== 'trade')
          .slice(0, 10)
          .map((road) =>
          road.points.length >= 2 ? (
            <path
              key={road.id}
              d={catmullPath(road.points)}
              fill="none"
              stroke={fantasy ? '#6a4220' : p.road}
              strokeWidth={fantasy ? 1.15 : 2.2}
              opacity={0.28}
            />
          ) : null
        )}
        {(layout.geoRoads ?? [])
          .filter((road) => road.group === 'trade')
          .map((road) => {
            if (road.points.length < 2) return null;
            const crossings = riverCrossings(road.points, layout.rivers ?? []);
            return (
              <g key={road.id} data-testid="world-trade-road">
                {road.points.slice(1).map((pt, i) => {
                  const prev = road.points[i]!;
                  const mid = { x: (prev.x + pt.x) / 2, y: (prev.y + pt.y) / 2 };
                  const fogged = roadPointFogged(mid, layout.regions);
                  return (
                    <path
                      key={`${road.id}-${i}`}
                      d={`M ${prev.x.toFixed(1)} ${prev.y.toFixed(1)} L ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`}
                      fill="none"
                      stroke={fantasy ? '#5a3818' : p.road}
                      strokeWidth={fantasy ? 1.7 : 2.4}
                      strokeDasharray="5 4"
                      strokeLinecap="round"
                      opacity={fogged ? 0.28 : 0.78}
                    />
                  );
                })}
                {crossings.map((hit, i) => (
                  <g key={`${road.id}-ford-${i}`} opacity={roadPointFogged(hit, layout.regions) ? 0.3 : 0.9}>
                    <path d={`M ${hit.x - 4} ${hit.y - 2.2} H ${hit.x + 4} M ${hit.x - 4} ${hit.y + 2.2} H ${hit.x + 4}`} stroke="#3b2a18" strokeWidth={1.1} />
                    <path d={`M ${hit.x - 3.2} ${hit.y - 2.2} V ${hit.y + 2.2} M ${hit.x + 3.2} ${hit.y - 2.2} V ${hit.y + 2.2}`} stroke="#3b2a18" strokeWidth={0.8} />
                  </g>
                ))}
              </g>
            );
          })}
        </g>
        {(layout.borders ?? []).slice(0, 40).map((border) =>
          border.points.length >= 2 ? (
            <path
              key={border.id}
              d={catmullPath(border.points)}
              fill="none"
              stroke={fantasy ? '#5a3a22' : p.ink}
              strokeWidth={1.1}
              strokeDasharray="4 5"
              opacity={0.45}
            />
          ) : null
        )}
        {fantasy && forest(layout.width * 0.16, layout.height * 0.78, '#3b2a18', 7)}
        {fantasy && (
          <g pointerEvents="none" opacity={0.92}>
            <FantasyStamp id="stamp-sea-monster" x={48} y={layout.height - 168} w={148} h={98} blend="multiply" />
          </g>
        )}
        {layout.roads.map((r) => {
          const a = regionName(r.from);
          const b = regionName(r.to);
          if (!a || !b) return null;
          const mx = (a.x + b.x) / 2 + (a.y - b.y) * 0.12;
          const my = (a.y + b.y) / 2 + (b.x - a.x) * 0.12;
          if (fantasy && !roadStaysOnLand(a, b, mx, my, coastRings)) return null;
          return (
            <path
              key={`${r.from}-${r.to}`}
              d={`M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`}
              fill="none"
              stroke={fantasy ? '#6a4220' : p.road}
              strokeWidth={skin === 'scifi' ? 2 : fantasy ? 2.3 : 3.2}
              strokeDasharray={r.known ? (fantasy ? '8 7' : undefined) : '10 8'}
              opacity={r.known ? 0.92 : 0.4}
            />
          );
        })}
        {layout.regions.map((r, i) => {
          const label = r.revealed ? r.name : 'Unknown';
          const size = { w: Math.max(70, label.length * 11), h: 24 };
          const planned = fantasy ? regionLabelAt.get(r.id) : { x: r.x, y: r.y - 28, w: size.w, h: size.h };
          const at = planned ?? { x: r.x, y: r.y - 28 };
          return (
            <g key={r.id} onClick={() => onPick(r.id)} opacity={r.revealed ? 1 : 0.82}>
              {r.revealed && skin === 'gothic' && mountains(r.x - 46, r.y + 8, p.ink, i + 1)}
              {r.revealed && skin === 'gothic' && forest(r.x + 42, r.y + 16, p.ink, i + 4)}
              {r.revealed && skin === 'scifi' && (
                <circle cx={r.x} cy={r.y} r={54} fill="none" stroke={p.accent} strokeWidth={1} opacity={0.45} />
              )}
              {!fantasy && (
                <circle
                  cx={r.x}
                  cy={r.y}
                  r={r.revealed ? 18 : 14}
                  fill={r.current ? p.accent : p.land}
                  stroke={r.current ? p.accent : p.ink}
                  strokeWidth={r.current ? 3 : 1.4}
                />
              )}
              {fantasy && <circle cx={r.x} cy={r.y} r={22} fill="transparent" />}
              {fantasy && planned && (
                <rect
                  x={at.x - size.w / 2}
                  y={at.y - 18}
                  width={size.w}
                  height={24}
                  rx={5}
                  fill="#ead7ad"
                  fillOpacity={0.78}
                />
              )}
              {(!fantasy || planned) && (
              <text
                x={at.x}
                y={at.y}
                textAnchor="middle"
                fill={r.revealed ? (fantasy ? '#3a2412' : p.label) : p.muted}
                fontSize={fantasy ? 22 : 20}
                fontWeight={600}
                stroke={fantasy ? '#ead7ad' : undefined}
                strokeWidth={fantasy ? 5 : 0}
                paintOrder="stroke"
              >
                {label}
              </text>
              )}
              {!r.revealed && !fantasy && <circle cx={r.x} cy={r.y} r={92} fill={`url(#fog-${skin})`} opacity={1} />}
            </g>
          );
        })}
        {layout.settlements.map((s) => {
          const size = { w: Math.max(64, s.name.length * 8.4), h: 20 };
          const planned = fantasy ? settlementLabelAt.get(s.id) : null;
          const at = planned ?? { x: s.x, y: s.y + 52 };
          return (
            <g key={s.id} onClick={() => onPick(s.id)} data-fog={s.fog} opacity={s.fog === 'visited' ? 1 : 0.92}>
              <circle cx={s.x} cy={s.y} r={28} fill="transparent" />
              {fantasy && stampFitsLand(s.x - settlementStamp(s.kind).w / 2, s.y - settlementStamp(s.kind).h / 2, settlementStamp(s.kind).w, settlementStamp(s.kind).h, coastRings, 2) ? (
                <InkedSettlement x={s.x} y={s.y} kind={s.kind} ink="#3b2a18" />
              ) : !fantasy && (s.kind === 'city' || s.kind === 'fort') ? (
                <g>
                  <rect x={s.x - 10} y={s.y - 8} width={20} height={14} fill={s.fog === 'visited' ? p.visited : p.muted} stroke={p.ink} strokeWidth={1.4} />
                  <polygon points={`${s.x - 12},${s.y - 8} ${s.x},${s.y - 18} ${s.x + 12},${s.y - 8}`} fill={p.road} stroke={p.ink} strokeWidth={1} />
                </g>
              ) : (
                <g>
                  <rect x={s.x - 7} y={s.y - 5} width={14} height={10} fill={s.fog === 'visited' ? p.visited : p.muted} stroke={p.ink} strokeWidth={1.2} />
                  <polygon points={`${s.x - 8},${s.y - 5} ${s.x},${s.y - 12} ${s.x + 8},${s.y - 5}`} fill={p.road} opacity={0.85} />
                </g>
              )}
              {fantasy && (
                <rect
                  x={at.x - size.w / 2}
                  y={at.y - 15}
                  width={size.w}
                  height={20}
                  rx={4}
                  fill="#ead7ad"
                  fillOpacity={0.82}
                />
              )}
              <text
                x={at.x}
                y={at.y}
                textAnchor="middle"
                fill={s.fog === 'visited' ? (fantasy ? '#3a2412' : p.label) : p.muted}
                fontSize={fantasy ? 16 : 15}
                stroke={fantasy ? '#ead7ad' : undefined}
                strokeWidth={fantasy ? 4.2 : 0}
                paintOrder="stroke"
              >
                {s.name}
              </text>
            </g>
          );
        })}
        <MapMarkerLayer markers={markers} selectedId={selectedMarkerId} onSelect={onMarkerPick} />
        {layout.marker && (
          <g data-testid="world-map-marker">
            {fantasy ? (
              <>
                <circle cx={layout.marker.x} cy={layout.marker.y} r={16} fill="#c43424" stroke="#461e10" strokeWidth={1.6} />
                <circle cx={layout.marker.x} cy={layout.marker.y} r={5.5} fill="#ffe296" />
              </>
            ) : (
              <>
                <circle cx={layout.marker.x} cy={layout.marker.y} r={13} fill="none" stroke={p.accent} strokeWidth={4} />
                <circle cx={layout.marker.x} cy={layout.marker.y} r={5} fill={p.accent} />
              </>
            )}
          </g>
        )}
        {picked && (() => {
          const node = layout.settlements.find((s) => s.id === picked) ?? layout.regions.find((r) => r.id === picked);
          if (!node) return null;
          return <circle cx={node.x} cy={node.y} r={26} fill="none" stroke={p.accent} strokeWidth={2.4} />;
        })()}
        {fantasy && coastRing.length > 0 && (
          <g pointerEvents="none">
            {coastRings.flatMap((ring) => ring.filter((_, i) => i % 7 === 0)).map((p, i) => {
              const dx = p.x - layout.width / 2;
              const dy = p.y - layout.height / 2;
              const len = Math.hypot(dx, dy) || 1;
              return (
                <line
                  key={`hatch-${i}`}
                  x1={p.x + (dx / len) * 3}
                  y1={p.y + (dy / len) * 3}
                  x2={p.x + (dx / len) * (8 + (i % 3) * 2)}
                  y2={p.y + (dy / len) * (8 + (i % 3) * 2)}
                  stroke="#2c3c3e"
                  strokeWidth={0.8}
                  opacity={0.28}
                />
              );
            })}
            <path d={coast} fill="none" stroke="#2c1c10" strokeWidth={1.7} opacity={0.9} />
          </g>
        )}
      </g>
      {fantasy && (
        <g pointerEvents="none">
          <rect width={layout.width} height={layout.height} fill="url(#world-fantasy-vignette)" />
          <FantasyStamp id="ornament-corner" x={18} y={18} w={92} h={92} />
          <g transform={`translate(${layout.width} 0) scale(-1 1)`}>
            <FantasyStamp id="ornament-corner" x={18} y={18} w={92} h={92} />
          </g>
          <g transform={`translate(0 ${layout.height}) scale(1 -1)`}>
            <FantasyStamp id="ornament-corner" x={18} y={18} w={92} h={92} />
          </g>
          <g transform={`translate(${layout.width} ${layout.height}) scale(-1 -1)`}>
            <FantasyStamp id="ornament-corner" x={18} y={18} w={92} h={92} />
          </g>
          <FantasyStamp id="ornament-compass" x={layout.width - 148} y={layout.height - 148} w={118} h={118} />
          <rect x={14} y={14} width={layout.width - 28} height={layout.height - 28} fill="none" stroke="#3b2a18" strokeWidth={2.4} />
          <rect x={22} y={22} width={layout.width - 44} height={layout.height - 44} fill="none" stroke="#3b2a18" strokeWidth={1} opacity={0.7} />
        </g>
      )}
    </svg>
  );
};
