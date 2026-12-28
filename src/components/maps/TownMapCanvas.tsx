import React from 'react';
import { plotsForTown, townBuildingFront, type TownLayout } from '@/game/townLayoutGenerator';
import { MAP_SKIN_PALETTE, type MapSkinId } from '@/game/mapSkin';
import { fantasyMapAssetUrl } from '@/data/fantasyMapAssets';
import { catmullRom, hash01, pickClearLabel, polylinePath, type LabelBox } from '@/game/fantasyCartography';
import type { PlayerMapMarker } from '@/game/mapMarkers';
import { FantasyMapDefs, FantasyStamp, useFantasyMapArt, useRasterTexture } from './fantasyMapArt';
import { MapMarkerLayer } from './MapMarkerLayer';
import { svgMapPoint } from './mapClick';

interface Props {
  town: TownLayout;
  skin: MapSkinId;
  markers?: PlayerMapMarker[];
  selectedMarkerId?: string | null;
  onMarkerPick?: (id: string) => void;
  onMapClick?: (point: { x: number; y: number }) => void;
}

function boxScale(b: TownLayout['buildings'][number]) {
  const sx = b.footprint.width / Math.max(0.01, b.footprint.maxX - b.footprint.minX);
  const sy = b.footprint.height / Math.max(0.01, b.footprint.maxY - b.footprint.minY);
  return { sx, sy };
}

