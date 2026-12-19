/**
 * Queue h job h2 — auto-download of synaptic-debug-latest.json is opt-in only.
 * Live path: debugLogger.record ERROR/CRITICAL, the same owner the Debug modal reads.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { debugLogger } from './debugLogger';

const AUTO_DOWNLOAD_KEY = 'tactical-litrpg-auto-download-debug';
const TEST_LAB_KEY = 'synapticgm-test-lab';
const modalSrc = readFileSync(resolve(__dirname, '../components/DebugModal.tsx'), 'utf8');

function installMemoryStorage(): void {
  const store = new Map<string, string>();
  const memory = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: memory, configurable: true });
}

function enableTestLab(): void {
  localStorage.setItem(TEST_LAB_KEY, JSON.stringify({ enabled: true }));
}

function installDownloadCapture(): string[] {
  const downloads: string[] = [];
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      createElement: (tag: string) => {
        if (tag !== 'a') return {};
        const anchor = {
          href: '',
          download: '',
          click() {
            downloads.push(anchor.download);
          },
        };
        return anchor;
      },
    },
  });
  Object.defineProperty(globalThis, 'URL', {
    configurable: true,
    writable: true,
    value: {
      createObjectURL: () => 'blob:h2-debug',
      revokeObjectURL: () => {},
    },
  });
  vi.stubGlobal(
    'Blob',
    class {
      constructor() {}
    }
  );
  return downloads;
}

describe('h2 debug auto-download is explicit opt-in', () => {
  let downloads: string[] = [];
  let now = Date.now();

  beforeEach(() => {
    installMemoryStorage();
    downloads = installDownloadCapture();
    now += 31_000;
    vi.spyOn(Date, 'now').mockImplementation(() => {
      now += 31_000;
      return now;
    });
    debugLogger.clearSessionLogs();
    downloads.length = 0;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('does not auto-download on ERROR when Test Lab is on and the player never opted in', () => {
    enableTestLab();
    expect(localStorage.getItem(AUTO_DOWNLOAD_KEY)).toBeNull();
    expect(debugLogger.isAutoDownloadOnError()).toBe(false);
    expect(debugLogger.getSessionStats().autoDownloadOnError).toBe(false);

    debugLogger.record('ERROR', 'h2 live ERROR with Test Lab on');

    expect(downloads).toEqual([]);
    expect(debugLogger.getLogs().some((e) => e.type === 'ERROR')).toBe(true);
  });

  it('does not auto-download on CRITICAL when Test Lab is on and the player never opted in', () => {
    enableTestLab();
    debugLogger.record('CRITICAL', 'h2 live CRITICAL with Test Lab on');
    expect(downloads).toEqual([]);
    expect(debugLogger.isAutoDownloadOnError()).toBe(false);
  });

  it('auto-downloads after the Debug toggle stores 1, even without Test Lab', () => {
    debugLogger.setAutoDownloadOnError(true);
    expect(localStorage.getItem(AUTO_DOWNLOAD_KEY)).toBe('1');
    expect(debugLogger.isAutoDownloadOnError()).toBe(true);

    debugLogger.record('ERROR', 'h2 opted-in ERROR');

    expect(downloads).toContain('synaptic-debug-latest.json');
  });

  it('stays off when the Debug toggle stores 0, even with Test Lab on', () => {
    enableTestLab();
    debugLogger.setAutoDownloadOnError(false);
    expect(localStorage.getItem(AUTO_DOWNLOAD_KEY)).toBe('0');
    expect(debugLogger.isAutoDownloadOnError()).toBe(false);

    debugLogger.record('ERROR', 'h2 explicit opt-out ERROR');

    expect(downloads).toEqual([]);
  });

  it('manual downloadUnifiedLog still writes synaptic-debug-latest.json when auto-download is off', () => {
    enableTestLab();
    expect(debugLogger.isAutoDownloadOnError()).toBe(false);

    debugLogger.downloadUnifiedLog(null, null, 'error');

    expect(downloads).toContain('synaptic-debug-latest.json');
    expect(downloads.some((name) => name.startsWith('synaptic-debug-session-'))).toBe(true);
  });

  it('Debug modal toggle and bug button use the same debugLogger owner, not Test Lab', () => {
    expect(modalSrc).toMatch(/stats\.autoDownloadOnError/);
    expect(modalSrc).toMatch(/debugLogger\.setAutoDownloadOnError/);
    expect(modalSrc).toMatch(/debugLogger\.downloadUnifiedLog/);
    expect(modalSrc).not.toMatch(/synapticgm-test-lab/);
    expect(modalSrc).toMatch(/Auto-DL ERROR \{stats\.autoDownloadOnError \? 'ON' : 'OFF'\}/);
  });
});
