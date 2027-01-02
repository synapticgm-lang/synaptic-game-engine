/**
 * Brief 15–17 — stage wiring + typed writer request (sanity). Live prose is the real check.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildWriterRequest } from './masterPrompt';
import {
  FAST_FORWARD_MAX_TURNS,
  paintLiveOpeningPage,
  RESOLVE_TURN_STAGES,
  resolveTurn,
  resolveTurnHeadless,
  type ResolveTurnStage,
} from './resolveTurn';
import type { GameState, Settings } from './types';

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
    expect(resolveSrc).toMatch(/\bbuildWriterRequest\b/);
  });

  it('buildWriterRequest is a typed turn leaf; gm-turn never rebuilds from a full save', () => {
    const packet = {
      verb: 'looked',
      outcome: 'ok',
      allowlist: ['Jax'],
      xp: 0,
      loot: [] as string[],
      witnesses: [] as string[],
      here: 'Harbor hold',
      present: ['Jax'],
      player: 'Jax',
      action: 'Look around',
    };
    const state = {
      turn: 2,
      saveId: 'save-17',
      storyName: 'Test',
      campaignBibleId: 'summoned-pact',
      engineMode: 'litrpg',
      character: { name: 'Jax' },
      completedEvent: packet,
      openingEstablishment: { complete: true, sceneWritten: true, pending: [], answers: {} },
      log: [],
      inventory: [{ name: 'Bag' }],
      npcMemories: [{ npcName: 'Mira' }],
      lorebook: [{ name: 'Secret' }],
    } as unknown as GameState;
    const settings = { perspective: 'second-person', mapTriggerMode: 'tactical' } as Settings;
    const req = buildWriterRequest(state, 'Look around', settings, [], { type: 'object' });
    expect(req.kind).toBe('writer-turn');
    expect(req.systemPrompt.length).toBeGreaterThan(40);
    expect(req.userPrompt.length).toBeGreaterThan(10);
    expect(req.openingPage).toBe(false);
    expect(req.capture.saveId).toBe('save-17');
    expect(req.capture.completedEvent).toEqual(packet);
    // Wire shape is the typed request + slim capture — not the full save bag.
    expect(JSON.stringify(req)).not.toMatch(/"inventory"|npcMemories|lorebook/);

    const edgeTurn = readFileSync(resolve(ROOT, 'supabase/functions/gm-turn/index.ts'), 'utf8');
    expect(edgeTurn).toMatch(/writerRequest is required/);
    expect(edgeTurn).not.toMatch(/from '\.\.\/_shared\/gm\/masterPrompt/);
    expect(edgeTurn).not.toMatch(/packet rebuilt on the edge/);
    expect(edgeTurn).not.toMatch(/assembleSystemPrompt/);
    expect(edgeTurn).not.toMatch(/buildContextPrompt/);

    const proxy = readFileSync(resolve(ROOT, 'src/game/gmProxy.ts'), 'utf8');
    expect(proxy).toMatch(/writerRequest/);
    expect(proxy).not.toMatch(/state: params\.state/);
    expect(proxy).toMatch(/character: params\.state\.character/);
  });
});
