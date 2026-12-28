import React from 'react';
import type { InteriorRoomSpec } from '@/game/mapEngine';
import { sharedWall, shipHullOutline } from '@/game/floorPlan';
import { MAP_SKIN_PALETTE, type MapSkinId } from '@/game/mapSkin';
import { fantasyFloorForRoom, fantasyMapAssetUrl } from '@/data/fantasyMapAssets';
import { fantasyPropsForRoom, layoutInteriorRoomProps, orientedStampBox, patronStoolsForBar } from '@/game/interiorPropLayout';
import { FantasyMapDefs, FantasyStamp, useFantasyMapArt } from './fantasyMapArt';

export { fantasyPropsForRoom };

interface Props {
  rooms: InteriorRoomSpec[];
  skin: MapSkinId;
  visitedIds?: string[];
  ship?: boolean;
  floor?: number;
  /** False for dungeon plans: stone flagstones, corridors, doors, secret doors, fog. */
  building?: boolean;
  corridors?: Array<{ id: string; x: number; y: number; w: number; h: number }>;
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
export const InteriorPlanCanvas: React.FC<Props> = ({ rooms, skin, visitedIds, ship, floor = 0, building = true, corridors = [] }) => {
  const p = MAP_SKIN_PALETTE[skin];
  const fantasy = skin === 'fantasy';
  useFantasyMapArt(fantasy);
  const floorRooms = rooms.filter((r) => r.z === floor);
  const pad = 36;
  const unit = 88;
  const maxX = Math.max(...floorRooms.map((r) => r.x + r.w), ...corridors.map((c) => c.x + c.w), 1);
  const maxY = Math.max(...floorRooms.map((r) => r.y + r.h), ...corridors.map((c) => c.y + c.h), 1);
  const drawUnit = building ? unit : Math.max(10, Math.min(unit, 720 / Math.max(maxX, maxY)));
  const width = pad * 2 + maxX * drawUnit;
  const height = pad * 2 + maxY * drawUnit;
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
        {fantasy && (
          <radialGradient id="interior-hearth-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ffb24a" stopOpacity="0.38" />
            <stop offset="36%" stopColor="#ffb24a" stopOpacity="0.12" />
            <stop offset="64%" stopColor="#ffb24a" stopOpacity="0" />
            <stop offset="100%" stopColor="#ffb24a" stopOpacity="0" />
          </radialGradient>
        )}
        {floorRooms.map((r) => (
          <clipPath key={r.id} id={`room-clip-${skin}-${r.id}`}>
            <rect x={pad + r.x * drawUnit} y={pad + r.y * drawUnit} width={r.w * drawUnit} height={r.h * drawUnit} />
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
      {!building &&
        corridors.map((hall) => (
          <rect
            key={`${hall.id}-fill`}
            x={pad + hall.x * drawUnit}
            y={pad + hall.y * drawUnit}
            width={hall.w * drawUnit + 0.6}
            height={hall.h * drawUnit + 0.6}
            fill={fantasy ? 'url(#interior-fantasy-flags)' : p.land}
          />
        ))}
      {!building &&
        corridors.flatMap((hall) => {
          const x = pad + hall.x * drawUnit;
          const y = pad + hall.y * drawUnit;
          const w = hall.w * drawUnit;
          const h = hall.h * drawUnit;
          const touches = (dx: number, dy: number) =>
            corridors.some((other) => other.id !== hall.id && other.x === hall.x + dx && other.y === hall.y + dy) ||
            floorRooms.some((room) => hall.x + dx >= room.x && hall.x + dx < room.x + room.w && hall.y + dy >= room.y && hall.y + dy < room.y + room.h);
          const edges: Array<[number, number, number, number]> = [];
          if (!touches(0, -1)) edges.push([x, y, x + w, y]);
          if (!touches(0, 1)) edges.push([x, y + h, x + w, y + h]);
          if (!touches(-1, 0)) edges.push([x, y, x, y + h]);
          if (!touches(1, 0)) edges.push([x + w, y, x + w, y + h]);
          return edges.map((edge, i) => (
            <line
              key={`${hall.id}-edge-${i}`}
              x1={edge[0]}
              y1={edge[1]}
              x2={edge[2]}
              y2={edge[3]}
              stroke={fantasy ? '#3b2a18' : p.wall}
              strokeWidth={fantasy ? 3.2 : 2}
            />
          ));
        })}
      {floorRooms.map((r) => {
        const x = pad + r.x * drawUnit;
        const y = pad + r.y * drawUnit;
        const w = r.w * drawUnit;
        const h = r.h * drawUnit;
        const seen = visited.has(r.id);
        const floorId = building ? fantasyFloorForRoom(r.label) : 'floor-flagstone';
        const props = fantasy && seen ? layoutInteriorRoomProps(r, floorRooms, { x, y, w, h }, building) : [];
        const fontSize = fantasy
          ? Math.max(building ? 11 : 8, Math.min(building ? 18 : 13, Math.min(w, h) / 8.4, (w - 16) / Math.max(4, r.label.length * 0.52)))
          : Math.max(6, Math.min(13, (w - 12) / Math.max(3, r.label.length * 0.58)));
        const pillW = Math.min(w - 16, Math.max(36, r.label.length * fontSize * 0.56 + 16));
        const pillH = fontSize + 8;
        const taproom = /taproom|common room/i.test(r.label);
        const pillX = taproom ? x + w * 0.78 : x + w / 2;
        const pillY = taproom ? y + 4 : y + 14;
        const hearth = props.find((prop) => prop.id === 'prop-hearth');
        const glow = hearth
          ? {
              cx: hearth.x + hearth.w / 2 + (x + w / 2 - (hearth.x + hearth.w / 2)) * 0.28,
              cy: hearth.y + hearth.h / 2 + (y + h / 2 - (hearth.y + hearth.h / 2)) * 0.42,
              rx: Math.min(w, h) * 0.15,
              ry: Math.min(w, h) * 0.12,
            }
          : null;
        return (
          <g key={r.id} data-room={r.id} data-fog={seen ? 'visited' : 'unvisited'}>
            {fantasy ? (
              <rect
                x={x}
                y={y}
                width={w}
                height={h}
                fill={!building || floorId !== 'floor-boards' ? 'url(#interior-fantasy-flags)' : 'url(#interior-fantasy-boards)'}
              />
            ) : (
              <rect x={x} y={y} width={w} height={h} fill={seen ? (inkPaper ? '#f3e6c4' : p.visited) : p.unvisited} opacity={seen ? 1 : 0.78} />
            )}
            {fantasy && seen && glow && (
              <g clipPath={`url(#room-clip-${skin}-${r.id})`}>
                <ellipse cx={glow.cx} cy={glow.cy} rx={glow.rx} ry={glow.ry} fill="url(#interior-hearth-glow)" />
              </g>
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
                      stretch={prop.id === 'prop-hearth' || prop.id === 'prop-bar'}
                    />
                  );
                })}
                {props
                  .filter((prop) => prop.id === 'prop-bar')
                  .flatMap((bar) => patronStoolsForBar(bar))
                  .filter((stool) => stool.x > x + 6 && stool.x < x + w - 6 && stool.y > y + 6 && stool.y < y + h - 6)
                  .map((stool, i) => (
                    <g key={`${r.id}-stool-${i}`}>
                      <ellipse cx={stool.x + 0.6} cy={stool.y + 0.8} rx={stool.r} ry={stool.r * 0.72} fill="#2a1a0c" opacity={0.28} />
                      <circle cx={stool.x} cy={stool.y} r={stool.r} fill="#c48a3a" stroke="#5a3414" strokeWidth={0.8} />
                      <circle cx={stool.x} cy={stool.y} r={stool.r * 0.45} fill="#e0b15a" />
                    </g>
                  ))}
              </g>
            )}
            <rect x={x} y={y} width={w} height={h} fill="none" stroke={fantasy ? '#3b2a18' : p.wall} strokeWidth={skin === 'scifi' ? 1.8 : fantasy ? 5.2 : 3.6} />
            <rect x={x + 2.4} y={y + 2.4} width={Math.max(0, w - 4.8)} height={Math.max(0, h - 4.8)} fill="none" stroke={p.wallInner} strokeWidth={1.1} />
            {!seen && <rect x={x} y={y} width={w} height={h} fill={fantasy ? (building ? 'rgba(92, 68, 38, 0.28)' : 'rgba(42, 28, 14, 0.62)') : p.fog} />}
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
            {fantasy && (seen || building) ? (
              <g>
                <rect
                  x={pillX - pillW / 2}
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
                  x={pillX}
                  y={pillY + pillH / 2 + fontSize * 0.34}
                  textAnchor="middle"
                  fontSize={fontSize}
                  fill="#3b2a18"
                  stroke="#efe2c0"
                  strokeWidth={2.4}
                  paintOrder="stroke"
                >
                  {r.isSecret && !seen ? 'Hidden Chamber' : r.label}
                </text>
              </g>
            ) : !fantasy ? (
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
            ) : null}
          </g>
        );
      })}
      {!building &&
        corridors.flatMap((hall) =>
          floorRooms.flatMap((room) => {
            const beside =
              (hall.x >= room.x && hall.x < room.x + room.w && (hall.y === room.y - 1 || hall.y === room.y + room.h)) ||
              (hall.y >= room.y && hall.y < room.y + room.h && (hall.x === room.x - 1 || hall.x === room.x + room.w));
            if (!beside) return [];
            const secret = !!room.isSecret;
            const cx = pad + (hall.x + 0.5) * drawUnit;
            const cy = pad + (hall.y + 0.5) * drawUnit;
            return [
              <rect
                key={`${hall.id}-${room.id}-door`}
                x={cx - 3.2}
                y={cy - 3.2}
                width={6.4}
                height={6.4}
                fill="#c4a574"
                stroke={secret ? '#6a4a28' : '#3b2a18'}
                strokeWidth={secret ? 1.6 : 1}
                strokeDasharray={secret ? '2 2' : undefined}
              />,
            ];
          })
        )}
      {floorRooms.flatMap((r) =>
        r.links.map((tid) => {
          if (r.id > tid) return null;
          const t = floorRooms.find((o) => o.id === tid);
          if (!t) return null;
          const door = doorGap(r, t, pad, drawUnit);
          if (!door) return null;
          const secret = r.edgeKinds?.[tid] === 'secret' || t.edgeKinds?.[r.id] === 'secret' || r.isSecret || t.isSecret;
          return (
            <g key={`${r.id}-${tid}`}>
              <line x1={door.x1} y1={door.y1} x2={door.x2} y2={door.y2} stroke={fantasy ? '#c4a574' : inkPaper ? '#e6d3a8' : p.background} strokeWidth={secret ? 7 : 5} />
              <path d={door.swing} fill="none" stroke={secret ? '#6a4a28' : p.ink} strokeWidth={secret ? 1.8 : 1.2} strokeDasharray={secret ? '3 3' : undefined} />
            </g>
          );
        })
      )}
    </svg>
  );
};
