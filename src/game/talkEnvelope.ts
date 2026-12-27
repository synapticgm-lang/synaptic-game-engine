/**
 * Batch 12f — Manus option 1 (talk-only E path).
 * Compact addressee envelope for callGm. Does not write A–D. No SNAPSHOT/CRAFT.
 */
import type { GameState, NarrativePerspective } from './types';
import { sealedCastNames } from './beatContract';
import { formatWriterFacingEvent, type CompletedEventPacket } from './completedEventPacket';
import { hasMetBefore } from './npcMemory';
import {
  hallTalkAsksRefuse,
  hallTalkAsksWant,
  hallTalkAsksWho,
  openingCastNames,
  openingSpokenIdentityQuote,
  shortCardCost,
  shortCardOffer,
  shortCardWant,
  shouldStitchOpeningContinue,
} from './openingEstablishment';
import { shouldUseSilentMudTurn } from './freeMudPresentation';
import { resolveLitRpgFolkStamp } from '@/data/quests/litrpgMainSpines';
import { authoredTopicForState } from './manusTopicBanks';
import { isOpeningCastSpeaker } from './spokenAnswer';
import { prosePlaceName, UNDERWAY_HERE } from './locationName';
import { splitProseSentences } from './proseSentences';
import { livingHostileRoster } from './hostileRoster';
import { isInternalMemoryNote } from './npcRecords';

type SpokenAnswerLine = { speaker: string; words: string };

export type ResponsePath = 'A' | 'B' | 'C' | 'D' | 'E';
export type WriterOutcome = 'accepted' | 'retry' | 'fallback';

function clip(raw: string, max: number): string {
  const t = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  return t.length > max ? `${t.slice(0, max - 1).trim()}…` : t;
}

function livingCast(state: GameState): string[] {
  const kill = state.sceneFacts?.lastKill?.name?.toLowerCase();
  // The card's own person (the innkeep) on the ledger's present list can answer, named or not.
  const cardCast = openingCastNames(state).map((c) => c.toLowerCase());
  const here = (state.sceneFacts?.present ?? []).filter(
    (n) => typeof n === 'string' && cardCast.includes(n.trim().toLowerCase())
  );
  const cast = [...sealedCastNames(state)];
  for (const n of here) {
    if (!cast.some((c) => c.toLowerCase() === n.toLowerCase())) cast.push(n);
  }
  return cast.filter((n) => {
    const low = n.toLowerCase();
    return !kill || (low !== kill && !kill.includes(low));
  });
}

/** Named person in the line if they are on the living ledger. An absent addressee is never replaced by a bystander. */
export function addressedCastName(state: GameState, playerInput: string): string {
  const want = (playerInput ?? '').toLowerCase();
  const cast = livingCast(state);
  const named = cast.find((n) => {
    const low = n.toLowerCase();
    return want.includes(low) || want.includes(low.split(/\s+/).pop() ?? '___');
  });
  if (named) return named;
  const asked = (playerInput ?? '').match(/\b(?:ask|talk to|speak to)\s+(?:the\s+)?([A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)?)/);
  if (asked?.[1]) return '';
  if (cast.length === 1) return cast[0] ?? '';
  return '';
}

function bystandersOf(state: GameState, addressed: string): string[] {
  const skip = addressed.trim().toLowerCase();
  return livingCast(state).filter((n) => n.toLowerCase() !== skip);
}

function stanceOf(state: GameState, who: string): string {
  const mem = (state.npcMemories ?? []).find((m) => m.npcName.toLowerCase() === who.toLowerCase());
  return (mem?.disposition ?? mem?.sheet?.job ?? 'neutral').toString();
}

function identityHay(state: GameState): string {
  return [
    state.openingEstablishment?.pickedHookFallback,
    state.openingEstablishment?.pickedHook,
    state.currentLocation,
  ]
    .filter(Boolean)
    .join(' ');
}

