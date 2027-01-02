import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { getWorldOutlineById, WORLD_OUTLINES } from '@/data/worldOutlines';
import { instantiateWorldAtlas, revealWorldRegion } from './worldAtlas';
import { applySaveRepair } from './saveMigration';
import {
  mapPinLocationName,
  settlementIsVisited,
  worldMapLayout,
  worldMapViewFor,
} from './worldMapLayout';
import type { GameState, PlaceRecord, WorldAtlasState } from './types';

function atlas(): WorldAtlasState {
  const outline = (WORLD_OUTLINES as unknown as Array<{ id: string }>)[0]!;
  return instantiateWorldAtlas(getWorldOutlineById(outline.id)!);
}

function withAtlas(over: Partial<GameState> = {}): GameState {
  const state = createInitialState('Map honesty', 'litrpg', undefined, 'wave-g-map');
  state.worldAtlas = atlas();
  return { ...state, ...over };
}

describe('Wave G world map honesty', () => {
  it('never marks a known-of or undiscovered settlement as visited', () => {
    const a = atlas();
    const start = (a.settlements ?? []).find((s) => s.regionId === a.currentRegionId)!;
    const knownOnly: PlaceRecord = {
      id: 'known-only',
      name: start.name,
      discovered: true,
      knownOf: true,
    };
    expect(settlementIsVisited(start, [knownOnly])).toBe(false);
    const layout = worldMapLayout(a, [knownOnly], start.name)!;
    expect(layout.settlements.find((s) => s.id === start.id)?.fog).toBe('seen');
  });

  it('still marks a settlement visited on an old save that never set discovered', () => {
    const a = atlas();
    const start = (a.settlements ?? []).find((s) => s.regionId === a.currentRegionId)!;
    const oldVisit: PlaceRecord = { id: start.id, name: start.name, lastVisitedTurn: 1 };
    expect(settlementIsVisited(start, [oldVisit])).toBe(true);
    expect(worldMapLayout(a, [oldVisit], start.id)!.settlements.find((s) => s.id === start.id)?.fog).toBe('visited');
    expect(worldMapLayout(a, [oldVisit], start.id)!.marker).toBeTruthy();
  });

  it('marks a settlement visited only after a real visit', () => {
    const a = atlas();
    const start = (a.settlements ?? []).find((s) => s.regionId === a.currentRegionId)!;
    const visited: PlaceRecord = { id: 'here', name: start.name, lastVisitedTurn: 2, discovered: true };
    expect(settlementIsVisited(start, [visited])).toBe(true);
    expect(worldMapLayout(a, [visited], start.name)!.settlements.find((s) => s.id === start.id)?.fog).toBe('visited');
  });

  it('keeps the current pin when the player is in a child place under a hub', () => {
    const a = atlas();
    const start = (a.settlements ?? []).find((s) => s.regionId === a.currentRegionId)!;
    const state = withAtlas({
      currentLocation: 'the back room',
      places: [
        { id: 'hub', name: start.name, lastVisitedTurn: 1, discovered: true },
        { id: 'room', name: 'the back room', parentHub: start.name, lastVisitedTurn: 2, discovered: true },
      ],
    });
    expect(mapPinLocationName(state)).toBe(start.name);
    const view = worldMapViewFor(state)!;
    const pin = view.settlements.find((s) => s.id === start.id)!;
    expect(view.marker).toEqual({ x: pin.x, y: pin.y });
    expect(view.currentLabel).toBe(start.name);
  });

  it('does not lose the pin when the current region was still fogged on the save', () => {
    const a = atlas();
    const hidden = a.regions.find((r) => !r.revealed && (a.settlements ?? []).some((s) => s.regionId === r.id));
    if (!hidden) return;
    const town = (a.settlements ?? []).find((s) => s.regionId === hidden.id)!;
    const fogged: WorldAtlasState = {
      ...a,
      currentRegionId: hidden.id,
      regions: a.regions.map((r) => ({ ...r, revealed: r.id === a.currentRegionId })),
    };
    const state = withAtlas({
      worldAtlas: fogged,
      currentLocation: town.name,
      places: [{ id: 't', name: town.name, lastVisitedTurn: 4, discovered: true }],
    });
    const view = worldMapViewFor(state)!;
    expect(view.regions.find((r) => r.id === hidden.id)?.revealed).toBe(true);
    const pin = view.settlements.find((s) => s.id === town.id);
    expect(pin).toBeTruthy();
    expect(view.marker).toEqual({ x: pin!.x, y: pin!.y });
  });

  it('draws routes only between settlements the player has visited', () => {
    const a = atlas();
    const startRegion = a.currentRegionId;
    const towns = (a.settlements ?? []).filter((s) => s.regionId === startRegion);
    if (towns.length < 2) return;
    const places: PlaceRecord[] = towns.slice(0, 2).map((s, i) => ({
      id: s.id,
      name: s.name,
      lastVisitedTurn: i + 1,
      discovered: true,
    }));
    const view = worldMapViewFor(withAtlas({ places, currentLocation: towns[0]!.name }))!;
    expect(view.routes.length).toBeGreaterThan(0);
    const seenOnly = worldMapViewFor(withAtlas({
      places: [{ id: towns[0]!.id, name: towns[0]!.name, discovered: true, knownOf: true }],
      currentLocation: towns[0]!.name,
    }))!;
    expect(seenOnly.routes).toEqual([]);
  });

  it('old saves without places or journey still produce a map and a pin', () => {
    const state = withAtlas({ places: undefined, journey: undefined, currentLocation: '' });
    const repaired = applySaveRepair(state).state;
    const view = worldMapViewFor(repaired);
    expect(view).toBeTruthy();
    expect(view!.marker).toBeTruthy();
  });

  it('revealing a neighbour still leaves unvisited settlements greyed', () => {
    const a0 = atlas();
    const hidden = a0.regions.find((r) => !r.revealed);
    if (!hidden) return;
    const a1 = revealWorldRegion(a0, hidden.id)!;
    const layout = worldMapLayout(a1, [], '')!;
    expect(layout.settlements.filter((s) => s.regionId === hidden.id).every((s) => s.fog === 'seen')).toBe(true);
  });
});
