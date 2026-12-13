/**
 * Brief 100 / D-100 — special-row clicks and typed free text reach the packet with a typed action id.
 * Base: the recruit, romance, ending and pick-up rows sent label-only clicks, and every typed line that was not a
 * chip label had no id, so the packet invariant failed missing-action-id ("something backfired", Try again looped).
 * Each case runs through resolveTurnHeadless from a live New Game painted by the headless host (HISTORY H18).
 * States not reachable by short play set only the facts the row builders read; the pad is then committed by a
 * live Wait turn, never built by hand.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { getCampaignBibleById } from '@/data/campaigns';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState } from '../../game/fateAutoplay';
import { resolveActionIdFromState } from '../../game/completedEventPacket';
import { debugLogger } from '../../game/debugLogger';
import { mockLiveOpeningStructuredReply } from '../../game/liveOpening';
import { resolveOpeningHookPick } from '../../game/openingEstablishment';
import { attachOpeningInstance, snapshotFromPickedHook } from '../../game/openingInstance';
import { PACKET_INVARIANT_RETRY_MESSAGE, STORYTELLER_RETRY_MESSAGE } from '../../game/openingWriterNotes';
import { resolveOfferedChoices } from '../../game/playTranscript';
import { createHeadlessTurnHost, resolveTurnHeadless } from '../../game/resolveTurn';
import { recruitPad } from '../../game/rules/companions';
import { ORIGIN_QUICK_START_CHIP } from '../../game/rules/rpgOrigin';
import { presentNpcNames } from '../../game/npcRelationships';
import { romancePad, rpgEndingChip } from '../../game/storyRpgProgress';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import type { EngineMode, GameState, Settings } from '../../game/types';
import { resetWriterQueue, writerQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

const HEADLESS = { dryRun: false, liveOpeningWriter: async (s: GameState) => mockLiveOpeningStructuredReply(s) };
const TYPED = { ...HEADLESS, typed: true };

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

function settings(extra: Partial<Settings> = {}): Settings {
  return { ...createDefaultSettings(), subscriptionTier: 'free', classicMemorableImages: false, visualMode: 'classic', ...extra } as Settings;
}

async function paintLive(bibleId: string, seed: number, engineMode: EngineMode): Promise<GameState> {
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const { state: raw, bible } = buildNewGameState({ bibleId, characterName: 'Jax', seed, personality: 'cold-system', engineMode });
  const picked = resolveOpeningHookPick(getCampaignBibleById(bible.id)!, raw.seed);
  const attached = attachOpeningInstance(raw, snapshotFromPickedHook(picked), picked?.text);
  const fresh = { ...attached, openingEstablishment: { ...attached.openingEstablishment!, sceneWritten: false } };
  const painted = await createHeadlessTurnHost(fresh, settings(), HEADLESS).paintLiveOpeningPage(fresh, settings());
  expect(painted.failed, `${engineMode} page 1 painted`).toBe(false);
  return painted.state;
}

function lastGm(state: GameState): string {
  return [...(state.log ?? [])].reverse().find((e) => e.role === 'gm')?.content ?? '';
}

function newStatusLines(before: GameState, after: GameState): string[] {
  return (after.log ?? []).slice((before.log ?? []).length).flatMap((e) => e.systemLog ?? []);
}

/** ActionBar / System-row rule: the committed chip with this label sends its action id, else the label. */
function actionBarSend(state: GameState, label: string): string {
  return state.offeredPad?.chips?.find((c) => c.label === label)?.actionId || label;
}

type Trace = { case: string; send: string; chipIds: string[]; resolved: string | null; packetActionId: string | null; invariant: string };

const traces: Trace[] = [];

async function traceSend(name: string, s: GameState, send: string, st: Settings = settings(), opts: typeof HEADLESS = HEADLESS) {
  const spy = vi.spyOn(debugLogger, 'record');
  const after = await resolveTurnHeadless(s, st, send, opts);
  const warn = spy.mock.calls.find((c: unknown[]) => c[0] === 'WARN' && c[1] === 'packet-invariant')?.[2] as
    | { check?: string; actionId?: string | null }
    | undefined;
  spy.mockRestore();
  const trace: Trace = {
    case: name,
    send,
    chipIds: (s.offeredPad?.chips ?? []).map((c) => c.actionId),
    resolved: resolveActionIdFromState(s, send),
    packetActionId: warn ? (warn.actionId ?? null) : (after.completedEvent?.actionId ?? null),
    invariant: warn ? String(warn.check) : 'pass',
  };
  traces.push(trace);
  return { after, trace };
}

function expectLanded(after: GameState, trace: Trace): void {
  expect(trace.invariant, JSON.stringify(trace)).toBe('pass');
  expect(lastGm(after)).not.toBe(PACKET_INVARIANT_RETRY_MESSAGE);
  expect(lastGm(after)).not.toBe(STORYTELLER_RETRY_MESSAGE);
}

