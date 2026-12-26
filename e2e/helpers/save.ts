import type { Page } from '@playwright/test';

export interface LiveItem {
  id: string;
  name: string;
  quantity: number;
  equipped?: boolean;
}

export interface LiveMapNode {
  id: string;
  name: string;
}

export interface LiveDungeon {
  blueprintId?: string;
  dungeonName?: string;
  currentNodeId?: string;
  visitedNodeIds?: string[];
  nodes?: LiveMapNode[];
}

export interface LiveSettlement {
  id: string;
  name: string;
  aliases?: string[];
}

export interface LiveSave {
  engineMode?: string;
  gold?: number;
  currentLocation?: string;
  inventory?: LiveItem[];
  character?: {
    name?: string;
    hp?: number;
    maxHp?: number;
    mp?: number;
    maxMp?: number;
    sp?: number;
    maxSp?: number;
    level?: number;
    attributes?: Record<string, number>;
    statAllocations?: Array<{ level: number; bonus: Record<string, number> }>;
  };
  activeDungeon?: LiveDungeon | null;
  worldAtlas?: {
    outlineName?: string;
    currentRegionId?: string;
    regions?: Array<{ id: string; name: string; revealed?: boolean }>;
    settlements?: LiveSettlement[];
  } | null;
  turn?: number;
  offeredPad?: {
    turn: number;
    choices: string[];
    chips?: Array<{ label: string; actionId: string; kind: string }>;
  } | null;
  places?: Array<{ name: string; lastVisitedTurn?: number | null; arcStatus?: string }>;
  locationSheet?: { name?: string; mapScale?: string } | null;
}

/** Read the live IndexedDB save the HUD, maps, and inventory all render from. */
export async function readLiveSave(page: Page): Promise<LiveSave> {
  const save = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('tactical-litrpg', 1);
      req.onupgradeneeded = () => {
        const next = req.result;
        if (!next.objectStoreNames.contains('game')) next.createObjectStore('game');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction('game', 'readonly');
      const req = tx.objectStore('game').get('current');
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
  });
  if (!save || typeof save !== 'object') {
    throw new Error('Live save missing from IndexedDB');
  }
  return save as LiveSave;
}

export async function waitForSaveIdle(page: Page): Promise<void> {
  const saving = page.getByTestId('auto-save-indicator');
  try {
    await saving.waitFor({ state: 'hidden', timeout: 8_000 });
  } catch {
    /* Indicator may already be gone, or a save may still be finishing. */
  }
}

export async function writeLiveSave(page: Page, save: LiveSave): Promise<void> {
  await page.evaluate(async (next) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('tactical-litrpg', 1);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('game', 'readwrite');
      tx.objectStore('game').put(next, 'current');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }, save);
}

export function visitedPlaceNames(save: LiveSave): string[] {
  return (save.places ?? [])
    .filter((p) => p.lastVisitedTurn != null || p.arcStatus === 'visited' || p.arcStatus === 'cleared')
    .map((p) => p.name);
}

export function currentMapNode(save: LiveSave): LiveMapNode | null {
  const dungeon = save.activeDungeon;
  if (!dungeon?.nodes?.length || !dungeon.currentNodeId) return null;
  return dungeon.nodes.find((n) => n.id === dungeon.currentNodeId) ?? null;
}

export function visitedMapNodes(save: LiveSave): LiveMapNode[] {
  const dungeon = save.activeDungeon;
  if (!dungeon?.nodes?.length) return [];
  const visited = new Set(dungeon.visitedNodeIds ?? []);
  return dungeon.nodes.filter((n) => visited.has(n.id));
}

/** Tiny interior floor plan used when a Quick Start opening stays outdoors. */
export function interiorFixture(place = 'the inn hall'): LiveDungeon {
  return {
    blueprintId: 'interior-plan',
    dungeonName: place,
    currentNodeId: 'hall',
    visitedNodeIds: ['hall'],
    nodes: [
      { id: 'hall', name: 'Hall' },
      { id: 'kitchen', name: 'Kitchen' },
    ],
  };
}

