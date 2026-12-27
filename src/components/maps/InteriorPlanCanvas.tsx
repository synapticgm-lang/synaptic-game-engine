import React from 'react';
import type { InteriorRoomSpec } from '@/game/mapEngine';
import { sharedWall, shipHullOutline } from '@/game/floorPlan';
import { MAP_SKIN_PALETTE, type MapSkinId } from '@/game/mapSkin';
import { fantasyFloorForRoom, fantasyMapAssetUrl } from '@/data/fantasyMapAssets';
import { fantasyPropsForRoom, layoutInteriorRoomProps, orientedStampBox } from '@/game/interiorPropLayout';
import { FantasyMapDefs, FantasyStamp, useFantasyMapArt } from './fantasyMapArt';

export { fantasyPropsForRoom };

interface Props {
  rooms: InteriorRoomSpec[];
  skin: MapSkinId;
  visitedIds?: string[];
  ship?: boolean;
  floor?: number;
}

function doorGap(
  a: InteriorRoomSpec,
  b: InteriorRoomSpec,
  pad: number,
  unit: number
): { x1: number; y1: number; x2: number; y2: number; swing: string } | null {
  const wall = sharedWall(
    { x: a.x, y: a.y, w: a.w, h: a.h },
    { x: b.x, y: b.y, w: b.w, h: b.h },
    0.35
  );
  if (!wall) return null;
  const mx = pad + ((wall.x1 + wall.x2) / 2) * unit;
  const my = pad + ((wall.y1 + wall.y2) / 2) * unit;
  const horiz = Math.abs(wall.y1 - wall.y2) < 0.01;
  const gap = 10;
  if (horiz) {
    return {
      x1: mx - gap,
      y1: my,
      x2: mx + gap,
      y2: my,
      swing: `M ${mx - gap} ${my} A ${gap} ${gap} 0 0 1 ${mx} ${my + gap}`,
    };
  }
  return {
    x1: mx,
    y1: my - gap,
    x2: mx,
    y2: my + gap,
    swing: `M ${mx} ${my - gap} A ${gap} ${gap} 0 0 1 ${mx + gap} ${my}`,
  };
}

