/**
 * Offline soak / debug-log bug scanner. No network, no OpenRouter.
 *
 *   npm run soak:scan -- <turns.jsonl | walk.json | debug.json | run-folder>
 *   npm run soak:scan -- <path> --json report.json --md report.md
 *   npm run soak:scan -- <path> --emit-test regression.test.ts --turn 12
 *   npm run soak:scan -- <path> --emit-test regression.test.ts --emit-top 3
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { emitRegressionTest, emitTopTests } from './emitTest';
import { formatJsonReport, formatMarkdownReport, formatPlainReport } from './report';
import { scanLogFile } from './scan';

interface CliOpts {
  input: string;
  json: string;
  md: string;
  emitTest: string;
  turn: number;
  emitTop: number;
  help: boolean;
}

function usage(): never {
  console.error(`Usage: soak:scan <log-path> [--json path] [--md path] [--emit-test path --turn N] [--emit-top K]
  log-path   turns.jsonl, walk.json, diagnostic JSONL, debugLogger export, or a run folder`);
  process.exit(2);
}

function parseArgs(argv: string[]): CliOpts {
  const opts: CliOpts = { input: '', json: '', md: '', emitTest: '', turn: 0, emitTop: 0, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--json') opts.json = argv[++i] ?? '';
    else if (a === '--md') opts.md = argv[++i] ?? '';
    else if (a === '--emit-test') opts.emitTest = argv[++i] ?? '';
    else if (a === '--turn') opts.turn = Number(argv[++i]);
    else if (a === '--emit-top') opts.emitTop = Number(argv[++i]);
    else if (a.startsWith('-')) usage();
    else if (!opts.input) opts.input = a;
    else usage();
  }
  return opts;
}

function main(): void {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || !opts.input) usage();
  const { log, report } = scanLogFile(opts.input);
  const plain = formatPlainReport(report);
  console.log(plain);
  if (opts.json) writeFileSync(resolve(opts.json), formatJsonReport(report), 'utf8');
  if (opts.md) writeFileSync(resolve(opts.md), formatMarkdownReport(report), 'utf8');
  if (opts.emitTest) {
    const body = opts.emitTop
      ? emitTopTests(log, report, opts.emitTop)
      : emitRegressionTest(log, report, opts.turn || report.findings[0]?.turn || log.turns[0]?.turn || 1);
    writeFileSync(resolve(opts.emitTest), body, 'utf8');
    console.log(`Wrote regression test ${opts.emitTest}`);
  }
  process.exit(report.findings.some((f) => f.severity === 'high') ? 1 : 0);
}

main();
