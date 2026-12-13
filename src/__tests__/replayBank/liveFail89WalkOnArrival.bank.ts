/**
 * Brief 89 (play review Medium #7) — Walk on reached the place, but the action line was a stop-and-look beat
 * (LitRPG 56000 T3 "stopped in the middle of the close and looked around"; RPG 56001 T8 the same shape).
 * The arriving `journey:onward` packet told the writer "no account of the walk" and carried a spine step
 * re-read from the finished journey ("other: action noted"), so the writer had no walking act to narrate.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import type { GameState, Settings } from '../../game/types';
import { resetWriterQueue, writerQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

function installNodeShims(): void {
  const g = globalThis as unknown as { localStorage?: Storage; window?: { localStorage: Storage } };
  if (g.localStorage) return;
  const store = new Map<string, string>();
  const ls = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  } as Storage;
  g.localStorage = ls;
  if (!g.window) g.window = { localStorage: ls };
}

function baseSettings(): Settings {
  return {
    ...createDefaultSettings(),
    subscriptionTier: 'free',
    classicMemorableImages: false,
    visualMode: 'classic',
  } as Settings;
}

function chipId(state: GameState, label: string): string {
  const chip = (state.offeredPad?.chips ?? []).find((c) => c.label === label);
  if (!chip) throw new Error(`fixture setup: no "${label}" on pad ${JSON.stringify(state.offeredPad?.chips ?? [])}`);
  return chip.actionId;
}

describe('brief 89 Medium #7 — an arriving Walk on is narrated as walking in', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: LitRPG 56000 T3 Walk on into Cathedral Close (clicked by action id)', async () => {
    resetWriterQueue();
    const settings = baseSettings();
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const { state: raw } = buildNewGameState({
      bibleId: 'summoned-pact',
      characterName: 'Jax',
      seed: 56000,
      personality: 'cold-system',
      engineMode: 'litrpg',
    });
    let state = stampOpening(raw);
    const click = async (label: string) => {
      state = await resolveTurnHeadless(state, settings, chipId(state, label), { dryRun: false });
    };
    await click('Travel toward Cathedral Close');
    await click('Reach into the pocket');
    const before = writerQueue.payloads.length;
    const walkOn = chipId(state, 'Walk on');
    expect(walkOn).toBe('journey:onward');
    await click('Walk on');
    expect(state.currentLocation).toBe('Cathedral Close');
    expect(state.completedEvent?.actionId).toBe('journey:onward');
    const packet = writerQueue.payloads[before] ?? '';
    expect(packet).toMatch(/Moved this turn: from .+ to Cathedral Close/);
    expect(packet, packet).toMatch(/Jax walked the last stretch into Cathedral Close/);
    expect(packet, packet).not.toMatch(/no account of the walk/);
    expect(packet.split('\n').filter((l) => /^\s*step: (?:not )?done\b/.test(l)), packet).toEqual([]);
  }, 120_000);
});
