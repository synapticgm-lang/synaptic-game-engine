/**
 * The settled turn record is the sole authority for packet, manifest, fact sheet,
 * talk envelope, and page composition. Later stages read this record; they do not
 * re-parse the player line or invent a competing event.
 */
import type { GameState } from './types.ts';
import { chipActionPlan, parsePlayerSteps, sheetContextFromState, type IntentStep } from './intentParser.ts';
import { firstFightChoiceSet } from './rules/firstFightGate.ts';
import { roomHasForge } from './storyCraft.ts';
import { isInternalMemoryNote, stripGeneratorTags } from './npcRecords.ts';
import { hubsForBibleId } from './outdoorHubs.ts';
import { peopleHere } from './scenePresence.ts';
import { prosePlaceName, UNDERWAY_HERE } from './locationName.ts';
import { isRoadLabel } from './travelJourney.ts';

export type PrimaryTurnEventKind =
  | 'system-read'
  | 'stat-spend'
  | 'stat-refuse'
  | 'craft'
  | 'other';

export type SettledTurnKind =
  | PrimaryTurnEventKind
  | 'talk'
  | 'ask'
  | 'offer'
  | 'observe'
  | 'flee'
  | 'attack'
  | 'travel'
  | 'rest'
  | 'heal'
  | 'use-item'
  | 'status-read'
  | 'insight'
  | 'buy'
  | 'mediate';

export type SettledOutcome = 'success' | 'failure' | 'refusal';

export interface SettledSheet {
  name: string;
  level: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  xp: number;
  xpToNext: number;
  xpRemaining: number;
  attributes: Record<string, number>;
  unspent: number;
  skills: string[];
  title?: string;
  location: string;
  kills: string[];
}

export interface SettledProgression {
  xpGained: number;
  level: number;
  xp: number;
  xpToNext: number;
  leveled: boolean;
  unspent: number;
  skills: string[];
  notes: string[];
}

export interface SettledCraft {
  product: string;
  succeeded: boolean;
  reason: string;
  facility: 'forge' | 'missing-forge' | 'missing-item' | 'no-room';
}

export interface SettledObligation {
  id: string;
  respondent: string;
  subject: string;
}

export type SettledAnswerKind =
  | 'known_fact'
  | 'does_not_know'
  | 'refuses'
  | 'accepts'
  | 'declines'
  | 'conditional'
  | 'no_living_respondent';

export interface SettledAnswer {
  id: string;
  respondent: string;
  kind: SettledAnswerKind;
  subject: string;
  fact: string;
}

export interface SettledInsight {
  target: string;
  roll: number;
  dc: number;
  success: boolean;
  tell: string;
}

export interface SettledSpeech {
  addressee: string | null;
  missingRecipients: boolean;
  question: boolean;
  offer: boolean;
  obligations?: SettledObligation[];
  answers?: SettledAnswer[];
}

export interface SettledTurnRecord {
  kind: SettledTurnKind;
  actionId: string;
  actor: string;
  targets: string[];
  attempted: string;
  outcome: SettledOutcome;
  reason?: string;
  fact?: string;
  required: string[];
  pageSlots: string[];
  verb: string;
  eventOutcome: string;
  sheet?: SettledSheet;
  craft?: SettledCraft;
  speech?: SettledSpeech;
  insight?: SettledInsight;
  progression?: SettledProgression;
  secondary?: { travel?: string; encounter?: string };
}

export interface PrimaryTurnEvent {
  kind: PrimaryTurnEventKind;
  fact?: string;
}

export interface SealTurnExtras {
  priorState?: GameState;
  engineResult?: string;
  actionId?: string;
  xpGained?: number;
  progressionNotes?: string[];
}

const ATTR_KEYS = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'] as const;

export function primaryEventOwnsNarration(kind: PrimaryTurnEventKind | SettledTurnKind | undefined): boolean {
  return kind === 'system-read' || kind === 'stat-spend' || kind === 'stat-refuse' || kind === 'craft';
}

/** Every settled kind owns the packet. An unresolved `other` is still the turn's record. */
export function settledTurnOwnsPacket(kind: SettledTurnKind | undefined): boolean {
  return !!kind;
}

export function settledTurnOwnsPage(record: SettledTurnRecord | undefined): boolean {
  if (!record) return false;
  return primaryEventOwnsNarration(record.kind) || !!record.progression?.leveled || record.pageSlots.length > 0;
}

export function settledTurnRetiresOutcomeRewrite(record: SettledTurnRecord | undefined): boolean {
  if (!record) return false;
  return primaryEventOwnsNarration(record.kind)
    || !!record.progression?.leveled
    || record.kind === 'talk'
    || record.kind === 'ask'
    || record.kind === 'offer'
    || record.kind === 'insight'
    || record.kind === 'status-read'
    || record.kind === 'buy'
    || record.kind === 'mediate'
    || record.kind === 'use-item';
}

function spentStatPoints(state: GameState): number {
  return (state.character?.statAllocations ?? []).reduce(
    (n, row) => n + Object.values(row.bonus ?? {}).reduce((sum, v) => sum + (typeof v === 'number' ? v : 0), 0),
    0,
  );
}

function unspentPointsWaiting(state: GameState): number {
  const level = state.character?.level ?? 1;
  const earned = Math.max(0, level - 1);
  return Math.max(0, earned - spentStatPoints(state));
}

function skillLabel(id: string): string {
  return (id ?? '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function skillLines(state: GameState): string[] {
  const named = (state.character?.namedSkills ?? [])
    .filter((row) => (row.rank ?? row.level ?? 0) > 0)
    .map((row) => `${skillLabel(row.id)} rank ${row.rank ?? row.level ?? 0}`);
  const ranks = state.character?.skills ?? {};
  const fromMap = Object.entries(ranks)
    .filter(([, rank]) => (rank ?? 0) > 0)
    .map(([id, rank]) => `${skillLabel(id)} rank ${rank}`);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of [...named, ...fromMap]) {
    const key = line.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(line);
  }
  return out;
}

function titleOf(state: GameState): string | undefined {
  const worn = state.character?.activeTitle?.trim();
  if (worn) return worn;
  const keys = state.sandboxAwardKeys ?? [];
  if (keys.includes('title:blooded')) return 'Blooded';
  return undefined;
}

export function sheetFromState(state: GameState): SettledSheet {
  const c = state.character;
  const attrs = c?.attributes ?? {};
  const xp = c?.xp ?? 0;
  const xpToNext = c?.xpToNext ?? 0;
  const kills = state.sceneFacts?.lastKill?.name ? [state.sceneFacts.lastKill.name] : [];
  return {
    name: (c?.name ?? 'Jax').trim() || 'Jax',
    level: c?.level ?? 1,
    hp: c?.hp ?? 0,
    maxHp: c?.maxHp ?? 0,
    mp: c?.mp ?? 0,
    maxMp: c?.maxMp ?? 0,
    xp,
    xpToNext,
    xpRemaining: Math.max(0, xpToNext - xp),
    attributes: Object.fromEntries(ATTR_KEYS.map((key) => [key, attrs[key] ?? 0])),
    unspent: unspentPointsWaiting(state),
    skills: skillLines(state),
    title: titleOf(state),
    location: prosePlaceName(state),
    kills,
  };
}

export function formatSheetSlots(sheet: SettledSheet, actor: string): string[] {
  const attrs = ATTR_KEYS.map((key) => `${key} ${sheet.attributes[key] ?? 0}`).join(', ');
  const skills = sheet.skills.length ? sheet.skills.join(', ') : 'no ranked skills';
  const slots = [
    `${actor} read the System.`,
    `Level ${sheet.level}.`,
    `HP ${sheet.hp}/${sheet.maxHp}.`,
    `MP ${sheet.mp}/${sheet.maxMp}.`,
    `XP ${sheet.xp}/${sheet.xpToNext}.`,
    `${sheet.xpRemaining} XP remains.`,
    `${attrs}.`,
    `${sheet.unspent} unspent stat point${sheet.unspent === 1 ? '' : 's'}.`,
    `Skills: ${skills}.`,
  ];
  if (sheet.title) slots.push(`Title: ${sheet.title}.`);
  if (sheet.location && sheet.location.toLowerCase() !== UNDERWAY_HERE.toLowerCase()) slots.push(`Location: ${sheet.location}.`);
  if (sheet.kills.length) slots.push(`Recorded kills: ${sheet.kills.join(', ')}.`);
  return slots;
}

function defeatedNameSet(state: GameState): Set<string> {
  return new Set(
    [
      ...(state.defeatedFoes ?? []),
      state.sceneFacts?.lastKill?.outcome === 'victory' ? state.sceneFacts.lastKill.name : '',
      (state.activeEncounter?.hp ?? 1) <= 0 ? state.activeEncounter?.name : '',
    ]
      .map((name) => (name ?? '').trim().toLowerCase())
      .filter(Boolean),
  );
}

function isLivingPresentName(state: GameState, name: string): boolean {
  const key = name.trim().toLowerCase();
  if (!key) return false;
  const pc = (state.character?.name ?? '').trim().toLowerCase();
  if (pc && key === pc) return false;
  const dead = defeatedNameSet(state);
  if ([...dead].some((row) => row === key || row.includes(key) || key.includes(row))) return false;
  return true;
}

function personKey(name: string): string {
  return (name ?? '').replace(/^(?:the|a|an)\s+/i, '').trim().toLowerCase();
}

function samePerson(a: string, b: string): boolean {
  const left = personKey(a);
  const right = personKey(b);
  if (!left || !right) return false;
  return left === right || left.startsWith(`${right} `) || right.startsWith(`${left} `);
}

function liveRoadEncounter(state: GameState) {
  const enc = state.journey?.encounter;
  if (!enc || enc.escaped || enc.lost) return null;
  return enc;
}

