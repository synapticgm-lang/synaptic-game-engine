/**
 * Brief 81 fault B — a mention of a place is not a move (John, 3 Dec, Q2).
 * Recorded real-writer bodies + repair replies (DeepSeek):
 * - 80v all-mode RPG salt-road-heist 56001 T1 Quick start: "the sign toward @t1 still pointed north" was cut as
 *   "move while the beat says no move"; and `place:safehouse-alley`, bound `use: place` but never named, was pinned
 *   as an orphan fault on the innocent first sentence "Jax stood inside the Salt Road Waystation …" (80 C1).
 * - 80 default LitRPG summoned-pact 56000 T2 Reach into the pocket: "Somewhere past @t2, the great shape of @t1
 *   stood with a single bell swinging in its tower." was cut the same way.
 * Both beats are no-move; neither line moves the PC.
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

function chipLabel(state: GameState, test: (id: string) => boolean): string {
  const chip = (state.offeredPad?.chips ?? []).find((c) => test(c.actionId));
  if (!chip) throw new Error(`fixture setup: no chip on pad ${JSON.stringify(state.offeredPad?.chips ?? [])}`);
  return chip.label;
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

/** 80-real-prose-walk-default.md litrpg (56000) turn 1 REF ENUM + Call 1 raw body: its hook puts the single bell on the page. */
const LIT_T1_PACKET = [
  't1  place:cathedral-close  place  "Cathedral Close"',
  't2  here  place  "the back streets"',
  't3  kit:the-clothes-you-had-on-when-the-light-to  kit  "clothes"',
].join('\n');
const LIT_T1_BODY = '{"lines":[{"fn":"place","speaker_tok":null,"text":"The stone outline of a building that is gone sat behind Jax on the back streets. The paving was cracked and pale, and weeds pushed up between the stones."},{"fn":"action","speaker_tok":null,"text":"Jax set out for @t1. They walked the wet stones with bare feet and kept their hands empty at their sides."},{"fn":"react","speaker_tok":null,"text":"The streets gave back only the sound of their own steps. A shutter knocked against a wall somewhere above, once, then quit."},{"fn":"hook","speaker_tok":null,"text":"Ahead, past the last of the low rooftops, one tall wall stood straight up against the sky and a single bell hung still in its open arch."}],"newPlaces":[],"proposals":[] ,"refs":[{"id":"place:cathedral-close","tok":"t1","use":"place"},{"id":"here","tok":"t2","use":"place"},{"id":"kit:the-clothes-you-had-on-when-the-light-to","tok":"t3","use":"worn"}]}';

/** 80-real-prose-walk-default.md litrpg (56000) turn 2 REF ENUM. */
const LIT_T2_PACKET = [
  't1  place:cathedral-close  place  "Cathedral Close"',
  't2  here  place  "the back streets"',
  't3  kit:the-clothes-you-had-on-when-the-light-to  kit  "clothes"',
  't4  prop:single-bell  prop  "single bell"',
].join('\n');
/** 80-real-prose-walk-default.md litrpg (56000) turn 2: Call 1 raw body, Call 2 (repair) raw body. */
const LIT_T2_BODY = '{"lines":[{"fn":"place","speaker_tok":null,"text":"@t2 ran cold and narrow under a grey morning sky, and the stone outline of a building that is gone sat behind Jax where nothing stood in its place."},{"fn":"action","speaker_tok":null,"text":"Jax reached into the pocket. The leather flap was still there. The inside was still empty, and nothing inside had moved since the last time they looked."},{"fn":"react","speaker_tok":null,"text":"The pocket held nothing worth carrying, but it was the only thing in this world that answered to Jax alone, and that was enough to keep reaching."},{"fn":"hook","speaker_tok":null,"text":"Somewhere past @t2, the great shape of @t1 stood with a single bell swinging in its tower."}] , "newPlaces": [] , "refs":[{"id":"here","tok":"t2","use":"place"},{"id":"prop:single-bell","tok":"t4","use":"place"},{"id":"place:cathedral-close","tok":"t1","use":"place"}]}';
const LIT_T2_REPAIR = 'Somewhere past the back streets, the great shape of Cathedral Close still stood ahead, a single bell swinging in its tower.';

describe('brief 81 fault B — a place named on a no-move beat is a mention, not a move', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: RPG 56001 T1 Quick start keeps "the sign toward Consul Caravan Camp" and its innocent first sentence', async () => {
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
    expect(page, page).toContain('the sign toward Consul Caravan Camp still pointed north');
    expect(page, page).toContain('Jax stood inside the Salt Road Waystation');
  }, 120_000);

  it('must-fail-first: LitRPG 56000 T2 Reach into the pocket keeps "the great shape of Cathedral Close"', async () => {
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
    writerQueue.text = LIT_T1_BODY;
    writerQueue.recordedPacket = LIT_T1_PACKET;
    state = await resolveTurnHeadless(state, settings, chipLabel(state, (id) => id === 'exit:sp-hub-cathedral-close:travel'), { dryRun: false });
    writerQueue.text = LIT_T2_BODY;
    writerQueue.recordedPacket = LIT_T2_PACKET;
    writerQueue.repairText = LIT_T2_REPAIR;
    state = await resolveTurnHeadless(state, settings, chipLabel(state, (id) => id === 'INTENT_STATUS'), { dryRun: false });
    const t2Packet = writerQueue.payloads.find((p) => /^NOW:\s*T2\b/m.test(p)) ?? '';
    expect(t2Packet, 'fixture setup: the T1 bell is a committed REF ENUM row on T2, as in the real run').toMatch(/prop:single-bell\s+prop\s+"single bell"/);
    const page = lastGmPage(state);
    expect(page, page).toContain('the great shape of Cathedral Close stood with a single bell');
  }, 120_000);
});
