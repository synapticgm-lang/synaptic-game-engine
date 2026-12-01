/**
 * Brief 62 — DnD seed 56002 turn 1 opening Ask (61 walk STOP).
 * Walk path: buildNewGameState(tabletopCreation) + stampOpening + resolveTurnHeadless.
 * Before the cover-Ask affordance fix: bare "Ask what they want" had no chip →
 * packet-action / storyteller-retry-after-pick (or missing-action-id).
 * After: no bare Ask; every opening label is a real chip; a person Ask/Talk pick
 * (when CAST affords one) builds an honest packet with no Try again.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import {
  buildCompletedEventPacket,
  checkPacketInvariants,
  resolveActionIdFromState,
  storyChipTargetsAreReal,
  verbFromActionId,
} from '../../game/completedEventPacket';
import { isStorytellerRetryPage, PACKET_INVARIANT_RETRY_MESSAGE } from '../../game/openingWriterNotes';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import type { GameState, Settings } from '../../game/types';
import { resetWriterQueue, writerQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

const SEED = 56002;
const BARE_ASK = 'Ask what they want';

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

/** Same start path as randomWalk.bank.ts for DnD seed 56002. */
function dndSeed56002Opening(): GameState {
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const { state: raw } = buildNewGameState({
    bibleId: 'cursed-keep',
    characterName: 'Jax',
    seed: SEED,
    personality: 'chilled-gm',
    engineMode: 'dnd',
    tabletopCreation: true,
  });
  return stampOpening(raw);
}

function padLabels(state: GameState): string[] {
  return state.offeredPad?.choices?.length
    ? state.offeredPad.choices
    : (state.choices ?? []);
}

function isPersonAskOrTalk(chip: { label: string; actionId: string }): boolean {
  const id = chip.actionId;
  if (id.startsWith('person:') && (id.endsWith(':talk') || id.endsWith(':agenda'))) return true;
  const low = chip.label.replace(/\s+/g, ' ').trim().toLowerCase();
  return /^talk to\b/.test(low) || /^ask\b/.test(low);
}

describe('brief 62 DnD opening Ask needs person action id (seed 56002)', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('opening pad has no bare Ask; person Ask/Talk (if any) does not fail loud', async () => {
    resetWriterQueue();
    const state = dndSeed56002Opening();
    const labels = padLabels(state);
    expect(labels.length).toBeGreaterThan(0);

    // Walk STOP shape: bare Ask with no chip must not remain pickable.
    expect(
      labels.some((l) => l.replace(/\s+/g, ' ').trim().toLowerCase() === BARE_ASK.toLowerCase()),
      'no bare Ask what they want on stampOpening pad',
    ).toBe(false);

    const chips = state.offeredPad?.chips ?? [];
    expect(chips.length).toBeGreaterThan(0);
    expect(chips.length).toBe(labels.length);
    for (const label of labels) {
      const low = label.replace(/\s+/g, ' ').trim().toLowerCase();
      const chip = chips.find((c) => (c.label ?? '').replace(/\s+/g, ' ').trim().toLowerCase() === low);
      expect(chip, `chip for ${label}`).toBeTruthy();
      expect(verbFromActionId(chip!.actionId), `verb for ${label}`).toBeTruthy();
      expect(chip!.actionId.startsWith('label:'), `no label: stamp on ${label}`).toBe(false);
      expect(
        storyChipTargetsAreReal(state, chip!.actionId, chip!.entityId),
        `targets for ${label} / ${chip!.actionId}`,
      ).toBe(true);
    }

    const personChip = chips.find((c) => isPersonAskOrTalk(c));
    const pick = personChip?.label ?? labels[0]!;
    const actionId = resolveActionIdFromState(state, pick);
    expect(actionId).toBeTruthy();
    expect(verbFromActionId(actionId!)).toBeTruthy();

    const beforePacket = buildCompletedEventPacket(state, pick);
    expect(beforePacket.actionId).toBe(actionId);
    expect(checkPacketInvariants(state, beforePacket)).toBeNull();

    const settings = baseSettings();
    const after = await resolveTurnHeadless(state, settings, pick, { dryRun: false });
    expect(writerQueue.openRouterCalls).toBe(0);

    expect(isStorytellerRetryPage(after)).toBe(false);
    expect(after.pendingWriterRetry?.act).toBeFalsy();
    const lastGm = [...(after.log ?? [])].reverse().find((e) => e.role === 'gm');
    expect(lastGm?.content).not.toBe(PACKET_INVARIANT_RETRY_MESSAGE);
    expect(lastGm?.content).not.toMatch(/something backfired/i);

    const packet = after.completedEvent ?? buildCompletedEventPacket(after, pick);
    expect(packet.actionId).toBeTruthy();
    expect(verbFromActionId(packet.actionId)).toBeTruthy();
    expect(checkPacketInvariants(after, packet)).toBeNull();

    if (personChip) {
      expect(packet.actionId.startsWith('person:')).toBe(true);
      expect(
        packet.actionId.endsWith(':talk') || packet.actionId.endsWith(':agenda'),
      ).toBe(true);
      expect((packet.targetIds ?? []).length + (personChip.entityId ? 1 : 0)).toBeGreaterThan(0);
      expect(storyChipTargetsAreReal(after, packet.actionId, personChip.entityId)).toBe(true);
    }
  });
});
