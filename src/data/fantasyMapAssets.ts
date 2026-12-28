/**
 * Approved Fantasy map art pack for Map System v2.
 * Files live in public/assets/maps/fantasy and are served from /assets/maps/fantasy.
 */
export const FANTASY_MAP_ASSET_BASE = '/assets/maps/fantasy';

export const FANTASY_MAP_ASSET_IDS = [
  'parchment',
  'sea',
  'grass',
  'cobbles',
  'floor-boards',
  'floor-flagstone',
  'stamp-pine-forest',
  'stamp-hills',
  'stamp-sea-monster',
  'stamp-mountain',
  'stamp-mountain-range',
  'stamp-forest',
  'stamp-town',
  'stamp-castle',
  'stamp-tower',
  'ornament-compass',
  'ornament-corner',
  'roof-tavern',
  'roof-blacksmith',
  'roof-house',
  'roof-house-alt',
  'roof-shop',
  'roof-temple',
  'roof-keep',
  'prop-bar',
  'prop-barrels',
  'prop-bed',
  'prop-forge',
  'prop-hearth',
  'prop-shop',
  'prop-stairs',
  'prop-table',
  'prop-garden',
  'prop-tree',
  'prop-well',
] as const;

export type FantasyMapAssetId = (typeof FANTASY_MAP_ASSET_IDS)[number];

export function fantasyMapAssetUrl(id: FantasyMapAssetId): string {
  return `${FANTASY_MAP_ASSET_BASE}/${id}.webp`;
}

export function fantasyRoofForRole(role: string, index = 0): FantasyMapAssetId {
  const key = role.toLowerCase();
  if (/\b(inn|tavern)\b/.test(key)) return 'roof-tavern';
  if (/\b(shop|guild)\b/.test(key)) return 'roof-shop';
  if (/\b(smith|smithy|forge)\b/.test(key)) return 'roof-blacksmith';
  if (/\b(temple|chapel|shrine)\b/.test(key)) return 'roof-temple';
  if (/\b(keep|manor|hall|castle)\b/.test(key)) return 'roof-keep';
  if (/\b(warehouse|townhouse|academy)\b/.test(key)) return 'roof-house-alt';
  return index % 2 === 0 ? 'roof-house' : 'roof-house-alt';
}

export function fantasyFloorForRoom(label: string): 'floor-boards' | 'floor-flagstone' {
  return /\b(kitchen|cellar|entry|store|storeroom|forge|smith|temple|chapel|shop|hall)\b/i.test(label)
    ? 'floor-flagstone'
    : 'floor-boards';
}

let preloadStarted = false;

/** Warm the browser cache once so the first map paint does not flash empty stamps. */
export function preloadFantasyMapArt(): void {
  if (preloadStarted || typeof Image === 'undefined') return;
  preloadStarted = true;
  for (const id of FANTASY_MAP_ASSET_IDS) {
    const img = new Image();
    img.decoding = 'async';
    img.src = fantasyMapAssetUrl(id);
  }
}
