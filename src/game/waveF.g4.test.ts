/**
 * Wave F g4 — companions, hirelings, sidekicks: morale, party cap, combat assists, SRD wages.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import {
  PARTY_CAP,
  companionMorale,
  hirelingDailyCp,
  partyCapLine,
  partyRoom,
  recordCombatAssists,
  recruitedCompanions,
  settleCompanions,
} from './rules/companions';
import { applySaveRepair } from './saveMigration';
import type { Companion, GameState, NpcMemory } from './types';

const PLACE = 'The Weighing Cup';

function person(name: string): NpcMemory {
  return {
    npcId: name.toLowerCase().replace(/\s+/g, '-'),
    npcName: name,
    disposition: 'friendly',
    facts: [],
    lastSeenTurn: 4,
    roleHint: 'guard',
    location: PLACE,
    met: true,
    present: true,
  };
}

function begun(mode: GameState['engineMode']): GameState {
  const state = createInitialState('Wave F companions', mode, undefined, 'wave-f-g4');
  return {
    ...state,
    currentLocation: PLACE,
    turn: 4,
    companions: [],
    activeEncounter: null,
    roundCombat: null,
    npcMemories: [person('Mara'), person('Bram Holt')],
    openingEstablishment: { ...(state.openingEstablishment ?? {}), complete: true } as GameState['openingEstablishment'],
    sceneFacts: {
      ...state.sceneFacts!,
      present: ['Mara', 'Bram Holt'],
      props: [],
      lastBeat: '',
      updatedTurn: 4,
    },
    arcDirector: {
      ...(state.arcDirector ?? {}),
      npcRelationships: [
        { npcName: 'Mara', trust: 40, familiarity: 20 },
        { npcName: 'Bram Holt', trust: 40, familiarity: 20 },
      ],
    },
  };
}

function companion(over: Partial<Companion> = {}): Companion {
  return {
    id: 'companion-mara',
    name: 'Mara',
    type: 'party',
    role: 'warrior companion',
    hp: 10,
    maxHp: 10,
    maintenanceCost: 'none',
    assignment: 'At your side',
    notes: '',
    recruited: true,
    sidekick: 'warrior',
    approvalWarnings: 0,
    combatAssists: 0,
    ...over,
  };
}

describe('Wave F g4 companions', () => {
  it('keeps the live party cap at 1 across modes', () => {
    expect(PARTY_CAP).toBe(1);
    const joined = settleCompanions(begun('rpg'), 'Ask Mara to join you');
    expect(recruitedCompanions(joined.state)).toHaveLength(1);
    expect(partyRoom(joined.state)).toBe(0);
    expect(partyCapLine(joined.state)).toBe('Party: 1/1');
    const full = settleCompanions(joined.state, 'Ask Bram Holt to join you');
    expect(full.receipts.some((r) => /party is full/.test(r))).toBe(true);
    expect(recruitedCompanions(full.state)).toHaveLength(1);
  });

  it('reads SRD hireling wages for tabletop', () => {
    expect(hirelingDailyCp('unskilled')).toBeGreaterThan(0);
    expect(hirelingDailyCp('skilled')).toBeGreaterThan(hirelingDailyCp('unskilled'));
  });

  it('derives morale from HP and warnings', () => {
    const state = { ...begun('litrpg'), companions: [companion()] };
    expect(companionMorale(state, companion())).toBe('steady');
    expect(companionMorale(state, companion({ hp: 4 }))).toBe('shaken');
    expect(companionMorale(state, companion({ approvalWarnings: 2 }))).toBe('breaking');
  });

  it('counts a combat assist after a won fight', () => {
    const state = { ...begun('rpg'), companions: [companion()] };
    const next = recordCombatAssists(state, true);
    expect(next.companions![0]!.combatAssists).toBe(1);
    const settled = settleCompanions(state, 'I wait', { wonFight: true });
    expect(settled.state.companions![0]!.combatAssists).toBe(1);
  });

  it('repairs missing companion fields on an old save', () => {
    const base = createInitialState('Old party', 'rpg');
    const old = {
      ...base,
      saveRepairRevision: 3,
      companions: [{
        id: 'c1',
        name: 'Mara',
        type: 'party' as const,
        role: 'companion',
        hp: 3,
        maxHp: 0,
        maintenanceCost: 'none',
        assignment: 'At your side',
        notes: '',
        recruited: true,
      }],
    };
    const repaired = applySaveRepair(old);
    expect(repaired.state.companions![0]!.maxHp).toBeGreaterThan(0);
    expect(repaired.state.companions![0]!.combatAssists).toBe(0);
    expect(repaired.state.companions![0]!.approvalWarnings).toBe(0);
  });
});
