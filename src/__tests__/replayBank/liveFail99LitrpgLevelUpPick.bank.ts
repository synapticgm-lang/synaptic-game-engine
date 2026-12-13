/**
 * Brief 99 / D-99 — the LitRPG level-up System row chips carry typed action ids on the committed pad.
 * Live 13 Dec 2026 (gm-turn v428): turn 2 level-up, any "+1 STR" … "Let the System choose" pick showed
 * "Sorry, something backfired — try again" (packet invariant missing-action-id) and Try again looped.
 * Starts from the live New Game painted through the headless host, levels up by the live Search click, and
 * clicks through resolveTurnHeadless — never the arcDirector helper alone (HISTORY H18).
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { getCampaignBibleById } from '@/data/campaigns';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState } from '../../game/fateAutoplay';
import { resolveActionIdFromState, verbFromActionId } from '../../game/completedEventPacket';
import { debugLogger } from '../../game/debugLogger';
import { mockLiveOpeningStructuredReply } from '../../game/liveOpening';
import { resolveOpeningHookPick } from '../../game/openingEstablishment';
import { attachOpeningInstance, snapshotFromPickedHook } from '../../game/openingInstance';
import {
  failedOpeningPads,
  PACKET_INVARIANT_RETRY_MESSAGE,
  STORYTELLER_RETRY_MESSAGE,
} from '../../game/openingWriterNotes';
import { resolveOfferedChoices } from '../../game/playTranscript';
import { createHeadlessTurnHost, resolveTurnHeadless } from '../../game/resolveTurn';
import {
  STAT_SYSTEM_CHOICE_CHIP,
  settleStatPoints,
  statChip,
  systemPromptPad,
  systemStatPick,
  unspentStatPoints,
} from '../../game/rules/abilityPoints';
import { rewardBoxesHeld } from '../../game/rules/achievements';
import { classOfferPad } from '../../game/rules/characterClass';
import { hidesPart, rollSystemHousing } from '../../game/systemHousing';
import { ABILITY_KEYS } from '../../game/tabletop/characterBuild';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import type { AttributeKey, GameState, Settings } from '../../game/types';
import { resetWriterQueue, writerQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

/** private_window housing: the level part is on, so the System row is offered (seed 56000 hides the level). */
const SEED = 56001;
const HEADLESS = { dryRun: false, liveOpeningWriter: async (s: GameState) => mockLiveOpeningStructuredReply(s) };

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
  return { ...createDefaultSettings(), subscriptionTier: 'free', classicMemorableImages: false, visualMode: 'classic' } as Settings;
}

/** New Game as useGame builds it, page 1 painted through the live opening path. */
async function paintLive(): Promise<GameState> {
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const { state: raw, bible } = buildNewGameState({
    bibleId: 'summoned-pact',
    characterName: 'Jax',
    seed: SEED,
    personality: 'cold-system',
    engineMode: 'litrpg',
  });
  const picked = resolveOpeningHookPick(getCampaignBibleById(bible.id)!, raw.seed);
  const attached = attachOpeningInstance(raw, snapshotFromPickedHook(picked), picked?.text);
  const fresh = { ...attached, openingEstablishment: { ...attached.openingEstablishment!, sceneWritten: false } };
  const painted = await createHeadlessTurnHost(fresh, settings(), HEADLESS).paintLiveOpeningPage(fresh, settings());
  expect(painted.failed, 'page 1 painted').toBe(false);
  return painted.state;
}

/** ActionBar rule: the chip with this label sends its action id, else the label. */
function actionBarSend(state: GameState, label: string): string {
  return state.offeredPad?.chips?.find((c) => c.label === label)?.actionId || label;
}

function lastGm(state: GameState): string {
  return [...(state.log ?? [])].reverse().find((e) => e.role === 'gm')?.content ?? '';
}

function newStatusLines(before: GameState, after: GameState): string[] {
  return (after.log ?? []).slice((before.log ?? []).length).flatMap((e) => e.systemLog ?? []);
}

