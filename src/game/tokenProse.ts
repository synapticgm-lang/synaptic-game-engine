import type { GameState } from './types';
import {
  canTakeSpeech,
  liveSpeakersOf,
  compileRefEnum,
  compileNounAllowlist,
  handedWriterText,
  isDroughtStubProse,
  tokenUseMatchesClass,
  type CompletedEventPacket,
  type LedgerRef,
  type TokenUse,
  type TokenUseRef,
} from './completedEventPacket';
import { acceptObeyedStoryBody } from './ledgerNounObey';
import { pcPov } from './narrativePov';
import { splitProseSentences } from './proseSentences';
import { speaksAsPlayer } from './speakerVoice';
import { formatNpcMemoriesForPrompt, presentNpcRecords } from './npcRecords';
import { isNounAdjunctBefore } from './npcMemory';
import { currentSceneLedger, weaponsNotInHand } from './infoSheet';
import { playerAsksRepeat } from './semanticLoopDetector';
import { systemWindowFieldNames } from './litrpgSystemWindow';
import { writerFacts } from './systemHousing';
import { aimsAtSelf, extractPlayerQuotedSay, npcHoldsPcQuote } from './intentParser';
import { buildGroundTruthLedger } from './writerInfoLayer';
import { BAG_WORD, escRe, narrationOf as narratorWords, WORN_OR_BODY } from './engineFactPatterns';
import { decodeCompleteWireBeat, readWireBeat, refEnumOf, settledPageSlots, TOKEN_USES, type WireLineFn } from './tokenBeatSchema';
import { offSettingWords, isOffSetting } from './settingVocabulary';
export type LineFn = WireLineFn;
export interface TokenLine {
  fn: LineFn;
  text: string;
  speaker_tok?: string;
  /** Speech line read as speaker ref + spoken words: `text` is the words; code paints the tag and quote marks. */
  spoken?: boolean;
  /** The words came with no quote marks and no said-tag: they may be narration written into the speech slot. */
  bare?: boolean;
  written?: string; // the writer's own sentence around the words (said-tag + narration), painted when it passes the line checks
  /** The words are the player's, put in this speaker's mouth (`speaksAsPlayer`). */
  asPlayer?: boolean;
}
/** One accepted writer speech line: who said it (ledger ref), quote id, and the words. */
export interface SpokenLine {
  speakerId: string;
  speaker: string;
  words: string;
  /** Stable id for this quote on the turn record (brief 26). */
  quoteId?: string;
}
export interface TokenBeat {
  refs: TokenUseRef[];
  lines: TokenLine[];
}
export type TokenAcceptPath = 'json' | 'json-partial' | '13c' | 'last-resort';
/** A line whose plain (untokened) subject speaks: the PC, the one name the writer types without a token. */
const SAID_VERBS = 'spoke|said|asked|called|shouted|told|answered|replied|whispered|demanded';
const PC_SPEAKS = new RegExp(`^[A-Z][\\w'’-]*\\s+(?:${SAID_VERBS})\\b`);
const ROLE_NOUNS = ['chanter', 'vendor', 'guard', 'merchant', 'priest', 'innkeep', 'handler', 'clerk', 'official', 'registrar', 'witness', 'archivist'];
const ROLE_DESC = '(?:(?!(?:and|or|of|to|in|at|on|by|for|from|with|where|who|that|which|was|were|is|had|has)\\b)[a-z][a-z\'-]*\\s+){0,2}';
const UNBOUND_ANIMATE = new RegExp(
  `\\b(?:(?:a|an|the)\\s+${ROLE_DESC}(?:${ROLE_NOUNS.join('|')})|(?:two|three|four|five|six|both|several)\\s+${ROLE_DESC}(?:${ROLE_NOUNS.join('|')})(?:e?s)?)\\b`,
  'i'
);
/** Ledger tokens: one format, `@tN`. */
const TOK_RE = /@t(\d+)\b/g;
/** Fresh each call — global regexes keep lastIndex across matchAll/replace. */
const tokPaintRe = () => /(?:@t(\d+)\b|\|(\d+)\|)/gi;
/** `@{tN}` and bare `tN` are not the ledger format. Valid refs are `@tN` only. */
export function hasInvalidLedgerRef(text: string): boolean {
  return /@\{t\d+\}|\{@?t\d+\}|(?<!@)(?<!\|)\bt\d+\b/i.test(text ?? '') || /@\?/.test(text ?? '');
}

