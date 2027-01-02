/**
 * Offline soak / debug-log bug scanner. Synthetic logs only — no network, no OpenRouter.
 */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

async function loadScanner() {
  return import(/* @vite-ignore */ pathToFileURL(resolve('scripts/soak-bug-scanner/scan.ts')).href) as Promise<{
    scanLogFile: (path: string) => { log: { format: string; turns: unknown[] }; report: ScanReport };
    scanLoadedLog: (log: unknown) => ScanReport;
    loadLog: (path: string) => { format: string; turns: Array<{ turn: number; gmText: string; choices: string[] }>; events: unknown[] };
    detectChoiceBar: (turns: unknown[]) => Finding[];
    detectStatBar: (turns: unknown[]) => Finding[];
    detectInventory: (turns: unknown[]) => Finding[];
    detectQuests: (turns: unknown[]) => Finding[];
    detectConversation: (turns: unknown[]) => Finding[];
    detectRuntime: (log: unknown) => Finding[];
    detectOpening: (turns: unknown[]) => Finding[];
    emitRegressionTest: (log: unknown, report: ScanReport, turn: number) => string;
    emitTopTests: (log: unknown, report: ScanReport, k: number) => string;
    formatPlainReport: (report: ScanReport) => string;
    formatMarkdownReport: (report: ScanReport) => string;
  }>;
}

interface Finding {
  turn: number;
  bugClass: string;
  severity: string;
  summary: string;
}

interface ScanReport {
  format: string;
  findings: Finding[];
  turnCount: number;
}

function tmpDir(): string {
  return mkdtempSync(join(tmpdir(), 'soak-scan-'));
}

