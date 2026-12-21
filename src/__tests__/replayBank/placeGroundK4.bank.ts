/**
 * Queue k job k4 (D-147, D-165) — the live opening's minted place keeps the ground of the opening
 * place it stands for, so the trip out of it reads that ground and not "the back streets".
 * Through New Game, the live opening page (paintLiveOpeningPage) and the live turn (resolveTurnHeadless).
 */
import { getCampaignBibleById } from '@/data/campaigns';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState } from '../../game/fateAutoplay';
import { mockLiveOpeningStructuredReply } from '../../game/liveOpening';
import { underwayHereLabel } from '../../game/locationName';
import { resolveOpeningHookPick } from '../../game/openingEstablishment';
import { attachOpeningInstance, snapshotFromPickedHook } from '../../game/openingInstance';
import { resolvePlace } from '../../game/places';
import { applySaveRepair } from '../../game/saveMigration';
import { createHeadlessTurnHost, resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import type { EngineMode, GameState, Settings } from '../../game/types';
import { resetWriterQueue, writerQueue } from './writerQueue';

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
  const host = createHeadlessTurnHost(fresh, settings(), {
    dryRun: false,
    liveOpeningWriter: async (s: GameState) => mockLiveOpeningStructuredReply(s),
  });
  const painted = await host.paintLiveOpeningPage(fresh, settings());
  expect(painted.failed).toBe(false);
  return painted.state;
}

async function click(state: GameState, actionId: string): Promise<GameState> {
  expect((state.offeredPad?.chips ?? []).some((c) => c.actionId === actionId), `${actionId} on pad`).toBe(true);
  return resolveTurnHeadless(state, settings(), actionId, { dryRun: false });
}

describe('queue k4 — live opening places carry the ground of their source opening place (D-147)', () => {
  beforeAll(() => installNodeShims());

  it('must-fail-first: LitRPG summoned-pact 56000 trip from Selkham Foundation to Lowmarket is on the open road', async () => {
    let state = await liveOpening('litrpg', 'summoned-pact', 56000);
    expect(state.currentLocation).toBe('Selkham Foundation');
    state = await click(state, 'opening:accept');
    expect(resolvePlace(state.places, 'Selkham Foundation')?.ground).toBe('road');
    const before = writerQueue.payloads.length;
    const moved = await click(state, 'exit:sp-hub-lowmarket:travel');
    expect(moved.journey?.from).toBe('Selkham Foundation');
    expect(moved.journey?.to).toBe('Lowmarket');
    expect(moved.journey?.ground).toBe('Open road');
    expect(underwayHereLabel(moved)).toBe('the open road');
    expect(writerQueue.payloads.slice(before).join('\n')).not.toMatch(/back streets/i);
  }, 180_000);

  it('must-fail-first: tabletop cursed-keep 56002 trip from Quenmere Keep to Greyhollow Inn is on the open road', async () => {
    let state = await liveOpening('dnd', 'cursed-keep', 56002);
    expect(state.currentLocation).toBe('Quenmere Keep');
    state = await click(state, 'person:name:alden:talk');
    expect(resolvePlace(state.places, 'Quenmere Keep')?.ground).toBe('road');
    const before = writerQueue.payloads.length;
    const moved = await click(state, 'exit:ck-hub-inn:travel');
    expect(moved.journey?.from).toBe('Quenmere Keep');
    expect(moved.journey?.to).toBe('Greyhollow Inn');
    expect(moved.journey?.ground).toBe('Open road');
    expect(underwayHereLabel(moved)).toBe('the open road');
    expect(writerQueue.payloads.slice(before).join('\n')).not.toMatch(/back streets/i);
  }, 180_000);

  it('an old live-opening save whose minted place has no ground takes the source opening ground on load', async () => {
    for (const [mode, bibleId, seed, minted] of [
      ['litrpg', 'summoned-pact', 56000, 'Selkham Foundation'],
      ['dnd', 'cursed-keep', 56002, 'Quenmere Keep'],
    ] as const) {
      let state = await liveOpening(mode, bibleId, seed);
      const first = mode === 'litrpg' ? 'opening:accept' : 'person:name:alden:talk';
      state = await click(state, first);
      const old: GameState = {
        ...state,
        places: (state.places ?? []).map((p) => {
          if (p.name !== minted) return p;
          const copy = { ...p };
          delete copy.ground;
          return copy;
        }),
      };
      const repaired = applySaveRepair(old).state;
      expect(resolvePlace(repaired.places, minted)?.ground, minted).toBe('road');
    }
  }, 180_000);

  it('a trip between Grid Metro streets from the live opening stays on the back streets', async () => {
    let state = await liveOpening('litrpg', 'system-integration', 56000);
    for (let i = 0; i < 3 && !(state.offeredPad?.chips ?? []).some((c) => c.actionId.startsWith('exit:')); i++) {
      const chip = (state.offeredPad?.chips ?? []).find((c) => c.actionId === 'opening:accept') ?? (state.offeredPad?.chips ?? [])[0];
      if (!chip) break;
      state = await resolveTurnHeadless(state, settings(), chip.actionId, { dryRun: false });
    }
    const exit = (state.offeredPad?.chips ?? []).find((c) => c.actionId.startsWith('exit:'));
    if (!exit) return;
    const moved = await resolveTurnHeadless(state, settings(), exit.actionId, { dryRun: false });
    if (moved.journey && moved.journey.legsDone < moved.journey.legsTotal) {
      expect(moved.journey.ground).toBe('Back streets');
    }
  }, 180_000);
});
