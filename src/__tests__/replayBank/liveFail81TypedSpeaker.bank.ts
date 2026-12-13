/**
 * Brief 81 fault C — judge speech by the token line's typed speaker_tok, not the tag word (John, 3 Dec).
 * Recorded real-writer bodies (DeepSeek), RPG salt-road-heist 56001:
 * - 80v all-mode T5 Turn back toward Salt Road Waystation: react line speaker_tok t6 (Vessa) wrote
 *   `"Back already," she said, and waited.` The page printed "…one hand flat on a folded cloth., and waited."
 * - 81v all-mode T2 Search the area: react line speaker_tok t6 (Vessa) wrote two quotes; the second,
 *   `"People have hidden things in that spot before. Most of them never came back for it."`, lost its first
 *   sentence and left an unbalanced closing quote.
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

function onPad(state: GameState, label: string): string {
  const chip = (state.offeredPad?.chips ?? []).find((c) => c.label === label);
  if (!chip) throw new Error(`fixture setup: "${label}" not on pad ${JSON.stringify((state.offeredPad?.chips ?? []).map((c) => c.label))}`);
  return chip.label;
}

async function rpgAtQuickStart(): Promise<{ state: GameState; settings: Settings }> {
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
  return { state: stampOpening(raw), settings };
}

const RPG_PACKET = [
  't1  place:consul-caravan-camp  place  "Consul Caravan Camp"',
  't2  place:safehouse-alley  place  "Safehouse Alley"',
  't3  place:harbor-fence  place  "Harbor Fence"',
  't4  place:bribe-market  place  "Bribe Market"',
  't5  here  place  "Salt Road Waystation"',
  't6  cast:vessa  person  "Vessa"',
  't7  kit:road-clothes  kit  "road clothes"',
].join('\n');
/** 80v-real-prose-all.md rpg turn 5 Call 1 raw body. */
const RPG_T5_BODY = '{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax turned back before the road left @t5 behind, boots scuffing the same worn floorboards they had crossed minutes earlier. They came in by the propped door and stopped just past the threshold."},{"fn":"react","speaker_tok":"t6","text":"@t6 looked up from the table she had not left, one hand flat on a folded cloth. \\"Back already,\\" she said, and waited."},{"fn":"hook","speaker_tok":null,"text":"The folded cloth on the table stayed under @t6\'s hand, and past it the room kept its same low murmur and its same cold draft from the open door."}] ,"newPlaces":[] ,"refs":[{"id":"place:safehouse-alley","tok":"t2","use":"place"},{"id":"cast:vessa","tok":"t6","use":"actor"}]}';
/** 81v-real-prose-all.md rpg turn 2 REF ENUM, Call 1 raw body, Call 2 (repair) raw body. */
const RPG_T2_PACKET = `${RPG_PACKET}\nt8  kit:longsword  carried  "Longsword"`;
const RPG_T2_BODY = '{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax crouched low beside the Waystation\'s rear bench and ran one hand along the wall\'s base, where the boards bowed out and the shadows pooled thick. Their knuckles brushed something cold and straight under the loose plank, and they pulled it free."},{"fn":"react","speaker_tok":"t6","text":"Vessa watched from her stool by the door, arms folded and eyes narrowed. \\"Found something in the floorboards, did you?\\" she said. \\"People have hidden things in that spot before. Most of them never came back for it.\\""},{"fn":"hook","speaker_tok":null,"text":"The Longsword lay heavy across Jax\'s open palms now, dust gritting the leather of the grip, and the Waystation\'s single lantern light rolled along the edge of the blade."}],"newPlaces":[],"refs":[{"id":"place:safehouse-alley","tok":"t2","use":"place"},{"id":"place:safehouse-alley","tok":"t2","use":"place"},{"id":"kit:longsword","tok":"t8","use":"prop_used"},{"id":"cast:vessa","tok":"t6","use":"speaker"}]}';
const RPG_T2_REPAIR = 'Jax straightened from a fruitless search of the Salt Road Waystation and stepped out into the alley, longsword in hand.';

describe('brief 81 fault C — a quote on a typed speech line belongs to its typed speaker', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: 80v RPG T5 keeps Vessa\'s "Back already," she said', async () => {
    let { state, settings } = await rpgAtQuickStart();
    state = await resolveTurnHeadless(state, settings, ORIGIN_QUICK_START_CHIP, { dryRun: false });
    state = await resolveTurnHeadless(state, settings, onPad(state, 'Search the area'), { dryRun: false });
    state = await resolveTurnHeadless(state, settings, onPad(state, 'Travel toward Consul Caravan Camp'), { dryRun: false });
    state = await resolveTurnHeadless(state, settings, onPad(state, 'Wait'), { dryRun: false });
    writerQueue.text = RPG_T5_BODY;
    writerQueue.recordedPacket = RPG_PACKET;
    state = await resolveTurnHeadless(state, settings, onPad(state, 'Turn back toward Salt Road Waystation'), { dryRun: false });
    const page = lastGmPage(state);
    expect(page, page).toContain('"Back already," she said, and waited.');
    expect(page, page).not.toMatch(/cloth\.,/);
  }, 120_000);

  it('must-fail-first: 81v RPG T2 keeps Vessa\'s second quote whole (no stray closing quote)', async () => {
    let { state, settings } = await rpgAtQuickStart();
    state = await resolveTurnHeadless(state, settings, ORIGIN_QUICK_START_CHIP, { dryRun: false });
    writerQueue.text = RPG_T2_BODY;
    writerQueue.recordedPacket = RPG_T2_PACKET;
    writerQueue.repairText = RPG_T2_REPAIR;
    state = await resolveTurnHeadless(state, settings, onPad(state, 'Search the area'), { dryRun: false });
    const t2Packet = writerQueue.payloads.find((p) => /^NOW:\s*T2\b/m.test(p)) ?? '';
    expect(t2Packet, 'fixture setup: the Search hands the Longsword this turn, as in the real run').toMatch(/kit:longsword\s+carried\s+"Longsword"/);
    const page = lastGmPage(state);
    expect(page, page).toContain('"People have hidden things in that spot before. Most of them never came back for it."');
  }, 120_000);
});
