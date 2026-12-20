

import type { GameState } from './types';
import { normalizeLedgerEntry, findPersonRow, peopleWithLegacyLedgers, type NpcMemoryLedger, type KeyMoment } from './npcMemoryLedger';

export interface MemoryRelevanceScore {
  memoryId: string;
  score: number;
  signals: {
    pinned: number;
    unresolved: number;
    obligation: number;
    topic: number;
    actor: number;
    faction: number;
    recency: number;
  };
}

export interface MemorySelection {
  selected: KeyMoment[];
  mandatory: KeyMoment[];
  forbidden: string[];
  scores: MemoryRelevanceScore[];
  totalEvaluated: number;
}

export interface MemoryGroundingCheck {
  valid: boolean;
  errors: string[];
  warnings: string[];
  missingEvidenceIds: string[];
}

// Relevance Scoring

/**
 * Wave C: Score memory relevance for current situation
 */
export function scoreMemoryRelevance(
  memory: KeyMoment,
  context: {
    currentNpc?: string;
    currentTopic?: string;
    activeFactions?: string[];
    activeQuests?: string[];
    currentTurn: number;
    unresolvedObligations?: string[];
  }
): MemoryRelevanceScore {
  const signals = {
    pinned: 0,
    unresolved: 0,
    obligation: 0,
    topic: 0,
    actor: 0,
    faction: 0,
    recency: 0
  };
  
  // Pinned memories (highest priority)
  if (memory.retention === 'permanent' || memory.category === 'first_meet') {
    signals.pinned = 100;
  }
  
  // Unresolved obligations
  if (context.unresolvedObligations?.includes(memory.actorId)) {
    signals.unresolved = 80;
  }
  
  // Obligation-related memories
  if (memory.category === 'quest_disposition' || memory.category === 'role_change') {
    signals.obligation = 60;
  }
  
  // Topic relevance
  if (context.currentTopic && memory.topicId?.includes(context.currentTopic)) {
    signals.topic = 50;
  }
  
  // Actor relevance
  if (context.currentNpc && memory.actorId === context.currentNpc) {
    signals.actor = 40;
  }
  
  // Faction relevance
  if (context.activeFactions && memory.factionId && 
      context.activeFactions.includes(memory.factionId)) {
    signals.faction = 30;
  }
  
  // Recency (decay over time)
  const turnsAge = context.currentTurn - memory.turn;
  signals.recency = Math.max(0, 20 - (turnsAge * 0.5));
  
  const totalScore = Object.values(signals).reduce((sum, v) => sum + v, 0);
  
  return {
    memoryId: memory.id,
    score: totalScore,
    signals
  };
}

/**
 * Wave C: Stable tie-break using event ID
 */
function stableTieBreak(a: MemoryRelevanceScore, b: MemoryRelevanceScore): number {
  if (a.score !== b.score) {
    return b.score - a.score; // Higher score first
  }
  
  // Stable: lexicographic event ID
  return a.memoryId.localeCompare(b.memoryId);
}

// Memory Selection

/**
 * Wave C: Select memories for situation packet
 */
