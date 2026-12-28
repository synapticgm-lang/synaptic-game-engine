/**
 * Procedural interior fallback for a brand-new custom building that is not in the 129 blueprints.
 * Converts @adatechnology/game-floorplan rooms into the same editable InteriorRoomSpec model.
 */
import { engine, generate, listTemplates } from '@adatechnology/game-floorplan';
import { register } from '@adatechnology/game-floorplan-residential';
import type { InteriorRoomSpec } from './mapEngine';

let registered = false;

function ensurePack(): void {
  if (registered) return;
  register(engine);
  registered = true;
}

function templateFor(place: string): string {
  ensurePack();
  const templates = listTemplates();
  const text = place.toLowerCase();
  const prefer = /townhouse|row/.test(text)
    ? 'townhouse'
    : /manor|mansion/.test(text)
      ? 'mansion'
      : /apartment|flat/.test(text)
        ? 'apartment_basic'
        : 'single_storey_a';
  return templates.find((t) => t.id === prefer)?.id ?? templates[0]!.id;
}

function roomLinks(rooms: InteriorRoomSpec[]): InteriorRoomSpec[] {
  return rooms.map((room) => {
    const links = rooms
      .filter((other) => other.id !== room.id && other.z === room.z)
      .filter((other) => {
        const gapX = Math.max(0, Math.max(room.x, other.x) - Math.min(room.x + room.w, other.x + other.w));
        const gapY = Math.max(0, Math.max(room.y, other.y) - Math.min(room.y + room.h, other.y + other.h));
        const overlapX = Math.min(room.x + room.w, other.x + other.w) - Math.max(room.x, other.x);
        const overlapY = Math.min(room.y + room.h, other.y + other.h) - Math.max(room.y, other.y);
        return (gapX <= 0.35 && overlapY > 0.4) || (gapY <= 0.35 && overlapX > 0.4);
      })
      .map((other) => other.id);
    return { ...room, links };
  });
}

/** Generate a custom building interior. Stable room ids come from the floorplan result. */
export function generateFloorplanInterior(seed: string, place: string): InteriorRoomSpec[] {
  ensurePack();
  const result = generate(templateFor(place), { seed: `${seed}|${place}`, locale: 'en' });
  const rooms: InteriorRoomSpec[] = result.rooms.map((room, i) => ({
    id: room.id || `fp-${i}`,
    label: room.name || room.label || room.type,
    x: room.u0,
    y: room.v0,
    z: room.floor,
    w: Math.max(0.8, room.u1 - room.u0),
    h: Math.max(0.8, room.v1 - room.v0),
    links: [],
    entry: i === 0,
  }));
  return roomLinks(rooms);
}
