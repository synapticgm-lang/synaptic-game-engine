/**
 * Queue j job j4 (D-138): the steward behind the shut oak door in the cursed-keep opening counts as
 * present, with their Talk option offered. Anyone speaking through a door or a communication device
 * counts as present. "a camp" is still not a person (D-122).
 */
import { getCampaignBibleById } from '@/data/campaigns';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { mockLiveOpeningStructuredReply } from '../../game/liveOpening';
import { openOpeningOffer, resolveOpeningHookPick } from '../../game/openingEstablishment';
import { openingRiteOpeningChips } from '../../game/openingRiteFacts';
import { commitOfferedTurn } from '../../game/playTranscript';
import { attachOpeningInstance, snapshotFromPickedHook } from '../../game/openingInstance';
import { createHeadlessTurnHost, resolveTurnHeadless } from '../../game/resolveTurn';
import { ORIGIN_QUICK_START_CHIP } from '../../game/rules/rpgOrigin';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { peopleHere } from '../../game/scenePresence';
import { buildCompletedEventPacket } from '../../game/completedEventPacket';
import type { EngineMode, GameState, Settings } from '../../game/types';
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
    get length() { return store.size; },
  } as Storage;
  g.localStorage = ls;
  if (!g.window) g.window = { localStorage: ls };
}

const settings = (): Settings =>
  ({ ...createDefaultSettings(), subscriptionTier: 'free', classicMemorableImages: false, visualMode: 'classic' }) as Settings;

function stamp(mode: EngineMode): GameState {
  resetWriterQueue();
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  return stampOpening(buildNewGameState({ bibleId: 'cursed-keep', characterName: 'Jax', seed: 56002, personality: 'cold-system', engineMode: mode }).state);
}

async function live(mode: EngineMode): Promise<GameState> {
  resetWriterQueue();
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const { state: raw, bible } = buildNewGameState({
    bibleId: 'cursed-keep', characterName: 'Jax', seed: 56002,
    personality: mode === 'dnd' ? 'chilled-gm' : 'cold-system', engineMode: mode, tabletopCreation: mode === 'dnd',
  });
  const picked = resolveOpeningHookPick(getCampaignBibleById(bible.id)!, raw.seed);
  const attached = attachOpeningInstance(raw, snapshotFromPickedHook(picked), picked?.text);
  const fresh = { ...attached, openingEstablishment: { ...attached.openingEstablishment!, sceneWritten: false } };
  if (mode === 'rpg') {
    return resolveTurnHeadless(fresh, settings(), ORIGIN_QUICK_START_CHIP, { dryRun: false, liveOpeningWriter: async (s: GameState) => mockLiveOpeningStructuredReply(s) });
  }
  const host = createHeadlessTurnHost(fresh, settings(), { dryRun: false, liveOpeningWriter: async (s: GameState) => mockLiveOpeningStructuredReply(s) });
  const painted = await host.paintLiveOpeningPage(fresh, settings());
  expect(painted.failed).toBe(false);
  return painted.state;
}

function chips(s: GameState): string[] {
  return (s.offeredPad?.chips ?? []).map((c) => `${c.label} <${c.actionId}>`);
}

function talkTo(s: GameState, name: string): boolean {
  const want = name.toLowerCase();
  const given = want.replace(/^(the|a|an)\s+/, '').split(/\s+/)[0]!;
  return (s.offeredPad?.chips ?? []).some((c) => {
    if (!/:talk$/.test(c.actionId)) return false;
    const label = c.label.toLowerCase();
    return label.includes(want) || label.includes(given);
  });
}

function packetRefs(s: GameState): { id: string; display: string; note?: string }[] {
  const p = buildCompletedEventPacket(s, 'Look around') as unknown as { refEnum?: { id: string; display: string; note?: string }[] };
  return p.refEnum ?? [];
}

const count = (mode: EngineMode) => (mode === 'dnd' ? 3 : 4);

