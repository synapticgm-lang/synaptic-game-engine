import React from 'react';
import type { InteriorRoomSpec } from '@/game/mapEngine';
import { sharedWall, shipHullOutline } from '@/game/floorPlan';
import { MAP_SKIN_PALETTE, type MapSkinId } from '@/game/mapSkin';
import { fantasyFloorForRoom, fantasyMapAssetUrl } from '@/data/fantasyMapAssets';
import type { PlayerMapMarker } from '@/game/mapMarkers';
import { FantasyMapDefs, useFantasyMapArt } from './fantasyMapArt';
import { MapMarkerLayer } from './MapMarkerLayer';
import { svgMapPoint } from './mapClick';

interface Props {
  rooms: InteriorRoomSpec[];
  skin: MapSkinId;
  visitedIds?: string[];
  ship?: boolean;
  floor?: number;
  /** False for dungeon plans: stone flagstones, corridors, doors, secret doors, fog. */
  building?: boolean;
  corridors?: Array<{ id: string; x: number; y: number; w: number; h: number }>;
  markers?: PlayerMapMarker[];
  selectedMarkerId?: string | null;
  onMarkerPick?: (id: string) => void;
  onMapClick?: (point: { x: number; y: number }) => void;
}

function doorGap(
  a: InteriorRoomSpec,
  b: InteriorRoomSpec,
  pad: number,
  unit: number
): { x1: number; y1: number; x2: number; y2: number; mx: number; my: number; swing: string } | null {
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
      mx,
      my,
      swing: `M ${mx - gap} ${my} A ${gap} ${gap} 0 0 1 ${mx} ${my + gap}`,
    };
  }
  return {
    x1: mx,
    y1: my - gap,
    x2: mx,
    y2: my + gap,
    mx,
    my,
    swing: `M ${mx} ${my - gap} A ${gap} ${gap} 0 0 1 ${mx + gap} ${my}`,
  };
}

function roomHasStairMark(room: InteriorRoomSpec, rooms: InteriorRoomSpec[]): boolean {
  if (/stair|ladder|hatch|lift|trapdoor|trap door/i.test(`${room.label} ${room.id}`)) return true;
  if (Object.values(room.edgeKinds ?? {}).includes('stairs')) return true;
  return room.links.some((id) => {
    const other = rooms.find((candidate) => candidate.id === id);
    return !!other && other.z !== room.z;
  });
}

function StairMark({ x, y, w, h, ink }: { x: number; y: number; w: number; h: number; ink: string }) {
  const sw = Math.min(34, Math.max(18, w * 0.28));
  const sh = Math.min(26, Math.max(16, h * 0.24));
  const sx = x + 10;
  const sy = y + h - sh - 10;
  return (
    <g pointerEvents="none">
      <rect x={sx} y={sy} width={sw} height={sh} fill="none" stroke={ink} strokeWidth={1.2} />
      {[1, 2, 3, 4].map((i) => (
        <line key={i} x1={sx + 2} y1={sy + (sh * i) / 5} x2={sx + sw - 2} y2={sy + (sh * i) / 5} stroke={ink} strokeWidth={1.1} />
      ))}
    </g>
  );
}

function floorFill(skin: MapSkinId, label: string, fantasy: boolean): string {
  if (fantasy) {
    return fantasyFloorForRoom(label) === 'floor-boards' ? 'url(#interior-fantasy-boards)' : 'url(#interior-fantasy-flags)';
  }
  switch (skin) {
    case 'scifi':
      return 'url(#interior-grid-scifi)';
    case 'modern':
      return 'url(#interior-grid-modern)';
    case 'gothic':
      return 'url(#interior-grid-gothic)';
    case 'fantasy':
      return 'url(#interior-fantasy-boards)';
    default: {
      const _never: never = skin;
      return _never;
    }
  }
}