function streetPath(points: Array<[number, number]>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0]![0]} ${points[0]![1]}`;
  if (points.length === 2) {
    const [a, b] = points;
    const mx = (a![0] + b![0]) / 2 + (a![1] - b![1]) * 0.08;
    const my = (a![1] + b![1]) / 2 + (b![0] - a![0]) * 0.08;
    return `M ${a![0]} ${a![1]} Q ${mx} ${my} ${b![0]} ${b![1]}`;
  }
  let d = `M ${points[0]![0]} ${points[0]![1]}`;
  for (let i = 1; i < points.length - 1; i++) {
    const cx = points[i]![0];
    const cy = points[i]![1];
    const nx = (points[i]![0] + points[i + 1]![0]) / 2;
    const ny = (points[i]![1] + points[i + 1]![1]) / 2;
    d += ` Q ${cx} ${cy} ${nx} ${ny}`;
  }
  const last = points[points.length - 1]!;
  d += ` T ${last[0]} ${last[1]}`;
  return d;
}

function curvePoints(points: Array<[number, number]>): Array<{ x: number; y: number }> {
  return catmullRom(
    points.map(([x, y]) => ({ x, y })),
    12,
    false
  );
}

function segmentHit(
  a1: { x: number; y: number },
  a2: { x: number; y: number },
  b1: { x: number; y: number },
  b2: { x: number; y: number }
): { x: number; y: number } | null {
  const den = (a1.x - a2.x) * (b1.y - b2.y) - (a1.y - a2.y) * (b1.x - b2.x);
  if (Math.abs(den) < 1e-4) return null;
  const t = ((a1.x - b1.x) * (b1.y - b2.y) - (a1.y - b1.y) * (b1.x - b2.x)) / den;
  const u = ((a1.x - b1.x) * (a1.y - a2.y) - (a1.y - b1.y) * (a1.x - a2.x)) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: a1.x + t * (a2.x - a1.x), y: a1.y + t * (a2.y - a1.y) };
}

function riverSide(point: { x: number; y: number }, river: Array<{ x: number; y: number }>): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < river.length - 1; i++) {
    const a = river[i]!;
    const b = river[i + 1]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / len2));
    const px = a.x + dx * t;
    const py = a.y + dy * t;
    const d = Math.hypot(point.x - px, point.y - py);
    if (d < bestD) {
      bestD = d;
      best = dx * (point.y - a.y) - dy * (point.x - a.x);
    }
  }
  return best;
}

function riverRoadCrossings(
  streets: TownLayout['streets'],
  river: Array<[number, number]>
): Array<{ x: number; y: number; angle: number }> {
  const riverPts = curvePoints(river);
  const hits: Array<{ x: number; y: number; angle: number }> = [];
  for (const street of streets) {
    const road = curvePoints(street.points);
    for (let i = 0; i < road.length - 1; i++) {
      const a1 = road[i]!;
      const a2 = road[i + 1]!;
      for (let r = 0; r < riverPts.length - 1; r++) {
        const b1 = riverPts[r]!;
        const b2 = riverPts[r + 1]!;
        const hit = segmentHit(a1, a2, b1, b2);
        if (!hit) continue;
        const rdx = a2.x - a1.x;
        const rdy = a2.y - a1.y;
        const vdx = b2.x - b1.x;
        const vdy = b2.y - b1.y;
        const cross = Math.abs(rdx * vdy - rdy * vdx);
        const denom = Math.hypot(rdx, rdy) * Math.hypot(vdx, vdy) || 1;
        if (cross / denom < 0.42) continue;
        const before = road[Math.max(0, i - 3)]!;
        const after = road[Math.min(road.length - 1, i + 4)]!;
        if (riverSide(before, riverPts) * riverSide(after, riverPts) >= 0) continue;
        hits.push({ x: hit.x, y: hit.y, angle: (Math.atan2(rdy, rdx) * 180) / Math.PI });
      }
    }
  }
  return hits.filter((hit, i, all) => all.findIndex((other) => Math.hypot(other.x - hit.x, other.y - hit.y) < 12) === i);
}

function hitsBuilding(town: TownLayout, x: number, y: number, pad = 3): boolean {
  return town.buildings.some(
    (b) => x > b.x - pad && x < b.x + b.footprint.width + pad && y > b.y - pad && y < b.y + b.footprint.height + pad
  );
}

function hitsRoad(town: TownLayout, x: number, y: number, pad: number): boolean {
  return town.streets.some((street) => {
    const road = curvePoints(street.points);
    const width = street.kind === 'main' ? 10.4 : 7.2;
    return distToTownLine(x, y, road) < width / 2 + pad;
  });
}

function distToTownLine(x: number, y: number, points: Array<{ x: number; y: number }>): number {
  if (!points.length) return Infinity;
  let best = Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / len2));
    best = Math.min(best, Math.hypot(x - (a.x + dx * t), y - (a.y + dy * t)));
  }
  return best;
}

function hitsRiver(town: TownLayout, x: number, y: number, pad: number): boolean {
  if (!town.river?.length) return false;
  return distToTownLine(x, y, curvePoints(town.river)) < 8 + pad;
}

function hitsPlot(
  plots: Array<{ x: number; y: number; w: number; h: number }>,
  x: number,
  y: number,
  pad: number
): boolean {
  return plots.some((plot) => x > plot.x - pad && x < plot.x + plot.w + pad && y > plot.y - pad && y < plot.y + plot.h + pad);
}

function hitsBridge(
  crossings: Array<{ x: number; y: number }>,
  x: number,
  y: number,
  pad: number
): boolean {
  return crossings.some((hit) => Math.hypot(hit.x - x, hit.y - y) < 10 + pad);
}

function propBlocked(
  town: TownLayout,
  plots: Array<{ x: number; y: number; w: number; h: number }>,
  crossings: Array<{ x: number; y: number }>,
  x: number,
  y: number,
  pad: number
): boolean {
  return (
    hitsBuilding(town, x, y, pad) ||
    hitsRoad(town, x, y, pad) ||
    hitsRiver(town, x, y, pad) ||
    hitsPlot(plots, x, y, pad) ||
    hitsBridge(crossings, x, y, pad)
  );
}

function townJunctions(town: TownLayout): Array<{ x: number; y: number; w: number }> {
  const hits: Array<{ x: number; y: number; w: number }> = [];
  for (let i = 0; i < town.streets.length; i++) {
    const a = town.streets[i]!;
    const aPts = curvePoints(a.points);
    for (let j = i + 1; j < town.streets.length; j++) {
      const b = town.streets[j]!;
      const bPts = curvePoints(b.points);
      const width = Math.max(streetWidth(a.kind, true), streetWidth(b.kind, true));
      for (const p of aPts) {
        if (distToTownLine(p.x, p.y, bPts) < 3.4) hits.push({ x: p.x, y: p.y, w: width });
      }
      for (const p of bPts) {
        if (distToTownLine(p.x, p.y, aPts) < 3.4) hits.push({ x: p.x, y: p.y, w: width });
      }
    }
  }
  return hits.filter((hit, i, all) => all.findIndex((other) => Math.hypot(other.x - hit.x, other.y - hit.y) < 8) === i);
}

function streetWidth(kind: TownLayout['streets'][number]['kind'], fantasy: boolean): number {
  if (kind === 'main') return fantasy ? 10.4 : 9;
  return fantasy ? 7.2 : 5;
}

function roofTone(role: string): { tile: string; shade: string; ridge: string } {
  const key = role.toLowerCase();
  if (/\b(inn|tavern)\b/.test(key)) return { tile: '#b56a45', shade: '#8d4e32', ridge: '#3b2a18' };
  if (/\b(shop|guild)\b/.test(key)) return { tile: '#c07a52', shade: '#8f5436', ridge: '#3b2a18' };
  if (/\b(smith|smithy|forge)\b/.test(key)) return { tile: '#8a7460', shade: '#5e4c3c', ridge: '#2c1c10' };
  if (/\b(temple|chapel|shrine)\b/.test(key)) return { tile: '#b7a57a', shade: '#8a7a58', ridge: '#3b2a18' };
  if (/\b(keep|manor|hall|castle)\b/.test(key)) return { tile: '#c2b48a', shade: '#8f8160', ridge: '#3b2a18' };
  if (/\b(cottage|hut)\b/.test(key)) return { tile: '#c4a46a', shade: '#9a7a42', ridge: '#3b2a18' };
  return { tile: '#c9a45c', shade: '#9a7840', ridge: '#3b2a18' };
}

function InkedRoof({
  box,
  role,
}: {
  box: { x: number; y: number; w: number; h: number };
  role: string;
}) {
  const tone = roofTone(role);
  const horiz = box.w >= box.h;
  const ridge = horiz
    ? { x1: box.x + box.w * 0.12, y1: box.y + box.h * 0.5, x2: box.x + box.w * 0.88, y2: box.y + box.h * 0.5 }
    : { x1: box.x + box.w * 0.5, y1: box.y + box.h * 0.12, x2: box.x + box.w * 0.5, y2: box.y + box.h * 0.88 };
  return (
    <g>
      <rect x={box.x} y={box.y} width={box.w} height={box.h} fill={tone.tile} />
      {horiz ? (
        <>
          <polygon points={`${box.x},${box.y} ${box.x + box.w},${box.y} ${box.x + box.w},${box.y + box.h * 0.5} ${box.x},${box.y + box.h * 0.5}`} fill={tone.shade} opacity={0.38} />
          <polygon points={`${box.x},${box.y + box.h * 0.5} ${box.x + box.w},${box.y + box.h * 0.5} ${box.x + box.w},${box.y + box.h} ${box.x},${box.y + box.h}`} fill="#f0e0b8" opacity={0.16} />
        </>
      ) : (
        <>
          <polygon points={`${box.x},${box.y} ${box.x + box.w * 0.5},${box.y} ${box.x + box.w * 0.5},${box.y + box.h} ${box.x},${box.y + box.h}`} fill={tone.shade} opacity={0.38} />
          <polygon points={`${box.x + box.w * 0.5},${box.y} ${box.x + box.w},${box.y} ${box.x + box.w},${box.y + box.h} ${box.x + box.w * 0.5},${box.y + box.h}`} fill="#f0e0b8" opacity={0.16} />
        </>
      )}
      <line x1={ridge.x1} y1={ridge.y1} x2={ridge.x2} y2={ridge.y2} stroke={tone.ridge} strokeWidth={0.7} />
      <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="none" stroke="#2c1c10" strokeWidth={0.85} />
    </g>
  );
}

function footprintBoxes(b: TownLayout['buildings'][number]) {
  const { sx, sy } = boxScale(b);
  return b.footprint.boxes.map((box) => ({
    x: b.x + box.x * sx,
    y: b.y + box.y * sy,
    w: box.w * sx,
    h: box.h * sy,
  }));
}

function MeadowTree({ x, y, r, seed }: { x: number; y: number; r: number; seed: number }) {
  const lobes = 6 + Math.floor(hash01(seed) * 3);
  return (
    <g>
      <ellipse cx={x + 1.4} cy={y + 1.8} rx={r * 0.92} ry={r * 0.7} fill="#2a1a0c" opacity={0.28} />
      {Array.from({ length: lobes }, (_, i) => {
        const a = (i / lobes) * Math.PI * 2 + hash01(seed + i);
        const d = r * 0.38;
        return (
          <circle
            key={i}
            cx={x + Math.cos(a) * d}
            cy={y + Math.sin(a) * d * 0.86}
            r={r * (0.42 + hash01(seed + i + 3) * 0.12)}
            fill={i % 2 === 0 ? '#6d7a42' : '#7d8a4c'}
            stroke="#3f4a28"
            strokeWidth={0.25}
          />
        );
      })}
      <circle cx={x - r * 0.12} cy={y - r * 0.16} r={r * 0.38} fill="#93a05a" opacity={0.85} />
    </g>
  );
}

/** Town map whose building roofs are the blueprint ground-floor footprints. */
export const TownMapCanvas: React.FC<Props> = ({ town, skin, markers = [], selectedMarkerId, onMarkerPick, onMapClick }) => {
  const p = MAP_SKIN_PALETTE[skin];
  const fantasy = skin === 'fantasy';
  const painted = skin === 'fantasy' || skin === 'gothic';
  useFantasyMapArt(fantasy);
  const grassHref = useRasterTexture(fantasyMapAssetUrl('grass'), town.width * 4, town.height * 4, fantasy);
  const plots = plotsForTown(town);
  const streetKeepouts: LabelBox[] = town.streets.flatMap((street) => {
    const pad = street.kind === 'main' ? 8 : street.kind === 'lane' ? 6.2 : 5;
    return street.points.map(([x, y]) => ({ x: x - pad, y: y - pad, w: pad * 2, h: pad * 2 }));
  });
  const occupied: LabelBox[] = [
    ...plots.map((plot) => ({ x: plot.x - 3, y: plot.y - 3, w: plot.w + 6, h: plot.h + 6 })),
    ...town.buildings.map((b) => ({ x: b.x, y: b.y, w: b.footprint.width, h: b.footprint.height })),
    ...streetKeepouts,
  ];
  const framePad = 16;
  const clampLabel = (c: { x: number; y: number }, size: { w: number; h: number }) => ({
    x: Math.max(framePad + size.w / 2, Math.min(town.width - framePad - size.w / 2, c.x)),
    y: Math.max(framePad + size.h / 2, Math.min(town.height - framePad - size.h / 2, c.y)),
  });
  const placedLabels: LabelBox[] = [];
  const riverPath = town.river ? polylinePath(town.river) : '';
  const riverCrossings = town.river ? riverRoadCrossings(town.streets, town.river) : [];
  return (
    <svg
      viewBox={`0 0 ${town.width} ${town.height}`}
      onClick={(e) => {
        if (!onMapClick) return;
        const point = svgMapPoint(e.currentTarget, e.clientX, e.clientY);
        if (point) onMapClick(point);
      }}
      className="h-full w-full"
      data-testid="town-map-canvas"
      data-skin={skin}
      style={{ background: p.background, fontFamily: p.font }}
      role="img"
      aria-label={`${town.name} town map`}
    >
      <defs>
        {fantasy && <FantasyMapDefs prefix="town-fantasy" cobble={11} parchment={160} />}
        <pattern id={`town-ground-${skin}`} width="10" height="10" patternUnits="userSpaceOnUse">
          <rect width="10" height="10" fill={p.land} />
          <circle cx="2" cy="3" r="0.5" fill={p.muted} opacity="0.25" />
          <circle cx="7" cy="8" r="0.4" fill={p.ink} opacity="0.12" />
        </pattern>
        <pattern id={`cobble-${skin}`} width="6" height="6" patternUnits="userSpaceOnUse">
          <rect width="6" height="6" fill={p.road} opacity="0.35" />
          <rect x="0.4" y="0.4" width="2.4" height="2.2" fill={p.muted} opacity="0.35" />
          <rect x="3.1" y="3.2" width="2.3" height="2.1" fill={p.ink} opacity="0.12" />
        </pattern>
        {fantasy && (
          <>
            <clipPath id="town-fantasy-frame">
              <rect x={6} y={6} width={town.width - 12} height={town.height - 12} />
            </clipPath>
            <filter id="town-fantasy-soft-road" x="-10%" y="-10%" width="120%" height="120%">
              <feGaussianBlur stdDeviation="1.1" />
            </filter>
            <filter id="town-fantasy-ground-shade" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="1.8" />
            </filter>
            <radialGradient id="town-fantasy-vignette" cx="50%" cy="48%" r="70%">
              <stop offset="58%" stopColor="#3b2a18" stopOpacity="0" />
              <stop offset="100%" stopColor="#3b2a18" stopOpacity="0.28" />
            </radialGradient>
          </>
        )}
      </defs>
      <rect width={town.width} height={town.height} fill={fantasy ? '#c5b48a' : `url(#town-ground-${skin})`} />
      {fantasy && (
        <image href={grassHref} x={0} y={0} width={town.width} height={town.height} preserveAspectRatio="none" opacity={0.96} />
      )}
      {fantasy &&
        Array.from({ length: 9 }, (_, i) => (
          <ellipse
            key={`dirt-${i}`}
            cx={18 + hash01(i + 4) * (town.width - 36)}
            cy={16 + hash01(i + 8) * (town.height - 32)}
            rx={16 + hash01(i) * 18}
            ry={10 + hash01(i + 2) * 12}
            fill="#b89a68"
            opacity={0.18}
          />
        ))}
      {town.river && fantasy && (
        <g clipPath="url(#town-fantasy-frame)">
          <path d={riverPath} fill="none" stroke="#c4b48a" strokeWidth={12} strokeLinecap="round" opacity={0.7} />
          <path d={riverPath} fill="none" stroke="#5f8684" strokeWidth={6.4} strokeLinecap="round" />
          <path d={riverPath} fill="none" stroke="#d5e0d4" strokeWidth={1.1} strokeLinecap="round" opacity={0.35} />
        </g>
      )}
      {town.river && !fantasy && (
        <polyline
          points={town.river.map(([x, y]) => `${x},${y}`).join(' ')}
          fill="none"
          stroke={p.water}
          strokeWidth={12}
          strokeLinecap="round"
        />
      )}
      {town.walls && (
        <polygon
          points={town.walls.map(([x, y]) => `${x},${y}`).join(' ')}
          fill="none"
          stroke={fantasy ? '#6a5340' : p.ink}
          strokeWidth={fantasy ? 3.4 : 3.4}
        />
      )}
      {fantasy && (
        <ellipse cx={town.width / 2} cy={town.height / 2} rx={town.width * 0.07} ry={town.height * 0.065} fill="url(#town-fantasy-cobbles)" opacity={0.95} />
      )}
      {(() => {
        const streetDraws = town.streets.map((s) => ({
          id: s.id,
          d: fantasy ? polylinePath(s.points) : streetPath(s.points),
          width: streetWidth(s.kind, fantasy),
        }));
        const junctions = fantasy ? townJunctions(town) : [];
        return (
          <g>
            {streetDraws.map((s) => (
              <g key={`road-border-${s.id}`}>
                {fantasy && (
                  <path
                    d={s.d}
                    fill="none"
                    stroke="#cbb892"
                    strokeWidth={s.width + 3.4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={0.5}
                    filter="url(#town-fantasy-soft-road)"
                  />
                )}
                <path
                  d={s.d}
                  fill="none"
                  stroke={fantasy ? '#7a6544' : painted ? `url(#cobble-${skin})` : p.road}
                  strokeWidth={s.width + 1.3}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            ))}
            {junctions.map((hit, i) => (
              <circle
                key={`junc-border-${i}`}
                cx={hit.x}
                cy={hit.y}
                r={(hit.w + 1.3) / 2}
                fill={fantasy ? '#7a6544' : p.road}
              />
            ))}
            {streetDraws.map((s) => (
              <path
                key={`road-fill-${s.id}`}
                d={s.d}
                fill="none"
                stroke={fantasy ? 'url(#town-fantasy-cobbles)' : p.road}
                strokeWidth={s.width}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={fantasy ? 1 : 0.85}
              />
            ))}
            {junctions.map((hit, i) => (
              <circle
                key={`junc-fill-${i}`}
                cx={hit.x}
                cy={hit.y}
                r={hit.w / 2}
                fill={fantasy ? 'url(#town-fantasy-cobbles)' : p.road}
                opacity={fantasy ? 1 : 0.85}
              />
            ))}
          </g>
        );
      })()}
      {fantasy &&
        riverCrossings.map((hit, i) => (
          <g key={`bridge-${i}`} transform={`rotate(${hit.angle} ${hit.x} ${hit.y})`}>
            <rect x={hit.x - 7} y={hit.y - 4.2} width={14} height={8.4} rx={0.6} fill="#8a6238" stroke="#3b2a18" strokeWidth={0.55} />
            <rect x={hit.x - 5.6} y={hit.y - 2.8} width={11.2} height={5.6} fill="#c4a066" />
          </g>
        ))}
      {fantasy &&
        plots.map((plot) => (
          <g key={plot.id} data-plot={plot.id}>
            <rect x={plot.x + 1.1} y={plot.y + 1.3} width={plot.w} height={plot.h} fill="#2a1a0c" opacity={0.16} />
            <rect x={plot.x} y={plot.y} width={plot.w} height={plot.h} fill="#e4d4a8" opacity={0.9} />
            <rect
              x={plot.x}
              y={plot.y}
              width={plot.w}
              height={plot.h}
              fill="none"
              stroke="#6a5340"
              strokeWidth={0.8}
              strokeDasharray="2.4 1.7"
            />
            <text
              x={plot.x + plot.w / 2}
              y={plot.y + plot.h / 2 + 1.2}
              textAnchor="middle"
              fill="#5a3e22"
              fontSize={3.1}
              stroke="#efe2c0"
              strokeWidth={0.8}
              paintOrder="stroke"
            >
              Empty Plot
            </text>
            <path
              d={`M ${plot.x - 1.6} ${plot.y - 1.4} H ${plot.x + plot.w + 1.6} M ${plot.x - 1.6} ${plot.y + plot.h + 1.4} H ${plot.x + plot.w + 1.6} M ${plot.x - 1.4} ${plot.y - 1.4} V ${plot.y + plot.h + 1.4} M ${plot.x + plot.w + 1.4} ${plot.y - 1.4} V ${plot.y + plot.h + 1.4}`}
              fill="none"
              stroke="#5d6e34"
              strokeWidth={1.15}
              opacity={0.62}
            />
          </g>
        ))}
      {fantasy &&
        Array.from({ length: 46 }, (_, i) => {
          const x = 10 + hash01(i + 3) * (town.width - 24);
          const y = 10 + hash01(i + 11) * (town.height - 24);
          const r = 3.4 + hash01(i) * 2.6;
          if (propBlocked(town, plots, riverCrossings, x, y, r + 1.4)) return null;
          return <MeadowTree key={`tree-${i}`} x={x} y={y} r={r} seed={i + 20} />;
        })}
      {fantasy && !propBlocked(town, plots, riverCrossings, town.width / 2, town.height / 2, 10) && (
        <g filter="url(#town-fantasy-cast)">
          <FantasyStamp id="prop-well" x={town.width / 2 - 8} y={town.height / 2 - 8} w={16} h={16} />
        </g>
      )}
      {fantasy && !propBlocked(town, plots, riverCrossings, town.width / 2 + 18, town.height / 2 + 11, 6) && (
        <FantasyStamp id="prop-barrels" x={town.width / 2 + 14} y={town.height / 2 + 7} w={9} h={8} />
      )}
      {fantasy && !propBlocked(town, plots, riverCrossings, town.width / 2 - 20, town.height / 2 + 13, 6) && (
        <FantasyStamp id="prop-barrels" x={town.width / 2 - 24} y={town.height / 2 + 10} w={8} h={7} />
      )}
      {fantasy && !propBlocked(town, plots, riverCrossings, town.width / 2 + 23, town.height / 2 - 8, 8) && (
        <g opacity={0.92}>
          <rect x={town.width / 2 + 18} y={town.height / 2 - 12} width={11} height={6.2} rx={0.6} fill="#9a6238" stroke="#3b2a18" strokeWidth={0.35} />
          <rect x={town.width / 2 + 19.2} y={town.height / 2 - 11.2} width={8.6} height={4.4} fill="#c4a066" />
          <circle cx={town.width / 2 + 20.4} cy={town.height / 2 - 5.2} r={1.3} fill="#3b2a18" />
          <circle cx={town.width / 2 + 26.6} cy={town.height / 2 - 5.2} r={1.3} fill="#3b2a18" />
        </g>
      )}
      {fantasy && !propBlocked(town, plots, riverCrossings, town.width - 39, town.height - 35, 12) && (
        <FantasyStamp id="prop-garden" x={town.width - 50} y={town.height - 46} w={22} h={22} opacity={0.7} />
      )}
      {town.buildings.filter((b) => b.state !== 'destroyed').map((b) => {
        const ruined = b.state === 'ruin';
        const { sx, sy } = boxScale(b);
        const boxes = footprintBoxes(b);
        const labelSize = { w: Math.max(18, b.name.length * 2.5), h: 6.2 };
        const cx = b.x + b.footprint.width / 2;
        const cy = b.y + b.footprint.height / 2;
        const labelAt = pickClearLabel(
          [
            { x: cx, y: cy },
            { x: cx, y: b.y + b.footprint.height + 5.4 },
            { x: cx, y: b.y - 4.6 },
            { x: b.x - labelSize.w / 2 - 1.8, y: cy },
            { x: b.x + b.footprint.width + labelSize.w / 2 + 1.8, y: cy },
            { x: cx, y: b.y + b.footprint.height + 9.2 },
            { x: cx, y: b.y - 8.4 },
            { x: b.x - labelSize.w / 2 - 1.8, y: b.y - 4.6 },
            { x: b.x + b.footprint.width + labelSize.w / 2 + 1.8, y: b.y - 4.6 },
          ]
            .map((c) => clampLabel(c, labelSize))
            .filter(
              (c) =>
                c.x - labelSize.w / 2 >= framePad &&
                c.x + labelSize.w / 2 <= town.width - framePad &&
                c.y - labelSize.h / 2 >= framePad &&
                c.y + labelSize.h / 2 <= town.height - framePad
            ),
          labelSize,
          [...occupied.filter((box) => !(box.x === b.x && box.y === b.y)), ...placedLabels],
          (c) =>
            c.x - labelSize.w / 2 >= framePad &&
            c.x + labelSize.w / 2 <= town.width - framePad &&
            c.y - labelSize.h / 2 >= framePad &&
            c.y + labelSize.h / 2 <= town.height - framePad,
          18
        );
        const placedAt = clampLabel(labelAt, labelSize);
        placedLabels.push({ x: placedAt.x - labelSize.w / 2, y: placedAt.y - labelSize.h / 2, w: labelSize.w, h: labelSize.h });
        const front = fantasy ? townBuildingFront(town, b) : null;
        return (
          <g key={b.id} data-building={b.id} data-blueprint={`${b.blueprint.familyId}:${b.blueprint.variant}`} opacity={ruined ? 0.72 : 1}>
            {fantasy && (
              <g filter="url(#town-fantasy-ground-shade)">
                <ellipse
                  cx={b.x + b.footprint.width / 2 + 1.1}
                  cy={b.y + b.footprint.height / 2 + 1.8}
                  rx={b.footprint.width * 0.62}
                  ry={b.footprint.height * 0.56}
                  fill="#2a1a0c"
                  opacity={0.22}
                />
                <ellipse
                  cx={b.x + b.footprint.width / 2}
                  cy={b.y + b.footprint.height / 2 + 0.4}
                  rx={b.footprint.width * 0.7}
                  ry={b.footprint.height * 0.62}
                  fill="#6d5838"
                  opacity={0.14}
                />
                {front && (
                  <path
                    d={`M ${b.x + b.footprint.width / 2} ${b.y + b.footprint.height / 2} L ${front.x} ${front.y}`}
                    fill="none"
                    stroke="#c4b48a"
                    strokeWidth={2.4}
                    strokeLinecap="round"
                    opacity={0.7}
                  />
                )}
              </g>
            )}
            {fantasy ? (
              <g filter="url(#town-fantasy-cast)">
                {boxes.map((box, i) => (
                  <InkedRoof key={`roof-${i}`} box={box} role={b.role} />
                ))}
              </g>
            ) : (
              b.footprint.boxes.map((box, i) => {
                const x = b.x + box.x * sx;
                const y = b.y + box.y * sy;
                const w = box.w * sx;
                const h = box.h * sy;
                return (
                  <g key={i}>
                    <rect x={x + 1.8} y={y + 1.8} width={w} height={h} fill={p.ink} opacity={0.22} />
                    <rect
                      x={x}
                      y={y}
                      width={w}
                      height={h}
                      fill={ruined ? p.muted : p.visited}
                      stroke={p.ink}
                      strokeWidth={1.3}
                    />
                    {skin !== 'scifi' && (
                      <>
                        <polygon points={`${x},${y} ${x + w / 2},${y - Math.min(5, h * 0.35)} ${x + w},${y}`} fill={p.road} opacity={0.7} stroke={p.ink} strokeWidth={0.6} />
                        <line x1={x + w / 2} y1={y - Math.min(5, h * 0.35)} x2={x + w / 2} y2={y + h} stroke={p.ink} strokeWidth={0.5} opacity={0.35} />
                      </>
                    )}
                    {skin === 'scifi' && (
                      <rect x={x + 1} y={y + 1} width={Math.max(0, w - 2)} height={Math.max(0, h - 2)} fill="none" stroke={p.accent} strokeWidth={0.6} opacity={0.7} />
                    )}
                  </g>
                );
              })
            )}
            {fantasy ? (
              <g>
                <rect
                  x={placedAt.x - labelSize.w / 2}
                  y={placedAt.y - labelSize.h / 2}
                  width={labelSize.w}
                  height={labelSize.h}
                  rx={1.4}
                  fill="#efe2c0"
                  stroke="#5a3a1c"
                  strokeWidth={0.45}
                />
                <text x={placedAt.x} y={placedAt.y + 1.5} textAnchor="middle" fill="#3b2a18" fontSize={3.6}>
                  {b.name}
                </text>
              </g>
            ) : (
              <text
                x={b.x + b.footprint.width / 2}
                y={b.y - 2.4}
                textAnchor="middle"
                fill={p.label}
                fontSize={4.6}
                stroke={p.land}
                strokeWidth={1.5}
                paintOrder="stroke"
              >
                {b.name}
              </text>
            )}
          </g>
        );
      })}
      <MapMarkerLayer markers={markers} selectedId={selectedMarkerId} onSelect={onMarkerPick} />
      {fantasy && <rect width={town.width} height={town.height} fill="url(#town-fantasy-vignette)" pointerEvents="none" />}
      {fantasy && (
        <g pointerEvents="none">
          <rect x={3} y={3} width={town.width - 6} height={town.height - 6} fill="none" stroke="#3b2a18" strokeWidth={1.6} />
          <FantasyStamp id="ornament-compass" x={town.width - 28} y={town.height - 28} w={22} h={22} />
        </g>
      )}
    </svg>
  );
};
