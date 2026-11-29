/**
 * Brief 23 — tabletop target choice: an attack carries a target id; pad stays at 3.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { parseFightActionTargetId, resolveFightTargetId } from './engineFight';
import { sceneOptionCount } from './finalOptions';
import { playRound, type PcProfile } from './rules/roundCombat';
import { SRD_MONSTERS, type StatBlock } from './rules/srdMonsters';
import {
  collapseFightChips,
  legalFightActionsThisRound,
  roundCombatChips,
  roundFightEngineAction,
} from './tabletop/combatChips';
import type { ActiveEncounter, GameState, RoundCombatState } from './types';

const block = (id: string): StatBlock => {
  const found = SRD_MONSTERS.find((m) => m.id === id)!;
  const { match: _drop, ...b } = found;
  void _drop;
  return b;
};

const pc = (): PcProfile => ({
  name: 'Jax',
  ac: 16,
  hp: 20,
  maxHp: 20,
  speed: 30,
  initiativeMod: 1,
  saves: { STR: 5, DEX: 1, CON: 4, INT: -1, WIS: 1, CHA: 0 },
  stealth: 1,
  species: 'human',
  weapon: { name: 'Greatsword', toHit: 5, dice: '2d6', mod: 3, type: 'slashing', ranged: false },
  conditions: [],
});

const d20 = (n: number) => () => (n - 0.5) / 20;

function twoBandits(): { combat: RoundCombatState; blocks: Record<string, StatBlock> } {
  const b = block('bandit');
  return {
    combat: {
      encounterName: b.name,
      round: 1,
      pcInitiative: 20,
      foes: [
        { id: 'f1', name: 'Bandit 1', blockId: b.id, hp: b.hp, maxHp: b.hp, initiative: 5, conditions: [] },
        { id: 'f2', name: 'Bandit 2', blockId: b.id, hp: b.hp, maxHp: b.hp, initiative: 5, conditions: [] },
      ],
      pcConditions: [],
    },
    blocks: { f1: b, f2: b },
  };
}

function fightState(): GameState {
  const b = block('bandit');
  const f = twoBandits();
  const base = createInitialState(undefined, 'dnd', undefined, 'brief-23-target');
  const enc: ActiveEncounter = {
    name: b.name,
    level: 1,
    hp: b.hp * 2,
    maxHp: b.hp * 2,
    armorClass: b.ac,
    strength: b.scores.STR,
    dexterity: b.scores.DEX,
    constitution: b.scores.CON,
    xpReward: 25,
    goldReward: 5,
    cr: b.cr,
    phase: 'engaged',
    encounterId: 'bandit-pack',
    count: 2,
  };
  return {
    ...base,
    engineMode: 'dnd',
    character: {
      ...base.character,
      name: 'Jax',
      level: 1,
      srd: { speciesId: 'human', classId: 'fighter', skillProfs: [], expertise: [] },
    },
    activeEncounter: enc,
    roundCombat: f.combat,
    inventory: [{ id: 'w1', name: 'Greatsword', quantity: 1, equipped: true, slot: 'main-hand' }],
  } as GameState;
}

describe('brief 23 tabletop target choice', () => {
  it('parseFightActionTargetId reads the foe id from fight:foe:<id>:attack', () => {
    expect(parseFightActionTargetId('fight:foe:f2:attack')).toBe('f2');
    expect(parseFightActionTargetId('fight:foe:Bandit 2:attack')).toBe('Bandit 2');
    expect(parseFightActionTargetId('Attack Bandit 2')).toBeNull();
  });

  it('an attack with targetId f2 hits Bandit 2, not Bandit 1', () => {
    const f = twoBandits();
    const hit = playRound({
      pc: pc(),
      combat: f.combat,
      blocks: f.blocks,
      action: 'attack',
      targetId: 'f2',
      rng: d20(20),
    });
    const atk = hit.events.find((e) => e.k === 'attack' && e.pc);
    expect(atk).toMatchObject({ target: 'Bandit 2', hit: true });
    expect(hit.combat.foes.find((foe) => foe.id === 'f1')!.hp).toBe(f.combat.foes[0]!.hp);
    expect(hit.combat.foes.find((foe) => foe.id === 'f2')!.hp).toBeLessThan(f.combat.foes[1]!.hp);
  });

  it('resolveFightTargetId prefers the action-id target over the first living foe', () => {
    const state = fightState();
    expect(resolveFightTargetId(state, 'fight:foe:f2:attack')).toBe('f2');
    expect(resolveFightTargetId(state, 'Attack Bandit 2 with the Greatsword')).toBe('f2');
  });

  it('multi-foe fight pad stays at 3 and attack actionIds carry foe ids', () => {
    expect(sceneOptionCount('dnd')).toBe(3);
    const state = fightState();
    const legal = legalFightActionsThisRound(state);
    const attacks = legal.filter((l) => /^attack\b/i.test(l));
    expect(attacks.length).toBeGreaterThanOrEqual(2);
    const pad = roundCombatChips(state) ?? collapseFightChips(legal, 3);
    expect(pad).toHaveLength(3);
    const attackIds = pad
      .filter((l) => /^attack\b/i.test(l))
      .map((l) => roundFightEngineAction(state, l));
    expect(attackIds.every((id) => id.startsWith('fight:foe:') && id.endsWith(':attack'))).toBe(true);
    expect(attackIds.some((id) => id.includes(':f1:') || id.includes(':f2:'))).toBe(true);
    const ids = new Set(attackIds.map((id) => parseFightActionTargetId(id)));
    expect(ids.has('f1') || ids.has('f2')).toBe(true);
  });
});
