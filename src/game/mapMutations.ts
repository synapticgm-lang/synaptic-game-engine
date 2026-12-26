import type { GameState, WorldAtlasSettlement, WorldLandmarkRecord } from './types';
import {
  generateTownLayout,
  type TownBuilding,
  type TownBuildingState,
  type TownLayout,
} from './townLayoutGenerator';
import { footprintFromBlueprint, instantiateBlueprint, pickBlueprint } from './interiorLayoutLibrary';

function townsOf(state: GameState): Record<string, TownLayout> {
  return { ...(state.townLayouts ?? {}) };
}

export function discoverTownLayout(state: GameState, settlementId: string): GameState {
  const existing = state.townLayouts?.[settlementId];
  if (existing) return state;
  const settlement = state.worldAtlas?.settlements?.find((s) => s.id === settlementId || s.name === settlementId);
  if (!settlement) return state;
  const layout = generateTownLayout({
    settlementId: settlement.id,
    name: settlement.name,
    kind: settlement.kind,
    biome: settlement.biome,
    worldSeed: state.seed || state.saveId,
  });
  return { ...state, townLayouts: { ...townsOf(state), [settlement.id]: layout } };
}

export function addTownBuilding(
  state: GameState,
  settlementId: string,
  spec: { name: string; role?: string; familyId?: string }
): GameState {
  const withTown = discoverTownLayout(state, settlementId);
  const town = withTown.townLayouts?.[settlementId] ?? Object.values(withTown.townLayouts ?? {}).find((t) => t.name === settlementId);
  if (!town) return withTown;
  const role = spec.role ?? 'house';
  const blueprint = pickBlueprint({
    seed: town.seed,
    key: `add-${spec.name}-${town.buildings.length}`,
    familyId: spec.familyId,
  });
  const rooms = instantiateBlueprint(blueprint);
  const footprint = footprintFromBlueprint(rooms);
  const building: TownBuilding = {
    id: `${town.settlementId}-add-${town.buildings.length}`,
    name: spec.name,
    role,
    blueprint,
    rooms,
    footprint: { ...footprint, width: Math.max(8, footprint.width * 2.4), height: Math.max(8, footprint.height * 2.4) },
    x: 12 + (town.buildings.length % 5) * 18,
    y: 12 + Math.floor(town.buildings.length / 5) * 16,
    rotation: 0,
    state: 'intact',
  };
  const nextTown: TownLayout = { ...town, buildings: [...town.buildings, building] };
  return { ...withTown, townLayouts: { ...townsOf(withTown), [town.settlementId]: nextTown } };
}

export function updateTownBuildingState(
  state: GameState,
  settlementId: string,
  buildingId: string,
  nextState: TownBuildingState
): GameState {
  const town = state.townLayouts?.[settlementId];
  if (!town) return state;
  const buildings = town.buildings.map((b) => (b.id === buildingId ? { ...b, state: nextState } : b));
  return { ...state, townLayouts: { ...townsOf(state), [settlementId]: { ...town, buildings } } };
}

export function removeTownBuilding(state: GameState, settlementId: string, buildingId: string): GameState {
  const town = state.townLayouts?.[settlementId];
  if (!town) return state;
  const buildings = town.buildings.filter((b) => b.id !== buildingId);
  return { ...state, townLayouts: { ...townsOf(state), [settlementId]: { ...town, buildings } } };
}

export function addWorldLandmark(state: GameState, landmark: WorldLandmarkRecord): GameState {
  const landmarks = [...(state.worldLandmarks ?? []).filter((l) => l.id !== landmark.id), landmark];
  let atlas = state.worldAtlas;
  if (atlas) {
    const settlement: WorldAtlasSettlement = {
      id: landmark.id,
      name: landmark.name,
      regionId: landmark.regionId,
      kind: 'landmark',
      biome: landmark.biome ?? 'landmark',
      blurb: landmark.blurb ?? landmark.name,
    };
    atlas = {
      ...atlas,
      settlements: [...(atlas.settlements ?? []).filter((s) => s.id !== landmark.id), settlement],
    };
  }
  return { ...state, worldLandmarks: landmarks, worldAtlas: atlas };
}

export function removeWorldLandmark(state: GameState, landmarkId: string): GameState {
  const landmarks = (state.worldLandmarks ?? []).filter((l) => l.id !== landmarkId);
  const atlas = state.worldAtlas
    ? { ...state.worldAtlas, settlements: (state.worldAtlas.settlements ?? []).filter((s) => s.id !== landmarkId) }
    : state.worldAtlas;
  return { ...state, worldLandmarks: landmarks, worldAtlas: atlas };
}
