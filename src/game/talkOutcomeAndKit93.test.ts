/**
 * Brief 93 fault B — RPG salt-road-heist 56001 (5 Dec walk): T2 Search handed over the Longsword and the
 * writer packet listed `kit:longsword  carried`; from T3 every REF ENUM held only `kit:road-clothes`, so T11
 * said Jax "was still unarmed". A carried item stays on the writer packet for as long as it is in the bag.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { resolveTurnHeadless } from './resolveTurn';
import { ORIGIN_QUICK_START_CHIP } from './rules/rpgOrigin';
import type { GameState } from './types';
import { baseSettings, installNodeShims, newRpg56001 } from '../__tests__/replayBank/rpg56001Walk83v';
import { writerQueue } from '../__tests__/replayBank/writerQueue';

vi.mock('./aiService', async (orig) => (await import('../__tests__/replayBank/writerQueue')).mockAiService(await orig()));

function chipWhere(state: GameState, test: (c: { label: string; actionId: string }) => boolean): string {
  const hit = (state.offeredPad?.chips ?? []).find(test);
  if (!hit) throw new Error(`fixture setup: no chip on pad ${JSON.stringify(state.offeredPad?.chips ?? [])}`);
  return hit.label;
}

function refRow(packet: string, id: string): string | undefined {
  return packet.split('\n').find((line) => new RegExp(`^t\\d+\\s+${id}\\s`).test(line));
}

describe('brief 93 fault B — carried kit stays on the writer packet', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: the Longsword from the waystation Search is still a carried kit row after a Travel and a Wait', { timeout: 60_000 }, async () => {
    const settings = baseSettings();
    let state = newRpg56001();
    state = await resolveTurnHeadless(state, settings, ORIGIN_QUICK_START_CHIP, { dryRun: false });
    // Today's opening pad leads with Talk; the waystation Search chip is offered after a look and a wait.
    for (const pick of ['Look around', 'Wait']) {
      state = await resolveTurnHeadless(state, settings, chipWhere(state, (c) => c.label === pick), { dryRun: false });
    }
    const search = chipWhere(state, (c) => c.actionId.startsWith('object:place:') && c.actionId.endsWith(':search'));
    state = await resolveTurnHeadless(state, settings, search, { dryRun: false });
    const sword = (state.inventory ?? []).find((i) => i.name === 'Longsword');
    expect(sword, JSON.stringify(state.inventory)).toBeDefined();
    expect(sword!.equipped).toBeFalsy();

    const waystation = state.currentLocation;
    state = await resolveTurnHeadless(state, settings, chipWhere(state, (c) => /^Travel toward /.test(c.label)), { dryRun: false });
    expect(state.currentLocation).not.toBe(waystation);
    const before = writerQueue.payloads.length;
    state = await resolveTurnHeadless(state, settings, chipWhere(state, (c) => c.label === 'Wait' || c.label === 'Look around'), { dryRun: false });
    expect((state.inventory ?? []).some((i) => i.name === 'Longsword')).toBe(true);

    // The first call of the turn is the writer packet; any later ones are repair requests.
    const packet = writerQueue.payloads[before] ?? '';
    expect(packet).toMatch(/^t\d+\s+here\s/m);
    const row = refRow(packet, 'kit:longsword');
    expect(row, packet).toBeDefined();
    expect(row!.split(/\s+/)[2]).toBe('carried');
  });
});
