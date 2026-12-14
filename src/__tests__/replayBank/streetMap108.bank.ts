/**
 * Brief 108 — a street map follows HERE.
 * Stub probe on 30f2c889: the street map built on the road kept its road title after arrival
 * (`presentLocalAreaMap` kept any usable old title), so Cathedral Close, Consul Caravan Camp and Keep Gate
 * were drawn as "On the road between places". On the road leg the road map is right and stays.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { isStreetMap } from '../../game/placeAuthority';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { ORIGIN_QUICK_START_CHIP } from '../../game/rules/rpgOrigin';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { isRoadLabel } from '../../game/travelJourney';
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

function settings(): Settings {
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  return {
    ...createDefaultSettings(),
    subscriptionTier: 'free',
    classicMemorableImages: false,
    visualMode: 'classic',
  } as Settings;
}

function litrpg56000(): GameState {
  const { state } = buildNewGameState({
    bibleId: 'summoned-pact',
    characterName: 'Jax',
    seed: 56000,
    personality: 'cold-system',
    engineMode: 'litrpg',
  });
  return stampOpening(state);
}

function rpg56001(): GameState {
  const { state } = buildNewGameState({
    bibleId: 'salt-road-heist',
    characterName: 'Jax',
    seed: 56001,
    personality: 'cold-system',
    engineMode: 'rpg',
  });
  return stampOpening(state);
}

function tabletop56002(): GameState {
  const { state } = buildNewGameState({
    bibleId: 'cursed-keep',
    characterName: 'Jax',
    seed: 56002,
    personality: 'chilled-gm',
    engineMode: 'dnd',
    tabletopCreation: true,
  });
  return stampOpening(state);
}

async function send(state: GameState, label: string): Promise<GameState> {
  const next = await resolveTurnHeadless(state, settings(), label, { dryRun: false });
  expect(writerQueue.openRouterCalls).toBe(0);
  return next;
}

async function pick(state: GameState, actionId: string): Promise<GameState> {
  const chip = (state.offeredPad?.chips ?? []).find((c) => c.actionId === actionId);
  if (!chip) throw new Error(`fixture setup: no ${actionId} on ${JSON.stringify(state.offeredPad?.chips)}`);
  return send(state, chip.label);
}

async function travel(state: GameState, exitId: string): Promise<{ onRoad: GameState; arrived: GameState }> {
  const onRoad = await pick(state, exitId);
  expect(isRoadLabel(onRoad.currentLocation)).toBe(true);
  const arrived = await pick(onRoad, 'journey:onward');
  return { onRoad, arrived };
}

function streetName(state: GameState): string {
  expect(isStreetMap(state.activeDungeon), `map kind ${state.activeDungeon?.blueprintId ?? 'none'}`).toBe(true);
  return state.activeDungeon!.dungeonName;
}

describe('brief 108 — a street map follows HERE', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: LitRPG 56000 Cathedral Close is drawn as Cathedral Close on arrival', async () => {
    resetWriterQueue();
    const { arrived } = await travel(litrpg56000(), 'exit:sp-hub-cathedral-close:travel');
    expect(arrived.currentLocation).toBe('Cathedral Close');
    expect(streetName(arrived)).toBe('Cathedral Close');
  });

  it('must-fail-first: RPG 56001 Quick start then Consul Caravan Camp is drawn as the camp', async () => {
    resetWriterQueue();
    const started = await send(rpg56001(), ORIGIN_QUICK_START_CHIP);
    const { arrived } = await travel(started, 'exit:sr-hub-caravan:travel');
    expect(arrived.currentLocation).toBe('Consul Caravan Camp');
    expect(streetName(arrived)).toBe('Consul Caravan Camp');
  });

  it('must-fail-first: tabletop 56002 back at Keep Gate after the inn is drawn as Keep Gate', async () => {
    resetWriterQueue();
    const atInn = (await travel(tabletop56002(), 'exit:ck-hub-inn:travel')).arrived;
    expect(atInn.currentLocation).toBe('Greyhollow Inn');
    const { arrived } = await travel(atInn, 'exit:ck-hub-gate:travel');
    expect(arrived.currentLocation).toBe('Keep Gate');
    expect(streetName(arrived)).toBe('Keep Gate');
  });

  it('guard: on the road leg the map is the road map', async () => {
    resetWriterQueue();
    const { onRoad } = await travel(litrpg56000(), 'exit:sp-hub-cathedral-close:travel');
    expect(streetName(onRoad)).toBe(onRoad.currentLocation);
    const keepGate = await pick(tabletop56002(), 'exit:ck-hub-inn:travel');
    expect(streetName(keepGate)).toBe(keepGate.currentLocation);
  });
});
