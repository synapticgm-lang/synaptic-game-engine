/**
 * Mobile tab-eviction resilience. Reads the same IndexedDB slot the game already
 * uses (`tactical-litrpg` / `game` / `current`) without importing gameplay modules.
 * A separate recovery database avoids bumping the live save schema version.
 */

export const GAME_DB_NAME = 'tactical-litrpg';
export const GAME_STORE_NAME = 'game';
export const GAME_SAVE_KEY = 'current';
export const RECOVERY_DB_NAME = 'sgm-pwa-recovery';
export const RECOVERY_STORE_NAME = 'snapshots';
export const RECOVERY_SAVE_KEY = 'latest';
export const MIN_SAVE_VERSION = 2;

export const OFFLINE_BANNER_COPY = 'You are offline. Live turns need a connection; your last save stays on this device.';
export const ONLINE_BANNER_COPY = 'You are back online.';

export type SaveIntegrity =
  | { ok: true; saveId: string; turn: number; fingerprint: string }
  | { ok: false; reason: string };

export type RecoverySnapshot = {
  capturedAt: number;
  fingerprint: string;
  save: unknown;
};

export type RecoveryStore = {
  readCurrentSave(): Promise<unknown>;
  writeCurrentSave(save: unknown): Promise<void>;
  readSnapshot(): Promise<RecoverySnapshot | null>;
  writeSnapshot(snapshot: RecoverySnapshot): Promise<void>;
};

export type OnlineStatus = {
  online: boolean;
  message: string | null;
};

type OnlineListener = (status: OnlineStatus) => void;

let onlineBound = false;
let resumeBound = false;
const onlineListeners = new Set<OnlineListener>();

export function checkSaveIntegrity(raw: unknown): SaveIntegrity {
  if (!raw || typeof raw !== 'object') return { ok: false, reason: 'not-an-object' };
  const save = raw as Record<string, unknown>;
  if (typeof save.saveId !== 'string' || !save.saveId.trim()) {
    return { ok: false, reason: 'missing-save-id' };
  }
  if (typeof save.turn !== 'number' || !Number.isFinite(save.turn) || save.turn < 0) {
    return { ok: false, reason: 'missing-turn' };
  }
  if (!Array.isArray(save.log)) return { ok: false, reason: 'missing-log' };
  if (!save.character || typeof save.character !== 'object') {
    return { ok: false, reason: 'missing-character' };
  }
  if (typeof save.version === 'number' && save.version < MIN_SAVE_VERSION) {
    return { ok: false, reason: 'save-too-old' };
  }
  return {
    ok: true,
    saveId: save.saveId.trim(),
    turn: save.turn,
    fingerprint: fingerprintSave(save),
  };
}

export function fingerprintSave(save: Record<string, unknown>): string {
  const saveId = typeof save.saveId === 'string' ? save.saveId : '';
  const turn = typeof save.turn === 'number' ? save.turn : -1;
  const lastUpdated = typeof save.lastUpdated === 'number' ? save.lastUpdated : 0;
  const logLen = Array.isArray(save.log) ? save.log.length : 0;
  return `${saveId}|${turn}|${lastUpdated}|${logLen}`;
}

function openNamedDb(name: string, store: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('indexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(store)) db.createObjectStore(store);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbGet(db: IDBDatabase, store: string, key: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const req = tx.objectStore(store).get(key);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error);
  });
}

