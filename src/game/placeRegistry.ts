/**
 * q50-MAP2 — one registration entry and one exits reader for playable places.
 * No atlas row, no biome/kind invent, no discoveredLocations write, no prose parsing.
 */
import {
  WRITER_CLOSED_PLACE_KINDS,
  WRITER_PLACE_KINDS,
  type GameState,
  type PlaceExitRow,
  type PlaceKind,
  type PlaceRecord,
  type WriterClosedPlaceKind,
  type WriterPlaceKind,
} from './types';
import { dungeonRoomPlace, isKnownOnlyPlace, placeIdFromName, resolvePlace } from './places';
import { hubTravelTargets, hubsForBibleId, matchHub } from './outdoorHubs';
import { withStatePlaceGround } from './placeGround';
import { isJourneyUnderway, isRoadLabel, isTripHere } from './travelJourney';
import { placeScale } from './placeAuthority';

/** One `newPlaces` row as the writer schema requires it (`openRouterChat.ts` `withWriterNewPlaces`). */
export type WriterNewPlace = { name: string; kind: WriterPlaceKind; exitsTo: string[] };

function isClosedWriterKind(kind: WriterPlaceKind): kind is WriterClosedPlaceKind {
  return WRITER_CLOSED_PLACE_KINDS.some((k) => k === kind);
}

function tidy(name: string | undefined | null): string {
  return (name ?? '').replace(/\s+/g, ' ').trim();
}

/** Article-stripped place key for Travel-HERE compares (OPEN9). */
export function barePlaceKey(name: string | undefined | null): string {
  return tidy(name).toLowerCase().replace(/^(?:the|a|an)\s+/, '');
}

/**
 * FOURSLOT2 — single owner for "is this the same place?" across ids / aliases / opening synthetics.
 * Resolves place_* ids, "where this tale opens", hub aliases, and place-record aliases to one
 * display name (prefer registry name). Null only when raw is empty.
 */
export function canonicalPlaceKey(state: GameState, raw: string | null | undefined): string {
  const t = tidy(raw);
  if (!t) return '';
  // place_* id → registry name.
  if (/^place_/i.test(t)) {
    const byId = (state.places ?? []).find((p) => p.id === t || p.id.toLowerCase() === t.toLowerCase());
    if (byId?.name) return barePlaceKey(byId.name);
  }
  // Opening synthetic ("where this tale opens" / its place_ id) → recorded opening / card place.
  const bare = barePlaceKey(t);
  if (
    bare === 'where this tale opens'
    || /^place_where-this-tale-opens$/i.test(t)
    || bare === 'where-this-tale-opens'
  ) {
    const open =
      tidy(state.circling?.openingPlace)
      || tidy(state.openingEstablishment?.card?.place)
      || tidy(state.openingEstablishment?.answers?.where)
      || tidy(state.currentLocation);
    if (open && !/^where this tale opens$/i.test(open) && !/^place_where-this-tale-opens$/i.test(open)) {
      return barePlaceKey(canonicalTravelDest(state, open) ?? open);
    }
    if (open) return barePlaceKey(open);
  }
  const canon = canonicalTravelDest(state, t);
  if (canon) return barePlaceKey(canon);
  const hit = resolvePlace(state.places, t);
  if (hit?.name) return barePlaceKey(hit.name);
  return bare;
}

/** D-107 — the record a townsfolk place name resolves to. Never makes one: no record, no townsfolk. */
function townsfolkRecord(state: GameState, name: string | null | undefined): PlaceRecord | null {
  const raw = tidy(name);
  if (!raw) return null;
  // D-136: a record that is only known of, and not visited, is not a mapped place for townsfolk (D-107).
  const mapped = (state.places ?? []).filter((p) => !isKnownOnlyPlace(p));
  return resolvePlace(mapped, raw) ?? resolvePlace(mapped, canonicalPlaceKey(state, raw));
}

/** True when the engine already placed townsfolk at this place's record (aliases share it). */
export function townsfolkSeededAt(state: GameState, name: string | null | undefined): boolean {
  return !!townsfolkRecord(state, name)?.townsfolkSeeded;
}

/** D-110 — the kind on this place's record (a record with none is a settled place, D-108). Null when no record resolves. */
export function placeKindAt(state: GameState, name: string | null | undefined): PlaceKind | null {
  const rec = townsfolkRecord(state, name);
  return rec ? rec.kind ?? 'town' : null;
}

