import type { GameState, WorldAtlasSettlement, WorldAtlasState, WorldLandmarkRecord } from './types';
import {
  generateTownLayout,
  type TownBuilding,
  type TownBuildingState,
  type TownLayout,
} from './townLayoutGenerator';
import { footprintFromBlueprint, instantiateBlueprint, pickBlueprint } from './interiorLayoutLibrary';
import type { WorldBorderRecord, WorldGeography, WorldPoint, WorldRoadRecord } from './azgaarWorld';
import type { InteriorRoomSpec } from './mapEngine';
import type { ActiveDungeonState } from './mapEngine';
import {
  clampMarkerLabel,
  isPlayerMapMarkerIcon,
  type PlayerMapMarker,
  type PlayerMapMarkerIcon,
} from './mapMarkers';
import { withTradeRoads } from './worldTradeRoads';
import { worldMapLayout } from './worldMapLayout';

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

function withGeography(state: GameState, geography: WorldGeography): GameState {
  if (!state.worldAtlas) return state;
  return { ...state, worldAtlas: { ...state.worldAtlas, geography } };
}

/** Saved geography is edited in place. A world that already has geography is never regenerated. */
export function attachWorldGeography(state: GameState, geography: WorldGeography): GameState {
  if (!state.worldAtlas) return state;
  if (state.worldAtlas.geography?.coasts?.length) return state;
  return withGeography(state, geography);
}

export function updateWorldRoad(state: GameState, road: WorldRoadRecord): GameState {
  const geography = state.worldAtlas?.geography;
  if (!geography) return state;
  const roads = [...geography.roads.filter((r) => r.id !== road.id), road];
  return withGeography(state, { ...geography, roads });
}

export function removeWorldRoad(state: GameState, roadId: string): GameState {
  const geography = state.worldAtlas?.geography;
  if (!geography) return state;
  return withGeography(state, { ...geography, roads: geography.roads.filter((r) => r.id !== roadId) });
}

/** Add settlement trade routes when a saved world has none. Existing road edits stay. */
export function ensureWorldTradeRoads(state: GameState): GameState {
  const atlas = state.worldAtlas;
  const geography = atlas?.geography;
  if (!atlas || !geography?.coasts?.length) return state;
  const layout = worldMapLayout(atlas, state.places ?? [], state.currentLocation ?? '');
  const roads = withTradeRoads(
    geography.roads,
    (atlas.settlements ?? []).flatMap((s) => {
      const placed = layout?.settlements.find((node) => node.id === s.id);
      const anchor = geography.settlementAnchors?.[s.id];
      const x = placed?.x ?? anchor?.x;
      const y = placed?.y ?? anchor?.y;
      return typeof x === 'number' && typeof y === 'number' ? [{ id: s.id, kind: s.kind, x, y }] : [];
    }),
    geography.coasts,
    geography.lakes
  );
  if (roads.length === geography.roads.length && roads.every((road, i) => road.id === geography.roads[i]?.id)) return state;
  return withGeography(state, { ...geography, roads });
}

function markersOf(state: GameState): PlayerMapMarker[] {
  return [...(state.mapMarkers ?? [])];
}

export function addMapMarker(
  state: GameState,
  marker: Omit<PlayerMapMarker, 'id'> & { id?: string }
): GameState {
  if (!isPlayerMapMarkerIcon(marker.icon)) return state;
  const next: PlayerMapMarker = {
    id: marker.id ?? `marker-${marker.level}-${marker.scopeId}-${markersOf(state).length + 1}`,
    level: marker.level,
    scopeId: marker.scopeId,
    x: marker.x,
    y: marker.y,
    icon: marker.icon,
    label: clampMarkerLabel(marker.label),
    note: clampMarkerLabel(marker.note),
  };
  return { ...state, mapMarkers: [...markersOf(state).filter((m) => m.id !== next.id), next] };
}

