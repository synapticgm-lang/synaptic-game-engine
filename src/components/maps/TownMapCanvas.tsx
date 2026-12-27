import React from 'react';
import { plotsForTown, type TownLayout } from '@/game/townLayoutGenerator';
import { MAP_SKIN_PALETTE, type MapSkinId } from '@/game/mapSkin';
import { fantasyRoofForRole } from '@/data/fantasyMapAssets';
import { FantasyMapDefs, FantasyStamp, useFantasyMapArt } from './fantasyMapArt';

interface Props {
  town: TownLayout;
  skin: MapSkinId;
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

function hash(n: number): number {
  const x = Math.sin(n * 91.7) * 43758.5453;
  return x - Math.floor(x);
}

function hitsBuilding(town: TownLayout, x: number, y: number, pad = 3): boolean {
  return town.buildings.some(
    (b) => x > b.x - pad && x < b.x + b.footprint.width + pad && y > b.y - pad && y < b.y + b.footprint.height + pad
  );
}

/** Town map whose building roofs are the blueprint ground-floor footprints. */
export const TownMapCanvas: React.FC<Props> = ({ town, skin }) => {
  const p = MAP_SKIN_PALETTE[skin];
  const fantasy = skin === 'fantasy';
  const painted = skin === 'fantasy' || skin === 'gothic';
  useFantasyMapArt(fantasy);
  const plots = plotsForTown(town);
  return (
    <svg
      viewBox={`0 0 ${town.width} ${town.height}`}
      className="h-full w-full"
      data-testid="town-map-canvas"
      data-skin={skin}
      style={{ background: p.background, fontFamily: p.font }}
      role="img"
      aria-label={`${town.name} town map`}
    >
      <defs>
        {fantasy && <FantasyMapDefs prefix="town-fantasy" cobble={11} parchment={180} />}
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
      </defs>
      <rect width={town.width} height={town.height} fill={fantasy ? 'url(#town-fantasy-parchment)' : `url(#town-ground-${skin})`} />
      {fantasy && <rect width={town.width} height={town.height} fill="#b7c46a" opacity={0.38} />}
      {town.river && (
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
          strokeWidth={fantasy ? 3.6 : 3.4}
        />
      )}
      {town.streets.map((s) => {
        const d = streetPath(s.points);
        const width = s.kind === 'main' ? (fantasy ? 12 : 9) : fantasy ? 7.5 : 5;
        return (
          <g key={s.id}>
            <path d={d} fill="none" stroke={fantasy ? '#8a7350' : painted ? `url(#cobble-${skin})` : p.road} strokeWidth={width + 2.2} strokeLinecap="round" />
            <path
              d={d}
              fill="none"
              stroke={fantasy ? 'url(#town-fantasy-cobbles)' : p.road}
              strokeWidth={width}
              strokeLinecap="round"
              opacity={fantasy ? 1 : 0.85}
            />
          </g>
        );
      })}
      {fantasy &&
        plots.map((plot) => (
          <g key={plot.id} data-plot={plot.id}>
            <rect x={plot.x + 1.2} y={plot.y + 1.4} width={plot.w} height={plot.h} fill="#2a1a0c" opacity={0.16} />
            <rect
              x={plot.x}
              y={plot.y}
              width={plot.w}
              height={plot.h}
              fill="#efe2c0"
              stroke="#6a5340"
              strokeWidth={0.7}
              strokeDasharray="2.2 1.6"
            />
            <text x={plot.x + plot.w / 2} y={plot.y + plot.h / 2 + 1.2} textAnchor="middle" fill="#6a5340" fontSize={3.2}>
              Empty Plot
            </text>
          </g>
        ))}
      {fantasy &&
        Array.from({ length: 16 }, (_, i) => {
          const x = 10 + hash(i + 3) * (town.width - 24);
          const y = 10 + hash(i + 11) * (town.height - 24);
          if (hitsBuilding(town, x, y, 5)) return null;
          const size = 9 + hash(i) * 4;
          return <FantasyStamp key={`tree-${i}`} id="prop-tree" x={x} y={y} w={size} h={size} />;
        })}
      {fantasy && !hitsBuilding(town, town.width / 2 - 8, town.height / 2 - 8, 10) && (
        <FantasyStamp id="prop-well" x={town.width / 2 - 8} y={town.height / 2 - 8} w={16} h={16} />
      )}
      {fantasy && <FantasyStamp id="prop-barrels" x={town.width / 2 + 10} y={town.height / 2 + 6} w={9} h={8} />}
      {fantasy && !hitsBuilding(town, 14, town.height - 42, 8) && (
        <FantasyStamp id="prop-garden" x={12} y={town.height - 40} w={28} h={28} opacity={0.92} />
      )}
      {town.buildings.filter((b) => b.state !== 'destroyed').map((b, index) => {
        const ruined = b.state === 'ruin';
        const { sx, sy } = boxScale(b);
        const roof = fantasyRoofForRole(b.role, index);
        return (
          <g key={b.id} data-building={b.id} data-blueprint={`${b.blueprint.familyId}:${b.blueprint.variant}`} opacity={ruined ? 0.72 : 1}>
            {b.footprint.boxes.map((box, i) => {
              const x = b.x + box.x * sx;
              const y = b.y + box.y * sy;
              const w = box.w * sx;
              const h = box.h * sy;
              return (
                <g key={i}>
                  {fantasy ? (
                    <g filter="url(#town-fantasy-cast)">
                      <FantasyStamp id={roof} x={x} y={y} w={w} h={h} stretch />
                    </g>
                  ) : (
                    <>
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
                    </>
                  )}
                </g>
              );
            })}
            <text
              x={b.x + b.footprint.width / 2}
              y={b.y - 2.4}
              textAnchor="middle"
              fill={p.label}
              fontSize={4.6}
              stroke={fantasy ? '#efe2c0' : p.land}
              strokeWidth={1.5}
              paintOrder="stroke"
            >
              {b.name}
            </text>
          </g>
        );
      })}
    </svg>
  );
};
