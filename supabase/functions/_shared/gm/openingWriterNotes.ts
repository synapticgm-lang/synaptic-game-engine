/**
 * Slim opening-page-1 notes for the writer packet and system prompt.
 * Imports types only so the edge graph stays capped (no hook decks).
 */
import type { GameState, PlayerOption } from './types.ts';
import {
  isLitrpgSystemStatusAffordance,
  isPlaceSearchAffordance,
  openingSceneAffordanceRows,
} from './questRoutes.ts';
import { isCampaignHubToken } from './outdoorHubs.ts';

export { isLitrpgSystemStatusAffordance, isPlaceSearchAffordance };
import { isExplorableDungeon } from './placeAuthority.ts';
import { genderNoun, isNameTitleWord, NAME_HONORIFIC } from './personNames.ts';
import { pcPov } from './narrativePov.ts';
import { modeProfile } from './rules/modeProfile.ts';
import { openingRiteOpeningChips, openingRiteWriterOffer } from './openingRiteFacts.ts';
import { proseBreaksWriterContract, writerPlainInstructions } from './writerContract.ts';
/** Strict OpenRouter json_schema — owned by writerContract (brief 28). */
export { OPENING_PAGE_JSON_SCHEMA } from './writerContract.ts';
export const STORYTELLER_RETRY_MESSAGE = "The storyteller didn't answer — Try again";
/** Brief 55 — broken packet before any writer call; same Try again surface as STORYTELLER_RETRY_MESSAGE. */
export const PACKET_INVARIANT_RETRY_MESSAGE = 'Sorry, something backfired — try again';
export const STORYTELLER_RETRY_CHIP = 'Try again';
/** Sole pad on a writer-miss page (brief 05 / #82). */
export const failedOpeningPads = [STORYTELLER_RETRY_CHIP];

/**
 * Miss page owns its ActionBar (brief 05 / #82 / #74 setupOwns pattern).
 * Kept here (not imported from finalOptions) so the edge twin of this module
 * does not pull the full finalOptions graph. finalOptions has its own copy of the check.
 */
export function isStorytellerRetryPage(state: GameState): boolean {
  if (state.pendingWriterRetry?.act) return true;
  for (const chip of state.offeredPad?.chips ?? []) {
    if (chip.kind === 'story-retry' || chip.kind === 'opening-retry') return true;
  }
  const oe = state.openingEstablishment;
  if (oe?.sceneWriteError && oe.sceneWritten === false) return true;
  return false;
}

/**
 * Brief 12 — one talk-action id token for opening cast.
 * Same given-name rule as openingInstance.givenNameOf (honorific stripped); lives here so
 * openingRequest / page-1 rails stay off the openingInstance import graph.
 */
export function openingPersonTalkActionId(name: string): string {
  const raw = (name ?? '').replace(NAME_HONORIFIC, '').trim();
  const parts = raw.split(/\s+/).filter(Boolean);
  const given = (parts[0] || raw || name).toLowerCase();
  return `person:name:${given}:talk`;
}

/** Brief 70 — opening Look / Wait are union verbs; scene:look / scene:wait are not EngineVerb ids. */
export const OPENING_LOOK_ACTION_ID = 'INTENT_LOOK_AROUND';
export const OPENING_WAIT_ACTION_ID = 'INTENT_WAIT';

/** A legal opening row. A cast Talk row carries its person's name; the live list words that label. */
export type OpeningLegalRow = PlayerOption & { talkName?: string };

/**
 * Brief 111 (D22) — the one legal opening list: typed offer chips, cast Talk, Search HERE,
 * LitRPG System status, Look and Wait. Search and System status are the rows
 * collectSceneAffordances emits, chosen by the shared predicates above.
 * liveOpening.legalOpeningOptions and the page-1 writer id list both read this.
 */
