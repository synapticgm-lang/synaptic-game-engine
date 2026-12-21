/**
 * D-147 — ground or landscape on place records.
 * Each place record carries `ground`, the journey terrain of that place, taken from the atlas biome and
 * settlement kind, the hub's own blurb and kind, or the story place's source description and kind.
 * Road legs read this stored ground, so a road is described as the open road and not as "the back streets".
 * Nothing here reads words in a place name.
 */
import { WORLD_OUTLINES } from './worldOutlines.ts';
import { hubAliasLabels, hubsForBibleId } from './outdoorHubs.ts';
import type { GameState, JourneyTerrain, PlaceRecord } from './types.ts';

const key = (name: string | undefined) =>
  (name ?? '').replace(/^\s*(?:alone\s+(?:on|in|at)\s+)/i, '').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * Ground authored from a place's own source text where that text names the landscape, or where the
 * place is a road or a camp out on the road. Places not listed take the atlas biome, their kind, or streets.
 */
export const AUTHORED_PLACE_GROUND: Readonly<Record<string, JourneyTerrain>> = {
  // summoned-pact openings and hubs
  'a wayside shrine on the valespire road': 'road', // "The Valespire road is still miles of dust."
  'the stone outline of a building that is gone': 'road', // "Grass and open country in every direction."
  'a ruined bathhouse off the valespire roads': 'road',
  'cinderflow road': 'road', // "East road toward Ash Court territory."
  'cinderwake trail': 'road', // "Ash-heat road and pursuit tracks"
  'mireglass march': 'marsh', // "Reed water and false reflections"
  'pellane war camp': 'road', // "beyond the walls"
  'the integration scar': 'road', // "Final outdoor seam"
  'harbor quay': 'coast', // "Grain ships, smugglers, and quay gossip."
  // system-integration, void-audience, hollow-core, dungeon-transport: edges outside the built streets
  'dead zone border': 'road',
  'wild mana field edge': 'road',
  'rival core border': 'road',
  'academy scout camp': 'road',
  'seam crawlspace': 'road',
  // ascending-spire
  'climber camp': 'road', // "outside the gate"
  // fabled-legacy
  'greentooth trailhead': 'mountain', // "Lower hills path toward the Hollow Cairn."
  'hollow cairn approach': 'mountain', // "Deep-hills path"
  // cursed-keep
  'blackspine treeline': 'forest', // "Forest edge where kindling baskets tip over."
  'keep gate': 'road', // the gate is reached along the road from Greyhollow; its recorded trip reads "the open road"
  // salt-road-heist
  'salt road waystation': 'road', // "Staging point before the Consul's caravan."
  'consul caravan camp': 'road',
  'checkpoint rise': 'road',
  'harbor fence': 'coast', // "Coast buyers for hot ledgers."
  // hubless story places whose description names the landscape
  'a side-path off thornferry road': 'forest', // "Canopy keeps the side-path ... in twilight."
  'the peat-path into stillroot': 'marsh',
  "peat-cutters' camp": 'marsh',
  'a river ford turning green': 'road',
  'ridge watch point': 'mountain',
  'high rocky ridge': 'mountain',
  'ashline ridge lookout': 'mountain',
  'redmesa ridge above the claim': 'mountain',
  'redmesa dry creek': 'road',
  'the jagged wilds beyond the crater': 'road',
  'a blighted farm lane': 'road',
};

const BIOME_GROUND: Readonly<Record<string, JourneyTerrain>> = {
  forest: 'forest',
  wetland: 'marsh',
  mountain: 'mountain',
  coast: 'coast',
  sea: 'coast',
  plains: 'road',
  farm: 'road',
  desert: 'road',
  mine: 'road',
  river: 'road',
  urban: 'streets',
  industrial: 'streets',
  residential: 'streets',
  trade: 'streets',
  town: 'streets',
  park: 'streets',
  danger: 'streets',
};

/** Ground of an atlas settlement from its biome. A city or district is built streets whatever its biome. */
export function groundForAtlasSettlement(s: { kind: string; biome?: string; placeKind?: string }): JourneyTerrain {
  if (s.placeKind === 'road') {
    const g = s.biome ? BIOME_GROUND[s.biome] : undefined;
    return g && g !== 'streets' ? g : 'road';
  }
  if (s.kind === 'city' || s.kind === 'district') return 'streets';
  return (s.biome && BIOME_GROUND[s.biome]) || 'streets';
}

const atlasGround = new Map<string, JourneyTerrain>();
for (const outline of WORLD_OUTLINES) {
  for (const s of outline.settlements) {
    const ground = groundForAtlasSettlement(s);
    for (const n of [s.name, ...(s.aliases ?? [])]) {
      if (!atlasGround.has(key(n))) atlasGround.set(key(n), ground);
    }
  }
}

