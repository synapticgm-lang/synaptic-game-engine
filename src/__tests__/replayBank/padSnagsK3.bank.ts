/**
 * Queue k job k3.
 * (a) The live opening page shows the committed pad's labels, and each shown label maps to that chip's typed id.
 * (b) LitRPG seed 56000 turn 4, "Reach into the pocket": five System side bounties appear in the journal while
 * the scene stays at Cathedral Close, so the unchanged pad is not stale. A place change with an unchanged pad
 * still fails chip-set-stale.
 */
import { getCampaignBibleById } from '@/data/campaigns';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { mockLiveOpeningStructuredReply } from '../../game/liveOpening';
import { resolveOpeningHookPick } from '../../game/openingEstablishment';
import { resolveOfferedChoices } from '../../game/playTranscript';
import { attachOpeningInstance, snapshotFromPickedHook } from '../../game/openingInstance';
import { createHeadlessTurnHost, resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import type { EngineMode, GameState, Settings } from '../../game/types';
import { resetWriterQueue } from './writerQueue';
import { checkWalkInvariants, stateChanged, type WalkTurnSnapshot } from './randomWalkInvariants';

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

const OPENINGS: { mode: EngineMode; bibleId: string; seed: number }[] = [
  { mode: 'litrpg', bibleId: 'summoned-pact', seed: 56000 },
  { mode: 'dnd', bibleId: 'cursed-keep', seed: 56002 },
];

async function liveOpening(mode: EngineMode, bibleId: string, seed: number): Promise<GameState> {
  resetWriterQueue();
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const { state: raw, bible } = buildNewGameState({
    bibleId, characterName: 'Jax', seed,
    personality: mode === 'dnd' ? 'chilled-gm' : 'cold-system', engineMode: mode, tabletopCreation: mode === 'dnd',
  });
  const picked = resolveOpeningHookPick(getCampaignBibleById(bible.id)!, raw.seed);
  const attached = attachOpeningInstance(raw, snapshotFromPickedHook(picked), picked?.text);
  const fresh = { ...attached, openingEstablishment: { ...attached.openingEstablishment!, sceneWritten: false } };
  const host = createHeadlessTurnHost(fresh, settings(), {
    dryRun: false,
    liveOpeningWriter: async (s: GameState) => mockLiveOpeningStructuredReply(s),
  });
  const painted = await host.paintLiveOpeningPage(fresh, settings());
  expect(painted.failed).toBe(false);
  return painted.state;
}

function ids(s: GameState): string[] {
  return (s.offeredPad?.chips ?? []).filter((c) => (s.offeredPad?.choices ?? []).includes(c.label)).map((c) => c.actionId);
}

describe('queue k3 — opening page shown labels are the committed pad', () => {
  beforeAll(() => installNodeShims());

  for (const o of OPENINGS) {
    it(`${o.mode} live opening: ActionBar labels equal offeredPad labels, and each click sends the typed id`, async () => {
      const open = await liveOpening(o.mode, o.bibleId, o.seed);
      const committed = open.offeredPad?.choices ?? [];
      expect(open.offeredPad?.turn).toBe(open.turn);
      expect(committed.length).toBe(o.mode === 'dnd' ? 3 : 4);
      expect(resolveOfferedChoices(open)).toEqual(committed);
      for (const label of resolveOfferedChoices(open)) {
        const chip = (open.offeredPad?.chips ?? []).find((c) => c.label === label);
        expect(chip?.actionId, label).toBeTruthy();
        expect(chip?.actionId.startsWith('label:'), label).toBe(false);
      }
    }, 120_000);

    it(`${o.mode} live opening: clicking each shown label by its typed id does not end on Try again`, async () => {
      const open = await liveOpening(o.mode, o.bibleId, o.seed);
      for (const label of resolveOfferedChoices(open)) {
        const chip = (open.offeredPad?.chips ?? []).find((c) => c.label === label)!;
        const after = await resolveTurnHeadless(open, settings(), chip.actionId, { dryRun: false });
        expect(after.pendingWriterRetry?.act ?? null, label).toBeNull();
        expect((after.offeredPad?.chips ?? []).some((c) => c.actionId === 'story:try-again'), label).toBe(false);
      }
    }, 180_000);
  }
});

describe('queue k3 — LitRPG 56000 turn 4 status pick and chip-set-stale', () => {
  beforeAll(() => installNodeShims());

  it('new System side bounties in the journal leave the scene and its pad unchanged, so the pad is not stale', async () => {
    resetWriterQueue();
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    let state = stampOpening(buildNewGameState({
      bibleId: 'summoned-pact', characterName: 'Jax', seed: 56000, personality: 'cold-system', engineMode: 'litrpg',
    }).state);
    for (const pick of ['exit:sp-hub-cathedral-close:travel', 'INTENT_STATUS', 'journey:onward']) {
      state = await resolveTurnHeadless(state, settings(), pick, { dryRun: false });
    }
    const before = state;
    expect(before.currentLocation).toBe('Cathedral Close');
    const beforeIds = ids(before);
    const after = await resolveTurnHeadless(before, settings(), 'INTENT_STATUS', { dryRun: false });

    expect(after.currentLocation).toBe(before.currentLocation);
    const added = (after.quests ?? []).filter((q) => !(before.quests ?? []).some((b) => b.id === q.id));
    expect(added.length, JSON.stringify(added.map((q) => q.name))).toBeGreaterThan(0);
    expect(added.every((q) => q.type === 'side')).toBe(true);
    expect([...ids(after)].sort()).toEqual([...beforeIds].sort());

    expect(stateChanged(before, after)).toBe(false);

    // A completed step on the main quest is still a change.
    const mainIdx = (before.quests ?? []).findIndex((q) => q.type !== 'side');
    expect(mainIdx).toBeGreaterThanOrEqual(0);
    const progressed = {
      ...before,
      quests: (before.quests ?? []).map((q, i) => i === mainIdx
        ? { ...q, objectives: (q.objectives ?? []).map((ob, j) => (j === 0 ? { ...ob, completed: !ob.completed } : ob)) }
        : q),
    } as GameState;
    expect(stateChanged(before, progressed)).toBe(true);

    // A change of place is still a change.
    expect(stateChanged(before, { ...before, currentLocation: 'Contract Hall' } as GameState)).toBe(true);
  }, 120_000);

  it('a place change that keeps the same action ids still fails chip-set-stale', () => {
    const pad = ['INTENT_STATUS', 'exit:sp-hub-contract-hall:travel', 'object:place:Cathedral Close:search', 'person:town-nessa-ashford:talk'];
    const snap = {
      mode: 'litrpg',
      seed: 56000,
      turn: 4,
      pickedActionId: 'exit:x:travel',
      pickedLabel: 'Travel',
      chipActionIds: pad,
      packet: null,
      writerFacing: '',
      storyText: '',
      systemLog: [],
      state: { engineMode: 'litrpg', turn: 5, currentLocation: 'Contract Hall', character: { name: 'Jax' }, quests: [] },
      prevChipActionIds: pad,
      prevPacketKey: null,
      stateChanged: stateChanged(
        { currentLocation: 'Cathedral Close', quests: [] } as unknown as GameState,
        { currentLocation: 'Contract Hall', quests: [] } as unknown as GameState,
      ),
    } as unknown as WalkTurnSnapshot;
    expect(checkWalkInvariants(snap)?.check).toBe('chip-set-stale');
  });
});
