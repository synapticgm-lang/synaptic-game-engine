import type { EngineMode } from '../../game/types';
import { QUEST_STRATEGIES } from '../../game/writerContract';
import rawLibrary from './questLibrary.json';

export type LibraryMode = 'litrpg' | 'tabletop' | 'story-rpg';

export type QuestChain = {
  onSuccessUnlocks: string[];
  onFailureUnlocks: string[];
  onCompromiseUnlocks: string[];
};

export type QuestBlueprint = {
  id: string;
  title: string;
  archetype: string;
  archetypeName: string;
  modes: string[];
  combat: string;
  levelBand: number;
  length: string;
  repeatPolicy: string;
  engineStrategy: string;
  hookConcept: string;
  worldSlots: string[];
  resolutionPaths: string[];
  twistIds: string[];
  chain: QuestChain;
  status?: string;
  pool: string;
  scenarios?: string[];
  chainChance: number;
  problemTags?: string[];
  skillRole?: string;
  npcRoles?: string[];
};

export type QuestTwist = { id: string; text: string; combat?: string };

export type QuestSkill = {
  code: string;
  name: string;
  feeds?: string[];
  roles?: string[];
  giver?: string;
};

export type QuestScenario = { code: string; name: string; roles?: string[] };

export type ChainWebEdge = { from: string; on: string; to: string };

export type ChainWeb = {
  id: string;
  title: string;
  hub: string;
  edges: ChainWebEdge[];
};

export type ProblemTag = {
  tag: string;
  problem: string;
  blueprintIds: string[];
};

export type ConversationExample = {
  npc: string;
  says: string;
  tag: string;
  blueprint: string;
};

export type QuestLibrary = {
  meta: { version: string; [key: string]: unknown };
  chainMechanics: unknown;
  twists: QuestTwist[];
  skills: QuestSkill[];
  scenarios: QuestScenario[];
  npcRolePools: Record<string, string[]>;
  blueprints: QuestBlueprint[];
  chainWebs: ChainWeb[];
  offerMechanics: unknown;
  problemTags: ProblemTag[];
  conversationExamples: ConversationExample[];
};

export type ParsedWorldSlot = {
  key: string;
  kind: string;
  role?: string;
  ref?: string;
  nearness?: string;
  count?: number;
  countMax?: number;
  raw: string;
};

const LIBRARY_MODES: readonly LibraryMode[] = ['tabletop', 'litrpg', 'story-rpg'];
const CHAIN_OUTCOME: Record<string, keyof QuestChain> = {
  success: 'onSuccessUnlocks',
  failure: 'onFailureUnlocks',
  compromise: 'onCompromiseUnlocks',
};

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as object)) deepFreeze(child);
  }
  return value;
}

export const QUEST_LIBRARY: QuestLibrary = deepFreeze(rawLibrary as QuestLibrary);

export function questBlueprint(id: string): QuestBlueprint | undefined {
  return QUEST_LIBRARY.blueprints.find((bp) => bp.id === id);
}

export function blueprintsInPool(key: string): QuestBlueprint[] {
  return QUEST_LIBRARY.blueprints.filter((bp) => bp.pool === key);
}

export function rolePool(role: string): QuestBlueprint[] {
  const ids = QUEST_LIBRARY.npcRolePools[role];
  if (!ids) return [];
  return ids
    .map((id) => QUEST_LIBRARY.blueprints.find((bp) => bp.id === id))
    .filter((bp): bp is QuestBlueprint => Boolean(bp));
}

export function blueprintsForProblemTag(tag: string): QuestBlueprint[] {
  const row = QUEST_LIBRARY.problemTags.find((entry) => entry.tag === tag);
  if (!row) return [];
  return row.blueprintIds
    .map((id) => QUEST_LIBRARY.blueprints.find((bp) => bp.id === id))
    .filter((bp): bp is QuestBlueprint => Boolean(bp));
}

export function libraryMode(engineMode: EngineMode): LibraryMode | null {
  if (engineMode === 'litrpg') return 'litrpg';
  if (engineMode === 'dnd') return 'tabletop';
  if (engineMode === 'rpg') return 'story-rpg';
  return null;
}

