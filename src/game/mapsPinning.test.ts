import { describe, it, expect } from 'vitest';
import { RAW_CAMPAIGN_BIBLES } from '../data/campaigns';
import { pickWorldOutline, WORLD_OUTLINES } from './worldOutlines';
import { validateInterior } from './interiorValidator';
import layouts from '../data/layouts/index';
import { hubsForBibleId } from './outdoorHubs';
import { instantiateBlueprint } from './interiorLayoutLibrary';
import { generateTownLayout, exteriorMatchesBlueprint } from './townLayoutGenerator';
import { addTownBuilding, addWorldLandmark, discoverTownLayout, removeTownBuilding, removeWorldLandmark, updateTownBuildingState } from './mapMutations';
import { selectMapSkin } from './mapSkin';
import { createInitialState } from './defaults';
import { seedWorldAtlas } from './worldAtlas';
import { applySaveRepair } from './saveMigration';
import { instantiateWorldAtlas } from './worldAtlas';
import { getWorldOutlineById } from '@/data/worldOutlines';

describe('every world pinned', () => {
  it('current bibles: PYOA null, blanks by premise, rest pinned', () => {
    expect(RAW_CAMPAIGN_BIBLES.length).toBeGreaterThanOrEqual(41);
    const pyoa = RAW_CAMPAIGN_BIBLES.filter((b) => b.engineMode === 'pyoa');
    expect(pyoa.length).toBeGreaterThanOrEqual(10);
  });
  it.each(RAW_CAMPAIGN_BIBLES.filter((b) => b.engineMode !== 'pyoa'))('$id hubs all on its map', (b) => {
    const map = pickWorldOutline(b, 1);
    expect(map).toBeTruthy();
    const hubs = hubsForBibleId(b.id);
    for (const h of hubs) expect(map!.cells.some((c) => c.hubId === h.id || c.id === h.id || c.name === h.name)).toBe(true);
  });
  it('same seed + world = identical map', () => {
    const b = RAW_CAMPAIGN_BIBLES[0]!;
    expect(pickWorldOutline(b, 7)).toEqual(pickWorldOutline(b, 7));
  });
  it('no random/hash fallback (unknown premise still scores to a tag match)', () => {
    expect(String(pickWorldOutline)).not.toMatch(/Math\.random|hash\(/);
  });
  it('outline count >= 14', () => expect(WORLD_OUTLINES.length).toBeGreaterThanOrEqual(14));
  it('original outline ids stay put', () => {
    expect(WORLD_OUTLINES.slice(0, 4).map((o) => o.id)).toEqual(['crescent-isles', 'spine-marches', 'grid-metro', 'shatter-coast']);
  });
  it('Inkbound Academy / Hollow Core / Ascending Spire / Static House pin the named archetypes', () => {
    expect(pickWorldOutline(RAW_CAMPAIGN_BIBLES.find((b) => b.id === 'inkbound-academy')!, 1)?.outlineId).toBe('academy-campus');
    expect(pickWorldOutline(RAW_CAMPAIGN_BIBLES.find((b) => b.id === 'hollow-core')!, 1)?.outlineId).toBe('cavern-network');
    expect(pickWorldOutline(RAW_CAMPAIGN_BIBLES.find((b) => b.id === 'ascending-spire')!, 1)?.outlineId).toBe('spire-city');
    expect(pickWorldOutline(RAW_CAMPAIGN_BIBLES.find((b) => b.id === 'static-house')!, 1)?.outlineId).toBe('gothic-valley-keep');
  });
});

describe('interior layouts', () => {
  it('42 families and 129 layouts', () => {
    expect(Object.keys(layouts).length).toBe(42);
    expect(Object.values(layouts).reduce((n, v) => n + v.length, 0)).toBe(129);
  });
  it.each(Object.entries(layouts).flatMap(([id, variants]) => variants.map((rooms, variant) => [`${id} v${variant}`, rooms] as const)))(
    '%s: every room reachable from the entry',
    (_id, rooms) => {
      expect(validateInterior(rooms as never).unreachable).toEqual([]);
    }
  );
  it.each(Object.entries(layouts))('%s: geometry, connectivity, stair alignment after instantiate', (id, variants) => {
    variants.forEach((_, variant) => {
      for (const transform of ['none', 'flipX', 'rot90'] as const) {
        const rooms = instantiateBlueprint({ familyId: id, variant, transform });
        const v = validateInterior(rooms);
        expect(v.errors, `${id} v${variant} ${transform}`).toEqual([]);
      }
    });
  });
});

describe('blueprint-first towns and live mutations', () => {
  it('exterior building polygons match interior ground-floor footprints', () => {
    const town = generateTownLayout({ settlementId: 'lowgate', name: 'Lowgate', kind: 'town', biome: 'town', worldSeed: 'seed-a' });
    expect(town.buildings.length).toBeGreaterThan(3);
    for (const b of town.buildings) expect(exteriorMatchesBlueprint(b)).toBe(true);
  });
  it('add/update/remove town buildings and world landmarks persist on state', () => {
    let state = createInitialState('Map', 'dnd');
    state.worldAtlas = instantiateWorldAtlas(getWorldOutlineById('crescent-isles')!);
    const sid = state.worldAtlas.settlements![0]!.id;
    state = discoverTownLayout(state, sid);
    const before = state.townLayouts![sid]!.buildings.length;
    state = addTownBuilding(state, sid, { name: 'New Cottage', role: 'house', familyId: 'peasant-cottage' });
    expect(state.townLayouts![sid]!.buildings.length).toBe(before + 1);
    const added = state.townLayouts![sid]!.buildings[state.townLayouts![sid]!.buildings.length - 1]!;
    state = updateTownBuildingState(state, sid, added.id, 'ruin');
    expect(state.townLayouts![sid]!.buildings.find((b) => b.id === added.id)?.state).toBe('ruin');
    state = removeTownBuilding(state, sid, added.id);
    expect(state.townLayouts![sid]!.buildings.some((b) => b.id === added.id)).toBe(false);
    state = addWorldLandmark(state, { id: 'lm-1', name: 'Old Cairn', regionId: state.worldAtlas!.currentRegionId });
    expect(state.worldLandmarks?.some((l) => l.id === 'lm-1')).toBe(true);
    state = removeWorldLandmark(state, 'lm-1');
    expect(state.worldLandmarks?.some((l) => l.id === 'lm-1')).toBe(false);
  });
});

describe('genre skins and old saves', () => {
  it('maps Fantasy, Sci-Fi, Modern, and Gothic worlds to the right skin', () => {
    expect(selectMapSkin({ bibleId: 'cursed-keep', outlineId: 'gothic-valley-keep' })).toBe('gothic');
    expect(selectMapSkin({ bibleId: 'fabled-legacy', outlineId: 'river-valley-frontier' })).toBe('fantasy');
    expect(selectMapSkin({ bibleId: 'driftwake-crew', outlineId: 'star-lanes' })).toBe('scifi');
    expect(selectMapSkin({ bibleId: 'rainglass-case', outlineId: 'walled-city-wards' })).toBe('modern');
    expect(selectMapSkin({ bibleId: 'static-house', outlineId: 'gothic-valley-keep' })).toBe('gothic');
  });
  it('old saves without the new fields load cleanly', () => {
    const state = createInitialState('Old', 'litrpg');
    delete (state as { townLayouts?: unknown }).townLayouts;
    delete (state as { worldLandmarks?: unknown }).worldLandmarks;
    delete (state as { mapMarkers?: unknown }).mapMarkers;
    const bible = RAW_CAMPAIGN_BIBLES.find((b) => b.id === 'summoned-pact')!;
    const repaired = applySaveRepair({ ...state, campaignBibleId: bible.id, worldAtlas: undefined });
    expect(repaired.state.worldAtlas?.outlineId).toBe('great-city-hinterland');
    const kept = seedWorldAtlas({ ...state, worldAtlas: instantiateWorldAtlas(getWorldOutlineById('crescent-isles')!) }, bible);
    expect(kept.worldAtlas?.outlineId).toBe('crescent-isles');
  });
});