/** Flag the record for this place townsfolk-seeded. Same state when no record resolves or it is already flagged. */
export function markTownsfolkSeeded(state: GameState, name: string | null | undefined): GameState {
  const rec = townsfolkRecord(state, name);
  if (!rec || rec.townsfolkSeeded) return state;
  return {
    ...state,
    places: (state.places ?? []).map((p) => (p.id === rec.id ? { ...p, townsfolkSeeded: true } : p)),
  };
}

/**
 * OPEN9 / FOURSLOT2 — true when Travel dest is the current place (aliases / ids / articles / canon).
 * Used at chip emission and when a stale Travel chip is picked.
 *
 * Position model: two labels are the same place when they share a canonicalPlaceKey or the same
 * place-record id. A registered sub-area (Trash Cans…) with a different id from its parent
 * (Dark Alley) is a real change of position — Travel between them stays legal. Substring
 * includes only apply when neither side resolves to a distinct registered place id.
 */
export function isTravelDestHere(state: GameState, dest: string | null | undefined): boolean {
  const d = tidy(dest);
  const here = tidy(state.currentLocation);
  if (!d || !here) return false;
  const hereKey = canonicalPlaceKey(state, here);
  const destKey = canonicalPlaceKey(state, d);
  if (hereKey && destKey && hereKey === destKey) return true;

  const hereRec = resolvePlace(state.places, here) ?? resolvePlace(state.places, hereKey);
  const destRec = resolvePlace(state.places, d) ?? resolvePlace(state.places, destKey);
  if (hereRec?.id && destRec?.id && hereRec.id === destRec.id) return true;
  // Distinct registered places (parent vs sub-area) → not HERE.
  if (hereRec?.id && destRec?.id && hereRec.id !== destRec.id) return false;

  const dBare = barePlaceKey(d);
  const hereBare = barePlaceKey(here);
  if (dBare && hereBare && dBare === hereBare) return true;
  // Unregistered fallback: substring only when one side fully contains the other as a place phrase.
  if (dBare && hereBare && (dBare.includes(hereBare) || hereBare.includes(dBare))) {
    return true;
  }
  // Place-record aliases for HERE.
  for (const a of hereRec?.aliases ?? []) {
    if (barePlaceKey(a) === dBare || barePlaceKey(a) === destKey) return true;
  }
  return false;
}

/**
 * Brief 79 B — on a journey leg its own ends (from / to) are reached only by the journey pad
 * (`journeyPadChips`: Walk on `journey:onward`, Turn back `journey:turn-back`). Exit sources mint no move there.
 */
export function isJourneyLegEnd(state: GameState, dest: string | null | undefined): boolean {
  const j = state.journey;
  if (!j || !isJourneyUnderway(state)) return false;
  const key = canonicalPlaceKey(state, dest);
  return !!key && (key === canonicalPlaceKey(state, j.from) || key === canonicalPlaceKey(state, j.to));
}

/** Quest/lead copy ("the village moot about the blight"), not an atmospheric HERE name. */
function isQuestPlaceDescription(t: string): boolean {
  return ` ${t.toLowerCase()} `.includes(' about ');
}

/**
 * TRAINLOOP4 B — one owner for Travel destination display names.
 * Hub / place registry first; then (description-shaped only) a shorter registry name
 * contained in quest/lead copy ("the village moot about the blight" → "Village Moot").
 * Never remaps atmospheric place names that merely contain a hub substring (West Wall).
 * Null when nothing in the registry matches — Travel callers must not invent a label.
 */
