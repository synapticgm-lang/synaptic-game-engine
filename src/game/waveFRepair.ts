/**
 * Wave F save repair: companions, stance, skill-tree unlocks and titles on older saves.
 * Idempotent. Does not invent titles or companions the save never had.
 */
import type { CombatStance, Companion, GameState } from './types';
import { skillTreeUnlockedIds, skillTreeAllowed } from './rules/skillTree';

const STANCES: readonly CombatStance[] = ['balanced', 'aggressive', 'guarded'];

function repairCompanion(c: Companion): Companion {
  const maxHp = Math.max(1, Math.floor(Number(c.maxHp) || Number(c.hp) || 1));
  const hp = Math.max(0, Math.min(maxHp, Math.floor(Number(c.hp) || 0)));
  return {
    ...c,
    hp,
    maxHp,
    approvalWarnings: Math.max(0, Math.min(2, Math.floor(Number(c.approvalWarnings) || 0))),
    combatAssists: Math.max(0, Math.floor(Number(c.combatAssists) || 0)),
  };
}

export function repairWaveFSave(state: GameState): { state: GameState; changed: boolean } {
  let next = state;
  let changed = false;

  const companions = (next.companions ?? []).map(repairCompanion);
  const companionsChanged = companions.some((c, i) => {
    const was = (next.companions ?? [])[i];
    return !was
      || was.hp !== c.hp
      || was.maxHp !== c.maxHp
      || was.approvalWarnings == null
      || was.combatAssists == null
      || (was.approvalWarnings ?? 0) !== (c.approvalWarnings ?? 0)
      || (was.combatAssists ?? 0) !== (c.combatAssists ?? 0);
  });
  if (companionsChanged) {
    next = { ...next, companions };
    changed = true;
  }

  const stance = next.combatStance;
  if (stance && !STANCES.includes(stance)) {
    next = { ...next, combatStance: 'balanced' };
    changed = true;
  }

  if (skillTreeAllowed(next)) {
    const ids = skillTreeUnlockedIds(next);
    const held = next.skillTreeUnlocks ?? [];
    if (ids.length !== held.length || ids.some((id) => !held.includes(id))) {
      next = { ...next, skillTreeUnlocks: ids };
      changed = true;
    }
  }

  if (next.character?.activeTitle != null && !next.character.activeTitle.trim()) {
    next = { ...next, character: { ...next.character, activeTitle: undefined } };
    changed = true;
  }

  return { state: next, changed };
}
