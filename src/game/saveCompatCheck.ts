/**
 * Read-only helpers for the save-file compatibility suite.
 * Mirrors the local load pipeline in db.loadGame without writing IndexedDB.
 * Does not change gameplay, repair rules, or persistence.
 */
import type { GameState } from './types';
import { isPlayableSave } from './defaults';
import { syncContainerOccupancy } from './inventory';
import { applySaveRepair } from './saveMigration';
import { ensurePlaceOnMap } from './placeRegistry';
import { normalizeOfferedActionKeys } from './sceneAffordances';
import { saveFileProblem } from './schemas';
import { resolveOfferedChoices } from './playTranscript';
import { sceneOptionCount } from './finalOptions';
import { isLivePadExempt } from './playerOptions';

export type LegacyLoadResult =
  | { ok: true; state: GameState }
  | { ok: false; reason: string };

/** Same steps as local IndexedDB load, minus the persist-on-dirty write. */
export function loadLegacySave(raw: unknown): LegacyLoadResult {
  const problem = saveFileProblem(raw);
  if (raw == null || problem) {
    return { ok: false, reason: problem ?? 'Invalid save file: not an object' };
  }
  const occupied = syncContainerOccupancy(raw as GameState);
  if (!isPlayableSave(occupied)) {
    return { ok: false, reason: 'Save is not playable on this client.' };
  }
  const repaired = applySaveRepair(occupied);
  const registered = ensurePlaceOnMap(repaired.state, repaired.state.currentLocation);
  return { ok: true, state: normalizeOfferedActionKeys(registered) };
}

export function characterStatsFinite(state: GameState): boolean {
  const c = state.character;
  const nums = [c?.hp, c?.maxHp, c?.mp, c?.maxMp, c?.sp, c?.maxSp, c?.level, c?.xp, state.gold ?? 0];
  return nums.every((n) => typeof n === 'number' && Number.isFinite(n));
}

export function inventoryIds(state: GameState): string[] {
  return (state.inventory ?? []).map((item) => item.id).filter((id): id is string => !!id);
}

export function questIds(state: GameState): string[] {
  return (state.quests ?? []).map((quest) => quest.id).filter((id): id is string => !!id);
}

/** Scene pad length after load. Setup / origin / retry rows are exempt from 4/4/3. */
export function nextTurnActionCount(state: GameState): { count: number; expected: number; exempt: boolean } {
  const choices = resolveOfferedChoices(state);
  return {
    count: choices.length,
    expected: sceneOptionCount(state.engineMode),
    exempt: isLivePadExempt(state),
  };
}
