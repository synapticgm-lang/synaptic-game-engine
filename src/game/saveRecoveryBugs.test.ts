/**
 * Regression suite for the five save/load/recovery faults found by the
 * save-migration stress suite: missing cloud log, non-array inventory,
 * corrupt HP/MP, leftover-pocket dirty reloads, and empty saveId.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState, fitKitToHousing, isPlayableSave } from './defaults';
import { applySaveRepair } from './saveMigration';
import { clampSystemHousing } from './systemHousing';
import { tabletopMaxHp } from './tabletop/characterBuild';
import type { Character, GameState, Item, TabletopSheet } from './types';

const { mockSupabase, cloudRow } = vi.hoisted(() => {
  const cloudRow: { game_state: unknown; visual_mode: null; art_style_preset: null; updated_at: string; turn: number; save_id: string } = {
    game_state: null,
    visual_mode: null,
    art_style_preset: null,
    updated_at: '2026-12-23T00:00:00.000Z',
    turn: 1,
    save_id: 'cloud-save',
  };
  const mockSupabase = {
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: 'user-1' } }, error: null })) },
    from: vi.fn(() => ({
      select() {
        return {
          eq: () => ({
            order: () => ({
              limit: () => ({
                maybeSingle: async () => ({ data: cloudRow, error: null }),
              }),
            }),
          }),
        };
      },
    })),
  };
  return { mockSupabase, cloudRow };
});

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: mockSupabase,
}));

import { fetchLatestCloudSave } from './cloudSync';
import { loadGame } from './db';

type IdbStore = { current: unknown };

function installFakeIndexedDb(store: IdbStore) {
  const db = {
    objectStoreNames: { contains: (name: string) => name === 'game' },
    transaction() {
      return {
        objectStore() {
          return {
            get() {
              const req: { result?: unknown; onsuccess?: () => void; onerror?: () => void } = {};
              queueMicrotask(() => {
                req.result = store.current;
                req.onsuccess?.();
              });
              return req;
            },
            put(value: unknown) {
              store.current = value;
              return {};
            },
          };
        },
        set oncomplete(handler: (() => void) | undefined) {
          if (handler) queueMicrotask(handler);
        },
        set onerror(_handler: (() => void) | undefined) {
          /* unused */
        },
      };
    },
  };
  (globalThis as { indexedDB?: unknown }).indexedDB = {
    open() {
      const req: { result?: unknown; onsuccess?: () => void; onerror?: () => void; onupgradeneeded?: () => void } = {};
      queueMicrotask(() => {
        req.result = db;
        req.onsuccess?.();
      });
      return req;
    },
  };
}

function playable(over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Save recovery', 'litrpg', undefined, 'save-recovery');
  return { ...base, character: { ...base.character, name: 'Jax' }, ...over };
}

function leftoverPocketLegacy(): GameState {
  const base = createInitialState('Pocket legacy', 'litrpg', undefined, 'pocket-legacy');
  const satchelId = 'legacy-satchel';
  const inventory: Item[] = [
    {
      id: 'legacy-sword',
      name: 'Worn Iron Shortsword',
      rarity: 'Common',
      quantity: 1,
      equipped: true,
      slot: 'Main Hand',
      containerId: satchelId,
      itemType: 'weapon',
    },
    {
      id: 'legacy-bag',
      name: 'Satchel',
      rarity: 'Common',
      quantity: 1,
      containerId: satchelId,
    },
    {
      id: 'legacy-potion',
      name: 'Minor Healing Draught',
      rarity: 'Common',
      quantity: 2,
      containerId: satchelId,
    },
  ];
  return {
    ...base,
    character: { ...base.character, name: 'Jax' },
    systemHousing: clampSystemHousing({
      housing: 'leftover_pocket',
      parts: {
        health: false,
        power_pool: false,
        level: false,
        experience: false,
        active_effects: false,
        skills: false,
        quest_list: false,
        pocket: true,
        shop: false,
        map: false,
        light: false,
        radio: false,
        weapon_copy: false,
        party_view: false,
        base_building: false,
      },
    }),
    inventory,
    containers: [
      {
        id: satchelId,
        name: 'Worn Satchel',
        capacity: 20,
        used: 3,
        modifier: 'none',
        itemIds: inventory.map((i) => i.id),
        storageType: 'General',
        kind: 'physical',
        equipped: true,
        slot: 'Container',
      },
    ],
  };
}

