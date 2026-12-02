/**
 * Brief 79 fault J — the opening invent quota hollows writer lines on turns 1–2.
 * Built from the 79v real walk, DnD cursed-keep 56002 T1 `Travel toward Greyhollow Inn`: the writer wrote
 * "by the Toll Stone a cookfire burned" and "a woman named Sorrel Dale stood waiting to trade"; the book printed
 * "by the a cookfire burned" and "a woman named stood waiting to trade". The line gate kept both lines, then
 * `stripOpeningInventQuota` (via `classifyOpeningContinue`, resolveTurn after the fact gate) cut only the names.
 * A line is kept whole or dropped whole. The body below is the recorded call 1 reply.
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

const RECORDED_LINES = [
  'Jax walked out from the keep gate.',
  'They set off along the open road, spear in hand, heading for Greyhollow Inn.',
  'The road rolled on, and by the Toll Stone a cookfire burned.',
  'There were five people gathered there, and a woman named Sorrel Dale stood waiting to trade.',
];

const RECORDED_BODY = JSON.stringify({
  lines: RECORDED_LINES.map((text, i) => ({ fn: ['place', 'action', 'react', 'hook'][i], speaker_tok: null, text })),
  newPlaces: [],
  refs: [
    { id: 'place:keep-gate', tok: 't1', use: 'place' },
    { id: 'place:greyhollow-inn', tok: 't2', use: 'place' },
    { id: 'here', tok: 't3', use: 'place' },
  ],
});

describe('brief 79 fault J — the opening quota never hollows a line', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: DnD 56002 T1 keeps each writer line whole or drops it whole', async () => {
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
      bibleId: 'cursed-keep',
      characterName: 'Jax',
      seed: 56002,
      personality: 'chilled-gm',
      engineMode: 'dnd',
      tabletopCreation: true,
    });
    let state = stampOpening(raw);
    const chip = (state.offeredPad?.chips ?? []).find((c) => c.actionId === 'exit:ck-hub-inn:travel');
    if (!chip) throw new Error(`fixture setup: no Greyhollow Inn exit on ${JSON.stringify(state.offeredPad?.chips)}`);
    writerQueue.text = RECORDED_BODY;
    state = await resolveTurnHeadless(state, settings, chip.label, { dryRun: false });
    expect(writerQueue.openRouterCalls).toBe(0);
    const book = [...(state.log ?? [])].reverse().find((e) => e.role === 'gm')?.content ?? '';
    for (const line of RECORDED_LINES) {
      const head = line.split(/[,.]/)[0]!.split(' ').slice(0, 3).join(' ');
      const kept = book.includes(line);
      const dropped = !book.includes(head);
      expect(kept || dropped, `line hollowed: "${line}"\nbook: ${book}`).toBe(true);
    }
  });
});
