/**
 * better-dungeons v6 → SynapticGM editable dungeon / interior rooms.
 * Generation runs once; opening or collapsing a room mutates saved state.
 */
import { createDungeon, type Theme } from '../vendor/better-dungeons/src/index.js';
import type { InteriorRoomSpec } from './mapEngine';

export interface SavedDungeonPlan {
  source: 'better-dungeons';
  version: 6;
  seed: string;
  rooms: InteriorRoomSpec[];
  corridors: Array<{ id: string; x: number; y: number; w: number; h: number }>;
}

function themeFor(place: string): Theme {
  const text = place.toLowerCase();
  if (/crypt|tomb|grave/.test(text)) return 'crypt';
  if (/temple|chapel|shrine/.test(text)) return 'temple';
  if (/keep|castle|garrison|fort/.test(text)) return 'castle';
  if (/wizard|arcane|mage/.test(text)) return 'arcane';
  if (/mine|cave|depth/.test(text)) return 'depths';
  if (/wild|grove/.test(text)) return 'wilds';
  if (/thief|rogue|hideout/.test(text)) return 'rogues';
  return 'garrison';
}

function overlaps(a: InteriorRoomSpec, b: { x: number; y: number; w: number; h: number }): boolean {
  return !(a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y || b.y + b.h < a.y);
}

/** Convert a better-dungeons layout into editable rooms with stable ids. */
export function generateBetterDungeonPlan(seed: string, place: string, roomCount = 8): SavedDungeonPlan {
  const dungeon = createDungeon({
    seed: `${seed}|${place}`,
    rooms: Math.max(4, Math.min(16, roomCount)),
    theme: themeFor(place),
    layout: 'loops',
    minRoomSize: 5,
    maxRoomSize: 13,
  });
  const rooms: InteriorRoomSpec[] = dungeon.rooms.map((room, i) => ({
    id: `dg-room-${i}`,
    label: room.name || room.kind || `Chamber ${i + 1}`,
    x: room.x,
    y: room.y,
    z: 0,
    w: Math.max(1, room.width),
    h: Math.max(1, room.height),
    links: [],
    entry: i === dungeon.start,
  }));
  for (const hall of dungeon.hallways) {
    const ids = hall.rooms.map((idx) => rooms[idx]?.id).filter((id): id is string => !!id);
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const a = rooms.find((r) => r.id === ids[i])!;
        const b = rooms.find((r) => r.id === ids[j])!;
        if (!a.links.includes(b.id)) a.links.push(b.id);
        if (!b.links.includes(a.id)) b.links.push(a.id);
      }
    }
  }
  const corridors = dungeon.hallways.flatMap((hall, i) =>
    hall.tiles.map((tile, n) => ({
      id: `dg-hall-${i}-${n}`,
      x: tile.x,
      y: tile.y,
      w: 1,
      h: 1,
    }))
  );
  if (rooms.length > 2) {
    const host = rooms[1]!;
    const candidates = [
      { x: host.x + host.w + 1, y: host.y },
      { x: host.x - 4, y: host.y },
      { x: host.x, y: host.y + host.h + 1 },
      { x: host.x, y: host.y - 4 },
    ];
    const spot = candidates.find((at) => !rooms.some((r) => overlaps(r, { x: at.x, y: at.y, w: 3, h: 3 })));
    if (spot) {
      const secret: InteriorRoomSpec = {
        id: 'dg-secret-1',
        label: 'Hidden Chamber',
        x: spot.x,
        y: spot.y,
        z: 0,
        w: 3,
        h: 3,
        links: [host.id],
        isSecret: true,
        edgeKinds: { [host.id]: 'secret' },
      };
      host.links.push(secret.id);
      host.edgeKinds = { ...(host.edgeKinds ?? {}), [secret.id]: 'secret' };
      rooms.push(secret);
    }
  }
  return { source: 'better-dungeons', version: 6, seed: `${seed}|${place}`, rooms, corridors };
}

export function dungeonRoomsFromPlan(plan: SavedDungeonPlan): InteriorRoomSpec[] {
  return plan.rooms.map((room) => ({
    ...room,
    links: [...room.links],
    edgeKinds: room.edgeKinds ? { ...room.edgeKinds } : undefined,
  }));
}
