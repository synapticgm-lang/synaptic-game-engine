/**
 * Brief 78 fault C — ledger-bound names are blanked in place on turns 1–2.
 * Built from the 78v real walk, LitRPG 56000 T1 `Travel toward Cathedral Close`: the writer's action line
 * named Cathedral Close (REF ENUM t1, bound as `place`), and the book printed `started walking toward.`
 * `stripOpeningInventQuota` (via `classifyOpeningContinue`, resolveTurn after the fact gate) treats every
 * Title-Case name off `pointerCardAllowlist` as invented on turns 1–2, and that allowlist never read the
 * REF ENUM the packet handed the writer. The body below is the recorded call 1 reply.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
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

const RECORDED_ENUM = [
  't1  place:cathedral-close  place  "Cathedral Close"',
  't2  here  place  "the back streets"',
  't3  kit:the-clothes-you-had-on-when-the-light-to  kit  "clothes"',
].join('\n');

const RECORDED_BODY = JSON.stringify({
  lines: [
    { fn: 'place', speaker_tok: null, text: 'The back streets were narrow and worn, with old stone walls on both sides. Weeds pushed up through the cracks in the ground.' },
    { fn: 'action', speaker_tok: null, text: 'Jax turned away from the spot where a building used to stand and started walking toward Cathedral Close. The street bent and leaned, and the stones felt rough under their feet.' },
    { fn: 'react', speaker_tok: null, text: 'Nothing moved on the road. No doors opened. No one called out.' },
    { fn: 'hook', speaker_tok: null, text: 'Ahead, where the street opened into a wider square, the shape of a tall building rose against the gray sky.' },
  ],
  newPlaces: [],
  proposals: [],
  refs: [
    { id: 'here', tok: 't2', use: 'place' },
    { id: 'place:cathedral-close', tok: 't1', use: 'place' },
    { id: 'kit:the-clothes-you-had-on-when-the-light-to', tok: 't3', use: 'worn' },
  ],
});

describe('brief 78 fault C — a REF ENUM name the writer was handed is not erased on turns 1–2', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: LitRPG 56000 T1 travel keeps "walking toward Cathedral Close" in the writer sentence', async () => {
    resetWriterQueue();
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
    const chip = (state.offeredPad?.chips ?? []).find((c) => c.actionId === 'exit:sp-hub-cathedral-close:travel');
    if (!chip) throw new Error(`fixture setup: no Cathedral Close exit on ${JSON.stringify(state.offeredPad?.chips)}`);
    writerQueue.text = RECORDED_BODY;
    writerQueue.recordedPacket = RECORDED_ENUM;
    state = await resolveTurnHeadless(state, settings, chip.label, { dryRun: false });
    expect(writerQueue.openRouterCalls).toBe(0);
    const book = [...(state.log ?? [])].reverse().find((e) => e.role === 'gm')?.content ?? '';
    expect(book, book).toContain('started walking toward Cathedral Close');
    expect(book, book).not.toMatch(/\btoward\s*[.,]/);
  });
});