export function canonicalTravelDest(state: GameState, raw: string | null | undefined): string | null {
  const t = tidy(raw);
  if (!t) return null;
  // place_* id → registry display name (FOURSLOT2).
  if (/^place_/i.test(t)) {
    const byId = (state.places ?? []).find((p) => p.id === t || p.id.toLowerCase() === t.toLowerCase());
    if (byId?.name) return byId.name;
  }
  if (/^where this tale opens$/i.test(t) || /^place_where-this-tale-opens$/i.test(t)) {
    const open =
      tidy(state.circling?.openingPlace)
      || tidy(state.openingEstablishment?.card?.place)
      || tidy(state.openingEstablishment?.answers?.where);
    // Never recurse into another "where this tale opens" (hero-awakening / blank openers).
    if (open && !/^where this tale opens$/i.test(open) && !/^place_where-this-tale-opens$/i.test(open)) {
      const hubs = hubsForBibleId(state.campaignBibleId);
      const hub = matchHub(hubs, open);
      if (hub?.name) return hub.name;
      const exact = resolvePlace(state.places, open);
      if (exact?.name) return exact.name;
      return open;
    }
    if (open) return open;
  }
  const hubs = hubsForBibleId(state.campaignBibleId);
  const hub = matchHub(hubs, t);
  if (hub?.name) return hub.name;
  const key = t.toLowerCase();
  const desc = isQuestPlaceDescription(t);
  const hit = { name: '', len: 0 };
  if (desc) {
    const consider = (name: string | undefined | null) => {
      const n = tidy(name);
      if (!n || n.length < 4) return;
      const nl = n.toLowerCase();
      if (nl === key) return;
      if (key.includes(nl) && nl.length > hit.len) {
        hit.name = n;
        hit.len = nl.length;
      }
    };
    for (let i = 0; i < hubs.length; i++) consider(hubs[i]!.name);
    for (const p of state.places ?? []) {
      if (p.closed || p.arcStatus === 'closed') continue;
      consider(p.name);
      for (const a of p.aliases ?? []) consider(a);
      // Hubless story exits (Village Moot off Overgrown Station) count as registry names.
      for (const ex of p.exits ?? []) consider(ex);
    }
    if (hit.len > 0) return hit.name;
  }
  const exact = resolvePlace(state.places, t);
  if (exact?.name) return exact.name;
  return null;
}

/** Parent from stored / opening-card place data / from-hub — never a label substring. */
function parentHubOf(state: GameState, raw: string, from?: string): string {
  const hubs = hubsForBibleId(state.campaignBibleId);
  const existing = resolvePlace(state.places, raw);
  const stored = tidy(existing?.parentHub);
  if (stored) return matchHub(hubs, stored)?.name ?? stored;
  const card = state.openingEstablishment?.card;
  const cardPlace = tidy(card?.place).toLowerCase();
  const rawKey = raw.toLowerCase();
  if (card?.parentHub && cardPlace && cardPlace === rawKey) return tidy(card.parentHub);
  // Opening HERE may drift from card.place; card.parentHub or card.place-as-hub is still the hub.
  if (!matchHub(hubs, raw)) {
    const here = tidy(state.currentLocation).toLowerCase();
    const opening = tidy(state.circling?.openingPlace).toLowerCase();
    const atOpen =
      here === rawKey
      && (!state.circling?.prevPlace || (!!opening && (opening === rawKey || opening === here)));
    if (atOpen) {
      if (card?.parentHub) return tidy(card.parentHub);
      const cardHub = matchHub(hubs, card?.place);
      if (cardHub) return cardHub.name;
    }
  }
  return matchHub(hubs, from)?.name ?? '';
}

function sourceId(state: GameState, label: string, explicit?: string): string {
  const given = tidy(explicit);
  if (given) return given;
  const key = tidy(label).toLowerCase();
  const sheet = state.locationSheet?.exits ?? [];
  for (let i = 0; i < sheet.length; i++) {
    const ex = sheet[i]!;
    if (tidy(ex.label).toLowerCase() === key && tidy(ex.id)) return tidy(ex.id);
  }
  const hub = matchHub(hubsForBibleId(state.campaignBibleId), label);
  if (hub?.id) return hub.id;
  const place = resolvePlace(state.places, label);
  if (place?.id && tidy(place.name).toLowerCase() === key) return place.id;
  return '';
}

function pushExit(out: PlaceExitRow[], seen: Set<string>, state: GameState, label: string, explicit?: string) {
  const e = tidy(label);
  const key = e.toLowerCase();
  if (!e || seen.has(key)) return;
  const place = resolvePlace(state.places, e);
  if (place && (place.closed || place.arcStatus === 'closed')) return;
  seen.add(key);
  const id = sourceId(state, e, explicit);
  let shown = e;
  if (/^place_[a-z0-9-]+$/i.test(e)) {
    const named = (state.places ?? []).find((p) => p.id === e);
    shown = named?.name && !/^place_/i.test(named.name) ? tidy(named.name) : '';
  }
  if (!shown || /^place_[a-z0-9-]+$/i.test(shown)) return;
  out.push({ id: id || e, label: shown });
}

