#!/usr/bin/env node
/**
 * npm run test:gate — green floor for this repo.
 *
 * Runs full `vitest run` plus `npm run typecheck`, compared with
 * docs/cursor-tasks/baseline/known-failing.json (the list only shrinks).
 *
 * Gate fails (exit 1) when:
 *   - a test fails that is not on the list (and not a listed flake that alone-passes);
 *   - the typecheck `error TS` count is above 660;
 *   - a listed hard fail (L/R/P/B) now passes — report drop candidates.
 *
 * Flakes (class F): if they fail in the full suite, re-run that test once alone.
 * Alone-pass does not fail the gate.
 *
 * Prove the red path without product edits:
 *   SGM_GATE_FAKE_FAIL=1   injects a synthetic unexpected failure
 *   --list <path>          or SGM_GATE_LIST=<path>  use a scratch known-failing copy
 *
 * Usage: node scripts/test-gate.mjs [--list path] [--skip-vitest] [--skip-typecheck]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  countTsErrors,
  evaluateGate,
  findListed,
  loadKnownFailing,
  normalizeTestId,
  TS_ERROR_CEILING,
} from './test-gate-lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_LIST = join(ROOT, 'docs/cursor-tasks/baseline/known-failing.json');

function parseArgs(argv) {
  const a = { list: '', skipVitest: false, skipTypecheck: false, failedFrom: '' };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--list') a.list = argv[++i];
    else if (argv[i] === '--skip-vitest') a.skipVitest = true;
    else if (argv[i] === '--skip-typecheck') a.skipTypecheck = true;
    else if (argv[i] === '--failed-from') a.failedFrom = argv[++i]; // fixture JSON for unit/smoke
  }
  return a;
}

function listPath(args) {
  return resolve(args.list || process.env.SGM_GATE_LIST || DEFAULT_LIST);
}

function runVitestJson() {
  const dir = mkdtempSync(join(tmpdir(), 'sgm-gate-'));
  const outFile = join(dir, 'vitest.json');
  const r = spawnSync(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['vitest', 'run', '--reporter=json', `--outputFile=${outFile}`],
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, shell: process.platform === 'win32' },
  );
  let report = null;
  if (existsSync(outFile)) {
    try {
      report = JSON.parse(readFileSync(outFile, 'utf8'));
    } catch {
      report = null;
    }
  }
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
  return { report, status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

function collectFailedIds(report) {
  const failed = [];
  if (!report) return failed;
  const walk = (suite, parents = []) => {
    const name = suite.name ? [...parents, suite.name] : parents;
    for (const t of suite.assertionResults || suite.tests || []) {
      const status = t.status || t.result?.state;
      if (status === 'failed' || status === 'fail') {
        const title = t.fullName || t.title || t.name;
        if (title) failed.push(normalizeTestId(title.includes('>') ? title : [...name, title].filter(Boolean).join(' > ')));
        else if (t.fullName) failed.push(normalizeTestId(t.fullName));
      }
    }
    for (const child of suite.suites || []) walk(child, name);
  };
  // Vitest JSON: { testResults: [ { name: file, assertionResults: [...] } ] } (jest-like)
  if (Array.isArray(report.testResults)) {
    for (const file of report.testResults) {
      const fileName = (file.name || file.file || '').replace(/\\/g, '/');
      let idRel = fileName;
      const idx = idRel.lastIndexOf('src/');
      if (idx >= 0) idRel = idRel.slice(idx);
      idRel = idRel.replace(/^\//, '');
      let assertionFails = 0;
      for (const t of file.assertionResults || []) {
        if (t.status === 'failed') {
          assertionFails += 1;
          const id = [idRel, ...(t.ancestorTitles || []), t.title].filter(Boolean).join(' > ');
          failed.push(normalizeTestId(id));
        }
      }
      // Suite load / 0-test file failure (e.g. playtestOpen6RootCause) — list may store the file path only
      if (assertionFails === 0 && (file.status === 'failed' || file.message)) {
        failed.push(normalizeTestId(idRel));
      }
    }
    return failed;
  }
  // Alternate shape
  if (report.success === false && Array.isArray(report.errors)) {
    /* fall through */
  }
  walk(report);
  return failed;
}

/** Parse classic vitest stdout FAIL lines as fallback. */
function parseFailLines(text) {
  const failed = [];
  const re = /^ FAIL {2}(.+)$/gm;
  let m;
  const lines = String(text).split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.startsWith(' FAIL ')) continue;
    let body = line.slice(6).trim();
    // Continuation lines until blank or ❯ / Assertion
    while (i + 1 < lines.length && lines[i + 1] && !/^( FAIL |✓|×|⎯|❯|AssertionError|Error|Expected|Test Files|Tests )/.test(lines[i + 1]) && !lines[i + 1].startsWith('    ')) {
      // only join soft-wrapped title lines that don't look like stack
      if (/^[a-z]/.test(lines[i + 1].trim()) || lines[i + 1].startsWith('and ')) {
        i += 1;
        body += ' ' + lines[i].trim();
      } else break;
    }
    failed.push(normalizeTestId(body.replace(/\s+/g, ' ')));
  }
  // Also handle " FAIL  file > suite > title" single line
  while ((m = re.exec(text))) {
    const id = normalizeTestId(m[1]);
    if (!failed.some((f) => f === id)) failed.push(id);
  }
  return [...new Set(failed)];
}

