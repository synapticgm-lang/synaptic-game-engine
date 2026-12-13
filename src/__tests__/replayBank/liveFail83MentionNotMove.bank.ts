/**
 * Brief 83 S1 — a place ref on a no-move beat is not a fault (John Q2: a mention of a place is not a move;
 * code owns movement). Recorded real-writer bodies: 83v real all-mode RPG salt-road-heist 56001 T1–T4
 * (`83v-real-prose-all.md`). T4 Wait binds Salt Road Waystation and Consul Caravan Camp as `place` on a beat that
 * does not move; the page lost its action line "Jax stood still and listened." and the hook.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { baseSettings, installNodeShims, lastGmPage, newRpg56001, playRecorded, RPG_56001_83V } from './rpg56001Walk83v';
import { writerQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

describe('brief 83 S1 — a place ref on a no-move beat is not a fault', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: 83v RPG 56001 T4 Wait keeps "Jax stood still and listened." and the camp hook', async () => {
    const { t1, t2, t3, t4 } = RPG_56001_83V;
    const state = await playRecorded(newRpg56001(), baseSettings(), [t1, t2, t3, t4]);
    const t4Packet = writerQueue.payloads.find((p) => /^NOW:\s*T4\b/m.test(p)) ?? '';
    expect(t4Packet, 'fixture setup: T4 is a no-move beat, as in the real run').toMatch(/No move this turn/);
    const page = lastGmPage(state);
    expect(page, page).toContain('Jax stood still and listened.');
    expect(page, page).toContain('the tents of Consul Caravan Camp rose against the sky');
  }, 120_000);
});
