/**
 * Brief 56 — #98 RPG early-end fixture (run 2026-11-30T12-43-39).
 * Desired behaviour: opening journal complete ≠ story main quest end.
 * This test is intentionally red on 0cacf7a5 / current until a later engine brief fixes it.
 * Do not skip; do not change mainQuestEnd.ts here.
 */
import { describe, expect, it } from 'vitest';
import { mainQuestEndPrompt } from '../../game/mainQuestEnd';
import {
  assertOpeningJournalIsNotStoryMainEnd,
  rpgAfterOpeningBearingsComplete98,
} from './liveFail98.fixtures';

describe('live FAIL fixtures #98 RPG early end (brief 56)', () => {
  it('opening journal complete must not open Main Quest Complete (red until engine fix)', () => {
    const state = rpgAfterOpeningBearingsComplete98();
    expect(state.quests?.some((q) => q.id === 'opening-live-journal' && q.status === 'completed')).toBe(
      true,
    );
    // Documents the live bug: prompt is non-null on current code.
    // Desired assertion (fixture rule) — must fail before the fix:
    expect(() => assertOpeningJournalIsNotStoryMainEnd(state)).not.toThrow();
    expect(mainQuestEndPrompt(state)).toBeNull();
  });
});
