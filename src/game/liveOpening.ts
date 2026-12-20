/**
 * Live AI opening (non-PYOA): commit structured writer output, derive journal/rite,
 * shape concrete offer chips, never fall back to authored page 1.
 * Fail only on throw / empty / unparseable / leaked JSON structure — no prose quality gates.
 * Brief 12 — opening options are legal action ids + writer wording (no phrase fallback pads).
 */
import type { GameState, LogEntry, PlayerOption, Quest, Settings } from './types';
import { openingInstanceOf, givenNameOf, escapeRe } from './openingInstance';
import { beginTabletopCreation } from './tabletop/creationFlow';
import { previewDungeonCard } from './dungeonCard';
import { resolvePlayAreaMap } from './mapEngine';
import {
  isLitrpgSystemPanelMode,
  isLitrpgSystemStatusAffordance,
  isPlaceSearchAffordance,
  sanitizeLockedNameBeat,
} from './openingEstablishment';
import { mergeHubLandmarks, visitedHubLandmarkNames } from './outdoorHubs';
import { collectSceneAffordances } from './sceneAffordances';
import { cameraAllowsInteriorMap } from './travelAuthority';
import { placeVessel } from './vesselPlace';
import {
  failedOpeningPads,
  formatOpeningWriterNotes,
  isStorytellerRetryPage,
  OPENING_LOOK_ACTION_ID,
  OPENING_WAIT_ACTION_ID,
  openingChoiceCount,
  openingPersonTalkActionId,
  openingProseLeaksStructuredJson,
  readOpeningStructuredOutput,
  retiredNameNeedles,
  rewriteOpeningMarkup,
  STORYTELLER_RETRY_CHIP,
  STORYTELLER_RETRY_MESSAGE,
  PACKET_INVARIANT_RETRY_MESSAGE,
} from './openingWriterNotes';

export { openingProseLeaksStructuredJson };

export {
  failedOpeningPads,
  formatOpeningWriterNotes,
  isStorytellerRetryPage,
  openingChoiceCount,
  STORYTELLER_RETRY_CHIP,
  STORYTELLER_RETRY_MESSAGE,
  PACKET_INVARIANT_RETRY_MESSAGE,
};

function retryLogId(): string {
  return Math.random().toString(36).slice(2, 11);
}

/**
 * D-123 / D-124 — the opening scene already has a street or interior map for HERE.
 * One helper for every opening commit: live paint (`applySuccessfulLiveOpening`) and the walk stamp.
 */
export function withOpeningPlayAreaMap(state: GameState): GameState {
  const here = (state.currentLocation ?? '').trim();
  if (!here || state.activeDungeon) return state;
  const areaMap = resolvePlayAreaMap(
    null,
    here,
    mergeHubLandmarks([], state, here),
    state.currentCoordinates,
    state.seed || state.saveId || 'opening',
    {
      visitedLandmarkNames: visitedHubLandmarkNames(state),
      allowInterior: cameraAllowsInteriorMap(state),
      underground: (site) => previewDungeonCard(state, site),
      vessel: placeVessel(state, here),
    },
  );
  return areaMap ? { ...state, activeDungeon: areaMap } : state;
}

/** Sentinel only — page-1 content lives in openingRequest via buildContextPrompt (brief 05). */
const OPENING_PLAYER_INPUT = '(opening)';

export type LiveOpeningWriter = (state: GameState, playerInput: string, settings: Settings) => Promise<string>;

export interface LiveOpeningSuccess {
  ok: true;
  prose: string;
  retried: boolean;
  /** Bound { actionId, label } pairs — action ids must survive into applySuccessfulLiveOpening. */
  pads: PlayerOption[];
  journal: DerivedOpeningJournal;
  rite: DerivedOpeningRite;
}

export interface LiveOpeningFailure {
  ok: false;
  error: string;
  pads: string[];
}

export type LiveOpeningResult = LiveOpeningSuccess | LiveOpeningFailure;

export interface DerivedOpeningJournal {
  title: string;
  description: string;
  objectives: string[];
  /** Parallel to objectives — place-bound opening steps carry the opening place id (brief 48). */
  objectivePlaceIds?: (string | null)[];
}

export interface DerivedOpeningRite {
  giverName: string;
  riteTitle: string;
  offerSentence: string;
  acceptChip: string;
  refuseChip: string;
}

let testWriter: LiveOpeningWriter | null = null;

