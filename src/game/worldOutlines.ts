/** Game-layer re-export so map acceptance tests can import pickWorldOutline beside atlas code. */
import type { CampaignBible } from '@/data/campaigns/types';
import {
  WORLD_OUTLINES,
  getWorldOutlineById,
  pickWorldOutline as pickWorldOutlineByMode,
  type WorldOutlineDef,
} from '@/data/worldOutlines';
import { pickWorldMap, type WorldMapPick } from './worldMapPick';
import type { EngineMode } from './types';

export { WORLD_OUTLINES, getWorldOutlineById, type WorldOutlineDef };
export { pickWorldMap, type WorldMapPick, type WorldMapCell } from './worldMapPick';

export function pickWorldOutline(bible: CampaignBible, seed: number | string): WorldMapPick | null;
export function pickWorldOutline(
  engineMode: EngineMode,
  seed: string,
  pinnedId?: string | null,
  bibleId?: string | null
): WorldOutlineDef | null;
export function pickWorldOutline(
  bibleOrMode: CampaignBible | EngineMode,
  seed: number | string,
  pinnedId?: string | null,
  bibleId?: string | null
): WorldMapPick | WorldOutlineDef | null {
  if (typeof bibleOrMode === 'object' && bibleOrMode && 'id' in bibleOrMode) {
    return pickWorldMap(bibleOrMode, seed);
  }
  return pickWorldOutlineByMode(bibleOrMode, String(seed), pinnedId, bibleId);
}
