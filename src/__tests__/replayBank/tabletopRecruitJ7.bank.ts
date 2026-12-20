/**
 * Queue j job j7 — D-140, D-141: tabletop recruiting follows the hireling and sidekick rules.
 * Hirelings are hired for daily coin (unskilled 2 SP, skilled 2 GP, SRD 5.2.1 services), and companions
 * won over in play travel with the player. Road "Search the area" stays and keeps its typed id.
 * Live path: paintLiveOpeningPage and resolveTurnHeadless on tabletop cursed-keep 56002.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { getCampaignBibleById } from '@/data/campaigns';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState } from '../../game/fateAutoplay';
import { mockLiveOpeningStructuredReply } from '../../game/liveOpening';
import { resolveOpeningHookPick } from '../../game/openingEstablishment';
import { attachOpeningInstance, snapshotFromPickedHook } from '../../game/openingInstance';
import { PACKET_INVARIANT_RETRY_MESSAGE, STORYTELLER_RETRY_MESSAGE } from '../../game/openingWriterNotes';
import { resolveOfferedChoices } from '../../game/playTranscript';
import { createHeadlessTurnHost, resolveTurnHeadless } from '../../game/resolveTurn';
import { recruitChips, recruitedCompanions } from '../../game/rules/companions';
import { purseCp, tabletopCoins } from '../../game/rules/coins';
import { presentNpcNames } from '../../game/npcRelationships';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import type { GameState, Settings } from '../../game/types';
import { resetWriterQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

const HEADLESS = { dryRun: false, liveOpeningWriter: async (s: GameState) => mockLiveOpeningStructuredReply(s) };

function installNodeShims(): void {
  const g = globalThis as unknown as { localStorage?: Storage; window?: { localStorage: Storage } };
  if (g.localStorage) return;
  const store = new Map<string, string>();
  g.localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  } as Storage;
  if (!g.window) g.window = { localStorage: g.localStorage };
}

function settings(): Settings {
  return { ...createDefaultSettings(), subscriptionTier: 'free', classicMemorableImages: false, visualMode: 'classic' } as Settings;
}

async function paintLive(): Promise<GameState> {
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const { state: raw, bible } = buildNewGameState({
    bibleId: 'cursed-keep',
    characterName: 'Jax',
    seed: 56002,
    personality: 'cold-system',
    engineMode: 'dnd',
    tabletopCreation: false,
  });
  const picked = resolveOpeningHookPick(getCampaignBibleById(bible.id)!, raw.seed);
  const attached = attachOpeningInstance(raw, snapshotFromPickedHook(picked), picked?.text);
  const fresh = { ...attached, openingEstablishment: { ...attached.openingEstablishment!, sceneWritten: false } };
  const painted = await createHeadlessTurnHost(fresh, settings(), HEADLESS).paintLiveOpeningPage(fresh, settings());
  expect(painted.failed).toBe(false);
  return painted.state;
}

function lastGm(state: GameState): string {
  return [...(state.log ?? [])].reverse().find((e) => e.role === 'gm')?.content ?? '';
}

function statusSince(before: GameState, after: GameState): string[] {
  return (after.log ?? []).slice((before.log ?? []).length).flatMap((e) => e.systemLog ?? []);
}

function coins(state: GameState): number {
  return purseCp(tabletopCoins(state));
}

/** Seat the person the page-1 Talk chip addresses, with a Friendly band and 10 GP. Pad committed by live Wait. */
async function seated(): Promise<{ state: GameState; name: string }> {
  const s = await paintLive();
  const slug = (s.offeredPad?.chips ?? []).find((c) => /^person:name:[^:]+:talk$/.test(c.actionId))?.actionId.split(':')[2] ?? '';
  expect(slug, `a Talk chip on page 1: ${JSON.stringify((s.offeredPad?.chips ?? []).map((c) => c.actionId))}`).toBeTruthy();
  const name = (s.npcMemories ?? []).find((m) => m.npcName.toLowerCase() === slug || m.npcName.toLowerCase().split(/\s+/)[0] === slug)?.npcName
    ?? slug.charAt(0).toUpperCase() + slug.slice(1);
  const here = s.currentLocation;
  const prepared: GameState = {
    ...s,
    gold: 10,
    purse: { coins: { pp: 0, gp: 10, ep: 0, sp: 0, cp: 0 }, gold: 10 },
    npcMemories: (s.npcMemories ?? []).map((m) => (m.npcName.toLowerCase() === slug ? { ...m, location: here, present: true } : m)),
    sceneFacts: { ...(s.sceneFacts ?? {}), present: [...(s.sceneFacts?.present ?? []), name] },
    arcDirector: { ...(s.arcDirector ?? {}), npcRelationships: [...(s.arcDirector?.npcRelationships ?? []), { npcName: name, disposition: 'friendly' }] },
  } as GameState;
  expect(presentNpcNames(prepared)).toContain(name);
  const wait = (prepared.offeredPad?.chips ?? []).find((c) => c.actionId === 'INTENT_WAIT');
  let state = wait ? await resolveTurnHeadless(prepared, settings(), wait.actionId, HEADLESS) : prepared;
  const look = (state.offeredPad?.chips ?? []).find((c) => c.actionId === 'INTENT_LOOK_AROUND');
  if (look && !(state.offeredPad?.chips ?? []).some((c) => c.actionId.startsWith('recruit:'))) {
    state = await resolveTurnHeadless(state, settings(), look.actionId, HEADLESS);
  }
  return { state, name };
}

