/**
 * The settled turn record is the sole authority for packet, manifest, fact sheet,
 * talk envelope, and page composition. Later stages read this record; they do not
 * re-parse the player line or invent a competing event.
 */
import type { GameState } from './types.ts';
import { attackObject, chipActionPlan, CONFRONTED_PERSON, parsePlayerSteps, sheetContextFromState, type IntentStep } from './intentParser.ts';
import { firstFightChoiceSet } from './rules/firstFightGate.ts';
import { roomHasForge } from './storyCraft.ts';
import { isInternalMemoryNote, stripGeneratorTags } from './npcRecords.ts';
import { hubsForBibleId } from './outdoorHubs.ts';
import { questFoeElsewhere } from './questFoe.ts';
import { peopleHere } from './scenePresence.ts';
import { prosePlaceName, roadInWords, UNDERWAY_HERE, underwayHereLabel } from './locationName.ts';
import { isRoadLabel } from './travelJourney.ts';
import { isLivingHostile, livingHostileRoster } from './hostileRoster.ts';
import { commerceBasketLabel, commerceQuoteSpeech, quoteCommerceBasket } from './commerceBasket.ts';
import { resolveClaimedWork } from './claimedWork.ts';
import { litrpgClassName } from './litrpgClassNames.ts';
import { splitProseSentences } from './proseSentences.ts';
import { isHealingItem, resolveCarriedItem } from './itemResolver.ts';
import { matchesRegisteredLocationNeedle } from './neverCast.ts';
import { isRewardBox } from './rules/rewardBox.ts';
import { foeCanSpeak } from './rules/srdMonsters.ts';
import { soughtPlaceFact } from './placeSeek.ts';
import { clauseToThirdPerson } from './writerCueLines.ts';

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
  /** Labour and a finished product are separate. A blocked attempt performed no credited work. */
  performed: boolean;
  workOutcome: 'blocked' | 'performed' | 'completed';
}

export interface SettledObligation {
  id: string;
  respondent: string;
  subject: string;
}

export type SettledAnswerKind =
  | 'known_fact'
  | 'does_not_know'
  | 'open'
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
  /** Grounded context for an open reply. Never a required quote. */
  context?: string;
  /** Subject the reply must not invent when no hard record exists. */
  boundary?: string;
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
  /** People the player asked to look back on. The page names them. */
  lookedBackOn?: string[];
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
  questCues?: string[];
  /** The quest steps this turn's action took, told as past events. */
  questSteps?: string[];
  /** The travel engine's commit this turn. The settled outcome follows it. */
  travel?: {
    arrived: boolean;
    underway: boolean;
    outcome?: 'set out' | 'arrived' | 'fight opened' | 'blocked' | 'unchanged' | 'slipped away';
  };
}

/** Bringing or showing someone a thing puts it to them, and they answer it like any other talk. */
const PUT_TO_THEM = /\b(?:bring|deliver|show|present|hand|give|report)\b/i;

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
    .filter((row) => (row.level ?? row.rank ?? 0) > 0)
    .map((row) => `${skillLabel(row.id)} rank ${row.level ?? row.rank ?? 0}`);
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

/** A place, by the ledger or the campaign's own map. It has no voice. */
function isPlaceTitle(state: GameState, name: string): boolean {
  const key = personKey(name);
  return [state.currentLocation, ...(state.places ?? []).map((row) => row.name)].some((row) => personKey(row ?? '') === key)
    || matchesRegisteredLocationNeedle(name, state.campaignBibleId);
}

/** Someone or something here that cannot say a word: a place, or a creature whose own stat block has no speech. */
function cannotAnswer(state: GameState, name: string): boolean {
  if (isPlaceTitle(state, name)) return true;
  return [state.activeEncounter, state.pendingFirstFight?.encounter].some((enc) => !!enc && samePerson(enc.name, name) && !foeCanSpeak(enc));
}

/** A lost fight, and where the lifeline left the player when it fired. */
function lostFightFact(state: GameState, actor: string, foe: string): string {
  return [`${actor} lost the fight against ${foe}.`, (state.lifelineFact ?? '').trim()].filter(Boolean).join(' ');
}

