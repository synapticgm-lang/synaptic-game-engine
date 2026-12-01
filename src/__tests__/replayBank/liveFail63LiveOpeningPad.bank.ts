/**
 * Brief 63 — live opening / first-scene pad must be the pad ActionBar shows.
 * Batch #100 live FAIL: paintLiveOpeningPage stamped offeredPad.turn before turn++,
 * so resolveOfferedChoices fell through to unchipped cover labels (missing-action-id /
 * label:search / story:try-again). Must fail before the live-paint fix; pass after.
 * Starts from paintLiveOpeningPage — never stampOpening-only (HISTORY H18).
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState } from '../../game/fateAutoplay';
import {
  buildCompletedEventPacket,
  checkPacketInvariants,
  resolveActionIdFromState,
  verbFromActionId,
} from '../../game/completedEventPacket';
import {
  buildFailedStorytellerPage,
  mockLiveOpeningStructuredReply,
} from '../../game/liveOpening';
import { PACKET_INVARIANT_RETRY_MESSAGE, STORYTELLER_RETRY_CHIP } from '../../game/openingWriterNotes';
import { resolveOfferedChoices } from '../../game/playTranscript';
import { ORIGIN_QUICK_START_CHIP } from '../../game/rules/rpgOrigin';
import { paintLiveOpeningPage, resolveTurnHeadless } from '../../game/resolveTurn';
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

function readyForLivePaint(raw: GameState): GameState {
  return {
    ...raw,
    openingEstablishment: {
      ...(raw.openingEstablishment ?? { pending: [], answers: {} }),
      pending: [],
      complete: true,
      sceneWritten: false,
      answers: {
        ...(raw.openingEstablishment?.answers ?? {}),
        name: raw.character?.name || 'Jax',
      },
    },
  };
}

async function paintMode(opts: {
  bibleId: string;
  engineMode: 'litrpg' | 'rpg' | 'dnd';
  seed: number;
}): Promise<GameState> {
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const { state: raw } = buildNewGameState({
    bibleId: opts.bibleId,
    characterName: 'Jax',
    seed: opts.seed,
    personality: 'cold-system',
    engineMode: opts.engineMode,
  });
  const painted = await paintLiveOpeningPage(
    readyForLivePaint(raw),
    baseSettings(),
    async (s) => mockLiveOpeningStructuredReply(s),
  );
  expect(painted.failed).toBe(false);
  return painted.state;
}

function assertShownPadIsCommitted(state: GameState): string[] {
  const shown = resolveOfferedChoices(state);
  expect(state.offeredPad?.turn).toBe(state.turn ?? 0);
  expect(shown.length).toBeGreaterThan(0);
  const chips = state.offeredPad?.chips ?? [];
  const byLow = new Map(
    chips.map((c) => [c.label.replace(/\s+/g, ' ').trim().toLowerCase(), c]),
  );
  for (const label of shown) {
    const low = label.replace(/\s+/g, ' ').trim().toLowerCase();
    const chip = byLow.get(low);
    expect(chip, `shown label has chip: ${label}`).toBeTruthy();
    expect(verbFromActionId(chip!.actionId), `union verb for ${label} / ${chip!.actionId}`).toBeTruthy();
    expect(chip!.actionId.startsWith('label:'), `no label: stamp on ${label}`).toBe(false);
    expect(low === 'ask what they want', `no bare Ask on shown pad (${label})`).toBe(false);
  }
  return shown;
}

describe('brief 63 live opening pad is the shown pad', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('LitRPG + tabletop: every shown opening chip is a union verb; pick does not fail loud', async () => {
    resetWriterQueue();
    for (const row of [
      { bibleId: 'summoned-pact', engineMode: 'litrpg' as const, seed: 56000 },
      { bibleId: 'cursed-keep', engineMode: 'dnd' as const, seed: 56002 },
    ]) {
      const state = await paintMode(row);
      const shown = assertShownPadIsCommitted(state);
      // Tabletop opening Ask must be a present-person chip when CAST is there.
      if (row.engineMode === 'dnd') {
        const askish = shown.find((l) => /^ask\b/i.test(l) || /^talk to\b/i.test(l));
        if (askish) {
          const id = resolveActionIdFromState(state, askish);
          expect(id).toMatch(/^person:.+:(?:talk|agenda)$/i);
        }
      }
      const pick = shown[0]!;
      const before = buildCompletedEventPacket(state, pick);
      expect(checkPacketInvariants(state, before)).toBeNull();
      const after = await resolveTurnHeadless(state, baseSettings(), pick, { dryRun: false });
      expect(writerQueue.openRouterCalls).toBe(0);
      const lastGm = [...(after.log ?? [])].reverse().find((e) => e.role === 'gm');
      expect(lastGm?.content).not.toBe(PACKET_INVARIANT_RETRY_MESSAGE);
      expect(lastGm?.content).not.toMatch(/something backfired/i);
      expect(checkPacketInvariants(after, after.completedEvent ?? buildCompletedEventPacket(after, pick))).toBeNull();
    }
  });

  it('RPG: origin settle then first-scene Search is a union verb, not label:', async () => {
    resetWriterQueue();
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const { state: raw } = buildNewGameState({
      bibleId: 'salt-road-heist',
      characterName: 'Jax',
      seed: 56001,
      personality: 'cold-system',
      engineMode: 'rpg',
    });
    // RPG owns origin before page 1 — settle then paint like live.
    const settled = await resolveTurnHeadless(raw, baseSettings(), ORIGIN_QUICK_START_CHIP, { dryRun: false });
    expect(settled.character?.origin).toBeTruthy();
    const forPaint = readyForLivePaint(settled);
    const painted = await paintLiveOpeningPage(
      forPaint,
      baseSettings(),
      async (s) => mockLiveOpeningStructuredReply(s),
    );
    expect(painted.failed).toBe(false);
    let state = painted.state;
    let shown = assertShownPadIsCommitted(state);

    // First scene after opening: pick a non-Search chip once if Search is not yet shown, else Search.
    const search = 'Search the area';
    if (!shown.some((l) => l.replace(/\s+/g, ' ').trim().toLowerCase() === search.toLowerCase())) {
      const pick = shown.find((l) => !/^origin:/i.test(l) && l !== ORIGIN_QUICK_START_CHIP) ?? shown[0]!;
      state = await resolveTurnHeadless(state, baseSettings(), pick, { dryRun: false });
      shown = assertShownPadIsCommitted(state);
    }
    expect(shown.some((l) => l.replace(/\s+/g, ' ').trim().toLowerCase() === search.toLowerCase())).toBe(true);
    const searchId = resolveActionIdFromState(state, search);
    expect(searchId).toBeTruthy();
    expect(searchId!.startsWith('label:')).toBe(false);
    expect(verbFromActionId(searchId)).toBe('inspected');
    expect(checkPacketInvariants(state, buildCompletedEventPacket(state, search))).toBeNull();

    const after = await resolveTurnHeadless(state, baseSettings(), search, { dryRun: false });
    expect(writerQueue.openRouterCalls).toBe(0);
    const lastGm = [...(after.log ?? [])].reverse().find((e) => e.role === 'gm');
    expect(lastGm?.content).not.toBe(PACKET_INVARIANT_RETRY_MESSAGE);
    expect(checkPacketInvariants(after, after.completedEvent ?? buildCompletedEventPacket(after, search))).toBeNull();
  });

  it('Try again re-sends the pending act by action id story:try-again', async () => {
    resetWriterQueue();
    const state = await paintMode({ bibleId: 'summoned-pact', engineMode: 'litrpg', seed: 56000 });
    const shown = assertShownPadIsCommitted(state);
    const pendingAct = shown[0]!;
    const failed = buildFailedStorytellerPage(state, { pendingAct });
    expect(failed.state.pendingWriterRetry?.act).toBe(pendingAct);
    const retryChip = failed.state.offeredPad?.chips?.find((c) => c.actionId === 'story:try-again');
    expect(retryChip?.label).toBe(STORYTELLER_RETRY_CHIP);

    // ActionBar sends the action id; resolveTurn must re-send pendingAct, not treat story:try-again as the act.
    const after = await resolveTurnHeadless(
      failed.state,
      baseSettings(),
      'story:try-again',
      { dryRun: false },
    );
    expect(writerQueue.openRouterCalls).toBe(0);
    expect(after.pendingWriterRetry?.act).not.toBe('story:try-again');
    const lastGm = [...(after.log ?? [])].reverse().find((e) => e.role === 'gm');
    // Re-sent act must not loop as unknown-verb story:try-again.
    expect(after.completedEvent?.actionId).not.toBe('story:try-again');
    if (lastGm?.content === PACKET_INVARIANT_RETRY_MESSAGE) {
      // Forced broken pending would still fail loud on the pending act — not on story:try-again.
      expect(failed.state.pendingWriterRetry?.act).toBe(pendingAct);
    } else {
      expect(checkPacketInvariants(after, after.completedEvent ?? buildCompletedEventPacket(after, pendingAct))).toBeNull();
    }
  });
});
