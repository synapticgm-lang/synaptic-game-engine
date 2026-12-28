import type { EngineMode } from '@/game/types';
import type { WorldOutlineDef, WorldOutlineSettlement } from '@/data/worldOutlines';

/** DRAFT (box prep 23 Oct 2026) for Order 05 Phase A + Order 06 (BYOW).
 *  One outline = a template. A world supplies a WorldMapTweak; the engine applies it deterministically.
 *  No generator, no hash fallback: every premade pins one, custom worlds score by premise tags. */

export type MapTransform = 'none' | 'flipX' | 'flipY' | 'rot90' | 'rot180' | 'rot270';

export interface WorldMapTweak {
  outlineId: string;
  /** region or settlement id -> world's own name */
  rename?: Record<string, string>;
  /** region or settlement ids to remove (links rewired through, graph must stay connected) */
  drop?: string[];
  /** new settlements on existing regions (blurb/biome from the world skeleton) */
  add?: Array<Pick<WorldOutlineSettlement, 'id' | 'name' | 'regionId' | 'kind' | 'biome' | 'blurb'> & { questTags?: string[]; allowsDungeon?: boolean }>;
  /** bible hub id -> settlement id on this map (every bible hub must resolve) */
  hubs?: Record<string, string>;
  transform?: MapTransform;
  /** terrain/biome tag swap, e.g. { coast: 'ice', forest: 'pine' } */
  retheme?: Record<string, string>;
  startingRegionId?: string;
}

/** Layout x/y (0-10) for the 4 original outlines, so flip/rotate works on them too. Ids unchanged. */
export const ORIGINAL_LAYOUT: Record<string, Record<string, [number, number]>> = {
  'crescent-isles': { 'harbor-ring': [5, 6], 'reed-flats': [2, 7], 'salt-markets': [8, 7], mistwood: [1, 4], cliffwatch: [9, 4], 'ash-caldera': [3, 1], 'outer-reef': [7, 1] },
  'spine-marches': { lowgate: [3, 6], 'green-fold': [1, 7], 'stone-stair': [5, 5], 'river-bend': [1, 4], 'high-saddle': [7, 4], 'deep-delve': [5, 2], reedfen: [0, 1], 'east-steppe': [9, 3] },
  'grid-metro': { 'central-ward': [5, 5], 'market-strip': [7, 6], riverfront: [3, 6], 'industrial-belt': [9, 4], parklands: [2, 3], suburbs: [4, 1], 'dead-zone-edge': [8, 1] },
  'shatter-coast': { saltmar: [2, 7], brinewatch: [3, 5], 'tide-road': [4, 8], lampwood: [2, 3], 'granite-stair': [6, 7], 'reedfen-inland': [1, 1], stonevein: [8, 6], 'storm-isles': [10, 8] },
};

/** Premise tags per outline for the custom-world picker (scored, never hashed). Extra outlines carry .tags; these cover the originals. */
export const ORIGINAL_TAGS: Record<string, string[]> = {
  'crescent-isles': ['islands', 'archipelago', 'sea', 'coast', 'tropical', 'region'],
  'spine-marches': ['mountain', 'frontier', 'region', 'steppe', 'war', 'valley'],
  'grid-metro': ['urban', 'modern', 'city', 'system', 'apocalypse', 'gates'],
  'shatter-coast': ['coast', 'smugglers', 'port', 'guilds', 'region', 'dragon'],
};

/** Proposed pin per world (41 bibles in RAW_CAMPAIGN_BIBLES: 38 premade + 3 blank canvases).
 *  null = closed story (PYOA): no world map, interiors only (current behaviour kept).
 *  'premise' = custom world: picked by scoreOutlineForPremise at BYOW expand time and saved. */
