import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  applyServerPackBalances,
  grantTurnPack,
  loadCapacityLedger,
  saveCapacityLedger,
  emptyCapacityLedger,
} from './capacityLedger';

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

describe('capacityLedger server sync', () => {
  beforeEach(() => {
    installMemoryStorage();
  });
  afterEach(() => {
    installMemoryStorage();
  });

  it('replaces local pack balances with the server row', () => {
    saveCapacityLedger({ ...emptyCapacityLedger('free'), textPackBalance: 99, illustratedPackBalance: 4 });
    const next = applyServerPackBalances({ text: 15, illustrated: 0, memorable: 10 });
    expect(next.textPackBalance).toBe(15);
    expect(next.illustratedPackBalance).toBe(0);
    expect(next.memorablePackBalance).toBe(10);
    expect(loadCapacityLedger().textPackBalance).toBe(15);
  });

  it('keeps local memorable packs when the server column is not present yet', () => {
    const granted = grantTurnPack('memorable_10');
    expect(granted.memorablePackBalance).toBe(10);
    const next = applyServerPackBalances({ text: 0, illustrated: 0 });
    expect(next.memorablePackBalance).toBe(10);
  });
});
