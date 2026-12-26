/** Edge type stub — run manifest helpers stay on the client. */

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
