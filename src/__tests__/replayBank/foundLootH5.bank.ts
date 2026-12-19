/**
 * Queue h job h5 — newly found loot is mentioned in the prose.
 * Live path: paintLiveOpeningPage (RPG Quick start), then Search through resolveTurnHeadless.
 * The writer double omits the committed find (John's 19 Dec phone: Search area looted a gun
 * the page never named). Must fail before the id check + one sentence repair; must pass after
 * when the repair binds those packet ids. Found-nothing Search must not invent a find.
 */
import { getCampaignBibleById } from '@/data/campaigns';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState } from '../../game/fateAutoplay';
import { mockLiveOpeningStructuredReply } from '../../game/liveOpening';
import { resolveOpeningHookPick } from '../../game/openingEstablishment';
import { attachOpeningInstance, snapshotFromPickedHook } from '../../game/openingInstance';
import { createHeadlessTurnHost, resolveTurnHeadless } from '../../game/resolveTurn';
import { ORIGIN_QUICK_START_CHIP } from '../../game/rules/rpgOrigin';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import type { EngineMode, GameState, Settings } from '../../game/types';
import type { GmRepairPayload } from '../../game/gmSideRequests';
import { resetWriterQueue, writerQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => {
  const actual = await orig();
  const mocked = (await import('./writerQueue')).mockAiService(actual);
  return {
    ...mocked,
    callGmRepair: async (state: unknown, request: GmRepairPayload, ...rest: unknown[]) => {
      if (process.env.SGM_WALK_REAL_WRITER === '1') {
        return mocked.callGmRepair(state, request, ...rest);
      }
      const flags = (request.kind === 'sentences' ? request.flagged : []).map((f) => f.flag).join('\n');
      const missing = [...flags.matchAll(/newly found loot missing:\s*([^\n]+)/gi)].flatMap((m) =>
        (m[1] ?? '')
          .split(',')
          .map((id) => id.trim().toLowerCase())
          .filter(Boolean),
      );
      if (request.kind === 'sentences' && missing.length && request.refRows?.length) {
        const rows = request.refRows
          .map((line) => {
            const hit = line.match(/^(t\d+)\s+(\S+)\s+(\S+)\s+"([^"]*)"/);
            return hit ? { tok: hit[1]!, id: hit[2]!, display: hit[4]! } : null;
          })
          .filter((r): r is { tok: string; id: string; display: string } => !!r);
        const objects = request.flagged.map((item) => {
          const ids = [...(item.flag.match(/newly found loot missing:\s*([^\n]+)/i)?.[1] ?? '')
            .split(',')
            .map((id) => id.trim().toLowerCase())
            .filter(Boolean)];
          if (!ids.length) {
            return JSON.stringify({
              refs: [],
              lines: [{ fn: 'react', text: 'The repaired sentence stands.' }],
            });
          }
          const bound = ids
            .map((id) => rows.find((r) => r.id.toLowerCase() === id))
            .filter((r): r is { tok: string; id: string; display: string } => !!r);
          const refs = bound.map((r) => ({ tok: r.tok, id: r.id, use: 'prop_used' }));
          const names = bound.map((r) => `@${r.tok}`).join(' and ');
          return JSON.stringify({
            refs,
            lines: [{
              fn: 'action',
              text: names
                ? `Jax searched the ground here and found ${names} where the engine said it lay.`
                : 'Jax searched the ground here and found the committed item where the engine said it lay.',
            }],
          });
        });
        return objects.join('\n');
      }
      return mocked.callGmRepair(state, request, ...rest);
    },
  };
});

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

const OPENING_WRITER = async (s: GameState) => mockLiveOpeningStructuredReply(s);
const HEADLESS = { dryRun: false, liveOpeningWriter: OPENING_WRITER };

function liveNewGame(mode: EngineMode, bibleId: string, seed: number, personality: string): GameState {
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const { state: raw, bible } = buildNewGameState({
    bibleId,
    characterName: 'Jax',
    seed,
    personality,
    engineMode: mode,
    tabletopCreation: mode === 'dnd',
  });
  const picked = resolveOpeningHookPick(getCampaignBibleById(bible.id)!, raw.seed);
  const attached = attachOpeningInstance(raw, snapshotFromPickedHook(picked), picked?.text);
  return {
    ...attached,
    openingEstablishment: { ...attached.openingEstablishment!, sceneWritten: false },
  };
}

async function paintLive(mode: EngineMode, bibleId: string, seed: number, personality: string): Promise<GameState> {
  const fresh = liveNewGame(mode, bibleId, seed, personality);
  if (mode === 'rpg') {
    return resolveTurnHeadless(fresh, settings(), ORIGIN_QUICK_START_CHIP, HEADLESS);
  }
  const host = createHeadlessTurnHost(fresh, settings(), HEADLESS);
  const painted = await host.paintLiveOpeningPage(fresh, settings());
  expect(painted.failed, `${mode} page 1 painted`).toBe(false);
  return painted.state;
}

