/** Edge type stub (client: src/game/arcDirector.ts). */

import type { GameState } from './types.ts';

export interface ArcDirectorState {
  committedBeatIds?: string[];
  activeBeatId?: string | null;
  lastMandate?: string;
  encounterClearedReceipts?: Array<{
    encounterId: string;
    outcome: string;
    turn: number;
    resolutionReason: string;
    engagedTurnCount: number;
    failedFleeCount: number;
    failedParleyCount: number;
    name: string;
  }>;
  encounterCooldownUntil?: Record<string, number>;
  clearedFoeNames?: string[];
  npcRelationships?: Array<{
    npcName: string;
    trust: number;
    respect?: number;
    fear?: number;
    affinity?: number;
    familiarity?: number;
    milestones?: Array<{ type: string; turn: number; summary: string }>;
    witnessedDeeds?: string[];
    lastTurn?: number;
  }>;
  socialCrises?: Array<{
    id: string;
    name: string;
    spawnedTurn: number;
    stakes?: unknown;
    resolution?: unknown;
    propositionFingerprints?: string[];
  }>;
  leverageAssets?: Array<{ id?: string; npcName?: string; kind?: string }>;
}

export interface ArcDirectorResult {
  state: GameState;
  mandate: string;
  beatId?: string;
  xpAwards: Array<{ amount: number; reason: string }>;
  systemReceipts: string[];
  beatCommitted: boolean;
  fightFacts?: string;
}