/** Card/ledger line the addressee already owns — never invent a deal. */
export function legalAddresseeFact(state: GameState, playerInput: string): string {
  const who = addressedCastName(state, playerInput);
  const quote = openingSpokenIdentityQuote(who, {
    location: state.currentLocation,
    engineMode: state.engineMode,
    hay: identityHay(state),
    stamp: resolveLitRpgFolkStamp(state),
    state,
  });
  if (hallTalkAsksWho(playerInput)) return clip(quote, 180);
  const topic = authoredTopicForState(state, who, playerInput);
  if (who && !isOpeningCastSpeaker(state, who)) return clip(topic, 180);
  if (hallTalkAsksWant(playerInput)) {
    return clip([shortCardWant(state), shortCardOffer(state)].filter(Boolean).join(' '), 180);
  }
  if (hallTalkAsksRefuse(playerInput)) return clip(shortCardCost(state), 180);
  return clip([shortCardWant(state), shortCardOffer(state)].filter(Boolean).join(' ') || topic || quote, 180);
}

export function classifyResponsePath(opts: {
  state: GameState;
  playerInput: string;
  subscriptionTier?: string;
  freeOpeningTurn?: boolean;
}): ResponsePath {
  const { state, playerInput } = opts;
  const complete = state.openingEstablishment?.complete === true;
  const sceneWritten = state.openingEstablishment?.sceneWritten === true;
  // 13b — C/D only if a skip gate still fires. After page 1 both gates are off → E.
  if (shouldStitchOpeningContinue(state, playerInput)) {
    return complete ? 'C' : 'B';
  }
  if (
    shouldUseSilentMudTurn({
      subscriptionTier: opts.subscriptionTier,
      openingComplete: complete,
      freeOpeningTurn: opts.freeOpeningTurn,
      playerInput,
    })
  ) {
    return 'D';
  }
  if (!sceneWritten && !complete) return 'A';
  return 'E';
}

export function buildTalkEnvelope(
  state: GameState,
  playerInput: string,
  packet: CompletedEventPacket
): string {
  // A parley is spoken to the foe the engine resolved, not to whoever is first on the cast list.
  const settled = packet.settledTurn;
  const lookBackReply = settled?.kind === 'status-read' && !!settled.speech?.addressee && !settled.speech.missingRecipients;
  if (settled && settled.kind !== 'talk' && settled.kind !== 'ask' && settled.kind !== 'offer' && !lookBackReply) return '';
  if (settled?.speech?.missingRecipients) return '';
  const foe = packet.verb === 'parleyed' ? (packet.target ?? '').trim() : '';
  const who = settled?.speech?.addressee || foe || addressedCastName(state, playerInput);
  const met = !foe && !!who && hasMetBefore(state, who);
  const fact = foe ? '' : legalAddresseeFact(state, playerInput);
  const askedAgain = /\b(?:again|repeat|remind me|one more time)\b/i.test(playerInput ?? '');
  const told = !!fact && !askedAgain && priorGmHay(state).includes(fact.slice(0, 40).toLowerCase());
  const beats = packet.infoSheet ? [] : (packet.recentBeats ?? []).slice(-2).map((b) => `- ${clip(b, 220)}`);
  const bystanders = who ? bystandersOf(state, who) : livingCast(state);
  const stance = who ? stanceOf(state, who) : '';
  const answers = (settled?.speech?.answers ?? []).map((row) => {
    if (row.kind !== 'open') return `${row.respondent}: ${row.fact}`;
    const context = (row.context ?? '').trim();
    const boundary = (row.boundary ?? '').trim();
    return `${row.respondent}: open in-character reply${context ? `. Context: ${context}` : ''}${boundary ? `. Do not invent: ${boundary}` : ''}`;
  }).join(' ');
  return [
    'TURN RECORD',
    `PLAYER ATTEMPT: ${clip(playerInput, 240) || '(empty)'}`,
    `ADDRESSEE: ${who || 'no named speaker on the ledger'}`,
    who && stance ? `STANCE: ${stance}` : '',
    `BYSTANDERS: ${bystanders.length ? bystanders.join(', ') : '(none)'}`,
    answers ? `SETTLED ANSWER: ${answers}` : '',
    'addressedNpcMustRespond: true',
    'spoken answer: the addressee answers in their own words.',
    settled?.outcome === 'refusal' ? 'OUTCOME: refused' : '',
    met ? `ALREADY MET: ${who}` : '',
    told ? `ALREADY TOLD: ${fact}` : fact ? `KNOWN CARD: ${fact}` : '',
    ...(packet.infoSheet ? [] : beats),
    `SPEAKER: only ${who || 'the addressed person'} may answer. A bystander does not answer for them.`,
  ].filter(Boolean).join('\n');
}