/** Clean architectural floor plan: walls, floors, doorways, stairs, labels, and fog. */
export const InteriorPlanCanvas: React.FC<Props> = ({
  rooms,
  skin,
  visitedIds,
  ship,
  floor = 0,
  building = true,
  corridors = [],
  markers = [],
  selectedMarkerId,
  onMarkerPick,
  onMapClick,
}) => {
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
  const wallInk = fantasy ? '#3b2a18' : p.wall;
  const wallWidth = skin === 'scifi' ? 1.8 : fantasy ? 5.2 : 3.6;
  const fogFill = fantasy ? 'rgba(42, 28, 14, 0.62)' : p.fog;
  const doorFill = fantasy || inkPaper ? '#c4a574' : p.land;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-full w-full"
      onClick={(e) => {
        if (!onMapClick) return;
        const point = svgMapPoint(e.currentTarget, e.clientX, e.clientY);
        if (point) onMapClick(point);
      }}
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
        <pattern id="interior-grid-scifi" width="14" height="14" patternUnits="userSpaceOnUse">
          <rect width="14" height="14" fill={p.visited} />
          <path d="M14 0 H0 V14" fill="none" stroke={p.wallInner} strokeWidth="0.6" opacity="0.55" />
        </pattern>
        <pattern id="interior-grid-modern" width="16" height="16" patternUnits="userSpaceOnUse">
          <rect width="16" height="16" fill={p.visited} />
          <path d="M0 16 L16 0" fill="none" stroke={p.muted} strokeWidth="0.5" opacity="0.28" />
        </pattern>
        <pattern id="interior-grid-gothic" width="12" height="12" patternUnits="userSpaceOnUse">
          <rect width="12" height="12" fill={p.visited} />
          <path d="M0 12 L12 0" fill="none" stroke={p.wallInner} strokeWidth="0.6" opacity="0.35" />
        </pattern>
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
            fill={fantasy ? 'url(#interior-fantasy-flags)' : floorFill(skin, 'hall', fantasy)}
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
              stroke={wallInk}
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
        const narrow = w < 110 || h < 46;
        const inset = narrow ? 16 : 18;
        const fontSize = fantasy
          ? Math.max(
              building ? (narrow ? 8 : 11) : 8,
              Math.min(building ? (narrow ? 12 : 18) : 13, Math.min(w, h) / (narrow ? 11.4 : 8.4), (w - inset - 4) / Math.max(4, r.label.length * 0.54))
            )
          : Math.max(6, Math.min(13, (w - 12) / Math.max(3, r.label.length * 0.58)));
        const pillPad = narrow ? 8 : 16;
        const pillW = Math.min(w - inset, Math.max(narrow ? 26 : 36, r.label.length * fontSize * 0.54 + pillPad));
        const pillH = fontSize + (narrow ? 4 : 8);
        const pillX = x + w / 2;
        const pillY = y + h / 2 - pillH / 2;
        const stairs = building && roomHasStairMark(r, rooms);
        return (
          <g key={r.id} data-room={r.id} data-fog={seen ? 'visited' : 'unvisited'}>
            <rect
              x={x}
              y={y}
              width={w}
              height={h}
              fill={building ? floorFill(skin, r.label, fantasy) : fantasy ? 'url(#interior-fantasy-flags)' : floorFill(skin, r.label, fantasy)}
            />
            <rect x={x} y={y} width={w} height={h} fill="none" stroke={wallInk} strokeWidth={wallWidth} />
            <rect x={x + 2.4} y={y + 2.4} width={Math.max(0, w - 4.8)} height={Math.max(0, h - 4.8)} fill="none" stroke={p.wallInner} strokeWidth={1.1} />
            {stairs && seen && <StairMark x={x} y={y} w={w} h={h} ink={wallInk} />}
            {!seen && <rect x={x} y={y} width={w} height={h} fill={fogFill} />}
            {seen ? (
              <g>
                <rect
                  x={pillX - pillW / 2}
                  y={pillY}
                  width={pillW}
                  height={pillH}
                  rx={pillH / 2}
                  fill={fantasy || inkPaper ? '#efe2c0' : p.visited}
                  fillOpacity={0.92}
                  stroke={fantasy || inkPaper ? '#6a4a28' : p.wall}
                  strokeOpacity={0.35}
                  strokeWidth={0.8}
                />
                <text
                  x={pillX}
                  y={pillY + pillH / 2 + fontSize * 0.34}
                  textAnchor="middle"
                  fontSize={fontSize}
                  fill={fantasy || inkPaper ? '#3b2a18' : p.label}
                  stroke={fantasy || inkPaper ? '#efe2c0' : p.visited}
                  strokeWidth={2.4}
                  paintOrder="stroke"
                >
                  {r.isSecret && !seen ? 'Hidden Chamber' : r.label}
                </text>
              </g>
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
                fill={doorFill}
                stroke={secret ? '#6a4a28' : wallInk}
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
              <line
                x1={door.x1}
                y1={door.y1}
                x2={door.x2}
                y2={door.y2}
                stroke={fantasy ? '#c4a574' : inkPaper ? '#e6d3a8' : p.background}
                strokeWidth={secret ? 7 : 5}
              />
              {building ? (
                <rect
                  x={door.mx - 3.2}
                  y={door.my - 3.2}
                  width={6.4}
                  height={6.4}
                  fill={doorFill}
                  stroke={secret ? '#6a4a28' : wallInk}
                  strokeWidth={secret ? 1.6 : 1}
                  strokeDasharray={secret ? '2 2' : undefined}
                />
              ) : (
                <path d={door.swing} fill="none" stroke={secret ? '#6a4a28' : p.ink} strokeWidth={secret ? 1.8 : 1.2} strokeDasharray={secret ? '3 3' : undefined} />
              )}
            </g>
          );
        })
      )}
      <MapMarkerLayer markers={markers} selectedId={selectedMarkerId} onSelect={onMarkerPick} />
    </svg>
  );
};