export function legalOpeningOptionRows(state: GameState): OpeningLegalRow[] {
  const inst = state.openingEstablishment?.instance;
  const out: OpeningLegalRow[] = [];
  const seen = new Set<string>();
  const push = (actionId: string, label: string, entityId?: string, talkName?: string) => {
    const id = (actionId ?? '').trim();
    const lab = (label ?? '').replace(/\s+/g, ' ').trim();
    if (!id || (!lab && !talkName) || seen.has(id)) return;
    seen.add(id);
    const row: OpeningLegalRow = entityId ? { actionId: id, label: lab, entityId } : { actionId: id, label: lab };
    if (talkName) row.talkName = talkName;
    out.push(row);
  };
  for (const c of inst?.offerChips ?? []) {
    push(`opening:${c.kind}`, c.label);
  }
  // D-139: the open rite's own Sign / Refuse chips lead the opening list while undecided in the starting area.
  for (const c of openingRiteOpeningChips(state)) push(c.actionId, c.label);
  for (const member of inst?.cast ?? []) {
    if (!member.name) continue;
    push(openingPersonTalkActionId(member.name), '', undefined, member.name);
  }
  // Search HERE and LitRPG System status are the rows collectSceneAffordances emits (briefs 70 and 71).
  const { search, system } = openingSceneAffordanceRows(state);
  if (search) push(search.actionId, search.label, search.entityId);
  if (system) push(system.actionId, system.label, system.entityId);
  if (inst?.placeName) push(OPENING_LOOK_ACTION_ID, `Look around ${inst.placeName}`);
  push(OPENING_WAIT_ACTION_ID, 'Wait and listen');
  return out;
}

/** Legal opening action ids for the page-1 writer: the ids of legalOpeningOptionRows. */
export function legalOpeningActionIds(state: GameState): string[] {
  return legalOpeningOptionRows(state).map((o) => o.actionId);
}

/**
 * Scene option count for opening rails — same number as finalOptions.sceneOptionCount,
 * both from modeProfile (brief 41). This module cannot import finalOptions (edge twin graph).
 */
export function openingChoiceCountOf(engineMode: GameState['engineMode'] | undefined): number {
  return modeProfile(engineMode).sceneOptionCount;
}

export function openingChoiceCount(state: GameState): number {
  return openingChoiceCountOf(state.engineMode);
}

/** State, not the spelling of a name, owns the player's pronouns. */
export function formatPlayerPronounRail(state: GameState): string {
  if (state.engineMode === 'pyoa' || state.character?.gender?.trim()) return '';
  const { name } = pcPov(state.character);
  return `${name}'s gender is not given: call ${name} by name or they/them/their. Never he/him or she/her for ${name}. Do not infer gender from a name.`;
}

const NAME_ARTICLES = new Set(['the', 'a', 'an', 'of']);

