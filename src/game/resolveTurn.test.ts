/**
 * Brief 15 — stage wiring only (sanity). Behaviour is unchanged; live prose is the real check.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RESOLVE_TURN_STAGES, resolveTurn, type ResolveTurnStage } from './resolveTurn';

const ROOT = resolve(__dirname, '../..');

describe('resolveTurn stage wiring (brief 15)', () => {
  it('exposes the six typed stages in order', () => {
    const stages: ResolveTurnStage[] = [...RESOLVE_TURN_STAGES];
    expect(stages).toEqual([
      'intent',
      'rules',
      'writerRequest',
      'factCheck',
      'stateCommit',
      'options',
    ]);
  });

  it('exports resolveTurn for live play', () => {
    expect(typeof resolveTurn).toBe('function');
  });

  it('resolveTurn is the only useGame caller of stage modules', () => {
    const useGame = readFileSync(resolve(ROOT, 'src/game/useGame.ts'), 'utf8');
    const resolveSrc = readFileSync(resolve(ROOT, 'src/game/resolveTurn.ts'), 'utf8');

    expect(useGame).toMatch(/from '\.\/resolveTurn'/);
    expect(useGame).toMatch(/\bresolveTurn\(/);

    expect(useGame).not.toMatch(/from '\.\/factGate'/);
    expect(useGame).not.toMatch(/from '\.\/factLocks'/);
    expect(useGame).not.toMatch(/\bcommitTurnRecord\b/);
    expect(useGame).not.toMatch(/\bcallGm\b/);
    expect(useGame).not.toMatch(/\bextractUpdates\b/);

    expect(resolveSrc).toMatch(/from '\.\/factGate'/);
    expect(resolveSrc).toMatch(/from '\.\/factLocks'/);
    expect(resolveSrc).toMatch(/\bcommitTurnRecord\b/);
    expect(resolveSrc).toMatch(/\bcallGm\b/);
    expect(resolveSrc).toMatch(/\bextractUpdates\b/);
  });
});
