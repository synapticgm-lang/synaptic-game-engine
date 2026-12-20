/**
 * Queue j job j5 — D-139: the opening pact prompt only while in the starting area,
 * and the Sign / Refuse pact buttons on the pad while undecided there.
 * Live path: paintLiveOpeningPage and resolveTurnHeadless.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { getCampaignBibleById } from '@/data/campaigns';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState } from '../../game/fateAutoplay';
import { mockLiveOpeningStructuredReply } from '../../game/liveOpening';
import { resolveOpeningHookPick } from '../../game/openingEstablishment';
import { attachOpeningInstance, snapshotFromPickedHook } from '../../game/openingInstance';
import { buildCompletedEventPacket, formatWriterFacingEvent } from '../../game/completedEventPacket';
import { createHeadlessTurnHost, resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import type { GameState, Settings } from '../../game/types';
import { resetWriterQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

const HEADLESS = { dryRun: false, liveOpeningWriter: async (s: GameState) => mockLiveOpeningStructuredReply(s) };

function installNodeShims(): void {
  const g = globalThis as unknown as { localStorage?: Storage; window?: { localStorage: Storage } };
  if (g.localStorage) return;
  const store = new Map<string, string>();
  g.localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  } as Storage;
  if (!g.window) g.window = { localStorage: g.localStorage };
}

function baseSettings(): Settings {
  return {
    ...createDefaultSettings(),
    subscriptionTier: 'free',
    classicMemorableImages: false,
    visualMode: 'classic',
  } as Settings;
}

function liveNewGame(): GameState {
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const { state: raw, bible } = buildNewGameState({
    bibleId: 'summoned-pact',
    characterName: 'Jax',
    seed: 56000,
    personality: 'cold-system',
    engineMode: 'litrpg',
    tabletopCreation: false,
  });
  const picked = resolveOpeningHookPick(getCampaignBibleById(bible.id)!, raw.seed);
  const attached = attachOpeningInstance(raw, snapshotFromPickedHook(picked), picked?.text);
  return {
    ...attached,
    openingEstablishment: { ...attached.openingEstablishment!, sceneWritten: false },
  };
}

async function paintLive(): Promise<GameState> {
  const fresh = liveNewGame();
  const host = createHeadlessTurnHost(fresh, baseSettings(), HEADLESS);
  const painted = await host.paintLiveOpeningPage(fresh, baseSettings());
  expect(painted.failed).toBe(false);
  return painted.state;
}

function sceneChips(state: GameState) {
  return (state.offeredPad?.chips ?? []).filter((c) => c.kind !== 'system');
}

function labels(state: GameState): string[] {
  return sceneChips(state).map((c) => c.label);
}

function hasRiteLine(state: GameState): boolean {
  return /OPENING RITE \(end this beat on the pending offer/.test(
    formatWriterFacingEvent(buildCompletedEventPacket(state, 'Look around')),
  );
}

async function travelAway(state: GameState): Promise<GameState> {
  const travel = sceneChips(state).find((c) => c.actionId.startsWith('exit:') || c.actionId.startsWith('journey:'));
  expect(travel, `a travel chip on ${JSON.stringify(labels(state))}`).toBeTruthy();
  return resolveTurnHeadless(state, baseSettings(), travel!.actionId, HEADLESS);
}

describe('j5 D-139 opening pact', () => {
  beforeAll(() => installNodeShims());

  it('the live LitRPG opening pad offers Sign the pact and Refuse the pact with typed ids, and stays at 4', async () => {
    resetWriterQueue();
    const state = await paintLive();
    const chips = sceneChips(state);
    expect(state.openingRite?.done).toBe(false);
    expect(chips.map((c) => `${c.label}<${c.actionId}>`)).toEqual(
      expect.arrayContaining(['Sign the pact<opening:accept>', 'Refuse the pact<opening:refuse>']),
    );
    expect(chips).toHaveLength(4);
    expect(hasRiteLine(state)).toBe(true);
  });

  it('after Search in the starting area, both pact buttons stay and the rite stays pending', async () => {
    resetWriterQueue();
    let state = await paintLive();
    const search = sceneChips(state).find((c) => c.actionId.endsWith(':search'));
    expect(search).toBeTruthy();
    state = await resolveTurnHeadless(state, baseSettings(), search!.actionId, HEADLESS);
    expect(state.currentLocation).toBe(state.openingEstablishment?.instance?.placeName);
    expect(labels(state)).toEqual(expect.arrayContaining(['Sign the pact', 'Refuse the pact']));
    expect(sceneChips(state)).toHaveLength(4);
    expect(state.openingRite?.done).toBe(false);
    expect(hasRiteLine(state)).toBe(true);
  });

  it('on the road the writer is not told to end the beat on the pact, and the rite stays pending', async () => {
    resetWriterQueue();
    let state = await paintLive();
    const search = sceneChips(state).find((c) => c.actionId.endsWith(':search'));
    state = await resolveTurnHeadless(state, baseSettings(), search!.actionId, HEADLESS);
    state = await travelAway(state);
    expect(state.currentLocation).not.toBe(state.openingEstablishment?.instance?.placeName);
    expect(hasRiteLine(state), `HERE=${state.currentLocation}`).toBe(false);
    expect(labels(state)).not.toContain('Sign the pact');
    expect(labels(state)).not.toContain('Refuse the pact');
    expect(sceneChips(state)).toHaveLength(4);
    expect(state.openingRite?.done).toBe(false);
  });

  it('clicking Sign the pact by its action id completes the rite', async () => {
    resetWriterQueue();
    const state = await paintLive();
    const next = await resolveTurnHeadless(state, baseSettings(), 'opening:accept', HEADLESS);
    expect(next.openingRite?.done).toBe(true);
    expect(labels(next)).not.toContain('Sign the pact');
  });

  it('clicking Refuse the pact by its action id completes the rite', async () => {
    resetWriterQueue();
    const state = await paintLive();
    const next = await resolveTurnHeadless(state, baseSettings(), 'opening:refuse', HEADLESS);
    expect(next.openingRite?.done).toBe(true);
  });
});
