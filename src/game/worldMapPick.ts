import type { CampaignBible } from '@/data/campaigns/types';
import { getWorldOutlineById, pickWorldOutline, WORLD_OUTLINES, type WorldOutlineDef } from '@/data/worldOutlines';
import {
  WORLD_MAP_PINS,
  applyWorldMapTweak,
  pickOutlineForPremise,
  type MapTransform,
  type PremiseTags,
  type WorldMapTweak,
} from '@/data/worldMapTweaks';
import { hubsForBibleId } from './outdoorHubs';
import type { EngineMode } from './types';

export interface WorldMapCell {
  id: string;
  name: string;
  kind: 'region' | 'settlement';
  regionId?: string;
  hubId?: string;
  x: number;
  y: number;
}

export interface WorldMapPick {
  outlineId: string;
  outlineName: string;
  transform: MapTransform;
  cells: WorldMapCell[];
  outline: WorldOutlineDef;
}

function layoutOf(outline: WorldOutlineDef): Record<string, [number, number]> {
  return Object.fromEntries(outline.regions.map((r) => [r.id, [r.x ?? 5, r.y ?? 5] as [number, number]]));
}

function premiseFromBible(bible: CampaignBible): PremiseTags {
  const mode = bible.engineMode;
  const genre = `${bible.genreTag ?? ''} ${bible.title} ${bible.tagline}`.toLowerCase();
  const setting: string[] = [];
  const biome: string[] = [];
  if (/\b(city|urban|metro|noir)\b/.test(genre)) setting.push('urban', 'city');
  if (/\b(space|star|sci)/.test(genre)) setting.push('space', 'city');
  if (/\b(academy|school)\b/.test(genre)) setting.push('academy', 'campus');
  if (/\b(coast|harbor|sea|island)\b/.test(genre)) biome.push('coast', 'sea');
  if (/\b(forest|wood)\b/.test(genre)) biome.push('forest');
  if (/\b(desert|waste)\b/.test(genre)) biome.push('desert');
  if (mode === 'dnd') {
    setting.push('region', 'frontier');
    biome.push('forest');
  }
  if (!setting.length) setting.push(mode === 'litrpg' ? 'urban' : 'region');
  return {
    setting,
    biome,
    scale: setting.includes('city') ? 'city' : 'region',
    mode,
  };
}

function tweakForBible(bible: CampaignBible | null | undefined, outlineId: string): WorldMapTweak {
  const pin = bible?.id ? WORLD_MAP_PINS[bible.id] : undefined;
  return {
    outlineId,
    transform: pin?.transform ?? 'none',
    retheme: pin?.retheme,
  };
}

function bindHubs(bibleId: string | undefined, settlements: WorldOutlineDef['settlements'], regions: WorldOutlineDef['regions']): WorldOutlineDef['settlements'] {
  if (!bibleId) return settlements;
  const hubs = hubsForBibleId(bibleId);
  if (!hubs.length) return settlements;
  const next = settlements.map((s) => ({ ...s, aliases: [...(s.aliases ?? [])] }));
  const used = new Set<string>();
  const startRegion = regions[0]?.id ?? next[0]?.regionId;
  for (const hub of hubs) {
    const key = hub.name.toLowerCase();
    const hit = next.find(
      (s) =>
        !used.has(s.id) &&
        (s.name.toLowerCase() === key ||
          s.id === hub.id ||
          s.aliases?.some((a) => a.toLowerCase() === key) ||
          key.includes(s.name.toLowerCase()) ||
          s.name.toLowerCase().includes(key))
    );
    if (hit) {
      used.add(hit.id);
      hit.name = hub.name;
      hit.aliases = Array.from(new Set([...(hit.aliases ?? []), hub.name, ...(hub.aliasRecords ?? []).map((a) => a.label)]));
      (hit as { hubId?: string }).hubId = hub.id;
      continue;
    }
    const regionId = startRegion ?? regions[0]!.id;
    next.push({
      id: hub.id,
      name: hub.name,
      regionId,
      kind: hub.kind === 'dungeon' ? 'ruin' : hub.kind === 'camp' || hub.kind === 'road' ? 'landmark' : 'landmark',
      biome: 'town',
      blurb: hub.blurb,
      aliases: (hub.aliasRecords ?? []).map((a) => a.label),
      questTags: [],
    });
    (next[next.length - 1] as { hubId?: string }).hubId = hub.id;
  }
  return next;
}

