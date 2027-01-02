/**
 * Shared rules engine — multi-phase boss and mini-boss fights. Phase 1 holds until the foe is at half HP
 * or fewer; then the engine telegraphs phase 2 and the foe hits harder. Trash fights stay one phase.
 * The writer never invents a phase: the encounter record owns it.
 */
import type { ActiveEncounter, GameState, RoundCombatState } from '../types.ts';
import { encounterKind } from '../xpRules.ts';

export const BOSS_PHASE_TO_HIT = 1;
export const BOSS_PHASE_DAMAGE = 1;

export function isPhasedBoss(
  enc: { source?: string; name?: string; miniBoss?: boolean; threatTier?: string; elite?: boolean } | null | undefined,
): boolean {
  if (!enc) return false;
  const kind = encounterKind(enc);
  return kind === 'boss' || kind === 'miniBoss' || enc.elite === true;
}

export function bossPhaseOf(hp: number, maxHp: number, current?: 1 | 2): 1 | 2 {
  if (current === 2) return 2;
  if (maxHp > 0 && hp <= Math.floor(maxHp / 2) && hp > 0) return 2;
  return 1;
}

export function bossTelegraphLine(name: string, phase: 1 | 2): string | null {
  if (phase !== 2) return null;
  return `${name} is bloodied and changes tactics.`;
}

export interface BossPhaseTick {
  phase: 1 | 2;
  telegraph: string | null;
  enteredPhase2: boolean;
}

/** Advance a boss fight's phase from remaining HP. Idempotent once phase 2 has started. */
export function tickBossPhase(
  name: string,
  hp: number,
  maxHp: number,
  current?: 1 | 2,
  alreadyTelegraphed?: boolean,
): BossPhaseTick {
  const phase = bossPhaseOf(hp, maxHp, current);
  const enteredPhase2 = phase === 2 && current !== 2;
  const telegraph = enteredPhase2 && !alreadyTelegraphed ? bossTelegraphLine(name, 2) : null;
  return { phase, telegraph, enteredPhase2 };
}

export function withEncounterBossPhase(enc: ActiveEncounter): ActiveEncounter {
  if (!isPhasedBoss(enc)) return enc;
  const tick = tickBossPhase(enc.name, enc.hp, enc.maxHp, enc.bossPhase, !!enc.bossTelegraph);
  if (tick.phase === (enc.bossPhase ?? 1) && !tick.telegraph) return enc;
  return {
    ...enc,
    bossPhase: tick.phase,
    ...(tick.telegraph ? { bossTelegraph: tick.telegraph } : {}),
  };
}

export function withRoundBossPhase(combat: RoundCombatState, foeName: string): { combat: RoundCombatState; telegraph: string | null } {
  if (!combat.bossFight) return { combat, telegraph: null };
  const lead = combat.foes.find((f) => f.hp > 0) ?? combat.foes[0];
  if (!lead) return { combat, telegraph: null };
  const tick = tickBossPhase(foeName || lead.name, lead.hp, lead.maxHp, combat.bossPhase, combat.bossTelegraphed);
  if (tick.phase === (combat.bossPhase ?? 1) && !tick.telegraph) return { combat, telegraph: null };
  return {
    combat: {
      ...combat,
      bossPhase: tick.phase,
      ...(tick.telegraph ? { bossTelegraphed: true } : {}),
    },
    telegraph: tick.telegraph,
  };
}

export function bossPhaseAttackBonus(phase: 1 | 2 | undefined): { toHit: number; damage: number } {
  return phase === 2 ? { toHit: BOSS_PHASE_TO_HIT, damage: BOSS_PHASE_DAMAGE } : { toHit: 0, damage: 0 };
}

export function bossPhaseReceipt(state: GameState): string | null {
  const enc = state.activeEncounter;
  if (enc?.bossTelegraph) return `Boss: ${enc.bossTelegraph}`;
  if (state.roundCombat?.bossTelegraphed && state.roundCombat.bossPhase === 2) {
    return `Boss: ${state.roundCombat.encounterName} is bloodied and changes tactics.`;
  }
  return null;
}
