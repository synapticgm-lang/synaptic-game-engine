import type { GameState, LocationSheet, MapScale, PlaceRecord } from './types.ts';
import { looksLikeGeographyInvent, isLegalMapPlace } from './worldMapAuthority.ts';
import { placeIdFromName } from './placeUtils.ts';
import { isRoadLabel } from './travelJourney.ts';
import { withStatePlaceGround } from './placeGround.ts';

// Re-export for backward compatibility
export { placeIdFromName };

const ROOM_DASH = /\s+[—–]\s+/;

/** A dungeon's place name: its title before any " — room" part. */
export function dungeonTitle(dungeonName: string | undefined | null): string {
  return (dungeonName ?? '').split(ROOM_DASH)[0]?.replace(/\s+/g, ' ').trim() ?? '';
}

/**
 * A room is not a place: HERE "Cathedral Undercroft — Stair Descent" stands in the place "Cathedral Undercroft".
 * Returns that place when the label's head is the active dungeon or a known place (the dungeon may already be
 * left when the room is read back as the travel origin), else null.
 */
export function dungeonRoomPlace(
  state: { activeDungeon?: { dungeonName?: string } | null; places?: PlaceRecord[] | null },
  name: string | undefined | null
): string | null {
  const parts = (name ?? '').replace(/\s+/g, ' ').trim().split(ROOM_DASH);
  const head = parts[0]?.trim().toLowerCase() ?? '';
  if (parts.length < 2 || !head || !parts[1]?.trim()) return null;
  const title = dungeonTitle(state.activeDungeon?.dungeonName);
  if (title && title.toLowerCase() === head) return title;
  const known = (state.places ?? []).find(
    (p) => p.name.toLowerCase() === head || p.aliases?.some((a) => a.toLowerCase() === head)
  );
  return known?.name ?? null;
}

export function ensurePlaces(state: GameState): PlaceRecord[] {
  return state.places ?? [];
}

/**
 * Upsert place from location sheet.
 * 29e: reject inventing new cities/towns/shores off the premade world map.
 */
export function upsertPlaceFromSheet(
  places: PlaceRecord[],
  sheet: LocationSheet | null | undefined,
  opts?: {
    dungeonRef?: string | null;
    loreName?: string;
    aliases?: string[];
    state?: GameState;
    allowInvent?: boolean;
  }
): PlaceRecord[] {
  const state = opts?.state;
  const name = (state && dungeonRoomPlace(state, sheet?.name)) || sheet?.name?.trim();
  if (!name || isRoadLabel(name)) return places;
  if (
    state?.worldAtlas?.settlements?.length &&
    !opts?.allowInvent &&
    looksLikeGeographyInvent(name) &&
    !isLegalMapPlace(state, name)
  ) {
    // Do not add invented geography to the registry
    return places;
  }
  const id = placeIdFromName(name);
  const existing = places.find((p) => p.id === id || p.name.toLowerCase() === name.toLowerCase());
  const next: PlaceRecord = {
    id: existing?.id ?? id,
    name,
    loreName: opts?.loreName ?? existing?.loreName,
    aliases: Array.from(
      new Set([...(existing?.aliases ?? []), ...(opts?.aliases ?? []), name].map((a) => a.trim()).filter(Boolean))
    ).slice(0, 12),
    dangerTier: sheet?.dangerTier ?? existing?.dangerTier,
    mapScale: sheet?.mapScale ?? existing?.mapScale ?? 'street',
    dungeonRef: opts?.dungeonRef ?? existing?.dungeonRef,
    arcSummary: existing?.arcSummary,
    arcStatus: existing?.arcStatus ?? 'open',
    lastVisitedTurn: existing?.lastVisitedTurn,
    biome: existing?.biome,
    settlementKind: existing?.settlementKind,
    regionId: existing?.regionId,
    mapCanonical: existing?.mapCanonical,
    allowsDungeon: existing?.allowsDungeon,
  };
  if (existing) {
    return places.map((p) => (p.id === existing.id ? { ...existing, ...next } : p));
  }
  return [...places, next];
}

