import type { GameState, EngineMode } from './types.ts';
import { normalizeProseTokens, tokenJaccard } from './beatFingerprint.ts';
import { splitProseSentences } from './proseSentences.ts';
export interface SemanticIntent {
  /** Canonical action type (inspect, ask, listen, travel, wait, attack, etc.) */
  action: string;
  /** Canonical target (person, object, location, etc.) */
  target: string;
  /** Implied purpose (gather_info, avoid_commitment, stall, explore, etc.) */
  purpose: string;
  /** Turn number */
  turn: number;
  /** Original player input */
  originalText: string;
}
export interface LoopDetectionResult {
  /** Is this a semantic loop? */
  isLoop: boolean;
  /** Number of similar intents in recent window */
  loopCount: number;
  /** The canonical intent being repeated */
  repeatedIntent?: SemanticIntent;
  /** Recommended escalation level (1-6) */
  escalationLevel: number;
  /** All recent intents for analysis */
  recentIntents: SemanticIntent[];
}
export interface EscalationResponse {
  /** Escalation level (1-6) */
  level: number;
  /** What kind of escalation to apply */
  kind: 'warning' | 'cost' | 'npc_response' | 'complication' | 'crisis' | 'combat';
  /** Specific mandate for the GM */
  mandate: string;
  /** Is this genre-appropriate for the current mode? */
  genreAppropriate: boolean;
}
export function canonicalizeIntent(input: string, turn: number): SemanticIntent {
  const lower = input.toLowerCase().trim();
  // Extract action
  let action = 'generic';
  if (/\b(open|check)\b/i.test(lower) && /\b(crate|chest|box|barrel|trunk)\b/i.test(lower)) {
    action = 'inspect';
  } else if (/\b(inspect|examine|check|look at|study|investigate)\b/i.test(lower)) {
    action = 'inspect';
  } else if (/\b(ask|question|inquire|talk to|speak (?:to|with))\b/i.test(lower)) {
    action = 'ask';
  } else if (/\b(listen|eavesdrop|overhear)\b/i.test(lower)) {
    action = 'listen';
  } else if (/\b(wait|stand around|do nothing|observe silently)\b/i.test(lower)) {
    action = 'wait';
  } else if (/\b(walk away|leave|go another direction|exit)\b/i.test(lower)) {
    action = 'disengage';
  } else if (/\b(travel to|go to|head to|move to)\b/i.test(lower)) {
    action = 'travel';
  } else if (/\b(attack|fight|strike|hit)\b/i.test(lower)) {
    action = 'attack';
  } else if (/\b(search|look for|find)\b/i.test(lower)) {
    action = 'search';
  } else if (/\b(take|grab|pick up|acquire)\b/i.test(lower)) {
    action = 'take';
  } else if (/\b(use|equip|drink|eat|consume)\b/i.test(lower)) {
    action = 'use';
  } else if (/\b(read|browse|peruse)\b/i.test(lower)) {
    action = 'read';
  }
  // Extract target (simplified - look for key nouns)
  let target = 'environment';
  if (/\b(crate|crates)\b/i.test(lower)) {
    target = 'crate';
  } else if (/\b(chest|chests)\b/i.test(lower)) {
    target = 'chest';
  } else if (/\b(barrel|barrels)\b/i.test(lower)) {
    target = 'barrel';
  } else if (/\b(box|boxes|trunk)\b/i.test(lower)) {
    target = 'box';
  } else if (/\b(bag|pack|pockets?|inventory)\b/i.test(lower)) {
    target = 'bag';
  } else if (/\b(door|entrance|exit|gate)\b/i.test(lower)) {
    target = 'door';
  } else if (/\b(corner|table|bar|stall|market)\b/i.test(lower)) {
    target = 'ambient_location';
  } else if (/\b(person|someone|stranger|npc|they|them)\b/i.test(lower)) {
    target = 'person';
  } else if (/\b(earth|system|status|interface)\b/i.test(lower)) {
    target = 'meta';
  } else if (/\b(ground|floor|debris|surroundings?)\b/i.test(lower)) {
    target = 'ground';
  } else if (/\b(crowd|queue|group|people)\b/i.test(lower)) {
    target = 'crowd';
  } else {
    // Try to extract a specific noun
    const nounMatch = lower.match(/\b(the|a|an)\s+([a-z]+(?:\s+[a-z]+)?)\b/);
    if (nounMatch) {
      target = nounMatch[2];
    }
  }
  // Infer purpose
  let purpose = 'act';
  if (action === 'inspect' && target === 'ambient_location') {
    purpose = 'stall';
  } else if (action === 'wait' || action === 'listen') {
    purpose = 'avoid_commitment';
  } else if (action === 'ask' && /\b(earth|where am i|what is this)\b/i.test(lower)) {
    purpose = 'gather_meta_info';
  } else if (action === 'inspect' && target === 'bag') {
    purpose = 'inventory_check';
  } else if (action === 'disengage') {
    purpose = 'escape_interaction';
  } else if (action === 'travel') {
    purpose = 'explore';
  } else if (action === 'ask' || action === 'inspect') {
    purpose = 'gather_info';
  }
  return {
    action,
    target,
    purpose,
    turn,
    originalText: input.slice(0, 100),
  };
}
export function intentSimilarity(a: SemanticIntent, b: SemanticIntent): number {
  let score = 0;
  // Action match (most important)
  if (a.action === b.action) score += 0.5;
  // Target match
  if (a.target === b.target) score += 0.3;
  // Purpose match
  if (a.purpose === b.purpose) score += 0.2;
  return score;
}
export function detectSemanticLoop(
  state: GameState,
  windowSize: number = 12
): LoopDetectionResult {
  const log = state.log ?? [];
  const recentIntents: SemanticIntent[] = [];
  // Extract recent player intents
  let count = 0;
  for (let i = log.length - 1; i >= 0 && count < windowSize; i--) {
    const entry = log[i];
    if (entry?.role === 'player' && entry.content) {
      const intent = canonicalizeIntent(entry.content, i);
      recentIntents.unshift(intent);
      count++;
    }
  }
  if (recentIntents.length < 3) {
    return {
      isLoop: false,
      loopCount: 0,
      escalationLevel: 0,
      recentIntents,
    };
  }
  // Check the most recent intent against previous intents
  const current = recentIntents[recentIntents.length - 1];
  let loopCount = 1;
  // Count similar intents in recent window
  for (let i = recentIntents.length - 2; i >= Math.max(0, recentIntents.length - 8); i--) {
    const similarity = intentSimilarity(current, recentIntents[i]);
    if (similarity >= 0.7) {
      loopCount++;
    }
  }
  // Determine if this is a loop
  const isLoop = loopCount >= 3;
  // Calculate escalation level based on loop count
  let escalationLevel = 0;
  if (loopCount >= 3) escalationLevel = 1; // Warning
  if (loopCount >= 4) escalationLevel = 2; // Cost
  if (loopCount >= 5) escalationLevel = 3; // NPC response
  if (loopCount >= 6) escalationLevel = 4; // Complication
  if (loopCount >= 7) escalationLevel = 5; // Crisis
  if (loopCount >= 8) escalationLevel = 6; // Combat (if appropriate)
  return {
    isLoop,
    loopCount,
    repeatedIntent: isLoop ? current : undefined,
    escalationLevel,
    recentIntents,
  };
}
export function buildEscalationResponse(
  detection: LoopDetectionResult,
  engineMode: EngineMode,
  activeObjective: boolean
): EscalationResponse | null {
  if (!detection.isLoop || detection.escalationLevel === 0) {
    return null;
  }
  const level = detection.escalationLevel;
  const intent = detection.repeatedIntent!;
  // Level 1: Warning
  if (level === 1) {
    return {
      level: 1,
      kind: 'warning',
      mandate: `LOOP DETECTED (${detection.loopCount}× ${intent.action} ${intent.target}): The player is repeating similar actions. Provide a gentle in-world signal that time is passing or opportunity is narrowing. Someone might grow impatient, an offer might start to expire, or ambient pressure might increase slightly.`,
      genreAppropriate: true,
    };
  }
  // Level 2: Time/Resource Cost
  if (level === 2) {
    return {
      level: 2,
      kind: 'cost',
      mandate: `STAGNATION COST (${detection.loopCount}× ${intent.action} ${intent.target}): The player's repetitive behavior must have a consequence. Time passes visibly, someone leaves or closes an offer, a resource depletes (stamina, daylight, crowd attention), or a deadline moves closer. Make the cost concrete and persistent.`,
      genreAppropriate: true,
    };
  }
  // Level 3: NPC/World Response
  if (level === 3) {
    const isLitRPG = engineMode === 'litrpg';
    const isDnD = engineMode === 'dnd';
    return {
      level: 3,
      kind: 'npc_response',
      mandate: `WORLD REACTS (${detection.loopCount}× ${intent.action} ${intent.target}): Someone or something in the world must respond to the player's stalling. ${isLitRPG ? 'An NPC challenges them, a System notification warns of inactivity penalty, or a faction takes notice.' : isDnD ? 'An NPC grows suspicious or impatient, a patrol approaches, or ambient danger escalates.' : 'A character acts on their own agenda, an opportunity vanishes, or pressure increases.'} The world is not paused.`,
      genreAppropriate: true,
    };
  }
  // Level 4: Complication
  if (level === 4) {
    return {
      level: 4,
      kind: 'complication',
      mandate: `FORCED COMPLICATION (${detection.loopCount}× ${intent.action} ${intent.target}): The player's inaction has created a persistent problem. A quest deadline fails, an NPC relationship sours, a location becomes hostile, an opportunity closes permanently, or a new obstacle emerges. This complication must persist beyond this turn and require the player to adapt their approach.`,
      genreAppropriate: true,
    };
  }
  // Level 5: Crisis
  if (level === 5) {
    const isLitRPG = engineMode === 'litrpg';
    const isDnD = engineMode === 'dnd';
    const isPyoa = engineMode === 'pyoa';
    return {
      level: 5,
      kind: 'crisis',
      mandate: `CRISIS INTERRUPT (${detection.loopCount}× ${intent.action} ${intent.target}): The player's extended stalling has triggered a crisis. ${isLitRPG ? 'A stronger threat appears, a faction acts against them, or a major quest path closes.' : isDnD ? 'Combat initiates, an ambush springs, or a major ally abandons them.' : isPyoa ? 'A critical choice point arrives with irreversible consequences, or the story forks based on their inaction.' : 'A major turning point forces immediate action.'} Telegraph the crisis briefly, then present clear stakes and choices.`,
      genreAppropriate: true,
    };
  }
  // Level 6: Combat (genre-appropriate)
  if (level === 6) {
    const isLitRPG = engineMode === 'litrpg';
    const isDnD = engineMode === 'dnd';
    const isPyoa = engineMode === 'pyoa';
    const isRpg = engineMode === 'rpg';
    // PYOA and Story RPG don't use combat as escalation
    if (isPyoa || isRpg) {
      return {
        level: 6,
        kind: 'crisis',
        mandate: `FORCED TURNING POINT (${detection.loopCount}× ${intent.action} ${intent.target}): The player has stalled beyond the breaking point. ${isPyoa ? 'The story branches irreversibly - their inaction becomes a choice that closes paths and opens others. Present the consequences as a dramatic turning point with no going back.' : 'A major relationship breaks, a critical opportunity passes forever, or the story advances without them making a key decision. Show them what they lost.'}`,
        genreAppropriate: true,
      };
    }
    // LitRPG and DnD can use combat
    const genreAppropriate = activeObjective && (isLitRPG || isDnD);
    return {
      level: 6,
      kind: 'combat',
      mandate: `FORCED ENCOUNTER (${detection.loopCount}× ${intent.action} ${intent.target}): The player's extended stalling has triggered combat. ${isLitRPG ? 'A hostile mob attacks, a zone timer expires into spawns, or their loitering attracts aggressive NPCs.' : isDnD ? 'An ambush triggers, a patrol engages, or their suspicious behavior provokes an attack.' : 'Danger forces immediate action.'} This encounter must be causally linked to their location and behavior - not a random spawn. Telegraph briefly, then initiate combat.`,
      genreAppropriate,
    };
  }
  return null;
}
export function formatEscalationMandate(response: EscalationResponse): string {
  return `ESCALATION (Level ${response.level} - ${response.kind.toUpperCase()}): ${response.mandate}`;
}
/** Player asked the GM to restate the last beat — allow prose clones. */
export function playerAsksRepeat(input: string): boolean {
  const s = (input ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (!s) return false;
  return (
    /\b(say|tell|read|repeat|recite)\b.{0,24}\b(again|once more)\b/.test(s)
    || /\b(say|tell|read) (that|it|this) again\b/.test(s)
    || /\brepeat (that|it|this|the last|what you said)\b/.test(s)
    || /\bread (that|it|this) (back|again)\b/.test(s)
    || /\bwhat did you (just )?say\b/.test(s)
    || /\bgo over (that|it) again\b/.test(s)
  );
}
export function playerAsksContinuation(input: string): boolean {
  const s = (input ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (!s) return false;
  return (
    /\bkeep (on )?(doing|searching|walking|looking|going|trying|waiting|listening|moving|heading|inspecting|checking)\b/.test(s)
    || /\b(continue|carry on) (searching|walking|looking|going|waiting|listening|moving|inspecting)\b/.test(s)
    || /\bdo (that|it) again\b/.test(s)
    || /\bonce more\b/.test(s)
    || /\bsame (room|road|path|cell|hall)\b/.test(s)
  );
}
function optionFamilyKey(choice: string): string {
  const intent = canonicalizeIntent(choice, 0);
  return `${intent.action}:${intent.target}:${intent.purpose}`;
}
export function lastOfferedChoiceSets(
  state: { log?: Array<{ role?: string; offeredChoices?: string[] }> },
  maxSets = 2
): string[][] {
  const sets: string[][] = [];
  const log = state.log ?? [];
  for (let i = log.length - 1; i >= 0 && sets.length < maxSets; i--) {
    const offered = log[i]?.role === 'gm' ? log[i]?.offeredChoices : undefined;
    if (!Array.isArray(offered) || !offered.length) continue;
    const labels: string[] = [];
    for (let j = 0; j < offered.length; j++) {
      const t = String(offered[j] ?? '').trim();
      if (t) labels.push(t);
    }
    if (labels.length) sets.push(labels);
  }
  return sets;
}
export function isStallPadChoice(choice: string): boolean {
  const intent = canonicalizeIntent(choice, 0);
  if (intent.action === 'wait' || intent.action === 'listen') return true;
  if (intent.action === 'disengage') return true;
  if (
    intent.action === 'inspect'
    && (intent.target === 'environment' || intent.target === 'ground' || intent.target === 'ambient_location')
  ) {
    return true;
  }
  // Repeated area-scouting verbs that pad the same beat in different words.
  const lower = choice.toLowerCase();
  if (/\b(scout (?:for )?(?:danger|the (?:area|room|exit|surroundings?|perimeter))|scout (?:the )?(?:area|room|exit|surroundings?|perimeter)|scout ahead|scout the (?:area|room|exit|surroundings?))\b/i.test(lower)) return true;
  return false;
}
export function filterRecycledStallChoices(
  choices: string[],
  state: { log?: Array<{ role?: string; offeredChoices?: string[] }> },
  playerInput = ''
): { filtered: string[]; removed: string[] } {
  if (playerAsksRepeat(playerInput)) {
    return { filtered: [...choices], removed: [] };
  }
  const recent = new Set<string>();
  for (const set of lastOfferedChoiceSets(state, 2)) {
    for (const c of set) recent.add(optionFamilyKey(c));
  }
  if (!recent.size) return { filtered: [...choices], removed: [] };
  const continueIntent = playerAsksContinuation(playerInput)
    ? canonicalizeIntent(playerInput, 0)
    : null;
  const filtered: string[] = [];
  const removed: string[] = [];
  for (const choice of choices) {
    const key = optionFamilyKey(choice);
    const stall = isStallPadChoice(choice);
    if (stall && recent.has(key)) {
      if (continueIntent && continueIntent.action === canonicalizeIntent(choice, 0).action) {
        filtered.push(choice);
        continue;
      }
      removed.push(choice);
      continue;
    }
    filtered.push(choice);
  }
  return { filtered, removed };
}
const COLLAGE_LOOKBACK = 8;
const COLLAGE_SENTENCE_JACCARD = 0.68;
const COLLAGE_CONTAINMENT = 0.85;
const COLLAGE_MIN_INTER = 5;
const COLLAGE_PREFIX_WORDS = 40;
const NEW_TAIL_WORDS = 25;
const NEW_TAIL_CUE_WORDS = 8;
const CONCRETE_TAIL_CUE =
  /\b(?:a|an|the)\s+(?:man|woman|figure|stranger|official|warden|handler|registrar|girl|boy|soldier|merchant|priest)\b|\b(?:steps?|walks?|enters?|emerges?|watches|stands|waits|speaks|says)\b|[“"][^”"]{8,}[”"]/i;
export interface LeadingCollageHit {
  hit: boolean;
  kind: 'none' | 'prefix' | 'stitch';
  recycledSentenceCount: number;
  recycledWordCount: number;
  stripIndex: number;
  tailHasNewContent: boolean;
  sourceBeats: number[];
}
function wordCount(text: string): number {
  return ((text ?? '').match(/[A-Za-z']+/g) ?? []).length;
}
/** Split story prose into sentences. Short fragments stay attached to the nearest period. */
export function splitStorySentences(text: string): string[] {
  return splitProseSentences((text ?? '').replace(/<[^>]+>/g, ' '));
}
export function isSubstantialSentence(sentence: string): boolean {
  if (wordCount(sentence) < 8) return false;
  return normalizeProseTokens(sentence).length >= 4;
}
function sentenceMatches(a: string, b: string): boolean {
  if (!isSubstantialSentence(a) || !isSubstantialSentence(b)) return false;
  const j = tokenJaccard(a, b);
  if (j >= COLLAGE_SENTENCE_JACCARD) return true;
  const A = new Set(normalizeProseTokens(a));
  const B = new Set(normalizeProseTokens(b));
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  const smaller = Math.min(A.size, B.size);
  return smaller > 0 && inter / smaller >= COLLAGE_CONTAINMENT && inter >= COLLAGE_MIN_INTER;
}
/**
 * Consecutive content-word runs of length `n` shared by both sentences.
 * Used only for same-reply / cross-turn place-line collapse — not in general collage matching
 * (a short shared run is common English, and over-matching hits minKeep and keeps the whole draft).
 */
function sharesWordRun(a: string, b: string, n: number): boolean {
  const words = (s: string) => (s.toLowerCase().match(/[a-z0-9']+/g) ?? []);
  const aw = words(a);
  const bw = words(b);
  if (aw.length < n || bw.length < n) return false;
  const keys = new Set<string>();
  for (let i = 0; i + n <= bw.length; i++) keys.add(bw.slice(i, i + n).join(' '));
  for (let i = 0; i + n <= aw.length; i++) {
    if (keys.has(aw.slice(i, i + n).join(' '))) return true;
  }
  return false;
}
/** Same-reply place/leg reprint: ≥8 consecutive content words already used in this draft. */
function sharesPlaceLineRun(a: string, b: string): boolean {
  return sharesWordRun(a, b, 8);
}
/**
 * Cross-turn place/leg near-duplicate: a long shared run that covers most of the shorter sentence.
 * A bare 8-gram prefix ("The chain hung slack across Keep Gate, and …") must not recycle a new tail
 * and then hit minKeep (which would keep a repeated quote that should have dropped).
 */
function nearlyWholePlaceLineReprint(a: string, b: string): boolean {
  const words = (s: string) => (s.toLowerCase().match(/[a-z0-9']+/g) ?? []);
  const aw = words(a);
  const bw = words(b);
  const minN = 8;
  if (aw.length < minN || bw.length < minN) return false;
  const shorter = Math.min(aw.length, bw.length);
  for (let len = shorter; len >= minN; len--) {
    const keys = new Set<string>();
    for (let i = 0; i + len <= bw.length; i++) keys.add(bw.slice(i, i + len).join(' '));
    for (let i = 0; i + len <= aw.length; i++) {
      if (keys.has(aw.slice(i, i + len).join(' '))) {
        return shorter <= len + 6;
      }
    }
  }
  return false;
}
function bestSourceBeat(sentence: string, recentBeats: string[]): number {
  if (!isSubstantialSentence(sentence)) return -1;
  let bestIdx = -1;
  let bestScore = 0;
  for (let i = 0; i < recentBeats.length; i++) {
    for (const other of splitStorySentences(recentBeats[i] ?? '')) {
      if (!sentenceMatches(sentence, other)) continue;
      const score = tokenJaccard(sentence, other);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
  }
  return bestIdx;
}
function tailHasConcreteContent(sentences: string[]): boolean {
  const tail = sentences.join(' ').replace(/\s+/g, ' ').trim();
  if (!tail) return false;
  const words = wordCount(tail);
  if (words >= NEW_TAIL_WORDS && isSubstantialSentence(tail)) return true;
  if (words >= NEW_TAIL_CUE_WORDS && CONCRETE_TAIL_CUE.test(tail)) return true;
  return false;
}
/** Last K committed GM story beats, oldest-in-window first. */
export function recentGmBeatTexts(
  state: { log?: Array<{ role?: string; content?: string }> },
  lastK = COLLAGE_LOOKBACK
): string[] {
  const found: string[] = [];
  const log = state.log ?? [];
  for (let i = log.length - 1; i >= 0 && found.length < lastK; i--) {
    const text = log[i]?.role === 'gm' ? String(log[i]?.content ?? '').trim() : '';
    if (text) found.push(text);
  }
  return found.reverse();
}
export function detectLeadingCollage(
  draft: string,
  recentGmBeats: string[],
  lastK = COLLAGE_LOOKBACK
): LeadingCollageHit {
  const empty: LeadingCollageHit = {
    hit: false,
    kind: 'none',
    recycledSentenceCount: 0,
    recycledWordCount: 0,
    stripIndex: 0,
    tailHasNewContent: false,
    sourceBeats: [],
  };
  const beats = (recentGmBeats ?? []).filter((b) => String(b ?? '').trim()).slice(-lastK);
  const sentences = splitStorySentences(draft);
  if (!beats.length || sentences.length < 1) return empty;
  const sources: number[] = [];
  for (let si = 0; si < sentences.length; si++) sources.push(bestSourceBeat(sentences[si]!, beats));
  let stripIndex = 0;
  while (stripIndex < sentences.length) {
    if (sources[stripIndex] >= 0) {
      stripIndex += 1;
      continue;
    }
    const shortBridge =
      !isSubstantialSentence(sentences[stripIndex] ?? '')
      && stripIndex + 1 < sentences.length
      && sources[stripIndex + 1] >= 0;
    if (shortBridge) {
      stripIndex += 1;
      continue;
    }
    break;
  }
  const leadingSources = sources.slice(0, stripIndex).filter((s) => s >= 0);
  const uniqueSources = [...new Set(leadingSources)];
  const recycledSentenceCount = leadingSources.length;
  const recycledWordCount = wordCount(sentences.slice(0, stripIndex).join(' '));
  const stitch = uniqueSources.length >= 2;
  const prefixHit = recycledSentenceCount >= 2 || recycledWordCount >= COLLAGE_PREFIX_WORDS;
  const hit = stripIndex > 0 && (prefixHit || stitch);
  if (!hit) return empty;
  const tail = sentences.slice(stripIndex);
  return {
    hit: true,
    kind: stitch ? 'stitch' : 'prefix',
    recycledSentenceCount,
    recycledWordCount,
    stripIndex,
    tailHasNewContent: tailHasConcreteContent(tail),
    sourceBeats: uniqueSources,
  };
}
const QUOTE_SPAN_RE = /[“"]([^”"]{12,})[”"]/g;
function quoteKey(q: string): string {
  return q.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}
function recentQuoteKeys(recentBeats: string[]): Set<string> {
  const keys = new Set<string>();
  for (const beat of recentBeats) {
    for (const m of String(beat ?? '').matchAll(QUOTE_SPAN_RE)) {
      const k = quoteKey(m[1] ?? '');
      if (k.split(' ').length >= 4) keys.add(k);
    }
  }
  return keys;
}
/** The spoken words in one sentence, also when the sentence split fell inside the quote. */
function spokenWordsIn(sentence: string, openQuote: boolean): string {
  const s = sentence ?? '';
  if (openQuote) {
    const close = s.search(/[”"]/);
    return quoteKey(close >= 0 ? s.slice(0, close) : s);
  }
  const open = s.search(/[“"]/);
  if (open < 0) return '';
  const rest = s.slice(open + 1);
  const close = rest.search(/[”"]/);
  return quoteKey(close >= 0 ? rest.slice(0, close) : rest);
}
function quoteOpenAfter(sentence: string, openQuote: boolean): boolean {
  const marks = ((sentence ?? '').match(/["“”]/g) ?? []).length;
  return marks % 2 === 1 ? !openQuote : openQuote;
}
const OPENING_CLAUSE_WORDS = 6;
const openingClause = (s: string) =>
  (s.toLowerCase().replace(/[“”"]/g, ' ').match(/[a-z0-9']+/g) ?? []).slice(0, OPENING_CLAUSE_WORDS).join(' ');
function repeatsOpeningClause(sentence: string, prior: string[], actor?: string): boolean {
  if (!isSubstantialSentence(sentence)) return false;
  const open = openingClause(sentence);
  if (open.split(' ').length < OPENING_CLAUSE_WORDS) return false;
  const pc = (actor ?? '').trim().split(/\s+/)[0]?.toLowerCase();
  if (pc && open.split(' ')[0] === pc) return false;
  return prior.some((p) => isSubstantialSentence(p) && openingClause(p) === open);
}
export function recycledSentencesIn(
  draft: string,
  recentBeats: string[],
  lastK = COLLAGE_LOOKBACK,
  actor?: string,
  openingClauses = true
): string[] {
  const beats = (recentBeats ?? []).filter((b) => String(b ?? '').trim()).slice(-lastK);
  if (!beats.length) return [];
  const prior = beats.flatMap((b) => splitStorySentences(b));
  const quotes = recentQuoteKeys(beats);
  const priorSpoken = beats
    .flatMap((b) => [...String(b).matchAll(/[“"]([^”"]+)[”"]/g)].map((m) => quoteKey(m[1] ?? '')))
    .join(' | ');
  let openQuote = false;
  return splitStorySentences(draft).filter((s) => {
    const spoken = spokenWordsIn(s, openQuote);
    openQuote = quoteOpenAfter(s, openQuote);
    // A line the person has not said before is new, however the look before it reads.
    if (spoken.split(' ').filter(Boolean).length >= 2 && !priorSpoken.includes(spoken)) return false;
    if (prior.some((p) => sentenceMatches(s, p))) return true;
    // T10N — cross-turn place/leg near-duplicate (nearly-whole 8+ gram), not bare shared prefixes.
    if (prior.some((p) => nearlyWholePlaceLineReprint(s, p))) return true;
    if (openingClauses && repeatsOpeningClause(s, prior, actor)) return true;
    for (const m of s.matchAll(QUOTE_SPAN_RE)) {
      if (quotes.has(quoteKey(m[1] ?? ''))) return true;
    }
    return false;
  });
}
export function trimRecycledSentences(
  draft: string,
  recentBeats: string[],
  minKeep = 2,
  /** This turn's own event (the move the player made) is told again on purpose. */
  isThisTurnsEvent: (sentence: string) => boolean = () => false,
  /** The player character's name: their own lines are not dropped for a repeated opening clause. */
  actor?: string
): { text: string; dropped: string[] } {
  const sentences = splitStorySentences(draft);
  for (const openingClauses of [true, false]) {
    const recycled = new Set(
      recycledSentencesIn(draft, recentBeats, COLLAGE_LOOKBACK, actor, openingClauses).filter((s) => !isThisTurnsEvent(s))
    );
    if (!recycled.size) return { text: draft, dropped: [] };
    const kept = sentences.filter((s) => !recycled.has(s));
    if (kept.length >= minKeep) return { text: kept.join(' ').replace(/\s+/g, ' ').trim(), dropped: [...recycled] };
  }
  return { text: draft, dropped: [] };
}
/**
 * T10H — one beat narrates each event once. Drop a later sentence that restates an earlier one
 * in the same draft (collage match), or a second sentence that tells the same this-turn event
 * family (travel leave/reach, or the same player-action word hits).
 */
export function trimSameBeatRestatements(
  draft: string,
  opts?: {
    isThisTurnsEvent?: (sentence: string) => boolean;
    isMoveEvent?: (sentence: string) => boolean;
    eventHits?: (sentence: string) => string[];
    minKeep?: number;
  }
): { text: string; dropped: string[] } {
  const sentences = splitStorySentences(draft);
  const minKeep = opts?.minKeep ?? 2;
  if (sentences.length < 2) return { text: draft, dropped: [] };
  const isEvent = opts?.isThisTurnsEvent ?? (() => false);
  const isMove = opts?.isMoveEvent ?? (() => false);
  const hitsOf = opts?.eventHits ?? (() => [] as string[]);
  const dropped: string[] = [];
  const kept: string[] = [];
  let seenMove = false;
  const seenHitKeys = new Set<string>();
  for (const s of sentences) {
    const move = isMove(s);
    const event = isEvent(s);
    const hits = hitsOf(s).filter(Boolean).sort();
    const hitKey = hits.length ? hits.join('|') : '';
    const restatesPrior = kept.some((k) => sentenceMatches(s, k));
    // Same-reply place/leg reprint: ≥8-word run already used (6 was too broad for ordinary prose).
    const sameRun = kept.some((k) => sharesPlaceLineRun(s, k));
    const sameMove = move && seenMove;
    const sameHits = !!hitKey && seenHitKeys.has(hitKey);
    // A quoted reply is new speech, even when it names the same addressee as the previous sentence.
    const quotedSpeech = /["“][^"”]{2,}["”]/.test(s);
    if (!quotedSpeech && ((restatesPrior && (event || kept.some((k) => isEvent(k)))) || sameMove || sameHits || sameRun)) {
      dropped.push(s);
      continue;
    }
    if (move) seenMove = true;
    if (hitKey) seenHitKeys.add(hitKey);
    kept.push(s);
  }
  // minKeep 1 (writerTurn T10N) allows a same-reply place/leg collapse to one sentence.
  if (kept.length < minKeep) return { text: draft, dropped: [] };
  if (!dropped.length) return { text: draft, dropped: [] };
  return { text: kept.join(' ').replace(/\s+/g, ' ').trim(), dropped };
}
export function stripRecycledPrefix(draft: string, hit: LeadingCollageHit): string {
  if (!hit.hit || hit.stripIndex <= 0) return draft;
  const sentences = splitStorySentences(draft);
  const tail = sentences.slice(hit.stripIndex).join(' ').replace(/\s+/g, ' ').trim();
  return tail || draft;
}
/** No salvageable tail — same retry as an unasked near-clone. */
export function shouldRetryUnaskedCollage(
  draft: string,
  recentGmBeats: string[],
  playerInput: string
): boolean {
  if (playerAsksRepeat(playerInput)) return false;
  const hit = detectLeadingCollage(draft, recentGmBeats);
  if (hit.hit && !hit.tailHasNewContent) return true;
  return detectAtmosphereReprint(draft, recentGmBeats);
}
const ATMOS_TOKEN =
  /\b(dust|motes?|gloom|decay|ozone|scent|smell|odou?r|perfume|acrid|metallic|tang|damp|earth|air|light|shafts?|slivers?|silence|debris|rubble|concrete|rebar|creak|timber|groan|cloying|hangs?|pierc(?:e|ing)|mournful|ruin|rott(?:ing|en)|stagnant)\b/gi;
const BEAT_DELTA_CUE =
  /\b(?:a|an|the)\s+(?:man|woman|figure|stranger|official|warden|handler|registrar|girl|boy|soldier|merchant|priest|beast|skirmisher)\b|\b(?:steps?|walks?|enters?|emerges?|speaks?|says|asks|demands|offers?|attacks?|lunges?)\b|[“"][^”"]{8,}[”"]|\b(?:chest|locket|hole|gap|damage|blood)\b|\b(?:nothing new|already searched|same as before)\b/i;
export function atmosphereSignature(text: string): Set<string> {
  const found = new Set<string>();
  const re = new RegExp(ATMOS_TOKEN.source, 'gi');
  let m: RegExpExecArray | null;
  while ((m = re.exec(text ?? ''))) {
    found.add((m[1] ?? m[0]).toLowerCase());
  }
  return found;
}
export function isAtmosphereOnlyBeat(text: string): boolean {
  const sig = atmosphereSignature(text);
  if (sig.size < 4) return false;
  const withoutEmpty = (text ?? '').replace(
    /\b(?:no (?:glint|kill|treasure|loot)|nothing (?:new|of use|useful)|no obvious signs?)\b/gi,
    ' '
  );
  return !BEAT_DELTA_CUE.test(withoutEmpty);
}
function signatureJaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  return inter / new Set([...a, ...b]).size;
}
/** Same-room smell/light essay with no new fact, person tactic, travel, or cost. */
export function detectAtmosphereReprint(draft: string, recentGmBeats: string[]): boolean {
  if (!isAtmosphereOnlyBeat(draft)) return false;
  const sig = atmosphereSignature(draft);
  for (const beat of recentGmBeats ?? []) {
    if (!String(beat ?? '').trim()) continue;
    const prior = atmosphereSignature(beat);
    if (prior.size >= 3 && signatureJaccard(sig, prior) >= 0.45) return true;
  }
  return false;
}
/** Inspect / wait / scout / look-around — same-room loiter family (Batch F). */
export function isSameRoomLoiterIntent(input: string): boolean {
  const s = (input ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (!s) return false;
  if (
    /\b(wait(?:\s+and\s+(?:watch|listen))?|scout(?:\s+for\s+danger)?|ready yourself|look around|examine the (?:room|area|cell|surroundings)|inspect(?:\s+the\s+room)?|get bearings|observe(?:\s+the\s+room)?)\b/i.test(
      s
    )
  ) {
    return true;
  }
  if (/^(?:look|observe|explore|scout|wait|examine|inspect)\b/i.test(s)) return true;
  return false;
}
/** Talk / press / listen basin — Wall Sergeant treadmill (Batch S). */
export function isDialogueTalkIntent(input: string): boolean {
  const s = (input ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (!s) return false;
  return /\b(talk(?:\s+to)?|ask(?:\s+a\s+direct\s+question)?|press(?:\s+for\s+leverage)?|listen|speak(?:\s+with)?|say|tell)\b/i.test(
    s
  );
}
const DIALOGUE_STALL_CUE =
  /\b(?:names?\s+and\s+business|state your (?:name|business)|worn leather|shifts?\s+(?:his|her|their)\s+weight|persistent\s+drizzl|speak\s+plainly|leverage\?|not some throne room|get out of the way)\b/i;
export function detectDialogueTreadmillHard(
  draft: string,
  recentGmBeats: string[],
  playerInput: string
): boolean {
  if (!isDialogueTalkIntent(playerInput)) return false;
  if (playerAsksRepeat(playerInput)) return false;
  const text = (draft ?? '').trim();
  if (!text || !DIALOGUE_STALL_CUE.test(text)) return false;
  const priorStall = [...(recentGmBeats ?? [])]
    .slice(-5)
    .filter((b) => String(b ?? '').trim() && DIALOGUE_STALL_CUE.test(b));
  if (priorStall.length >= 2) return true;
  const last = [...(recentGmBeats ?? [])].reverse().find((b) => String(b ?? '').trim());
  if (
    last
    && DIALOGUE_STALL_CUE.test(last)
    && tokenJaccard(text, last) >= 0.28
    && !hasBeatDeltaCue(text)
  ) {
    return true;
  }
  return false;
}
const TALK_ULTIMATUM_RECYCLE = 0.72;
export function detectTalkUltimatumRecycle(
  draft: string,
  recentGmBeats: string[],
  playerInput: string
): boolean {
  if (playerAsksRepeat(playerInput)) return false;
  const text = (draft ?? '').trim();
  if (text.length < 40) return false;
  if (hasBeatDeltaCue(text) && /\b(?:leave|left|travel|reach|exit|walk away)\b/i.test(text)) {
    return false;
  }
  const window = [...(recentGmBeats ?? [])].slice(-5);
  const near = window.filter((b) => {
    const prior = String(b ?? '').trim();
    if (prior.length < 24) return false;
    return tokenJaccard(text, prior) >= TALK_ULTIMATUM_RECYCLE;
  });
  return near.length >= 2;
}
export function isTalkUltimatumExhausted(state: {
  log?: Array<{ role?: string; content?: string }>;
}): boolean {
  if (isTalkQaLoopStarved(state)) return true;
  const recent = recentGmBeatTexts(state, 5);
  if (recent.length < 3) return false;
  const last = recent[recent.length - 1] ?? '';
  if (last.length < 40) return false;
  return recent.filter((b) => tokenJaccard(last, b) >= TALK_ULTIMATUM_RECYCLE).length >= 3;
}
/** Q&A / "what do I want" shape — not exact string. Legal first ask stays. */
const TALK_QA_SHAPE =
  /\b(?:what\s+do\s+i\s+want|what\s+i\s+want|what\s+do\s+you\s+want|i\s+want\s+(?:the|that|this)|you\s+want\s+something\s+from\s+me|i\s+told\s+you\s+what\s+i\s+want)\b/i;
export function hasTalkQaShape(text: string): boolean {
  return TALK_QA_SHAPE.test(text ?? '');
}
export function isTalkQaLoopStarved(state: {
  log?: Array<{ role?: string; content?: string }>;
}): boolean {
  const recent = recentGmBeatTexts(state, 5);
  if (recent.length < 3) return false;
  const lastThree = recent.slice(-3);
  return lastThree.every((b) => hasTalkQaShape(b));
}
export function detectTalkQaShapeLoop(
  draft: string,
  recentGmBeats: string[],
  playerInput: string
): boolean {
  if (playerAsksRepeat(playerInput)) return false;
  if (!hasTalkQaShape(draft)) return false;
  const prior = [...(recentGmBeats ?? [])].slice(-5).filter((b) => hasTalkQaShape(String(b ?? '')));
  return prior.length >= 2;
}
/** Sensory atmosphere + "{someone|name} shifts, expecting you to act" — not all "shifts". */
export function ambientStubFingerprint(text: string): string | null {
  const t = text ?? '';
  if (!t.trim()) return null;
  const shiftExpect = /shifts?,?\s+expecting you to act/i.test(t);
  const copper = /copper and wet stone smell thick/i.test(t);
  if (shiftExpect && copper) return 'copper-stone+shift-expect';
  return null;
}
export function isAmbientStubRecycle(
  state: { log?: Array<{ role?: string; content?: string }> },
  draft: string
): boolean {
  const fp = ambientStubFingerprint(draft);
  if (!fp) return false;
  const recent = recentGmBeatTexts(state, 10);
  return recent.filter((b) => ambientStubFingerprint(b) === fp).length >= 2;
}
const COMBAT_NULL_DELTA =
  /\b(little true effect|absorb(?:s|ed)? (?:much of )?the (?:impact|blow)|seems to have little|hisses?,?\s+its burning eyes narrowing|bring your fists|lash out with your fists)\b/i;
function isCombatAttackIntent(input: string): boolean {
  return /\b(attack|fight|strike|press the attack|engage|punch|fists?|continue (?:the )?(?:assault|attack|pressing)|follow-up|lash out)\b/i.test(
    input ?? ''
  );
}
export function detectCombatPurgatoryHard(
  draft: string,
  recentGmBeats: string[],
  playerInput: string
): boolean {
  if (!isCombatAttackIntent(playerInput)) return false;
  if (playerAsksRepeat(playerInput)) return false;
  const text = (draft ?? '').trim();
  if (!text || !COMBAT_NULL_DELTA.test(text)) return false;
  const prior = [...(recentGmBeats ?? [])]
    .slice(-4)
    .filter((b) => COMBAT_NULL_DELTA.test(String(b ?? '')));
  if (prior.length >= 1) return true;
  const last = [...(recentGmBeats ?? [])].reverse().find((b) => String(b ?? '').trim());
  if (last && COMBAT_NULL_DELTA.test(last) && tokenJaccard(text, last) >= 0.32) return true;
  return false;
}
export function hasBeatDeltaCue(text: string): boolean {
  return BEAT_DELTA_CUE.test(text ?? '');
}
export function detectSameRoomEssayHard(
  draft: string,
  recentGmBeats: string[],
  playerInput: string
): boolean {
  if (!isSameRoomLoiterIntent(playerInput)) return false;
  if (playerAsksRepeat(playerInput)) return false;
  const text = (draft ?? '').trim();
  if (!text) return false;
  if (detectAtmosphereReprint(text, recentGmBeats)) return true;
  if (isAtmosphereOnlyBeat(text)) return true;
  const last = [...(recentGmBeats ?? [])].reverse().find((b) => String(b ?? '').trim());
  if (!last) {
    // First loiter with pure sensory pile and no person/travel/cost cue.
    return !hasBeatDeltaCue(text) && atmosphereSignature(text).size >= 3;
  }
  const sig = atmosphereSignature(text);
  const prior = atmosphereSignature(last);
  if (sig.size >= 2 && prior.size >= 2 && signatureJaccard(sig, prior) >= 0.35 && !hasBeatDeltaCue(text)) {
    return true;
  }
  if (tokenJaccard(text, last) >= 0.55 && !hasBeatDeltaCue(text)) return true;
  return false;
}

/** T10WARDEN2 — last ~5 GM beats for ambient / NPC line recycle (big-picture item 1). */
export const WARDEN_V2_LOOKBACK = 5;

const NOBODY_ANSWER_RE =
  /\bNo one (?:was|is) there to answer\.?|\bNo one present to answer\.?|\bwas not there to answer\.?/gi;

const SAID_QUOTE_RE =
  /\b((?:[Tt]he\s+)?[A-Z][\w'-]*(?:\s+[A-Z][\w'-]*){0,3})\s+said,\s*["\u201c]([^"\u201d]+)["\u201d]/g;

/**
 * Bare mid-clause quote stubs the writer sometimes emits
 * (`Oskar said, "to be believed"` / `Silas Thorne said, "someone to take the job"`).
 * Full spoken sentences (capital start + terminal punctuation, or I/We/You openers) stay.
 */
export function isBareQuoteFragment(quoted: string): boolean {
  const t = (quoted ?? '').replace(/^["\u201c]|["\u201d]$/g, '').replace(/\s+/g, ' ').trim();
  if (!t || t.length < 4) return true;
  const words = t.split(/\s+/).filter(Boolean);
  if (/^(?:I|We|You|Don't|Do not|Never|Ask|Tell|Look|Yes|No|Please|Sorry)\b/i.test(t) && words.length >= 3) {
    return false;
  }
  if (/[.!?]$/.test(t) && /^[A-Z]/.test(t) && words.length >= 3) return false;
  // Mid-clause / infinitive stubs and short lowercase fragments.
  if (/^(?:to|and|or|but|that|which|who|whom|where|when|as|for|of|in|on|at|with|from|someone|something|anyone)\b/i.test(t)) {
    return true;
  }
  if (!/^[A-Z\u201c"]/.test(t) && words.length <= 8) return true;
  if (words.length < 3 && !/[.!?]$/.test(t)) return true;
  return false;
}

/** True when this turn asked for speech / an answer (not Fight / Look / Wait). */
export function playerAskedSpeech(playerInput: string): boolean {
  const t = (playerInput ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return false;
  if (/\?/.test(t)) return true;
  if (/^(?:talk(?:\s+to)?|speak(?:\s+to)?|ask|Follow up with)\b/i.test(t)) return true;
  if (/\b(?:ask(?:ing)?|tell(?:ing)?|shout(?:ing)?|yell(?:ing)?|whisper(?:ing)?|call(?:ing)?\s+out|greet(?:ing)?)\b/i.test(t)) {
    return true;
  }
  if (/["\u201c]/.test(t)) return true;
  return false;
}

/** Compact key for "same action + same engine result" demotion (pads only; free text never rejected). */
export function actResultKey(playerInput: string, engineResult: string): string {
  const act = (playerInput ?? '')
    .toLowerCase()
    .replace(/[…]|\.{3}/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const res = (engineResult ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  if (!act) return '';
  return `${act}|${res}`;
}

/**
 * T10WARDEN2 Warden v2 — one deterministic last-step on final prose (no model call).
 * Extends semanticLoopDetector (existing recycle owner): (a) drop ambient/NPC lines already
 * used in the last ~5 turns (including short ambience that collage ≥8 missed), (b) drop bare
 * quote fragments, (c) drop nobody-to-answer when the turn asked no question / fight just settled.
 * Never edits the player's input. Keeps engine facts (rolls / receipts stay elsewhere).
 * playerAsksRepeat / playerAsksContinuation: refrain lines the player asked for are kept.
 */
export function guardFinalProse(
  draft: string,
  recentGmBeats: string[],
  playerInput: string,
  opts?: {
    actor?: string;
    isThisTurnsEvent?: (sentence: string) => boolean;
    fightSettled?: boolean;
    minKeep?: number;
    /** True when quoted words are a typed speech line (speaker_tok) whose speaker the speech strip kept. */
    isTypedSpeech?: (quoted: string) => boolean;
  }
): { text: string; dropped: string[] } {
  const body = (draft ?? '').replace(/\s+/g, ' ').trim();
  if (!body) return { text: draft, dropped: [] };
  const keepRefrain = playerAsksRepeat(playerInput) || playerAsksContinuation(playerInput);
  const minKeep = opts?.minKeep ?? 1;
  const isEvent = opts?.isThisTurnsEvent ?? (() => false);
  const isTypedSpeech = opts?.isTypedSpeech ?? (() => false);
  const isBareStub = (quoted: string) => isBareQuoteFragment(quoted) && !isTypedSpeech(quoted);
  const dropped: string[] = [];
  let next = body;

  // (c) nobody-to-answer without a question, or right after a settled fight.
  if (!keepRefrain && (!playerAskedSpeech(playerInput) || opts?.fightSettled)) {
    const stripped = next.replace(NOBODY_ANSWER_RE, ' ').replace(/\s+/g, ' ').trim();
    if (stripped !== next) {
      dropped.push('No one was there to answer.');
      next = stripped;
    }
  }

  // (b) bare quote fragments — drop the whole attribution sentence.
  if (!keepRefrain) {
    const sentences = splitStorySentences(next);
    const keptFrag: string[] = [];
    for (const s of sentences) {
      SAID_QUOTE_RE.lastIndex = 0;
      let frag = false;
      let m: RegExpExecArray | null;
      while ((m = SAID_QUOTE_RE.exec(s)) != null) {
        if (isBareStub(m[2] ?? '')) {
          frag = true;
          break;
        }
      }
      // Also catch trailing `"…," Name said` with a fragment.
      if (!frag) {
        const trail = s.match(/["\u201c]([^"\u201d]+)["\u201d]\s*,?\s*(?:[A-Z][\w'-]*(?:\s+[A-Z][\w'-]*){0,3})\s+said/i);
        if (trail && isBareStub(trail[1] ?? '')) frag = true;
      }
      if (frag && !isEvent(s)) {
        dropped.push(s);
        continue;
      }
      keptFrag.push(s);
    }
    if (keptFrag.length >= minKeep || keptFrag.length === sentences.length) {
      next = keptFrag.join(' ').replace(/\s+/g, ' ').trim();
    }
  }

  // (a) ambient / NPC line already used in last ~5 — short lines included (collage needs ≥8).
  if (!keepRefrain) {
    const window = (recentGmBeats ?? []).filter((b) => String(b ?? '').trim()).slice(-WARDEN_V2_LOOKBACK);
    const prior = window.flatMap((b) => splitStorySentences(b));
    const priorKeys = new Set(
      prior.map((p) => normalizeProseTokens(p).join(' ')).filter((k) => k.split(' ').length >= 4)
    );
    const priorQuotes = recentQuoteKeys(window);
    const recycled = trimRecycledSentences(next, window, minKeep, isEvent, opts?.actor);
    next = recycled.text;
    dropped.push(...recycled.dropped);

    const sentences = splitStorySentences(next);
    const keptShort: string[] = [];
    for (const s of sentences) {
      if (isEvent(s)) {
        keptShort.push(s);
        continue;
      }
      const key = normalizeProseTokens(s).join(' ');
      const shortReprint =
        key.split(' ').length >= 4
        && key.split(' ').length < 8
        && priorKeys.has(key);
      let quoteHit = false;
      for (const m of s.matchAll(QUOTE_SPAN_RE)) {
        if (priorQuotes.has(quoteKey(m[1] ?? ''))) {
          quoteHit = true;
          break;
        }
      }
      if ((shortReprint || quoteHit) && sentences.length > minKeep) {
        dropped.push(s);
        continue;
      }
      keptShort.push(s);
    }
    if (keptShort.length >= minKeep) {
      next = keptShort.join(' ').replace(/\s+/g, ' ').trim();
    }
  }

  return { text: next || body, dropped: [...new Set(dropped)] };
}