function packetInvariantWarns(spy: ReturnType<typeof vi.spyOn>): Array<Record<string, unknown>> {
  return spy.mock.calls
    .filter((c: unknown[]) => c[0] === 'WARN' && c[1] === 'packet-invariant')
    .map((c: unknown[]) => (c[2] ?? {}) as Record<string, unknown>);
}

const STAT_LABELS = new Set<string>([...ABILITY_KEYS.map(statChip), STAT_SYSTEM_CHOICE_CHIP]);

/** The next pad is the normal LitRPG scene pad: 4 options, no stat chips, no Try again. */
function expectNormalScenePad(state: GameState): void {
  const shown = resolveOfferedChoices(state);
  expect(shown.length, `4 scene options on ${JSON.stringify(shown)}`).toBe(4);
  expect(state.offeredPad?.choices).toEqual(shown);
  expect(shown.filter((l) => STAT_LABELS.has(l) || failedOpeningPads.includes(l))).toEqual([]);
  expect((state.offeredPad?.chips ?? []).filter((c) => c.actionId.startsWith('stat:') || c.kind === 'story-retry')).toEqual([]);
}

let levelUp: GameState;

describe('brief 99 LitRPG level-up System row: typed chips through the live resolveTurn path', () => {
  beforeAll(async () => {
    installNodeShims();
    expect(hidesPart(rollSystemHousing(String(SEED)), 'level')).toBe(false);
    resetWriterQueue();
    const painted = await paintLive();
    const searchId = `object:place:${(painted.currentLocation ?? '').trim()}:search`;
    expect(painted.offeredPad?.chips?.some((c) => c.actionId === searchId), 'Search on page 1').toBe(true);
    levelUp = await resolveTurnHeadless(painted, settings(), searchId, HEADLESS);
    expect(levelUp.character.level, 'first level-up on turn 2').toBe(2);
    expect(unspentStatPoints(levelUp)).toBe(1);
    resetWriterQueue();
  }, 300_000);
  afterEach(() => {
    vi.restoreAllMocks();
    resetWriterQueue();
  });

  it('the level-up pad: System row is the 6 stat chips plus the System choice, each typed on the committed pad; 4 scene options', () => {
    const s = levelUp;
    const prompt = systemPromptPad(s, classOfferPad(s));
    expect(prompt?.heading).toBe('System — 1 stat point to spend');
    expect(prompt?.chips).toEqual([...ABILITY_KEYS.map(statChip), STAT_SYSTEM_CHOICE_CHIP]);
    expect(resolveOfferedChoices(s).length).toBe(4);
    expect(s.offeredPad?.choices?.length).toBe(4);
    expect((s.offeredPad?.choices ?? []).filter((l) => STAT_LABELS.has(l))).toEqual([]);
    for (const label of prompt!.chips) {
      const chip = (s.offeredPad?.chips ?? []).find((c) => c.label === label);
      expect(chip?.actionId, `typed chip for ${label} on ${JSON.stringify(s.offeredPad?.chips)}`).toMatch(/^stat:/);
      expect(verbFromActionId(chip!.actionId)).toBe('chose');
      expect(resolveActionIdFromState(s, label)).toBe(chip!.actionId);
    }
  });

  const PICKS: Array<{ label: string; key: (s: GameState) => AttributeKey }> = [
    { label: statChip('STR'), key: () => 'STR' },
    { label: statChip('CHA'), key: () => 'CHA' },
    { label: STAT_SYSTEM_CHOICE_CHIP, key: (s) => Object.keys(systemStatPick(s, 1))[0] as AttributeKey },
  ];
  for (const pick of PICKS) {
    it(`click "${pick.label}": the score rises, the point is spent, a Stats receipt, the normal scene pad`, async () => {
      const s = levelUp;
      const key = pick.key(s);
      const send = actionBarSend(s, pick.label);
      expect(send).toMatch(/^stat:/);
      const spy = vi.spyOn(debugLogger, 'record');
      const after = await resolveTurnHeadless(s, settings(), send, HEADLESS);
      expect(writerQueue.openRouterCalls).toBe(0);
      expect(packetInvariantWarns(spy), 'no packet-invariant').toEqual([]);
      expect(lastGm(after)).not.toBe(PACKET_INVARIANT_RETRY_MESSAGE);
      expect(lastGm(after)).not.toBe(STORYTELLER_RETRY_MESSAGE);
      expect(after.completedEvent?.actionId).toBe(send);
      expect(after.completedEvent?.verb).toBe('chose');
      expect(after.character.attributes[key]).toBe(s.character.attributes[key] + 1);
      expect(unspentStatPoints(after)).toBe(0);
      const status = newStatusLines(s, after);
      expect(status.some((l) => l.startsWith('Stats: ') && l.includes(`+1 ${key}`)), JSON.stringify(status)).toBe(true);
      expect(after.turn ?? 0).toBeGreaterThan(s.turn ?? 0);
      expectNormalScenePad(after);
    });
  }

  it('after the stat pick and the class offer, the reward-box row chip is typed and opens the box', async () => {
    const statPicked = await resolveTurnHeadless(levelUp, settings(), actionBarSend(levelUp, statChip('STR')), HEADLESS);
    const classRow = systemPromptPad(statPicked, classOfferPad(statPicked));
    expect(classRow?.heading).toBe('System — choose a class');
    const quick = actionBarSend(statPicked, classRow!.chips[classRow!.chips.length - 1]!);
    expect(quick).toBe('class:quick-start');
    const picked = await resolveTurnHeadless(statPicked, settings(), quick, HEADLESS);
    const prompt = systemPromptPad(picked, classOfferPad(picked));
    expect(prompt?.heading.startsWith('System — reward box'), JSON.stringify(prompt)).toBe(true);
    const label = prompt!.chips[0]!;
    const send = actionBarSend(picked, label);
    expect(send).toMatch(/^box:/);
    expect(verbFromActionId(send)).toBe('used');
    const held = rewardBoxesHeld(picked).length;
    resetWriterQueue();
    const spy = vi.spyOn(debugLogger, 'record');
    const after = await resolveTurnHeadless(picked, settings(), send, HEADLESS);
    expect(packetInvariantWarns(spy), 'no packet-invariant').toEqual([]);
    expect(lastGm(after)).not.toBe(PACKET_INVARIANT_RETRY_MESSAGE);
    expect(after.completedEvent?.actionId).toBe(send);
    expect(rewardBoxesHeld(after).length).toBe(held - 1);
    expect(newStatusLines(picked, after).some((l) => l.startsWith('Loot: '))).toBe(true);
    expectNormalScenePad(after);
  });

  it('typed "+1 DEX" is a committed chip label: it resolves to stat:DEX and lands', async () => {
    const s = levelUp;
    const spy = vi.spyOn(debugLogger, 'record');
    const after = await resolveTurnHeadless(s, settings(), '+1 DEX', HEADLESS);
    expect(packetInvariantWarns(spy)).toEqual([]);
    expect(after.completedEvent?.actionId).toBe('stat:DEX');
    expect(after.character.attributes.DEX).toBe(s.character.attributes.DEX + 1);
    expect(unspentStatPoints(after)).toBe(0);
  });

  it('the settle step\'s typed-text parse is unchanged ("put a point in strength", "+1 DEX")', () => {
    const s = levelUp;
    const str = settleStatPoints(s, 'put a point in strength');
    expect(str.settled).toBe(true);
    expect(str.state.character.attributes.STR).toBe(s.character.attributes.STR + 1);
    const dex = settleStatPoints(s, '+1 DEX');
    expect(dex.settled).toBe(true);
    expect(dex.state.character.attributes.DEX).toBe(s.character.attributes.DEX + 1);
  });
});