export const WORLD_MAP_PINS: Record<string, { outlineId: string | null | 'premise'; transform?: MapTransform; retheme?: Record<string, string>; why: string }> = {
  'system-integration': { outlineId: 'grid-metro', why: 'already pinned; modern city after Integration' },
  'summoned-pact': { outlineId: 'great-city-hinterland', why: 'Valespire cathedral capital + Mireglass, Cinderwake, Sump, Argent, West Wall hubs' },
  'hero-awakening': { outlineId: 'grid-metro', transform: 'flipX', why: 'was null (no map); modern awakening city, mirrored so it differs from System Integration (or merge with SI per audit)' },
  'gatebreak-ward': { outlineId: 'grid-metro', transform: 'rot180', retheme: { park: 'gate-scar' }, why: 'city with monster gates; Ward 9 = suburbs slot' },
  'ascending-spire': { outlineId: 'spire-city', why: 'one tower, city at its foot' },
  'inkbound-academy': { outlineId: 'academy-campus', why: 'magic school, secret syllabus under the library' },
  'hollow-core': { outlineId: 'cavern-network', why: 'player is the dungeon core' },
  'void-audience': { outlineId: 'spire-city', transform: 'flipY', retheme: { tower: 'arena' }, why: 'crawl-as-show: arena floors under a broadcast city' },
  'dungeon-transport': { outlineId: 'spire-city', transform: 'rot180', retheme: { tower: 'abyss' }, why: 'Abyssal Spire goes down, not up (or merge into Ascending Spire per audit)' },
  'fabled-legacy': { outlineId: 'river-valley-frontier', why: 'starts in the village of Mossford' },
  'blank-canvas': { outlineId: 'premise', why: 'custom LitRPG' },
  'thornferry-road': { outlineId: null, why: 'PYOA closed story' },
  'vesper-glass-cipher': { outlineId: null, why: 'PYOA closed story' },
  'erebus-9-swarm-directive': { outlineId: null, why: 'PYOA closed story (mining rig interior)' },
  'rose-gold-ultimatum': { outlineId: null, why: 'PYOA closed story' },
  'giltwood-estate-conundrum': { outlineId: null, why: 'PYOA closed story (estate interior); already null' },
  'null-parameter-protocol': { outlineId: null, why: 'PYOA closed story' },
  'resin-sonata': { outlineId: null, why: 'PYOA closed story' },
  'umbra-protocol': { outlineId: null, why: 'PYOA closed story (authored book)' },
  'crimson-nocturne': { outlineId: null, why: 'PYOA closed story' },
  'onyx-blood-covenant': { outlineId: null, why: 'PYOA closed story' },
  'salt-road-heist': { outlineId: 'walled-city-wards', why: 'heist crew in a city of guild wards' },
  'glass-harbor-letters': { outlineId: 'shatter-coast', transform: 'flipX', why: 'port city of secrets; Saltmar slot renamed Glass Harbor' },
  'embercourt-oath': { outlineId: 'court-provinces', why: 'court intrigue' },
  'rainglass-case': { outlineId: 'walled-city-wards', transform: 'rot90', retheme: { canal: 'neon-canal' }, why: 'noir city under rain' },
  'static-house': { outlineId: 'gothic-valley-keep', retheme: { keep: 'house', forest: 'pine' }, why: 'isolation horror; keep slot becomes the house' },
  'driftwake-crew': { outlineId: 'star-lanes', why: 'small ship, big debt, stars' },
  'ashline-convoy': { outlineId: 'convoy-road', why: 'road story after the sky burned' },
  'twin-lanterns': { outlineId: 'court-provinces', transform: 'flipX', why: 'romance that changes the city' },
  'redmesa-claim': { outlineId: 'desert-frontier', why: 'frontier justice, scarce water' },
  'cape-district-vigil': { outlineId: 'grid-metro', transform: 'rot90', why: 'street-level powers in a modern city' },
  'wayfarers-map': { outlineId: 'crescent-isles', transform: 'rot270', why: 'long road between wonders; island-hopping journey' },
  'hearthwick-teas': { outlineId: 'river-valley-frontier', transform: 'flipX', retheme: { frontier: 'hillside' }, why: 'cozy market town' },
  'blank-canvas-rpg': { outlineId: 'premise', why: 'custom RPG' },
  'cursed-keep': { outlineId: 'gothic-valley-keep', why: 'Greyhollow town under a keep' },
  'millstone-road': { outlineId: 'convoy-road', retheme: { wasteland: 'farmland', desert: 'heath' }, why: 'caravan escort on one road' },
  'broken-crown-keep': { outlineId: 'spine-marches', transform: 'flipY', why: 'ruined keep between two warbands (wayfort/deep delve)' },
  'verdant-blight': { outlineId: 'river-valley-frontier', transform: 'rot90', retheme: { forest: 'blighted-forest' }, why: 'village sickens, forest too green' },
  'stillroot-veil': { outlineId: 'gothic-valley-keep', transform: 'flipX', retheme: { keep: 'old-tree' }, why: 'cozy hamlet, wrong shadows' },
  'shattered-coast': { outlineId: 'shatter-coast', why: 'already pinned' },
  'blank-canvas-dnd': { outlineId: 'premise', why: 'custom tabletop' },
  saltglass: { outlineId: null, why: 'PYOA closed story (authored book)' },
  vesperhold: { outlineId: null, why: 'PYOA closed story (authored book)' },
  'tide-that-did-not-return': { outlineId: null, why: 'PYOA closed story (authored book)' },
  cinderfall: { outlineId: null, why: 'PYOA closed story (authored book)' },
  underlibrary: { outlineId: null, why: 'PYOA closed story (authored book)' },
};

