/**
 * Brief 78 fault D2 — the walk's writer double builds its line from packet metadata that repeats across turns.
 * `minimalTokenProseFromPacket` wrote `The beat landed at @tN (ACTION ID | Outcome | TARGET IDS).`; the fact gate
 * cuts the id pieces and keeps the tail `| place:On the road between places).` — the TARGET IDS value, the same on
 * every turn at one place. Two picks there (Search, then Look around) leave the same page, so brief 49's exact
 * reprint check refuses the second and the walk stops on Try again (default walk: LitRPG 56000 T13 Wait).
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { mulberry32 } from '../../game/fatePick';
import { isStorytellerRetryPage } from '../../game/openingWriterNotes';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { pinDice } from '../../game/seededRng';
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

function chipFor(state: GameState, match: (actionId: string) => boolean) {
  const chip = (state.offeredPad?.chips ?? []).find((c) => match(c.actionId ?? ''));
  if (!chip) throw new Error(`fixture setup: no chip on ${JSON.stringify(state.offeredPad?.chips?.map((c) => c.actionId))}`);
  return chip;
}

describe('brief 78 fault D2 — writer double does not repeat a page across turns', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: LitRPG 56000 Search then Look around on the road both commit a new page', async () => {
    resetWriterQueue();
    pinDice(mulberry32(56000));
    const settings = {
      ...createDefaultSettings(),
      subscriptionTier: 'free',
      classicMemorableImages: false,
      visualMode: 'classic',
    } as Settings;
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
    state = await resolveTurnHeadless(state, settings, chipFor(state, (a) => a === 'exit:sp-hub-cathedral-close:travel').label, { dryRun: false });
    state = await resolveTurnHeadless(state, settings, chipFor(state, (a) => a.endsWith(':search')).label, { dryRun: false });
    expect(isStorytellerRetryPage(state), 'search turn').toBe(false);
    const searchPage = [...(state.log ?? [])].reverse().find((e) => e.role === 'gm')?.content ?? '';
    state = await resolveTurnHeadless(state, settings, chipFor(state, (a) => a === 'INTENT_LOOK_AROUND').label, { dryRun: false });
    const lookPage = [...(state.log ?? [])].reverse().find((e) => e.role === 'gm')?.content ?? '';
    expect(writerQueue.openRouterCalls).toBe(0);
    expect(isStorytellerRetryPage(state), `look page: ${lookPage} | search page: ${searchPage}`).toBe(false);
    expect(lookPage).not.toBe(searchPage);
  });
});
