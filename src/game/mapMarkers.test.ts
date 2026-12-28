import { describe, expect, it } from 'vitest';
import { getWorldOutlineById } from '@/data/worldOutlines';
import { instantiateWorldAtlas } from './worldAtlas';
import { generateWorldGeography } from './azgaarWorld';
import { worldMapLayout } from './worldMapLayout';
import { createInitialState } from './defaults';
import { addMapMarker, attachWorldGeography, ensureWorldTradeRoads, removeMapMarker, updateMapMarker } from './mapMutations';
import { markersForScope } from './mapMarkers';
import { settlementTier, tradeRoadsOf } from './worldTradeRoads';
import { distToPolyline, extendRiverToWater, pointInAnyRing } from './fantasyCartography';
import { applySaveRepair } from './saveMigration';

describe('player map markers, settlement tiers, and trade roads', () => {
  it('adds, edits, deletes, and round-trips player markers through JSON', () => {
    let state = createInitialState('Markers', 'dnd');
    state = addMapMarker(state, { level: 'world', scopeId: 'world', x: 420, y: 510, icon: 'flag', label: 'Ford' });
    state = addMapMarker(state, { level: 'town', scopeId: 'port-crescent', x: 40, y: 55, icon: 'chest', label: 'Loot' });
    state = addMapMarker(state, { level: 'interior', scopeId: 'inn', x: 80, y: 90, icon: 'star' });
    state = addMapMarker(state, { level: 'dungeon', scopeId: 'Ash Crypt', x: 120, y: 140, icon: 'skull', label: 'Trap' });
    expect(markersForScope(state.mapMarkers, 'world', 'world')).toHaveLength(1);
    const worldId = markersForScope(state.mapMarkers, 'world', 'world')[0]!.id;
    state = updateMapMarker(state, worldId, { icon: 'sword', label: 'Quest ford', x: 430 });
    expect(state.mapMarkers?.find((m) => m.id === worldId)).toMatchObject({ icon: 'sword', label: 'Quest ford', x: 430 });
    state = removeMapMarker(state, worldId);
    expect(markersForScope(state.mapMarkers, 'world', 'world')).toHaveLength(0);
    const saved = JSON.parse(JSON.stringify(state)) as typeof state;
    expect(saved.mapMarkers?.map((m) => m.level).sort()).toEqual(['dungeon', 'interior', 'town']);
    const repaired = applySaveRepair(saved);
    expect(repaired.state.mapMarkers).toHaveLength(3);
  });

  it('loads old saves that have no marker list', () => {
    const state = createInitialState('Old markers', 'dnd');
    delete (state as { mapMarkers?: unknown }).mapMarkers;
    expect(markersForScope(state.mapMarkers, 'world', 'world')).toEqual([]);
    expect(applySaveRepair(state).state.mapMarkers ?? []).toEqual([]);
  });

  it('ranks settlement kinds into hamlet, town, and city tiers', () => {
    expect(settlementTier('village')).toBe('hamlet');
    expect(settlementTier('hamlet')).toBe('hamlet');
    expect(settlementTier('town')).toBe('town');
    expect(settlementTier('city')).toBe('city');
    expect(settlementTier('capital')).toBe('city');
  });

  it('builds land-only trade roads between crescent settlements and keeps river mouths at water', async () => {
    const atlas = instantiateWorldAtlas(getWorldOutlineById('crescent-isles')!);
    atlas.regions = atlas.regions.map((region) => ({ ...region, revealed: true }));
    const geography = await generateWorldGeography(atlas, 'preview-seed');
    let state = createInitialState('Roads', 'dnd');
    state.worldAtlas = { ...atlas, geography };
    state = attachWorldGeography(state, geography);
    state = ensureWorldTradeRoads(state);
    const roads = tradeRoadsOf(state.worldAtlas?.geography?.roads);
    expect(roads.length).toBeGreaterThan(1);
    for (const road of roads) {
      expect(road.points.length).toBeGreaterThan(1);
      const inland = road.points.filter((point) => pointInAnyRing(point.x, point.y, geography.coasts));
      expect(inland.length).toBeGreaterThan(road.points.length * 0.7);
    }
    const again = ensureWorldTradeRoads(JSON.parse(JSON.stringify(state)) as typeof state);
    expect(tradeRoadsOf(again.worldAtlas?.geography?.roads).map((road) => road.id).sort()).toEqual(roads.map((road) => road.id).sort());
    const layout = worldMapLayout(state.worldAtlas)!;
    expect(layout.geoRoads?.some((road) => road.group === 'trade')).toBe(true);
    expect(layout.settlements.some((s) => settlementTier(s.kind) === 'city')).toBe(true);
    expect(layout.settlements.some((s) => settlementTier(s.kind) === 'town')).toBe(true);
    expect(layout.settlements.some((s) => settlementTier(s.kind) === 'hamlet')).toBe(true);
    for (const river of geography.rivers) {
      const drawn = extendRiverToWater(river.points, geography.coasts, geography.lakes);
      const end = drawn[drawn.length - 1]!;
      const coast = Math.min(...geography.coasts.map((ring) => distToPolyline(end.x, end.y, ring)));
      const lake = geography.lakes.length ? Math.min(...geography.lakes.map((ring) => distToPolyline(end.x, end.y, ring))) : Infinity;
      expect(coast < 6 || lake < 6).toBe(true);
    }
  }, 40000);
});
