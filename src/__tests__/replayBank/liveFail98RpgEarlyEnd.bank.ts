/**
 * Brief 56 — #98 RPG early-end fixture (run 2026-11-30T12-43-39).
 * Desired behaviour: opening journal complete ≠ story main quest end.
 * Brief 58 owns the engine fix; this file is the passing check after that fix.
 * Failed on 0cacf7a5 / pre-58; must stay asserting the desired behaviour.
 */
import { describe, expect, it } from 'vitest';
import { mainQuestEndPrompt } from '../../game/mainQuestEnd';
import {
  assertOpeningJournalIsNotStoryMainEnd,
  rpgAfterOpeningBearingsComplete98,
} from './liveFail98.fixtures';

describe('live FAIL fixtures #98 RPG early end (brief 56 / 58)', () => {
  it('opening journal complete must not open Main Quest Complete', () => {
    const state = rpgAfterOpeningBearingsComplete98();
    expect(state.quests?.some((q) => q.id === 'opening-live-journal' && q.status === 'completed')).toBe(
      true,
    );
    expect(() => assertOpeningJournalIsNotStoryMainEnd(state)).not.toThrow();
    expect(mainQuestEndPrompt(state)).toBeNull();
  });
});
