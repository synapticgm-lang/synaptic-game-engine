/**
 * Brief 82 B — a turn whose encounter ended this turn (fled, or the killing blow) bound the picked
 * chip's `foe:` id as a packet target; the foe was no longer live, so the packet failed
 * `missing-target` and the player got "The storyteller didn't answer — Try again".
 * Live path: the named walk's DnD cursed-keep 56002 picks, dice pinned from the walk seed.
 */
import { describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { mulberry32 } from '../../game/fatePick';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { pinDice } from '../../game/seededRng';
import { isStorytellerRetryPage } from '../../game/openingWriterNotes';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import type { GameState, Settings } from '../../game/types';
import { resetWriterQueue, writerQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

const SEED = 56002;
const TO_THE_FIGHT = ['Travel toward Greyhollow Inn', 'Approach the camp', 'Sneak into the camp'];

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

const settings = { ...createDefaultSettings(), classicMemorableImages: false, visualMode: 'classic' } as Settings;

async function play(state: GameState, label: string): Promise<GameState> {
  writerQueue.payloads = [];
  writerQueue.text = '';
  return resolveTurnHeadless(state, settings, label, { dryRun: false });
}

async function atTheChampion(): Promise<GameState> {
  installNodeShims();
  resetWriterQueue();
  pinDice(mulberry32(SEED ^ 0xd1ce5));
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const { state: raw } = buildNewGameState({
    bibleId: 'cursed-keep',
    characterName: 'Jax',
    seed: SEED,
    personality: 'chilled-gm',
    engineMode: 'dnd',
    tabletopCreation: true,
  });
  let state = stampOpening(raw);
  for (const label of TO_THE_FIGHT) state = await play(state, label);
  expect(state.activeEncounter?.name).toBe("the camp's champion");
  return state;
}

describe('82 B — the end of an encounter is not a missing foe target', () => {
  it("56002 T4 Try to flee commits a page, not Try again", async () => {
    const before = await atTheChampion();
    const after = await play(before, 'Try to flee');
    expect(isStorytellerRetryPage(after)).toBe(false);
    expect(after.turn).toBe(before.turn + 1);
  }, 120_000);

  it('the press that loses the fight (walk dice, press 3) commits a page, not Try again', async () => {
    let state = await atTheChampion();
    for (const press of [1, 2, 3]) {
      const before = state;
      state = await play(before, 'Press the attack');
      expect(isStorytellerRetryPage(state), `press ${press}`).toBe(false);
      expect(state.turn).toBe(before.turn + 1);
    }
    expect(state.activeEncounter).toBeFalsy();
  }, 120_000);

  it('the killing blow on the champion commits a page, not Try again', async () => {
    const before = await atTheChampion();
    pinDice(() => 0.999);
    const after = await play(before, 'Press the attack');
    expect(isStorytellerRetryPage(after)).toBe(false);
    expect(after.turn).toBe(before.turn + 1);
    expect(after.activeEncounter).toBeFalsy();
    expect(after.sceneFacts?.lastKill?.name).toBe("the camp's champion");
  }, 120_000);
});
