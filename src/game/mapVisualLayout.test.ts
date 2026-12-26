import { describe, expect, it } from 'vitest';
import { getWorldOutlineById, WORLD_OUTLINES } from '@/data/worldOutlines';
import { instantiateWorldAtlas } from './worldAtlas';
import { worldMapLayout } from './worldMapLayout';
import { createInitialState } from './defaults';
import {
  MAP_FIT_FILL_MAX,
  MAP_FIT_FILL_MIN,
  fitWorldMapViewBox,
  layoutWorldMapLabels,
  mapCartographyMode,
  contentFillRatio,
  fitContentInCanvas,
  layoutStreetPlaces,
  streetPlaceCollisions,
  viewBoxFillRatio,
  worldMapContentBounds,
  worldMapLabelCollisions,
  worldMapPlaceFacts,
  worldMapVisualCollisions,
} from './mapVisualLayout';
import type { WorldAtlasState } from './types';

function revealAll(atlas: WorldAtlasState): WorldAtlasState {
  return {
    ...atlas,
    regions: atlas.regions.map((r) => ({ ...r, revealed: true })),
  };
}

function layoutFor(outlineId: string) {
  const atlas = revealAll(instantiateWorldAtlas(getWorldOutlineById(outlineId)!));
  const places = (atlas.settlements ?? []).map((s, i) => ({
    id: s.id,
    name: s.name,
    lastVisitedTurn: i + 1,
    discovered: true,
  }));
  return worldMapLayout(atlas, places, atlas.settlements?.[0]?.name ?? '')!;
}

