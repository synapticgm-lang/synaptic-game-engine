/**
 * Canonical save-shape repair. Load, import, cloud restore, and applySaveRepair
 * all run this before occupancy, playable checks, or Continue reads the log.
 */
import type { Character, Container, GameState, Item, LogEntry } from './types';
import { STARTING_HP, STARTING_MP } from './defaults';
import { tabletopMaxHp } from './tabletop/characterBuild';
import { sharedLevelUp } from './rules/advancement';

export type SaveShapeRepair = {
  state: GameState;
  changed: boolean;
  notes: string[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function asBoundedInt(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

function listFromUnknown(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (isRecord(raw)) return Object.values(raw);
  return [];
}

function isItemLike(value: unknown): value is Item {
  return isRecord(value) && typeof value.id === 'string' && typeof value.name === 'string';
}

function isContainerLike(value: unknown): value is Container {
  return isRecord(value) && typeof value.id === 'string' && typeof value.name === 'string';
}

function isLogEntryLike(value: unknown): value is LogEntry {
  return isRecord(value) && typeof value.id === 'string' && typeof value.content === 'string';
}

function derivedMaxHp(state: GameState): number {
  const character = state.character;
  const level = Math.max(1, Math.round(finiteNumber(character.level) ?? 1));
  if (character.srd) {
    const con = finiteNumber(character.attributes?.CON) ?? 10;
    return Math.max(1, tabletopMaxHp(character.srd, con, level));
  }
  let next: Character = {
    ...character,
    level: 1,
    maxHp: STARTING_HP,
    hp: STARTING_HP,
  };
  for (let toLevel = 2; toLevel <= level; toLevel++) {
    next = sharedLevelUp(next, toLevel).character;
  }
  return Math.max(1, next.maxHp);
}

function repairPool(
  current: unknown,
  max: number,
  missingCurrent: number,
): number {
  const finite = finiteNumber(current);
  if (finite == null) return missingCurrent;
  return asBoundedInt(finite, 0, max);
}

/** Restore HP/MP and their maxima to finite bounded integers from the character's rules. */
export function repairCharacterVitals(state: GameState): SaveShapeRepair {
  const notes: string[] = [];
  const character = state.character;
  if (!character || typeof character !== 'object') {
    return { state, changed: false, notes };
  }

  const existingMaxHp = finiteNumber(character.maxHp);
  const existingHp = finiteNumber(character.hp);
  const maxHp = existingMaxHp != null && existingMaxHp >= 1
    ? Math.max(1, Math.round(existingMaxHp))
    : Math.max(derivedMaxHp(state), existingHp != null && existingHp > 0 ? Math.round(existingHp) : 0);
  const hp = repairPool(character.hp, maxHp, maxHp);

  const existingMaxMp = finiteNumber(character.maxMp);
  const maxMp = existingMaxMp != null && existingMaxMp >= 0
    ? Math.max(0, Math.round(existingMaxMp))
    : STARTING_MP;
  const mp = repairPool(character.mp, maxMp, maxMp);

  if (
    character.hp === hp
    && character.maxHp === maxHp
    && character.mp === mp
    && character.maxMp === maxMp
  ) {
    return { state, changed: false, notes };
  }

  if (character.hp !== hp || character.maxHp !== maxHp) {
    notes.push('character HP restored to a finite pool from max HP / rules');
  }
  if (character.mp !== mp || character.maxMp !== maxMp) {
    notes.push('character MP restored to a finite pool from max MP / rules');
  }

  return {
    state: {
      ...state,
      character: { ...character, hp, maxHp, mp, maxMp },
    },
    changed: true,
    notes,
  };
}

/**
 * Force log / inventory / containers onto arrays, drop unusable rows, and trim saveId.
 * Object-shaped inventory keeps item-like values so a corrupted bag is not silently emptied
 * when the rows themselves are still readable.
 */
export function normalizeSaveCollections(raw: unknown): SaveShapeRepair | null {
  if (!isRecord(raw)) return null;
  const notes: string[] = [];
  let changed = false;
  const next = { ...(raw as unknown as GameState) };

  if (typeof next.saveId === 'string') {
    const trimmed = next.saveId.trim();
    if (trimmed !== next.saveId) {
      next.saveId = trimmed;
      changed = true;
      notes.push('saveId trimmed');
    }
  }

  if (!Array.isArray(next.log)) {
    next.log = listFromUnknown(next.log).filter(isLogEntryLike);
    changed = true;
    notes.push('narrative log restored to an array');
  } else if (next.log.some((entry) => !isLogEntryLike(entry))) {
    next.log = next.log.filter(isLogEntryLike);
    changed = true;
    notes.push('narrative log dropped unreadable entries');
  }

  if (!Array.isArray(next.inventory)) {
    next.inventory = listFromUnknown(next.inventory).filter(isItemLike);
    changed = true;
    notes.push('inventory restored to an array');
  } else if (next.inventory.some((item) => !isItemLike(item))) {
    next.inventory = next.inventory.filter(isItemLike);
    changed = true;
    notes.push('inventory dropped unreadable items');
  }

  if (next.containers != null && !Array.isArray(next.containers)) {
    next.containers = listFromUnknown(next.containers).filter(isContainerLike);
    changed = true;
    notes.push('containers restored to an array');
  } else if (Array.isArray(next.containers) && next.containers.some((container) => !isContainerLike(container))) {
    next.containers = next.containers.filter(isContainerLike);
    changed = true;
    notes.push('containers dropped unreadable rows');
  }

  return { state: next, changed, notes };
}
