import { describe, expect, it } from 'vitest';
import { runEngineSims } from '../engineSims';
import { runFingerprint, runOne } from '../runner';

describe('balance-lab runner determinism', () => {
  it('replays the same seed to the same turn metrics', async () => {
    const a = await runOne('rpg', 56001, 1);
    const b = await runOne('rpg', 56001, 1);
    expect(runFingerprint(a)).toBe(runFingerprint(b));
    expect(a.turnsPlayed).toBeGreaterThan(0);
    expect(a.error).toBeUndefined();
  }, 60_000);

  it('engine sims stay deterministic for the same seed', () => {
    const a = runEngineSims({ sims: 8, seed: 77, modes: ['rpg'] });
    const b = runEngineSims({ sims: 8, seed: 77, modes: ['rpg'] });
    expect(a).toEqual(b);
    expect(a.combat[0]?.fights).toBe(8);
  }, 30_000);
});
