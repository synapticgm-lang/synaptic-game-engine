import React from 'react';
import type { TownLayout } from '@/game/townLayoutGenerator';
import { MAP_SKIN_PALETTE, type MapSkinId } from '@/game/mapSkin';

interface Props {
  town: TownLayout;
  skin: MapSkinId;
}

function boxScale(b: TownLayout['buildings'][number]) {
  const sx = b.footprint.width / Math.max(0.01, b.footprint.maxX - b.footprint.minX);
  const sy = b.footprint.height / Math.max(0.01, b.footprint.maxY - b.footprint.minY);
  return { sx, sy };
}

/** Town map whose building roofs are the blueprint ground-floor footprints. */
export const TownMapCanvas: React.FC<Props> = ({ town, skin }) => {
  const p = MAP_SKIN_PALETTE[skin];
  const painted = skin === 'fantasy' || skin === 'gothic';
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
      <rect width={town.width} height={town.height} fill={`url(#town-ground-${skin})`} />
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
        <polygon points={town.walls.map(([x, y]) => `${x},${y}`).join(' ')} fill="none" stroke={p.ink} strokeWidth={3.4} />
      )}
      {town.streets.map((s) => (
        <g key={s.id}>
          <polyline
            points={s.points.map(([x, y]) => `${x},${y}`).join(' ')}
            fill="none"
            stroke={painted ? `url(#cobble-${skin})` : p.road}
            strokeWidth={s.kind === 'main' ? 9 : 5}
            strokeLinecap="round"
          />
          <polyline
            points={s.points.map(([x, y]) => `${x},${y}`).join(' ')}
            fill="none"
            stroke={p.road}
            strokeWidth={s.kind === 'main' ? 7 : 4}
            strokeLinecap="round"
            opacity={0.85}
          />
        </g>
      ))}
      {town.buildings.filter((b) => b.state !== 'destroyed').map((b) => {
        const ruined = b.state === 'ruin';
        const { sx, sy } = boxScale(b);
        return (
          <g key={b.id} data-building={b.id} data-blueprint={`${b.blueprint.familyId}:${b.blueprint.variant}`} opacity={ruined ? 0.72 : 1}>
            {b.footprint.boxes.map((box, i) => {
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
            })}
            <text
              x={b.x + 1}
              y={b.y - 8}
              fill={p.label}
              fontSize={5.2}
              stroke={p.land}
              strokeWidth={1.6}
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