export function selectMemoriesForPacket(
  ledger: NpcMemoryLedger,
  context: {
    currentNpc?: string;
    currentTopic?: string;
    activeFactions?: string[];
    activeQuests?: string[];
    currentTurn: number;
    unresolvedObligations?: string[];
    mandatoryMemoryIds?: string[];
    forbiddenEventIds?: string[];
    maxMemories?: number;
  }
): MemorySelection {
  const maxMemories = context.maxMemories ?? 8;
  const mandatoryIds = new Set(context.mandatoryMemoryIds ?? []);
  const forbiddenIds = new Set(context.forbiddenEventIds ?? []);
  const moments = normalizeLedgerEntry(ledger).memories;

  // Score all memories
  const allScores: MemoryRelevanceScore[] = [];
  const allMemories: KeyMoment[] = [];

  for (const memory of moments) {
    // Skip forbidden
    if (forbiddenIds.has(memory.id)) {
      continue;
    }
    
    allMemories.push(memory);
    const score = scoreMemoryRelevance(memory, context);
    allScores.push(score);
  }
  
  // Sort by score (stable)
  const sorted = allScores.sort(stableTieBreak);
  
  // Separate mandatory from optional
  const mandatoryMemories: KeyMoment[] = [];
  const optionalScores: MemoryRelevanceScore[] = [];
  
  for (let i = 0; i < sorted.length; i++) {
    const score = sorted[i];
    const memory = allMemories.find(m => m.id === score.memoryId);
    
    if (!memory) continue;
    
    if (mandatoryIds.has(memory.id)) {
      mandatoryMemories.push(memory);
    } else {
      optionalScores.push(score);
    }
  }
  
  // Select top optional memories (fill remaining slots)
  const remainingSlots = maxMemories - mandatoryMemories.length;
  const selectedOptional = optionalScores
    .slice(0, Math.max(0, remainingSlots))
    .map(score => allMemories.find(m => m.id === score.memoryId)!)
    .filter(Boolean);
  
  const selected = [...mandatoryMemories, ...selectedOptional];
  
  return {
    selected,
    mandatory: mandatoryMemories,
    forbidden: Array.from(forbiddenIds),
    scores: sorted,
    totalEvaluated: allMemories.length
  };
}

// Grounding Verification

/**
 * Wave C: Verify GM output is grounded in provided memories
 */
export function verifyMemoryGrounding(
  gmOutput: string,
  providedMemories: KeyMoment[]
): MemoryGroundingCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const missingEvidenceIds: string[] = [];
  
  const providedIds = new Set(providedMemories.map(m => m.id));
  const providedActors = new Set(providedMemories.map(m => m.actorId));
  
  // Extract memory reference patterns from GM output
  // Simplified - real implementation would use more sophisticated NLP
  const memoryReferencePatterns = [
    /remember(?:s|ed)?\s+(?:when|that)\s+([A-Z][a-z]+)/g,
    /(?:first\s+met|encountered)\s+([A-Z][a-z]+)/g,
    /([A-Z][a-z]+)\s+(?:betrayed|helped|saved|told)/g
  ];
  
  const referencedActors = new Set<string>();
  
  for (const pattern of memoryReferencePatterns) {
    let match;
    while ((match = pattern.exec(gmOutput)) !== null) {
      referencedActors.add(match[1]);
    }
  }
  
  // Check if referenced actors have memories in packet
  for (const actor of referencedActors) {
    if (!providedActors.has(actor)) {
      warnings.push(`GM references ${actor} but no memory of ${actor} in packet`);
    }
  }
  
  // Check for memory leak patterns
  const leakPatterns = [
    /you (?:don't|can't|won't) remember/i,
    /(?:forgot|forgotten) about/i,
    /never met (?:before|previously)/i
  ];
  
  for (const pattern of leakPatterns) {
    if (pattern.test(gmOutput)) {
      errors.push(`GM claims memory gap but memories exist: "${gmOutput.match(pattern)?.[0]}"`);
    }
  }
  
  return {
    valid: errors.length === 0,
    errors,
    warnings,
    missingEvidenceIds
  };
}

/**
 * Wave C: Build NPC packet for situation
 */
