/**
 * Id fact gate. Compares what the writer bound (refs) with what the engine committed
 * (refEnum / sheet-derived ids). On a miss: one repair or drop that span. When ids cannot
 * decide, the line is kept — no English word set, no delete-on-doubt.
 */
import { renderCheckRequest, type GmCheckPayload } from './gmSideRequests';
import type { FactSheet } from './factSheet';
import type { FactObjectNote, FactObjectTag } from './roomProps';
import { readObjectTag, tagsFromPlacedSpan } from './roomProps';
import {
  tokenUseMatchesClass,
  type LedgerRef,
  type LedgerRefClass,
  type TokenUseRef,
} from './completedEventPacket';

export type { FactObjectNote } from './roomProps';

export type FactVerdict = 'colour' | 'allowed' | 'new/wrong' | 'UNSURE';

export type FactRoute = 'colour' | 'allowed' | 'new/wrong' | 'candidate';

export interface FactSpan {
  id: string;
  text: string;
  verdict: FactVerdict;
  /** How code routed the span before any checker. */
  route: FactRoute;
  reason: string;
  /** True when this span is an NPC quote the checker must judge as speech. */
  speech?: boolean;
  /** True when this span is a notice, sign, or page. It is not a fact. */
  writing?: boolean;
  /** Left for callers that still read the field; id gate never uses it to cut. */
  objectOnly?: boolean;
}

export interface FactGateResult {
  prose: string;
  withheld: boolean;
  spans: FactSpan[];
  removed: number;
  unsure: number;
  /** Object tags from kept narration spans. Empty when the check did not run. */
  objectNotes: FactObjectNote[];
}

export interface UnsureVerdict {
  id: string;
  verdict: 'colour' | 'allowed' | 'new/wrong';
}

/**
 * Optional unsure AI check. In the browser `process.env` is not Vite's public env:
 * this flag is almost always off client-side unless a bundler injects it. Prefer a
 * VITE_ flag if the product ever needs the check in play.
 */
export function isUnsureFactCheckEnabled(): boolean {
  return process.env.SGM_UNSURE_FACT_CHECK === 'on';
}

/**
 * Old whole-candidate hosted check. Off unless SGM_FACT_CHECK=on.
 * Browser: falls back to `import.meta.env.VITE_SGM_FACT_CHECK` because plain
 * `process.env.SGM_FACT_CHECK` is not available in a Vite client build.
 */
export function factCheckDefault(flag: string | undefined, inTest: boolean): boolean {
  if (inTest && flag !== 'on') return false;
  return flag === 'on';
}

export function isFactCheckEnabled(): boolean {
  const flag = process.env.SGM_FACT_CHECK ?? (import.meta.env?.VITE_SGM_FACT_CHECK as string | undefined);
  const inTest = process.env.VITEST === 'true' || import.meta.env?.MODE === 'test';
  return factCheckDefault(flag, inTest);
}

export interface CandidateCheck {
  n: number;
  verdict: 'keep' | 'remove' | 'repair-once';
  text?: string;
  objects?: FactObjectTag[];
}

export type FactChecker = (input: {
  sheet: FactSheet;
  lines: Array<{ n: number; text: string; speech?: boolean; writing?: boolean }>;
}) => Promise<CandidateCheck[]>;

