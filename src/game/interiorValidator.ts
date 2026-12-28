import type { InteriorRoomSpec } from './mapEngine';
import { alignStairs } from './interiorLayoutLibrary';

export interface InteriorValidation {
  unreachable: string[];
  overlaps: string[];
  asymmetric: string[];
  missingEntry: boolean;
  stairMisaligned: string[];
  errors: string[];
}

function overlap(a: InteriorRoomSpec, b: InteriorRoomSpec): boolean {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return ox > 0.05 && oy > 0.05;
}

function stairOverlap(a: InteriorRoomSpec, b: InteriorRoomSpec): boolean {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return ox > 0.2 && oy > 0.2;
}

/** Geometry, connectivity, and stair-alignment checks for one floor-plan variant. */
export function validateInterior(layout: InteriorRoomSpec[] | { rooms?: InteriorRoomSpec[] }): InteriorValidation {
  const rooms = Array.isArray(layout) ? layout : layout.rooms ?? [];
  const aligned = alignStairs(rooms);
  const ids = new Set(aligned.map((r) => r.id));
  const byId = new Map(aligned.map((r) => [r.id, r]));
  const unreachable: string[] = [];
  const overlaps: string[] = [];
  const asymmetric: string[] = [];
  const stairMisaligned: string[] = [];
  const entries = aligned.filter((r) => r.entry);
  const missingEntry = entries.length !== 1;

  for (const r of aligned) {
    for (const t of r.links) {
      if (!ids.has(t)) asymmetric.push(`${r.id}->${t} missing`);
      else if (!byId.get(t)!.links.includes(r.id)) asymmetric.push(`${r.id}->${t}`);
    }
  }

  const floors = new Map<number, InteriorRoomSpec[]>();
  for (const r of aligned) floors.set(r.z, [...(floors.get(r.z) ?? []), r]);
  for (const [z, list] of floors) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        if (overlap(list[i]!, list[j]!)) overlaps.push(`z${z}:${list[i]!.id}/${list[j]!.id}`);
      }
    }
  }

  if (entries[0]) {
    const seen = new Set([entries[0].id]);
    const q = [entries[0].id];
    while (q.length) {
      const cur = q.pop()!;
      for (const t of byId.get(cur)?.links ?? []) {
        if (!seen.has(t) && byId.has(t)) {
          seen.add(t);
          q.push(t);
        }
      }
    }
    for (const id of ids) if (!seen.has(id)) unreachable.push(id);
  } else {
    unreachable.push(...ids);
  }

  const stairRooms = aligned.filter((r) => /stair|ladder|hatch|lift/i.test(`${r.label} ${r.id}`));
  for (const stair of stairRooms) {
    const floors = new Set(
      stair.links.map((id) => byId.get(id)).filter((o): o is InteriorRoomSpec => !!o && o.z !== stair.z).map((o) => o.z)
    );
    for (const z of floors) {
      const partners = stair.links.map((id) => byId.get(id)).filter((o): o is InteriorRoomSpec => !!o && o.z === z);
      if (!partners.some((o) => stairOverlap(stair, o))) stairMisaligned.push(`${stair.id}@z${z}`);
    }
  }
  for (const r of aligned) {
    for (const t of r.links) {
      const o = byId.get(t);
      if (!o || o.z === r.z) continue;
      const kind = r.edgeKinds?.[t] ?? o.edgeKinds?.[r.id];
      if (kind !== 'stairs') continue;
      const eitherStair = /stair|ladder|hatch|lift/i.test(`${r.label} ${r.id} ${o.label} ${o.id}`);
      if (eitherStair) continue;
      if (!stairOverlap(r, o)) stairMisaligned.push(`${r.id}<->${t}`);
    }
  }

  const errors = [
    ...(missingEntry ? ['entry'] : []),
    ...unreachable.map((id) => `unreachable:${id}`),
    ...overlaps.map((id) => `overlap:${id}`),
    ...asymmetric.map((id) => `link:${id}`),
    ...stairMisaligned.map((id) => `stair:${id}`),
  ];
  return { unreachable, overlaps, asymmetric, missingEntry, stairMisaligned, errors };
}
