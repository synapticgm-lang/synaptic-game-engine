/**
 * Brief 83 N3 — Wait is narrated as Wait.
 * 82 all-mode LitRPG 56000 T4 Wait at Cathedral Close printed "Jax got their bearings in this ruin — what still
 * stood, which way out, what the pocket showed." The writer's first body was a real wait; the repair reply came
 * from the repair's Engine fact, which was this turn's ENGINE RESULT: every open quest step at the spot, ticked
 * by the Wait as a find. The red replays the recorded T1-T4 bodies on the live path.
 * Brief 84 P4: a quest that opens on the Wait turn may add open steps; only a step open before the Wait must stay open.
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
import { writerQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

beforeAll(() => installNodeShims());

const openSteps = (state: Awaited<ReturnType<typeof playRecorded>>) =>
  (state.quests ?? [])
    .filter((q) => q.status === 'active')
    .flatMap((q) => (q.objectives ?? []).filter((o) => !o.completed).map((o) => `${q.id}/${o.id}`));

describe('brief 83 N3 — a Wait finds no quest step', () => {
  it('must-fail-first: 82 all-mode LitRPG T4 Wait carries no quest step as its engine result and ticks none', async () => {
    let state = newLitrpg56000();
    state = await playRecorded(state, baseSettings(), [
      LITRPG_56000_82.t1,
      LITRPG_56000_82.t2,
      LITRPG_56000_82.t3,
      ...LITRPG_56000_82_POCKET_TWICE,
    ]);
    expect(state.currentLocation, 'fixture setup: T3 did not reach Cathedral Close').toBe('Cathedral Close');
    const before = openSteps(state);
    const stepText = (state.quests ?? []).flatMap((q) => (q.objectives ?? []).filter((o) => !o.completed).map((o) => o.description.trim()));
    expect(stepText.length, 'fixture setup: no open quest step at T4').toBeGreaterThan(0);
    writerQueue.payloads = [];
    const after = await playRecorded(state, baseSettings(), [LITRPG_56000_82.t4]);
    const packet = writerQueue.payloads.find((p) => p.includes('COMPLETED EVENT:')) ?? '';
    expect(packet, 'fixture setup: no T4 writer packet').toContain('ACTION ID: INTENT_WAIT');
    const engineLine = packet.split('\n').find((l) => l.startsWith('ENGINE RESULT:')) ?? '';
    for (const d of stepText) expect(engineLine.toLowerCase(), engineLine).not.toContain(d.slice(1).toLowerCase());
    const completedAfter = new Set(
      (after.quests ?? []).flatMap((q) => (q.objectives ?? []).filter((o) => o.completed).map((o) => `${q.id}/${o.id}`)),
    );
    expect(before.filter((step) => completedAfter.has(step))).toEqual([]);
  }, 180_000);
});