/** Premise -> outline scoring. Inputs are the BYOW answers' structured tags (setting kind, biome, scale),
 *  produced by the expansion call as enum fields — not keyword matching on free text. */
export interface PremiseTags { setting: string[]; biome: string[]; scale: 'single-place' | 'city' | 'region' | 'journey'; mode: EngineMode }

export function scoreOutlineForPremise(outline: WorldOutlineDef & { tags?: string[] }, p: PremiseTags): number {
  const tags = new Set(outline.tags ?? ORIGINAL_TAGS[outline.id] ?? []);
  if (!outline.modes.includes(p.mode)) return -1;
  let s = 0;
  for (const t of p.setting) if (tags.has(t)) s += 3;
  for (const t of p.biome) if (tags.has(t)) s += 2;
  if (tags.has(p.scale) || (p.scale === 'journey' && tags.has('road')) || (p.scale === 'single-place' && tags.has('isolated'))) s += 2;
  return s;
}

/** Highest score wins; ties broken by fixed outline order (deterministic). Score 0 => the expansion call must pick from the list explicitly (it gets the menu of outline ids + one-line descriptions). */
export function pickOutlineForPremise<T extends WorldOutlineDef & { tags?: string[] }>(outlines: T[], p: PremiseTags): T | null {
  let best: T | null = null; let bestScore = 0;
  for (const o of outlines) { const sc = scoreOutlineForPremise(o, p); if (sc > bestScore) { best = o; bestScore = sc; } }
  return best;
}

type XY = [number, number];
export function transformXY([x, y]: XY, t: MapTransform = 'none'): XY {
  switch (t) {
    case 'flipX': return [10 - x, y];
    case 'flipY': return [x, 10 - y];
    case 'rot90': return [10 - y, x];
    case 'rot180': return [10 - x, 10 - y];
    case 'rot270': return [y, 10 - x];
    default: return [x, y];
  }
}

/** Reference implementation of the tweak (Cursor ports this into instantiateWorldAtlas). Pure + deterministic. */
export function applyWorldMapTweak<T extends WorldOutlineDef>(outline: T, layout: Record<string, XY>, tw: WorldMapTweak) {
  const drop = new Set(tw.drop ?? []);
  const keptRegions = outline.regions.filter((r) => !drop.has(r.id));
  const kept = new Set(keptRegions.map((r) => r.id));
  const regions = keptRegions.map((r) => {
    // rewire: links to a dropped region pass through to that region's kept neighbours
    const conn = new Set<string>();
    for (const c of r.connections) {
      if (kept.has(c)) conn.add(c);
      else outline.regions.find((d) => d.id === c)?.connections.forEach((n) => { if (n !== r.id && kept.has(n)) conn.add(n); });
    }
    const rt = (tags?: string[]) => tags?.map((t) => tw.retheme?.[t] ?? t);
    return { ...r, name: tw.rename?.[r.id] ?? r.name, connections: [...conn], tags: rt(r.tags), xy: transformXY(layout[r.id] ?? [5, 5], tw.transform) };
  });
  const settlements = [
    ...outline.settlements.filter((s) => !drop.has(s.id) && kept.has(s.regionId)).map((s) => ({ ...s, name: tw.rename?.[s.id] ?? s.name, biome: tw.retheme?.[s.biome] ?? s.biome })),
    ...(tw.add ?? []).map((a) => ({ questTags: [], ...a })),
  ];
  const start = tw.startingRegionId ?? outline.startingRegionId;
  return { ...outline, startingRegionId: kept.has(start) ? start : regions[0]!.id, regions, settlements };
}