function presentNames(state: GameState): string[] {
  const here = (state.currentLocation ?? '').trim().toLowerCase();
  const road = liveRoadEncounter(state);
  const names = [
    ...(state.sceneFacts?.present ?? []),
    ...(state.npcMemories ?? [])
      .filter((row) => {
        const loc = (row.location ?? '').trim().toLowerCase();
        return !!loc && loc === here;
      })
      .map((row) => row.npcName),
    (state.activeEncounter?.hp ?? 1) > 0 ? state.activeEncounter?.name : '',
    road?.name,
    road?.kind === 'thugs' ? 'thugs' : '',
    ...peopleHere(state),
    ...(state.companions ?? []).map((row) => row.name),
  ];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of names) {
    const name = (raw ?? '').trim();
    const key = name.toLowerCase();
    if (!name || seen.has(key) || !isLivingPresentName(state, name)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

function knownCastNames(state: GameState): string[] {
  const names = [
    ...presentNames(state),
    ...(state.npcMemories ?? []).map((row) => row.npcName),
    ...(state.companions ?? []).map((row) => row.name),
  ]
    .map((name) => (name ?? '').trim())
    .filter((name) => name.length >= 3);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of names) {
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out.sort((a, b) => b.length - a.length);
}

function namedPersonInAction(state: GameState, action: string): string | null {
  const hay = (action ?? '').toLowerCase();
  return knownCastNames(state).find((name) => hay.includes(name.toLowerCase())) ?? null;
}

function canonicalCastName(state: GameState, raw: string): string | null {
  const want = (raw ?? '').replace(/^the\s+/i, '').replace(/[?.!,].*$/, '').trim();
  if (!want) return null;
  const names = knownCastNames(state);
  const exact = names.find((name) => samePerson(name, want));
  if (exact) return exact;
  const longer = names.find((name) => personKey(name).startsWith(`${personKey(want)} `));
  if (longer) return longer;
  return names.find((name) => personKey(want).startsWith(`${personKey(name)} `)) ?? null;
}

/** Bind the speech-act addressee once. Mentioned topic names are not the respondent. */
function speechActAddressee(state: GameState, action: string): string | null {
  const text = (action ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  const patterns = [
    /^(?:ask|i ask)\s+(?:the\s+)?(.+?)(?:\s+(?:about|whether|where|what|who|why|how|if)\b.*)?$/i,
    /^(?:talk to|speak to)\s+(?:the\s+)?(.+?)(?:\s+about\b.*)?$/i,
    /\b(?:promise|tell)\s+(?:the\s+)?([A-Za-z][\w'’-]+(?:\s+[A-Za-z][\w'’-]+){0,2})\b/,
    /\bmake an offer to\s+(?:the\s+)?([A-Za-z][\w'’-]+(?:\s+[A-Za-z][\w'’-]+){0,2})\b/i,
  ];
  for (const pattern of patterns) {
    const hit = text.match(pattern)?.[1]?.trim();
    if (!hit) continue;
    const canon = canonicalCastName(state, hit);
    if (canon) return canon;
    const cleaned = hit.replace(/^the\s+/i, '').replace(/[?.!,].*$/, '').trim();
    if (/^[A-Z]/.test(cleaned) && cleaned.length >= 3) return cleaned;
  }
  if (/\boffer(?:ed)?\b/i.test(text)) {
    const recipients = [...text.matchAll(/\bto\s+(?:the\s+)?([A-Za-z][\w'’-]+(?:\s+[A-Za-z][\w'’-]+){0,2})\b/gi)];
    for (const row of recipients) {
      const canon = canonicalCastName(state, row[1] ?? '');
      if (canon) return canon;
    }
  }
  return null;
}

function namedAddressee(state: GameState, action: string, step: IntentStep | undefined): string | null {
  const chip = action.match(/^person:(.+):(talk|ask|insight|read|skill|press|agenda)$/i);
  if (chip?.[1]) {
    const id = chip[1].toLowerCase();
    const mem = (state.npcMemories ?? []).find((row) => (row.npcId ?? '').toLowerCase() === id || (row.npcId ?? '').toLowerCase().endsWith(id) || id.endsWith((row.npcId ?? '').toLowerCase()));
    if (mem?.npcName) return mem.npcName;
    const slugHit = [...presentNames(state), ...(state.npcMemories ?? []).map((row) => row.npcName)]
      .map((name) => (name ?? '').trim())
      .filter((name) => name.length >= 2)
      .sort((a, b) => b.length - a.length)
      .find((name) => {
        const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
        return slug === id || id.endsWith(slug) || id.includes(slug);
      });
    if (slugHit) return slugHit;
    return chip[1].replace(/-/g, ' ');
  }
  const spoken = speechActAddressee(state, action);
  if (spoken) return spoken;
  const meetingTalk = (action ?? '').match(/^journey:meeting:[^:]+:(?:talk|ask|parley)\b/i);
  if (meetingTalk) {
    const leader = (liveRoadEncounter(state)?.name ?? '').trim();
    if (leader && nameHere(state, leader) && isLivingPresentName(state, leader)) return leader;
  }
  const hay = (action ?? '').toLowerCase();
  const presentHit = presentNames(state)
    .slice()
    .sort((a, b) => b.length - a.length)
    .find((name) => hay.includes(name.toLowerCase()));
  if (presentHit) return presentHit;
  const named = namedPersonInAction(state, action);
  if (named) return named;
  const fromStep = (step?.addressee ?? '').trim();
  if (fromStep) {
    const longer = presentNames(state)
      .concat((state.npcMemories ?? []).map((row) => row.npcName))
      .map((name) => (name ?? '').trim())
      .filter((name) => name.length > fromStep.length && name.toLowerCase().startsWith(fromStep.toLowerCase()))
      .sort((a, b) => b.length - a.length)[0];
    return longer ?? fromStep;
  }
  const label = action.match(/^(?:talk to|ask)\s+(.+?)(?:\s+(?:about|whether|where|what|who|why|how|if)\b.*)?$/i);
  if (label?.[1]) {
    const candidate = label[1].replace(/[?.!,].*$/, '').trim();
    if (nameHere(state, candidate)) return candidate;
  }
  return (step?.target ?? '').trim() || null;
}

function nameHere(state: GameState, name: string | null | undefined): boolean {
  const want = (name ?? '').trim().toLowerCase();
  if (!want) return false;
  return presentNames(state).some((row) => samePerson(row, want));
}

function governingSteps(state: GameState, action: string, actionId?: string): IntentStep[] {
  const ctx = sheetContextFromState(state);
  const chip = chipActionPlan(actionId ?? '', ctx) ?? chipActionPlan(action, ctx);
  if (chip) {
    const person = (actionId ?? action).match(/^person:(.+):(talk|ask|insight|read|skill|press|agenda)$/i);
    if (person) {
      const who = namedAddressee(state, actionId ?? action, chip[0]);
      const insight = /^(?:insight|read|skill)$/i.test(person[2] ?? '');
      return chip.map((step) => ({ ...step, addressee: insight ? null : who, target: who }));
    }
    return chip;
  }
  return parsePlayerSteps(action, ctx).steps;
}

function specialisedActionId(state: GameState, action: string, steps: IntentStep[], fallback: string | undefined): string {
  const fight = firstFightChoiceSet(state);
  const chip = fight.chips.find((row) => row.label.toLowerCase() === action.trim().toLowerCase());
  if (chip?.actionId) return chip.actionId;
  if (fallback && !fallback.startsWith('typed:')) return fallback;
  if (steps.some((row) => row.action === 'attack')) return 'typed:attack';
  const step = steps[0];
  if (!step) return fallback || 'typed:other';
  if (step.action === 'system_read' || step.action === 'stat_spend' || step.action === 'stat_refuse' || step.action === 'craft') {
    return `typed:${step.action}`;
  }
  if (step.action === 'ask_about' || step.action === 'talk' || step.action === 'deal') return `typed:${step.action === 'deal' ? 'deal' : 'talk'}`;
  if (step.action === 'flee') return 'typed:flee';
  if (step.action === 'attack') return 'typed:attack';
  if (step.action === 'insight') return 'typed:insight';
  if (step.action === 'status_read') return 'typed:status_read';
  if (step.action === 'buy') return 'typed:buy';
  if (step.action === 'mediate') return 'typed:mediate';
  if (step.action === 'observe' || step.action === 'inspect') return `typed:${step.action === 'inspect' ? 'inspect' : 'observe'}`;
  if (step.action === 'rest' || step.action === 'use_item' || step.action === 'move' || step.action === 'persuade') {
    return `typed:${step.action}`;
  }
  if (fallback && /^exit:.+:travel$/i.test(fallback)) return fallback;
  return fallback && !/^typed:talk$/.test(fallback) ? fallback : `typed:${step.action}`;
}

function askedSubject(action: string): string {
  const text = (action ?? '').replace(/\s+/g, ' ').trim();
  if (!text || /^(?:person|typed|journey|exit|opening|first-fight):/i.test(text)) return 'the asked question';
  const about = text.match(/\b(?:about|regarding)\s+(.+)$/i)?.[1] ?? '';
  const asked = text.match(/\bask(?:s|ed)?\b[\s\S]*$/i)?.[0] ?? '';
  const pointed = text.match(/\bpoint me (?:at|to)\s+(.+)$/i)?.[1] ?? '';
  const question = text.match(/\b(?:whether|where|what|who|why|how)\b[\s\S]*$/i)?.[0] ?? '';
  let subject = (about || asked || pointed || question).replace(/[?.!]+/g, ' ').replace(/\s+/g, ' ').trim();
  subject = subject
    .replace(/^(?:ask(?:s|ed)?|about|regarding)\s+/i, '')
    .replace(/^(?!(?:What|Where|Who|Why|How|Whether|Which)\b)[A-Z][\w'’-]+(?:\s+(?!(?:What|Where|Who|Why|How|Whether|Which)\b)[A-Z][\w'’-]+){0,3}\s+/u, '')
    .replace(/^(?:about|regarding)\s+/i, '')
    .trim();
  if (!subject || /^i\s+/i.test(subject) || /^[A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+){0,3}$/u.test(subject)) {
    return 'the asked question';
  }
  return subject;
}

