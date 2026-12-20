/**
 * Queue j job j6 — D-143: each step of the LitRPG opening quest completes only on
 * an action that matches that step, not all steps on one "Search the area" turn.
 * Live path: paintLiveOpeningPage and resolveTurnHeadless.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { getCampaignBibleById } from '@/data/campaigns';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState } from '../../game/fateAutoplay';
import { mockLiveOpeningStructuredReply } from '../../game/liveOpening';
import { resolveOpeningHookPick } from '../../game/openingEstablishment';
import { attachOpeningInstance, snapshotFromPickedHook } from '../../game/openingInstance';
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

function journal(state: GameState) {
  return (state.quests ?? []).find((q) => q.id === 'opening-live-journal');
}

function steps(state: GameState): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const o of journal(state)?.objectives ?? []) out[o.description] = o.completed;
  return out;
}

describe('j6 D-143 LitRPG opening quest steps', () => {
  beforeAll(() => installNodeShims());

  it('one Search the area completes only Get your bearings', async () => {
    resetWriterQueue();
    const state = await paintLive();
    expect(steps(state)).toEqual({
      'Get your bearings in Selkham Foundation': false,
      'Read what the panel shows': false,
      'Stand alone at Selkham Foundation': false,
    });
    const search = (state.offeredPad?.chips ?? []).find((c) => c.actionId.endsWith(':search'));
    expect(search).toBeTruthy();
    const next = await resolveTurnHeadless(state, baseSettings(), search!.actionId, HEADLESS);
    expect(steps(next)).toEqual({
      'Get your bearings in Selkham Foundation': true,
      'Read what the panel shows': false,
      'Stand alone at Selkham Foundation': false,
    });
    expect(journal(next)?.status).toBe('active');
  });

  it('reading the System panel completes Read what the panel shows', async () => {
    resetWriterQueue();
    const state = await paintLive();
    const panel = (state.offeredPad?.chips ?? []).find((c) => c.actionId === 'INTENT_STATUS');
    expect(panel).toBeTruthy();
    const next = await resolveTurnHeadless(state, baseSettings(), panel!.actionId, HEADLESS);
    expect(steps(next)).toEqual({
      'Get your bearings in Selkham Foundation': false,
      'Read what the panel shows': true,
      'Stand alone at Selkham Foundation': false,
    });
  });

  it('choosing the Stand alone step completes only that step', async () => {
    resetWriterQueue();
    const state = await paintLive();
    const next = await resolveTurnHeadless(state, baseSettings(), 'Stand alone at Selkham Foundation', { ...HEADLESS, typed: true });
    expect(steps(next)).toEqual({
      'Get your bearings in Selkham Foundation': false,
      'Read what the panel shows': false,
      'Stand alone at Selkham Foundation': true,
    });
  });

  it('each step done by its own action completes the opening journal', async () => {
    resetWriterQueue();
    let state = await paintLive();
    const search = (state.offeredPad?.chips ?? []).find((c) => c.actionId.endsWith(':search'));
    state = await resolveTurnHeadless(state, baseSettings(), search!.actionId, HEADLESS);
    state = await resolveTurnHeadless(state, baseSettings(), 'INTENT_STATUS', HEADLESS);
    state = await resolveTurnHeadless(state, baseSettings(), 'Stand alone at Selkham Foundation', { ...HEADLESS, typed: true });
    expect(steps(state)).toEqual({
      'Get your bearings in Selkham Foundation': true,
      'Read what the panel shows': true,
      'Stand alone at Selkham Foundation': true,
    });
    expect(journal(state)?.status).toBe('completed');
    expect((state.offeredPad?.chips ?? []).filter((c) => c.kind !== 'system')).toHaveLength(4);
  });
});
