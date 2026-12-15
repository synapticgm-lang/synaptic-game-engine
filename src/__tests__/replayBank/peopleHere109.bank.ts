/**
 * Brief 109 — people options follow who is here. Real-prose set-pick walks (106/107, 108) offered Talk / Ask /
 * Read for people not in the scene: RPG 56001 Consul Caravan Camp offered Captain Torin while Orin Hart spoke;
 * tabletop 56002 Greyhollow Inn offered The Entity Below, then Father Aldous and Greta the Hunter.
 * Seating one person (`presentAuthority.ts` `seat`) also seated and stamped HERE on any record whose name shared a
 * substring with the seated name ("orin" in "Captain Torin", "essa" in "Nessa", the word "the"), so the chips,
 * which follow the record's location, named someone who was never there.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { resolvePlace } from '../../game/places';
import type { EngineMode, GameState, Settings } from '../../game/types';
import { resetWriterQueue } from './writerQueue';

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

function chipId(state: GameState, label: string): string {
  const chip = (state.offeredPad?.chips ?? []).find((c) => c.label === label);
  if (!chip) throw new Error(`fixture setup: no "${label}" on pad ${JSON.stringify(state.offeredPad?.chips ?? [])}`);
  return chip.actionId;
}

async function play(
  mode: EngineMode,
  bibleId: string,
  seed: number,
  setup: string[],
  clicks: string[],
): Promise<GameState> {
  resetWriterQueue();
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const settings = baseSettings();
  const { state: raw } = buildNewGameState({
    bibleId,
    characterName: 'Jax',
    seed,
    personality: mode === 'dnd' ? 'chilled-gm' : 'cold-system',
    engineMode: mode,
    tabletopCreation: mode === 'dnd',
  });
  let state = stampOpening(raw);
  for (const label of setup) state = await resolveTurnHeadless(state, settings, label, { dryRun: false });
  for (const label of clicks) state = await resolveTurnHeadless(state, settings, chipId(state, label), { dryRun: false });
  return state;
}

function expectNotSeated(state: GameState, seated: string, stranger: string): void {
  const here = state.currentLocation ?? '';
  const key = (s: string | undefined) => (s ?? '').trim().toLowerCase();
  const seatedRow = (state.npcMemories ?? []).find((m) => m.npcName === seated);
  expect(key(seatedRow?.location)).toBe(key(here));
  expect(state.sceneFacts?.present ?? []).toContain(seated);
  const row = (state.npcMemories ?? []).find((m) => m.npcName === stranger);
  expect(row, `${stranger} record`).toBeTruthy();
  expect(key(row!.location), `${stranger} location`).not.toBe(key(here));
  expect(row!.present ?? false, `${stranger} present flag`).toBe(false);
  expect(state.sceneFacts?.present ?? []).not.toContain(stranger);
  expect(resolvePlace(state.places, here)?.sceneLedger?.present ?? []).not.toContain(stranger);
  const chips = (state.offeredPad?.chips ?? []).map((c) => c.label);
  expect(chips.filter((l) => l.includes(stranger)), chips.join(' | ')).toEqual([]);
}

describe('brief 109 — seating one person does not seat another whose name shares letters', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: RPG 56001 Consul Caravan Camp, Talk to Orin Hart does not seat Captain Torin', async () => {
    const state = await play('rpg', 'salt-road-heist', 56001, ['Quick start'], [
      'Travel toward Consul Caravan Camp',
      'Walk on',
      'Talk to Orin Hart',
    ]);
    expect(state.currentLocation).toBe('Consul Caravan Camp');
    expectNotSeated(state, 'Orin Hart', 'Captain Torin');
  }, 120_000);

  it('must-fail-first: tabletop 56002 Greyhollow Inn, Talk to Bryn Ingram does not seat The Entity Below', async () => {
    const state = await play('dnd', 'cursed-keep', 56002, [], ['Travel toward Greyhollow Inn', 'Walk on', 'Talk to Bryn Ingram']);
    expect(state.currentLocation).toBe('Greyhollow Inn');
    expectNotSeated(state, 'Oskar the Woodcutter', 'The Entity Below');
  }, 120_000);

  it('must-fail-first: LitRPG 56000 Cathedral Close, Talk to Nessa Ashford does not seat Essa', async () => {
    const state = await play('litrpg', 'summoned-pact', 56000, [], ['Travel toward Cathedral Close', 'Walk on', 'Talk to Nessa Ashford']);
    expect(state.currentLocation).toBe('Cathedral Close');
    expectNotSeated(state, 'Nessa Ashford', 'Essa');
  }, 120_000);
});
