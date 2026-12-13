/**
 * Brief 81 fault F — a ledger receipt leaks through a repair.
 * Built from the 80 default walk, LitRPG summoned-pact 56017: T1 `Keep your own kit`, then T2 `Reach into the pocket`
 * (a ledger read). The T2 writer line was flagged and the sentence repair was handed the pocket readout
 * ("Changed since the last read: Quest complete: Opening Rite: The Pact; +150 XP; Level 2 reached.") as its
 * "Engine fact"; the recorded reply copied it ("— Quest complete: Opening Rite: The Pact, +150 XP, Level 2 reached.").
 * The readout is game chrome the packet already labels as such; a repair fact must not carry it.
 * Brief 84 P1: a place named on a no-move beat is no longer a fault, so the T2 body also binds an id the engine
 * never committed (`prop:opening-rite`) to trigger the repair.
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

function onPad(state: GameState, label: string): string {
  const chip = (state.offeredPad?.chips ?? []).find((c) => c.label === label);
  if (!chip) throw new Error(`fixture setup: no "${label}" on pad ${JSON.stringify(state.offeredPad?.chips ?? [])}`);
  return chip.label;
}

/** 80-real-prose-walk-default.md litrpg (56017) turns 1 and 2 REF ENUM. */
const PACKET = [
  "t1  place:cathedral-close  place  \"Cathedral Close\"",
  "t2  place:contract-hall  place  \"Contract Hall\"",
  "t3  place:lowmarket  place  \"Lowmarket\"",
  "t4  place:cathedral-undercroft  place  \"Cathedral Undercroft\"",
  "t5  here  place  \"a Crown archive stack behind iron mesh\"",
  "t6  cast:lene-quill  person  \"Lene Quill\"",
  "t7  prop:scale-witness  prop  \"scale witness\"",
  "t8  prop:reader-s-ribbon  prop  \"reader’s ribbon\"",
].join('\n');
/** 80-real-prose-walk-default.md litrpg (56017) turn 1: Call 1 raw body, Call 2 (repair) raw body. */
const T1_BODY = "{\"lines\":[{\"fn\":\"action\",\"speaker_tok\":null,\"text\":\"Jax set both bare hands flat on the iron mesh and said nothing more.\"},{\"fn\":\"speech\",\"speaker_tok\":\"t6\",\"text\":\"Lene Quill did not look up from the stack, and her voice stayed flat: \\\"Then keep it. The ribbon waits on the shelf either way.\\\"\"},{\"fn\":\"hook\",\"speaker_tok\":null,\"text\":\"A pale ribbon lies on the shelf beside the stack, and the silent Scale witness in the corner has not moved.\"}] ,\"newPlaces\":[] ,\"proposals\":[] ,\"refs\":[{\"id\":\"place:cathedral-close\",\"tok\":\"t1\",\"use\":\"place\"},{\"id\":\"place:contract-hall\",\"tok\":\"t2\",\"use\":\"place\"},{\"id\":\"place:lowmarket\",\"tok\":\"t3\",\"use\":\"place\"},{\"id\":\"place:cathedral-undercroft\",\"tok\":\"t4\",\"use\":\"place\"},{\"id\":\"here\",\"tok\":\"t5\",\"use\":\"place\"},{\"id\":\"cast:lene-quill\",\"tok\":\"t6\",\"use\":\"speaker\"},{\"id\":\"prop:scale-witness\",\"tok\":\"t7\",\"use\":\"prop_used\"},{\"id\":\"prop:reader-s-ribbon\",\"tok\":\"t8\",\"use\":\"prop_used\"}]}";
const T1_REPAIR = "Jax kept both bare hands at their sides, leaving the iron mesh untouched.";
/** 80-real-prose-walk-default.md litrpg (56017) turn 2: Call 1 raw body, Call 2 (repair) raw body. */
const T2_BODY = "{\"lines\":[{\"fn\":\"action\",\"speaker_tok\":null,\"text\":\"In the pocket, one line had changed since Jax last looked. The Opening Rite was marked complete, and beside it the count read plus one hundred fifty experience, and a new line said Jax had reached Level 2.\"},{\"fn\":\"react\",\"speaker_tok\":null,\"text\":\"Jax stood still and let that settle. The pocket had done what the rite asked and given back more than a floor and a door.\"},{\"fn\":\"hook\",\"speaker_tok\":null,\"text\":\"Above the mesh, the reader’s ribbon on its shelf turned once, then hung still, and the silent Scale witness watched it without saying a word.\"}],\"newPlaces\":[] ,\"proposals\":[] ,\"refs\":[{\"id\":\"place:cathedral-close\",\"tok\":\"t1\",\"use\":\"place\"},{\"id\":\"place:contract-hall\",\"tok\":\"t2\",\"use\":\"place\"},{\"id\":\"place:lowmarket\",\"tok\":\"t3\",\"use\":\"place\"},{\"id\":\"place:cathedral-undercroft\",\"tok\":\"t4\",\"use\":\"place\"},{\"id\":\"here\",\"tok\":\"t5\",\"use\":\"place\"},{\"id\":\"cast:lene-quill\",\"tok\":\"t6\",\"use\":\"speaker\"},{\"id\":\"prop:scale-witness\",\"tok\":\"t7\",\"use\":\"actor\"},{\"id\":\"prop:reader-s-ribbon\",\"tok\":\"t8\",\"use\":\"prop_used\"},{\"id\":\"prop:opening-rite\",\"tok\":\"t9\",\"use\":\"prop_used\"}]}";
const T2_REPAIR = "In the pocket, one line had changed since Jax last looked — Quest complete: Opening Rite: The Pact, +150 XP, Level 2 reached.";

describe('brief 81 fault F — a repair fact carries no ledger receipt', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: LitRPG 56017 T2 Reach into the pocket — the sentence repair is not handed the pocket readout', async () => {
    resetWriterQueue();
    pinDice(mulberry32(56017 ^ 0xd1ce5));
    const settings = baseSettings();
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const { state: raw } = buildNewGameState({
      bibleId: 'summoned-pact',
      characterName: 'Jax',
      seed: 56017,
      personality: 'cold-system',
      engineMode: 'litrpg',
    });
    let state = stampOpening(raw);
    writerQueue.text = T1_BODY;
    writerQueue.recordedPacket = PACKET;
    writerQueue.repairText = T1_REPAIR;
    state = await resolveTurnHeadless(state, settings, onPad(state, 'Keep your own kit'), { dryRun: false });
    writerQueue.payloads = [];
    writerQueue.text = T2_BODY;
    writerQueue.repairText = T2_REPAIR;
    state = await resolveTurnHeadless(state, settings, onPad(state, 'Reach into the pocket'), { dryRun: false });
    const repairs = writerQueue.payloads.filter((p) => p.startsWith('Rewrite this one sentence'));
    expect(repairs.length, 'the recorded T2 sentence repair ran').toBeGreaterThan(0);
    for (const request of repairs) {
      const fact = request.split('\n').find((l) => l.startsWith('Engine fact:')) ?? '';
      expect(fact, request).not.toMatch(/Quest complete|\+150 XP|Level 2 reached|since the last read/);
    }
  }, 180_000);
});