function expectLanded(after: GameState): void {
  expect(lastGm(after)).not.toBe(PACKET_INVARIANT_RETRY_MESSAGE);
  expect(lastGm(after)).not.toBe(STORYTELLER_RETRY_MESSAGE);
  expect(resolveOfferedChoices(after).length, JSON.stringify(resolveOfferedChoices(after))).toBe(3);
}

describe('j7 D-141 tabletop recruiting', () => {
  beforeAll(() => installNodeShims());

  it('a friendly present person can be asked to join, and joins as a companion who travels with the player', async () => {
    resetWriterQueue();
    const { state, name } = await seated();
    const chip = recruitChips(state).find((c) => c.actionId === `recruit:${name}`);
    expect(chip, JSON.stringify(recruitChips(state))).toBeTruthy();
    const send = state.offeredPad?.chips?.find((c) => c.label === chip!.label)?.actionId ?? chip!.actionId;
    const after = await resolveTurnHeadless(state, settings(), send, HEADLESS);
    expectLanded(after);
    expect(recruitedCompanions(after).map((c) => c.name)).toContain(name);
    expect(statusSince(state, after).some((l) => l.startsWith(`Companion: ${name} joined you`)), JSON.stringify(statusSince(state, after))).toBe(true);
  });

  it('hiring an unskilled hireling costs 2 SP for the day and the hireling travels with the player', async () => {
    resetWriterQueue();
    const { state, name } = await seated();
    const chip = recruitChips(state).find((c) => c.actionId === `recruit:hire:unskilled:${name}`);
    expect(chip, JSON.stringify(recruitChips(state))).toBeTruthy();
    const before = coins(state);
    const after = await resolveTurnHeadless(state, settings(), chip!.actionId, HEADLESS);
    expectLanded(after);
    expect(recruitedCompanions(after).map((c) => c.name)).toContain(name);
    expect(coins(after)).toBe(before - 20);
    expect(statusSince(state, after).some((l) => l.startsWith(`Companion: ${name} is hired`)), JSON.stringify(statusSince(state, after))).toBe(true);
  });

  it('hiring a skilled hireling costs 2 GP for the day', async () => {
    resetWriterQueue();
    const { state, name } = await seated();
    const chip = recruitChips(state).find((c) => c.actionId === `recruit:hire:skilled:${name}`);
    expect(chip, JSON.stringify(recruitChips(state))).toBeTruthy();
    const before = coins(state);
    const after = await resolveTurnHeadless(state, settings(), chip!.actionId, HEADLESS);
    expectLanded(after);
    expect(recruitedCompanions(after).map((c) => c.name)).toContain(name);
    expect(coins(after)).toBe(before - 200);
  });

  it('a hireling is not hired when the player cannot pay the daily coin', async () => {
    resetWriterQueue();
    const { state, name } = await seated();
    const broke = { ...state, gold: 0, purse: { coins: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 }, gold: 0 } } as GameState;
    const after = await resolveTurnHeadless(broke, settings(), `recruit:hire:skilled:${name}`, HEADLESS);
    expect(recruitedCompanions(after).map((c) => c.name)).not.toContain(name);
    expect(statusSince(broke, after).some((l) => l.startsWith(`Companion: ${name} was not hired`)), JSON.stringify(statusSince(broke, after))).toBe(true);
  });

  it('later turns on the same day do not charge the hireling wage again', async () => {
    resetWriterQueue();
    const { state, name } = await seated();
    const hired = await resolveTurnHeadless(state, settings(), `recruit:hire:unskilled:${name}`, HEADLESS);
    const paidOnce = coins(hired);
    const scene = (hired.offeredPad?.chips ?? []).find((c) => c.actionId.startsWith('person:') && c.actionId.endsWith(':talk'));
    expect(scene).toBeTruthy();
    const after = await resolveTurnHeadless(hired, settings(), scene!.actionId, HEADLESS);
    expectLanded(after);
    expect(coins(after)).toBe(paidOnce);
    expect(statusSince(hired, after).some((l) => l.startsWith(`Companion: paid ${name}`))).toBe(false);
  });

  it('on the next day the unskilled hireling is paid the next 2 SP', async () => {
    resetWriterQueue();
    const { state, name } = await seated();
    const hired = await resolveTurnHeadless(state, settings(), `recruit:hire:unskilled:${name}`, HEADLESS);
    const paidOnce = coins(hired);
    const nextDay = { ...hired, worldDay: (hired.worldDay ?? 0) + 1 } as GameState;
    const scene = (nextDay.offeredPad?.chips ?? []).find((c) => !c.actionId.startsWith('recruit:') && (c.actionId === 'INTENT_LOOK_AROUND' || c.actionId.startsWith('person:')));
    expect(scene, JSON.stringify((nextDay.offeredPad?.chips ?? []).map((c) => c.actionId))).toBeTruthy();
    const after = await resolveTurnHeadless(nextDay, settings(), scene!.actionId, HEADLESS);
    expectLanded(after);
    expect(recruitedCompanions(after).map((c) => c.name)).toContain(name);
    expect(coins(after)).toBe(paidOnce - 20);
  });

  it('road Search the area keeps its typed search id on a tabletop trip', async () => {
    resetWriterQueue();
    const start = (await seated()).state;
    const travel = (start.offeredPad?.chips ?? []).find((c) => c.actionId.startsWith('exit:') && c.actionId.endsWith(':travel'));
    expect(travel, JSON.stringify((start.offeredPad?.chips ?? []).map((c) => c.actionId))).toBeTruthy();
    const road = await resolveTurnHeadless(start, settings(), travel!.actionId, HEADLESS);
    const search = (road.offeredPad?.chips ?? []).find((c) => /search/i.test(c.label));
    expect(search, JSON.stringify((road.offeredPad?.chips ?? []).map((c) => `${c.label} <${c.actionId}>`))).toBeTruthy();
    expect(search!.actionId.endsWith(':search')).toBe(true);
    const after = await resolveTurnHeadless(road, settings(), search!.actionId, HEADLESS);
    expectLanded(after);
    expect(after.completedEvent?.actionId).toBe('object:place:On the road between places:search');
    expect(after.journey?.to).toBe(road.journey?.to);
    expect(statusSince(road, after).some((l) => l.startsWith('Search: you searched On the road between places'))).toBe(true);
  });
});
