import { describe, expect, it } from 'vitest';
import { getWorldOutlineById } from '@/data/worldOutlines';
import { instantiateWorldAtlas } from './worldAtlas';
import { generateWorldGeography, ensureWorldGeography } from './azgaarWorld';
import { worldMapLayout } from './worldMapLayout';
import { generateTownLayout, exteriorMatchesBlueprint } from './townLayoutGenerator';
import { generateFloorplanInterior } from './floorplanFallback';
import { generateBetterDungeonPlan } from './betterDungeons';
import { createInitialState } from './defaults';
import {
  addTownBuilding,
  attachWorldGeography,
  collapseDungeonRoom,
  collapseInteriorRoom,
  destroyTownBuilding,
  discoverTownLayout,
  moveWorldPin,
  openDungeonRoom,
  openInteriorRoom,
  restoreTownBuilding,
  revealWorldFog,
  updateWorldRoad,
} from './mapMutations';
import { initializeDungeon } from './mapEngine';
import layouts from '../data/layouts/index';

describe('four map builders and saved-state edits', () => {
  it('keeps the 129 premade interior blueprints', () => {
    expect(Object.values(layouts).reduce((n, v) => n + v.length, 0)).toBe(129);
  });

  it('generates Azgaar geography once and round-trips through JSON', async () => {
    const atlas = instantiateWorldAtlas(getWorldOutlineById('crescent-isles')!);
    const geography = await generateWorldGeography(atlas, 'builder-seed');
    expect(geography.source).toBe('azgaar');
    expect(geography.coasts[0]!.length).toBeGreaterThan(12);
    expect(geography.rivers.length).toBeGreaterThan(0);
    const coast = geography.coasts[0]!;
    const edgeHits = coast.filter((p) => p.x < 50 || p.y < 50 || p.x > 950 || p.y > 950).length;
    expect(edgeHits / coast.length).toBeLessThan(0.2);
    expect(geography.cells.filter((c) => c.land).length / geography.cells.length).toBeLessThan(0.82);
    const saved = JSON.parse(JSON.stringify({ ...atlas, geography }));
    const again = await ensureWorldGeography(saved, 'other-seed');
    expect(again.geography?.seed).toBe(geography.seed);
    expect(again.geography?.coasts[0]).toEqual(geography.coasts[0]);
    const layout = worldMapLayout(again)!;
    expect(layout.coasts?.[0]?.length).toBeGreaterThan(12);
    expect(layout.regions.every((r) => geography.regionAnchors[r.id])).toBe(true);
    const rings = geography.coasts;
    const onLand = (x: number, y: number) =>
      rings.some((ring) => {
        let inside = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const a = ring[i]!;
          const b = ring[j]!;
          const hit = a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y + 0.00001) + a.x;
          if (hit) inside = !inside;
        }
        return inside;
      });
    for (const region of layout.regions) expect(onLand(region.x, region.y)).toBe(true);
    for (const settlement of layout.settlements) {
      expect(onLand(settlement.x, settlement.y)).toBe(true);
      const stampRing = (x: number, y: number) =>
        rings.findIndex((ring) => {
          let inside = false;
          for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            const a = ring[i]!;
            const b = ring[j]!;
            const hit = a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y + 0.00001) + a.x;
            if (hit) inside = !inside;
          }
          return inside;
        });
      let shared = -1;
      for (let gy = 0; gy <= 6; gy++) {
        for (let gx = 0; gx <= 6; gx++) {
          const px = settlement.x - 56 + (112 * gx) / 6;
          const py = settlement.y - 48 + (80 * gy) / 6;
          const at = stampRing(px, py);
          expect(at).toBeGreaterThanOrEqual(0);
          if (shared < 0) shared = at;
          expect(at).toBe(shared);
        }
      }
    }
    for (const river of geography.rivers) {
      const end = river.points[river.points.length - 1]!;
      const nearShore = rings.some((ring) => ring.some((p) => Math.hypot(p.x - end.x, p.y - end.y) < 30));
      const nearLake = geography.lakes.some((lake) => lake.some((p) => Math.hypot(p.x - end.x, p.y - end.y) < 30));
      expect(nearShore || nearLake).toBe(true);
    }
  }, 30000);

  it('does not regenerate saved geography after a pin or road edit', async () => {
    let state = createInitialState('Maps', 'dnd');
    state.worldAtlas = instantiateWorldAtlas(getWorldOutlineById('crescent-isles')!);
    const geography = await generateWorldGeography(state.worldAtlas, state.seed || 'seed');
    state = attachWorldGeography(state, geography);
    const coast = state.worldAtlas!.geography!.coasts[0];
    const sid = state.worldAtlas!.settlements![0]!.id;
    state = moveWorldPin(state, sid, { x: 410, y: 390 });
    state = updateWorldRoad(state, { id: 'route-edit', group: 'roads', points: [{ x: 100, y: 100 }, { x: 140, y: 160 }] });
    const kept = await ensureWorldGeography(state.worldAtlas!, 'fresh-seed');
    expect(kept.geography?.coasts[0]).toEqual(coast);
    expect(kept.geography?.settlementAnchors[sid]).toEqual({ x: 410, y: 390 });
    expect(kept.geography?.roads.some((r) => r.id === 'route-edit')).toBe(true);
    const fogged = revealWorldFog(state.worldAtlas!, state.worldAtlas!.regions[1]!.id);
    expect(fogged.regions.find((r) => r.id === state.worldAtlas!.regions[1]!.id)?.revealed).toBe(true);
  }, 30000);

  it('builds citygen towns whose exteriors match the 129 blueprints and stay off roads', () => {
    for (const kind of ['village', 'town', 'city'] as const) {
      const town = generateTownLayout({
        settlementId: `preview-${kind}`,
        name: 'Greyhollow',
        kind,
        biome: kind === 'town' ? 'river' : 'hill',
        worldSeed: 'preview-seed',
      });
      expect(town.streets.length).toBeGreaterThan(1);
      const streetXs = town.streets.flatMap((s) => s.points.map((pt) => pt[0]));
      const streetYs = town.streets.flatMap((s) => s.points.map((pt) => pt[1]));
      expect(Math.max(...streetXs) - Math.min(...streetXs)).toBeGreaterThan(town.width * 0.45);
      expect(Math.max(...streetYs) - Math.min(...streetYs)).toBeGreaterThan(town.height * 0.35);
      expect(town.buildings.length).toBeGreaterThan(3);
      expect(town.streets.length).toBeGreaterThan(3);
      const headings = town.streets.flatMap((street) =>
        street.points.slice(1).map((pt, i) => {
          const prev = street.points[i]!;
          return Math.abs(Math.atan2(pt[1] - prev[1], pt[0] - prev[0]));
        })
      );
      const axisAligned = headings.filter((a) => {
        const deg = ((a * 180) / Math.PI) % 90;
        return deg < 8 || deg > 82;
      }).length;
      expect(axisAligned / Math.max(1, headings.length)).toBeLessThan(0.92);
      for (const building of town.buildings) {
        expect(exteriorMatchesBlueprint(building)).toBe(true);
        const samples = town.streets.flatMap((s) => s.points);
        const hit = samples.some(
          ([sx, sy]) =>
            sx > building.x - 4 &&
            sx < building.x + building.footprint.width + 4 &&
            sy > building.y - 4 &&
            sy < building.y + building.footprint.height + 4
        );
        expect(hit).toBe(false);
      }
    }
  });

  it('adds, destroys, and restores town buildings on saved state', () => {
    let state = createInitialState('Town', 'dnd');
    state.worldAtlas = instantiateWorldAtlas(getWorldOutlineById('crescent-isles')!);
    const sid = state.worldAtlas.settlements![0]!.id;
    state = discoverTownLayout(state, sid);
    const seed = state.townLayouts![sid]!.seed;
    state = addTownBuilding(state, sid, { name: 'New Cottage', role: 'house', familyId: 'peasant-cottage' });
    const added = state.townLayouts![sid]!.buildings[state.townLayouts![sid]!.buildings.length - 1]!;
    state = destroyTownBuilding(state, sid, added.id);
    expect(state.townLayouts![sid]!.buildings.find((b) => b.id === added.id)?.state).toBe('destroyed');
    state = restoreTownBuilding(state, sid, added.id);
    expect(state.townLayouts![sid]!.buildings.find((b) => b.id === added.id)?.state).toBe('restored');
    expect(state.townLayouts![sid]!.seed).toBe(seed);
  });

  it('opens and collapses interior rooms without regenerating the blueprint', () => {
    let state = createInitialState('Rooms', 'dnd');
    state.worldAtlas = instantiateWorldAtlas(getWorldOutlineById('crescent-isles')!);
    const sid = state.worldAtlas.settlements![0]!.id;
    state = discoverTownLayout(state, sid);
    const building = state.townLayouts![sid]!.buildings[0]!;
    const roomId = building.rooms[0]!.id;
    state = collapseInteriorRoom(state, sid, building.id, roomId);
    expect(state.townLayouts![sid]!.buildings[0]!.rooms[0]!.isSecret).toBe(true);
    state = openInteriorRoom(state, sid, building.id, roomId);
    expect(state.townLayouts![sid]!.buildings[0]!.rooms[0]!.isSecret).toBe(false);
  });

  it('uses game-floorplan only as a custom-building fallback', () => {
    const rooms = generateFloorplanInterior('custom-seed', 'Unlisted Counting House');
    expect(rooms.length).toBeGreaterThan(2);
    expect(rooms[0]!.id).toBeTruthy();
    expect(rooms.some((r) => r.links.length > 0)).toBe(true);
  });

  it('converts better-dungeons v6 into editable rooms with a secret door and fog ids', () => {
    const plan = generateBetterDungeonPlan('preview-seed', 'Ash Crypt', 8);
    expect(plan.source).toBe('better-dungeons');
    expect(plan.version).toBe(6);
    expect(plan.rooms.length).toBeGreaterThan(3);
    expect(plan.corridors.length).toBeGreaterThan(0);
    expect(plan.rooms.some((r) => r.isSecret)).toBe(true);
    const again = generateBetterDungeonPlan('preview-seed', 'Ash Crypt', 8);
    expect(again.rooms.map((r) => r.id)).toEqual(plan.rooms.map((r) => r.id));
    let dungeon = initializeDungeon('grid', 'Ash Crypt', true, 4);
    const roomId = dungeon.nodes[0]!.id;
    dungeon = collapseDungeonRoom(dungeon, roomId);
    expect(dungeon.nodes[0]!.tags).toContain('collapsed');
    dungeon = openDungeonRoom(dungeon, roomId);
    expect(dungeon.nodes[0]!.tags).not.toContain('collapsed');
    expect(dungeon.visitedNodeIds).toContain(roomId);
  });
});
