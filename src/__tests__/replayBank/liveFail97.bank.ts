/**
 * Brief 56 — #97 live FAIL fixtures (must-fail-first rule).
 * Pass on current (post-54/55). Fail on 692533fa (pre-54) — see PR body / worktree run.
 */
import { describe, expect, it } from 'vitest';
import { ORIGIN_QUICK_START_CHIP } from '../../game/rules/rpgOrigin';
import {
  assertLitrpgBearingsPacketOk,
  assertRpgQuickStartPacketOk,
  litrpgAtLoftWithBearingsPad97,
  rpgAfterOriginQuickStart97,
} from './liveFail97.fixtures';

describe('live FAIL fixtures #97 (brief 56)', () => {
  it('#97 RPG Quick start: chose outcome, not unchanged', () => {
    const state = rpgAfterOriginQuickStart97();
    expect(state.character.origin).toBeTruthy();
    expect(ORIGIN_QUICK_START_CHIP).toBe('Quick start');
    expect(() => assertRpgQuickStartPacketOk(state)).not.toThrow();
  });

  it('#97 LitRPG Get bearings: inspected + place target, not unchanged', () => {
    const built = litrpgAtLoftWithBearingsPad97();
    expect(built.actionId).toBeTruthy();
    expect(() => assertLitrpgBearingsPacketOk(built)).not.toThrow();
  });
});