export function parseWorldSlot(str: string): ParsedWorldSlot | null {
  if (typeof str !== 'string') return null;
  const raw = str.trim();
  const colon = raw.indexOf(':');
  if (colon <= 0 || colon === raw.length - 1) return null;
  const key = raw.slice(0, colon).trim();
  let rest = raw.slice(colon + 1).trim();
  if (!key || !rest) return null;

  let nearness: string | undefined;
  const at = rest.indexOf('@');
  if (at >= 0) {
    nearness = rest.slice(at + 1).trim() || undefined;
    rest = rest.slice(0, at).trim();
    if (!rest) return null;
  }

  let count: number | undefined;
  let countMax: number | undefined;

  const times = rest.match(/\s+x\s*(\d+)(?:\s*-\s*(\d+))?\+?\s*$/i);
  if (times && times.index !== undefined) {
    count = Number(times[1]);
    if (times[2]) countMax = Number(times[2]);
    rest = rest.slice(0, times.index).trim();
  } else if (/^x\d+$/i.test(rest)) {
    count = Number(rest.slice(1));
    rest = 'count';
  } else if (/^\d+$/.test(rest)) {
    count = Number(rest);
    rest = 'count';
  } else {
    const range = rest.match(/^(\d+)\s*-\s*(\d+)/);
    if (range) {
      count = Number(range[1]);
      countMax = Number(range[2]);
    } else {
      const lead = rest.match(/^(\d+)(?:\b|-)/);
      if (lead) count = Number(lead[1]);
    }
  }

  let ref: string | undefined;
  const paren = rest.match(/^(.*?)\((.*)\)\s*$/);
  let head = rest;
  if (paren) {
    head = paren[1].trim() || rest;
    ref = paren[2].trim() || undefined;
  }

  const kind = (head.split(/\s+/)[0] || head || rest).replace(/[,].*$/, '') || rest;
  const role = head || undefined;

  return {
    key,
    kind,
    ...(role ? { role } : {}),
    ...(ref ? { ref } : {}),
    ...(nearness ? { nearness } : {}),
    ...(count !== undefined ? { count } : {}),
    ...(countMax !== undefined ? { countMax } : {}),
    raw,
  };
}

function idsOf(lib: QuestLibrary): Set<string> {
  return new Set(lib.blueprints.map((bp) => bp.id));
}