function fighterSheet(): TabletopSheet {
  return {
    speciesId: 'human',
    classId: 'fighter',
    backgroundId: 'soldier',
    method: 'standard-array',
    kitId: 'A',
    baseScores: { STR: 15, DEX: 14, CON: 14, INT: 10, WIS: 12, CHA: 8 },
    bonus: { STR: 2, CON: 1 },
    skillProfs: [],
    expertise: [],
    languages: [],
    originFeats: [],
    source: 'build',
  };
}

describe('save recovery root bugs', () => {
  const store: IdbStore = { current: null };
  const prevIdb = (globalThis as { indexedDB?: unknown }).indexedDB;

  beforeEach(() => {
    store.current = null;
    installFakeIndexedDb(store);
    cloudRow.game_state = null;
  });

  afterEach(() => {
    (globalThis as { indexedDB?: unknown }).indexedDB = prevIdb;
  });

  describe('F1 cloud save missing log', () => {
    it('normalizes a missing log on cloud restore so Continue can read log.length', async () => {
      const raw = playable({ turn: 3, saveId: 'cloud-missing-log' });
      const { log: _omit, ...withoutLog } = raw;
      cloudRow.game_state = withoutLog;
      cloudRow.save_id = raw.saveId;
      cloudRow.turn = 3;

      const cloud = await fetchLatestCloudSave();
      expect(cloud).not.toBeNull();
      const repaired = applySaveRepair(cloud!.state);
      expect(Array.isArray(repaired.state.log)).toBe(true);
      expect(() => repaired.state.log.length).not.toThrow();
    });

    it('normalizes a non-array log instead of throwing on Continue', async () => {
      const raw = playable({ saveId: 'cloud-bad-log' });
      cloudRow.game_state = { ...raw, log: { broken: true } };
      cloudRow.save_id = raw.saveId;

      const cloud = await fetchLatestCloudSave();
      expect(cloud).not.toBeNull();
      const repaired = applySaveRepair(cloud!.state);
      expect(Array.isArray(repaired.state.log)).toBe(true);
      expect(repaired.state.log.length).toBeGreaterThanOrEqual(0);
    });
  });

  describe('F2 non-array inventory on local load', () => {
    it('repairs object inventory to an array instead of throwing', async () => {
      const raw = playable({ saveId: 'local-bad-inventory' });
      store.current = { ...raw, inventory: { sword: raw.inventory[0] } };

      await expect(loadGame()).resolves.toEqual(expect.objectContaining({ saveId: raw.saveId }));
      const loaded = await loadGame();
      expect(loaded).not.toBeNull();
      expect(Array.isArray(loaded!.inventory)).toBe(true);
    });

    it('repairs null inventory to an array', async () => {
      const raw = playable({ saveId: 'local-null-inventory' });
      store.current = { ...raw, inventory: null };

      const loaded = await loadGame();
      expect(loaded).not.toBeNull();
      expect(Array.isArray(loaded!.inventory)).toBe(true);
    });
  });

  describe('F3 NaN / missing HP and MP', () => {
    it('repairs NaN HP to a finite bounded integer', () => {
      const raw = playable();
      const repaired = applySaveRepair({
        ...raw,
        character: { ...raw.character, hp: Number.NaN },
      });
      expect(Number.isInteger(repaired.state.character.hp)).toBe(true);
      expect(repaired.state.character.hp).toBeGreaterThanOrEqual(0);
      expect(repaired.state.character.hp).toBeLessThanOrEqual(repaired.state.character.maxHp);
    });

    it('repairs Infinity, null, and missing HP/MP and max pools', () => {
      const raw = playable();
      const broken = {
        ...raw.character,
        hp: Number.POSITIVE_INFINITY,
        mp: null,
        maxHp: undefined,
        maxMp: Number.NaN,
      } as unknown as Character;
      const repaired = applySaveRepair({ ...raw, character: broken });
      const c = repaired.state.character;
      for (const key of ['hp', 'maxHp', 'mp', 'maxMp'] as const) {
        expect(Number.isInteger(c[key]), key).toBe(true);
        expect(Number.isFinite(c[key]), key).toBe(true);
      }
      expect(c.maxHp).toBeGreaterThanOrEqual(1);
      expect(c.hp).toBeGreaterThanOrEqual(0);
      expect(c.hp).toBeLessThanOrEqual(c.maxHp);
      expect(c.maxMp).toBeGreaterThanOrEqual(0);
      expect(c.mp).toBeGreaterThanOrEqual(0);
      expect(c.mp).toBeLessThanOrEqual(c.maxMp);
    });

    it('derives missing tabletop maxHp from the SRD sheet rules', () => {
      const raw = createInitialState('Tabletop vitals', 'dnd', undefined, 'tabletop-vitals');
      const sheet = fighterSheet();
      const scores = { STR: 17, DEX: 14, CON: 15, INT: 10, WIS: 12, CHA: 8 };
      const expectedMax = tabletopMaxHp(sheet, scores.CON, 1);
      const repaired = applySaveRepair({
        ...raw,
        character: {
          ...raw.character,
          attributes: scores,
          srd: sheet,
          hp: undefined,
          maxHp: undefined,
        } as unknown as Character,
      });
      expect(repaired.state.character.maxHp).toBe(expectedMax);
      expect(repaired.state.character.hp).toBe(expectedMax);
    });

    it('keeps a valid 0 HP pool and a valid 0 MP pool', () => {
      const raw = playable();
      const repaired = applySaveRepair({
        ...raw,
        character: { ...raw.character, hp: 0, mp: 0, maxMp: 0 },
      });
      expect(repaired.state.character.hp).toBe(0);
      expect(repaired.state.character.mp).toBe(0);
      expect(repaired.state.character.maxMp).toBe(0);
    });
  });

  describe('F4 leftover-pocket kit fit is idempotent', () => {
    it('fits a legacy LitRPG pocket once and stays clean on reload', () => {
      const legacy = leftoverPocketLegacy();
      const first = applySaveRepair(legacy);
      expect(first.state.inventory.some((i) => /^(?:bag|backpack|satchel|rucksack|knapsack|pack)$/i.test(i.name.trim()))).toBe(false);
      expect(first.state.inventory.filter((i) => !i.equipped).every((i) => i.storedInPocket === true && i.containerId == null)).toBe(true);

      const fitted = fitKitToHousing(first.state);
      expect(fitted).toBe(first.state);

      const second = applySaveRepair(first.state);
      expect(second.dirty).toBe(false);
      expect(second.notes.some((n) => /leftover pocket/i.test(n))).toBe(false);
    });
  });

  describe('F5 empty saveId is not playable', () => {
    it('rejects empty and whitespace saveId', () => {
      const raw = playable();
      expect(isPlayableSave({ ...raw, saveId: '' })).toBe(false);
      expect(isPlayableSave({ ...raw, saveId: '   ' })).toBe(false);
      expect(isPlayableSave({ ...raw, saveId: '\t\n' })).toBe(false);
    });

    it('still accepts a real saveId', () => {
      const raw = playable();
      expect(isPlayableSave(raw)).toBe(true);
    });

    it('does not load a local save whose saveId is blank', async () => {
      store.current = playable({ saveId: '  ' });
      await expect(loadGame()).resolves.toBeNull();
    });
  });
});