export function updateMapMarker(
  state: GameState,
  markerId: string,
  patch: Partial<Pick<PlayerMapMarker, 'x' | 'y' | 'icon' | 'label' | 'note'>>
): GameState {
  const markers = markersOf(state);
  if (!markers.some((m) => m.id === markerId)) return state;
  return {
    ...state,
    mapMarkers: markers.map((marker) => {
      if (marker.id !== markerId) return marker;
      const icon: PlayerMapMarkerIcon = patch.icon && isPlayerMapMarkerIcon(patch.icon) ? patch.icon : marker.icon;
      return {
        ...marker,
        ...patch,
        icon,
        label: patch.label !== undefined ? clampMarkerLabel(patch.label) : marker.label,
        note: patch.note !== undefined ? clampMarkerLabel(patch.note) : marker.note,
      };
    }),
  };
}

export function removeMapMarker(state: GameState, markerId: string): GameState {
  return { ...state, mapMarkers: markersOf(state).filter((marker) => marker.id !== markerId) };
}

export function updateWorldBorder(state: GameState, border: WorldBorderRecord): GameState {
  const geography = state.worldAtlas?.geography;
  if (!geography) return state;
  const borders = [...geography.borders.filter((b) => b.id !== border.id), border];
  return withGeography(state, { ...geography, borders });
}

export function moveWorldPin(state: GameState, settlementId: string, point: WorldPoint): GameState {
  const geography = state.worldAtlas?.geography;
  if (!geography) return state;
  return withGeography(state, {
    ...geography,
    settlementAnchors: { ...geography.settlementAnchors, [settlementId]: point },
  });
}

export function revealWorldFog(atlas: WorldAtlasState, regionId: string): WorldAtlasState {
  return {
    ...atlas,
    regions: atlas.regions.map((r) => (r.id === regionId || r.connections.includes(regionId) ? { ...r, revealed: true } : r)),
  };
}

export function restoreTownBuilding(state: GameState, settlementId: string, buildingId: string): GameState {
  return updateTownBuildingState(state, settlementId, buildingId, 'restored');
}

export function destroyTownBuilding(state: GameState, settlementId: string, buildingId: string): GameState {
  return updateTownBuildingState(state, settlementId, buildingId, 'destroyed');
}

function editRooms(rooms: InteriorRoomSpec[], roomId: string, open: boolean): InteriorRoomSpec[] {
  return rooms.map((room) => {
    if (room.id !== roomId) return room;
    if (open) return { ...room, isSecret: false, edgeKinds: undefined };
    return { ...room, isSecret: true };
  });
}

export function openInteriorRoom(state: GameState, settlementId: string, buildingId: string, roomId: string): GameState {
  const town = state.townLayouts?.[settlementId];
  if (!town) return state;
  const buildings = town.buildings.map((b) => (b.id === buildingId ? { ...b, rooms: editRooms(b.rooms, roomId, true) } : b));
  return { ...state, townLayouts: { ...townsOf(state), [settlementId]: { ...town, buildings } } };
}

export function collapseInteriorRoom(state: GameState, settlementId: string, buildingId: string, roomId: string): GameState {
  const town = state.townLayouts?.[settlementId];
  if (!town) return state;
  const buildings = town.buildings.map((b) => (b.id === buildingId ? { ...b, rooms: editRooms(b.rooms, roomId, false) } : b));
  return { ...state, townLayouts: { ...townsOf(state), [settlementId]: { ...town, buildings } } };
}

export function openDungeonRoom(dungeon: ActiveDungeonState, roomId: string): ActiveDungeonState {
  return {
    ...dungeon,
    nodes: dungeon.nodes.map((n) => (n.id === roomId ? { ...n, isSecret: false, tags: (n.tags ?? []).filter((t) => t !== 'collapsed') } : n)),
    visitedNodeIds: dungeon.visitedNodeIds.includes(roomId) ? dungeon.visitedNodeIds : [...dungeon.visitedNodeIds, roomId],
  };
}

export function collapseDungeonRoom(dungeon: ActiveDungeonState, roomId: string): ActiveDungeonState {
  return {
    ...dungeon,
    nodes: dungeon.nodes.map((n) =>
      n.id === roomId ? { ...n, tags: [...new Set([...(n.tags ?? []), 'collapsed'])], connections: [] } : n
    ),
  };
}
