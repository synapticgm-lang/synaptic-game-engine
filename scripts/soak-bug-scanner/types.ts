/**
 * Shared shapes for the offline soak / debug-log bug scanner.
 * Field names follow fate-autoplay TurnTelemetry, AI-player turns.jsonl,
 * stub-walk summaries, and debugLogger export packages.
 */

export type EngineModeId = 'litrpg' | 'rpg' | 'dnd' | 'pyoa' | string;

export type BugClass =
  | 'choice-bar'
  | 'stat-bar'
  | 'inventory'
  | 'quest-book'
  | 'conversation'
  | 'runtime'
  | 'opening-contract';

export type Severity = 'high' | 'medium' | 'low';

export type LogFormat =
  | 'soak-jsonl'
  | 'walk-json'
  | 'diagnostic-jsonl'
  | 'debug-export'
  | 'unknown';

export interface QuestSnap {
  id?: string;
  name: string;
  status: string;
}

export interface ResourceSnap {
  hp?: number;
  maxHp?: number;
  mp?: number;
  maxMp?: number;
  sp?: number;
  maxSp?: number;
  xp?: number;
  gold?: number;
  level?: number;
  attributes?: Record<string, number>;
  statAllocations?: Array<{ level?: number; bonus?: Record<string, number> }>;
}

export interface NormalizedTurn {
  turn: number;
  mode: EngineModeId;
  playerInput: string;
  gmText: string;
  choices: string[];
  resources: ResourceSnap;
  prevResources: ResourceSnap;
  inventory: string[];
  prevInventory: string[];
  quests: QuestSnap[];
  prevQuests: QuestSnap[];
  writerOutcome?: string;
  responsePath?: string;
  tokenPath?: string;
  writerCalls?: number;
  transportRetries?: number;
  renderFallbackUsed?: boolean;
  stitchedLine?: boolean;
  error?: string;
  failKind?: string;
  httpStatus?: number;
  systemLog: string[];
  receiptLines: string[];
  raw: Record<string, unknown>;
}

export interface RuntimeEvent {
  turn?: number;
  type: string;
  message: string;
  status?: number;
  raw: Record<string, unknown>;
}

export interface LoadedLog {
  format: LogFormat;
  source: string;
  mode: EngineModeId;
  turns: NormalizedTurn[];
  events: RuntimeEvent[];
  warnings: string[];
}

export interface Finding {
  id: string;
  turn: number;
  mode: EngineModeId;
  bugClass: BugClass;
  severity: Severity;
  summary: string;
  excerpt: string;
  evidence: Record<string, unknown>;
}

export interface ScanReport {
  source: string;
  format: LogFormat;
  mode: EngineModeId;
  turnCount: number;
  findings: Finding[];
  warnings: string[];
  counts: {
    high: number;
    medium: number;
    low: number;
    byClass: Record<string, number>;
  };
}

export const CLASS_LABEL: Record<BugClass, string> = {
  'choice-bar': 'Choice-bar integrity',
  'stat-bar': 'Stat-bar and resource drift',
  inventory: 'Inventory and commerce mismatch',
  'quest-book': 'Quest-book desync',
  conversation: 'Conversation and publication anomalies',
  runtime: 'Runtime and transport errors',
  'opening-contract': 'Opening contract',
};

export function sceneChoiceFloor(mode: EngineModeId): number {
  const m = String(mode || '').toLowerCase();
  if (m === 'dnd' || m.includes('table')) return 3;
  if (m === 'pyoa') return 2;
  return 4;
}

export function modeLabel(mode: EngineModeId): string {
  const m = String(mode || '').toLowerCase();
  if (m === 'dnd' || m.includes('table')) return 'Tabletop';
  if (m === 'rpg') return 'Story RPG';
  if (m === 'pyoa') return 'Pick Your Own Adventure';
  if (m === 'litrpg' || m.includes('lit')) return 'LitRPG';
  return mode || 'unknown';
}