export function buildNpcPacket(
  npcId: string,
  gs: GameState,
  context: {
    includeFullMemories?: boolean;
    includeObligations?: boolean;
    includeTopics?: boolean;
  }
): {
  npcId: string;
  role?: string;
  lifecycleState?: string;
  activeObligation?: string;
  topicModes?: string[];
  keyMemories: KeyMoment[];
  recentMemories: KeyMoment[];
  mandatoryEvidenceIds: string[];
  forbiddenEventIds: string[];
} {
  const row = findPersonRow(peopleWithLegacyLedgers(gs), npcId);
  const ledger = row && (row.keyMoments || row.memories) ? row : undefined;
  
  if (!ledger) {
    return {
      npcId,
      keyMemories: [],
      recentMemories: [],
      mandatoryEvidenceIds: [],
      forbiddenEventIds: []
    };
  }
  
  // Get lifecycle state
  const lifecycle = gs.arcDirector?.npcLifecycles?.find(l => l.npcId === npcId);
  
  // Select memories
  const selection = selectMemoriesForPacket(normalizeLedgerEntry(ledger), {
    currentNpc: npcId,
    currentTurn: gs.turn,
    maxMemories: context.includeFullMemories ? 10 : 5
  });
  
  // Split key vs recent
  const keyMemories = selection.selected.filter(m =>
    m.retention === 'permanent' ||
    m.category === 'first_meet' ||
    m.category === 'betrayal' ||
    m.category === 'death'
  );
  
  const recentMemories = selection.selected.filter(m =>
    !keyMemories.includes(m)
  ).slice(0, 3);
  
  return {
    npcId,
    role: lifecycle?.role,
    lifecycleState: lifecycle?.state,
    activeObligation: lifecycle?.debtSatisfied ? undefined : 'pending',
    topicModes: [], // Placeholder
    keyMemories,
    recentMemories,
    mandatoryEvidenceIds: selection.mandatory.map(m => m.id),
    forbiddenEventIds: selection.forbidden
  };
}

/**
 * M7 / prep08 — retrieve remembered moments for a companion (or any NPC) by display name.
 * Same path for companions and townsfolk: key moments on the person's row, else NpcMemory.said[].
 */
export function retrieveNpcMemories(state: GameState, name: string): KeyMoment[] {
  const key = (name ?? '').trim().toLowerCase();
  if (!key) return [];
  const rows = peopleWithLegacyLedgers(state);
  const social = rows.find(
    (m) => m.npcName.toLowerCase() === key || (m.aliases ?? []).some((a) => a.toLowerCase() === key),
  );
  const ledgerRaw =
    rows.find((row) => {
      const id = (row.npcId ?? '').toLowerCase();
      return (row.keyMoments || row.memories) && (id === key || id === (social?.npcId ?? '').toLowerCase() || id.includes(key) || row === social);
    }) ?? null;
  if (ledgerRaw) {
    const ledger = normalizeLedgerEntry(ledgerRaw);
    return selectMemoriesForPacket(ledger, {
      currentNpc: ledger.npcId,
      currentTurn: state.turn ?? 0,
      maxMemories: 24,
    }).selected;
  }
  // Fall back to spoken lines on the social memory row (companions share this path).
  return (social?.said ?? []).map((s, i) => ({
    id: `said-${social!.npcId}-${i}`,
    npcId: social!.npcId,
    actorId: social!.npcId,
    turn: s.turn,
    category: 'witness',
    summary: s.line,
    topicId: s.topic,
  }));
}

/**
 * Wave C: Format NPC packet for situation section
 */
export function formatNpcPacketSection(
  packet: ReturnType<typeof buildNpcPacket>
): string {
  const lines: string[] = [
    `### NPC: ${packet.npcId}`,
    ''
  ];
  
  if (packet.role) {
    lines.push(`**Role:** ${packet.role}`);
  }
  
  if (packet.lifecycleState) {
    lines.push(`**State:** ${packet.lifecycleState}`);
  }
  
  if (packet.activeObligation) {
    lines.push(`**Obligation:** ${packet.activeObligation}`);
  }
  
  if (packet.keyMemories.length > 0) {
    lines.push('', '**Key Memories:**');
    for (const memory of packet.keyMemories) {
      lines.push(`- T${memory.turn}: ${memory.summary}`);
    }
  }
  
  if (packet.recentMemories.length > 0) {
    lines.push('', '**Recent Interactions:**');
    for (const memory of packet.recentMemories) {
      lines.push(`- T${memory.turn}: ${memory.summary}`);
    }
  }
  
  if (packet.mandatoryEvidenceIds.length > 0) {
    lines.push('', '**MANDATORY GROUNDING:** Claims about this NPC must reference:', 
      ...packet.mandatoryEvidenceIds.map(id => `- ${id}`));
  }
  
  return lines.join('\n');
}