/** The ground a place record takes from its source data. */
export function sourcePlaceGround(
  place: Pick<PlaceRecord, 'name' | 'aliases' | 'kind' | 'biome' | 'settlementKind'>,
  bibleId: string | null | undefined,
): JourneyTerrain {
  const names = [place.name, ...(place.aliases ?? [])].map(key);
  for (const n of names) {
    const authored = AUTHORED_PLACE_GROUND[n];
    if (authored) return authored;
  }
  const hub = hubsForBibleId(bibleId).find(
    (h) => names.includes(key(h.name)) || (h.aliasRecords ?? []).some((a) => names.includes(key(a.label))),
  );
  if (place.biome) {
    return groundForAtlasSettlement({
      kind: place.settlementKind ?? 'town',
      biome: place.biome,
      placeKind: place.kind,
    });
  }
  for (const n of names) {
    const atlas = atlasGround.get(n);
    if (atlas) return atlas;
  }
  const kind = place.kind ?? hub?.kind;
  if (kind === 'road' || kind === 'camp') return 'road';
  return 'streets';
}

/** Give every place record without ground the ground of its source. Same array when nothing changes. */
export function withSourcePlaceGround(
  places: PlaceRecord[] | undefined,
  bibleId: string | null | undefined,
): PlaceRecord[] | undefined {
  if (!places?.length) return places;
  let changed = false;
  const next = places.map((p) => {
    if (p.ground) return p;
    changed = true;
    return { ...p, ground: sourcePlaceGround(p, bibleId) };
  });
  return changed ? next : places;
}

const slug = (name: string | undefined) =>
  (name ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);

/**
 * The live opening gives its opening place a per-game name (Selkham Foundation for the summoned-pact
 * stone outline, Quenmere Keep for Keep Gate). That minted place is the opening place the seed picked,
 * so it takes that place's ground. The picked opening place is identified by the stored card id, which
 * is the slug of the opening location, matched to the source place record or to source place data.
 */
export function openingSourceGround(
  state: Pick<GameState, 'places' | 'campaignBibleId' | 'openingEstablishment'>,
): { placeName: string; ground: JourneyTerrain } | undefined {
  const est = state.openingEstablishment;
  const placeName = est?.instance?.placeName?.trim();
  if (!placeName) return undefined;
  const ids = new Set<string>();
  if (est?.pickedHookId) ids.add(slug(est.pickedHookId));
  if (!ids.size) return undefined;
  const minted = key(placeName);
  const same = (n: string | undefined) => !!n && ids.has(slug(n));

  const source = (state.places ?? []).find(
    (p) =>
      key(p.name) !== minted
      && (same(p.name) || same(p.id.replace(/^place_/i, '')) || (p.aliases ?? []).some(same)),
  );
  if (source) {
    return { placeName, ground: source.ground ?? sourcePlaceGround(source, state.campaignBibleId) };
  }
  for (const n of Object.keys(AUTHORED_PLACE_GROUND)) {
    if (same(n)) return { placeName, ground: AUTHORED_PLACE_GROUND[n]! };
  }
  for (const h of hubsForBibleId(state.campaignBibleId)) {
    if ([h.name, ...hubAliasLabels(h)].some(same)) {
      return { placeName, ground: sourcePlaceGround({ name: h.name, kind: h.kind }, state.campaignBibleId) };
    }
  }
  for (const outline of WORLD_OUTLINES) {
    for (const s of outline.settlements) {
      if ([s.name, ...(s.aliases ?? [])].some(same)) {
        return { placeName, ground: groundForAtlasSettlement(s) };
      }
    }
  }
  return undefined;
}

/** Ground of a place named on a trip: stored ground, else the opening source ground for the minted opening place. */
export function groundOfPlace(
  state: Pick<GameState, 'places' | 'campaignBibleId' | 'openingEstablishment'>,
  place: PlaceRecord | undefined,
  name: string,
): JourneyTerrain | undefined {
  if (place?.ground) return place.ground;
  const opening = openingSourceGround(state);
  if (opening && key(opening.placeName) === key(place?.name ?? name)) return opening.ground;
  return place ? sourcePlaceGround(place, state.campaignBibleId) : undefined;
}

/**
 * Ground every place record from its source, including the live opening's minted place, which takes
 * the ground of the opening place it stands for. Same state when nothing changes.
 */
export function withStatePlaceGround<T extends Pick<GameState, 'places' | 'campaignBibleId' | 'openingEstablishment'>>(state: T): T {
  if (!state.places?.length) return state;
  const opening = openingSourceGround(state);
  let places = state.places;
  if (opening) {
    const target = places.find((p) => !p.ground && key(p.name) === key(opening.placeName));
    if (target) places = places.map((p) => (p === target ? { ...p, ground: opening.ground } : p));
  }
  const grounded = withSourcePlaceGround(places, state.campaignBibleId);
  return grounded !== state.places ? { ...state, places: grounded } : state;
}