function labelsToRows(state: GameState, labels: string[]): PlaceExitRow[] {
  const out: PlaceExitRow[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < labels.length; i++) pushExit(out, seen, state, labels[i] ?? '');
  return out;
}

/** Sheet exits for this non-hub place. Null when the sheet is for somewhere else or has none. */
function sheetExitRows(state: GameState, raw: string): PlaceExitRow[] | null {
  const sheet = state.locationSheet;
  const exits = sheet?.exits ?? [];
  if (!exits.length) return null;
  const sheetName = tidy(sheet?.name).toLowerCase();
  if (sheetName && sheetName !== raw.toLowerCase()) return null;
  const out: PlaceExitRow[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < exits.length; i++) {
    const ex = exits[i]!;
    pushExit(out, seen, state, ex.label, ex.id);
  }
  return out.length ? out : null;
}

/** Hubless stories (28p): story-place rows already on the save are the travel graph. */
function storyPlaceExitLabels(state: GameState, raw: string, hubName: string): string[] {
  const hereKeys = new Set([raw.toLowerCase(), hubName.toLowerCase()]);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const p of state.places ?? []) {
    if (p.settlementKind !== 'story-place') continue;
    if (p.closed || p.arcStatus === 'closed') continue;
    const n = tidy(p.name);
    const key = n.toLowerCase();
    if (!n || hereKeys.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push(n);
  }
  return out;
}

/**
 * Exits ensurePlaceOnMap would write, without writing.
 * Hub → hub travel targets. Non-hub with a location sheet → that sheet.
 * Hubless bible → story-place pool (+ way back). Else the hub-graph seed.
 * Open outdoor places never seed empty when any linked place exists.
 */
/** Same-region and neighboring atlas settlements. Not the bible's hub list. */
function atlasNeighborLabels(state: GameState, raw: string): string[] {
  const settlements = state.worldAtlas?.settlements ?? [];
  if (!settlements.length) return [];
  const key = raw.toLowerCase();
  const here = settlements.find(
    (s) =>
      s.name.toLowerCase() === key
      || s.id.toLowerCase() === key
      || (s.aliases ?? []).some((a) => a.toLowerCase() === key)
  );
  if (!here) return [];
  const region = state.worldAtlas?.regions?.find((r) => r.id === here.regionId);
  const regionIds = new Set([here.regionId, ...(region?.connections ?? [])]);
  const same: string[] = [];
  const near: string[] = [];
  for (const s of settlements) {
    if (s.name.toLowerCase() === here.name.toLowerCase()) continue;
    if (!regionIds.has(s.regionId)) continue;
    if (s.regionId === here.regionId) same.push(s.name);
    else near.push(s.name);
  }
  same.sort();
  near.sort();
  return [...same, ...near];
}

