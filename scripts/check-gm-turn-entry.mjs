/**
 * Typecheck the gm-turn edge entry and fail on any diagnostic in that file.
 * Pre-existing errors in imported shared modules do not fail this gate.
 * Catches deleted helpers still called (brief 17 / isOpeningPageSchema), not one name.
 */
import { spawnSync } from 'node:child_process';

const entry = 'supabase/functions/gm-turn/index.ts';
const res = spawnSync('deno', ['check', '--no-lock', entry], { encoding: 'utf8' });
const raw = `${res.stdout ?? ''}${res.stderr ?? ''}`;
const out = raw.replace(/\x1b\[[0-9;]*m/g, '');
if (res.error) {
  console.error(res.error.code === 'ENOENT' ? 'deno not found on PATH; cannot typecheck gm-turn' : res.error.message);
  process.exit(1);
}
const blocks = out.split(/(?=TS\d+\s+\[ERROR\])/);
const entryErrors = blocks.filter((b) => /\[ERROR\]/.test(b) && /at file:\/\/\/[^\n]*gm-turn\/index\.ts/.test(b));
if (entryErrors.length) {
  console.error(entryErrors.join('\n'));
  console.error(`${entryErrors.length} error(s) in ${entry}`);
  process.exit(1);
}
console.log('gm-turn entry: no missing identifiers');