/** Aged-ink / CAD interior plan with door swings, stairs, and soft fog of war. */
export const InteriorPlanCanvas: React.FC<Props> = ({ rooms, skin, visitedIds, ship, floor = 0 }) => {
  const p = MAP_SKIN_PALETTE[skin];
  const fantasy = skin === 'fantasy';
  useFantasyMapArt(fantasy);
  const floorRooms = rooms.filter((r) => r.z === floor);
  const pad = 36;
  const unit = 88;
  const maxX = Math.max(...floorRooms.map((r) => r.x + r.w), 1);
  const maxY = Math.max(...floorRooms.map((r) => r.y + r.h), 1);
  const width = pad * 2 + maxX * unit;
  const height = pad * 2 + maxY * unit;
  const visited = new Set(visitedIds ?? floorRooms.map((r) => r.id));
  const hull = ship
    ? shipHullOutline(floorRooms.map((r) => ({ x: pad + r.x * unit, y: pad + r.y * unit, w: r.w * unit, h: r.h * unit })))
    : [];
  const inkPaper = skin === 'fantasy' || skin === 'gothic';

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-full w-full"
      data-testid="interior-plan-canvas"
      data-skin={skin}
      style={{ background: inkPaper ? '#e6d3a8' : p.background, fontFamily: p.font }}
      role="img"
      aria-label="Interior floor plan"
    >
      <defs>
        {fantasy && <FantasyMapDefs prefix="interior-fantasy" floor={42} parchment={220} />}
        <pattern id={`ink-paper-${skin}`} width="16" height="16" patternUnits="userSpaceOnUse">
          <rect width="16" height="16" fill={inkPaper ? '#e6d3a8' : p.background} />
          <circle cx="3" cy="5" r="0.5" fill={p.muted} opacity="0.2" />
        </pattern>
        {floorRooms.map((r) => (
          <clipPath key={r.id} id={`room-clip-${skin}-${r.id}`}>
            <rect x={pad + r.x * unit + 4} y={pad + r.y * unit + 4} width={Math.max(0, r.w * unit - 8)} height={Math.max(0, r.h * unit - 8)} />
          </clipPath>
        ))}
      </defs>
      {fantasy ? (
        <image href={fantasyMapAssetUrl('parchment')} x={0} y={0} width={width} height={height} preserveAspectRatio="none" />
      ) : (
        <rect width={width} height={height} fill={`url(#ink-paper-${skin})`} />
      )}
      {hull.length > 0 && (
        <polygon
          points={hull.map((pt) => `${pt.x},${pt.y}`).join(' ')}
          fill={fantasy ? '#c4a574' : p.land}
          stroke={p.ink}
          strokeWidth={3.4}
        />
      )}
      {floorRooms.map((r) => {
        const x = pad + r.x * unit;
        const y = pad + r.y * unit;
        const w = r.w * unit;
        const h = r.h * unit;
        const seen = visited.has(r.id);
        const floorId = fantasyFloorForRoom(r.label);
        const props = fantasy && seen ? layoutInteriorRoomProps(r, floorRooms, { x, y, w, h }) : [];
        const fontSize = fantasy
          ? Math.max(11, Math.min(18, Math.min(w, h) / 8.4, (w - 28) / Math.max(4, r.label.length * 0.52)))
          : Math.max(6, Math.min(13, (w - 12) / Math.max(3, r.label.length * 0.58)));
        const pillW = Math.min(w - 16, Math.max(36, r.label.length * fontSize * 0.56 + 16));
        const pillH = fontSize + 8;
        const pillY = y + 14;
        return (
          <g key={r.id} data-room={r.id} data-fog={seen ? 'visited' : 'unvisited'}>
            {fantasy ? (
              <rect
                x={x}
                y={y}
                width={w}
                height={h}
                fill={floorId === 'floor-boards' ? 'url(#interior-fantasy-boards)' : 'url(#interior-fantasy-flags)'}
              />
            ) : (
              <rect x={x} y={y} width={w} height={h} fill={seen ? (inkPaper ? '#f3e6c4' : p.visited) : p.unvisited} opacity={seen ? 1 : 0.78} />
            )}
            {fantasy && seen && props.some((prop) => prop.id === 'prop-hearth') && (
              <ellipse
                cx={props.find((prop) => prop.id === 'prop-hearth')!.x + props.find((prop) => prop.id === 'prop-hearth')!.w / 2}
                cy={props.find((prop) => prop.id === 'prop-hearth')!.y + props.find((prop) => prop.id === 'prop-hearth')!.h / 2}
                rx={Math.min(w, h) * 0.28}
                ry={Math.min(w, h) * 0.22}
                fill="#ffb24a"
                opacity={0.18}
              />
            )}
            {fantasy && seen && (
              <g clipPath={`url(#room-clip-${skin}-${r.id})`} filter="url(#interior-fantasy-cast)">
                {props.map((prop, i) => {
                  const draw = orientedStampBox(prop.x, prop.y, prop.w, prop.h, prop.rotate);
                  return (
                    <FantasyStamp
                      key={`${r.id}-${prop.id}-${i}`}
                      id={prop.id}
                      x={draw.x}
                      y={draw.y}
                      w={draw.w}
                      h={draw.h}
                      rotate={prop.rotate}
                    />
                  );
                })}
              </g>
            )}
            <rect x={x} y={y} width={w} height={h} fill="none" stroke={fantasy ? '#3b2a18' : p.wall} strokeWidth={skin === 'scifi' ? 1.8 : fantasy ? 5.2 : 3.6} />
            <rect x={x + 2.4} y={y + 2.4} width={Math.max(0, w - 4.8)} height={Math.max(0, h - 4.8)} fill="none" stroke={p.wallInner} strokeWidth={1.1} />
            {!seen && <rect x={x} y={y} width={w} height={h} fill={fantasy ? 'rgba(92, 68, 38, 0.28)' : p.fog} />}
            {!fantasy && /stair|ladder|hatch|lift/i.test(`${r.label} ${r.id}`) && (
              <g>
                {[0, 1, 2, 3, 4].map((i) => (
                  <line key={i} x1={x + 5} y1={y + 8 + i * 6} x2={x + w - 5} y2={y + 8 + i * 6} stroke={p.ink} strokeWidth={1.1} />
                ))}
                <text x={x + w / 2} y={y + h - 5} textAnchor="middle" fontSize={9} fill={p.ink}>
                  {r.z > 0 ? 'DOWN' : 'UP'}
                </text>
              </g>
            )}
            {fantasy ? (
              <g>
                <rect
                  x={x + w / 2 - pillW / 2}
                  y={pillY}
                  width={pillW}
                  height={pillH}
                  rx={pillH / 2}
                  fill="#efe2c0"
                  fillOpacity={0.9}
                  stroke="#6a4a28"
                  strokeOpacity={0.35}
                  strokeWidth={0.8}
                />
                <text
                  x={x + w / 2}
                  y={pillY + pillH / 2 + fontSize * 0.34}
                  textAnchor="middle"
                  fontSize={fontSize}
                  fill="#3b2a18"
                  stroke="#efe2c0"
                  strokeWidth={2.4}
                  paintOrder="stroke"
                >
                  {r.label}
                </text>
              </g>
            ) : (
              <text
                x={x + w / 2}
                y={y + h / 2 + 3}
                textAnchor="middle"
                fontSize={fontSize}
                fill={p.label}
                clipPath={`url(#room-clip-${skin}-${r.id})`}
              >
                {r.label}
              </text>
            )}
          </g>
        );
      })}
      {floorRooms.flatMap((r) =>
        r.links.map((tid) => {
          if (r.id > tid) return null;
          const t = floorRooms.find((o) => o.id === tid);
          if (!t) return null;
          const door = doorGap(r, t, pad, unit);
          if (!door) return null;
          return (
            <g key={`${r.id}-${tid}`}>
              <line x1={door.x1} y1={door.y1} x2={door.x2} y2={door.y2} stroke={fantasy ? '#c4a574' : inkPaper ? '#e6d3a8' : p.background} strokeWidth={5} />
              <path d={door.swing} fill="none" stroke={p.ink} strokeWidth={1.2} />
            </g>
          );
        })
      )}
    </svg>
  );
};
