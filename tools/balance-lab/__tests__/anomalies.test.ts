import { describe, expect, it } from 'vitest';
import { detectAnomalies } from '../anomalies';
import type { BatchResult, RunResult, TurnSnapshot } from '../types';

function snap(partial: Partial<TurnSnapshot> & { turn: number }): TurnSnapshot {
  return {
    picked: 'Look around',
    setup: false,
    padCount: 4,
    padWant: 4,
    hp: 20,
    maxHp: 24,
    mp: 10,
    maxMp: 12,
    xp: 0,
    level: 1,
    gold: 0,
    playPhase: 'live',
    questsActive: 1,
    questsCompleted: 0,
    questsFailed: 0,
    inventoryCount: 2,
    ...partial,
  };
}

function run(partial: Partial<RunResult> = {}): RunResult {
  return {
    mode: 'litrpg',
    seed: 9,
    turnsPlayed: 10,
    died: false,
    ended: false,
    startGold: 0,
    endGold: 0,
    goldGained: 0,
    goldSpent: 0,
    startXp: 0,
    endXp: 0,
    startLevel: 1,
    endLevel: 1,
    levelUps: 0,
    firstLevelUpTurn: null,
    questsAccepted: 1,
    questsCompleted: 0,
    questsFailed: 0,
    questsStalled: 0,
    padViolations: 0,
    snapshots: [snap({ turn: 1 }), snap({ turn: 10 })],
    rarityDrops: {},
    ...partial,
  };
}

function batch(runs: RunResult[], combatWinRate = 0.8): BatchResult {
  return {
    config: { runs: runs.length, turns: 10, engineSims: 40, seed: 1, modes: ['litrpg'], outDir: '/tmp' },
    startedAt: '2026-12-23T00:00:00.000Z',
    finishedAt: '2026-12-23T00:01:00.000Z',
    runs,
    modes: [{
      mode: 'litrpg',
      runs: runs.length,
      deaths: 0,
      deathRate: 0,
      meanEndHp: 20,
      meanEndXp: 0,
      meanEndGold: 0,
      meanLevelUps: 0,
      meanPadViolations: 0,
      questAcceptRate: 1,
      questCompleteRate: 0,
      questStallRate: 0,
      curves: [],
      rarity: {},
    }],
    engine: {
      combat: [{
        mode: 'litrpg',
        fights: 40,
        wins: Math.round(combatWinRate * 40),
        winRate: combatWinRate,
        meanRounds: 4,
        meanDamageTaken: 8,
        meanGold: 2,
        meanXp: 20,
        rarity: {},
      }],
      economy: [],
      xpCurve: [],
    },
  };
}

describe('balance-lab anomaly detector', () => {
  it('flags pad, XP, gold, NaN, quest and fight problems on synthetic bad runs', () => {
    const bad = run({
      seed: 11,
      endGold: 400,
      goldGained: 400,
      goldSpent: 0,
      questsStalled: 1,
      snapshots: [
        snap({ turn: 1, padCount: 0, hp: Number.NaN }),
        snap({ turn: 2, padCount: 3 }),
        ...Array.from({ length: 8 }, (_, i) => snap({ turn: i + 3, questsActive: 2, questsCompleted: 0 })),
      ],
    });
    const found = detectAnomalies(batch([bad, run({ seed: 12 }), run({ seed: 13 })], 0.05));
    const kinds = new Set(found.map((a) => a.kind));
    expect(kinds.has('nan-or-negative')).toBe(true);
    expect(kinds.has('pad-count')).toBe(true);
    expect(kinds.has('xp-dead-zone')).toBe(true);
    expect(kinds.has('gold-inflation')).toBe(true);
    expect(kinds.has('quest-stall')).toBe(true);
    expect(kinds.has('quest-loop')).toBe(true);
    expect(kinds.has('unwinnable-early-fight')).toBe(true);
    expect(found.some((a) => a.seed === 11 && a.turn === 1)).toBe(true);
  });
});