const SCENE_OPTIONS: Record<string, number> = { litrpg: 4, rpg: 4, dnd: 3 };

function expectNormalPad(after: GameState, mode: string): void {
  const shown = resolveOfferedChoices(after);
  expect(shown.length, `${mode} scene options ${JSON.stringify(shown)}`).toBe(SCENE_OPTIONS[mode]);
  expect(after.offeredPad?.chips?.some((c) => c.kind === 'story-retry')).toBeFalsy();
}

/** The person the page-1 Talk chip addresses, seated in the scene (D-90a: addressable means present). */
function seatTalkTarget(s: GameState): { state: GameState; name: string } {
  const slug = (s.offeredPad?.chips ?? []).find((c) => /^person:name:[^:]+:talk$/.test(c.actionId))?.actionId.split(':')[2] ?? '';
  expect(slug, 'a Talk chip on page 1').toBeTruthy();
  const name = slug.charAt(0).toUpperCase() + slug.slice(1);
  const here = s.currentLocation;
  const npcMemories = (s.npcMemories ?? []).map((m) => (m.npcName.toLowerCase() === slug ? { ...m, location: here, present: true } : m));
  return { state: { ...s, npcMemories, sceneFacts: { ...(s.sceneFacts ?? {}), present: [...(s.sceneFacts?.present ?? []), name] } } as GameState, name };
}

/** Commit the pad for the hand-set facts by play: the live Wait chip through resolveTurnHeadless. */
async function commitByWait(s: GameState, st: Settings = settings()): Promise<GameState> {
  const wait = (s.offeredPad?.chips ?? []).find((c) => c.actionId === 'INTENT_WAIT');
  expect(wait, `Wait on ${JSON.stringify(s.offeredPad?.chips?.map((c) => c.actionId))}`).toBeTruthy();
  const after = await resolveTurnHeadless(s, st, wait!.actionId, HEADLESS);
  expect(lastGm(after)).not.toBe(PACKET_INVARIANT_RETRY_MESSAGE);
  return after;
}

function withBand(s: GameState, name: string, disposition: string): GameState {
  return {
    ...s,
    arcDirector: { ...(s.arcDirector ?? {}), npcRelationships: [...(s.arcDirector?.npcRelationships ?? []), { npcName: name, disposition }] },
  } as GameState;
}

let litrpg: GameState;
let rpg: GameState;
let dnd: GameState;

