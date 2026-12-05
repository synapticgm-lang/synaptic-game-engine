/**
 * Brief 96 — dryRun / createHeadlessTurnHost stub must return a complete GmResult so
 * commitOfferedTurn runs on the live path after Travel (no keepGmReply catch, no test-only commit).
 *
 * Red on today's stub ({ text, systemLog } only → rolls.map throws → stale pad).
 * Green when the stub builds through processGmCompletion (full shape + contract-valid prose).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { resolveTurnHeadless } from './resolveTurn';
import {
  baseSettings,
  chip,
  installNodeShims,
  newLitrpg56000,
} from '../__tests__/replayBank/rpg56001Walk83v';

const TRAVEL = 'Travel toward Cathedral Close';

describe('brief 96 dryRun Travel commits pad for new HERE', () => {
  beforeAll(() => {
    installNodeShims();
  });

  // Default testTimeout is 5s. Under full-suite load this body ran 5565ms (alone 1.9-2.4s) and timed out; not a flake to list as F.
  it('Travel via dryRun advances offeredPad.turn and leaves chips for the new HERE', { timeout: 15_000 }, async () => {
    const before = newLitrpg56000();
    const settings = baseSettings();
    const pick = chip(before, TRAVEL);
    const beforeLoc = (before.currentLocation ?? '').trim();
    const beforePadTurn = before.offeredPad?.turn;
    const beforeChipIds = (before.offeredPad?.chips ?? []).map((c) => c.actionId).slice().sort();

    const after = await resolveTurnHeadless(before, settings, pick, { dryRun: true });

    expect(after.currentLocation?.trim()).not.toBe(beforeLoc);
    expect(after.offeredPad).toBeTruthy();
    expect(after.offeredPad!.turn).toBe(after.turn);
    expect(after.offeredPad!.turn).not.toBe(beforePadTurn);

    const afterChips = after.offeredPad?.chips ?? [];
    expect(afterChips.length).toBe(4);
    const afterChipIds = afterChips.map((c) => c.actionId).slice().sort();
    expect(afterChipIds).not.toEqual(beforeChipIds);

    // Pad labels must not still be the opening HERE set (stale pre-travel).
    const afterLabels = new Set(afterChips.map((c) => c.label));
    const beforeLabels = new Set((before.offeredPad?.chips ?? []).map((c) => c.label));
    expect([...afterLabels].every((l) => beforeLabels.has(l))).toBe(false);
  });
});