export function touchPlaceVisit(
  places: PlaceRecord[],
  placeName: string | undefined,
  turn: number,
  state?: GameState
): PlaceRecord[] {
  if (state) placeName = dungeonRoomPlace(state, placeName) ?? placeName;
  if (!placeName?.trim() || isRoadLabel(placeName)) return places;
  if (
    state?.worldAtlas?.settlements?.length &&
    looksLikeGeographyInvent(placeName) &&
    !isLegalMapPlace(state, placeName)
  ) {
    return places;
  }
  const id = placeIdFromName(placeName);
  const existing = places.find(
    (p) => p.id === id || p.name.toLowerCase() === placeName.toLowerCase() || p.aliases?.some((a) => a.toLowerCase() === placeName.toLowerCase())
  );
  if (!existing) {
    // Local alley/room detail OK; geography invent blocked above
    return [
      ...places,
      {
        id,
        name: placeName.trim(),
        mapScale: 'street' as MapScale,
        arcStatus: 'open',
        lastVisitedTurn: turn,
        aliases: [placeName.trim()],
        mapCanonical: false,
      },
    ];
  }
  return places.map((p) =>
    p.id === existing.id
      ? { ...p, lastVisitedTurn: turn, arcStatus: p.arcStatus ?? 'open', ...(p.knownOf ? { knownOf: undefined } : {}) }
      : p
  );
}

/** Write a short arc summary when leaving a place (Pack 6). */
export function closePlaceArc(
  places: PlaceRecord[],
  leftName: string | undefined,
  summary: string,
  turn: number
): PlaceRecord[] {
  if (!leftName?.trim() || !summary.trim()) return places;
  const key = leftName.toLowerCase();
  return places.map((p) => {
    if (p.name.toLowerCase() !== key && !p.aliases?.some((a) => a.toLowerCase() === key)) return p;
    return {
      ...p,
      arcSummary: summary.trim().slice(0, 480),
      arcStatus: 'visited' as const,
      lastVisitedTurn: turn,
    };
  });
}

export function resolvePlace(
  places: PlaceRecord[] | undefined,
  refOrName: string | undefined
): PlaceRecord | null {
  if (!refOrName || !places?.length) return null;
  const key = refOrName.toLowerCase();
  return (
    places.find(
      (p) =>
        // D-136 / D-107: the road label recorded as known of is not a place record for lookup.
        !(isKnownOnlyPlace(p) && isRoadLabel(p.name)) &&
        (p.id === refOrName ||
          p.name.toLowerCase() === key ||
          p.aliases?.some((a) => a.toLowerCase() === key))
    ) ?? null
  );
}

/** D-136 — a record is on the map once the player has visited it. */
export function isPlaceVisited(p: PlaceRecord | null | undefined): boolean {
  return !!p && (p.lastVisitedTurn != null || p.arcStatus === 'visited' || p.arcStatus === 'cleared');
}

/** D-136 — a record made only because the place is known of, and not yet visited. It is not a mapped place. */
export function isKnownOnlyPlace(p: PlaceRecord | null | undefined): boolean {
  return !!p?.knownOf && !isPlaceVisited(p);
}

type LegacyDiscovery = GameState & { discoveredLocations?: unknown };

/** Old saves and fixtures may still carry the removed list. It is read only to fold it onto records. */
export function legacyDiscoveredLocations(state: GameState): string[] {
  const legacy = (state as LegacyDiscovery).discoveredLocations;
  return Array.isArray(legacy) ? legacy.filter((x): x is string => typeof x === 'string') : [];
}

function discoveryKey(s: string): string {
  return s.replace(/\s+/g, ' ').trim().toLowerCase();
}

/** Records the player knows of, in the order they became known. */
export function discoveredPlaceRecords(state: GameState): PlaceRecord[] {
  return (state.places ?? [])
    .filter((p) => p.discovered)
    .sort((a, b) => (a.knownOrder ?? 0) - (b.knownOrder ?? 0));
}

