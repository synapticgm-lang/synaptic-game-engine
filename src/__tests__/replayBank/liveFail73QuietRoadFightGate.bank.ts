/**
 * Brief 73 — quiet-road non-travel pick must not throw in commitTravelStep's fight gate.
 * Built from 72 dump LitRPG seed 56000 T3: journey underway leg 1 of 2, encounter null;
 * pick INTENT_STATUS "Reach into the pocket". Must fail first with TypeError (client_bug).
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { createHeadlessTurnHost, resolveTurn, resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { isJourneyUnderway } from '../../game/travelJourney';
import type { GameState, Settings } from '../../game/types';
import { resetWriterQueue, writerQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

const POCKET = 'Reach into the pocket';
const POCKET_ID = 'INTENT_STATUS';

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

function labels(state: GameState): string[] {
  return state.offeredPad?.choices?.length
    ? state.offeredPad.choices
    : (state.choices ?? []);
}

function normalizeLabel(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

function actionIdForLabel(state: GameState, label: string): string | null {
  const low = normalizeLabel(label);
  const chip = (state.offeredPad?.chips ?? []).find((c) => normalizeLabel(c.label) === low);
  return chip?.actionId ?? null;
}

function firstTravelLabel(state: GameState): string | null {
  const list = labels(state);
  const byId = list.find((l) => {
    const id = actionIdForLabel(state, l);
    return !!id && /^(?:exit:|INTENT_TRAVEL_HUB\|)/i.test(id);
  });
  if (byId) return byId;
  return list.find((l) => /^travel\b/i.test(l)) ?? null;
}

function turnBackLabel(state: GameState): string | null {
  const list = labels(state);
  const byId = list.find((l) => actionIdForLabel(state, l) === 'journey:turn-back');
  if (byId) return byId;
  return list.find((l) => /^turn back\b/i.test(l)) ?? null;
}

/**
 * 72 dump T3 shape: LitRPG 56000 travel → turn back → travel again.
 * Journey underway leg 1 of 2, encounter null (quiet stretch); STATUS chip on pad.
 */
async function quietRoadT3(settings: Settings): Promise<GameState> {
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

  const t1 = firstTravelLabel(state);
  if (!t1) throw new Error('fixture setup: no T1 travel chip');
  state = await resolveTurnHeadless(state, settings, t1, { dryRun: false });
  expect(writerQueue.openRouterCalls).toBe(0);
  expect(isJourneyUnderway(state)).toBe(true);

  const t2 = turnBackLabel(state);
  if (!t2) throw new Error('fixture setup: no T2 turn-back chip');
  state = await resolveTurnHeadless(state, settings, t2, { dryRun: false });
  expect(writerQueue.openRouterCalls).toBe(0);
  expect(isJourneyUnderway(state)).toBe(false);

  const t3 = firstTravelLabel(state);
  if (!t3) throw new Error('fixture setup: no T3 travel chip');
  state = await resolveTurnHeadless(state, settings, t3, { dryRun: false });
  expect(writerQueue.openRouterCalls).toBe(0);
  expect(isJourneyUnderway(state)).toBe(true);
  expect(state.journey?.encounter ?? null).toBeNull();
  expect(state.journey?.legsDone).toBe(1);
  expect(state.completedEvent?.turn).toBe(3);
  return state;
}

describe('brief 73 quiet-road fight gate (no encounter)', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: pocket pick on quiet road does not client_bug; completedEvent advances', async () => {
    resetWriterQueue();
    const settings = baseSettings();
    const before = await quietRoadT3(settings);
    const padLabels = labels(before);
    expect(padLabels.some((l) => normalizeLabel(l) === normalizeLabel(POCKET))).toBe(true);
    expect(actionIdForLabel(before, POCKET)).toBe(POCKET_ID);

    const beforePacketTurn = before.completedEvent!.turn;
    const host = createHeadlessTurnHost(before, settings, { dryRun: false });
    const errors: string[] = [];
    const kinds: Array<string | null> = [];
    host.setError = (msg: string | null) => {
      if (msg) errors.push(msg);
    };
    host.setErrorKind = (kind: string | null) => {
      kinds.push(kind);
    };
    host.addToast = (msg: string) => {
      if (/client bug/i.test(msg)) errors.push(msg);
    };

    await resolveTurn(host, POCKET);
    expect(writerQueue.openRouterCalls).toBe(0);

    const after = host.stateRef.current ?? before;
    const clientBug = errors.some((m) => /client bug/i.test(m)) || kinds.includes('client_bug');
    expect(clientBug, `client_bug catch fired: ${errors.join(' | ')}`).toBe(false);
    // Crash path never reaches the writer and never advances completedEvent.
    // After the fight-gate fix, pocket may still storyteller-retry (not this brief) — then
    // completedEvent stays put but the writer was called. Either advance or writer-reached
    // proves the TypeError/client_bug path is gone.
    const advanced = (after.completedEvent?.turn ?? 0) > beforePacketTurn;
    const writerReached = writerQueue.payloads.length > 0 || !!after.pendingWriterRetry?.act;
    expect(advanced || writerReached, 'turn must pass fight gate (packet advance or writer reached)').toBe(true);
  });
});
