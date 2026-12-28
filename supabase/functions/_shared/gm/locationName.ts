import type { GameState } from './types.ts';

/**
 * Location name safe to put in player-facing prose or GM prompts.
 * Encyclopedia lore titles (e.g. "Dungeon Zones & Dead Zones") are not places.
 */
/** Strip leading "alone in …" meta so grammar stays clean. */
export function cleanPlaceLabel(place: string): string {
  return (place ?? '')
    .replace(/^\s*alone\s+in\s+/i, '')
    .replace(/^\s*alone\s*,\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim() || 'here';
}

const placeKey = (s: string | undefined) =>
  (s ?? '').toLowerCase().replace(/^\s*(?:the|a|an)\s+/, '').replace(/\s+/g, ' ').trim();

/** The location sheet names this place (same place or one inside it), not one the player has left. */
function sheetIsHere(sheet: string, here: string): boolean {
  const a = placeKey(sheet);
  const b = placeKey(here);
  return !!a && !!b && (a === b || a.includes(b) || b.includes(a));
}

/** While a trip is underway HERE is the trip in plain words from the journey, never a place. '' when not underway. */
/**
 * HERE while underway: the ground only (`the back streets` / `the open road`).
 * From/toward ends stay on the journey (and as separate place refs) — the full
 * "ground from X toward Y" string is STATUS chrome and must not paint as a place name (T10M).
 */
export const UNDERWAY_HERE = 'On the road between places';

export function underwayHereLabel(state: Pick<GameState, 'journey'>): string {
  const j = state.journey;
  if (!j || j.legsDone >= j.legsTotal) return '';
  const ground = (j.ground || 'road').replace(/\s+/g, ' ').trim().toLowerCase();
  return `the ${ground}`;
}

/** The underway sentinel is engine state. Any text a writer or player reads says the ground instead. */
export function roadInWords(text: string, state: Pick<GameState, 'journey'>): string {
  return text.replace(new RegExp(UNDERWAY_HERE, 'gi'), underwayHereLabel(state) || 'the road');
}

/** Player-facing place words. The underway sentinel is never a named location. */
export function prosePlaceName(state: GameState): string {
  const facing = playerFacingLocation(state);
  if (!facing || facing.toLowerCase() === UNDERWAY_HERE.toLowerCase()) {
    const trip = underwayHereLabel(state);
    if (trip) return trip;
    const from = (state.journey?.origin ?? state.journey?.from ?? '').trim();
    const to = (state.journey?.to ?? '').trim();
    if (from && to && from.toLowerCase() !== to.toLowerCase() && from.toLowerCase() !== UNDERWAY_HERE.toLowerCase() && to.toLowerCase() !== UNDERWAY_HERE.toLowerCase()) {
      return 'the road';
    }
    return 'the road';
  }
  return facing;
}

export function playerFacingLocation(state: GameState): string {
  const trip = underwayHereLabel(state);
  if (trip) return trip;
  const sheet = state.locationSheet?.name?.trim() ?? '';
  const here = state.currentLocation?.trim() ?? '';
  // 29z4 — after a move the sheet can still hold the place left; the place just entered wins.
  const raw =
    (sheet && (!here || sheetIsHere(sheet, here)) ? sheet : here)
    || sheet
    || state.activeDungeon?.dungeonName
    || '';
  const name = stripTimeClause(raw.trim());
  if (!name) return 'your surroundings';
  if (/^(every mind|every human|first blood|foundation core|the system)$/i.test(name)) {
    return 'your surroundings';
  }
  if (/&/.test(name)) return 'your surroundings';
  if (/\bzones?\b/i.test(name) && /\b(dungeon|dead|safe|quest)\b/i.test(name)) {
    return 'your surroundings';
  }
  const loreHit = (state.lorebook ?? []).find(
    (c) => c.name.toLowerCase() === name.toLowerCase()
  );
  if (loreHit && loreHit.type !== 'location' && loreHit.revealed !== true && (loreHit.lastSeenTurn ?? 0) <= 0) {
    return 'your surroundings';
  }
  if (name.toLowerCase() === UNDERWAY_HERE.toLowerCase()) return 'the road';
  return name;
}

/**
 * Lap 49 — a dungeon room's HERE key ("Cathedral Undercroft — Corridor") in prose words: "the Corridor in
 * Cathedral Undercroft". Painted as written, the key reads "Jax stood in Cathedral Undercroft — Corridor".
 */
export function proseRoomPlace(name: string, dungeonName: string | undefined): string {
  const raw = (name ?? '').replace(/\s+/g, ' ').trim();
  if (!raw || !dungeonName) return name;
  // "Title —" / "Title —   " (no room noun) must not become "the in Title".
  const emptyRoom = raw.match(/^(.+?)\s+[—–-]\s*(.*)$/);
  if (emptyRoom) {
    const title = emptyRoom[1]!.trim();
    const room = (emptyRoom[2] ?? '').trim().replace(/^the\s+/i, '');
    if (!title) return name;
    if (!room) return title;
    if (!sheetIsHere(title, dungeonName)) return name;
    return `the ${room} in ${title}`;
  }
  return name;
}

const LOCAL_SCENE_PLACE =
  /\b(?:tesco(?:\s+extra)?|aisle|shelves?|counter|till|checkout|fridge|shop floor|convenience store|micro[- ]?dungeon|doorway|threshold|interior|entrance|freezer|trolley)\b/i;

/**
 * Place name safe to use as an encounter origin ("it comes from X").
 * Prefer an aisle/shop/interior cue from recent prose — never the city or UK.
 */
export function encounterOriginPlace(state: GameState, recentProse = ''): string {
  const fromProse = recentProse.match(LOCAL_SCENE_PLACE)?.[0]?.trim();
  if (fromProse) return fromProse;
  const interactable = (state.locationSheet?.interactables ?? [])
    .map((item) => item.name?.trim())
    .find((name) => name && LOCAL_SCENE_PLACE.test(name));
  if (interactable) return interactable;
  const candidates = [
    state.locationSheet?.name,
    state.activeDungeon?.dungeonName,
    state.currentLocation,
  ];
  for (const raw of candidates) {
    const name = stripTimeClause((raw ?? '').trim());
    if (!name || isCityScaleOrigin(name) || /&/.test(name)) continue;
    return name;
  }
  return 'just ahead of you';
}

function isCityScaleOrigin(name: string): boolean {
  return (
    /^(?:your surroundings|nearby cover|just ahead of you)$/i.test(name)
    || /^(every mind|every human|first blood|foundation core)$/i.test(name)
    || /\b(uk|england|britain|united kingdom|urban ruin|peterborough)\b/i.test(name)
    || /^the opening of /i.test(name)
  );
}

/** Drop clock/event clauses so "hours after Registration" never reads as travel time. */
function stripTimeClause(name: string): string {
  return name
    .replace(/,\s*(?:hours?|days?|minutes?|moments?|weeks?)\s+after\b.*$/i, '')
    .replace(/,\s*after the last coach\b.*$/i, '')
    .replace(/\s+(?:hours?|days?)\s+after\b.*$/i, '')
    .trim()
    .replace(/[,\s]+$/, '');
}
