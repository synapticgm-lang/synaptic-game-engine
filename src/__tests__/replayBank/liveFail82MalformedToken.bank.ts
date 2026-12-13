/**
 * Brief 82 fault R5 — a malformed place token half-paints.
 * Built from the 81 default real walk, LitRPG summoned-pact 56000 T1 `Travel toward Cathedral Close`. The writer
 * wrapped its tokens as `@@t2@@` / `@@t1@@` instead of `@t2`; the page printed `@the back streets@@` and
 * `@Cathedral Close@@`, and the repaired quote printed "the is On the road between places" where the writer
 * wrote "the Hall is the place".
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { mulberry32 } from '../../game/fatePick';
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

function baseSettings(): Settings {
  return {
    ...createDefaultSettings(),
    subscriptionTier: 'free',
    classicMemorableImages: false,
    visualMode: 'classic',
  } as Settings;
}

function lastGmPage(state: GameState): string {
  return [...(state.log ?? [])].reverse().find((e) => e.role === 'gm')?.content ?? '';
}

/** 81-real-prose-walk-default.md litrpg turn 1: REF ENUM, call 1 raw body, call 2 raw body (the repair reply). */
const T1_PACKET = [
  't1  place:cathedral-close  place  "Cathedral Close"',
  't2  here  place  "the back streets"',
  't3  kit:the-clothes-you-had-on-when-the-light-to  kit  "clothes"',
].join('\n');
const T1_BODY = String.raw`{"lines":[{"fn":"place","speaker_tok":null,"text":"The back streets were narrow and cold, and the wind pushed old ash along the cobbles in soft gray lines. Old stone walls leaned close on both sides, and shutters hung crooked where glass had once been. @@t2@@ was not a busy place, but it was not empty either. Faint marks had been scraped into one wall and then half rubbed out, as if someone had changed their mind partway through."},{"fn":"action","speaker_tok":null,"text":"Jax turned their steps @@t1@@ and walked on. Their clothes were still the same ones they had been wearing when the light took them, and they had nothing else to carry. The road stayed beneath their feet and kept going."},{"fn":"react","speaker_tok":null,"text":"Above the rooftops the shape of a great broken spire caught the pale light, and far off a bell sounded once and then went quiet. A narrow gutter ran with murky water beside the walk, and someone's cooking smell drifted out from a shuttered window, thin and sour."},{"fn":"hook","speaker_tok":null,"text":"Ahead, between two houses, a gap opened onto a wider way, and beyond it the tall front of a building stood over the street, its doors shut and its windows dark. In front of those doors, a sign hung still on its bracket, and the mark on it was clear enough to read from where Jax stood: the Contract Hall."},{"fn":"speech","speaker_tok":null,"text":"A voice came from a doorway, flat and level. \"You walk like someone new. If you want work or a name, the Hall is the place. Go up and knock, or turn back. The rite is open to any who ask.\""},{"fn":"hook","speaker_tok":null,"text":"The voice stopped there and did not repeat itself. The Hall's dark doors waited under the hanging sign. Will you sign the pact? The offer is open, and the rite has not yet begun."}],"newPlaces":[],"proposals":[] 	,"refs":[{"id":"place:cathedral-close","tok":"t1","use":"place"},{"id":"here","tok":"t2","use":"place"},{"id":"kit:the-clothes-you-had-on-when-the-light-to","tok":"t3","use":"worn"}]}`;
const T1_REPAIR = [
  'A voice came from a doorway, flat and level, and its owner did not step out. "You walk like someone new. If you want work or a name, the Hall is the place. Go up and knock, or turn back. The rite is open to any who ask."',
  "The voice stopped there and did not repeat itself, and the Hall's dark doors waited under the hanging sign while Jax weighed whether to sign the pact, the offer still open and the rite not yet begun.",
].join('\n');

describe('brief 82 fault R5 — a malformed place token is never half-painted', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: default LitRPG 56000 T1 `@@t2@@` prints no raw @ and the quote keeps its place word', async () => {
    resetWriterQueue();
    pinDice(mulberry32(56000 ^ 0xd1ce5));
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
    const state = stampOpening(raw);
    const pick = 'Travel toward Cathedral Close';
    expect((state.offeredPad?.chips ?? []).some((c) => c.label === pick), 'fixture setup: T1 pick on the pad').toBe(true);
    writerQueue.text = T1_BODY;
    writerQueue.recordedPacket = T1_PACKET;
    writerQueue.repairText = T1_REPAIR;
    const next = await resolveTurnHeadless(state, settings, pick, { dryRun: false });
    const page = lastGmPage(next);
    expect(page.trim().length, 'T1 page').toBeGreaterThan(0);
    expect(page, 'T1 page carries no raw token mark').not.toContain('@');
    const quotes = page.match(/"[^"]*"/g) ?? [];
    for (const q of quotes) expect(q, 'T1 quote').not.toContain('On the road between places');
  }, 300_000);
});
