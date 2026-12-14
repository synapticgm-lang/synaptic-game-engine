/**
 * Brief 83 N4 — "Read the signs of the sealed package".
 * Every 82/83 LitRPG 56000 run offered that chip from T4. `questGenerator.ts` builds a LitRPG sign-read route on
 * every even step with the step's quest object as its object; its `sign:` entity is no sign any place has.
 * The red reads the committed T4 bar (`commitOfferedTurn` via `resolveTurnHeadless`) from the recorded bodies.
 * Brief 84 P5: after P4 the T4 Wait ticks no step, so the bar no longer shows the sign read; the hub quests
 * committed that turn still carry `-sign` routes, which the second case reads.
 * Brief 107b (D-108): two Reach into the pocket turns at Cathedral Close come before the recorded T4 Wait.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  baseSettings,
  installNodeShims,
  LITRPG_56000_82,
  LITRPG_56000_82_POCKET_TWICE,
  newLitrpg56000,
  playRecorded,
} from './rpg56001Walk83v';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

beforeAll(() => installNodeShims());

describe('brief 83 N4 — no chip reads a sign the scene does not have', () => {
  it('must-fail-first: 82 all-mode LitRPG T4 committed bar has no sign-read chip and still has 4', async () => {
    const state = await playRecorded(newLitrpg56000(), baseSettings(), [
      LITRPG_56000_82.t1,
      LITRPG_56000_82.t2,
      LITRPG_56000_82.t3,
      ...LITRPG_56000_82_POCKET_TWICE,
      LITRPG_56000_82.t4,
    ]);
    expect(state.currentLocation, 'fixture setup: T4 is not at Cathedral Close').toBe('Cathedral Close');
    const chips = state.offeredPad?.chips ?? [];
    const signRead = chips.filter((c) => (c.entityId ?? '').startsWith('sign:') || (c.actionId ?? '').endsWith('-sign'));
    expect(signRead, JSON.stringify(chips)).toEqual([]);
    expect(chips.length, JSON.stringify(chips)).toBe(4);
  }, 180_000);

  it('must-fail-first: 82 all-mode LitRPG T4 committed quests offer no sign-read route', async () => {
    const state = await playRecorded(newLitrpg56000(), baseSettings(), [
      LITRPG_56000_82.t1,
      LITRPG_56000_82.t2,
      LITRPG_56000_82.t3,
      ...LITRPG_56000_82_POCKET_TWICE,
      LITRPG_56000_82.t4,
    ]);
    const routes = (state.quests ?? [])
      .filter((q) => q.status === 'active')
      .flatMap((q) => (q.objectives ?? []).flatMap((o) => o.routes ?? []));
    expect(routes.length, 'fixture setup: no quest routes after T4').toBeGreaterThan(0);
    const signRead = routes.filter((r) => (r.entityId ?? '').startsWith('sign:') || r.id.endsWith('-sign'));
    expect(signRead.map((r) => r.label)).toEqual([]);
  }, 180_000);
});