function searchSend(state: GameState): string {
  const chips = state.offeredPad?.chips ?? [];
  const chip =
    chips.find((c) => /:search$/i.test(c.actionId ?? ''))
    ?? chips.find((c) => /search/i.test(c.label ?? ''));
  if (!chip) throw new Error(`fixture setup: no Search chip on ${JSON.stringify(chips.map((c) => c.label))}`);
  return chip.actionId || chip.label;
}

function lastGm(state: GameState): string {
  return [...(state.log ?? [])].reverse().find((e) => e.role === 'gm')?.content ?? '';
}

function foundIdsOf(state: GameState): string[] {
  if (state.completedEvent?.factSheet?.searchFound) {
    const found = state.completedEvent.factSheet.searchFound;
    return found.nothing ? [] : [...(found.ids ?? [])];
  }
  if (state.sceneFacts?.searchFoundNothing) return [];
  return [...(state.sceneFacts?.searchFoundIds ?? [])];
}

function displayFor(state: GameState, id: string): string {
  const row = (state.completedEvent?.refEnum ?? []).find((r) => r.id.toLowerCase() === id.toLowerCase());
  if (row?.display) return row.display;
  const item = (state.inventory ?? []).find((it) => it.id === id);
  return item?.name ?? id;
}

describe('queue h5 — newly found loot is bound on the Search page', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: LitRPG Search that finds loot binds those packet ids on the page', async () => {
    resetWriterQueue();
    let state = await paintLive('litrpg', 'summoned-pact', 56000, 'cold-system');
    const beforePayloads = writerQueue.payloads.length;
    state = await resolveTurnHeadless(state, settings(), searchSend(state), HEADLESS);
    const packet = state.completedEvent;
    const found = foundIdsOf(state);
    expect(found.length, 'LitRPG opening Search must commit a find for this fixture').toBeGreaterThan(0);
    const writerAsk = writerQueue.payloads[beforePayloads] ?? '';
    expect(writerAsk, writerAsk).toMatch(/FOUND IDS:/);
    expect(writerAsk, writerAsk).toMatch(/bind each of these as a find this beat/);
    expect(packet?.loot.length ?? 0, 'packet Loot names').toBeGreaterThan(0);
    const bound = new Set((packet?.tokenRefs ?? []).map((r) => (r.id ?? '').toLowerCase()));
    for (const id of found) {
      expect(bound.has(id.toLowerCase()), `page did not bind found id ${id}; refs ${[...bound].join(', ')}`).toBe(true);
      const display = displayFor(state, id);
      expect(lastGm(state), lastGm(state)).toContain(display);
    }
  }, 120_000);

  it('must-fail-first: RPG Search that finds loot binds those packet ids on the page', async () => {
    resetWriterQueue();
    let state = await paintLive('rpg', 'salt-road-heist', 56001, 'cold-system');
    const search = (state.offeredPad?.chips ?? []).find(
      (c) => (c.actionId ?? '').startsWith('object:place:') && (c.actionId ?? '').endsWith(':search'),
    );
    expect(search?.actionId, 'RPG Search chip').toBeTruthy();
    const beforePayloads = writerQueue.payloads.length;
    state = await resolveTurnHeadless(state, settings(), search!.actionId, HEADLESS);
    const found = foundIdsOf(state);
    expect(found.length, 'RPG Search must commit a find for this fixture').toBeGreaterThan(0);
    const writerAsk = writerQueue.payloads[beforePayloads] ?? '';
    expect(writerAsk, writerAsk).toMatch(/FOUND IDS:/);
    expect(writerAsk, writerAsk).toMatch(/bind each of these as a find this beat/);
    const bound = new Set((state.completedEvent?.tokenRefs ?? []).map((r) => (r.id ?? '').toLowerCase()));
    for (const id of found) {
      expect(bound.has(id.toLowerCase()), `page did not bind found id ${id}; refs ${[...bound].join(', ')}`).toBe(true);
      expect(lastGm(state), lastGm(state)).toContain(displayFor(state, id));
    }
  }, 120_000);

  it('tabletop Search the area stays found-nothing and does not invent a loot bind', async () => {
    resetWriterQueue();
    let state = await paintLive('dnd', 'cursed-keep', 56002, 'chilled-gm');
    state = await resolveTurnHeadless(state, settings(), searchSend(state), HEADLESS);
    expect(foundIdsOf(state)).toEqual([]);
    expect(writerQueue.payloads.join('\n')).not.toMatch(/newly found loot missing:/);
  }, 120_000);
});
