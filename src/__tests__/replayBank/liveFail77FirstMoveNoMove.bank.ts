/**
 * Brief 77 fault D — the first move of a game is told to the writer as "No move this turn".
 * Built from the 76v real walk: LitRPG 56000 T1 `Travel toward Cathedral Close` put Jax on the back
 * streets (journey leg 1 of 2), but the packet said `No move this turn: still on the back streets …`,
 * so factGate faulted every `use:"place"` ref to the destination and the book never named Cathedral Close.
 * The writer reply below is the 76v T1 shape (destination as `place`), not a recorded tape.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { isJourneyUnderway } from '../../game/travelJourney';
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

const RECORDED_REFS = [
  't1  place:cathedral-close  place  "Cathedral Close"',
  't2  here  place  "the back streets"',
].join('\n');

const WRITER_REPLY = JSON.stringify({
  lines: [
    { fn: 'place', speaker_tok: 't2', text: '@t2 ran on between broken walls toward @t1.' },
    { fn: 'action', speaker_tok: null, text: 'Jax kept walking, and the packed dirt crunched under each step.' },
  ],
  refs: [
    { id: 'here', tok: 't2', use: 'place' },
    { id: 'place:cathedral-close', tok: 't1', use: 'place' },
  ],
});

describe('brief 77 fault D — first move of the game', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: T1 travel is a move in the packet and the book names the destination', async () => {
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
    writerQueue.text = WRITER_REPLY;
    writerQueue.recordedPacket = RECORDED_REFS;
    state = await resolveTurnHeadless(state, settings, chip.label, { dryRun: false });
    expect(writerQueue.openRouterCalls).toBe(0);
    expect(isJourneyUnderway(state)).toBe(true);
    const packet = writerQueue.payloads[0] ?? '';
    expect(packet).not.toMatch(/No move this turn/);
    expect(packet).toMatch(/Moved this turn/);
    const book = [...(state.log ?? [])].reverse().find((e) => e.role === 'gm')?.content ?? '';
    expect(book).toContain('Cathedral Close');
  });
});
