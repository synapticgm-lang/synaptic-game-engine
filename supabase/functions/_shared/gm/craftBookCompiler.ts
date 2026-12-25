/** Edge type stub (client: src/game/craftBookCompiler.ts). */

export type CraftSignal =
  | 'collage'
  | 'atmosphere'
  | 'name_deny'
  | 'pad_irrelevant'
  | 'hook_contradiction'
  | 'thumbs_down';

export interface CraftLedger {
  boosts?: Record<string, number>;
  lastSignals?: CraftSignal[];
  lastApplied?: string[];
}
