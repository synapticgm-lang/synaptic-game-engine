/** Shared types for the read-only Story Authoring & Campaign Studio. */

export type IssueSeverity = 'error' | 'warning' | 'info';

export type IssueRule =
  | 'duplicate-id'
  | 'broken-ref'
  | 'unreachable-beat'
  | 'orphan-npc'
  | 'missing-giver'
  | 'missing-hand-in'
  | 'quest-cycle'
  | 'banned-trademark'
  | 'library'
  | 'draft';

export interface StudioIssue {
  severity: IssueSeverity;
  rule: IssueRule;
  message: string;
  ids: string[];
  source?: string;
}

export interface CatalogNpc {
  id: string;
  name: string;
  role: string;
  disposition: string;
  description: string;
  aliases: string[];
  hooks: string[];
  bibleId: string;
}

export interface CatalogQuest {
  id: string;
  title: string;
  description: string;
  objectives: string[];
  rewards: string;
  type?: string;
  bibleId: string;
  giver?: string;
  people: string[];
  places: string[];
}

export interface CatalogOpeningBeat {
  id: string;
  bibleId: string;
  location: string;
  page1: string;
  beats: string[];
  castNpcIds: string[];
  catalogNpcIds: string[];
  placeId?: string;
}

export interface CatalogSpine {
  id: string;
  bibleId: string;
  title: string;
  mode: 'litrpg' | 'story-rpg' | 'tabletop';
  whoWantsWhat: string;
  firstObjective: string;
  refuseOrWalkAway: string;
  mapPin: string;
  beats: string[];
  openingFamily: string;
}

export interface CatalogHub {
  id: string;
  name: string;
  bibleId: string;
  blurb: string;
  linkedQuestIds: string[];
}

export interface CatalogPlace {
  id: string;
  name: string;
  kind: string;
  source: string;
  bibleId?: string;
}

export interface CatalogBlueprint {
  id: string;
  title: string;
  pool: string;
  modes: string[];
  hookConcept: string;
  worldSlots: string[];
  giverSlots: string[];
  handInSlots: string[];
  twistIds: string[];
  chain: {
    onSuccessUnlocks: string[];
    onFailureUnlocks: string[];
    onCompromiseUnlocks: string[];
  };
  resolutionPaths: string[];
}

export interface CatalogChainWeb {
  id: string;
  title: string;
  hub: string;
  edges: Array<{ from: string; on: string; to: string }>;
}

export interface CatalogPyoaExit {
  id: string;
  label: string;
  to: string;
}

export interface CatalogPyoaNode {
  id: string;
  title: string;
  stake: string;
  page: string;
  place?: string;
  endingId?: string | null;
  exits: CatalogPyoaExit[];
}

export interface CatalogPyoaBook {
  id: string;
  title: string;
  startId: string;
  source: string;
  nodes: CatalogPyoaNode[];
}

export interface CatalogBeatTemplate {
  id: string;
  kind: string;
  proseDirective: string;
  biblePrefix?: string;
}

export interface CatalogEncounter {
  id: string;
  title: string;
  foeName: string;
  hubId?: string;
  mode: string;
}

export interface CatalogCampaign {
  id: string;
  title: string;
  engineMode: string;
  startingLocation: string;
  worldOutlineId?: string | null;
  npcIds: string[];
  questIds: string[];
  openingBeatIds: string[];
}

export interface StoryCatalog {
  loadedAt: string;
  repoRoot: string;
  campaigns: CatalogCampaign[];
  npcs: CatalogNpc[];
  quests: CatalogQuest[];
  openingBeats: CatalogOpeningBeat[];
  spines: CatalogSpine[];
  hubs: CatalogHub[];
  places: CatalogPlace[];
  blueprints: CatalogBlueprint[];
  chainWebs: CatalogChainWeb[];
  twists: Array<{ id: string; text: string }>;
  skills: Array<{ code: string; name: string; giver?: string; roles: string[] }>;
  npcRolePools: Record<string, string[]>;
  pyoaBooks: CatalogPyoaBook[];
  beatTemplates: CatalogBeatTemplate[];
  encounters: CatalogEncounter[];
  scannedFiles: string[];
}

export interface GraphNode {
  id: string;
  label: string;
  kind: 'spine' | 'beat' | 'quest' | 'blueprint' | 'pyoa' | 'npc' | 'place' | 'hub' | 'web';
  detail: Record<string, unknown>;
}

export interface GraphEdge {
  from: string;
  to: string;
  label: string;
}

export interface StoryGraph {
  id: string;
  title: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface CrossRefHit {
  kind: string;
  id: string;
  title: string;
  bibleId?: string;
  where: string;
}

export interface ValidationReport {
  generatedAt: string;
  catalogCounts: Record<string, number>;
  errorCount: number;
  warningCount: number;
  infoCount: number;
  issues: StudioIssue[];
}

export interface DraftBeat {
  id: string;
  title: string;
  bibleId: string;
  location: string;
  page1: string;
  beats: string[];
  castNpcIds: string[];
}

export interface DraftQuest {
  id: string;
  title: string;
  bibleId: string;
  description: string;
  objectives: string[];
  rewards: string;
  giver?: string;
  handIn?: string;
}

export type DraftRecord =
  | { kind: 'beat'; draft: DraftBeat }
  | { kind: 'quest'; draft: DraftQuest };
