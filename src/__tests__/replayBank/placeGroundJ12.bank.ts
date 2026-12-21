/**
 * Queue j job j12 (D-147) — place records carry ground or landscape data, and the writer-facing
 * ground of a road leg reads it, so a road is not described as "the back streets".
 * Through New Game (buildNewGameState) and the live turn (resolveTurnHeadless).
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { underwayHereLabel } from '../../game/locationName';
import { resolvePlace } from '../../game/places';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { applySaveRepair } from '../../game/saveMigration';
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
    get length() {
      return store.size;
    },
  } as Storage;
  g.localStorage = ls;
  if (!g.window) g.window = { localStorage: ls };
}

const settings = (): Settings =>
  ({ ...createDefaultSettings(), subscriptionTier: 'free', classicMemorableImages: false, visualMode: 'classic' }) as Settings;

function newGame(seed: number, engineMode: EngineMode, bibleId: string): GameState {
  resetWriterQueue();
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const personality = engineMode === 'dnd' ? 'chilled-gm' : 'cold-system';
  return stampOpening(buildNewGameState({ bibleId, characterName: 'Jax', seed, personality, engineMode }).state);
}

async function afterSetup(state: GameState): Promise<GameState> {
  const chips = state.offeredPad?.chips ?? [];
  const quick = chips.find((c) => /quick start/i.test(c.label));
  if (!quick) return state;
  return resolveTurnHeadless(state, settings(), quick.label, { dryRun: false });
}

describe('queue j12 — place records carry ground, and road legs read it (D-147)', () => {
  beforeAll(() => installNodeShims());

  it('must-fail-first: every New Game place record carries ground from its source data', () => {
    const games = [
      newGame(56001, 'rpg', 'salt-road-heist'),
      newGame(56000, 'litrpg', 'summoned-pact'),
      newGame(56000, 'litrpg', 'system-integration'),
      newGame(56000, 'dnd', 'millstone-road'),
      newGame(56002, 'dnd', 'shattered-coast'),
    ];
    const missing: string[] = [];
    for (const g of games) {
      for (const p of g.places ?? []) {
        if (!(p as { ground?: string }).ground) missing.push(`${g.campaignBibleId}: ${p.name}`);
      }
    }
    expect(missing).toEqual([]);

    const salt = games[0]!;
    expect((resolvePlace(salt.places, 'Consul Caravan Camp') as { ground?: string } | undefined)?.ground).toBe('road');
    expect((resolvePlace(salt.places, 'Mistwood Lodge') as { ground?: string } | undefined)?.ground).toBe('forest');
    expect((resolvePlace(salt.places, 'Stilt Hamlet') as { ground?: string } | undefined)?.ground).toBe('marsh');

    const pact = games[1]!;
    expect((resolvePlace(pact.places, 'the stone outline of a building that is gone') as { ground?: string } | undefined)?.ground).toBe('road');
    const pactRpg = newGame(56001, 'rpg', 'summoned-pact');
    expect((resolvePlace(pactRpg.places, 'a wayside shrine on the Valespire road') as { ground?: string } | undefined)?.ground).toBe('road');
    expect((resolvePlace(pact.places, 'Cinderflow Road') as { ground?: string } | undefined)?.ground).toBe('road');
    expect((resolvePlace(pact.places, 'Mireglass March') as { ground?: string } | undefined)?.ground).toBe('marsh');
    expect((resolvePlace(pact.places, 'Contract Hall') as { ground?: string } | undefined)?.ground).toBe('streets');

    const metro = games[2]!;
    expect((resolvePlace(metro.places, 'Cracked Street') as { ground?: string } | undefined)?.ground).toBe('streets');

    const mill = games[3]!;
    expect((resolvePlace(mill.places, 'Muddy Road') as { ground?: string } | undefined)?.ground).toBe('road');
  });

  it('must-fail-first: RPG 56001 travel from Salt Road Waystation toward Consul Caravan Camp is on the open road', async () => {
    const start = await afterSetup(newGame(56001, 'rpg', 'salt-road-heist'));
    expect(start.currentLocation).toBe('Salt Road Waystation');
    const before = writerQueue.payloads.length;
    const moved = await resolveTurnHeadless(start, settings(), 'Travel toward Consul Caravan Camp', { dryRun: false, typed: true });
    expect(moved.journey?.to).toBe('Consul Caravan Camp');
    expect(moved.journey?.ground).toBe('Open road');
    expect(underwayHereLabel(moved)).toBe('the open road');
    const sent = writerQueue.payloads.slice(before).join('\n');
    expect(sent).not.toMatch(/back streets/i);
  }, 120_000);

  it('must-fail-first: LitRPG 56000 travel from the stone outline in open country toward Cathedral Close is on the open road', async () => {
    const start = await afterSetup(newGame(56000, 'litrpg', 'summoned-pact'));
    expect(start.currentLocation).toBe('the stone outline of a building that is gone');
    const before = writerQueue.payloads.length;
    const moved = await resolveTurnHeadless(start, settings(), 'Travel toward Cathedral Close', { dryRun: false, typed: true });
    expect(moved.journey?.to).toBe('Cathedral Close');
    expect(moved.journey?.ground).toBe('Open road');
    expect(underwayHereLabel(moved)).toBe('the open road');
    const sent = writerQueue.payloads.slice(before).join('\n');
    expect(sent).not.toMatch(/back streets/i);
  }, 120_000);

  it('must-fail-first: RPG 56001 travel from the wayside shrine on the Valespire road toward Contract Hall is on the open road', async () => {
    const start = await afterSetup(newGame(56001, 'rpg', 'summoned-pact'));
    expect(start.currentLocation).toBe('a wayside shrine on the Valespire road');
    const before = writerQueue.payloads.length;
    const moved = await resolveTurnHeadless(start, settings(), 'Travel toward Contract Hall', { dryRun: false, typed: true });
    expect(moved.journey?.to).toBe('Contract Hall');
    expect(moved.journey?.ground).toBe('Open road');
    expect(underwayHereLabel(moved)).toBe('the open road');
    const sent = writerQueue.payloads.slice(before).join('\n');
    expect(sent).not.toMatch(/back streets/i);
  }, 120_000);

  it('a trip between Grid Metro streets stays on the back streets', async () => {
    const start = await afterSetup(newGame(56000, 'litrpg', 'system-integration'));
    const moved = await resolveTurnHeadless(start, settings(), 'Travel toward Riverside Stronghold', { dryRun: false, typed: true });
    if (moved.journey && moved.journey.legsDone < moved.journey.legsTotal) {
      expect(moved.journey.ground).toBe('Back streets');
    } else {
      expect(moved.currentLocation).toBe('Riverside Stronghold');
    }
  }, 120_000);

  it('must-fail-first: an old save without ground takes it from the source data on load', () => {
    const fresh = newGame(56001, 'rpg', 'salt-road-heist');
    const old: GameState = {
      ...fresh,
      places: (fresh.places ?? []).map((p) => {
        const copy = { ...p } as GameState['places'] extends (infer T)[] | undefined ? T & { ground?: string } : never;
        delete copy.ground;
        return copy;
      }),
    };
    const repaired = applySaveRepair(old).state;
    expect((resolvePlace(repaired.places, 'Consul Caravan Camp') as { ground?: string } | undefined)?.ground).toBe('road');
    expect((resolvePlace(repaired.places, 'Mistwood Lodge') as { ground?: string } | undefined)?.ground).toBe('forest');
  });
});