function conversationObligations(action: string, addressee: string | null, question: boolean, offer: boolean): SettledObligation[] {
  if (!addressee || (!question && !offer)) return [];
  return [{ id: 'q1', respondent: addressee, subject: askedSubject(action) }];
}

function npcRecord(state: GameState, name: string) {
  const want = name.trim().toLowerCase();
  return (state.npcMemories ?? []).find((row) => (row.npcName ?? '').trim().toLowerCase() === want);
}

function npcLacksAskedFact(state: GameState, who: string, action: string): boolean {
  const mem = npcRecord(state, who);
  const asked = askedSubject(action).toLowerCase();
  const words = asked.split(/[^a-z0-9]+/).filter((word) => word.length >= 4);
  return (mem?.facts ?? []).some((fact) => {
    const line = (fact ?? '').toLowerCase();
    if (!/\b(?:does not know|doesn't know|do not know|cannot say|can't say)\b/.test(line)) return false;
    return words.length === 0 || words.some((word) => line.includes(word));
  });
}

function knownFactFor(state: GameState, who: string, action: string): string | null {
  const mem = npcRecord(state, who);
  const asked = askedSubject(action).toLowerCase();
  const words = asked.split(/[^a-z0-9]+/).filter((word) => word.length >= 4);
  for (const fact of mem?.facts ?? []) {
    const line = (fact ?? '').replace(/\s+/g, ' ').trim();
    if (!line || /^Insight read:/i.test(line) || isInternalMemoryNote(line)) continue;
    if (words.some((word) => line.toLowerCase().includes(word))) return line.replace(/\.$/, '');
  }
  if (/\b(?:forge|smithy|blacksmith)\b/i.test(action)) {
    const smithy = (state.places ?? []).find((place) => {
      const name = place.name ?? '';
      const desc = place.description ?? '';
      if (/\bno\s+(?:forge|anvil|smithy)\b/i.test(desc) && !/smithy|forge/i.test(name)) return false;
      return /smithy|forge/i.test(`${name} ${desc}`);
    });
    if (smithy) return `The forge is at the ${smithy.name}`;
  }
  if (/\biron\b/i.test(action) && /\b(?:cost|price|buy|worth)\b/i.test(action)) return 'Iron costs 4 coin';
  if (/\bcoal\b/i.test(action) && /\b(?:cost|price|buy|worth)\b/i.test(action)) return 'Coal costs 2 coin';
  return null;
}

function settleConversationAnswers(
  state: GameState,
  action: string,
  addressee: string | null,
  question: boolean,
  offer: boolean,
  missing: boolean,
  extras?: SealTurnExtras,
): SettledAnswer[] {
  const subject = askedSubject(action);
  if (missing || !addressee || !isLivingPresentName(state, addressee) || !nameHere(state, addressee)) {
    if (!question && !offer) return [];
    return [{
      id: 'a1',
      respondent: addressee ?? '',
      kind: 'no_living_respondent',
      subject,
      fact: 'No living person is here to answer.',
    }];
  }
  if (isHostileName(state, addressee) && question) {
    return [{
      id: 'a1',
      respondent: addressee,
      kind: 'refuses',
      subject,
      fact: `${addressee} will not answer.`,
    }];
  }
  if (!question && !offer) return [];
  if (offer) {
    const refused = persuasionFailed(state, action);
    const terms = knownFactFor(state, addressee, action);
    const tradeDone = tradeCompletedThisTurn(state, action, extras);
    if (refused) {
      return [{
        id: 'a1',
        respondent: addressee,
        kind: 'declines',
        subject,
        fact: `${addressee} said, "I decline."`,
      }];
    }
    if (tradeDone) {
      return [{
        id: 'a1',
        respondent: addressee,
        kind: 'accepts',
        subject,
        fact: `${addressee} said, "The trade is done."`,
      }];
    }
    if (terms && !isInternalMemoryNote(terms)) {
      return [{
        id: 'a1',
        respondent: addressee,
        kind: 'conditional',
        subject,
        fact: `${addressee} said, "I will consider it, if ${terms.replace(/\.$/, '')}."`,
      }];
    }
    return [];
  }
  const known = knownFactFor(state, addressee, action);
  if (known && !isInternalMemoryNote(known)) {
    return [{
      id: 'a1',
      respondent: addressee,
      kind: 'known_fact',
      subject,
      fact: `${addressee} said, "${known}."`,
    }];
  }
  if (npcLacksAskedFact(state, addressee, action)) {
    return [{
      id: 'a1',
      respondent: addressee,
      kind: 'does_not_know',
      subject,
      fact: `${addressee} said, "I do not know."`,
    }];
  }
  return [];
}

function inventoryNamesGained(before: GameState | undefined, after: GameState): string[] {
  if (!before) return [];
  const prior = new Map<string, number>();
  for (const item of before.inventory ?? []) {
    const key = (item.name ?? '').trim().toLowerCase();
    if (!key) continue;
    prior.set(key, (prior.get(key) ?? 0) + (item.quantity ?? 1));
  }
  const gained: string[] = [];
  for (const item of after.inventory ?? []) {
    const name = (item.name ?? '').trim();
    const key = name.toLowerCase();
    if (!key) continue;
    const now = (after.inventory ?? [])
      .filter((row) => (row.name ?? '').trim().toLowerCase() === key)
      .reduce((sum, row) => sum + (row.quantity ?? 1), 0);
    if (now > (prior.get(key) ?? 0) && !gained.some((row) => row.toLowerCase() === key)) gained.push(name);
  }
  return gained;
}

function tradeCompletedThisTurn(state: GameState, action: string, extras?: SealTurnExtras): boolean {
  const result = extras?.engineResult ?? '';
  if (/trade succeeded|deal recorded|deal succeeded/i.test(result) && !/\b(?:fail|refus|declin)/i.test(result)) return true;
  if (!/\b(?:offer|trade|deal|barter)\b/i.test(action)) return false;
  const prior = extras?.priorState;
  if (!prior) return false;
  return inventoryNamesGained(prior, state).length > 0 || (state.gold ?? 0) !== (prior.gold ?? 0);
}

function insightTellFor(state: GameState, target: string): string {
  const mem = npcRecord(state, target);
  for (const raw of mem?.facts ?? []) {
    const line = (raw ?? '').trim();
    if (!line || /^Insight read:/i.test(line)) continue;
    const cleaned = stripGeneratorTags(line).replace(/\.$/, '').replace(/\binformant\b/gi, '').replace(/\s+/g, ' ').trim();
    if (!cleaned || isInternalMemoryNote(cleaned) || /^manner:/i.test(cleaned) || /^(?:addressed|informant|neutral)$/i.test(cleaned)) continue;
    return cleaned;
  }
  const tells = [
    `${target} glanced once at the nearest exit`,
    `${target} held the pause a beat longer`,
    `${target} kept both hands still`,
    `${target} shifted weight and watched the door`,
  ];
  return tells[Math.abs(state.turn ?? 0) % tells.length]!;
}

