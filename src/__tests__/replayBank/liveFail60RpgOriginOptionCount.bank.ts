/**
 * Brief 60 — RPG seed 56001 turn 1 Origin: Acolyte (59 walk STOP).
 * Must fail before the setup-predicate fix (stale-pad option-count got 5 want 4);
 * must pass after: origin pick is setup (not scene count), first scene pad is exactly 4.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { finalSceneOptions, isSetupOption, sceneOptionCount } from '../../game/finalOptions';
import { resolveOfferedChoices } from '../../game/playTranscript';
import { ORIGIN_QUICK_START_CHIP, originPad } from '../../game/rules/rpgOrigin';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import type { GameState, Settings } from '../../game/types';
import {
  checkWalkInvariants,
  type WalkTurnSnapshot,
} from './randomWalkInvariants';
import { resetWriterQueue, writerQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

const ORIGIN = 'Origin: Acolyte';
const SEED = 56001;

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

/** Same start path as randomWalk.bank.ts for RPG seed 56001. */
function rpgSeed56001Opening(): GameState {
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const { state: raw } = buildNewGameState({
    bibleId: 'salt-road-heist',
    characterName: 'Jax',
    seed: SEED,
    personality: 'cold-system',
    engineMode: 'rpg',
  });
  return stampOpening(raw);
}

function offeredLabels(state: GameState): string[] {
  const setup = originPad(state);
  if (setup?.length) return setup;
  const raw = state.offeredPad?.choices?.length
    ? state.offeredPad.choices
    : (state.choices?.length ? state.choices : resolveOfferedChoices(state));
  return finalSceneOptions(state, raw);
}

function chipActionIds(state: GameState, labels: string[]): string[] {
  const chips = state.offeredPad?.chips ?? [];
  const byLabel = new Map(chips.map((c) => [c.label.replace(/\s+/g, ' ').trim().toLowerCase(), c.actionId]));
  return labels
    .map((l) => byLabel.get(l.replace(/\s+/g, ' ').trim().toLowerCase()) ?? l)
    .filter(Boolean);
}

describe('brief 60 RPG origin pick is not scene option-count (seed 56001)', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('Origin: Acolyte stale-pad check skips option-count; first scene pad is exactly 4', async () => {
    resetWriterQueue();
    const before = rpgSeed56001Opening();
    const labels = offeredLabels(before);
    expect(labels.some((l) => l.replace(/\s+/g, ' ').trim().toLowerCase() === ORIGIN.toLowerCase())).toBe(true);
    // Origin row is every SRD background + Quick start (five by design — not a scene pad).
    expect(labels).toHaveLength(5);
    expect(labels.every((l) => /^Origin:/i.test(l) || l === ORIGIN_QUICK_START_CHIP)).toBe(true);
    expect(isSetupOption(before, ORIGIN)).toBe(true);

    const beforeChipIds = chipActionIds(before, labels);
    expect(beforeChipIds).toHaveLength(5);

    const settings = baseSettings();
    const after = await resolveTurnHeadless(before, settings, ORIGIN, { dryRun: false });
    expect(writerQueue.openRouterCalls).toBe(0);
    expect(after.character?.origin).toBe('acolyte');
    expect(originPad(after)).toBeNull();

    // Walk path: staleSnap reuses after-state with the before (origin) pad ids.
    const afterLabels = offeredLabels(after);
    const afterChipIds = chipActionIds(after, afterLabels);
    const snap: WalkTurnSnapshot = {
      mode: 'rpg',
      seed: SEED,
      turn: 1,
      pickedActionId: after.completedEvent?.actionId ?? ORIGIN,
      pickedLabel: ORIGIN,
      chipActionIds: afterChipIds,
      packet: after.completedEvent ?? null,
      writerFacing: '',
      storyText: '',
      systemLog: [],
      state: after,
      prevChipActionIds: null,
      prevPacketKey: null,
      stateChanged: true,
    };
    const staleSnap: WalkTurnSnapshot = {
      ...snap,
      chipActionIds: beforeChipIds,
    };

    // Before the fix: isSetupOption(after, ORIGIN) was false → option-count got 5 want 4.
    expect(isSetupOption(after, ORIGIN)).toBe(true);
    expect(checkWalkInvariants(staleSnap)).toBeNull();
    expect(checkWalkInvariants(snap)).toBeNull();

    // First scene pad after settle is exactly 4 (sceneOptionCount for RPG).
    expect(afterLabels.every((l) => !/^Origin:/i.test(l) && l !== ORIGIN_QUICK_START_CHIP)).toBe(true);
    expect(afterLabels).toHaveLength(sceneOptionCount('rpg'));
  });
});