/**
 * D-136 — the discovery keys, in the order they became known: the keys stored on discovered records,
 * plus any entry of the removed list that has not been folded yet.
 */
export function discoveredPlaceKeys(state: GameState): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (key: string | undefined) => {
    const k = (key ?? '').trim();
    if (!k || seen.has(discoveryKey(k))) return;
    seen.add(discoveryKey(k));
    out.push(k);
  };
  for (const p of discoveredPlaceRecords(state)) {
    for (const k of p.discoveredKeys?.length ? p.discoveredKeys : [p.id]) add(k);
  }
  for (const k of legacyDiscoveredLocations(state)) add(k);
  return out;
}

/** Display names of known places, in the order they became known. Never a raw id. */
export function discoveredPlaceNames(state: GameState): string[] {
  const out: string[] = [];
  for (const p of discoveredPlaceRecords(state)) {
    const name = (p.name ?? '').trim();
    if (!name || /^place_[a-z0-9-]+$/i.test(name) || /^[a-z]+-hub-[a-z0-9-]+$/i.test(name)) continue;
    if (!out.some((n) => discoveryKey(n) === discoveryKey(name))) out.push(name);
  }
  return out;
}

/** The display name for a discovery key, from its record. Null when no record holds it or its name is an id. */
export function discoveredPlaceNameForKey(state: GameState, key: string): string | null {
  const k = discoveryKey(key);
  if (!k) return null;
  const hit = (state.places ?? []).find(
    (p) =>
      discoveryKey(p.id) === k ||
      discoveryKey(p.name) === k ||
      (p.aliases ?? []).some((a) => discoveryKey(a) === k) ||
      (p.discoveredKeys ?? []).some((d) => discoveryKey(d) === k)
  );
  const name = (hit?.name ?? '').trim();
  if (!name || /^place_[a-z0-9-]+$/i.test(name) || /^[a-z]+-hub-[a-z0-9-]+$/i.test(name)) return null;
  return name;
}

