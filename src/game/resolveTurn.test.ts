/**
 * Brief 15–16 — stage wiring only (sanity). Behaviour is unchanged; live prose is the real check.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FAST_FORWARD_MAX_TURNS,
  paintLiveOpeningPage,
  RESOLVE_TURN_STAGES,
  resolveTurn,
  resolveTurnHeadless,
  type ResolveTurnStage,
} from './resolveTurn';

const ROOT = resolve(__dirname, '../..');

function assertNoStageImports(src: string) {
  expect(src).not.toMatch(/from '\.\/factGate'/);
  expect(src).not.toMatch(/from '\.\/factLocks'/);
  expect(src).not.toMatch(/\bcommitTurnRecord\b/);
  expect(src).not.toMatch(/import \{[^}]*\bcallGm\b/);
  expect(src).not.toMatch(/\bextractUpdates\b/);
}

describe('resolveTurn stage wiring (brief 15–16)', () => {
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

  it('exports resolveTurn, resolveTurnHeadless and one paintLiveOpeningPage', () => {
    expect(typeof resolveTurn).toBe('function');
    expect(typeof resolveTurnHeadless).toBe('function');
    expect(typeof paintLiveOpeningPage).toBe('function');
    const useGame = readFileSync(resolve(ROOT, 'src/game/useGame.ts'), 'utf8');
    expect(useGame).toMatch(/paintLiveOpeningPage/);
    expect(useGame).toMatch(/from '\.\/resolveTurn'/);
    expect(useGame).not.toMatch(/async function paintLiveOpeningPage/);
  });

  it('maxTurns allowance lives once on resolveTurn', () => {
    expect(FAST_FORWARD_MAX_TURNS).toBe(6);
    const fate = readFileSync(resolve(ROOT, 'src/game/fateAutoplay.ts'), 'utf8');
    const live = readFileSync(resolve(ROOT, 'src/game/liveDrive.ts'), 'utf8');
    expect(fate).not.toMatch(/maxTurns:\s*6/);
    expect(live).not.toMatch(/maxTurns:\s*6/);
    const resolveSrc = readFileSync(resolve(ROOT, 'src/game/resolveTurn.ts'), 'utf8');
    expect(resolveSrc).toMatch(/FAST_FORWARD_MAX_TURNS/);
    expect(resolveSrc).toMatch(/maxTurns:\s*FAST_FORWARD_MAX_TURNS/);
  });

  it('useGame, fateAutoplay and liveDrive call resolveTurn without stage imports', () => {
    const useGame = readFileSync(resolve(ROOT, 'src/game/useGame.ts'), 'utf8');
    const fate = readFileSync(resolve(ROOT, 'src/game/fateAutoplay.ts'), 'utf8');
    const live = readFileSync(resolve(ROOT, 'src/game/liveDrive.ts'), 'utf8');
    const resolveSrc = readFileSync(resolve(ROOT, 'src/game/resolveTurn.ts'), 'utf8');

    expect(useGame).toMatch(/from '\.\/resolveTurn'/);
    expect(useGame).toMatch(/\bresolveTurn\(/);
    expect(fate).toMatch(/from '\.\/resolveTurn'/);
    expect(fate).toMatch(/\bresolveTurnHeadless\(/);
    expect(live).toMatch(/from '\.\/resolveTurn'/);
    expect(live).toMatch(/\bresolveTurnHeadless\(/);

    assertNoStageImports(useGame);
    assertNoStageImports(fate);
    assertNoStageImports(live);

    expect(resolveSrc).toMatch(/from '\.\/factGate'/);
    expect(resolveSrc).toMatch(/from '\.\/factLocks'/);
    expect(resolveSrc).toMatch(/\bcommitTurnRecord\b/);
    expect(resolveSrc).toMatch(/\bcallGm\b/);
    expect(resolveSrc).toMatch(/\bextractUpdates\b/);
  });
});
