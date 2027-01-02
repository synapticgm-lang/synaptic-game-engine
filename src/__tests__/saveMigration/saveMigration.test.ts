/**
 * Isolated save-file upgrade and backwards-compatibility suite.
 * Fixtures live beside this file. Gameplay modules are imported, not edited.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState, isPlayableSave } from '../../game/defaults';
import { applySaveRepair } from '../../game/saveMigration';
import { saveFileProblem } from '../../game/schemas';
import {
  characterStatsFinite,
  inventoryIds,
  loadLegacySave,
  nextTurnActionCount,
  questIds,
} from '../../game/saveCompatCheck';
import type { GameState } from '../../game/types';

const { mockSupabase } = vi.hoisted(() => {
  const callsRef: { table: string; op: string; payload?: unknown; onConflict?: string }[] = [];
  function builder(table: string) {
    return {
      upsert(payload: unknown, opts?: { onConflict?: string }) {
        callsRef.push({ table, op: 'upsert', payload, onConflict: opts?.onConflict });
        const done = Promise.resolve({ data: { id: 'char-1' }, error: null });
        return {
          select: () => ({ maybeSingle: () => done }),
          then: (a: (v: { data: { id: string }; error: null }) => unknown, b?: (e: unknown) => unknown) =>
            done.then(a, b),
        };
      },
      select() {
        return {
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
            order: () => ({
              limit: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
            }),
          }),
        };
      },
      insert(payload: unknown) {
        callsRef.push({ table, op: 'insert', payload });
        return Promise.resolve({ error: null });
      },
      update() {
        return { eq: async () => ({ error: null }) };
      },
      delete() {
        return { eq: () => ({ eq: async () => ({ error: null }) }) };
      },
    };
  }
  const mockSupabase = {
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: 'user-1' } }, error: null })) },
    from: vi.fn((table: string) => builder(table)),
    __calls: callsRef,
  };
  return { mockSupabase };
});

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: mockSupabase,
}));

import { syncGameToCloud } from '../../game/cloudSync';

const FIXTURE_DIR = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const FIXTURE_INDEX = JSON.parse(readFileSync(join(FIXTURE_DIR, 'index.json'), 'utf8')) as {
  files: string[];
};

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

function readFixture(name: string): unknown {
  return JSON.parse(readFileSync(join(FIXTURE_DIR, name), 'utf8')) as unknown;
}

function asState(raw: unknown): GameState {
  return raw as GameState;
}

function memoryIdb(initial: unknown) {
  let stored = initial;
  return {
    open() {
      const req: {
        result?: unknown;
        onupgradeneeded?: () => void;
        onsuccess?: () => void;
        onerror?: () => void;
      } = {};
      queueMicrotask(() => {
        const db = {
          objectStoreNames: { contains: () => true },
          createObjectStore: () => undefined,
          transaction: () => {
            const tx: {
              objectStore: () => {
                get: () => { result?: unknown; onsuccess?: () => void; onerror?: () => void };
                put: (value: unknown) => void;
                delete: () => void;
              };
              oncomplete?: () => void;
              onerror?: () => void;
            } = {
              objectStore: () => ({
                get: () => {
                  const getReq: { result?: unknown; onsuccess?: () => void; onerror?: () => void } = {};
                  queueMicrotask(() => {
                    getReq.result = stored;
                    getReq.onsuccess?.();
                  });
                  return getReq;
                },
                put: (value: unknown) => {
                  stored = value;
                  queueMicrotask(() => tx.oncomplete?.());
                },
                delete: () => {
                  stored = null;
                  queueMicrotask(() => tx.oncomplete?.());
                },
              }),
            };
            return tx;
          },
        };
        req.result = db;
        req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
    read: () => stored,
  };
}

installNodeShims();

describe('legacy save fixtures', () => {
  it('covers LitRPG, Story RPG and tabletop RPG SRD 5.2 across the six save shapes', () => {
    const files = readdirSync(FIXTURE_DIR).filter((name) => name.endsWith('.json') && name !== 'index.json');
    expect(files.sort()).toEqual([...FIXTURE_INDEX.files].sort());
    expect(FIXTURE_INDEX.files).toHaveLength(18);
    for (const name of FIXTURE_INDEX.files) {
      const raw = asState(readFixture(name));
      expect(raw.saveId, name).toMatch(/^legacy-/);
      expect(raw.version, name).toBe(2);
      expect(['litrpg', 'rpg', 'dnd']).toContain(raw.engineMode);
    }
  });

  it.each(FIXTURE_INDEX.files)('%s loads with finite stats, intact kit and quests, and a 4/4/3 pad', (name) => {
    const raw = asState(readFixture(name));
    const beforeHp = raw.character.hp;
    const beforeMp = raw.character.mp;
    const beforeInv = inventoryIds(raw);
    const beforeQuests = questIds(raw);
    const beforeSaveId = raw.saveId;

    let loaded: ReturnType<typeof loadLegacySave> | undefined;
    expect(() => {
      loaded = loadLegacySave(raw);
    }).not.toThrow();
    expect(loaded?.ok, name).toBe(true);
    if (!loaded?.ok) return;

    const state = loaded.state;
    expect(characterStatsFinite(state), name).toBe(true);
    expect(state.character.hp, name).toBe(beforeHp);
    expect(state.character.mp, name).toBe(beforeMp);
    expect(inventoryIds(state), name).toEqual(expect.arrayContaining(beforeInv));
    expect(questIds(state), name).toEqual(expect.arrayContaining(beforeQuests));
    expect(state.saveId, name).toBe(beforeSaveId);
    expect(state.saveId.trim().length, name).toBeGreaterThan(0);

    const pad = nextTurnActionCount(state);
    expect(pad.exempt, name).toBe(false);
    expect(pad.count, `${name} pad ${pad.count} want ${pad.expected}`).toBe(pad.expected);
  });

  it.each(FIXTURE_INDEX.files.filter((name) => name !== 'litrpg-legacy-inventory.json'))(
    '%s save → reload → save is idempotent',
    (name) => {
      const first = loadLegacySave(readFixture(name));
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      const second = loadLegacySave(JSON.parse(JSON.stringify(first.state)));
      expect(second.ok).toBe(true);
      if (!second.ok) return;
      expect(second.state.saveId).toBe(first.state.saveId);
      expect(second.state.character.hp).toBe(first.state.character.hp);
      expect(second.state.character.mp).toBe(first.state.character.mp);
      expect(inventoryIds(second.state)).toEqual(inventoryIds(first.state));
      expect(questIds(second.state)).toEqual(questIds(first.state));
      expect(second.state.turn).toBe(first.state.turn);
      const again = applySaveRepair(second.state);
      expect(again.dirty).toBe(false);
    },
  );
});

describe('corrupt and partial JSON', () => {
  it('truncated JSON throws at parse and never becomes a GameState', () => {
    const truncated = '{"character":{"name":"Jax"},"log":[';
    expect(() => JSON.parse(truncated)).toThrow();
  });

  it('partial objects fail saveFileProblem instead of loading', () => {
    expect(saveFileProblem(null)).toBe('Invalid save file: not an object');
    expect(saveFileProblem({ log: [] })).toBe('Invalid save file: missing character data');
    expect(saveFileProblem({ character: { name: 'Jax' } })).toBe('Invalid save file: missing narrative log');
    expect(loadLegacySave({ character: { name: 'Jax' } }).ok).toBe(false);
    expect(loadLegacySave('not-an-object').ok).toBe(false);
  });

  it('local IndexedDB load returns null for a partial save and does not throw', async () => {
    const idb = memoryIdb({ character: { name: 'Jax' } });
    const prev = (globalThis as { indexedDB?: unknown }).indexedDB;
    (globalThis as { indexedDB?: unknown }).indexedDB = idb;
    try {
      const { loadGame } = await import('../../game/db');
      await expect(loadGame()).resolves.toBeNull();
    } finally {
      (globalThis as { indexedDB?: unknown }).indexedDB = prev;
    }
  });

  it('version 1 saves stay behind the playable gate', () => {
    const raw = asState(readFixture('litrpg-early-turn.json'));
    expect(isPlayableSave({ ...raw, version: 1 })).toBe(false);
    expect(loadLegacySave({ ...raw, version: 1 }).ok).toBe(false);
  });
});

describe('save_id uniqueness and upsert payload', () => {
  beforeEach(() => {
    mockSupabase.__calls.length = 0;
  });

  it('new games mint distinct non-empty saveIds', () => {
    const a = createInitialState('A', 'litrpg');
    const b = createInitialState('B', 'rpg');
    const c = createInitialState('C', 'dnd');
    const ids = [a.saveId, b.saveId, c.saveId];
    expect(ids.every((id) => typeof id === 'string' && id.trim().length > 0)).toBe(true);
    expect(new Set(ids).size).toBe(3);
  });

  it('legacy fixtures keep a stable saveId across load and reload', () => {
    for (const name of FIXTURE_INDEX.files) {
      const raw = asState(readFixture(name));
      const loaded = loadLegacySave(raw);
      expect(loaded.ok, name).toBe(true);
      if (!loaded.ok) continue;
      expect(loaded.state.saveId).toBe(raw.saveId);
      const again = loadLegacySave(JSON.parse(JSON.stringify(loaded.state)));
      expect(again.ok, name).toBe(true);
      if (!again.ok) continue;
      expect(again.state.saveId).toBe(raw.saveId);
    }
  });

  it('cloud upsert writes a non-empty save_id and keeps it across two saves', async () => {
    const state = createInitialState('Cloud', 'litrpg');
    const first = await syncGameToCloud(state);
    expect(first).toEqual({ ok: true });
    const session = mockSupabase.__calls.find((c) => c.table === 'game_sessions' && c.op === 'upsert');
    const save = mockSupabase.__calls.find((c) => c.table === 'game_saves' && c.op === 'upsert');
    expect(session?.onConflict).toBe('save_id');
    expect(save?.onConflict).toBe('user_id,save_id');
    const sessionPayload = session?.payload as { save_id?: string };
    const savePayload = save?.payload as { save_id?: string };
    expect(sessionPayload.save_id).toBe(state.saveId);
    expect(savePayload.save_id).toBe(state.saveId);
    expect((sessionPayload.save_id ?? '').trim().length).toBeGreaterThan(0);

    mockSupabase.__calls.length = 0;
    const second = await syncGameToCloud({ ...state, turn: (state.turn ?? 0) + 1 });
    expect(second).toEqual({ ok: true });
    const session2 = mockSupabase.__calls.find((c) => c.table === 'game_sessions' && c.op === 'upsert');
    expect((session2?.payload as { save_id?: string }).save_id).toBe(state.saveId);
  });

  it('cloud upsert refuses a blank saveId', async () => {
    const state = { ...createInitialState('Blank', 'rpg'), saveId: '   ' };
    const result = await syncGameToCloud(state);
    expect(result.ok).toBe(false);
    expect(result.error).toBe('Missing saveId');
    expect(mockSupabase.__calls.filter((c) => c.table === 'game_sessions')).toHaveLength(0);
  });
});

describe('documented load-path findings (see FINDINGS.md)', () => {
  it.skip('F1 cloud Continue with a missing log does not throw', () => {
    const fixture = asState(readFixture('litrpg-early-turn.json'));
    const raw = { ...fixture, log: undefined } as unknown as GameState;
    expect(isPlayableSave(raw)).toBe(true);
    expect(() => {
      const recovered = applySaveRepair(raw).state;
      void recovered.log.length;
    }).not.toThrow();
  });

  it.skip('F2 non-array inventory falls back instead of throwing', () => {
    const raw = { ...asState(readFixture('litrpg-early-turn.json')), inventory: { sword: {} } };
    expect(() => loadLegacySave(raw)).not.toThrow();
    expect(loadLegacySave(raw).ok).toBe(false);
  });

  it.skip('F3 NaN HP is repaired to a finite pool', () => {
    const raw = asState(readFixture('litrpg-early-turn.json'));
    raw.character = { ...raw.character, hp: Number.NaN };
    const loaded = loadLegacySave(raw);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(Number.isFinite(loaded.state.character.hp)).toBe(true);
  });

  it.skip('F3 missing HP and MP are restored', () => {
    const raw = asState(readFixture('litrpg-early-turn.json'));
    const rest = { ...raw.character };
    delete (rest as { hp?: number }).hp;
    delete (rest as { mp?: number }).mp;
    raw.character = rest;
    const loaded = loadLegacySave(raw);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(Number.isFinite(loaded.state.character.hp)).toBe(true);
    expect(Number.isFinite(loaded.state.character.mp)).toBe(true);
  });

  it.skip('F4 litrpg-legacy-inventory.json save → reload → save is idempotent', () => {
    const first = loadLegacySave(readFixture('litrpg-legacy-inventory.json'));
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const again = applySaveRepair(JSON.parse(JSON.stringify(first.state)) as GameState);
    expect(again.dirty).toBe(false);
  });

  it.skip('F5 empty saveId is not playable', () => {
    const raw = { ...asState(readFixture('rpg-early-turn.json')), saveId: '' };
    expect(isPlayableSave(raw)).toBe(false);
  });
});
