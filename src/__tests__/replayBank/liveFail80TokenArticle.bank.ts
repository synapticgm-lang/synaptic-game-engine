/**
 * Brief 80 fault F — a painted place keeps its REF ENUM display form.
 * Built from the 80v default walk (LitRPG 56000) T5 `Travel toward Contract Hall`: the raw line
 * "Jax's boots found @t3 as they turned away from @t1" (t3 here place "the back streets") painted as
 * "Jax's boots found back streets". The possessive three words back belongs to "boots", not to the token,
 * but the renderer read it as the token's determiner and dropped the display's own article.
 * Brief 107b (D-108): the recorded T4 Wait at Cathedral Close is not offered on arrival now that a townsperson
 * is there; T4 is Reach into the pocket, which also ticks no quest step, never rolls and does not move.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { resolveTurnHeadless } from '../../game/resolveTurn';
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

function chipWhere(state: GameState, test: (actionId: string) => boolean): { label: string; actionId: string } {
  const chip = (state.offeredPad?.chips ?? []).find((c) => test(c.actionId));
  if (!chip) {
    throw new Error(`fixture setup: no chip on pad ${JSON.stringify(state.offeredPad?.chips ?? [])}`);
  }
  return chip;
}

function lastGmPage(state: GameState): string {
  return [...(state.log ?? [])].reverse().find((e) => e.role === 'gm')?.content ?? '';
}

/** 80v-real-prose-default.md litrpg turn 5 REF ENUM. */
const T5_PACKET = [
  't1  place:cathedral-close  place  "Cathedral Close"',
  't2  place:contract-hall  place  "Contract Hall"',
  't3  here  place  "the back streets"',
  't4  kit:the-clothes-you-had-on-when-the-light-to  kit  "clothes"',
].join('\n');
/** 80v-real-prose-default.md litrpg turn 5: Call 1 raw body. */
const T5_BODY = '{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax\'s boots found @t3 as they turned away from @t1, stepping out of the square\'s cold shadow and into the narrow lane beyond."},{"fn":"place","speaker_tok":null,"text":"@t3 ran crooked between high walls, cobbles slick with old rain and lit by a single bent lamp that flickered as if unsure it wanted the job."},{"fn":"react","speaker_tok":null,"text":"A cat watched from a windowsill, tail twitching, then vanished behind a curtain."},{"fn":"hook","speaker_tok":null,"text":"Ahead, a wooden sign hung from an iron bracket, its painted words worn too faint to read, and beneath it a narrow door stood ajar."}] ,"newPlaces":[] ,"refs":[{"id":"place:cathedral-close","tok":"t1","use":"place"},{"id":"place:contract-hall","tok":"t2","use":"place"},{"id":"here","tok":"t3","use":"place"},{"id":"kit:the-clothes-you-had-on-when-the-light-to","tok":"t4","use":"worn"}]}';

describe('brief 80 fault F — a painted place keeps its display article', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: LitRPG 56000 T5 "Jax\'s boots found @t3" paints "found the back streets"', async () => {
    resetWriterQueue();
    const settings = baseSettings();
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
    const pick = async (test: (id: string) => boolean) => {
      state = await resolveTurnHeadless(state, settings, chipWhere(state, test).label, { dryRun: false });
    };
    await pick((id) => id === 'exit:sp-hub-cathedral-close:travel');
    await pick((id) => id === 'INTENT_STATUS');
    await pick((id) => id === 'journey:onward');
    await pick((id) => id === 'INTENT_STATUS');
    writerQueue.text = T5_BODY;
    writerQueue.recordedPacket = T5_PACKET;
    await pick((id) => id === 'exit:sp-hub-contract-hall:travel');
    const page = lastGmPage(state);
    expect(page, page).toContain("Jax's boots found the back streets");
  }, 120_000);
});
