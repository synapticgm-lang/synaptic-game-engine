/**
 * Brief 80 fault B — no canned travel lead stitched in front of the writer's page (H5).
 * Recorded real-writer bodies (DeepSeek, 80v walks, RPG salt-road-heist 56001):
 * - all-mode T3 `Travel toward Consul Caravan Camp`: the page opened "Jax headed toward Consul Caravan Camp
 *   through the town." before the writer's own "Jax put the waystation behind them and walked on…".
 * - RPG-only T5 `Turn back toward Salt Road Waystation`: the page opened "Jax reached Salt Road Waystation."
 *   before the writer's "Jax walked a short way down the road, then stopped and turned around."
 * Both run through resolveTurnHeadless (the live turn); the page must open with the writer's first line.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { resolveTurnHeadless } from '../../game/resolveTurn';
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

type Chip = { label: string; actionId: string };
function chipWhere(state: GameState, test: (chip: Chip) => boolean): Chip {
  const chip = (state.offeredPad?.chips ?? []).find((c) => test(c));
  if (!chip) {
    throw new Error(`fixture setup: no chip on pad ${JSON.stringify(state.offeredPad?.chips ?? [])}`);
  }
  return chip;
}

function lastGmPage(state: GameState): string {
  return [...(state.log ?? [])].reverse().find((e) => e.role === 'gm')?.content ?? '';
}

/** 80v-real-prose-all.md, rpg turn 3 (REF ENUM + Call 1 raw body). */
const T3_PACKET = [
  't1  place:salt-road-waystation  place  "Salt Road Waystation"',
  't2  place:consul-caravan-camp  place  "Consul Caravan Camp"',
  't3  here  place  "the back streets"',
  't4  kit:road-clothes  kit  "road clothes"',
].join('\n');
const T3_BODY = '{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax put the waystation behind them and walked on toward the caravan camp. The road shrank into narrow back streets, and the quiet of the open road left them."},{"fn":"place","speaker_tok":null,"text":"The back streets ran between close buildings, and the stone under Jax\'s boots was dark with old rain. A woven fence of dry reeds stood along one side, and beyond it the roofs leaned together so tightly that only a strip of sky showed."},{"fn":"hook","speaker_tok":null,"text":"Somewhere ahead, past the buildings, a low bell rang once and then stopped."}] ,"newPlaces": [] ,"proposals": [] ,"refs": []}';

/** 80v-real-prose-rpg.md, rpg turn 5 (REF ENUM + Call 1 raw body). */
const T5_PACKET = [
  't1  place:consul-caravan-camp  place  "Consul Caravan Camp"',
  't2  place:safehouse-alley  place  "Safehouse Alley"',
  't3  place:harbor-fence  place  "Harbor Fence"',
  't4  place:bribe-market  place  "Bribe Market"',
  't5  here  place  "Salt Road Waystation"',
  't6  cast:vessa  person  "Vessa"',
  't7  kit:road-clothes  kit  "road clothes"',
].join('\n');
const T5_BODY = '{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax walked a short way down the road, then stopped and turned around. The morning light had not moved much. They came back through the waystation door and set their feet on the same worn boards."},{"fn":"react","speaker_tok":"t6","text":"Vessa looked up from the table where she had been waiting. She did not stand, and she did not say anything about the road. She just watched Jax come back in and stay."},{"fn":"hook","speaker_tok":null,"text":"On the table in front of Vessa sat a folded scrap of paper, weighted down by her cup, and she kept one hand resting on it."}],"newPlaces":[],\n"refs":[{"id":"place:safehouse-alley","tok":"t2","use":"place"},{"id":"place:safehouse-alley","tok":"t2","use":"place"},{"id":"place:safehouse-alley","tok":"t2","use":"place"}]}';

describe('brief 80 fault B — the page is the writer\'s, with no canned travel lead', () => {
  beforeAll(() => {
    installNodeShims();
  });

  async function salt(): Promise<{ state: GameState; settings: Settings }> {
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
    state = await resolveTurnHeadless(
      state,
      settings,
      chipWhere(state, (c) => c.actionId.startsWith('object:place:') && c.actionId.endsWith(':search')).label,
      { dryRun: false },
    );
    return { state, settings };
  }

  it('must-fail-first: all-mode T3 Travel toward Consul Caravan Camp opens with the writer\'s line', async () => {
    let { state, settings } = await salt();
    const travel = chipWhere(state, (c) => c.actionId.startsWith('exit:') && c.label === 'Travel toward Consul Caravan Camp');
    writerQueue.text = T3_BODY;
    writerQueue.recordedPacket = T3_PACKET;
    state = await resolveTurnHeadless(state, settings, travel.label, { dryRun: false });
    const page = lastGmPage(state);
    expect(page.startsWith('Jax put the waystation behind them and walked on toward the caravan camp.'), page).toBe(true);
    expect(page).not.toContain('headed toward Consul Caravan Camp through the town');
  }, 120_000);

  it('must-fail-first: RPG-only T5 Turn back opens with the writer\'s turn-around, not a canned arrival', async () => {
    let { state, settings } = await salt();
    const travel = chipWhere(state, (c) => c.actionId.startsWith('exit:') && c.label === 'Travel toward Consul Caravan Camp');
    state = await resolveTurnHeadless(state, settings, travel.label, { dryRun: false });
    state = await resolveTurnHeadless(state, settings, chipWhere(state, (c) => c.actionId === 'INTENT_WAIT').label, { dryRun: false });
    const back = chipWhere(state, (c) => c.actionId === 'journey:turn-back');
    writerQueue.text = T5_BODY;
    writerQueue.recordedPacket = T5_PACKET;
    state = await resolveTurnHeadless(state, settings, back.label, { dryRun: false });
    expect(state.currentLocation).toBe('Salt Road Waystation');
    const page = lastGmPage(state);
    expect(page.startsWith('Jax walked a short way down the road, then stopped and turned around.'), page).toBe(true);
    expect(page).not.toContain('Jax reached Salt Road Waystation.');
  }, 120_000);
});
