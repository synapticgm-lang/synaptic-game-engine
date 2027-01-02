/**
 * Wave F save-migration backward compatibility.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { applySaveRepair, repairSaveSchema } from './saveMigration';
import { CURRENT_SAVE_REPAIR_REVISION } from './dungeonMobLedger';
import { repairWaveFSave } from './waveFRepair';
import type { GameState } from './types';

describe('Wave F save migration', () => {
  it('bumps the repair revision and stays idempotent', () => {
    expect(CURRENT_SAVE_REPAIR_REVISION).toBe(4);
    const base = createInitialState('Wave F save', 'litrpg');
    const first = repairSaveSchema({ ...base, saveRepairRevision: 3, playPhase: undefined });
    expect(first.state.saveRepairRevision).toBe(4);
    const second = repairSaveSchema(first.state);
    expect(second.dirty).toBe(false);
  });

  it('loads a pre-Wave-F save with no stance, skill tree or companion assist fields', () => {
    const base = createInitialState('Legacy', 'rpg');
    const legacy = {
      ...base,
      saveRepairRevision: 3,
      companions: [{
        id: 'c1',
        name: 'Mara',
        type: 'party' as const,
        role: 'companion',
        hp: 5,
        maxHp: 8,
        maintenanceCost: 'none',
        assignment: 'At your side',
        notes: '',
        recruited: true,
      }],
    } as GameState;
    delete (legacy as { combatStance?: unknown }).combatStance;
    delete (legacy as { skillTreeUnlocks?: unknown }).skillTreeUnlocks;
    const repaired = applySaveRepair(legacy);
    expect(repaired.state.companions![0]!.hp).toBe(5);
    expect(repaired.state.companions![0]!.combatAssists).toBe(0);
    expect(repaired.state.character.hp).toBe(base.character.hp);
    const again = applySaveRepair(repaired.state);
    expect(again.state.companions![0]!.combatAssists).toBe(0);
  });

  it('does not invent companions or titles on a blank save', () => {
    const base = createInitialState('Blank', 'litrpg');
    const out = repairWaveFSave(base);
    expect(out.state.companions ?? []).toEqual(base.companions ?? []);
    expect(out.state.character.activeTitle).toBe(base.character.activeTitle);
  });
});