function fileAndTestFromId(id) {
  const parts = normalizeTestId(id).split(' > ');
  const file = parts[0];
  const testTitle = parts[parts.length - 1] || '';
  return { file, testTitle };
}

/**
 * Alone re-run spawn spec. No shell: a shell joins argv unquoted on Windows, splitting a
 * `-t` title such as `must-fail-first: …` into filters. Node cannot spawn `npx.cmd` without
 * a shell, so run vitest's own entry with this node.
 */
function aloneRunSpawn(file, testTitle) {
  // Use a short unique fragment from the title for -t
  const fragment = testTitle.slice(0, 60).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return {
    cmd: process.execPath,
    args: [join(ROOT, 'node_modules/vitest/vitest.mjs'), 'run', file, '-t', fragment],
    options: { cwd: ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
  };
}

function reRunAlone(id) {
  const { file, testTitle } = fileAndTestFromId(id);
  if (!file || !existsSync(join(ROOT, file))) {
    return { ok: false, stdout: '', stderr: `missing file ${file}` };
  }
  const { cmd, args, options } = aloneRunSpawn(file, testTitle);
  const r = spawnSync(cmd, args, options);
  return { ok: r.status === 0, status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

function runTypecheck() {
  const r = spawnSync(
    process.platform === 'win32' ? 'npm.cmd' : 'npm',
    ['run', 'typecheck'],
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, shell: process.platform === 'win32' },
  );
  const text = `${r.stdout || ''}\n${r.stderr || ''}`;
  return { text, count: countTsErrors(text), status: r.status };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const listFile = listPath(args);
  if (!existsSync(listFile)) {
    console.error(`known-failing list missing: ${listFile}`);
    process.exit(2);
  }
  const listed = loadKnownFailing(readFileSync(listFile, 'utf8'));
  console.log(`test:gate list=${listFile} entries=${listed.length} TS ceiling=${TS_ERROR_CEILING}`);

  let failedIds = [];
  let vitestSummary = '';

  if (args.failedFrom) {
    failedIds = JSON.parse(readFileSync(resolve(args.failedFrom), 'utf8'));
    vitestSummary = `(from --failed-from ${args.failedFrom})`;
  } else if (!args.skipVitest) {
    console.log('Running vitest run …');
    const { report, status, stdout, stderr } = runVitestJson();
    failedIds = collectFailedIds(report);
    if (!failedIds.length) {
      failedIds = parseFailLines(`${stdout}\n${stderr}`);
    }
    const passed = report?.numPassedTests ?? report?.numPassedTestSuites;
    const total = report?.numTotalTests;
    vitestSummary = `vitest status=${status} failedIds=${failedIds.length}` +
      (total != null ? ` total=${total} passed=${passed}` : '');
    console.log(vitestSummary);
  }

  // Flake re-run once
  const stillFailed = [];
  const flakeAlonePass = [];
  for (const id of failedIds) {
    const entry = findListed(id, listed);
    if (entry?.class === 'F') {
      console.log(`flake re-run once: ${id}`);
      const alone = reRunAlone(id);
      if (alone.ok) {
        flakeAlonePass.push(id);
        console.log(`  alone PASS — not counting against gate`);
        continue;
      }
      console.log(`  alone still FAIL (status ${alone.status})`);
    }
    stillFailed.push(id);
  }

  let typecheckErrorCount = 0;
  if (!args.skipTypecheck) {
    console.log('Running typecheck …');
    const tc = runTypecheck();
    typecheckErrorCount = tc.count;
    console.log(`typecheck error TS count=${typecheckErrorCount} (ceiling ${TS_ERROR_CEILING})`);
  }

  const fakeFail = process.env.SGM_GATE_FAKE_FAIL === '1' || process.env.SGM_GATE_FAKE_FAIL === 'true';
  const result = evaluateGate({
    failedIds: stillFailed,
    listed,
    typecheckErrorCount,
    fakeFail,
  });

  if (flakeAlonePass.length) {
    console.log(`flakes alone-passed: ${flakeAlonePass.length}`);
  }
  if (result.unexpectedFails.length) {
    console.log('UNEXPECTED FAILS:');
    for (const id of result.unexpectedFails) console.log(`  - ${id}`);
  }
  if (result.dropCandidates.length) {
    console.log('DROP FROM LIST (hard fail now passing):');
    for (const e of result.dropCandidates) console.log(`  - [${e.class}] ${e.id}`);
  }
  for (const reason of result.reasons) console.log(`REASON: ${reason}`);
  console.log(result.ok ? 'test:gate PASS' : 'test:gate FAIL');
  process.exit(result.ok ? 0 : 1);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();

export { aloneRunSpawn, collectFailedIds, parseFailLines, listPath, parseArgs };