function skillSlot(line: string): string {
  const match = (line ?? '').trim().match(/^([A-Za-z][\w'-]*)\s+rank\s+(\d+)/i);
  if (!match) return (line ?? '').replace(/\.$/, '').trim();
  const raw = match[1] ?? '';
  return `${skillLabel(raw)} rank ${match[2]}`;
}

function formatLevelSlots(progression: SettledProgression, sheet: SettledSheet): string[] {
  const skills = progression.skills
    .filter((line) => /athletics/i.test(line))
    .map((line) => `${skillSlot(line)}.`);
  return [
    `Level ${progression.level}.`,
    `XP ${progression.xp}/${progression.xpToNext}.`,
    `HP ${sheet.hp}/${sheet.maxHp}.`,
    `${progression.unspent} unspent stat point${progression.unspent === 1 ? '' : 's'}.`,
    ...skills,
  ].filter(Boolean);
}

function retrospectiveRecord(state: GameState, actor: string, action: string): string {
  const bag = (state.inventory ?? []).map((row) => row.name).filter(Boolean).slice(0, 4).join(', ') || 'nothing carried';
  const made = (state.inventory ?? [])
    .filter((row) => /\b(?:nail|horseshoe|blade|knife|forged|smith)/i.test(row.name))
    .map((row) => row.name);
  const forged = ((state as GameState & { craftBook?: { forged?: string[] } }).craftBook?.forged ?? []).filter(Boolean);
  const teacher = (state.npcMemories ?? []).find((row) => /taught|smith|forge/i.test((row.facts ?? []).join(' ')));
  const forge = (state.npcMemories ?? []).flatMap((row) => row.facts ?? []).find((line) => /forge|smithy/i.test(line))
    ?? ((state.places ?? []).find((row) => /forge|smithy/i.test(`${row.name} ${row.description}`))?.name ?? '');
  const met = (state.npcMemories ?? []).filter((row) => row.met).map((row) => row.npcName).filter(Boolean).slice(0, 4);
  const allies = (state.companions ?? []).map((row) => row.name).filter(Boolean);
  const regardName = action.match(/\bhow\s+([A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)?)\s+regards?\s+me\b/)?.[1] ?? '';
  const regard = regardName
    ? `${regardName} regards ${actor} as ${dispositionOf(state, regardName)}.`
    : '';
  const smith = skillLines(state).find((line) => /smith/i.test(line)) ?? 'Blacksmithing rank 0';
  const bits = [
    `${actor} checked the record.`,
    forge ? `Forge: ${String(forge).replace(/\.$/, '')}.` : '',
    teacher ? `Teacher: ${teacher.npcName}.` : '',
    state.engineMode === 'dnd' ? '' : `Smithing: ${smith}.`,
    made.length || forged.length ? `Made: ${[...forged, ...made].join(', ')}.` : 'Made: nothing recorded.',
    met.length ? `Met: ${met.join(', ')}.` : '',
    allies.length ? `Allies: ${allies.join(', ')}.` : '',
    regard,
    `Gold: ${state.gold ?? 0}.`,
    `Carried ${bag}.`,
  ].filter(Boolean);
  return bits.join(' ').replace(/(Made: nothing recorded\.\s*){2,}/g, 'Made: nothing recorded. ');
}

function dispositionOf(state: GameState, name: string): string {
  const want = name.trim().toLowerCase();
  const mem = (state.npcMemories ?? []).find((row) => (row.npcName ?? '').trim().toLowerCase() === want);
  return (mem?.disposition ?? mem?.attitude ?? 'neutral').toString();
}

function isCompanionName(state: GameState, name: string): boolean {
  const want = name.trim().toLowerCase();
  return (state.companions ?? []).some((row) => (row.name ?? '').trim().toLowerCase() === want);
}

function isHostileName(state: GameState, name: string): boolean {
  const want = name.trim().toLowerCase();
  if (!want) return false;
  const encounter = (state.activeEncounter?.name ?? '').trim();
  if (encounter && samePerson(encounter, name)) return true;
  const road = liveRoadEncounter(state);
  if (road && (road.kind === 'thugs' || road.kind === 'monster' || road.kind === 'undead' || road.kind === 'villain' || road.dangerous)) {
    if (road.name && samePerson(road.name, name)) return true;
    if (road.kind === 'thugs' && /\bthugs?\b/i.test(name)) return true;
  }
  if (dispositionOf(state, name) === 'hostile') return true;
  if ((state.npcMemories ?? []).some((row) => samePerson(row.npcName ?? '', name) && (row.disposition ?? row.attitude) === 'hostile')) return true;
  return /\b(?:thugs?|bandits?|raiders?|brigands?|cutthroats?|wardens?|foes?|enem(?:y|ies))\b/i.test(name);
}

function hostileNames(state: GameState): string[] {
  const names: string[] = [];
  const encounter = (state.activeEncounter?.name ?? '').trim();
  if (encounter && (state.activeEncounter?.hp ?? 1) > 0) names.push(encounter);
  const road = liveRoadEncounter(state);
  if (road && (road.kind === 'thugs' || road.dangerous || road.kind === 'monster' || road.kind === 'undead' || road.kind === 'villain')) {
    const label = (road.name ?? '').trim() || (road.kind === 'thugs' ? 'thugs' : '');
    if (label && !names.some((row) => samePerson(row, label))) names.push(label);
    if (road.kind === 'thugs' && !names.some((row) => /\bthugs?\b/i.test(row))) names.push('thugs');
  }
  for (const name of presentNames(state)) {
    if (isHostileName(state, name) && isLivingPresentName(state, name) && !names.some((row) => samePerson(row, name))) names.push(name);
  }
  return names.filter((name) => isLivingPresentName(state, name) || /\bthugs?\b/i.test(name));
}

function namedAttackTarget(action: string): string | null {
  const match = (action ?? '').match(/\b(?:attack|strike|hit|swing(?:\s+at)?|fight)\s+(?:the\s+)?(.+)$/i);
  const raw = (match?.[1] ?? '').replace(/[.!?]+$/, '').trim();
  if (!raw || /^(?:nearest foe|them|him|her|it|foe|enemy)$/i.test(raw)) return null;
  return raw;
}

function persuasionFailed(state: GameState, action: string): boolean {
  const check = state.lastCheckResult;
  if (!check || check.outcome !== 'failure') return false;
  const label = `${check.label ?? ''} ${check.spec?.skill ?? ''}`;
  return /persuasion|social|influence/i.test(label) || /\b(?:persuade|convince)\b/i.test(action);
}

function craftReceipt(state: GameState): SettledCraft | undefined {
  const attempt = state.craftAttempt;
  if (!attempt) return undefined;
  const product = (attempt.itemName ?? 'the piece').trim() || 'the piece';
  if (attempt.succeeded) {
    return { product, succeeded: true, reason: `${product} was forged.`, facility: 'forge' };
  }
  if (!roomHasForge(state)) {
    return {
      product,
      succeeded: false,
      reason: `No ${product} was forged. There is no forge here.`,
      facility: 'missing-forge',
    };
  }
  const held = (state.inventory ?? []).some((item) => (item.name ?? '').toLowerCase().includes(product.toLowerCase()));
  if (!held && /\b(?:repair|mend|sharpen)\b/i.test(product)) {
    return {
      product,
      succeeded: false,
      reason: `The repair did not happen. Nothing held could be repaired.`,
      facility: 'missing-item',
    };
  }
  return {
    product,
    succeeded: false,
    reason: `No ${product} was forged. The bag had no room.`,
    facility: 'no-room',
  };
}

function spendFact(prior: GameState | undefined, state: GameState): { kind: 'stat-spend' | 'stat-refuse'; fact: string } | null {
  const before = prior?.character?.attributes;
  const after = state.character?.attributes;
  if (prior && before && after && spentStatPoints(state) > spentStatPoints(prior)) {
    const bits = ATTR_KEYS
      .filter((key) => (after[key] ?? 0) > (before[key] ?? 0))
      .map((key) => `${({ STR: 'Strength', DEX: 'Dexterity', CON: 'Constitution', INT: 'Intelligence', WIS: 'Wisdom', CHA: 'Charisma' } as Record<string, string>)[key] ?? key} from ${before[key]} to ${after[key]}`);
    if (!bits.length) return null;
    const left = unspentPointsWaiting(state);
    const tail = left > 0
      ? ` ${left} unspent stat point${left === 1 ? '' : 's'} remain${left === 1 ? 's' : ''}.`
      : ' 0 unspent stat points remain.';
    const actor = (state.character?.name ?? 'Jax').trim() || 'Jax';
    return { kind: 'stat-spend', fact: `${actor} raised ${bits.join(', ')}.${tail}` };
  }
  return null;
}

function progressionOf(state: GameState, extras?: SealTurnExtras): SettledProgression | undefined {
  const prior = extras?.priorState;
  const level = state.character?.level ?? 1;
  const before = prior?.character?.level ?? level;
  const gained = extras?.xpGained ?? Math.max(0, (state.character?.xp ?? 0) - (prior?.character?.xp ?? state.character?.xp ?? 0));
  const leveled = level > before;
  if (!leveled && !(extras?.xpGained) && !(extras?.progressionNotes?.length)) return undefined;
  return {
    xpGained: extras?.xpGained ?? gained,
    level,
    xp: state.character?.xp ?? 0,
    xpToNext: state.character?.xpToNext ?? 0,
    leveled,
    unspent: unspentPointsWaiting(state),
    skills: skillLines(state),
    notes: extras?.progressionNotes ?? [],
  };
}

/** Seal the turn from resolver receipts and the already-parsed steps. */
export function sealSettledTurn(state: GameState, action: string, extras?: SealTurnExtras): SettledTurnRecord {
  const steps = governingSteps(state, action, extras?.actionId);
  const actor = (state.character?.name ?? 'Jax').trim() || 'Jax';
  const sheet = sheetFromState(state);
  const progression = progressionOf(state, extras);
  const actionId = specialisedActionId(state, action, steps, extras?.actionId);
  const spendSteps = steps.some((step) => step.action === 'stat_spend' || step.action === 'stat_refuse');
  const readSteps = steps.some((step) => step.action === 'system_read');
  const craftSteps = state.engineMode !== 'litrpg' && steps.some((step) => step.action === 'craft');
  const speechStep = steps.find((step) =>
    step.action === 'talk' || step.action === 'ask_about' || step.action === 'deal' || step.action === 'persuade',
  );
  const offer = steps.some((step) => step.action === 'deal');
  const flee = steps.some((step) => step.action === 'flee');
  const pushDeeper = /\b(?:push|go|press)\s+deeper\b/i.test(action) && !/\b(?:attack|strike|hit|swing|fight)\b/i.test(action);
  const shoutedChallenge = /\bchallenge\b/i.test(action) && !hostileNames(state).length && !/\b(?:attack|strike|hit|swing|fight)\b/i.test(action);
  const attack = !flee && !pushDeeper && !shoutedChallenge && steps.some((step) => step.action === 'attack');
  const travel = steps.some((step) => step.action === 'move');
  const restStep = steps.some((step) => step.action === 'rest');
  const chipTravel = /^exit:.+:travel$/i.test(extras?.actionId ?? '');
  const useItem = steps.some((step) => step.action === 'use_item');
  const heal = !useItem && steps.some((step) => step.action === 'heal');
  const insightStep = steps.find((step) => step.action === 'insight');
  const statusStep = steps.some((step) => step.action === 'status_read');
  const buyStep = steps.some((step) => step.action === 'buy');
  const mediateStep = steps.some((step) => step.action === 'mediate');
  const observe = steps.some((step) => step.action === 'inspect' || step.action === 'observe' || step.action === 'system_read');

  const base = {
    actor,
    attempted: action,
    actionId,
    progression,
    secondary: {
      travel: state.currentLocation && extras?.priorState?.currentLocation && state.currentLocation !== extras.priorState.currentLocation
        ? `${extras.priorState.currentLocation} → ${state.currentLocation}`
        : undefined,
      encounter: state.activeEncounter?.name,
    },
  };

  if (state.engineMode === 'litrpg' && spendSteps) {
    const spent = spendFact(extras?.priorState, state);
    const refused = !spent && unspentPointsWaiting(state) <= 0;
    const kind = spent?.kind ?? (refused ? 'stat-refuse' : 'stat-spend');
    const fact = spent?.fact ?? (refused ? 'No unspent stat points remain.' : extras?.engineResult);
    const slots = [
      ...(kind === 'stat-refuse'
        ? [`${actor} tried to spend a stat point.`, 'No unspent stat points remain.']
        : [fact ?? `${actor} spent a stat point.`]),
      ...formatSheetSlots(sheet, actor),
    ];
    return {
      ...base,
      kind,
      targets: [],
      outcome: kind === 'stat-refuse' ? 'refusal' : 'success',
      reason: fact,
      fact,
      required: slots,
      pageSlots: slots,
      verb: kind === 'stat-refuse' ? 'refused' : 'spent',
      eventOutcome: kind === 'stat-refuse' ? 'blocked' : 'used',
      sheet,
    };
  }

  const ascent = /\bclimb\b/i.test(action) && !/\blook back\b/i.test(action);
  if (ascent) {
    const fact = `${actor} climbed toward the next floor, ready for the Floor Warden.`;
    return {
      ...base,
      actionId: base.actionId.startsWith('typed:') ? 'typed:move' : base.actionId,
      kind: 'travel',
      targets: ['next floor'],
      outcome: 'success',
      fact,
      required: [fact],
      pageSlots: [fact],
      verb: 'traveled',
      eventOutcome: 'resolved',
    };
  }

  if (pushDeeper || (shoutedChallenge && !speechStep)) {
    const fact = pushDeeper ? `${actor} pushed deeper.` : `${actor} called out, and no hostile answered.`;
    return {
      ...base,
      kind: 'other',
      targets: [],
      outcome: 'success',
      fact,
      required: [fact],
      pageSlots: [],
      verb: 'moved',
      eventOutcome: 'resolved',
    };
  }

  if ((chipTravel || travel) && !(readSteps && state.engineMode === 'litrpg')) {
    const plannedRaw = (steps.find((step) => step.action === 'move')?.destination ?? '').trim();
    const planned = namedTravelDestination(state, plannedRaw);
    const journeyTo = namedTravelDestination(state, (state.journey?.to ?? '').trim());
    const rawDest = planned && journeyTo && planned.toLowerCase() !== journeyTo.toLowerCase() && !journeyTo.toLowerCase().includes(planned.toLowerCase())
      ? planned
      : (journeyTo || planned);
    const dest = rawDest && rawDest.toLowerCase() !== UNDERWAY_HERE.toLowerCase() && !isRoadLabel(rawDest)
      ? rawDest
      : namedTravelDestination(state, (state.journey?.to ?? '').trim())
        || namedTravelDestination(state, (state.journey?.from ?? state.journey?.origin ?? '').trim());
    const setOut = !!state.journey && (state.journey.legsDone ?? 0) < (state.journey.legsTotal ?? 0) && (!planned || planned.toLowerCase() === journeyTo.toLowerCase());
    const fact = dest
      ? (setOut
        ? `${actor} set out toward ${dest}. ${dest} is still ahead.`
        : `${actor} traveled toward ${dest}.`)
      : `${actor} traveled.`;
    return {
      ...base,
      actionId: extras?.actionId && /^exit:.+:travel$/i.test(extras.actionId) ? extras.actionId : (base.actionId.startsWith('typed:') ? 'typed:move' : base.actionId),
      kind: 'travel',
      targets: dest ? [dest] : [],
      outcome: 'success',
      fact,
      required: [fact],
      pageSlots: [],
      verb: 'traveled',
      eventOutcome: setOut ? 'resolved' : 'arrived',
    };
  }

  if (readSteps && state.engineMode === 'litrpg') {
    const slots = formatSheetSlots(sheet, actor);
    return {
      ...base,
      kind: 'system-read',
      targets: [],
      outcome: 'success',
      fact: slots.join(' '),
      required: slots,
      pageSlots: slots,
      verb: 'read',
      eventOutcome: 'inspected',
      sheet,
    };
  }

  if (craftSteps) {
    const receipt = state.craftAttempt?.source === 'craft' && state.craftAttempt.turn === (state.turn ?? 0)
      ? craftReceipt(state)
      : undefined;
    const product = (steps.find((step) => step.action === 'craft')?.target ?? 'the piece').trim() || 'the piece';
    const repair = /\b(?:repair|mend|sharpen)\b/i.test(action);
    const craft = receipt ?? {
      product,
      succeeded: false,
      reason: !roomHasForge(state)
        ? `No ${product} was ${repair ? 'repaired' : 'forged'}. There is no forge here.`
        : repair
          ? 'The repair did not happen. Nothing held could be repaired.'
          : `No ${product} was forged.`,
      facility: !roomHasForge(state) ? 'missing-forge' as const : repair ? 'missing-item' as const : 'missing-forge' as const,
    };
    const slots = craft.succeeded
      ? [`${craft.product} was forged.`]
      : [`No ${craft.product} was forged.`, craft.reason];
    return {
      ...base,
      kind: 'craft',
      targets: [craft.product],
      outcome: craft.succeeded ? 'success' : 'failure',
      reason: craft.reason,
      fact: craft.reason,
      required: slots,
      pageSlots: slots,
      verb: craft.succeeded ? 'forged' : 'failed',
      eventOutcome: craft.succeeded ? 'used' : 'blocked',
      craft,
    };
  }

  const fightResult = extras?.engineResult ?? '';
  const lastKill = state.sceneFacts?.lastKill;
  const foughtThisTurn = (lastKill?.turn === (state.turn ?? 0) && (lastKill.outcome === 'victory' || lastKill.outcome === 'defeat'))
    || /\b(?:Fight:|VICTORY|DEFEAT)\b/i.test(fightResult);
  if (foughtThisTurn && (speechStep || /\bparley\b/i.test(action)) && !attack) {
    const foe = (lastKill?.name
      || extras?.priorState?.activeEncounter?.name
      || state.activeEncounter?.name
      || hostileNames(extras?.priorState ?? state)[0]
      || 'the hostile').trim();
    const won = lastKill?.outcome === 'victory' || /\bVICTORY\b/i.test(fightResult);
    const lost = lastKill?.outcome === 'defeat' || /\bDEFEAT\b/i.test(fightResult);
    const fact = won
      ? `${actor} won the fight against ${foe}.`
      : lost
        ? ((state.lifelineFact ?? '').trim() || `${actor} lost the fight against ${foe}.`)
        : `${actor} fought ${foe}.`;
    return {
      ...base,
      kind: 'attack',
      targets: [foe],
      outcome: won ? 'success' : 'failure',
      fact,
      required: [fact],
      pageSlots: [fact],
      verb: 'attacked',
      eventOutcome: won ? 'hit' : 'missed',
    };
  }

  if (attack) {
    const lostThisTurn = lastKill?.turn === (state.turn ?? 0) && lastKill.outcome === 'defeat';
    if (lostThisTurn) {
      const foe = (lastKill?.name ?? 'the hostile').trim();
      const fact = (state.lifelineFact ?? '').trim() || `${actor} lost the fight against ${foe} on ${prosePlaceName(state)}.`;
      return {
        ...base,
        kind: 'attack',
        targets: [foe],
        outcome: 'failure',
        fact,
        required: [fact],
        pageSlots: [fact],
        verb: 'attacked',
        eventOutcome: 'missed',
      };
    }
    const named = namedAttackTarget(action);
    const namedHere = named && nameHere(state, named) ? presentNames(state).find((row) => row.toLowerCase() === named.toLowerCase() || row.toLowerCase().includes(named.toLowerCase()) || named.toLowerCase().includes(row.toLowerCase())) ?? named : named;
    const friendlyNamed = !!namedHere && !isHostileName(state, namedHere) && (isCompanionName(state, namedHere) || nameHere(state, namedHere));
    const hostiles = hostileNames(state);
    const killThisTurn = state.sceneFacts?.lastKill?.turn === (state.turn ?? 0)
      && state.sceneFacts?.lastKill?.outcome === 'victory';
    if (friendlyNamed && namedHere) {
      const fact = `${namedHere} is a companion, not a hostile. The swing does not land.`;
      return {
        ...base,
        kind: 'attack',
        targets: [namedHere],
        outcome: 'refusal',
        reason: fact,
        fact,
        required: [fact],
        pageSlots: [fact],
        verb: 'attacked',
        eventOutcome: 'blocked',
      };
    }
    if (!hostiles.length && !killThisTurn) {
      const fact = 'No hostile is here. The attack does not land.';
      return {
        ...base,
        kind: 'attack',
        targets: [],
        outcome: 'failure',
        reason: fact,
        fact,
        required: [fact],
        pageSlots: [fact],
        verb: 'attacked',
        eventOutcome: 'missed',
      };
    }
    return {
      ...base,
      kind: 'attack',
      targets: [hostiles[0]!],
      outcome: 'success',
      verb: 'attacked',
      eventOutcome: 'hit',
      required: [],
      pageSlots: [],
    };
  }

  if (useItem || restStep || heal) {
    const consumed = extras?.priorState
      ? (extras.priorState.inventory ?? []).find((item) => {
        const after = (state.inventory ?? []).find((row) => row.id === item.id);
        return (after?.quantity ?? 0) < (item.quantity ?? 1);
      })
      : undefined;
    if (useItem && extras?.priorState && !consumed) {
      const hp = state.character?.hp ?? 0;
      const maxHp = state.character?.maxHp ?? hp;
      const draught = (state.inventory ?? []).find((row) => /draught|potion|healing/i.test(row.name ?? '') && (row.quantity ?? 0) > 0);
      const fact = hp >= maxHp && draught
        ? `${actor} is already at full HP (${hp}/${maxHp}) and saved the ${draught.name}.`
        : `${actor} did not use an item.`;
      return {
        ...base,
        kind: 'use-item',
        targets: draught ? [draught.name] : [],
        outcome: 'failure',
        fact,
        required: [fact],
        pageSlots: [fact],
        verb: 'used',
        eventOutcome: 'blocked',
      };
    }
    const kind: SettledTurnKind = useItem ? 'use-item' : heal ? 'heal' : 'rest';
    const hp = state.character?.hp ?? 0;
    const maxHp = state.character?.maxHp ?? hp;
    const left = consumed
      ? (state.inventory ?? []).find((row) => row.id === consumed.id)?.quantity ?? 0
      : 0;
    const fact = kind === 'rest'
      ? `${actor} rested. HP ${hp}/${maxHp}.`
      : consumed
        ? `${actor} used ${consumed.name}. HP ${hp}/${maxHp}. ${left} left.`
        : extras?.priorState
          ? `${actor} did not use an item. HP ${hp}/${maxHp}.`
          : `${actor} attempted to use an item.`;
    return {
      ...base,
      kind,
      targets: [],
      outcome: 'success',
      fact,
      required: [fact],
      pageSlots: [],
      verb: 'used',
      eventOutcome: 'used',
    };
  }

  if (insightStep) {
    const target = (insightStep.target ?? namedPersonInAction(state, action) ?? '').trim();
    const check = state.lastCheckResult;
    const success = check ? check.outcome === 'success' : false;
    const tell = success && target ? insightTellFor(state, target) : '';
    const fact = !target
      ? `${actor} had no living person to read.`
      : success
        ? `${actor} read ${target}. ${tell}.`
        : `${target} gave nothing away.`;
    return {
      ...base,
      kind: 'insight',
      targets: target ? [target] : [],
      outcome: success ? 'success' : 'failure',
      fact,
      required: [fact],
      pageSlots: [fact],
      verb: 'inspected',
      eventOutcome: 'inspected',
      insight: {
        target,
        roll: check?.total ?? 0,
        dc: check?.dc ?? 0,
        success,
        tell,
      },
    };
  }

  if (statusStep && !speechStep) {
    const record = retrospectiveRecord(state, actor, action);
    const regardName = action.match(/\bhow\s+([A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)?)\s+regards?\s+me\b/)?.[1]
      ?? namedPersonInAction(state, action)
      ?? '';
    const presentNamed = !!(regardName && nameHere(state, regardName) && isLivingPresentName(state, regardName));
    const fact = record;
    return {
      ...base,
      kind: state.engineMode === 'litrpg' && readSteps ? 'system-read' : 'status-read',
      targets: regardName ? [regardName] : [],
      outcome: 'success',
      fact,
      required: [record],
      pageSlots: [record],
      verb: 'read',
      eventOutcome: 'inspected',
      speech: presentNamed
        ? {
            addressee: regardName,
            missingRecipients: false,
            question: true,
            offer: false,
            obligations: conversationObligations(action, regardName, true, false),
            answers: [],
          }
        : undefined,
    };
  }

  if (buyStep) {
    const namedItems = [...action.matchAll(/\b(?:buy|purchase)\s+(?:the\s+)?([a-z][\w'-]+)/gi)].map((row) => row[1] ?? '');
    if (/\biron\b/i.test(action) && !namedItems.some((row) => /iron/i.test(row))) namedItems.push('iron');
    if (/\bcoal\b/i.test(action) && !namedItems.some((row) => /coal/i.test(row))) namedItems.push('coal');
    const stepTarget = (steps.find((step) => step.action === 'buy')?.target ?? '').trim();
    const items = [...new Set(namedItems.map((row) => row.trim()).filter(Boolean))];
    const item = (items[0] || ((state.inventory ?? []).some((row) => row.name.toLowerCase() === stepTarget.toLowerCase()) ? stepTarget : '')).trim();
    const priceCoins = items.reduce((sum, row) => sum + (/\biron\b/i.test(row) ? 4 : /\bcoal\b/i.test(row) ? 2 : 0), 0)
      || (/\biron\b/i.test(item) ? 4 : /\bcoal\b/i.test(item) ? 2 : 0);
    const price = priceCoins ? `${priceCoins} coin` : '';
    const label = items.length ? items.join(' and ') : item;
    const beforeGold = extras?.priorState?.gold ?? state.gold ?? 0;
    const afterGold = state.gold ?? 0;
    const gained = !!item && (state.inventory ?? []).some((row) => row.name.toLowerCase().includes(item.toLowerCase())
      && (row.quantity ?? 1) > ((extras?.priorState?.inventory ?? []).find((prev) => prev.id === row.id)?.quantity ?? 0));
    const paid = !!extras?.priorState && priceCoins > 0 && beforeGold >= priceCoins && afterGold === beforeGold - priceCoins;
    const bought = !!item && !!price && paid && gained;
    const fact = bought
      ? `${actor} bought ${label} for ${price}.`
      : label && price
        ? `${actor} did not buy ${label}. The price is ${price}, and ${actor} has ${state.gold ?? 0} gold.`
        : label
          ? `${actor} asked to buy ${label}. No price was settled.`
          : `${actor} named no item and no price. The purchase did not happen.`;
    return {
      ...base,
      kind: 'buy',
      targets: items.length ? items : item ? [item] : [],
      outcome: bought ? 'success' : 'failure',
      fact,
      required: [fact],
      pageSlots: [fact],
      verb: 'used',
      eventOutcome: bought ? 'used' : 'blocked',
    };
  }

  if (mediateStep) {
    const parties = presentNames(state).slice(0, 2);
    const fact = parties.length >= 2
      ? `${actor} mediated between ${parties[0]} and ${parties[1]}.`
      : `${actor} tried to mediate. Two living parties were not both here.`;
    return {
      ...base,
      kind: 'mediate',
      targets: parties,
      outcome: parties.length >= 2 ? 'success' : 'failure',
      fact,
      required: [fact],
      pageSlots: [fact],
      verb: 'spoke',
      eventOutcome: 'spoke',
    };
  }

  if (observe && !speechStep) {
    const foes = hostileNames(state);
    const others = presentNames(state).filter((name) => !foes.some((foe) => samePerson(foe, name)));
    const seen = [...others, ...foes].filter(Boolean);
    const fact = foes.length
      ? `${actor} looked around ${prosePlaceName(state)}. ${seen.join(', ')} ${seen.length === 1 ? 'is' : 'are'} still here.`
      : `${actor} looked around ${prosePlaceName(state)}.`;
    return {
      ...base,
      kind: state.engineMode === 'litrpg' && steps.some((step) => step.action === 'system_read') ? 'system-read' : 'observe',
      targets: foes,
      outcome: 'success',
      fact,
      required: foes.length ? [fact] : [],
      pageSlots: foes.length ? [fact] : [],
      verb: 'inspected',
      eventOutcome: 'inspected',
    };
  }

  if (offer || speechStep) {
    const namedRaw = namedAddressee(state, action, speechStep);
    const named = namedRaw && namedRaw.trim().toLowerCase() !== actor.toLowerCase() ? namedRaw : null;
    const here = named ? nameHere(state, named) && isLivingPresentName(state, named) : presentNames(state).length > 0;
    const missing = !here;
    const kind: SettledTurnKind = offer ? 'offer' : speechStep?.action === 'ask_about' || /\b(?:ask|where|whether|what|point me)\b/i.test(action) ? 'ask' : 'talk';
    const addressee = missing ? null : (named ?? (presentNames(state).length === 1 ? presentNames(state)[0] : null));
    const bound = addressee && addressee.trim().toLowerCase() !== actor.toLowerCase() ? addressee : null;
    const question = kind === 'ask' || /\b(?:ask|where|whether|what|how|who|why|point me|worth|about)\b/i.test(action);
    const obligations = conversationObligations(action, bound, question, offer);
    const tradeDone = offer && tradeCompletedThisTurn(state, action, extras);
    const answers = settleConversationAnswers(state, action, bound, question || offer, offer, missing || !bound, extras);
    const gained = extras?.priorState ? inventoryNamesGained(extras.priorState, state) : [];
    const answerSlots = answers.map((row) => row.fact);
    const villagersOffer = /\bvillagers?\b/i.test(action);
    const offerTopic = /\bherbalist\b/i.test(action) ? ' to find the herbalist' : '';
    const tradeFact = tradeDone && bound
      ? `${actor} traded with ${bound}${gained.length ? ` for ${gained.join(', ')}` : ''}.`
      : '';
    const factSlots = missing || !bound
      ? [
          villagersOffer
            ? `No villagers are here. Nobody is present to receive the offer${offerTopic}.`
            : `${named ?? 'The recipient'} is not here. Nobody is present to receive the offer${offerTopic}.`,
          ...answerSlots,
        ]
      : [
          ...(tradeFact ? [tradeFact] : []),
          ...(answerSlots.filter(Boolean)),
        ];
    const refused = !missing && persuasionFailed(state, action);
    const pageFacts = factSlots;
    return {
      ...base,
      kind,
      targets: bound ? [bound] : named ? [named] : [],
      outcome: missing || !bound ? 'failure' : refused ? 'refusal' : 'success',
      reason: missing || !bound ? 'No recipients are present.' : refused ? 'The persuasion was refused.' : undefined,
      fact: refused
        ? `${bound ?? 'The person here'} refused.`
        : factSlots.join(' '),
      required: pageFacts,
      pageSlots: pageFacts,
      verb: refused ? 'refused' : 'spoke',
      eventOutcome: 'spoke',
      speech: {
        addressee: bound,
        missingRecipients: missing || !bound,
        question,
        offer,
        obligations,
        answers,
      },
    };
  }

  const lootSearch = steps.some((step) => step.action === 'search' || step.action === 'take')
    && /\b(?:loot|body|corpse|remains)\b/i.test(action);
  const lootGained = extras?.priorState ? inventoryNamesGained(extras.priorState, state) : [];
  const lootGold = extras?.priorState ? Math.max(0, (state.gold ?? 0) - (extras.priorState.gold ?? 0)) : 0;
  if (lootSearch && (lootGained.length || lootGold)) {
    const names = [...lootGained, lootGold ? `${lootGold} coin` : ''].filter(Boolean);
    const fact = `${actor} took ${names.join(', ')}.`;
    return {
      ...base,
      kind: 'other',
      targets: names,
      outcome: 'success',
      fact,
      required: [fact],
      pageSlots: [fact],
      verb: 'took',
      eventOutcome: 'resolved',
    };
  }

  const takeStep = steps.find((step) => step.action === 'take');
  if (takeStep) {
    const raw = (takeStep.target ?? takeStep.clause ?? action).replace(/^(?:i\s+)?(?:take|loot|pick up)\s+(?:the\s+)?/i, '').trim() || 'item';
    const held = (state.inventory ?? []).some((row) => (row.name ?? '').toLowerCase().includes(raw.toLowerCase()));
    const fact = held ? `${actor} already held the ${raw}.` : `No ${raw} was there to take.`;
    return {
      ...base,
      kind: 'other',
      targets: [raw],
      outcome: held ? 'success' : 'failure',
      fact,
      required: [fact],
      pageSlots: [fact],
      verb: 'took',
      eventOutcome: held ? 'resolved' : 'blocked',
    };
  }

  if (flee) {
    const result = extras?.engineResult ?? '';
    const escaped = result.match(/ESCAPED from (.+?)(?: after|\.|$)/i)?.[1]?.trim()
      || result.match(/broke away from (.+?) and got clear/i)?.[1]?.trim()
      || '';
    const failed = /\b(?:flee failed|escape failed|failed flee)\b/i.test(result)
      || (!escaped && /\b(?:VICTORY|DEFEAT)\b/i.test(result));
    const foe = (escaped
      || extras?.priorState?.activeEncounter?.name
      || state.activeEncounter?.name
      || extras?.priorState?.journey?.encounter?.name
      || liveRoadEncounter(state)?.name
      || hostileNames(extras?.priorState ?? state)[0]
      || '').trim();
    if (failed) {
      const won = /\bVICTORY\b/i.test(result);
      const levelSlots = progression?.leveled ? formatLevelSlots(progression, sheet) : [];
      const fact = [
        foe
          ? `${actor} tried to flee from ${foe}. The escape failed, and the fight continued.`
          : `${actor} tried to flee. The escape failed, and the fight continued.`,
        won && foe ? `${actor} won the fight against ${foe}.` : '',
        ...levelSlots,
      ].filter(Boolean).join(' ');
      return {
        ...base,
        kind: 'flee',
        targets: foe ? [foe] : [],
        outcome: 'failure',
        fact,
        required: [fact],
        pageSlots: [fact],
        verb: won ? 'attacked' : 'fled',
        eventOutcome: won ? 'hit' : 'blocked',
      };
    }
    const fact = foe
      ? `${actor} fled from ${foe}.`
      : `${actor} fled.`;
    return {
      ...base,
      kind: 'flee',
      targets: foe ? [foe] : [],
      outcome: 'success',
      fact,
      required: [fact],
      pageSlots: [fact],
      verb: 'fled',
      eventOutcome: 'resolved',
    };
  }

  const levelSlots = progression?.leveled ? formatLevelSlots(progression, sheet) : [];

  return {
    ...base,
    kind: 'other',
    targets: [],
    outcome: 'success',
    verb: 'used',
    eventOutcome: 'resolved',
    required: levelSlots,
    pageSlots: levelSlots,
    fact: levelSlots.join(' ') || (hostileNames(state).length
      ? `${actor} held still. ${hostileNames(state).join(', ')} ${hostileNames(state).length === 1 ? 'is' : 'are'} still here.`
      : `${actor} waited on ${prosePlaceName(state)}.`),
  };
}

/** Projection kept so older packet readers still see the primary kind. */
export function choosePrimaryTurnEvent(
  state: GameState,
  action: string,
  extras?: SealTurnExtras,
): PrimaryTurnEvent {
  const sealed = sealSettledTurn(state, action, extras);
  if (sealed.kind === 'system-read' || sealed.kind === 'stat-spend' || sealed.kind === 'stat-refuse' || sealed.kind === 'craft') {
    return { kind: sealed.kind, fact: sealed.fact };
  }
  return { kind: 'other', fact: sealed.fact };
}

export function isTypedSystemRead(state: GameState, action: string): boolean {
  return governingSteps(state, action).some((step) => step.action === 'system_read')
    && !governingSteps(state, action).some((step) => step.action === 'stat_spend' || step.action === 'stat_refuse');
}

function systemReadoutBlock(record: SettledTurnRecord): string {
  if (record.kind !== 'system-read' && record.kind !== 'stat-spend' && record.kind !== 'stat-refuse') return '';
  return (record.pageSlots ?? []).join(' ').replace(/\s+/g, ' ').trim();
}

function requiredPageParts(record: SettledTurnRecord): string[] {
  const answers = (record.speech?.answers ?? []).map((row) => row.fact).filter(Boolean);
  const mechanical = (record.required ?? []).filter((slot) => slot && !answers.includes(slot));
  const readout = systemReadoutBlock(record);
  return [...(readout ? [readout] : []), ...mechanical, ...answers].filter(Boolean);
}

/** Compose code-owned factual slots into the page. Idempotent. */
export function composeSettledPage(state: GameState, prose: string): string {
  const record = state.completedEvent?.settledTurn;
  const text = (prose ?? '').replace(/\s+/g, ' ').trim();
  if (!record) return text;
  const readout = systemReadoutBlock(record);
  let next = text;
  if (readout) {
    const stripped = next.replace(readout, ' ').replace(/\s+/g, ' ').trim();
    const level = record.sheet ? `Level ${record.sheet.level}` : '';
    const hasBlock = next.includes(readout) || (level && next.includes(level) && /HP \d+\/\d+/.test(next));
    next = hasBlock && next.includes(level) ? next : `${readout} ${stripped}`.replace(/\s+/g, ' ').trim();
    if (level) {
      const hits = next.match(new RegExp(level.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) ?? [];
      if (hits.length > 1) {
        const first = next.indexOf(level);
        next = `${next.slice(0, first + level.length)}${next.slice(first + level.length).replace(new RegExp(level.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), '')}`.replace(/\s+/g, ' ').trim();
      }
    }
    for (const label of ['MP', 'XP'] as const) {
      const hit = readout.match(new RegExp(`${label} \\d+\\/\\d+`))?.[0];
      if (!hit) continue;
      const esc = hit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      let seen = false;
      next = next.replace(new RegExp(`${esc}\\.?`, 'g'), (row) => {
        if (seen) return '';
        seen = true;
        return row.endsWith('.') ? row : `${row}.`;
      }).replace(/\s+/g, ' ').trim();
    }
  }
  next = next.replace(/\b[A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)? does not know\.\s*/g, '').replace(/\s+/g, ' ').trim();
  next = next.replace(/\b(?:reading_people|informant)\b/gi, '').replace(/Manner:\s*\w+\.?/gi, '').replace(/\s+/g, ' ').trim();
  const who = (record.speech?.addressee ?? '').trim();
  if (who && attributedReplyOnPage(next, who)) {
    next = next.replace(new RegExp(`${who.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} said,\\s*["“]I do not know\\.["”]\\s*`, 'gi'), '').replace(/\s+/g, ' ').trim();
  }
  const actor = (record.actor ?? state.character?.name ?? 'Jax').trim() || 'Jax';
  next = next.replace(/(^|[.!?]\s+)'s\b/g, `$1${actor}'s`);
  next = keepFirstMatch(next, /Made: nothing recorded\.\s*/gi);
  next = keepFirstMatch(next, /Gold: \d+\.\s*/gi);
  next = keepFirstMatch(next, /[^.!?]*\bchecked the record\.\s*/gi);
  if (record.fact) {
    const fact = record.fact.replace(/\s+/g, ' ').trim();
    if (fact.length > 24) {
      const escaped = fact.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      next = next.replace(new RegExp(`(?:${escaped}\\s*){2,}`, 'gi'), `${fact} `).replace(/\s+/g, ' ').trim();
    }
  }
  next = next.replace(new RegExp(UNDERWAY_HERE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), prosePlaceName(state));
  next = next.replace(/\bbetween\s+([^.]{2,40}?)\s+and\s+\1\b/gi, 'on the road');
  const answered = !!(who && (attributedReplyOnPage(next, who) || writerHoldsAddressedSpeech(next, who)));
  const missing = requiredPageParts(record).filter((slot) => {
    if (!slot || slot === readout || slotAlreadyOnPage(next, slot, record)) return false;
    if (answered && (record.speech?.answers ?? []).some((row) => row.fact === slot)) return false;
    if (/I heard you, and I will answer from what I know of|I am here at |I am here, and I remember|stayed in the talk|stayed in sight|stayed as it was|is still here|named no terms yet|kept the turn moving|kept watch/i.test(slot)) return false;
    return true;
  });
  if (missing.length) next = `${missing.join(' ')} ${next}`.replace(/\s+/g, ' ').trim();
  if (record.kind === 'travel') {
    const dest = (record.targets[0] ?? '').trim();
    if (dest && !isRoadLabel(dest) && !next.toLowerCase().includes(dest.toLowerCase())) {
      next = `${next} ${dest} is still ahead.`.replace(/\s+/g, ' ').trim();
    }
    const setOut = new RegExp(`\\b${actor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} set out\\b`, 'gi');
    const hits = next.match(setOut) ?? [];
    if (hits.length > 1) {
      let kept = false;
      next = next.replace(new RegExp(`(?:^|[.!?]\\s+)${actor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} set out\\.\\s*`, 'gi'), (row) => {
        if (kept) return row.startsWith('.') || row.startsWith('!') || row.startsWith('?') ? `${row[0]} ` : '';
        kept = true;
        return row;
      }).replace(/\s+/g, ' ').trim();
    }
  }
  if (record.kind === 'insight') {
    const target = (record.insight?.target ?? record.targets[0] ?? '').trim();
    if (target) {
      const esc = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      next = next.replace(new RegExp(`\\b${esc}\\s+said,\\s*["“]${esc} gave nothing away\\.?["”]`, 'gi'), `${target} gave nothing away.`);
    }
    next = next.replace(/["“]([^"”]*gave nothing away[^"”]*)["”]/gi, '$1');
  }
  const lootNames = (state.completedEvent?.loot ?? []).map((name) => name.trim()).filter(Boolean);
  if (lootNames.length && /\b(?:loot|body|corpse|took it off the body)\b/i.test(`${record.attempted ?? ''} ${next}`)) {
    const missingLoot = lootNames.filter((name) => !next.toLowerCase().includes(name.toLowerCase()));
    if (missingLoot.length) next = `${next} ${actor} took ${missingLoot.join(', ')}.`.replace(/\s+/g, ' ').trim();
  }
  if (record.kind === 'insight' && record.insight?.success) {
    const tell = (record.insight.tell ?? '').trim();
    const target = (record.insight.target ?? record.targets[0] ?? '').trim();
    if (tell && !next.toLowerCase().includes(tell.toLowerCase()) && !(target && writerNarratesInsight(next, target))) {
      next = `${next} ${tell}.`.replace(/\s+/g, ' ').trim();
    }
  }
  if (record.kind === 'rest') {
    const rested = `${actor} rested.`;
    const hits = next.match(new RegExp(rested.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) ?? [];
    if (hits.length > 1) {
      let kept = false;
      next = next.replace(new RegExp(`${rested.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*`, 'g'), () => {
        if (kept) return '';
        kept = true;
        return `${rested} `;
      }).replace(/\s+/g, ' ').trim();
    }
  }
  if (/\b(?:caught the (?:small )?tell|showed a (?:small )?tell)\b/i.test(next)) {
    next = next.replace(/[^.!?]*\bgave nothing away\b[^.!?]*[.!?]\s*/gi, '').replace(/\s+/g, ' ').trim();
  }
  next = stripSilenceBesideSpeech(next);
  if (who && attributedReplyOnPage(next, who)) {
    next = next.replace(new RegExp(`[^.!?]*\\b${who.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b[^.!?]*\\bgave no reply\\b[^.!?]*[.!]\\s*`, 'gi'), '').replace(/\s+/g, ' ').trim();
    next = next.replace(/[^.!?]*\bgave no reply\b[^.!?]*[.!?]\s*/gi, '').replace(/\s+/g, ' ').trim();
  }
  next = next.replace(/\.{2,}/g, '.').replace(/\s+/g, ' ').trim();
  if (next && !/[.!?]"?$/.test(next)) next = `${next}.`;
  return next;
}

function writerHoldsAddressedSpeech(text: string, who: string): boolean {
  if (!who || !/["“][^"”]{4,}["”]/.test(text)) return false;
  return new RegExp(`\\b${who.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text);
}

function writerNarratesInsight(text: string, target: string): boolean {
  if (!target || !new RegExp(`\\b${target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text)) return false;
  return /\b(?:studied|watched|kept|shoulders|door|hands|pause|looked|observed|read|glanced|tell|notice|saw)\b/i.test(text);
}

function stripSilenceBesideSpeech(text: string): string {
  if (!/["“][^"”]{4,}["”]/.test(text)) return text;
  const spoken = [...text.matchAll(/\b([A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)?)\b[^.!?]{0,48}\b(?:said|answered|replied)\b/g)].map((row) => row[1] ?? '');
  const quotedNames = [...text.matchAll(/["“][^"”]{4,}["”][, ]+\s*([A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)?)\s+(?:said|answered|replied)\b/g)].map((row) => row[1] ?? '');
  const names = [...new Set([...spoken, ...quotedNames].map((name) => name.trim()).filter(Boolean))];
  let next = text;
  const silence = String.raw`(?:gave nothing away|did not answer|didn't answer|stayed silent|remained silent|gave no answer|said nothing|never answered)`;
  for (const name of names) {
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    next = next.replace(new RegExp(`[^.!?]*\\b${esc}\\b[^.!?]*\\b${silence}\\b[^.!?]*[.!?]\\s*`, 'gi'), '');
  }
  if (!names.length) {
    next = next.replace(new RegExp(`[^.!?]*\\b${silence}\\b[^.!?]*[.!?]\\s*`, 'gi'), '');
  }
  return next.replace(/\s+/g, ' ').trim();
}

function namedTravelDestination(state: GameState, raw: string): string {
  const want = (raw ?? '').trim() || (state.journey?.to ?? '').trim();
  if (!want || want.toLowerCase() === UNDERWAY_HERE.toLowerCase() || isRoadLabel(want) || /^(?:the\s+)?road$/i.test(want) || /on road between places/i.test(want)) {
    const journeyTo = (state.journey?.to ?? '').trim();
    if (journeyTo && journeyTo.toLowerCase() !== want.toLowerCase() && journeyTo.toLowerCase() !== UNDERWAY_HERE.toLowerCase() && !isRoadLabel(journeyTo)) {
      return namedTravelDestination(state, journeyTo);
    }
    const journeyFrom = (state.journey?.from ?? state.journey?.origin ?? '').trim();
    if (journeyFrom && !isRoadLabel(journeyFrom) && journeyFrom.toLowerCase() !== UNDERWAY_HERE.toLowerCase()) return journeyFrom;
    return '';
  }
  const place = (state.places ?? []).find((row) => row.id === want || row.name.toLowerCase() === want.toLowerCase());
  if (place?.name) return place.name;
  const hub = hubsForBibleId(state.campaignBibleId).find((row) => row.id === want || row.name.toLowerCase() === want.toLowerCase());
  if (hub?.name) return hub.name;
  if (/^[a-z0-9]+(?:-[a-z0-9]+)+$/i.test(want)) {
    const journeyTo = (state.journey?.to ?? '').trim();
    if (journeyTo && journeyTo !== want && !/^[a-z0-9]+(?:-[a-z0-9]+)+$/i.test(journeyTo)) return journeyTo;
  }
  return want;
}

function attributedReplyOnPage(text: string, who: string): boolean {
  const name = who.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = text.match(new RegExp(`${name}[^.!?]{0,48}\\b(?:said|answered|replied)\\b[,:]?\\s*["“]([^"”]+)["”]`, 'i'))
    ?? text.match(new RegExp(`["“]([^"”]{4,})["”][,]?\\s*${name}\\s+(?:said|answered|replied)\\b`, 'i'));
  const words = (match?.[1] ?? '').trim();
  if (words.length >= 4 && !/\?\s*$/.test(words)) return true;
  const named = new RegExp(`\\b${name}\\b`, 'i').test(text);
  const spoken = /["“][^"”]{4,}["”]/.test(text) && /\b(?:said|answered|replied)\b/i.test(text);
  return named && spoken;
}

function slotAlreadyOnPage(text: string, slot: string, record: SettledTurnRecord): boolean {
  if (text.includes(slot) || text.includes(slot.replace(/\.$/, ''))) return true;
  const quoted = slot.match(/"([^"]+)"/)?.[1];
  if (quoted && text.includes(quoted)) return true;
  const who = (record.speech?.addressee ?? '').trim();
  const actor = (record.actor ?? '').trim();
  if (who && (record.speech?.answers ?? []).some((row) => row.fact === slot) && attributedReplyOnPage(text, who)) return true;
  if (who && slot === `${who} answered ${actor}.` && attributedReplyOnPage(text, who)) return true;
  if (who && (slot === `${who} heard ${actor}.` || slot.startsWith(`${who} answered ${actor}`))) {
    const named = text.toLowerCase().includes(who.toLowerCase());
    const spoken = new RegExp(`${who.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^.!?]{0,80}\\b(?:said|asked|answered)\\b|["“][^"”]{2,}["”]`, 'i').test(text);
    if (named && spoken) return true;
  }
  if (record.kind === 'flee' && slot === record.fact) {
    if (record.outcome === 'failure' && /\b(?:dragged|went down|fight continued|escape failed|could not flee)\b/i.test(text)) return true;
    if (/\b(?:fled|escape|broke for|dragged)\b/i.test(text)) return true;
  }
  if (record.kind === 'travel' && slot === record.fact) {
    const dest = (record.targets[0] ?? '').trim();
    if (dest && !isRoadLabel(dest) && text.toLowerCase().includes(dest.toLowerCase())) return true;
    if (/\b(?:set out|walked|traveled|travelled|heading|headed)\b/i.test(text)) return true;
  }
  if ((record.speech?.answers ?? []).some((row) => row.fact === slot && row.kind === 'does_not_know')) {
    if (who && attributedReplyOnPage(text, who)) return true;
    if (/\b(?:do not know|does not know|don't know)\b/i.test(text)) return true;
  }
  if (record.kind === 'insight' && slot === record.fact) {
    const tell = (record.insight?.tell ?? '').trim();
    const target = (record.insight?.target ?? record.targets[0] ?? '').trim();
    if (target && new RegExp(`\\b${actor}\\s+read\\s+${target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text)) return true;
    if (record.insight?.success && tell && text.toLowerCase().includes(tell.toLowerCase())) return true;
    if (record.insight?.success && target && writerNarratesInsight(text, target)) return true;
    if (!record.insight?.success && /\b(?:gave nothing away|could not read|failed)\b/i.test(text)) return true;
  }
  if (record.kind === 'status-read' && /checked the record/i.test(slot)) {
    if (/checked the record/i.test(text) && /Made:/i.test(text) && /Gold:/i.test(text)) return true;
  }
  return false;
}

function keepFirstMatch(text: string, pattern: RegExp): string {
  let seen = false;
  return text.replace(pattern, (hit) => {
    if (seen) return '';
    seen = true;
    return hit.endsWith(' ') ? hit : `${hit} `;
  }).replace(/\s+/g, ' ').trim();
}

/** Final composed page must carry every required mechanical part and settled answer. */
export function composedPageHasRequiredParts(state: GameState, prose: string): boolean {
  const record = state.completedEvent?.settledTurn;
  if (!record) return !!(prose ?? '').trim();
  const text = (prose ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return false;
  if (/answered from what they knew|I can speak to|The answer stayed with the question/i.test(text)) return false;
  if (/\bJax spoke to [A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)?\.\s*$/.test(text)) return false;
  return requiredPageParts(record).every((slot) => slotAlreadyOnPage(text, slot, record));
}