export function looksLikeProtocolResidue(raw: string): boolean {
  const text = (raw ?? '').trim();
  if (!text) return false;
  // Quoted English speech also opens on `"`. Protocol residue is a JSON object/array,
  // a fence, or a structured wire key — never a said-line that happens to start quoted.
  if (text.startsWith('{') || text.startsWith('[') || /^```(?:json)?/i.test(text)) return true;
  return /"speaker_tok"\s*:|"proposals"\s*:|"newPlaces"\s*:|"refs"\s*:|"lines"\s*:/.test(text);
}

export function unauthorizedForeignScript(text: string, allowed: readonly string[] = []): boolean {
  let hay = text ?? '';
  for (const name of allowed) {
    const bit = (name ?? '').trim();
    if (bit) hay = hay.split(bit).join(' ');
  }
  return /[^\u0000-\u024F\u1E00-\u1EFF\s\p{P}\p{S}\p{N}]/u.test(hay);
}

export function realizeEnglishItemNouns(text: string): string {
  return (text ?? '')
    .replace(
      /\b(?:a|an)\s+suit\s+of\s+(?:the\s+)?((?:leather|chain|scale|plate|hide|studded leather|ring)\s+(?:armor|armour|mail))\b/gi,
      (_m, noun: string) => noun.toLowerCase(),
    )
    .replace(
      /\b([Aa])\s+((?:leather|chain|scale|plate|hide|studded leather|ring)\s+(?:armor|armour|mail))\b/g,
      (_m, _art: string, noun: string) => noun.toLowerCase(),
    );
}
function tokNum(m: RegExpMatchArray): string {
  return (m[1] ?? m[2] ?? '').toLowerCase();
}
function tidy(text: string): string {
  return (text ?? '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/,\s*,/g, ',')
    .replace(/(?<!\.|\betc)([.!?]),(?=\s|$)/gi, '$1')
    .trim();
}
/** True when the span is an empty `[]` slot (unbound item/name), not a filled bracket. */
function hasEmptyBracketSlot(text: string): boolean {
  return /\[\s*\]/.test(text ?? '');
}
/** Display labels that are only empty brackets never paint. */
function isEmptyBracketLabel(display: string | undefined): boolean {
  return /^\[\s*\]$/.test((display ?? '').replace(/\s+/g, ' ').trim());
}
export function looksLikeTokenJson(raw: string): boolean {
  const t = (raw ?? '').trim();
  return t.startsWith('{') || /```json/i.test(t) || /"refs"\s*:/.test(t) || looksLikeProtocolResidue(t);
}
function jsonReplyBody(raw: string): string {
  const t = (raw ?? '').trim();
  const fenced = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return (fenced?.[1] ?? t).trim();
}
/** Every complete top-level `{…}` in a reply, in order (one or several objects); braces inside strings do not count. */
export function extractJsonObjects(raw: string): string[] {
  const body = jsonReplyBody(raw);
  const out: string[] = [];
  let depth = 0;
  let start = -1;
  let inStr = false;
  let esc = false;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
    } else if (ch === '"' && depth > 0) inStr = true;
    else if (ch === '{' && depth++ === 0) start = i;
    else if (ch === '}' && depth > 0 && --depth === 0) out.push(body.slice(start, i + 1));
  }
  return out;
}
/** T10S — the player's own quoted words are never inferred onto the addressed NPC. */
function isPlayersQuote(text: string, action: string): boolean {
  const pcQuoted = (extractPlayerQuotedSay(action) ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  const fold = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[.,;:!?]+$/g, '');
  const matches = (q: string) => !!pcQuoted && q.length >= 6 && (pcQuoted === q || pcQuoted.includes(q) || q.includes(pcQuoted));
  const bare = fold((text ?? '').replace(/^["\u201c]|["\u201d]$/g, ''));
  const spans = [...(text ?? '').matchAll(/["\u201c]([^"\u201d]+)["\u201d]/g)].map((m) => fold(m[1] ?? ''));
  return matches(bare) || spans.some(matches) || npcHoldsPcQuote(text, action, null);
}
/** A quote the writer opened and never closed ends with its line. */
function closeOpenQuote(text: string): string {
  const open = text.match(/(?:^|[\s(\u2014\u2013-])(["\u201c])(?=\S)[^"\u201c\u201d]*$/)?.[1];
  return open ? `${text.trimEnd()}${open === '"' ? '"' : '\u201d'}` : text;
}
/** `action` is what the player did: the person it names is who a line answers when the writer declared more than one speaker. */
export function parseTokenBeat(raw: string, action = ''): TokenBeat | null {
  const wire = decodeCompleteWireBeat(raw);
  if (!wire) return null;
  try {
    if (!wire) return null;
    const { refs } = wire;
    // A speech line with no speaker_tok belongs to the beat's one declared speaker (of several, the one the player
    // spoke to: ref ids are name slugs); with none declared, to its one actor or addressee, unless the line before
    // has the PC (written plainly, never a token) speaking: those are the PC's own words, which keep no speaker and fail the line.
    const speakers = refs.filter((r) => r.use === 'speaker');
    const others = refs.filter((r) => r.use !== 'speaker' && PERSON_USES.has(r.use));
    const asked = speakers.filter((r) => `-${refSlug(action)}-`.includes(`-${r.id.split(':').pop()}-`));
    const soleSpeaker = speakers.length === 1 ? speakers[0]!.tok : asked.length === 1 ? asked[0]!.tok : '';
    const soleOther = !speakers.length && others.length === 1 ? others[0]!.tok : '';
    const lines: TokenLine[] = [];
    for (const { fn, text: raw, speaker_tok: typed } of wire.lines) {
      const text = closeOpenQuote(raw);
      // 28g/28h — skip echoed prompt placeholders (... @t1 ... or <placeholder>).
      if (/^(?:\.{2,}\s*)?@t\d+\s*(?:\.{2,}|\.)?$/.test(text) || /<[^<>]{2,40}>/.test(text)) continue;
      const prev = lines[lines.length - 1];
      const pcSpoke = !!prev && prev.fn !== 'speech' && PC_SPEAKS.test(prev.text);
      const untagged = fn === 'speech' && !namesDeclaredPerson(text, refs);
      const isPcQuote = isPlayersQuote(text, action);
      // Untagged PC quote keeps no speaker (PC owns it). Do not hand soleOther / addressed NPC the line.
      const inferred = untagged && !isPcQuote ? soleSpeaker || (pcSpoke ? '' : soleOther) : '';
      // Words that name that person ("that Nell", "Rudd") are about them or to them, not theirs.
      const speaker = typed || (inferred && !namesRefPlainly(text, refs, inferred) ? inferred : '');
      const line: TokenLine = speaker ? { fn, text, speaker_tok: speaker } : { fn, text };
      lines.push(fn === 'speech' ? readSpeechLine(line, refs) : line);
    }
    if (!lines.length) return null;
    return { refs, lines };
  } catch {
    return null;
  }
}
const OPEN_Q = `"\u201c`;
const CLOSE_Q = `"\u201d`;
const QUOTED_RE = new RegExp(`[${OPEN_Q}]([^${OPEN_Q}${CLOSE_Q}]+)[${CLOSE_Q}]`, 'g');
function readSpeechLine(line: TokenLine, refs: TokenUseRef[]): TokenLine {
  let text = line.text.replace(/\\+(["'\u201c\u201d\u2018\u2019])/g, '$1').trim();
  const wrapped = text.match(new RegExp(`^[${OPEN_Q}]\\s*(@t\\d+\\b[\\s\\S]*[${CLOSE_Q}])\\s*[${CLOSE_Q}]$`));
  if (wrapped) text = wrapped[1]!.trim();
  const quoted = [...text.matchAll(QUOTED_RE)].map((m) => m[1]!.trim()).filter(Boolean);
  const outside = text.replace(QUOTED_RE, ' ');
  const tagTok = outside.match(/@(t\d+)\b/)?.[1];
  const speaker = line.speaker_tok || tagTok || '';
  // The speaker's own token heading capitalised words ("@t2 I require…", "@t2: Come here") is the tag, not indirect speech.
  const tagged = line.speaker_tok
    ? text.match(new RegExp(`^@${line.speaker_tok.replace(/^@/, '')}\\b\\s*(?:[:,\u2014\u2013-]\\s*|said\\s*,?\\s*)?(?=[A-Z])([\\s\\S]+)$`))
    : null;
  let words: string;
  let bare = false;
  // Quote marks on the line are the writer's own: the line paints as written, marks and tag included.
  const written = quoted.length > 0;
  if (quoted.length) {
    words = quoted.map((q, i) => (i < quoted.length - 1 ? q.replace(/,$/, '.') : q)).join(' ');
  } else if (tagged) {
    words = tagged[1]!;
  } else if (line.speaker_tok && (!namesDeclaredPerson(text, refs) || onlyAddressesOthers(text, line.speaker_tok))) {
    words = text.replace(new RegExp(`^[${OPEN_Q}]|[${CLOSE_Q}]$`, 'g'), '');
    bare = true;
  } else {
    return { ...line, text };
  }
  if (!speaker) return { ...line, text };
  words = tidy(words).replace(/,$/, '');
  if (!/[.!?\u2026]$/.test(words)) words += '.';
  return { fn: 'speech', text: words, speaker_tok: speaker, spoken: true, ...(bare ? { bare } : {}), ...(written ? { written: text } : {}) };
}
export function tellsSpeechFromOutside(beat: TokenBeat, enumRefs: LedgerRef[], state: GameState, action = ''): TokenBeat {
  const pc = (state.character?.name ?? '').trim().split(/\s+/)[0] ?? '';
  const namesPc = (words: string) => {
    if (pc.length < 2) return false;
    for (const m of words.matchAll(new RegExp(`\\b${escRe(pc)}\\b`, 'g'))) {
      const before = words.slice(0, m.index).trimEnd();
      const after = words.slice(m.index! + pc.length);
      const addressed = (!before || /[,;:\u2014\u2013!?.]$/.test(before)) && /^(?:[,!?.;:]|\s*$)/.test(after);
      if (!addressed) return true;
    }
    return false;
  };
  const selfWords = (tok: string): string[] => {
    const ref = beat.refs.find((r) => r.tok.replace(/^@/, '').toLowerCase() === tok.replace(/^@/, '').toLowerCase());
    const row = ref ? findEnum(enumRefs, ref.tok, ref.id) : findEnum(enumRefs, tok);
    const display = (row?.display ?? '').replace(/^(?:the|a|an)\s+/i, '').trim();
    if (!display) return [];
    const mem = (state.npcMemories ?? []).find((m) => m.npcName?.toLowerCase() === display.toLowerCase());
    // A trade is called by its last word: a gate keeper is "keeper".
    const trades = [mem?.sheet?.job, mem?.roleHint].flatMap((trade) => [trade, trade?.split(/\s+/).pop()]);
    const labels = [display, ...display.split(/\s+/), ...trades];
    return [...new Set(labels.map((l) => String(l ?? '').trim().toLowerCase()).filter((l) => l.length >= 3))];
  };
  // The label as the subject of what follows ("The traveler paused"); "Garth. I keep…" is the speaker naming themselves.
  const opensOnSelf = (words: string, tok: string) =>
    !/\b(?:I|I'm|I've|I'll|I'd|me|my|mine|we|us|our|you|your)\b/i.test(words)
    && selfWords(tok).some((w) => {
      const next = words.match(new RegExp(`^(?:(?:the|a|an)\\s+)?${escRe(w)}(?:['\u2019]s)?(\\s+\\S)`, 'i'))?.[1];
      return !!next && /\s[a-z]/.test(next);
    });
  // "Hart" is no sign of who speaks when two Harts are known.
  const sharedLabel = (label: string, tok: string) => {
    const own = selfWords(tok)[0];
    return [...(state.npcMemories ?? []).map((m) => m.npcName), ...enumRefs.map((r) => r.display), state.character?.name]
      .some((name) => !!name && name.toLowerCase() !== own && name.toLowerCase().split(/\s+/).includes(label));
  };
  let changed = false;
  const lines = beat.lines.map((line) => {
    if (!line.spoken || !line.speaker_tok) return line;
    const words = line.text.replace(/@t(\d+)\b/gi, (_m, n: string) => beatRowOf(beat, enumRefs)(`t${n}`)?.display ?? '');
    if (speaksAsPlayer(words, selfWords(line.speaker_tok).filter((label) => !sharedLabel(label, line.speaker_tok!)), action)) {
      changed = true;
      return { ...line, asPlayer: true };
    }
    if (!line.bare) return line;
    if (!namesPc(line.text) && !opensOnSelf(line.text, line.speaker_tok)) return line;
    changed = true;
    return { fn: 'react' as LineFn, text: line.text };
  });
  return changed ? { ...beat, lines } : beat;
}
export function extractTokenCandidates(raw: string): string[] {
  const wire = decodeCompleteWireBeat(raw);
  if (!wire) return [];
  const body = (raw ?? '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim();
  try {
    const parsed = JSON.parse(body) as { candidates?: unknown };
    if (Array.isArray(parsed.candidates)) {
      return parsed.candidates.map((c) => String(c ?? '')).filter((s) => s.trim());
    }
  } catch {
    return [];
  }
  return [body];
}
export function lineHasMidSentenceCapital(text: string): boolean {
  return !!midSentenceCapital(text);
}
/** The first capitalised word that does not open a sentence or a quote. */
function midSentenceCapital(text: string): string | null {
  const stripped = (text ?? '').replace(TOK_RE, '·');
  let sentenceStart = true;
  const parts = stripped.split(/(\s+)/);
  for (const part of parts) {
    if (/^\s+$/.test(part)) continue;
    const word = part.replace(/^["'`([{]+/, '');
    if (!word) continue;
    // 28g — a capital right after an opening quote starts spoken words, not an invented name.
    const opensQuote = /^["'`\u201c\u2018]/.test(part);
    const bare = word.replace(/[.,!?;:)"'\]\u201d\u2019]+$/, '');
    // The pronoun "I" ("What I want", "I'm") is grammar in any spoken line, never an invented name.
    const pronounI = /^I(?:['\u2019](?:m|ll|ve|d))?$/.test(bare);
    if (!sentenceStart && !opensQuote && !pronounI && /^[A-Z][A-Za-z''-]*$/.test(bare)) {
      return bare;
    }
    sentenceStart = /[.!?]["')\]]*$/.test(part);
  }
  return null;
}
const NUM_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const WORD_FOR_NUM = Object.fromEntries(Object.entries(NUM_WORDS).map(([w, n]) => [n, w])) as Record<number, string>;
const COUNT_START = `\\d+|${Object.keys(NUM_WORDS).filter((w) => w !== 'one').join('|')}`;
const COUNT_WORD = `one|${COUNT_START.replace('\\d+|', '')}`;
/** One whole number phrase ("twenty-five", "one hundred and twenty-five"); "one" alone is not a count. */
const COUNT_RE = new RegExp(
  `\\b((?:${COUNT_START}|one(?=[-\\s]+(?:hundred|thousand)\\b))(?:(?:-|\\s+)(?:${COUNT_WORD}|hundred|thousand)|(?<=hundred|thousand)\\s+and\\s+(?:${COUNT_WORD}))*)\\b`,
  'gi',
);
/** A count of ways out is the PLACES exit count's to judge, and body parts / paces / "of them" are not world facts. */
const COUNT_NOT_A_FACT =
  /^\s+(?:\w+\s+){0,2}?(?:roads?|exits?|ways?|paths?|doors?|doorways?|lanes?|streets?|routes?|gates?|tracks?|trails?|passages?|stairs?)\b|^\s*(?:o'clock|times?|steps?|paces?|breaths?|heartbeats?|fingers?|hands|eyes|arms|feet|days?|nights?|weeks?|months?|years?|hours?|minutes?)\b|^\s+of (?:them|us|you)\b/i;
function countValue(phrase: string): number {
  let total = 0;
  let cur = 0;
  for (const w of phrase.toLowerCase().split(/[-\s]+/)) {
    if (/^\d+$/.test(w)) cur += Number(w);
    else if (w === 'hundred') cur *= 100;
    else if (w === 'thousand') { total += cur * 1000; cur = 0; }
    else cur += NUM_WORDS[w] ?? 0;
  }
  return total + cur;
}
export function handedCountText(state: GameState, packet?: CompletedEventPacket): string {
  const page = (state.log ?? []).filter((e) => e.role === 'gm').map((e) => String(e.content ?? ''));
  const hasSheet = Array.isArray(state.inventory) && Array.isArray(state.character?.conditions);
  return [
    hasSheet ? buildGroundTruthLedger(state, { compact: true }) : '',
    packet ? handedWriterText(state, packet) : '',
    packet?.lastCheck?.outcome === 'failure' ? `check failed: ${packet.lastCheck.label}` : '',
    packet?.resources && packet.resources.hp >= packet.resources.maxHp ? 'unhurt' : '',
    ...(packet?.physicalScene ?? []),
    ...(packet?.settledTurn?.speech?.answers ?? []).flatMap((row) => [row.fact ?? '', row.context ?? '']),
    ...(state.npcMemories ?? []).flatMap((mem) => mem.facts ?? []),
    typeof state.turn === 'number' ? `turn ${state.turn}` : '',

    ...refEnumOf(state, packet).map((r) => r.display),
    clockMark(state),
    PAGE_MARK,
    ...page,
  ].join('\n').toLowerCase();
}
const CLOCK_MARK = '\u0000clock\u0000';
/** The clock's time of day as a handed fact, only when the clock owns it (`travelJourney.advanceClock` sets both). */
function clockMark(state: GameState): string {
  const slot = state.sceneFacts?.timeOfDay;
  return typeof state.worldHour === 'number' && slot && slot !== 'unknown' ? `${CLOCK_MARK}${slot}` : '';
}
/** Time-of-day words by clock slot; dusk and evening share their words. */
const DAY_PART_WORDS: [slot: string, re: RegExp][] = [
  ['dawn', /\b(?:dawn|daybreak)\b/gi],
  ['morning', /\bmorning\b/gi],
  ['midday', /\b(?:midday|mid-day|noon)\b/gi],
  ['afternoon', /\bafternoon\b/gi],
  ['dusk evening', /\b(?:dusk|twilight|evening|sundown|sunset)\b/gi],
  ['night', /\b(?:night|nightfall|midnight)\b/gi],
];
export function lineHasWrongTimeOfDay(text: string, handedText: string): boolean {
  const facts = handedText.split(PAGE_MARK)[0]!;
  const at = facts.indexOf(CLOCK_MARK);
  if (at < 0) return false;
  const clockSlot = facts.slice(at + CLOCK_MARK.length).split(/\s/)[0]!;
  // ENGINE RESULT `now <slot>` owns the beat (q31-L4). A recorded span ("from night until morning") covers every slot it passes.
  const order: string[] = [];
  for (const [slot] of DAY_PART_WORDS) for (const s of slot.split(' ')) order.push(s);
  const engineSlots: string[] = [];
  for (const raw of facts.split('\n')) {
    if (!/^engine result:/i.test(raw.trim())) continue;
    for (const m of raw.matchAll(/\bnow (dawn|morning|midday|afternoon|dusk|evening|night)\b/gi)) engineSlots.push(m[1]!.toLowerCase());
    const fromAt = raw.toLowerCase().indexOf(' from ');
    if (fromAt < 0) continue;
    const after = raw.toLowerCase().slice(fromAt + 6);
    let cut = after.indexOf(' until '), n = 7;
    const till = after.indexOf(' till '), to = after.indexOf(' to ');
    if (till >= 0 && (cut < 0 || till < cut)) { cut = till; n = 6; }
    if (to >= 0 && (cut < 0 || to < cut)) { cut = to; n = 4; }
    if (cut < 0) continue;
    let left = '', right = '';
    const head = after.slice(0, cut).trim(), tail = after.slice(cut + n).trim();
    for (const s of order) {
      const he = head[s.length] ?? ' ', te = tail[s.length] ?? ' ';
      if (!left && head.startsWith(s) && (he < 'a' || he > 'z')) left = s;
      if (!right && tail.startsWith(s) && (te < 'a' || te > 'z')) right = s;
    }
    const a = order.indexOf(left), b = order.indexOf(right);
    if (a < 0 || b < 0) continue;
    for (let i = a; ; i = (i + 1) % order.length) {
      engineSlots.push(order[i]!);
      if (i === b) break;
    }
  }
  const allowed = engineSlots.length ? engineSlots : [clockSlot];
  const narration = narratorWords((text ?? '').replace(new RegExp(TOK_RE.source, 'g'), ' '));
  for (const [slots, re] of DAY_PART_WORDS) {
    // Current clock/engine slot's own words are always allowed (including "since dusk" at dusk).
    if (slots.split(' ').some((s) => allowed.includes(s))) continue;
    for (const m of narration.matchAll(re)) {
      const words = narration.slice(0, m.index).split(/\s+/).filter(Boolean);
      const before = words.slice(-2).join(' ').toLowerCase();
      const after = narration.slice((m.index ?? 0) + m[0].length).trim().split(/\s+/)[0]?.toLowerCase() ?? '';
      // "evening" as a verb ("their breath evening out") is not a day-part; "morning" always is.
      const prev = words[words.length - 1]?.toLowerCase() ?? '';
      if (
        /^evening$/i.test(m[0]) &&
        prev &&
        !/[,;:—–]$/.test(prev) &&
        !DETERMINER_RE.test(prev) &&
        !PREPOSITION_RE.test(prev)
      ) {
        continue;
      }
      // T10N — past hedges ("since morning" / "at dawn") for a slot the clock does not show are inventions.
      // (Previously `since`/`last`/… skipped the gate entirely and let false history through.)
      if (/\b(?:this|that|last|yesterday|tomorrow|since|every|each|earlier|one|all|whole|before|until|by)\b/.test(before)) {
        return true;
      }
      if (/^(?:the|when|that|before|after|they|he|she|we|i|you|it|jax|of|'s|’s)$/.test(after)) continue;
      return true;
    }
  }
  return false;
}
/** A count in the line that no handed fact and no earlier page holds ("for six years", "fifteen more points"). */
export function lineHasUnhandedCount(text: string, handed: string): boolean {
  const src = (text ?? '').replace(new RegExp(TOK_RE.source, 'g'), ' ');
  for (const m of src.matchAll(COUNT_RE)) {
    const after = src.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 24);
    if (COUNT_NOT_A_FACT.test(after)) continue;
    const n = countValue(m[1]!);
    const word = WORD_FOR_NUM[n];
    const said = new RegExp(`\\b(?:${n}${word ? `|${word}` : ''})\\b`);
    // A turn index is not a scene count. It authorizes only a line that names that turn.
    const counted = handed.replace(/\bturn\s+\d+\b/g, ' ');
    if (said.test(counted) || counted.includes(m[1]!.toLowerCase())) continue;
    const turnOnly = new RegExp(`\\bturn\\s+(?:${n}${word ? `|${word}` : ''})\\b`);
    if (turnOnly.test(handed) && turnOnly.test(src.toLowerCase())) continue;
    return true;
  }
  return false;
}
/** A thing worn or carried on someone ("the rope at her belt", "her satchel strap across one shoulder"). */
const CARRIED_THING =
  /\b(?:the|a|an|her|his|their)\s+((?:[a-z][a-z'-]*\s+){0,2}?)([a-z][a-z'-]*)\s+(?:(?:hung|slung|tucked|strapped|hooked|knotted|thrust)\s+)?(?:at|on|across|over|from|in|through)\s+(?:her|his|their|one|each)\s+(?:belt|hips?|waist|wrists?|neck|shoulders?|sash|girdle)\b/gi;
/** Parts of the body rest at a hip or a shoulder; they are no new object. */
const BODY_PART = /^(?:hands?|arms?|fingers?|thumbs?|fists?|palms?|elbows?|knuckles?|head|chin|hair|cheek|skin)$/i;
const HANDLED_OWN =
  /\b(?:set|sets|setting|put|puts|putting|laid|lays|laying|lowered|dropped|drops|slung|unslung|unslings|shouldered|hefted|hefts|opened|opens|unbuckled|unstrapped|emptied|empties|rummaged|rummages|reached|reaches|shrugged|shrugs)\s+(?:(?:down|off|up|in|into|through)\s+)?(their|his|her|your|[A-Z][a-z'-]+['’]s)\s+((?:[a-z][a-z'-]*\s+){0,2}?)([a-z][a-z'-]*)(?=\s*(?:[,.;:!?]|$|\s(?:and|on|onto|in|into|to|at|by|beside|against|with|from|off|down|up|aside|away|open|for|before|while|as|then|so)\b))/g;
/** In `handedCountText`, the earlier page follows this line. */
const PAGE_MARK = '\u0000page\u0000';
export function lineHasUnhandedCarriedThing(text: string, handedText: string): boolean {
  const handed = handedText.split(PAGE_MARK)[0]!;
  const narration = narratorWords((text ?? '').replace(new RegExp(TOK_RE.source, 'g'), ' '));
  for (const m of narration.matchAll(CARRIED_THING)) {
    const head = m[2]!.toLowerCase();
    if (BODY_PART.test(head)) continue;
    const modifier = m[1]!.trim().split(/\s+/).pop()?.toLowerCase() ?? '';
    const said = (w: string) => w.length >= 3 && new RegExp(`\\b${escRe(w)}`).test(handed);
    if (said(head) || said(modifier)) continue;
    return true;
  }
  return false;
}
export function lineHasUnhandedOwnThing(text: string, handedText: string, pcName?: string): boolean {
  const pc = (pcName ?? '').trim().split(/\s+/)[0] ?? '';
  if (pc.length < 2) return false;
  // A ledger note in brackets ("(stored; not in a bag)") describes a row; it hands no thing.
  const held = handedText.split(PAGE_MARK)[0]!.replace(/\([^)]*\)/g, ' ');
  const narration = narratorWords((text ?? '').replace(new RegExp(TOK_RE.source, 'g'), ' '));
  const subject = new RegExp(`^\\s*(?:${escRe(pc)}|You)\\b[^,;:]*$`);
  for (const m of narration.matchAll(HANDLED_OWN)) {
    const owner = m[1]!;
    const at = m.index ?? 0;
    const start = Math.max(narration.lastIndexOf('.', at), narration.lastIndexOf('!', at), narration.lastIndexOf('?', at)) + 1;
    const pcOwns = owner.replace(/['’]s$/, '') === pc || (/^(?:their|his|her|your)$/.test(owner) && subject.test(narration.slice(start, at)));
    if (!pcOwns) continue;
    const head = m[3]!.toLowerCase();
    // The thing owned starts right after the owner: "set their feet apart" is the body, and "apart" no object.
    const owned = [...m[2]!.trim().split(/\s+/).filter(Boolean), head][0]!.toLowerCase();
    if (WORN_OR_BODY.test(head) || WORN_OR_BODY.test(owned)) continue;
    if (BAG_WORD.test(head) && /\bbag\b/.test(held)) continue;
    const modifier = m[2]!.trim().split(/\s+/).pop()?.toLowerCase() ?? '';
    const said = (w: string) => w.length >= 3 && new RegExp(`\\b${escRe(w)}`).test(held);
    if (said(head) || said(head.replace(/e?s$/, '')) || said(modifier)) continue;
    return true;
  }
  return false;
}
/** Someone finds a thing ("found a small iron ring set into the stone"): the words after the article, up to where the thing stops. */
const FOUND_THING =
  /\b(?:found|finds|discovered|discovers|uncovered|uncovers|turned up|came across|comes across)\s+(?:a|an|the|some)\s+((?:[a-z][a-z'-]*\s+){0,3}?[a-z][a-z'-]*)(?=\s*(?:[,.;:!?]|$|\s(?:set|sunk|fixed|built|cut|carved|hidden|tucked|lying|lay|resting|at|in|into|on|under|beneath|behind|beside|near|by|against|inside|within|among|between|of|that|which|where|and|with|from)\b))/gi;
export function lineHasUnhandedFind(text: string, handedText: string): boolean {
  const [facts, page = ''] = handedText.split(PAGE_MARK);
  const narration = narratorWords((text ?? '').replace(new RegExp(TOK_RE.source, 'g'), ' '));
  // A line that names what the engine result says was found narrates that find, in whatever holds it.
  const engineResult = facts!.split('\n').filter((l) => l.startsWith('engine result:')).join('\n');
  const engineFinds = [...engineResult.matchAll(/\bfound:?\s+(?:\d+\s+)?(?:an?\s+|the\s+|some\s+)?([a-z][a-z'-]{2,})/g)].map((m) => m[1]!.replace(/e?s$/, ''));
  if (engineFinds.some((w) => new RegExp(`\\b${escRe(w)}`, 'i').test(narration))) return false;
  for (const m of narration.matchAll(FOUND_THING)) {
    const head = m[1]!.trim().split(/\s+/).pop()!.toLowerCase().replace(/'s$/, '');
    if (head.length < 3) continue;
    const word = `${escRe(head)}(?:s|es)?\\b`;
    if (new RegExp(`\\b${word}`).test(facts!)) continue;
    if (new RegExp(`\\b(?:a|an|the|some|its|his|her|their)\\s+(?:[a-z'-]+\\s+){0,2}${word}`).test(page)) continue;
    return true;
  }
  return false;
}
/** The things a line carries on someone or finds: the head word of each, body parts skipped. */
function thingHeads(text: string): string[] {
  const narration = narratorWords((text ?? '').replace(new RegExp(TOK_RE.source, 'g'), ' '));
  const heads: string[] = [];
  for (const m of narration.matchAll(CARRIED_THING)) {
    const head = m[2]!.toLowerCase();
    if (!BODY_PART.test(head)) heads.push(`${m[1]!.trim()} ${head}`.trim().toLowerCase());
  }
  for (const m of narration.matchAll(FOUND_THING)) heads.push(m[1]!.trim().toLowerCase());
  return heads.filter((h) => (h.split(/\s+/).pop() ?? '').replace(/'s$/, '').length >= 3);
}
/**
 * P-5a/c — the writer may invent a thing (John, 2026-10-16), so an unhanded carried or found thing no longer
 * fails. It fails only when it breaks the setting: its word belongs only to other settings' data
 * (`offSettingWords`: "a rifle" in a sword-and-sorcery tabletop game). Handed things always pass.
 */
export function lineHasOutOfWorldThing(text: string, handedText: string, world?: ReadonlySet<string>): boolean {
  if (!world) return false;
  for (const thing of thingHeads(text)) {
    const head = thing.split(/\s+/).pop()!.replace(/'s$/, '');
    if (new RegExp(`\\b${escRe(head.replace(/e?s$/, ''))}`).test(handedText)) continue;
    if (isOffSetting(world, head)) return true;
  }
  return false;
}
/** P-5a/c — things a line introduces (carried on someone, or found), to register as scene props. */
export function introducedThings(text: string): string[] {
  return [...new Set(thingHeads(text))];
}
/**
 * Lap 49 — a line that opens on a label this turn's own handed facts use ("Dungeon: Jax moved into the hall",
 * "Travel: back streets between …") pastes the engine record into the story instead of telling it.
 */
export function lineOpensOnFactLabel(text: string, handedText: string): boolean {
  const label = (text ?? '').match(/^\s*([A-Za-z]+(?: [a-z]+)?):\s/)?.[1]?.toLowerCase();
  if (!label) return false;
  const facts = handedText.split(PAGE_MARK)[0]!;
  return new RegExp(`(?:^|[\\n.;(]\\s*)${label}:`, 'm').test(facts);
}
const roleNounOf = (match: string) => {
  const word = match.toLowerCase().split(/\s+/).pop() ?? '';
  return ROLE_NOUNS.find((r) => word === r || word === `${r}s` || word === `${r}es`) ?? word;
};
/** Role nouns this turn's own engine result names ("Go with the handler…"): the writer was handed them. */
export function handedRoleNouns(packet?: CompletedEventPacket): string[] {
  const found = [...(packet?.engineResult ?? '').matchAll(new RegExp(UNBOUND_ANIMATE.source, 'gi'))];
  return [...new Set(found.map((m) => roleNounOf(m[0])))];
}
/**
 * P-5a/c — role people a line introduces ("a sailor coiling rope"), as their role noun, to register as cast.
 * Detection still uses ROLE_NOUNS (logged as a later cut in tt-cut-log.md).
 */
export function introducedRolePeople(text: string): string[] {
  const s = text ?? '';
  const out: string[] = [];
  for (const m of s.matchAll(new RegExp(UNBOUND_ANIMATE.source, 'gi'))) {
    const rest = s.slice((m.index ?? 0) + m[0].length).match(/^ ([a-z]+)(?:\s+([A-Za-z'-]+))?/);
    if (rest && isNounAdjunctBefore(rest[1]!, rest[2])) continue;
    out.push(roleNounOf(m[0]));
  }
  return [...new Set(out)];
}
export function lineHasUnboundAnimate(text: string, handedRoles: readonly string[] = []): boolean {
  const s = text ?? '';
  for (const m of s.matchAll(new RegExp(UNBOUND_ANIMATE.source, 'gi'))) {
    if (handedRoles.includes(roleNounOf(m[0]))) continue;
    // "the official stamp": the role word describes a thing; no person stands in the line.
    const rest = s.slice((m.index ?? 0) + m[0].length).match(/^ ([a-z]+)(?:\s+([A-Za-z'-]+))?/);
    if (rest && isNounAdjunctBefore(rest[1]!, rest[2])) continue;
    return true;
  }
  return false;
}
function toksInText(text: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  // Prefer `@tN`; also count bare `tN` so unresolved digits never reach the book as holes.
  // `|N|` is painted or dropped as a slot; it must not drop the whole sentence (name already on the page).
  // The `@t` sigil with no number is still a token: it names no REF ENUM row, so it never binds or paints.
  const re = /@t(\d+)\b|@t(?!\d)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text ?? ''))) {
    const n = m[1];
    const id = n ? `t${n}` : 't';
    if (seen.has(id)) continue;
    seen.add(id);
    found.push(id);
  }
  return found;
}
const PERSON_USES = new Set<TokenUse>(['speaker', 'actor', 'addressed']);
/** A registered person id stays a person even when the writer labelled `use` as a place or thing. */
function personishRef(ref: TokenUseRef): boolean {
  return PERSON_USES.has(ref.use) || /^(?:present|companion|cast|encounter):/i.test(ref.id ?? '');
}
/** The line names a declared person by token: indirect speech ("@t2 told Jax…") carries its own speaker. */
function namesDeclaredPerson(text: string, refs: TokenUseRef[]): boolean {
  return toksInText(text).some((t) => refs.some((r) => r.tok === t && personishRef(r)));
}
function onlyAddressesOthers(text: string, speakerTok: string): boolean {
  const spk = speakerTok.replace(/^@/, '').toLowerCase();
  const toks = toksInText(text);
  return toks.length > 0 && toks.every((t) =>
    t.toLowerCase() !== spk && new RegExp(`(?:^|,\\s*)@${t}\\s*[,.!?\u2026]`, 'i').test(text));
}
/** The text names the named person `tok` in plain words: one word of their proper name ("Nell", "Rudd"). */
function namesRefPlainly(text: string, refs: TokenUseRef[], tok: string): boolean {
  const words = (refs.find((r) => r.tok === tok)?.id ?? '').trim().split(/\s+/);
  // A role ("the Ash Court priests") is not a proper name; its place words are not the person.
  if (!words.every((w) => /^[A-Z][A-Za-z'’-]+$/.test(w))) return false;
  return words.some((w) => new RegExp(`\\b${escRe(w)}\\b`).test(text));
}
export { refEnumOf };
function refSlug(s: string): string {
  return (s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
function lookupRegisteredId(enumRefs: LedgerRef[], id: string): LedgerRef | undefined {
  const want = id.trim().replace(/^@/, '').toLowerCase();
  if (!want) return undefined;
  const byId = enumRefs.find((r) => r.id.toLowerCase() === want);
  if (byId) return byId;
  if (/^t\d+$/.test(want)) return enumRefs.find((r) => r.tok.toLowerCase() === want);
  const slug = refSlug(want.slice(want.indexOf(':') + 1) || want);
  const byName = slug
    ? enumRefs.filter((r) => {
        const rid = r.id.toLowerCase();
        return slug === rid.slice(rid.indexOf(':') + 1) || slug === refSlug(r.display);
      })
    : [];
  return byName.length === 1 ? byName[0] : undefined;
}
function findEnum(enumRefs: LedgerRef[], tok: string, id?: string): LedgerRef | undefined {
  const byTokOf = (s: string) => {
    const t = s.replace(/^@/, '').toLowerCase();
    return enumRefs.find((r) => r.tok.toLowerCase() === t);
  };
  const byTok = byTokOf(tok);
  // A registered id is the binding when the tok drifted or was omitted. A tok and id that
  // name two different registered rows contradict each other and paint neither label.
  if (id?.trim()) {
    const byId = lookupRegisteredId(enumRefs, id);
    if (!byId) return undefined;
    if (byTok && byTok.id !== byId.id) return undefined;
    return byId;
  }
  return byTok;
}
/** Toks the reply declared with an id the ledger does not hold: their lines cannot be painted honestly. */
function unboundDeclaredToks(beat: TokenBeat, enumRefs: LedgerRef[]): Set<string> {
  const out = new Set<string>();
  for (const ref of beat.refs) {
    if (!findEnum(enumRefs, ref.tok, ref.id)) out.add(ref.tok.replace(/^@/, '').toLowerCase());
  }
  return out;
}
export type LineVerdict = { ok: boolean; reason?: string };
/** 28g — diagnostics only: why each writer JSON line was kept or dropped (run telemetry). */
/** Each person's lines already on the record, keyed by lowercased name. Empty when the player asked to hear it again. */
export type AlreadySaid = Map<string, string[]>;
export function alreadySaidLines(state: GameState, packet?: CompletedEventPacket): AlreadySaid {
  const out: AlreadySaid = new Map();
  if (playerAsksRepeat(packet?.playerAction ?? '')) return out;
  for (const m of state.npcMemories ?? []) {
    const lines = (m.said ?? []).map((s) => s.line).filter(Boolean);
    if (lines.length) out.set(m.npcName.toLowerCase(), [...lines]);
  }
  // Order M step 4: ledger said + Current described as shared pools (person keys stay npcMemory.said).
  const ledger = currentSceneLedger(state);
  if (ledger) {
    if (ledger.said.length) out.set('*said*', [...ledger.said]);
    const described: string[] = [];
    for (const row of ledger.described) {
      if (row.line && !described.includes(row.line)) described.push(row.line);
    }
    if (described.length) out.set('*described*', described);
  }
  return out;
}
const sayWords = (s: string) => (s.toLowerCase().match(/[a-z0-9']+/g) ?? []);
/** Most of these words were already said in one earlier line (a cut or re-ordered copy is still the same line). */
export function repeatsSaid(words: string, said: readonly string[]): boolean {
  const now = sayWords(words);
  if (now.length < 4) return false;
  return said.some((line) => {
    const before = new Set(sayWords(line));
    return now.filter((w) => before.has(w)).length / now.length >= 0.8;
  });
}
/** Quoted spans inside a narration line (Order M: a reprint of said words inside a longer sentence). */
function quotedSpans(text: string): string[] {
  const out: string[] = [];
  for (const pair of [
    ['"', '"'],
    ['“', '”'],
  ] as const) {
    let from = 0;
    while (from < text.length) {
      const open = text.indexOf(pair[0], from);
      if (open < 0) break;
      const close = text.indexOf(pair[1], open + 1);
      if (close < 0) break;
      const q = text.slice(open + 1, close).trim();
      if (q.length >= 12) out.push(q);
      from = close + 1;
    }
  }
  return out;
}
export function tokenLineVerdicts(raw: string, state: GameState, packet?: CompletedEventPacket): string[] {
  const enumRefs = refEnumOf(state, packet);
  const parsed = extractTokenCandidates(raw ?? '').map((c) => parseTokenBeat(c, packet?.playerAction)).find((b): b is TokenBeat => !!b);
  if (!parsed) return [looksLikeTokenJson(raw ?? '') ? 'json-unparsed' : 'not-json'];
  const beat = tellsSpeechFromOutside(reseatSpeechSpeakers(normalizeBeatRefs(parsed, enumRefs), enumRefs), enumRefs, state);
  const out = bindCheckFails(beat, enumRefs).map((n) => `ref ${n}`);
  const counts = handedCountText(state, packet);
  const said = alreadySaidLines(state, packet);
  for (const line of beat.lines) {
    const v = classifyTokenLine(line, beat, enumRefs, handedProperNames(state, packet), counts, said, state.character?.name, packet?.playerAction, offSettingWords(state), addressedSpeakerOf(packet));
    out.push(`${line.fn}:${v.ok ? 'ok' : v.reason ?? 'bad'}`);
  }
  return out;
}
const narrationOf = (line: TokenLine) =>
  line.spoken || line.fn === 'speech' ? '' : narratorWords(line.text);
function mixesPcPerson(line: TokenLine, beat: TokenBeat, pcName?: string): boolean {
  const first = (pcName ?? '').trim().split(/\s+/)[0] ?? '';
  if (first.length < 2 || !/\byou(?:r|rs|rself)?\b/i.test(narrationOf(line))) return false;
  const named = new RegExp(`\\b${escRe(first)}\\b`);
  return beat.lines.some((l) => named.test(narrationOf(l)));
}
/**
 * P-5b (merged L5) — the writer voices the player: a narration line holding a quote whose own clause opens on the
 * PC (by name) or on "You", before or right after the quote. The player's words are theirs to say: a quote the
 * player's own input holds passes. Read by position in the line, not by speech verbs.
 */
export function lineVoicesPc(text: string, pcName?: string, playerWords?: string): boolean {
  return !!pcVoiceIn(text, pcName, playerWords);
}
/** 'said': the quote is tied to the PC's own clause. 'beside': it only follows a sentence about the PC, so whose it is stays open. */
function pcVoiceIn(text: string, pcName?: string, playerWords?: string): 'said' | 'beside' | '' {
  const t = text ?? '';
  const name = (pcName ?? '').trim();
  let pc = '';
  for (let i = 0; i < name.length; i++) {
    const ch = name[i]!;
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') break;
    pc += ch;
  }
  const fold = (s: string) => {
    let out = '';
    let gap = false;
    for (const ch of s.toLowerCase()) {
      const ok = (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') || ch === "'";
      if (ok) { out += ch; gap = false; }
      else if (!gap && out) { out += ' '; gap = true; }
    }
    return out.endsWith(' ') ? out.slice(0, -1) : out;
  };
  const word = (s: string, at: number, w: string) => {
    if (w.length < 2 || at < 0 || at + w.length > s.length) return false;
    const prev = at > 0 ? s[at - 1]! : '';
    if (prev && ((prev >= 'A' && prev <= 'Z') || (prev >= 'a' && prev <= 'z') || (prev >= '0' && prev <= '9') || prev === '_')) return false;
    for (let i = 0; i < w.length; i++) if (s[at + i] !== w[i]) return false;
    const next = s[at + w.length] ?? '';
    return !next || !((next >= 'A' && next <= 'Z') || (next >= 'a' && next <= 'z') || (next >= '0' && next <= '9') || next === '_');
  };
  const whoAt = (s: string, at: number) => word(s, at, 'You') || word(s, at, 'you') || (pc.length >= 2 && word(s, at, pc));
  const own = fold(playerWords ?? '');
  const pairs = [['"', '"'], ['\u201c', '\u201d']];
  for (const pair of pairs) {
    const o = pair[0]!;
    const c = pair[1]!;
    let from = 0;
    while (from < t.length) {
      const open = t.indexOf(o, from);
      if (open < 0) break;
      const close = t.indexOf(c, open + 1);
      if (close < 0) break;
      from = close + 1;
      const words = fold(t.slice(open + 1, close));
      if (!words) continue;
      if (own && own.includes(words)) continue;
      // The words of an earlier quote are not the clause that leads into this one.
      const before = t.slice(0, open).replace(QUOTED_RE, (q) => ' '.repeat(q.length));
      const brk = (s: string) => Math.max(s.lastIndexOf('.'), s.lastIndexOf('!'), s.lastIndexOf('?'), s.lastIndexOf(';'));
      let cut = brk(before);
      let clause = before.slice(cut + 1);
      const beside = !clause.trim();
      if (beside) { const prev = before.slice(0, cut); cut = brk(prev); clause = prev.slice(cut + 1); }
      // "Jax asked, and Rhea said, …": the last subject before the quote is the one who speaks.
      clause = clause.split(/\b(?:and|but|while|as|until|then)\s+(?=@t\d|[A-Z]|(?:he|she|they)\b)/).pop() ?? clause;
      let at = 0;
      while (at < clause.length && (clause[at] === ' ' || clause[at] === '\t' || clause[at] === '\n' || clause[at] === '\r')) at++;
      const after = t.slice(close + 1);
      let j = 0;
      if (j < after.length && ',.!?'.includes(after[j]!)) j++;
      if (j < after.length && (after[j] === '"' || after[j] === '\u201d')) j++;
      if (j < after.length && after[j] === ',') j++;
      const spaced = j < after.length && (after[j] === ' ' || after[j] === '\t' || after[j] === '\n' || after[j] === '\r');
      while (j < after.length && (after[j] === ' ' || after[j] === '\t' || after[j] === '\n' || after[j] === '\r')) j++;
      if (spaced && whoAt(after, j)) return 'said';
      if (whoAt(clause, at)) return beside ? 'beside' : 'said';
    }
  }
  return '';
}
/**
 * P-5d — a capitalised name standing where a person stands: right after a comma, semicolon, dash, "and" or "but",
 * and followed by a lowercase word (", Mara Voss watched the gate"). Grammar only, no word list. A name after a
 * preposition or article ("from Ulf", "the Ash Gate") is not read as a person: it may be a place, and invented
 * places stay refused so the map (world atlas, travel, currentLocation) stays the only place authority.
 */
const NAMED_PERSON = /(?<=(?:[,;]|[\u2013\u2014]|\b(?:and|but))\s+)([A-Z][a-z'\u2019-]+(?:\s+[A-Z][a-z'\u2019-]+)?)(?=\s+[a-z])/g;
const nameWords = (n: string) => n.split(/[\s\u2013\u2014-]+/).map((w) => w.replace(/['\u2019]s$/, '')).filter((w) => w.length >= 3 && /^[A-Z]/.test(w));
/** Named people a line introduces; a name sharing a word with a known person's name clashes and is left out. */
export function namedPersonCandidates(text: string, knownNames: readonly string[]): { names: string[]; clash: boolean; clashing?: string } {
  const known = new Set(knownNames.flatMap(nameWords));
  const full = new Set(knownNames.map((n) => n.toLowerCase()));
  const names: string[] = [];
  let clashing: string | undefined;
  for (const m of (text ?? '').matchAll(NAMED_PERSON)) {
    const name = m[1]!;
    if (name === 'I' || full.has(name.toLowerCase())) continue;
    if (nameWords(name).some((w) => known.has(w))) clashing ??= name;
    else names.push(name);
  }
  return { names: [...new Set(names)], clash: !!clashing, ...(clashing ? { clashing } : {}) };
}
/** P-5d — named people a line introduces that no known name holds, to register as cast. */
export function introducedNamedPeople(text: string, knownNames: readonly string[]): string[] {
  return namedPersonCandidates(text, knownNames).names;
}
/**
 * A capital the writer was never handed ('capital'). P-5a/c: a role person bound to nobody no longer fails; the
 * writer may introduce one and it joins the cast (`registerWriterIntroductions`).
 */
function lineNameReason(text: string, enumRefs: LedgerRef[], knownNames: string[]): 'capital' | null {
  return unhandedNameIn(text, enumRefs, knownNames) ? 'capital' : null;
}
/** The name in a line that the scene never handed the writer. */
function unhandedNameIn(text: string, enumRefs: LedgerRef[], knownNames: string[]): string | null {
  // 28g — names the ledger already knows (REF ENUM, places, exits, the player) are not inventions.
  // A handed name typed with the other apostrophe ("Summons' Price" for "Summons’ Price") is the same name.
  const apos = (s: string) => s.replace(/[\u2018\u2019]/g, "'");
  let capText = apos(text);
  const whole = [...enumRefs.map((r) => r.display), ...knownNames].filter((n) => !!n && /[A-Z]/.test(n)).map(apos);
  // 29z3 — a short form of a held name ("the Scout" for Integration Scar Scout) is not an invention.
  // A possessive word of a held name stands bare too ("the Circle" for The Circle's Price).
  const parts = whole.flatMap((n) => {
    const words = n.split(/[\s—–-]+/).filter((w) => /^[A-Z][a-z'’]{3,}$/.test(w));
    if (!(words.length > 1 || n.split(/\s+/).length > 1)) return [];
    return words.flatMap((w) => {
      const bare = w.replace(/'s?$/, '');
      return bare !== w && bare.length >= 4 ? [w, bare] : [w];
    });
  });
  for (const name of [...new Set([...whole, ...parts])].sort((a, b) => b.length - a.length)) {
    capText = capText.split(name).join('·');
  }
  // P-5d: an invented named person who clashes with no known name is the writer's licence; it is registered.
  const people = namedPersonCandidates(capText, [...enumRefs.map((r) => r.display), ...knownNames].filter(Boolean));
  if (people.clashing) return people.clashing;
  for (const name of people.names) capText = capText.split(name).join('someone');
  return midSentenceCapital(capText);
}
export function plainLineFactProblem(text: string, state: GameState, packet?: CompletedEventPacket): string | null {
  const handed = handedCountText(state, packet);
  if (aimsAtSelf(text)) return 'a self-harm method (a Line: fade instead)';
  if (lineVoicesPc(text, state.character?.name, packet?.playerAction)) return 'words put in the player\'s mouth';
  // T10F — flag only; writerDraftProblems rejects the draft (no rewrite of the stolen quote).
  if (packet?.playerAction && npcHoldsPcQuote(text, packet.playerAction, state.character?.name)) {
    return 'the player\'s quoted words in an NPC\'s mouth';
  }
  if (placeUsedAsPerson(text, placeNamesOf(state, packet))) return 'a place name used as a person or recipient';
  if (commonNounUsedAsPerson(text, handedProperNames(state, packet))) return 'a common noun used as a person';
  if (strayAtWordLeak(text)) return 'a stray @word leaked from the prompt';
  if (doubledSurnameLeak(text)) return 'a doubled surname';
  if (metaGameLeak(text)) return 'an out-of-world meta phrase';
  if (aliasTagLeak(text)) return 'a bracketed alias tag leaked from the prompt';
  if (lineHasUnhandedCount(text, handed)) return 'a count the scene never handed';
  if (lineHasOutOfWorldThing(text, handed, offSettingWords(state))) return 'a thing this world has no word for';
  if (lineHasUnhandedOwnThing(text, handed, state.character?.name)) return 'a thing carried that the scene never handed';
  if (lineOpensOnFactLabel(text, handed)) return 'an engine label pasted as story';
  if (lineHasWrongTimeOfDay(text, handed)) return 'a time of day the clock does not show';
  const saidPool = alreadySaidLines(state, packet).get('*said*') ?? [];
  if (quotedSpans(text).some((q) => repeatsSaid(q, saidPool))) {
    return 'a line already said or described';
  }
  const named = lineNameReason(text, refEnumOf(state, packet), handedProperNames(state, packet));
  if (named === 'capital') return 'a name the scene never handed';
  return null;
}
/** Bare `@` / incomplete token stub the writer sometimes emits as a hook (T10R s6001). */
function isBareTokenStub(text: string): boolean {
  const t = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return true;
  // Lone `@` or `@t` / `@t12` with nothing else — never a book sentence.
  if (/^@+$/i.test(t)) return true;
  if (/^@t\d*$/i.test(t)) return true;
  return false;
}

/** Same NPC name as both the one who stepped up and the one stepped up to, while the player is someone else. */
const NPC_SELF_TARGET = /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+(?:stepped\s+up\s+to|walked\s+up\s+to|turned\s+to|looked\s+at|spoke\s+to|asked|told|faced|approached)\s+\1\b/;

export function npcReplacedPlayerActor(text: string, pcName: string): boolean {
  const pc = (pcName ?? '').trim();
  if (!pc) return false;
  // Keep the stop that sits inside a closing quote, or the said-tag sentence merges with the next one.
  const body = (text ?? '').replace(/["“][^"”]*["”]/g, (quoted) => (/[.!?]["”]$/.test(quoted) ? `${quoted.slice(-2, -1)} ` : ' '));
  const selfTarget = body.match(NPC_SELF_TARGET);
  if (selfTarget && selfTarget[1]!.toLowerCase() !== pc.toLowerCase()) return true;
  const stepped = body.match(/\b([A-Z][a-z'’-]+(?:\s+[A-Z][a-z'’-]+)+)\s+stepped up to\s+\1\b/);
  if (stepped && stepped[1]!.toLowerCase() !== pc.toLowerCase()) return true;
  const pcLow = pc.toLowerCase();
  const sentences = body.split(/(?<=[.!?])\s+/);
  for (const sentence of sentences) {
    const names = sentence.match(/\b[A-Z][a-z'’-]+(?:\s+[A-Z][a-z'’-]+)+\b/g) ?? [];
    const seen = new Set<string>();
    for (const name of names) {
      const low = name.toLowerCase();
      if (low === pcLow || seen.has(low)) continue;
      seen.add(low);
      const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const subject = new RegExp(`^\\W*${esc}\\b`).test(sentence.trim());
      if (!subject) continue;
      const again = new RegExp(`\\b${esc}(?:'s|’s)?\\b`, 'g');
      const hits = sentence.match(again) ?? [];
      if (hits.length < 2) continue;
      const reflexive = new RegExp(`\\b${esc}\\s+(?:himself|herself|themselves)\\b`, 'i').test(sentence);
      if (!reflexive) return true;
    }
  }
  return false;
}

/** Inventory display used as a person: "friend <item>" or "<item>'s neighbor". */
/** A place name in a person slot: `<Place>'s palm`, `asked the <Place> to`, or the place acting. */
export function placeUsedAsPerson(text: string, places: string[]): boolean {
  const body = text ?? '';
  for (const raw of places) {
    const place = (raw ?? '').replace(/^(?:the|a|an)\s+/i, '').trim();
    if (place.length < 3) continue;
    const esc = place.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${esc}(?:'s|’s)\\s+(?:empty\\s+)?(?:palm|hand|hands|face|eyes|fingers|mouth)\\b`, 'i').test(body)) return true;
    if (new RegExp(`\\basked\\s+(?:the\\s+)?${esc}\\s+to\\b`, 'i').test(body)) return true;
    if (new RegExp(`\\b(?:the\\s+)?${esc}\\s+(?:said|asked|nodded|watched|held out|took|answered|replied)\\b`, 'i').test(body)) return true;
  }
  return false;
}

/** Prompt roster tags copied into story prose: `Kellan Hart [Kellan]`, `[Lisle]`, `Mira [q:mira:t3:0]`. */
const EXACT_BRACKET_ECHO = /\b([A-Za-z0-9'’-]+(?:\s+[A-Za-z0-9'’-]+){0,5})\s*\[\1\]/gi;
const DOUBLED_ARTICLE = /\bthe\s+([a-z]+)\s+the\b/gi;
const PLACE_OF_ECHO = /\b(the\s+back\s+streets|the\s+open\s+road)\s+of\s+\1\b/gi;
const SPACE_HYPHEN = /\s+-shaped\b/gi;
const ADJ_AT_PLACE = /\bon\s+the\s+(foggy|wet|dark|cold|empty)\s+at\s+/gi;

export function exactBracketEcho(text: string): boolean {
  EXACT_BRACKET_ECHO.lastIndex = 0;
  return EXACT_BRACKET_ECHO.test(text ?? '');
}

export function placeEchoLeak(text: string): boolean {
  const body = text ?? '';
  DOUBLED_ARTICLE.lastIndex = 0;
  PLACE_OF_ECHO.lastIndex = 0;
  SPACE_HYPHEN.lastIndex = 0;
  ADJ_AT_PLACE.lastIndex = 0;
  return /\bthe\s+the\b/i.test(body) || DOUBLED_ARTICLE.test(body) || PLACE_OF_ECHO.test(body) || SPACE_HYPHEN.test(body) || ADJ_AT_PLACE.test(body);
}

/** Collapse a doubled article, an X-of-X place echo, a spaced hyphen, and "on the foggy at". */
export function cleanPlaceEchoes(text: string): string {
  return (text ?? '')
    .replace(/\bthe\s+the\b/gi, 'the')
    .replace(DOUBLED_ARTICLE, 'the $1')
    .replace(PLACE_OF_ECHO, '$1')
    .replace(SPACE_HYPHEN, '-shaped')
    .replace(ADJ_AT_PLACE, 'at ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function aliasTagLeak(text: string): boolean {
  const body = text ?? '';
  return exactBracketEcho(body)
    || /\b[A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+){0,4}\s+\[[A-Za-z][\w:'’-]*\]/.test(body)
    || /\[[A-Z][a-z'’-]+\]/.test(body)
    || /\[q:[^\]]+\]/i.test(body);
}

export function stripAliasTags(text: string): string {
  return cleanPlaceEchoes((text ?? '')
    .replace(EXACT_BRACKET_ECHO, '$1')
    .replace(/\b([A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+){0,4})\s+\[[A-Za-z][\w:'’-]*\]/g, '$1')
    .replace(/\s*\[q:[^\]]+\]/gi, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim());
}

const STRAY_AT_WORD = /(?<!\w)@(?!t\d+\b)(?:[A-Za-z][A-Za-z0-9_-]*\b|\?)/g;
const DOUBLED_SURNAME = /\b([A-Z][a-z]+)\s+\1(['’]s)?\b/g;
const PERSON_SUBJECT_VERB = '(?:tilted|stood|said|asked|watched|nodded|turned|looked|stepped|waited|smiled|answered|replied|spoke|walked|sat|leaned|their|his|her)';
const ECHO_STOP = new Set(['the', 'a', 'an', 'and', 'or', 'but', 'to', 'of', 'in', 'on', 'at', 'for', 'with', 'her', 'his', 'their', 'past', 'toward', 'that', 'this']);

/** Drop a leading @ on a non-token @word. `@tN` ledger tokens stay. Unresolved `@?` stays so the page can fail closed. */
export function stripStrayAtWords(text: string): string {
  return (text ?? '').replace(STRAY_AT_WORD, (tok) => (tok === '@?' ? '@?' : tok.slice(1))).replace(/\s{2,}/g, ' ');
}

export function strayAtWordLeak(text: string): boolean {
  STRAY_AT_WORD.lastIndex = 0;
  return STRAY_AT_WORD.test(text ?? '');
}

/** `Oakley Oakley's` → `Oakley's`. */
export function collapseDoubledSurname(text: string): string {
  return (text ?? '').replace(DOUBLED_SURNAME, '$1$2');
}

export function doubledSurnameLeak(text: string): boolean {
  DOUBLED_SURNAME.lastIndex = 0;
  return DOUBLED_SURNAME.test(text ?? '');
}

/** A stall good or plural object used as a person subject: "Purses tilted their head". */
export function commonNounUsedAsPerson(text: string, knownNames: readonly string[] = []): boolean {
  const body = text ?? '';
  const re = new RegExp(`\\b([A-Z][a-z]+)\\b(?=\\s+(?:${PERSON_SUBJECT_VERB})\\b)`, 'g');
  for (const m of body.matchAll(re)) {
    const word = m[1]!;
    if (/^(?:purses|coins|stalls|goods|wares|boots|cloaks|lanterns|barrels|crates|sacks|bags|pouches|swords|knives|shields|tools|nails|hinges)$/i.test(word)) return true;
    if (knownNames.some((n) => n.toLowerCase() === word.toLowerCase() || n.toLowerCase().split(/\s+/).includes(word.toLowerCase()))) continue;
    if (/s$/i.test(word) && !/ss$/i.test(word) && !/^(?:This|Thus|Plus|Yes)$/i.test(word)) return true;
  }
  return false;
}

function echoWords(sentence: string): string[] {
  return (sentence.toLowerCase().match(/[a-z0-9']+/g) ?? []).filter((w) => w.length > 2 && !ECHO_STOP.has(w));
}

function endingClause(sentence: string): string {
  return (sentence.toLowerCase().replace(/[^a-z0-9'\s]/g, ' ').split(/\s+/).filter(Boolean).slice(-4).join(' '));
}

function clauseGrams(sentence: string): string[] {
  const words = (sentence.toLowerCase().match(/[a-z0-9']+/g) ?? []);
  const grams: string[] = [];
  for (let i = 0; i + 4 <= words.length; i++) grams.push(words.slice(i, i + 4).join(' '));
  return grams;
}

function contentTrigrams(words: string[]): string[] {
  const grams: string[] = [];
  for (let i = 0; i + 3 <= words.length; i++) grams.push(words.slice(i, i + 3).join(' '));
  return grams;
}

function namedPhraseWords(sentence: string): Set<string> {
  return new Set((sentence.match(/\b[A-Z][a-z0-9']+\b/g) ?? []).map((word) => word.toLowerCase()));
}

function sentencesEcho(a: string, b: string): boolean {
  const left = echoWords(a);
  const right = echoWords(b);
  if (left.length >= 4 && right.length >= 4) {
    const bag = new Set(left);
    const shared = right.filter((w) => bag.has(w)).length;
    const named = namedPhraseWords(a);
    for (const word of namedPhraseWords(b)) named.add(word);
    const grams = new Set(contentTrigrams(left));
    // Shared names and a place are not a reprinted beat. A repeated content trigram is.
    const reprinted = contentTrigrams(right).some((gram) => grams.has(gram) && gram.split(' ').some((word) => !named.has(word)));
    if (shared / Math.max(left.length, right.length) > 0.6 && reprinted) return true;
  }
  const grams = new Set(clauseGrams(a));
  if (clauseGrams(b).some((gram) => grams.has(gram) && gram.split(' ').filter((w) => w.length > 2 && !ECHO_STOP.has(w)).length >= 2)) {
    return true;
  }
  const endA = endingClause(a);
  const endB = endingClause(b);
  if (endA.split(' ').filter(Boolean).length >= 4 && endA === endB) return true;
  // A quote's closing clause reprinted as the next sentence: "That's the whole list."
  const tail = endingClause(a.replace(/["“”]/g, ' '));
  const next = endingClause(b);
  return tail.split(' ').filter(Boolean).length >= 4 && (next === tail || b.toLowerCase().includes(tail));
}

/** Any two sentences on the page that reprint the same beat or a 4-word clause. */
export function adjacentSentenceEcho(prose: string): boolean {
  const sentences = splitProseSentences(prose);
  for (let i = 0; i < sentences.length; i++) {
    for (let j = i + 1; j < sentences.length; j++) {
      if (sentencesEcho(sentences[i]!, sentences[j]!)) return true;
    }
  }
  return false;
}

/** Drop the later sentence of a repeated beat. Keeps the first telling. */
export function dedupeAdjacentSentenceEcho(prose: string): string {
  const sentences = splitProseSentences(prose);
  if (sentences.length < 2) return prose;
  const kept: string[] = [];
  for (const sentence of sentences) {
    if (kept.some((prev) => sentencesEcho(prev, sentence))) continue;
    kept.push(sentence);
  }
  return kept.join(' ').replace(/\s+/g, ' ').trim();
}

const DANGLING_CONNECTOR = /\.\s+(?:and|but|or)\s+[a-z]/;

/** True when a finished sentence is followed by a lowercase and/but/or fragment. */
export function danglingConnectorFragment(prose: string): boolean {
  return DANGLING_CONNECTOR.test(prose ?? '');
}

const STOP_ABBREV = /\b(?:mr|mrs|ms|dr|st|vs|etc|jr|sr|prof)\.$/i;

/** A lowercase word starting a new sentence after a full stop, outside quotes and abbreviations. */
export function lowercaseAfterStop(prose: string): boolean {
  // Keep a capital marker for the quote so a said-tag (`"…," he said`) is not read as a new sentence.
  const body = (prose ?? '').replace(/["“][^"”]*["”]/g, ' Said ');
  const re = /\.\s+([a-z][a-z]+)\b/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(body))) {
    const before = body.slice(Math.max(0, match.index - 8), match.index + 1);
    if (STOP_ABBREV.test(before) || /\b[a-z]\.$/i.test(before)) continue;
    return true;
  }
  return false;
}

/** A capital word glued to the previous word with no space after the stop: `hand.Climber`. */
export function missingSpaceAfterStop(prose: string): boolean {
  return /(?<=[a-z])\.(?=[A-Z][a-z])/.test(prose ?? '');
}

/** Put the missing space back after a stop that runs into a capital word. */
export function repairMissingSpaceAfterStop(prose: string): string {
  return (prose ?? '').replace(/(?<=[a-z])\.(?=[A-Z][a-z])/g, '. ');
}

/** Rejoin a lowercase continuation after a false stop. Do not delete the clause. */
export function dropLowercaseFragments(prose: string): string {
  const text = repairMissingSpaceAfterStop(prose ?? '');
  return text.replace(/\.\s+([a-z][^.!?]*)([.!?]?)/g, (full, clause: string, stop: string, offset: number) => {
    const before = text.slice(Math.max(0, offset - 8), offset + 1);
    if (STOP_ABBREV.test(before) || /\b[a-z]\.$/i.test(before)) return full;
    return ` ${clause}${stop || '.'}`;
  }).replace(/\s+/g, ' ').trim();
}

/** Drop a lowercase and/but/or fragment left after a finished sentence. */
export function cleanDanglingConnectorFragment(prose: string): string {
  const sentences = splitProseSentences(prose ?? '');
  if (sentences.length < 2) {
    return (prose ?? '').replace(/\.\s+(?:and|but|or)\s+[a-z][^.!?]*[.!?]?/g, '.').replace(/\s+/g, ' ').trim();
  }
  const kept = sentences.filter((sentence, i) => i === 0 || !/^(?:and|but|or)\s+[a-z]/.test(sentence.trim()));
  return kept.join(' ').replace(/\s+/g, ' ').trim();
}

export const META_GAME_LEAK =
  /\bthe\s+(?:game\s+(?:window|screen|ui|interface|menu|log|showed|displayed|prompt)|player)\b|\b(?:a|the|new)\s+player\b/i;

/** Writer planning, rewrite instructions, and self-talk must not reach the published page. */
export const WRITER_META_LEAK =
  /\bkeep only what the scene already established\b|\bi(?:'ll| will) speak for\b|\bnothing more\s*[—-]\s*i(?:'ll| will) say\b/i;

const WRITER_SELF_TALK =
  /\b[Ii] already told\s+[A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+){0,2}\s*\?/;

/** Meta leak, except a literal musical or sport "player". */
export function metaGameLeak(text: string): boolean {
  const body = text ?? '';
  if (WRITER_META_LEAK.test(body) || WRITER_SELF_TALK.test(body)) return true;
  if (!META_GAME_LEAK.test(body)) return false;
  if (
    /\b(?:a|the|new)\s+player\b/i.test(body)
    && /\b(?:piano|violin|lute|harp|song|music|sport|team|match|ball)\b/i.test(body)
    && !/\bthe\s+(?:game\s+(?:window|screen|ui|interface|menu|log|showed|displayed|prompt)|player)\b/i.test(body)
  ) {
    return false;
  }
  return true;
}

export function placeNamesOf(state: GameState, packet?: CompletedEventPacket): string[] {
  const refs = (packet?.refEnum ?? []).filter((r) => r.klass === 'place').map((r) => r.display);
  return [...new Set([
    state.currentLocation,
    ...(state.places ?? []).map((p) => p.name),
    ...refs,
  ].filter((n): n is string => !!n && n.trim().length > 2).map((n) => n.trim()))];
}

export function itemUsedAsPerson(text: string, handed: string): boolean {
  const body = text ?? '';
  if (/\bfriend\s+[A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+){1,4}\b/.test(body) && /\b(?:sword|blade|tunic|draught|axe|bow|shield|staff)\b/i.test(body)) {
    return true;
  }
  if (/\b[A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+){1,4}'s\s+neighbor\b/.test(body) && /\b(?:sword|blade|tunic|draught|axe|bow|shield|staff)\b/i.test(body)) {
    return true;
  }
  if (/\b[A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+){1,4}(?:'s|’s)\s+(?:palm|hand|hands|face|eyes|fingers|mouth)\b/.test(body) && /\b(?:sword|blade|tunic|draught|axe|bow|shield|staff|iron)\b/i.test(body)) {
    return true;
  }
  void handed;
  return false;
}

/**
 * T10R — "the careful driver's hand" invents a person not on the ledger.
 * Possessive person + body part is only legal when the possessor is a handed name/role.
 */
function novelPossessivePerson(
  text: string,
  enumRefs: LedgerRef[],
  knownNames: string[],
): boolean {
  const body = text ?? '';
  const known = [...enumRefs.map((r) => r.display), ...knownNames]
    .filter(Boolean)
    .map((n) => n!.toLowerCase());
  for (const m of body.matchAll(
    /\bthe\s+((?:[a-z][a-z'-]*\s+){0,2}[a-z][a-z'-]*)'s\s+(hand|hands|lap|eyes|face|arm|arms|shoulder|gaze|fingers)\b/gi,
  )) {
    const possessor = (m[1] ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (!possessor) continue;
    const head = possessor.split(/\s+/).pop()!;
    if (known.some((n) => n === possessor || n.includes(head) || head.includes(n.split(/\s+/).pop()!))) {
      continue;
    }
    return true;
  }
  return false;
}

export function classifyTokenLine(
  line: TokenLine,
  beat: TokenBeat,
  enumRefs: LedgerRef[],
  knownNames: string[] = [],
  /** Lowercased handed facts and page so far (`handedCountText`); a count none of them holds fails the line. */
  handedCounts?: string,
  /** What each person already said (`alreadySaidLines`); their speech line saying it again fails. */
  alreadySaid?: AlreadySaid,
  /** The PC's name: a beat whose narration tells the PC by name is third person, so "you"/"your" there fails. */
  pcName?: string,
  /** The player's own words this turn (packet.playerAction); a narration line may quote them. */
  playerWords?: string,
  /** P-5a/c: the setting's vocabulary (`offSettingWords`); a carried or found thing named only by other settings fails. */
  world?: ReadonlySet<string>,
  /** Talk turns: the addressed NPC who must own the primary speech line. */
  addressedSpeaker?: string
): LineVerdict {
  if (line.asPlayer) return { ok: false, reason: 'pc-voice' };
  if (line.fn === 'speech' && line.text.includes('\\')) return { ok: false, reason: 'speech-shape' };
  // T10R — writer hook that is only `@` / `@tN` is never a book sentence.
  if (isBareTokenStub(line.text)) return { ok: false, reason: 'unbound-tok' };
  if (hasInvalidLedgerRef(line.text) || hasInvalidLedgerRef(line.written ?? '')) return { ok: false, reason: 'unbound-tok' };
  // T10O — mid-word truncate from a partial JSON draft ("…distance, q...") is not a finished line.
  // Structural: ends with ellipsis after a short alphabetic stub (1–3 letters), not a deliberate "…".
  if (/\b[a-z]{1,3}\.\.\.\s*$/i.test((line.text ?? '').trim())) {
    return { ok: false, reason: 'truncated' };
  }
  // T10R — invented possessive person ("the careful driver's hand") not on the ledger.
  if (novelPossessivePerson(line.text, enumRefs, knownNames)) return { ok: false, reason: 'capital' };
  if (line.fn !== 'speech' && lineVoicesPc(line.text, pcName, playerWords)) return { ok: false, reason: 'pc-voice' };
  if (aimsAtSelf(line.text)) return { ok: false, reason: 'selfHarmMethod' };
  if (mixesPcPerson(line, beat, pcName)) return { ok: false, reason: 'pc-person' };
  if (handedCounts != null && lineHasUnhandedCount(line.text, handedCounts)) return { ok: false, reason: 'count' };
  if (handedCounts != null && lineHasOutOfWorldThing(line.text, handedCounts, world)) return { ok: false, reason: 'out-of-world' };
  if (handedCounts != null && !line.spoken && lineHasUnhandedOwnThing(line.text, handedCounts, pcName)) {
    return { ok: false, reason: 'carried' };
  }
  if (handedCounts != null && lineOpensOnFactLabel(line.text, handedCounts)) return { ok: false, reason: 'label' };
  // Narration: full day-part gate. Speech keeps schedule talk ("shuts at dusk"); invented past
  // history in speech is dropped by clause-check (T10N), not by rejecting every wrong day-part word.
  if (handedCounts != null && line.fn !== 'speech' && lineHasWrongTimeOfDay(line.text, handedCounts)) {
    return { ok: false, reason: 'time' };
  }
  if (line.fn === 'speech' && /check failed/.test((handedCounts ?? '').toLowerCase()) && /\b(?:i'll take|i will take|fine,? i|agreed|deal|accept|put in a word|i'll vouch|i will vouch)\b/i.test(String(line.spoken || line.text || ''))) {
    return { ok: false, reason: 'check-fail' };
  }
  if (line.fn !== 'speech') {
    const narr = (line.text ?? '').replace(/["“][^"”]*["”]/g, ' ');
    if (/\b(?:walks|looks|stands|waits|turns|keeps|squints)\b/.test(narr)) return { ok: false, reason: 'tense' };
    const facts = (handedCounts ?? '').toLowerCase();
    if (/check failed/.test(facts) && /\b(?:caught|noticed|read|saw)\b/.test(narr) && /\b(?:squint|pocket|hand)\b/.test(narr)) {
      return { ok: false, reason: 'check-fail' };
    }
    if (/\b(?:is|are|stays|stay)\b/.test(narr)) return { ok: false, reason: 'tense' };
    if (/consumed:/.test(facts)) {
      const consumed = facts.match(/consumed:\s*([^\n.]+)/)?.[1]?.trim() ?? '';
      if (consumed && !narr.includes(consumed) && /\b(?:drank|ate|used|pulled)\b/.test(narr)) {
        return { ok: false, reason: 'consumed-item' };
      }
    }
    if (/unhurt|hp \d+\/\d+/.test(facts) && /\b(?:cuts?|wounds?)\b/.test(narr) && /\bstill\b/.test(narr)) {
      return { ok: false, reason: 'wound-lock' };
    }
    if ((/weather:\s*(?!rain\b|storm\b|unknown\b)\w+/.test(facts) || /\bplace:\s*indoor\b|\bindoors\b/.test(facts)) && /\brain(?:ing|ed)?\b|\bdrizzle\b|\bdownpour\b/i.test(narr)) return { ok: false, reason: 'weather-lock' };
    if (/\b([\w'’-]+(?:\s+[\w'’-]+){0,4})\s+\[\1\]/i.test(line.text ?? '') || aliasTagLeak(line.text ?? '')) return { ok: false, reason: 'echo-name' };
    if (placeUsedAsPerson(line.text ?? '', enumRefs.filter((r) => r.klass === 'place').map((r) => r.display))) {
      return { ok: false, reason: 'place-person' };
    }
    if (/\b([A-Z][a-z'’-]+)\s+said,\s*["“]\1\b/.test(line.text ?? '')) return { ok: false, reason: 'self-address' };
    if (/\b([A-Z][a-z'’-]+)(?:\s+[A-Z][a-z'’-]+)?\s+said,\s*["“][^"”]*(?:^|[,!]\s*|,)\1\b/.test(line.text ?? '')) return { ok: false, reason: 'self-address' };
    if (pcName && npcReplacedPlayerActor(line.text ?? '', pcName)) return { ok: false, reason: 'self-address' };
    if (itemUsedAsPerson(line.text ?? '', handedCounts ?? '')) return { ok: false, reason: 'item-person' };
    if (/\b(back streets|open road)\s+between\s+the\s+\1\b/i.test(line.text ?? '')) return { ok: false, reason: 'place-echo' };
    if (/\ba\s+[aeiou]/i.test(narr) && !/\ba\s+(?:one|unique|user|uniform|useful)\b/i.test(narr)) return { ok: false, reason: 'article' };
  }
  if (
    line.fn === 'action'
    && pcName
    && /\b(?:slap|slams?|hit|strike)\b/i.test(playerWords ?? '')
    && (/(?:'s|’s)\s+palm\b/.test(line.text ?? '') && !new RegExp(`\\b${pcName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:'s|’s)\\s+palm\\b`).test(line.text ?? ''))
  ) {
    return { ok: false, reason: 'pc-act' };
  }
  // Spoken words with no speaker would paint as narration.
  if (line.fn === 'speech' && !line.spoken && !namesDeclaredPerson(line.text, beat.refs)) {
    return { ok: false, reason: 'speech-no-speaker' };
  }
  const leadTok = (line.text ?? '').match(/^@t(\d+)\b/i)?.[1];
  if (leadTok && (line.fn === 'action' || line.fn === 'react' || line.fn === 'hook')) {
    const row = findEnum(enumRefs, `t${leadTok}`);
    if (row && (row.klass === 'place' || row.klass === 'kit' || row.klass === 'carried' || row.klass === 'prop' || row.klass === 'window')) {
      return { ok: false, reason: 'token-role' };
    }
    // Talk/read action: the player is the actor. The addressed person token is not the subject.
    if (
      line.fn === 'action'
      && row
      && (row.klass === 'person' || row.klass === 'companion')
      && addressedSpeaker
      && row.display.toLowerCase() === addressedSpeaker.toLowerCase()
      && !(pcName && new RegExp(`\\b${pcName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(line.text ?? ''))
    ) {
      return { ok: false, reason: 'self-address' };
    }
  }
  for (const m of (line.text ?? '').matchAll(/\b(?:foot|feet|hand|hands|eyes|fingers|arm|arms)\s+of\s+(?:the\s+)?@t(\d+)\b/gi)) {
    const row = findEnum(enumRefs, `t${m[1]}`);
    if (row && (row.klass === 'kit' || row.klass === 'carried' || row.klass === 'prop' || row.klass === 'place')) {
      return { ok: false, reason: 'token-role' };
    }
  }
  if (line.fn !== 'speech' && /\b(?:a|an)\s+(?:man|woman|figure|stranger)\s+in\s+(?:a|an)\s+[a-z]+\s+coat\b/i.test(line.text ?? '')) {
    const known = enumRefs.some((r) => /coat/i.test(r.display) && (r.klass === 'person' || r.klass === 'companion'));
    if (!known) return { ok: false, reason: 'invented-cast' };
  }
  const named = lineNameReason(line.text, enumRefs, knownNames);
  if (named) return { ok: false, reason: named };
  const used = toksInText(line.text);
  if (line.speaker_tok) used.push(line.speaker_tok.replace(/^@/, ''));
  for (const tok of used) {
    const declared = beat.refs.find((r) => r.tok.replace(/^@/, '').toLowerCase() === tok.toLowerCase());
    if (!declared) return { ok: false, reason: 'unbound-tok' };
    const row = findEnum(enumRefs, declared.tok, declared.id);
    if (!row) return { ok: false, reason: 'unknown-id' };
    // Canonical kind comes from the registered packet row. A synonym or mismatched `use` is a label slip.
    // "a @t11-old mace" pastes "crates" into a word; only a proper name may lead a hyphen word ("Lowmarket-bound").
    if (!/^[A-Z]/.test(row.display ?? '') && new RegExp(`@${tok.replace(/^@/, '')}-[a-z]`, 'i').test(line.text)) {
      return { ok: false, reason: 'glued-tok' };
    }
    // A named person takes no article; "the @t2 run of streets" uses the person as a place or thing.
    // The live foe's row is its kind ("the Grave-risen Carrion Crow Flock"), which does take one.
    if (
      row.klass === 'person' &&
      !row.id.startsWith('encounter:') &&
      /^[A-Z]/.test(row.display ?? '') &&
      new RegExp(`\\b(?:the|a|an)\\s+@${tok.replace(/^@/, '')}\\b`, 'i').test(line.text)
    ) {
      return { ok: false, reason: 'article-person' };
    }
    // Speaker-class used as a place/thing head: "toward the @t7 glow on the skyline" (possessive/clause lost).
    // Bare "@t7's glow" / "the @t7" at a clause end stay legal.
    if (tokenUseMatchesClass('speaker', row.klass) && !row.id.startsWith('encounter:')) {
      const after = line.text.match(
        new RegExp(`\\b(?:the|a|an)\\s+@${tok.replace(/^@/, '')}\\s+([a-z][a-z'-]+)\\s+([a-z][a-z'-]*)\\b`, 'i')
      );
      if (after && PREPOSITION_RE.test(after[2]!)) {
        return { ok: false, reason: 'person-as-thing' };
      }
    }
  }
  // A speaker is a person or companion here. A named person here may open with their own name; a role or
  // catalog display ("a traveler", a foe's title) said as the line is an echo.
  if (line.spoken && line.speaker_tok) {
    const tok = line.speaker_tok.replace(/^@/, '').toLowerCase();
    const declared = beat.refs.find((r) => r.tok.replace(/^@/, '').toLowerCase() === tok);
    const row = declared ? findEnum(enumRefs, declared.tok, declared.id) : findEnum(enumRefs, tok);
    if (!row || !canTakeSpeech(row)) return { ok: false, reason: 'speaker-class' };
    const bare = (s: string) => s.toLowerCase().replace(/^(?:the|a|an)\s+/, '').replace(/[^a-z0-9' -]+/g, '').trim();
    const first = splitProseSentences(line.text.replace(/@t(\d+)\b/gi, (_m, n: string) => findEnum(enumRefs, `t${n}`)?.display ?? ''))[0] ?? '';
    if (bare(first) && bare(first) === bare(row.display) && !row.id.startsWith('present:')) {
      return { ok: false, reason: 'speaker-echo' };
    }
    if (repeatsSaid(line.text, alreadySaid?.get((row.display ?? '').toLowerCase()) ?? [])) {
      return { ok: false, reason: 'said-again' };
    }
    if (repeatsSaid(line.text, alreadySaid?.get('*said*') ?? [])) {
      return { ok: false, reason: 'said-again' };
    }
  }
  // Order M step 4: a narration line that quotes words already on the ledger said list fails.
  // Current `described` is in alreadySaidLines for repair / later steps; live narration gate on it waits on bank headroom.
  if (!line.spoken && alreadySaid?.size) {
    const saidPool = alreadySaid.get('*said*') ?? [];
    if (quotedSpans(line.text).some((q) => repeatsSaid(q, saidPool))) {
      return { ok: false, reason: 'said-again' };
    }
  }
  return { ok: true };
}
export function bindCheckFails(beat: TokenBeat, enumRefs: LedgerRef[]): string[] {
  const notes: string[] = [];
  for (const ref of beat.refs) {
    const row = findEnum(enumRefs, ref.tok, ref.id);
    if (!row) {
      notes.push(`unknown:${ref.id || ref.tok}`);
    }
  }
  return notes;
}
/** Unknown refs that no painted line uses do not cut a structured beat. */
function paintedBindFails(beat: TokenBeat, enumRefs: LedgerRef[]): string[] {
  const painted = beat.lines.map((line) => `${line.text ?? ''} ${line.written ?? ''} ${line.speaker_tok ?? ''}`).join('\n');
  return bindCheckFails(beat, enumRefs).filter((note) => {
    const key = note.replace(/^unknown:/, '');
    const ref = beat.refs.find((row) => row.id === key || row.tok === key);
    if (!ref?.tok) return true;
    const tok = ref.tok.replace(/^@/, '');
    return new RegExp(`@?${tok}\\b`).test(painted);
  });
}
const DETERMINER_RE =
  /^(?:the|a|an|this|that|these|those|their|his|her|its|your|my|our|one|each|every|some|any|no)$/i;
const PREPOSITION_RE =
  /^(?:in|on|at|of|to|into|onto|from|with|without|by|for|over|under|through|across|past|toward|towards|behind|beside|near|against|around|between|along|inside|outside)$/i;
const isDeterminerWord = (w: string) => DETERMINER_RE.test(w.replace(/['’]s$/i, '')) || /['’]s$/i.test(w);
/**
 * True when the noun phrase before `offset` (same clause) has already begun.
 * After a preposition within three words, any word between it and the noun starts
 * the phrase ("in the same worn @t3", "in worn @t3") so a glued kit possessive
 * would land mid-phrase. Otherwise a determiner within three words.
 * T10S-fix — a subordinate-clause start resets the window so a prior "their" or
 * particle "over" does not suppress the article on a later prop
 * ("their faces while @tN", "looked @t8 over while @t10").
 */
function hasDeterminerBefore(text: string, offset: number): boolean {
  const before = text.slice(0, offset);
  const clause = before.split(/[.,;:!?—–()"“”]/).pop() ?? '';
  // Same role as punctuation above: a new clause span begins at these heads.
  const span =
    clause
      .split(/\b(?=(?:while|when|as|before|after|because|although|though|if|unless|until|since|whereas|where|wherever)\b)/i)
      .pop() ?? '';
  const near = span.trim().split(/\s+/).filter(Boolean).slice(-3);
  const cut = near.map((w) => PREPOSITION_RE.test(w)).lastIndexOf(true);
  if (cut >= 0) return cut < near.length - 1;
  return near.some(isDeterminerWord);
}
/** Display strings that can stand as a noun in paint. Article-only / empty / `[]` → '' (never mid-sentence holes). */
function nounPaintLabel(display: string | undefined): string {
  const t = (display ?? '').replace(/\s+/g, ' ').trim();
  if (!t || /^(?:the|a|an)$/i.test(t) || isEmptyBracketLabel(t)) return '';
  const bare = t.replace(/^(?:the|a|an)\s+/i, '').trim();
  return bare ? t : '';
}

function paintDisplay(
  row: { display: string; klass?: string },
  text: string,
  offset: number,
  possessive: string,
  writerArticle: boolean,
): string {
  const display = nounPaintLabel(row.display);
  if (!display) return '';
  // "the Stair Descent inside @t1" with display "Cathedral Undercroft — Stair Descent": the room is already written.
  const [place, room] = display.split(/\s+[—–]\s+/);
  if (place?.trim() && room?.trim()) {
    const roomRe = new RegExp(`\\b${escRe(room.trim())}\\b`, 'i');
    if (roomRe.test(text.slice(0, offset))) return place.trim();
  }
  // "onto the @t2" with display "a ruined bathhouse": the writer's determiner already starts the phrase.
  // Never return an empty paint (article-only rows used to blank "The @tN in Place" → "The in Place").
  // A place paints its one REF ENUM display; only the writer's own article right before the token replaces its article.
  const phraseBegun = row.klass === 'place' ? writerArticle : hasDeterminerBefore(text, offset);
  if (ARTICLE_RE.test(display) && phraseBegun) {
    return display.replace(ARTICLE_RE, '').trim();
  }
  const thing = row.klass === 'kit' || row.klass === 'carried' || row.klass === 'prop' || row.klass === 'window';
  if (!thing || /^[A-Z]/.test(display) || ARTICLE_RE.test(display) || /^(?:their|his|her|your|my|its)\s/i.test(display)) {
    return display;
  }
  if (hasDeterminerBefore(text, offset)) return display;
  return `${row.klass === 'kit' ? possessive : 'the'} ${display}`;
}
/** The PC possessive this beat already uses: "your" when the lines address the PC as you, else the PC pronoun. */
export function beatPcPossessive(lines: { text: string; spoken?: boolean }[], state?: GameState): string {
  const outsideQuotes = lines
    .filter((l) => !l.spoken)
    .map((l) => narratorWords(l.text))
    .join(' ');
  if (/\byour?\b/i.test(outsideQuotes)) return 'your';
  return pcPov(state?.character).his;
}
export function renderTokenBeat(beat: TokenBeat, enumRefs: LedgerRef[], opts?: { possessive?: string }): string {
  const byTok = new Map(enumRefs.map((r) => [r.tok.toLowerCase(), r as { display: string; klass?: string }]));
  const unbound = unboundDeclaredToks(beat, enumRefs);
  for (const tok of unbound) byTok.delete(tok);
  for (const ref of beat.refs) {
    const row = findEnum(enumRefs, ref.tok, ref.id);
    if (row) byTok.set(ref.tok.replace(/^@/, '').toLowerCase(), row);
  }
  const possessive = opts?.possessive ?? beatPcPossessive(beat.lines);
  const painted = new Set<string>();
  const lines = beat.lines.filter((line) => {
    const used = toksInText(line.text).map((t) => t.toLowerCase());
    if (line.speaker_tok) used.push(line.speaker_tok.replace(/^@/, '').toLowerCase());
    return !used.some((t) => unbound.has(t) || !nounPaintLabel(byTok.get(t)?.display));
  });
  const sentences = lines.map((line) => {
    if (hasInvalidLedgerRef(line.text) || hasInvalidLedgerRef(line.written ?? '')) return '';
    if (unauthorizedForeignScript(line.text) || unauthorizedForeignScript(line.written ?? '')) return '';
    if (isBareTokenStub(line.text)) return '';
    // Literal empty `[]` is an unbound item/name slot — drop the whole line (never strip to "haft of a.").
    if (hasEmptyBracketSlot(line.text) || hasEmptyBracketSlot(line.written ?? '')) return '';
    // Brief 06 / D-94d: speech is one typed beat rendered once. A line that already carries the writer's
    // marks or tag paints as written. A spoken line with a bound speaker and no written form (bare, or
    // written cleared) paints once as <Speaker> said, "<words>", with the speaker from the REF ENUM row.
    const speakerTok = line.speaker_tok?.replace(/^@/, '').toLowerCase() ?? '';
    const speakerPaint = speakerTok ? nounPaintLabel(byTok.get(speakerTok)?.display) : '';
    // Single-quoted speech is the writer's own marks. Apostrophes inside a word are not.
    const ownSingleMarks = /(?:^|[\s,:])['\u2018][^'\u2019]+['\u2019]/.test(line.text);
    const said = line.written
      ? line.written
      : line.spoken && speakerPaint && !ownSingleMarks
        ? `${speakerPaint} said, "${line.text}"`
        : line.text;
    const once = dropTypedNameAfterToken(said, (tok) => nounPaintLabel(byTok.get(tok)?.display) || undefined);
    // Bracketed token slots (`[@t1]`): fill from the bound id and drop the brackets — never `[]`.
    let bracketMiss = false;
    let next = once.replace(
      /\[(?:@t(\d+)\b|\|(\d+)\|)\]/gi,
      (_m, atN: string | undefined, pipeN: string | undefined) => {
        const row = byTok.get(`t${atN ?? pipeN ?? ''}`);
        const paint = nounPaintLabel(row?.display);
        if (!paint) {
          bracketMiss = true;
          return '';
        }
        painted.add(row!.display);
        return paint;
      },
    );
    if (bracketMiss || hasEmptyBracketSlot(next)) return '';
    next = next.replace(
      /(\b(?:the|a|an)\s+)?(?:@t(\d+)\b|\|(\d+)\|)(['’]s\b)?/gi,
      (
        _m,
        art: string | undefined,
        atN: string | undefined,
        pipeN: string | undefined,
        poss: string | undefined,
        offset: number,
        src: string,
      ) => {
        const n = atN ?? pipeN ?? '';
        const row = byTok.get(`t${n}`);
        // Missing / blank / article-only paint: never blank the slot (holes like "The in Place" / "the sat").
        // Line filter already drops unresolved toks; keep the raw token only as a last resort.
        // `|N|` with no row is an ordinal id the writer left in the page — drop the slot, keep the name.
        if (!nounPaintLabel(row?.display)) return pipeN ? '' : _m;
        const paint = paintDisplay(row!, src, offset + (art?.length ?? 0), possessive, !!art);
        if (!paint.trim()) return pipeN ? '' : _m;
        painted.add(row!.display);
        // A display that brings its own determiner ("one frightened priest") takes no second article.
        const lead = art && isDeterminerWord(paint.split(/\s+/)[0] ?? '') ? '' : (art ?? '');
        // A plural common noun takes the bare apostrophe ("the smugglers' silence").
        const plural = /(?:^|\s)[a-z][a-z'-]*[^s']s$/.test(paint);
        return `${lead}${paint}${poss ? (plural ? poss[0] : poss) : ''}`;
      }
    );
    for (const display of painted) next = collapseEchoedLabel(next, display);
    // T10R — stray bare `@` left after a dropped hook line.
    next = next.replace(/(?:^|\s)@+(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
    next = realizeEnglishItemNouns(capitalizeSentenceStarts(tidy(restoreNameCase(next, enumRefs))));
    // After paint, an empty `[]` means the slot was never filled — drop the line (do not strip in tidy).
    if (hasEmptyBracketSlot(next) || hasInvalidLedgerRef(next) || unauthorizedForeignScript(next)) return '';
    return next;
  }).filter((s) => s.length > 0);
  return realizeEnglishItemNouns(tidy(sentences.join(' ')));
}
export function restoreNameCase(text: string, enumRefs: { display: string }[]): string {
  const runs = new Set<string>();
  for (const r of enumRefs) for (const m of (r.display ?? '').matchAll(/\b[A-Z][\w'’-]*(?:\s+[A-Z][\w'’-]*)+/g)) runs.add(m[0]);
  let out = text;
  for (const run of runs) {
    out = out.replace(new RegExp(`(?<![\\w'’-])${escRe(run).replace(/\s+/g, '\\s+')}(?![\\w'’-])`, 'gi'), (m) =>
      m !== run && /[A-Z]/.test(m) ? run : m
    );
  }
  return out;
}
const ARTICLE_RE = /^(?:the|a|an)\s+/i;
export function collapseEchoedLabel(text: string, display: string): string {
  const core = display.replace(ARTICLE_RE, '').trim();
  if (!core) return text;
  const words = core.split(/\s+/);
  // The whole label typed right before it ("their chain shirt Chain Shirt", "The woodcutter, the woodcutter"):
  // one mention, keeping the writer's own determiner.
  let next = text.replace(
    new RegExp(`\\b((?:the|a|an|their|his|her|your|my|its)\\s+)?${escRe(core)},?\\s+(?:(?:the|a|an)\\s+)?(?=${escRe(core)}(?![\\w'’-]))`, 'gi'),
    (_m, det: string | undefined) => det ?? ''
  );
  // T10R — "left the shrine on a wayside shrine on the Valespire road": short place noun + "on" + full display.
  // The label's head noun ("the shrine") before the painted place collapses to one mention.
  {
    const shortNoun = (() => {
      // Last content word before an "on/at/of/in …" tail inside the place label.
      const head = core.split(/\s+(?:on|at|of|in|by|near|along)\s+/i)[0] ?? core;
      const toks = head.split(/\s+/).filter(Boolean);
      const noun = (toks[toks.length - 1] ?? '').replace(/[^a-z'-]/gi, '');
      return noun.length >= 3 ? noun.toLowerCase() : '';
    })();
    if (shortNoun) {
      next = next.replace(
        new RegExp(
          `\\b(?:the|a|an)\\s+${escRe(shortNoun)}\\s+on\\s+(?=(?:(?:the|a|an)\\s+)?${escRe(core)})`,
          'gi',
        ),
        '',
      );
    }
  }
  if (words.length < 2) return next;
  for (let k = Math.min(words.length - 1, 6); k >= 1; k--) {
    const head = words.slice(0, k).join(' ');
    // A one-word head is a title or given name only as typed with its capital ("Father Father Aldous").
    if (k === 1 && (words.length < 2 || !/^[A-Z]/.test(head))) continue;
    if (k >= 2 && words.length < 3) continue;
    const echo = new RegExp(
      `\\b(?:(?:the|a|an)\\s+)?${escRe(head)}\\s+(?=(?:(?:the|a|an)\\s+)?${escRe(core)})`,
      k === 1 ? 'g' : 'gi'
    );
    next = next.replace(echo, '');
  }
  return next;
}
/** A token paints once: the label the writer also typed right after the token ("@t5 Hobb Dunmore") is the same mention. */
export function dropTypedNameAfterToken(text: string, display: (tok: string) => string | undefined): string {
  let out = '';
  let at = 0;
  for (const m of (text ?? '').matchAll(tokPaintRe())) {
    const end = (m.index ?? 0) + m[0].length;
    if (end < at) continue;
    out += text.slice(at, end);
    at = end;
    const core = (display(`t${tokNum(m)}`.toLowerCase()) ?? '').replace(ARTICLE_RE, '').trim();
    if (!core) continue;
    // Also as an appositive: "@t5, Tilde" / "@t2, the woodcutter" is the same person named twice.
    const echo = text.slice(end).match(new RegExp(`^,?\\s+(?:(?:the|a|an)\\s+)?${escRe(core)}(?![\\w'’-])`, 'i'))
      ?? typedNameHead(text.slice(end), core);
    if (echo) at = end + echo[0].length;
  }
  return out + text.slice(at);
}
function typedNameHead(after: string, core: string): RegExpMatchArray | null {
  const words = core.split(/\s+/);
  if (words.length < 2) return null;
  const parts: string[] = [];
  if (/^[A-Z]/.test(words[0]!)) for (let k = words.length - 1; k >= 1; k--) parts.push(words.slice(0, k).join(' '));
  for (let j = 1; j < words.length; j++) if (/^[A-Z]/.test(words[j]!)) parts.push(words.slice(j).join(' '));
  for (const part of parts) {
    const m = after.match(new RegExp(`^,?\\s+(?:(?:the|a|an)\\s+)?${escRe(part).replace(/\s+/g, '\\s+')}(?![\\w'’-])`, 'i'));
    if (m && new RegExp(`${escRe(part.split(/\s+/)[0]!)}`).test(m[0])) return m;
  }
  return null;
}
function capitalizeSentenceStarts(text: string): string {
  return text.replace(/(^|(?:[.!?]\)?|\.["”’])\s+|[,:]\s+["“])([a-z])/g, (_m, lead: string, ch: string) => `${lead}${ch.toUpperCase()}`);
}
function addressedSpeakerOf(packet?: CompletedEventPacket): string {
  if (!packet?.talkContext?.includes('addressedNpcMustRespond: true')) return '';
  const named = (packet.talkContext.match(/^ADDRESSEE:\s*(.+)$/m)?.[1] ?? '').trim();
  return /^no named speaker/i.test(named) ? '' : named;
}
function primarySpeechMatchesAddressee(beat: TokenBeat, enumRefs: LedgerRef[], addressed: string): boolean {
  if (!addressed) return true;
  const speeches = beat.lines.filter((line) => line.fn === 'speech');
  // A repair may rewrite one narration line. Speaker binding applies only when a speech line is present.
  if (!speeches.length) return true;
  return speeches.some((speech) => {
    if (!speech.speaker_tok) return false;
    const tok = speech.speaker_tok.replace(/^@/, '');
    const declared = beat.refs.find((r) => r.tok.replace(/^@/, '').toLowerCase() === tok.toLowerCase());
    const row = declared ? findEnum(enumRefs, declared.tok, declared.id) : findEnum(enumRefs, tok);
    return !!row && tokenUseMatchesClass('speaker', row.klass) && row.display.trim().toLowerCase() === addressed.toLowerCase();
  });
}
function isFullyClean(beat: TokenBeat, enumRefs: LedgerRef[], knownNames: string[] = [], handedCounts?: string, said?: AlreadySaid, pcName?: string, playerWords?: string, world?: ReadonlySet<string>, addressedSpeaker?: string): boolean {
  if (bindCheckFails(beat, enumRefs).length) return false;
  if (!primarySpeechMatchesAddressee(beat, enumRefs, addressedSpeaker ?? '')) return false;
  return beat.lines.every((line) => classifyTokenLine(line, beat, enumRefs, knownNames, handedCounts, said, pcName, playerWords, world).ok);
}
/** Line-gate reasons about how a token was declared, not about what the line says. */
const BINDING_ONLY_REASONS = new Set(['unbound-tok', 'unknown-id', 'use-class']);
export function knownProperNames(state: GameState): string[] {
  const unheld = new Set(weaponsNotInHand(state));
  const names = [
    state.currentLocation,
    state.character?.name,
    ...(state.places ?? []).flatMap((p) => [p.name, ...(p.exits ?? [])]),
    ...presentNpcRecords(state).flatMap((m) => [m.npcName, ...(m.aliases ?? [])]),
    ...(state.inventory ?? []).map((item) => item.name).filter((n) => !unheld.has(n)),
    ...systemWindowFieldNames(state),
  ];
  return [...new Set(names.filter((n): n is string => !!n && n.trim().length > 1).map((n) => n.trim()))];
}
/** Multi-word names in the People here notes the writer is handed ("Sells: Health Tonic; Iron Nail"). */
function peopleHereNoteNames(state: GameState): string[] {
  const people = presentNpcRecords(state);
  if (!people.length) return [];
  const notes = formatNpcMemoriesForPrompt(people, 4, state.character?.name);
  return notes.match(/\b[A-Z][a-z'’]+(?:[ -][A-Z][a-z'’]+)+\b/g) ?? [];
}
/** Role nouns that are part of the name of a person here ("Clerk Brin Holt"): "the clerk" is that person. */
function presentRoleTitles(state: GameState): string[] {
  const names = [...presentNpcRecords(state).map((m) => m.npcName), ...(state.sceneFacts?.present ?? [])];
  return [...new Set(names.flatMap((n) => String(n ?? '').toLowerCase().split(/\s+/)).filter((w) => ROLE_NOUNS.includes(w)))];
}
/** The given name of each person here ("Oda" for Oda Dunmore): a short given name is the person, however short. */
function presentGivenNames(state: GameState): string[] {
  return presentNpcRecords(state).flatMap((m) => {
    const words = String(m.npcName ?? '').trim().split(/\s+/);
    const first = words[0] ?? '';
    return words.length > 1 && /^[A-Z][a-z'’]{2,}$/.test(first) && !ROLE_NOUNS.includes(first.toLowerCase()) ? [first] : [];
  });
}
export function handedProperNames(state: GameState, packet?: CompletedEventPacket): string[] {
  const unheld = new Set(weaponsNotInHand(state));
  const names = [
    ...knownProperNames(state),
    ...presentGivenNames(state),
    ...peopleHereNoteNames(state),
    ...(packet?.allowlist ?? compileNounAllowlist(state)),
    ...writerFacts(state).quests.map((q) => q.name),
    ...handedRoleNouns(packet),
    ...presentRoleTitles(state),
    ...(packet ? handedTextNames(handedWriterText(state, packet)) : []),
  ];
  return [...new Set(names.filter((n): n is string => !!n && n.trim().length > 1 && !unheld.has(n.trim())).map((n) => n.trim()))];
}
function handedTextNames(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/(?<=[a-z0-9,'’)]\s+)([A-Z][a-z'’-]+(?:\s+[A-Z][a-z'’-]+){0,2})(?:['’]s)?\b/g)) {
    out.push(m[1]!.replace(/['’]s$/, ''));
  }
  return out;
}
function undeclaredTokFits(row: LedgerRef, lines: TokenLine[], tok: string): boolean {
  const display = row.display ?? '';
  if (!display) return false;
  if (/^[A-Z]/.test(display)) return true;
  const t = tok.replace(/^@/, '');
  const uses = lines.flatMap((l) => [...l.text.matchAll(new RegExp(`(\\S+)?\\s*@${escRe(t)}(?!\\d)`, 'gi'))]);
  return uses.length > 0 && uses.every((m) => !!m[1] && isDeterminerWord(m[1]));
}
export function normalizeBeatRefs(
  beat: TokenBeat,
  enumRefs: LedgerRef[],
  opts?: { thingsOnly?: boolean }
): TokenBeat {
  const firstUse = (row: LedgerRef): TokenUse =>
    TOKEN_USES.find((u) => tokenUseMatchesClass(u, row.klass)) ?? 'actor';
  // A registered id always takes the packet's canonical use. `thingsOnly` only limits undeclared-tok fill.
  const retypeUndeclared = (row: LedgerRef) => !opts?.thingsOnly || row.klass === 'place' || row.klass === 'prop' || row.klass === 'kit' || row.klass === 'carried' || row.klass === 'window';
  const refs: TokenUseRef[] = beat.refs.map((ref) => {
    const row = findEnum(enumRefs, ref.tok, ref.id);
    if (!row) return ref;
    const bound = { ...ref, id: row.id };
    return tokenUseMatchesClass(ref.use, row.klass) ? bound : { ...bound, use: firstUse(row) };
  });
  const declared = new Set(refs.map((r) => r.tok.replace(/^@/, '').toLowerCase()));
  for (const line of beat.lines) {
    for (const tok of [...toksInText(line.text), ...(line.speaker_tok ? [line.speaker_tok] : [])]) {
      if (declared.has(tok.toLowerCase())) continue;
      const row = findEnum(enumRefs, tok);
      if (!row || !retypeUndeclared(row) || !undeclaredTokFits(row, beat.lines, tok)) continue;
      refs.push({ tok, id: row.id, use: firstUse(row) });
      declared.add(tok.toLowerCase());
    }
  }
  return { ...beat, refs };
}
/** After canonical uses, speech lines that lost a speaker because `use` was a synonym get the bound person back. */
function reseatSpeechSpeakers(beat: TokenBeat, enumRefs: LedgerRef[]): TokenBeat {
  const speakers = beat.refs.filter((ref) => {
    const row = findEnum(enumRefs, ref.tok, ref.id);
    return !!row && (row.klass === 'person' || row.klass === 'companion' || row.klass === 'meeting');
  });
  const sole = speakers.length === 1 ? speakers[0]!.tok.replace(/^@/, '') : '';
  const lines = beat.lines.map((line) => {
    if (line.fn !== 'speech') return line;
    // parseTokenBeat already read spoken/written lines. Re-reading them strips the writer's marks and tag.
    if (line.spoken || line.written) {
      if (line.speaker_tok || !sole) return line;
      return { ...line, speaker_tok: sole };
    }
    const named = toksInText(line.text).find((tok) => speakers.some((ref) => ref.tok.replace(/^@/, '').toLowerCase() === tok.toLowerCase()));
    const speaker = (line.speaker_tok || named || sole || '').replace(/^@/, '');
    if (!speaker) return line;
    return readSpeechLine({ ...line, speaker_tok: speaker }, beat.refs);
  });
  return { ...beat, lines };
}
/** The player's own words: what they typed, or a line the draft tags to them. The page never needs these. */
function isPlayersLine(line: TokenLine, beat: TokenBeat, packet: CompletedEventPacket | undefined, pc: string): boolean {
  const text = line.written ?? line.text;
  if (isPlayersQuote(text, packet?.playerAction ?? '')) return true;
  if (!pc) return false;
  if (line.fn !== 'speech') return pcVoiceIn(text, pc) === 'said';
  const tok = (line.speaker_tok ?? '').replace(/^@/, '').toLowerCase();
  const id = beat.refs.find((r) => r.tok.replace(/^@/, '').toLowerCase() === tok)?.id ?? '';
  if (/^(?:pc|player)\b/i.test(id) || refSlug(id.slice(id.indexOf(':') + 1)) === refSlug(pc)) return true;
  return new RegExp(`\\b${escRe(pc)}\\s+(?:${SAID_VERBS})\\b`).test(text.replace(QUOTED_RE, ' '));
}
/**
 * The one rule for spoken lines: a line whose speaker did not bind goes to the live person it can only belong to.
 * A line that names somebody else, or that could be the player's, is left alone and reported by `lostSpeechOf`.
 */
function seatLiveSpeakers(beat: TokenBeat, enumRefs: LedgerRef[], state: GameState, packet?: CompletedEventPacket): TokenBeat {
  const live = liveSpeakersOf(state, enumRefs);
  if (!live.length) return beat;
  const refs = [...beat.refs];
  const rowOf = beatRowOf(beat, enumRefs);
  // A road leader and the group they lead are one party; the leader speaks for it.
  const road = state.journey?.encounter;
  const leader = (road?.name ?? '').trim().toLowerCase();
  const party = live.some((r) => r.display.toLowerCase() === leader)
    ? live.filter((r) => r.display.toLowerCase() !== (road?.kind ?? '').toLowerCase())
    : live;
  const sole = party.length === 1 ? party[0] : undefined;
  const addressee = (packet?.settledTurn?.speech?.addressee || addressedSpeakerOf(packet)).trim().toLowerCase();
  const pc = (state.character?.name ?? '').trim();
  const stem = (word: string) => word.replace(/(?:es|s)$/, '');
  const idWords = (id: string) => refSlug(id.slice(id.indexOf(':') + 1)).split('-').filter(Boolean);
  const byId = (id: string): LedgerRef | undefined => {
    const want = idWords(id).map(stem);
    const hits = live.filter((r) => {
      const have = idWords(r.id).map(stem);
      return want.length > 0 && (want.every((w) => have.includes(w)) || have.every((w) => want.includes(w)));
    });
    return hits.length === 1 ? hits[0] : undefined;
  };
  const cast = new Set([...(state.npcMemories ?? []).map((m) => m.npcName), ...(state.companions ?? []).map((c) => c.name)]
    .map((name) => refSlug(name ?? '')).filter(Boolean));
  const lines = beat.lines.map((line, i) => {
    if (line.fn !== 'speech') return line;
    const tok = (line.speaker_tok ?? '').replace(/^@/, '').toLowerCase();
    const bound = tok ? rowOf(tok) : undefined;
    if (bound && canTakeSpeech(bound)) return line;
    if (isPlayersLine(line, beat, packet, pc)) return line;
    // A place or thing "saying" its own name is a label, not somebody's words.
    if (bound && refSlug(line.text) === refSlug(bound.display)) return line;
    const outside = (line.written ?? line.text).replace(QUOTED_RE, ' ');
    const prev = beat.lines[i - 1];
    // Right after "Jax said" the words may be his. An answer to what he asked, or words that name him, are not.
    if (!tok && prev && prev.fn !== 'speech' && PC_SPEAKS.test(prev.text)) {
      const answersHim = (/^\S+\s+asked\b/.test(prev.text) && !line.text.includes('?')) || (!!pc && new RegExp(`\\b${escRe(pc)}\\b`).test(line.text));
      if (!answersHim) return line;
    }
    const declared = refs.find((r) => r.tok.replace(/^@/, '').toLowerCase() === tok);
    const id = declared && !bound ? declared.id.trim() : '';
    let row = id ? byId(id) : undefined;
    if (!row && id) {
      // An id nobody here answers to is somebody else, unless a road party is the only one who could have spoken.
      if (!sole || (!road && !sole.id.startsWith('encounter:')) || cast.has(idWords(id).join('-'))) return line;
    }
    if (!row) {
      const near = `${prev && prev.fn !== 'speech' ? prev.text : ''} ${outside}`;
      const named = live.filter((r) => toksInText(near).some((t) => rowOf(t)?.id === r.id) || near.toLowerCase().includes(r.display.toLowerCase()));
      row = live.find((r) => addressee && r.display.toLowerCase() === addressee) ?? (named.length === 1 ? named[0] : sole);
    }
    if (!row) return line;
    const seat = row;
    const owner = refs.find((r) => r.tok.replace(/^@/, '').toLowerCase() === seat.tok.toLowerCase());
    if (owner && findEnum(enumRefs, owner.tok, owner.id)?.id !== seat.id) return line;
    if (!owner) refs.push({ tok: seat.tok, id: seat.id, use: 'speaker' });
    const reseat = (text: string) => (tok && !bound ? text.replace(new RegExp(`@${escRe(tok)}\\b`, 'gi'), `@${seat.tok}`) : text);
    const next: TokenLine = { ...line, text: reseat(line.text), ...(line.written ? { written: reseat(line.written) } : {}), speaker_tok: seat.tok };
    return next.spoken ? next : readSpeechLine(next, refs);
  });
  return { ...beat, refs, lines };
}
/** Quoted words that are a spoken sentence. A name or a sign in quotes ("the Bell") is not. */
const SPOKEN_QUOTE = /[.!?,\u2026\u2014-]$/;
/** Words somebody spoke in the draft, on any kind of line, that are not on the page. The player's own words are not a loss. */
function lostSpeechOf(beat: TokenBeat, enumRefs: LedgerRef[], known: string[], packet: CompletedEventPacket | undefined, prose: string, pc: string, reasonOf: (line: TokenLine) => string | undefined): LostSpeech[] {
  const rowOf = beatRowOf(beat, enumRefs);
  const flat = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const page = ` ${flat(prose)} `;
  return beat.lines.flatMap((line): LostSpeech[] => {
    const painted = (text: string) => text.replace(/@t(\d+)\b/gi, (_m, n: string) => rowOf(`t${n}`)?.display ?? '').replace(/\s+/g, ' ').trim();
    const words = painted(line.text);
    // A tag can sit between two halves of one line ("Well," she said. "Sit."), so each quote is looked for on its own.
    const quotes = [...(line.written ?? line.text).matchAll(QUOTED_RE)]
      .filter((m) => line.fn === 'speech' || SPOKEN_QUOTE.test((m[1] ?? '').trim()))
      .map((m) => flat(painted(m[1] ?? ''))).filter(Boolean);
    if ((line.fn !== 'speech' && !quotes.length) || isPlayersLine(line, beat, packet, pc)) return [];
    if (!flat(words) || (quotes.length ? quotes : [flat(words)]).every((quote) => page.includes(` ${quote} `))) return [];
    const row = line.speaker_tok ? rowOf(line.speaker_tok) : undefined;
    const reason = reasonOf(line) ?? 'unpainted';
    const name = reason === 'capital' ? unhandedNameIn(line.text, enumRefs, known) : null;
    return [{ words, reason, ...(name ? { name } : {}), ...(row && canTakeSpeech(row) ? { speaker: row.display } : {}) }];
  });
}
export function salvageTokenJsonProse(raw: string, enumRefs: LedgerRef[]): string {
  const src = raw ?? '';
  const displayByTok = new Map<string, string>();
  const unbound = new Set<string>();
  for (const m of src.matchAll(/"tok"\s*:\s*"@?(t\d+)"[^{}]*?"id"\s*:\s*"([^"]+)"/g)) {
    const row = findEnum(enumRefs, m[1], m[2]);
    if (row) displayByTok.set(m[1].toLowerCase(), row.display);
    else unbound.add(m[1].toLowerCase());
  }
  const texts: string[] = [];
  // Only fully closed "text" strings — an unclosed value is a mid-cut write (… "Brother Tam cl).
  for (const m of src.matchAll(/"text"\s*:\s*"((?:[^"\\]|\\.)*)"/g)) {
    let text = m[1];
    try {
      text = JSON.parse(`"${text}"`) as string;
    } catch {
      text = text.replace(/\\"/g, '"').replace(/\\n/g, ' ');
    }
    if (/^(?:\.{2,}\s*)?@t\d+\s*(?:\.{2,}|\.)?$/.test(text.trim()) || /<[^<>]{2,40}>/.test(text)) continue;
    const display = (tok: string) =>
      displayByTok.get(tok) ?? (unbound.has(tok) ? undefined : findEnum(enumRefs, tok)?.display);
    const line = paintTokensOrDrop(text, display);
    if (line) texts.push(/[.!?]["')\]]*$/.test(line) ? line : `${line}.`);
  }
  return capitalizeSentenceStarts(tidy(texts.join(' ')));
}
export function paintTokensOrDrop(text: string, display: (tok: string) => string | undefined): string {
  const sentences = splitProseSentences(dropTypedNameAfterToken(text ?? '', display));
  // Unresolved / blank `@tN` / bare `tN`: drop the sentence — never blank the slot (holes like "toward the,").
  // Unresolved `|N|` is dropped as a slot (the display name is already on the page).
  // Empty `[]` / bracketed tokens with no bound display: drop the sentence (never paint `[]`).
  const tokId = (m: RegExpMatchArray) => `t${tokNum(m)}`;
  const resolved = (tok: string) => {
    const painted = display(tok);
    if (typeof painted !== 'string' || !painted.trim() || isEmptyBracketLabel(painted)) return undefined;
    return painted;
  };
  const bracketTokRe = () => /\[(?:@t(\d+)\b|\|(\d+)\|)\]/gi;
  const kept = sentences.filter((s) => {
    if (hasInvalidLedgerRef(s)) return false;
    // Empty `[]` with no token inside: unbound item/name slot — drop the sentence.
    if (hasEmptyBracketSlot(s)) return false;
    const bracketToks = [...s.matchAll(bracketTokRe())];
    if (bracketToks.some((t) => !resolved(tokId(t)))) return false;
    return [...s.matchAll(tokPaintRe())].every((t) => resolved(tokId(t)));
  });
  const paintedLabels = new Set<string>();
  const joined = kept
    .map((s) => {
      // Bracketed token slots (`[@t1]` / `[t1]`): fill from the bound id, drop the brackets.
      let line = s.replace(bracketTokRe(), (_m, atN: string | undefined, pipeN: string | undefined) => {
        const label = resolved(`t${(atN ?? pipeN ?? '').toLowerCase()}`);
        if (label) paintedLabels.add(label);
        return label ?? '';
      });
      line = line.replace(tokPaintRe(), (m, atN: string | undefined, pipeN: string | undefined) => {
        const label = resolved(`t${(atN ?? pipeN ?? '').toLowerCase()}`);
        if (label) paintedLabels.add(label);
        if (label) return label;
        return pipeN ? '' : m;
      });
      return line;
    })
    .filter((s) => !hasEmptyBracketSlot(s))
    .join(' ');
  // Same owner as renderTokenBeat: "Piers Barrow, @t1" must not ship as "Piers Barrow, Piers Barrow".
  let next = joined;
  for (const label of paintedLabels) next = collapseEchoedLabel(next, label);
  return tidy(next);
}
function beatRowOf(beat: TokenBeat, enumRefs: LedgerRef[]): (tok: string) => LedgerRef | undefined {
  return (tok: string) => {
    const t = tok.replace(/^@/, '').toLowerCase();
    const ref = beat.refs.find((r) => r.tok.replace(/^@/, '').toLowerCase() === t);
    return ref ? findEnum(enumRefs, ref.tok, ref.id) : findEnum(enumRefs, t);
  };
}
/** A quoted span on an accepted line whose speaker_tok the writer typed, and that speaker's ledger row. */
export interface TypedQuote {
  speakerId: string;
  speaker: string;
  quote: string;
}
/** Every quote on an accepted line with a typed speaker_tok, whatever the line's fn, tokens painted. */
export function typedQuotesOf(beat: TokenBeat, enumRefs: LedgerRef[]): TypedQuote[] {
  const rowOf = beatRowOf(beat, enumRefs);
  const out: TypedQuote[] = [];
  for (const line of beat.lines) {
    if (!line.speaker_tok) continue;
    const row = rowOf(line.speaker_tok);
    if (!row?.display) continue;
    const painted = (line.written ?? line.text).replace(/@t(\d+)\b/gi, (_m, n: string) => rowOf(`t${n}`)?.display ?? '');
    for (const m of painted.matchAll(QUOTED_RE)) {
      const quote = tidy(m[1] ?? '');
      if (quote) out.push({ speakerId: row.id, speaker: row.display, quote });
    }
  }
  return out;
}
/** The accepted speech lines of a beat: the declared speaker's ledger row and the words, tokens painted. */
export function spokenLinesOf(beat: TokenBeat, enumRefs: LedgerRef[]): SpokenLine[] {
  const rowOf = beatRowOf(beat, enumRefs);
  const out: SpokenLine[] = [];
  for (const line of beat.lines) {
    if (!line.spoken || !line.speaker_tok) continue;
    const row = rowOf(line.speaker_tok);
    if (!row?.display) continue;
    const words = tidy(line.text.replace(/@t(\d+)\b/gi, (_m, n: string) => rowOf(`t${n}`)?.display ?? ''));
    if (words) out.push({ speakerId: row.id, speaker: row.display, words });
  }
  return out;
}
/** A line somebody here spoke that did not reach the page, and why. The page is not finished without it. */
export type LostSpeech = { words: string; reason: string; speaker?: string; /** The name nobody handed the writer. */ name?: string };
/** A writer line the line gate dropped: painted, why, and the kept sentence it followed ('' at the start). */
export type DroppedLine = { sentence: string; reason: string; after: string };
export function storySentences(prose: string): number {
  const collapsed = (prose ?? '').replace(/["“]([^"”]*)["”]/g, (_m, inner: string) => (
    /[.!?]["')\]]*\s*$/.test(inner.trim()) ? 'quoted words here.' : 'quoted words here'
  ));
  return (collapsed.match(/[^.!?]+[.!?]+["')\]]*/g) ?? []).filter((s) => s.trim().split(/\s+/).length >= 3).length;
}
/**
 * Structural: a page the book can show. Rejects mid-cut scraps (lowercase start / name-only)
 * so callers land on Try again instead of painting a dangling fragment.
 */
export function isCompleteStoryPage(prose: string): boolean {
  const text = (prose ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return false;
  // Subject / lead clause missing — page starts mid-sentence.
  if (/^[a-z]/.test(text)) return false;
  // Empty `[]` item/name slots are not a finished page (paint or drop first).
  if (hasEmptyBracketSlot(text)) return false;
  if (storySentences(text) >= 1) return true;
  // Unterminated but long enough beat with a closer somewhere; name-only scraps fail.
  const words = text.match(/[A-Za-z0-9][\w'’-]*/g) ?? [];
  return words.length >= 8 && /[.!?…]/.test(text);
}
export function acceptTokenOrLedgerStory(
  raw: string,
  state: GameState,
  packet?: CompletedEventPacket,
  opts?: {
    alt?: string;
    /** 28l — fix ref uses in code and keep any clean lines (thinness is judged by the caller). */
    lenient?: boolean;
    /** 28l — return empty prose instead of the ledger stitch / last-resort body. */
    noLedgerFallback?: boolean;
  }
): {
  prose: string;
  path: TokenAcceptPath;
  notes: string[];
  refs?: TokenUseRef[];
  /** Token JSON paths only: the accepted speech lines (empty when nobody spoke). */
  speech?: SpokenLine[];
  /** Token JSON paths only: each quote on an accepted line with a typed speaker_tok. */
  quotes?: TypedQuote[];
  /** json-partial only: each line the gate dropped, painted, with its reason and the kept line it followed. */
  dropped?: DroppedLine[];
  /** Somebody here spoke in the draft and the page does not carry it. */
  lostSpeech?: LostSpeech[];
  usedLastResort: boolean;
} {
  const enumRefs = refEnumOf(state, packet);
  const known = handedProperNames(state, packet);
  const counts = handedCountText(state, packet);
  const said = alreadySaidLines(state, packet);
  const pcName = state.character?.name;
  const world = offSettingWords(state);
  if (looksLikeProtocolResidue(raw) && !decodeCompleteWireBeat(raw)) {
    return { prose: '', path: 'last-resort', notes: ['incomplete-wire'], usedLastResort: true };
  }
  const candidates = [
    ...extractTokenCandidates(raw),
    ...(opts?.alt ? extractTokenCandidates(opts.alt) : []),
  ].filter((s, i, arr) => arr.findIndex((x) => x === s) === i);
  const lostFrom = (draft: TokenBeat, page: string): { lostSpeech?: LostSpeech[] } => {
    const lostSpeech = lostSpeechOf(draft, enumRefs, known, packet, page, pcName ?? '', (line) =>
      classifyTokenLine(line, draft, enumRefs, known, counts, said, pcName, packet?.playerAction, world, addressedSpeakerOf(packet)).reason);
    return lostSpeech.length ? { lostSpeech } : {};
  };
  let bestPartial: { lines: TokenLine[]; beat: TokenBeat; full: TokenBeat } | null = null;
  for (const cand of candidates) {
    const parsed = parseTokenBeat(cand, packet?.playerAction);
    if (!parsed) continue;
    const beat = tellsSpeechFromOutside(seatLiveSpeakers(reseatSpeechSpeakers(normalizeBeatRefs(parsed, enumRefs, { thingsOnly: !opts?.lenient }), enumRefs), enumRefs, state, packet), enumRefs, state, packet?.playerAction);
    const addressed = addressedSpeakerOf(packet);
    if (addressed && !primarySpeechMatchesAddressee(beat, enumRefs, addressed)) {
      // A speaker mismatch rejects the draft. Dropping every speech line would make the page easier to accept by losing the reply.
      continue;
    }
    // A parsed beat renders whole when narration misses are scene wording or carried kit.
    // Speech that invents a count, speaker failures, and painted binding failures stay hard.
    const softNarrationMiss = new Set(['count', 'time', 'tense', 'article', 'carried']);
    const usable = (line: TokenLine) => {
      const verdict = classifyTokenLine(line, beat, enumRefs, known, counts, said, pcName, packet?.playerAction, world, addressed);
      return verdict.ok || (line.fn !== 'speech' && softNarrationMiss.has(verdict.reason ?? ''));
    };
    const hardMiss = paintedBindFails(beat, enumRefs).length > 0 || !beat.lines.every(usable);
    const whole = hardMiss ? '' : realizeEnglishItemNouns(renderTokenBeat(beat, enumRefs, { possessive: beatPcPossessive(beat.lines, state) }));
    if (whole && isCompleteStoryPage(whole) && !isDroughtStubProse(whole) && !/@t\d+\b/.test(whole) && !/\|\d+\|/.test(whole) && !hasInvalidLedgerRef(whole) && !unauthorizedForeignScript(whole, known)) {
      return {
        prose: whole,
        path: 'json',
        notes: ['token-json'],
        refs: beat.refs,
        speech: spokenLinesOf(beat, enumRefs),
        quotes: typedQuotesOf(beat, enumRefs),
        ...lostFrom(beat, whole),
        usedLastResort: false,
      };
    }
    beat.lines = beat.lines.map((l) => (l.written && !classifyTokenLine({ ...l, text: l.written }, beat, enumRefs, known, counts, said, pcName, packet?.playerAction, world, addressed).ok ? { ...l, written: undefined } : l));
    if (isFullyClean(beat, enumRefs, known, counts, said, pcName, packet?.playerAction, world, addressedSpeakerOf(packet))) {
      const prose = realizeEnglishItemNouns(renderTokenBeat(beat, enumRefs, { possessive: beatPcPossessive(beat.lines, state) }));
      if (prose && isCompleteStoryPage(prose) && !isDroughtStubProse(prose) && !/@t\d+\b/.test(prose) && !/\|\d+\|/.test(prose) && !hasInvalidLedgerRef(prose) && !unauthorizedForeignScript(prose, known)) {
        return {
          prose,
          path: 'json',
          notes: ['token-json'],
          refs: beat.refs,
          speech: spokenLinesOf(beat, enumRefs),
          quotes: typedQuotesOf(beat, enumRefs),
          ...lostFrom(beat, prose),
          usedLastResort: false,
        };
      }
    }
    // One bad line never takes a usable neighbour with it: the same misses are soft here as on the whole page.
    const clean = beat.lines.filter(usable);
    const fns = new Set(clean.map((l) => l.fn));
    const partialOk = opts?.lenient
      ? clean.length >= 1
      : clean.length >= 3 && fns.has('place') && fns.has('action');
    if (partialOk) {
      if (!bestPartial || clean.length > bestPartial.lines.length) {
        bestPartial = { lines: clean, beat: { ...beat, lines: clean }, full: beat };
      }
    }
  }
  if (bestPartial) {
    const prose = renderTokenBeat(bestPartial.beat, enumRefs, {
      possessive: beatPcPossessive(bestPartial.beat.lines, state),
    });
    // Lenient: a partial that kept only a line or two (e.g. just a place name) loses to the whole
    // reply read as prose, which the ledger-noun obey pass still polices. The reply parsed, so a line the
    // gate failed on what it says stays out and a speech line keeps its speaker; only a binding slip is read.
    if (opts?.lenient && prose && storySentences(prose) < 2) {
      const full = bestPartial.full;
      const readable = full.lines.filter((line) => {
        const v = classifyTokenLine(line, full, enumRefs, known, counts, said, pcName, packet?.playerAction, world, addressedSpeakerOf(packet));
        return v.ok || BINDING_ONLY_REASONS.has(v.reason ?? '');
      });
      const wholeBody = renderTokenBeat({ ...full, lines: readable }, enumRefs, {
        possessive: beatPcPossessive(readable, state),
      });
      const whole = acceptObeyedStoryBody(wholeBody, state, packet);
      if (
        !whole.usedLastResort
        && whole.prose
        && isCompleteStoryPage(whole.prose)
        && !isDroughtStubProse(whole.prose)
        && storySentences(whole.prose) > storySentences(prose)
      ) {
        return { prose: whole.prose, path: '13c', notes: [...whole.notes, 'token-salvage'], ...lostFrom(bestPartial.full, whole.prose), usedLastResort: false };
      }
    }
    if (prose && isCompleteStoryPage(prose) && !isDroughtStubProse(prose) && !/@t\d+\b/.test(prose) && !/\|\d+\|/.test(prose)) {
      const { full, lines: kept } = bestPartial;
      const paint = (line?: TokenLine) => (line ? renderTokenBeat({ ...full, lines: [line] }, enumRefs) : '');
      const dropped = full.lines.flatMap((line, i): DroppedLine[] => {
        const sentence = kept.includes(line) ? '' : paint(line);
        if (!sentence) return [];
        const reason = classifyTokenLine(line, full, enumRefs, known, counts, said, pcName, packet?.playerAction, world, addressedSpeakerOf(packet)).reason ?? 'bad';
        return [{ sentence, reason, after: paint(full.lines.slice(0, i).reverse().find((l) => kept.includes(l))) }];
      });
      return {
        prose,
        path: 'json-partial',
        notes: ['token-partial'],
        refs: bestPartial.beat.refs,
        speech: spokenLinesOf(bestPartial.beat, enumRefs),
        quotes: typedQuotesOf(bestPartial.beat, enumRefs),
        ...(dropped.length ? { dropped } : {}),
        ...lostFrom(bestPartial.full, prose),
        usedLastResort: false,
      };
    }
  }
  const freeform = looksLikeProtocolResidue(raw) || looksLikeTokenJson(raw)
    ? ''
    : (candidates.find((c) => !parseTokenBeat(c) && !looksLikeTokenJson(c)) ?? raw);
  // 29z8 — plain prose that still uses @tN / |N| slots: paint them from the REF ENUM, never leave a hole.
  const obeyed = acceptObeyedStoryBody(
    /(?:@t\d+\b|\|\d+\|)/i.test(freeform)
      ? paintTokensOrDrop(freeform, (tok) => findEnum(enumRefs, tok)?.display)
      : freeform,
    state,
    packet
  );
  if (
    opts?.noLedgerFallback
    && (obeyed.usedLastResort || !obeyed.prose || !isCompleteStoryPage(obeyed.prose) || isDroughtStubProse(obeyed.prose))
  ) {
    return { prose: '', path: 'last-resort', notes: ['no-usable-prose'], usedLastResort: false };
  }
  if (obeyed.prose && isCompleteStoryPage(obeyed.prose) && !isDroughtStubProse(obeyed.prose)) {
    const weather = state.sceneFacts?.weather;
    const indoor = !!state.sceneFacts?.indoor;
    const raining = weather === 'rain' || weather === 'storm';
    const narrated = obeyed.prose.replace(/["“][^"”]*["”]/g, ' ');
    if (weather && weather !== 'unknown' && (!raining || indoor) && /\brain(?:ing|ed)?\b|\bdrizzle\b|\bdownpour\b/i.test(narrated)) {
      return { prose: '', path: 'last-resort', notes: ['weather-lock'], usedLastResort: false };
    }
    return {
      prose: obeyed.prose,
      path: obeyed.usedLastResort ? 'last-resort' : '13c',
      notes: [...obeyed.notes, '13c-fallback'],
      usedLastResort: obeyed.usedLastResort,
    };
  }
  // Brief 06 — empty miss; callers show honest Try again (no canned last-resort).
  return {
    prose: '',
    path: 'last-resort',
    notes: ['last-resort-empty'],
    usedLastResort: true,
  };
}