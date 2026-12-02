/**
 * Brief 79 fault D1 — PYOA spine exits are a label-only chip source (31r). The typed owner
 * (`finalSceneOptionChips`, via `commitOfferedTurn`) drops labels with no source id, so a
 * chips-only PYOA book loses its legal exits. Each exit must reach the bar as a typed chip
 * carrying its authored action, and that action must advance the spine when picked.
 */
import { describe, expect, it } from 'vitest';
import { buildNewGameState } from './fateAutoplay';
import { commitOfferedTurn } from './playTranscript';
import { advancePyoaSpine, ensurePyoaSpine, legalSpineExits } from './pyoaSpine';

function thornferry() {
  const { state } = buildNewGameState({
    bibleId: 'thornferry-road',
    characterName: 'Jax',
    seed: 56000,
    personality: 'cold-system',
    engineMode: 'pyoa',
  });
  return ensurePyoaSpine(state);
}

describe('brief 79 fault D1 — PYOA spine exits are typed chips', () => {
  it('must-fail-first: Thornferry commits every legal spine exit with its authored action id', () => {
    const state = thornferry();
    const exits = legalSpineExits(state);
    expect(exits.length).toBeGreaterThan(0);
    const committed = commitOfferedTurn({ ...state, offeredPad: null });
    const chips = (committed.offeredPad?.chips ?? []).map((c) => [c.label, c.actionId]);
    for (const e of exits) expect(chips).toContainEqual([e.label, e.action]);
  });

  it('must-fail-first: picking a spine chip by its action id takes that exit', () => {
    const state = thornferry();
    for (const e of legalSpineExits(state)) {
      expect(advancePyoaSpine(state, e.action).pyoaSpine?.currentNodeId).toBe(e.to);
    }
  });
});
