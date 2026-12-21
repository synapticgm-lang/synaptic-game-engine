/**
 * Queue k job k5 — three faults from the j15 real-prose walk.
 * (a) A prop inspect chip must come from a typed prop record, not a fragment of opening prose
 *     ("where a building once stood" became "Inspect building once").
 * (b) One talk completes only the quest step that talk matches (D-143), not every open step that names the person.
 * (c) The opening card's cast offered as present is in the present list on the first turn (D-135, D-138).
 * Through New Game, the live opening page and resolveTurnHeadless.
 */
import { getCampaignBibleById } from '@/data/campaigns';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState } from '../../game/fateAutoplay';
import { mockLiveOpeningStructuredReply } from '../../game/liveOpening';
import { resolveOpeningHookPick } from '../../game/openingEstablishment';
import { attachOpeningInstance, snapshotFromPickedHook } from '../../game/openingInstance';
import { presentNpcRecords } from '../../game/npcRecords';
import { presentNpcNames } from '../../game/npcRelationships';
import { createHeadlessTurnHost, resolveTurnHeadless } from '../../game/resolveTurn';
import { ORIGIN_QUICK_START_CHIP } from '../../game/rules/rpgOrigin';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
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
  if (mode === 'rpg') {
    return resolveTurnHeadless(fresh, settings(), ORIGIN_QUICK_START_CHIP, {
      dryRun: false,
      liveOpeningWriter: async (s: GameState) => mockLiveOpeningStructuredReply(s),
    });
  }
  const host = createHeadlessTurnHost(fresh, settings(), {
    dryRun: false,
    liveOpeningWriter: async (s: GameState) => mockLiveOpeningStructuredReply(s),
  });
  const painted = await host.paintLiveOpeningPage(fresh, settings());
  expect(painted.failed).toBe(false);
  return painted.state;
}

async function click(state: GameState, actionId: string): Promise<GameState> {
  expect((state.offeredPad?.chips ?? []).some((c) => c.actionId === actionId), `${actionId} on pad: ${(state.offeredPad?.chips ?? []).map((c) => c.actionId).join(', ')}`).toBe(true);
  return resolveTurnHeadless(state, settings(), actionId, { dryRun: false });
}

const pad = (s: GameState) => (s.offeredPad?.chips ?? []).map((c) => `${c.label} <${c.actionId}>`);

function bountySteps(s: GameState): string[] {
  return (s.quests ?? [])
    .filter((q) => (q.id ?? '').startsWith('gen-hub-'))
    .flatMap((q) => (q.objectives ?? []).map((o) => `${q.name} — ${o.description}: ${o.completed ? 'done' : 'open'}`));
}

describe('queue k5 — j15 real-prose walk faults', () => {
  beforeAll(() => installNodeShims());

  it('must-fail-first (a): LitRPG summoned-pact 56000 turn 2 offers no inspect chip for a prose fragment', async () => {
    let state = await liveOpening('litrpg', 'summoned-pact', 56000);
    state = await click(state, 'opening:accept');
    state = await click(state, 'object:place:Selkham Foundation:search');
    const chips = state.offeredPad?.chips ?? [];
    expect(chips.filter((c) => /building once/i.test(`${c.label} ${c.actionId}`)), pad(state).join(' | ')).toEqual([]);
    expect(state.sceneFacts?.props ?? [], 'scene props').not.toContain('building once');
    expect(chips.length).toBe(4);
  }, 180_000);

  it('must-fail-first (b): one Talk to Dara Tew completes only the current conversation steps it matches', async () => {
    let state = await liveOpening('litrpg', 'summoned-pact', 56000);
    state = await click(state, 'opening:accept');
    state = await click(state, 'exit:sp-hub-lowmarket:travel');
    state = await click(state, 'journey:onward');
    state = await click(state, 'INTENT_STATUS');
    const before = bountySteps(state);
    expect(before.some((s) => s.startsWith('System bounty:')), before.join('\n')).toBe(true);
    state = await click(state, 'person:town-dara-tew:talk');
    const after = bountySteps(state);
    const done = after.filter((s) => s.endsWith(': done'));
    const wrong = done.filter((s) =>
      /Take the package|Return the goods|Bring proof|Report back|Carry it|Hand it over|Confront|Track the cache|Study the signs|Learn where/.test(s),
    );
    expect(wrong, `before:\n${before.join('\n')}\nafter:\n${after.join('\n')}`).toEqual([]);
    expect(done, after.join('\n')).toEqual(expect.arrayContaining([
      'System bounty: Dwindling supplies — Ask Dara Tew what was taken: done',
      "System bounty: Incomplete defense — Hear Dara Tew's concern (a safe place to rest): done",
    ]));
    for (const q of (state.quests ?? []).filter((q) => (q.id ?? '').startsWith('gen-hub-'))) {
      const objs = q.objectives ?? [];
      const firstOpenBeforeDone = objs.findIndex((o) => o.completed);
      const laterDoneWhileEarlierOpen = objs.some((o, i) => o.completed && objs.slice(0, i).some((p) => !p.completed && !p.optional));
      expect(laterDoneWhileEarlierOpen, `${q.name}: ${after.join(' | ')} (${firstOpenBeforeDone})`).toBe(false);
    }
  }, 180_000);

  it('must-fail-first (c): Story RPG salt-road-heist 56001 turn 1 lists Vessa as present', async () => {
    const state = await liveOpening('rpg', 'salt-road-heist', 56001);
    expect(pad(state).some((c) => c.includes('person:name:vessa:talk')), pad(state).join(' | ')).toBe(true);
    expect(presentNpcNames(state), 'presentNpcNames').toContain('Vessa');
    expect(presentNpcRecords(state).map((m) => m.npcName), 'presentNpcRecords').toContain('Vessa');
    expect(state.sceneFacts?.present ?? []).toContain('Vessa');
    expect((state.offeredPad?.chips ?? []).length).toBe(4);
  }, 180_000);
});
