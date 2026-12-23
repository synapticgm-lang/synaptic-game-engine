/**
 * Edge-twin parity, Deno import hygiene, and boot-safety for gm-turn.
 * Read-only: never writes supabase/functions/_shared/gm/.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  collectImportSpecs,
  findBootSafetyProblems,
  findImportHygieneProblems,
  findSecretProblems,
  findTwinMappingProblems,
  findTypeQueryGaps,
  ROOT,
  runNpmScript,
} from './scanEdge';

describe('edge twin parity', () => {
  it('npm run check:gm-edge reports that edge copies match', () => {
    const r = runNpmScript('check:gm-edge');
    const out = `${r.stdout}\n${r.stderr}`;
    expect(r.status, out).toBe(0);
    expect(out).toMatch(/edge copies match/);
    expect(out).not.toMatch(/^orphan /m);
    expect(out).not.toMatch(/^differs /m);
    expect(out).not.toMatch(/^missing /m);
  });

  it('every generated _shared/gm file maps to a src twin, with no unmapped leftovers', () => {
    const problems = findTwinMappingProblems();
    expect(problems, problems.join('\n')).toEqual([]);
  });
});

describe('Deno import hygiene and boot safety', () => {
  it('gm-turn and _shared use Deno relative imports with .ts / JSON attributes and resolve on disk', () => {
    const problems = findImportHygieneProblems();
    expect(problems, problems.join('\n')).toEqual([]);
    const gmTurnSrc = fs.readFileSync(path.join(ROOT, 'supabase/functions/gm-turn/index.ts'), 'utf8');
    const specs = collectImportSpecs(gmTurnSrc).map((s) => s.spec);
    expect(specs.length).toBeGreaterThan(5);
    expect(specs.every((s) => s.startsWith('../_shared/') && s.endsWith('.ts'))).toBe(true);
  });

  it('type-query gaps stay at the known deno-check set (runtime boot still erases them)', () => {
    expect(findTypeQueryGaps()).toEqual([
      'supabase/functions/_shared/gm/campaignBibleTypes.ts: alias type query @/game/types',
      'supabase/functions/_shared/gm/types.ts: missing type-query target ./arcDirector.ts',
      'supabase/functions/_shared/gm/types.ts: missing type-query target ./campaignContract.ts',
      'supabase/functions/_shared/gm/types.ts: missing type-query target ./craftBookCompiler.ts',
      'supabase/functions/_shared/gm/types.ts: missing type-query target ./craftKeepers.ts',
      'supabase/functions/_shared/gm/types.ts: missing type-query target ./gmVoiceProfile.ts',
      'supabase/functions/_shared/gm/types.ts: missing type-query target ./replayHash.ts',
      'supabase/functions/_shared/gm/types.ts: missing type-query target ./runManifest.ts',
      'supabase/functions/_shared/gm/types.ts: missing type-query target ./sealedManifest.ts',
    ]);
  });

  it('no Node-only imports or unguarded browser globals run at module top level', () => {
    const problems = findBootSafetyProblems();
    expect(problems, problems.join('\n')).toEqual([]);
  });

  it('edge TypeScript holds no secret keys or NEXT_PUBLIC_ prefixes', () => {
    const problems = findSecretProblems();
    expect(problems, problems.join('\n')).toEqual([]);
  });
});

describe('gm-turn entry typecheck', () => {
  it('npm run check:gm-turn passes when Deno is on PATH', () => {
    const which = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['deno'], { encoding: 'utf8' });
    if (which.status !== 0) return;
    const r = runNpmScript('check:gm-turn');
    const out = `${r.stdout}\n${r.stderr}`;
    expect(r.status, out).toBe(0);
    expect(out).toMatch(/gm-turn entry: no missing identifiers/);
  });
});
