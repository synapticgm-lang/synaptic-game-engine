/**
 * Brief 104 — Quest Library chains through the live turn (resolveTurnHeadless). Story RPG salt-road-heist 56001
 * after Quick start, and tabletop cursed-keep 56002 at Greyhollow Inn. Fixture setup, as if earlier play had done
 * it: the opening quests are finished (so the library quest is the quest in focus), the giver holds a role-pool
 * role, earlier chain steps are completed, and the current quest stands at its last step. The player then takes
 * the last step's person route on the live path. The world seed is picked so the chain roll lands as each test needs.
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

const CHAIN_ID = 'chain-104-1';

/** A world seed whose chain roll for this quest lands under 0.10 (always chains) or at/over 0.85 (never chains). */
function seedFor(questId: string, chains: boolean): string {
  for (let i = 1; i < 50000; i++) {
    const roll = createHashRng(String(i), questId, 'chain')();
    if (chains ? roll < 0.1 : roll >= 0.85) return String(i);
  }
  throw new Error('no seed');
}

/** Fixture: a chain of `length` library quests from the giver; earlier steps completed, the last at its last step. */
function chainAtLastStep(state: GameState, giverName: string, role: string, length: number, chains: boolean): { state: GameState; quest: Quest } {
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
      objectives,
      status: last ? 'active' : 'completed',
      revealedTurn: 0,
      activatedTurn: 0,
      chain: { id: CHAIN_ID, step: i + 1, ...(last ? {} : { next: 'chained' as const }) },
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

/** One turn so the pad is rebuilt around the fixture (the quest in focus offers its route chips), then its route chip. */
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

describe('brief 104 — seeded chain roll, capped completion bonus, packet facts', () => {
  beforeAll(() => installNodeShims());

  it('must-fail-first: the chain roll is seeded and replay-stable, and the follow-on is offered with its "follows" fact', async () => {
    const start = await storyRpgStart();
    const fixture = chainAtLastStep(start, 'Sefa Elder', 'elder', 1, true);
    const { quest } = fixture;
    const { state, label } = await lastStepRoute(fixture.state, quest);
    const done = await turn(state, label);
    const again = await turn(state, label);
    const resolved = done.quests!.find((q) => q.id === quest.id)!;
    expect(resolved.status).toBe('completed');
    expect(resolved.chain).toEqual({ id: CHAIN_ID, step: 1, next: 'chained' });
    const giver = done.npcMemories!.find((m) => m.npcName === 'Sefa Elder')!;
    const cue = giver.cue!;
    expect(cue).toMatchObject({ source: 'chain', state: 'offered', visit: '', follows: { questId: quest.id, name: quest.name, outcome: 'success' } });
    expect(again.quests!.find((q) => q.id === quest.id)!.chain).toEqual(resolved.chain);
    expect(again.npcMemories!.find((m) => m.npcName === 'Sefa Elder')!.cue).toEqual(cue);

    const sent = writerQueue.payloads.length;
    const settle = (done.offeredPad?.chips ?? []).find((c) => c.actionId === 'INTENT_WAIT' || c.actionId === 'INTENT_LOOK_AROUND')!;
    const offered = await turn(done, settle.label);
    expect(writerQueue.payloads.slice(sent).join('\n')).toContain(`(follows: ${quest.name}, which succeeded)`);
    const chip = (offered.offeredPad?.chips ?? []).find((c) => c.actionId === `quest-offer:${giver.npcId}:${cue.blueprintId}`);
    expect(chip).toBeTruthy();
    const taken = await turn(offered, chip!.label);
    const followOn = taken.quests!.find((q) => q.blueprintId === cue.blueprintId && q.status === 'active');
    expect(followOn?.chain).toEqual({ id: CHAIN_ID, step: 2 });
  }, 600_000);

  it('g7 review must-fail-first: a chain rolls on only to a follow-on that binds where its giver is, so it is offered on their next turn', async () => {
    const start = await storyRpgStart();
    const fixture = chainAtLastStep(start, 'Sefa Elder', 'elder', 1, true);
    const { quest } = fixture;
    // World seed 4 chains this quest, and its first follow-on draw is GRD-07 (fragments @3-places), which D-117 cannot bind.
    const { state, label } = await lastStepRoute({ ...fixture.state, seed: '4' }, quest);
    const done = await turn(state, label);
    expect(done.quests!.find((q) => q.id === quest.id)!.chain).toEqual({ id: CHAIN_ID, step: 1, next: 'chained' });
    const giver = done.npcMemories!.find((m) => m.npcName === 'Sefa Elder')!;
    const settle = (done.offeredPad?.chips ?? []).find((c) => c.actionId === 'INTENT_WAIT' || c.actionId === 'INTENT_LOOK_AROUND')!;
    const offered = await turn(done, settle.label);
    const cue = offered.npcMemories!.find((m) => m.npcId === giver.npcId)!.cue!;
    expect(cue).toMatchObject({ source: 'chain', state: 'offered' });
    expect(cue.visit).not.toBe('');
    expect((offered.offeredPad?.chips ?? []).some((c) => c.actionId === `quest-offer:${giver.npcId}:${cue.blueprintId}`)).toBe(true);
  }, 600_000);

  it('must-fail-first: the final quest of a three-quest chain pays +20% of its completion XP and one extra loot roll, as receipts only', async () => {
    const start = await storyRpgStart();
    const fixture = chainAtLastStep(start, 'Sefa Elder', 'elder', 3, false);
    const { quest } = fixture;
    const { state, label } = await lastStepRoute(fixture.state, quest);
    const sent = writerQueue.payloads.length;
    const done = await turn(state, label);
    expect(done.quests!.find((q) => q.id === quest.id)!.chain).toEqual({ id: CHAIN_ID, step: 3, next: 'ended' });
    const lines = statusLines(done);
    const paid = Number(lines.map((l) => l.match(/^XP Gained: (\d+) \(quest complete: /)?.[1]).find(Boolean));
    expect(paid).toBeGreaterThan(0);
    expect(lines).toContain(`XP Gained: ${Math.round(paid * 0.2)} (chain bonus: 3 quests, +20%)`);
    const loot = lines.find((l) => /^Loot: \[\w+\] .+ \(chain bonus: 3 quests\)$/.test(l));
    expect(loot).toBeTruthy();
    expect(done.inventory!.some((i) => loot!.includes(i.name))).toBe(true);
    expect(writerQueue.payloads.slice(sent).join('\n')).not.toMatch(/chain bonus/i);
  }, 600_000);

  it('must-fail-first: tabletop pays no chain XP bonus (SRD XP as written) but takes the extra treasure roll', async () => {
    const inn = await tabletopInn();
    const { state, quest } = chainAtLastStep(inn, 'Bryn Ingram', 'innkeeper', 3, false);
    const bryn = state.npcMemories!.find((m) => m.npcName === 'Bryn Ingram')!.npcId;
    const done = await pick(state, `person:${bryn}:talk`);
    expect(done.quests!.find((q) => q.id === quest.id)!.chain).toEqual({ id: CHAIN_ID, step: 3, next: 'ended' });
    const lines = statusLines(done);
    expect(lines.some((l) => /^XP Gained: \d+ \(chain bonus/.test(l))).toBe(false);
    expect(lines.some((l) => /^Loot: \[\w+\] .+ \(chain bonus: 3 quests\)$/.test(l))).toBe(true);
    const coin = Number(lines.map((l) => l.match(/^Gold: \+(\d+) \(chain bonus: 3 quests\)$/)?.[1]).find(Boolean) ?? 0);
    // D-144 (j9): the completion also pays level-scaled quest gold and the chain's +20% on it.
    const questGold = lines
      .map((l) => Number(l.match(/^Gold: \+(\d+) \((?:quest complete: |chain bonus: 3 quests, \+20%\))/)?.[1] ?? 0))
      .reduce((a, b) => a + b, 0);
    expect(questGold).toBeGreaterThan(0);
    expect(done.gold).toBe((state.gold ?? 0) + coin + questGold);
  }, 600_000);
});