function seedExitRows(state: GameState, raw: string, from?: string): PlaceExitRow[] {
  const hubs = hubsForBibleId(state.campaignBibleId);
  const hub = matchHub(hubs, raw);
  const hubName = hub?.name ?? raw;
  const existing = resolvePlace(state.places, hubName) ?? resolvePlace(state.places, raw);
  if (existing?.closed || existing?.arcStatus === 'closed') return [];
  const parentHub = hub ? '' : parentHubOf(state, raw, from);
  const indoorLocal = !hub && placeScale(raw) === 'indoor';
  const storySiblings = !hubs.length && storyPlaceExitLabels(state, raw, hubName).length > 0;
  const out: PlaceExitRow[] = [];
  const seen = new Set<string>();
  const notHere = (n: string) => {
    const key = n.toLowerCase();
    return !!n && key !== hubName.toLowerCase() && key !== raw.toLowerCase();
  };
  // Way back from travel / opening always links first when it is a real other place.
  const back = tidy(from);
  if (notHere(back)) pushExit(out, seen, state, back);
  // Atlas towns (Port Crescent) travel to their own region, not the bible hub list.
  const atlas = atlasNeighborLabels(state, raw);
  if (atlas.length) {
    for (let i = 0; i < atlas.length; i++) {
      const n = atlas[i] ?? '';
      if (!notHere(n)) continue;
      pushExit(out, seen, state, n);
    }
    if (out.length) return out.slice(0, 5);
  }
  if (hub) {
    const names = hubTravelTargets({ ...state, currentLocation: hub.name });
    for (let i = 0; i < names.length; i++) {
      const n = names[i] ?? '';
      if (!notHere(n)) continue;
      pushExit(out, seen, state, n);
    }
    return out.slice(0, 5);
  }
  const sheet = sheetExitRows(state, raw);
  if (sheet) {
    for (let i = 0; i < sheet.length; i++) {
      const row = sheet[i]!;
      if (!notHere(row.label)) continue;
      pushExit(out, seen, state, row.label, row.id);
    }
    if (out.length) return out.slice(0, 5);
  }
  // A room under a parent keeps that door. No parent: fall through to a hub, a sibling, or any other open place.
  if (indoorLocal && !storySiblings && notHere(parentHub)) {
    pushExit(out, seen, state, parentHub);
    if (out.length) return out.slice(0, 5);
  }
  if (!hubs.length) {
    // 28p / MAP2: hubless worlds keep the story-place graph (Ford Camp → other Millstone places).
    const story = storyPlaceExitLabels(state, raw, hubName);
    for (let i = 0; i < story.length; i++) pushExit(out, seen, state, story[i] ?? '');
  } else {
    const exitSource = parentHub || hubName;
    const seed = [parentHub, ...hubTravelTargets({ ...state, currentLocation: exitSource })];
    for (let i = 0; i < seed.length; i++) {
      const n = seed[i] ?? '';
      if (!notHere(n)) continue;
      pushExit(out, seen, state, n);
    }
  }
  // Last resort: one open neighbour — same building, same region, or an atlas link. Not an arbitrary other place.
  if (!out.length) {
    for (const p of state.places ?? []) {
      if (p.closed || p.arcStatus === 'closed') continue;
      const n = tidy(p.name);
      if (!notHere(n) || !isNeighbourPlace(state, raw, n)) continue;
      pushExit(out, seen, state, n);
      if (out.length) break;
    }
  }
  return out.slice(0, 5);
}

function sameWords(a: string, b: string): boolean {
  return tidy(a).toLowerCase() === tidy(b).toLowerCase();
}

/** Same building (parent hub), same region, or an atlas link. */
function isNeighbourPlace(state: GameState, hereName: string, otherName: string): boolean {
  const here = resolvePlace(state.places, hereName);
  const other = resolvePlace(state.places, otherName);
  if (!here || !other) return false;
  const parent = tidy(here.parentHub);
  const otherParent = tidy(other.parentHub);
  if (parent && otherParent && sameWords(parent, otherParent)) return true;
  if (parent && sameWords(parent, other.name)) return true;
  if (otherParent && sameWords(otherParent, here.name)) return true;
  if (here.regionId && other.regionId && here.regionId === other.regionId) return true;
  return atlasNeighborLabels(state, here.name).some((n) => sameWords(n, other.name));
}

function playerAt(state: GameState, name: string): boolean {
  const here = tidy(state.currentLocation);
  if (!here) return false;
  if (sameWords(here, name)) return true;
  const place = resolvePlace(state.places, name);
  return !!place && (sameWords(here, place.name) || (place.aliases ?? []).some((a) => sameWords(here, a)));
}

function atOpening(state: GameState): boolean {
  if ((state.turn ?? 0) <= 1) return true;
  return state.openingEstablishment?.complete === false;
}

/** An open quest step is already tracking a way through this place. */
function scriptedEscape(state: GameState, name: string): boolean {
  const key = tidy(name).toLowerCase();
  if (!key) return false;
  for (const quest of state.quests ?? []) {
    if (quest.status !== 'active' && quest.status !== 'hidden') continue;
    const spots = [quest.location, quest.leadsTo, ...(quest.objectives ?? []).flatMap((o) => [o.place, o.placeId])];
    const named = spots.some((s) => tidy(s).toLowerCase() === key);
    const open = (quest.objectives ?? []).some((o) => !o.completed);
    if (named && open) return true;
  }
  return false;
}

function asOpen(state: GameState, placeId: string): GameState {
  return {
    ...state,
    places: (state.places ?? []).map((p) =>
      p.id === placeId ? { ...p, closed: false, arcStatus: p.arcStatus === 'closed' ? 'open' : p.arcStatus } : p
    ),
  };
}

