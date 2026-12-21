/**
 * Queue m, job m2 — tabletop cursed-keep seed 56002.
 * Turn 11 travelled toward Greyhollow Inn on a spent travel day, which offered "Push on".
 * Turn 12 picked "Push on" <journey:push-on:push-on>. The status said "awaiting push-on confirm",
 * and the next committed pad offered only Wait, Inspect and Scout, so the forced march could not
 * be confirmed and the journey stayed on the road.
 *
 * Replays the l2 committed-pad sequence through the live opening page and resolveTurnHeadless.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from './defaults';
import { createHeadlessTurnHost, resolveTurnHeadless } from './resolveTurn';
import { isJourneyUnderway } from './travelJourney';
import { resolveOfferedChoices } from './playTranscript';
import type { GameState, Settings } from './types';
import {
  COMMITTED_PAD_CASES,
  committedPadHostOptions,
  committedPadNewGame,
} from '../__tests__/replayBank/committedPadWalk.bank';
import { resetWriterQueue, writerQueue } from '../__tests__/replayBank/writerQueue';

vi.mock('./aiService', async (orig) => (await import('../__tests__/replayBank/writerQueue')).mockAiService(await orig()));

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

function chipsOf(s: GameState): { label: string; actionId: string }[] {
  return (s.offeredPad?.chips ?? []).map((c) => ({ label: c.label, actionId: c.actionId ?? '' }));
}

const tabletop = COMMITTED_PAD_CASES.find((c) => c.mode === 'dnd')!;

async function playTo(turnCount: number): Promise<{ state: GameState; trace: string[] }> {
  resetWriterQueue();
  const opts = committedPadHostOptions(false);
  let state = await committedPadNewGame(tabletop);
  const host = createHeadlessTurnHost(state, settings(), opts);
  state = (await host.paintLiveOpeningPage(state, settings())).state;
  const trace: string[] = [];
  for (let i = 0; i < turnCount; i++) {
    const plan = tabletop.picks[i]!;
    const chips = chipsOf(state);
    const byId = chips.find((ch) => ch.actionId === plan.id);
    const byLabel = chips.find((ch) => ch.label.replace(/[.]$/, '').toLowerCase() === plan.label.replace(/[.]$/, '').toLowerCase());
    const fallback = chips.find((ch) => ch.actionId && !ch.actionId.startsWith('opening:refuse')) ?? chips[0];
    const input = byId?.actionId ?? byLabel?.actionId ?? fallback?.actionId ?? plan.label;
    writerQueue.payloads = [];
    state = await resolveTurnHeadless(state, settings(), input, opts);
    trace.push(
      `T${i + 1} picked ${input} | HERE ${state.currentLocation} | journey ${state.journey ? `${state.journey.from}->${state.journey.to}` : 'none'} | pad ${chipsOf(state).map((c) => `${c.label} <${c.actionId}>`).join(' | ')}`,
    );
  }
  return { state, trace };
}

describe('m2 tabletop Push on confirm reaches the committed pad', () => {
  beforeAll(() => installNodeShims());

  it('the spent-day pad before Push on keeps the push-on choice set, including Turn back', async () => {
    const { state, trace } = await playTo(11);
    const ids = chipsOf(state).map((c) => c.actionId);
    expect(ids, trace.slice(9).join('\n')).toEqual([
      'journey:push-on:push-on',
      'journey:push-on:turn-back',
      'journey:push-on:camp',
    ]);
  }, 120_000);

  it('after Push on, the committed pad offers Confirm push on and Cancel', async () => {
    const { state, trace } = await playTo(12);
    const ids = chipsOf(state).map((c) => c.actionId);
    const diag = trace.slice(9).join('\n');
    expect(state.pendingPushOnConfirm, diag).toBeTruthy();
    expect(resolveOfferedChoices(state), diag).toHaveLength(3);
    expect(ids, diag).toContain('journey:push-on:confirm');
    expect(ids, diag).toContain('journey:push-on:cancel');
  }, 120_000);

  it('Confirm push on from the offered pad completes the march to Greyhollow Inn', async () => {
    const { state } = await playTo(12);
    expect(chipsOf(state).map((c) => c.actionId)).toContain('journey:push-on:confirm');
    const next = await resolveTurnHeadless(state, settings(), 'journey:push-on:confirm', committedPadHostOptions(false));
    expect(next.pendingPushOnConfirm ?? null).toBeNull();
    expect(isJourneyUnderway(next), `HERE ${next.currentLocation}; journey ${JSON.stringify(next.journey ?? null)}`).toBe(false);
    expect(next.currentLocation).toBe('Greyhollow Inn');
    expect(resolveOfferedChoices(next)).toHaveLength(3);
    expect(chipsOf(next).map((c) => c.actionId)).not.toContain('story:try-again');
  }, 120_000);
});
