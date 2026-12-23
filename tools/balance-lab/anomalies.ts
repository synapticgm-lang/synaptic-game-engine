/**
 * Balance anomaly detector. Each warning names the seed and turn so a run can
 * be replayed with `npm run balance:lab -- --seed <n> --runs 1 --mode <mode>`.
 */
import type { Anomaly, BatchResult, LabMode, RunResult } from './types';

function badNumber(n: number): boolean {
  return !Number.isFinite(n) || n < 0;
}

function scanRunStats(run: RunResult): Anomaly[] {
  const out: Anomaly[] = [];
  for (const snap of run.snapshots) {
    const fields: Array<[string, number]> = [
      ['hp', snap.hp],
      ['maxHp', snap.maxHp],
      ['mp', snap.mp],
      ['maxMp', snap.maxMp],
      ['xp', snap.xp],
      ['level', snap.level],
      ['gold', snap.gold],
    ];
    for (const [name, value] of fields) {
      if (badNumber(value) || (name === 'level' && value < 1) || (name === 'maxHp' && value <= 0)) {
        out.push({
          kind: 'nan-or-negative',
          severity: 'high',
          mode: run.mode,
          seed: run.seed,
          turn: snap.turn,
          message: `${name} is ${String(value)}`,
        });
      }
    }
    if (Number.isFinite(snap.hp) && Number.isFinite(snap.maxHp) && snap.hp > snap.maxHp + 0.001) {
      out.push({
        kind: 'nan-or-negative',
        severity: 'medium',
        mode: run.mode,
        seed: run.seed,
        turn: snap.turn,
        message: `HP ${snap.hp} is above max HP ${snap.maxHp}`,
      });
    }
  }
  return out;
}

function scanPad(run: RunResult): Anomaly[] {
  const out: Anomaly[] = [];
  for (const snap of run.snapshots) {
    if (snap.setup) continue;
    if (snap.padCount === 0) {
      out.push({
        kind: 'pad-count',
        severity: 'high',
        mode: run.mode,
        seed: run.seed,
        turn: snap.turn,
        message: `scene pad has 0 options (want ${snap.padWant})`,
      });
    } else if (snap.padCount !== snap.padWant) {
      out.push({
        kind: 'pad-count',
        severity: 'high',
        mode: run.mode,
        seed: run.seed,
        turn: snap.turn,
        message: `scene pad has ${snap.padCount} options (want ${snap.padWant})`,
      });
    }
  }
  return out;
}

function scanXp(run: RunResult): Anomaly[] {
  if (run.turnsPlayed < 8) return [];
  if (run.endLevel > run.startLevel) return [];
  if (run.endXp > run.startXp) return [];
  return [{
    kind: 'xp-dead-zone',
    severity: 'medium',
    mode: run.mode,
    seed: run.seed,
    turn: run.snapshots.at(-1)?.turn ?? run.turnsPlayed,
    message: `no XP gained across ${run.turnsPlayed} turns (still level ${run.endLevel}, ${run.endXp} XP)`,
  }];
}

function scanGold(run: RunResult): Anomaly[] {
  const start = Math.max(0, run.startGold);
  const gained = run.endGold - start;
  if (run.endGold >= 200 && gained >= 150 && run.goldSpent === 0) {
    return [{
      kind: 'gold-inflation',
      severity: 'medium',
      mode: run.mode,
      seed: run.seed,
      turn: run.snapshots.at(-1)?.turn ?? run.turnsPlayed,
      message: `gold rose from ${start} to ${run.endGold} with no spend`,
    }];
  }
  if (start > 0 && run.endGold >= start * 8 && run.turnsPlayed <= 20) {
    return [{
      kind: 'gold-inflation',
      severity: 'high',
      mode: run.mode,
      seed: run.seed,
      turn: run.snapshots.at(-1)?.turn ?? run.turnsPlayed,
      message: `gold multiplied from ${start} to ${run.endGold} in ${run.turnsPlayed} turns`,
    }];
  }
  return [];
}

function scanQuests(run: RunResult): Anomaly[] {
  const out: Anomaly[] = [];
  if (run.questsStalled > 0) {
    out.push({
      kind: 'quest-stall',
      severity: 'medium',
      mode: run.mode,
      seed: run.seed,
      turn: run.snapshots.at(-1)?.turn ?? run.turnsPlayed,
      message: `${run.questsStalled} quest(s) stayed active for 8+ turns with no close`,
    });
  }
  // Completions without matching accepts is a loop or a ledger leak.
  if (run.questsCompleted > run.questsAccepted + 2) {
    out.push({
      kind: 'quest-loop',
      severity: 'high',
      mode: run.mode,
      seed: run.seed,
      turn: run.snapshots.at(-1)?.turn ?? run.turnsPlayed,
      message: `completed ${run.questsCompleted} quests from ${run.questsAccepted} accepts`,
    });
  }
  const activeTrail = run.snapshots.map((s) => s.questsActive);
  if (activeTrail.length >= 10) {
    const tail = activeTrail.slice(-8);
    const same = tail.every((n) => n === tail[0] && n > 0);
    const completedTail = run.snapshots.slice(-8).map((s) => s.questsCompleted);
    const noProgress = completedTail.every((n) => n === completedTail[0]);
    if (same && noProgress) {
      out.push({
        kind: 'quest-loop',
        severity: 'low',
        mode: run.mode,
        seed: run.seed,
        turn: run.snapshots.at(-1)?.turn ?? null,
        message: `${tail[0]} active quest(s) sat unchanged for the last 8 turns`,
      });
    }
  }
  return out;
}

function scanCombat(batch: BatchResult): Anomaly[] {
  const out: Anomaly[] = [];
  for (const row of batch.engine.combat) {
    if (row.fights >= 20 && row.winRate < 0.15) {
      out.push({
        kind: 'unwinnable-early-fight',
        severity: 'high',
        mode: row.mode,
        seed: batch.config.seed,
        turn: 1,
        message: `level-1 win rate ${(row.winRate * 100).toFixed(1)}% over ${row.fights} engine fights`,
      });
    }
  }
  return out;
}

export function detectAnomalies(batch: BatchResult): Anomaly[] {
  const out: Anomaly[] = [];
  for (const run of batch.runs) {
    if (run.error) {
      out.push({
        kind: 'turn-error',
        severity: 'high',
        mode: run.mode,
        seed: run.seed,
        turn: run.snapshots.at(-1)?.turn ?? null,
        message: run.error,
      });
    }
    out.push(...scanRunStats(run), ...scanPad(run), ...scanXp(run), ...scanGold(run), ...scanQuests(run));
  }
  out.push(...scanCombat(batch));

  for (const mode of batch.modes) {
    const dead = batch.runs.filter((r) => r.mode === mode.mode && r.turnsPlayed >= 8 && r.endXp <= r.startXp && r.endLevel <= r.startLevel);
    if (mode.runs >= 3 && dead.length / mode.runs >= 0.6) {
      out.push({
        kind: 'xp-dead-zone',
        severity: 'high',
        mode: mode.mode,
        seed: dead[0]?.seed ?? batch.config.seed,
        turn: batch.config.turns,
        message: `${dead.length}/${mode.runs} runs gained no XP`,
      });
    }
  }
  return out;
}

export function anomaliesForMode(anomalies: Anomaly[], mode: LabMode): Anomaly[] {
  return anomalies.filter((a) => a.mode === mode || a.mode === 'all');
}