/** Street map used when a Quick Start opening stays indoors. */
export function localAreaFixture(place = 'Aldenleigh Park'): LiveDungeon {
  return {
    blueprintId: 'local-area',
    dungeonName: place,
    currentNodeId: 'local_0',
    visitedNodeIds: ['local_0', 'local_1'],
    nodes: [
      { id: 'local_0', name: place },
      { id: 'local_1', name: 'Crockett Street' },
    ],
  };
}

export async function seedLocalAreaSave(page: Page, place = 'Aldenleigh Park'): Promise<LiveSave> {
  await waitForSaveIdle(page);
  const save = await readLiveSave(page);
  const next: LiveSave = {
    ...save,
    currentLocation: place,
    locationSheet: { ...(save.locationSheet ?? {}), name: place, mapScale: 'local' },
    activeDungeon: {
      ...localAreaFixture(place),
      currentZLevel: 0,
      tier: 3,
      clearedNodeIds: [],
      nodes: [
        {
          id: 'local_0',
          name: place,
          description: `You are here: ${place}.`,
          connections: ['local_1'],
          coordinates: { x: 1, y: 1 },
          zLevel: 0,
          tags: ['here', 'entry'],
        },
        {
          id: 'local_1',
          name: 'Crockett Street',
          description: `Crockett Street, near ${place}.`,
          connections: ['local_0'],
          coordinates: { x: 2, y: 1 },
          zLevel: 0,
          tags: ['local'],
        },
      ],
    } as LiveDungeon,
  };
  await writeLiveSave(page, next);
  await waitForSaveIdle(page);
  const confirmed = await readLiveSave(page);
  if (confirmed.activeDungeon?.blueprintId !== 'local-area') {
    await writeLiveSave(page, next);
  }
  return next;
}

export async function seedInteriorSave(page: Page, place = 'the inn hall'): Promise<LiveSave> {
  await waitForSaveIdle(page);
  const save = await readLiveSave(page);
  const next: LiveSave = {
    ...save,
    currentLocation: place,
    locationSheet: { ...(save.locationSheet ?? {}), name: place, mapScale: 'interior' },
    activeDungeon: {
      ...interiorFixture(place),
      currentZLevel: 0,
      tier: 3,
      clearedNodeIds: [],
      nodes: [
        {
          id: 'hall',
          name: 'Hall',
          description: 'You are here: Hall.',
          connections: ['kitchen'],
          coordinates: { x: 1, y: 1 },
          zLevel: 0,
          tags: ['interior', 'here', 'entry'],
        },
        {
          id: 'kitchen',
          name: 'Kitchen',
          description: 'Kitchen',
          connections: ['hall'],
          coordinates: { x: 2, y: 1 },
          zLevel: 0,
          tags: ['interior'],
        },
      ],
    } as LiveDungeon,
  };
  await writeLiveSave(page, next);
  await waitForSaveIdle(page);
  const confirmed = await readLiveSave(page);
  if (confirmed.activeDungeon?.blueprintId !== 'interior-plan') {
    await writeLiveSave(page, next);
  }
  return next;
}

export async function grantLitRpgStatPoint(page: Page): Promise<LiveSave> {
  await waitForSaveIdle(page);
  const save = await readLiveSave(page);
  if (!save.character) throw new Error('Cannot grant a stat point without a character');
  const statChips = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'].map((key) => ({
    label: `+1 ${key}`,
    actionId: `stat:${key}`,
    kind: 'stat',
  }));
  statChips.push({ label: 'Let the System choose', actionId: 'stat:system', kind: 'stat' });
  const existing = save.offeredPad?.chips ?? [];
  const next: LiveSave = {
    ...save,
    character: {
      ...save.character,
      level: Math.max(2, save.character.level ?? 1),
    },
    offeredPad: save.offeredPad
      ? {
          ...save.offeredPad,
          chips: [
            ...existing.filter((chip) => !chip.actionId.startsWith('stat:')),
            ...statChips,
          ],
        }
      : save.offeredPad,
  };
  await writeLiveSave(page, next);
  await waitForSaveIdle(page);
  const confirmed = await readLiveSave(page);
  if ((confirmed.character?.level ?? 1) < 2) {
    await writeLiveSave(page, next);
  }
  return next;
}
