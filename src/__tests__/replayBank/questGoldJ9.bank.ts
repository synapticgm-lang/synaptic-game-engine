/**
 * Queue j job j9 (D-144, D-103) — quest completion gold scaled by player level, the chain gold bonus on it, and
 * the +1 standing for a chain of 4-5 paid to the giver, the town or location, or a guild or faction as the
 * quest's data indicates. Through the live turn (resolveTurnHeadless), with the same fixture setup as
 * questChain104.bank.ts: Story RPG salt-road-heist 56001 after Quick start, and tabletop cursed-keep 56002 at
 * Greyhollow Inn; earlier chain steps completed and the last quest at its last step.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { libraryMode, rolePool } from '../../data/quests/questLibrary';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { generateLibraryQuest } from '../../game/questGenerator';
import { createHashRng } from '../../game/seededRng';
import type { GameState, Quest, Settings } from '../../game/types';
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

const settings = (): Settings =>
  ({ ...createDefaultSettings(), subscriptionTier: 'free', classicMemorableImages: false, visualMode: 'classic' }) as Settings;

const turn = (state: GameState, input: string) => resolveTurnHeadless(state, settings(), input, { dryRun: false });

async function pick(state: GameState, actionId: string): Promise<GameState> {
  const chip = (state.offeredPad?.chips ?? []).find((c) => c.actionId === actionId);
  if (!chip) throw new Error(`fixture setup: no ${actionId} on pad ${JSON.stringify(state.offeredPad?.chips ?? [])}`);
  return turn(state, chip.label);
}

function fresh(): void {
  resetWriterQueue();
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
}

async function storyRpgStart(): Promise<GameState> {
  fresh();
  const s = stampOpening(buildNewGameState({ bibleId: 'salt-road-heist', characterName: 'Jax', seed: 56001, personality: 'cold-system', engineMode: 'rpg' }).state);
  return turn(s, 'Quick start');
}

async function tabletopInn(): Promise<GameState> {
  fresh();
  let s = stampOpening(buildNewGameState({ bibleId: 'cursed-keep', characterName: 'Jax', seed: 56002, personality: 'chilled-gm', engineMode: 'dnd' }).state);
  s = await pick(s, 'exit:ck-hub-inn:travel');
  for (let i = 0; i < 6 && s.currentLocation !== 'Greyhollow Inn'; i++) {
    const step = (s.offeredPad?.chips ?? []).find((c) => c.actionId === 'journey:onward' || /^journey:meeting:.*:slip$/.test(c.actionId));
    if (!step) break;
    s = await pick(s, step.actionId);
  }
  expect(s.currentLocation).toBe('Greyhollow Inn');
  return s;
}

const CHAIN_ID = 'chain-j9-1';

function seedFor(questId: string, chains: boolean): string {
  for (let i = 1; i < 50000; i++) {
    const roll = createHashRng(String(i), questId, 'chain')();
    if (chains ? roll < 0.1 : roll >= 0.85) return String(i);
  }
  throw new Error('no seed');
}

function chainAtLastStep(
  state: GameState,
  giverName: string,
  role: string,
  length: number,
  chains: boolean,
  lastBlueprintId?: string,
): { state: GameState; quest: Quest } {
  const mode = libraryMode(state.engineMode)!;
  const giver = (state.npcMemories ?? []).find((m) => m.npcName === giverName);
  if (!giver) throw new Error(`fixture setup: ${giverName} not on record`);
  const here = state.currentLocation!;
  const built: Quest[] = [];
  for (const bp of rolePool(role).filter((b) => b.modes.includes(mode) && b.repeatPolicy !== 'resource')) {
    if (built.length === length) break;
    const step = built.length + 1;
    const q = generateLibraryQuest(state, { blueprintId: bp.id, giver: giverName, place: here, targetPlace: here, questId: `${CHAIN_ID}-s${step}` }).quest;
    if (q) built.push(q);
  }
  expect(built).toHaveLength(length);
  const chain = built.map((q, i): Quest => {
    const last = i === length - 1;
    const objectives = (q.objectives ?? []).map((o, k, all) => ({ ...o, completed: !last || k < all.length - 1 }));
    return {
      ...q,
      ...(last && lastBlueprintId ? { blueprintId: lastBlueprintId } : {}),
      objectives,
      status: last ? 'active' : 'completed',
      revealedTurn: 0,
      activatedTurn: 0,
      ...(length > 1 ? { chain: { id: CHAIN_ID, step: i + 1, ...(last ? {} : { next: 'chained' as const }) } } : {}),
    };
  });
  const quest = chain[length - 1]!;
  return {
    quest,
    state: {
      ...state,
      seed: seedFor(quest.id, chains),
      quests: [...(state.quests ?? []).map((q) => ({ ...q, status: 'completed' as const })), ...chain],
      npcMemories: (state.npcMemories ?? []).map((m) => (m.npcId === giver.npcId ? { ...m, roleHint: role, cue: undefined, offerRolls: undefined } : m)),
    },
  };
}

async function lastStepRoute(state: GameState, quest: Quest): Promise<{ state: GameState; label: string }> {
  const chips = state.offeredPad?.chips ?? [];
  const settle = chips.find((c) => c.actionId === 'INTENT_WAIT' || c.actionId === 'INTENT_LOOK_AROUND') ?? chips.find((c) => /^person:.*:talk$/.test(c.actionId));
  if (!settle) throw new Error(`fixture setup: no settling chip on ${JSON.stringify(chips)}`);
  const ready = await turn(state, settle.label);
  const pad = ready.offeredPad?.chips ?? [];
  const route = pad.find((c) => c.actionId.startsWith(`quest-route:${quest.id}:`)) ?? pad.find((c) => c.actionId === `object:place:${ready.currentLocation}:search`);
  if (!route) throw new Error(`no route chip on ${JSON.stringify(ready.offeredPad?.chips ?? [])}`);
  return { state: ready, label: route.label };
}

const statusLines = (s: GameState): string[] => [...(s.log ?? [])].reverse().find((e) => e.role === 'gm')?.systemLog ?? [];
const goldLine = (lines: string[], label: RegExp): number | null => {
  for (const l of lines) {
    const m = l.match(/^Gold: \+(\d+) \((.+)\)$/);
    if (m && label.test(m[2]!)) return Number(m[1]);
  }
  return null;
};
const standingRows = (s: GameState) => s.worldLedger?.factionStandings ?? [];

async function completeRpg(length: number, level: number, chains = false, lastBlueprintId?: string) {
  const start = await storyRpgStart();
  const leveled: GameState = { ...start, character: { ...start.character, level } };
  const fixture = chainAtLastStep(leveled, 'Sefa Elder', 'elder', length, chains, lastBlueprintId);
  const { state, label } = await lastStepRoute(fixture.state, fixture.quest);
  const done = await turn(state, label);
  expect(done.quests!.find((q) => q.id === fixture.quest.id)!.status).toBe('completed');
  return { before: state, done, quest: fixture.quest };
}

describe('queue j job j9 — quest gold by level, chain gold and standing (D-144, D-103)', () => {
  beforeAll(() => installNodeShims());

  it('must-fail-first: completing a quest pays gold scaled by player level, shown as a STATUS line', async () => {
    const low = await completeRpg(1, 1);
    const high = await completeRpg(1, 10);
    const lowPaid = goldLine(statusLines(low.done), /^quest complete: /);
    const highPaid = goldLine(statusLines(high.done), /^quest complete: /);
    expect(lowPaid).toBe(5);
    expect(highPaid).toBe(50);
    expect(low.done.gold! - (low.before.gold ?? 0)).toBeGreaterThanOrEqual(5);
    expect(high.done.gold! - (high.before.gold ?? 0)).toBeGreaterThanOrEqual(50);
  }, 600_000);

  it('must-fail-first: tabletop completion pays the same level-scaled quest gold', async () => {
    const inn = await tabletopInn();
    const { state, quest } = chainAtLastStep({ ...inn, character: { ...inn.character, level: 4 } }, 'Bryn Ingram', 'innkeeper', 3, false);
    const bryn = state.npcMemories!.find((m) => m.npcName === 'Bryn Ingram')!.npcId;
    const done = await pick(state, `person:${bryn}:talk`);
    expect(done.quests!.find((q) => q.id === quest.id)!.status).toBe('completed');
    expect(goldLine(statusLines(done), /^quest complete: /)).toBe(20);
    expect(goldLine(statusLines(done), /^chain bonus: 3 quests, \+20%$/)).toBe(4);
  }, 600_000);

  it('must-fail-first: the final quest of a two-quest chain adds +10% of its quest gold', async () => {
    const { done } = await completeRpg(2, 10);
    expect(done.quests!.find((q) => q.id === `${CHAIN_ID}-s2`)!.chain?.next).toBe('ended');
    const lines = statusLines(done);
    expect(goldLine(lines, /^quest complete: /)).toBe(50);
    expect(goldLine(lines, /^chain bonus: 2 quests/)).toBe(5);
  }, 600_000);

  it('must-fail-first: the final quest of a three-quest chain adds +20% of its quest gold', async () => {
    const { done } = await completeRpg(3, 10);
    const lines = statusLines(done);
    expect(goldLine(lines, /^quest complete: /)).toBe(50);
    expect(goldLine(lines, /^chain bonus: 3 quests/)).toBe(10);
  }, 600_000);

  it('must-fail-first: a four-quest chain adds +30% gold and +1 standing with the giver', async () => {
    const { before, done } = await completeRpg(4, 10);
    const lines = statusLines(done);
    expect(goldLine(lines, /^quest complete: /)).toBe(50);
    expect(goldLine(lines, /^chain bonus: 4 quests/)).toBe(15);
    const row = standingRows(done).find((f) => f.name === 'Sefa Elder');
    const was = standingRows(before).find((f) => f.name === 'Sefa Elder')?.influence ?? 0;
    expect(row).toBeTruthy();
    expect((row!.influence ?? 0) - was).toBe(1);
    expect(lines.some((l) => /^Standing: \+1 with Sefa Elder \(chain bonus: 4 quests\)$/.test(l))).toBe(true);
  }, 600_000);

  it('must-fail-first: a four-quest chain whose quest data names a guild pays the standing to the guild', async () => {
    const { done } = await completeRpg(4, 10, false, 'GLD-01');
    const row = standingRows(done).find((f) => f.kind === 'guild');
    expect(row).toBeTruthy();
    expect(row!.influence).toBe(1);
    expect(standingRows(done).some((f) => f.name === 'Sefa Elder')).toBe(false);
  }, 600_000);

  it('must-fail-first: a four-quest chain whose quest is given for the town pays the standing to the location', async () => {
    const { done } = await completeRpg(4, 10, false, 'BTY-08');
    const row = standingRows(done).find((f) => f.kind === 'place');
    expect(row).toBeTruthy();
    expect(row!.name).toBe(done.currentLocation);
    expect(row!.influence).toBe(1);
  }, 600_000);
});
