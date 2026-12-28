/** Player-placed map markers. Stored on GameState so they survive turns, saves, and reloads. */

export const PLAYER_MAP_MARKER_ICONS = [
  'flag',
  'skull',
  'sword',
  'chest',
  'camp',
  'coin',
  'star',
  'question',
  'heart',
] as const;

export type PlayerMapMarkerIcon = (typeof PLAYER_MAP_MARKER_ICONS)[number];

export const PLAYER_MAP_LEVELS = ['world', 'town', 'interior', 'dungeon'] as const;

export type PlayerMapLevel = (typeof PLAYER_MAP_LEVELS)[number];

export interface PlayerMapMarker {
  id: string;
  level: PlayerMapLevel;
  /** world | settlement id | building id | dungeon name */
  scopeId: string;
  x: number;
  y: number;
  icon: PlayerMapMarkerIcon;
  label?: string;
  note?: string;
}

export const PLAYER_MAP_MARKER_LABELS: Record<PlayerMapMarkerIcon, string> = {
  flag: 'Waypoint',
  skull: 'Danger',
  sword: 'Quest',
  chest: 'Loot',
  camp: 'Camp',
  coin: 'Shop',
  star: 'Favourite',
  question: 'Mystery',
  heart: 'Ally',
};

export function isPlayerMapMarkerIcon(value: string): value is PlayerMapMarkerIcon {
  return (PLAYER_MAP_MARKER_ICONS as readonly string[]).includes(value);
}

export function markersForScope(
  markers: readonly PlayerMapMarker[] | undefined,
  level: PlayerMapLevel,
  scopeId: string
): PlayerMapMarker[] {
  return (markers ?? []).filter((marker) => marker.level === level && marker.scopeId === scopeId);
}

export function clampMarkerLabel(label: string | undefined): string | undefined {
  const trimmed = label?.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, 28);
}
