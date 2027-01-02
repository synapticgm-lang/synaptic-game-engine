/** Edge type stub (client: src/game/runManifest.ts). */

import type { EngineMode } from './types.ts';

export interface RunManifest {
  buildStamp: string;
  seed: string;
  saveId: string;
  engineMode: EngineMode;
  bibleId?: string | null;
  createdAt: number;
  eventSeq: number;
}