/** The people and creatures here who can hold a conversation. */
function speakersHere(state: GameState): string[] {
  return presentNames(state).filter((name) => !cannotAnswer(state, name));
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

/** The first of these names the player wrote. Of two that start together, the longer one is the person. */
function firstNamedIn(names: string[], action: string): string | null {
  const hay = (action ?? '').toLowerCase();
  return names
    .map((name) => ({ name, at: hay.indexOf(name.toLowerCase()) }))
    .filter((row) => row.at >= 0)
    .sort((a, b) => a.at - b.at || b.name.length - a.name.length)[0]?.name ?? null;
}

function namedPersonInAction(state: GameState, action: string): string | null {
  return firstNamedIn(knownCastNames(state), action);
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
  // The person a challenge is put to is the one it names first, here or not. Whoever it is about is only a topic.
  const confronted = text.match(CONFRONTED_PERSON)?.[1]?.replace(/['’]s$/, '').trim();
  if (confronted) {
    const canon = canonicalCastName(state, confronted);
    if (canon) return canon;
    if (/\s/.test(confronted) && !(state.places ?? []).some((place) => (place.name ?? '').includes(confronted))) return confronted;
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

function namedAddressee(state: GameState, action: string, step: IntentStep | undefined, priorFoe?: string | null): string | null {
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
  // A de-escalation that names nobody is aimed at the hostile here, not at a bystander or the last person spoken to.
  if (/\b(?:persuade|parley|stand down|talk (?:it|them) down)\b/i.test(action) && !firstNamedIn(presentNames(state), action)) {
    const foe = (state.activeEncounter?.name ?? priorFoe ?? state.sceneFacts?.pendingEncounter?.name ?? hostileNames(state)[0] ?? '').trim();
    if (foe) return foe;
  }
  const meetingTalk = (action ?? '').match(/^journey:meeting:[^:]+:(?:talk|ask|parley)\b/i);
  if (meetingTalk) {
    const leader = (liveRoadEncounter(state)?.name ?? '').trim();
    if (leader && nameHere(state, leader) && isLivingPresentName(state, leader)) return leader;
  }
  const presentHit = firstNamedIn(presentNames(state), action);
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
  const step = steps.find((row) => row.action === 'attack') ?? steps[0];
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
    return PUT_TO_THEM.test(text) ? 'what was brought to them' : 'the asked question';
  }
  return subject;
}

function conversationObligations(action: string, addressee: string | null, question: boolean, offer: boolean): SettledObligation[] {
  if (!addressee) return [];
  const subject = question || offer || PUT_TO_THEM.test(action) ? askedSubject(action) : 'the current talk';
  return [{ id: 'q1', respondent: addressee, subject }];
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
  const quote = quoteCommerceBasket(action, who);
  if (quote.lines.length && /\b(?:cost|price|buy|worth|how much)\b/i.test(action)) {
    const spoken = commerceQuoteSpeech(quote);
    return spoken || null;
  }
  const mem = npcRecord(state, who);
  const asked = askedSubject(action).toLowerCase();
  const nameBits = new Set(who.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  const words = asked.split(/[^a-z0-9]+/).filter((word) => word.length >= 4 && !nameBits.has(word));
  for (const fact of mem?.facts ?? []) {
    const line = (fact ?? '').replace(/\s+/g, ' ').trim();
    if (!line || /^Insight read:/i.test(line) || isInternalMemoryNote(line) || /^met on the road\.?$/i.test(line)) continue;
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
  return null;
}

/** A settled fact spoken by its owner stays in that person's voice. */
function spokenAs(who: string, fact: string): string {
  const text = (fact ?? '').replace(/\s+/g, ' ').trim().replace(/\.$/, '');
  if (!text || !who.trim()) return text;
  const names = [who.trim(), who.trim().split(/\s+/)[0] ?? ''].filter((name) => name.length >= 3);
  for (const name of names) {
    const lead = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b\\s+`, 'i');
    if (!lead.test(text)) continue;
    const rest = text.replace(lead, '').trim();
    const [verb, ...tail] = rest.split(/\s+/);
    if (!verb) return 'I';
    const lower = verb.toLowerCase();
    let spoken = verb;
    if (lower === 'is') spoken = 'am';
    else if (lower === 'has') spoken = 'have';
    else if (lower === 'does') spoken = 'do';
    else if (/[^aeiou]ies$/i.test(verb)) spoken = `${verb.slice(0, -3)}y`;
    else if (/(?:ches|shes|sses|xes|zes|oes)$/i.test(verb)) spoken = verb.slice(0, -2);
    else if (/[^s]s$/i.test(verb) && !/(?:ss|us)$/i.test(verb)) spoken = verb.slice(0, -1);
    return ['I', spoken, ...tail].join(' ').replace(/\s+/g, ' ').trim();
  }
  return text;
}

function usableNpcFact(state: GameState, who: string): string | null {
  const mem = npcRecord(state, who);
  for (const fact of mem?.facts ?? []) {
    const line = (fact ?? '').replace(/\s+/g, ' ').trim();
    if (!line || /^Insight read:/i.test(line) || isInternalMemoryNote(line) || /^manner:/i.test(line)) continue;
    if (/^(?:addressed|informant|neutral)$/i.test(line)) continue;
    if (/^met on the road\.?$/i.test(line)) continue;
    return line.replace(/\.$/, '');
  }
  return encounterWantFor(state, who);
}

/** The live road meeting's recorded want is the speaker's established agenda. */
function encounterWantFor(state: GameState, who: string): string | null {
  const enc = liveRoadEncounter(state);
  const name = (enc?.name ?? '').trim();
  const want = (enc?.want ?? '').trim();
  if (!name || !want || !samePerson(name, who)) return null;
  return want.replace(/\.$/, '');
}

function openResponse(
  state: GameState,
  addressee: string,
  subject: string,
  boundary?: string,
): SettledAnswer {
  const facts = (npcRecord(state, addressee)?.facts ?? [])
    .map((row) => (row ?? '').replace(/\s+/g, ' ').trim())
    .filter((row) => row && !isInternalMemoryNote(row) && !/^Insight read:/i.test(row));
  const context = [
    dispositionOf(state, addressee),
    prosePlaceName(state),
    ...facts,
  ].map((row) => row.replace(/\s+/g, ' ').trim()).filter(Boolean).join('; ');
  return {
    id: 'a1',
    respondent: addressee,
    kind: 'open',
    subject,
    fact: '',
    context,
    ...(boundary ? { boundary } : {}),
  };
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
    return [{
      id: 'a1',
      respondent: addressee ?? '',
      kind: 'no_living_respondent',
      subject,
      fact: 'No living person is here to answer.',
    }];
  }
  if (!offer && persuasionFailed(state, action)) {
    return [{
      id: 'a1',
      respondent: addressee,
      kind: 'refuses',
      subject,
      fact: `${addressee} refused.`,
    }];
  }
  const persuaded = !offer && /\b(?:persuade|convince|bargain|vouch)\b/i.test(action) && state.lastCheckResult?.outcome === 'success';
  if (persuaded) {
    return [{
      id: 'a1',
      respondent: addressee,
      kind: 'accepts',
      subject,
      fact: `${addressee} agreed to ${subject}.`,
    }];
  }
  if (!question && !offer) {
    return [openResponse(state, addressee, 'the current talk')];
  }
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
        fact: `${addressee} said, "I will consider it, if ${spokenAs(addressee, terms)}."`,
      }];
    }
    const cue = (extras?.questCues ?? []).map((row) => row.replace(/\s+/g, ' ').trim()).find(Boolean);
    if (cue) {
      return [{
        id: 'a1',
        respondent: addressee,
        kind: 'conditional',
        subject,
        fact: cue.endsWith('.') ? cue : `${cue}.`,
      }];
    }
    return [openResponse(state, addressee, subject)];
  }
  if (/\bregards?\s+me\b/i.test(action)) {
    return [openResponse(state, addressee, subject)];
  }
  const known = knownFactFor(state, addressee, action);
  if (known && !isInternalMemoryNote(known)) {
    if (/\b(?:cost|price|buy|worth|how much)\b/i.test(action) && quoteCommerceBasket(action, addressee).lines.length) {
      const open = openResponse(state, addressee, subject);
      return [{ ...open, context: [open.context, known].filter(Boolean).join('; ') }];
    }
    return [{
      id: 'a1',
      respondent: addressee,
      kind: 'known_fact',
      subject,
      fact: `${addressee} said, "${spokenAs(addressee, known)}."`,
    }];
  }
  const open = openResponse(state, addressee, subject, npcLacksAskedFact(state, addressee, action) || question ? subject : undefined);
  // An open answer still has to be sayable. The emergency page cannot drop a blank reply,
  // and the reply does not repeat the player's question.
  return [{ ...open, fact: `${addressee} answers.` }];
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

/** The reward box that left the bag this turn, and how many of its kind are still sealed. */
function rewardBoxOpened(before: GameState, after: GameState): { name: string; left: number } | null {
  const sealed = (state: GameState, name: string) => (state.inventory ?? [])
    .filter((item) => isRewardBox(item) && item.name === name)
    .reduce((sum, item) => sum + (item.quantity ?? 1), 0);
  const names = [...new Set((before.inventory ?? []).filter(isRewardBox).map((item) => item.name))];
  const name = names.find((row) => sealed(after, row) < sealed(before, row));
  return name ? { name, left: sealed(after, name) } : null;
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

function liveInventoryReadout(state: GameState): string {
  const bag = (state.inventory ?? [])
    .map((row) => {
      const name = (row.name ?? '').trim();
      if (!name) return '';
      const qty = row.quantity ?? 1;
      return qty > 1 ? `${name} x${qty}` : name;
    })
    .filter(Boolean);
  return bag.join(', ') || 'nothing carried';
}

function peopleMet(state: GameState): string[] {
  return (state.npcMemories ?? []).filter((row) => row.met).map((row) => row.npcName).filter(Boolean).slice(0, 4);
}

function retrospectiveRecord(state: GameState, actor: string, action: string): string {
  const bag = liveInventoryReadout(state);
  const made = (state.inventory ?? [])
    .filter((row) => /\b(?:nail|horseshoe|blade|knife|forged|smith)/i.test(row.name))
    .map((row) => row.name);
  const forged = ((state as GameState & { craftBook?: { forged?: string[] } }).craftBook?.forged ?? []).filter(Boolean);
  const teacher = (state.npcMemories ?? []).find((row) => /taught|smith|forge/i.test((row.facts ?? []).join(' ')));
  const forge = (state.npcMemories ?? []).flatMap((row) => row.facts ?? []).find((line) => /forge|smithy/i.test(line))
    ?? ((state.places ?? []).find((row) => /forge|smithy/i.test(`${row.name} ${row.description}`))?.name ?? '');
  const met = peopleMet(state);
  const allies = (state.companions ?? []).map((row) => row.name).filter(Boolean);
  const smith = skillLines(state).find((line) => /smith/i.test(line)) ?? 'Blacksmithing rank 0';
  const bits = [
    `${actor} checked the record.`,
    forge ? `Forge: ${String(forge).replace(/\.$/, '')}.` : '',
    teacher ? `Teacher: ${teacher.npcName}.` : '',
    state.engineMode === 'dnd' ? '' : `Smithing: ${smith}.`,
    made.length || forged.length ? `Made: ${[...forged, ...made].join(', ')}.` : 'Made: nothing recorded.',
    met.length ? `Met: ${met.join(', ')}.` : '',
    allies.length ? `Allies: ${allies.join(', ')}.` : '',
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
  return isLivingHostile(state, name);
}

function hostileNames(state: GameState): string[] {
  return livingHostileRoster(state);
}

function persuasionFailed(state: GameState, action: string): boolean {
  const check = state.lastCheckResult;
  if (!check || check.outcome !== 'failure') return false;
  const label = `${check.label ?? ''} ${check.spec?.skill ?? ''}`;
  return /persuasion|social|influence/i.test(label) || /\b(?:persuade|convince)\b/i.test(action);
}

function craftReceipt(state: GameState, repair = false): SettledCraft | undefined {
  const attempt = state.craftAttempt;
  if (!attempt) return undefined;
  const product = (attempt.itemName ?? 'the piece').trim() || 'the piece';
  if (attempt.succeeded) {
    return {
      product,
      succeeded: true,
      reason: repair ? `The ${product} was repaired.` : `${product} was forged.`,
      facility: 'forge',
      performed: true,
      workOutcome: 'completed',
    };
  }
  if (!roomHasForge(state)) {
    return {
      product,
      succeeded: false,
      reason: `No ${product} was ${repair ? 'repaired' : 'forged'}. There is no forge here.`,
      facility: 'missing-forge',
      performed: false,
      workOutcome: 'blocked',
    };
  }
  const held = (state.inventory ?? []).some((item) => (item.name ?? '').toLowerCase().includes(product.toLowerCase()));
  if (!held && /\b(?:repair|mend|sharpen)\b/i.test(product)) {
    return {
      product,
      succeeded: false,
      reason: `The repair did not happen. Nothing held could be repaired.`,
      facility: 'missing-item',
      performed: false,
      workOutcome: 'blocked',
    };
  }
  return {
    product,
    succeeded: false,
    reason: `No ${product} was forged. The bag had no room.`,
    facility: 'no-room',
    performed: false,
    workOutcome: 'blocked',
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

/** Quest steps the ledger closed this turn, told as what the player did. Nothing the engine credits stays off the page. */
function questStepsTaken(state: GameState, extras: SealTurnExtras | undefined, actor: string): string[] {
  const told = (extras?.questSteps ?? []).map((row) => row.trim()).filter(Boolean);
  const before = extras?.priorState?.quests;
  if (!before || told.length) return told;
  return (state.quests ?? []).flatMap((quest) => {
    const was = before.find((row) => row.id === quest.id);
    return !was ? [] : (quest.objectives ?? [])
      .filter((step) => step.completed && !step.openingBeat && was.objectives?.some((row) => row.id === step.id && !row.completed))
      .map((step) => clauseToThirdPerson(`${step.description.charAt(0).toLowerCase()}${step.description.slice(1)}`, actor));
  });
}

/** Seal the turn, then add what the ledger credited to it: a quest step taken or a level gained, whatever the act was. */
export function sealSettledTurn(state: GameState, action: string, extras?: SealTurnExtras): SettledTurnRecord {
  const sealed = sealAct(state, action, extras);
  const told = [sealed.fact ?? '', ...(sealed.required ?? [])].join(' ').toLowerCase();
  const credited = [
    ...questStepsTaken(state, extras, sealed.actor),
    ...(sealed.progression?.leveled ? [`${sealed.actor} reached level ${sealed.progression.level}.`] : []),
  ].map((row) => (/[.!?]$/.test(row) ? row : `${row}.`))
    .filter((row) => !told.includes(row.slice(0, -1).toLowerCase()) && !(/ reached level /.test(row) && /\blevel \d+\b/.test(told)));
  // The act was the step's own deed ("use the clean goblet to replace it"), so no loose item had to be used up for it.
  const deed = sealed.kind === 'use-item' && sealed.outcome === 'failure' && extras?.questSteps?.length
    ? { ...sealed, kind: 'other' as const, targets: [], outcome: 'success' as const, reason: undefined, fact: credited.join(' '), required: credited, pageSlots: [], verb: 'acted', eventOutcome: 'resolved' }
    : sealed;
  // A blocked or failed act keeps no quest credit on the page.
  if (deed.outcome === 'failure' || deed.outcome === 'refusal' || deed.eventOutcome === 'blocked') return deed;
  // Travel, a refused path, a road fight, and a slip past the meeting are this turn's settled outcome.
  const leg = extras?.travel;
  const traveled = leg?.outcome === 'blocked'
    ? { ...deed, kind: 'travel' as const, outcome: 'failure' as const, reason: deed.reason ?? 'The way is blocked.', eventOutcome: 'blocked' }
    : leg?.arrived || leg?.outcome === 'arrived'
      ? { ...deed, kind: deed.kind === 'other' ? 'travel' as const : deed.kind, verb: deed.kind === 'other' ? 'traveled' : deed.verb, eventOutcome: 'arrived' }
      : leg?.underway || leg?.outcome === 'set out'
        ? { ...deed, kind: deed.kind === 'other' ? 'travel' as const : deed.kind, verb: deed.kind === 'other' ? 'traveled' : deed.verb, eventOutcome: 'set out' }
        : leg?.outcome === 'fight opened' || leg?.outcome === 'slipped away'
          ? { ...deed, eventOutcome: leg.outcome }
          : deed;
  if (traveled.eventOutcome === 'blocked') return traveled;
  // A move that changed where the player stands is the settled outcome, including a turn back.
  const from = (extras?.priorState?.currentLocation ?? '').trim();
  const to = (state.currentLocation ?? '').trim();
  const moved = from && to && from !== to && (traveled.eventOutcome === 'resolved' || traveled.kind === 'other' || traveled.kind === 'travel');
  const underway = !!state.journey && (state.journey.legsDone ?? 0) < (state.journey.legsTotal ?? 0);
  const record = moved
    ? { ...traveled, kind: traveled.kind === 'other' ? 'travel' as const : traveled.kind, verb: traveled.kind === 'other' ? 'traveled' : traveled.verb, eventOutcome: underway ? 'set out' : 'arrived' }
    : traveled;
  if (!credited.length || deed !== sealed) return record;
  return {
    ...record,
    fact: [record.fact ?? '', ...credited].filter(Boolean).join(' '),
    required: [...(record.required ?? []), ...credited],
  };
}

/** The act itself, from resolver receipts and the already-parsed steps. */
function sealAct(state: GameState, action: string, extras?: SealTurnExtras): SettledTurnRecord {
  const steps = governingSteps(state, action, extras?.actionId);
  const actor = (state.character?.name ?? 'Jax').trim() || 'Jax';
  const sheet = sheetFromState(state);
  const progression = progressionOf(state, extras);
  const actionId = specialisedActionId(state, action, steps, extras?.actionId);
  const spendSteps = steps.some((step) => step.action === 'stat_spend' || step.action === 'stat_refuse');
  const readSteps = steps.some((step) => step.action === 'system_read');
  const craftSteps = state.engineMode !== 'litrpg' && steps.some((step) => step.action === 'craft');
  const speechStep = steps.find((step) =>
    step.action === 'talk' || step.action === 'ask_about' || step.action === 'deal' || step.action === 'persuade' || step.action === 'deceive' || step.action === 'intimidate',
  ) ?? steps.find((step) => step.action === 'other' && !!step.addressee && PUT_TO_THEM.test(step.clause ?? action));
  const offer = steps.some((step) => step.action === 'deal');
  const flee = steps.some((step) => step.action === 'flee');
  const attack = !flee && steps.some((step) => step.action === 'attack');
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
        ? `${prosePlaceName(extras.priorState)} → ${prosePlaceName(state)}`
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

  const openedBox = extras?.priorState ? rewardBoxOpened(extras.priorState, state) : null;
  if (openedBox) {
    const gained = inventoryNamesGained(extras?.priorState, state);
    const box = openedBox.name.toLowerCase();
    const fact = `${actor} opened one ${box}${gained.length ? ` and found ${gained.join(', ')}` : ', and it was empty'}.${openedBox.left ? ` ${openedBox.left} more ${box}${openedBox.left === 1 ? ' is' : 'es are'} still sealed.` : ''}`;
    return {
      ...base,
      kind: 'use-item',
      targets: [openedBox.name],
      outcome: 'success',
      fact,
      required: [fact],
      pageSlots: [],
      verb: 'used',
      eventOutcome: 'used',
    };
  }

  const foeElsewhere = questFoeElsewhere(extras?.priorState ?? state, action);
  if (foeElsewhere && !travel) {
    return {
      ...base,
      kind: attack ? 'attack' : 'observe',
      targets: [],
      outcome: 'failure',
      reason: foeElsewhere,
      fact: foeElsewhere,
      required: [foeElsewhere],
      pageSlots: [],
      verb: attack ? 'attacked' : 'inspected',
      eventOutcome: attack ? 'missed' : 'inspected',
    };
  }

  const ascent = /\bclimb\b(?=[^.;]*\b(?:floors?|spire|stairs?|stairway|tower|up|higher)\b)/i.test(action) && !/\blook back\b/i.test(action);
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

  const exploreStep = steps.find((step) => step.action === 'move' && /\b(?:push|go|press)\s+deeper\b/i.test(step.clause ?? ''));
  if (exploreStep && !attack) {
    const fact = `${actor} pushed deeper.`;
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
    const namedDest = rawDest && rawDest.toLowerCase() !== UNDERWAY_HERE.toLowerCase() && !isRoadLabel(rawDest)
      ? rawDest
      : namedTravelDestination(state, (state.journey?.to ?? '').trim())
        || namedTravelDestination(state, (state.journey?.from ?? state.journey?.origin ?? '').trim());
    const stayed = tripNotMade(state, extras?.priorState, action, planned, actor);
    if (stayed) {
      return {
        ...base,
        actionId: base.actionId.startsWith('typed:') ? 'typed:move' : base.actionId,
        kind: 'travel',
        targets: [],
        outcome: 'failure',
        reason: stayed,
        fact: stayed,
        required: [stayed],
        pageSlots: [],
        verb: 'traveled',
        eventOutcome: 'blocked',
      };
    }
    // The road the engine put the player on this turn is the trip, whatever the line called the place.
    const newRoad = !!journeyTo && !!extras?.priorState && extras.priorState.journey?.to !== state.journey?.to;
    const setOut = newRoad || (!!state.journey && (state.journey.legsDone ?? 0) < (state.journey.legsTotal ?? 0) && (!planned || planned.toLowerCase() === journeyTo.toLowerCase()));
    const dest = newRoad ? journeyTo : namedDest;
    const fact = dest
      ? (setOut
        ? `${actor} set out toward ${dest}.`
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
      eventOutcome: setOut ? 'set out' : 'arrived',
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
    const product = (steps.find((step) => step.action === 'craft')?.target ?? 'the piece').trim() || 'the piece';
    const repair = /\b(?:repair(?:s|ed|ing)?|mend(?:s|ed|ing)?|sharpen(?:s|ed|ing)?)\b/i.test(action);
    const receipt = state.craftAttempt?.source === 'craft' && state.craftAttempt.turn === (state.turn ?? 0)
      ? craftReceipt(state, repair)
      : undefined;
    const craft = receipt ?? {
      product,
      succeeded: false,
      reason: !roomHasForge(state)
        ? `No ${product} was ${repair ? 'repaired' : 'forged'}. There is no forge here.`
        : repair
          ? 'The repair did not happen. Nothing held could be repaired.'
          : `No ${product} was forged.`,
      facility: !roomHasForge(state) ? 'missing-forge' as const : repair ? 'missing-item' as const : 'missing-forge' as const,
      performed: false,
      workOutcome: 'blocked' as const,
    };
    const slots = craft.succeeded
      ? [repair ? `The ${craft.product} was repaired.` : `${craft.product} was forged.`]
      : [craft.reason];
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
  const fightEnded = lastKill?.turn === (state.turn ?? 0) && (lastKill.outcome === 'victory' || lastKill.outcome === 'defeat');
  const fightRecord = (): SettledTurnRecord => {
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
        ? lostFightFact(state, actor, foe)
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
      eventOutcome: won ? 'killed' : lost ? 'defeated' : 'hit',
    };
  };
  const liveFoe = (extras?.priorState?.activeEncounter?.name || state.activeEncounter?.name || '').trim();
  const fightParley = /\bparley\b/i.test(action)
    || (!!liveFoe && /\b(?:persuade|stop fighting|stand down|talk (?:it|them) down)\b/i.test(action));
  if (fightParley && !attack) {
    const foe = (extras?.priorState?.activeEncounter?.name || state.activeEncounter?.name || 'the hostile').trim();
    const fought = fightEnded || /\b(?:Fight:|VICTORY|DEFEAT)\b/i.test(fightResult);
    const refused = /\b(?:parley failed|refused terms|fight continued|fight continues)\b/i.test(fightResult);
    const accepted = /\b(?:accepted terms|stood down)\b/i.test(fightResult);
    // A missing encounter is not a successful parley. Only the settled result can say the foe stood down.
    const stoodDown = !fought && !refused && accepted;
    const fight = fought ? fightRecord() : null;
    const fact = stoodDown
      ? `${actor} parleyed with ${foe}. ${foe} accepted terms and stood down.`
      : `${actor} tried to parley with ${foe}. The parley failed, and the fight continued.${fight ? ` ${fight.fact}` : ''}`;
    return {
      ...(fight ?? base),
      kind: 'talk',
      targets: [foe],
      attempted: action,
      outcome: stoodDown ? 'success' : 'failure',
      fact,
      required: [fact],
      pageSlots: [fact],
      verb: 'spoke',
      eventOutcome: stoodDown ? 'resolved' : 'blocked',
    };
  }
  if ((fightEnded || /\b(?:Fight:|VICTORY|DEFEAT)\b/i.test(fightResult)) && speechStep && !attack) {
    return fightRecord();
  }

  if (attack) {
    const lostThisTurn = lastKill?.turn === (state.turn ?? 0) && lastKill.outcome === 'defeat';
    if (lostThisTurn) {
      const foe = (lastKill?.name ?? 'the hostile').trim();
      const fact = lostFightFact(state, actor, foe);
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
    const named = attackObject(steps.find((step) => step.action === 'attack')?.clause ?? action);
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
        required: [],
        pageSlots: [],
        verb: 'attacked',
        eventOutcome: 'missed',
      };
    }
  const foe = (killThisTurn ? lastKill?.name : hostiles[0])?.trim() || namedHere || 'the hostile';
  const fact = killThisTurn
    ? `${actor} won the fight against ${foe}.`
    : `${actor} attacked ${foe}. The fight with ${foe} is underway.`;
  return {
    ...base,
    kind: 'attack',
    targets: [foe],
    outcome: 'success',
    fact,
    verb: 'attacked',
    eventOutcome: killThisTurn ? 'killed' : 'hit',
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
      const clause = steps.find((step) => step.action === 'use_item')?.clause ?? action;
      const carried = resolveCarriedItem(state.inventory, clause);
      const spared = !!carried && isHealingItem(carried) && hp >= maxHp;
      // Equipping has its own owner. A line that asks for it changes nothing here unless the thing is already worn.
      const handled = !!carried && !isHealingItem(carried) && (carried.equipped || !/\b(?:equip|wield|attune)\b/i.test(clause));
      const fact = spared
        ? `${actor} is already at full HP (${hp}/${maxHp}) and saved the ${carried.name}.`
        : handled
          ? `${actor} used the ${carried.name}, and still carries it.`
          : `${actor} did not use an item.`;
      return {
        ...base,
        kind: 'use-item',
        targets: carried ? [carried.name] : [],
        outcome: handled ? 'success' : 'failure',
        fact,
        required: [fact],
        pageSlots: handled ? [] : [fact],
        verb: 'used',
        eventOutcome: handled ? 'used' : 'blocked',
      };
    }
    const kind: SettledTurnKind = useItem ? 'use-item' : heal ? 'heal' : 'rest';
    const hp = state.character?.hp ?? 0;
    const maxHp = state.character?.maxHp ?? hp;
    const left = consumed
      ? (state.inventory ?? []).find((row) => row.id === consumed.id)?.quantity ?? 0
      : 0;
    const regained = consumed && isHealingItem(consumed) ? hp - (extras?.priorState?.character?.hp ?? hp) : 0;
    const restRefused = kind === 'rest' && /\b(?:cannot rest|not safe enough to rest|could not restore)\b/i.test(extras?.engineResult ?? '');
    const campBroken = kind === 'rest' && /\b(?:camp broken|there was no rest|rest is broken)\b/i.test(extras?.engineResult ?? '');
    const restHealed = kind === 'rest' && !!extras?.priorState && hp > (extras.priorState.character?.hp ?? hp);
    const restChanged = kind === 'rest' && !!extras?.priorState && (
      (extras.priorState.character?.hp ?? hp) !== hp
      || (extras.priorState.worldHour ?? null) !== (state.worldHour ?? null)
      || (extras.priorState.worldDay ?? null) !== (state.worldDay ?? null)
    );
    // A camp or rest that restored HP is the settled rest, even if an earlier place check refused it.
    if (kind === 'rest' && !(restHealed && !campBroken) && (campBroken || restRefused || (extras?.priorState && !restChanged && hp < maxHp))) {
      const reason = (campBroken
        ? (extras?.engineResult ?? '').match(/[^.]*\b(?:camp broken|there was no rest|rest is broken)[^.]*\.?/i)?.[0]?.trim()
        : (extras?.engineResult ?? '').match(/[^.]*\b(?:cannot rest|not safe enough to rest|could not restore)[^.]*\.?/i)?.[0]?.trim())
        || `${actor} could not rest. HP stays ${hp}/${maxHp}.`;
      return {
        ...base,
        kind,
        targets: [],
        outcome: 'failure',
        reason,
        fact: reason,
        required: [reason],
        pageSlots: [reason],
        verb: 'waited',
        eventOutcome: 'blocked',
      };
    }
    const fact = kind === 'rest'
      ? `${actor} rested. HP ${hp}/${maxHp}.`
      : consumed
        ? `${actor} used ${consumed.name}.${regained > 0 ? ` It restored ${regained} HP.` : ''} HP ${hp}/${maxHp}. ${left} left.`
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
    const lookedBackOn = /\b(?:who|whom|people|everyone|everybody|met|spoken|talked)\b/i.test(action) ? peopleMet(state) : [];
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
      ...(lookedBackOn.length ? { lookedBackOn } : {}),
      verb: 'read',
      eventOutcome: 'inspected',
      speech: presentNamed
        ? {
            addressee: regardName,
            missingRecipients: false,
            question: true,
            offer: false,
            obligations: conversationObligations(action, regardName, true, false),
            answers: settleConversationAnswers(state, action, regardName, true, false, false, extras),
          }
        : undefined,
    };
  }

  if (buyStep) {
    const quote = quoteCommerceBasket(action);
    const items = quote.lines.map((row) => row.name);
    const label = commerceBasketLabel(quote);
    const priceCoins = quote.known && quote.total != null ? quote.total : null;
    const price = priceCoins != null ? `${priceCoins} coin` : '';
    const beforeGold = extras?.priorState?.gold ?? state.gold ?? 0;
    const afterGold = state.gold ?? 0;
    const gainedAll = !!extras?.priorState && quote.lines.length > 0 && quote.lines.every((line) => {
      const now = (state.inventory ?? [])
        .filter((row) => row.name.toLowerCase().includes(line.name.toLowerCase()))
        .reduce((sum, row) => sum + (row.quantity ?? 1), 0);
      const before = (extras.priorState?.inventory ?? [])
        .filter((row) => row.name.toLowerCase().includes(line.name.toLowerCase()))
        .reduce((sum, row) => sum + (row.quantity ?? 1), 0);
      return now >= before + line.quantity;
    });
    const paid = !!extras?.priorState && priceCoins != null && priceCoins > 0 && beforeGold >= priceCoins && afterGold === beforeGold - priceCoins;
    const bought = !!label && priceCoins != null && paid && gainedAll;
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
      targets: items,
      outcome: bought ? 'success' : 'failure',
      fact,
      required: [fact],
      pageSlots: [fact],
      verb: 'used',
      eventOutcome: bought ? 'used' : 'blocked',
    };
  }

  if (mediateStep) {
    const present = presentNames(state);
    const named = knownCastNames(state).filter((name) =>
      action.toLowerCase().includes(name.toLowerCase()) && present.some((row) => samePerson(row, name)),
    );
    const parties = [...named];
    for (const name of present) {
      if (parties.length >= 2) break;
      if (!parties.some((row) => samePerson(row, name))) parties.push(name);
    }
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
    const claim = resolveClaimedWork(state, action);
    if (claim.claimed && !claim.available) {
      const fact = claim.reason;
      return {
        ...base,
        kind: 'observe',
        targets: [],
        outcome: 'failure',
        reason: fact,
        fact,
        required: [fact],
        pageSlots: [fact],
        verb: 'inspected',
        eventOutcome: 'blocked',
      };
    }
    const away = placeLookedAt(state, action);
    if (away) {
      const fact = `${actor} looked for ${away} from ${prosePlaceName(state)}. ${away.charAt(0).toUpperCase()}${away.slice(1)} is not here.`;
      return {
        ...base,
        kind: 'observe',
        targets: [],
        outcome: 'failure',
        reason: fact,
        fact,
        required: [fact],
        pageSlots: [],
        verb: 'inspected',
        eventOutcome: 'inspected',
      };
    }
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

  const commercialPersuade = speechStep?.action === 'persuade' && /\b(?:haggle|barter|bargain|price|passage|fare)\b/i.test(action);
  const priorFoe = extras?.priorState?.activeEncounter?.name ?? null;
  const bargainNamed = commercialPersuade ? namedAddressee(state, action, speechStep, priorFoe) : null;
  const bargainPresent = !!(
    bargainNamed
    && bargainNamed.trim().toLowerCase() !== actor.toLowerCase()
    && nameHere(state, bargainNamed)
    && isLivingPresentName(state, bargainNamed)
  );
  if ((offer || speechStep) && (!commercialPersuade || bargainPresent)) {
    const namedRaw = namedAddressee(state, action, speechStep, priorFoe);
    const named = namedRaw && namedRaw.trim().toLowerCase() !== actor.toLowerCase() ? namedRaw : null;
    const untargetedCall = !named && !offer && speechStep?.action === 'talk';
    const listeners = speakersHere(state);
    const sole = listeners.length === 1 ? listeners[0] : null;
    const mute = !!named && cannotAnswer(state, named);
    const here = named ? !mute && nameHere(state, named) && isLivingPresentName(state, named) : listeners.length > 0;
    const missing = untargetedCall ? false : !here;
    const kind: SettledTurnKind = offer ? 'offer' : speechStep?.action === 'ask_about' || /\b(?:ask|where|whether|what|point me)\b/i.test(action) ? 'ask' : 'talk';
    // Words put to nobody by name still land on whoever is here, so the page never claims an empty room.
    const addressee = missing ? null : (named ?? sole ?? (untargetedCall ? null : listeners[0]!));
    const bound = addressee && addressee.trim().toLowerCase() !== actor.toLowerCase() ? addressee : null;
    const question = kind === 'ask' || /\b(?:ask|where|whether|what|how|who|why|point me|worth|about)\b/i.test(action);
    const claim = resolveClaimedWork(state, action);
    const obligations = conversationObligations(action, bound, question, offer);
    const tradeDone = offer && tradeCompletedThisTurn(state, action, extras);
    const answers = untargetedCall && !bound
      ? []
      : commercialPersuade && bound
        ? [openResponse(state, bound, askedSubject(action))]
        : settleConversationAnswers(state, action, bound, question, offer, missing || !bound, extras);
    const gained = extras?.priorState ? inventoryNamesGained(extras.priorState, state) : [];
    const answerSlots = answers.filter((row) => row.kind !== 'open').map((row) => row.fact);
    const questOutcome = [...(extras?.questSteps ?? []), ...(extras?.questCues ?? [])].map((row) => row.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const villagersOffer = /\bvillagers?\b/i.test(action);
    const offerTopic = /\bherbalist\b/i.test(action) ? ' to find the herbalist' : '';
    const tradeFact = tradeDone && bound
      ? `${actor} traded with ${bound}${gained.length ? ` for ${gained.join(', ')}` : ''}.`
      : '';
    const claimFact = claim.claimed && !claim.available ? claim.reason : '';
    const factSlots = uniquePageSlots(untargetedCall && !bound
      ? [`${actor} called out.`]
      : missing || !bound
      ? [
          villagersOffer
            ? `No villagers are here. Nobody is present to receive the offer${offerTopic}.`
            : mute
              ? `${actor} spoke to ${named}, which cannot speak.`
            : `${named ?? 'The recipient'} is not here.${offer ? ` Nobody is present to receive the offer${offerTopic}.` : ''}`,
          ...answerSlots,
        ]
      : [
          ...(claimFact ? [claimFact] : []),
          ...(tradeFact ? [tradeFact] : []),
          ...questOutcome,
          ...(answerSlots.filter(Boolean)),
        ]);
    const refused = !missing && persuasionFailed(state, action);
    const pageFacts = factSlots;
    // What the player did. Whether and how the person answers belongs to the writer, so no fact claims an answer.
    const openFact = bound && answers.some((row) => row.kind === 'open')
      ? `${actor} ${offer ? `made ${bound} an offer` : kind === 'ask' ? `asked ${bound} a question` : `talked to ${bound}`} ${underwayHereLabel(state) ? 'on' : 'at'} ${prosePlaceName(state)}.`
      : '';
    return {
      ...base,
      kind,
      targets: bound ? [bound] : named ? [named] : [],
      outcome: missing || !bound ? 'failure' : refused ? 'refusal' : 'success',
      reason: missing || !bound ? 'No recipients are present.' : refused ? 'The persuasion was refused.' : undefined,
      fact: refused
        ? `${bound ?? 'The person here'} refused.`
        : (factSlots.join(' ') || openFact),
      required: pageFacts,
      pageSlots: pageFacts,
      verb: refused ? 'refused' : 'spoke',
      eventOutcome: 'spoke',
      speech: {
        addressee: bound,
        missingRecipients: untargetedCall ? false : missing || !bound,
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

  const searchStep = steps.find((step) => step.action === 'search');
  if (searchStep && !flee && !fightEnded) {
    const place = soughtPlaceFact(state, searchStep.clause ?? action, prosePlaceName(state));
    const receipt = extras?.engineResult?.match(/\bSearch: you ([^.;]+)/)?.[1];
    const fact = place ?? (receipt ? `${actor} ${receipt.trim()}.` : '');
    if (fact) {
      return {
        ...base,
        kind: 'observe',
        targets: [],
        outcome: /\b(?:no|nothing)\b/i.test(fact) ? 'failure' : 'success',
        fact,
        required: [fact],
        pageSlots: [],
        verb: 'inspected',
        eventOutcome: 'inspected',
      };
    }
  }

  const takeStep = steps.find((step) => step.action === 'take');
  if (takeStep) {
    const raw = (takeStep.target ?? takeStep.clause ?? action).replace(/^(?:i\s+)?(?:take|loot|pick up)\s+(?:the\s+)?/i, '').trim() || 'item';
    const heldItem = (state.inventory ?? []).find((row) => (row.name ?? '').toLowerCase().includes(raw.toLowerCase()) || raw.toLowerCase().includes((row.name ?? '').toLowerCase()));
    const fact = heldItem?.name ? `${actor} already held the ${heldItem.name}.` : `${actor} found nothing to take.`;
    return {
      ...base,
      kind: 'other',
      targets: [raw],
      outcome: heldItem ? 'success' : 'failure',
      fact,
      required: [fact],
      pageSlots: [fact],
      verb: 'took',
      eventOutcome: heldItem ? 'resolved' : 'blocked',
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
        eventOutcome: won ? 'killed' : 'blocked',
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
      eventOutcome: 'fled',
    };
  }

  // A handover is its own deed. It succeeds only when the load left the bag; otherwise it is blocked and nothing moves.
  if (/\bhand(?:s|ed|ing)?\b.+\bover\b|\b(?:give|deliver|return)\b.+\b(?:package|parcel|medallion|proof|invitation|goods|it)\b/i.test(action)) {
    const before = extras?.priorState?.inventory ?? [];
    const after = state.inventory ?? [];
    const left = before.some((item) => {
      const now = after.find((row) => row.id === item.id || row.name === item.name);
      return (now?.quantity ?? 0) < (item.quantity ?? 1);
    });
    const credited = (extras?.questSteps ?? []).some((row) => /\bhand/i.test(row));
    const done = left || credited;
    const fact = done
      ? ''
      : `${actor} could not hand it over. The handover is blocked.`;
    return {
      ...base,
      kind: 'other',
      targets: [],
      outcome: done ? 'success' : 'failure',
      reason: done ? undefined : fact,
      fact: fact || undefined,
      required: fact ? [fact] : [],
      pageSlots: fact ? [fact] : [],
      verb: done ? 'used' : 'waited',
      eventOutcome: done ? 'resolved' : 'blocked',
    };
  }

  // A fight that ended this turn is the settled fact, however the player worded the turn.
  if (fightEnded) return fightRecord();

  const levelSlots = progression?.leveled ? formatLevelSlots(progression, sheet) : [];
  const priorClass = extras?.priorState?.character?.classId ?? extras?.priorState?.character?.srd?.classId;
  const nextClass = state.character?.classId ?? state.character?.srd?.classId;
  const className = nextClass && nextClass !== priorClass
    ? (state.engineMode === 'litrpg' ? litrpgClassName(state.character) : nextClass)
    : null;
  const classFact = className ? `${actor} chose ${className}.` : '';
  const fact = [...(extras?.questSteps ?? []), classFact, ...levelSlots].filter(Boolean).join(' ');

  return {
    ...base,
    kind: 'other',
    targets: [],
    outcome: 'success',
    verb: 'used',
    eventOutcome: 'resolved',
    required: fact ? [fact] : [],
    pageSlots: fact ? [fact] : [],
    ...(fact ? { fact } : {}),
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

function slotKey(slot: string): string {
  return slot.replace(/\s+/g, ' ').trim().replace(/\.$/, '').toLowerCase();
}

function dropRepeatedSentences(prose: string): string {
  const sentences = splitProseSentences(prose ?? '').map((row) => row.trim()).filter(Boolean);
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const sentence of sentences) {
    const key = slotKey(sentence);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    kept.push(sentence);
  }
  return kept.join(' ').replace(/\s+/g, ' ').trim();
}

/** A prepended ledger line ends as its own sentence before the writer's scene. */
function ledgerLine(slot: string): string {
  const text = (slot ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  if (/[.!?]["'”’]?$/.test(text)) return text;
  return `${text}.`;
}

function uniquePageSlots(slots: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const slot of slots) {
    const key = slotKey(slot ?? '');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(slot);
  }
  return out;
}

function requiredPageParts(record: SettledTurnRecord): string[] {
  const answers = (record.speech?.answers ?? []).filter((row) => row.kind !== 'open').map((row) => row.fact).filter(Boolean);
  const answerKeys = new Set(answers.map(slotKey));
  const mechanical = (record.required ?? []).filter((slot) => slot && !answerKeys.has(slotKey(slot)));
  const readout = systemReadoutBlock(record);
  return uniquePageSlots([...(readout ? [readout] : []), ...mechanical, ...answers].filter(Boolean));
}

/** Compose code-owned factual slots into the page. Idempotent. System lines stay whole. */
export function composeSettledPage(state: GameState, prose: string): string {
  const record = state.completedEvent?.settledTurn;
  const text = (prose ?? '').replace(/\s+/g, ' ').trim();
  if (!record) return text;
  const readout = systemReadoutBlock(record);
  let next = text;
  if (readout && !next.includes(readout)) {
    next = `${ledgerLine(readout)} ${next}`.replace(/\s+/g, ' ').trim();
  }
  next = next.replace(/\b[A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)? does not know\.\s*/g, '').replace(/\s+/g, ' ').trim();
  next = next.replace(/\b(?:reading_people|informant)\b/gi, '').replace(/Manner:\s*\w+\.?/gi, '').replace(/\s+/g, ' ').trim();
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
  next = roadInWords(next, state);
  next = next.replace(/\bbetween\s+([^.]{2,40}?)\s+and\s+\1\b/gi, 'on the road');
  const missing = requiredPageParts(record).filter((slot) => {
    if (!slot || slot === readout || slotAlreadyOnPage(next, slot, record)) return false;
    if (/I heard you, and I will answer from what I know of|I am here at |I am here, and I remember|stayed in the talk|stayed in sight|stayed as it was|is still here|named no terms yet|kept the turn moving|kept watch/i.test(slot)) return false;
    return true;
  });
  if (missing.length) next = `${uniquePageSlots(missing).map(ledgerLine).filter(Boolean).join(' ')} ${next}`.replace(/\s+/g, ' ').trim();
  next = next.replace(/(?:^|[.!?]\s+)No token\.\s*/gi, ' ').replace(/\s+/g, ' ').trim();
  next = dropRepeatedSentences(next);
  next = next.replace(/\b((?:the road|[A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)*) is still ahead\.)(?:\s+\1)+/gi, '$1');
  next = next.replace(/\bthe road is still ahead\.\s*the road is still ahead\./gi, 'the road is still ahead.');
  if (record.kind === 'travel') {
    const dest = (record.targets[0] ?? '').trim();
    if (dest && !isRoadLabel(dest) && !/^the road$/i.test(dest) && !next.toLowerCase().includes(dest.toLowerCase()) && !/\bstill ahead\b/i.test(next)) {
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
  if (lootNames.length) {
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
  next = next.replace(/\.{2,}/g, '.').replace(/\s+/g, ' ').trim();
  if (next && !/[.!?]"?$/.test(next)) next = `${next}.`;
  return next;
}

function writerNarratesInsight(text: string, target: string): boolean {
  if (!target || !new RegExp(`\\b${target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text)) return false;
  return /\b(?:studied|watched|kept|shoulders|door|hands|pause|looked|observed|read|glanced|tell|notice|saw)\b/i.test(text);
}

/** The known place, or the place an open quest step is taken at, that this look is aimed at while the player stands elsewhere. */
function placeLookedAt(state: GameState, action: string): string | null {
  if (state.journey) return null;
  const said = action.toLowerCase();
  const here = `${state.currentLocation ?? ''} ${prosePlaceName(state)}`.toLowerCase();
  const steps = (state.quests ?? []).filter((quest) => quest.status === 'active').flatMap((quest) => quest.objectives ?? []);
  const names = [
    ...(state.places ?? []).map((row) => row.name),
    ...hubsForBibleId(state.campaignBibleId).map((row) => row.name),
    ...steps.map((step) => step.target?.place ?? step.place ?? step.placeId ?? ''),
  ];
  return names.find((name) => (name ?? '').trim().length >= 4 && said.includes(name.toLowerCase()) && !here.includes(name.toLowerCase())) ?? null;
}

const SETS_OUT = /\b(?:travel|journey|ride|march|set\s+(?:out|off)|make\s+my\s+way|return)\b/i;

/** A move that left the player where they stood, and why. Null when they moved, or only crossed the room. */
function tripNotMade(state: GameState, prior: GameState | undefined, action: string, dest: string, actor: string): string | null {
  const here = prosePlaceName(state);
  const foe = state.activeEncounter && (state.activeEncounter.hp ?? 0) > 0 ? state.activeEncounter.name : '';
  const moved = !prior
    || prior.currentLocation !== state.currentLocation
    || (!!state.journey && (state.journey.to !== prior.journey?.to || state.journey.legsDone !== prior.journey?.legsDone || (state.journey.legHoursSpent ?? 0) !== (prior.journey?.legHoursSpent ?? 0)))
    || (prior.sceneFacts?.hereSpot?.spot ?? '') !== (state.sceneFacts?.hereSpot?.spot ?? '');
  if (moved) return null;
  if (foe) return `${foe} blocks the way. ${actor} is still at ${here}.`;
  if (!dest || state.journey) return null;
  if (dest.toLowerCase() === here.toLowerCase()) return `${actor} is already at ${here}.`;
  return SETS_OUT.test(action) || isKnownPlace(state, dest) || /^[A-Z]/.test(dest) ? `${actor} did not reach ${dest}. ${actor} is still at ${here}.` : null;
}

function isKnownPlace(state: GameState, name: string): boolean {
  const key = name.toLowerCase();
  return [...(state.places ?? []), ...hubsForBibleId(state.campaignBibleId)].some((row) => (row.name ?? '').toLowerCase() === key);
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
  const quoted = slot.match(/"([^"]+)"/)?.[1] ?? slot.match(/'([^']+)'/)?.[1];
  if (quoted && text.includes(quoted)) return true;
  const who = (record.speech?.addressee ?? '').trim();
  const actor = (record.actor ?? '').trim();
  if (who && (record.speech?.answers ?? []).some((row) => row.fact === slot)) {
    const fact = slot.replace(/\.$/, '').trim();
    if (fact && text.toLowerCase().includes(fact.toLowerCase())) return true;
    const spoken = slot.match(/"([^"]+)"/)?.[1] ?? slot.match(/'([^']+)'/)?.[1];
    if (spoken && text.toLowerCase().includes(spoken.replace(/\.$/, '').toLowerCase()) && attributedReplyOnPage(text, who)) return true;
    if (spoken && attributedReplyOnPage(text, who)) {
      const words = spoken.toLowerCase().match(/[a-z]{4,}/g) ?? [];
      const hits = words.filter((word) => text.toLowerCase().includes(word)).length;
      if (words.length >= 1 && hits >= Math.min(2, words.length)) return true;
    }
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
  if ((record.speech?.answers ?? []).some((row) => row.kind === 'open' && (row.fact === slot || !slot))) {
    const who = (record.speech?.addressee ?? '').trim();
    if (who && attributedReplyOnPage(text, who)) return true;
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