export function validateQuestLibrary(lib: QuestLibrary): string[] {
  const errors: string[] = [];
  if (!lib || !Array.isArray(lib.blueprints)) {
    return ['library missing blueprints'];
  }

  const seenIds = new Map<string, number>();
  const seenTitles = new Map<string, number>();
  for (const bp of lib.blueprints) {
    seenIds.set(bp.id, (seenIds.get(bp.id) ?? 0) + 1);
    seenTitles.set(bp.title, (seenTitles.get(bp.title) ?? 0) + 1);
  }
  for (const [id, n] of seenIds) {
    if (n > 1) errors.push(`duplicate id ${id}`);
  }
  for (const [title, n] of seenTitles) {
    if (n > 1) errors.push(`duplicate title ${title}`);
  }

  const ids = idsOf(lib);
  const twistIds = new Set((lib.twists ?? []).map((t) => t.id));
  const skillCodes = new Set((lib.skills ?? []).map((s) => s.code));
  const scenarioCodes = new Set((lib.scenarios ?? []).map((s) => s.code));
  const archetypePrefixes = new Set(lib.blueprints.map((bp) => bp.id.split('-')[0]));
  const strategies = QUEST_STRATEGIES as readonly string[];
  const tagNames = new Set((lib.problemTags ?? []).map((t) => t.tag));

  for (const bp of lib.blueprints) {
    if (!strategies.includes(bp.engineStrategy)) {
      errors.push(`unknown strategy ${bp.id}: ${bp.engineStrategy}`);
    }
    for (const mode of bp.modes ?? []) {
      if (!(LIBRARY_MODES as readonly string[]).includes(mode)) {
        errors.push(`unknown mode ${bp.id}: ${mode}`);
      }
    }
    if (!bp.worldSlots || bp.worldSlots.length < 3) {
      errors.push(`too few worldSlots ${bp.id}`);
    }
    if (!bp.resolutionPaths || bp.resolutionPaths.length < 3) {
      errors.push(`too few resolutionPaths ${bp.id}`);
    }
    for (const slot of bp.worldSlots ?? []) {
      if (!parseWorldSlot(slot)) errors.push(`unparsed worldSlot ${bp.id}: ${slot}`);
    }
    for (const twist of bp.twistIds ?? []) {
      if (!twistIds.has(twist)) errors.push(`dangling twin/twist ${bp.id}: ${twist}`);
    }
    const chain = bp.chain ?? { onSuccessUnlocks: [], onFailureUnlocks: [], onCompromiseUnlocks: [] };
    for (const field of ['onSuccessUnlocks', 'onFailureUnlocks', 'onCompromiseUnlocks'] as const) {
      for (const link of chain[field] ?? []) {
        if (!ids.has(link)) errors.push(`dangling link ${bp.id}.${field}: ${link}`);
      }
    }
    for (const code of bp.scenarios ?? []) {
      if (!scenarioCodes.has(code)) errors.push(`dangling scenario ${bp.id}: ${code}`);
    }
    for (const tag of bp.problemTags ?? []) {
      if (!tagNames.has(tag)) errors.push(`dangling problem-tag ${bp.id}: ${tag}`);
    }
    for (const role of bp.npcRoles ?? []) {
      if (!(role in (lib.npcRolePools ?? {}))) errors.push(`dangling npcRole ${bp.id}: ${role}`);
    }
  }

  for (const skill of lib.skills ?? []) {
    for (const feed of skill.feeds ?? []) {
      const twinOk = skillCodes.has(feed) || archetypePrefixes.has(feed);
      if (!twinOk) errors.push(`dangling twin ${skill.code}: ${feed}`);
    }
    for (const role of skill.roles ?? []) {
      if (!(role in (lib.npcRolePools ?? {}))) errors.push(`dangling skill role ${skill.code}: ${role}`);
    }
  }

  for (const scenario of lib.scenarios ?? []) {
    for (const role of scenario.roles ?? []) {
      if (!(role in (lib.npcRolePools ?? {}))) {
        errors.push(`dangling scenario role ${scenario.code}: ${role}`);
      }
    }
  }

  for (const [role, poolIds] of Object.entries(lib.npcRolePools ?? {})) {
    if (!Array.isArray(poolIds)) {
      errors.push(`role pool ${role} is not a list`);
      continue;
    }
    for (const id of poolIds) {
      if (!ids.has(id)) errors.push(`dangling pool id ${role}: ${id}`);
    }
  }

  for (const tag of lib.problemTags ?? []) {
    for (const id of tag.blueprintIds ?? []) {
      if (!ids.has(id)) errors.push(`dangling problem-tag id ${tag.tag}: ${id}`);
    }
  }

  for (const example of lib.conversationExamples ?? []) {
    if (example.blueprint && !ids.has(example.blueprint)) {
      errors.push(`dangling conversation blueprint ${example.blueprint}`);
    }
    if (example.tag && !tagNames.has(example.tag)) {
      errors.push(`dangling conversation tag ${example.tag}`);
    }
  }

  const byId = new Map(lib.blueprints.map((bp) => [bp.id, bp]));
  for (const web of lib.chainWebs ?? []) {
    if (web.hub && !ids.has(web.hub)) errors.push(`dangling web hub ${web.id}: ${web.hub}`);
    for (const edge of web.edges ?? []) {
      if (!ids.has(edge.from)) errors.push(`dangling web edge ${web.id}: ${edge.from}`);
      if (!ids.has(edge.to)) errors.push(`dangling web edge ${web.id}: ${edge.to}`);
      const field = CHAIN_OUTCOME[edge.on];
      const source = byId.get(edge.from);
      if (!field || !source || !(source.chain?.[field] ?? []).includes(edge.to)) {
        errors.push(`web edge missing on chain ${web.id}: ${edge.from} ${edge.on} ${edge.to}`);
      }
    }
  }

  return errors;
}
