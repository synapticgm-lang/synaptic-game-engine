/**
 * CLI: npm run story:validate
 * Prints a Markdown report and writes JSON beside it when --json is passed.
 * Never writes under src/ or content/.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { formatJsonReport, formatMarkdownReport } from './report';
import { isForbiddenWritePath, REPO_ROOT, STUDIO_ROOT } from './paths';
import { validateRepo } from './validator';

function argValue(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  if (index < 0) return undefined;
  return process.argv[index + 1];
}

function writeSafe(target: string, body: string): void {
  const resolved = resolve(target);
  if (isForbiddenWritePath(resolved)) {
    throw new Error(`Refusing to write authored story path: ${resolved}`);
  }
  mkdirSync(resolve(resolved, '..'), { recursive: true });
  writeFileSync(resolved, body, 'utf8');
}

const jsonOut = argValue('--json');
const mdOut = argValue('--md');
const failOnWarning = process.argv.includes('--strict');

const { report } = validateRepo(REPO_ROOT);
const markdown = formatMarkdownReport(report);
const json = formatJsonReport(report);

process.stdout.write(markdown);

if (mdOut) writeSafe(mdOut, markdown);
if (jsonOut) writeSafe(jsonOut, json);
if (!mdOut && !jsonOut && process.argv.includes('--write-default')) {
  writeSafe(resolve(STUDIO_ROOT, 'out/validation.md'), markdown);
  writeSafe(resolve(STUDIO_ROOT, 'out/validation.json'), json);
}

if (report.errorCount > 0 || (failOnWarning && report.warningCount > 0)) {
  process.exitCode = 1;
}
