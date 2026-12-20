/**
 * Queue i job i2 — tabletop death saves.
 * The dying pad offers typed chips `dying:death-save` and `dying:stabilise:<label>`.
 * Clicking them through resolveTurnHeadless must reach the dying rules, not the
 * packet invariant failure "Sorry, something backfired — try again".
 * Live path: paintLiveOpeningPage, the committed offered pad, and resolveTurnHeadless.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { getCampaignBibleById } from '@/data/campaigns';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState } from '../../game/fateAutoplay';
import { debugLogger } from '../../game/debugLogger';
import { mockLiveOpeningStructuredReply } from '../../game/liveOpening';
import { resolveOpeningHookPick } from '../../game/openingEstablishment';
import { attachOpeningInstance, snapshotFromPickedHook } from '../../game/openingInstance';
import { PACKET_INVARIANT_RETRY_MESSAGE } from '../../game/openingWriterNotes';
import { commitOfferedTurn } from '../../game/playTranscript';
import { createHeadlessTurnHost, resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { dyingPadChips } from '../../game/tabletop/combatChips';
import type { GameState, Settings } from '../../game/types';
import { resetWriterQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

const OPENING_WRITER = async (s: GameState) => mockLiveOpeningStructuredReply(s);
const HEADLESS = { dryRun: false, liveOpeningWriter: OPENING_WRITER };
const ALLY = 'Wenna Brack';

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

async function tabletopOpening(): Promise<GameState> {
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const { state: raw, bible } = buildNewGameState({
    bibleId: 'cursed-keep',
    characterName: 'Jax',
    seed: 56002,
    personality: 'cold-system',
    engineMode: 'dnd',
    tabletopCreation: true,
  });
  const picked = resolveOpeningHookPick(getCampaignBibleById(bible.id)!, raw.seed);
  const attached = attachOpeningInstance(raw, snapshotFromPickedHook(picked), picked?.text);
  const fresh = { ...attached, openingEstablishment: { ...attached.openingEstablishment!, sceneWritten: false } };
  const host = createHeadlessTurnHost(fresh, settings(), HEADLESS);
  const out = await host.paintLiveOpeningPage(fresh, settings());
  expect(out.failed).toBe(false);
  return out.state;
}

async function dyingTabletop(withAlly: boolean): Promise<GameState> {
  const opened = await tabletopOpening();
  const srd = opened.character.srd ?? {
    classId: 'fighter',
    skillProfs: [],
    expertise: [],
  };
  const down: GameState = {
    ...opened,
    turn: Math.max(opened.turn ?? 1, 2),
    openingEstablishment: { ...(opened.openingEstablishment ?? {}), complete: true } as GameState['openingEstablishment'],
    character: {
      ...opened.character,
      hp: 0,
      conditions: [...new Set([...(opened.character.conditions ?? []), 'Unconscious'])],
      srd: { ...srd, classId: srd.classId || 'fighter' } as GameState['character']['srd'],
    },
    deathSaves: { successes: 0, failures: 0 },
    companions: withAlly
      ? [...(opened.companions ?? []), { name: ALLY, hp: 8, maxHp: 8 } as NonNullable<GameState['companions']>[number]]
      : opened.companions,
    offeredPad: null,
    choices: [],
  };
  return commitOfferedTurn(down);
}

function lastGm(s: GameState): string {
  return [...(s.log ?? [])].reverse().find((e) => e.role === 'gm')?.content ?? '';
}

function invariantWarns(spy: ReturnType<typeof vi.spyOn>): Array<Record<string, unknown>> {
  return spy.mock.calls
    .filter((c: unknown[]) => c[0] === 'WARN' && c[1] === 'packet-invariant')
    .map((c: unknown[]) => (c[2] ?? {}) as Record<string, unknown>);
}

describe('i2 — tabletop death-save and stabilise chips resolve', () => {
  beforeAll(() => installNodeShims());
  afterEach(() => {
    vi.restoreAllMocks();
    resetWriterQueue();
  });

  for (const send of ['id', 'label'] as const) {
    it(`death-save chip sent by ${send} rolls the death save`, async () => {
      resetWriterQueue();
      const dying = await dyingTabletop(false);
      const chip = (dying.offeredPad?.chips ?? []).find((c) => c.actionId === 'dying:death-save');
      expect(chip, JSON.stringify(dying.offeredPad?.chips)).toBeTruthy();
      expect((dying.offeredPad?.chips ?? []).length).toBeLessThanOrEqual(3);
      const spy = vi.spyOn(debugLogger, 'record');
      vi.spyOn(Math, 'random').mockReturnValue(0.5);
      const input = send === 'id' ? chip!.actionId : chip!.label;
      const next = await resolveTurnHeadless(dying, settings(), input, HEADLESS);
      expect(invariantWarns(spy), JSON.stringify(invariantWarns(spy))).toEqual([]);
      expect(lastGm(next)).not.toBe(PACKET_INVARIANT_RETRY_MESSAGE);
      expect(next.deathSaves, lastGm(next)).toEqual({ successes: 1, failures: 0 });
      expect(next.offeredPad?.chips?.every((c) => c.kind === 'dying')).toBe(true);
      expect((next.offeredPad?.chips ?? []).length).toBeLessThanOrEqual(3);
    });

    it(`stabilise chip sent by ${send} asks the present ally`, async () => {
      resetWriterQueue();
      const dying = await dyingTabletop(true);
      const built = dyingPadChips(dying).map((c) => c.action);
      const chip = (dying.offeredPad?.chips ?? []).find((c) => (c.actionId ?? '').startsWith('dying:stabilise:'));
      expect(chip, JSON.stringify({ pad: dying.offeredPad?.chips, built })).toBeTruthy();
      expect((dying.offeredPad?.chips ?? []).length).toBeLessThanOrEqual(3);
      const spy = vi.spyOn(debugLogger, 'record');
      vi.spyOn(Math, 'random').mockReturnValue(0.5); // d20 11: Medicine DC 10 succeeds; a plain death save stays at 0 HP
      const input = send === 'id' ? chip!.actionId : chip!.label;
      const next = await resolveTurnHeadless(dying, settings(), input, HEADLESS);
      expect(invariantWarns(spy), JSON.stringify(invariantWarns(spy))).toEqual([]);
      expect(lastGm(next)).not.toBe(PACKET_INVARIANT_RETRY_MESSAGE);
      // A successful Medicine check by the ally stabilises the character, who wakes at 1 HP.
      expect(
        next.character.hp,
        JSON.stringify({ gm: lastGm(next), ds: next.deathSaves, log: (next.log ?? []).slice(-4) }),
      ).toBe(1);
      expect((next.offeredPad?.chips ?? []).length).toBeLessThanOrEqual(3);
    });
  }

  it('the potion chip still resolves as using the potion', async () => {
    const { verbFromActionId } = await import('../../game/completedEventPacket');
    expect(verbFromActionId('dying:potion')).toBe('used');
  });
});