function nameFromPlaceId(id: string): string {
  return id.replace(/^place_/i, '').replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * D-136 — record a place as known on its PlaceRecord. A place with no record gets a known-of record
 * (id and name only, no exits, card or kind). Returns the state unchanged when already known.
 * `displayName` is the readable name when `ref` is an id (hub id, settlement id).
 */
export function markPlaceKnown(
  state: GameState,
  ref: string | null | undefined,
  opts: { key?: string; displayName?: string; aliases?: string[] } = {}
): GameState {
  const raw = (ref ?? '').replace(/\s+/g, ' ').trim();
  if (!raw) return state;
  const key = (opts.key ?? raw).trim();
  const places = state.places ?? [];
  const low = discoveryKey(raw);
  const settlement = state.worldAtlas?.settlements?.find(
    (s) =>
      discoveryKey(s.id) === low ||
      discoveryKey(s.name) === low ||
      (s.aliases ?? []).some((a) => discoveryKey(a) === low)
  );

  let openingName = '';
  if (low === 'where this tale opens' || low === 'place_where-this-tale-opens') {
    openingName =
      (state.circling?.openingPlace ?? '').trim() ||
      (state.openingEstablishment?.card?.place ?? '').trim() ||
      (state.currentLocation ?? '').trim();
  }

  const candidates = [raw, key, opts.displayName ?? '', settlement?.name ?? '', openingName].filter(Boolean);
  let existing: PlaceRecord | null = null;
  for (const c of candidates) {
    existing =
      resolvePlace(places, c) ??
      places.find((p) => (p.discoveredKeys ?? []).some((d) => discoveryKey(d) === discoveryKey(c))) ??
      null;
    if (existing) break;
  }
  if (!existing && settlement) {
    existing =
      places.find((p) =>
        [settlement.name, ...(settlement.aliases ?? [])].some(
          (n) => discoveryKey(p.name) === discoveryKey(n) || p.id === placeIdFromName(n)
        )
      ) ?? null;
  }
  if (!existing && /^place_/i.test(raw)) {
    existing = resolvePlace(places, nameFromPlaceId(raw));
  }

  const order = Math.max(-1, ...places.map((p) => p.knownOrder ?? -1)) + 1 + legacyDiscoveredLocations(state).length;
  const keys = Array.from(new Set([key, settlement?.id ?? ''].filter(Boolean)));

  if (existing) {
    const mergedKeys = Array.from(new Set([...(existing.discoveredKeys ?? []), ...keys]));
    if (existing.discovered && mergedKeys.length === (existing.discoveredKeys ?? []).length) return withStatePlaceGround(state);
    const target = existing;
    return withStatePlaceGround({
      ...state,
      places: places.map((p) =>
        p === target
          ? {
              ...p,
              discovered: true,
              knownOrder: p.knownOrder ?? order,
              discoveredKeys: mergedKeys,
              ...(isPlaceVisited(p) && p.knownOf ? { knownOf: undefined } : {}),
            }
          : p
      ),
    });
  }

  let name = (opts.displayName ?? settlement?.name ?? openingName ?? '').trim();
  if (!name) name = /^place_/i.test(raw) ? nameFromPlaceId(raw) : raw;
  if (isRoadLabel(name) && /^place_/i.test(raw)) name = name.charAt(0).toUpperCase() + name.slice(1);
  if (/^place_[a-z0-9-]+$/i.test(name)) name = nameFromPlaceId(name);
  const id = /^place_/i.test(raw) && !openingName && !settlement ? raw : placeIdFromName(name);
  const here = discoveryKey(state.currentLocation ?? '');
  const atHere = !!here && (discoveryKey(name) === here || discoveryKey(nameFromPlaceId(raw)) === here);
  const row: PlaceRecord = {
    id,
    name,
    aliases: Array.from(new Set([name, ...(opts.aliases ?? [])])),
    discovered: true,
    knownOf: !atHere || isRoadLabel(name),
    knownOrder: order,
    discoveredKeys: keys,
  };
  return withStatePlaceGround({ ...state, places: [...places, row] });
}

/**
 * D-136 — New Game seeds its place list from the hub bank after the campaign seed recorded discovery.
 * Carry the discovery already on the earlier records onto the seeded list, so it is not lost.
 */
export function keepKnownPlaces(earlier: PlaceRecord[] | undefined, seeded: PlaceRecord[], openingPlace?: string | null): PlaceRecord[] {
  const known = (earlier ?? []).filter((p) => p.discovered);
  if (!known.length) return seeded;
  let out = [...seeded];
  const opening = (openingPlace ?? '').trim();
  for (const original of known) {
    // The opening placeholder "where this tale opens" is the opening place (same rule as canonicalPlaceKey).
    const synthetic = original.id === 'place_where-this-tale-opens' || discoveryKey(original.name) === 'where this tale opens';
    const k = synthetic && opening && discoveryKey(opening) !== 'where this tale opens'
      ? { ...original, id: placeIdFromName(opening), name: opening, aliases: [opening] }
      : original;
    const hit = resolvePlace(out, k.id) ?? resolvePlace(out, k.name) ?? out.find((p) => (p.discoveredKeys ?? []).includes(k.id));
    if (hit) {
      out = out.map((p) =>
        p === hit
          ? {
              ...p,
              discovered: true,
              knownOrder: p.knownOrder ?? k.knownOrder,
              discoveredKeys: Array.from(new Set([...(p.discoveredKeys ?? []), ...(k.discoveredKeys ?? [])])),
            }
          : p
      );
    } else if (!out.some((p) => p.id === k.id)) {
      // A place recorded at the campaign seed that the seeded list does not hold is known of until visited.
      out.push(isPlaceVisited(k) ? k : { ...k, knownOf: true, ...(synthetic ? { discoveredKeys: Array.from(new Set([...(original.discoveredKeys ?? []), original.id])) } : {}) });
    }
  }
  return out;
}

const OPENING_PLACEHOLDER_ID = 'place_where-this-tale-opens';

function isOpeningPlaceholder(value: string | undefined): boolean {
  const v = discoveryKey(value ?? '');
  return v === OPENING_PLACEHOLDER_ID || v === 'where this tale opens';
}

/**
 * D-136 — the opening placeholder "where this tale opens" means the place the opening puts the player.
 * The opening instance can move that place after New Game, so discovery recorded under the placeholder
 * moves onto the final opening place's record and keeps the placeholder as one of its discovery keys.
 */
export function bindOpeningPlaceDiscovery(state: GameState, openingPlace: string | null | undefined): GameState {
  const opening = (openingPlace ?? '').replace(/\s+/g, ' ').trim();
  if (!opening || isOpeningPlaceholder(opening)) return state;
  const places = state.places ?? [];
  const holders = places.filter(
    (p) => p.discovered && (isOpeningPlaceholder(p.id) || isOpeningPlaceholder(p.name) || (p.discoveredKeys ?? []).some(isOpeningPlaceholder))
  );
  if (!holders.length) return state;
  const target = resolvePlace(places, opening) ?? resolvePlace(places, placeIdFromName(opening));
  if (holders.length === 1 && holders[0] === target) return state;

  const placeholderKeys = Array.from(
    new Set(holders.flatMap((p) => (p.discoveredKeys ?? []).filter(isOpeningPlaceholder)).concat(holders.some((p) => isOpeningPlaceholder(p.id)) ? [OPENING_PLACEHOLDER_ID] : []))
  );
  const order = Math.min(...holders.map((p) => p.knownOrder ?? 0));

  let out = places.flatMap((p) => {
    if (!holders.includes(p) || p === target) return [p];
    if (isOpeningPlaceholder(p.id) || isOpeningPlaceholder(p.name)) return [];
    const rest = (p.discoveredKeys ?? []).filter((k) => !isOpeningPlaceholder(k));
    const onlyPlaceholder = (p.discoveredKeys ?? []).length > 0 && rest.length === 0;
    return [
      {
        ...p,
        discoveredKeys: rest.length ? rest : undefined,
        ...(onlyPlaceholder ? { discovered: undefined, knownOrder: undefined, knownOf: undefined } : {}),
      },
    ];
  });

  if (target) {
    out = out.map((p) =>
      p === target
        ? {
            ...p,
            discovered: true,
            knownOrder: p.knownOrder ?? order,
            discoveredKeys: Array.from(new Set([...(p.discoveredKeys ?? []), ...placeholderKeys])),
          }
        : p
    );
  } else {
    out.push({
      id: placeIdFromName(opening),
      name: opening,
      aliases: [opening],
      discovered: true,
      knownOrder: order,
      discoveredKeys: placeholderKeys.length ? placeholderKeys : [OPENING_PLACEHOLDER_ID],
    });
  }
  return withStatePlaceGround({ ...state, places: out });
}

/** D-136 — move the removed `discoveredLocations` list onto place records and drop it. */
export function foldLegacyDiscoveredLocations(
  state: GameState,
  nameForKey: (key: string) => string | undefined = () => undefined
): GameState {
  if (!('discoveredLocations' in state)) return state;
  const rest = { ...(state as LegacyDiscovery) };
  delete rest.discoveredLocations;
  let next = rest as GameState;
  for (const key of legacyDiscoveredLocations(state)) {
    next = markPlaceKnown(next, key, { key, displayName: nameForKey(key) });
  }
  return next;
}

/** Closed places are not travel exits until an event reopens them. */
export function isPlaceOpenForExit(state: GameState, placeName: string): boolean {
  const want = (placeName ?? '').trim();
  if (!want) return false;
  const p = resolvePlace(state.places, want);
  return !p || (!p.closed && p.arcStatus !== 'closed');
}

