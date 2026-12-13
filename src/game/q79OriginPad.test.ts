/**
 * Brief 79 fault C — the Story RPG origin step owns the bar (regression from [66]): the 4/4/3 owner
 * (`finalSceneOptionChips`, via `commitOfferedTurn`) must return the origin row as typed chips, not
 * scene chips. Built from RPG salt-road-heist seed 56001 New Game (the walk's RPG seed).
 */
import { describe, expect, it } from 'vitest';
import { buildNewGameState } from './fateAutoplay';
import { commitOfferedTurn } from './playTranscript';
import { BACKGROUNDS } from './tabletop/characterBuild';
import { ORIGIN_QUICK_START_CHIP, isOriginOpen, originChip } from './rules/rpgOrigin';

describe('brief 79 fault C — origin pad owns the bar', () => {
  it('must-fail-first: RPG 56001 origin step commits the origin row as typed chips', () => {
    const { state } = buildNewGameState({
      bibleId: 'salt-road-heist',
      characterName: 'Jax',
      seed: 56001,
      personality: 'cold-system',
      engineMode: 'rpg',
    });
    expect(isOriginOpen(state)).toBe(true);
    const committed = commitOfferedTurn({ ...state, offeredPad: null });
    expect(committed.offeredPad?.chips?.map((c) => [c.label, c.actionId])).toEqual([
      ...BACKGROUNDS.map((b) => [originChip(b.id), `origin:${b.id}`]),
      [ORIGIN_QUICK_START_CHIP, 'origin:quick-start'],
    ]);
  });
});
