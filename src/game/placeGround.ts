/**
 * D-147 — ground or landscape on place records.
 * Each place record carries `ground`, the journey terrain of that place, taken from the atlas biome and
 * settlement kind, the hub's own blurb and kind, or the story place's source description and kind.
 * Road legs read this stored ground, so a road is described as the open road and not as "the back streets".
 * Nothing here reads words in a place name.
 */
import { WORLD_OUTLINES } from '@/data/worldOutlines';
import { hubsForBibleId } from './outdoorHubs';
import type { JourneyTerrain, PlaceRecord } from './types';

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