/** The words that make a name someone's own: no articles, no titles or role words. */
export function personalNameTokens(name: string): string[] {
  return name
    .toLowerCase()
    .split(/[^a-z'-]+/)
    .map((w) => w.replace(/^['-]+|['-]+$/g, ''))
    .filter((w) => w.length > 1 && !NAME_ARTICLES.has(w) && !isNameTitleWord(w));
}

/**
 * Every story NPC name this save knows: the campaign's key NPCs (passed in, else the save's bible snapshot;
 * catalog bibles also reach the edge through the npcMemories roster seeded at New Game), the roster, and the opening cast.
 */
export function storyNpcNames(state: GameState, bibleNpcNames?: string[]): string[] {
  const bible = bibleNpcNames ?? (state.campaignBibleSnapshot?.keyNPCs ?? []).map((n) => n.name);
  return [
    ...bible,
    ...(state.npcMemories ?? []).map((m) => m.npcName),
    ...(state.openingEstablishment?.instance?.cast ?? []).map((c) => c.name),
  ].map((n) => (n ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/** The player chose a name a story NPC already has: tell the writer they are two people. */
export function formatPcNameClashRail(state: GameState, bibleNpcNames?: string[]): string {
  if (state.engineMode === 'pyoa') return '';
  const pc = (state.character?.name ?? '').replace(/\s+/g, ' ').trim();
  const pcTokens = new Set(personalNameTokens(pc));
  if (!pcTokens.size) return '';
  const who = storyNpcNames(state, bibleNpcNames).find((n) => personalNameTokens(n).some((t) => pcTokens.has(t)));
  if (!who) return '';
  return `${pc} is the player character. ${who} in this story is a different person who shares the name: never merge them, and never give ${pc} that person's history, role or lines.`;
}

/** Keep page 1's actual camera, not just the minted place label, until the player leaves.
 *  D-125 — a street or interior map of HERE (D-123 / D-124) is still this scene. */
export function formatEstablishedOpeningScene(state: GameState): string {
  const est = state.openingEstablishment;
  const inst = est?.instance;
  if (state.engineMode === 'pyoa' || !est?.sceneWritten || !est.sceneProse || !inst) return '';
  if (isExplorableDungeon(state.activeDungeon) || state.journey || state.circling?.prevPlace) return '';
  if (state.currentLocation?.trim().toLowerCase() !== inst.placeName.trim().toLowerCase()) return '';
  return [
    `ESTABLISHED SCENE: ${inst.placeName} (${inst.placeKind}).`,
    inst.situation && inst.situation.trim().toLowerCase() !== inst.placeKind.trim().toLowerCase()
      ? `Place description: ${inst.situation}`
      : '',
    `Page 1 showed: ${est.sceneProse}`,
    'Continue this established scene. What the player decides changes their standing and kit, not the surroundings. Do not relocate the player or replace the scene without a resolved event.',
  ].filter(Boolean).join('\n');
}

/**
 * Short private rail + locked names for the system prompt.
 * Brief 05 — while page 1 is unwritten, the user leaf is `openingRequest.openingWriterFacing`
 * via buildContextPrompt; do not also dump a near-copy of that packet here (one source).
 */
export function formatOpeningPage1Rail(state: GameState): string {
  const est = state.openingEstablishment;
  if (!est || est.sceneWritten) return '';
  if (isUnwrittenLiveOpening(state)) return '';
  const inst = est.instance;
  if (!inst) return '';
  const n = openingChoiceCount(state);
  const people = inst.alone
    ? 'ALONE: do not invent a welcoming committee.'
    : `LOCKED PEOPLE (use these names, genders, and roles exactly): ${
        inst.cast.map((c) => `${c.name} — ${genderNoun(c.gender)}, ${c.role}`).join('; ') || 'none'
      }`;
  const retiredNames = distinctiveRetiredNames(inst.retiredNames);
  const retired = retiredNames.length ? `Do not use retired catalog names: ${retiredNames.slice(0, 24).join(', ')}.` : '';
  const offer = inst.offerSummary ? `THE OFFER must be unmistakable in the prose: ${inst.offerSummary}` : '';
  const legalIds = legalOpeningActionIds(state);
  const optionHint =
    `options: exactly ${n} objects { actionId, label }. actionId MUST be one of: ${legalIds.join(', ')}. `
    + `Word the label yourself; keep the offer clear when actionId is opening:accept or opening:refuse.`;
  const near = inst.nearbyLandmark
    ? `The scene may sit near ${inst.nearbyLandmark}, which is still on the map (for example "on the road toward ${inst.nearbyLandmark}"). The opening takes place at ${inst.placeName}, not at a retired catalog place.`
    : '';
  return [
    '【 OPENING PAGE 1 】',
    formatPlayerPronounRail(state),
    formatPcNameClashRail(state),
    openingRiteWriterOffer(state) ?? '',
    writerPlainInstructions('opening_page'),
    'prose: the first page the player will read. Novel-quality, concrete, present, no director notes, no menu language, no numbered choice list.',
    optionHint,
    "If an option uses a gendered pronoun (he/she), it must match that person's locked gender. Otherwise phrase the option without a pronoun.",
    "A speaker who introduces themselves (\"Name. I track.\") must be that locked person, with that person's gender and role. Do not put one person's name in another person's mouth.",
    'Use he/him/his for a locked man and she/her/hers for a locked woman. Do not swap those pronouns.',
    'journalTitle: a short title, at most 8 whole words, naming a person, place, or goal from the scene. Do not write a comma-separated list of names and places.',
    `LOCKED PLACE: ${inst.placeName} (${inst.placeKind}) — use this full name in the prose, not a generic word like trail or road.`,
    near,
    people,
    inst.factionName ? `LOCKED FACTION: ${inst.factionName}${inst.factionKind ? ` (${inst.factionKind})` : ''}` : '',
    inst.situation ? `SITUATION (private): ${inst.situation}` : '',
    inst.pressing ? `PRESSURE (private): ${inst.pressing}` : '',
    inst.how ? `HOW YOU ARRIVED (private): ${inst.how}` : '',
    offer,
    retired,
    'Name the locked place in full and every locked person by name in the prose. No "someone here", "a figure", or unnamed stand-ins when a locked name exists.',
    'Follow the Gamebook / GM writing style already in this system prompt.',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Legacy notes helper for callers that still import this name.
 * Page-1 user leaf is `openingRequest.openingWriterFacing` (brief 05) via buildContextPrompt.
 * Keep this as the same locked-name rail + extras so older tests and pointer-card input stay coherent.
 */
export function formatOpeningWriterNotes(state: GameState): string {
  const rail = formatOpeningPage1Rail(state);
  const inst = state.openingEstablishment?.instance;
  const extra = inst
    ? [
        inst.whoYouAre ? `WHO YOU ARE (private): ${inst.whoYouAre}` : '',
        inst.offerChips.length
          ? `Concrete offer chips (use these labels when they still follow from your prose):\n${inst.offerChips.map((c, i) => `  ${i + 1}. ${c.label} — ${c.note}`).join('\n')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n')
    : '';
  return [rail, extra].filter(Boolean).join('\n\n');
}

/** Retired catalog names as authored on the opening instance (no lexeme stop-list). */
export function distinctiveRetiredNames(retiredNames: string[] | undefined): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const r of retiredNames ?? []) {
    const k = r.trim();
    if (!k) continue;
    const key = k.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(k);
  }
  return out;
}

export function retiredNameNeedles(retired: string): string[] {
  return distinctiveRetiredNames([retired]);
}

export function isRetiredCatalogToken(token: string, retiredNames: string[] | undefined): boolean {
  if (!retiredNames?.length) return false;
  const t = (token ?? '').replace(/^(?:the|a|an)\s+/i, '').trim();
  if (!t) return false;
  const lower = t.toLowerCase();
  for (const needle of distinctiveRetiredNames(retiredNames)) {
    const n = needle.toLowerCase();
    if (lower === n) return true;
    if (n.split(/\s+/).length >= 2 && (lower.includes(n) || n.includes(lower))) return true;
    const escaped = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(t)) return true;
  }
  return false;
}

export function filterRetiredFromAllowlist(names: string[], retiredNames: string[] | undefined): string[] {
  if (!retiredNames?.length) return names;
  return names.filter((n) => !isRetiredCatalogToken(n, retiredNames));
}

/** Short later-turn ban so retired catalog names cannot re-enter the system prompt after page 1. */
export function formatLaterTurnNameRail(state: GameState): string {
  const est = state.openingEstablishment;
  if (!est?.instance || !est.sceneWritten) return '';
  if (state.engineMode === 'pyoa') return '';
  const inst = est.instance;
  const locked = [
    inst.placeName,
    inst.settlementName,
    inst.factionName,
    ...(inst.cast ?? []).map((c) => c.name),
  ].filter(Boolean) as string[];
  const retired = distinctiveRetiredNames(inst.retiredNames)
    .filter((n) => !isCampaignHubToken(n, state.campaignBibleId))
    .slice(0, 20);
  const near = inst.nearbyLandmark
    ? `${inst.nearbyLandmark} is still on the map and is a usable campaign hub — later turns may go there.`
    : '';
  if (!locked.length && !retired.length && !near) return '';
  return [
    '【 LOCKED NAMES 】',
    locked.length ? `Keep using these locked names: ${locked.join(', ')}.` : '',
    near,
    retired.length ? `Do not use retired catalog names: ${retired.join(', ')}.` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/** True while a non-PYOA New Game is waiting for its live opening page. */
export function isUnwrittenLiveOpening(state: {
  engineMode?: GameState['engineMode'] | string;
  openingEstablishment?: { instance?: unknown; sceneWritten?: boolean } | null;
  character?: { srd?: unknown } | null;
  tabletopCreation?: { stage?: string } | null;
}): boolean {
  // Brief 21 — tabletop page 1 waits until the sheet is final (inline; no creationFlow import on edge).
  if (state.engineMode === 'dnd') {
    if (!state.character?.srd) return false;
    const stage = state.tabletopCreation?.stage;
    if (stage != null && stage !== 'done') return false;
  }
  return (
    state.engineMode !== 'pyoa'
    && !!state.openingEstablishment?.instance
    && !state.openingEstablishment.sceneWritten
  );
}

export interface OpeningStructuredOutput {
  prose: string;
  /** Brief 12 — string labels or { actionId, label } against legal opening ids. */
  options: Array<string | { actionId: string; label: string }>;
  journalTitle: string;
}

/**
 * Strip BOM and markdown fences only. Further repairs happen on a `{ ... }` slice.
 */
export function stripFencesAndPreamble(raw: string): string {
  let text = (raw ?? '').replace(/^\uFEFF/, '').trim();
  if (!text) return '';
  if (/^```/.test(text)) {
    text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```(?:\s*)$/i, '').trim();
  } else if (text.includes('```')) {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    if (fenced?.[1]) text = fenced[1].trim();
  }
  return text;
}

function isTypographicDoubleQuote(ch: string): boolean {
  return /[\u201C\u201D\u00AB\u00BB\u201E\u201F]/.test(ch);
}

function isTypographicSingleQuote(ch: string): boolean {
  return /[\u2018\u2019\u201A\u201B]/.test(ch);
}

function isTypographicQuote(ch: string): boolean {
  return isTypographicDoubleQuote(ch) || isTypographicSingleQuote(ch);
}

function typographicFamily(ch: string): 'double' | 'single' | null {
  if (isTypographicDoubleQuote(ch)) return 'double';
  if (isTypographicSingleQuote(ch)) return 'single';
  return null;
}

function skipEscaped(s: string, i: number): number {
  return s[i] === '\\' && i + 1 < s.length ? i + 2 : -1;
}

/**
 * Normalise typographic quotes that delimit JSON keys or string values.
 * Typographic quotes inside an already ASCII-quoted string are left alone.
 * A typographic closer is only treated as the end of a value when it sits
 * before a comma, brace, bracket, colon, or the end of the slice, so
 * dialogue like “Talk is done,” inside a typographic value is preserved.
 */
function normalizeTypographicQuotesAroundKeys(slice: string): string {
  const s = slice ?? '';
  let out = '';
  let i = 0;
  while (i < s.length) {
    const ch = s[i]!;
    if (ch === '"') {
      out += ch;
      i += 1;
      while (i < s.length) {
        const escaped = skipEscaped(s, i);
        if (escaped > 0) {
          out += s.slice(i, escaped);
          i = escaped;
          continue;
        }
        out += s[i];
        i += 1;
        if (s[i - 1] === '"') break;
      }
      continue;
    }
    const family = typographicFamily(ch);
    if (family) {
      i += 1;
      let body = '';
      let closed = -1;
      while (i < s.length) {
        const escaped = skipEscaped(s, i);
        if (escaped > 0) {
          body += s.slice(i, escaped);
          i = escaped;
          continue;
        }
        const c = s[i]!;
        if (typographicFamily(c) === family) {
          const after = s.slice(i + 1).match(/^\s*([,}\]:]|$)/);
          if (after) {
            closed = i;
            break;
          }
        }
        if (c === '"') body += '\\"';
        else body += c;
        i += 1;
      }
      out += `"${body}"`;
      if (closed >= 0) i = closed + 1;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function skipJsonString(s: string, i: number): number {
  const ch = s[i]!;
  if (ch === '"') {
    i += 1;
    while (i < s.length) {
      const escaped = skipEscaped(s, i);
      if (escaped > 0) {
        i = escaped;
        continue;
      }
      if (s[i] === '"') return i + 1;
      i += 1;
    }
    return i;
  }
  const family = typographicFamily(ch);
  if (!family) return i + 1;
  i += 1;
  while (i < s.length) {
    const escaped = skipEscaped(s, i);
    if (escaped > 0) {
      i = escaped;
      continue;
    }
    if (typographicFamily(s[i]!) === family) {
      const after = s.slice(i + 1).match(/^\s*([,}\]:]|$)/);
      if (after) return i + 1;
    }
    i += 1;
  }
  return i;
}

/** First `{` to its matching `}`, or the last `}` if the close is missing. */
function jsonObjectSlice(text: string): string | null {
  const start = text.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let i = start;
  while (i < text.length) {
    const ch = text[i]!;
    if (ch === '"' || isTypographicQuote(ch)) {
      i = skipJsonString(text, i);
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(start, i + 1);
    }
    i += 1;
  }
  const last = text.lastIndexOf('}');
  if (last > start) return text.slice(start, last + 1);
  return closeUnbalancedBraces(text.slice(start));
}

function stripTrailingCommas(text: string): string {
  return (text ?? '').replace(/,(\s*[}\]])/g, '$1');
}

/** Count `{` / `}` only outside JSON strings so braces inside prose are not closed. */
export function closeUnbalancedBraces(slice: string): string {
  let opens = 0;
  let closes = 0;
  let i = 0;
  while (i < slice.length) {
    const ch = slice[i]!;
    if (ch === '"' || isTypographicQuote(ch)) {
      i = skipJsonString(slice, i);
      continue;
    }
    if (ch === '{') opens += 1;
    else if (ch === '}') closes += 1;
    i += 1;
  }
  if (opens > closes) return slice + '}'.repeat(opens - closes);
  return slice;
}

function tryParseJsonObject(slice: string): Record<string, unknown> | null {
  const variants = [
    slice,
    stripTrailingCommas(slice),
    normalizeTypographicQuotesAroundKeys(slice),
    stripTrailingCommas(normalizeTypographicQuotesAroundKeys(slice)),
    closeUnbalancedBraces(stripTrailingCommas(normalizeTypographicQuotesAroundKeys(slice))),
  ];
  const seen = new Set<string>();
  for (const v of variants) {
    if (!v || seen.has(v)) continue;
    seen.add(v);
    try {
      const obj = JSON.parse(v) as unknown;
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj as Record<string, unknown>;
    } catch {
      /* try the next allowed repair */
    }
  }
  return null;
}

function fieldsFromObject(obj: Record<string, unknown>): OpeningStructuredOutput | null {
  if (typeof obj.prose !== 'string') return null;
  const prose = obj.prose.replace(/\s+/g, ' ').trim();
  if (!prose) return null;
  const options: OpeningStructuredOutput['options'] = [];
  if (Array.isArray(obj.options)) {
    for (const raw of obj.options) {
      if (typeof raw === 'string') {
        const label = raw.replace(/\s+/g, ' ').trim();
        if (label) options.push(label);
        continue;
      }
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        const rec = raw as Record<string, unknown>;
        const actionId = typeof rec.actionId === 'string' ? rec.actionId.trim() : '';
        const label = typeof rec.label === 'string' ? rec.label.replace(/\s+/g, ' ').trim() : '';
        if (actionId && label) options.push({ actionId, label });
      }
    }
  }
  const journalTitle = typeof obj.journalTitle === 'string' ? obj.journalTitle.replace(/\s+/g, ' ').trim() : '';
  return { prose, options, journalTitle };
}

/**
 * Read a strict opening-page object from the writer reply.
 * Allowed repairs only: strip fences, slice from the first `{` to its matching
 * or last `}`, add a missing closing brace, fix trailing commas, and normalise
 * typographic quotes around keys. Anything else is a parse failure.
 */
export function readOpeningStructuredOutput(raw: string): OpeningStructuredOutput | null {
  const text = stripFencesAndPreamble(raw ?? '');
  if (!text) return null;
  const slice = jsonObjectSlice(text);
  if (!slice) return null;
  const obj = tryParseJsonObject(slice);
  if (!obj) return null;
  return fieldsFromObject(obj);
}

/** Parsed `prose` or empty. Never falls back to free prose or raw almost-JSON. */
export function recoverOpeningNarration(raw: string): string {
  return readOpeningStructuredOutput(raw)?.prose ?? '';
}

/**
 * Opening prose contract gate — brief 28 one validator (proseBreaksWriterContract).
 * Callers parse, then validate; tags are not rewritten (leak-strip removed).
 */
export function openingProseLeaksStructuredJson(prose: string): boolean {
  return proseBreaksWriterContract(prose);
}

/**
 * Brief 28: leak-strip removed. Tags break the writer contract and are rejected
 * upstream; this no longer converts system/auditor markup tags into book text.
 */
export function rewriteOpeningMarkup(text: string, _engineMode?: string): string {
  void _engineMode;
  return text ?? '';
}

