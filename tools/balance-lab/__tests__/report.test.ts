import { describe, expect, it } from 'vitest';
import { detectAnomalies } from '../anomalies';
import { renderHtmlReport, renderMarkdownSummary } from '../report';
import type { BatchResult } from '../types';

const sample: BatchResult = {
  config: { runs: 1, turns: 2, engineSims: 2, seed: 5, modes: ['dnd'], outDir: '/tmp' },
  startedAt: '2026-12-23T12:00:00.000Z',
  finishedAt: '2026-12-23T12:01:00.000Z',
  runs: [],
  modes: [{
    mode: 'dnd',
    runs: 1,
    deaths: 0,
    deathRate: 0,
    meanEndHp: 9,
    meanEndXp: 0,
    meanEndGold: 42,
    meanLevelUps: 0,
    meanPadViolations: 0,
    questAcceptRate: 1,
    questCompleteRate: 0,
    questStallRate: 0,
    curves: [
      { turn: 0, meanHp: 9, meanMp: 0, meanXp: 0, meanGold: 42, survival: 1 },
      { turn: 1, meanHp: 9, meanMp: 0, meanXp: 0, meanGold: 42, survival: 1 },
    ],
    rarity: { Common: 2 },
  }],
  engine: {
    combat: [{
      mode: 'dnd',
      fights: 2,
      wins: 1,
      winRate: 0.5,
      meanRounds: 3,
      meanDamageTaken: 4,
      meanGold: 0,
      meanXp: 25,
      rarity: { Common: 1 },
    }],
    economy: [{
      mode: 'dnd',
      trials: 2,
      meanStartGold: 42,
      meanEndGold: 40,
      buys: 1,
      sells: 1,
      failedBuys: 1,
    }],
    xpCurve: [{ mode: 'dnd', awards: 2, meanLevel: 1, meanXp: 10 }],
  },
};

describe('balance-lab reports', () => {
  it('writes a self-contained HTML dashboard and a UK English markdown summary', () => {
    const anomalies = detectAnomalies(sample);
    const html = renderHtmlReport(sample, anomalies);
    const md = renderMarkdownSummary(sample, anomalies);
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('<svg');
    expect(html).toContain('Tabletop RPG (SRD 5.2)');
    expect(html).not.toMatch(/https?:\/\//);
    expect(html).toContain('SRD 5.2');
    expect(md).toContain('SynapticGM balance summary');
    expect(md).toContain('Tabletop RPG (SRD 5.2)');
    expect(md).toContain('No OpenRouter calls were made');
    expect(md).toContain('SRD 5.2');
  });
});