export function setLiveOpeningWriterForTests(writer: LiveOpeningWriter | null): void {
  testWriter = writer;
}

export function isVitestEnv(): boolean {
  try {
    if (typeof process !== 'undefined' && (process.env?.VITEST || process.env?.VITEST_WORKER_ID)) return true;
    if (typeof import.meta !== 'undefined' && (import.meta as { env?: { MODE?: string; VITEST?: boolean } }).env?.VITEST) {
      return true;
    }
    if (typeof import.meta !== 'undefined' && (import.meta as { env?: { MODE?: string } }).env?.MODE === 'test') {
      return true;
    }
  } catch {
    /* ignore */
  }
  return false;
}

/** Person names match the full name, or the first or last name on its own. */
export function mentionsName(text: string, name: string): boolean {
  const parts = [name, ...name.split(/\s+/).filter((p) => p.length >= 2)];
  return parts.some((p) => new RegExp(`\\b${escapeRe(p)}\\b`, 'i').test(text));
}

/**
 * Distinctive tokens of a minted place name.
 * Multi-word places drop the trailing kind token (Trail, Well, Gate) so a bare
 * kind word in prose does not count as naming the place — no English stop-list.
 */
export function distinctivePlaceTokens(placeName: string): string[] {
  const parts = (placeName ?? '')
    .split(/\s+/)
    .map((p) => p.replace(/['’]s$/i, ''))
    .filter((p) => p.length >= 4);
  if (parts.length >= 2) return parts.slice(0, -1);
  return parts;
}

/**
 * Required places match the full minted name (case-insensitive), or a distinctive
 * non-generic token (for example "Vossleigh" from "Vossleigh Crossing").
 * A generic suffix alone (Trail, Road, Hollow, Crossing) is not enough.
 */
export function mentionsPlaceName(text: string, placeName: string): boolean {
  const place = (placeName ?? '').trim();
  if (!place) return false;
  if (new RegExp(`\\b${escapeRe(place)}\\b`, 'i').test(text)) return true;
  return distinctivePlaceTokens(place).some((p) => new RegExp(`\\b${escapeRe(p)}\\b`, 'i').test(text));
}

function lockedPlaceNames(state: GameState): string[] {
  const inst = openingInstanceOf(state);
  return [inst?.placeName, inst?.settlementName, inst?.nearbyLandmark].filter(Boolean) as string[];
}

/** Resolve a label to a locked place (full name or distinctive token), if it is one. */
function lockedPlaceFor(state: GameState, name: string): string | undefined {
  const key = (name ?? '').trim().toLowerCase();
  if (!key) return undefined;
  for (const place of lockedPlaceNames(state)) {
    if (place.toLowerCase() === key) return place;
    if (distinctivePlaceTokens(place).some((t) => t.toLowerCase() === key)) return place;
  }
  return undefined;
}

/** Deterministic mock used in unit tests so CI never hits the network. */
export function mockLiveOpeningProse(state: GameState): string {
  const inst = openingInstanceOf(state);
  const place = inst?.placeName || state.currentLocation || 'the opening place';
  const lead = inst?.cast[0];
  const second = inst?.cast[1];
  const offer = inst?.offerSummary || inst?.offerChips.find((c) => c.kind === 'accept')?.note || 'an offer already on the table';
  const people = lead
    ? second
      ? `${lead.name} is already in motion, and ${second.name} has not looked away.`
      : `${lead.name} is already in motion and has not looked away.`
    : 'The place is quiet enough that you can hear your own breath.';
  const offerLine = lead
    ? `The offer is plain: ${offer}. You can take it, or you can keep your own kit.`
    : `Nothing has been pressed into your hands. ${offer}`;
  return [
    `${place} is already under you, named and ordinary, not a blur.`,
    people,
    inst?.pressing ? inst.pressing : 'Whatever pulled you here has not finished with you.',
    offerLine,
    inst?.how ? inst.how : 'You have not yet decided which way to move.',
  ]
    .filter(Boolean)
    .join(' ');
}

/** Exact normalised label match only — no content-word / inspect-verb phrase scrapers (brief 12). */
export function optionsAreNearDuplicates(a: string, b: string): boolean {
  const ta = (a ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  const tb = (b ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  return !!ta && !!tb && ta === tb;
}

/**
 * Pronouns for a minted opening person — from cast data only (brief 03 / H8).
 * Prose is never scraped for he/she.
 */
export function castPronounForName(state: GameState | undefined, name: string): 'he' | 'she' | 'they' | 'unknown' {
  if (!state || !name) return 'unknown';
  const member = openingInstanceOf(state)?.cast.find(
    (c) => mentionsName(name, c.name) || givenNameOf(c.name).toLowerCase() === givenNameOf(name).toLowerCase()
  );
  if (!member) return 'unknown';
  if (member.pronouns === 'he/him' || member.gender === 'male') return 'he';
  if (member.pronouns === 'she/her' || member.gender === 'female') return 'she';
  if (member.pronouns === 'they/them') return 'they';
  return 'unknown';
}

export function optionPronounErrors(
  label: string,
  prose: string,
  names: string[],
  state?: GameState
): string[] {
  const errors: string[] = [];
  const he = /\b(?:he's|he is|he was|what he's)\b/i.test(label) || /\bwhat he\b/i.test(label);
  const she = /\b(?:she's|she is|she was|what she's)\b/i.test(label) || /\bwhat she\b/i.test(label);
  if (!he && !she) return errors;
  const mentioned = names.filter((n) => mentionsName(label, n));
  const target = mentioned[0];
  if (!target) {
    errors.push(`option uses a pronoun without a named person: ${label}`);
    return errors;
  }
  const g = castPronounForName(state, target);
  if (he && g !== 'he' && g !== 'unknown') errors.push(`option pronoun does not match cast data for ${givenNameOf(target)}: ${label}`);
  if (she && g !== 'she' && g !== 'unknown') errors.push(`option pronoun does not match cast data for ${givenNameOf(target)}: ${label}`);
  void prose;
  return errors;
}

function knownOpeningNames(state: GameState): string[] {
  const inst = openingInstanceOf(state);
  return [
    inst?.placeName,
    inst?.settlementName,
    inst?.factionName,
    inst?.nearbyLandmark,
    ...(inst?.cast ?? []).map((c) => c.name),
    ...(inst?.cast ?? []).map((c) => givenNameOf(c.name)),
  ].filter(Boolean) as string[];
}

export function validateOpeningOptions(state: GameState, prose: string, options: string[]): string[] {
  const errors: string[] = [];
  const n = openingChoiceCount(state);
  const labels = (options ?? []).map((s) => (s ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (labels.length !== n) errors.push(`need exactly ${n} options`);
  for (let i = 0; i < labels.length; i++) {
    for (let j = i + 1; j < labels.length; j++) {
      if (optionsAreNearDuplicates(labels[i]!, labels[j]!)) {
        errors.push(`near-duplicate options: ${labels[i]} / ${labels[j]}`);
      }
    }
  }
  const inst = openingInstanceOf(state);
  const names = knownOpeningNames(state);
  for (const label of labels) {
    for (const r of inst?.retiredNames ?? []) {
      const needles = retiredNameNeedles(r);
      if (needles.some((w) => new RegExp(`\\b${escapeRe(w)}\\b`, 'i').test(label))) {
        errors.push(`retired name ${r} in option: ${label}`);
      }
    }
    errors.push(...optionPronounErrors(label, prose, names, state));
    const member = inst?.cast.find((c) => mentionsName(label, c.name));
    if (member?.gender) {
      const heOpt = /\b(?:he is|he was|he's|what he's)\b/i.test(label) || /\bwhat he\b/i.test(label);
      const sheOpt = /\b(?:she is|she was|she's|what she's)\b/i.test(label) || /\bwhat she\b/i.test(label);
      if (heOpt && member.gender !== 'male') errors.push(`option pronoun does not match minted gender for ${member.name}: ${label}`);
      if (sheOpt && member.gender !== 'female') errors.push(`option pronoun does not match minted gender for ${member.name}: ${label}`);
    }
  }
  return errors;
}

export function validateOpeningJournalTitle(state: GameState, title: string): string[] {
  const errors: string[] = [];
  const t = (title ?? '').replace(/\s+/g, ' ').trim().replace(/[.,;:]+$/, '');
  if (!t) {
    errors.push('missing journal title');
    return errors;
  }
  const words = t.split(/\s+/).filter(Boolean);
  if (words.length > 8) errors.push('journal title longer than 8 words');
  if (/^(?:the|a|an|and|or|of|to|for|from|with|on|at|in|is|are|was|were)$/i.test(words[words.length - 1] ?? '')) {
    errors.push('journal title is a clipped mid-sentence');
  }
  if (/\b(?:offer|contract)\b/i.test(t) && words.length >= 6) {
    errors.push('journal title is a clipped mid-sentence');
  }
  if (isCommaSeparatedProperNounList(t, state)) {
    errors.push('journal title is a list of names and places');
  }
  const inst = openingInstanceOf(state);
  for (const r of inst?.retiredNames ?? []) {
    const needles = retiredNameNeedles(r);
    if (needles.some((w) => new RegExp(`\\b${escapeRe(w)}\\b`, 'i').test(t))) {
      errors.push(`retired name ${r} in journal title`);
    }
  }
  return errors;
}

function isLockedTitlePart(state: GameState, part: string): boolean {
  const inst = openingInstanceOf(state);
  if (!inst) return false;
  if (lockedPlaceFor(state, part) || (inst.placeName && mentionsPlaceName(part, inst.placeName))) return true;
  if (inst.settlementName && mentionsPlaceName(part, inst.settlementName)) return true;
  if (inst.nearbyLandmark && mentionsPlaceName(part, inst.nearbyLandmark)) return true;
  if (inst.factionName && mentionsName(part, inst.factionName)) return true;
  return (inst.cast ?? []).some((c) => mentionsName(part, c.name));
}

/** Reject only locked name/place id lists (brief 05 — no Title-Case / function-word scrapers). */
function isCommaSeparatedProperNounList(title: string, state: GameState): boolean {
  const commaParts = title.split(',').map((s) => s.trim()).filter(Boolean);
  if (commaParts.length < 2) return false;
  const parts = commaParts.flatMap((p) => p.split(/\s+and\s+/i).map((s) => s.trim()).filter(Boolean));
  if (parts.length < 2) return false;
  return parts.every((p) => isLockedTitlePart(state, p));
}

/** Legal opening actions from typed offer chips + cast talk + Search HERE + look/wait — not prose regex invent. */
export function legalOpeningOptions(state: GameState): PlayerOption[] {
  const inst = openingInstanceOf(state);
  const out: PlayerOption[] = [];
  const seen = new Set<string>();
  const push = (actionId: string, label: string, entityId?: string) => {
    const id = (actionId ?? '').trim();
    const lab = (label ?? '').replace(/\s+/g, ' ').trim();
    if (!id || !lab || seen.has(id)) return;
    seen.add(id);
    out.push(entityId ? { actionId: id, label: lab, entityId } : { actionId: id, label: lab });
  };
  for (const c of inst?.offerChips ?? []) {
    push(`opening:${c.kind}`, c.label);
  }
  for (const member of inst?.cast ?? []) {
    if (!member.name) continue;
    push(openingPersonTalkActionId(member.name), askPadFor(member.name, '', state));
  }
  // Brief 70 — Search HERE is the scene affordance row (one source), not a label list.
  const affordances = collectSceneAffordances(state);
  const search = affordances.find(isPlaceSearchAffordance);
  if (search) push(search.actionId, search.label, search.entityId);
  // Brief 71 — LitRPG System status is the same affordance source (no hand-built id/label).
  const system = affordances.find((a) => isLitrpgSystemStatusAffordance(state, a));
  if (system) push(system.actionId, system.label, system.entityId);
  if (inst?.placeName) push(OPENING_LOOK_ACTION_ID, `Look around ${inst.placeName}`);
  push(OPENING_WAIT_ACTION_ID, 'Wait and listen');
  return out;
}

/**
 * Bind writer options (actionId+label or bare labels) onto legal opening action ids.
 * Keeps writer wording when the id is legal; fills remaining slots from typed legal options.
 */
export function bindOpeningOptions(
  state: GameState,
  writer: Array<PlayerOption | string> = [],
): PlayerOption[] {
  const legal = legalOpeningOptions(state);
  const byId = new Map(legal.map((o) => [o.actionId, o]));
  const byLabel = new Map(legal.map((o) => [o.label.trim().toLowerCase(), o]));
  const used = new Set<string>();
  const out: PlayerOption[] = [];
  for (const raw of writer) {
    if (typeof raw === 'string') {
      const label = raw.replace(/\s+/g, ' ').trim();
      if (!label) continue;
      const hit = byLabel.get(label.toLowerCase());
      if (!hit || used.has(hit.actionId)) continue;
      used.add(hit.actionId);
      out.push({ ...hit, label });
      continue;
    }
    const actionId = (raw.actionId ?? '').trim();
    const label = (raw.label ?? '').replace(/\s+/g, ' ').trim();
    const hit = byId.get(actionId);
    if (!actionId || !label || !hit || used.has(actionId)) continue;
    used.add(actionId);
    out.push({ ...hit, label });
  }
  for (const o of legal) {
    if (used.has(o.actionId)) continue;
    used.add(o.actionId);
    out.push(o);
  }
  const n = openingChoiceCount(state);
  return out.slice(0, n);
}

/** Shape opening pads from writer options against legal action ids — no phrase fallback invent. */
export function shapeOpeningPads(
  state: GameState,
  _prose: string,
  writer: Array<PlayerOption | string> = [],
): string[] {
  return bindOpeningOptions(state, writer).map((o) => o.label);
}

/** Pad wording uses cast pronouns when known; otherwise a neutral ask. */
export function askPadFor(name: string, prose: string, state?: GameState): string {
  const given = givenNameOf(name);
  const g = castPronounForName(state, name);
  void prose;
  if (g === 'he') return `Ask ${given} what he's after`;
  if (g === 'she') return `Ask ${given} what she's after`;
  return `Ask ${given} about the deal`;
}

function clipJournalTitle(raw: string, maxWords = 8): string {
  const t = (raw ?? '').replace(/\s+/g, ' ').trim().replace(/[.,;:]+$/, '');
  if (!t) return '';
  const words = t.split(' ').filter(Boolean);
  if (!words.length) return '';
  const clipped = words.slice(0, maxWords).join(' ');
  return clipped.charAt(0).toUpperCase() + clipped.slice(1);
}

type OpeningObjectiveRow = { description: string; placeId: string | null };

/** Objectives from typed beat ids + minted names — never from prose or English scrape of the id. */
function objectivesFromBeats(
  beats: string[],
  leadName: string | undefined,
  place: string,
  offerNotes: string[] | undefined,
  state?: Pick<GameState, 'engineMode'>,
): OpeningObjectiveRow[] {
  const out: OpeningObjectiveRow[] = [];
  const seen = new Set<string>();
  const add = (line: string, placeId: string | null = null) => {
    if (!line || seen.has(line)) return;
    seen.add(line);
    out.push({ description: line, placeId });
  };
  const given = leadName ? givenNameOf(leadName) : '';
  const placeBound = (place ?? '').trim() || null;
  for (const beat of beats) {
    switch (beat) {
      case 'arrive':
      case 'wake':
        // Bound to the opening place — chip only while HERE (brief 48 / H13).
        add(`Get your bearings in ${place}`, placeBound);
        break;
      case 'panel':
        if (state && isLitrpgSystemPanelMode(state)) add('Read what the panel shows', null);
        break;
      case 'offer':
        add(
          offerNotes?.length
            ? `Decide whether to take ${offerNotes.join(', ')} or keep your own kit`
            : 'Decide whether to take the offer or keep your own kit',
          null,
        );
        break;
      case 'alone':
        add(`Stand alone at ${place}`, placeBound);
        break;
      default:
        // Mid-beat ids stay opaque; objective names the minted person/place only.
        add(given ? `Hear why ${given} is here with you` : `Learn why you arrived at ${place}`, null);
        break;
    }
  }
  if (!out.length) {
    add(`Get your bearings in ${place}`, placeBound);
    if (given) add(`Hear why ${given} is here with you`, null);
  }
  return out;
}

/**
 * Opening journal from minted cast/place and typed beats/offer items (brief 04 / H16).
 * `prose` and `preferredTitle` are ignored — never parse quest text from English.
 */
export function deriveOpeningJournal(state: GameState, prose?: string, preferredTitle?: string): DerivedOpeningJournal {
  void prose;
  void preferredTitle;
  const inst = openingInstanceOf(state);
  const lead = inst?.cast[0];
  const place = inst?.placeName || state.currentLocation || 'this place';
  const offerNotes = (inst?.offerItemNotes ?? []).map((n) => n.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const beats = inst?.beatOrder?.length ? inst.beatOrder : [];
  const given = lead ? givenNameOf(lead.name) : '';
  // Title always names minted cast + place — never writer prose or scraped offer English.
  const titleRaw = given ? `${given} at ${place}` : `Arrival at ${place}`;
  const title = clipJournalTitle(titleRaw) || titleRaw;
  const description = [
    `Place: ${place}.`,
    lead ? `${lead.name} is here — ${lead.role}.` : `You are on your own here.`,
    offerNotes.length ? `On offer: ${offerNotes.join(', ')}.` : '',
  ]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  const rows = objectivesFromBeats(
    beats,
    lead?.name,
    place,
    offerNotes.length ? offerNotes : undefined,
    state,
  );
  return {
    title,
    description,
    objectives: rows.map((r) => r.description),
    objectivePlaceIds: rows.map((r) => r.placeId),
  };
}

export function deriveOpeningRite(state: GameState, prose?: string): DerivedOpeningRite {
  const inst = openingInstanceOf(state);
  const lead = inst?.cast[0];
  const accept = inst?.offerChips.find((c) => c.kind === 'accept');
  const refuse = inst?.offerChips.find((c) => c.kind === 'refuse');
  const offerBit = inst?.offerSummary || accept?.note || 'what is being offered';
  const fromProse = (prose ?? '').match(/([^.!?]{0,80}\b(?:offer|will you|waterskin|scarf|brand|pact|rite|hunt)[^.!?]*[.!?])/i)?.[1];
  return {
    giverName: lead?.name ?? inst?.factionName ?? 'the registrar',
    riteTitle: accept ? `The opening offer` : 'The opening',
    offerSentence: fromProse?.trim() || `Will you take ${offerBit}?`,
    acceptChip: accept?.label ?? (lead ? `Hear ${givenNameOf(lead.name)} out` : 'Step forward'),
    refuseChip: refuse?.label ?? 'Keep your own kit',
  };
}

/** Derived Get-bearings journal; not the story's main quest (brief 58). */
export const OPENING_LIVE_JOURNAL_ID = 'opening-live-journal';

export function isOpeningJournalQuestId(id: string | undefined): boolean {
  return id === OPENING_LIVE_JOURNAL_ID;
}

export function derivedJournalQuest(state: GameState, prose?: string, preferredTitle?: string): Quest {
  void prose;
  void preferredTitle;
  const j = deriveOpeningJournal(state);
  const inst = openingInstanceOf(state);
  return {
    id: OPENING_LIVE_JOURNAL_ID,
    name: j.title,
    description: j.description,
    status: 'active',
    type: 'main',
    revealed: true,
    location: inst?.placeName,
    giver: inst?.cast[0]?.name,
    objectives: j.objectives.map((d, i) => ({
      id: `opening-obj-${i + 1}`,
      description: d,
      completed: false,
      placeId: j.objectivePlaceIds?.[i] ?? null,
    })),
  };
}

function hideCatalogStarter(q: Quest, privateSpineId?: string): Quest {
  const id = q.id ?? '';
  if (isOpeningJournalQuestId(id)) return q;
  if (privateSpineId && id === privateSpineId) return { ...q, revealed: false, status: q.status === 'active' ? 'hidden' : q.status };
  if (/^opening-rite:/.test(id)) return q;
  if (/^(?:sp-quest-1|si-quest-1)$/.test(id) || /-spine-/.test(id) || /Hear why Pellane wanted you/i.test(q.name ?? '')) {
    return { ...q, revealed: false };
  }
  return q;
}

/** True when opening prose is empty or whitespace-only and must not be committed. */
export function isBlankOpeningProse(text: string | undefined | null): boolean {
  return !(text ?? '').replace(/\s+/g, ' ').trim();
}

export function applyFailedLiveOpening(state: GameState): GameState {
  // offeredPad is the ActionBar source; leave it stale and scene chips stay clickable.
  const turn = state.turn ?? 0;
  return {
    ...state,
    openingEstablishment: {
      ...(state.openingEstablishment ?? { pending: [], answers: {}, complete: true }),
      sceneWritten: false,
      sceneWriteError: STORYTELLER_RETRY_MESSAGE,
    },
    choices: failedOpeningPads,
    offeredPad: {
      turn,
      choices: [...failedOpeningPads],
      chips: failedOpeningPads.map((label) => ({
        label,
        actionId: 'opening:try-again',
        kind: 'opening-retry',
      })),
    },
    pendingWriterRetry: null,
  };
}

export type FailedStorytellerPage = {
  state: GameState;
  prose: string;
  offeredChoices: string[];
};

/**
 * One owner for the honest Try again page (briefs 05 + 06).
 * Opening miss: sceneWritten stays false; pendingGeneratedOpening true.
 * Story miss: pass prior state + pendingAct — no turn/XP advance; Try again re-sends the act.
 */
export function buildFailedStorytellerPage(
  state: GameState,
  opts?: { pendingAct?: string; message?: string }
): FailedStorytellerPage {
  const pendingAct = (opts?.pendingAct ?? '').replace(/\s+/g, ' ').trim();
  const message = (opts?.message ?? STORYTELLER_RETRY_MESSAGE).trim() || STORYTELLER_RETRY_MESSAGE;
  const storyMiss = !!pendingAct && state.openingEstablishment?.sceneWritten === true;
  const turn = state.turn ?? 0;
  const pads = [...failedOpeningPads];
  const base: GameState = storyMiss
    ? {
        ...state,
        choices: pads,
        offeredPad: {
          turn,
          choices: pads,
          chips: pads.map((label) => ({
            label,
            actionId: 'story:try-again',
            kind: 'story-retry',
          })),
        },
        pendingWriterRetry: { act: pendingAct, ...(state.offeredPad ? { pad: state.offeredPad } : {}) },
        pendingGeneratedOpening: false,
      }
    : {
        ...applyFailedLiveOpening(state),
        pendingGeneratedOpening: true,
      };
  const gm: LogEntry = {
    id: retryLogId(),
    turn: base.turn,
    role: 'gm',
    content: message,
    timestamp: Date.now(),
    systemLog: [],
  };
  const prior = (base.log ?? []).filter(
    (e) => e.content !== STORYTELLER_RETRY_MESSAGE && e.content !== PACKET_INVARIANT_RETRY_MESSAGE,
  );
  const stamped: GameState = {
    ...base,
    log: [...prior, gm],
    choices: pads,
    lastUpdated: Date.now(),
  };
  return {
    state: storyMiss ? stamped : beginTabletopCreation(stamped),
    prose: message,
    offeredChoices: pads,
  };
}

/**
 * Brief 70 — the click is a Try again chip on the shown pad, by the chip kind the failed page wrote.
 * D-129 — the chip is named by its action id or by its label, the same way the packet resolves an
 * offered chip (`resolveActionIdFromState`). The walk and the free-typing box send the label.
 */
export function isStorytellerRetryChip(state: GameState, click: string): boolean {
  const id = (click ?? '').replace(/\s+/g, ' ').trim();
  if (!id) return false;
  const low = id.toLowerCase();
  return (state.offeredPad?.chips ?? []).some(
    (c) =>
      (c.kind === 'story-retry' || c.kind === 'opening-retry')
      && (c.actionId === id || (c.label ?? '').replace(/\s+/g, ' ').trim().toLowerCase() === low),
  );
}

export function applySuccessfulLiveOpening(
  state: GameState,
  prose: string,
  extras?: { pads?: Array<string | PlayerOption>; journalTitle?: string; padTurn?: number }
): GameState {
  // parse (caller) → rewrite markup → leak gate
  const rewritten = rewriteOpeningMarkup(prose, state.engineMode).trim();
  const clean = sanitizeLockedNameBeat(state, rewritten);
  if (isBlankOpeningProse(clean) || openingProseLeaksStructuredJson(clean)) {
    return applyFailedLiveOpening(state);
  }
  // Brief 70 — bind against the place this commit writes, so Search HERE targets that place.
  const placed: GameState = {
    ...state,
    currentLocation: openingInstanceOf(state)?.placeName || state.currentLocation,
  };
  const bound = bindOpeningOptions(placed, extras?.pads ?? []);
  const pads = bound.map((o) => o.label);
  const chips = bound.map((o) => ({
    label: o.label,
    actionId: o.actionId,
    ...(o.entityId ? { entityId: o.entityId } : {}),
    kind: o.actionId.startsWith('opening:') ? 'opening' : 'compiled',
  }));
  // Quest text from typed beats + minted names only — ignore writer journalTitle / prose.
  const journal = derivedJournalQuest(state);
  const privateSpineId = state.openingEstablishment?.privateSpineId;
  const quests = [...(state.quests ?? [])];
  const idx = quests.findIndex((q) => q.id === journal.id);
  if (idx >= 0) quests[idx] = journal;
  else quests.unshift(journal);
  const visible = quests.map((q) => hideCatalogStarter(q, privateSpineId));
  // Brief 66 — stamp offeredPad at the turn paintLiveOpeningPage will commit (pass padTurn).
  const turn = extras?.padTurn ?? state.turn ?? 0;
  return withOpeningPlayAreaMap({
    ...placed,
    quests: visible,
    choices: pads,
    offeredPad: { turn, choices: pads, chips },
    openingEstablishment: {
      ...(state.openingEstablishment ?? { pending: [], answers: {}, complete: true }),
      sceneWritten: true,
      sceneWriteError: undefined,
      sceneProse: clean,
      // Brief 14 — kinds come from chip action ids, not a phrase recogniser.
      offerPadKinds: chips
        .filter((c) => c.actionId === 'opening:accept' || c.actionId === 'opening:refuse')
        .map((c) => ({
          label: c.label,
          kind: (c.actionId === 'opening:accept' ? 'accept' : 'refuse') as 'accept' | 'refuse',
        })),
    },
  });
}

type OpeningDraft = { prose: string; options: Array<string | PlayerOption>; journalTitle: string; structured: boolean };

function draftFromWriterRaw(raw: string): OpeningDraft {
  const parsed = readOpeningStructuredOutput(raw);
  if (parsed) return { ...parsed, structured: true };
  // The opening call is json_schema-only. Never fall back to free prose.
  return { prose: '', options: [], journalTitle: '', structured: true };
}

/** Deterministic JSON reply for unit tests so CI never hits the network. */
export function mockLiveOpeningStructuredReply(state: GameState): string {
  const prose = mockLiveOpeningProse(state);
  return JSON.stringify({
    prose,
    options: shapeOpeningPads(state, prose),
    journalTitle: deriveOpeningJournal(state, prose).title,
  });
}

async function runWriter(
  writer: LiveOpeningWriter,
  state: GameState,
  settings: Settings
): Promise<OpeningDraft> {
  // Brief 05 — do not stuff opening notes into playerInput (that framed page 1 as a completed act).
  // The opening request is the buildContextPrompt leaf; callGm only needs the sentinel.
  const raw = await writer(state, OPENING_PLAYER_INPUT, settings);
  const parsed = draftFromWriterRaw(raw);
  // parse → rewrite markup → structure leak gate
  return { ...parsed, prose: rewriteOpeningMarkup(parsed.prose, state.engineMode).trim() };
}

function withFallbackPadsAndTitle(
  state: GameState,
  draft: OpeningDraft,
  prose: string
): OpeningDraft {
  let next: OpeningDraft = { ...draft, prose };
  // Brief 12 — keep bound { actionId, label } (not labels alone) so commit can re-bind by id.
  next = { ...next, options: bindOpeningOptions(state, next.options) };
  if (validateOpeningJournalTitle(state, next.journalTitle).length) {
    next = { ...next, journalTitle: deriveOpeningJournal(state, prose).title };
  }
  return next;
}

/** Commit path: structured prose present and not a leaked JSON shell. No English quality gates. */
function openingDraftCommits(d: OpeningDraft): boolean {
  return !!d.prose.trim() && !openingProseLeaksStructuredJson(d.prose);
}

export async function writeLiveOpening(
  state: GameState,
  settings: Settings,
  deps?: { writer?: LiveOpeningWriter }
): Promise<LiveOpeningResult> {
  let writer = deps?.writer ?? testWriter;
  if (!writer && isVitestEnv()) {
    writer = async (s) => mockLiveOpeningStructuredReply(s);
  }
  if (!writer) {
    const { callOpeningGm } = await import('./aiService');
    writer = (s, input, settings) => callOpeningGm(s, input, settings);
  }
  const fail = (): LiveOpeningFailure => ({ ok: false, error: STORYTELLER_RETRY_MESSAGE, pads: failedOpeningPads });
  let draft: OpeningDraft;
  try {
    draft = await runWriter(writer, state, settings);
  } catch {
    return fail();
  }
  if (!openingDraftCommits(draft)) return fail();
  draft = withFallbackPadsAndTitle(state, draft, draft.prose);
  return {
    ok: true,
    prose: draft.prose,
    retried: false,
    pads: bindOpeningOptions(state, draft.options),
    journal: deriveOpeningJournal(state, draft.prose, draft.journalTitle),
    rite: deriveOpeningRite(state, draft.prose),
  };
}

