/**
 * Brief 75 — writer double must vary its body by packet and return plain repair prose.
 *
 * RED on 5a6ccd16: minimalTokenProseFromPacket reprints the same "beat landed" line when HERE
 * is looked up by kind (never matches; falls to first place:), so T3 travel and T4 pocket share
 * one body; callGmRepair also returns token JSON. GREEN after the double fix only.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as aiService from '../../game/aiService';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { mulberry32 } from '../../game/fatePick';
import { finalSceneOptions } from '../../game/finalOptions';
import { resolveOfferedChoices } from '../../game/playTranscript';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { originPad } from '../../game/rules/rpgOrigin';
import { classOfferPad } from '../../game/rules/characterClass';
import { creationChips, tabletopCreationPending } from '../../game/tabletop/creationFlow';
import type { GameState, Settings } from '../../game/types';
import { minimalTokenProseFromPacket, resetWriterQueue, writerQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

const SEED = 56000;
const TURNS = 6;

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

function offeredLabels(state: GameState): string[] {
  const setup =
    originPad(state) ?? classOfferPad(state) ?? (tabletopCreationPending(state) ? creationChips(state) : null);
  if (setup?.length) return setup;
  const raw = state.offeredPad?.choices?.length
    ? state.offeredPad.choices
    : (state.choices?.length ? state.choices : resolveOfferedChoices(state));
  return finalSceneOptions(state, raw);
}

function pickLabel(labels: string[], rng: () => number): string {
  if (!labels.length) return 'Look around';
  return labels[Math.floor(rng() * labels.length)]!;
}

describe('brief 75 writer double body + repair', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('double body at T3 and T4 differ; no committed bubble starts with {"refs; repair is plain prose', async () => {
    resetWriterQueue();
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const settings = baseSettings();
    const { state: raw } = buildNewGameState({
      bibleId: 'summoned-pact',
      characterName: 'Jax',
      seed: SEED,
      personality: 'cold-system',
      engineMode: 'litrpg',
    });
    let state = stampOpening(raw);
    const rng = mulberry32(SEED ^ 0x56a11);
    const writerBodies = new Map<number, string>();

    for (let t = 1; t <= TURNS; t++) {
      if (state.playPhase === 'ended' || state.playPhase === 'down') break;
      const labels = offeredLabels(state);
      if (!labels.length) break;
      const label = pickLabel(labels, rng);
      writerQueue.payloads = [];
      writerQueue.text = '';
      state = await resolveTurnHeadless(state, settings, label, { dryRun: false });
      const facing = writerQueue.payloads[writerQueue.payloads.length - 1];
      if (facing) {
        writerBodies.set(t, writerQueue.text || minimalTokenProseFromPacket(facing));
      }
    }

    const t3 = writerBodies.get(3);
    const t4 = writerBodies.get(4);
    expect(t3, 'writer body at turn 3').toBeTruthy();
    expect(t4, 'writer body at turn 4').toBeTruthy();
    expect(t3).not.toBe(t4);

    for (const entry of state.log ?? []) {
      if (entry.role !== 'gm') continue;
      const body = String(entry.content ?? '').trim();
      expect(body.startsWith('{"refs')).toBe(false);
    }

    const repaired = await aiService.callGmRepair(
      state,
      {
        kind: 'sentences',
        flagged: [{ sentence: 'The beat landed.', flag: 'echo' }],
        engineFact: 'HERE is the current place.',
      },
      settings,
    );
    expect(writerQueue.openRouterCalls).toBe(0);
    expect(String(repaired ?? '').trim().startsWith('{')).toBe(false);
    expect(String(repaired ?? '')).not.toMatch(/"refs"\s*:/);
  });
});
