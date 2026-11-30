/**
 * Brief 57 — LitRPG seed 56000 turn 1 "Search the area" (56 walk STOP).
 * Must fail before the opening-pad fix (missing action id / Try again);
 * must pass after: real Search action id, packet invariants ok, searchFound set.
 *
 * Brief 59 — same host: every searchFound id must exist in post-commit state
 * (or honest found-nothing). Must fail before the kit-id / inventory fix.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import {
  buildCompletedEventPacket,
  checkPacketInvariants,
  resolveActionIdFromState,
  storyChipTargetsAreReal,
  targetIdExistsInState,
  verbFromActionId,
} from '../../game/completedEventPacket';
import { PACKET_INVARIANT_RETRY_MESSAGE } from '../../game/openingWriterNotes';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import type { GameState, Settings } from '../../game/types';
import { resetWriterQueue, writerQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

const SEARCH = 'Search the area';
const SEED = 56000;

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

/** Same start path as randomWalk.bank.ts for LitRPG seed 56000. */
function litrpgSeed56000Opening(): GameState {
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const { state: raw } = buildNewGameState({
    bibleId: 'summoned-pact',
    characterName: 'Jax',
    seed: SEED,
    personality: 'cold-system',
    engineMode: 'litrpg',
  });
  return stampOpening(raw);
}

describe('brief 57 opening Search chip needs action ids (seed 56000)', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('opening pad chips are real union verbs with targets; Search pick does not fail loud', async () => {
    resetWriterQueue();
    const state = litrpgSeed56000Opening();
    const labels = state.offeredPad?.choices?.length
      ? state.offeredPad.choices
      : (state.choices ?? []);
    expect(labels.some((l) => l.replace(/\s+/g, ' ').trim().toLowerCase() === SEARCH.toLowerCase())).toBe(true);

    // Walk path: stampOpening must already leave offeredPad.chips filled (not empty labels).
    const chips = state.offeredPad?.chips ?? [];
    expect(chips.length).toBeGreaterThan(0);
    for (const chip of chips) {
      expect(verbFromActionId(chip.actionId), `verb for ${chip.label}`).toBeTruthy();
      expect(
        storyChipTargetsAreReal(state, chip.actionId, chip.entityId),
        `targets for ${chip.label} / ${chip.actionId}`,
      ).toBe(true);
    }

    const searchChip = chips.find(
      (c) => (c.label ?? '').replace(/\s+/g, ' ').trim().toLowerCase() === SEARCH.toLowerCase(),
    );
    expect(searchChip?.actionId).toBeTruthy();
    expect(verbFromActionId(searchChip!.actionId)).toBe('inspected');
    expect(searchChip!.actionId).toMatch(/:search$/i);

    const actionId = resolveActionIdFromState(state, SEARCH);
    expect(actionId).toBe(searchChip!.actionId);

    const beforePacket = buildCompletedEventPacket(state, SEARCH);
    expect(beforePacket.actionId).toBe(actionId);
    expect(checkPacketInvariants(state, beforePacket)).toBeNull();

    const settings = baseSettings();
    const after = await resolveTurnHeadless(state, settings, SEARCH, { dryRun: false });
    expect(writerQueue.openRouterCalls).toBe(0);

    const lastGm = [...(after.log ?? [])].reverse().find((e) => e.role === 'gm');
    expect(lastGm?.content).not.toBe(PACKET_INVARIANT_RETRY_MESSAGE);
    expect(lastGm?.content).not.toMatch(/something backfired/i);

    const packet = after.completedEvent ?? buildCompletedEventPacket(after, SEARCH);
    expect(packet.actionId).toBeTruthy();
    expect(verbFromActionId(packet.actionId)).toBe('inspected');
    expect(checkPacketInvariants(after, packet)).toBeNull();
    // Brief 51 / walk invariant — Search commits found ids or found-nothing on the fact sheet.
    const sf = packet.factSheet?.searchFound;
    expect(sf).toBeTruthy();
    expect(sf!.nothing === true || Array.isArray(sf!.ids)).toBe(true);
  });
});

describe('brief 59 search found ids must exist in state (seed 56000)', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('every searchFound id exists in post-commit state (or found-nothing)', async () => {
    resetWriterQueue();
    const state = litrpgSeed56000Opening();
    const settings = baseSettings();
    const after = await resolveTurnHeadless(state, settings, SEARCH, { dryRun: false });
    expect(writerQueue.openRouterCalls).toBe(0);

    const packet = after.completedEvent ?? buildCompletedEventPacket(after, SEARCH);
    const sf = packet.factSheet?.searchFound;
    expect(sf).toBeTruthy();
    if (sf!.nothing) {
      expect(sf!.ids ?? []).toEqual([]);
      return;
    }
    expect((sf!.ids ?? []).length).toBeGreaterThan(0);
    for (const id of sf!.ids) {
      expect(targetIdExistsInState(after, id), `id-not-in-state:${id}`).toBe(true);
      // Same id on the inventory (or loose-item) record — not a second kit: slug beside loot.
      const inInv = (after.inventory ?? []).some((it) => it.id === id);
      const dungeon = after.activeDungeon;
      const inLoose = !!dungeon?.nodes?.some((n) =>
        (n.hidden?.looseItems ?? []).some(
          (l) => l.id === id || l.item?.id === id || l.inventoryItemId === id,
        ),
      );
      expect(inInv || inLoose, `stored-under:${id}`).toBe(true);
    }
  });
});
