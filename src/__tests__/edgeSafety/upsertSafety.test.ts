/**
 * game_sessions upsert uniqueness and training-capture defaults.
 * Read-only against source, migrations, and the existing admission gate.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PLAYER_CAPTURE_ENABLED } from '../../game/playerTurnAdmission';
import { trainingImportDecision, type TrainingImportRow } from '../../game/trainingImport';
import { ROOT, readUtf8 } from './scanEdge';

const CLOUD_SYNC = path.join(ROOT, 'src', 'game', 'cloudSync.ts');
const SAVE_ID_MIGRATION = path.join(ROOT, 'supabase', 'migrations', '024_game_sessions_save_id_unique.sql');
const CAPTURE_EDGE = path.join(ROOT, 'supabase', 'functions', '_shared', 'trainingCapture.ts');
const CAPTURE_MIGRATION = path.join(ROOT, 'supabase', 'migrations', '025_gm_turn_captures.sql');
const GM_TURN = path.join(ROOT, 'supabase', 'functions', 'gm-turn', 'index.ts');

function ready(over: Partial<TrainingImportRow> = {}): TrainingImportRow {
  return {
    example_source: 'test',
    teacherModel: 'deepseek/deepseek-v4.1-flash',
    storedTrainingOk: true,
    buildStamp: '2026-11-03e',
    mode: 'litrpg',
    hasFacts: true,
    factcheckRow: true,
    factFlags: 0,
    turnP0: 0,
    prose: 'The hall is quiet.',
    callLinkMissing: false,
    callMessagesMissing: false,
    callId: 'call-1',
    ...over,
  };
}

describe('game_sessions upsert uniqueness', () => {
  it('every game_sessions upsert uses onConflict save_id', () => {
    const src = readUtf8(CLOUD_SYNC);
    const upserts = [...src.matchAll(/from\(\s*['"]game_sessions['"]\s*\)\s*\.upsert\(([\s\S]*?)\)/g)];
    expect(upserts.length).toBeGreaterThan(0);
    for (const m of upserts) {
      expect(m[1]).toMatch(/onConflict:\s*['"]save_id['"]/);
    }
    expect(src).not.toMatch(/from\(\s*['"]game_sessions['"]\s*\)\s*\.insert\(/);
  });

  it('the unique index on game_sessions.save_id is in the repo migration', () => {
    const sql = readUtf8(SAVE_ID_MIGRATION);
    expect(sql).toMatch(/unique index[\s\S]*game_sessions_save_id_key[\s\S]*game_sessions\s*\(\s*save_id\s*\)/i);
  });
});

describe('training capture defaults and PYOA exclusion', () => {
  it('client player capture stays off', () => {
    expect(PLAYER_CAPTURE_ENABLED).toBe(false);
  });

  it('edge capture defaults to founders-only, never anonymous, and player opt-in needs the players switch', () => {
    const src = readUtf8(CAPTURE_EDGE);
    expect(src).toMatch(/Deno\.env\.get\('PLAYER_CAPTURE_ENABLED'\)/);
    expect(src).toMatch(/return 'founders'/);
    expect(src).toMatch(/if \(mode === 'off' \|\| !userId\) return null/);
    expect(src).toMatch(/if \(mode === 'players' && \(await playerOptedIn\(userId\)\)\) return 'opt_in'/);
    expect(src).toMatch(/training_capture_opt_in === true/);
  });

  it('profiles.training_capture_opt_in defaults to false', () => {
    const sql = readUtf8(CAPTURE_MIGRATION);
    expect(sql).toMatch(/training_capture_opt_in boolean not null default false/);
  });

  it('training admission rejects PYOA rows', () => {
    const decision = trainingImportDecision(ready({ mode: 'pyoa' }), new Set(['deepseek/deepseek-v4.1-flash']));
    expect(decision.status).toBe('rejected');
    expect(decision.reasons).toContain('PYOA is not a training mode');
  });

  it('gm-turn still records engineMode on the capture bag so admission can see PYOA', () => {
    const src = readUtf8(GM_TURN);
    expect(src).toMatch(/scheduleCapture/);
    expect(src).toMatch(/buildCaptureRow/);
    const rowSrc = fs.readFileSync(path.join(ROOT, 'src', 'game', 'trainingCaptureRow.ts'), 'utf8');
    expect(rowSrc).toMatch(/engine_mode:/);
  });
});