describe('brief 100 special-row clicks and typed free text through the live resolveTurn path', () => {
  beforeAll(async () => {
    installNodeShims();
    resetWriterQueue();
    litrpg = await paintLive('summoned-pact', 56001, 'litrpg');
    const rpgPainted = await paintLive('salt-road-heist', 56001, 'rpg');
    rpg = rpgPainted.offeredPad?.chips?.some((c) => c.actionId.startsWith('origin:'))
      ? await resolveTurnHeadless(rpgPainted, settings(), ORIGIN_QUICK_START_CHIP, HEADLESS)
      : rpgPainted;
    dnd = await paintLive('cursed-keep', 56002, 'dnd');
  }, 300_000);
  afterEach(() => {
    vi.restoreAllMocks();
    resetWriterQueue();
  });

  it('1 Story RPG: click the recruit chip -> companion joins, no backfired page, 4 scene options', async () => {
    const seated = seatTalkTarget(rpg);
    const name = seated.name;
    expect(presentNpcNames(seated.state)).toContain(name);
    // Minimum fact the recruit row reads: this NPC's stored approval band is Friendly.
    const s = await commitByWait(withBand(seated.state, name, 'friendly'));
    const label = recruitPad(s)?.[0];
    expect(label).toBe(`Ask ${name} to join you`);
    const { after, trace } = await traceSend('recruit', s, actionBarSend(s, label!));
    expectLanded(after, trace);
    expect(trace.packetActionId).toBe(`recruit:${name}`);
    expect((after.companions ?? []).some((c) => c.name === name && c.recruited)).toBe(true);
    expectNormalPad(after, 'rpg');
  });

  it('2 Story RPG, romance on: click the romance chip -> romance receipt, no backfired page', async () => {
    const seated = seatTalkTarget(rpg);
    const name = seated.name;
    // Minimum facts the romance row reads: a recruited companion whose band is Loyal.
    const companion = { id: `companion-${name.toLowerCase()}`, name, type: 'party', role: 'companion', hp: 8, maxHp: 8, maintenanceCost: 'none', recruited: true };
    const romanceOn = settings({ romanceSubplots: true });
    const s = await commitByWait(withBand({ ...seated.state, companions: [...(rpg.companions ?? []), companion as never] }, name, 'loyal'), romanceOn);
    const label = romancePad(s, true)?.[0];
    expect(label).toBe(`Tell ${name} how you feel`);
    const { after, trace } = await traceSend('romance', s, actionBarSend(s, label!), romanceOn);
    expectLanded(after, trace);
    expect(trace.packetActionId).toBe(`romance:${name}`);
    expect(newStatusLines(s, after).some((l) => l.startsWith('Romance: ')), JSON.stringify(newStatusLines(s, after))).toBe(true);
  });

  it('3 Story RPG: click the ending chip -> Ending receipt, no backfired page', async () => {
    // Minimum facts the ending row reads: the main quest's objectives are done.
    const s = await commitByWait({
      ...rpg,
      quests: (rpg.quests ?? []).map((q) => (q.type === 'main' ? { ...q, status: 'completed' as const, objectives: (q.objectives ?? []).map((o) => ({ ...o, completed: true })) } : q)),
    });
    const label = rpgEndingChip(s);
    expect(label, 'ending offered').toBeTruthy();
    const { after, trace } = await traceSend('ending', s, actionBarSend(s, label!));
    expectLanded(after, trace);
    expect(trace.packetActionId).toBe('ending:rpg');
    expect(newStatusLines(s, after).some((l) => l.startsWith('Ending: ')), JSON.stringify(newStatusLines(s, after))).toBe(true);
  });

  it('4 Loose item: click pick-up -> item in inventory, no backfired page', async () => {
    // Minimum facts the floor bar reads: an explorable dungeon node with one loose item.
    const item = { id: 'loose-1', label: 'Rusty key', item: { id: 'item-key', name: 'Rusty key', rarity: 'Common', quantity: 1 } };
    const s = await commitByWait({
      ...rpg,
      activeDungeon: {
        blueprintId: 'bp-100',
        dungeonName: 'Quay Cellar',
        tier: 1,
        dangerTier: 1,
        currentZLevel: 0,
        currentNodeId: 'n1',
        visitedNodeIds: ['n1'],
        clearedNodeIds: [],
        nodes: [{ id: 'n1', name: 'Brine Cellar', description: 'Wet stone.', connections: [], hidden: { traps: [], lootables: [], secrets: [], mobs: [], looseItems: [item] } }],
      } as never,
    });
    // LooseItemsBar: the committed pick-up chip for this item sends its id (base sent the item label).
    const send = s.offeredPad?.chips?.find((c) => c.actionId === `pickup:${item.id}`)?.actionId ?? item.label;
    const { after, trace } = await traceSend('pickup', s, send);
    expectLanded(after, trace);
    expect((after.inventory ?? []).some((i) => i.name === 'Rusty key')).toBe(true);
  });

  for (const [mode, get] of [['litrpg', () => litrpg], ['rpg', () => rpg], ['dnd', () => dnd]] as const) {
    for (const line of ['I hum a tune', 'look around']) {
      it(`5 typed box ${mode}: "${line}" -> typed:<kind>, no backfired page, normal next pad`, async () => {
        const { after, trace } = await traceSend(`typed ${mode}`, get(), line, settings(), TYPED);
        expectLanded(after, trace);
        expect(trace.packetActionId).toMatch(/^typed:/);
        expectNormalPad(after, mode);
      });
    }
  }

  it('5b typed box: a line that is a committed chip label keeps that chip id', async () => {
    const chip = (rpg.offeredPad?.chips ?? []).find((c) => /^person:name:[^:]+:talk$/.test(c.actionId))!;
    const { after, trace } = await traceSend('typed chip label', rpg, chip.label, settings(), TYPED);
    expectLanded(after, trace);
    expect(trace.packetActionId).toBe(chip.actionId);
  });

  it('6 guard: a label-only click that is not typed-box input and not on the pad still fails missing-action-id', async () => {
    const { after, trace } = await traceSend('guard label click', rpg, 'Ask Nobody to join you');
    expect(trace.resolved).toBeNull();
    expect(trace.invariant).toBe('missing-action-id');
    expect(lastGm(after)).toBe(PACKET_INVARIANT_RETRY_MESSAGE);
  });

  it('7 guard: Try again after a typed-line failure page keeps the typed source', async () => {
    // A writer miss (no story body) gives the Try again page for the typed line.
    writerQueue.text = JSON.stringify({ refs: [], lines: [] });
    const failed = await resolveTurnHeadless(litrpg, settings(), 'I hum a tune', TYPED);
    expect(lastGm(failed)).toBe(STORYTELLER_RETRY_MESSAGE);
    expect(failed.pendingWriterRetry?.act).toBe('I hum a tune');
    expect((failed.pendingWriterRetry as { typed?: boolean } | null | undefined)?.typed).toBe(true);
    resetWriterQueue();
    const { after, trace } = await traceSend('try again', failed, 'story:try-again');
    expectLanded(after, trace);
    expect(trace.packetActionId).toMatch(/^typed:/);
  });

  it('print the trace', () => {
    console.log(`BRIEF100-TRACE ${JSON.stringify(traces, null, 1)}`);
  });
});