function writeJsonl(dir: string, rows: unknown[], name = 'turns.jsonl'): string {
  const path = join(dir, name);
  writeFileSync(path, rows.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');
  return path;
}

function cleanLitrpgTurn(turn: number, extra: Record<string, unknown> = {}) {
  return {
    turn,
    engineMode: 'litrpg',
    playerInput: turn === 1 ? 'Look around' : 'Ask what they want',
    gmText: `The hall stays quiet on turn ${turn}. Dust hangs in the blue panel light and the handler waits.`,
    offeredChoices: ['Look around', 'Ask what they want', 'Inspect the panel', 'Wait'],
    hp: 20,
    maxHp: 20,
    mp: 10,
    maxMp: 10,
    sp: 10,
    gold: 12,
    characterXp: 10 * turn,
    inventory: [{ name: 'Worn coat', quantity: 1 }],
    quests: [{ name: 'Find the handler', status: 'active' }],
    writerOutcome: 'accepted',
    writerCalls: 1,
    transportRetries: 0,
    ...extra,
  };
}

describe('soak bug scanner', () => {
  it('loads soak JSONL, walk.json, diagnostic JSONL, and debugLogger exports', async () => {
    const { loadLog } = await loadScanner();
    const dir = tmpDir();

    const soak = writeJsonl(dir, [cleanLitrpgTurn(1), cleanLitrpgTurn(2)]);
    expect(loadLog(soak).format).toBe('soak-jsonl');
    expect(loadLog(soak).turns).toHaveLength(2);

    const walkPath = join(dir, 'walk.json');
    writeFileSync(walkPath, JSON.stringify({
      engineMode: 'rpg',
      turns: [
        { turn: 1, gmText: 'The salt road runs east under a hard noon sun.', offeredChoices: ['Look around', 'Ask the drover', 'Check the wagon', 'Wait'], playerInput: 'Look around' },
        { turn: 2, gmText: 'The drover nods at the sealed crate and waits for your price.', offeredChoices: ['Look around', 'Ask the drover', 'Check the wagon', 'Wait'], playerInput: 'Ask the drover' },
      ],
    }), 'utf8');
    expect(loadLog(walkPath).format).toBe('walk-json');
    expect(loadLog(walkPath).turns[0]?.choices).toHaveLength(4);

    const diag = writeJsonl(dir, [
      { timestamp: '2026-12-26T00:00:00.000Z', type: 'TURN_START', message: 'sendAction invoked', data: { currentTurn: 3, input: 'Wait' } },
      { timestamp: '2026-12-26T00:00:01.000Z', type: 'ERROR', message: 'gm-turn timed out', data: { status: 504, currentTurn: 3 } },
    ], 'trace.jsonl');
    const diagLog = loadLog(diag);
    expect(diagLog.format).toBe('diagnostic-jsonl');
    expect(diagLog.events.length).toBeGreaterThan(0);

    const debugPath = join(dir, 'synaptic-debug-latest.json');
    writeFileSync(debugPath, JSON.stringify({
      logType: 'event-log',
      sessionId: 'sess-1',
      character: { name: 'Jax', hp: 18, maxHp: 20, mp: 8, sp: 9, xp: 40, level: 1 },
      recentTurns: [
        { turn: 4, role: 'player', content: 'Look around' },
        { turn: 4, role: 'gm', content: 'The ruined bathhouse drips. A blue panel hangs in the draft.', offeredChoices: ['Look around', 'Ask what they want', 'Inspect the panel', 'Wait'] },
        { turn: 5, role: 'player', content: 'Wait' },
        { turn: 5, role: 'gm', content: 'You wait. Water ticks from the cracked dome onto the tiles.', offeredChoices: ['Look around', 'Ask what they want', 'Inspect the panel', 'Wait'] },
      ],
      eventLog: [
        { timestamp: '2026-12-26T00:00:00.000Z', type: 'TURN_START', message: 'sendAction invoked', data: { currentTurn: 4, input: 'Look around' } },
      ],
    }), 'utf8');
    const debugLog = loadLog(debugPath);
    expect(debugLog.format).toBe('debug-export');
    expect(debugLog.turns.map((t) => t.turn)).toEqual([4, 5]);
    expect(debugLog.turns[0]?.gmText).toContain('bathhouse');
  });

  it('passes a clean LitRPG soak and flags choice-bar contract misses', async () => {
    const { scanLogFile, detectChoiceBar, loadLog } = await loadScanner();
    const dir = tmpDir();
    const clean = writeJsonl(dir, [cleanLitrpgTurn(3), cleanLitrpgTurn(4), cleanLitrpgTurn(5)]);
    const cleanScan = scanLogFile(clean);
    expect(cleanScan.report.findings.filter((f) => f.bugClass === 'choice-bar')).toEqual([]);

    const buggy = writeJsonl(dir, [
      cleanLitrpgTurn(3),
      cleanLitrpgTurn(4, { offeredChoices: ['Look around', 'Look around', ''] }),
    ], 'buggy-choices.jsonl');
    const hits = detectChoiceBar(loadLog(buggy).turns);
    expect(hits.some((f) => /below the 4-choice/.test(f.summary))).toBe(true);
    expect(hits.some((f) => /Duplicate/.test(f.summary))).toBe(true);
    expect(hits.some((f) => /Empty choice/.test(f.summary))).toBe(true);

    const tabletop = writeJsonl(dir, [{
      turn: 6,
      engineMode: 'dnd',
      playerInput: 'Look around',
      gmText: 'The keep gate stands shut. Rain ticks on the iron bands.',
      offeredChoices: ['Look around', 'Ask the guard'],
    }], 'tabletop.jsonl');
    expect(detectChoiceBar(loadLog(tabletop).turns).some((f) => /below the 3-choice/.test(f.summary))).toBe(true);
  });

  it('flags unexplained resource drift, negatives, and reverted stat spends', async () => {
    const { detectStatBar, loadLog } = await loadScanner();
    const dir = tmpDir();
    const path = writeJsonl(dir, [
      cleanLitrpgTurn(3, { hp: 20, gold: 12, characterXp: 40, character: { attributes: { STR: 12 }, statAllocations: [{ level: 2, bonus: { STR: 1 } }] } }),
      cleanLitrpgTurn(4, {
        hp: -2,
        gold: 80,
        characterXp: 20,
        gmText: 'The corridor is still. Nothing in the room moves.',
        character: { attributes: { STR: 10 }, statAllocations: [] },
      }),
    ]);
    const hits = detectStatBar(loadLog(path).turns);
    expect(hits.some((f) => /Negative resource/.test(f.summary))).toBe(true);
    expect(hits.some((f) => /Gold changed/.test(f.summary))).toBe(true);
    expect(hits.some((f) => /XP dropped/.test(f.summary))).toBe(true);
    expect(hits.some((f) => /Stat STR reverted/.test(f.summary))).toBe(true);
    expect(hits.some((f) => /stat-point spends reverted/.test(f.summary))).toBe(true);
  });

  it('flags inventory and commerce mismatches', async () => {
    const { detectInventory, loadLog } = await loadScanner();
    const dir = tmpDir();
    const path = writeJsonl(dir, [
      cleanLitrpgTurn(3, { gold: 20, inventory: [{ name: 'Worn coat', quantity: 1 }] }),
      cleanLitrpgTurn(4, {
        gold: 20,
        inventory: [{ name: 'Worn coat', quantity: 1 }],
        playerInput: 'Buy the tonic',
        gmText: 'You bought a health tonic from the stall and tucked it into your coat.',
      }),
    ]);
    const hits = detectInventory(loadLog(path).turns);
    expect(hits.some((f) => /inventory and gold stayed the same/.test(f.summary))).toBe(true);
  });

  it('flags quest-book desync', async () => {
    const { detectQuests, loadLog } = await loadScanner();
    const dir = tmpDir();
    const path = writeJsonl(dir, [
      cleanLitrpgTurn(3, { quests: [{ name: 'Find the handler', status: 'active' }] }),
      cleanLitrpgTurn(4, {
        quests: [],
        gmText: 'The hall stays quiet. The handler is gone and the panel is dark.',
      }),
      cleanLitrpgTurn(5, {
        quests: [{ name: 'Find the handler', status: 'active' }],
        gmText: 'Quest complete. You have completed Find the handler and the panel chimes.',
      }),
    ]);
    const hits = detectQuests(loadLog(path).turns);
    expect(hits.some((f) => /disappeared without completion/.test(f.summary))).toBe(true);
    expect(hits.some((f) => /still lists it as active/.test(f.summary))).toBe(true);
  });

  it('flags conversation anomalies, leaks, repeats, and fallback spikes', async () => {
    const { detectConversation, loadLog } = await loadScanner();
    const dir = tmpDir();
    const line = 'The handler says, "Bring the sealed writ to the west wall before dusk."';
    const path = writeJsonl(dir, [
      cleanLitrpgTurn(3, { gmText: line, writerOutcome: 'fallback', tokenPath: 'last-resort' }),
      cleanLitrpgTurn(4, { gmText: line, writerOutcome: 'fallback', writerCalls: 3, transportRetries: 2 }),
      cleanLitrpgTurn(5, { gmText: '', writerOutcome: 'fallback' }),
      cleanLitrpgTurn(6, { gmText: '{"refs":[],"lines":["leak"]}', writerOutcome: 'accepted' }),
    ]);
    const hits = detectConversation(loadLog(path).turns);
    expect(hits.some((f) => /repeated the previous turn/.test(f.summary))).toBe(true);
    expect(hits.some((f) => /NPC spoken line repeated/.test(f.summary))).toBe(true);
    expect(hits.some((f) => /Empty GM page/.test(f.summary))).toBe(true);
    expect(hits.some((f) => /internal field leaked/.test(f.summary))).toBe(true);
    expect(hits.some((f) => /retry hotspot/.test(f.summary))).toBe(true);
    expect(hits.some((f) => /fallback spike/.test(f.summary))).toBe(true);
  });

  it('flags runtime errors on soak rows and debug exports', async () => {
    const { scanLogFile } = await loadScanner();
    const dir = tmpDir();
    const soak = writeJsonl(dir, [
      cleanLitrpgTurn(3, { error: 'Failed to fetch', failKind: 'timeout', httpStatus: 504 }),
    ]);
    expect(scanLogFile(soak).report.findings.some((f) => f.bugClass === 'runtime')).toBe(true);

    const debugPath = join(dir, 'error-debug.json');
    writeFileSync(debugPath, JSON.stringify({
      logType: 'error-log',
      fullSessionEventLog: [
        { timestamp: '2026-12-26T00:00:00.000Z', type: 'ERROR', message: 'gm-turn returned 503', data: { status: 503, currentTurn: 2 } },
        { timestamp: '2026-12-26T00:00:01.000Z', type: 'WARN', message: 'writer abort after timeout', data: { currentTurn: 2 } },
      ],
      errors: [],
      warns: [],
    }), 'utf8');
    const debugScan = scanLogFile(debugPath);
    expect(debugScan.report.format).toBe('debug-export');
    expect(debugScan.report.findings.some((f) => /Non-200|Timeout|Abort|503/.test(f.summary))).toBe(true);
  });

  it('flags opening-contract name-ask reprints (Class B)', async () => {
    const { detectOpening, loadLog } = await loadScanner();
    const dir = tmpDir();
    const path = writeJsonl(dir, [
      cleanLitrpgTurn(1, {
        playerInput: 'My name is Jax',
        gmText: 'The panel takes the name Jax. The handler still waits by the west wall.',
        offeredChoices: ['Give it', 'Refuse', 'Ask what they want'],
      }),
      cleanLitrpgTurn(2, {
        playerInput: 'Look around',
        gmText: 'The panel waits on a name. What name do you give it?',
        offeredChoices: ['Look around', 'Ask what they want', 'Inspect the panel', 'Wait'],
      }),
    ]);
    const hits = detectOpening(loadLog(path).turns);
    expect(hits.some((f) => /name-ask reprinted/.test(f.summary))).toBe(true);
  });

  it('writes JSON/Markdown reports and a Vitest regression skeleton', async () => {
    const { scanLogFile, emitRegressionTest, emitTopTests, formatPlainReport, formatMarkdownReport } = await loadScanner();
    const dir = tmpDir();
    const path = writeJsonl(dir, [
      cleanLitrpgTurn(3),
      cleanLitrpgTurn(4, { offeredChoices: ['Look around'], gmText: 'Short.' }),
    ]);
    const { log, report } = scanLogFile(path);
    expect(report.findings.length).toBeGreaterThan(0);
    const plain = formatPlainReport(report);
    expect(plain).toContain('Choice-bar integrity');
    expect(plain).toContain('T4');
    expect(formatMarkdownReport(report)).toContain('# Soak bug scan');

    const skeleton = emitRegressionTest(log, report, 4);
    expect(skeleton).toContain('soak regression T4');
    expect(skeleton).toContain('Look around');
    expect(skeleton).toContain('from \'vitest\'');
    expect(skeleton).toContain('toBeGreaterThanOrEqual(4)');

    const top = emitTopTests(log, report, 1);
    expect(top).toContain('describe(');

    const out = join(dir, 'generated.test.ts');
    writeFileSync(out, skeleton, 'utf8');
    expect(readFileSync(out, 'utf8')).toContain('playerInput');
  });

  it('handles missing optional fields without throwing', async () => {
    const { scanLogFile } = await loadScanner();
    const dir = tmpDir();
    const path = writeJsonl(dir, [
      { turn: 1, gmStory: 'A short AI-player page with enough words to count as a real beat.', playerAction: 'Look around', chipsSeen: ['Look around', 'Wait', 'Ask', 'Inspect'] },
      { turn: 2 },
    ]);
    const { report } = scanLogFile(path);
    expect(report.turnCount).toBe(2);
    expect(report.findings.some((f) => f.summary === 'Empty GM page')).toBe(true);
  });
});
