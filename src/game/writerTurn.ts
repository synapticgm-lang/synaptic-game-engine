/** Writer turn: first draft is the beat; blocking problems get one rewrite in runWriterTurnWithFightRetry. */
import { renderRepairRequest, type GmRepairPayload } from './gmSideRequests';
import { openingCastFacts } from './npcSheet';
import type { GameState } from './types';
import { searchFoundOf, type FactSheet } from './factSheet';
import { givePcTheirQuote, parsePlayerIntent, stripUnauthorizedNpcSpeech, typedQuoteSpeaker, type PlayerIntent, type PresentSpeaker } from './intentParser';
import type { CompletedEventPacket, TokenUseRef } from './completedEventPacket';
import { composeSettledPage, composedPageHasRequiredParts, sealSettledTurn, settledTurnRetiresOutcomeRewrite } from './turnPrimaryEvent';
import { storyHasBody } from './turnAsk';
import {
  formatRefEnumForWriter,
  isAlreadyShownStoryReprint,
  isUnaskedCombatClose,
  resolveActionIdFromState,
  TABLETOP_BEAT_WORDS,
  proseInventsEmptyCrowd,
  proseInventsUngroundedCraft,
  prosePraisesUngroundedCraft,
  proseBreaksMechanicalTruth,
  proseErasesHostiles,
  proseReversesTravel,
  inventedPersonName,
  scrubInventedPersonNames,
  polishStoryJoins,
  isInternalMemoryNote,
  stripGeneratorTags,
  travelEnds,
  tokenUseMatchesClass,
  unboundFoundLootIds,
  verbFromActionId,
  type LedgerRef,
} from './completedEventPacket';
import { acceptTokenOrLedgerStory, adjacentSentenceEcho, alreadySaidLines, aliasTagLeak, cleanDanglingConnectorFragment, cleanPlaceEchoes, collapseDoubledSurname, commonNounUsedAsPerson, danglingConnectorFragment, dedupeAdjacentSentenceEcho, dropLowercaseFragments, exactBracketEcho, extractJsonObjects, hasInvalidLedgerRef, isCompleteStoryPage, looksLikeProtocolResidue, looksLikeTokenJson, lowercaseAfterStop, metaGameLeak, missingSpaceAfterStop, npcReplacedPlayerActor, placeEchoLeak, placeNamesOf, placeUsedAsPerson, plainLineFactProblem, realizeEnglishItemNouns, refEnumOf, repairMissingSpaceAfterStop, repeatsSaid, storySentences, stripAliasTags, stripStrayAtWords, unauthorizedForeignScript, type DroppedLine, type SpokenLine, type TokenAcceptPath, type TypedQuote } from './tokenProse';
import { decodeCompleteWireBeat, readWireBeat } from './tokenBeatSchema';
import { engineOwnedWriterPage, spokenLinesCoverObligations } from './talkEnvelope';
import { recordPublicationTrace, type PublicationSource } from './publicationTrace';
import { proseClaimsUngroundedWork } from './claimedWork';
import { debugLogger } from './debugLogger';
import { mintQuoteId } from './sceneBlock';
import { polishMentions } from './mentionVariety';
import { isTalkTurn, unresolvedActionReason } from './actionResolution';
import {
  classifyBeatCommit,
  ignoresTerminalFight,
  missingFightFacts,
  sentenceGateProblem,
  sentenceGateProblems,
  TERMINAL_FIGHT_PROBLEM,
  withMissingFightFacts,
} from './beatCommitGate';
import { terminalFightOutcome, terminalOutcomeSentence } from './engineResult';
import { narratesPcInThirdPerson, pcPov, pcStorySubject } from './narrativePov';
import { dropsFightRoll } from './engineFactGate';
import { escRe } from './engineFactPatterns';
import { splitProseSentences } from './proseSentences';
import { staleLocationRepairNote } from './sceneContextTail';
import { exitRepairFact } from './exitCount';
import { isNearClone, isSameBeat } from './beatFingerprint';
import {
  detectAtmosphereReprint,
  detectLeadingCollage,
  detectSameRoomEssayHard,
  guardFinalProse,
  playerAsksContinuation,
  playerAsksRepeat,
  recentGmBeatTexts,
  recycledSentencesIn,
  shouldRetryUnaskedCollage,
  trimRecycledSentences,
  trimSameBeatRestatements,
} from './semanticLoopDetector';
import { stripActionTags, stripChoiceList } from './parser';
import type { WriterRawIssue } from './openRouterChat';
import { isOpeningCastSpeaker, stripSpeakerSilence, type SpokenAnswer } from './spokenAnswer';
import { authoredTopicsFor } from './manusTopicBanks';
import { openingCastNames, shortCardWant } from './openingEstablishment';
import { isOfferRefuseLine } from './openingOffer';
import { scrubOpeningTurnProse } from './openingCatalogGuard';
import { roadMeetingOpenerLines, writerEngineResult } from './travelJourney';
import { engineFactForRepair } from './writerCueLines';
import { isGiverName } from './questGiver';
import { actionVerb, objectWords, stemHit } from './chipRules';
import { checkPlayCrimes, openingRestatesPlayerAct } from './turnCheck';
import { chipAddressee, mentionsName, peopleHere } from './chipLegality';
import { isCrowdFillerToken } from './chromeAuthority';
import { proseBreaksWriterContract, validateWriterOutput, type WriterQuestProposal } from './writerContract';
const DROPPED_ROLL_PROBLEM = 'The engine rolled hits on you this round: show each hit that landed.';
export type WriterDraft = {
  prose: string;
  path: TokenAcceptPath | 'plain';
  refs?: TokenUseRef[];
  /** Token JSON drafts only: the accepted speech lines. */
  speech?: SpokenLine[];
  /** Token JSON drafts only: each quote whose speaker the writer typed. */
  quotes?: TypedQuote[];
  /** Lines the token line gate dropped; they go into the turn's one repair request. */
  dropped?: DroppedLine[];
  /** Typed side-job proposals from the writer contract (never the main quest). */
  proposals?: WriterQuestProposal[];
};
export type WriterTurnOutcome = 'accepted' | 'empty' | 'fallback';
export type WriterTurnResult = WriterDraft & {
  outcome: WriterTurnOutcome;
  /** 29z9 — who / want / where: whether the addressee's own words are on the page, and where they came from. */
  spoken?: SpokenAnswer;
  /** First-draft problems (blocking ones may get one rewrite). */
  problems: string[];
  /** Problems left after trims / rewrite / fallback. */
  remaining: string[];
  firstDraft: string;
  repairs?: SentenceRepair[];
  answerRepair?: SentenceRepair;
  /** RC-R1 — fight outcome on STATUS combat log, not prose. */
  outcomeShown?: 'engine';
  combatLog?: string;
};
/** Fight omit + RC-N3 blocking-draft rewrite / fallback. */
export type WriterTurnRetryResult = WriterTurnResult & {
  fightRetry?: 'retried' | 'added' | 'painted';
  draftRetry?: 'retried' | 'painted';
  fightDraft?: string;
};
/** One gate-rejected sentence and what the repair did with it. */
export type SentenceRepair = {
  sentence: string;
  flag: string;
  fact: string;
  repaired?: string;
  bug?: string;
  reply?: string;
};
export type DraftCheck = {
  state: GameState;
  playerInput: string;
  intent: PlayerIntent;
  engineFact: string;
  previousGm: string;
  /** State before this turn's commits. Mechanical truth is the delta from this snapshot. */
  priorState?: GameState;
  /** Speech that survived rendering and cleanup. Coverage reads this, not discarded lines. */
  speech?: readonly { speaker: string; words: string }[];
};
/** Render a raw writer reply (token JSON or plain text) to player prose; '' when nothing usable. */
function logWriterReject(raw: string, reason: string): void {
  debugLogger.record('WRITER_REJECT', `Writer draft rejected: ${reason}`, {
    reason,
    raw: (raw ?? '').slice(0, 2000),
  });
}

export function renderWriterDraft(raw: string, state: GameState, packet?: CompletedEventPacket, opts?: { partial?: boolean }): WriterDraft {
  if (!raw?.trim()) {
    logWriterReject(raw, 'empty-raw');
    return { prose: '', path: 'last-resort' };
  }
  const protocol = looksLikeProtocolResidue(raw) || looksLikeTokenJson(raw);
  if (protocol && !decodeCompleteWireBeat(raw)) {
    logWriterReject(raw, 'incomplete-wire-beat');
    return { prose: '', path: 'last-resort' };
  }
  // Brief 28 — one contract validator before accept; tags fail (no leak-strip).
  const contract = validateWriterOutput(raw, 'token_prose');
  if (!contract.ok && contract.issues.includes('prose-contract-break')) {
    logWriterReject(raw, 'raw-contract-break');
    return { prose: '', path: 'last-resort' };
  }
  const accepted = acceptTokenOrLedgerStory(raw, state, packet, {
    lenient: true,
    noLedgerFallback: true,
  });
  const acceptedProse = (accepted.prose ?? '').trim();
  const prose = realizeEnglishItemNouns(acceptedProse);
  debugLogger.record('WRITER_RENDER', 'Writer draft accepted', {
    turn: state.turn ?? 0,
    notes: accepted.notes,
    acceptedProse: acceptedProse.slice(0, 2000),
    speech: accepted.speech ?? [],
    dropped: accepted.dropped ?? [],
    inputLines: accepted.dropped ? (accepted.speech?.length ?? 0) + accepted.dropped.length : undefined,
  });
  if (!acceptedProse) {
    logWriterReject(raw, 'no-accepted-lines');
    return { prose: '', path: accepted.path };
  }
  if (!stripChoiceList(stripActionTags(prose)).trim()) {
    logWriterReject(raw, 'empty-after-strip');
    return { prose: '', path: accepted.path };
  }
  if (!isCompleteStoryPage(prose)) {
    logWriterReject(raw, 'incomplete-story-page');
    return { prose: '', path: accepted.path };
  }
  if (proseBreaksWriterContract(prose)) {
    logWriterReject(raw, 'painted-contract-break');
    return { prose: '', path: accepted.path };
  }
  if (hasInvalidLedgerRef(prose)) {
    logWriterReject(raw, 'invalid-ledger-ref');
    return { prose: '', path: accepted.path };
  }
  if (unauthorizedForeignScript(prose)) {
    logWriterReject(raw, 'foreign-script');
    return { prose: '', path: accepted.path };
  }
  void opts;
  const { refs, speech, quotes, dropped } = accepted;
  const stamped = stampSpeechQuoteIds(speech, state.turn ?? 0);
  const proposals = contract.proposals;
  return {
    prose,
    path: accepted.path,
    refs,
    ...(stamped ? { speech: stamped } : {}),
    ...(quotes?.length ? { quotes } : {}),
    ...(dropped ? { dropped } : {}),
    ...(proposals?.length ? { proposals } : {}),
  };
}

/** Present speakers with ledger ids for unauthorized-speech strip (brief 26). */
function presentSpeakersForStrip(state: GameState): PresentSpeaker[] {
  const names = [...peopleHere(state), ...openingCastNames(state)];
  const out: PresentSpeaker[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    const key = name.toLowerCase();
    if (!key || seen.has(key)) continue;
    if (out.some((s) => mentionsName(s.name, name) || mentionsName(name, s.name))) continue;
    seen.add(key);
    const mem = (state.npcMemories ?? []).find(
      (m) => m.npcName.toLowerCase() === key || mentionsName(m.npcName, name) || mentionsName(name, m.npcName),
    );
    out.push({
      id: mem?.npcId || `present:${key.replace(/[^a-z0-9]+/g, '-')}`,
      name,
    });
  }
  return out;
}

/** Attach quote ids to accepted speech lines once (turn record; no second store). */
export function stampSpeechQuoteIds(speech: SpokenLine[] | undefined, turn: number): SpokenLine[] | undefined {
  if (!speech?.length) return speech;
  return speech.map((line, i) => ({
    ...line,
    quoteId: (line.quoteId ?? '').trim() || mintQuoteId(line.speakerId || line.speaker, turn, i),
  }));
}
/**
 * Brief 51 — writer-facing Search commit: found-ids or found-nothing.
 * Empty when this turn did not commit a Search result.
 */
export function searchFoundWriterLine(state: Pick<GameState, 'sceneFacts'>): string | null {
  return searchFoundRecordLine(searchFoundOf(state));
}
/** The same line from the turn's frozen record (FactSheet.searchFound). */
function searchFoundRecordLine(found: FactSheet['searchFound']): string | null {
  if (!found) return null;
  return found.nothing || !found.ids.length ? 'FOUND: nothing' : `FOUND IDS: ${found.ids.join(', ')}`;
}

function unresolvedProblem(why: string, playerInput: string, engineFact: string): string {
  void playerInput;
  if (why === 'too short') return 'Too thin: write 4–6 full sentences.';
  if (why === 'engine result not stated') {
    // Instruction and content stay on separate lines so the model cannot echo a glued prompt as story.
    return `State the ENGINE RESULT plainly as already settled.\nENGINE RESULT: ${engineFact.slice(0, 240)}`;
  }
  if (why === 'speech, no reply' || why === 'asked person, no reply') return 'The addressed respondent did not answer.';
  if (why === 'question unanswered') return 'Answer the player\'s question directly.';
  const target = why.match(/^named target missing \((.+)\)$/)?.[1];
  if (target) return `Show the player acting on the ${target}.`;
  // T10ECHO — never hand the typed act back into a rewrite prompt.
  return `Resolve the player's action (already shown in UI; write the consequence) (${why}).`;
}
export type WriterDraftIssueCode =
  | 'empty'
  | 'truth'
  | 'roster'
  | 'missing-slot'
  | 'protocol'
  | 'safety'
  | 'grammar'
  | 'response'
  | 'work'
  | 'system';

export type WriterDraftIssue = { code: WriterDraftIssueCode; slot: string; detail: string; mandatory: boolean; severity: 'mandatory' | 'style' };

function issueFromDetail(detail: string): WriterDraftIssue {
  const grammar = /^(?:Malformed fragment|Missing space|Lowercase|Capital)/i.test(detail) || /full stop|punctuation|missing space/i.test(detail);
  const style = grammar || /^Too thin\b/i.test(detail);
  const code: WriterDraftIssueCode = grammar
    ? 'grammar'
    : /protocol|token|JSON|schema/i.test(detail)
      ? 'protocol'
      : /absent|speaker|roster|dead/i.test(detail)
        ? 'roster'
        : /settled response|obligation|answer/i.test(detail)
          ? 'response'
          : /crafted work|WORK RECORD/i.test(detail)
            ? 'work'
            : /System record|SYSTEM RECORD/i.test(detail)
              ? 'system'
              : /slot/i.test(detail)
                ? 'missing-slot'
                : /safety|rail|minor/i.test(detail)
                  ? 'safety'
                  : detail.startsWith('No usable')
                    ? 'empty'
                    : 'truth';
  return { code, slot: 'page', detail, mandatory: !style, severity: style ? 'style' : 'mandatory' };
}

