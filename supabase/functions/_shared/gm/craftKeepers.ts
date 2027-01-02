/** Edge type stub — craft keepers stay on the client. */

import type { EngineMode } from './types.ts';

export type CraftKeeper = {
  mode: EngineMode;
  story: string;
  playerAction?: string;
  turn: number;
};
