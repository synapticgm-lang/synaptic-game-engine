/**
 * Brief 70 — the live opening pad has one typed source of legal ids (Search included),
 * is stamped at the committed turn, and Try again re-sends the real click on the pad it was made on.
 * Batch #100 live FAIL: Search the area → "something backfired" → Try again loop (all modes).
 * Starts from the live New Game state painted through the headless host's paintLiveOpeningPage
 * (RPG: origin Quick start through resolveTurnHeadless) — never stampOpening (HISTORY H18).
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { getCampaignBibleById } from '@/data/campaigns';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState } from '../../game/fateAutoplay';
import { verbFromActionId } from '../../game/completedEventPacket';
import { debugLogger } from '../../game/debugLogger';
import { legalOpeningOptions, mockLiveOpeningStructuredReply } from '../../game/liveOpening';
import { resolveOpeningHookPick } from '../../game/openingEstablishment';
import { attachOpeningInstance, snapshotFromPickedHook } from '../../game/openingInstance';
import {
  legalOpeningActionIds,
  PACKET_INVARIANT_RETRY_MESSAGE,
  STORYTELLER_RETRY_MESSAGE,
} from '../../game/openingWriterNotes';
import { resolveOfferedChoices } from '../../game/playTranscript';
import { ORIGIN_QUICK_START_CHIP } from '../../game/rules/rpgOrigin';
import { createHeadlessTurnHost, resolveTurnHeadless } from '../../game/resolveTurn';
import { collectSceneAffordances } from '../../game/sceneAffordances';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import type { GameState, Settings } from '../../game/types';
import { resetWriterQueue, writerQueue } from './writerQueue';

const SYSTEM_STATUS_IDS = new Set(['INTENT_STATUS', 'INTENT_INSPECT_PANEL']);

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

type Mode = 'litrpg' | 'rpg' | 'dnd';
const ROWS: Array<{ bibleId: string; engineMode: Mode; seed: number; count: number }> = [
  { bibleId: 'summoned-pact', engineMode: 'litrpg', seed: 56000, count: 4 },
  { bibleId: 'salt-road-heist', engineMode: 'rpg', seed: 56001, count: 4 },
  { bibleId: 'cursed-keep', engineMode: 'dnd', seed: 56002, count: 3 },
];
const OPENING_WRITER = async (s: GameState) => mockLiveOpeningStructuredReply(s);
const HEADLESS = { dryRun: false, liveOpeningWriter: OPENING_WRITER };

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

/** New Game as useGame builds it: minted opening instance on the save, page 1 not yet written. */
function liveNewGame(row: (typeof ROWS)[number]): GameState {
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
  return {
    ...attached,
    openingEstablishment: { ...attached.openingEstablishment!, sceneWritten: false },
  };
}

/** Paint page 1 through the same live path the player gets for this mode. */
async function paintLive(row: (typeof ROWS)[number]): Promise<GameState> {
  const fresh = liveNewGame(row);
  if (row.engineMode === 'rpg') {
    return resolveTurnHeadless(fresh, baseSettings(), ORIGIN_QUICK_START_CHIP, HEADLESS);
  }
  const host = createHeadlessTurnHost(fresh, baseSettings(), HEADLESS);
  const painted = await host.paintLiveOpeningPage(fresh, baseSettings());
  expect(painted.failed, `${row.engineMode} page 1 painted`).toBe(false);
  return painted.state;
}

/** ActionBar rule: the chip with this label sends its action id, else the label. */
function actionBarSend(state: GameState, label: string): string {
  return state.offeredPad?.chips?.find((c) => c.label === label)?.actionId || label;
}

function searchIdFor(state: GameState): string {
  return `object:place:${(state.currentLocation ?? '').trim()}:search`;
}

function lastGm(state: GameState): string {
  return [...(state.log ?? [])].reverse().find((e) => e.role === 'gm')?.content ?? '';
}

function packetInvariantWarns(spy: ReturnType<typeof vi.spyOn>): Array<Record<string, unknown>> {
  return spy.mock.calls
    .filter((c: unknown[]) => c[0] === 'WARN' && c[1] === 'packet-invariant')
    .map((c: unknown[]) => (c[2] ?? {}) as Record<string, unknown>);
}