/** Exit rows for HERE. A missing record is read through the same seed ensurePlaceOnMap writes. */
export function placeExitRows(state: GameState, name?: string | null): PlaceExitRow[] {
  const raw = tidy(name ?? state.currentLocation);
  if (!raw) return [];
  const room = dungeonRoomPlace(state, raw);
  const hubs = hubsForBibleId(state.campaignBibleId);
  const place =
    resolvePlace(state.places, raw)
    ?? (room ? resolvePlace(state.places, room) : null)
    ?? resolvePlace(state.places, matchHub(hubs, raw)?.name ?? '');
  if (place) {
    const closed = !!(place.closed || place.arcStatus === 'closed');
    const stranded = playerAt(state, place.name) && (atOpening(state) || !scriptedEscape(state, place.name));
    if (closed && !stranded) return [];
    const stored = place.exits ?? [];
    if (stored.length > 0) return labelsToRows(state, stored);
    // An empty list on a built card is a hole unless the place is flagged closed and the player is not in it.
    const view = closed ? asOpen(state, place.id) : state;
    return seedExitRows(view, place.name);
  }
  if (room || isRoadLabel(raw) || isTripHere(state, raw)) return [];
  return seedExitRows(state, raw);
}

/** Exit labels. A closed place the player is not standing in, with a scripted way through, stays empty. */
export function placeExits(state: GameState, name?: string | null): string[] {
  return placeExitRows(state, name).map((row) => row.label);
}

/** Close a lead-copy place row once it remaps to a real registry place (FORDCAMP trap). */
function closeRemappedDescriptionPlace(state: GameState, rawIn: string, canon: string): GameState {
  if (!rawIn || !canon || rawIn.toLowerCase() === canon.toLowerCase()) return state;
  let changed = false;
  const places = (state.places ?? []).map((p) => {
    if (tidy(p.name).toLowerCase() !== rawIn.toLowerCase()) return p;
    if (p.closed || p.arcStatus === 'closed') return p;
    changed = true;
    return { ...p, closed: true, arcStatus: 'closed' as const };
  });
  return changed ? { ...state, places } : state;
}

/** Sole registration entry. No-op when closed or exits already filled. `kind` goes only on a record made here (D-110). */
export function ensurePlaceOnMap(state: GameState, name?: string | null, from?: string | null, kind?: PlaceKind): GameState {
  const rawIn = tidy(name ?? state.currentLocation);
  if (!rawIn || isRoadLabel(rawIn) || isTripHere(state, rawIn)) return state;
  if (dungeonRoomPlace(state, rawIn)) return state;
  // TRAINLOOP4 B — description-shaped names only; atmospheric HERE keeps its own record.
  const raw = isQuestPlaceDescription(rawIn)
    ? (canonicalTravelDest(state, rawIn) ?? rawIn)
    : rawIn;
  let working = state;
  if (isQuestPlaceDescription(rawIn) && raw.toLowerCase() !== rawIn.toLowerCase()) {
    working = closeRemappedDescriptionPlace(working, rawIn, raw);
    if (tidy(working.currentLocation).toLowerCase() === rawIn.toLowerCase()) {
      working = { ...working, currentLocation: raw };
    }
  }
  const hubs = hubsForBibleId(working.campaignBibleId);
  const hub = matchHub(hubs, raw);
  const hubName = hub?.name ?? raw;
  const cafeTwin = /\bcafe\b/i.test(raw)
    ? (working.places ?? []).find((p) => /\bcafe\b/i.test(p.name ?? ''))
    : undefined;
  const existing = resolvePlace(working.places, hubName) ?? resolvePlace(working.places, raw) ?? cafeTwin;
  const closed = !!(existing?.closed || existing?.arcStatus === 'closed');
  const stranded = !!existing && playerAt(working, existing.name) && (atOpening(working) || !scriptedEscape(working, existing.name));
  if (closed && !stranded) return working;
  if (existing && (existing.exits?.length ?? 0) > 0) return working;

  const parentHub = hub ? '' : parentHubOf(working, raw, from ?? undefined);
  const seedState = closed && existing ? asOpen(working, existing.id) : working;
  const exits = seedExitRows(seedState, raw, from ?? undefined).map((row) => row.label);
  // Never lock an open place as a built card with zero exits (Ford Camp hubless hole).
  const lockCard = exits.length > 0;
  if (existing) {
    const patched: PlaceRecord = {
      ...existing,
      exits,
      ...(lockCard ? { cardBuiltTurn: working.turn ?? 0 } : {}),
      parentHub: hub ? existing.parentHub : existing.parentHub || parentHub || undefined,
      aliases: Array.from(new Set([...(existing.aliases ?? []), hubName, raw])).slice(0, 12),
    };
    return withStatePlaceGround({
      ...working,
      places: (working.places ?? []).map((p) => (p.id === existing.id ? patched : p)),
    });
  }
  const row: PlaceRecord = {
    id: placeIdFromName(hubName),
    name: hubName,
    aliases: Array.from(new Set([hubName, raw])).slice(0, 12),
    ...(kind ? { kind } : {}),
    mapScale: 'street',
    arcStatus: 'open',
    exits,
    ...(lockCard ? { cardBuiltTurn: working.turn ?? 0 } : {}),
    parentHub: hub ? undefined : parentHub || undefined,
  };
  return withStatePlaceGround({ ...working, places: [...(working.places ?? []), row] });
}