function priorGmBodies(state: GameState): Set<string> {
  return new Set(
    (state.log ?? [])
      .filter((e) => e.role === 'gm')
      .map((e) => String(e.content ?? '').replace(/\s+/g, ' ').trim().toLowerCase())
  );
}

function priorGmHay(state: GameState): string {
  return [...priorGmBodies(state)].join(' ');
}

function escapeName(name: string): string {
  return name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function pageNamesSpeaker(text: string, who: string): boolean {
  const bare = (text ?? '').replace(/["“][^"”]*["”]/g, ' ');
  if (!who.trim() || !bare.trim()) return false;
  if (new RegExp(`\\b${escapeName(who)}\\b`, 'i').test(bare)) return true;
  const parts = who.split(/\s+/).filter((word) => word.length >= 3);
  return parts.length > 1 && parts.some((word) => new RegExp(`\\b${escapeName(word)}\\b`, 'i').test(bare));
}

/** Quotes already painted on the page, kept only when that addressee owns the said-tag. */
function quotesSpokenBy(prose: string, who: string): string[] {
  const text = (prose ?? '').replace(/\s+/g, ' ').trim();
  if (!text || !who.trim()) return [];
  const sentences = splitProseSentences(text);
  const pageNamed = pageNamesSpeaker(text, who);
  const quotesOf = (sentence: string) => [
    ...sentence.matchAll(/["“]([^"”]{2,})["”]/g),
    ...sentence.matchAll(/'([^']{2,})'/g),
  ].map((match) => match[1] ?? '').filter(Boolean);
  const saidTag = (sentence: string) => /\b(?:said|asked|replied|answered)\b/i.test(sentence.replace(/["“][^"”]*["”]|'[^']*'/g, ' '));
  const out: string[] = [];
  for (let i = 0; i < sentences.length; i += 1) {
    const sentence = sentences[i] ?? '';
    const quotes = quotesOf(sentence);
    if (!quotes.length) continue;
    const bare = sentence.replace(/["“][^"”]*["”]/g, ' ');
    const prev = sentences[i - 1] ?? '';
    const pronoun = /\b(?:he|she|they)\s+(?:said|asked|replied|answered)\b/i.test(bare);
    if (!(pageNamesSpeaker(bare, who) || pageNamesSpeaker(prev, who) || (pronoun && pageNamed))) continue;
    out.push(...quotes);
    // A said-tag often closes the first quote; the next quoted sentence is the same utterance.
    while (i + 1 < sentences.length && quotesOf(sentences[i + 1] ?? '').length && !saidTag(sentences[i + 1] ?? '')) {
      i += 1;
      out.push(...quotesOf(sentences[i] ?? ''));
    }
  }
  return out;
}

/** The engine's placeholder reply. It fills a page; it never answers the player. */
export function isListeningStub(text: string): boolean {
  return /(?:^|["“'])\s*I am listening\.?\s*(?:["”']|$)/i.test((text ?? '').trim());
}

function knowledgeLimited(text: string): boolean {
  return /\b(?:does not know|do not know|cannot say|can't say|don't know|not sure|have not|haven't|no established)\b/i.test(text);
}

const COUNT_WORDS: Record<string, number> = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};

function spokenCounts(text: string): number[] {
  const out: number[] = [];
  for (const match of text.toLowerCase().matchAll(/\b(\d+|two|three|four|five|six|seven|eight|nine|ten)\b/g)) {
    const raw = match[1] ?? '';
    out.push(/^\d+$/.test(raw) ? Number(raw) : (COUNT_WORDS[raw] ?? 0));
  }
  return out.filter((n) => n > 0);
}

/** A spoken quantity that names a different amount than the settled record. */
function contradictsSettledFact(text: string, answer: { fact?: string; context?: string }): boolean {
  const authorized = `${answer.fact ?? ''} ${answer.context ?? ''}`;
  const allowed = new Set(spokenCounts(authorized));
  if (!allowed.size) return false;
  const said = spokenCounts(text);
  if (!said.length) return false;
  const priced = /\b(?:coin|price|cost|iron|coal)\b/i.test(text) && /\b(?:coin|price|cost|iron|coal)\b/i.test(authorized);
  if (!priced) return false;
  return said.some((n) => !allowed.has(n));
}

function disclosesLimitedFact(text: string, answer: { boundary?: string; context?: string }): boolean {
  if (!answer.boundary || knowledgeLimited(text)) return false;
  const parts = (answer.context ?? '').split(';').map((part) => part.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const limited = parts.some((part) => /\b(?:does not know|do not know|cannot say|can't say)\b/i.test(part));
  if (!limited) return false;
  const said = text.toLowerCase();
  return parts.some((part) => {
    if (part.length < 8 || /\b(?:does not know|do not know|cannot say|can't say)\b/i.test(part)) return false;
    if (/^(?:neutral|friendly|unknown|hostile|wary|unfriendly)$/i.test(part)) return false;
    return said.includes(part.toLowerCase().replace(/\.$/, ''));
  });
}

function answerRealized(hay: string, answer: { kind: string; fact: string; subject: string; boundary?: string; context?: string; respondent?: string }): boolean {
  const text = hay.replace(/\s+/g, ' ').trim();
  if (!text || isListeningStub(text)) return false;
  if (contradictsSettledFact(text, answer)) return false;
  if (answer.kind === 'open') {
    if (disclosesLimitedFact(text, answer)) return false;
    return text.length >= 4;
  }
  const quoted = answer.fact.match(/"([^"]+)"/)?.[1];
  if (quoted && text.toLowerCase().includes(quoted.toLowerCase().replace(/\.$/, ''))) return true;
  if (answer.kind === 'does_not_know' || knowledgeLimited(answer.fact ?? '')) {
    return knowledgeLimited(text);
  }
  if (answer.kind === 'refuses' || answer.kind === 'declines') return /\b(?:refus|declin|will not|won't)\w*\b/i.test(text);
  if (answer.kind === 'no_living_respondent') return /\b(?:no living|nobody|not here|no one)\b/i.test(text);
  if (answer.kind === 'conditional' || answer.kind === 'accepts') {
    // A coherent in-character reply covers a settled offer. Echoing the ledger line is not required.
    // A refusal still fails a settled acceptance.
    if (/\b(?:will not|won't|cannot|can't|refuse|declin|not now|not here|not today)\w*\b/i.test(text) || /^(?:no|nope)\b/i.test(text)) return false;
    if (text.length >= 12 && !/^i am listening\.?$/i.test(text)) return true;
  }
  if (answer.kind === 'conditional' || answer.kind === 'accepts' || answer.kind === 'known_fact' || !answer.fact) {
    const spokenFact = (answer.fact ?? '').match(/"([^"]+)"/)?.[1] ?? (answer.fact ?? '').match(/'([^']+)'/)?.[1] ?? answer.fact ?? '';
    const factWords = spokenFact.toLowerCase().match(/[a-z]{4,}/g) ?? [];
    const distinctive = factWords.filter((word) => !/^(?:said|that|this|with|from|have|will|they|them)$/.test(word));
    if (distinctive.length >= 1) {
      const hits = distinctive.filter((word) => text.toLowerCase().includes(word)).length;
      return hits >= Math.min(2, distinctive.length);
    }
    return false;
  }
  const words = answer.subject.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length >= 4);
  return words.length === 0 || words.some((word) => text.toLowerCase().includes(word));
}

/** Typed spoken lines from the settled addressee must realize every settled answer. */
export function spokenLinesCoverObligations(
  speech: readonly SpokenAnswerLine[] | undefined,
  packet: CompletedEventPacket,
  prose?: string,
): boolean {
  const answers = packet.settledTurn?.speech?.answers ?? [];
  if (!answers.length) return true;
  const who = (packet.settledTurn?.speech?.addressee ?? '').trim().toLowerCase();
  if (!who && answers.some((row) => row.kind === 'no_living_respondent')) return true;
  if (!who) return false;
  const page = (prose ?? '').replace(/\s+/g, ' ').trim();
  const openOnly = answers.every((row) => row.kind === 'open');
  if (!openOnly && answers.every((row) => {
    const fact = (row.fact ?? '').replace(/\s+/g, ' ').trim();
    return !!fact && page.toLowerCase().includes(fact.replace(/\.$/, '').toLowerCase());
  })) return true;
  const lines = (speech ?? []).filter((row) => (row.speaker ?? '').trim().toLowerCase() === who);
  // Token beats often put the quote inside a react line, so typed speech can be empty
  // while the painted page already holds the addressed reply.
  const quoted = lines.length ? lines.map((row) => row.words) : quotesSpokenBy(prose ?? '', who);
  const answeredStub = openOnly && new RegExp(`\\b${who.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} (?:answered|gave an answer)\\b`, 'i').test(page);
  if (!quoted.length) return answeredStub;
  const hay = quoted.join(' ').replace(/\s+/g, ' ').trim();
  if (!hay) return answeredStub;
  return answers.every((row) => {
    if (answerRealized(hay, row)) return true;
    if (row.kind === 'open') return false;
    const fact = (row.fact ?? '').replace(/\.$/, '').trim().toLowerCase();
    return !!fact && hay.toLowerCase().includes(fact);
  });
}

function recordLikeFact(line: string): boolean {
  return /gave nothing away|regards\s+\w+\s+as\s+|;\s*together\s+\d+\s+coin|\b(?:iron|coal)\s+\d+\b/i.test(line);
}

function openEngineLine(state: GameState, row: { respondent: string; context?: string }): string {
  const fact = (state.npcMemories ?? [])
    .find((mem) => mem.npcName.toLowerCase() === row.respondent.trim().toLowerCase())
    ?.facts?.map((line) => (line ?? '').replace(/\s+/g, ' ').trim())
    .find((line) => line && !isInternalMemoryNote(line) && !/^Insight read:/i.test(line) && !/^manner:/i.test(line) && !/^met on the road\.?$/i.test(line) && !recordLikeFact(line));
  if (fact) return `${row.respondent} said, "${fact.replace(/\.$/, '')}."`;
  const contextFact = (row.context ?? '')
    .split(';')
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .find((part) => part.length >= 8 && !/^(?:neutral|friendly|unknown|hostile|wary|unfriendly)$/i.test(part) && !recordLikeFact(part) && part.toLowerCase() !== (state.currentLocation ?? '').trim().toLowerCase());
  if (contextFact) return `${row.respondent} said, "${contextFact.replace(/\.$/, '')}."`;
  return `${row.respondent} said, "I am listening."`;
}

/** Engine-owned page used only after writer retries fail closed. */
export function engineOwnedWriterPage(state: GameState, packet: CompletedEventPacket): string {
  const record = packet.settledTurn;
  const answers = record?.speech?.answers ?? [];
  const place = prosePlaceName(state);
  const actor = (state.character?.name ?? 'Jax').trim() || 'Jax';
  const slots = [
    ...(record?.pageSlots ?? []),
    ...(record?.required ?? []),
    ...answers.map((row) => row.kind === 'open' ? openEngineLine(state, row) : row.fact),
  ].map((row) => row.replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (!slots.length && record?.fact) slots.push(record.fact.replace(/\s+/g, ' ').trim());
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const slot of slots) {
    const key = slot.toLowerCase();
    if (seen.has(key)) continue;
    if (slot.toLowerCase().includes(UNDERWAY_HERE.toLowerCase())) continue;
    seen.add(key);
    unique.push(/[.!?]"?$/.test(slot) ? slot : `${slot}.`);
  }
  const hostiles = livingHostileRoster(state);
  if (hostiles.length && record?.kind === 'attack' && !unique.some((slot) => hostiles.some((name) => slot.toLowerCase().includes(name.toLowerCase())))) {
    unique.push(`${actor} faced ${hostiles.join(' and ')}.`);
  }
  const loot = (packet.loot ?? []).map((name) => name.trim()).filter(Boolean);
  if (loot.length && !loot.every((name) => unique.join(' ').toLowerCase().includes(name.toLowerCase()))) {
    unique.push(`${actor} took ${loot.join(', ')}.`);
  }
  const body = unique.join(' ')
    .replace(/\breading_people\b/gi, 'Reading people')
    .replace(/\binformant\b/gi, '')
    .replace(/Manner:\s*\w+\.?/gi, '')
    .replace(new RegExp(UNDERWAY_HERE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), place)
    .replace(/\.{2,}/g, '.')
    .replace(/\s+/g, ' ')
    .trim();
  let page = body;
  if (page && !/[.!?]"?$/.test(page)) page = `${page}.`;
  page = page.replace(/\.{2,}/g, '.').replace(/\s+/g, ' ').trim();
  if (page) return page;
  const answersLeft = record?.speech?.answers ?? [];
  if (answersLeft.length && record?.speech?.addressee) {
    const row = answersLeft[0]!;
    return row.kind === 'open' ? openEngineLine(state, row) : (row.fact || '').trim();
  }
  return '';
}

export function formatTalkWriterFacing(
  packet: CompletedEventPacket,
  state: GameState,
  opts?: { stricter?: boolean; perspective?: NarrativePerspective }
): string {
  const speech = packet.settledTurn?.kind === 'talk' || packet.settledTurn?.kind === 'ask' || packet.settledTurn?.kind === 'offer'
    || (packet.settledTurn?.kind === 'status-read' && !!packet.settledTurn.speech?.addressee);
  const spoke = speech && (packet.outcome === 'spoke' || packet.verb === 'spoke' || packet.settledTurn?.outcome === 'refusal' || packet.settledTurn?.kind === 'status-read');
  const talkContext =
    (packet.talkContext ?? '').trim() || (spoke ? buildTalkEnvelope(state, packet.playerAction, packet) : '');
  const stamped = talkContext ? { ...packet, talkContext } : packet;
  return formatWriterFacingEvent(stamped, opts);
}

export function tallyResponsePaths(
  turns: Array<{ responsePath?: ResponsePath; writerOutcome?: WriterOutcome }>
): {
  A: number;
  B: number;
  C: number;
  D: number;
  E: number;
  E_accepted: number;
  E_retry: number;
  E_fallback: number;
} {
  const out = {
    A: 0,
    B: 0,
    C: 0,
    D: 0,
    E: 0,
    E_accepted: 0,
    E_retry: 0,
    E_fallback: 0,
  };
  for (const t of turns) {
    const p = t.responsePath;
    if (p === 'A' || p === 'B' || p === 'C' || p === 'D' || p === 'E') out[p] += 1;
    if (p === 'E') {
      if (t.writerOutcome === 'accepted') out.E_accepted += 1;
      if (t.writerOutcome === 'retry') out.E_retry += 1;
      if (t.writerOutcome === 'fallback') out.E_fallback += 1;
    }
  }
  return out;
}
