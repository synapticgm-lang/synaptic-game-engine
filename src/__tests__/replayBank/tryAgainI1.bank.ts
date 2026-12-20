/**
 * Queue i job i1 — Try again re-sends the saved act.
 * The walk and the free-typing box send the offered retry chip by its label ("Try again");
 * the ActionBar sends its action id. Both name the same offered retry chip, so both must
 * re-send the saved act (story) or rewrite page 1 (opening), never reach the packet as
 * `story:try-again` / `opening:try-again`.
 * Live path: paintLiveOpeningPage and resolveTurnHeadless (the sendAction path).
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { getCampaignBibleById } from '@/data/campaigns';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState } from '../../game/fateAutoplay';
import { debugLogger } from '../../game/debugLogger';
import { mockLiveOpeningStructuredReply } from '../../game/liveOpening';
import { resolveOpeningHookPick } from '../../game/openingEstablishment';
import { attachOpeningInstance, snapshotFromPickedHook } from '../../game/openingInstance';
import { PACKET_INVARIANT_RETRY_MESSAGE, STORYTELLER_RETRY_MESSAGE } from '../../game/openingWriterNotes';
import { createHeadlessTurnHost, resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import type { GameState, Settings } from '../../game/types';
import { resetWriterQueue, writerQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

type Mode = 'litrpg' | 'rpg' | 'dnd';
const ROWS: Array<{ bibleId: string; engineMode: Mode; seed: number }> = [
  { bibleId: 'summoned-pact', engineMode: 'litrpg', seed: 56000 },
  { bibleId: 'salt-road-heist', engineMode: 'rpg', seed: 56001 },
  { bibleId: 'cursed-keep', engineMode: 'dnd', seed: 56002 },
];
const OPENING_WRITER = async (s: GameState) => mockLiveOpeningStructuredReply(s);
const HEADLESS = { dryRun: false, liveOpeningWriter: OPENING_WRITER };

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
  return {
    ...createDefaultSettings(),
    subscriptionTier: 'free',
    classicMemorableImages: false,
    visualMode: 'classic',
  } as Settings;
}

function fresh(row: (typeof ROWS)[number]): GameState {
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const { state: raw, bible } = buildNewGameState({
    bibleId: row.bibleId,
    characterName: 'Jax',
    seed: row.seed,
    personality: 'cold-system',
    engineMode: row.engineMode,
    tabletopCreation: row.engineMode === 'dnd',
  });
  const picked = resolveOpeningHookPick(getCampaignBibleById(bible.id)!, raw.seed);
  const attached = attachOpeningInstance(raw, snapshotFromPickedHook(picked), picked?.text);
  return { ...attached, openingEstablishment: { ...attached.openingEstablishment!, sceneWritten: false } };
}

async function painted(row: (typeof ROWS)[number]): Promise<GameState> {
  const s = fresh(row);
  const host = createHeadlessTurnHost(s, settings(), HEADLESS);
  const out = await host.paintLiveOpeningPage(s, settings());
  expect(out.failed).toBe(false);
  return out.state;
}

function lastGm(s: GameState): string {
  return [...(s.log ?? [])].reverse().find((e) => e.role === 'gm')?.content ?? '';
}

function gmTexts(s: GameState): string[] {
  return (s.log ?? []).filter((e) => e.role === 'gm').map((e) => e.content);
}

function invariantWarns(spy: ReturnType<typeof vi.spyOn>): Array<Record<string, unknown>> {
  return spy.mock.calls
    .filter((c: unknown[]) => c[0] === 'WARN' && c[1] === 'packet-invariant')
    .map((c: unknown[]) => (c[2] ?? {}) as Record<string, unknown>);
}

async function storyMiss(row: (typeof ROWS)[number]): Promise<{ failed: GameState; act: string }> {
  resetWriterQueue();
  const state = await painted(row);
  const chip = (state.offeredPad?.chips ?? []).find((c) => c.actionId.endsWith(':search'))!;
  writerQueue.text = JSON.stringify({ refs: [], lines: [] });
  const failed = await resolveTurnHeadless(state, settings(), chip.actionId, HEADLESS);
  expect(lastGm(failed)).toBe(STORYTELLER_RETRY_MESSAGE);
  expect(failed.pendingWriterRetry?.act).toBe(chip.actionId);
  writerQueue.text = '';
  return { failed, act: chip.actionId };
}

describe('i1 — Try again re-sends the saved act', () => {
  beforeAll(() => installNodeShims());
  afterEach(() => vi.restoreAllMocks());

  for (const row of ROWS) {
    for (const send of ['label', 'id', 'typed-label'] as const) {
      it(`${row.engineMode}: story miss, Try again sent by ${send} re-sends the saved act`, async () => {
        const { failed, act } = await storyMiss(row);
        const retry = failed.offeredPad?.chips?.[0];
        expect(retry?.actionId).toBe('story:try-again');
        expect(retry?.kind).toBe('story-retry');
        const input = send === 'id' ? retry!.actionId : retry!.label;
        const spy = vi.spyOn(debugLogger, 'record');
        const after = await resolveTurnHeadless(
          failed,
          settings(),
          input,
          send === 'typed-label' ? { ...HEADLESS, typed: true } : HEADLESS,
        );
        expect(invariantWarns(spy)).toEqual([]);
        spy.mockRestore();
        expect(lastGm(after)).not.toBe(PACKET_INVARIANT_RETRY_MESSAGE);
        expect(lastGm(after)).not.toBe(STORYTELLER_RETRY_MESSAGE);
        expect(after.completedEvent?.actionId).toBe(act);
        expect(after.pendingWriterRetry ?? null).toBeNull();
      });
    }

    it(`${row.engineMode}: a story retry that misses again keeps the saved act`, async () => {
      const { failed, act } = await storyMiss(row);
      const retry = failed.offeredPad!.chips![0]!;
      writerQueue.text = JSON.stringify({ refs: [], lines: [] });
      const again = await resolveTurnHeadless(failed, settings(), retry.label, HEADLESS);
      writerQueue.text = '';
      expect(again.pendingWriterRetry?.act).toBe(act);
      const spy = vi.spyOn(debugLogger, 'record');
      const recovered = await resolveTurnHeadless(again, settings(), again.offeredPad!.chips![0]!.actionId, HEADLESS);
      expect(invariantWarns(spy)).toEqual([]);
      spy.mockRestore();
      expect(recovered.completedEvent?.actionId).toBe(act);
    });

    for (const send of ['label', 'id'] as const) {
      it(`${row.engineMode}: opening miss, Try again sent by ${send} writes page 1`, async () => {
        resetWriterQueue();
        const s = fresh(row);
        const host = createHeadlessTurnHost(s, settings(), {
          dryRun: false,
          liveOpeningWriter: async () => ({ ok: false }) as never,
        });
        const failed = await host.paintLiveOpeningPage(s, settings());
        expect(failed.failed).toBe(true);
        const retry = failed.state.offeredPad?.chips?.[0];
        expect(retry?.actionId).toBe('opening:try-again');
        expect(retry?.kind).toBe('opening-retry');
        const spy = vi.spyOn(debugLogger, 'record');
        const after = await resolveTurnHeadless(
          failed.state,
          settings(),
          send === 'id' ? retry!.actionId : retry!.label,
          HEADLESS,
        );
        expect(invariantWarns(spy)).toEqual([]);
        spy.mockRestore();
        expect(gmTexts(after)).not.toContain(PACKET_INVARIANT_RETRY_MESSAGE);
        expect(lastGm(after)).not.toBe(STORYTELLER_RETRY_MESSAGE);
        expect(after.openingEstablishment?.sceneWritten).toBe(true);
        expect((after.offeredPad?.chips ?? []).some((c) => c.kind === 'opening-retry' || c.kind === 'story-retry')).toBe(false);
      });
    }
  }
});
