// @ts-nocheck
/** In-memory stand-in. SynapticGM does not persist Azgaar editor blobs. */
const memory = new Map<string, unknown>();

export const LocalDB = {
  isSupported: () => false,
  async get<T = unknown>(key: string): Promise<T | null> {
    return (memory.get(key) as T | undefined) ?? null;
  },
  async set(key: string, value: unknown): Promise<void> {
    memory.set(key, value);
  },
  async remove(key: string): Promise<void> {
    memory.delete(key);
  },
};
