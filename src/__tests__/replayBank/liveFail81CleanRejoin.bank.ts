/**
 * Brief 81 fault A — when the fact gate cuts a clause, the rest of the sentence is stitched back cleanly
 * (John, 3 Dec, Q1): never a stray ",." / "., ".
 * Recorded real-writer bodies + repair replies (DeepSeek):
 * - 80v all-mode RPG salt-road-heist 56001 T1 Quick start: "Near the door, the road outside was quiet, and the
 *   sign toward @t1 still pointed north." lost its " and …" clause and printed "the road outside was quiet,.".
 * - 80 default LitRPG summoned-pact 56017 T9 Search: "A tall grey wall runs along the right side of the street,
 *   and behind it the Cathedral Close sits quiet …" printed "the right side of the street,." (played at the
 *   same journey state, see LIT_56000_PICKS).
 * finish() appended the sentence's stop after a kept clause that still ended in its own joint comma.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { mulberry32 } from '../../game/fatePick';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { pinDice } from '../../game/seededRng';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { ORIGIN_QUICK_START_CHIP } from '../../game/rules/rpgOrigin';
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

function offered(state: GameState, label: string): string {
  const labels = (state.offeredPad?.chips ?? []).map((c) => c.label);
  if (!labels.includes(label)) throw new Error(`fixture setup: "${label}" not on pad ${JSON.stringify(labels)}`);
  return label;
}

/** 80v-real-prose-all.md rpg turn 1 REF ENUM. */
const RPG_T1_PACKET = [
  't1  place:consul-caravan-camp  place  "Consul Caravan Camp"',
  't2  place:safehouse-alley  place  "Safehouse Alley"',
  't3  place:harbor-fence  place  "Harbor Fence"',
  't4  place:bribe-market  place  "Bribe Market"',
  't5  here  place  "Salt Road Waystation"',
  't6  cast:vessa  person  "Vessa"',
  't7  kit:road-clothes  kit  "road clothes"',
].join('\n');
/** 80v-real-prose-all.md rpg turn 1: Call 1 raw body, Call 2 (repair) raw body. */
const RPG_T1_BODY = '{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax stood inside the Salt Road Waystation and chose what kind of person to be. The choice settled on them like a coat, and it had a name: acolyte of a faith they had carried a long way from home."},{"fn":"react","speaker_tok":"t6","text":"@t6 said nothing. She looked at Jax across the waystation floor and waited, one hand loose at her side."},{"fn":"hook","speaker_tok":null,"text":"On the bench between them sat a small cloth-wrapped package. Near the door, the road outside was quiet, and the sign toward @t1 still pointed north."}],"newPlaces":[] , "proposals":[] , "refs":[{"id":"place:safehouse-alley","tok":"t2","use":"place"},{"id":"here","tok":"t5","use":"place"},{"id":"cast:vessa","tok":"t6","use":"actor"}]}';
const RPG_T1_REPAIR = "Jax lingered in the shadowed mouth of the alley behind the Salt Road Waystation, weighing what kind of person to be.\nthe waystation's rear door stood barred, and the sign toward Consul Caravan Camp still pointed north.";

/** 80-real-prose-walk-default.md litrpg (56017) turn 9 REF ENUM. */
const LIT_T9_PACKET = [
  't1  place:cathedral-close  place  "Cathedral Close"',
  't2  place:contract-hall  place  "Contract Hall"',
  't3  here  place  "the back streets"',
  't4  kit:the-clothes-you-had-on-when-the-light-to  kit  "clothes"',
].join('\n');
/** 80-real-prose-walk-default.md litrpg (56017) turn 9: Call 1 raw body, Call 2 (repair) raw body. */
const LIT_T9_BODY = '{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax took three steps along the gutter and looked. They looked at the shuttered shopfronts, the weeds between the cobbles, and the thin run of water in the drain. Their hands stayed empty."},{"fn":"react","speaker_tok":null,"text":"Nothing in the street moved or answered them."},{"fn":"hook","speaker_tok":null,"text":"A tall grey wall runs along the right side of the street, and behind it the Cathedral Close sits quiet in the morning light."}] , "newPlaces":[] , "proposals":[] , "refs":[{"id":"place:cathedral-close","tok":"t1","use":"place"},{"id":"place:contract-hall","tok":"t2","use":"place"},{"id":"here","tok":"t3","use":"place"},{"id":"kit:the-clothes-you-had-on-when-the-light-to","tok":"t4","use":"worn"}]}';
const LIT_T9_REPAIR = 'Jax held their ground along the gutter.\nBehind it the Cathedral Close sat quiet in the morning light.';

/**
 * 56017's own T1–T8 picks diverge from the recorded pads on the double at T2, so the recorded T9 body is played
 * at the same journey state (HERE "the back streets", Cathedral Close behind, Contract Hall ahead) reached by
 * 56000's recorded picks (liveFail80TokenArticle; since brief 107b, Reach into the pocket at Cathedral Close).
 */
const LIT_56000_PICKS: Array<(id: string) => boolean> = [
  (id) => id === 'exit:sp-hub-cathedral-close:travel',
  (id) => id === 'INTENT_STATUS',
  (id) => id === 'journey:onward',
  (id) => id === 'INTENT_STATUS',
  (id) => id === 'exit:sp-hub-contract-hall:travel',
];

function chipLabel(state: GameState, test: (id: string) => boolean): string {
  const chip = (state.offeredPad?.chips ?? []).find((c) => test(c.actionId));
  if (!chip) throw new Error(`fixture setup: no chip on pad ${JSON.stringify(state.offeredPad?.chips ?? [])}`);
  return chip.label;
}

describe('brief 81 fault A — a cut clause is stitched back with no stray ",."', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: RPG 56001 T1 Quick start — "the road outside was quiet." (no ",.")', async () => {
    resetWriterQueue();
    pinDice(mulberry32(56001 ^ 0xd1ce5));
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
    writerQueue.text = RPG_T1_BODY;
    writerQueue.recordedPacket = RPG_T1_PACKET;
    writerQueue.repairText = RPG_T1_REPAIR;
    state = await resolveTurnHeadless(state, settings, ORIGIN_QUICK_START_CHIP, { dryRun: false });
    const page = lastGmPage(state);
    expect(page, page).not.toMatch(/[,;:]\s*[.!?]/);
    expect(page, page).toContain('the road outside was quiet');
  }, 120_000);

  it('must-fail-first: LitRPG recorded 56017 T9 Search body — "the right side of the street." (no ",.")', async () => {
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
    let state = stampOpening(raw);
    for (const test of LIT_56000_PICKS) {
      state = await resolveTurnHeadless(state, settings, chipLabel(state, test), { dryRun: false });
    }
    writerQueue.text = LIT_T9_BODY;
    writerQueue.recordedPacket = LIT_T9_PACKET;
    writerQueue.repairText = LIT_T9_REPAIR;
    state = await resolveTurnHeadless(state, settings, offered(state, 'Search the area'), { dryRun: false });
    const page = lastGmPage(state);
    expect(page, page).not.toMatch(/[,;:]\s*[.!?]/);
    expect(page, page).toContain('A tall grey wall runs along the right side of the street');
  }, 180_000);
});