describe('world map visual layout', () => {
  it('places region and settlement labels with zero bounding-box collisions on multi-region worlds', () => {
    const ids = WORLD_OUTLINES.map((o) => o.id);
    expect(ids).toContain('spine-marches');
    for (const id of ids) {
      const layout = layoutFor(id);
      expect(layout.regions.filter((r) => r.revealed).length).toBeGreaterThan(1);
      const labels = layoutWorldMapLabels(layout);
      expect(labels.some((l) => l.kind === 'region')).toBe(true);
      expect(labels.some((l) => l.kind === 'place')).toBe(true);
      expect(worldMapLabelCollisions(labels), id).toEqual([]);
      expect(worldMapVisualCollisions(layout, labels), id).toEqual([]);
    }
  });

  it('keeps The Spine Marches labels apart when every region is on the map', () => {
    const layout = layoutFor('spine-marches');
    const labels = layoutWorldMapLabels(layout);
    expect(layout.regions).toHaveLength(8);
    expect(labels.filter((l) => l.kind === 'place')).toHaveLength(layout.settlements.length);
    expect(worldMapLabelCollisions(labels)).toEqual([]);
    expect(worldMapVisualCollisions(layout, labels)).toEqual([]);
    const wayfort = layout.settlements.find((s) => s.name === 'Wayfort')!;
    const lowgate = labels.find((l) => l.id === 'region:lowgate')!;
    const wayfortLabel = labels.find((l) => l.text === 'Wayfort')!;
    expect(wayfort).toBeTruthy();
    expect(lowgate.text).toBe('LOWGATE');
    expect(wayfortLabel).toBeTruthy();
  });

  it('auto-fits the viewBox so active nodes fill 75–85% of the frame', () => {
    for (const id of ['spine-marches', 'crescent-isles', 'grid-metro'] as const) {
      const atlas = instantiateWorldAtlas(getWorldOutlineById(id)!);
      const layout = worldMapLayout(atlas, [], atlas.settlements?.[0]?.name ?? '')!;
      const labels = layoutWorldMapLabels(layout);
      const bounds = worldMapContentBounds(layout, labels);
      for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
        const view = fitWorldMapViewBox(layout, labels, viewport);
        const fill = viewBoxFillRatio(bounds, view);
        expect(fill, `${id} ${viewport.width}x${viewport.height}`).toBeGreaterThanOrEqual(MAP_FIT_FILL_MIN);
        expect(fill, `${id} ${viewport.width}x${viewport.height}`).toBeLessThanOrEqual(MAP_FIT_FILL_MAX);
        expect(view.width).toBeGreaterThan(0);
        expect(view.height).toBeGreaterThan(0);
      }
    }
  });

  it('frames local and interior content to fill 75–85% of a wide panel', () => {
    const town = { x: 40, y: 40, w: 400, h: 280 };
    for (const canvas of [{ w: 846, h: 360 }, { w: 358, h: 420 }]) {
      const fit = fitContentInCanvas(town, canvas.w, canvas.h);
      const fill = contentFillRatio(town, canvas.w, canvas.h, fit);
      expect(fill).toBeGreaterThanOrEqual(MAP_FIT_FILL_MIN);
      expect(fill).toBeLessThanOrEqual(MAP_FIT_FILL_MAX);
    }
  });

  it('keeps local-area place cards from overlapping on desktop and phone canvases', () => {
    const points = [
      { id: 'here', x: 280, y: 280 },
      { id: 'west', x: 160, y: 280 },
      { id: 'east', x: 400, y: 280 },
      { id: 'north', x: 280, y: 160 },
      { id: 'south', x: 280, y: 400 },
    ];
    for (const canvas of [{ w: 846, h: 480 }, { w: 332, h: 420 }]) {
      const layout = layoutStreetPlaces(points, canvas.w, canvas.h);
      expect(streetPlaceCollisions(layout), `${canvas.w}x${canvas.h}`).toEqual([]);
    }
  });

  it('picks holo cartography for tech themes and parchment for fantasy kits', () => {
    expect(mapCartographyMode('cyborg-chassis', 'tech')).toBe('holo');
    expect(mapCartographyMode('parchment-ledger', 'plain-line')).toBe('parchment');
    expect(mapCartographyMode('vampire-nocturne', 'gothic')).toBe('slate');
    expect(mapCartographyMode('dwarf-forgehall', 'heavy', 'modern')).toBe('holo');
  });

  it('place facts list only live met NPCs and revealed active quests', () => {
    const outline = getWorldOutlineById('spine-marches')!;
    const atlas = instantiateWorldAtlas(outline);
    const town = (atlas.settlements ?? []).find((s) => s.regionId === atlas.currentRegionId)!;
    const state = createInitialState('Map facts', 'litrpg', undefined, 'map-visual-facts');
    state.worldAtlas = atlas;
    state.currentLocation = town.name;
    state.places = [{ id: town.id, name: town.name, lastVisitedTurn: 1, discovered: true }];
    state.npcMemories = [
      {
        npcId: 'mira',
        npcName: 'Mira',
        disposition: 'friendly',
        facts: [],
        lastSeenTurn: 1,
        met: true,
        location: town.name,
      },
      {
        npcId: 'ghost',
        npcName: 'Unmet Stranger',
        disposition: 'unknown',
        facts: [],
        lastSeenTurn: 0,
        met: false,
        location: town.name,
      },
    ];
    state.quests = [
      {
        id: 'q-live',
        name: 'Gate watch',
        description: 'Hold the gate.',
        status: 'active',
        type: 'side',
        revealed: true,
        location: town.name,
      },
      {
        id: 'q-hidden',
        name: 'Secret cache',
        description: 'Hidden.',
        status: 'hidden',
        type: 'side',
        revealed: false,
        location: town.name,
      },
    ];
    const layout = worldMapLayout(atlas, state.places, town.name)!;
    const facts = worldMapPlaceFacts(state, layout, town.id)!;
    expect(facts.status).toBe('Here');
    expect(facts.npcs).toEqual(['Mira']);
    expect(facts.quests).toEqual(['Gate watch']);
    expect(facts.npcs.join(' ')).not.toMatch(/Unmet/);
    expect(facts.quests.join(' ')).not.toMatch(/Secret/);
  });
});