/** Validate exitsTo against the hub graph; register through ensurePlaceOnMap. */
export function applyWriterNewPlaces(
  state: GameState,
  newPlaces: WriterNewPlace[] | null | undefined
): GameState {
  if (!newPlaces?.length) return state;
  const hubs = hubsForBibleId(state.campaignBibleId);
  let next = state;
  for (let i = 0; i < newPlaces.length; i++) {
    const row = newPlaces[i]!;
    const placeName = tidy(row.name);
    if (placeName.length < 3) continue;
    const writerKind = row.kind;
    if (isClosedWriterKind(writerKind)) {
      if (resolvePlace(next.places, placeName)) continue;
      const parentHub = parentHubOf(next, placeName, next.currentLocation);
      next = {
        ...next,
        places: [
          ...(next.places ?? []),
          {
            id: placeIdFromName(placeName),
            name: placeName,
            aliases: [placeName],
            mapScale: 'street',
            arcStatus: 'closed',
            closed: true,
            exits: [],
            cardBuiltTurn: next.turn ?? 0,
            parentHub: parentHub || undefined,
          },
        ],
      };
      continue;
    }
    const validated: string[] = [];
    const seen = new Set<string>();
    const want = row.exitsTo;
    for (let j = 0; j < want.length; j++) {
      const e = tidy(want[j]);
      const key = e.toLowerCase();
      if (!e || seen.has(key)) continue;
      const asHub = matchHub(hubs, e);
      const asPlace = resolvePlace(next.places, e);
      if (!asHub && !asPlace) continue;
      seen.add(key);
      validated.push(asHub?.name ?? asPlace?.name ?? e);
    }
    if (want.length > 0 && validated.length === 0) continue;
    next = ensurePlaceOnMap(next, placeName, next.currentLocation, writerKind);
    if (!validated.length) continue;
    const place = resolvePlace(next.places, placeName);
    if (!place || place.closed || place.arcStatus === 'closed') continue;
    next = {
      ...next,
      places: (next.places ?? []).map((p) =>
        p.id === place.id ? { ...p, exits: validated.slice(0, 5) } : p
      ),
    };
  }
  return next;
}

/** A row off the writer schema (a kind not on `WRITER_PLACE_KINDS`, a missing name or exits list) is dropped, never guessed. */
function writerNewPlaceRow(raw: unknown): WriterNewPlace | null {
  if (!raw || typeof raw !== 'object') return null;
  const { name, kind, exitsTo } = raw as Record<string, unknown>;
  if (typeof name !== 'string' || typeof kind !== 'string') return null;
  if (!Array.isArray(exitsTo) || !exitsTo.every((e) => typeof e === 'string')) return null;
  const known = WRITER_PLACE_KINDS.find((k) => k === kind.toLowerCase());
  return known ? { name, kind: known, exitsTo } : null;
}

/** Structured newPlaces from a writer JSON body (never from prose). */
export function newPlacesFromWriterPayload(raw: unknown): WriterNewPlace[] | undefined {
  if (raw == null) return undefined;
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    const t = raw.trim();
    if (!t.startsWith('{')) return undefined;
    try {
      obj = JSON.parse(t);
    } catch {
      return undefined;
    }
  }
  if (!obj || typeof obj !== 'object') return undefined;
  const places = (obj as { newPlaces?: unknown }).newPlaces;
  if (!Array.isArray(places)) return undefined;
  return places.map(writerNewPlaceRow).filter((row): row is WriterNewPlace => row !== null);
}
