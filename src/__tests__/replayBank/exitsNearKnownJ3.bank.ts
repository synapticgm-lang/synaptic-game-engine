/**
 * Queue j job j3 — D-137: an exit or door is offered only when the player is near it and knows it is there.
 * Hidden doors stay hidden until found or known about. 4/4/3 stays, and typed travel to a named exit stays (D-113).
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { revealInteriorSecret } from '../../game/mapEngine';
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
    get length() { return store.size; },
  } as Storage;
  g.localStorage = ls;
  if (!g.window) g.window = { localStorage: ls };
}

const settings = (): Settings =>
  ({ ...createDefaultSettings(), subscriptionTier: 'free', classicMemorableImages: false, visualMode: 'classic' }) as Settings;

function newGame(seed: number, engineMode: EngineMode, bibleId: string): GameState {
  resetWriterQueue();
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  return stampOpening(buildNewGameState({ bibleId, characterName: 'Jax', seed, personality: 'cold-system', engineMode }).state);
}

const chips = (s: GameState) => s.offeredPad?.chips ?? [];
const labels = (s: GameState) => chips(s).map((c) => `${c.label} [${c.actionId}]`);

async function pick(state: GameState, actionId: string): Promise<GameState> {
  const chip = chips(state).find((c) => c.actionId === actionId);
  if (!chip) throw new Error(`fixture setup: no ${actionId} on pad ${JSON.stringify(labels(state))}`);
  return resolveTurnHeadless(state, settings(), chip.label, { dryRun: false });
}

async function atCathedralClose(): Promise<GameState> {
  const opening = newGame(56000, 'litrpg', 'summoned-pact');
  let state = await pick(opening, 'exit:sp-hub-cathedral-close:travel');
  state = await pick(state, 'journey:onward');
  expect(state.currentLocation).toBe('Cathedral Close');
  return state;
}

async function atUndercroft(): Promise<GameState> {
  let state = await atCathedralClose();
  state = await resolveTurnHeadless(state, settings(), 'Go down into the Cathedral Undercroft', { dryRun: false, typed: true });
  state = await pick(state, 'journey:onward');
  expect(state.currentLocation).toBe('Cathedral Undercroft');
  expect(state.activeDungeon?.blueprintId).toBe('interior-plan');
  return state;
}

function standAt(s: GameState, nodeId: string): GameState {
  const d = s.activeDungeon!;
  return {
    ...s,
    activeDungeon: { ...d, currentNodeId: nodeId, visitedNodeIds: Array.from(new Set([...d.visitedNodeIds, nodeId])) },
  };
}

const namesRoom = (s: GameState, room: string) =>
  chips(s).some((c) => c.label.toLowerCase().includes(room.toLowerCase()));

describe('j3 — doors and exits offered only when near and known (D-137)', () => {
  beforeAll(() => installNodeShims());

  it('must-fail-first: inside Cathedral Undercroft the pad offers the doorway to the next room, Nave', async () => {
    const inside = await atUndercroft();
    const after = await resolveTurnHeadless(inside, settings(), 'Look around', { dryRun: false });
    expect(after.activeDungeon?.currentNodeId).toBe('entry');
    expect(chips(after)).toHaveLength(4);
    expect(namesRoom(after, 'Nave'), JSON.stringify(labels(after))).toBe(true);
  }, 120_000);

  it('must-fail-first: deep in the Crypt the pad does not offer travel to the outside place Contract Hall', async () => {
    const inside = await atUndercroft();
    const after = await resolveTurnHeadless(standAt(inside, 'crypt'), settings(), 'Look around', { dryRun: false });
    expect(after.activeDungeon?.currentNodeId).toBe('crypt');
    expect(chips(after)).toHaveLength(4);
    expect(chips(after).some((c) => /Contract Hall|Lowmarket|West Wall/.test(c.label)), JSON.stringify(labels(after))).toBe(false);
    expect(namesRoom(after, 'Ossuary') || namesRoom(after, 'Stairs'), JSON.stringify(labels(after))).toBe(true);
  }, 120_000);

  it('must-fail-first: the hidden door from the Vault to the Reliquary is not offered until it is found, and is offered once found', async () => {
    const inside = await atUndercroft();
    const hidden = await resolveTurnHeadless(standAt(inside, 'vault'), settings(), 'Look around', { dryRun: false });
    expect(hidden.activeDungeon?.currentNodeId).toBe('vault');
    expect(chips(hidden)).toHaveLength(4);
    expect(namesRoom(hidden, 'Reliquary'), JSON.stringify(labels(hidden))).toBe(false);

    const foundState = standAt(inside, 'vault');
    const revealed: GameState = {
      ...foundState,
      activeDungeon: revealInteriorSecret(foundState.activeDungeon!, 'reliquary'),
    };
    const found = await resolveTurnHeadless(revealed, settings(), 'Look around', { dryRun: false });
    expect(chips(found)).toHaveLength(4);
    expect(namesRoom(found, 'Reliquary'), JSON.stringify(labels(found))).toBe(true);
  }, 120_000);

  it('Cathedral Close still lists the dungeon entrance Cathedral Undercroft as a reachable exit, and typed travel to it still sets out (D-113)', async () => {
    const close = await atCathedralClose();
    const moved = await resolveTurnHeadless(close, settings(), 'Go down into the Cathedral Undercroft', { dryRun: false, typed: true });
    expect(moved.journey?.to ?? moved.currentLocation).toBe('Cathedral Undercroft');
    expect(chips(close)).toHaveLength(4);
  }, 120_000);
});
