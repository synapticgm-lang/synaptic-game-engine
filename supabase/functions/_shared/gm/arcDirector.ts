/** Edge type stub — ArcDirector runtime stays on the client. Types keep GameState resolvable. */

import type { EncounterClearedReceipt } from './encounterTerminalFsm.ts';
import type { LeverageAsset } from './socialCrisisTypes.ts';

interface DelayedConsequence {
  id: string;
  sourceCrisisId: string;
  sourceForkId: string;
  committedAtTurn: number;
  dueAtTurn: number;
  status: 'pending' | 'delivered' | 'cancelled';
  type: 'reveal' | 'betrayal' | 'reward' | 'penalty' | 'crisis_unlock' | 'relationship_shift' | 'world_state' | 'ending_unlock';
  payload: {
    narrativeBeat: string;
    journalHint: string;
    awaitsNpc?: string;
  };
}

export interface ArcDirectorState {
  committedBeatIds?: string[];
  activeBeatId?: string | null;
  lastMandate?: string;
  lastTurnJob?: string;
  turnsSinceCombatReceipt?: number;
  encounterClearedReceipts?: EncounterClearedReceipt[];
  lastEncounterClearedTurn?: number;
  encounterCooldownUntil?: Record<string, number>;
  clearedFoeNames?: string[];
  pyoaDelayedConsequences?: DelayedConsequence[];
  socialCrises?: Array<{
    id: string;
    name: string;
    spawnedTurn: number;
    propositionFingerprints?: string[];
  }>;
  leverageAssets?: LeverageAsset[];
  npcRelationships?: Array<{
    npcName: string;
    trust: number;
    respect?: number;
    fear?: number;
    affinity?: number;
    familiarity?: number;
    milestones?: Array<{
      type: string;
      turn: number;
      summary: string;
    }>;
    witnessedDeeds?: string[];
    lastTurn?: number;
  }>;
}
