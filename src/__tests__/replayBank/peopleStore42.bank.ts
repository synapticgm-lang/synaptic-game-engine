/**
 * Queue j job j1 — Brief 42, one people store (D-135).
 * Key moments live on the person's row in state.npcMemories; arcDirector.npcMemories is gone.
 * No person and no key moment is trimmed. A ledger-only person is not met or present.
 * Live path: resolveTurnHeadless.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { getCampaignBibleById } from '@/data/campaigns';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState } from '../../game/fateAutoplay';
import { mockLiveOpeningStructuredReply } from '../../game/liveOpening';
import { resolveOpeningHookPick } from '../../game/openingEstablishment';
import { attachOpeningInstance, snapshotFromPickedHook } from '../../game/openingInstance';
import { createHeadlessTurnHost, resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { applySaveRepair } from '../../game/saveMigration';
import { isMetNpc, presentNpcRecords } from '../../game/npcRecords';
import { appendKeyMoment, createKeyMoment } from '../../game/npcMemoryLedger';
import { mergeNpcMemoriesFromTurn } from '../../game/npcMemory';
import type { GameState, NpcMemory, Settings } from '../../game/types';
import { resetWriterQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

const HEADLESS = { dryRun: false, liveOpeningWriter: async (s: GameState) => mockLiveOpeningStructuredReply(s) };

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
  return { ...createDefaultSettings(), subscriptionTier: 'free', classicMemorableImages: false, visualMode: 'classic' } as Settings;
}

async function painted(bibleId: string, engineMode: 'litrpg' | 'rpg' | 'dnd', seed: number): Promise<GameState> {
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const { state: raw, bible } = buildNewGameState({
    bibleId,
    characterName: 'Jax',
    seed,
    personality: 'cold-system',
    engineMode,
    tabletopCreation: engineMode === 'dnd',
  });
  const picked = resolveOpeningHookPick(getCampaignBibleById(bible.id)!, raw.seed);
  const attached = attachOpeningInstance(raw, snapshotFromPickedHook(picked), picked?.text);
  const s = { ...attached, openingEstablishment: { ...attached.openingEstablishment!, sceneWritten: false } };
  const host = createHeadlessTurnHost(s, settings(), HEADLESS);
  const out = await host.paintLiveOpeningPage(s, settings());
  expect(out.failed).toBe(false);
  return out.state;
}

function person(i: number): NpcMemory {
  return {
    npcId: `person-${i}`,
    npcName: `Person ${i}`,
    disposition: 'neutral',
    facts: [],
    lastSeenTurn: i,
  };
}

const legacyArc = (rows: unknown[]) => ({ npcMemories: rows });

beforeAll(() => installNodeShims());

describe('j1 one people store (D-135)', () => {
  it('a live turn that records a treatment key moment keeps it on the person row, with no arcDirector ledger', async () => {
    resetWriterQueue();
    let state = await painted('salt-road-heist', 'rpg', 56001);
    const present = (state.sceneFacts?.present ?? []).filter((n) => n.trim().length > 1);
    const known = (state.npcMemories ?? []).find((m) => present.some((p) => p.toLowerCase() === m.npcName.toLowerCase()));
    const target = known?.npcName ?? present[0] ?? (state.npcMemories ?? [])[0]?.npcName;
    expect(target).toBeTruthy();
    if (!(state.npcMemories ?? []).some((m) => m.npcName === target)) {
      state = {
        ...state,
        npcMemories: [
          ...(state.npcMemories ?? []),
          { npcId: `test:${target}`, npcName: target!, disposition: 'neutral', facts: [], lastSeenTurn: state.turn, location: state.currentLocation },
        ],
      };
    }
    if (!(state.npcMemories ?? []).some((m) => m.npcName === 'Dain Witness')) {
      state = {
        ...state,
        npcMemories: [
          ...(state.npcMemories ?? []),
          { npcId: 'test:dain-witness', npcName: 'Dain Witness', disposition: 'neutral', facts: [], lastSeenTurn: state.turn, location: state.currentLocation },
        ],
        sceneFacts: { ...state.sceneFacts!, present: [...present, target!, 'Dain Witness'] },
      };
    }
    const after = await resolveTurnHeadless(state, settings(), `I help ${target}`, { ...HEADLESS, typed: true });
    const arc = after.arcDirector as (Record<string, unknown> & { npcMemories?: unknown }) | undefined;
    expect(arc?.npcMemories).toBeUndefined();
    const row = (after.npcMemories ?? []).find((m) => m.npcName === target);
    const withMoments = (after.npcMemories ?? []).filter((m) => (m.keyMoments ?? []).length > 0);
    expect(row?.facts.some((f) => f.startsWith('Treated kindly')), JSON.stringify({ target, present, facts: row?.facts, rows: withMoments.map((m) => m.npcName), gm: (after.log ?? []).filter((e) => e.role === 'gm').slice(-1).map((e) => e.content.slice(0, 400)), turn: [state.turn, after.turn], arc: JSON.stringify(arc?.npcMemories), all: (after.npcMemories ?? []).map((m) => [m.npcName, m.facts]) })).toBe(true);
    expect(withMoments.length, JSON.stringify({ rows: (after.npcMemories ?? []).map((m) => [m.npcName, m.keyMoments?.length ?? 0, m.facts]), gm: (after.log ?? []).filter((e) => e.role === 'gm').slice(-1).map((e) => e.content.slice(0, 300)), turn: [state.turn, after.turn], arc: arc?.npcMemories })).toBeGreaterThan(0);
    expect(withMoments.some((m) => m.npcName === target)).toBe(true);
  });

  it('an old save with ledgers and social rows loads as one row per person', () => {
    const state = {
      ...(createBase()),
      npcMemories: [
        { npcId: 'town-mira', npcName: 'Mira', disposition: 'neutral', facts: ['met'], lastSeenTurn: 4, met: true },
      ],
      arcDirector: legacyArc([
        {
          npcId: 'Mira',
          keyMoments: [{ id: 'km-mira-1', npcId: 'Mira', category: 'deal', turn: 3, data: { summary: 'Trade agreed' }, provenance: 'direct', visibility: 'witnessed', retention: 'arc' }],
          memories: [],
          lastUpdated: 3,
          dedupeKeys: ['Mira:deal:T0'],
        },
      ]),
    } as unknown as GameState;
    const loaded = applySaveRepair(state).state;
    const rows = (loaded.npcMemories ?? []).filter((m) => m.npcName === 'Mira' || m.npcId === 'Mira');
    expect(rows).toHaveLength(1);
    expect(rows[0]!.npcId).toBe('town-mira');
    expect(rows[0]!.keyMoments?.map((k) => k.id)).toEqual(['km-mira-1']);
    expect(rows[0]!.met).toBe(true);
    expect((loaded.arcDirector as { npcMemories?: unknown } | undefined)?.npcMemories).toBeUndefined();
    const again = applySaveRepair(loaded).state;
    expect(again.npcMemories?.find((m) => m.npcId === 'town-mira')?.keyMoments?.map((k) => k.id)).toEqual(['km-mira-1']);
  });

  it('a ledger-only person does not count as met or present', () => {
    const base = createBase();
    const state = {
      ...base,
      currentLocation: 'Greyhollow Inn',
      npcMemories: [],
      sceneFacts: { ...(base.sceneFacts ?? {}), present: [] },
      arcDirector: legacyArc([
        {
          npcId: 'Stranger Ledger',
          keyMoments: [{ id: 'km-stranger-1', npcId: 'Stranger Ledger', category: 'witness', turn: 2, data: {}, provenance: 'witnessed', visibility: 'witnessed', retention: 'scene' }],
          memories: [],
          lastUpdated: 2,
          dedupeKeys: [],
        },
      ]),
    } as unknown as GameState;
    const loaded = applySaveRepair(state).state;
    const row = (loaded.npcMemories ?? []).find((m) => m.npcId === 'Stranger Ledger' || m.npcName === 'Stranger Ledger');
    expect(row?.keyMoments?.map((k) => k.id)).toEqual(['km-stranger-1']);
    expect(row ? isMetNpc(row) : false).toBe(false);
    expect(presentNpcRecords(loaded).some((m) => m.npcName === 'Stranger Ledger' || m.npcId === 'Stranger Ledger')).toBe(false);
    expect(presentNpcRecords({ ...loaded, sceneFacts: { ...loaded.sceneFacts!, present: ['Stranger Ledger'] } }).some((m) => m.npcName === 'Stranger Ledger')).toBe(false);
  });

  it('more than 80 people are all kept', () => {
    const people = Array.from({ length: 95 }, (_, i) => person(i));
    const state = { ...createBase(), turn: 100, npcMemories: people } as GameState;
    const merged = mergeNpcMemoriesFromTurn(state, [], [], 100);
    expect(merged).toHaveLength(95);
  });

  it('more than 100 key moments on one person are all kept', () => {
    let state = { ...createBase(), turn: 0, npcMemories: [] } as GameState;
    for (let i = 0; i < 105; i++) {
      const at = { ...state, turn: i * 6 };
      const moment = createKeyMoment('prolific', i % 2 === 0 ? 'witness' : 'deal', { index: i }, at);
      state = appendKeyMoment('prolific', moment, at);
    }
    const row = (state.npcMemories ?? []).find((m) => m.npcId === 'prolific');
    expect(row?.keyMoments).toHaveLength(105);
  });
});

function createBase(): GameState {
  const { state } = buildNewGameState({
    bibleId: 'cursed-keep',
    characterName: 'Jax',
    seed: 56002,
    personality: 'cold-system',
    engineMode: 'dnd',
    tabletopCreation: true,
  });
  return state;
}