function idbPut(db: IDBDatabase, store: string, key: string, value: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function createBrowserRecoveryStore(): RecoveryStore {
  return {
    async readCurrentSave() {
      const db = await openNamedDb(GAME_DB_NAME, GAME_STORE_NAME);
      return idbGet(db, GAME_STORE_NAME, GAME_SAVE_KEY);
    },
    async writeCurrentSave(save: unknown) {
      const db = await openNamedDb(GAME_DB_NAME, GAME_STORE_NAME);
      await idbPut(db, GAME_STORE_NAME, GAME_SAVE_KEY, save);
    },
    async readSnapshot() {
      const db = await openNamedDb(RECOVERY_DB_NAME, RECOVERY_STORE_NAME);
      const raw = await idbGet(db, RECOVERY_STORE_NAME, RECOVERY_SAVE_KEY);
      if (!raw || typeof raw !== 'object') return null;
      return raw as RecoverySnapshot;
    },
    async writeSnapshot(snapshot: RecoverySnapshot) {
      const db = await openNamedDb(RECOVERY_DB_NAME, RECOVERY_STORE_NAME);
      await idbPut(db, RECOVERY_STORE_NAME, RECOVERY_SAVE_KEY, snapshot);
    },
  };
}

export async function writeRecoverySnapshot(
  store: RecoveryStore,
  now = Date.now(),
): Promise<RecoverySnapshot | null> {
  const current = await store.readCurrentSave();
  const integrity = checkSaveIntegrity(current);
  if (!integrity.ok) return null;
  const snapshot: RecoverySnapshot = {
    capturedAt: now,
    fingerprint: integrity.fingerprint,
    save: current,
  };
  await store.writeSnapshot(snapshot);
  return snapshot;
}

export async function recoverSaveIfNeeded(store: RecoveryStore): Promise<{
  restored: boolean;
  reason: string;
}> {
  const current = await store.readCurrentSave();
  const currentIntegrity = checkSaveIntegrity(current);
  if (currentIntegrity.ok) {
    await writeRecoverySnapshot(store);
    return { restored: false, reason: 'current-ok' };
  }

  const snapshot = await store.readSnapshot();
  if (!snapshot) return { restored: false, reason: currentIntegrity.reason };
  const snapIntegrity = checkSaveIntegrity(snapshot.save);
  if (!snapIntegrity.ok) return { restored: false, reason: 'snapshot-invalid' };

  await store.writeCurrentSave(snapshot.save);
  return { restored: true, reason: 'restored-from-snapshot' };
}

export function readOnlineStatus(online = typeof navigator === 'undefined' ? true : navigator.onLine): OnlineStatus {
  return {
    online,
    message: online ? null : OFFLINE_BANNER_COPY,
  };
}

export function subscribeOnlineStatus(listener: OnlineListener): () => void {
  onlineListeners.add(listener);
  return () => {
    onlineListeners.delete(listener);
  };
}

function emitOnline(online: boolean): void {
  const status: OnlineStatus = {
    online,
    message: online ? ONLINE_BANNER_COPY : OFFLINE_BANNER_COPY,
  };
  for (const listener of onlineListeners) listener(status);
}

export function bindOnlineStatus(): void {
  if (onlineBound || typeof window === 'undefined') return;
  onlineBound = true;
  window.addEventListener('online', () => emitOnline(true));
  window.addEventListener('offline', () => emitOnline(false));
}

export function gentleHaptic(pattern: number | number[] = 12): boolean {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return false;
    return navigator.vibrate(pattern);
  } catch {
    return false;
  }
}

export function bindMobileResume(store: RecoveryStore = createBrowserRecoveryStore()): void {
  if (resumeBound || typeof window === 'undefined' || typeof document === 'undefined') return;
  resumeBound = true;

  const snapshot = () => {
    void writeRecoverySnapshot(store);
  };

  window.addEventListener('pagehide', snapshot);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') snapshot();
    if (document.visibilityState === 'visible') {
      void recoverSaveIfNeeded(store);
    }
  });
}

export async function bootMobileResilience(
  store: RecoveryStore = createBrowserRecoveryStore(),
): Promise<{ restored: boolean; reason: string }> {
  bindOnlineStatus();
  bindMobileResume(store);
  try {
    return await recoverSaveIfNeeded(store);
  } catch {
    return { restored: false, reason: 'storage-unavailable' };
  }
}

export function resetMobileResilienceForTests(): void {
  onlineBound = false;
  resumeBound = false;
  onlineListeners.clear();
}
