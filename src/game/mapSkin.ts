/**
 * Visual skins are selected from genre / setting / theme.
 * Map geometry stays independent of the skin.
 */
export type MapSkinId = 'fantasy' | 'scifi' | 'modern' | 'gothic';

export interface MapSkinInput {
  bibleId?: string | null;
  outlineId?: string | null;
  genreTag?: string | null;
  setting?: string | null;
  theme?: string | null;
  engineMode?: string | null;
  title?: string | null;
}

const SCIFI = /\b(sci-?fi|space|starship|star lanes|orbital|colony|cyber|future|mecha|driftwake|erebus)\b/i;
const MODERN = /\b(modern|noir|mystery|urban|metro|noir|detective|street|contemporary|rainglass|cape district|system integration|gatebreak)\b/i;
const GOTHIC = /\b(gothic|horror|haunted|keep|static house|cursed|nocturne|umbra|stillroot|isolation)\b/i;

const BIBLE_SKIN: Record<string, MapSkinId> = {
  'driftwake-crew': 'scifi',
  'erebus-9-swarm-directive': 'scifi',
  'system-integration': 'modern',
  'hero-awakening': 'modern',
  'gatebreak-ward': 'modern',
  'rainglass-case': 'modern',
  'cape-district-vigil': 'modern',
  'static-house': 'gothic',
  'cursed-keep': 'gothic',
  'stillroot-veil': 'gothic',
  'crimson-nocturne': 'gothic',
  'umbra-protocol': 'gothic',
  'onyx-blood-covenant': 'gothic',
  'void-audience': 'scifi',
};

const OUTLINE_SKIN: Record<string, MapSkinId> = {
  'star-lanes': 'scifi',
  'grid-metro': 'modern',
  'gothic-valley-keep': 'gothic',
  'convoy-road': 'modern',
};

export function selectMapSkin(input: MapSkinInput): MapSkinId {
  if (input.bibleId && BIBLE_SKIN[input.bibleId]) return BIBLE_SKIN[input.bibleId]!;
  const blob = [input.genreTag, input.setting, input.theme, input.title, input.outlineId].filter(Boolean).join(' ');
  if (SCIFI.test(blob) || input.outlineId === 'star-lanes') return 'scifi';
  if (GOTHIC.test(blob) || input.outlineId === 'gothic-valley-keep') return 'gothic';
  if (MODERN.test(blob) || input.outlineId === 'grid-metro') return 'modern';
  if (input.outlineId && OUTLINE_SKIN[input.outlineId]) return OUTLINE_SKIN[input.outlineId]!;
  return 'fantasy';
}

export interface MapSkinPalette {
  id: MapSkinId;
  background: string;
  ink: string;
  water: string;
  land: string;
  road: string;
  label: string;
  muted: string;
  accent: string;
  fog: string;
  wall: string;
  wallInner: string;
  visited: string;
  unvisited: string;
  font: string;
}

export const MAP_SKIN_PALETTE: Record<MapSkinId, MapSkinPalette> = {
  fantasy: {
    id: 'fantasy',
    background: '#cbb58a',
    ink: '#3b2a18',
    water: '#7ea0a8',
    land: '#d8c49a',
    road: '#8a6232',
    label: '#3b2a18',
    muted: '#8a7350',
    accent: '#8b1e1e',
    fog: 'rgba(90, 70, 40, 0.28)',
    wall: '#2a1c10',
    wallInner: '#5a4030',
    visited: '#f0e2c0',
    unvisited: '#c4b08a',
    font: 'Palatino, "Palatino Linotype", Georgia, serif',
  },
  gothic: {
    id: 'gothic',
    background: '#3a332c',
    ink: '#d8c8b0',
    water: '#3d4a4e',
    land: '#4a433c',
    road: '#6b5a48',
    label: '#e6d8c4',
    muted: '#9a8b78',
    accent: '#8b3a3a',
    fog: 'rgba(10, 8, 8, 0.38)',
    wall: '#1a1410',
    wallInner: '#6a5a48',
    visited: '#5a5048',
    unvisited: '#3a342e',
    font: 'Georgia, serif',
  },
  scifi: {
    id: 'scifi',
    background: '#061018',
    ink: '#7ee7ff',
    water: '#0a2a3a',
    land: '#0d1c28',
    road: '#2ad4ff',
    label: '#b8f4ff',
    muted: '#3d7a8a',
    accent: '#4de1ff',
    fog: 'rgba(4, 16, 28, 0.45)',
    wall: '#4de1ff',
    wallInner: '#1a6a88',
    visited: '#123044',
    unvisited: '#0a1c28',
    font: 'ui-monospace, Consolas, monospace',
  },
  modern: {
    id: 'modern',
    background: '#e8e2d4',
    ink: '#1f2933',
    water: '#8aa4b5',
    land: '#f4efe4',
    road: '#4b5563',
    label: '#111827',
    muted: '#6b7280',
    accent: '#b45309',
    fog: 'rgba(80, 80, 80, 0.22)',
    wall: '#1e3a5f',
    wallInner: '#3b82a0',
    visited: '#f8fafc',
    unvisited: '#d6d3cd',
    font: 'Georgia, "Times New Roman", serif',
  },
};