describe('queue k2 — someone speaking through a door counts as present (D-138)', () => {
  beforeAll(() => installNodeShims());

  for (const mode of ['dnd', 'litrpg', 'rpg'] as EngineMode[]) {
    it(`must-fail-first: ${mode} cursed-keep live opening offers Talk to the steward behind the oak door`, async () => {
      const open = await live(mode);
      const steward = open.openingEstablishment?.instance?.cast?.[0]?.name ?? '';
      expect(steward).toBeTruthy();
      expect(peopleHere(open), JSON.stringify(peopleHere(open))).toContain(steward);
      expect(talkTo(open, steward), JSON.stringify(chips(open))).toBe(true);
      expect((open.offeredPad?.choices ?? []).length).toBe(count(mode));
      const ref = packetRefs(open).find((r) => r.display === steward);
      expect(ref, JSON.stringify(packetRefs(open))).toBeTruthy();
      const packet = JSON.stringify(buildCompletedEventPacket(open, 'Look around'));
      expect(packet).toMatch(new RegExp(`PRESENT:[^\\\\]*${steward.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    }, 120_000);

    it(`must-fail-first: ${mode} cursed-keep stamped opening offers Talk to the steward behind the oak door`, () => {
      const open = stamp(mode);
      if (mode === 'rpg') return; // origin row is setup, not the scene pad
      expect(open.sceneFacts?.present ?? []).toContain('the steward');
      expect(peopleHere(open)).toContain('the steward');
      expect(talkTo(open, 'the steward'), JSON.stringify(chips(open))).toBe(true);
      expect((open.offeredPad?.choices ?? []).length).toBe(count(mode));
    });

    it(`${mode} cursed-keep after Look around still offers Talk to the steward`, async () => {
      const open = stamp(mode);
      if (mode === 'rpg') {
        const started = await resolveTurnHeadless(open, settings(), ORIGIN_QUICK_START_CHIP, { dryRun: false });
        const look = (started.offeredPad?.chips ?? []).find((c) => c.actionId === 'INTENT_LOOK_AROUND');
        const after = look ? await resolveTurnHeadless(started, settings(), look.label, { dryRun: false }) : started;
        expect(peopleHere(after)).toContain('the steward');
        expect(talkTo(after, 'the steward'), JSON.stringify(chips(after))).toBe(true);
        return;
      }
      // Advance one turn with a scene chip that stays at Keep Gate and leaves the rite undecided.
      const step = (open.offeredPad?.chips ?? []).find((c) => c.actionId === 'INTENT_LOOK_AROUND')
        ?? (open.offeredPad?.chips ?? []).find((c) => c.actionId.endsWith(':search'))
        ?? (open.offeredPad?.chips ?? []).find((c) => c.actionId === 'INTENT_STATUS')
        ?? (open.offeredPad?.chips ?? []).find((c) => c.actionId === 'person:town-the-steward:talk');
      expect(step).toBeTruthy();
      const after = await resolveTurnHeadless(open, settings(), step!.label, { dryRun: false });
      expect(after.log.some((e) => e.role === 'gm' && /something backfired/i.test(e.content)), 'the picked chip must commit').toBe(false);
      expect(peopleHere(after)).toContain('the steward');
      expect(talkTo(after, 'the steward'), JSON.stringify(chips(after))).toBe(true);
      expect((after.offeredPad?.choices ?? []).length).toBe(count(mode));
    }, 120_000);
  }

  it('seed 79 open opening offer keeps both accept and refuse on the committed pad', () => {
    resetWriterQueue();
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const s = stampOpening(buildNewGameState({ bibleId: 'summoned-pact', characterName: 'Jax', seed: 79, personality: 'cold-system' }).state);
    const offer = openOpeningOffer(s)!;
    expect(offer).toBeTruthy();
    const committed = commitOfferedTurn({ ...s, offeredPad: null });
    const ids = (committed.offeredPad?.chips ?? []).map((c) => c.actionId);
    expect(ids, JSON.stringify(chips(committed))).toContain('opening:accept');
    expect(ids, JSON.stringify(chips(committed))).toContain('opening:refuse');
    expect((committed.offeredPad?.choices ?? []).length).toBe(4);
  });

  for (const mode of ['litrpg', 'dnd'] as EngineMode[]) {
    it(`${mode} cursed-keep stamped opening keeps the rite accept and refuse chips`, () => {
      const open = stamp(mode);
      const rite = openingRiteOpeningChips(open);
      const ids = (open.offeredPad?.chips ?? []).map((c) => c.actionId);
      for (const c of rite) expect(ids, JSON.stringify(chips(open))).toContain(c.actionId);
    });
  }

  it('D-122: a camp is still not a present person', async () => {
    const open = stamp('dnd');
    expect(peopleHere(open)).not.toContain('a camp');
    expect(packetRefs(open).map((r) => r.display)).not.toContain('a camp');
  });
});

