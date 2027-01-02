import type { EngineMode, Rarity } from '../../src/game/types';

/** Live modes the lab exercises. PYOA is out of scope. */
export type LabMode = Extract<EngineMode, 'litrpg' | 'rpg' | 'dnd'>;

export const LAB_MODES: readonly LabMode[] = ['litrpg', 'rpg', 'dnd'];

export const MODE_LABEL: Record<LabMode, string> = {
  litrpg: 'LitRPG',
  rpg: 'Story RPG',
  dnd: 'Tabletop RPG (SRD 5.2)',
};

export const MODE_BIBLE: Record<LabMode, { bibleId: string; personality: string; tabletopCreation?: boolean }> = {
  litrpg: { bibleId: 'summoned-pact', personality: 'cold-system' },
  rpg: { bibleId: 'salt-road-heist', personality: 'cold-system' },
  dnd: { bibleId: 'cursed-keep', personality: 'chilled-gm', tabletopCreation: true },
};

export interface LabConfig {
  runs: number;
  turns: number;
  engineSims: number;
  seed: number;
  modes: LabMode[];
  outDir: string;
}

export interface TurnSnapshot {
  turn: number;
  picked: string;
  setup: boolean;
  padCount: number;
  padWant: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  xp: number;
  level: number;
  gold: number;
  playPhase: string;
  questsActive: number;
  questsCompleted: number;
  questsFailed: number;
  inventoryCount: number;
}

export interface RunResult {
  mode: LabMode;
  seed: number;
  turnsPlayed: number;
  died: boolean;
  ended: boolean;
  startGold: number;
  endGold: number;
  goldGained: number;
  goldSpent: number;
  startXp: number;
  endXp: number;
  startLevel: number;
  endLevel: number;
  levelUps: number;
  firstLevelUpTurn: number | null;
  questsAccepted: number;
  questsCompleted: number;
  questsFailed: number;
  questsStalled: number;
  padViolations: number;
  snapshots: TurnSnapshot[];
  rarityDrops: Partial<Record<Rarity, number>>;
  error?: string;
}

export interface CurvePoint {
  turn: number;
  meanHp: number;
  meanMp: number;
  meanXp: number;
  meanGold: number;
  survival: number;
}

export interface ModeSummary {
  mode: LabMode;
  runs: number;
  deaths: number;
  deathRate: number;
  meanEndHp: number;
  meanEndXp: number;
  meanEndGold: number;
  meanLevelUps: number;
  meanPadViolations: number;
  questAcceptRate: number;
  questCompleteRate: number;
  questStallRate: number;
  curves: CurvePoint[];
  rarity: Record<string, number>;
}

export interface CombatSimSummary {
  mode: LabMode;
  fights: number;
  wins: number;
  winRate: number;
  meanRounds: number;
  meanDamageTaken: number;
  meanGold: number;
  meanXp: number;
  rarity: Record<string, number>;
}

export interface EconomySimSummary {
  mode: LabMode;
  trials: number;
  meanStartGold: number;
  meanEndGold: number;
  buys: number;
  sells: number;
  failedBuys: number;
}

export interface EngineSimResult {
  combat: CombatSimSummary[];
  economy: EconomySimSummary[];
  xpCurve: Array<{ mode: LabMode; awards: number; meanLevel: number; meanXp: number }>;
}

export interface BatchResult {
  config: LabConfig;
  startedAt: string;
  finishedAt: string;
  runs: RunResult[];
  modes: ModeSummary[];
  engine: EngineSimResult;
}

export type AnomalyKind =
  | 'xp-dead-zone'
  | 'gold-inflation'
  | 'unwinnable-early-fight'
  | 'pad-count'
  | 'quest-loop'
  | 'quest-stall'
  | 'nan-or-negative'
  | 'turn-error';

export interface Anomaly {
  kind: AnomalyKind;
  severity: 'high' | 'medium' | 'low';
  mode: LabMode | 'all';
  seed: number | null;
  turn: number | null;
  message: string;
}
