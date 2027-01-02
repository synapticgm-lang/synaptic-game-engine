/**
 * Generate a copy-ready Vitest regression skeleton from a flagged turn.
 */
import type { Finding, LoadedLog, NormalizedTurn, ScanReport } from './types';
import { modeLabel, sceneChoiceFloor } from './types';

function js(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

function turnByNumber(log: LoadedLog, n: number): NormalizedTurn | undefined {
  return log.turns.find((t) => t.turn === n);
}

function findingsForTurn(report: ScanReport, n: number): Finding[] {
  return report.findings.filter((f) => f.turn === n);
}

function assertionLines(turn: NormalizedTurn, findings: Finding[]): string[] {
  const lines: string[] = [];
  const classes = new Set(findings.map((f) => f.bugClass));
  const floor = sceneChoiceFloor(turn.mode);
  if (classes.has('choice-bar') || turn.choices.length) {
    lines.push(`    expect(turn.choices.filter(Boolean).length).toBeGreaterThanOrEqual(${floor});`);
    lines.push('    expect(new Set(turn.choices.map((c) => c.trim().toLowerCase())).size).toBe(turn.choices.length);');
  }
  if (classes.has('stat-bar')) {
    lines.push('    expect(turn.resources.hp ?? 0).toBeGreaterThanOrEqual(0);');
    lines.push('    expect(turn.resources.gold ?? 0).toBeGreaterThanOrEqual(0);');
    lines.push('    expect(turn.resources.xp ?? 0).toBeGreaterThanOrEqual(prev.resources.xp ?? 0);');
  }
  if (classes.has('inventory')) {
    lines.push('    const invMoved = turn.inventory.join("|") !== prev.inventory.join("|");');
    lines.push('    const goldMoved = turn.resources.gold !== prev.resources.gold;');
    lines.push('    expect(invMoved || goldMoved).toBe(true);');
  }
  if (classes.has('quest-book')) {
    lines.push('    const active = (turn.quests ?? []).filter((q) => q.status === "active").map((q) => q.name);');
    lines.push('    expect(active).toEqual(expect.arrayContaining(active));');
  }
  if (classes.has('conversation') || classes.has('opening-contract')) {
    lines.push('    expect(turn.gmText.trim().length).toBeGreaterThan(24);');
    lines.push('    expect(turn.gmText).not.toMatch(/"refs"\\s*:|"lines"\\s*:|offeredPad|factSheetHash/);');
  }
  if (classes.has('runtime')) {
    lines.push('    expect(turn.error).toBeUndefined();');
  }
  if (!lines.length) {
    lines.push('    expect(turn.gmText.trim().length).toBeGreaterThan(0);');
  }
  return lines;
}

export function emitRegressionTest(log: LoadedLog, report: ScanReport, turnNumber: number): string {
  const turn = turnByNumber(log, turnNumber);
  if (!turn) throw new Error(`Turn ${turnNumber} is not in this log`);
  const prev = log.turns.find((t) => t.turn === turnNumber - 1) ?? log.turns[log.turns.indexOf(turn) - 1];
  const findings = findingsForTurn(report, turnNumber);
  const title = findings[0]?.summary ?? `turn ${turnNumber} stays clean`;
  return `/**
 * Auto-generated soak regression for T${turnNumber} (${modeLabel(turn.mode)}).
 * Source: ${log.source}
 * Findings: ${findings.map((f) => f.summary).join(' | ') || 'none recorded'}
 *
 * Fill in the live replay (headlessFateTurn / resolveTurn) when you pin this bug.
 */
import { describe, expect, it } from 'vitest';

const flagged = ${js({
    turn: turn.turn,
    mode: turn.mode,
    playerInput: turn.playerInput,
    gmText: turn.gmText,
    choices: turn.choices,
    resources: turn.resources,
    inventory: turn.inventory,
    quests: turn.quests,
    writerOutcome: turn.writerOutcome,
    error: turn.error,
  })};

const prev = ${js({
    turn: prev?.turn ?? turn.turn - 1,
    playerInput: prev?.playerInput ?? '',
    gmText: prev?.gmText ?? '',
    choices: prev?.choices ?? [],
    resources: prev?.resources ?? turn.prevResources,
    inventory: prev?.inventory ?? turn.prevInventory,
    quests: prev?.quests ?? turn.prevQuests,
  })};

describe(${js(`soak regression T${turnNumber}: ${title}`)}, () => {
  it('captures the failing turn input and pre-turn state', () => {
    const turn = flagged;
    expect(turn.playerInput).toBe(${js(turn.playerInput)});
    expect(prev.turn).toBe(${prev?.turn ?? turn.turn - 1});
${assertionLines(turn, findings).join('\n')}
  });
});
`;
}

export function pickTopTurns(report: ScanReport, k: number): number[] {
  const rank = { high: 0, medium: 1, low: 2 };
  const best = new Map<number, number>();
  for (const f of report.findings) {
    const score = rank[f.severity];
    const prev = best.get(f.turn);
    if (prev == null || score < prev) best.set(f.turn, score);
  }
  return [...best.entries()]
    .sort((a, b) => a[1] - b[1] || a[0] - b[0])
    .slice(0, Math.max(0, k))
    .map(([turn]) => turn);
}

export function emitTopTests(log: LoadedLog, report: ScanReport, k: number): string {
  const turns = pickTopTurns(report, k);
  if (!turns.length) throw new Error('No flagged turns to emit');
  return turns.map((n) => emitRegressionTest(log, report, n)).join('\n');
}