export function instantiateTweakedOutline(
  outline: WorldOutlineDef,
  bible?: CampaignBible | null
): WorldOutlineDef {
  const tw = tweakForBible(bible, outline.id);
  const tweaked = applyWorldMapTweak(outline, layoutOf(outline), tw);
  const regions = tweaked.regions.map((r) => ({
    id: r.id,
    name: r.name,
    blurb: r.blurb,
    connections: r.connections,
    tags: r.tags,
    x: (r as { xy?: [number, number]; x?: number }).xy?.[0] ?? r.x,
    y: (r as { xy?: [number, number]; y?: number }).xy?.[1] ?? r.y,
  }));
  const settlements = bindHubs(bible?.id, tweaked.settlements, regions);
  return {
    ...outline,
    startingRegionId: tweaked.startingRegionId,
    regions,
    settlements,
  };
}

export function resolveOutlineForBible(
  engineMode: EngineMode,
  seed: string,
  bible?: CampaignBible | null
): WorldOutlineDef | null {
  const pin = bible?.id ? WORLD_MAP_PINS[bible.id] : undefined;
  if (pin?.outlineId === null || (bible?.worldOutlineId === null && engineMode === 'pyoa')) return null;
  if (engineMode === 'pyoa' && pin?.outlineId !== 'premise' && bible?.worldOutlineId == null && pin?.outlineId == null) {
    return null;
  }
  let outline: WorldOutlineDef | null = null;
  if (pin?.outlineId && pin.outlineId !== 'premise') outline = getWorldOutlineById(pin.outlineId) ?? null;
  else if (bible?.worldOutlineId) outline = getWorldOutlineById(bible.worldOutlineId) ?? null;
  else if (pin?.outlineId === 'premise' || !bible) {
    const tags = bible ? premiseFromBible(bible) : { setting: ['region'], biome: ['forest'], scale: 'region' as const, mode: engineMode };
    outline = pickOutlineForPremise(WORLD_OUTLINES, tags) ?? pickWorldOutline(engineMode, seed, undefined, bible?.id, tags);
  } else {
    outline = pickWorldOutline(engineMode, seed, bible?.worldOutlineId, bible?.id);
  }
  if (!outline) return null;
  return instantiateTweakedOutline(outline, bible);
}

export function pickWorldMap(bible: CampaignBible, seed: number | string): WorldMapPick | null {
  const outline = resolveOutlineForBible(bible.engineMode, String(seed), bible);
  if (!outline) return null;
  const pin = WORLD_MAP_PINS[bible.id];
  const cells: WorldMapCell[] = [
    ...outline.regions.map((r) => ({
      id: r.id,
      name: r.name,
      kind: 'region' as const,
      x: r.x ?? 5,
      y: r.y ?? 5,
    })),
    ...outline.settlements.map((s) => {
      const region = outline.regions.find((r) => r.id === s.regionId);
      return {
        id: s.id,
        name: s.name,
        kind: 'settlement' as const,
        regionId: s.regionId,
        hubId: (s as { hubId?: string }).hubId ?? (hubsForBibleId(bible.id).some((h) => h.id === s.id) ? s.id : undefined),
        x: region?.x ?? 5,
        y: region?.y ?? 5,
      };
    }),
  ];
  return {
    outlineId: outline.id,
    outlineName: outline.name,
    transform: pin?.transform ?? 'none',
    cells,
    outline,
  };
}