function norm(s: string): string {
  return (s ?? '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function slugRefId(raw: string): string {
  return (raw ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

function isLetter(ch: string | undefined): boolean {
  return !!ch && /[A-Za-z]/.test(ch);
}

function isSingleQuote(ch: string): boolean {
  return ch === "'" || ch === '\u2018' || ch === '\u2019';
}

function isApostrophe(text: string, i: number): boolean {
  return isSingleQuote(text[i] ?? '') && isLetter(text[i - 1]) && isLetter(text[i + 1]);
}

function speakerBefore(text: string, i: number): boolean {
  const before = text.slice(Math.max(0, i - 48), i);
  return /[A-Za-z][A-Za-z'’.-]*(?:\s+[A-Za-z][A-Za-z'’.-]*)?\s*$/.test(before);
}

function lineBreakAt(text: string, i: number): number {
  if (text[i] === '\n') return i;
  if (text[i] === '\r' && text[i + 1] === '\n') return i;
  return -1;
}

function previousLineEnded(text: string, newlineAt: number): boolean {
  let j = newlineAt - 1;
  while (j >= 0 && /[ \t]/.test(text[j]!)) j -= 1;
  if (j < 0) return true;
  return /[.!?…]["”')\]]*$/.test(text.slice(Math.max(0, j - 2), j + 1));
}

function nextLineContinuesSpeech(text: string, i: number): boolean {
  let j = i;
  if (text[j] === '\r') j += 1;
  if (text[j] === '\n') j += 1;
  while (j < text.length && /[ \t]/.test(text[j]!)) j += 1;
  const rest = text.slice(j);
  if (!rest) return false;
  if (/^[a-z]/.test(rest)) return true;
  if (/^(?:he|she|they|it|i|we|you)\b/i.test(rest)) return true;
  return false;
}

function isNarrationCue(rest: string, names: string[]): boolean {
  if (/^(?:he|she|they|it|you|i|we)\b/i.test(rest)) return true;
  return names.some((name) => new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(rest));
}

function speechRanges(prose: string, names: string[] = []): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  let i = 0;
  while (i < prose.length) {
    const ch = prose[i]!;
    if (ch === '"' || ch === '\u201c') {
      const open = ch;
      const close = open === '"' ? '"' : '\u201d';
      let j = i + 1;
      while (j < prose.length && prose[j] !== close) j += 1;
      ranges.push([i, j < prose.length ? j + 1 : prose.length]);
      i = j < prose.length ? j + 1 : prose.length;
      continue;
    }
    if (isSingleQuote(ch) && !isApostrophe(prose, i) && speakerBefore(prose, i)) {
      let j = i + 1;
      while (j < prose.length) {
        if (isSingleQuote(prose[j]!) && !isApostrophe(prose, j)) break;
        j += 1;
      }
      ranges.push([i, j < prose.length ? j + 1 : prose.length]);
      i = j < prose.length ? j + 1 : prose.length;
      continue;
    }
    if ((ch === '\u2014' || (ch === '-' && prose[i + 1] === '-')) && speakerBefore(prose, i)) {
      const start = i;
      i += ch === '-' ? 2 : 1;
      while (i < prose.length) {
        const br = lineBreakAt(prose, i);
        if (br >= 0) {
          if (previousLineEnded(prose, br) && !nextLineContinuesSpeech(prose, br)) break;
          if (isNarrationCue(prose.slice(br + (prose[br] === '\r' ? 2 : 1)).trimStart(), names)) break;
        }
        if (/[.!?…]/.test(prose[i]!) && !nextLineContinuesSpeech(prose, i + 1)) {
          i += 1;
          break;
        }
        i += 1;
      }
      ranges.push([start, i]);
      continue;
    }
    i += 1;
  }
  return ranges;
}

function inSpeech(ranges: Array<[number, number]>, i: number): boolean {
  return ranges.some(([start, end]) => i >= start && i < end);
}

type Piece = { text: string; start: number; end: number };

export function segmentFactSpans(prose: string): string[] {
  return segmentPieces(prose).map((p) => p.text);
}

function trimPiece(prose: string, start: number, end: number): Piece | null {
  while (start < end && /\s/.test(prose[start]!)) start += 1;
  while (end > start && /\s/.test(prose[end - 1]!)) end -= 1;
  if (end <= start) return null;
  return { text: prose.slice(start, end), start, end };
}

function sentencePieces(prose: string, ranges: Array<[number, number]>): Piece[] {
  const out: Piece[] = [];
  let start = 0;
  for (let i = 0; i < prose.length; i++) {
    const quoteEnd = ranges.some(([, end]) => end === i + 1);
    if (inSpeech(ranges, i) && !quoteEnd) continue;
    if (!quoteEnd && !/[.!?…]/.test(prose[i]!)) continue;
    let j = i + 1;
    while (j < prose.length && /["”')\]]/.test(prose[j]!)) j += 1;
    const newlineAfter = j < prose.length && /[\r\n]/.test(prose[j]!);
    const next = prose[j];
    const stillInside = inSpeech(ranges, j);
    const boundary = j >= prose.length || newlineAfter || (/\s/.test(prose[j] ?? '') && !!next && !/[a-z]/.test(next));
    const ends = !stillInside && boundary;
    if (!ends) continue;
    const piece = trimPiece(prose, start, j);
    if (piece) out.push(piece);
    start = j;
    i = j - 1;
  }
  const tail = trimPiece(prose, start, prose.length);
  if (tail) out.push(tail);
  return out.length ? out : (trimPiece(prose, 0, prose.length) ? [trimPiece(prose, 0, prose.length)!] : []);
}

function hasOwnVerb(fragment: string): boolean {
  return /\b[a-z]+(?:ed|ing|s)\b/i.test(fragment) || /\b(?:is|are|was|were|be|been|am)\b/i.test(fragment);
}

function splitAndOutsideSpeech(prose: string, sentence: Piece, ranges: Array<[number, number]>): Piece[] {
  const parts: Piece[] = [];
  let start = sentence.start;
  for (let i = sentence.start; i < sentence.end - 4; i++) {
    if (inSpeech(ranges, i)) continue;
    if (!/\sand\s/i.test(prose.slice(i, i + 5))) continue;
    if (prose.slice(i, i + 5).toLowerCase() !== ' and ') continue;
    const left = trimPiece(prose, start, i);
    const rightStart = i + 5;
    const right = trimPiece(prose, rightStart, sentence.end);
    if (!left || !right || !hasOwnVerb(left.text) || !hasOwnVerb(right.text)) continue;
    parts.push(left);
    start = rightStart;
  }
  const last = trimPiece(prose, start, sentence.end);
  if (last) parts.push(last);
  return parts.length ? parts : [sentence];
}

function segmentPieces(prose: string, names: string[] = []): Piece[] {
  const ranges = speechRanges(prose, names);
  const out: Piece[] = [];
  for (const sentence of sentencePieces(prose, ranges)) {
    out.push(...splitAndOutsideSpeech(prose, sentence, ranges));
  }
  return out;
}

const SPEECH_VERB = /\b(said|says|asked|whispered|told|replied|answered|answers)\b/i;

function isWrittenText(text: string): boolean {
  return /\b(?:notice|sign|letter|page|note|placard|inscription|poster)\b[^.!?\n]{0,60}\b(?:read|reads|said|says)\b/i.test(text);
}

/** speech: the span is talk. writing: a sign or notice. narration: a short quote inside a sentence. none: no quote. */
function speechRole(text: string): 'speech' | 'writing' | 'narration' | 'none' {
  if (isWrittenText(text) && speechRanges(text).length > 0) return 'writing';
  const ranges = speechRanges(text);
  const dash = /[A-Z][A-Za-z'’.-]*(?:\s+[A-Z][A-Za-z'’.-]*)?\s+(?:\u2014|--)/.test(text);
  if (!ranges.length && !dash) return 'none';
  if (dash || SPEECH_VERB.test(text)) return 'speech';
  const quoted = ranges.reduce((n, [start, end]) => n + (end - start), 0);
  if (quoted * 2 >= text.trim().length) return 'speech';
  return 'narration';
}

function withInlineSpeech(text: string): string {
  const ranges = speechRanges(text);
  if (!ranges.length) return text;
  let out = '';
  let cursor = 0;
  for (const [start, end] of ranges) {
    if (start < cursor) continue;
    out += text.slice(cursor, start) + `[speech]${text.slice(start, end)}[/speech]`;
    cursor = end;
  }
  return out + text.slice(cursor);
}

function capStart(text: string): string {
  return text.replace(/^(\s*)([a-z])/, (_, space: string, ch: string) => space + ch.toUpperCase());
}

interface CommittedIds {
  byId: Map<string, LedgerRef>;
  gearIds: Set<string>;
  grantedIds: Set<string>;
  deadIds: Set<string>;
}

function addDerived(
  byId: Map<string, LedgerRef>,
  id: string,
  display: string,
  klass: LedgerRefClass,
): void {
  const key = id.toLowerCase();
  if (byId.has(key) || !display.trim()) return;
  byId.set(key, { tok: '', id, display: display.trim(), klass });
}

/** Engine-committed ids: prefer refEnum; else derive stable ids from the sheet. */
function committedIds(sheet: FactSheet, refEnum?: LedgerRef[]): CommittedIds {
  const byId = new Map<string, LedgerRef>();
  if (refEnum?.length) {
    for (const row of refEnum) {
      if (!row?.id) continue;
      byId.set(row.id.toLowerCase(), row);
    }
  } else {
    addDerived(byId, 'here', sheet.place?.name ?? '', 'place');
    for (const exit of sheet.place?.exits ?? []) {
      addDerived(byId, `place:${slugRefId(exit)}`, exit, 'place');
    }
    for (const person of sheet.present ?? []) {
      addDerived(byId, `present:${slugRefId(person.name)}`, person.name, 'person');
      for (const item of person.carried ?? []) {
        addDerived(byId, `kit:${slugRefId(item)}`, item, 'carried');
      }
      if (person.signature) {
        addDerived(byId, `kit:${slugRefId(person.signature)}`, person.signature, 'carried');
      }
      for (const ware of person.stock ?? []) {
        const name = typeof ware === 'string' ? ware : ware?.name;
        if (name) addDerived(byId, `kit:${slugRefId(name)}`, name, 'prop');
      }
    }
    for (const worn of sheet.gear?.worn ?? []) {
      addDerived(byId, `kit:${slugRefId(worn)}`, worn, 'kit');
    }
    for (const carried of sheet.gear?.carrying ?? []) {
      addDerived(byId, `kit:${slugRefId(carried)}`, carried, 'carried');
    }
    const hand = sheet.gear?.inHand?.trim();
    if (hand && !/^nothing$/i.test(hand)) {
      addDerived(byId, `kit:${slugRefId(hand)}`, hand, 'kit');
    }
    for (const granted of sheet.granted ?? []) {
      addDerived(byId, `kit:${slugRefId(granted)}`, granted, 'carried');
    }
    for (const feature of sheet.place?.features ?? []) {
      addDerived(byId, `prop:${slugRefId(feature)}`, feature, 'prop');
    }
  }

  const gearIds = new Set<string>();
  const grantedIds = new Set<string>();
  const deadIds = new Set<string>();

  for (const [id, row] of byId) {
    if (row.klass === 'kit' || row.klass === 'carried') gearIds.add(id);
    if (row.klass === 'corpse') deadIds.add(id);
  }
  for (const granted of sheet.granted ?? []) {
    const id = `kit:${slugRefId(granted)}`;
    grantedIds.add(id.toLowerCase());
    gearIds.add(id.toLowerCase());
  }
  for (const worn of sheet.gear?.worn ?? []) gearIds.add(`kit:${slugRefId(worn)}`.toLowerCase());
  for (const carried of sheet.gear?.carrying ?? []) gearIds.add(`kit:${slugRefId(carried)}`.toLowerCase());

  return { byId, gearIds, grantedIds, deadIds };
}

export interface BoundIdFault {
  ref: TokenUseRef;
  reason: string;
  display: string;
}

/** Paint label for locating a bound id in prose (slug after `kind:`). */
function displayForId(id: string, fallback = ''): string {
  const raw = (id ?? '').trim();
  if (!raw) return fallback;
  const body = raw.includes(':') ? raw.slice(raw.indexOf(':') + 1) : raw;
  return body.replace(/-/g, ' ').trim() || fallback || raw;
}

/** Sheet gear / grant ids (not enum klass) — held kit is not a Search invent. */
function sheetHeldKitIds(sheet: FactSheet): Set<string> {
  const ids = new Set<string>();
  for (const worn of sheet.gear?.worn ?? []) ids.add(`kit:${slugRefId(worn)}`.toLowerCase());
  for (const carried of sheet.gear?.carrying ?? []) ids.add(`kit:${slugRefId(carried)}`.toLowerCase());
  const hand = sheet.gear?.inHand?.trim();
  if (hand && !/^nothing$/i.test(hand)) ids.add(`kit:${slugRefId(hand)}`.toLowerCase());
  for (const granted of sheet.granted ?? []) ids.add(`kit:${slugRefId(granted)}`.toLowerCase());
  return ids;
}

/** Brief 51 — Search committed found-ids; find bindings must be in that set. */
function searchFoundFault(
  ref: TokenUseRef,
  sheet: FactSheet,
): BoundIdFault | null {
  const sf = sheet.searchFound;
  if (!sf) return null;
  const id = (ref.id ?? '').toLowerCase();
  if (!id) return null;
  const found = new Set((sf.ids ?? []).map((x) => x.toLowerCase()));
  const presentKeys = new Set(
    (sheet.present ?? []).map((p) => `present:${slugRefId(p.name)}`),
  );
  // Kit find (prop_used): Search commit or already-held sheet gear — not enum-only invent.
  if (ref.use === 'prop_used' && (id.startsWith('kit:') || id.startsWith('prop:'))) {
    if (found.has(id) || sheetHeldKitIds(sheet).has(id)) return null;
    return {
      ref,
      reason: `search did not find: ${ref.id}`,
      display: displayForId(ref.id, ref.tok),
    };
  }
  // Person acting on a Search beat: must already be present, or be a committed find id.
  if (
    (ref.use === 'actor' || ref.use === 'speaker' || ref.use === 'addressed')
    && (id.startsWith('present:') || id.startsWith('cast:') || id.startsWith('extra:') || id.startsWith('encounter:'))
  ) {
    if (found.has(id) || presentKeys.has(id)) return null;
    // Surname / display match against present names (same person, different id shape).
    const display = displayForId(ref.id, ref.tok);
    const onSheet = (sheet.present ?? []).some((p) => {
      const a = norm(p.name);
      const b = norm(display);
      return !!a && !!b && (a === b || a.endsWith(` ${b}`) || b.endsWith(` ${a}`));
    });
    if (onSheet) return null;
    return {
      ref,
      reason: `search did not find: ${ref.id}`,
      display: display || ref.id,
    };
  }
  return null;
}

/** Compare writer-bound refs to committed ids. Empty refs → no faults (ids cannot decide). */
export function boundIdFaults(
  refs: TokenUseRef[] | undefined,
  sheet: FactSheet,
  refEnum?: LedgerRef[],
): BoundIdFault[] {
  if (!refs?.length) return [];
  const committed = committedIds(sheet, refEnum);
  const faults: BoundIdFault[] = [];
  for (const ref of refs) {
    const id = (ref.id ?? '').toLowerCase();
    if (!id) {
      faults.push({ ref, reason: 'bound ref missing id', display: ref.tok });
      continue;
    }
    const searchFault = searchFoundFault(ref, sheet);
    if (searchFault) {
      faults.push(searchFault);
      continue;
    }
    const row = committed.byId.get(id);
    if (!row) {
      faults.push({
        ref,
        reason: `id not committed: ${ref.id}`,
        display: displayForId(ref.id, ref.tok),
      });
      continue;
    }
    if (!tokenUseMatchesClass(ref.use, row.klass)) {
      faults.push({
        ref,
        reason: `use ${ref.use} does not match committed ${row.klass} (${ref.id})`,
        display: row.display || ref.id,
      });
      continue;
    }
    if (
      (ref.use === 'worn' || ref.use === 'prop_used')
      && (row.klass === 'kit' || row.klass === 'carried')
      && !committed.gearIds.has(id)
      && !committed.grantedIds.has(id)
    ) {
      faults.push({
        ref,
        reason: `inventory id not on gear or grant: ${ref.id}`,
        display: row.display || ref.id,
      });
      continue;
    }
    if (committed.deadIds.has(id) && (ref.use === 'speaker' || ref.use === 'actor' || ref.use === 'addressed')) {
      faults.push({
        ref,
        reason: `dead id acts: ${ref.id}`,
        display: row.display || ref.id,
      });
    }
  }
  return faults;
}

function spanHitsDisplay(span: string, display: string): boolean {
  const needle = norm(display);
  if (!needle || needle.length < 2) return false;
  return norm(span).includes(needle);
}

function classifyByIds(
  text: string,
  faults: BoundIdFault[],
): Pick<FactSpan, 'verdict' | 'reason' | 'route'> {
  const hit = faults.find((f) => spanHitsDisplay(text, f.display) || spanHitsDisplay(text, f.ref.tok));
  if (hit) {
    return { verdict: 'new/wrong', reason: hit.reason, route: 'new/wrong' };
  }
  return { verdict: 'colour', reason: faults.length ? 'no bound fault in this line' : 'ids clear or undecided', route: 'colour' };
}

export function formatFactCheckRequest(input: {
  sheet: FactSheet;
  lines: Array<{ n: number; text: string; speech?: boolean; writing?: boolean }>;
}): string {
  return renderCheckRequest(input);
}

export function parseFactCheckReply(text: string): CandidateCheck[] {
  const trimmed = (text ?? '').trim();
  const start = trimmed.indexOf('[');
  const end = trimmed.lastIndexOf(']');
  if (start >= 0 && end > start) {
    try {
      const parsed = JSON.parse(trimmed.slice(start, end + 1)) as unknown;
      if (Array.isArray(parsed)) {
        const rows: CandidateCheck[] = [];
        for (const row of parsed) {
          if (!row || typeof row !== 'object') continue;
          const rec = row as { n?: unknown; verdict?: unknown; text?: unknown; objects?: unknown };
          const n = Number(rec.n);
          const verdict = String(rec.verdict ?? '').toLowerCase();
          if (!Number.isInteger(n)) continue;
          if (verdict !== 'keep' && verdict !== 'remove' && verdict !== 'repair-once') continue;
          const objects = Array.isArray(rec.objects)
            ? rec.objects.map(readObjectTag).filter((tag): tag is FactObjectTag => !!tag)
            : undefined;
          rows.push({
            n,
            verdict,
            text: typeof rec.text === 'string' ? rec.text : undefined,
            objects,
          });
        }
        return rows;
      }
    } catch {
      /* A broken JSON blob fails closed per span below. */
    }
  }
  const rows: CandidateCheck[] = [];
  for (const line of trimmed.split('\n')) {
    const match = line.match(/^\s*(\d+)\s*[:.)-]?\s*(keep|remove|repair-once)\b(?:\s*:\s*(.+))?/i);
    if (!match) continue;
    const verdict = match[2]!.toLowerCase() as CandidateCheck['verdict'];
    rows.push({ n: Number(match[1]), verdict, text: match[3]?.trim() });
  }
  return rows;
}

export function makeHostedFactChecker(call: (payload: GmCheckPayload) => Promise<string>): FactChecker {
  return async (input) => parseFactCheckReply(await call({ kind: 'fact-check', sheet: input.sheet, lines: input.lines }));
}

/** One hosted check of the spans code already marked UNSURE. An empty list makes no call. */
export function makeUnsureFactChecker(
  sheet: FactSheet,
  call: (payload: GmCheckPayload) => Promise<string>,
): (spans: FactSpan[]) => Promise<UnsureVerdict[]> {
  const hosted = makeHostedFactChecker(call);
  return async (spans) => {
    if (!spans.length) return [];
    const reply = await hosted({
      sheet,
      lines: spans.map((span, i) => ({
        n: i + 1,
        text: span.text,
        speech: span.speech,
        writing: span.writing,
      })),
    });
    return spans.map((span, i) => {
      const row = reply.find((r) => r.n === i + 1);
      if (row?.verdict === 'keep') return { id: span.id, verdict: 'allowed' as const };
      return { id: span.id, verdict: 'new/wrong' as const };
    });
  };
}

export function estimateFactCheckTokens(sheet: FactSheet, lines: string[]): { input: number; output: number } {
  const body = formatFactCheckRequest({
    sheet,
    lines: lines.map((text, i) => ({ n: i + 1, text })),
  });
  return { input: Math.ceil(body.length / 4), output: Math.max(40, lines.length * 48) };
}

function finish(source: string, spans: FactSpan[], pieces: Piece[], recentProse: string[], names: string[] = []): FactGateResult {
  const recent = new Set(recentProse.flatMap((p) => segmentFactSpans(p).map((s) => norm(s))).filter(Boolean));
  let kept = spans.map((s, i) => ({ s, i })).filter(({ s }) => s.verdict === 'colour' || s.verdict === 'allowed');
  if (kept.length > 1) kept = kept.filter(({ s }) => !recent.has(norm(s.text)));
  const speech = speechRanges(source, names);
  if (speech.length) {
    const ids = new Set(kept.map(({ i }) => i));
    const doomed = new Set<number>();
    for (const [start, end] of speech) {
      const involved = pieces.map((piece, index) => ({ piece, index })).filter(({ piece }) => piece.start < end && start < piece.end);
      if (involved.some(({ index }) => !ids.has(index))) involved.forEach(({ index }) => doomed.add(index));
    }
    kept = kept.filter(({ i }) => !doomed.has(i));
  }
  // After a cut, drop lowercase / "and …" continuations — never promote them into a new sentence.
  // That is the "mortar. cold grit" / ". and sorted" join fault.
  const afterCut: typeof kept = [];
  for (const row of kept) {
    const piece = pieces[row.i]!;
    const prev = afterCut[afterCut.length - 1];
    const adjacent = !prev || row.i === prev.i + 1;
    const lead = piece.text.trim();
    if (!adjacent && /^(?:and\b|[a-z])/.test(lead)) continue;
    afterCut.push(row);
  }
  kept = afterCut;

  let prose = '';
  let prev: Piece | null = null;
  let prevIndex = -1;
  for (const { i } of kept) {
    const piece = pieces[i]!;
    const span = spans[i]!;
    if (span.reason === 'repaired') {
      if (prose && !/\s$/.test(prose)) prose += ' ';
      prose += span.text;
      prev = piece;
      prevIndex = i;
      continue;
    }
    const adjacent = !prev || i === prevIndex + 1;
    // The next kept original piece continues this sentence through the source gap. Anything else (a cut, a
    // repaired host, the end) closes this piece at its own boundary: the clause joint ("," ";" ":") before the
    // cut belongs to the cut, and the sentence's own stop closes the clause.
    const next = kept[kept.findIndex((k) => k.i === i) + 1];
    const continues = !!next && next.i === i + 1 && spans[next.i]!.reason !== 'repaired';
    let end = piece.end;
    if (!continues) while (end > piece.start && /[\s,;:]/.test(source[end - 1]!)) end -= 1;
    let slice = source.slice(piece.start, end);
    if (!continues && !/[.!?…]["”'’)\]]*$/.test(slice)) {
      let stop = '';
      for (let p = piece.end; p < source.length; p++) {
        if (/[.!?…]/.test(source[p]!)) {
          stop = source[p]!;
          break;
        }
        if (source[p] === '\n') break;
      }
      slice += stop || (end < piece.end || next ? '.' : '');
    }

    if (!prev) {
      // First kept piece that starts mid-clause was already filtered; still refuse a lowercase lead.
      if (/^(?:and\b|[a-z])/.test(slice.trim())) continue;
      prose += slice;
    } else if (adjacent) {
      prose += source.slice(prev.end, piece.start) + slice;
    } else {
      if (prose && !/\s$/.test(prose)) prose += ' ';
      prose += capStart(slice);
    }
    prev = piece;
    prevIndex = i;
  }
  prose = prose.trim();
  return {
    prose,
    withheld: !prose,
    spans,
    removed: spans.filter((s) => s.verdict === 'new/wrong').length,
    unsure: spans.filter((s) => s.verdict === 'UNSURE').length,
    objectNotes: [],
  };
}

function oneVerdict(reply: CandidateCheck[], n: number): CandidateCheck | null {
  const rows = reply.filter((row) => row.n === n && (row.verdict === 'keep' || row.verdict === 'remove' || row.verdict === 'repair-once'));
  if (!rows.length) return null;
  const kinds = new Set(rows.map((row) => row.verdict));
  if (kinds.size !== 1) return null;
  return rows[rows.length - 1] ?? null;
}

export async function applyFactGate(args: {
  prose: string;
  sheet: FactSheet;
  /** What the writer bound this turn. */
  refs?: TokenUseRef[];
  /** What the engine committed for this turn. */
  refEnum?: LedgerRef[];
  pcName?: string;
  allowNames?: string[];
  recentProse?: string[];
  unsureCheckEnabled?: boolean;
  unsureCheck?: (spans: FactSpan[]) => Promise<UnsureVerdict[]>;
  /** One repair pass for new/wrong spans; each span's reason is the only flag. */
  repair?: (spans: FactSpan[]) => Promise<string>;
  /** Batched AI only where ids cannot decide (candidate spans). Tests pass a fake. */
  factCheck?: FactChecker;
  /** Defaults to isFactCheckEnabled(). Off: candidates keep the code verdict (not cut). */
  factCheckEnabled?: boolean;
}): Promise<FactGateResult> {
  void args.allowNames;
  const faults = boundIdFaults(args.refs, args.sheet, args.refEnum);
  const people = [args.pcName ?? '', ...(args.sheet.present ?? []).map((p) => p.name)].filter((n) => n.trim().length >= 2);
  const pieces = segmentPieces(args.prose, people);

  const judge = (text: string, id: string): FactSpan => {
    const role = speechRole(text);
    if (role === 'writing') {
      return {
        id,
        text,
        verdict: 'colour',
        reason: role,
        writing: true,
        route: 'colour',
      };
    }
    if (role === 'speech') {
      // Speech: only cut when a bound id fault lands in the quote; else keep.
      const judged = classifyByIds(text, faults);
      return {
        id,
        text,
        verdict: judged.verdict === 'new/wrong' ? 'new/wrong' : 'colour',
        reason: judged.verdict === 'new/wrong' ? judged.reason : role,
        speech: true,
        route: judged.route,
      };
    }
    const judged = classifyByIds(text, faults);
    return {
      id,
      text,
      verdict: judged.verdict,
      reason: judged.reason,
      speech: false,
      route: judged.route,
    };
  };

  const spans: FactSpan[] = pieces.map((piece, i) => judge(piece.text, `s${i + 1}`));

  const objectNotes: FactObjectNote[] = [];
  const factOn = (args.factCheckEnabled ?? isFactCheckEnabled()) && !!args.factCheck;
  // Ids already decided every span. The batched checker runs only on explicit candidates
  // (none from the id path today); kept for the "where ids cannot decide" hook.
  if (factOn && args.factCheck) {
    const candidates = spans.filter((s) => s.route === 'candidate');
    if (candidates.length) {
      let reply: CandidateCheck[] = [];
      try {
        const got = await args.factCheck({
          sheet: args.sheet,
          lines: candidates.map((s, i) => ({
            n: i + 1,
            text: s.writing || s.speech ? s.text : withInlineSpeech(s.text),
            speech: s.speech,
            writing: s.writing,
          })),
        });
        reply = Array.isArray(got) ? got : [];
      } catch {
        reply = [];
      }
      candidates.forEach((span, i) => {
        const got = oneVerdict(reply, i + 1);
        const row = reply.find((r) => r.n === i + 1);
        if (!got) {
          // Ids could not decide and the checker missed: keep (no delete-on-doubt).
          span.verdict = 'colour';
          span.reason = 'ids undecided; checker missed — kept';
          return;
        }
        if (got.verdict === 'keep') {
          span.verdict = 'colour';
          span.reason = 'checker kept';
          return;
        }
        if (got.verdict === 'repair-once' && got.text?.trim()) {
          const again = judge(got.text.trim(), span.id);
          if (again.verdict === 'new/wrong') {
            span.verdict = 'new/wrong';
            span.reason = 'checker repair still wrong';
            return;
          }
          span.text = got.text.trim();
          span.verdict = again.verdict === 'allowed' ? 'allowed' : 'colour';
          span.reason = 'repaired';
          return;
        }
        span.verdict = 'new/wrong';
        span.reason = 'checker removed';
        void row;
      });
    }
  }

  if (args.repair) {
    const bad = spans.filter((s) => s.verdict === 'new/wrong');
    if (bad.length) {
      // One request listing each flagged line and its id reason only.
      const reply = ((await args.repair(bad)) ?? '').trim();
      const repaired = segmentFactSpans(reply).map((text, i) => judge(text, `r${i + 1}`));
      // The reply is one rewrite: it lands whole, or not at all when any piece is still wrong.
      if (repaired.length && repaired.every((s) => s.verdict === 'colour' || s.verdict === 'allowed')) {
        const first = spans.findIndex((s) => s.verdict === 'new/wrong');
        const host = spans[first];
        if (host) {
          host.text = reply;
          host.verdict = 'allowed';
          host.reason = 'repaired';
        }
        spans.forEach((s) => {
          if (s.verdict === 'new/wrong' && s.id !== host?.id && bad.some((b) => b.id === s.id)) {
            // Dropped after a successful repair of the batch.
            s.verdict = 'new/wrong';
            s.reason = s.reason.startsWith('repaired') ? s.reason : `${s.reason} (replaced by repair)`;
          }
        });
        // Mark siblings covered by the host repair as removed from the page.
        // The reply is a whole sentence, so it stands for the host's whole source sentence: the
        // original clauses of that sentence ("… and running their hands …") never stay beside it.
        const hostPiece = host ? pieces[first]! : null;
        const hostSentence = hostPiece
          ? sentencePieces(args.prose, speechRanges(args.prose, people)).find(
              (s) => s.start <= hostPiece.start && hostPiece.end <= s.end,
            )
          : undefined;
        spans.forEach((s, i) => {
          if (s === host) return;
          const inHostSentence = !!hostSentence && pieces[i]!.start >= hostSentence.start && pieces[i]!.end <= hostSentence.end;
          if (inHostSentence || bad.some((b) => b.id === s.id)) {
            s.verdict = 'new/wrong';
            s.reason = 'replaced by repair';
          }
        });
      }
    }
  }

  // UNSURE only when a caller marks it; id path does not. Flag off used to delete — now keep.
  const flag = args.unsureCheckEnabled ?? isUnsureFactCheckEnabled();
  const unsure = spans.filter((s) => s.verdict === 'UNSURE');
  if (flag && args.unsureCheck && unsure.length) {
    let verdicts: UnsureVerdict[] = [];
    try {
      verdicts = await args.unsureCheck(unsure);
    } catch {
      verdicts = [];
    }
    for (const span of unsure) {
      const got = verdicts.find((v) => v.id === span.id);
      if (got?.verdict === 'colour' || got?.verdict === 'allowed') {
        span.verdict = got.verdict;
        span.reason = 'checker cleared';
      } else if (!got) {
        span.verdict = 'colour';
        span.reason = 'ids undecided; unsure kept';
      }
    }
  } else {
    for (const span of unsure) {
      span.verdict = 'colour';
      span.reason = 'ids undecided; kept';
    }
  }

  // Checker object tags file room props. Ids still own keep/cut; this pass never changes a verdict.
  if (factOn && args.factCheck) {
    const keptSpans = spans.filter((s) => (s.verdict === 'colour' || s.verdict === 'allowed') && !s.writing);
    if (keptSpans.length) {
      let reply: CandidateCheck[] = [];
      try {
        const got = await args.factCheck({
          sheet: args.sheet,
          lines: keptSpans.map((s, i) => ({
            n: i + 1,
            text: s.writing || s.speech ? s.text : withInlineSpeech(s.text),
            speech: s.speech,
            writing: s.writing,
          })),
        });
        reply = Array.isArray(got) ? got : [];
      } catch {
        reply = [];
      }
      keptSpans.forEach((span, i) => {
        const row = reply.find((r) => r.n === i + 1);
        const objects = (row?.objects ?? []).map(readObjectTag).filter((tag): tag is FactObjectTag => !!tag);
        if (!objects.length) return;
        objectNotes.push({
          text: span.text,
          speech: !!span.speech,
          writing: false,
          kept: true,
          objects,
        });
      });
    }
  }

  for (const span of spans) {
    const kept = span.verdict === 'colour' || span.verdict === 'allowed';
    if (!kept || span.speech || span.writing) continue;
    const existing = objectNotes.find((note) => note.text === span.text);
    if (existing?.objects.length) continue;
    const objects = tagsFromPlacedSpan(span.text);
    if (!objects.length) continue;
    if (existing) existing.objects = objects;
    else objectNotes.push({ text: span.text, speech: false, writing: false, kept: true, objects });
    span.objectOnly = true;
  }
  for (const span of spans) {
    const kept = span.verdict === 'colour' || span.verdict === 'allowed';
    if (!kept || span.speech || span.writing) continue;
    const note = objectNotes.find((row) => row.text === span.text);
    if (note?.objects.length) span.objectOnly = true;
  }
  const result = finish(args.prose, spans, pieces, args.recentProse ?? [], people);
  result.objectNotes = objectNotes;
  return result;
}