/** One structured validator. Mandatory issues reject the page; grammar issues are repaired. */
export function validateWriterDraft(prose: string, check: DraftCheck): WriterDraftIssue[] {
  if (!(prose ?? '').trim()) {
    return [{ code: 'empty', slot: 'page', detail: 'No usable story came back.', mandatory: true, severity: 'mandatory' }];
  }
  const mapped = writerDraftProblems(prose, check).map(issueFromDetail);
  const packet = check.state.completedEvent;
  const answers = packet?.settledTurn?.speech?.answers ?? [];
  if (answers.length && !spokenLinesCoverObligations(check.speech, packet!, prose) && !mapped.some((issue) => issue.code === 'response')) {
    mapped.push({
      code: 'response',
      slot: packet?.settledTurn?.speech?.addressee ?? 'speech',
      detail: 'The addressed respondent did not answer.',
      mandatory: true,
      severity: 'mandatory',
    });
  }
  if (prosePraisesUngroundedCraft(check.state, prose) || proseClaimsUngroundedWork(check.state, check.playerInput, prose) || proseInventsUngroundedCraft(check.state, check.playerInput, prose)) {
    mapped.push({
      code: 'work',
      slot: 'work',
      detail: 'Claimed work is not on the craft record.',
      mandatory: true,
      severity: 'mandatory',
    });
  }
  if (proseCreditsUngroundedFeat(check.state, prose)) {
    mapped.push({
      code: 'truth',
      slot: 'feat',
      detail: 'The page credited a feat the turn did not record.',
      mandatory: true,
      severity: 'mandatory',
    });
  }
  const kind = packet?.settledTurn?.kind;
  if (kind && kind !== 'system-read' && kind !== 'stat-spend' && kind !== 'stat-refuse' && /\bSystem\b/i.test((prose ?? '').replace(/["“][^"”]*["”]/g, ' '))) {
    mapped.push({
      code: 'system',
      slot: 'system',
      detail: 'Scene narration announced a System record the turn did not settle as a read.',
      mandatory: true,
      severity: 'mandatory',
    });
  }
  const narrated = (prose ?? '').replace(/["“][^"”]*["”]/g, ' ');
  if (kind && kind !== 'system-read' && kind !== 'stat-spend' && kind !== 'stat-refuse' && /\b(?:interface online|window painted itself|behind (?:his|her|their|[A-Za-z][\w'’-]+'s) eyes)\b/i.test(narrated)) {
    mapped.push({
      code: 'system',
      slot: 'system',
      detail: 'Scene narration announced interface activity the turn did not settle as a read.',
      mandatory: true,
      severity: 'mandatory',
    });
  }
  const who = (packet?.settledTurn?.speech?.addressee ?? '').trim();
  if (who && spokenLinesCoverObligations(undefined, packet!, prose) && narratorDeniesSpokenReply(prose, who, addresseeAliases(check.state, who))) {
    mapped.push({
      code: 'response',
      slot: who,
      detail: 'The addressed respondent cannot both speak and be narrated as silent.',
      mandatory: true,
      severity: 'mandatory',
    });
  }
  return mapped;
}

/** A talk reply cannot credit the player with a feat the record does not hold. */
function proseCreditsUngroundedFeat(state: GameState, prose: string): boolean {
  const text = (prose ?? '').replace(/\s+/g, ' ').trim();
  if (!/\byou(?:'ve| have) (?:already )?(?:shown|proved)\b|\byou know how to\b/i.test(text)) return false;
  if (state.sceneFacts?.lastKill?.turn === state.turn) return false;
  if (state.lastCheckResult?.outcome === 'success') return false;
  if (state.craftAttempt?.succeeded) return false;
  return true;
}

/** Narrator denial of speech after the same respondent has already spoken. */
const SILENCE_DENIAL = /\b(?:said nothing(?:\s+at all)?(?:\s+\w+)?|did not answer(?:\s+at all)?|stayed silent|kept (?:silent|quiet)|gave nothing back|gave nothing away|gave no answer|offered no reply|no answer came|mouth stayed closed|kept (?:his|her|their) mouth shut|answer did not come)\b/i;

function respondentLabels(who: string, aliases: readonly string[] = []): string[] {
  const labels = [who, ...aliases, ...who.split(/\s+/)]
    .map((part) => part.trim())
    .filter((part) => part.length >= 3);
  return [...new Set(labels)];
}

function namesRespondent(text: string, who: string, aliases: readonly string[] = []): boolean {
  return respondentLabels(who, aliases).some((part) => new RegExp(`\\b${part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text));
}

function silenceSubject(text: string, who: string, aliases: readonly string[] = []): boolean {
  return namesRespondent(text, who, aliases) || /\b(?:he|she|they)\b/i.test(text);
}

/** Sentence-initial articles are not a different speaker. Other capitalized names still are. */
function silenceNamesOther(text: string, who: string, aliases: readonly string[] = []): boolean {
  const rest = text.replace(/^\s*(?:The|A|An)\b\s*/i, '');
  const names = rest.match(/\b[A-Z][a-z'’-]+\b/g) ?? [];
  return names.some((name) => !namesRespondent(name, who, aliases));
}

function narratorDeniesSpokenReply(prose: string, who: string, aliases: readonly string[] = []): boolean {
  const sentences = (prose ?? '').replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+/);
  let spoke = false;
  for (const sentence of sentences) {
    const quoted = /["“][^"”]{2,}["”]/.test(sentence) && /\b(?:said|answered|replied)\b/i.test(sentence.replace(/["“][^"”]*["”]/g, ' '));
    if (quoted && (namesRespondent(sentence, who, aliases) || spoke)) spoke = true;
    const narrated = sentence.replace(/["“][^"”]*["”]/g, ' ');
    if (spoke && SILENCE_DENIAL.test(narrated) && (silenceSubject(narrated, who, aliases) || !silenceNamesOther(narrated, who, aliases))) return true;
    if (!spoke && SILENCE_DENIAL.test(narrated) && silenceSubject(narrated, who, aliases)) {
      const later = sentences.slice(sentences.indexOf(sentence) + 1).join(' ');
      if (/["“][^"”]{2,}["”]/.test(later) && (namesRespondent(later, who, aliases) || /\b(?:said|answered|replied)\b/i.test(later))) return true;
    }
  }
  return false;
}

export function dropSilenceBesideSpeech(prose: string, who: string, aliases: readonly string[] = []): string {
  if (!who || !narratorDeniesSpokenReply(prose, who, aliases)) return prose;
  return splitProseSentences(prose).filter((sentence) => {
    const narrated = sentence.replace(/["“][^"”]*["”]/g, ' ');
    if (!SILENCE_DENIAL.test(narrated)) return true;
    return !(silenceSubject(narrated, who, aliases) || !silenceNamesOther(narrated, who, aliases));
  }).join(' ');
}

function addresseeAliases(state: GameState, who: string): string[] {
  const want = who.trim().toLowerCase();
  const mem = (state.npcMemories ?? []).find((row) => (row.npcName ?? '').trim().toLowerCase() === want);
  return (mem?.aliases ?? []).map((row) => row.trim()).filter(Boolean);
}

const SPEECH_ACT = '(?:said|says|told|tells|asked|asks|answered|answers|replied|replies|spoke|speaks|whispered|muttered|called|calls)';
const NOT_A_SPEAKER = /^(?:The|A|An|This|That|These|Those|Then|There|Here|Someone|Everybody|Everyone|Nobody|No one|I|I've|I'm|I'll|I'd|You|You're|You've|You'll|We|We're|We've|We'll|They|They're|They've|They'll|He|He's|She|She's|It|It's)$/i;

/** A speaking name that is not the player and not on the living roster. */
function unseatedSpeakerName(state: GameState, prose: string): string {
  const allowed = [
    state.character?.name ?? '',
    state.activeEncounter?.name ?? '',
    state.sceneFacts?.lastKill?.name ?? '',
    ...peopleHere(state),
    ...(state.sceneFacts?.present ?? []),
  ].filter((name) => name.trim().length >= 2);
  const seated = (name: string) => allowed.some((who) => mentionsName(who, name) || mentionsName(name, who) || who.toLowerCase() === name.toLowerCase());
  const re = new RegExp(`\\b([A-Z][\\w'’-]+(?:\\s+[A-Z][\\w'’-]+){0,2})\\s+${SPEECH_ACT}\\b`, 'g');
  let match: RegExpExecArray | null;
  while ((match = re.exec(prose ?? ''))) {
    const name = (match[1] ?? '').trim();
    if (!name || NOT_A_SPEAKER.test(name) || seated(name)) continue;
    return name;
  }
  return '';
}

/** Cheap code checks on a rendered draft (logged with the turn). */
export function writerDraftProblems(prose: string, check: DraftCheck): string[] {
  const text = stripChoiceList(stripActionTags(prose ?? '')).trim();
  if (!text) return ['No usable story came back.'];
  if (playerAsksRepeat(check.playerInput)) return [];
  const out: string[] = [];
  if (
    prosePraisesUngroundedCraft(check.state, text)
    || proseClaimsUngroundedWork(check.state, check.playerInput, text)
    || proseInventsUngroundedCraft(check.state, check.playerInput, text)
  ) {
    out.push('Do not invent a forged knife, anvil, or unmade work.');
  }
  if (proseCreditsUngroundedFeat(check.state, text)) {
    out.push('Do not credit a feat the turn did not record.');
  }
  const why = unresolvedActionReason(check.playerInput, text, check.intent, check.previousGm, check.engineFact);
  const openAsk = why === 'question unanswered'
    && !!check.state.completedEvent?.settledTurn?.speech?.answers?.length
    && check.state.completedEvent.settledTurn.speech.answers.every((row) => row.kind === 'open')
    && spokenLinesCoverObligations(undefined, check.state.completedEvent, text);
  if (why && !openAsk) out.push(unresolvedProblem(why, check.playerInput, check.engineFact));
  const gate = classifyBeatCommit(check.state, text, check.playerInput);
  if (!gate.accept) out.push(...(gate.details?.length ? gate.details : gate.reasons));
  // Exact-repeat trim lives on the fact gate. This check no longer rewrites a page for collage or a thin beat.
  if (isUnaskedCombatClose(text, check.playerInput)) out.push('Do not end or restart a fight the engine did not settle this turn.');
  const here = [...peopleHere(check.state), check.state.activeEncounter?.name ?? ''].filter(Boolean);
  // q73-DYING: engine dying/dead flags plus the existing verb stem (chipRules.stemHit). No new word list.
  const ds = check.state.deathSaves;
  const tabletopDown = check.state.engineMode === 'dnd' && !!ds;
  const dyingNow = tabletopDown && !ds!.dead && !ds!.stable;
  const deadNow = tabletopDown && !!ds!.dead;
  if (dyingNow || deadNow) {
    // SRD 5.2.1 Unconscious: "An Unconscious creature is incapacitated, can't move or speak, and
    // is unaware of its surroundings" (Wizards of the Coast, CC BY 4.0). T10AH — any PC-led act
    // that is not refused in the same sentence (cannot / locked) is illegal, not only walk/talk.
    const first = (check.state.character?.name ?? '').trim().split(' ')[0] ?? '';
    const bits: string[] = [];
    let buf = '';
    for (const ch of text) {
      buf += ch;
      if (ch === '.' || ch === '!' || ch === '?') { bits.push(buf); buf = ''; }
    }
    if (buf.trim()) bits.push(buf);
    for (const bit of bits) {
      const lead = bit.trim();
      const low = lead.toLowerCase();
      const subject = (first.length >= 2 && low.startsWith(first.toLowerCase())) || low.startsWith('you ');
      if (!subject) continue;
      if (
        low.includes('cannot')
        || low.includes("can't")
        || low.includes('unable')
        || low.includes('could not')
        || low.includes('locked inside')
        || low.includes('stayed locked')
      ) {
        continue;
      }
      const moving = stemHit(lead, 'walk') || stemHit(lead, 'travel') || stemHit(lead, 'head') || stemHit(lead, 'move');
      const speaking = stemHit(lead, 'talk') || stemHit(lead, 'speak') || stemHit(lead, 'say') || stemHit(lead, 'shout')
        || stemHit(lead, 'travel') || stemHit(lead, 'leave') || stemHit(lead, 'walk');
      const rescued = deadNow && (stemHit(lead, 'wake') || stemHit(lead, 'stand') || stemHit(lead, 'rescue'));
      const micro =
        stemHit(lead, 'lick')
        || stemHit(lead, 'crawl')
        || stemHit(lead, 'push')
        || stemHit(lead, 'reach')
        || stemHit(lead, 'try')
        || stemHit(lead, 'glare')
        || /\b(?:worked|managed|succeeded|got up)\b/i.test(lead);
      if (moving || speaking || rescued || micro) {
        out.push(deadNow ? 'The player is dead and cannot act.' : 'The player is unconscious and cannot act.');
        break;
      }
    }
  }
  // Same play-crime gate as turnCheck (incl. system-ledger wrong-voice). No second word list.
  for (const f of checkPlayCrimes(check.state, check.state, check.playerInput, text).p0) {
    if (f.kind === 'absent-speaker') out.push(`Absent speaker: ${f.detail}. Only PRESENT speak (${here.join(', ') || '(none)'}).`);
    if (f.kind === 'wrong-voice') out.push(`Wrong voice: ${f.detail}`);
    // T10F/T10H — reject when an NPC is given the player's quoted line (blocking; finishCommittedProse also reattributes).
    if (f.kind === 'plays-player' && /NPC speaks the player's quoted words/i.test(f.detail)) {
      out.push(`Player's quoted words in an NPC's mouth: ${f.detail}`);
    }
    // T10P — invented PC quoted speech (player typed no quotes) is a hard miss.
    if (f.kind === 'plays-player' && /the prose writes the player's own words/i.test(f.detail)) {
      out.push(`Invented PC speech: ${f.detail}`);
    }
    // T10RC7 / T10ECHO — opening restates the typed act; re-draft without re-feeding act wording.
    if (f.kind === 'echo-player-act') {
      out.push(
        `Do not restate the player's act (already shown in UI — write the consequence and world/NPC response only).`,
      );
    }
  }
  const weather = check.state.sceneFacts?.weather;
  const indoor = !!check.state.sceneFacts?.indoor;
  const raining = weather === 'rain' || weather === 'storm';
  const narrated = text.replace(/["“][^"”]*["”]/g, ' ');
  if ((!weather || weather === 'unknown' || !raining || indoor) && /\brain(?:ing|ed)?\b|\bdrizzle\b|\bdownpour\b/i.test(narrated)) {
    out.push(indoor
      ? 'Weather lock: rain is not on the record indoors.'
      : 'Weather lock: rain is not on the record. Narrate the locked weather, and never rain indoors.');
  }
  const quotedNow = /["“][^"”]{2,}["”]/.test(text);
  const lookBackWho = (check.state.completedEvent?.settledTurn?.speech?.addressee ?? '').trim();
  if (check.state.completedEvent?.settledTurn?.kind === 'status-read' && lookBackWho && here.some((name) => name.toLowerCase() === lookBackWho.toLowerCase() || name.toLowerCase().includes(lookBackWho.toLowerCase()))) {
    if (!spokenLinesCoverObligations(undefined, check.state.completedEvent, text)) {
      out.push(`Look-back lock: ${lookBackWho} is here and must answer in prose.`);
    }
  }
  if (isTalkTurn(check.playerInput, check.intent) && here.length) {
    const packet = check.state.completedEvent;
    const addressed = (packet?.settledTurn?.speech?.addressee ?? addressedTalkName(check.playerInput, here, check.engineFact)).trim();
    if (addressed && quotedNow && !addressedSpeakerQuoted(text, addressed)) {
      out.push(`The addressed respondent did not answer. ${addressed} is the addressed speaker.`);
    }
  }
  const pc = (check.state.character?.name ?? '').trim();
  if (pc && npcReplacedPlayerActor(text, pc)) {
    out.push('Actor lock: an NPC name replaced the player character.');
  }
  for (const item of check.state.inventory ?? []) {
    const name = (item.name ?? '').trim();
    if (name.length < 3) continue;
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\bfriend\\s+${esc}\\b|\\b${esc}'s\\s+neighbor\\b|\\b${esc}(?:'s|’s)\\s+(?:palm|hand|hands|face|eyes|fingers|mouth)\\b`, 'i').test(text)) {
      out.push('Item lock: an inventory item cannot fill a person slot.');
    }
  }
  if (placeUsedAsPerson(text, placeNamesOf(check.state))) {
    out.push('Place lock: a place name cannot fill a person or recipient slot.');
  }
  if (commonNounUsedAsPerson(text, [pc, ...here, ...(check.state.npcMemories ?? []).map((m) => m.npcName)].filter(Boolean))) {
    out.push('Person lock: a common noun cannot stand as a person.');
  }
  if (/(?<!\w)@(?!t\d+\b)(?:[A-Za-z][A-Za-z0-9_-]*\b|\?)/.test(text)) {
    out.push('Token leak: a stray @word cannot stand in the story.');
  }
  if (/\b([A-Z][a-z]+)\s+\1(?:['’]s)?\b/.test(text)) {
    out.push('Name echo: a doubled surname cannot stand in the story.');
  }
  if (adjacentSentenceEcho(text)) {
    out.push('Repeat echo: the same sentence or closing clause cannot be told twice.');
  }
  if (metaGameLeak(text)) {
    out.push('Meta lock: the story cannot name the player or the game window.');
  }
  if (isInternalMemoryNote(text) || /\b(?:Introduced in play|Seen in play|Treated kindly|Talked\s*\/\s*asked|Bible roster:|Flavour seed|Datasworn)\b/i.test(text)) {
    out.push('Memory lock: an internal memory note cannot be spoken or shown as a tell.');
  }
  if (npcAddressesSelf(check.state, text, check.playerInput)) {
    out.push('Voice lock: an NPC cannot address or vouch for themselves.');
  }
  if (failedSocialAgrees(check, text)) {
    out.push('Social lock: a failed persuasion cannot become agreement or a vouch.');
  }
  if (successfulSocialRefuses(check, text)) {
    out.push('Social lock: a successful persuasion cannot become a flat refusal.');
  }
  if (aliasTagLeak(text) || exactBracketEcho(text)) {
    out.push('Alias lock: a bracketed prompt tag cannot appear in the story.');
  }
  if (placeEchoLeak(text)) {
    out.push('Place echo: a doubled article or repeated place phrase cannot stand in the story.');
  }
  if (/\b(?:nearly|almost|about|toward|towards|into|onto|with|without|from|the|a|an)\s*\.\s*(?:$|["”])/i.test(text)) {
    out.push('Truncated sentence: a dangling adverb, article, or preposition cannot end the sentence.');
  }
  if (/\b(?:the|a|an|this|that|these|those|their|his|her|my|your)['’]\s*[,.;:!?]/i.test(text)) {
    out.push('Malformed fragment: a dangling apostrophe cannot stand in the story.');
  }
  if (danglingConnectorFragment(text)) {
    out.push('Malformed fragment: a lowercase and/but/or connector cannot follow a finished sentence.');
  }
  if (lowercaseAfterStop(text)) {
    out.push('Malformed fragment: a lowercase word cannot start a sentence after a full stop.');
  }
  if (missingSpaceAfterStop(text)) {
    out.push('Malformed fragment: a full stop needs a space before the next capital word.');
  }
  if (fleeTurnContradicted(check, text)) {
    out.push('Flee lock: a flee turn cannot narrate a weapon swing or the foe running off.');
  }
  if (uiLabelInDialogue(text)) {
    out.push('Label lock: a choice label cannot stand inside NPC dialogue.');
  }
  if (proseInventsUngroundedCraft(check.state, check.playerInput, text) || proseClaimsUngroundedWork(check.state, check.playerInput, text)) {
    out.push('Claimed work is not on the craft record.');
  }
  if (proseInventsEmptyCrowd(check.state, check.playerInput, text)) {
    out.push('Crowd lock: there is no crowd or arguing villagers here. Narrate the empty place.');
  }
  if (defeatedFoeActsLiving(check.state, text)) {
    out.push('Fallen lock: a defeated foe cannot act, speak, or stir as a living person.');
  }
  if (proseBreaksMechanicalTruth(check.priorState, check.state, text) || claimsFailedAcquisition(check.state, text)) {
    out.push('Mechanical lock: do not narrate a craft, a drink, or a spent stat point this turn did not record.');
  }
  const invented = inventedPersonName(check.state, text);
  if (invented) {
    out.push(`Cast lock: ${invented} is not in the scene or world cast.`);
  }
  const unseated = unseatedSpeakerName(check.state, text);
  if (unseated) {
    out.push(`Absent speaker: ${unseated} speaks but is not here. Only PRESENT speak.`);
  }
  if (proseReversesTravel(check.state, text)) {
    out.push(`Travel lock: they arrived at ${check.state.currentLocation}. Do not write that they left it.`);
  }
  if (proseErasesHostiles(check.state, text)) {
    out.push('Hostile lock: the road cannot be quiet or empty while a foe is present.');
  }
  if (successfulReadWithoutTell(check, text)) {
    out.push('Read lock: a successful Read must reveal a concrete tell or clue.');
  }
  if (/^read\b/i.test(check.playerInput ?? '') && /(?:^|[.!?]\s+)(?:My name isn't|What are you looking for|What is it you want to know)\b/.test(text) && !/["“]/.test(text)) {
    out.push('Quote lock: Read speech cannot stand unquoted.');
  }
  if (npcSpeaksPlayerLine(check.playerInput, text)) {
    out.push('Voice lock: an NPC cannot speak the player\'s own question or line.');
  }
  if (rawMannerFragment(text)) {
    out.push('Read lock: a raw manner fragment cannot stand as speech or a tell.');
  }
  if (timeOfDayContradicted(check.state, text)) {
    out.push('Time lock: the prose cannot contradict the locked time of day.');
  }
  if (brokenDialogueQuote(text) || playerQuestionOutsideQuotes(check.playerInput, text)) {
    out.push('Quote lock: speech cannot continue unquoted after the quote closes.');
  }
  if (locationEcho(check.state, text)) {
    out.push('Place name echo: a location name cannot repeat the words just before it.');
  }
  const capsAllow = new Set([
    'HP', 'MP', 'SP', 'XP', 'DC', 'AC', 'STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA', 'STATUS', 'REGISTRATION',
    ...[
      check.state.character?.name,
      check.state.currentLocation,
      ...(check.state.places ?? []).map((p) => p.name),
      ...(check.state.inventory ?? []).map((item) => item.name),
      ...(check.state.npcMemories ?? []).map((m) => m.npcName),
      check.state.activeEncounter?.name,
    ].flatMap((name) => (name ?? '').split(/\s+/)),
  ]);
  const strayCaps = (narrated.match(/\b[A-Z]{4,}\b/g) ?? []).filter((tok) => !capsAllow.has(tok) && !/^(?=[MDCLXVI])M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/.test(tok));
  if (strayCaps.length) {
    out.push(`All-caps gibberish: ${strayCaps[0]} is not a word this scene handed.`);
  }
  if (isOfferRefuseLine(check.playerInput, check.state)) {
    const card = (check.state.openingEstablishment?.card?.cast ?? '').trim();
    const named = (card || openingCastNames(check.state)[0] || '').trim();
    const low = named.toLowerCase();
    const who = !named || low === 'panel' || low === 'the panel' || low === 'the people here' || low === 'people here' || low === 'the people who pulled you' ? '' : named;
    let seated = false;
    if (who) for (let i = 0; i < here.length; i++) if (mentionsName(here[i]!, who) || mentionsName(who, here[i]!)) seated = true;
    const quoted = text.includes('"') || text.includes('\u201c');
    let namedHere = false;
    for (let i = 0; i < here.length; i++) if (mentionsName(text, here[i]!)) namedHere = true;
    if (seated && !quoted && !namedHere) out.push('The addressed respondent did not answer.');
  }
  return [...new Set(out)];
}
export type WriterIssue = WriterRawIssue | 'recycled' | 'unresolved';
const RECYCLE_NOTE =
  /recycle-without-delta|Collage reject|Beat recycle reject|Atmosphere reprint|Same-room essay HARD|Repeats an earlier beat|Same text as the last beat|Reuses sentences/i;
const UNRESOLVED_NOTE = /Narrative does not resolve the player action|Resolve the player's action|Answer the player's question|must answer the player|Show the player acting/i;
/** Transport + post-revision draft/warden flags still standing (logged with thumbs). */
export function writerTurnIssues(rawIssues: readonly string[], notes: readonly string[]): WriterIssue[] {
  const out = new Set<WriterIssue>();
  for (const r of rawIssues) {
    if (
      r === 'empty'
      || r === 'reasoning-only'
      || r === 'cut-off'
      || r === 'fireworks-served'
      || r === 'packet-invariant'
    ) {
      out.add(r);
    }
  }
  if (notes.some((n) => RECYCLE_NOTE.test(n))) out.add('recycled');
  if (notes.some((n) => UNRESOLVED_NOTE.test(n))) out.add('unresolved');
  return [...out];
}
/** Merge Brief 51 Search FOUND line into the engine fact the writer/repair path reads. */
export function engineFactWithSearchFound(found: FactSheet['searchFound'], engineFact: string): string {
  const line = searchFoundRecordLine(found);
  const fact = (engineFact ?? '').trim();
  if (!line || /\bFOUND(?:\s+IDS)?:/i.test(fact)) return engineFact;
  // Lock first: engineFactForRepair keeps only the roll from text after a cue head.
  return fact ? `${line};\n${fact}` : line;
}
function checkWithSearchFound(check: DraftCheck): DraftCheck {
  const engineFact = engineFactWithSearchFound(searchFoundOf(check.state), check.engineFact);
  return engineFact === check.engineFact ? check : { ...check, engineFact };
}

/** Render + check one draft (no rewrite). Blocking problems are handled by runWriterTurnWithFightRetry. */
export function runWriterTurn(opts: {
  firstRaw: string;
  packet: CompletedEventPacket;
  check: DraftCheck;
}): WriterTurnResult {
  const packet = opts.packet;
  const check = checkWithSearchFound(opts.check);
  const rendered = renderWriterDraft(opts.firstRaw, check.state, packet);
  const salvaged = rendered.prose ? '' : salvageUsableWriterDraft(opts.firstRaw, packet);
  const painted = salvaged ? { ...rendered, prose: salvaged, path: '13c' as const } : rendered;
  const addressee = (packet.settledTurn?.speech?.addressee ?? '').trim();
  const first = {
    ...painted,
    prose: dropSilenceBesideSpeech(painted.prose, addressee, addresseeAliases(check.state, addressee)),
  };
  const checkWithSpeech = { ...check, speech: first.speech };
  const problems = writerDraftProblems(first.prose, checkWithSpeech);
  if (!first.prose) return { ...first, outcome: 'empty', problems, remaining: problems, firstDraft: '' };
  // Brief 06: speech is the typed beat only — do not append canned said-lines.
  const finished = finishCommittedProse(first.prose, check, packet, first.quotes);
  // T10RC8 — seat-list final page; Absent-speaker lines never ship.
  // OPEN7B — strip act-echo openings before accept (product fix; gate stays strict).
  // OPEN8 — crowd/role Talk must show an answer or acknowledged absence.
  const seated = dropUnseatedSpeakerLines(check.state, finished);
  const prose = scrubOpeningTurnProse(
    check.state,
    ensureCrowdOrRoleTalkAnswered(
      dropInventedPcSpeechOnNonTalk(
        dropPlayerActEchoOpening(seated, check.playerInput),
        check.playerInput,
        check.state.character?.name,
      ),
      check.state,
      check.playerInput,
    ),
  );
  // Brief 49 — exact reprint of the already-shown story bubble (by turn log id) is not a new beat.
  // Check the rendered draft and the finished page: scrub may trim spaces but must not keep a reprint.
  if (
    !playerAsksRepeat(check.playerInput)
    && (
      isAlreadyShownStoryReprint(first.prose, check.state, packet)
      || isAlreadyShownStoryReprint(prose, check.state, packet)
    )
  ) {
    const note = 'Do not reprint the already shown story bubble; write a new beat (or say facts did not change).';
    const arrival = travelArrivalPage(check.state);
    if (arrival) {
      return {
        ...first,
        prose: arrival,
        path: '13c',
        outcome: 'accepted',
        problems: [...new Set([...problems, note])],
        remaining: writerDraftProblems(arrival, check),
        firstDraft: first.prose,
      };
    }
    return {
      ...first,
      prose: '',
      path: 'last-resort',
      refs: undefined,
      speech: undefined,
      outcome: 'empty',
      problems: [...new Set([...problems, note])],
      remaining: [note],
      firstDraft: first.prose,
    };
  }
  return {
    ...first,
    prose,
    outcome: 'accepted',
    problems,
    remaining: writerDraftProblems(prose, check),
    firstDraft: first.prose,
  };
}

/**
 * T10RC8 — final-page owner: drop speaker-attributed lines whose speaker is not on peopleHere
 * (same seat list as reaction slots / chips). After every append / repair / warden seal.
 */
export function dropUnseatedSpeakerLines(state: GameState, prose: string): string {
  const text = (prose ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return text;
  const crimes = checkPlayCrimes(state, state, '', text).p0.filter((f) => f.kind === 'absent-speaker');
  if (!crimes.length) return text;
  const names = crimes
    .map((f) => f.detail.replace(/\s+speaks but is not here\b.*/i, '').trim())
    .filter((n) => n.length >= 2);
  if (!names.length) return text;
  const speech =
    /\b(?:said|says|answered|answers|asked|asks|replied|replies|told|tells|spoke|speaks|speaking|telling|called|calls|whispered|whispers|muttered|mutters|snapped|snaps|made clear|pressed for|held out)\b/i;
  const kept = splitProseSentences(text).filter((s) => {
    for (const n of names) {
      if (!new RegExp(`\\b${escRe(n)}\\b`, 'i').test(s)) continue;
      if (speech.test(s)) return false;
    }
    return true;
  });
  const next = kept.join(' ').replace(/\s+/g, ' ').trim();
  return next || text;
}

/**
 * FOURSLOT4 / 7902 — Gather / Wait / Look / Travel must not invent PC quoted speech
 * (`Jax said, "…"`) when the player did not talk. Deterministic strip; no new AI path.
 */
export function dropInventedPcSpeechOnNonTalk(
  prose: string,
  playerInput: string,
  pcName?: string | null,
): string {
  const text = (prose ?? '').replace(/\s+/g, ' ').trim();
  const act = (playerInput ?? '').replace(/\s+/g, ' ').trim();
  if (!text || !act) return text;
  // Talk / ask / say / answer / tell keep PC voice.
  if (
    /^(?:talk|ask|answer|say|tell|speak|shout|whisper|reply|respond|press|follow up)\b/i.test(act)
    || /\bsaid\b/i.test(act)
    || /["\u201c]/.test(act)
  ) {
    return text;
  }
  const first = ((pcName ?? '').trim().split(/\s+/)[0] ?? 'you').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const who = first.length >= 2 ? `(?:${first}|you)` : 'you';
  // Drop sentences whose only job is inventing PC dialogue attribution.
  const sentences = splitProseSentences(text);
  if (sentences.length <= 1) {
    return text
      .replace(new RegExp(`\\b${who}\\s+said,\\s*["\\u201c][^"\\u201d]*["\\u201d]?`, 'gi'), '')
      .replace(new RegExp(`["\\u201c][^"\\u201d]{2,}["\\u201d]\\s*,?\\s*${who}\\s+said\\.?`, 'gi'), '')
      .replace(/\s+/g, ' ')
      .trim() || text;
  }
  const kept = sentences.filter((s) => {
    if (new RegExp(`\\b${who}\\s+said\\b`, 'i').test(s) && /["\u201c]/.test(s)) return false;
    if (new RegExp(`["\\u201c][^"\\u201d]{2,}["\\u201d]\\s*,?\\s*${who}\\s+said\\b`, 'i').test(s)) return false;
    return true;
  });
  const next = kept.join(' ').replace(/\s+/g, ' ').trim();
  return next || text;
}

/**
 * OPEN7B / T10RC7 product fix — drop leading sentences that restate the player's act
 * (already shown in the UI). Deterministic strip; no new AI path. Keeps consequence sentences.
 */
export function dropPlayerActEchoOpening(prose: string, playerInput: string): string {
  const text = (prose ?? '').replace(/\s+/g, ' ').trim();
  const act = (playerInput ?? '').replace(/\s+/g, ' ').trim();
  if (!text || !act || !openingRestatesPlayerAct(text, act)) return text;
  const sentences = splitProseSentences(text);
  if (sentences.length <= 1) return text;
  let kept = [...sentences];
  // Peel leading sentences while the opening window still echoes the act.
  while (kept.length > 1 && openingRestatesPlayerAct(kept.join(' '), act)) {
    const head = kept[0] ?? '';
    if (openingRestatesPlayerAct(head, act) || openingRestatesPlayerAct(kept.slice(0, Math.min(3, kept.length)).join(' '), act)) {
      kept = kept.slice(1);
      continue;
    }
    break;
  }
  const next = kept.join(' ').replace(/\s+/g, ' ').trim();
  // Prefer a non-echo page; if everything echoed, keep the original (gate still flags).
  if (!next || openingRestatesPlayerAct(next, act)) return text;
  // Peeling must not drop a usable HTTP 200 draft under a story body.
  if (next.length < 24 || !/[A-Za-z]/.test(next)) return text;
  return next;
}

/**
 * OPEN8 — Talk / Ask / Follow-up to a crowd or role phrase must land either (a) a concrete
 * present person answering, or (b) a plain acknowledged absence. Deterministic; no new AI call.
 * Runs beside dropPlayerActEchoOpening after the typed speech beat.
 */
export function ensureCrowdOrRoleTalkAnswered(
  prose: string,
  state: GameState,
  playerInput: string,
): string {
  const text = (prose ?? '').replace(/\s+/g, ' ').trim();
  const act = (playerInput ?? '').replace(/\s+/g, ' ').trim();
  if (!text || !act) return text;
  // Only talk / ask / follow-up / answer shapes (not Face / Attack / Look).
  if (
    !/^(?:talk(?:\s+to)?|ask|answer|follow up with|speak(?:\s+to)?)\b/i.test(act)
    && !/\bask(?:ing)?\s+(?:a|the|an)\b/i.test(act)
  ) {
    return text;
  }
  const addr = chipAddressee(act);
  const presentAll = peopleHere(state);
  // Same who-resolution as turnCheck: chip addressee, else a present label named in the act.
  const who =
    addr?.kind === 'named' || addr?.kind === 'role'
      ? addr.who
      : presentAll.find((p) => mentionsName(act, p))
        ?? (/\bpeople here\b/i.test(act) ? 'people here' : '');
  if (!who) return text;
  const quoted = /["\u201c][^"\u201d]{2,}["\u201d]/.test(text);
  const whoInProse = mentionsName(text, who) || new RegExp(`\\b${escRe(who)}\\b`, 'i').test(text);
  const absence =
    /\bNo one (?:was|is) there to answer\b|\bNobody here can answer\b|\bnot present to answer\b|\bwas not there to answer\b/i.test(
      text,
    );
  const present = peopleHere(state).filter((n) => !isCrowdFillerToken(n));
  // Prefer a concrete non-crowd person who matches the addressee, else any speakable present.
  const speaker =
    present.find((p) => mentionsName(p, who) || mentionsName(who, p) || new RegExp(`\\b${escRe(who)}\\b`, 'i').test(p))
    ?? present[0]
    ?? '';
  // FOURSLOT5 — naming the addressee without a quote / with "answer never came" is still unanswered
  // (innkeep T29 / witness T39). Require a spoken reply or a gate-ok absence.
  const silentNonAnswer =
    !quoted
    && (/\banswer never came\b/i.test(text)
      || /\bsaid nothing\b/i.test(text)
      || /\bno answer (?:came|followed|arrived)\b/i.test(text)
      || /\bwaited for .{0,40} to answer\b/i.test(text)
      || /\bkept (?:silent|quiet)\b/i.test(text));
  // Gate already passes when the addressee appears with a real reply, or someone quoted.
  if ((whoInProse || quoted) && !silentNonAnswer) {
    // Wrong absence while a speakable person is here: drop the telegram so the answer stays.
    if (absence && speaker) {
      return text
        .replace(/\bNo one (?:was|is) there to answer\.?/gi, ' ')
        .replace(/\bNobody here can answer(?:\s+that)?\.?/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }
    return text;
  }
  // Brief 06: never invent quote / said-tag lines — typed speech beat is the only speech.
  if (speaker) {
    return text
      .replace(/\bNo one (?:was|is) there to answer\.?/gi, ' ')
      .replace(/\bNobody here can answer(?:\s+that)?\.?/gi, ' ')
      .replace(/\b(?:and )?the answer never came\.?/gi, ' ')
      .replace(/\bwaited for .{0,40} to answer\.?/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim() || text;
  }
  return text;
}

function publicationSourceOf(path: WriterTurnRetryResult['path'], draftRetry: WriterTurnRetryResult['draftRetry'], repair: boolean): PublicationSource {
  if (path === 'last-resort') return 'engine-owned';
  if (repair) return 'writer-repair';
  if (draftRetry === 'retried') return 'writer-rewrite';
  return 'writer-first-draft';
}

/** One structured retry, then the engine-owned page. No salvage rewrites after accept. */
export async function runWriterTurnWithFightRetry(opts: {
  firstRaw: string;
  packet: CompletedEventPacket;
  check: DraftCheck;
  rewrite: (problem: string) => Promise<string>;
  repair?: (request: GmRepairPayload) => Promise<string>;
}): Promise<WriterTurnRetryResult> {
  const check = checkWithSearchFound(opts.check);
  const repairOpts = { packet: opts.packet, check, repair: opts.repair };
  const traceBase = {
    mode: check.state.engineMode,
    turn: check.state.turn,
    playerInput: check.playerInput,
    actionId: opts.packet.actionId,
    intent: check.intent,
    settled: opts.packet.settledTurn,
  };
  recordPublicationTrace({ ...traceBase, stage: 'writer-raw', attempt: 1, rawDraft: opts.firstRaw });
  const settleDraft = async (turn: WriterTurnRetryResult, attempt: number): Promise<WriterTurnRetryResult> => {
    if (!turn.prose?.trim()) {
      recordPublicationTrace({ ...traceBase, stage: 'writer-rendered', attempt, renderedDraft: '' });
      return turn;
    }
    const repaired = await repairMissingAnswer(await repairRejectedSentences(turn, repairOpts), repairOpts);
    const draft = (repaired.prose ?? '').replace(/\s+/g, ' ').trim();
    recordPublicationTrace({ ...traceBase, stage: 'writer-rendered', attempt, renderedDraft: draft });
    return { ...repaired, prose: draft, firstDraft: draft, remaining: writerDraftProblems(draft, check) };
  };
  const firstTurn = await runWriterTurnFightOnly({ ...opts, check });
  let accepted = await settleDraft(firstTurn, 1);
  const fightAlreadyRetried = accepted.fightRetry === 'retried' || accepted.fightRetry === 'added';
  const addressee = (opts.packet.settledTurn?.speech?.addressee ?? '').trim();
  const aliases = addresseeAliases(check.state, addressee);
  let prose = stripWriterMetaLeaks(dropSilenceBesideSpeech((accepted.prose ?? '').replace(/\s+/g, ' ').trim(), addressee, aliases));
  let issues = validateWriterDraft(prose, { ...check, speech: accepted.speech });
  let mandatory = issues.filter((issue) => issue.mandatory);
  let draftRetry: WriterTurnRetryResult['draftRetry'];
  let fightDraft = accepted.fightDraft;
  recordPublicationTrace({ ...traceBase, stage: 'writer-validate', attempt: 1, issues, renderedDraft: prose });

  const publishWriter = (turn: WriterTurnRetryResult, draft: string, attempt: number, source: PublicationSource): WriterTurnRetryResult | null => {
    const sealed = finalizeWriterPage(check.state, draft, check.playerInput);
    const finalIssues = validateWriterDraft(sealed, { ...check, speech: turn.speech }).filter((issue) => issue.mandatory);
    const draftPassed = !!draft.trim() && !validateWriterDraft(draft, { ...check, speech: turn.speech }).some((issue) => issue.mandatory);
    // A draft that already passed stays published. An appended receipt that trips a later check is not a reason to drop the scene.
    if (!finalIssues.length || draftPassed) {
      const draftNorm = draft.replace(/\s+/g, ' ').trim();
      const keptScene = !draftNorm || sealed.includes(draftNorm.slice(0, 32))
        || draftNorm.split(/(?<=[.!?])\s+/).some((sentence) => sentence.length >= 24 && sealed.includes(sentence.slice(0, 32)));
      const published = (!finalIssues.length || keptScene) && sealed.trim() ? sealed : draft;
      recordPublicationTrace({
        ...traceBase,
        stage: 'publish',
        attempt,
        proseBefore: draft,
        proseAfter: published,
        publicationSource: source,
        publishedProse: published,
      });
      return { ...turn, prose: published, outcome: 'accepted', remaining: writerDraftProblems(published, check) };
    }
    return null;
  };

  if (prose && !mandatory.length) {
    const published = publishWriter(accepted, prose, 1, publicationSourceOf(accepted.path, draftRetry, !!accepted.answerRepair?.repaired));
    if (published) return published;
  }

  if (!fightAlreadyRetried) {
    const problem = mandatory.map((issue) => issue.detail).join('\n') || 'No usable story came back.';
    let raw = '';
    try { raw = await opts.rewrite(problem); } catch { /* rewrite miss */ }
    recordPublicationTrace({ ...traceBase, stage: 'writer-rewrite', attempt: 2, rewriteRequest: problem, rewriteDraft: raw });
    fightDraft = raw.trim() ? raw.trim().slice(0, 1200) : fightDraft;
    accepted = await settleDraft(runWriterTurn({ ...opts, check, firstRaw: raw }), 2);
    prose = stripWriterMetaLeaks(dropSilenceBesideSpeech((accepted.prose ?? '').replace(/\s+/g, ' ').trim(), addressee, aliases));
    issues = validateWriterDraft(prose, { ...check, speech: accepted.speech });
    mandatory = issues.filter((issue) => issue.mandatory);
    draftRetry = 'retried';
    if (prose && !mandatory.length) {
      const published = publishWriter({ ...accepted, draftRetry, fightDraft }, prose, 2, 'writer-rewrite');
      if (published) return { ...published, draftRetry, fightDraft, fightRetry: accepted.fightRetry };
    }
  }

  const coherentReply = coherentAddressedReply(check, prose);
  if (coherentReply && !settledFactsContradicted(check, prose) && storyHasBody(prose)) {
    const kept = finalizeWriterPage(check.state, prose, check.playerInput);
    if (storyHasBody(kept) && coherentAddressedReply(check, kept)) {
      recordPublicationTrace({
        ...traceBase,
        stage: 'publish',
        attempt: 3,
        publicationSource: 'writer-first-draft',
        publishedProse: kept,
        proseBefore: prose,
        proseAfter: kept,
      });
      return {
        ...accepted,
        prose: kept,
        outcome: 'accepted',
        remaining: writerDraftProblems(kept, check),
        draftRetry: draftRetry ?? 'painted',
        fightDraft,
        fightRetry: accepted.fightRetry,
      };
    }
  }
  const secondDraft = (prose ?? '').replace(/\s+/g, ' ').trim();
  if (
    draftRetry === 'retried'
    && storyHasBody(secondDraft)
    && !metaGameLeak(secondDraft)
    && !looksLikeProtocolResidue(secondDraft)
    && !settledFactsContradicted(check, secondDraft)
    && !unseatedSpeakerName(check.state, secondDraft)
    && addressedReplyPresent(check, secondDraft)
  ) {
    const kept = finalizeWriterPage(check.state, secondDraft, check.playerInput);
    if (storyHasBody(kept) && !metaGameLeak(kept) && !looksLikeProtocolResidue(kept) && !settledFactsContradicted(check, kept) && !unseatedSpeakerName(check.state, kept) && addressedReplyPresent(check, kept)) {
      recordPublicationTrace({
        ...traceBase,
        stage: 'publish',
        attempt: 3,
        publicationSource: 'writer-rewrite',
        publishedProse: kept,
        proseBefore: secondDraft,
        proseAfter: kept,
      });
      return {
        ...accepted,
        prose: kept,
        outcome: 'accepted',
        remaining: writerDraftProblems(kept, check),
        draftRetry,
        fightDraft,
        fightRetry: accepted.fightRetry,
      };
    }
  }
  const owned = engineOwnedWriterPage(check.state, opts.packet);
  const sealedOwned = owned.trim()
    ? finalizeWriterPage(check.state, owned, check.playerInput)
    : (prose.trim() || owned);
  const ownedIssues = validateWriterDraft(sealedOwned, check);
  recordPublicationTrace({
    ...traceBase,
    stage: 'publish',
    attempt: 3,
    replacementStage: 'engine-owned',
    replacementReason: mandatory.map((issue) => issue.code).join(',') || 'writer-exhausted',
    publicationSource: 'engine-owned',
    publishedProse: sealedOwned,
    issues: ownedIssues,
  });
  return {
    ...accepted,
    prose: sealedOwned,
    outcome: 'fallback',
    path: 'last-resort',
    remaining: ownedIssues.map((issue) => issue.detail),
    draftRetry: draftRetry ?? 'painted',
    fightDraft,
    fightRetry: accepted.fightRetry,
  };
}
/**
 * T10AK — after post-writer stages (clause normalize / warden / words-guard) can drop a spoken answer,
 * re-seal from the engine record: ensure a present addressee's reply (or demand-act) is still on the page.
 */
export function sealPostWriterProse(
  state: GameState,
  prose: string,
  playerInput: string,
): { prose: string; spoken?: SpokenAnswer } {
  return { prose: finalizeWriterPage(state, prose, playerInput) };
}

let lastFinalize: { turn: number; input: string; incoming: string; outgoing: string } | null = null;

/** One final page gate. Running it twice returns the same page. */
function stateWithSettledTurn(state: GameState, playerInput: string): GameState {
  if (state.completedEvent?.settledTurn) return state;
  const settledTurn = sealSettledTurn(state, playerInput);
  const completedEvent = {
    ...(state.completedEvent ?? {}),
    settledTurn,
    playerAction: state.completedEvent?.playerAction ?? playerInput,
  } as CompletedEventPacket;
  return { ...state, completedEvent };
}

export function finalizeWriterPage(state: GameState, prose: string, playerInput: string): string {
  const incomingProse = (prose ?? '').replace(/\s+/g, ' ').trim();
  const finalizeKey = [
    state.seed ?? '',
    state.turn ?? 0,
    playerInput,
    incomingProse,
    state.engineMode ?? '',
    state.currentLocation ?? '',
    (state.inventory ?? []).map((row) => `${row.name}:${row.quantity ?? 1}`).join(','),
    state.completedEvent?.settledTurn?.kind ?? '',
    state.completedEvent?.settledTurn?.fact ?? '',
  ].join('|');
  if (lastFinalize && lastFinalize.incoming === finalizeKey) {
    return lastFinalize.outgoing;
  }
  if (
    lastFinalize
    && lastFinalize.outgoing === incomingProse
    && lastFinalize.turn === (state.turn ?? 0)
    && lastFinalize.input === playerInput
    && lastFinalize.incoming.startsWith(`${state.seed ?? ''}|${state.turn ?? 0}|${playerInput}|`)
  ) {
    return lastFinalize.outgoing;
  }
  const sealed = stateWithSettledTurn(state, playerInput);
  const check: DraftCheck = {
    state: sealed,
    playerInput,
    intent: parsePlayerIntent(playerInput, sealed),
    engineFact: sealed.completedEvent?.engineResult ?? playerInput,
    previousGm: '',
  };
  recordPublicationTrace({
    stage: 'finalize-before',
    mode: sealed.engineMode,
    turn: sealed.turn,
    playerInput,
    proseBefore: prose,
    settled: sealed.completedEvent?.settledTurn,
  });
  const source = looksLikeProtocolResidue(prose) || !prose.trim()
    ? engineOwnedWriterPage(sealed, sealed.completedEvent!)
    : prose;
  let next = stripWriterMetaLeaks(tidyWriterPage(sealed, source));
  next = splitProseSentences(next).filter((sentence) => !hasInvalidLedgerRef(sentence) && !unauthorizedForeignScript(sentence) && !hardTruthSentence(check, sentence) && !npcRepeatsPlayerQuestion(check, sentence)).join(' ');
  next = splitProseSentences(next).filter((sentence) => !cannedEngineLine(sentence) && !quotedStageDirection(sentence) && !playerQuestionOutsideQuotes(playerInput, sentence) && !bareReadSpeech(playerInput, sentence)).join(' ');
  const addressee = (sealed.completedEvent?.settledTurn?.speech?.addressee ?? '').trim();
  next = dropSilenceBesideSpeech(next, addressee, addresseeAliases(sealed, addressee));
  next = scrubInventedPersonNames(sealed, next);
  next = stripSceneSystemLeaks(sealed, next);
  next = stripWriterMetaLeaks(next);
  next = appendMissingSettledReply(sealed, next, playerInput);
  // A contradicting sentence comes off. The consistent remainder stays, and a missing settled fact is appended.
  next = dropContradictingSentences(check, next);
  next = appendMissingSettledReply(sealed, next, playerInput);
  // Replace only when the writer page contradicts a settled fact, or nothing usable remains.
  // A missing receipt, a ledger word, or any other issue coded as truth is not a contradiction.
  let writerContradicts = settledFactsContradicted(check, next);
  const keepConsistentBody = (candidate: string): boolean =>
    storyHasBody(incomingProse) && !settledFactsContradicted(check, incomingProse) && !storyHasBody(candidate);
  if ((!next.trim() || writerContradicts) && sealed.completedEvent) {
    const owned = composeSettledPage(sealed, engineOwnedWriterPage(sealed, sealed.completedEvent) || next);
    if (owned.trim() && !keepConsistentBody(owned)) {
      recordPublicationTrace({
        stage: 'finalize-replace',
        mode: sealed.engineMode,
        turn: sealed.turn,
        playerInput,
        replacementStage: 'finalize',
        replacementReason: writerContradicts ? 'truth' : 'empty',
        proseBefore: next,
        proseAfter: owned,
        publicationSource: 'engine-owned',
      });
      recordPublicationTrace({
        stage: 'finalize-after',
        mode: sealed.engineMode,
        turn: sealed.turn,
        playerInput,
        proseAfter: owned,
      });
      lastFinalize = { turn: sealed.turn ?? 0, input: playerInput, incoming: finalizeKey, outgoing: owned };
      return owned;
    }
  }
  next = composeSettledPage(sealed, next);
  next = lockSettledProse(sealed, next);
  next = splitProseSentences(next).filter((sentence) => !isInternalMemoryNote(sentence)).join(' ');
  next = stripGeneratorTags(next);
  next = polishStoryJoins(sealed, next);
  next = stripSceneSystemLeaks(sealed, next);
  next = stripWriterMetaLeaks(next);
  next = appendMissingSettledReply(sealed, next, playerInput);
  next = dropContradictingSentences(check, next);
  next = appendMissingSettledReply(sealed, next, playerInput);
  if (next && !/[.!?]"?$/.test(next.trim())) next = `${next.trim()}.`;
  if (unseatedSpeakerName(sealed, next)) {
    next = dropUnseatedSpeakerLines(sealed, next);
  }
  writerContradicts = settledFactsContradicted(check, next);
  if ((!next.trim() || writerContradicts) && sealed.completedEvent) {
    const owned = composeSettledPage(sealed, engineOwnedWriterPage(sealed, sealed.completedEvent) || next);
    if (owned.trim() && !keepConsistentBody(owned)) {
      recordPublicationTrace({
        stage: 'finalize-replace',
        mode: sealed.engineMode,
        turn: sealed.turn,
        playerInput,
        replacementStage: 'finalize',
        replacementReason: writerContradicts ? 'truth' : 'empty',
        proseBefore: next,
        proseAfter: owned,
        publicationSource: 'engine-owned',
      });
      next = owned;
    }
  }
  recordPublicationTrace({
    stage: 'finalize-after',
    mode: sealed.engineMode,
    turn: sealed.turn,
    playerInput,
    proseAfter: next,
  });
  lastFinalize = { turn: sealed.turn ?? 0, input: playerInput, incoming: finalizeKey, outgoing: next };
  return next;
}

function lockSettledProse(state: GameState, prose: string): string {
  const record = state.completedEvent?.settledTurn;
  const actor = (state.character?.name ?? 'Jax').trim() || 'Jax';
  const place = (state.currentLocation ?? '').trim();
  let next = (prose ?? '').replace(/\s+/g, ' ').trim();
  const addressee = (record?.speech?.addressee ?? '').trim();
  if (addressee) {
    next = next.replace(
      new RegExp(`\\b[A-Z][\\w'’-]+(?:\\s+[A-Z][\\w'’-]+)?\\s+put their question to\\s+${addressee.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'g'),
      `${actor} asked ${addressee}`,
    );
  }
  if (record?.kind === 'buy' && record.outcome === 'failure') {
    next = splitProseSentences(next).filter((sentence) => !/\b(?:deal went through|bought|purchase succeeded|came off clean|worked the barter|drops the price)\b/i.test(sentence)).join(' ');
    if (record.fact && !next.toLowerCase().includes('did not buy')) next = `${record.fact} ${next}`.trim();
  }
  if (place && state.lifelineFact) {
    const hubs = ['Spire Gate Plaza', 'Floor 1 Antechamber', 'Ash Hall'];
    for (const hub of hubs) {
      if (hub.toLowerCase() !== place.toLowerCase() && new RegExp(`\\b${hub.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(next)) {
        next = next.replace(new RegExp(hub.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), place);
      }
    }
  }
  const lost = !!state.lifelineFact || state.sceneFacts?.lastKill?.outcome === 'defeat';
  if (lost) next = next.replace(/\bthe thugs were down\b/gi, 'the thugs were still standing');
  if (record?.kind === 'flee' && record.outcome === 'failure') {
    next = splitProseSentences(next).filter((sentence) => !/\b(?:fled|escaped|got clear)\b/i.test(sentence)).join(' ');
    if (record.fact && !/escape failed|went down|dragged/i.test(next)) next = `${record.fact} ${next}`.trim();
  }
  return next.replace(/\s+/g, ' ').trim();
}

function tidyWriterPage(state: GameState, prose: string): string {
  let next = (prose ?? '').replace(/\s+/g, ' ').trim();
  const pc = (state.character?.name ?? 'Jax').trim() || 'Jax';
  for (const item of state.inventory ?? []) {
    const name = (item.name ?? '').trim();
    if (name.length < 3) continue;
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    next = next.replace(new RegExp(`\\b${esc}(?:'s|’s)\\s+(palm|hand|hands|face|eyes|fingers|mouth)\\b`, 'gi'), `${pc}'s $1`);
  }
  next = repairMissingSpaceAfterStop(next);
  next = stripAliasTags(next);
  next = stripStrayAtWords(next);
  next = realizeEnglishItemNouns(next);
  next = collapseDoubledSurname(next);
  next = dedupeAdjacentSentenceEcho(next);
  next = cleanDanglingConnectorFragment(next);
  next = cleanPlaceEchoes(next);
  next = dropTruncatedSentences(next);
  next = dropLowercaseFragments(next);
  next = stripLocationEcho(state, next);
  next = dropUnseatedSpeakerLines(state, next);
  next = polishStoryJoins(state, next);
  next = next.replace(/["“]\s*Insight read:[^"”]*["”]/gi, '');
  next = next.replace(/\b([A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)?)\s+said,\s*["“]\1 gave nothing away\.?["”]/gi, '$1 gave nothing away.');
  next = next.replace(/["“]([^"”]*gave nothing away[^"”]*)["”]/gi, '$1');
  next = next.replace(/\b([A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)?)\s+said,\s*["“]([^"”]*(?:;\s*together\s+\d+\s+coin|\b(?:iron|coal)\s+\d+)[^"”]*)["”]/gi, '$1 named the price.');
  next = splitProseSentences(next).filter((sentence) => !/\bregards\s+\w+\s+as\s+(?:unknown|neutral|friendly|hostile|wary|unfriendly)\b/i.test(sentence)).join(' ');
  next = next.replace(/\banswered in their own voice\b/gi, 'said, "I am listening."');
  next = next.replace(/(?:^|[.!?]\s+)No token\.\s*/gi, ' ').replace(/\s+/g, ' ').trim();
  next = next.replace(/([.!?])(['"”’])\.\s+/g, '$1$2 ');
  next = next.replace(/([”"])\s*,\s*([“"])/g, '$1 $2');
  return next.replace(/\s+/g, ' ').trim();
}

function npcRepeatsPlayerQuestion(check: DraftCheck, sentence: string): boolean {
  const input = (check.playerInput ?? '').replace(/\s+/g, ' ').trim();
  if (!/^(?:talk to|speak to|ask)\b/i.test(input) && !/\?/.test(input)) return false;
  const asked = input.replace(/^(?:talk to|speak to|ask)\s+/i, '');
  const name = shortAddressee(check, input);
  const question = asked.replace(new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*`, 'i'), '').replace(/[?.!]+$/g, '').trim();
  if (question.length < 8) return false;
  const quotes = [...(sentence ?? '').matchAll(/["“]([^"”]+)["”]/g)].map((match) => match[1] ?? '');
  // A spoken answer may restate the asked topic. Only a repeated question counts.
  if (quotes.length) {
    return quotes.some((quote) => /\?/.test(quote) && quote.toLowerCase().includes(question.toLowerCase()));
  }
  return (sentence ?? '').toLowerCase().includes(question.toLowerCase());
}

function bareReadSpeech(playerInput: string, sentence: string): boolean {
  if (!/^read\b/i.test(playerInput ?? '')) return false;
  const text = (sentence ?? '').trim();
  if (/["“]/.test(text) || /\b(?:said|asked|answered)\b/i.test(text)) return false;
  return /^(?:My name isn't|What are you looking for|What is it you want)\b/i.test(text);
}

function quotedStageDirection(sentence: string): boolean {
  return /\bsaid,\s*["“](?:a pause before answering|paused before answering)["”]/i.test(sentence ?? '');
}

function cannedEngineLine(sentence: string): boolean {
  return isInternalMemoryNote(sentence)
    || /\bTalked\s*\/\s*asked\s*\(T\d+\)/i.test(sentence)
    || /\banswered in their own voice\b/i.test(sentence);
}

function withGroundedActionOutcome(check: DraftCheck, prose: string): string {
  const outcome = groundedActionOutcome(check);
  if (!outcome) return prose;
  const text = (prose ?? '').replace(/\s+/g, ' ').trim();
  if (text.includes(outcome) || actionOutcomeAlreadyOnPage(check, text)) return text;
  return `${text} ${outcome}`.replace(/\s+/g, ' ').trim();
}

function actionOutcomeAlreadyOnPage(check: DraftCheck, prose: string): boolean {
  const act = (check.playerInput ?? '').replace(/\s+/g, ' ').trim();
  if (/^(?:talk to|speak to|ask|call out)\b/i.test(act)) {
    const named = addressedNpcName(act);
    return !!named && new RegExp(`\\b${named.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(prose)
      && /\b(?:spoke|asked|called|answered|said)\b/i.test(prose);
  }
  if (/^(?:forge|craft)\b/i.test(act)) return /\b(?:forge|horseshoe|anvil|hammer|could not|did not forge|no forge|was forged)\b/i.test(prose);
  if (/^(?:take|loot|pick up)\b/i.test(act) && !/^take stock\b/i.test(act)) return /\b(?:took|picked up|nothing|did not find|was not there|no )\b/i.test(prose);
  if (/^take stock\b/i.test(act) && check.state.completedEvent?.primaryEvent?.kind !== 'system-read') {
    return /\b(?:HP|carried|bag)\b/i.test(prose);
  }
  if (/^(?:check|inspect|study)\b/i.test(act) && !/\b(?:system panel|level|status)\b/i.test(act)) {
    return /\b(?:door|barred|shut|open|latch|found|saw|stayed as it was)\b/i.test(prose);
  }
  if (/^read\b/i.test(act)) return /\bread\b/i.test(prose);
  if (/\b(?:system panel|check status|my level)\b/i.test(act) && !/\b(?:put|spend|assign|allocate)\b/i.test(act)) {
    return /\bLevel\s+\d+\b/i.test(prose) && /\bHP\b/i.test(prose);
  }
  return false;
}

function shortAddressee(check: DraftCheck, act: string): string {
  const named = addressedNpcName(act);
  const seated = seatedSpeaker(check.state, named);
  if (seated) return seated;
  return named.match(/^[A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+){0,2}/)?.[0] || 'the person here';
}

function groundedActionOutcome(check: DraftCheck): string {
  const act = (check.playerInput ?? '').replace(/\s+/g, ' ').trim();
  const pc = (check.state.character?.name ?? 'Jax').trim() || 'Jax';
  if (/^(?:talk to|speak to|ask)\b/i.test(act)) {
    const settled = check.state.completedEvent?.settledTurn?.speech?.answers?.[0]?.fact;
    if (settled) return settled;
    return '';
  }
  if (/^call out\b/i.test(act)) {
    const named = shortAddressee(check, act);
    return `${pc} called out to ${named}.`;
  }
  if (/^(?:forge|craft)\b/i.test(act)) {
    const made = check.state.craftAttempt?.succeeded && check.state.craftAttempt.source === 'craft';
    return made ? `${check.state.craftAttempt?.itemName ?? 'The piece'} was forged.` : 'No horseshoe was forged.';
  }
  if (/^(?:take|loot|pick up)\b/i.test(act) && !/^take stock\b/i.test(act)) {
    const item = act.replace(/^(?:take|loot|pick up)\s+(?:the\s+)?/i, '').trim() || 'item';
    const held = (check.state.inventory ?? []).some((row) => (row.name ?? '').toLowerCase().includes(item.toLowerCase()));
    const pluralLoot = /,|\bor\b|\band\b|\b(?:cores|coins|gear|items)\b/i.test(item);
    return held ? `The ${item} was already in hand.` : `No ${item} ${pluralLoot ? 'were' : 'was'} there to take.`;
  }
  if (/^take stock\b/i.test(act) && check.state.completedEvent?.primaryEvent?.kind !== 'system-read') {
    const hp = check.state.character?.hp ?? 0;
    const maxHp = check.state.character?.maxHp ?? hp;
    const bag = (check.state.inventory ?? []).map((row) => row.name).filter(Boolean).join(', ') || 'nothing carried';
    return `HP ${hp} / ${maxHp}; carried ${bag}.`;
  }
  return '';
}
const wordCount = (s: string) => (s.match(/[A-Za-z0-9][\w'’-]*/g) ?? []).length;
/** Drop trailing sentences until the beat fits the word cap (spoken / dest / first two stay). */
export function capBeatWords(prose: string, cap: number, state: GameState): string {
  if (wordCount(prose) <= cap) return prose;
  const dest = [state.journey?.to, state.currentLocation].filter((p): p is string => !!p && p.length > 2).map((p) => p.toLowerCase());
  const sentences = splitProseSentences(prose);
  const keep = sentences.map((s, i) => i < 2 || /["“]/.test(s) || dest.some((d) => s.toLowerCase().includes(d)));
  let total = wordCount(prose);
  for (let i = sentences.length - 1; i >= 0 && total > cap; i--) {
    if (keep[i]) continue;
    total -= wordCount(sentences[i]!);
    sentences[i] = '';
  }
  return sentences.filter(Boolean).join(' ');
}
export const MISSING_ANSWER_PROBLEM = 'Someone must answer the player in quoted speech.';
/** People in this beat's REF ENUM who could answer (named people, roles, companions, a live foe). */
function answerersHere(check: DraftCheck, packet: CompletedEventPacket): string[] {
  const bareName = (s: string) => s.replace(/^(?:the|a|an)\s+/i, '').trim().toLowerCase();
  // A foe the engine put down cannot answer, unless a live fight with that name is on again.
  const kill = check.state.sceneFacts?.lastKill;
  const live = bareName(check.state.activeEncounter?.name ?? '');
  const downed = kill?.outcome === 'victory' && bareName(kill.name) !== live ? bareName(kill.name) : '';
  const hereNow = (check.state.currentLocation ?? '').trim().toLowerCase();
  const gone = new Set<string>();
  const tagged: string[] = [];
  for (const f of check.state.timeline ?? []) {
    if ((f.kind !== 'person' && f.kind !== 'creature') || !f.name) continue;
    if (f.place && hereNow && f.place.trim().toLowerCase() !== hereNow) continue;
    const name = bareName(f.name);
    if (f.verb === 'died' || f.verb === 'left') gone.add(name.toLowerCase());
    else if (!gone.has(name.toLowerCase())) tagged.push(name);
  }
  const fromRefs = refEnumOf(check.state, packet)
    .filter((r) => tokenUseMatchesClass('speaker', r.klass) && !!r.display)
    .map((r) => r.display.replace(/^(?:the|a|an)\s+/i, '').trim());
  const seen = new Set<string>();
  const out: string[] = [];
  for (const d of [...fromRefs, ...tagged]) {
    const key = d.toLowerCase();
    if (d.length <= 1 || seen.has(key) || gone.has(key) || (downed && key === downed)) continue;
    seen.add(key);
    out.push(d);
  }
  return out;
}
const hasQuote = (prose: string) => /["“][^"“”]{3,}["”]/.test(prose);

/** Kept so older imports resolve. Silence is judged against the settled response, not stripped here. */
export function recoverSilenceBesideQuotePage(prose: string): string {
  return (prose ?? '').replace(/\s+/g, ' ').trim();
}

/** Protocol salvage stays closed. Genuine plain prose may still commit when it is not a WireBeat. */
function salvageUsableWriterDraft(raw: string, _packet: CompletedEventPacket): string {
  const text = (raw ?? '').trim();
  if (!text) return '';
  if (looksLikeProtocolResidue(text) || looksLikeTokenJson(text)) return '';
  if (!/[A-Za-z]/.test(text)) return '';
  return text;
}

function acceptedEngineOwnedPage(
  opts: { packet: CompletedEventPacket; check: DraftCheck },
  turn: WriterTurnRetryResult,
): WriterTurnRetryResult | null {
  const owned = engineOwnedWriterPage(opts.check.state, opts.packet);
  if (!owned || !isCompleteStoryPage(owned) || looksLikeProtocolResidue(owned)) return null;
  const sealed = { ...opts.check.state, completedEvent: opts.packet };
  if (!composedPageHasRequiredParts(sealed, owned)) return null;
  return {
    ...turn,
    prose: owned,
    outcome: 'fallback',
    path: 'last-resort',
    remaining: validateWriterDraft(owned, opts.check).map((issue) => issue.detail),
    draftRetry: 'painted',
  };
}

/** Pass 7 leaks have a deterministic repair. A non-empty usable page never becomes the retry line. */
function recoverUsableWriterPage(prose: string, check: DraftCheck): string {
  let next = (prose ?? '').replace(/\s+/g, ' ').trim();
  if (!next || looksLikeProtocolResidue(next)) return '';
  next = stripAliasTags(next);
  next = stripStrayAtWords(next);
  next = collapseDoubledSurname(next);
  next = dedupeAdjacentSentenceEcho(next);
  next = cleanDanglingConnectorFragment(next);
  next = cleanPlaceEchoes(next);
  next = dropTruncatedSentences(next);
  next = dropLowercaseFragments(repairMissingSpaceAfterStop(next));
  next = stripMetaGameSentences(next);
  if (proseInventsUngroundedCraft(check.state, check.playerInput, next) || proseClaimsUngroundedWork(check.state, check.playerInput, next) || proseCreditsUngroundedFeat(check.state, next)) {
    next = splitProseSentences(next).filter((sentence) => !proseInventsUngroundedCraft(check.state, check.playerInput, sentence) && !proseClaimsUngroundedWork(check.state, check.playerInput, sentence) && !proseCreditsUngroundedFeat(check.state, sentence)).join(' ');
  }
  if (fleeTurnContradicted(check, next)) {
    next = splitProseSentences(next).filter((sentence) => !fleeTurnContradicted(check, sentence)).join(' ');
  }
  if (proseInventsEmptyCrowd(check.state, check.playerInput, next)) {
    next = splitProseSentences(next).filter((sentence) => !proseInventsEmptyCrowd(check.state, check.playerInput, sentence)).join(' ');
  }
  next = splitProseSentences(next).filter((sentence) => {
    if (defeatedFoeActsLiving(check.state, sentence)) return false;
    if (proseBreaksMechanicalTruth(check.priorState, check.state, sentence)) return false;
    if (proseReversesTravel(check.state, sentence)) return false;
    if (proseErasesHostiles(check.state, sentence)) return false;
    if (npcSpeaksPlayerLine(check.playerInput, sentence)) return false;
    if (rawMannerFragment(sentence) || timeOfDayContradicted(check.state, sentence)) return false;
    if (isInternalMemoryNote(sentence)) return false;
    if (npcAddressesSelf(check.state, sentence, check.playerInput)) return false;
    if (failedSocialAgrees(check, sentence)) return false;
    if (successfulSocialRefuses(check, sentence)) return false;
    return true;
  }).join(' ');
  next = scrubInventedPersonNames(check.state, next);
  next = stripDanglingSaid(next);
  next = stripLocationEcho(check.state, next);
  next = sealedHardTruthPage(next, check) || next;
  next = next.replace(/\s+/g, ' ').trim();
  if (next.length >= 24 && /[A-Za-z]/.test(next) && !writerDraftProblems(next, check).some((p) => HARD_TRUTH.test(p))) return next;
  const kept = keepRepairedPage(check, next || prose);
  if (kept) return kept;
  const arrival = travelArrivalPage(check.state);
  return arrival && !writerDraftProblems(arrival, check).some((p) => HARD_TRUTH.test(p)) ? arrival : '';
}

const HARD_TRUTH = /^(?:Cast lock:|Mechanical lock:|Travel lock:|Flee lock:|Label lock:|Item lock:|Talk lock:|Read lock:|Fallen lock:|Quote lock:|Voice lock:|Meta lock:|Memory lock:|Social lock:|Time lock:)/;

function sealedHardTruthPage(prose: string, check: DraftCheck): string {
  const sealed = sanitizeHardTruthProse(prose, check);
  if (sealed && !writerDraftProblems(sealed, check).some((p) => HARD_TRUTH.test(p))) return sealed;
  return '';
}

function travelArrivalPage(state: GameState): string {
  const { from, here, moved } = travelEnds(state);
  if (!moved || !here) return '';
  const pc = (state.character?.name ?? 'Jax').trim() || 'Jax';
  const left = from && from.toLowerCase() !== here.toLowerCase() ? ` from ${from}` : '';
  return `${pc} arrived at ${here}${left}. The new ground opened ahead.`;
}

/** Keep the model's repaired page. Never paint a canned stay-page or a canned Talk answer. */
function usableHttpDraft(prose: string): boolean {
  const text = (prose ?? '').replace(/\s+/g, ' ').trim();
  return text.length >= 24 && /[A-Za-z]/.test(text);
}

function keepRepairedPage(check: DraftCheck, prose: string): string {
  return finalizeWriterPage(check.state, prose, check.playerInput);
}

function addressedQuotedReply(state: GameState, playerInput: string, sentence: string): boolean {
  const who = (state.completedEvent?.settledTurn?.speech?.addressee ?? '').trim()
    || (playerInput ?? '').match(/^(?:talk to|speak to|ask)\s+(?:the\s+)?(.+?)(?:\s+to\b|\s+for\b|\s+with\b|[?.!]|$)/i)?.[1]?.trim()
    || '';
  if (!who || !/["“][^"”]{4,}["”]/.test(sentence ?? '')) return false;
  return new RegExp(`\\b${who.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(sentence)
    && /\b(?:said|asked|answered|replied)\b/i.test(sentence);
}

/** A sentence copied from the settled fact is the record, not a contradiction of it. */
function sentenceStatesSettledFact(state: GameState, sentence: string): boolean {
  const record = state.completedEvent?.settledTurn;
  if (!record) return false;
  const needle = (sentence ?? '').replace(/\s+/g, ' ').trim().replace(/[.!?]+$/, '').toLowerCase();
  if (needle.length < 8) return false;
  const blobs = [record.fact, record.reason, ...(record.required ?? []), ...(record.pageSlots ?? [])];
  return blobs.some((blob) => (blob ?? '').replace(/\s+/g, ' ').toLowerCase().includes(needle));
}

function proseWithoutSettledFacts(state: GameState, prose: string): string {
  return splitProseSentences(prose).filter((sentence) => !sentenceStatesSettledFact(state, sentence)).join(' ');
}

/** True only when the page asserts the opposite of a settled fact, or leaks a hard lock. */
function settledFactsContradicted(check: DraftCheck, prose: string): boolean {
  const text = proseWithoutSettledFacts(check.state, prose).replace(/\s+/g, ' ').trim();
  if (!text) return false;
  if (proseBreaksMechanicalTruth(check.priorState, check.state, text)) return true;
  if (claimsFailedAcquisition(check.state, text)) return true;
  if (defeatedFoeActsLiving(check.state, text)) return true;
  if (fleeTurnContradicted(check, text)) return true;
  if (failedSocialAgrees(check, text)) return true;
  if (successfulSocialRefuses(check, text)) return true;
  if (proseReversesTravel(check.state, text)) return true;
  if (uiLabelInDialogue(text)) return true;
  if (proseCreditsUngroundedFeat(check.state, text)) return true;
  if (proseInventsUngroundedCraft(check.state, check.playerInput, text) || proseClaimsUngroundedWork(check.state, check.playerInput, text)) return true;
  if (settledAnswerContradicted(check.state, text)) return true;
  return false;
}

/** A quoted reply that misses a non-open settled answer contradicts that answer. A missing reply does not. */
function settledAnswerContradicted(state: GameState, prose: string): boolean {
  const packet = state.completedEvent;
  const answers = packet?.settledTurn?.speech?.answers ?? [];
  if (!packet || !answers.length || answers.every((row) => row.kind === 'open')) return false;
  const who = (packet.settledTurn?.speech?.addressee ?? '').trim();
  if (!who) {
    if (spokenLinesCoverObligations(undefined, packet, prose)) return false;
    return /["“][^"”]{2,}["”]/.test(prose ?? '');
  }
  const escaped = who.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const replies = splitProseSentences(prose).filter((sentence) =>
    new RegExp(`\\b${escaped}\\b`, 'i').test(sentence) && /["“][^"”]{2,}["”]/.test(sentence),
  );
  if (!replies.length) return false;
  return replies.some((sentence) => !spokenLinesCoverObligations(undefined, packet, sentence));
}

/** Drop only the sentences that contradict a settled fact. Consistent sentences stay. */
function dropContradictingSentences(check: DraftCheck, prose: string): string {
  if (!settledFactsContradicted(check, prose)) return prose;
  return splitProseSentences(prose)
    .filter((sentence) => sentenceStatesSettledFact(check.state, sentence) || !settledFactsContradicted(check, sentence))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function appendMissingSettledReply(state: GameState, prose: string, playerInput: string): string {
  const packet = state.completedEvent;
  const answers = packet?.settledTurn?.speech?.answers ?? [];
  if (!packet || !answers.length) return prose;
  if (spokenLinesCoverObligations(undefined, packet, prose)) return prose;
  const owned = engineOwnedWriterPage(state, packet).replace(/\s+/g, ' ').trim();
  if (!owned) return prose;
  const reply = splitProseSentences(owned).find((sentence) => /["“][^"”]{2,}["”]/.test(sentence)) ?? owned;
  if (prose.includes(reply)) return prose;
  // The listening stub is only for a page with no in-character reply.
  if (/said,\s*["']I am listening\.["']/i.test(reply) && /["“][^"”]{12,}["”]/.test(prose ?? '')) return prose;
  void playerInput;
  return `${prose} ${reply}`.replace(/\s+/g, ' ').trim();
}

function stripWriterMetaLeaks(prose: string): string {
  let next = (prose ?? '').replace(/\s+/g, ' ').trim();
  if (!next) return '';
  next = next
    .replace(/["“']?Keep only what the scene already established[\s\S]*?(?=\s+[A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)?\s+said)/gi, ' ')
    .replace(/\bI(?:'ll| will) speak for\b[^.!?]*/gi, ' ')
    .replace(/\bI already told\s+[A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+){0,2}\s*\?\s*(?:No\.?)?/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  next = splitProseSentences(next)
    .filter((sentence) => /["“]/.test(sentence) || !/\b[A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+){0,2}\s+said\.$/.test(sentence))
    .join(' ');
  const kept = splitProseSentences(next).filter((sentence) => !metaGameLeak(sentence));
  return kept.join(' ').replace(/\s+/g, ' ').trim();
}

/** An addressed turn still needs that person's reply. An untargeted call does not. */
function addressedReplyPresent(check: DraftCheck, prose: string): boolean {
  const packet = check.state.completedEvent;
  const who = (packet?.settledTurn?.speech?.addressee ?? '').trim();
  if (!who || !packet) return true;
  return spokenLinesCoverObligations(check.speech, packet, prose);
}

/** A quoted reply from the addressed person, long enough to be speech rather than a stub. */
function coherentAddressedReply(check: DraftCheck, prose: string): boolean {
  const who = (check.state.completedEvent?.settledTurn?.speech?.addressee ?? '').trim();
  if (!who || metaGameLeak(prose)) return false;
  const escaped = who.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const first = who.split(/\s+/)[0] ?? who;
  const named = new RegExp(`\\b(?:${escaped}|${first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})\\b`, 'i');
  return splitProseSentences(prose).some((sentence) => {
    if (!named.test(sentence) || !/\b(?:said|asked|answered|replied)\b/i.test(sentence)) return false;
    const quote = sentence.match(/["“]([^"”]{12,})["”]/)?.[1] ?? '';
    return !!quote && !/^i am listening\.?$/i.test(quote.trim());
  });
}

function stripSceneSystemLeaks(state: GameState, prose: string): string {
  const kind = state.completedEvent?.settledTurn?.kind;
  if (!kind || kind === 'system-read' || kind === 'stat-spend' || kind === 'stat-refuse') return prose;
  const kept = splitProseSentences(prose).filter((sentence) => {
    const narrated = sentence.replace(/["“][^"”]*["”]/g, ' ');
    if (/\bSystem\b/i.test(narrated)) return false;
    if (/\b(?:interface online|window painted itself|behind (?:his|her|their|[A-Za-z][\w'’-]+'s) eyes)\b/i.test(narrated)) return false;
    return true;
  });
  return kept.join(' ').replace(/\s+/g, ' ').trim();
}

function claimsFailedAcquisition(state: GameState, prose: string): boolean {
  const record = state.completedEvent?.settledTurn;
  if (!record || record.outcome !== 'failure' || record.verb !== 'took') return false;
  const target = (record.targets[0] ?? '').trim();
  if (target.length < 3) return false;
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b(?:took|takes|picked up|looted)\\b[^.!?]{0,48}\\b${escaped}\\b`, 'i').test(prose ?? '');
}

function hardTruthSentence(check: DraftCheck, sentence: string): boolean {
  if (npcSpeaksPlayerLine(check.playerInput, sentence)) return true;
  if (rawMannerFragment(sentence) || timeOfDayContradicted(check.state, sentence)) return true;
  const weather = check.state.sceneFacts?.weather;
  const raining = weather === 'rain' || weather === 'storm';
  const narratedWeather = sentence.replace(/["“][^"”]*["”]/g, ' ');
  if ((!weather || weather === 'unknown' || !raining || check.state.sceneFacts?.indoor) && /\brain(?:ing|ed)?\b|\bdrizzle\b|\bdownpour\b/i.test(narratedWeather)) {
    return true;
  }
  if (proseReversesTravel(check.state, sentence)) return true;
  if (proseClaimsUngroundedWork(check.state, check.playerInput, sentence)) return true;
  if (!addressedQuotedReply(check.state, check.playerInput, sentence)) {
    if (proseInventsUngroundedCraft(check.state, check.playerInput, sentence)) return true;
    if (proseBreaksMechanicalTruth(check.priorState, check.state, sentence)) return true;
  }
  if (defeatedFoeActsLiving(check.state, sentence)) return true;
  if (fleeTurnContradicted(check, sentence)) return true;
  if (failedSocialAgrees(check, sentence)) return true;
  if (successfulSocialRefuses(check, sentence)) return true;
  if (npcAddressesSelf(check.state, sentence, check.playerInput)) return true;
  if (metaGameLeak(sentence) || isInternalMemoryNote(sentence)) return true;
  if (playerQuestionOutsideQuotes(check.playerInput, sentence)) return true;
  return false;
}

function padKeptPage(check: DraftCheck, prose: string): string {
  const here = (check.state.currentLocation ?? 'The place').trim() || 'The place';
  const base = (prose ?? '').replace(/\s+/g, ' ').trim();
  const padded = `${base} ${here} held the rest of the moment.`.replace(/\s+/g, ' ').trim();
  return usableHttpDraft(padded) ? padded : '';
}

function keepUsableHttpDraft(check: DraftCheck, prose: string): string {
  return finalizeWriterPage(check.state, prose, check.playerInput);
}

/** Final seal: a rejected draft is repaired here so the raw violation never reaches the player. */
function sanitizeHardTruthProse(prose: string, check: DraftCheck): string {
  return finalizeWriterPage(check.state, prose, check.playerInput);
  let next = (prose ?? '').replace(/\s+/g, ' ').trim();
  if (!next) return '';
  const state = check.state;
  const pc = (state.character?.name ?? 'Jax').trim() || 'Jax';
  for (const item of state.inventory ?? []) {
    const name = (item.name ?? '').trim();
    if (name.length < 3) continue;
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    next = next.replace(new RegExp(`\\b${esc}(?:'s|’s)\\s+(palm|hand|hands|face|eyes|fingers|mouth)\\b`, 'gi'), `${pc}'s $1`);
  }
  next = scrubInventedPersonNames(state, next);
  next = next.replace(/\bthe\s+the\b/gi, 'the');
  next = splitProseSentences(next).filter((sentence) => !playerQuestionOutsideQuotes(check.playerInput, sentence)).join(' ');
  next = splitProseSentences(next).filter((sentence) => {
    if (proseBreaksMechanicalTruth(check.priorState, state, sentence)) return false;
    if (proseReversesTravel(state, sentence)) return false;
    if (defeatedFoeActsLiving(state, sentence)) return false;
    if (fleeTurnContradicted(check, sentence)) return false;
    if (isInternalMemoryNote(sentence)) return false;
    if (npcSpeaksPlayerLine(check.playerInput, sentence)) return false;
    if (npcAddressesSelf(state, sentence, check.playerInput)) return false;
    if (failedSocialAgrees(check, sentence)) return false;
    if (successfulSocialRefuses(check, sentence)) return false;
    if (metaGameLeak(sentence)) return false;
    if (proseClaimsUngroundedWork(state, '', sentence)) return false;
    if (proseInventsUngroundedCraft(state, check.playerInput, sentence)) return false;
    return true;
  }).join(' ');
  next = stripPostMortemHit(state, next);
  next = rewriteGeneratorTells(next, check);
  next = stripDanglingSaid(next);
  next = splitProseSentences(next).filter((sentence) => !rawMannerFragment(sentence) && !timeOfDayContradicted(state, sentence)).join(' ');
  if ((emptyTalkPromise(check, next) || talkQuestionUnanswered(check, next) || callOutUnanswered(check, next)) && (isTalkTurn(check.playerInput, check.intent) || /^(?:call out|talk to|ask)\b/i.test(check.playerInput ?? ''))) {
    const spoken = groundedTalkAnswer(check);
    if (spoken && !next.includes(spoken)) next = `${next} ${spoken}`.replace(/\s+/g, ' ').trim();
  }
  if (!settledTurnRetiresOutcomeRewrite(check.state.completedEvent?.settledTurn)) {
    next = groundInteractiveOutcome(check, next);
  }
  if (successfulSocialWon(check) && !/\b(?:agreed|very well|concession|i will help|you have my word|short nod)\b/i.test(next)) {
    const named = addressedNpcName(check.playerInput) || seatedSpeaker(check.state, addressedNpcName(check.playerInput));
    if (named) next = `${next} ${named} gave a short nod and agreed.`.replace(/\s+/g, ' ').trim();
  }
  next = collapseRepeatedReadTells(next);
  next = scrubQuotedStageDirections(next);
  next = quoteBareReadSpeech(check, next);
  if (successfulReadWithoutTell(check, next) && !pageHasReadTell(next)) {
    next = `${next} ${groundedReadTell(check)}`.replace(/\s+/g, ' ').trim();
  }
  next = collapseRepeatedReadTells(next);
  next = stripLocationEcho(state, next).replace(/\s+/g, ' ').trim();
  if (next.length >= 24 && /[A-Za-z]/.test(next)) return next;
  if (next.length >= 8 && /[A-Za-z]/.test(next)) {
    const padded = keepUsableHttpDraft(check, next);
    if (padded) return padded;
  }
  return keepUsableHttpDraft(check, next || prose);
}

function timeOfDayContradicted(state: GameState, prose: string): boolean {
  const slot = (state.sceneFacts?.timeOfDay ?? '').toLowerCase();
  const text = prose ?? '';
  if (slot === 'dawn' && /\b(?:day(?:'s|’s) light began to fade|getting late|low sun)\b/i.test(text)) return true;
  if (slot === 'night' && /\b(?:low sun|day(?:'s|’s) light|morning light)\b/i.test(text)) return true;
  if (slot === 'morning' && /\b(?:day was getting late|light began to fade|night had fallen)\b/i.test(text)) return true;
  return false;
}

function stripPostMortemHit(state: GameState, prose: string): string {
  const kill = state.sceneFacts?.lastKill;
  if (kill?.outcome !== 'victory' || kill.turn !== state.turn) return prose;
  const esc = kill.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const toldDown = /\b(?:down|fell|collapsed|died|dead|did not get up|did not rise)\b/i.test(prose);
  if (!toldDown) return prose;
  return splitProseSentences(prose).filter((sentence) => !new RegExp(`\\b${esc}\\b[^.!?]*\\bhit\\b`, 'i').test(sentence)).join(' ');
}

function callOutUnanswered(check: DraftCheck, prose: string): boolean {
  if (!/^(?:call out)\b/i.test(check.playerInput ?? '')) return false;
  return !/["“][^"”]{8,}["”]/.test(prose ?? '');
}

function groundInteractiveOutcome(check: DraftCheck, prose: string): string {
  const act = (check.playerInput ?? '').replace(/\s+/g, ' ').trim();
  const text = (prose ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return text;
  if (/^(?:forge|craft)\b/i.test(act) && !/\b(?:forge|horseshoe|anvil|hammer|could not|did not forge|no forge)\b/i.test(text)) {
    return `${text} No horseshoe was forged; the work never started.`.replace(/\s+/g, ' ').trim();
  }
  if (/^(?:take|loot|pick up)\b/i.test(act) && !/^take stock\b/i.test(act) && !/\b(?:took|picked up|nothing|did not find|was not there|no )\b/i.test(text)) {
    const item = act.replace(/^(?:take|loot|pick up)\s+(?:the\s+)?/i, '').trim() || 'item';
    const held = (check.state.inventory ?? []).some((row) => (row.name ?? '').toLowerCase().includes(item.toLowerCase()));
    const pluralLoot = /,|\bor\b|\band\b|\b(?:cores|coins|gear|items)\b/i.test(item);
    return `${text} ${held ? `The ${item} was already in hand.` : `No ${item} ${pluralLoot ? 'were' : 'was'} there to take.`}`.replace(/\s+/g, ' ').trim();
  }
  if (
    /^take stock\b/i.test(act)
    && check.state.completedEvent?.primaryEvent?.kind !== 'system-read'
    && !/\b(?:HP|carried|bag|Shortsword|Tunic)\b/i.test(text)
  ) {
    const hp = check.state.character?.hp ?? 0;
    const maxHp = check.state.character?.maxHp ?? hp;
    const bag = (check.state.inventory ?? []).map((row) => row.name).filter(Boolean).join(', ') || 'nothing carried';
    return `${text} HP ${hp} / ${maxHp}; carried ${bag}.`.replace(/\s+/g, ' ').trim();
  }
  return text;
}

function talkQuestionUnanswered(check: DraftCheck, prose: string): boolean {
  if (!isTalkTurn(check.playerInput, check.intent) && !/^(?:talk to|ask)\b/i.test(check.playerInput ?? '')) return false;
  const asked = /\?/.test(check.playerInput ?? '') || /\b(?:where|what|who|why|how)\b/i.test(check.playerInput ?? '');
  if (!asked) return false;
  return !/["“][^"”]{8,}["”]/.test(prose ?? '');
}

function cleanSceneFact(fact: string): boolean {
  const text = (fact ?? '').trim();
  return text.length > 8 && !isInternalMemoryNote(text);
}

function addressedNpcName(playerInput: string): string {
  return (playerInput ?? '').match(/^(?:talk to|speak to|ask|read|persuade|call out(?:\s+to)?)\s+(?:the\s+)?(.+?)(?:\s+(?:about|where|what|who|why|how|if|to)\b|[?.!,]|$)/i)?.[1]?.trim() ?? '';
}

function seatedSpeaker(state: GameState, named?: string): string {
  const present = (state.sceneFacts?.present ?? []).map((n) => (n ?? '').trim()).filter(Boolean);
  const want = (named ?? '').trim().toLowerCase();
  if (!want) return '';
  const hit = present.find((n) => n.toLowerCase() === want || n.toLowerCase().includes(want) || want.includes(n.toLowerCase()));
  return hit ?? '';
}

function naturalTraitTell(fact: string): string {
  const stripped = stripGeneratorTags(fact).replace(/^manner:\s*/i, '').replace(/\.$/, '').trim();
  if (/^[A-Za-z][A-Za-z\s-]{1,40}$/.test(stripped)) {
    return 'paused before answering';
  }
  return stripped.replace(/\b(?:a|an)\s+[a-z][a-z\s-]{1,30}\s+(?:manner|look)\b/gi, 'paused before answering');
}

function stripDanglingSaid(prose: string): string {
  return (prose ?? '')
    .replace(/\b([A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)?)\s+said,\s*(?=["”]?\s*(?:[.!?]|$))/g, '')
    .replace(/\b([A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)?)\s+said,\s+[a-z][^"“”]*\./g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function rawMannerFragment(prose: string): boolean {
  return /\b(?:a|an)\s+[a-z][a-z\s-]{1,30}\s+manner\b/i.test(prose ?? '')
    || /\bface and manner\b/i.test(prose ?? '')
    || /\btell:\s*[a-z]{3,20}\b/i.test(prose ?? '')
    || /\b(?:a|an)\s+(?:informant|cowardly|nervous|guarded|wary|sly)\s+look\b/i.test(prose ?? '')
    || /\b(?:said|says),\s*(?:softly\s+)?(?:past|with|in)\b/i.test(prose ?? '');
}

function groundedTalkAnswer(check: DraftCheck): string {
  if (!isTalkTurn(check.playerInput, check.intent) && !/^(?:talk to|ask|call out(?:\s+to)?)\b/i.test(check.playerInput ?? '')) return '';
  const named = addressedNpcName(check.playerInput);
  const speaker = seatedSpeaker(check.state, named);
  if (!speaker) return '';
  const mem = (check.state.npcMemories ?? []).find((m) => m.npcName.toLowerCase() === speaker.toLowerCase() || speaker.toLowerCase().includes(m.npcName.toLowerCase()));
  const facts = mem?.facts ?? [];
  const spokenFact = facts.find((f) => cleanSceneFact(f) && !/^(?:manner:|flavour seed|bible roster)/i.test(f.trim()));
  const fact = spokenFact
    ? spokenFact.replace(/["“”]/g, '').slice(0, 140)
    : '';
  if (!fact || isInternalMemoryNote(fact) || /^(?:a |an )?(?:pause|paused) before answering$/i.test(fact)) {
    const here = (check.state.currentLocation ?? 'this place').trim() || 'this place';
    return `${speaker} said, "I am still here at ${here}."`;
  }
  return `${speaker} said, "${fact}"`;
}

function rewriteGeneratorTells(prose: string, check: DraftCheck): string {
  const text = prose ?? '';
  if (!/\b(?:Flavour seed|Datasworn|Bible roster)\b/i.test(text)) return text;
  return splitProseSentences(text).map((sentence) => {
    if (!/\b(?:Flavour seed|Datasworn|Bible roster)\b/i.test(sentence)) return sentence;
    const named = addressedNpcName(check.playerInput) || seatedSpeaker(check.state, addressedNpcName(check.playerInput));
    const trait = naturalTraitTell(sentence.replace(/^.*?(?:tell|showed)[:\s]*/i, ''));
    const who = named || 'They';
    return `${who} showed a clear tell: ${trait}.`;
  }).join(' ');
}

function playerQuestionOutsideQuotes(playerInput: string, prose: string): boolean {
  const asked = (playerInput ?? '').replace(/\s+/g, ' ').trim();
  if (!/\?/.test(asked)) return false;
  const bare = asked.replace(/^(?:talk to|speak to|ask)\s+\S+(?:\s+\S+)?\s+/i, '').replace(/[?.!]+$/g, '').trim();
  if (bare.length < 8) return false;
  const outside = (prose ?? '').replace(/["“][^"”]*["”]/g, ' ');
  return outside.toLowerCase().includes(bare.toLowerCase());
}

function groundedReadTell(check: DraftCheck): string {
  const named = (check.playerInput ?? '').replace(/^read\s+/i, '').trim();
  const target = seatedSpeaker(check.state, named) || named || 'The person here';
  const mem = (check.state.npcMemories ?? []).find((m) => m.npcName.toLowerCase() === target.toLowerCase() || target.toLowerCase().includes(m.npcName.toLowerCase()));
  const raw = (mem?.facts ?? []).find((f) => cleanSceneFact(f) || /(?:flavour seed|datasworn|manner:|bible roster)/i.test(f));
  if (raw) {
    const tell = isInternalMemoryNote(raw) || /(?:flavour seed|datasworn|bible roster|manner:)/i.test(raw)
      ? naturalTraitTell(raw)
      : raw.replace(/["“”]/g, '').slice(0, 120);
    if (tell && !/\bmanner\b/i.test(tell)) return `${target} showed a clear tell: ${tell}.`;
  }
  const beast = isBeastReadTarget(check, target);
  const variants = beast
    ? [
        `${target} flicked an ear and did not come closer.`,
        `${target} kept its weight low and watched the nearest gap.`,
        `${target} sniffed once and held still.`,
        `${target} shifted on its feet and did not look away.`,
      ]
    : [
        `${target} watched the doorway and kept both hands still.`,
        `${target} glanced once at the nearest exit, then back again.`,
        `${target} shifted their weight and did not smile.`,
        `${target} held the pause a beat longer than the room needed.`,
        `${target} kept their eyes on the nearest face and did not look away.`,
        `${target} folded both hands and waited for the next word.`,
      ];
  const recent = (check.state.log ?? [])
    .filter((entry) => entry.role === 'gm')
    .slice(-12)
    .map((entry) => entry.content ?? '')
    .join(' ');
  const unused = variants.filter((line) => !recent.includes(line));
  const pool = unused.length ? unused : variants;
  const pick = Math.abs((check.state.turn ?? 0) + target.length) % pool.length;
  return pool[pick]!;
}

function uiLabelInDialogue(prose: string): boolean {
  return /["“]\s*(?:Talk to|Read|Ask)\s+[A-Z][^"”]*["”]/.test(prose ?? '');
}

function defeatedFoeActsLiving(state: GameState, prose: string): boolean {
  const names = [
    ...(state.defeatedFoes ?? []),
    state.sceneFacts?.lastKill?.outcome === 'victory' ? state.sceneFacts.lastKill.name : '',
  ].filter(Boolean);
  const text = prose ?? '';
  for (const name of names) {
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${esc}\\b[^.!?]{0,40}\\b(?:stirred|stopped talking|watched|said|asked|hit|struck|attacked)\\b`, 'i').test(text)) return true;
    if (new RegExp(`\\b${esc}\\b[^.!?]{0,24}\\bhit them\\b`, 'i').test(text)) return true;
  }
  const kill = state.sceneFacts?.lastKill;
  if (kill?.outcome === 'victory' && kill.turn === state.turn) {
    const esc = kill.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const sentences = text.split(/(?<=[.!?])\s+/);
    const diedAt = sentences.findIndex((s) => new RegExp(`\\b${esc}\\b`, 'i').test(s) && /\b(?:down|fell|collapsed|died|dead|killed)\b/i.test(s));
    if (diedAt >= 0 && sentences.slice(diedAt + 1).some((s) => new RegExp(`\\b${esc}\\b`, 'i').test(s) && /\b(?:hit|struck|attacked|swung)\b/i.test(s))) {
      return true;
    }
  }
  return false;
}

function emptyTalkPromise(check: DraftCheck, prose: string): boolean {
  if (!isTalkTurn(check.playerInput, check.intent)) return false;
  const quotes = [...(prose ?? '').matchAll(/["“]([^"”]+)["”]/g)].map((m) => m[1] ?? '');
  if (!quotes.length) return true;
  return quotes.every((q) => /^(?:here's what i can tell you|i will answer|i'll answer|i'll tell you|ask,?|let me tell you what i saw|i'll tell you what i saw|i'll tell you what i know)\b/i.test(q.trim()) && !/[.!?].+\w/.test(q));
}

function successfulReadWithoutTell(check: DraftCheck, prose: string): boolean {
  if (!/^read\b/i.test(check.playerInput ?? '')) return false;
  const outcome = (check.state.lastCheckResult?.outcome ?? '').toLowerCase();
  if (outcome !== 'success' && !/succeed|success/i.test(check.engineFact ?? '')) return false;
  return !pageHasReadTell(prose ?? '');
}

function pageHasReadTell(prose: string): boolean {
  const text = prose ?? '';
  if (/\b(?:scar|glance|glanced|tell|clue|notice|saw|favor|limp|ink|mud|hidden|truth|folded both hands|kept both hands still|held the pause|nearest exit|flicked an ear|weight low|sniffed once)\b/i.test(text)) {
    return true;
  }
  return /\b(?:studied|watched|kept|shoulders|door|hands|pause|looked|observed)\b/i.test(text)
    && /\b[A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)?\b/.test(text);
}

function isBeastReadTarget(check: DraftCheck, target: string): boolean {
  const name = `${target} ${check.state.activeEncounter?.name ?? ''}`.toLowerCase();
  return /\b(?:rat|wolf|beast|hound|spider|boar|bear|goblin|skeleton|bat|snake|drake|horror|monster)\b/i.test(name);
}

function collapseRepeatedReadTells(prose: string): string {
  const seen = new Set<string>();
  return splitProseSentences(prose).filter((sentence) => {
    const key = (sentence.match(/\b(?:folded both hands and waited for the next word|watched the doorway and kept both hands still|held the pause a beat longer than the room needed|glanced once at the nearest exit, then back again|flicked an ear and did not come closer|kept its weight low and watched the nearest gap)\b/i) ?? [])[0]?.toLowerCase();
    if (!key) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).join(' ');
}

function scrubQuotedStageDirections(prose: string): string {
  return (prose ?? '').replace(/\b([A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)?)\s+said,\s*"((?:a |an )?(?:pause|paused) before answering|[^"]{0,40}\b(?:tell|manner|pause before answering)\b[^"]*)"/gi, '$1 paused before answering.');
}

function quoteBareReadSpeech(check: DraftCheck, prose: string): string {
  if (!/^read\b/i.test(check.playerInput ?? '')) return prose;
  return splitProseSentences(prose).map((sentence) => {
    const bare = sentence.replace(/^["“]|["”]$/g, '').trim();
    if (/^(?:My name isn't|What are you looking for|What is it you want to know)\b/i.test(bare) && !/["“]/.test(sentence)) {
      const named = (check.playerInput ?? '').replace(/^read\s+/i, '').trim() || 'They';
      return `${named} said, "${bare.replace(/[.]+$/, '')}."`;
    }
    return sentence;
  }).join(' ');
}

function foldAsk(text: string): string {
  return (text ?? '').toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();
}

/** Drop the speech verb and the addressee, and stop before the question itself. */
function askedRemainder(playerInput: string): string {
  let rest = (playerInput ?? '').replace(/\s+/g, ' ').trim();
  const spoke = /^(?:talk to|speak to|ask|read)\b/i.test(rest);
  rest = rest.replace(/^(?:talk to|speak to|ask|read)\s+/i, '');
  if (spoke) rest = rest.replace(/^(?:[Tt]he\s+)?[A-Z][\w'’-]*(?:\s+[A-Z][\w'’-]*){0,2}\s*/, '');
  return rest.replace(/[?.!]+$/g, '').trim();
}

function questionCores(asked: string): string[] {
  const folded = foldAsk(asked);
  if (!folded) return [];
  const parts = folded.split(/\?+/).map((part) => part.replace(/[?.!]+$/g, '').trim()).filter((part) => part.length >= 8);
  return parts.length ? parts : (folded.length >= 8 ? [folded] : []);
}

function quoteEchoesQuestion(quote: string, core: string): boolean {
  const q = foldAsk(quote).replace(/[?.!]+$/g, '');
  const c = foldAsk(core).replace(/[?.!]+$/g, '');
  if (q.length < 8 || c.length < 8) return false;
  // A real answer may share nouns with the question. Only a repeated question counts as an echo.
  if (q === c) return true;
  return /\?/.test(quote) && (q.includes(c) || c.includes(q));
}

function playerSpokenCore(playerInput: string): string {
  return foldAsk(askedRemainder(playerInput) || playerInput)
    .replace(/^(?:i |i'm |i am )/, '')
    .replace(/[?.!]+$/g, '')
    .trim();
}

function ngrams(text: string, n: number): string[] {
  const words = foldAsk(text).replace(/[^a-z0-9'\s]/g, ' ').split(/\s+/).filter((w) => w.length > 1);
  const out: string[] = [];
  for (let i = 0; i + n <= words.length; i++) out.push(words.slice(i, i + n).join(' '));
  return out;
}

const ECHO_STOP = new Set(['the', 'and', 'for', 'you', 'your', 'that', 'this', 'with', 'from', 'have', 'will', 'just', 'need', 'want', 'what', 'who', 'how', 'are', 'was', 'were', 'been', 'they', 'them', 'then', 'than', 'into', 'onto', 'about']);

function contentWords(text: string): string[] {
  return foldAsk(text).replace(/[^a-z0-9'\s]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !ECHO_STOP.has(w));
}

function quoteEchoesPlayerLine(quote: string, playerInput: string): boolean {
  const q = foldAsk(quote).replace(/[?.!]+$/g, '');
  const core = playerSpokenCore(playerInput);
  if (q.length < 12 || core.length < 12) return false;
  const asked = askedRemainder(playerInput);
  const isQuestion = /\?/.test(playerInput ?? '')
    || /^(?:ask|where|what|who|why|how|whether|if)\b/i.test((playerInput ?? '').trim())
    || /^(?:where|what|who|why|how|whether|if)\b/i.test(asked);
  // A real answer may restate the asked fact. Only a repeated question counts as an echo.
  if (isQuestion) {
    if (q === core) return true;
    return /\?/.test(quote) && (q.includes(core) || core.includes(q) || q.includes(asked.toLowerCase()));
  }
  if (core.includes(q) || q.includes(core)) return true;
  const spoken = foldAsk(playerInput).replace(/[?.!]+$/g, '');
  if (spoken.length >= 12 && (q.includes(spoken) || spoken.includes(q))) return true;
  const grams = ngrams(core, 5);
  if (grams.some((gram) => gram.length >= 16 && q.includes(gram))) return true;
  const offerGrams = ngrams(contentWords(spoken || core).join(' '), 3);
  const quoteGrams = new Set(ngrams(contentWords(q).join(' '), 3));
  const shared = offerGrams.filter((gram) => quoteGrams.has(gram));
  // An offer or typed statement repeated by the NPC is an echo, including a line that also asks.
  if (shared.length >= 2) return true;
  return shared.length >= 1;
}

function npcSpeaksPlayerLine(playerInput: string, prose: string): boolean {
  const line = (playerInput ?? '').replace(/\s+/g, ' ').trim();
  const text = prose ?? '';
  const quotes = [...text.matchAll(/["“]([^"”]+)["”]/g)].map((m) => m[1] ?? '');
  if (quotes.some((q) => /\b(?:am i|what floor am i|what(?:'s| is) left to (?:clear|beat))\b/i.test(q))) return true;
  if (quotes.some((q) => quoteEchoesPlayerLine(q, line))) return true;
  const asked = askedRemainder(line);
  if (asked.length < 8) return false;
  const cores = questionCores(asked);
  if (!cores.length) return false;
  if (quotes.some((q) => cores.some((core) => quoteEchoesQuestion(q, core)))) return true;
  const outside = foldAsk(text.replace(/["“][^"”]*["”]/g, ' '));
  return cores.some((core) => core.length >= 12 && outside.includes(core));
}

function npcAddressesSelf(state: GameState, prose: string, playerInput: string): boolean {
  const text = prose ?? '';
  const re = /([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+(?:said|asked|answered|replied|told),\s*["“]([^"”]+)["”]/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    const first = (match[1] ?? '').split(/\s+/)[0] ?? '';
    const quote = match[2] ?? '';
    const esc = first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (first.length >= 3 && new RegExp(`(?:^|[,!]\\s*)${esc}\\b|,\\s*${esc}\\b|\\b${esc}\\s*[.!?]$`, 'i').test(quote)) return true;
    if (first.length >= 3 && new RegExp(`\\byou(?:'re|’re| are)\\s+${esc}\\b`, 'i').test(quote)) return true;
  }
  const addressed = (playerInput ?? '').match(/^(?:talk to|speak to|ask|read)\s+(?:the\s+)?(.+)$/i)?.[1]?.trim();
  if (addressed && /\b(?:i will|i'll)\s+tell\s+(?:her|him)\b/i.test(text)) return true;
  if (/\bvouch\b/i.test(playerInput ?? '') && /\b(?:i'll|i will)\s+vouch\b/i.test(text)) {
    const who = addressedNpcName(playerInput) || addressed || '';
    const target = (playerInput ?? '').match(/\bwith\s+(?:the\s+)?([A-Za-z][\w'’-]*(?:\s+[A-Za-z][\w'’-]*){0,2})/i)?.[1]?.trim() ?? '';
    const speaker = who.toLowerCase();
    const want = target.toLowerCase();
    const speakerFirst = speaker.split(/\s+/)[0] ?? '';
    const targetFirst = want.split(/\s+/)[0] ?? '';
    if (who && want && (speaker === want || speaker.includes(want) || want.includes(speakerFirst) || (speakerFirst && speakerFirst === targetFirst))) {
      return true;
    }
  }
  return false;
}

function successfulSocialWon(check: DraftCheck): boolean {
  const outcome = (check.state.lastCheckResult?.outcome ?? '').toLowerCase();
  const won = outcome === 'success' || /\bsuccess\b/i.test(check.engineFact ?? '');
  if (!won) return false;
  const social = `${check.state.lastCheckResult?.label ?? ''} ${check.playerInput ?? ''} ${check.engineFact ?? ''}`;
  return /persuasion|deception|intimidation|persuade|convince|social/i.test(social);
}

function successfulSocialRefuses(check: DraftCheck, prose: string): boolean {
  const outcome = (check.state.lastCheckResult?.outcome ?? '').toLowerCase();
  const won = outcome === 'success' || /\bsuccess\b/i.test(check.engineFact ?? '');
  if (!won) return false;
  const social = `${check.state.lastCheckResult?.label ?? ''} ${check.playerInput ?? ''} ${check.engineFact ?? ''}`;
  if (!/persuasion|deception|intimidation|persuade|convince|social|call out/i.test(social)) return false;
  return /\b(?:you'll need more than|will not|won't|cannot|can't|refuse|pretty appeal|civic duty)\b/i.test(prose ?? '');
}

function failedSocialAgrees(check: DraftCheck, prose: string): boolean {
  const outcome = (check.state.lastCheckResult?.outcome ?? '').toLowerCase();
  const failed = outcome === 'failure' || /\bcheck failed\b/i.test(check.engineFact ?? '');
  if (!failed) return false;
  const social = `${check.state.lastCheckResult?.label ?? ''} ${check.playerInput ?? ''} ${check.engineFact ?? ''}`;
  if (!/persuasion|deception|intimidation|persuade|convince|social|vouch/i.test(social)) return false;
  const text = prose ?? '';
  if (/\b(?:will not|won't|cannot|can't|refuse|not help|no support)\b/i.test(text)) return false;
  return /\b(?:i'll put in a word|i will put in a word|i'll vouch|i will vouch|i'll take|i will take|agreed|deal|very well|i will help|i'll help|you have my support|i will stand with you|i'll stand with you|you have my word|consider it done|i will speak for you|i'll speak for you)\b/i.test(text);
}

function brokenDialogueQuote(prose: string): boolean {
  const text = prose ?? '';
  const marks = (text.match(/"/g) ?? []).length;
  if (marks % 2 === 1) return true;
  return /"[^"]*,"\s+and\s+[a-z]/i.test(text);
}

function locationEcho(state: GameState, prose: string): boolean {
  const place = (state.currentLocation ?? '').trim();
  if (place.length < 4) return false;
  const head = place.split(/\s+/)[0] ?? '';
  if (head.length < 4) return false;
  const esc = place.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b\\w*${head}\\w*\\s+(?:behind\\s+)?${esc}\\b`, 'i').test(prose ?? '');
}

function stripLocationEcho(state: GameState, prose: string): string {
  const place = (state.currentLocation ?? '').trim();
  if (!place) return prose;
  const head = place.split(/\s+/)[0] ?? '';
  if (head.length < 4) return prose;
  const esc = place.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return (prose ?? '')
    .replace(new RegExp(`\\bshadows behind ${esc}\\b`, 'gi'), place)
    .replace(new RegExp(`\\bshadowed ${esc}\\b`, 'gi'), place);
}

function fleeTurnContradicted(check: DraftCheck, prose: string): boolean {
  const fled = /\b(?:try to flee|flee|escape|fled)\b/i.test(check.playerInput ?? '')
    || /\b(?:fled|escaped)\b/i.test(check.engineFact ?? '');
  if (!fled) return false;
  const text = prose ?? '';
  if (/\b(?:swung|struck|slashed|stabbed|lunged)\b/i.test(text)) return true;
  if (/\bturned and ran\b/i.test(text)) return true;
  return /\b(?:ran off|stumbled back)\b/i.test(text) && !/\b(?:broke away|got away|fled|escaped)\b/i.test(text);
}

const TRUNCATED_END = /\b(?:nearly|almost|about|toward|towards|into|onto|with|without|from|the|a|an)\s*[.!?]\s*$/i;

/** Drop a sentence that ends on a dangling adverb, article, or preposition. */
function dropTruncatedSentences(prose: string): string {
  const sentences = splitProseSentences(prose ?? '');
  if (!sentences.length) return (prose ?? '').trim();
  const kept = sentences.filter((sentence) => !TRUNCATED_END.test(sentence.trim()));
  const next = kept.join(' ').replace(/\s+/g, ' ').trim();
  return next || (prose ?? '').replace(TRUNCATED_END, '').replace(/\s+/g, ' ').trim();
}

/** Drop a sentence that names the player or the game window. Keep the rest of the page. */
function stripMetaGameSentences(prose: string): string {
  const text = (prose ?? '').replace(/\s+/g, ' ').trim();
  if (!text || !metaGameLeak(text)) return text;
  const kept = splitProseSentences(text).filter((sentence) => !metaGameLeak(sentence));
  const next = kept.join(' ').replace(/\s+/g, ' ').trim();
  if (next.length >= 24) return next;
  return next;
}

/** Drop rain sentences when the locked sky is not rain. A failed rewrite must not seal the rainy draft. */
function recoverWeatherLockPage(prose: string, state: GameState): string {
  const weather = state.sceneFacts?.weather;
  const indoor = !!state.sceneFacts?.indoor;
  const raining = weather === 'rain' || weather === 'storm';
  if (raining && !indoor) return '';
  const rainBit = /\brain(?:ing|ed)?\b|\bdrizzle\b|\bdownpour\b/i;
  if (!rainBit.test((prose ?? '').replace(/["“][^"”]*["”]/g, ' '))) return '';
  const kept = splitProseSentences(prose).filter((s) => !rainBit.test(s.replace(/["“][^"”]*["”]/g, ' ')));
  let next = kept.join(' ').replace(/\s+/g, ' ').trim();
  if (storySentences(next) < 2) {
    const sky = !weather || weather === 'unknown' ? 'clear' : weather;
    const fill = indoor ? 'The room stayed dry.' : `The air stayed ${sky}.`;
    next = `${next} ${fill}`.replace(/\s+/g, ' ').trim();
  }
  return storySentences(next) >= 2 && !rainBit.test(next.replace(/["“][^"”]*["”]/g, ' ')) ? next : '';
}

/** After the fact gate, one final check. A missing required slot uses the engine-owned page. */
export async function recoverPostGatePage(opts: {
  state: GameState;
  playerInput: string;
  prose: string;
  rewrite: (problem: string) => Promise<string>;
}): Promise<string> {
  const sealed = finalizeWriterPage(opts.state, opts.prose, opts.playerInput);
  const state = opts.state.completedEvent?.settledTurn
    ? opts.state
    : { ...opts.state, completedEvent: { ...(opts.state.completedEvent ?? {}), settledTurn: sealSettledTurn(opts.state, opts.playerInput) } as CompletedEventPacket };
  if (composedPageHasRequiredParts(state, sealed)) return sealed;
  if (state.completedEvent) return finalizeWriterPage(state, engineOwnedWriterPage(state, state.completedEvent), opts.playerInput);
  return sealed;
}
/** "thugs" → "thug", "thieves" → "thief", "witches" → "witch": one member of a group held here. */
function oneOfGroup(plural: string): string | null {
  const w = plural.toLowerCase();
  if (!/s$/.test(w) || /ss$/.test(w)) return null;
  if (/ies$/.test(w)) return w.replace(/ies$/, 'y');
  if (/ves$/.test(w)) return w.replace(/ves$/, 'f');
  if (/(?:ch|sh|x|z)es$/.test(w)) return w.replace(/es$/, '');
  return w.replace(/s$/, '');
}
/** `Talk to Dara` / `Ask Dara what they want` names the person who must speak. */
function addressedTalkName(playerInput: string, here: string[], engineFact = ''): string {
  const hit = (want: string) => here.find((p) => p.toLowerCase() === want.toLowerCase() || p.toLowerCase().startsWith(`${want.toLowerCase()} `) || want.toLowerCase().startsWith(`${p.toLowerCase()} `)) ?? '';
  // The open reaction slot is the settled speaker. An action id such as meeting:thugs is not.
  const slot = (engineFact ?? '').match(/NPC reaction slot open for\s+([^.]+)/i)?.[1]?.trim() ?? '';
  if (slot) {
    const found = hit(slot);
    if (found) return found;
    if (slot.length >= 3) return slot;
  }
  const line = (playerInput ?? '').replace(/\s+/g, ' ').trim();
  const named = line.match(/^(?:talk to|speak to|ask|tell)\s+(?:the\s+)?(.+?)(?:\s+what\b|\s+about\b|\s+why\b|[?.!]|$)/i)?.[1]?.trim() ?? '';
  if (named) {
    const found = hit(named);
    if (found) return found;
  }
  return here.find((p) => p.length >= 3 && new RegExp(`\\b${escRe(p)}\\b`, 'i').test(line)) ?? '';
}
/** The addressed person is named beside a quoted line. A bystander quote does not count. */
function addressedSpeakerQuoted(prose: string, name: string): boolean {
  const sentences = splitProseSentences(prose);
  const spoken = (s: string | undefined) => hasQuote(s ?? '') || /'[^']{3,}'/.test(s ?? '');
  const unquoted = (s: string | undefined) => (s ?? '').replace(/["“][^"“”]*["”]/g, ' ').replace(/'[^']{3,}'/g, ' ');
  return sentences.some((s, i) => {
    if (!spoken(s)) return false;
    // A named speaker on the quote sentence owns the line. A bystander name there is not the addressee.
    if (speakerHere(unquoted(s), hereNames(prose, name))) return speakerHere(unquoted(s), [name]);
    if (speakerHere(`${unquoted(sentences[i - 1])} ${unquoted(s)}`, [name])) return true;
    // "he said" is the addressed person when that person is named in the same beat and no other speaker owns the line.
    const pronoun = /\b(?:he|she|they)\s+(?:said|asked|replied|answered)\b/i.test(unquoted(s));
    if (!pronoun) return false;
    let end = i;
    while (end + 1 < sentences.length && spoken(sentences[end + 1]) && !/\b(?:said|asked|replied|answered)\b/i.test(unquoted(sentences[end + 1]))) end += 1;
    const beat = `${unquoted(sentences[i - 1])} ${unquoted(s)} ${unquoted(sentences[end + 1])}`;
    return speakerHere(beat, [name]);
  });
}
function hereNames(prose: string, addressed: string): string[] {
  const found = (prose.match(/\b[A-Z][a-z'’-]+(?:\s+[A-Z][a-z'’-]+)?\b/g) ?? [])
    .filter((word) => !/^(?:He|She|They|Him|Her|Them|His|Their|The|A|An)$/i.test(word));
  return [...new Set([addressed, ...found])];
}
/** Outside-quote words name someone here (full display, given name, or one of a held group). */
function speakerHere(bare: string, here: string[]): boolean {
  return here.some((p) => {
    if (new RegExp(`\\b${escRe(p)}\\b`, 'i').test(bare)) return true;
    const words = p.split(/\s+/).filter((w) => /^[A-Z][a-z'’-]{2,}$/.test(w));
    if (words.length > 1 && words.some((w) => new RegExp(`\\b${escRe(w)}\\b`).test(bare))) return true;
    const last = p.split(/\s+/).pop() ?? '';
    const one = /^[a-z]/.test(last) ? oneOfGroup(last) : null;
    return !!one && new RegExp(`\\b(?:a|an|one|another|the)\\s+(?:[\\w'’-]+\\s+){0,3}?${escRe(one)}\\b`, 'i').test(bare);
  });
}
const sameName = (a: string, b: string) => {
  const bare = (s: string) => s.replace(/^(?:the|a|an)\s+/i, '').trim().toLowerCase();
  return !!bare(a) && bare(a) === bare(b);
};
/** Lines a person here may be quoted saying (topics, card want, lore, their quest) — never archetype motive. */
export function backedAnswerFacts(state: GameState, name: string): string[] {
  const facts = authoredTopicsFor(name).map((t) => t.line);
  // OP-1: a road meeting's speaker is backed by its opener idea's gist.
  facts.push(...roadMeetingOpenerLines(state, name));
  if (isOpeningCastSpeaker(state, name)) {
    facts.push(shortCardWant(state));
  }
  // Their story role and the offer they brought: the live writer answers from these.
  const cast = openingCastFacts(state, name);
  if (cast?.role) facts.push(`${name} is here: ${cast.role}.`);
  if (cast?.offer) facts.push(`What they offer: ${cast.offer}`);
  const memory = (state.npcMemories ?? []).find(
    (m) => sameName(m.npcName, name) || (m.aliases ?? []).some((a) => sameName(a, name))
  );
  const names = [name, ...(memory ? [memory.npcName, ...(memory.aliases ?? [])] : [])].filter(Boolean);
  const isThem = (n?: string) => !!n && names.some((x) => isGiverName(x, n));
  for (const card of state.lorebook ?? []) {
    // tt-fix-7 — a harvest card's summary is a placeholder ("Met in play. Details unfold through conversation."), not a line.
    if (card.id?.startsWith('harvest-npc-')) continue;
    if (card.type === 'npc' && (isThem(card.name) || (card.keywords ?? []).some(isThem))) {
      facts.push(...splitProseSentences(card.summary ?? '').slice(0, 4));
    }
  }
  for (const q of state.quests ?? []) {
    if (q.status !== 'active') continue;
    const takesPart = isThem(q.giver) || (q.objectives ?? []).some((o) => (o.people ?? []).some(isThem));
    if (!takesPart) continue;
    facts.push(...splitProseSentences(q.description ?? '').slice(0, 3));
    facts.push(...(q.objectives ?? []).filter((o) => !o.completed).map((o) => o.description));
  }
  return [...new Set(facts.map((f) => f.replace(/\s+/g, ' ').trim()).filter((f) => f.length > 3))];
}
const FACT_STOP = new Set(['that', 'this', 'with', 'from', 'they', 'them', 'their', 'what', 'want', 'wants', 'have', 'here', 'there', 'were', 'will', 'your', 'about', 'into', 'just']);
const factWords = (s: string) =>
  new Set((s.toLowerCase().match(/[a-z][a-z'’-]{3,}/g) ?? []).map((w) => w.replace(/(?:ing|ed|es|s)$/, '')).filter((w) => !FACT_STOP.has(w)));
/** The quoted words carry a backed fact: two of its content words, or all of a short one's. */
export function quoteHeldToFacts(quoted: string, facts: string[]): boolean {
  const said = factWords(quoted);
  return facts.some((f) => {
    const words = [...factWords(f)];
    const shared = words.filter((w) => said.has(w)).length;
    return shared >= Math.min(2, words.length) && shared > 0;
  });
}
const SELF_TITLE = /^(?:father|mother|brother|sister|sir|lady|lord|old|captain|master|mistress|the)$/i;
/** tt-fix-7 — quoted words naming their own speaker ("Aldous wants to know…", said by Aldous) are a note read out, not speech. */
export function speaksOfSelf(quoted: string, speaker: string): boolean {
  const parts = speaker.split(/\s+/).filter((w) => w.length > 2 && /^[A-Z]/.test(w) && !SELF_TITLE.test(w));
  return parts.some((w) => new RegExp(`\\b${escRe(w)}\\b`).test(quoted));
}
/** The one request for a missing answer, as data (gm-turn builds the prompt). The player's character is never the speaker. */
export function answerRepairPayload(
  check: DraftCheck,
  here: string[],
  said: string[],
  prose: string,
  backed: Map<string, string[]> = new Map()
): GmRepairPayload {
  const pc = (check.state.character?.name ?? '').trim();
  const known = here.flatMap((p) => (backed.get(p) ?? []).map((f) => `${p}: ${f}`));
  // Only what the prompt uses: the last 4 lines said (100 chars each) and the first 600 chars of prose.
  return {
    kind: 'answer',
    pc,
    here,
    known,
    said: said.slice(-4).map((line) => line.slice(0, 100)),
    prose: prose.slice(0, 600),
    engineFact: check.engineFact,
    playerSaid: (check.playerInput ?? '').replace(/\s+/g, ' ').trim().slice(0, 240),
    place: (check.state.currentLocation ?? '').replace(/\s+/g, ' ').trim().slice(0, 80),
  };
}
/** The prompt text of {@link answerRepairPayload} (what gm-turn sends the model). */
export function answerRepairRequest(
  check: DraftCheck,
  here: string[],
  said: string[],
  prose: string,
  backed: Map<string, string[]> = new Map()
): string {
  return renderRepairRequest(answerRepairPayload(check, here, said, prose, backed));
}
/** Missing quoted reply on a talk turn: one repair sentence, else log the miss. */
export async function repairMissingAnswer(
  turn: WriterTurnRetryResult,
  opts: { packet: CompletedEventPacket; check: DraftCheck; repair?: (request: GmRepairPayload) => Promise<string> }
): Promise<WriterTurnRetryResult> {
  const { check, packet } = opts;
  if (!isTalkTurn(check.playerInput, check.intent) || playerAsksRepeat(check.playerInput)) {
    return turn;
  }
  const everyone = answerersHere(check, packet);
  // The player named who they spoke to: that person answers, not whoever else stands here.
  const addressee = everyone.find((p) => speakerHere(check.playerInput, [p]));
  const here = addressee ? [addressee] : everyone;
  if (!here.length) return turn;
  if (hasQuote(turn.prose)) {
    // "Tilde looked up. "Not tonight," she said." names the speaker in the sentence before the quote.
    const all = splitProseSentences(turn.prose);
    const unquoted = (s: string | undefined) => (s ?? '').replace(/["“][^"“”]*["”]/g, ' ');
    if (!addressee || all.some((s, i) => hasQuote(s) && speakerHere(`${unquoted(all[i - 1])} ${unquoted(s)}`, here))) return turn;
  }
  const fact = check.engineFact;
  const missing = { sentence: '(no answer on the page)', flag: MISSING_ANSWER_PROBLEM, fact };
  // Only a backed line may be quoted: what is on record for them, and their own motive lines.
  // Generic Talk is grounded in the scene and the player's words. Stock motive catchphrases are not the reply.
  // Scene facts are context. A generic Talk reply is not required to copy a stock line.
  const backed = new Map(here.map((p): [string, string[]] => [p, backedAnswerFacts(check.state, p)]));
  const said = [...alreadySaidLines(check.state, packet).values()].flat();
  const speakers = here;
  const request = answerRepairPayload(check, speakers, said, turn.prose, backed);
  // A mute addressed-NPC turn still gets its own answer repair, even if a sentence repair already ran.
  const sent = !!opts.repair;
  let raw = sent ? await opts.repair!(request).catch(() => '') : '';
  if (sent && !raw.trim()) raw = await opts.repair!(request).catch(() => '');
  const line = raw.trim() ? answerReplyLine(raw, check, packet) : undefined;
  const quoted = line?.match(/["“]([^"“”]{3,})["”]/)?.[1] ?? '';
  const bare = line?.replace(/["“][^"“”]*["”]/g, ' ') ?? '';
  const pc = (check.state.character?.name ?? '').trim().split(/\s+/)[0] ?? '';
  const pcSpeaks = new RegExp(`^\\W*(?:you${pc.length > 1 ? `|${escRe(pc)}` : ''})\\b`, 'i').test(bare);
  const bug = !opts.repair
    ? 'no repair path'
    : !sent
    ? 'one repair per turn: the sentence repair sent it'
    : !raw.trim()
    ? 'repair reply empty'
    : !line
      ? 'repair reply was not one sentence'
      : !quoted
        ? 'repair reply has no quoted answer'
        : pcSpeaks || !speakerHere(bare, speakers)
          ? 'repair reply names nobody here as the speaker'
          : speakers.some((p) => speakerHere(bare, [p]) && speaksOfSelf(quoted, p))
            ? 'repair reply has the speaker talk about themselves by name (a note, not speech)'
          : repeatsSaid(quoted, said)
            ? 'repair reply says an earlier line again'
            : (() => {
                const still = sentenceGateProblem(check.state, line, check.playerInput)
                  ?? plainLineFactProblem(line, check.state, packet);
                return still ? `repair failed the gate: ${still}` : '';
              })();
  if (!bug) return landAnswer(turn, check, missing, line!);
  const answerRepair = { ...missing, ...(line ? { repaired: line } : {}), bug, ...(!line && raw.trim() ? { reply: raw.trim().slice(0, 600) } : {}) };
  // Never land a hollow canned non-answer. The page stays without a stub when repair cannot produce a real reply.
  return { ...turn, answerRepair };
}
/** The sentence right after a landed quote restates that same reply in indirect speech. */
function echoesLandedQuote(sentence: string, quote: string): boolean {
  if (!quote || /["“]/.test(sentence)) return false;
  const words = quote.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length > 2);
  if (words.length < 2) return false;
  const body = sentence.toLowerCase();
  const hits = words.filter((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(body)).length;
  return hits === words.length || (words.length >= 3 && hits >= words.length - 1 && /\b(?:said|told|answered|replied)\b/.test(body));
}
/** The answer line lands after the beat's first sentence. */
function landAnswer<T extends WriterTurnResult>(turn: T, check: DraftCheck, missing: SentenceRepair, line: string): T {
  // T10AF — strip content-free non-answers for the speaker before landing a real line, so a
  // stock motive never stacks on "said nothing / gave no answer" (Keep Gate T131 / Dunn T147).
  const speaker =
    line.match(/["”]\s*([^"“”]+?)\s+said\b/i)?.[1]?.trim() ??
    line.match(/^([^"“”]+?)\s+said\b/i)?.[1]?.trim() ??
    '';
  // stripSpeakerSilence derives name tokens from label (Speaker.names is internal to spokenAnswer).
  const cleaned = speaker ? stripSpeakerSilence(turn.prose, { label: speaker }) : turn.prose;
  const sentences = splitProseSentences(cleaned);
  const quoted = line.match(/["“]([^"“”]{3,})["”]/)?.[1] ?? '';
  const rest = sentences.slice(1).filter((s, i) => !(i === 0 && echoesLandedQuote(s, quoted)));
  const prose = sentences.length > 1 ? [sentences[0], line, ...rest].join(' ') : `${sentences.join(' ').trim()} ${line}`.trim();
  // A quote alone, or a quote beside a silence sentence, is not a finished talk page.
  if (!prose.trim()) {
    return { ...turn, answerRepair: { ...missing, repaired: line, bug: 'answer would leave an empty page' }, remaining: writerDraftProblems(turn.prose, check) };
  }
  return { ...turn, prose, answerRepair: { ...missing, repaired: line }, remaining: writerDraftProblems(prose, check) };
}
/**
 * The draft with one sentence swapped for `replacement` ('' drops it), whitespace-tolerant. The sentence must be
 * whole sentences of the draft (`splitProseSentences` units); text inside another sentence or its quote is left alone.
 */
export function replaceDraftSentence(prose: string, sentence: string, replacement: string): string {
  if (!sentence.trim()) return prose;
  const starts = new Set<number>();
  const ends = new Set<number>();
  let at = 0;
  for (const unit of splitProseSentences(prose)) {
    starts.add(at);
    ends.add(at + unit.length);
    at += unit.length + 1;
  }
  const flatLength = (s: string) => s.replace(/\s+/g, ' ').replace(/^ /, '').length;
  for (const m of prose.matchAll(new RegExp(sentence.trim().split(/\s+/).map(escRe).join('\\s+'), 'g'))) {
    const from = flatLength(prose.slice(0, m.index));
    if (!starts.has(from) || !ends.has(from + m[0].replace(/\s+/g, ' ').length)) continue;
    const next = `${prose.slice(0, m.index)}${replacement.trim()}${prose.slice(m.index + m[0].length)}`;
    return next.replace(/[ \t]{2,}/g, ' ').replace(/ +([.,!?])/g, '$1').replace(/^\s+|\s+$/g, '');
  }
  return prose;
}
/** One request: only the flagged sentence(s), why each failed, and the engine fact — as data (gm-turn builds the prompt). */
export function sentenceRepairPayload(
  flagged: { sentence: string; flag: string; note?: string }[],
  engineFact: string,
  refRows?: string[]
): GmRepairPayload {
  return {
    kind: 'sentences',
    flagged: flagged.map((f) => ({ sentence: f.sentence, flag: f.flag, ...(f.note ? { note: f.note } : {}) })),
    engineFact,
    ...(refRows ? { refRows } : {}),
  };
}
/**
 * Fact-gate id rejection (brief 25): one repair request that names only each span's id fault.
 * Rejections are also logged by the turn caller; a failed repair leaves that line off the page.
 */
export function factGateIdRepairPayload(
  flagged: Array<{ text: string; reason: string }>,
  engineFact: string
): GmRepairPayload {
  return sentenceRepairPayload(
    flagged.map((f) => ({ sentence: f.text, flag: f.reason })),
    engineFact
  );
}
/** Log rows for spans the id fact gate cut (writer dataset / debug). */
export function factGateIdRejectionRepairs(
  removed: Array<{ text: string; reason: string }>,
  engineFact: string
): SentenceRepair[] {
  return removed.map((r) => ({
    sentence: r.text.slice(0, 200),
    flag: r.reason,
    fact: engineFact,
    bug: `fact-gate rejected by id: ${r.reason}`,
  }));
}
/** The prompt text of {@link sentenceRepairPayload} (what gm-turn sends the model). */
export function sentenceRepairRequest(
  flagged: { sentence: string; flag: string; note?: string }[],
  engineFact: string
): string {
  return renderRepairRequest(sentenceRepairPayload(flagged, engineFact));
}
/** The answer repair's one plain reply sentence (or two); undefined when the reply holds none. */
function answerReplyLine(raw: string, check: DraftCheck, packet: CompletedEventPacket): string | undefined {
  const rendered = renderWriterDraft(raw, check.state, packet).prose
    || (looksLikeProtocolResidue(raw) || /^\s*[[{]/.test(raw) ? '' : stripChoiceList(stripActionTags(raw)).trim());
  if (!rendered) return undefined;
  // A line wrapped whole in quotes loses them; an attributed reply that opens and closes on a quote keeps them.
  const clean = (s: string) => s.replace(/^\s*(?:\d+[.)]\s*|[-*]\s*)/, '').replace(/^"([^"]*)"$/, '$1').trim();
  const sentences = splitProseSentences(rendered.split(/\n+/).map(clean).filter(Boolean).join(' '));
  return sentences.length >= 1 && sentences.length <= 2 ? sentences.join(' ') : undefined;
}
/** The turn's REF ENUM rows as Call 1 prints them: a sentence repair is bound to the same rows (D-94b). */
function refEnumRows(check: DraftCheck, packet: CompletedEventPacket): string[] {
  const refs = refEnumOf(check.state, packet);
  return refs.length ? formatRefEnumForWriter(refs).split('\n').slice(1) : [];
}
type WireBeat = NonNullable<ReturnType<typeof readWireBeat>>;
/**
 * D-94b — a sentence repair's reply is token lines bound to this turn's REF ENUM, read as the JSON objects it holds.
 * Each flagged item gets its rewrite by one rule: N objects for N items, object i is item i (all its lines, in order);
 * one object with exactly N lines, line i is item i. Any other shape is ambiguous and the reply is dropped.
 * Every line passes the Call 1 line gate on its own (path `json`). A repair re-places nobody: a place line, or a line
 * bound to HERE, is dropped (the place line already set HERE). Returns each item's painted rewrite, or why the whole
 * reply is dropped.
 */
function repairTokenLines(
  raw: string,
  check: DraftCheck,
  packet: CompletedEventPacket,
  count: number,
): { lines: string[]; refs: TokenUseRef[] } | { bug: string } {
  const beats = extractJsonObjects(raw).map((json) => {
    try {
      return readWireBeat(JSON.parse(json));
    } catch {
      return null;
    }
  });
  if (!beats.length || beats.some((b) => !b?.lines.length)) return { bug: 'repair reply was not a token line bound to the REF ENUM' };
  const read = beats as WireBeat[];
  const items: WireBeat[] | null =
    read.length === count ? read
    : read.length === 1 && read[0]!.lines.length === count ? read[0]!.lines.map((line) => ({ refs: read[0]!.refs, lines: [line] }))
    : null;
  if (!items) {
    return { bug: `repair reply shape is ambiguous: ${read.length} objects with ${read.map((b) => b.lines.length).join('+')} token lines for ${count} sentences` };
  }
  const lines: string[] = [];
  const refs: TokenUseRef[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const painted: string[] = [];
    for (const line of item.lines) {
      const drawn = renderWriterDraft(JSON.stringify({ refs: item.refs, lines: [line] }), check.state, packet, { partial: true });
      if (drawn.path !== 'json' || !drawn.prose) return { bug: `repair reply failed the line gate: ${line.text.slice(0, 200)}` };
      if (line.fn === 'place' || drawn.refs?.some((r) => r.id === 'here')) {
        return { bug: 'repair reply re-places the PC: a place line or HERE bound in a repair' };
      }
      painted.push(drawn.prose);
      for (const ref of drawn.refs ?? []) {
        const key = (ref.id ?? '').trim().toLowerCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        refs.push(ref);
      }
    }
    lines.push(painted.join(' '));
  }
  return { lines, refs };
}
/** One repair request for every gate-rejected / dropped line; failures leave the page and are logged. */
export async function repairRejectedSentences(
  turn: WriterTurnRetryResult,
  opts: { packet: CompletedEventPacket; check: DraftCheck; repair?: (request: GmRepairPayload) => Promise<string> }
): Promise<WriterTurnRetryResult> {
  const { check, packet } = opts;
  // The draft as a whole is what the gate rejects; a sentence that only reads wrong out of context is not.
  const wholeProblems = sentenceGateProblems(check.state, turn.prose, check.playerInput);
  const flagOf = (text: string) => sentenceGateProblems(check.state, text, check.playerInput).find((p) => wholeProblems.includes(p));
  // tt-fix-3 — every sentence the draft fails on is in the one request; a flag no one sentence carries is on the pair that does.
  const all = splitProseSentences(turn.prose);
  const locate = (list: string[]) =>
    list.map((sentence) => ({ sentence, flag: flagOf(sentence) })).filter((f): f is { sentence: string; flag: string } => !!f.flag);
  const singles = wholeProblems.length ? locate(all) : [];
  const flagged: { sentence: string; flag: string; after?: string }[] =
    singles.length || !wholeProblems.length ? singles : locate(all.slice(1).map((s, i) => `${all[i]} ${s}`)).slice(0, 1);
  for (const d of turn.dropped ?? []) {
    const flag = plainLineFactProblem(d.sentence, check.state, packet) ?? sentenceGateProblem(check.state, d.sentence, check.playerInput) ?? `it failed the line check (${d.reason})`;
    flagged.push({ sentence: d.sentence, flag, after: d.after });
  }
  // Job h5 — a newly found loot id on the packet must be bound on the page. Missing binds join this one repair.
  const missingLoot = unboundFoundLootIds(packet, turn.refs);
  if (missingLoot.length) {
    const lootFlag = `newly found loot missing: ${missingLoot.join(', ')}`;
    if (flagged[0] && flagged[0].after == null) flagged[0] = { ...flagged[0], flag: `${flagged[0].flag}; ${lootFlag}` };
    else flagged.unshift({ sentence: all[0] ?? turn.prose, flag: lootFlag });
  }
  if (!flagged.length) {
    return wholeProblems.length
      ? { ...turn, repairs: [{ sentence: turn.prose.slice(0, 200), flag: wholeProblems[0]!, fact: check.engineFact, bug: 'unlocated: no sentence or pair fails the gate' }] }
      : turn;
  }
  // A way-out flag is fixed against this place's ways out, whatever else the turn's fact says.
  const exitFact = flagged.some((f) => /\bways? out\b/i.test(f.flag)) && !/\bExits:/.test(check.engineFact) ? exitRepairFact(check.state) : '';
  const fact = [exitFact, check.engineFact.trim()].filter(Boolean).join(' ');
  const countNote = flagged.some((f) => /^Gives the wrong number of ways out/.test(f.flag))
    ? 'Name every one of those ways out, or give no number of ways at all.'
    : '';
  let lines: string[] | null = null;
  let repairRefs: TokenUseRef[] = [];
  let bug = 'no repair path';
  let raw = '';
  if (opts.repair) {
    const asked = flagged.map((f) => ({
      ...f,
      note: [staleLocationRepairNote(check.state, f.sentence), countNote].filter(Boolean).join(' '),
    }));
    raw = await opts.repair(sentenceRepairPayload(asked, fact, refEnumRows(check, packet))).catch(() => '');
    const reply = raw.trim() ? repairTokenLines(raw, check, packet, flagged.length) : { bug: 'repair reply empty' };
    if ('lines' in reply) lines = reply.lines;
    else bug = reply.bug;
    if ('refs' in reply) repairRefs = reply.refs;
  }
  let prose = turn.prose;
  // Dropped lines that followed the same kept line land in their own order: each after the rewrite before it.
  const landedAfter = new Map<string, string>();
  const repairs: SentenceRepair[] = flagged.map((f, i) => {
    const line = lines?.[i];
    // A flagged sentence's rewrite takes its place; a dropped line's goes after the kept line it followed
    // (first when it opened the beat, last when that line is gone).
    const place = (text: string) => {
      if (f.after == null) return replaceDraftSentence(prose, f.sentence, text);
      const anchor = landedAfter.get(f.after) ?? f.after;
      const next = anchor ? replaceDraftSentence(prose, anchor, `${anchor} ${text}`) : `${text} ${prose}`;
      return next !== prose ? next : `${prose} ${text}`;
    };
    // The rewrite fails only for a reason it fails in its draft too (out of context alone is not enough).
    const inDraft = line ? sentenceGateProblems(check.state, place(line), check.playerInput) : [];
    // tt-fix-7 — a rewrite answers to the same line-fact gate as a writer line (R3: it brought back a wrong time of day).
    const still = line
      ? sentenceGateProblems(check.state, line, check.playerInput).find((p) => inDraft.includes(p))
        ?? plainLineFactProblem(line, check.state, packet)
      : null;
    const unchanged = !!line && line.trim() === f.sentence.trim();
    const lootStillMissing =
      /newly found loot missing:/i.test(f.flag)
      && unboundFoundLootIds(packet, [...(turn.refs ?? []), ...repairRefs]).length > 0;
    const ok = !!line && !still && !unchanged && !lootStillMissing;
    if (ok) {
      prose = place(line!);
      if (f.after != null) landedAfter.set(f.after, line!);
    } else if (f.after == null && !lootStillMissing) prose = place('');
    return ok
      ? { sentence: f.sentence, flag: f.flag, fact, repaired: line }
      : {
          sentence: f.sentence, flag: f.flag, fact,
          ...(line ? { repaired: line } : {}),
          bug: lootStillMissing
            ? 'repair left newly found loot unbound'
            : still ? `repair failed the gate${unchanged ? ' (returned unchanged)' : ''}: ${still}` : unchanged ? 'repair returned the sentence unchanged' : bug,
          ...(!line && raw.trim() ? { reply: raw.trim().slice(0, 600) } : {}),
        };
  });
  const keptRepair = repairs.some((r) => r.repaired && !r.bug);
  const refs = keptRepair
    ? [...(turn.refs ?? []), ...repairRefs.filter((r) => !(turn.refs ?? []).some((old) => old.id.toLowerCase() === r.id.toLowerCase()))]
    : turn.refs;
  return { ...turn, prose, refs, repairs, remaining: writerDraftProblems(prose, check) };
}
async function runWriterTurnFightOnly(opts: {
  firstRaw: string;
  packet: CompletedEventPacket;
  check: DraftCheck;
  rewrite: (problem: string) => Promise<string>;
}): Promise<WriterTurnRetryResult> {
  const state = opts.check.state;
  const pov = pcPov(opts.packet.pc ?? state.character);
  const fightPov = { who: pcStorySubject(pov), him: narratesPcInThirdPerson(pov) ? pov.him : 'you' };
  const withFacts = <T extends WriterTurnResult>(turn: T): T => {
    const fight = terminalFightOutcome(state.completedEvent?.engineResult);
    if (!fight) return turn;
    const told = withMissingFightFacts(state, turn.prose, fightPov);
    const prose = keepRepairedPage(opts.check, told);
    const combatLog = terminalOutcomeSentence(fight, fightPov);
    return {
      ...turn,
      prose,
      remaining: writerDraftProblems(prose, opts.check),
      outcomeShown: 'engine' as const,
      combatLog,
    };
  };
  const first = runWriterTurn(opts);
  if (first.outcome !== 'accepted') return first;
  if (!ignoresTerminalFight(state, first.prose)) return withFacts(first);
  const head = dropsFightRoll(state, first.prose) ? DROPPED_ROLL_PROBLEM : TERMINAL_FIGHT_PROBLEM;
  const problem = `${head} ${opts.check.engineFact}`.trim();
  const raw = await opts.rewrite(problem).catch(() => '');
  const second = runWriterTurn({ ...opts, firstRaw: raw });
  const fightDraft = raw.trim() ? raw.trim().slice(0, 1200) : undefined;
  if (second.outcome === 'accepted' && !ignoresTerminalFight(state, second.prose)) {
    return withFacts({ ...second, problems: [...new Set([...first.problems, ...second.problems])], fightRetry: 'retried' as const, fightDraft });
  }
  const rewriteBetter = second.outcome === 'accepted' && !!second.prose.trim()
    && missingFightFacts(opts.check.state, second.prose) < missingFightFacts(opts.check.state, first.prose);
  const base = rewriteBetter ? second : first;
  if (base.prose.trim()) return withFacts({ ...base, fightRetry: 'added' as const, fightDraft });
  // Brief 06 — empty miss; upstream drivers show honest Try again (no fight painter).
  const fight = terminalFightOutcome(state.completedEvent?.engineResult);
  return {
    ...first, prose: '', path: 'last-resort', refs: undefined, speech: undefined,
    remaining: writerDraftProblems('', opts.check), fightRetry: 'painted', fightDraft,
    ...(fight ? { outcomeShown: 'engine' as const, combatLog: terminalOutcomeSentence(fight, fightPov) } : {}),
  };
}
/**
 * T10H / T10L — one beat, one telling: PC owns their quoted words; chip/fragment/wrong-speaker
 * NPC lines are dropped; same-turn event is not restated.
 * Shared by finishCommittedProse and post-clause-check (repair can reintroduce a restatement).
 */
/**
 * A cut inside a quote must not leave its stub: `Brannoc said, ". I ask for nothing."` →
 * `Brannoc said, "I ask for nothing."`; an empty `Brannoc said, "".` shell drops.
 */
export function healDanglingQuoteOpen(prose: string): string {
  return (prose ?? '')
    .replace(/(^|[\s,:])(["“])\s*[.,;:!?…]+\s+(?=[A-Za-z])/g, '$1$2')
    .replace(/\b[A-Z][\w'’-]*(?:\s+[A-Z][\w'’-]*){0,2}\s+(?:said|asked|replied|answered),?\s*["“]\s*["”][.!?]?\s*/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function normalizeCommittedProse(
  prose: string,
  check: DraftCheck,
  packet?: CompletedEventPacket,
  quotes: TypedQuote[] = []
): string {
  let next = prose ?? '';
  if (!next.trim()) return next;
  const refs = refEnumOf(check.state, packet);
  const pc = check.state.character?.name;
  next = givePcTheirQuote(next, check.playerInput, pc);
  next = stripUnauthorizedNpcSpeech(
    next,
    check.playerInput,
    pc,
    check.engineFact,
    presentSpeakersForStrip(check.state),
    quotes,
  );
  if (!playerAsksRepeat(check.playerInput) && !/<[^>]+>/.test(next)) {
    const isEvent = thisTurnsEventCheck(check, refs);
    const isMove = moveSentenceCheck(
      check.playerInput,
      refs,
      check.state.journey?.to ?? check.state.currentLocation,
      check.state,
    );
    const eventHits = (sentence: string) => {
      const verb = actionVerb(check.playerInput);
      const words = [verb, ...objectWords(check.playerInput)].filter((w) => w.length >= 3);
      return words.filter((w) => stemHit(sentence.replace(/["“][^"”]*["”]/g, ' '), w));
    };
    next = trimRecycledSentences(next, recentGmBeatTexts(check.state), 2, isEvent, check.state.character?.name).text;
    // minKeep 1: same-reply place/leg reprints may leave a single sentence (T10N).
    next = trimSameBeatRestatements(next, { isThisTurnsEvent: isEvent, isMoveEvent: isMove, eventHits, minKeep: 1 }).text;
    // T10WARDEN2 — Warden v2 last-step (extend semanticLoopDetector; no extra model call).
    const fightSettled =
      !!terminalFightOutcome(check.engineFact)
      || !!packet?.justKilled
      || !!check.state.sceneFacts?.lastKill?.remains;
    next = guardFinalProse(next, recentGmBeatTexts(check.state), check.playerInput, {
      actor: check.state.character?.name,
      isThisTurnsEvent: isEvent,
      fightSettled,
      minKeep: 1,
      // Runs after stripUnauthorizedNpcSpeech, which already dropped typed quotes from absent speakers.
      isTypedSpeech: (quoted) => !!typedQuoteSpeaker(quotes, quoted),
    }).text;
  }
  // T10O — stray period after a quote that already closed on ?/!/… (`?"."`).
  next = next.replace(/([?!…])(["”])\.(?=\s|$)/g, '$1$2').replace(/([.!?]){2,}/g, '$1');
  next = healDanglingQuoteOpen(next);
  // T10Y — doubled speech attribution (`Jax said, Jax said, "…"`) and group-of-itself (`the crew of the crew`).
  next = next.replace(
    /\b([A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)?)\s+said,\s+\1\s+said,/g,
    '$1 said,',
  );
  next = next.replace(
    /\b((?:[Tt]he|[Aa]n?)\s+)([a-z][\w'-]+)\s+of\s+(?:the\s+)?\2\b/g,
    '$1$2',
  );
  next = stripStrayAtWords(next);
  next = collapseDoubledSurname(next);
  next = dedupeAdjacentSentenceEcho(next);
  next = cleanDanglingConnectorFragment(next);
  next = cleanPlaceEchoes(next);
  next = dropTruncatedSentences(next);
  next = dropLowercaseFragments(repairMissingSpaceAfterStop(next));
  next = stripLocationEcho(check.state, next);
  next = stripMetaGameSentences(next);
  next = next.replace(/(?:^|[.!?]\s+)No token\.\s*/gi, ' ').replace(/\s+/g, ' ').trim();
  return polishMentions(next, refs, check.state);
}
/** Drop already-told sentences (keep ≥2) and name full labels once. */
export function finishCommittedProse(
  prose: string,
  check: DraftCheck,
  packet?: CompletedEventPacket,
  quotes: TypedQuote[] = []
): string {
  return normalizeCommittedProse(prose, check, packet, quotes);
}
/** Keep sentences that tell this turn's own move or the PC doing the chosen action. */
export function thisTurnsEventCheck(
  check: Pick<DraftCheck, 'state' | 'playerInput'>,
  refs: LedgerRef[] = refEnumOf(check.state)
): (sentence: string) => boolean {
  const move = moveSentenceCheck(
    check.playerInput,
    refs,
    check.state.journey?.to ?? check.state.currentLocation,
    check.state,
  );
  const action = playerActionSentenceCheck(check.playerInput, check.state.character?.name);
  return (s) => move(s) || action(s);
}
/** A sentence with the player character as its subject that does the chosen action: its verb or what it acts on. */
export function playerActionSentenceCheck(playerInput: string, pcName?: string | null): (sentence: string) => boolean {
  const verb = actionVerb(playerInput);
  const words = [verb, ...objectWords(playerInput)].filter((w) => w.length >= 3);
  const first = (pcName ?? '').trim().split(/\s+/)[0] ?? '';
  if (!words.length) return () => false;
  const subject = new RegExp(`^\\W*(?:${first.length >= 2 ? `${escRe(first)}|` : ''}you)\\b`, 'i');
  return (s) => subject.test(s) && words.some((w) => stemHit(s.replace(/["“][^"”]*["”]/g, ' '), w));
}
/** Travel/leave turn: sentence names leave+reach or the trip destination. */
export function moveSentenceCheck(
  playerInput: string,
  refs: LedgerRef[],
  destination?: string | null,
  state?: GameState | null,
): (sentence: string) => boolean {
  // Brief 14 — gate on action-id verb (traveled/left), not an English phrase list.
  const actionId = state ? resolveActionIdFromState(state, playerInput) : null;
  const verb = verbFromActionId(actionId ?? playerInput);
  if (verb !== 'traveled' && verb !== 'left') return () => false;
  const bare = (p: string) => p.replace(/^(?:the|a|an)\s+/i, '').trim().toLowerCase();
  const places = [...new Set(
    refs
      .filter((r) => r.klass === 'place')
      .map((r) => bare(r.display))
      .filter((p) => p.length > 2)
  )];
  const dest = bare(destination ?? '');
  const goingTo = dest.length > 2 && places.includes(dest) ? dest : '';
  return (sentence) => {
    const s = sentence.toLowerCase();
    return (!!goingTo && s.includes(goingTo)) || places.filter((p) => s.includes(p)).length >= 2;
  };
}