describe('brief 70 live opening pad: one typed legal source, committed turn, Try again by kind', () => {
  beforeAll(() => {
    installNodeShims();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    resetWriterQueue();
  });

  it('verbFromActionId maps both Look / Wait spellings', () => {
    expect(verbFromActionId('scene:look')).toBe('inspected');
    expect(verbFromActionId('scene:wait')).toBe('waited');
    expect(verbFromActionId('INTENT_LOOK_AROUND')).toBe('inspected');
    expect(verbFromActionId('INTENT_WAIT')).toBe('waited');
  });

  for (const row of ROWS) {
    it(`${row.engineMode} ${row.seed}: page 1 pad is the committed typed pad with Search, and Search lands`, async () => {
      resetWriterQueue();
      const state = await paintLive(row);
      const pad = state.offeredPad;
      const chips = pad?.chips ?? [];
      const shown = resolveOfferedChoices(state);
      const gmEntry = [...(state.log ?? [])].reverse().find((e) => e.role === 'gm');
      // main fault: stale stamp (pad stamped at the pre-paint turn).
      expect(pad?.turn, 'offeredPad.turn === state.turn').toBe(state.turn ?? 0);
      expect(shown.length, 'exact 4/4/3').toBe(row.count);
      expect(shown, 'shown = stored').toEqual(pad?.choices);
      expect(gmEntry?.offeredChoices, 'GM log options = stored pad').toEqual(pad?.choices);
      expect(chips.map((c) => c.label), 'every stored label has its chip').toEqual(pad?.choices);
      for (const chip of chips) {
        // main fault: scene:* ids had no verb.
        expect(chip.actionId, `typed id on ${chip.label}`).toBeTruthy();
        expect(chip.actionId.startsWith('label:'), `no label: id on ${chip.label}`).toBe(false);
        expect(verbFromActionId(chip.actionId), `verb for ${chip.actionId}`).not.toBeNull();
      }
      // main fault: the live list had no Search.
      const searchId = searchIdFor(state);
      const search = chips.find((c) => c.actionId === searchId);
      expect(search, `Search chip ${searchId} on ${JSON.stringify(chips)}`).toBeTruthy();
      // Brief 71 — LitRPG alone opening takes the existing System status affordance row (no fill).
      const systemChips = chips.filter((c) => SYSTEM_STATUS_IDS.has(c.actionId));
      if (row.engineMode === 'litrpg') {
        expect(chips.length, 'LitRPG opening pad has exactly 4 chips').toBe(4);
        expect(pad?.choices?.length, 'LitRPG opening pad has exactly 4 choices').toBe(4);
        expect(systemChips.length, `one System status chip on ${JSON.stringify(chips)}`).toBe(1);
        const systemChip = systemChips[0]!;
        const affordanceSystem = collectSceneAffordances(state).find(
          (a) => SYSTEM_STATUS_IDS.has(a.actionId),
        );
        expect(affordanceSystem, 'collectSceneAffordances emits System status at placed state').toBeTruthy();
        expect(systemChip.label, 'System chip label matches affordance row').toBe(affordanceSystem!.label);
        expect(verbFromActionId(systemChip.actionId), 'System verb is inspected').toBe('inspected');
      } else {
        expect(systemChips, `${row.engineMode} pad has no System status chip`).toEqual([]);
      }
      // D22 drift: the writer's prompt ids are legal on the bind list.
      const inst = state.openingEstablishment?.instance;
      const legalIds = new Set(legalOpeningOptions(state).map((o) => o.actionId));
      for (const id of legalOpeningActionIds({ offerChips: inst?.offerChips ?? [], cast: inst?.cast ?? [] })) {
        expect(legalIds.has(id), `prompt id ${id} is on legalOpeningOptions`).toBe(true);
      }
      if (row.engineMode === 'rpg') {
        // Item 6 record: the origin pick + paint leaves no label: id on the pad or the GM log.
        expect(chips.filter((c) => c.actionId.startsWith('label:'))).toEqual([]);
        expect((gmEntry?.offeredChips ?? []).filter((c) => c.actionId.startsWith('label:'))).toEqual([]);
      }

      const spy = vi.spyOn(debugLogger, 'record');
      const send = actionBarSend(state, search!.label);
      expect(send).toBe(searchId);
      const after = await resolveTurnHeadless(state, baseSettings(), send, HEADLESS);
      expect(writerQueue.openRouterCalls).toBe(0);
      expect(packetInvariantWarns(spy), 'no packet-invariant').toEqual([]);
      expect(lastGm(after)).not.toBe(PACKET_INVARIANT_RETRY_MESSAGE);
      expect(lastGm(after)).not.toBe(STORYTELLER_RETRY_MESSAGE);
      expect(after.completedEvent?.actionId).toBe(searchId);
      expect(after.completedEvent?.verb).toBe('inspected');
      expect(after.turn ?? 0).toBeGreaterThan(state.turn ?? 0);
    });
  }

  it('litrpg 56000: System status chip click lands as inspected', async () => {
    resetWriterQueue();
    const state = await paintLive(ROWS[0]!);
    const systemChip = (state.offeredPad?.chips ?? []).find((c) => SYSTEM_STATUS_IDS.has(c.actionId));
    expect(systemChip, `System chip on ${JSON.stringify(state.offeredPad?.chips)}`).toBeTruthy();
    const spy = vi.spyOn(debugLogger, 'record');
    const send = actionBarSend(state, systemChip!.label);
    expect(send).toBe(systemChip!.actionId);
    const after = await resolveTurnHeadless(state, baseSettings(), send, HEADLESS);
    expect(writerQueue.openRouterCalls).toBe(0);
    expect(packetInvariantWarns(spy), 'no packet-invariant').toEqual([]);
    expect(lastGm(after)).not.toBe(PACKET_INVARIANT_RETRY_MESSAGE);
    expect(lastGm(after)).not.toBe(STORYTELLER_RETRY_MESSAGE);
    expect(after.completedEvent?.actionId).toBe(systemChip!.actionId);
    expect(after.completedEvent?.verb).toBe('inspected');
    expect(after.turn ?? 0).toBeGreaterThan(state.turn ?? 0);
  });

  it('Try again after a packet-invariant restores the pad it was made on and fails loud again', async () => {
    resetWriterQueue();
    const painted = await paintLive(ROWS[0]!);
    const searchId = searchIdFor(painted);
    // Remove the Search chip from the stored pad inside the test only: the click no longer has its chip.
    const keep = (painted.offeredPad?.chips ?? []).filter((c) => c.actionId !== searchId);
    const brokenPad = { turn: painted.offeredPad!.turn, choices: keep.map((c) => c.label), chips: keep };
    const state: GameState = { ...painted, offeredPad: brokenPad, choices: brokenPad.choices };
    const spy = vi.spyOn(debugLogger, 'record');
    const failed = await resolveTurnHeadless(state, baseSettings(), searchId, HEADLESS);
    expect(lastGm(failed)).toBe(PACKET_INVARIANT_RETRY_MESSAGE);
    expect(packetInvariantWarns(spy).length).toBe(1);
    const retryChips = failed.offeredPad?.chips ?? [];
    expect(retryChips.length).toBe(1);
    expect(retryChips[0]?.kind).toBe('story-retry');
    expect(failed.pendingWriterRetry?.act).toBe(searchId);
    expect(failed.pendingWriterRetry?.pad).toEqual(brokenPad);

    const retrySend = actionBarSend(failed, retryChips[0]!.label);
    const again = await resolveTurnHeadless(failed, baseSettings(), retrySend, HEADLESS);
    const warns = packetInvariantWarns(spy);
    expect(warns.length, 'still-broken act fails loud again').toBe(2);
    expect(warns[1]?.actionId).not.toBe('story:try-again');
    expect(lastGm(again)).toBe(PACKET_INVARIANT_RETRY_MESSAGE);
    expect(again.pendingWriterRetry?.act).toBe(searchId);
    expect(again.pendingWriterRetry?.pad).toEqual(brokenPad);
  });

  it('Try again after a writer miss re-sends the Search id against the restored pad', async () => {
    resetWriterQueue();
    const state = await paintLive(ROWS[0]!);
    const searchId = searchIdFor(state);
    const padAtClick = state.offeredPad;
    writerQueue.text = JSON.stringify({ refs: [], lines: [] });
    const failed = await resolveTurnHeadless(state, baseSettings(), searchId, HEADLESS);
    expect(lastGm(failed)).toBe(STORYTELLER_RETRY_MESSAGE);
    const retryChips = failed.offeredPad?.chips ?? [];
    expect(retryChips.length).toBe(1);
    expect(retryChips[0]?.kind).toBe('story-retry');
    expect(failed.pendingWriterRetry?.act).toBe(searchId);
    expect(failed.pendingWriterRetry?.pad).toEqual(padAtClick);

    writerQueue.text = '';
    const spy = vi.spyOn(debugLogger, 'record');
    const after = await resolveTurnHeadless(failed, baseSettings(), actionBarSend(failed, retryChips[0]!.label), HEADLESS);
    expect(packetInvariantWarns(spy)).toEqual([]);
    expect(after.completedEvent?.actionId).toBe(searchId);
    expect(after.completedEvent?.verb).toBe('inspected');
    expect(lastGm(after)).not.toBe(STORYTELLER_RETRY_MESSAGE);
    expect(after.pendingWriterRetry ?? null).toBeNull();
    expect(after.turn ?? 0).toBeGreaterThan(state.turn ?? 0);
  });
});
