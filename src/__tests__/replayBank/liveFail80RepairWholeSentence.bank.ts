/**
 * Brief 80 fault C — a fact-gate repair lands as one whole sentence (76's whole-or-nothing contract).
 * Recorded real-writer bodies + their repair replies (DeepSeek, 80v walks, RPG salt-road-heist 56001 T2 Search):
 * - all-mode: the repair "…but found nothing for their trouble." replaced only the head clause and the kept
 *   original " and running their hands…" tail was glued on ("trouble. and running"), next to the Longsword find.
 * - RPG-only: the repair "…but Jax found nothing worth prying loose." sat in front of "A Longsword lay…".
 * The search committed the Longsword (t8 `kit:longsword`, "the engine result hands it over this turn"); the writer
 * packet says `FOUND IDS: kit:longsword`, but the fact-gate repair request carried only the raw engine fact, which
 * ends on the turn's failed Investigation roll ("Loot: Longsword FAILURE (Investigation: d20 9 + 1 = 10 vs DC 20)").
 * Brief 84 P1: a place named on a no-move beat is no longer a fault, so each body also binds a find the search did
 * not commit (`prop:sack-of-grain` / `prop:floorboards`) to trigger the repair.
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

/** 80v-real-prose-all.md / 80v-real-prose-rpg.md, rpg turn 2 REF ENUM (identical in both). */
const T2_PACKET = [
  't1  place:consul-caravan-camp  place  "Consul Caravan Camp"',
  't2  place:safehouse-alley  place  "Safehouse Alley"',
  't3  place:harbor-fence  place  "Harbor Fence"',
  't4  place:bribe-market  place  "Bribe Market"',
  't5  here  place  "Salt Road Waystation"',
  't6  cast:vessa  person  "Vessa"',
  't7  kit:road-clothes  kit  "road clothes"',
  't8  kit:longsword  carried  "Longsword"',
].join('\n');
/** 80v-real-prose-all.md rpg turn 2: Call 1 raw body, Call 2 (repair) raw body. */
const ALL_BODY = '{"lines":[{"fn":"action","speaker_tok":null,"text":"Jax checked the storeroom\'s dark corners, crouched low and running their hands along the base of the crates, and their fingers closed on something slim and metal wedged behind a sack of grain."},{"fn":"react","speaker_tok":"t6","text":"Vessa watched from the doorway, arms folded across her chest, and gave a short nod when she saw what Jax had pulled out."},{"fn":"hook","speaker_tok":null,"text":"The Longsword was dull but whole, its leather grip cracked and warm from being hidden so long against the floor."}] ,"newPlaces":[] ,"proposals":[] ,"refs":[{"id":"place:safehouse-alley","tok":"t2","use":"place"},{"id":"place:bribe-market","tok":"t4","use":"place"},{"id":"place:consul-caravan-camp","tok":"t1","use":"place"},{"id":"place:harbor-fence","tok":"t3","use":"place"},{"id":"here","tok":"t5","use":"place"},{"id":"cast:vessa","tok":"t6","use":"actor"},{"id":"kit:road-clothes","tok":"t7","use":"worn"},{"id":"kit:longsword","tok":"t8","use":"prop_used"},{"id":"prop:sack-of-grain","tok":"t9","use":"prop_used"}]}';
const ALL_REPAIR = "Jax searched the storeroom's dark corners, crouched low, but found nothing for their trouble.";
/** 80v-real-prose-rpg.md rpg turn 2: Call 1 raw body, Call 2 (repair) raw body. */
const RPG_BODY = '{"lines":[{"fn":"action","speaker_tok":null,"text":"The floorboards by the east wall gave a hollow sound. One plank sat a little proud of the others, nail heads worn down by boots. Jax worked the edge with their fingers and felt it lift. A Longsword lay in the shallow space beneath, wrapped in oiled cloth that had gone stiff with age and damp. The grip was sound. The blade, when they drew it into the lamp light, was clean."},{"fn":"react","speaker_tok":"t6","text":"Vessa watched from the doorway but did not move to stop them. \\"Buried for a reason,\\" she said. \\"You want it, that is your business.\\""},{"fn":"hook","speaker_tok":null,"text":"The lamp flame leaned toward the gap in the floor, and somewhere out past the waystation walls a bell rang twice — the caravan camp\'s night watch, counting."}] ,"newPlaces":[] ,"proposals":[] ,"refs":[{"id":"place:safehouse-alley","tok":"t2","use":"place"},{"id":"here","tok":"t5","use":"place"},{"id":"cast:vessa","tok":"t6","use":"actor"},{"id":"kit:road-clothes","tok":"t7","use":"worn"},{"id":"kit:longsword","tok":"t8","use":"prop_used"},{"id":"prop:floorboards","tok":"t9","use":"prop_used"}]}';
const RPG_REPAIR = 'The floorboards by the east wall looked like they might give a hollow sound, but Jax found nothing worth prying loose.';

describe('brief 80 fault C — a repaired line lands as one whole sentence and does not deny the committed find', () => {
  beforeAll(() => {
    installNodeShims();
  });

  async function searchWith(body: string, repair: string): Promise<{ page: string; repairAsk: string }> {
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
    const search = chipWhere(state, (c) => c.actionId.startsWith('object:place:') && c.actionId.endsWith(':search'));
    writerQueue.text = body;
    writerQueue.recordedPacket = T2_PACKET;
    writerQueue.repairText = repair;
    const before = writerQueue.payloads.length;
    state = await resolveTurnHeadless(state, settings, search.label, { dryRun: false });
    // payloads[before] is the writer call; the rest is the fact-gate repair request.
    const asked = writerQueue.payloads.slice(before + 1);
    return { page: lastGmPage(state), repairAsk: asked.join('\n') };
  }

  it('must-fail-first: all-mode T2 Search — no original " and …" tail glued onto the repaired sentence', async () => {
    const { page, repairAsk } = await searchWith(ALL_BODY, ALL_REPAIR);
    expect(repairAsk).toContain('Rewrite this one sentence');
    expect(page, page).not.toMatch(/trouble\.\s+and running/);
    expect(page, page).not.toContain('and running their hands along the base of the crates');
    expect(page.startsWith(ALL_REPAIR), page).toBe(true);
  }, 120_000);

  it('must-fail-first: RPG-only T2 Search — the repair request carries the committed find (the writer packet\'s FOUND lock)', async () => {
    const { repairAsk } = await searchWith(RPG_BODY, RPG_REPAIR);
    expect(repairAsk).toContain('Rewrite this one sentence');
    expect(repairAsk, repairAsk).toContain('FOUND IDS: kit:longsword');
  }, 120_000);
});
