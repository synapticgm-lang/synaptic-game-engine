/**
 * Auto-detect soak JSONL, walk.json, diagnostic traces, and debugLogger exports.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import {
  asRecord,
  asString,
  detectMode,
  fillConsecutiveState,
  normalizeTurnRow,
} from './normalize';
import type { EngineModeId, LoadedLog, LogFormat, RuntimeEvent } from './types';

type Rec = Record<string, unknown>;

const DEBUG_NAMES = [
  'synaptic-debug-latest.json',
  'walk.json',
  'turns.jsonl',
];

export function resolveInputPath(input: string): string {
  const abs = resolve(input);
  if (!existsSync(abs)) throw new Error(`Log not found: ${input}`);
  if (statSync(abs).isFile()) return abs;
  for (const name of DEBUG_NAMES) {
    const candidate = join(abs, name);
    if (existsSync(candidate)) return candidate;
  }
  const nested = readdirSync(abs, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => join(abs, d.name, 'turns.jsonl'))
    .find((p) => existsSync(p));
  if (nested) return nested;
  throw new Error(`No turns.jsonl, walk.json, or debug export in ${input}`);
}

function parseJsonl(text: string): { rows: unknown[]; warnings: string[] } {
  const rows: unknown[] = [];
  const warnings: string[] = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      rows.push(JSON.parse(trimmed));
    } catch {
      warnings.push(`Skipped unreadable JSONL line ${i + 1}`);
    }
  });
  return { rows, warnings };
}

function looksLikeDebugEntry(row: Rec): boolean {
  return Boolean(row.timestamp && row.type && (row.message != null || row.data != null));
}

function looksLikeTurnRow(row: Rec): boolean {
  return (
    row.turn != null ||
    row.gmText != null ||
    row.gmStory != null ||
    row.playerInput != null ||
    row.playerAction != null ||
    row.offeredChoices != null ||
    row.turnLog != null
  );
}

function detectFormat(path: string, parsed: unknown, rows?: unknown[]): LogFormat {
  const name = basename(path).toLowerCase();
  const rec = asRecord(parsed);
  if (rec && (rec.logType === 'event-log' || rec.logType === 'error-log' || Array.isArray(rec.eventLog) || Array.isArray(rec.fullSessionEventLog))) {
    return 'debug-export';
  }
  if (name === 'walk.json' || (rec && (Array.isArray(rec.turns) || Array.isArray(rec.steps) || Array.isArray(rec.walk) || Array.isArray(rec.rows)))) {
    return 'walk-json';
  }
  if (Array.isArray(parsed)) {
    const first = asRecord(parsed[0]);
    if (first && looksLikeDebugEntry(first) && !looksLikeTurnRow(first)) return 'diagnostic-jsonl';
    return name.endsWith('.jsonl') ? 'soak-jsonl' : 'walk-json';
  }
  if (rows?.length) {
    const first = asRecord(rows[0]);
    if (first && looksLikeDebugEntry(first) && !looksLikeTurnRow(first)) return 'diagnostic-jsonl';
    return 'soak-jsonl';
  }
  if (name.endsWith('.jsonl')) return 'soak-jsonl';
  return 'unknown';
}

function walkRows(parsed: unknown): unknown[] {
  if (Array.isArray(parsed)) return parsed;
  const rec = asRecord(parsed);
  if (!rec) return [];
  for (const key of ['turns', 'steps', 'walk', 'rows', 'log']) {
    if (Array.isArray(rec[key])) return rec[key] as unknown[];
  }
  return [];
}

function eventFromUnknown(raw: unknown, index: number): RuntimeEvent | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  const data = asRecord(rec.data) ?? {};
  const status = Number(data.status ?? data.statusCode ?? rec.status ?? rec.httpStatus);
  return {
    turn: Number(data.currentTurn ?? data.turn ?? rec.turn) || undefined,
    type: asString(rec.type || rec.event || rec.kind || `event-${index}`),
    message: asString(rec.message ?? rec.error ?? rec.detail),
    status: Number.isFinite(status) ? status : undefined,
    raw: rec,
  };
}

function turnsFromDebugExport(pkg: Rec, warnings: string[]): { turns: ReturnType<typeof fillConsecutiveState>; events: RuntimeEvent[]; mode: EngineModeId } {
  const eventsRaw = (Array.isArray(pkg.eventLog) ? pkg.eventLog : Array.isArray(pkg.fullSessionEventLog) ? pkg.fullSessionEventLog : []) as unknown[];
  const events = eventsRaw.map(eventFromUnknown).filter((e): e is RuntimeEvent => Boolean(e));
  const recent = Array.isArray(pkg.recentTurns) ? pkg.recentTurns : [];
  const character = asRecord(pkg.character);
  const mode = detectMode({ engineMode: pkg.engineMode, character, settings: pkg.settings }, '');
  const byTurn = new Map<number, Rec>();

  for (const entry of recent) {
    const rec = asRecord(entry);
    if (!rec) continue;
    const turn = Number(rec.turn);
    if (!Number.isFinite(turn)) continue;
    const slot = byTurn.get(turn) ?? { turn };
    if (rec.role === 'player') slot.playerInput = rec.content;
    if (rec.role === 'gm') {
      slot.gmText = rec.content;
      if (Array.isArray(rec.offeredChoices)) slot.offeredChoices = rec.offeredChoices;
      if (Array.isArray(rec.systemLog)) slot.systemLog = rec.systemLog;
    }
    byTurn.set(turn, slot);
  }

  for (const ev of events) {
    if (ev.type.toUpperCase() !== 'TURN_LOG' && ev.type.toUpperCase() !== 'TURN_START') continue;
    const data = asRecord(ev.raw.data) ?? {};
    const turnLog = asRecord(data.turnLog) ?? (data.v === 1 ? data : null);
    const turnNo = Number(turnLog?.turn ?? data.currentTurn ?? data.turn);
    if (!Number.isFinite(turnNo)) continue;
    const slot = byTurn.get(turnNo) ?? { turn: turnNo };
    if (turnLog) slot.turnLog = turnLog;
    if (data.input && !slot.playerInput) slot.playerInput = data.input;
    byTurn.set(turnNo, slot);
  }

  if (!byTurn.size && recent.length === 0) {
    warnings.push('Debug export had no recentTurns; scanned runtime events only.');
  }

  const ordered = [...byTurn.values()].sort((a, b) => Number(a.turn) - Number(b.turn));
  const turns = fillConsecutiveState(
    ordered
      .map((row, i) => normalizeTurnRow({ ...row, character, gold: pkg.gold ?? character?.gold, engineMode: mode }, i, mode))
      .filter((t): t is NonNullable<typeof t> => Boolean(t)),
  );
  return { turns, events, mode };
}

function turnsFromRows(rows: unknown[], fallbackMode: EngineModeId): ReturnType<typeof fillConsecutiveState> {
  const turns = [];
  let prev: ReturnType<typeof normalizeTurnRow> = null;
  rows.forEach((row, i) => {
    const rec = asRecord(row);
    if (rec && looksLikeDebugEntry(rec) && !looksLikeTurnRow(rec)) return;
    const next = normalizeTurnRow(row, i, fallbackMode, prev ?? undefined);
    if (!next) return;
    turns.push(next);
    prev = next;
  });
  return fillConsecutiveState(turns);
}

export function loadLog(inputPath: string): LoadedLog {
  const source = resolveInputPath(inputPath);
  const text = readFileSync(source, 'utf8');
  const warnings: string[] = [];
  const isJsonl = source.toLowerCase().endsWith('.jsonl') || (!text.trim().startsWith('{') && !text.trim().startsWith('[') && text.includes('\n{'));

  if (isJsonl) {
    const { rows, warnings: parseWarnings } = parseJsonl(text);
    warnings.push(...parseWarnings);
    const format = detectFormat(source, null, rows);
    if (format === 'diagnostic-jsonl') {
      const events = rows.map(eventFromUnknown).filter((e): e is RuntimeEvent => Boolean(e));
      const turnish = rows.filter((r) => {
        const rec = asRecord(r);
        return rec && looksLikeTurnRow(rec);
      });
      const turns = turnsFromRows(turnish.length ? turnish : rows, '');
      return { format, source, mode: turns[0]?.mode ?? '', turns, events, warnings };
    }
    const turns = turnsFromRows(rows, '');
    return { format: 'soak-jsonl', source, mode: turns.find((t) => t.mode)?.mode ?? '', turns, events: [], warnings };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    throw new Error(`Could not parse JSON log ${source}: ${err instanceof Error ? err.message : String(err)}`);
  }

  const format = detectFormat(source, parsed);
  if (format === 'debug-export') {
    const pkg = asRecord(parsed) ?? {};
    const built = turnsFromDebugExport(pkg, warnings);
    return { format, source, mode: built.mode || built.turns[0]?.mode || '', turns: built.turns, events: built.events, warnings };
  }

  const rows = walkRows(parsed);
  const rec = asRecord(parsed);
  const mode = rec ? detectMode(rec, '') : '';
  const turns = turnsFromRows(rows, mode);
  return {
    format: format === 'unknown' ? 'walk-json' : format,
    source,
    mode: mode || turns.find((t) => t.mode)?.mode || '',
    turns,
    events: [],
    warnings,
  };
}
