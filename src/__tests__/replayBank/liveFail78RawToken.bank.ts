/**
 * Brief 78 fault B — a raw `@t?` reached the page (real-writer RPG 56001 T3, 78v-real-prose-walk.md).
 * The writer's action line carried `@t?` twice; no REF ENUM row is `t?`, so the marker must never
 * print. State: RPG seed 56001 Quick start → Search → Travel toward Consul Caravan Camp, with the
 * recorded raw writer body for that turn.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { ORIGIN_QUICK_START_CHIP } from '../../game/rules/rpgOrigin';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import type { Settings } from '../../game/types';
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

const RECORDED_ENUM = [
  't1  place:salt-road-waystation  place  "Salt Road Waystation"',
  't2  place:consul-caravan-camp  place  "Consul Caravan Camp"',
  't3  here  place  "the back streets"',
  't4  kit:road-clothes  kit  "road clothes"',
].join('\n');

const RECORDED_BODY = JSON.stringify({
  lines: [
    { fn: 'place', speaker_tok: null, text: '@t3 ran tight and shadowed on both sides. @t1 sat somewhere behind Jax, and @t2 waited somewhere ahead in the dark.' },
    { fn: 'action', speaker_tok: null, text: 'Jax set out from @t1 with @t4 on their back and the @t? crew token and longsword stowed in their kit, moving off the @t? road toward @t2.' },
    { fn: 'react', speaker_tok: null, text: "The @t3 gave nothing back but the soft scuff of Jax's own boots and the low creak of shuttered fronts." },
    { fn: 'hook', speaker_tok: null, text: 'Ahead, a fallen sign leaned against a doorway, and beyond it the @t3 bent on past dark windows.' },
  ],
  newPlaces: [],
  proposals: [],
  refs: [
    { id: 'place:salt-road-waystation', tok: 't1', use: 'place' },
    { id: 'place:consul-caravan-camp', tok: 't2', use: 'place' },
    { id: 'here', tok: 't3', use: 'place' },
    { id: 'kit:road-clothes', tok: 't4', use: 'worn' },
  ],
});

describe('brief 78 fault B — a marker that is not a REF ENUM row never prints', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: RPG 56001 T3 travel with the recorded `@t?` body paints no @t marker', async () => {
    resetWriterQueue();
    const settings = baseSettings();
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const { state: raw } = buildNewGameState({
      bibleId: 'salt-road-heist',
      characterName: 'Jax',
      seed: 56001,
      personality: 'cold-system',
      engineMode: 'rpg',
    });
    let state = stampOpening(raw);
    state = await resolveTurnHeadless(state, settings, ORIGIN_QUICK_START_CHIP, { dryRun: false });
    const search = (state.offeredPad?.chips ?? []).find((c) => /^object:place:.+:search$/.test(c.actionId));
    if (!search) throw new Error(`fixture setup: no search chip ${JSON.stringify(state.offeredPad?.chips)}`);
    state = await resolveTurnHeadless(state, settings, search.label, { dryRun: false });
    const travel = (state.offeredPad?.chips ?? []).find((c) => c.label === 'Travel toward Consul Caravan Camp');
    if (!travel) throw new Error(`fixture setup: no Consul Caravan Camp travel chip ${JSON.stringify(state.offeredPad?.chips)}`);

    writerQueue.text = RECORDED_BODY;
    writerQueue.recordedPacket = RECORDED_ENUM;
    const logBefore = state.log?.length ?? 0;
    state = await resolveTurnHeadless(state, settings, travel.label, { dryRun: false });
    expect(writerQueue.openRouterCalls).toBe(0);

    const gm = (state.log ?? []).slice(logBefore).filter((e) => e?.role === 'gm').map((e) => String(e.content ?? ''));
    const book = gm.join('\n');
    expect(book.trim().length, 'fixture setup: a GM page was committed').toBeGreaterThan(0);
    expect(book, book).not.toMatch(/@t/);
  });
});
