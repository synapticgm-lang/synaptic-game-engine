/**
 * Architecture 1 — Retrospective Narrator (2026-09-08b).
 * Code resolves facts first; the writer only narrates a completed event in past tense.
 */
import type { GameState, LogEntry, NarrativePerspective, ReadingLevel, Settings } from './types.ts';
import { filterRetiredFromAllowlist, formatPlayerPronounRail, formatEstablishedOpeningScene, formatPcNameClashRail } from './openingWriterNotes.ts';
import { isCatalogCastBlockedHere, scrubOpeningTurnProse } from './openingCatalogGuard.ts';
function foeCanSpeak(enc: { canSpeak?: boolean } | null | undefined): boolean { return enc?.canSpeak === true; }
import { isEncounterRoleLabel, proseEncounterLabel } from './proseItemName.ts';
import { narratesPcInThirdPerson, pcPov, pcStorySubject, povExample } from './narrativePov.ts';
import { cleanPlaceLabel, playerFacingLocation, proseRoomPlace, underwayHereLabel } from './locationName.ts';
import { isCrowdFillerToken, isSystemWindowLabel, realPresentPeople } from './chromeAuthority.ts';
import { selectRecentLogForContext } from './sceneContextTail.ts';
import { namesSomeoneElse, parsePlayerIntent, parsePlayerSteps, sheetContextFromState, type IntentKind } from './intentParser.ts';
import { choosePrimaryTurnEvent, primaryEventOwnsNarration, sealSettledTurn, settledTurnOwnsPacket, type PrimaryTurnEvent, type SettledTurnRecord } from './turnPrimaryEvent.ts';
import { missingObjectIssue, proseClaimsUngroundedWork, resolveClaimedWork } from './claimedWork.ts';
import { buildScenePlan } from './scenePlan.ts';
import { firstFightChoiceSet } from './rules/firstFightGate.ts';
import { formatInfoSheet } from './infoSheet.ts';
import { buildFactSheet, formatFactSheetForWriter, inventoryGainedThisTurn, type FactSheet } from './factSheet.ts';
import { formatRefRecords, formatSceneBlock, matchesOpeningWords, mentionFromScene, recalledSaidLines } from './sceneBlock.ts';
import { splitProseSentences } from './proseSentences.ts';
import { graphExitPads, matchGraphExitPad, shortRoomLabel } from './mapEngine.ts';
import {
  hubAliasLabels,
  hubsForBibleId,
  isCampaignHubToken,
  matchHub,
  outdoorHubTravelChoices,
  parseTravelDestination,
  placeCardFor,
  placeFirstSight,
} from './outdoorHubs.ts';
import { nearbyPlaceNames } from './placeNames.ts';
import { isJourneyUnderway, isRoadLabel, isTripHere, journeyVerbForActionId, meetingMoveBase, roadMeetingRef, travelBeatFact, withRoadMeetingEvent, writerEngineResult } from './travelJourney.ts';
import { hasWriterCueChrome } from './writerCueLines.ts';
import { peopleHere } from './scenePresence.ts';
import { isBookForbiddenLedgerLine } from './ledgerToProse.ts';
import { emptySceneFacts, placeBoundNameHere, propsHere } from './sceneFacts.ts';
import { formatPhysicalSceneFacts, travelAwayFromBarredGateFact } from './scenePhysical.ts';
import { isExplorableDungeon, isInteriorMap } from './placeAuthority.ts';
import {
  isDeadFoeReopenedAsLiving,
  matchesLastKillName,
  type LastKill,
} from './combatAuthority.ts';
import { isInternalMemoryNote, openingCastRecords, presentNpcRecords, recordsForEntries, sheetMemoryLine, stripGeneratorTags } from './npcRecords.ts';
import { hereSpotFact } from './hereSpot.ts';
import { gateFactLines } from './skillGates.ts';
import { sealedCastNames } from './beatContract.ts';
import { ledgerChangeFact, ledgerReadChanges, ledgerReadSnapshot } from './litrpgSystemWindow.ts';
import {
  applyOpeningHousingLine,
  formatSystemBlock,
  systemHousingWriterSentence,
  housingFromSystemBlock,
  hidesPart,
  systemHousingWriterClause,
  writerFacts,
  type SystemHousingId,
} from './systemHousing.ts';
import { isNeverCastTitle } from './neverCast.ts';
import { kitRefDisplay, turnUsesKit } from './inventory.ts';
import { isHealingItem, itemKinds, resolveCarriedConsumable } from './itemResolver.ts';
import { isAtmosphereOnlyBeat } from './semanticLoopDetector.ts';
import {
  hallTalkAsksPanel,
  hallTalkAsksRefuse,
  hallTalkAsksStayLeave,
  hallTalkAsksWant,
  hallTalkAsksWhere,
  hallTalkAsksWho,
  isHallTalkPlayerLine,
  isOpeningCardActLine,
  cardSceneMentionTokens,
  hallTalkTopic,
  hallTopicAlreadyAnswered,
  isNameTelegramProse,
  isOpeningNameGiveLine,
  lockedOpeningPcName,
  openingNameLockSpokenBeat,
  lineNamesOtherNpc,
  openingCastLabel,
  openingCastNames,
  openingCastStillHere,
  openingSpokenIdentityQuote,
  openingSpokenWant,
  openingWhoAskLine,
  proseAsksForPcName,
  shortCardOffer,
  shortCardWant,
  openOpeningOffer,
  openingSpokenRefuse,
  openingStayLeaveLine,
  openingWantLine,
  openingWhoAskLineFromLabel,
  playerAskedWhyPulled,
  sanitizeLockedNameBeat,
  countSameHallTopicRepeats,
  openingCastNote,
} from './openingEstablishment.ts';
import {
  inOpeningStartingArea,
  openingRiteIsOpen,
  stateForRiteWriter,
  openingRiteRefuseWriterFact,
  openingRiteWriterOffer,
} from './openingRiteFacts.ts';
/**
 * Brief 55 — closed verb union from legal action ids (not a free string / "acted" default).
 * Keep next to EventOutcome; do not add a second verb module.
 */
export type EngineVerb =
  | 'chose'
  | 'spoke'
  | 'traveled'
  | 'inspected'
  | 'used'
  | 'read'
  | 'attacked'
  | 'fled'
  | 'parleyed'
  | 'left'
  | 'waited'
  | 'looted';

export type EventOutcome =
  | 'killed'
  | 'bloodied'
  | 'hit'
  | 'missed'
  | 'fled'
  | 'caught'
  | 'spoke'
  | 'arrived'
  | 'set out'
  | 'left'
  | 'inspected'
  | 'looted'
  | 'waited'
  | 'used'
  | 'spawned'
  | 'defeated'
  | 'fight opened'
  | 'blocked'
  | 'slipped away'
  | 'resolved'
  /** Brief 54 — origin / Quick start committed a background; not a no-op. */
  | 'chose';

const PACKET_OUTCOMES: readonly EventOutcome[] = [
  'killed', 'bloodied', 'hit', 'missed', 'fled', 'caught', 'spoke', 'arrived', 'set out', 'left',
  'inspected', 'looted', 'waited', 'used', 'spawned', 'defeated', 'fight opened', 'blocked',
  'slipped away', 'resolved', 'chose',
];

/** Brief 55 — which packet invariant failed (typed; never prose-matched). */
export type PacketInvariantCheck =
  | 'missing-action-id'
  | 'unknown-verb'
  | 'missing-target'
  | 'noop-outcome';

export type PacketInvariantFailure = {
  check: PacketInvariantCheck;
  actionId?: string;
  turn: number;
  detail?: string;
};
export interface CompletedEventPacket {
  turn: number;
  actor: string;
  /** 28n — PC name + gender so the writer prompt can follow the PC in third person. */
  pc?: { name: string | null; gender: string | null };
  /**
   * Brief 14 — legal engine action id when the click or typed line matched the offered list.
   * Verb is derived from this id, never from an English phrase list.
   */
  actionId?: string;
  /**
   * Brief 47 — bound entity ids from the committed chip (npc:/sign:/place:/…), same turn as actionId.
   * Writer-facing packet prints these; never invent a catalog name outside this list.
   */
  targetIds?: string[];
  verb: string;
  target?: string;
  outcome: EventOutcome;
  damage?: number;
  hp?: { current: number; max: number };
  loot: string[];
  xp: number;
  witnesses: string[];
  /** 29z3 — info-sheet lines for people here who have met the player. */
  knownBy?: string[];
  /** Engine-made townsfolk here: name, job, one motive, one fear, one way of speaking. */
  townsfolk?: string[];
  /** How people here are toward the player now, and the engine event that made them so. */
  stances?: string[];
  /** 29z3 — skill-gated locks in reach and whether they open. */
  gates?: string[];
  location: string;
  lastKill?: LastKill;
  justKilled: boolean;
  combatLive: boolean;
  mood?: string;
  phase?: string;
  allowlist: string[];
  playerAction: string;
  /** Typed craft/offer of an item or tool Jax does not carry and this room does not hold. */
  groundingConstraint?: string;
  /** Typed crowd or mediate act when fewer than two people are here and no crowd is on the record. */
  crowdConstraint?: string;
  /** Hard mechanical truth for this turn: craft, drink, and stat spend that did or did not happen. */
  mechanicalConstraint?: string;
  /** True only when the bag gained an item this turn. */
  itemsAdded?: boolean;
  /** True only when this turn's craft record says the player made the item. */
  playerCrafted?: boolean;
  /** True only when a stat allocation rose this turn. */
  statPointSpent?: boolean;
  /** Travel this turn, from the place left to the place reached. */
  travelConstraint?: string;
  /** 29z8 — who/want/where… asked this turn, and how often the player has asked it (1 = first). */
  talkTopic?: string;
  talkAsked?: number;
  /** Code checks only (collage, talk repeat). The writer reads `infoSheet` instead. */
  recentBeats: string[];
  /**
   * The opening sentence of the last two committed beats and of earlier beats that answered this same
   * player line: already on the page wherever the camera now stands (`pageOpeners`).
   */
  pageOpeners?: string[];
  /**
   * Brief 49 — log entry id of the last committed GM story bubble (already on the page).
   * Writer must not reprint that bubble as this beat. Body stays on the turn log (no second store).
   */
  alreadyShownStoryTurnId?: string;
  /** Turn number for `alreadyShownStoryTurnId` (writer-facing). */
  alreadyShownStoryTurn?: number;
  /** 29z9i — the diary the writer reads in place of raw recent turns (`infoSheet.ts`). */
  infoSheet?: string;
  /**
   * Talk envelope computed once on the client (`buildTalkEnvelope`) and stored on the packet.
   * The edge prints this string. It does not rebuild it (the edge talk module is a stub).
   */
  talkContext?: string;
  /** Second draft only: what was wrong with the first one. */
  rewriteRequest?: string;
  /** Locked weather / ground / terrain / gate access for this beat. */
  physicalScene?: string[];
  /** Live HP/MP/SP the writer must not contradict. */
  resources?: { hp: number; maxHp: number; mp?: number; maxMp?: number; sp?: number; maxSp?: number; level?: number };
  /** This turn's check, when one resolved. */
  lastCheck?: { label: string; outcome: string };
  /** Lifeline recovery after a lost fight. The writer must narrate the defeat. */
  lifelineFact?: string;
  /** Item spent this turn. The writer names this item, not another carried thing. */
  consumedItem?: string;
  /** q72 — one fixed SCENE block (PRESENT/CREATURES/ITEMS/EXITS/SAID/RECENT[/HERE SO FAR]). */
  sceneBlock?: string;
  /** q72 — REF <id> records only for ids referenced this turn (cap 3). */
  refRecords?: string;
  /** 29z9k — reading level + swearing / violence-detail switches (Kid Mode forces child, both off). */
  reader?: ReaderFlags;
  /** 10c — consecutive inspect/wait in this HERE (0 during live combat). */
  inspectStreak: number;
  waitStreak: number;
  /** Ledger noun for tier-2/3 stitch (exit, searchedEmpty, or prop). */
  focusNoun?: string;
  /** 10d — card CAST / why, for hall-talk answers (not settle stubs). */
  answerWho?: string;
  answerWhoQuote?: string;
  answerWant?: string;
  /** 12d — stay/leave bargain from the card (grain-ship home/earth). */
  answerStayLeave?: string;
  /** 13a — offered page / ribbon line so card acts never settle-stub. */
  answerOffer?: string;
  /** The card's own want, handed to the writer as a fact when the player asks what they want at the card. */
  cardWant?: string;
  /** The card's offer while it is still open, with the same trigger as `cardWant`. */
  cardOffer?: string;
  /** XP-D1 OPEN — LitRPG Opening Rite pending offer; prose must end on it. */
  openingRiteOffer?: string;
  playerPronounRail?: string;
  /** The player's name is also a story NPC's name: two different people. */
  pcNameClash?: string;
  establishedOpeningScene?: string;
  /** XP-D1 OPEN — refuse path writer fact (System persists, no punishment). */
  openingRiteRefusePersist?: string;
  /** 11b — mode-safe spoken identity (no Pactborn on tabletop). */
  engineMode?: string;
  /** Locked clock slot so dawn/night/morning cannot drift in the prose. */
  timeOfDay?: string;
  /** 14a — this-turn ledger ids for token prose. Single source with compileRefEnum. */
  refEnum?: LedgerRef[];
  /** 14a — bound uses after a successful JSON beat (harvest prefers these). */
  tokenRefs?: TokenUseRef[];
  /** 27a — ledger place facts for stitch banks. */
  placeDescriptor?: string;
  /**
   * On a ledger read: what changed on the window since the last painted plate (null when there is no
   * earlier plate). The code-painted plate is the window; the writer never gets the sheet.
   */
  ledgerChanges?: string[] | null;
  /** Frozen LitRPG system housing, as one plain paragraph of the parts that are on. */
  systemBlock?: string;
  /** The player read the System window (Inspect the panel / Check Status): a ledger read, not an act in the room. */
  ledgerRead?: boolean;
  /** Full structured System sheet on an explicit read. */
  ledgerSheet?: string;
  /** Concrete observation grounded for a Read turn. */
  readObservation?: string;
  /** 28g — the engine's resolved result for the player's action (fight / flee / parley / rest). Required fact. */
  engineResult?: string;
  /**
   * M2 — per-step reader outcomes (done / not done + reason) for FactSheet.beat.steps.
   * Claims and system text stay off this list.
   */
  readerStepResults?: Array<{ tried: string; done: boolean; reason: string }>;
  /** Brief 103 — a problem a person raised or work they offered this turn; voiced, never declared a quest. */
  questCues?: string[];
  exitNames?: string[];
  /** 29y — did the state move this turn: the story narrates only the move the engine committed. */
  movement?: string;
  /** The journey leg committed this turn heads here (REF ENUM row): the travel line names it. */
  destinationRef?: LedgerRef;
  /**
   * M1 — one typed FactSheet for the writer (display names only). Replaces the second context
   * (info layer + info sheet dump). Settings slot reserved for 6b.
   */
  factSheet?: FactSheet;
  /** The turn's primary event, chosen once before this packet was built. */
  primaryEvent?: PrimaryTurnEvent;
  /** Settled turn record. Packet, manifest, fact sheet, talk envelope, and page slots read this. */
  settledTurn?: SettledTurnRecord;
  /** Immutable narration plan sealed with the packet. Publication reads this; it does not rebuild it from prose. */
  scenePlan?: import('./scenePlan.ts').ScenePlan;
  /** Real place records the writer may name. Never invented from the player line. */
  knownPlaces?: string[];
  /** Exclusive first-fight gate labels, from the same choice set the pad commits. */
  firstFightChoices?: string[];
}
// T10V — "Ping the System for bearings" is a ledger read (System answers with its plate), not an empty room act.
const LEDGER_READ_ACTION =
  /\bpanel\b|\bcheck status\b|\bping(?:\s+the)?\s+system\b|\bsystem\b[\s\S]{0,48}\b(?:bearings|level|status|panel)\b|\bcheck my (?:system panel|level)\b|^(?:read the device|look inward|ask the world|check your level|reach into the pocket|ping the system(?:\s+for\s+bearings)?)$/i;
/** A panel read that also spends a waiting point is a spend, not a read-only readout. */
const LEDGER_SPEND_ACTION =
  /\b(?:put|spend|assign|allocate|raise|add|invest|boost)\b[\s\S]{0,80}\b(?:constitution|strength|dexterity|intelligence|wisdom|charisma|con|str|dex|int|wis|cha)\b/i;
/** The one test for "the player read the ledger": the packet and the System window both ask it. */
export function isLedgerReadAction(action: string): boolean {
  const text = (action ?? '').trim();
  if (LEDGER_SPEND_ACTION.test(text)) return false;
  return LEDGER_READ_ACTION.test(text);
}
/** The floating panel is a ledger, not a prop, once the player is reading it. */
function stateWithoutSystemWindowProp(state: GameState): GameState {
  const props = state.sceneFacts?.props;
  if (!props?.some((p) => isSystemWindowLabel(p))) return state;
  return {
    ...state,
    sceneFacts: { ...state.sceneFacts!, props: props.filter((p) => !isSystemWindowLabel(p)) },
  };
}
function writerHousingClause(block?: string): string {
  return systemHousingWriterClause(housingFromSystemBlock(block));
}
/** What the player did on a ledger read, named for the frozen housing. The game paints the window itself. */
function ledgerReadEventLine(who: string, him: string, housing: SystemHousingId | null): string {
  switch (housing) {
    case 'worn_device': return `${who} read the worn device; the game shows the device.`;
    case 'private_window': return `${who} looked inward; the game shows the window.`;
    case 'world_status': return `${who} took stock of what the world knows of ${him}; the game shows what is known.`;
    case 'leftover_pocket': return `${who} reached into the pocket; the game shows the pocket.`;
    default: return `${who} read the System window; the game shows the window.`;
  }
}
function ledgerReadLabel(housing: SystemHousingId | null): string {
  switch (housing) {
    case 'worn_device': return 'DEVICE';
    case 'private_window': return 'WINDOW';
    case 'world_status': return 'STATUS';
    case 'leftover_pocket': return 'POCKET';
    default: return 'PANEL';
  }
}
/** The System window as a ref: a housed system that is not a worn device is not a thing in the scene. */
function housedWindowDisplay(state: GameState, prop: string): string | null {
  const housing = state.systemHousing?.housing;
  if (!housing) return prop;
  return housing === 'worn_device' ? 'worn device' : null;
}
/** `window` is the LitRPG System window: only the PC sees it, not a thing in the room. */
export type LedgerRefClass = 'place' | 'person' | 'creature' | 'corpse' | 'prop' | 'kit' | 'carried' | 'companion' | 'window' | 'meeting';
export type TokenUse = 'speaker' | 'actor' | 'addressed' | 'corpse' | 'prop_used' | 'worn' | 'place';
export interface LedgerRef {
  tok: string;
  id: string;
  display: string;
  klass: LedgerRefClass;
  /** How the writer may use this ref, printed on its REF ENUM line. */
  note?: string;
  /** A live foe known only by its kind ("Hollow Road Captain") that can talk. */
  speaks?: true;
}
export interface TokenUseRef {
  tok: string;
  id: string;
  use: TokenUse;
}
const WRITER_RHYTHM_WINDOW = 2;
const WRITER_RHYTHM_CHAR_CAP = 500;
/** Same character bound as a stored NPC quote (recordSpokenTopics). The ellipsis matches the info-sheet clip. */
const EARLIER_PLAYER_CHARS = 180;

function renderEarlierPlayer(raw: string): string {
  if (raw.length <= EARLIER_PLAYER_CHARS) return raw;
  return `${raw.slice(0, EARLIER_PLAYER_CHARS - 1).trimEnd()}…`;
}

/**
 * A player line from at least eight turns ago, when this turn repeats its first four words.
 * Separate from NPC quote recall. Blank input does not read the log. At most two lines.
 * The embedded line keeps its opening and is cut at the NPC quote bound.
 */
export function recalledPlayerLines(state: GameState, playerInput: string): string[] {
  const turn = state.turn ?? 0;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const entry of state.log ?? []) {
    if (entry.role !== 'player') continue;
    const saidTurn = entry.turn ?? 0;
    if (turn - saidTurn < 8) continue;
    const raw = String(entry.content ?? '').replace(/\s+/g, ' ').trim();
    const key = raw.toLowerCase();
    if (!raw || seen.has(key) || !matchesOpeningWords(playerInput ?? '', raw)) continue;
    seen.add(key);
    out.push(`EARLIER PLAYER (T${saidTurn}): "${renderEarlierPlayer(raw)}"`);
    if (out.length >= 2) break;
  }
  return out;
}

function lastPlayerAction(state: GameState, playerInput?: string): string {
  const typed = (playerInput ?? '').replace(/\s+/g, ' ').trim();
  if (typed) return typed;
  const log = state.log ?? [];
  for (let i = log.length - 1; i >= 0; i--) {
    if (log[i]?.role === 'player' && log[i]?.content?.trim()) return String(log[i].content).trim();
  }
  return '';
}
/** TT31 — a tabletop beat is a short table description: at most this many words (asked in the packet, cut on commit). */
export const TABLETOP_BEAT_WORDS = 100;

const TYPED_LINE_KIND = 'typed';
const INTENT_KINDS: Record<IntentKind, true> = {
  observe: true,
  move: true,
  talk: true,
  attack: true,
  use_item: true,
  cast: true,
  rest: true,
  search: true,
  flee: true,
  refuse: true,
  other: true,
};

function isIntentKind(raw: string): raw is IntentKind {
  return Object.prototype.hasOwnProperty.call(INTENT_KINDS, raw);
}

const TYPED_STEP_VERBS: Record<string, EngineVerb> = {
  system_read: 'read',
  stat_spend: 'used',
  stat_refuse: 'used',
  craft: 'used',
  inspect: 'inspected',
  insight: 'inspected',
  status_read: 'read',
  mediate: 'spoke',
  ask_about: 'spoke',
  deal: 'spoke',
  buy: 'used',
  take: 'looted',
  persuade: 'spoke',
  intimidate: 'spoke',
  deceive: 'spoke',
  sneak: 'traveled',
  recall: 'spoke',
};

/** D-100 — the verb for a typed-box line, from the engine's own intent kind (travel extras decide the move result). */
function typedLineVerb(kind: IntentKind): EngineVerb {
  switch (kind) {
    case 'talk':
    case 'refuse':
      return 'spoke';
    case 'observe':
    case 'search':
      return 'inspected';
    case 'attack':
      return 'attacked';
    case 'flee':
      return 'fled';
    case 'rest':
      return 'waited';
    case 'use_item':
    case 'cast':
    case 'other':
      return 'used';
    case 'move':
      return 'traveled';
    default: {
      const never: never = kind;
      return never;
    }
  }
}

/**
 * D-100 — the one id a free-typing-box line gets when it matches no committed chip: `typed:<IntentKind>` from the
 * engine's own parsePlayerIntent. Clicks never come here, so a label-only button still fails missing-action-id.
 */
export function typedLineActionId(state: GameState, line: string): string {
  const step = parsePlayerSteps(line, sheetContextFromState(state)).steps[0];
  if (step && step.action !== 'other') {
    return `${TYPED_LINE_KIND}:${step.action}`;
  }
  return `${TYPED_LINE_KIND}:${parsePlayerIntent(line, state).kind}`;
}

/** A person's Talk chip (`person:<id>:talk`); their Ask-about, Read and Press chips are other person actions. */
export function isPersonTalkActionId(actionId: string | null | undefined): boolean {
  const id = actionId ?? '';
  return id.startsWith('person:') && id.endsWith(':talk');
}

/**
 * Brief 14 / 55 — map a legal engine action id to the closed EngineVerb union.
 * Unknown kinds are null (invalid), never a catch-all "acted".
 * No English phrase scan of the player's line.
 */
export function verbFromActionId(actionId: string | null | undefined): EngineVerb | null {
  const id = (actionId ?? '').trim();
  if (!id) return null;
  if (id === 'opening:accept' || id === 'opening:refuse') return 'spoke';
  const head = (id.split('|')[0] ?? id).trim();
  const parts = head.split(':').map((p) => p.trim()).filter(Boolean);
  const kind = (parts[0] ?? head).trim();
  const tail = (parts[parts.length - 1] ?? '').trim().toLowerCase();
  // Brief 47 — typed action-id shapes from briefs 12/14 (person:/exit:/object:/quest-route:/origin:).
  if (kind === 'origin' || kind === 'pyoa' || kind === 'class' || kind === 'stat') return 'chose';
  if (kind === 'box') return 'used';
  if (kind === 'bounty' || kind === 'recruit' || kind === 'romance' || kind === 'quest-offer') return 'spoke';
  if (kind === 'ending') return 'chose';
  if (kind === 'pickup') return 'looted';
  if (kind === TYPED_LINE_KIND) {
    if (isIntentKind(tail)) return typedLineVerb(tail);
    return TYPED_STEP_VERBS[tail] ?? null;
  }
  if (kind === 'first-fight') {
    if (tail === 'talk') return 'spoke';
    if (tail === 'fight') return 'attacked';
    if (tail === 'back-off') return 'fled';
    return null;
  }
  if (kind === 'person' || kind === 'shop') {
    if (tail === 'insight' || tail === 'read' || tail === 'skill') return 'inspected';
    if (tail === 'talk' || tail === 'agenda' || tail === 'press' || tail === 'trade' || tail === 'ask') {
      return 'spoke';
    }
    return null;
  }
  if (kind === 'journey') return journeyVerbForActionId(id) as EngineVerb | null;
  if (kind === 'exit' || kind === 'travel') return 'traveled';
  if (kind === 'object' || kind === 'item' || kind === 'prop') {
    if (tail === 'search' || tail === 'loot') return 'inspected';
    if (tail === 'use') return 'used';
    if (tail === 'inspect' || tail === 'examine' || tail === 'read') return 'inspected';
    return null;
  }
  if (kind === 'quest-route') {
    // Route id segment …-sign is a rumour/sign read (not a place search).
    if (/-sign$/i.test(tail) || tail === 'sign' || parts.some((p) => /^sign$/i.test(p) || /-sign$/i.test(p))) {
      return 'read';
    }
    if (/-place$/i.test(tail) || /-object$/i.test(tail)) return 'inspected';
    if (/-person$/i.test(tail) || /-standing$/i.test(tail) || /-contact$/i.test(tail)) return 'spoke';
    if (/-study$/i.test(tail) || /-system$/i.test(tail) || /-skill$/i.test(tail)) return 'read';
    return null;
  }
  if (kind === 'sign') return 'read';
  if (kind === 'INTENT_ATTACK' || kind === 'fight') return 'attacked';
  if (kind === 'INTENT_FLEE') return 'fled';
  if (kind === 'INTENT_PARLEY') return 'parleyed';
  if (
    kind === 'INTENT_TRAVEL_NORTH'
    || kind === 'INTENT_TRAVEL_SOUTH'
    || kind === 'INTENT_TRAVEL_EAST'
    || kind === 'INTENT_TRAVEL_WEST'
    || kind === 'INTENT_TRAVEL_UP'
    || kind === 'INTENT_TRAVEL_DOWN'
    || kind === 'INTENT_TRAVEL_HUB'
    || kind === 'INTENT_ENTER'
    || kind === 'travel'
  ) {
    return 'traveled';
  }
  if (kind === 'INTENT_LEAVE' || kind === 'INTENT_EXIT') return 'left';
  if (
    kind === 'INTENT_TALK'
    || kind === 'INTENT_ASK'
    || kind === 'INTENT_LISTEN'
    || kind === 'INTENT_PRESS'
    || kind === 'INTENT_DEMAND'
    || kind === 'INTENT_GREET'
    || kind === 'INTENT_INTRODUCE'
    || kind === 'INTENT_ASK_WHERE'
    || kind === 'INTENT_ASK_WHO'
    || kind === 'INTENT_PROTEST'
    || kind === 'INTENT_GIVE_NAME'
    || kind === 'free-input'
  ) {
    return 'spoke';
  }
  if (
    kind === 'INTENT_INSPECT'
    || kind === 'INTENT_LOOK_AROUND'
    || kind === 'INTENT_EXAMINE_ROOM'
    || kind === 'INTENT_SCOUT'
    || kind === 'INTENT_SEARCH'
    || kind === 'INTENT_INSPECT_CHEST'
    || kind === 'INTENT_INSPECT_CRATE'
    || kind === 'INTENT_INSPECT_DOOR'
    || kind === 'INTENT_INSPECT_PANEL'
    || kind === 'INTENT_STATUS'
  ) {
    return 'inspected';
  }
  if (kind === 'INTENT_WAIT' || kind === 'INTENT_REST') return 'waited';
  if (kind === 'scene') {
    if (tail === 'look') return 'inspected';
    if (tail === 'wait') return 'waited';
    return null;
  }
  if (kind === 'INTENT_LOOT') return 'looted';
  // The dying pad's typed chips (death save, present-ally stabilise, healing potion) are all resolved by
  // resolveDeathSaveTurn. The potion already mapped to 'used'; the other two dying actions share that verb.
  if (kind === 'dying' && (parts[1] === 'potion' || parts[1] === 'death-save' || parts[1] === 'stabilise')) return 'used';
  // Typed journey onward ids (brief 91) — not a catch-all for every label:.
  if (kind === 'label') {
    if (tail === 'walk on' || tail === 'travel on' || tail === 'press on') return 'traveled';
    return null;
  }
  return null;
}

/**
 * Brief 14 — resolve a click (action id) or typed line against the engine's offered chips.
 * Exact label match against that list only — no synonym / phrase recogniser.
 */
export function resolveActionIdFromState(state: GameState, input: string): string | null {
  const t = (input ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  if (/^origin:/i.test(t)) return t.toLowerCase();
  const chips = state.offeredPad?.chips ?? [];
  const byId = chips.find((c) => (c.actionId ?? '') === t);
  if (byId?.actionId) return byId.actionId;
  const low = t.toLowerCase();
  const byLabel = chips.find((c) => (c.label ?? '').replace(/\s+/g, ' ').trim().toLowerCase() === low);
  if (byLabel?.actionId) return byLabel.actionId;
  // Repair-hold recovery buttons are engine actions even when they are not on the offered pad.
  if (low === 'look around' || low === 'look about') return 'INTENT_LOOK_AROUND';
  if (low === 'check what you carry') return 'INTENT_INSPECT';
  if (low === 'confirm push on') return 'journey:push-on:confirm';
  if (low === 'cancel') return 'journey:push-on:cancel';
  // A travel chip id or its label still resolves after the pad is cleared or restamped.
  if (/^(?:exit|person|object|item|prop|quest-route|journey|typed|stat|class|origin|travel):/i.test(t) && verbFromActionId(t)) {
    return t;
  }
  const travelToward = t.match(/^travel toward\s+(.+)$/i);
  if (travelToward?.[1]?.trim()) return `exit:${travelToward[1].trim()}:travel`;
  // Brief 47 — origin / Quick start after the chip pad was cleared still maps to the committed origin id.
  const origin = (state.character?.origin ?? '').trim();
  if (origin && (low === 'quick start' || /^origin:/i.test(t))) {
    return `origin:${origin}`;
  }
  return null;
}

/** Brief 47 — the offered chip that matches this click or typed line (action id or label). */
export function resolveOfferedChipFromState(
  state: GameState,
  input: string,
): { actionId?: string; entityId?: string; label?: string } | null {
  const t = (input ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  const chips = state.offeredPad?.chips ?? [];
  const byId = chips.find((c) => (c.actionId ?? '') === t);
  if (byId) return { actionId: byId.actionId, entityId: byId.entityId, label: byId.label };
  const low = t.toLowerCase();
  const byLabel = chips.find((c) => (c.label ?? '').replace(/\s+/g, ' ').trim().toLowerCase() === low);
  if (byLabel) return { actionId: byLabel.actionId, entityId: byLabel.entityId, label: byLabel.label };
  if (/^origin:/i.test(t)) return { actionId: t.toLowerCase(), entityId: t.toLowerCase(), label: t };
  return null;
}

/** The carried consumable the typed line means: its full name, or any description every word of which fits it. */
export function resolveItemIdFromState(state: GameState, input: string): string | null {
  return resolveCarriedConsumable(state.inventory, input)?.id ?? null;
}

/** Packet / loiter helper: verb from the resolved action id (hall-talk lines stay spoken via isHallTalkPlayerLine). */
export function resolveVerbFromState(state: GameState, input: string): EngineVerb | null {
  const actionId = resolveActionIdFromState(state, input);
  if (actionId) return verbFromActionId(actionId);
  const t = (input ?? '').replace(/\s+/g, ' ').trim();
  if (
    isHallTalkPlayerLine(t)
    || playerAskedWhyPulled(t)
    || hallTalkAsksStayLeave(t)
    || isOpeningCardActLine(t)
  ) {
    return 'spoke';
  }
  const intent = parsePlayerIntent(t, state);
  if (intent.kind === 'talk' || intent.kind === 'refuse') return 'spoke';
  return null;
}
const INTENT_REMAINDER =
  /^(?:what is going on|a direct question|what they want|what they wanted|with what you are holding|what you are holding|the surroundings|the immediate surroundings|around|the exit|leverage|for leverage|it|them|this|that)$/i;
function isIntentRemainderNoun(raw: string): boolean {
  const t = (raw ?? '').replace(/[.!?]+$/, '').replace(/^(?:the|a|an|with)\s+/i, '').trim();
  if (!t) return true;
  if (INTENT_REMAINDER.test(t)) return true;
  if (/\bwhat (?:is going on|they want|you are holding)\b/i.test(t)) return true;
  if (/\bdirect question\b/i.test(t)) return true;
  return false;
}
/** A corpse belongs to the place where the fight ended. */
function corpseHere(state: GameState, kill: { place?: string; turn?: number } | null | undefined): boolean {
  const here = (state.currentLocation ?? '').trim().toLowerCase();
  const place = (kill?.place ?? '').trim().toLowerCase();
  if (place) return place === here;
  const left = (state.previousLocationSheet?.name ?? '').trim().toLowerCase();
  if (left && here && left !== here) return false;
  return true;
}

function livingLedgerPeople(state: GameState): string[] {
  const kill = state.sceneFacts?.lastKill;
  return realPresentPeople(state.sceneFacts?.present ?? []).filter((n) => !matchesLastKillName(n, kill));
}
function matchLedgerNoun(
  raw: string,
  state: GameState,
  opts: { allowCorpse: boolean }
): string | undefined {
  const t = (raw ?? '').replace(/[.!?]+$/, '').replace(/^(?:the|a|an)\s+/i, '').trim();
  if (!t || isIntentRemainderNoun(t)) return undefined;
  const kill = state.sceneFacts?.lastKill;
  const corpse =
    kill?.name && kill.outcome === 'victory' && kill.remains && corpseHere(state, kill) ? kill.name : undefined;
  const pool = [
    ...livingLedgerPeople(state),
    state.activeEncounter?.name?.trim(),
    opts.allowCorpse ? corpse : undefined,
  ].filter((n): n is string => !!n);
  for (const n of pool) {
    const low = n.toLowerCase();
    const want = t.toLowerCase();
    if (want === low || want.includes(low) || low.includes(want)) return n;
    const last = low.split(/\s+/).pop() ?? '';
    if (last.length >= 4 && (want === last || (want.includes(last) && !namesSomeoneElse(t, n)))) return n;
  }
  return undefined;
}
/** Display name for a bound entity id (npc:Name → Name; sign:… stays a sign lead). */
function displayFromEntityId(entityId: string, state: GameState): string | undefined {
  const id = (entityId ?? '').trim();
  if (!id) return undefined;
  if (id.startsWith('npc:')) {
    const who = id.slice(4).trim();
    return matchLedgerNoun(who, state, { allowCorpse: false }) ?? who;
  }
  if (id.startsWith('foe:')) return id.slice(4).trim() || undefined;
  if (id.startsWith('place:')) return id.slice(6).trim() || undefined;
  if (id.startsWith('sign:')) return 'the signs';
  if (id.startsWith('object:') || id.startsWith('prop:') || id.startsWith('item:')) {
    const rest = id.slice(id.indexOf(':') + 1).trim();
    return rest || undefined;
  }
  if (id.startsWith('person:')) {
    // person:npc:Name:talk → Name
    const body = id.replace(/^person:/, '').replace(/:(?:talk|agenda|insight|skill|system|standing|contact)$/i, '');
    const who = body.startsWith('npc:') ? body.slice(4) : body;
    return matchLedgerNoun(who, state, { allowCorpse: false }) ?? (who.trim() || undefined);
  }
  return undefined;
}

function extractTarget(input: string, state: GameState): string | undefined {
  const t = (input ?? '').trim();
  const chip = resolveOfferedChipFromState(state, t);
  // Brief 47 — prefer the chip's bound entity over label parsing (stops catalog priests).
  if (chip?.entityId) {
    const fromId = displayFromEntityId(chip.entityId, state);
    if (fromId) return fromId;
  }
  const verb = resolveVerbFromState(state, t);
  const allowCorpse =
    verb === 'looted' || verb === 'inspected' || verb === 'read' || /\b(body|corpse|loot)\b/i.test(t);
  const named = t.match(
    /\b(?:attack|fight|strike|talk(?:\s+to)?|ask|loot|use|travel(?:\s+to)?|go to|head to|leave|inspect|examine|read)\s+(?:the\s+)?(.+)$/i
  );
  const raw = (named?.[1] ?? '').replace(/[.!?]+$/, '').trim();
  if (raw && !INTENT_REMAINDER.test(raw.replace(/^(?:the|a|an|with)\s+/i, '').trim())) {
    const matched = matchLedgerNoun(raw, state, { allowCorpse: allowCorpse && verb !== 'spoke' });
    if (matched) {
      const kill = state.sceneFacts?.lastKill;
      if (verb === 'spoke' && matchesLastKillName(matched, kill)) {
        return livingLedgerPeople(state)[0];
      }
      return matched;
    }
  }
  const enc = state.activeEncounter?.name?.trim();
  if (enc && (verb === 'attacked' || verb === 'parleyed' || verb === 'fled')) return enc;
  const kill = state.sceneFacts?.lastKill;
  if (kill?.name && allowCorpse && verb !== 'spoke' && corpseHere(state, kill)) return kill.name;
  if (verb === 'spoke') {
    const here = livingLedgerPeople(state);
    // Nameless ask with one person here only; plural CAST must come from a bound chip.
    if (here.length === 1) return here[0];
    return undefined;
  }
  return undefined;
}

/** Brief 47 — target entity ids from the committed chip (and origin id). */
function extractTargetIds(state: GameState, input: string, actionId?: string): string[] {
  const chip = resolveOfferedChipFromState(state, input);
  const ids: string[] = [];
  const push = (raw?: string | null) => {
    const id = (raw ?? '').trim();
    if (!id || ids.includes(id)) return;
    ids.push(id);
  };
  push(chip?.entityId);
  if (actionId?.startsWith('origin:')) push(actionId);
  if (actionId?.startsWith('person:')) {
    // person:npc:Name:talk → npc:Name
    const body = actionId.replace(/^person:/, '').replace(/:(?:talk|agenda|insight|skill|system|standing|contact)$/i, '');
    if (body.startsWith('npc:') || body.startsWith('foe:')) push(body);
  }
  if (actionId?.startsWith('exit:')) {
    const dest = actionId.replace(/^exit:/, '').replace(/:travel$/i, '');
    if (dest) push(`place:${dest}`);
  }
  if (actionId && /:sign$|-sign$/i.test(actionId.split(':').pop() ?? '')) {
    const qid = actionId.split(':')[1];
    // Prefer chip entityId already pushed; else derive sign: from route id when possible.
    if (!ids.some((i) => i.startsWith('sign:'))) {
      const routeTail = actionId.split(':').pop() ?? '';
      const m = routeTail.match(/^(.+)-sign$/i);
      if (m?.[1]) push(`sign:${m[1]}`);
      else if (qid) push(`sign:${qid}`);
    }
  }
  return ids;
}

/**
 * Brief 55 — whether a bound target id exists in the current ledger (typed id check, not prose).
 * Used by chip offer and packet invariants.
 */
export function targetIdExistsInState(state: GameState, rawId: string): boolean {
  const id = (rawId ?? '').trim();
  if (!id) return false;
  if (id.startsWith('origin:')) {
    // Origin chips name the background being offered or just committed — id alone is the target.
    return id.slice('origin:'.length).trim().length > 0;
  }
  if (id.startsWith('npc:')) {
    const name = id.slice(4).trim();
    if ((state.npcMemories ?? []).some((m) => {
      const npcId = (m.npcId ?? '').trim();
      return npcId === id
        || npcId === name
        || npcId.replace(/^npc:/, '') === name
        || (m.npcName ?? '').trim() === name;
    })) {
      return true;
    }
    return livingLedgerPeople(state).some((n) => n === name || n.toLowerCase() === name.toLowerCase());
  }
  if (id.startsWith('foe:')) {
    const name = id.slice(4).trim().toLowerCase();
    const enc = (state.activeEncounter?.name ?? '').trim().toLowerCase();
    return !!name && enc === name;
  }
  if (id.startsWith('place:')) {
    const place = id.slice(6).trim();
    if (!place) return false;
    const here = (state.currentLocation ?? '').trim();
    if (here && (here === place || here.toLowerCase() === place.toLowerCase()
      || here.toLowerCase().includes(place.toLowerCase())
      || place.toLowerCase().includes(here.toLowerCase()))) {
      return true;
    }
    if ((state.places ?? []).some((p) => p.id === place || p.id === id || p.name === place
      || (p.name ?? '').toLowerCase() === place.toLowerCase())) {
      return true;
    }
    const exits = state.locationSheet?.exits ?? [];
    if (exits.some((ex) => {
      const dest = (ex.label ?? '').trim();
      return dest === place || dest.toLowerCase() === place.toLowerCase();
    })) {
      return true;
    }
    // Hub keys / names from the bible travel graph (exit chips use these as Dest).
    if (matchHub(hubsForBibleId(state.campaignBibleId), place)) return true;
    // D-137 — a door to a room on the active dungeon map is a real destination.
    if ((state.activeDungeon?.nodes ?? []).some((n) => n.id === place || (n.name ?? '').toLowerCase() === place.toLowerCase())) {
      return true;
    }
    const aimed = (state.journey?.to ?? state.journey?.aimedToward ?? '').trim();
    if (aimed && (aimed === place || aimed.toLowerCase() === place.toLowerCase())) return true;
    const prev = (state.previousLocationSheet?.name ?? state.circling?.prevPlace ?? '').trim();
    if (prev && (prev === place || prev.toLowerCase() === place.toLowerCase())) return true;
    return false;
  }
  if (id.startsWith('sign:')) {
    for (const q of state.quests ?? []) {
      for (const o of q.objectives ?? []) {
        for (const r of o.routes ?? []) {
          if ((r.entityId ?? '') === id) return true;
        }
      }
    }
    return false;
  }
  // Brief 59 — kit: search-found ids are the inventory / loose-item record ids (id match only).
  if (id.startsWith('kit:')) {
    if ((state.inventory ?? []).some((it) => it.id === id)) return true;
    const dungeon = state.activeDungeon;
    if (isExplorableDungeon(dungeon)) {
      for (const node of dungeon.nodes ?? []) {
        for (const loose of node.hidden?.looseItems ?? []) {
          if (loose.id === id || loose.item?.id === id || loose.inventoryItemId === id) return true;
        }
      }
    }
    return false;
  }
  if (id.startsWith('object:') || id.startsWith('prop:') || id.startsWith('item:')) {
    const rest = id.slice(id.indexOf(':') + 1).trim();
    if (!rest) return false;
    if ((state.inventory ?? []).some((it) => it.id === id || it.id === rest || (it.name ?? '') === rest)) {
      return true;
    }
    const props = propsHere(state);
    if (props.some((p) => p === rest || p.toLowerCase() === rest.toLowerCase())) return true;
    const here = (state.currentLocation ?? '').trim();
    if (rest.startsWith('place:')) {
      return targetIdExistsInState(state, rest);
    }
    if (here && (rest === here || rest.toLowerCase() === here.toLowerCase()
      || rest === `place:${here}`)) {
      return true;
    }
    return targetIdExistsInState(state, rest.startsWith('place:') ? rest : `place:${rest}`);
  }
  if (id.startsWith('quest:')) return false;
  return false;
}

/**
 * Brief 55 — a target id from a chip/packet is real in state.
 * Travel/use chips often carry a bare dest or item name; accept place:/npc:/item: forms.
 */
export function targetIdIsRealInState(state: GameState, rawId: string): boolean {
  const tid = (rawId ?? '').trim();
  if (!tid) return false;
  if (tid.includes(':')) return targetIdExistsInState(state, tid);
  return (
    targetIdExistsInState(state, `place:${tid}`)
    || targetIdExistsInState(state, `npc:${tid}`)
    || targetIdExistsInState(state, `item:${tid}`)
  );
}

/** Brief 55 — chip may be offered only when the action id is a union verb and every target id exists. */
export function storyChipTargetsAreReal(
  state: GameState,
  actionId: string | null | undefined,
  entityId?: string | null,
): boolean {
  const id = (actionId ?? '').trim();
  if (!id || !verbFromActionId(id)) return false;
  const ids = extractTargetIds(state, id, id);
  if (entityId?.trim()) {
    const e = entityId.trim();
    if (!ids.includes(e)) ids.push(e);
    // Exit / travel chips often carry a bare dest name; normalise to place:.
    if (!e.includes(':')) {
      const asPlace = `place:${e}`;
      if (!ids.includes(asPlace)) ids.push(asPlace);
    }
  }
  for (const tid of ids) {
    if (!targetIdIsRealInState(state, tid)) return false;
  }
  return true;
}

/**
 * Brief 55 — typed packet checks before any writer call. Null means the packet is honest to narrate.
 */
export function checkPacketInvariants(
  state: GameState,
  packet: CompletedEventPacket,
): PacketInvariantFailure | null {
  const turn = packet.turn ?? state.turn ?? 0;
  const actionId = (packet.actionId ?? '').trim();
  if (!actionId) {
    return { check: 'missing-action-id', turn };
  }
  const verb = verbFromActionId(actionId);
  if (!verb) {
    return { check: 'unknown-verb', actionId, turn };
  }
  for (const tid of packet.targetIds ?? []) {
    // Same bare-token rule as storyChipTargetsAreReal (exit chips use bare dest names).
    if (!targetIdIsRealInState(state, tid)) {
      return { check: 'missing-target', actionId, turn, detail: tid };
    }
  }
  // No catch-all no-op for a real pick (unchanged removed from EventOutcome).
  if ((packet.outcome as string) === 'unchanged') {
    return { check: 'noop-outcome', actionId, turn };
  }
  return null;
}

/** 29z9k — reading level and the two content switches, read from Kid Mode / cursing / violence settings. */
export type ReaderFlags = {
  level: ReadingLevel;
  swearing: boolean;
  violenceDetail: boolean;
  /** Cursing 'mild': swearing is on, but only now and then and never strong. */
  swearingMild?: true;
  /** Violence 'none': no blow, blood or wound on the page. */
  violenceNone?: true;
};
export function readerFlags(
  settings: Pick<Settings, 'contentMode' | 'cursingLevel' | 'violenceLevel' | 'readingLevel'>
): ReaderFlags {
  if (settings.contentMode === 'kid') return { level: 'child', swearing: false, violenceDetail: false };
  const flags: ReaderFlags = {
    level: settings.readingLevel === 'plain' ? 'plain' : 'standard',
    swearing: settings.cursingLevel !== 'none',
    violenceDetail: settings.violenceLevel === 'graphic',
  };
  if (settings.cursingLevel === 'mild') flags.swearingMild = true;
  if (settings.violenceLevel === 'none') flags.violenceNone = true;
  return flags;
}
const READER_LEVEL_NOTE: Record<ReadingLevel, string> = {
  plain: 'plain — write for a reader aged about 9 to 11: short whole sentences, name the place and the object, no metaphor that needs explaining, no sentence fragments',
  standard: 'standard — the usual adult voice',
  child: 'child — Kid Mode content rules apply; short whole sentences that name the place and the object',
};
export function formatReaderLine(r: ReaderFlags): string {
  return [
    `READER: ${READER_LEVEL_NOTE[r.level]}.`,
    !r.swearing
      ? 'Swearing: off (no swearing at all).'
      : r.swearingMild
        ? 'Swearing: mild (a mild word now and then, never strong swearing or slurs).'
        : 'Swearing: on (adult language allowed, never slurs).',
    r.violenceDetail
      ? 'Violence detail: on.'
      : r.violenceNone
        ? 'Violence detail: none (fights still happen; say who won and what it cost, never the blow, blood or a wound).'
        : 'Violence detail: off (fights still happen; show the blow and what it did, never gore or a lingering wound).',
  ].join(' ');
}
export type PacketBuildExtras = {
  xp?: number;
  /** 29z9k — reading level + content switches for the writer. */
  reader?: ReaderFlags;
  /** 28g — engine receipts for this action; the writer must state them. */
  engineResult?: string;
  /** M2 — ordered reader step outcomes for FactSheet beat lines. */
  readerStepResults?: Array<{ tried: string; done: boolean; reason: string }>;
  /** Brief 103 — this turn's raised problems and offers (`questOffers.applyQuestOfferTurn`). */
  questCues?: string[];
  /** The quest steps this turn's action took, told as past events. */
  questSteps?: string[];
  /** The travel engine's commit this turn: the only source of 'arrived' / 'set out' and the other travel results. */
  travel?: {
    arrived: boolean;
    underway: boolean;
    outcome?: 'set out' | 'arrived' | 'fight opened' | 'blocked' | 'unchanged' | 'slipped away';
  };
  damage?: number;
  loot?: string[];
  /** Inventory before this turn's commits. Gains are derived; callers do not hand-write loot. */
  priorState?: GameState;
  /** D-100 — the line came from the free-typing box (never a click): a line on no chip gets `typed:<IntentKind>`. */
  typed?: boolean;
  /** XP already settled onto the sheet before this packet was sealed. */
  xpGained?: number;
  progressionNotes?: string[];
};
function liveEncounterHp(state: GameState): { current: number; max: number } | undefined {
  const enc = state.activeEncounter;
  if (enc && typeof enc.hp === 'number') {
    return { current: enc.hp, max: Math.max(1, enc.maxHp || enc.hp) };
  }
  return undefined;
}
function isGenericHereLabel(raw: string): boolean {
  return !raw.trim() || /^(?:your surroundings|nearby cover|just ahead of you|this room)$/i.test(raw);
}
function locationLabel(state: GameState): string {
  const trip = underwayHereLabel(state);
  if (trip) return trip;
  const fromCover = (state.openingEstablishment?.answers?.where ?? '').trim();
  // Street-map hub pins must never become "Hub in Parent" (fixV). Room "X in Y" is for
  // interior / explorable dungeon keys only — withhold dungeonName off floor plans so
  // proseRoomPlace does not rewrite Parent — Hub. Nested street HERE is owned by
  // applyGraphExitTravel (no second label scrub here).
  const hereRaw = cleanPlaceLabel(playerFacingLocation(state) || String(state.currentLocation ?? '') || '');
  const floorPlan = isInteriorMap(state.activeDungeon) || isExplorableDungeon(state.activeDungeon);
  const live = proseRoomPlace(hereRaw, floorPlan ? state.activeDungeon?.dungeonName : undefined);
  const raw = !isGenericHereLabel(live) ? live : fromCover || live;
  if (raw && raw.length <= 48 && !/^alone\b/i.test(raw) && !/,/.test(raw) && !isGenericHereLabel(raw)) {
    return raw;
  }
  if (fromCover && isGenericHereLabel(live)) {
    return fromCover.length <= 72 ? fromCover : fromCover.slice(0, 72).trim();
  }
  const short = shortRoomLabel(raw, fromCover || 'this room');
  if (short && !isGenericHereLabel(short)) return short;
  return fromCover || short || 'this room';
}
function pushUnique(list: string[], seen: Set<string>, raw: string | undefined): void {
  const name = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (!name || name.length < 2) return;
  const key = name.toLowerCase();
  if (seen.has(key)) return;
  seen.add(key);
  list.push(name);
  const last = name.split(/\s+/).pop() ?? '';
  // Only a proper-noun tail is a short name ("Close" for Cathedral Close); "streets" from "Back streets" is not.
  if (last.length >= 5 && /^[A-Z]/.test(last) && last.toLowerCase() !== key) {
    const lastKey = last.toLowerCase();
    if (!seen.has(lastKey)) {
      seen.add(lastKey);
      list.push(last);
    }
  }
}
export type NounAllowlistOpts = {
  /** Hall talk: addressee + card CAST names only (plus HERE / card tokens). */
  hallTalk?: boolean;
  /** This turn's ENGINE RESULT: a pack item it names ("found Fine Longsword") is a ref the writer can name. */
  engineResult?: string;
  /** This turn's player line: tabletop worn kit it names is a ref. */
  action?: string;
};
/**
 * Ledger-only nouns. HERE short label, present named, opening CAST from the card,
 * companions, live encounter role, lastKill corpse, kit, props.
 * Hall talk strips novel present[] so a leftover invent cannot re-license itself.
 */
function castMentionNames(state: GameState): string[] {
  if (state.openingEstablishment?.castNpcIds?.length) {
    // Card cast is a ref only at the card's place or while present; on the road they are not in the scene.
    const atCard = openingCastBelongsHere(state);
    const here = new Set(presentNpcRecords(state).map((r) => r.npcName));
    return openingCastRecords(state)
      .filter((r) => atCard || here.has(r.npcName))
      .map((r) => r.npcName);
  }
  // 29y — a card role label with no NPC record ("the innkeep") belongs to the opening place only;
  // offered elsewhere it stood in for a priest, a weapon or a trap.
  return openingCastBelongsHere(state) ? openingCastNames(state) : [];
}
/**
 * No circling record still means "at the opening" to atOpeningPlace. A different previous place
 * means the move already happened, so a seed card's people are not this street's cast.
 */
function openingCastBelongsHere(state: GameState): boolean {
  if (!atOpeningPlace(state)) return false;
  const key = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  const here = key(state.currentLocation);
  const where = key(state.openingEstablishment?.answers?.where || state.openingEstablishment?.card?.place);
  // Back at the opening, including a return from somewhere else. The previous sheet is the place left.
  if (where && here && (where === here || where.includes(here) || here.includes(where))) return true;
  const prev = key(state.previousLocationSheet?.name);
  if (prev && here && prev !== here) return false;
  if (where && here && where !== here && !where.includes(here) && !here.includes(where)) return false;
  return true;
}
function atOpeningPlace(state: GameState): boolean {
  const c = state.circling;
  if (!c?.lastLocation) return true;
  const key = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (c.openingPlace) return key(state.currentLocation) === key(c.openingPlace);
  return !c.prevPlace;
}
/** Opening hall talk: at the card's place and nobody has moved yet. Only then does talk narrow the turn's names. */
function beforeFirstMove(state: GameState): boolean {
  return openingCastBelongsHere(state) && !state.circling?.prevPlace;
}
/** Capitalised runs inside a place card description that do not open a sentence. */
function placeCardNames(description: string | undefined): string[] {
  const out: string[] = [];
  for (const sentence of (description ?? '').split(/(?<=[.!?;:])\s+/)) {
    const words = sentence.trim().split(/\s+/).slice(1).join(' ');
    for (const m of words.matchAll(/\b[A-Z][\w'’]+(?:\s+[A-Z][\w'’]+)*/g)) out.push(m[0].replace(/['’]s$/, ''));
  }
  return out;
}
/** The mention list is the REF ENUM's displays, plus the card's scene words, the place card's names, the player and the bible's hubs. */
export function compileNounAllowlist(
  state: GameState,
  extras: string[] = [],
  opts?: NounAllowlistOpts
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const ref of compileRefEnum(state, extras, opts)) pushUnique(out, seen, ref.display);
  // HERE paints a dungeon room in prose words; its map key and the dungeon stay nameable in plain prose.
  const key = String(state.currentLocation ?? '').trim();
  if (proseRoomPlace(key, state.activeDungeon?.dungeonName) !== key) {
    pushUnique(out, seen, key);
    pushUnique(out, seen, key.split(/\s+[—–-]\s+/)[0]);
  }
  for (const tok of cardSceneMentionTokens(state)) {
    pushUnique(out, seen, tok);
  }
  // The place card the info sheet prints as "What it is" ("Notice-board and Crown job postings."): its names were handed.
  for (const name of placeCardNames(placeCardFor(state, playerFacingLocation(state))?.description)) {
    pushUnique(out, seen, name);
  }
  const pc = (state.character?.name ?? '').trim();
  if (pc && !/^(you|adventurer|player)$/i.test(pc)) pushUnique(out, seen, pc);
  for (const h of hubsForBibleId(state.campaignBibleId)) {
    pushUnique(out, seen, h.name);
    for (const alias of hubAliasLabels(h)) pushUnique(out, seen, alias);
  }
  // This turn's road stop only, the name inside travelBeat ("The way passes the Old Well").
  const beat = ` ${travelBeatFact(state).toLowerCase()} `;
  for (const stop of Object.values(state.routeStops ?? {}).flat()) {
    const name = stop.name.toLowerCase();
    let at = name.length > 1 ? beat.indexOf(name) : -1;
    while (at >= 0) {
      const b = beat.charAt(at - 1);
      const a = beat.charAt(at + name.length) || ' ';
      const left = b < '0' || (b > '9' && b < 'a') || b > 'z';
      const right = a < '0' || (a > '9' && a < 'a') || a > 'z';
      if (left && right) {
        pushUnique(out, seen, stop.name);
        break;
      }
      at = beat.indexOf(name, at + 1);
    }
  }
  const retired = state.openingEstablishment?.instance?.retiredNames;
  const kill = state.sceneFacts?.lastKill;
  // A corpse that still remains may be named. A beaten foe who is no longer the corpse stays off the list.
  const corpseName = kill?.outcome === 'victory' && kill.remains && corpseHere(state, kill)
    ? (kill.name ?? '').trim().toLowerCase()
    : '';
  const fallen = [
    ...(state.defeatedFoes ?? []),
    kill?.outcome === 'victory' && !kill.remains ? kill.name : '',
  ].map((n) => (n ?? '').trim().toLowerCase()).filter(Boolean);
  const dropped = filterRetiredFromAllowlist(out, retired).filter((n) => {
    if (isCatalogCastBlockedHere(state, n)) return false;
    const low = n.trim().toLowerCase();
    if (corpseName && (low === corpseName || low.includes(corpseName) || corpseName.includes(low))) return true;
    return !fallen.some((f) => f === low || f.includes(low) || low.includes(f));
  });
  const keptHubs = out.filter(
    (n) => isCampaignHubToken(n, state.campaignBibleId) && !dropped.some((f) => f.toLowerCase() === n.toLowerCase())
  );
  return keptHubs.length ? [...dropped, ...keptHubs] : dropped;
}
/** Two cast labels name one person when one's words run whole inside the other's ("faces" / "the exhausted faces"). */
function sameCastPerson(a: string, b: string): boolean {
  const words = (s: string) => ` ${s.toLowerCase().replace(/^(?:the|a|an)\s+/, '').replace(/\s+/g, ' ').trim()} `;
  const x = words(a);
  const y = words(b);
  return x.includes(y) || y.includes(x);
}
function slugRefId(raw: string): string {
  return (raw ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}
/**
 * A ref the writer may paint as a person or a place is a name or a short noun phrase. A card line
 * that is a sentence ("alone on the stone outline of a building that is gone"), a denial
 * ("Nobody here — only a footprint") or deixis ("the thief beside you") is not a thing to paint.
 */
export function isPaintableRefLabel(label: string): boolean {
  const t = (label ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return false;
  if (/^(?:no|nobody|no one|nothing|none|alone|only|empty)\b/i.test(t)) return false;
  if (/\b(?:you|your|yours|yourself|me|my)\b/i.test(t)) return false;
  if (/\b(?:that|who|which)\s+(?:is|are|was|were|has|have|had)\b/i.test(t)) return false;
  if (/\s[—–-]\s|[;:]/.test(t)) return false;
  return t.split(' ').length <= 8;
}
const SPEAKS: readonly TokenUse[] = ['speaker', 'actor', 'addressed']; // person/companion/live road meeting
const TOKEN_USES_FOR_CLASS: Record<LedgerRefClass, readonly TokenUse[]> = {
  place: ['place'],
  person: SPEAKS,
  creature: ['actor', 'addressed'],
  companion: SPEAKS,
  meeting: SPEAKS,
  corpse: ['corpse'],
  prop: ['prop_used'],
  kit: ['worn', 'prop_used'],
  carried: ['prop_used'],
  window: ['prop_used'],
};
/** Writer `use` labels are hints. A registered packet id owns the canonical class. */
export function tokenUseMatchesClass(use: TokenUse, klass: LedgerRefClass): boolean {
  return TOKEN_USES_FOR_CLASS[klass].includes(use);
}
/** Somebody whose spoken line can go on the page. */
export function canTakeSpeech(row: LedgerRef): boolean {
  return tokenUseMatchesClass('speaker', row.klass) || row.speaks === true;
}
/** The rows whose words can go on this turn's page. The opening card can list people who are elsewhere. */
export function liveSpeakersOf(state: GameState, enumRefs: LedgerRef[]): LedgerRef[] {
  const here = new Set(peopleHere(state).map((name) => name.toLowerCase()));
  return enumRefs.filter((r) => canTakeSpeech(r) && (!r.id.startsWith('cast:') || here.has(r.display.toLowerCase())));
}
/**
 * This-turn ref enum. HERE, card CAST, present, companions, lastKill corpse, kit, props.
 * Hall talk matches compileNounAllowlist — leftover invent cannot re-license itself.
 */
export function compileRefEnum(
  state: GameState,
  extras: string[] = [],
  opts?: NounAllowlistOpts
): LedgerRef[] {
  const out: LedgerRef[] = [];
  const seenId = new Set<string>();
  const seenDisplay = new Set<string>();
  let n = 1;
  const add = (id: string, display: string, klass: LedgerRefClass, note?: string) => {
    const label = (display ?? '').replace(/\s+/g, ' ').trim();
    if (!label || label.length < 2) return;
    // Article-only / empty-noun / `[]` labels paint holes ("the @t sat" → "the sat"; "haft of a []").
    const bareNoun = label.replace(/^(?:the|a|an)\s+/i, '').trim();
    if (!bareNoun || /^(?:the|a|an)$/i.test(label) || /^\[\s*\]$/.test(label)) return;
    if (id !== 'here' && (klass === 'person' || klass === 'place' || klass === 'companion') && !isPaintableRefLabel(label)) return;
    const key = id.toLowerCase();
    const dkey = label.toLowerCase().replace(/^(?:the|a|an)\s+/, '');
    if (seenId.has(key) || seenDisplay.has(dkey)) return;
    seenId.add(key);
    seenDisplay.add(dkey);
    out.push({ tok: `t${n++}`, id, display: label, klass, ...(note ? { note } : {}) });
  };
  const pcName = (state.character?.name ?? '').trim() || 'the player character';
  const housingId = state.systemHousing?.housing;
  const windowNote = housingId
    ? systemHousingWriterClause(housingId)
    : `the System window: only ${pcName} sees it; nobody can touch it; no surface, heat or weight; it shows text`;
  // Known exits / journey ends first (settlement place refs the writer may bind by name).
  // Live HERE always after that (trip phrase while underway). Skipping HERE made placeTok fall
  // through to journey.from ("Nothing in Valespire…"); prepending HERE displaced the known
  // place toks a replay binds by. placeTok prefers id === 'here' regardless of list order.
  for (const place of nearbyPlaceNames(state)) add(`place:${slugRefId(place)}`, place, 'place');
  add('here', locationLabel(state), 'place');
  const castNote = openingCastNote(state);
  const kitTurn = `${opts?.action ?? ''}\n${opts?.engineResult ?? ''}`;
  const castRows: string[] = [];
  for (const name of castMentionNames(state)) {
    if (isNeverCastTitle(name, state)) continue;
    // T10X — crowd fillers never CAST; ledger groups (roof-thieves) stay person refs.
    if (isCrowdFillerToken(name)) continue;
    // "faces" and "a steward behind the oak" are the same people as "the exhausted faces" / "the steward": one row each.
    if (castRows.some((prev) => sameCastPerson(prev, name))) continue;
    castRows.push(name);
    add(`cast:${slugRefId(name)}`, name, 'person', castNote);
  }
  // Talk turns still need present speakers on the REF ENUM so speaker_tok can bind the addressee.
  if (opts?.hallTalk) {
    for (const p of peopleHere(state)) {
      if (isNeverCastTitle(p, state)) continue;
      if (isCrowdFillerToken(p)) continue;
      add(`present:${slugRefId(p)}`, p, 'person');
    }
  }
  if (!opts?.hallTalk) {
    const road = roadMeetingRef(state);
    if (road) add(`road:${slugRefId(road.display)}`, road.display, 'meeting', road.note);
    // T10RC5fix — speaker/person refs = peopleHere (lives-here location stamp + seats; road/neverCast/range).
    // Live foe stays on encounter: (s77), not present: — peopleHere includes them for talk, enum keeps one id.
    const foeKey = (state.activeEncounter?.name ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
    const seated = peopleHere(state);
    for (const p of seated) {
      if (isNeverCastTitle(p, state)) continue;
      if (isCrowdFillerToken(p)) continue;
      if (foeKey && p.replace(/\s+/g, ' ').trim().toLowerCase() === foeKey) continue;
      add(`present:${slugRefId(p)}`, p, 'person');
    }
    const encName = state.activeEncounter?.name?.trim();
    if (encName && state.activeEncounter) {
      const enc = state.activeEncounter;
      if (typeof enc.canSpeak !== 'boolean') enc.canSpeak = foeCanSpeak(enc);
      // T10RC8 — role/catalog foeName is a kind label (proseEncounterLabel), not a person speaker.
      const role = isEncounterRoleLabel(encName);
      const display = role ? proseEncounterLabel(encName).label : encName;
      add(
        `encounter:${slugRefId(encName)}`,
        display,
        !role && enc.canSpeak ? 'person' : 'creature',
      );
      const foe = out.find((r) => r.id === `encounter:${slugRefId(encName)}`);
      if (foe && role && enc.canSpeak) foe.speaks = true;
    }
    const kill = state.sceneFacts?.lastKill;
    if (kill?.name && kill.remains && kill.outcome === 'victory' && corpseHere(state, kill)) {
      add(`corpse:${slugRefId(kill.name)}`, kill.name, 'corpse');
    }
    // Tabletop: worn kit is a ref only on a turn that uses it, so the writer has no kit list to paste.
    for (const item of state.inventory ?? []) {
      if (!item.equipped || !item.name) continue;
      if (state.engineMode === 'dnd' && !turnUsesKit(item.name, kitTurn)) continue;
      add(`kit:${slugRefId(item.name)}`, kitRefDisplay(item.name, state.engineMode === 'dnd'), 'kit');
    }
    for (const c of state.companions ?? []) {
      if (c.name) add(`companion:${slugRefId(c.name)}`, c.name, 'companion');
    }
  }
  // Carried kit stays on the packet for as long as it is in the bag (same tabletop use rule as worn kit).
  const engineResult = (opts?.engineResult ?? '').toLowerCase();
  for (const item of state.inventory ?? []) {
    if (item.equipped || !item.name) continue;
    const qty = item.quantity ?? 1;
    const display = kitRefDisplay(item.name, state.engineMode === 'dnd');
    if (engineResult && engineResult.includes(item.name.toLowerCase())) {
      add(`kit:${slugRefId(item.name)}`, display, 'carried', 'the engine result hands it over this turn; carried, not worn');
    } else if (!opts?.hallTalk && (state.engineMode !== 'dnd' || turnUsesKit(item.name, kitTurn))) {
      add(`kit:${slugRefId(item.name)}`, display, 'carried', qty > 1 ? `carried, not worn; stack ${qty}` : 'carried, not worn');
    }
  }
  const addWindow = (label: string) => {
    if (state.engineMode !== 'litrpg') return;
    const display = housedWindowDisplay(state, label);
    if (display) add(`window:${slugRefId(label)}`, display, 'window', windowNote);
  };
  // A card prop the player now owns ("tabard" after the offer granted the visitor's tabard) is carried, not scenery.
  // Inventory never on screen stays unhanded.
  const owned = (state.inventory ?? []).map((i) => ({
    name: kitRefDisplay(i.name ?? '').toLowerCase().replace(/[\u2018\u2019]/g, "'"),
    worn: !!i.equipped,
  }));
  const ownedProp = (prop: string) => {
    const p = prop.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/^(?:the|a|an)\s+/, '').trim();
    return p ? owned.find((o) => o.name === p || o.name.endsWith(` ${p}`)) : undefined;
  };
  for (const prop of propsHere(state)) {
    const own = ownedProp(prop);
    if (own?.worn) continue;
    if (own) add(`kit:${slugRefId(prop)}`, prop, 'carried', 'carried, not worn');
    else if (isSystemWindowLabel(prop) && state.engineMode === 'litrpg') addWindow(prop);
    else add(`prop:${slugRefId(prop)}`, prop, 'prop');
  }
  const seatedExtra = new Set(peopleHere(state).map((n) => n.replace(/\s+/g, ' ').trim().toLowerCase()));
  for (const extra of extras) {
    if (!extra || isNeverCastTitle(extra, state)) continue;
    if (isSystemWindowLabel(extra)) addWindow(extra);
    // T10RC5 — extras not in peopleHere are absence facts, not speaker rows (road Dunn/Edda).
    else if (seatedExtra.has(extra.replace(/\s+/g, ' ').trim().toLowerCase())) {
      add(`extra:${slugRefId(extra)}`, extra, 'person');
    }
  }
  return out.filter((r) => {
    if (r.klass !== 'person' && r.klass !== 'meeting') return true;
    return !isCatalogCastBlockedHere(state, r.display);
  });
}
/**
 * Displays + labels the writer was handed this turn. One list for repeated-habit masks,
 * factCheck `handedPeople` (same label rule), and later P-5 / M.
 * Trip ground/ends join while underway (enum also has `here` as the trip phrase); not a second handmade checker.
 */
export function handedRefs(
  state: GameState,
  packet?: CompletedEventPacket,
  opts?: NounAllowlistOpts
): string[] {
  const refs = packet?.refEnum?.length ? packet.refEnum : compileRefEnum(state, [], opts);
  const j = state.journey;
  const rows: { display: string; note?: string }[] = [...refs];
  for (const s of [underwayHereLabel(state), j?.ground, j?.from, j?.to]) {
    const display = (s ?? '').trim();
    if (display.length >= 3) rows.push({ display });
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of rows) {
    for (const raw of [r.display, (r.note ?? '').split(';')[0]]) {
      const t = (raw ?? '').trim();
      if (t.length < 3) continue;
      const k = t.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      let i = 0;
      while (i < out.length && out[i]!.length >= t.length) i++;
      out.splice(i, 0, t);
    }
  }
  return out;
}
export function formatRefEnumForWriter(refs: LedgerRef[]): string {
  if (!refs.length) return 'REF ENUM: (none this turn)';
  return [
    'REF ENUM (id must be one of these; names in lines.text only as @tN — code paints the display):',
    'ROLE: PERSON tokens may speak or act. PLACE tokens are locations only. ITEM tokens are objects only. Never put a PLACE or ITEM token in speaker_tok or as the actor subject.',
    ...refs.map((r) => {
      const role = r.klass === 'place' ? 'PLACE' : r.klass === 'kit' || r.klass === 'carried' || r.klass === 'prop' || r.klass === 'window' ? 'ITEM' : r.klass === 'person' || r.klass === 'companion' || r.klass === 'meeting' ? 'PERSON' : r.klass.toUpperCase();
      return `${r.tok}  ${r.id}  ${r.klass}  "${r.display}"  ROLE ${role}${r.note ? `  (${r.note})` : ''}`;
    }),
  ].join('\n');
}
function isCombatVerb(verb: EngineVerb): boolean {
  return verb === 'attacked' || verb === 'fled' || verb === 'parleyed';
}
/**
 * Brief 54 / 55 — exhaustive outcome from EngineVerb. No default / trailing "unchanged".
 * Adding a verb without a case must fail npm run typecheck (never check).
 */
export function resolveOutcome(
  state: GameState,
  verb: EngineVerb,
  playerInput: string,
  travel?: PacketBuildExtras['travel']
): EventOutcome {
  const leg = travel?.outcome;
  if (travel?.arrived || leg === 'arrived') return 'arrived';
  if (travel?.underway || leg === 'set out') return 'set out';
  if (leg === 'slipped away' || leg === 'fight opened' || leg === 'blocked') return leg;
  const kill = state.sceneFacts?.lastKill;
  const justKilled =
    !!kill?.name
    && kill.outcome === 'victory'
    && kill.remains
    && kill.turn === state.turn
    && !state.activeEncounter;
  if (justKilled && isCombatVerb(verb)) return 'killed';
  const enc = state.activeEncounter;
  if (enc && isCombatVerb(verb) && typeof enc.hp === 'number' && enc.maxHp) {
    if (enc.hp <= 0) return 'killed';
    if (verb === 'fled' && enc.caught) return 'caught';
    if (verb === 'fled') return 'fled';
    if (verb === 'attacked') {
      if (enc.hp < enc.maxHp * 0.5) return 'bloodied';
      return 'hit';
    }
    if (verb === 'parleyed') return 'spoke';
  }
  // The fight engine settled an encounter this turn: its result, whatever words the player used.
  const settled = !enc
    ? [...(state.arcDirector?.encounterClearedReceipts ?? [])].reverse().find((r) => r.turn === state.turn)
    : undefined;
  if (settled) {
    if (settled.outcome === 'victory') return 'killed';
    if (settled.outcome === 'escape') return 'fled';
    if (settled.outcome === 'parleyResolved') return 'spoke';
    return 'defeated';
  }
  // A foe is 'spawned' only on the turn it goes live; still honour the player's verb below.
  if (enc && !justKilled && enc.startedTurn === state.turn && isCombatVerb(verb)) {
    return 'spawned';
  }
  switch (verb) {
    case 'attacked':
      return enc ? 'hit' : 'missed';
    case 'fled':
      return 'fled';
    case 'parleyed':
    case 'spoke':
      if (justKilled && livingLedgerPeople(state).length === 0) return 'resolved';
      return 'spoke';
    case 'left':
      return 'left';
    case 'traveled':
      return 'set out';
    case 'looted':
      return 'looted';
    case 'inspected':
    case 'read':
      return 'inspected';
    case 'used':
      return 'used';
    case 'waited':
      return 'waited';
    case 'chose':
      return 'chose';
    default: {
      const _exhaustive: never = verb;
      return _exhaustive;
    }
  }
}
function rhythmBeats(state: GameState): string[] {
  const tail = selectRecentLogForContext(state, Math.max(WRITER_RHYTHM_WINDOW * 4, 8));
  return tail
    .filter((e: LogEntry) => e.role === 'gm')
    .slice(-WRITER_RHYTHM_WINDOW)
    .map((e) => String(e.content ?? '').slice(0, WRITER_RHYTHM_CHAR_CAP));
}
/** The first sentence of each committed beat, as recorded fact for the writer. */
export function recordedBeatOpeners(beats: readonly string[]): string[] {
  return beats
    .map((b) => (splitProseSentences(String(b ?? '').replace(/\s+/g, ' ').trim())[0] ?? '').trim())
    .filter(Boolean);
}
const PAGE_SAME_ACTION_CAP = 2;
/**
 * Openers already printed. The last beat is always one: it is the line the new beat follows, even when it
 * was set at the place this turn's move leaves. Older beats count only while the scene tail keeps them (a
 * room left on an earlier move stays out). Earlier beats that answered the same player line come too, so a
 * repeated move ("Travel toward Lowmarket") is not opened the same way again.
 */
export function pageOpeners(state: GameState, action: string): string[] {
  const log = state.log ?? [];
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();
  const gmAt = log.map((e, i) => (e.role === 'gm' && String(e.content ?? '').trim() ? i : -1)).filter((i) => i >= 0);
  const tail = new Set(selectRecentLogForContext(state, Math.max(WRITER_RHYTHM_WINDOW * 4, 8)));
  const picked = new Set(gmAt.slice(-WRITER_RHYTHM_WINDOW).filter((i, k, recent) => k === recent.length - 1 || tail.has(log[i])));
  const act = norm(action);
  if (act) {
    const same = gmAt.filter((i) => {
      const asked = [...log.slice(0, i)].reverse().find((e) => e.role === 'player');
      return !!asked && norm(String(asked.content ?? '')) === act && !picked.has(i);
    });
    for (const i of same.slice(-PAGE_SAME_ACTION_CAP)) picked.add(i);
  }
  const beats = [...picked].sort((a, b) => a - b).map((i) => String(log[i]?.content ?? '').slice(0, WRITER_RHYTHM_CHAR_CAP));
  return [...new Set(recordedBeatOpeners(beats))];
}
export type LoiterStreakFamily = 'inspect' | 'wait' | null;
export function classifyLoiterFamily(state: GameState, input: string): LoiterStreakFamily {
  const verb = resolveVerbFromState(state, input);
  if (verb === 'inspected') return 'inspect';
  if (verb === 'waited') return 'wait';
  return null;
}
function hereKey(state: GameState): string {
  return (state.currentLocation ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
}
/**
 * Persist inspect/wait depth on this HERE.
 * Reset on travel, leave, talk, combat, or location change.
 */
export function nextLoiterStreaks(
  state: GameState,
  playerInput?: string
): { inspectStreak: number; waitStreak: number; loiterHere: string } {
  const here = hereKey(state);
  const prevHere = (state.sceneFacts?.loiterHere ?? '').trim().toLowerCase();
  const action = lastPlayerAction(state, playerInput);
  const verb = resolveVerbFromState(state, action);
  const fam = classifyLoiterFamily(state, action);
  const combat = !!state.activeEncounter;
  const leftScene =
    verb === 'traveled'
    || verb === 'left'
    || verb === 'spoke'
    || verb === 'parleyed'
    || verb === 'attacked'
    || verb === 'fled';
  const moved = !!prevHere && !!here && prevHere !== here;
  if (combat || leftScene) {
    return { inspectStreak: 0, waitStreak: 0, loiterHere: here };
  }
  if (!fam) {
    return { inspectStreak: 0, waitStreak: 0, loiterHere: here };
  }
  const prevInspect = !moved && prevHere === here ? state.sceneFacts?.inspectStreak ?? 0 : 0;
  const prevWait = !moved && prevHere === here ? state.sceneFacts?.waitStreak ?? 0 : 0;
  if (fam === 'inspect') {
    return { inspectStreak: prevInspect + 1, waitStreak: 0, loiterHere: here };
  }
  return { inspectStreak: 0, waitStreak: prevWait + 1, loiterHere: here };
}
function ledgerFocusNoun(state: GameState): string {
  const empty = (state.sceneFacts?.searchedEmpty ?? []).find((s) => (s ?? '').trim().length > 2);
  if (empty) return empty.trim();
  const prop = propsHere(state).find(
    (s) => (s ?? '').trim().length > 2 && !/^(here|room|air|dust|light)$/i.test(s.trim())
  );
  if (prop) return prop.trim();
  if (state.activeDungeon) {
    const pad = graphExitPads(state.activeDungeon)[0] ?? '';
    const dest = pad.replace(/^.*\s+to\s+/i, '').trim();
    if (dest.length > 1) return dest;
  }
  return '';
}
/** Writer-only: starve the 500-char same-room essay on inspect/wait retry. */
export function collapseLoiterWriterBeats(packet: CompletedEventPacket): string[] {
  const inspect = packet.inspectStreak ?? 0;
  const wait = packet.waitStreak ?? 0;
  if (inspect < 2 && wait < 2) return packet.recentBeats ?? [];
  const kind = inspect >= 2 ? 'inspect' : 'wait';
  const n = Math.max(inspect, wait);
  const focus = packet.focusNoun ? `; focus ${packet.focusNoun}` : '; no new props';
  return [`(HERE unchanged; ${kind} ×${n}${focus})`];
}
function consumedItemThisTurn(prior: GameState | undefined, state: GameState): string | undefined {
  if (!prior) return undefined;
  const after = new Map((state.inventory ?? []).map((it) => [it.id, it.quantity ?? 1]));
  const spent = (prior.inventory ?? []).find((it) => (after.get(it.id) ?? 0) < (it.quantity ?? 1));
  return spent?.name?.trim() || undefined;
}

export function buildCompletedEventPacket(
  state: GameState,
  playerInput?: string,
  extras?: PacketBuildExtras
): CompletedEventPacket {
  const riteOffer = openingRiteWriterOffer(state);
  state = stateForRiteWriter(state);
  if (state.sceneFacts) {
    const kept = propsHere(state);
    if (kept.length !== (state.sceneFacts.props ?? []).length) {
      state = { ...state, sceneFacts: { ...state.sceneFacts, props: kept } };
    }
  }
  const action = lastPlayerAction(state, playerInput);
  const chipId = resolveActionIdFromState(state, action);
  const typedId = !chipId && extras?.typed && action.trim() ? typedLineActionId(state, action) : null;
  const settledTurn = sealSettledTurn(state, action, { ...extras, actionId: chipId ?? typedId ?? undefined });
  const ownsPacket = settledTurnOwnsPacket(settledTurn.kind);
  const actionId = (chipId ?? (ownsPacket ? settledTurn.actionId : null) ?? typedId ?? settledTurn.actionId) || undefined;
  const verb = ownsPacket || primaryEventOwnsNarration(settledTurn.kind)
    ? (verbFromActionId(actionId) ?? (settledTurn.verb as EngineVerb))
    : (typedId ? verbFromActionId(typedId) : resolveVerbFromState(state, action));
  const target = extractTarget(action, state);
  // A fight this turn's own mechanics ended (fled, or the killing blow) has no live foe to bind.
  const encounterEndedThisTurn = !!extras?.priorState?.activeEncounter && !state.activeEncounter;
  const targetIds = extractTargetIds(state, action, actionId)
    .filter((id) => !(encounterEndedThisTurn && id.startsWith('foe:')));
  const location = locationLabel(state);
  const kill = state.sceneFacts?.lastKill;
  const justKilled =
    !!kill?.name
    && kill.outcome === 'victory'
    && !!kill.remains
    && kill.turn === state.turn
    && !state.activeEncounter;
  // Brief 55 — only resolve when the verb is in the union; invalid packets fail loudly before the writer.
  const settledOutcome = settledTurn.eventOutcome;
  const settledPacketOutcome = (PACKET_OUTCOMES as readonly string[]).includes(settledOutcome)
    ? settledOutcome as EventOutcome
    : null;
  const resolvedOutcome: EventOutcome = verb
    ? resolveOutcome(state, verb, action, extras?.travel)
    : (settledPacketOutcome ?? 'blocked');
  // An unresolved `other` that owns the packet must not turn a no-op travel receipt into a successful use.
  const noopOther = settledTurn.kind === 'other'
    && extras?.travel?.outcome === 'unchanged'
    && resolvedOutcome === 'used';
  // Quest credit and the writer read this one settled outcome. A missing verb does not turn a settled act into a block.
  const outcome: EventOutcome = settledPacketOutcome
    ?? (noopOther ? 'blocked' : resolvedOutcome);
  const witnesses = presentNpcRecords(state)
    .map((r) => r.npcName)
    .filter((n) => !matchesLastKillName(n, kill) && !/\bwitness who knows the lead\b/i.test(n));
  const allowExtras: string[] = [];
  if (target && !isIntentRemainderNoun(target)) allowExtras.push(target);
  const hallTalk = (verb === 'spoke' || isHallTalkPlayerLine(action)) && beforeFirstMove(state);
  if (hallTalk) {
    const cast = openingCastLabel(state);
    if (cast) allowExtras.push(cast);
  }
  const primaryEvent = choosePrimaryTurnEvent(state, action, extras);
  const ledgerRead = settledTurn.kind === 'system-read' || primaryEvent.kind === 'system-read';
  // A ledger read is not an act in the room: the System window is not a ref the writer can bind as
  // an actor, a prop or a thing that answers. Scene mentions were still copying the prop through.
  const refOpts = { hallTalk, engineResult: extras?.engineResult, action };
  const sceneForWriter = ledgerRead ? stateWithoutSystemWindowProp(state) : state;
  const sceneBlock = [
    formatSceneBlock(sceneForWriter),
    ...recalledSaidLines(sceneForWriter, playerInput ?? ''),
    ...recalledPlayerLines(sceneForWriter, playerInput ?? ''),
  ]
    .filter(Boolean)
    .join('\n');
  const sceneMentions = mentionFromScene(sceneForWriter);
  const allowlist = [
    ...sceneMentions,
    ...compileNounAllowlist(state, allowExtras, refOpts),
  ].filter((n, i, arr) => {
    if ((ledgerRead || state.systemHousing) && isSystemWindowLabel(n)) return false;
    return arr.findIndex((x) => x.toLowerCase() === n.toLowerCase()) === i;
  });
  const refEnum = compileRefEnum(state, allowExtras, refOpts)
    .filter((r) => !ledgerRead || r.klass !== 'window');
  // q72: REF records only for ids referenced this turn (player line / chips / engine event), cap 3.
  const referencedIds: string[] = [];
  const actLower = (action ?? '').toLowerCase();
  for (const r of refEnum) {
    if (referencedIds.length >= 3) break;
    const needle = (r.display ?? '').toLowerCase();
    if (needle && actLower.includes(needle)) referencedIds.push(r.id);
  }
  for (const m of state.npcMemories ?? []) {
    if (referencedIds.length >= 3) break;
    if (actLower.includes(m.npcName.toLowerCase()) && !referencedIds.includes(m.npcId)) referencedIds.push(m.npcId);
  }
  const refRecords = formatRefRecords(state, referencedIds) || undefined;
  const movementRaw = movementFact(state, action) || undefined;
  const movement = primaryEventOwnsNarration(settledTurn.kind) && !settledTurn.secondary?.travel
    ? undefined
    : movementRaw;
  const leg = state.journey;
  const heading = (leg?.reversing ? (leg.origin ?? leg.to) : (leg?.aimedToward ?? leg?.to) ?? '').trim().toLowerCase();
  const destinationRef = leg && (/^Moved this turn: on from /.test(movement ?? '') || /^Reversing this turn:/.test(movement ?? ''))
    ? refEnum.find((r) => r.klass === 'place' && r.display.toLowerCase() === heading)
    : undefined;
  const enc = state.activeEncounter;
  const hp = liveEncounterHp(state);
  // A housing with experience off grows XP hidden: the writer gets no XP fact.
  const xp = hidesPart(state.systemHousing, 'experience')
    ? 0
    : extras?.xp ?? (justKilled || outcome === 'killed' ? 25 : 0);
  const streaks = nextLoiterStreaks(state, playerInput);
  const focusNoun = ledgerFocusNoun(state);
  const placeFacts = ledgerPlaceFacts(state);
  const askedWantAtCard = hallTalkTopic(action) === 'want' && atOpeningPlace(state);
  const priorGm = lastCommittedGmEntry(state);
  const basePacket: CompletedEventPacket = {
    turn: state.turn,
    actor: 'you',
    pc: { name: state.character?.name ?? null, gender: state.character?.gender ?? null },
    actionId,
    ...(targetIds.length ? { targetIds } : {}),
    verb: ownsPacket || primaryEventOwnsNarration(settledTurn.kind) ? (verb ?? 'used') : (verb ?? ''),
    target: settledTurn.kind === 'attack' ? (settledTurn.targets[0] || undefined) : (settledTurn.targets[0] || target),
    outcome,
    ...(priorGm?.id
      ? {
          alreadyShownStoryTurnId: priorGm.id,
          alreadyShownStoryTurn: priorGm.turn,
        }
      : {}),
    damage: extras?.damage,
    hp,
    loot: [...new Set([...(extras?.loot ?? []), ...inventoryGainedThisTurn(extras?.priorState, state)].map((name) => name.trim()).filter(Boolean))],
    xp,
    witnesses,
    knownBy: presentNpcRecords(state)
      .filter((r) => !matchesLastKillName(r.npcName, kill))
      .map((r) => sheetMemoryLine(r, state.character?.name))
      .filter(Boolean),
    gates: gateFactLines(state),
    location,
    lastKill: (justKilled || (kill?.remains && kill.outcome === 'victory')) && corpseHere(state, kill) ? kill : undefined,
    justKilled,
    combatLive: !!enc && !justKilled,
    mood: state.sceneFacts?.tension && state.sceneFacts.tension !== 'unknown' ? state.sceneFacts.tension : undefined,
    timeOfDay: state.sceneFacts?.timeOfDay && state.sceneFacts.timeOfDay !== 'unknown' ? state.sceneFacts.timeOfDay : undefined,
    phase: justKilled ? 'cleared' : enc?.phase ? enc.phase : state.sceneFacts?.pendingEncounter ? 'pending' : 'idle',
    allowlist,
    refEnum,
    sceneBlock,
    refRecords,
    physicalScene: formatPhysicalSceneFacts(state),
    resources: {
      hp: state.character?.hp ?? 0,
      maxHp: state.character?.maxHp ?? 0,
      level: state.character?.level ?? 1,
      ...(typeof state.character?.mp === 'number' ? { mp: state.character.mp, maxMp: state.character.maxMp ?? state.character.mp } : {}),
      ...(typeof state.character?.sp === 'number' ? { sp: state.character.sp, maxSp: state.character.maxSp ?? state.character.sp } : {}),
    },
    ...(state.lastCheckResult
      ? { lastCheck: { label: state.lastCheckResult.label ?? 'Check', outcome: state.lastCheckResult.outcome } }
      : {}),
    ...(state.lifelineFact ? { lifelineFact: state.lifelineFact } : {}),
    ...(consumedItemThisTurn(extras?.priorState, state) ? { consumedItem: consumedItemThisTurn(extras?.priorState, state) } : {}),
    // A check chip's failure cost is menu text, not what the player did.
    playerAction: meetingMoveBase(action) || '(opening)',
    ...(ungroundedCraftConstraint(state, action) ? { groundingConstraint: ungroundedCraftConstraint(state, action) } : {}),
    ...(emptySceneCrowdConstraint(state, action) ? { crowdConstraint: emptySceneCrowdConstraint(state, action) } : {}),
    mechanicalConstraint: mechanicalTruthConstraint(extras?.priorState, state, action),
    itemsAdded: inventoryGained(extras?.priorState, state),
    playerCrafted: !!(state.craftAttempt?.succeeded && state.craftAttempt.source === 'craft'),
    statPointSpent: !!extras?.priorState && spentStatPoints(state) > spentStatPoints(extras.priorState),
    ...(travelDirectionConstraint(state) ? { travelConstraint: travelDirectionConstraint(state) } : {}),
    talkTopic: hallTalkTopic(action) ?? undefined,
    talkAsked: hallTalkTopic(action) ? countSameHallTopicRepeats(state, playerInput) : undefined,
    recentBeats: rhythmBeats(state),
    pageOpeners: pageOpeners(state, action),
    infoSheet: formatInfoSheet(state),
    reader: extras?.reader,
    inspectStreak: streaks.inspectStreak,
    waitStreak: streaks.waitStreak,
    focusNoun: focusNoun || undefined,
    answerWho: sceneAnswerWho(state) || undefined,
    answerWhoQuote: sceneAnswerWho(state)
      ? openingSpokenIdentityQuote(sceneAnswerWho(state), {
          location: state.currentLocation,
          engineMode: state.engineMode,
          state,
        }) || undefined
      : undefined,
    answerWant: openingWantLine(state) || undefined,
    answerStayLeave: openingStayLeaveLine(state) || undefined,
    answerOffer: shortCardOffer(state) || undefined,
    cardWant: askedWantAtCard ? shortCardWant(state) || undefined : undefined,
    cardOffer: askedWantAtCard && openOpeningOffer(state) ? shortCardOffer(state) || undefined : undefined,
    openingRiteOffer:
      riteOffer
      || (openingRiteIsOpen(state) && !inOpeningStartingArea(state) ? undefined : state.sceneFacts?.openingRiteOffer)
      || undefined,
    playerPronounRail: formatPlayerPronounRail(state) || undefined,
    pcNameClash: formatPcNameClashRail(state) || undefined,
    establishedOpeningScene: formatEstablishedOpeningScene(state) || undefined,
    openingRiteRefusePersist:
      openingRiteRefuseWriterFact(state) || state.sceneFacts?.openingRiteRefusePersist || undefined,
    engineMode: state.engineMode,
    placeDescriptor: placeFacts.descriptor || undefined,
    exitNames: placeFacts.exits.length ? placeFacts.exits : undefined,
    ledgerChanges: ledgerRead ? ledgerReadChanges(state) : undefined,
    systemBlock: state.systemHousing ? formatSystemBlock(state.systemHousing) : undefined,
    ledgerRead: ledgerRead || undefined,
    ledgerSheet: ledgerRead ? ledgerReadSnapshot(state) || undefined : undefined,
    readObservation: /^read\b/i.test(action) ? readObservationFact(state, action, target) || undefined : undefined,
    engineResult: (/^Fight:/i.test((extras?.engineResult ?? '').trim()) ? (extras?.engineResult ?? '').trim() : undefined)
      || (primaryEventOwnsNarration(settledTurn.kind) || settledTurn.kind === 'offer' || settledTurn.kind === 'attack' || settledTurn.kind === 'rest' || settledTurn.kind === 'heal' || settledTurn.kind === 'use-item' || settledTurn.kind === 'buy' || settledTurn.speech?.missingRecipients || settledTurn.outcome === 'refusal'
        ? settledTurn.fact
        : undefined)
      || withRoadMeetingEvent(state, extras?.engineResult)
      || undefined,
    primaryEvent,
    settledTurn,
    knownPlaces: (state.places ?? []).map((place) => (place.name ?? '').trim()).filter(Boolean),
    ...(firstFightChoiceSet(state).active ? { firstFightChoices: firstFightChoiceSet(state).options } : {}),
    readerStepResults: extras?.readerStepResults?.length ? extras.readerStepResults : undefined,
    questCues: extras?.questCues?.length ? extras.questCues : undefined,
    movement,
    destinationRef,
  };
  // M1 — attach the one FactSheet after the packet fields exist (writer leaf + TurnLog hash).
  const sealedPacket = {
    ...basePacket,
    scenePlan: buildScenePlan({ ...state, completedEvent: basePacket }, basePacket),
  };
  return {
    ...sealedPacket,
    factSheet: buildFactSheet(state, sealedPacket, playerInput),
  };
}

/**
 * The facts the writer was handed this turn, as one text.
 * M1: FactSheet is the single world-facts source; ENGINE RESULT + PLAYER stay on this record
 * so the line gate can read them even when only those fields were stamped (partial packet).
 */
export function handedWriterText(state: GameState, packet: Partial<CompletedEventPacket>): string {
  const typedExtra = String((packet as { playerInput?: string }).playerInput ?? '').trim();
  const player =
    (packet.playerAction && packet.playerAction !== '(opening)' ? packet.playerAction : '') || typedExtra;
  const sheet =
    packet.factSheet ??
    (packet.verb
      ? buildFactSheet(state, packet as CompletedEventPacket, player)
      : undefined);
  const facts = sheet ? formatFactSheetForWriter(sheet) : '';
  // Short ENGINE RESULT: lines are the line-gate record (same shape as pre-M1). Skip when the
  // FactSheet already carried them so a full packet does not double-dump.
  const engineLines = sheet?.beat.engineResult
    ? []
    : (packet.engineResult ?? '')
        .split('\n')
        .filter((l) => l.trim())
        .map((l) => `ENGINE RESULT: ${l.trim()}`);
  return [
    facts,
    ...engineLines,
    packet.movement ?? '',
    ...(packet.ledgerChanges ?? []),
    ...(packet.questCues ?? []).map((cue) => `QUEST CUE: ${cue}`),
    player ? `PLAYER: ${player}` : '',
    ...(packet.allowlist ?? []),
  ].filter(Boolean).join('\n');
}
/** Same talk family as choiceRanking.actionFamily (inspect / wait / look win there first). */
const TALK_ACTION = /^(?![\s\S]*\b(?:inspect|examine|study|wait|ready yourself|watch|hold still|keep watch|look around|look over|survey|scout|scan)\b)[\s\S]*\b(?:talk|ask|speak|greet|offer)\b/i;
const TALK_STAYS = ' A talk, ask or offer with no move is valid play: answer it in dialogue here and do not travel.';
/**
 * 29y — one visit per place: the move the engine committed this turn, or that nothing moved.
 * 29z1 — on a talk turn with no move, say that talking in place is the play.
 */
export function movementFact(state: GameState, playerAction?: string): string {
  const stay = playerAction && TALK_ACTION.test(playerAction) ? TALK_STAYS : '';
  const line = movementLine(state, stay);
  const beat = travelBeatFact(state);
  const moved = state.circling?.movedTurn != null && state.circling.movedTurn === state.turn;
  const gateAway = moved ? travelAwayFromBarredGateFact(state) : '';
  const body = beat ? (line ? `${line} ${beat}` : beat) : line;
  return [body, gateAway].filter(Boolean).join(' ');
}
function movementLine(state: GameState, stay: string): string {
  const here = (state.currentLocation ?? '').replace(/\s+/g, ' ').trim();
  if (!here) return '';
  const c = state.circling;
  const movedNow = c?.movedTurn != null && c.movedTurn === state.turn;
  const j = state.journey;
  if (j && j.legsDone < j.legsTotal) {
    const ground = (underwayHereLabel(state) || `the ${(j.ground || 'road').toLowerCase()}`).replace(/^the\s+the\s+/i, 'the ');
    const originRaw = (j.origin ?? j.from).trim();
    const aimedRaw = (j.aimedToward ?? j.to).trim();
    const origin = isRoadLabel(originRaw) ? (j.from && !isRoadLabel(j.from) ? j.from : 'the last place') : originRaw;
    const aimed = isRoadLabel(aimedRaw) ? (j.to && !isRoadLabel(j.to) ? j.to : 'the next place') : aimedRaw;
    if (j.reversing) {
      return movedNow
        ? `Reversing this turn: on the road from the midpoint back toward ${origin}, now on ${ground}. ${aimed} was never reached and was not departed. Show ${ground} and what is on it; no arrival at ${aimed}, and never narrate leaving ${aimed}.`
        : `No move this turn: still reversing on ${ground} back toward ${origin}. ${aimed} was never reached. Do not narrate leaving or arriving.${stay}`;
    }
    return movedNow
      ? `Moved this turn: on from ${origin} toward ${aimed}, now on ${ground}. ${aimed} is still ahead and has not been reached. Show ${ground} and what is on it; no arrival, and never tell how long the trip has taken or how far is left.`
      : `No move this turn: still on ${ground} between ${origin} and ${aimed}. ${aimed} has not been reached. Do not narrate leaving or arriving.${stay}`;
  }
  const spot = hereSpotFact(state);
  if (spot && !movedNow) return spot;
  const prev = [
    state.previousLocationSheet?.name,
    c?.prevPlace,
    state.journey?.origin,
    state.journey?.from,
  ].map((n) => (n ?? '').replace(/\s+/g, ' ').trim()).find((n) => n && !isRoadLabel(n) && n.toLowerCase() !== here.toLowerCase()) ?? '';
  const from = prev;
  const road = state.sceneFacts?.roadProvenance;
  if (movedNow && road?.reversing && !road.reachedDestination) {
    return `Turned back this turn: reversing from the midpoint back to ${road.origin}. ${road.aimedToward} was never reached and was not departed. Narrate the return toward ${road.origin}; never say they left ${road.aimedToward} or that the road ran past ${road.aimedToward} as a place they had entered.`;
  }
  // Turn-back packet line: owned by shortReturnTurn (choiceRanking), not a second label phrase match.
  if (movedNow && c?.shortReturnTurn === state.turn) {
    // 29z9j — short turn-back is a return to the same scene, not a new arrival.
    // T10AR — Free writer took "same scene" as license for null-delta ("nothing changed" /
    // "no one stepped forward" / "no new place picked out"; s9601 T160/T165). Keep return-not-
    // arrival ownership; still require showing the people/mood already on the ledger.
    const left = from ? ` from ${from}` : '';
    const nothing = from ? `; nothing more happens at ${from}` : '';
    return `Turned back this turn:${left} back to ${here}, a short way after leaving it. ${here} is the same scene as it was left: the same people, mood and open questions — show them on the return; never say nothing changed, that no one stepped forward, or that no new place was picked out. Not a new arrival${nothing}.`;
  }
  if (movedNow && state.lifelineFact) {
    return `Moved this turn: carried from the lost fight to ${here} by the lifeline. Narrate the waking at ${here}; no walk, trip or arrival on foot.`;
  }
  if (movedNow && from) {
    const pc = (state.character?.name ?? '').trim() || 'The player character';
    const walk = c?.tripArrivalTurn === state.turn
      ? ` ${pc} left ${from} on an earlier turn: the arrival is one sentence, ${pc} walked the last stretch into ${here}, never how long the trip took, and never a step out of ${from}.`
      : '';
    return `Moved this turn: from ${from} to ${here}. Narrate one arrival at ${here}; nothing more happens at ${from}.${walk}`;
  }
  if (movedNow && c?.lastLocation) {
    return `Moved this turn: arrived at ${here}. Narrate one arrival at ${here}.`;
  }
  if (!c?.lastLocation) return '';
  return `No move this turn: at ${here} before and after. Do not narrate leaving, travelling or arriving.${stay}`;
}
type LedgerPlaceFacts = {
  place: string;
  descriptor: string;
  exits: string[];
  present: string[];
  leftBehind: string[];
  leftFrom: string;
};
function ledgerPlaceFacts(state: GameState): LedgerPlaceFacts {
  const place = (state.currentLocation || 'this place').replace(/\s+/g, ' ').trim();
  const hub = matchHub(hubsForBibleId(state.campaignBibleId), place);
  // 27g — the stitch reads the same place card as the writer.
  const dungeonNode = state.activeDungeon?.nodes?.find((n) => n.id === state.activeDungeon?.currentNodeId);
  const inDungeonRoom = !!dungeonNode && place.toLowerCase().includes(dungeonNode.name.toLowerCase());
  const card = inDungeonRoom ? null : placeCardFor(state, place);
  const exits = inDungeonRoom && state.activeDungeon
    ? graphExitPads(state.activeDungeon).map((p) => p.replace(/^.*\s+to\s+/i, '').trim())
    : card?.exits?.length
      ? card.exits
      : outdoorHubTravelChoices(state, 3).map((c) => c.replace(/^Travel\s+(?:to|toward)\s+/i, '').trim());
  return {
    place: pagePlace(state, hub?.name ?? place) || 'this place',
    descriptor: inDungeonRoom ? '' : placeFirstSight(state, place),
    exits: exits.filter((e) => e.length > 1),
    present: sealedCastNames(state),
    leftBehind: recordsForEntries(state, state.sceneFacts?.leftBehind ?? []).map((r) => r.npcName),
    leftFrom: pagePlace(state, state.previousLocationSheet?.name ?? ''),
  };
}
/** Who can answer in this scene: a record present here; the opening role label only when no opening-cast record exists (so a left-behind NPC is never named). */
function sceneAnswerWho(state: GameState): string {
  const here = presentNpcRecords(state);
  if (here.length) return here[0].npcName;
  if (openingCastRecords(state).length) return '';
  return atOpeningPlace(state) ? openingCastLabel(state) : '';
}
/** A mapped place name for a page sentence. A road label or trip HERE is not a place. */
function pagePlace(state: GameState, name: string): string {
  const n = (name ?? '').replace(/\s+/g, ' ').trim();
  return n && !isRoadLabel(n) && !isTripHere(state, n) ? n : '';
}
/**
 * Brief 06 slice 3 — ledger stitch no longer paints canned miss prose.
 * Empty leaves the honest Try again path upstream.
 */
export function ledgerActionStitch(_state: GameState, _playerInput: string): string {
  return '';
}
function factToken(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Writer-leaf copy of a block. Drops a line only when every fact on it is already on the FactSheet.
 * A name, exit, scale, or quote the sheet does not carry stays. infoSheet and factSheet themselves are unchanged.
 */
export function writerLeafBlock(block: string, sheet: FactSheet | undefined): string {
  if (!block) return block;
  if (!sheet) return block;
  const place = factToken(sheet.place.name);
  const scale = factToken(sheet.place.scale ?? '');
  const exits = new Set(sheet.place.exits.map(factToken));
  const people = new Set(sheet.present.map((p) => factToken(p.name)));
  const recent = new Set(sheet.recent.map((r) => r.replace(/\s+/g, ' ').trim()));
  const lines = block.split('\n').flatMap((line) => {
    const said = line.startsWith('SAID:') ? saidWithoutRepeatedTimeline(line, recent) : line;
    const next = said.startsWith('NOW:') ? nowWithoutRepeatedPlace(said, place, scale) : said;
    if (!next || leafLineRepeatsSheet(next, { place, exits, people })) return [];
    return [next];
  });
  return lines.join('\n');
}

function saidWithoutRepeatedTimeline(line: string, recent: Set<string>): string {
  const parts = line.slice('SAID:'.length).trim().split(/;\s+/).filter((part) => {
    const text = part.replace(/\s+/g, ' ').trim();
    return text && !recent.has(text);
  });
  return parts.length ? `SAID: ${parts.join('; ')}` : '';
}

function nowWithoutRepeatedPlace(line: string, place: string, scale: string): string {
  const kept = line
    .slice('NOW:'.length)
    .split('·')
    .map((part) => part.trim())
    .filter((part) => {
      const token = factToken(part);
      if (!token) return false;
      if (place && token === place) return false;
      if (scale && token === scale) return false;
      return true;
    });
  return kept.length ? `NOW: ${kept.join(' · ')}` : '';
}

function taggedName(bit: string): { name: string; tag: string } {
  const match = bit.trim().match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  if (!match) return { name: factToken(bit), tag: '' };
  return { name: factToken(match[1] ?? ''), tag: factToken(match[2] ?? '') };
}

function leafLineRepeatsSheet(
  line: string,
  known: { place: string; exits: Set<string>; people: Set<string> }
): boolean {
  const location = line.match(/^Location:\s*(.+?)\.?\s*$/);
  if (location) return factToken(location[1] ?? '') === known.place;
  const places = line.match(/^PLACES:\s*(.+?)\s·\s*exits:\s*(.+)$/);
  if (places) {
    const here = factToken(places[1] ?? '');
    const listed = (places[2] ?? '').split(',').map((exit) => factToken(exit)).filter(Boolean);
    return here === known.place && listed.length > 0 && listed.every((exit) => known.exits.has(exit));
  }
  const noExits = line.match(/^PLACES:\s*(.+?)\s·\s*no named exits\s*$/i);
  if (noExits) return factToken(noExits[1] ?? '') === known.place && known.exits.size === 0;
  const present = line.match(/^PRESENT:\s*(.+)$/);
  if (present) {
    const body = (present[1] ?? '').trim();
    if (body === '(none)') return known.people.size === 0;
    const bits = body.split(',').map(taggedName).filter((bit) => bit.name);
    return bits.length > 0 && bits.every((bit) => known.people.has(bit.name) && (bit.tag === '' || bit.tag === 'person'));
  }
  const sceneExits = line.match(/^EXITS:\s*(.+)$/);
  if (sceneExits) {
    const body = (sceneExits[1] ?? '').trim();
    if (body === '(none)') return known.exits.size === 0;
    const bits = body.split(',').map(taggedName).filter((bit) => bit.name);
    return bits.length > 0 && bits.every((bit) => known.exits.has(bit.name) && (bit.tag === '' || bit.tag === 'road'));
  }
  return false;
}

/**
 * Short past-tense instruction + one FactSheet (M1). Facts only.
 * No SNAPSHOT/CRAFT essays. No "don't resurrect" lecture.
 * Second contexts (info layer / info sheet dump) are not appended here — FactSheet is the leaf.
 */
export function formatWriterFacingEvent(
  packet: CompletedEventPacket,
  opts?: { stricter?: boolean; perspective?: NarrativePerspective }
): string {
  const target = packet.target ? ` ${packet.verb === 'spoke' ? 'to ' : ''}${packet.target}` : '';
  const pov = pcPov(packet.pc, opts?.perspective);
  const who = pcStorySubject(pov);
  const thirdPerson = narratesPcInThirdPerson(pov);
  const panelRead = !!packet.ledgerRead;
  const lines: string[] = [];
  const talk = (packet.talkContext ?? '').trim();
  if (talk) lines.push(talk, '');
  lines.push(
    'TURN RECORD',
    'Past tense. Place names and person names stay separate nouns. Speech lines hold only the spoken words.',
    thirdPerson
      ? `Viewpoint: close third person on ${who} (${pov.he}/${pov.him}/${pov.his}).`
      : 'Viewpoint: the player character.',
    '',
  );
  // M1 — FactSheet is the single facts block (settings slot reserved for 6b).
  // T10TURNS — writerLeaf omits short ENGINE RESULT only (long form below). Timeline stays on WORLD FACTS.
  if (packet.factSheet) {
    lines.push(formatFactSheetForWriter(packet.factSheet, { writerLeaf: true }));
    lines.push('');
  }
  if (packet.physicalScene?.length) {
    lines.push(...packet.physicalScene);
    lines.push('');
  }
  lines.push(
    'COMPLETED EVENT:',
    panelRead
      ? ledgerReadEventLine(who, pov.him, housingFromSystemBlock(packet.systemBlock))
      : packet.settledTurn?.kind === 'offer' && packet.settledTurn.fact
        ? packet.settledTurn.fact
        : `${who} ${packet.verb}${target}.`,
    `Outcome: ${panelRead ? 'the current sheet is below' : packet.outcome}.`,
  );
  // Brief 47 — committed action + target ids (facts, not a restatement of the player label; T10ECHO stays).
  if (packet.actionId) lines.push(`ACTION ID: ${packet.actionId}`);
  if (packet.targetIds?.length) lines.push(`TARGET IDS: ${packet.targetIds.join(', ')}`);
  // Brief 49 — last committed story bubble by turn log id (body stays on the log; do not reprint).
  if (packet.alreadyShownStoryTurnId) {
    const t = packet.alreadyShownStoryTurn != null ? ` (turn ${packet.alreadyShownStoryTurn})` : '';
    lines.push(
      `ALREADY SHOWN STORY: ${packet.alreadyShownStoryTurnId}${t} — do not reprint that bubble as this beat.`,
    );
  }
  // Brief 55 — never tell the writer a real pick was a no-op (catch-all outcome instruction removed).
  // Content slot only — settled fact. "Already shown / write consequence" lives on PLAYER/ACTION
  // below. Do not glue those instructions into this line (live salt-road T4 echoed them as story).
  if (packet.engineResult) {
    // VR1-b: engineResult may include "Check success." / "Check failure." from outcomeFactFromRecord — one outcome fact.
    lines.push(
      `ENGINE RESULT: ${writerEngineResult(packet.engineResult, pcStorySubject(pcPov(packet.pc)))}`,
    );
  }
  // Brief 51 / h5 — Search commit: bind each found id (or narrate found-nothing), and say how or where.
  {
    const sf = packet.factSheet?.searchFound;
    if (sf) {
      lines.push(
        sf.nothing || !sf.ids.length
          ? 'FOUND: nothing.'
          : `FOUND IDS: ${sf.ids.join(', ')}.`,
      );
    }
  }
  if (panelRead) {
    const readHousing = housingFromSystemBlock(packet.systemBlock);
    const readShows = readHousing === 'world_status'
      ? 'Nothing shows these facts; they are simply known. The current values requested are required: level, HP, MP, XP, stats, and skills. Changes since the last read are extra context only'
      : 'The game paints it. The current values requested are required: level, HP, MP, XP, stats, and skills. Changes since the last read are extra context only';
    lines.push(`${ledgerReadLabel(readHousing)} (game chrome: ${writerHousingClause(packet.systemBlock)} ${readShows}): ${ledgerChangeFact(packet.ledgerChanges)}`);
    if (packet.ledgerSheet) lines.push(`SHEET: ${packet.ledgerSheet}`);
    const level = packet.resources?.level ?? 1;
    const hpNow = packet.hp?.current ?? packet.resources?.hp;
    const hpMax = packet.hp?.max ?? packet.resources?.maxHp;
    const mpNow = packet.resources?.mp;
    const mpMax = packet.resources?.maxMp;
    const currentBits = [`Level ${level}`];
    if (hpNow != null && hpMax != null) currentBits.push(`HP ${hpNow} / ${hpMax}`);
    if (mpNow != null) currentBits.push(`MP ${mpNow} / ${mpMax ?? mpNow}`);
    lines.push(`CURRENT: ${currentBits.join('; ')}.`);
  }
  if (packet.reader) lines.push(formatReaderLine(packet.reader));
  // Housing scene physics only — never formatSystemBlock's "SYSTEM: … Known: health, …"
  // list (writers pasted that as STATUS: field = known into openings).
  {
    const housingId = housingFromSystemBlock(packet.systemBlock);
    if (housingId) lines.push(`HOUSING: ${systemHousingWriterSentence(housingId)}`);
  }
  if (packet.damage != null) lines.push(`Damage: ${packet.damage}.`);
  if (packet.hp) lines.push(`HP: ${packet.hp.current}/${packet.hp.max}.`);
  const locationLine = writerLeafBlock(`Location: ${packet.location}.`, packet.factSheet);
  if (locationLine) lines.push(locationLine);
  if (packet.movement) lines.push(packet.movement);
  if (packet.justKilled && packet.lastKill?.name) {
    lines.push(`Last kill: ${packet.lastKill.name} (corpse).`);
  } else if (packet.lastKill?.name && packet.lastKill.remains) {
    lines.push(`Corpse: ${packet.lastKill.name}.`);
  }
  if (packet.xp > 0) lines.push(`XP: ${packet.xp}.`);
  if (packet.loot.length) {
    lines.push(`Loot: ${packet.loot.join(', ')}.`);
  }
  if (packet.witnesses.length) lines.push(`Witnesses: ${packet.witnesses.join(', ')}.`);
  // q72: one SCENE block replaces overlapping PEOPLE / INFO SHEETS / HOW THEY ARE NOW / MENTION dumps.
  if (packet.sceneBlock) {
    const scene = writerLeafBlock(packet.sceneBlock, packet.factSheet);
    if (scene) lines.push(scene);
    if (packet.refRecords) lines.push(packet.refRecords);
    // Townsfolk sheet lines are not a SCENE row (job, motive, fear, speech, never the secret).
    if (packet.townsfolk?.length) lines.push(packet.townsfolk.join('\n'));
  } else {
    if (packet.knownBy?.length) lines.push(`INFO SHEETS (these people remember ${who}):\n${packet.knownBy.join('\n')}`);
    if (packet.townsfolk?.length) lines.push(`PEOPLE HERE (their sheets — play them this way; each one is only the @tN at the start of their line):\n${packet.townsfolk.join('\n')}`);
    if (packet.stances?.length) lines.push(`HOW THEY ARE NOW (set by what happened; play it, do not change it):\n${packet.stances.join('\n')}`);
  }
  if (packet.gates?.length) lines.push(`LOCKS:\n${packet.gates.join('\n')}`);
  const body = packet.resources;
  if (body) {
    lines.push(`RESOURCES: HP ${body.hp}/${body.maxHp}${typeof body.mp === 'number' ? ` MP ${body.mp}/${body.maxMp ?? body.mp}` : ''}${typeof body.sp === 'number' ? ` SP ${body.sp}/${body.maxSp ?? body.sp}` : ''}.`);
    if (body.hp >= body.maxHp) lines.push('The player is unhurt. Cuts, wounds, and lingering injuries are not on the record.');
    if (typeof body.mp === 'number' && body.maxMp && body.mp >= body.maxMp && typeof body.sp === 'number' && body.maxSp && body.sp >= body.maxSp) {
      lines.push('Mana and stamina are full. Low stamina or mana is not on the record.');
    }
  }
  if (packet.lastCheck && packet.lastCheck.outcome === 'failure') {
    lines.push(`CHECK FAILED: ${packet.lastCheck.label}.`);
  }
  if (packet.lifelineFact) {
    lines.push(`LIFELINE: the fight was lost. ${packet.lifelineFact}`);
  }
  if (packet.consumedItem) {
    lines.push(`CONSUMED: ${packet.consumedItem}.`);
  }
  if (packet.cardWant) lines.push(`What they want (their own reason; the answer says it in their words): ${packet.cardWant}`);
  if (packet.cardOffer) lines.push(`What they offer (still open; the player has not taken it): ${packet.cardOffer}`);
  // Brief 103 — a problem raised or work offered; the "Offer to help" chip is the only way it becomes a quest.
  for (const cue of packet.questCues ?? []) {
    lines.push(`QUEST CUE (engine fact; they say this in their own words; never declare a quest, reward or completion): ${cue}`);
  }
  if (packet.playerPronounRail) lines.push(packet.playerPronounRail);
  if (packet.pcNameClash) lines.push(packet.pcNameClash);
  if (packet.establishedOpeningScene) lines.push(packet.establishedOpeningScene);
  if (packet.openingRiteOffer) lines.push(packet.openingRiteOffer);
  if (packet.openingRiteRefusePersist) {
    lines.push(`OPENING RITE REFUSAL: ${packet.openingRiteRefusePersist}`);
  }
  if (packet.mood) lines.push(`Mood: ${packet.mood}.`);
  if (packet.timeOfDay && packet.timeOfDay !== 'unknown') {
    lines.push(`TIME: it is ${packet.timeOfDay}.`);
  }
  if (opts?.stricter) {
    lines.push('STRICT: Use only the nouns listed. Outcome is immutable.');
  }
  lines.push('');
  // MENTION list derives from SCENE (packet.allowlist already rebuilt from it when sceneBlock is set).
  lines.push(`YOU MAY ONLY MENTION: ${packet.allowlist.length ? packet.allowlist.join(', ') : 'none'}.`);
  const cast = [
    packet.pc?.name ?? '',
    ...(packet.witnesses ?? []),
    ...(packet.refEnum ?? []).filter((ref) => ref.klass === 'person' || ref.klass === 'creature').map((ref) => ref.display),
  ].map((name) => name.trim()).filter((name, i, all) => name && /^[A-Z]/.test(name) && all.findIndex((other) => other.toLowerCase() === name.toLowerCase()) === i);
  lines.push(`ALLOWED CAST: ${cast.slice(0, 12).join(', ') || 'none'}. Use these names.`);
  if (packet.playerCrafted) lines.push('WORK RECORD: the player made an item.');
  else lines.push('WORK RECORD: the player did not forge an item.');
  const claimed = resolveClaimedWork(
    {
      craftAttempt: packet.playerCrafted ? { succeeded: true, source: 'craft', itemName: 'crafted work' } : undefined,
      completedEvent: packet,
    } as GameState,
    packet.playerAction ?? '',
  );
  if (claimed.claimed && !packet.playerCrafted) lines.push(`WORK RECORD: ${claimed.reason}`);
  if (packet.scenePlan) {
    lines.push('SCENE PLAN:');
    for (const fact of packet.scenePlan.facts) lines.push(`- ${fact}`);
    if (packet.scenePlan.object.status === 'missing') lines.push(`OBJECT: ${packet.scenePlan.object.name} is not carried. Do not show, inspect, value, or sell it.`);
    // An open answer is not silence: "unresolved" here came back as "she did not answer" beside her own reply.
    if (packet.scenePlan.social && packet.scenePlan.social.response !== 'unresolved') lines.push(`SOCIAL: ${packet.scenePlan.social.respondent} ${packet.scenePlan.social.response}.`);
  }
  const settled = packet.settledTurn;
  if (settled?.speech?.answers?.length) {
    lines.push('SETTLED RESPONSES:');
    for (const row of settled.speech.answers) {
      if (row.kind === 'open') {
        const context = (row.context ?? '').trim();
        const boundary = (row.boundary ?? '').trim();
        lines.push(`- ${row.respondent}: open in-character reply.${context ? ` Context: ${context}.` : ''}${boundary ? ` Do not invent: ${boundary}.` : ''}`);
      } else {
        lines.push(`- ${row.respondent}: ${row.kind}. ${row.fact}`);
      }
    }
  }
  const encounter = (settled?.secondary?.encounter ?? '').trim();
  lines.push(encounter && settled?.kind === 'attack' ? `ENCOUNTER: ${encounter}.` : 'ENCOUNTER: none.');
  if (packet.systemBlock && settled?.kind !== 'system-read' && settled?.kind !== 'stat-spend' && settled?.kind !== 'stat-refuse') {
    lines.push('SYSTEM RECORD: numeric mechanics stay on the System record. Scene narration does not announce rewards or interface activity.');
  }
  if (/^read\b/i.test(packet.playerAction ?? '')) {
    const readOk = packet.lastCheck?.outcome === 'success';
    lines.push(readOk ? 'READ: the check succeeded.' : 'READ: the check did not succeed.');
    if (packet.readObservation) lines.push(`READ OBSERVATION: ${packet.readObservation}`);
  }
  lines.push('');
  lines.push('TOKEN PROSE — return JSON only (no markdown).');  // 28l — the count comes before the example and the example has four full lines: writers copy the
  // example's shape, and a one-line example came back as one place-name line.
  const ownsNarration = primaryEventOwnsNarration(packet.settledTurn?.kind ?? packet.primaryEvent?.kind);
  const movingNow = !ownsNarration && (
    /^(?:Moved this turn|Reversing this turn)/.test(packet.movement ?? '')
    || packet.verb === 'traveled'
    || packet.outcome === 'set out'
    || packet.outcome === 'arrived'
  );
  const whereWas = movingNow
    ? povExample(pov, { second: 'where you walked this turn', third: 'where {N} walked this turn', first: 'where I walked this turn' })
    : povExample(pov, { second: 'where you were', third: 'where {N} was', first: 'where I was' });
  // 29z8 — writers copy the shape. A place line on every turn came back as the same room described
  // again each turn, so once HERE is on the page and nobody moved, the shape opens on what changed.
  const writerBeats = collapseLoiterWriterBeats(packet);
  // `movement` also carries "No move this turn: …"; only a committed move re-opens the place.
  const placeGiven = writerBeats.length > 0 && !/^Moved this turn/.test(packet.movement ?? '') && packet.verb !== 'arrived';
  // A talk turn with someone here carries the answer as their own quoted words, said now: a shape with
  // no speech line came back as "he answered", and a repeated question came back as a report.
  const enumRefs = packet.refEnum ?? [];
  const addressedName = ((packet.talkContext ?? '').match(/^ADDRESSEE:\s*(.+)$/m)?.[1] ?? packet.target ?? '').trim();
  const personRefs = enumRefs.filter((r) => tokenUseMatchesClass('speaker', r.klass));
  // The settled person, or nobody: the first person on the list is never put in an addressee's place.
  const settledPerson = /^no named speaker/i.test(addressedName) ? '' : addressedName;
  const actText = (packet.playerAction ?? '').toLowerCase();
  const personRef = settledPerson
    ? personRefs.find((r) => r.display.toLowerCase() === settledPerson.toLowerCase())
    : personRefs
      .filter((r) => actText.includes(r.display.toLowerCase()))
      .sort((a, b) => actText.indexOf(a.display.toLowerCase()) - actText.indexOf(b.display.toLowerCase()))[0]
      ?? personRefs[0];
  const talkedTo = !ownsNarration && (packet.verb === 'spoke' || !!packet.talkTopic) && !!personRef;
  // On a talk turn what came of it is the reply, and the reply has its own line.
  const cameOfIt = talkedTo ? '' : ' and what came of it';
  const lookedBack = packet.settledTurn?.lookedBackOn?.length
    ? `, naming ${packet.settledTurn.lookedBackOn.join(', ')} as people met so far, in plain memory and never as a record or a list`
    : '';
  const whatDid = `${povExample(pov, {
    second: `what you did (only the act the player chose)${cameOfIt}`,
    third: `what {N} did (only the act the player chose)${cameOfIt}, told close on {him}`,
    first: `what I did (only the act the player chose)${cameOfIt}`,
  })}${lookedBack}`;
  const askedBefore = talkedTo && (packet.talkAsked ?? 0) >= 2;
  // The shape names real REF ENUM rows by their own tokens: the writer binds by tok and code looks up the id.
  const dest = packet.destinationRef;
  const placeRef = enumRefs.find((r) => r.id === 'here') ?? enumRefs.find((r) => r.klass === 'place' && r.tok !== dest?.tok) ?? enumRefs.find((r) => r.klass === 'place');
  const placeTok = placeRef?.tok;
  // A ledger read has nobody acting on anything: no actor, no "how they answered" slot for the
  // window to fill. The two lines carry what the ledger told the PC.
  const actorTok = panelRead ? undefined : personRef?.tok;
  const housingClause = writerHousingClause(packet.systemBlock);
  const answerLine = panelRead
    ? `{"fn":"react","text":"<sentence: what that change meant to ${who} now, as plain words — ${housingClause}>"}`
    : talkedTo && actorTok
      ? `{"fn":"speech","speaker_tok":"${actorTok}","text":"<what @${actorTok} says back to ${povExample(pov, { second: 'you', third: '{N}', first: 'me' })} now: the spoken words only — no said-tag inside the line; speaker_tok is the attribution — not a report of what they said>"}`
      : `{"fn":"react","text":"<sentence: how ${actorTok ? `@${actorTok} or ` : ''}the room answered>"}`;
  const refsShape = [
    ...(placeTok ? [`{"tok":"${placeTok}","use":"place"}`] : []),
    ...(actorTok ? [`{"tok":"${actorTok}","use":"${talkedTo ? 'speaker' : 'actor'}"}`] : []),
    ...(dest && dest.tok !== placeTok ? [`{"tok":"${dest.tok}","use":"place"}`] : []),
  ].join(',');
  const didWhat = panelRead
    ? `the current level, HP, MP, XP, stats, and skills — ${housingClause}`
    : dest && !ownsNarration
      ? `${whatDid}, naming @${dest.tok} as where ${who} was headed`
      : whatDid;
  const hookLine = `{"fn":"hook","text":"<sentence: one thing ${who} can see or hear in front of them now — never a choice, a decision, a task still to do, or time passing>"}`;
  const bodyLines = placeGiven
    ? `{"fn":"action","text":"<sentence: ${didWhat} — the first thing that changed>"},${answerLine},${hookLine}`
    : `{"fn":"place","text":"<sentence: ${whereWas}${placeTok ? `, using @${placeTok}` : ''}>"},{"fn":"action","text":"<sentence: ${didWhat}>"},${answerLine},${hookLine}`;
  if (talkedTo && personRef) {
    lines.push(`SPEAKER TOKEN: @${personRef.tok} is ${personRef.display}. ${personRef.display} speaks as ${personRef.display}, to ${who}; who ${who} is, what ${who} carries and why ${who} came are not ${personRef.display}'s to claim.`);
  }
  if (!enumRefs.some(canTakeSpeech)) {
    lines.push(`SPEECH: none this turn. Nobody is here to talk to ${who}, and nobody new walks up.`);
  }
  if (packet.firstFightChoices?.length) {
    lines.push(`FIRST FIGHT: ${packet.firstFightChoices.join(' / ')}. These are the only choices this beat.`);
  }
  if (packet.knownPlaces?.length) {
    lines.push(`KNOWN PLACES: ${packet.knownPlaces.join(', ')}.`);
  }
  lines.push(`ACTOR: ${who} is the player character and is written by name, never as a PLACE or ITEM token.`);
  if (personRef) {
    lines.push(`The action line's subject is ${who}, never @${personRef.tok}.`);
  }
  if (askedBefore) lines.push('ASKED BEFORE: yes.');
  lines.push('Shape (replace every <...> with your own words):');
  lines.push(`{"refs":[${refsShape}],"lines":[${bodyLines}]}`);
  if (thirdPerson) lines.push(`The player character is ${who}: write that name plainly, never as a token, and ${pov.he}/${pov.him}/${pov.his} for them.`);
  lines.push(formatRefEnumForWriter(packet.refEnum ?? []));
  if (opts?.stricter) {
    lines.push('TOKEN REPAIR: fill only missing fn slots. Same REF ENUM. Do not invent ids.');
  }
  lines.push('');
  if (packet.infoSheet) {
    const info = writerLeafBlock(packet.infoSheet, packet.factSheet);
    if (info) lines.push(info);
    const loiter = writerBeats.find((b) => b.startsWith('(HERE unchanged'));
    if (loiter) lines.push(`GM: ${loiter}`);
  } else if (writerBeats.length) {
    lines.push(writerBeats.map((b) => `GM: ${b}`).join('\n'));
  } else {
    lines.push('GM: (opening)');
  }
  lines.push('');
  // T10ECHO / T10TURNS — UI already shows the typed act; never paste it into writer input.
  const act = (packet.playerAction ?? '').trim();
  const opening = !act || act === '(opening)';
  lines.push(opening ? 'PLAYER: (opening)' : 'PLAYER: (already shown in UI — do not restate)');
  if (!opening) {
    if (packet.groundingConstraint) lines.push(packet.groundingConstraint);
    if (packet.crowdConstraint) lines.push(packet.crowdConstraint);
    if (packet.mechanicalConstraint) lines.push(packet.mechanicalConstraint);
    if (packet.travelConstraint) lines.push(packet.travelConstraint);
  }
  if (packet.rewriteRequest) {
    lines.push('', `REWRITE: your last draft was not used. Write the whole scene again, same facts, with this put right:\n${packet.rewriteRequest}`);
  }
  return lines.join('\n').trim();
}

const CRAFT_CLAIM = /\b(?:forged|forging|craft|crafted|crafting|horseshoe)\b|\bforge\s+(?:a|an|the|me|this|one)\b|\b(?:i|we)\s+forge\b/i;
const CRAFT_OFFER = /\b(?:offer|sell|trade|holding|holds|held)\b/i;
const CRAFT_ITEM = /\b(?:knife|blade|horseshoe|hammer|iron)\b/i;
const ROOM_FORGE = /\b(?:forge|anvil|smithy)\b/i;

function roomHasForgeTool(state: GameState): boolean {
  const place = (state.places ?? []).find((p) => (p.name ?? '').toLowerCase() === (state.currentLocation ?? '').toLowerCase());
  const bits = [
    state.currentLocation,
    place?.description,
    place?.kind,
    ...propsHere(state),
    ...(((state.locationSheet?.name ?? '').trim().toLowerCase() === (state.currentLocation ?? '').trim().toLowerCase()
      ? state.locationSheet?.interactables
      : []) ?? []).map((row) => row.name ?? '').filter((name) => placeBoundNameHere(state, name)),
  ];
  return ROOM_FORGE.test(bits.filter(Boolean).join(' '));
}

function inventoryNames(state: GameState): string {
  return (state.inventory ?? []).map((item) => item.name ?? '').join(' ').toLowerCase();
}

/** Typed craft or offer of a forged item Jax does not carry, in a room with no forge or anvil. */
export function ungroundedCraftConstraint(state: GameState, playerAction: string): string {
  const act = (playerAction ?? '').trim();
  if (!act || act === '(opening)') return '';
  // An offer to repair someone else's blade is not a claim that Jax forged or holds that blade.
  const repairOffer = /\b(?:repair|mend|fix|sharpen)\b/i.test(act) && !CRAFT_CLAIM.test(act);
  const craft = CRAFT_CLAIM.test(act) || (!repairOffer && CRAFT_OFFER.test(act) && CRAFT_ITEM.test(act));
  if (!craft) return '';
  const held = inventoryNames(state);
  const missingItem = [...act.toLowerCase().matchAll(/\b(knife|blade|horseshoe|hammer|iron)\b/g)]
    .some((m) => !held.includes(m[1]!));
  const missingTool = CRAFT_CLAIM.test(act) && !roomHasForgeTool(state);
  if (!missingItem && !missingTool) return '';
  const who = (state.character?.name ?? 'Jax').trim() || 'Jax';
  return `DO NOT invent items or tools ${who} does not carry or that are not in this room — ${who} has no forged knife, hammer, or anvil here.`;
}

/** Prose that shows a forged item or forge tool the typed act claimed but the record does not hold. */
export function proseInventsUngroundedCraft(state: GameState, playerAction: string, prose: string): boolean {
  return proseClaimsUngroundedWork(state, playerAction, prose);
}

/** Praise or inspection of claimed work follows the craft record, not a phrase catalogue. */
export function prosePraisesUngroundedCraft(state: GameState, prose: string): boolean {
  if (state.craftAttempt?.succeeded && state.craftAttempt.source === 'craft') return false;
  if (state.completedEvent?.playerCrafted) return false;
  const action = state.completedEvent?.playerAction ?? '';
  return proseClaimsUngroundedWork(state, action, prose);
}

const CROWD_ACT = /\b(?:villagers|crowd|arguing|mediate)\b/i;

/** Typed mediate/crowd act when fewer than two people are here and no crowd is on the record. */
export function emptySceneCrowdConstraint(state: GameState, playerAction: string): string {
  const act = (playerAction ?? '').trim();
  if (!act || act === '(opening)' || !CROWD_ACT.test(act)) return '';
  if (peopleHere(state).length >= 2) return '';
  if (state.sceneFacts?.crowd === 'present') return '';
  return 'FACT: There is no crowd or arguing villagers here — narrate the empty place instead of inventing villagers.';
}

function isBareInsightLabel(line: string): boolean {
  const text = (line ?? '').replace(/\.$/, '').trim();
  return !text
    || /^manner:/i.test(text)
    || /^(?:addressed|informant|neutral|hostile|friendly)$/i.test(text);
}

function readObservationFact(state: GameState, action: string, target?: string): string {
  if (isLedgerReadAction(action)) return '';
  const named = (target ?? '').trim() || action.replace(/^read\s+/i, '').trim();
  const memory = (state.npcMemories ?? []).find((row) => row.npcName.toLowerCase() === named.toLowerCase()
    || named.toLowerCase().includes(row.npcName.toLowerCase()));
  const fact = (memory?.facts ?? [])
    .map((line) => stripGeneratorTags(line).trim())
    .find((line) => line && !isInternalMemoryNote(line) && !isBareInsightLabel(line));
  if (fact) return fact;
  return '';
}

function spentStatPoints(state: GameState): number {
  return (state.character?.statAllocations ?? []).reduce(
    (n, row) => n + Object.values(row.bonus ?? {}).reduce((m, v) => m + (v ?? 0), 0),
    0,
  );
}
// Packet math stays local so the edge graph does not import abilityPoints. The count matches LITRPG_STAT_POINTS_PER_LEVEL = 1.

function inventoryGained(prior: GameState | undefined, state: GameState): boolean {
  if (!prior) return false;
  const before = new Map((prior.inventory ?? []).map((it) => [it.id, it.quantity ?? 1]));
  return (state.inventory ?? []).some((it) => (it.quantity ?? 1) > (before.get(it.id) ?? 0));
}

/** Packet truth: craft, drink, and stat spend follow the engine delta, never the typed wish. */
export function mechanicalTruthConstraint(prior: GameState | undefined, state: GameState, action: string): string {
  const crafted = inventoryGained(prior, state);
  const consumed = !!consumedItemThisTurn(prior, state);
  const spent = !!prior && spentStatPoints(state) > spentStatPoints(prior);
  const bits = [
    crafted ? 'An item was added to the bag this turn.' : 'No item was made or added this turn.',
    consumed ? `A consumable was spent this turn: ${consumedItemThisTurn(prior, state)}.` : 'No consumable was spent this turn.',
    spent ? 'A stat point was spent this turn.' : 'No stat point was spent this turn.',
  ];
  const waiting = unspentPointsWaiting(state);
  if (waiting > 0) bits.push(`${waiting} unspent stat point${waiting === 1 ? '' : 's'} remain.`);
  void action;
  return `MECHANICAL TRUTH: ${bits.join(' ')} Do not narrate a forged item, a drink, or a spent point that this turn did not record.`;
}

function unquotedNarration(prose: string): string {
  return (prose ?? '').replace(/["“][^"”]*["”]/g, ' ');
}

const DRANK = /\b(?:drank|downed|gulped|swallowed|drained|quaffed|had\s+drunk)\b(?:(?!\b(?:from|of water|ale|wine|and|but)\b)[^.!?;]){0,48}?\b(?:vial|draught|potion|elixir|tonic|philtre)\b/i;
const VESSEL_DRUNK = /\b(?:vial|draught|potion|elixir|tonic|philtre)\b[^.!?;]{0,60}?\b(?:drank|downed|gulped|swallowed|drained|quaffed)\s+(?:it|the lot|all of it)\b/i;
const NOT_DRUNK = /\b(?:not|never|no|nothing|without|before|almost|nearly|instead of|tried to|failed to|could|would|should|might|if|unless)\b|n['’]t\b/i;

/** The page says a potion went down. Reaching for one, failing to, or thinking of it is only the attempt. */
function narratesDrinking(prose: string): boolean {
  return splitProseSentences(unquotedNarration(prose)).some((sentence) => {
    const claim = sentence.match(DRANK) ?? sentence.match(VESSEL_DRUNK);
    return !!claim && !NOT_DRUNK.test(sentence.slice(0, (claim.index ?? 0) + claim[0].length));
  });
}

export function proseBreaksMechanicalTruth(prior: GameState | undefined, state: GameState, prose: string): boolean {
  return !!mechanicalFault(prior, state, prose);
}

/** The settled fact a page contradicts, in words the writer can fix it from. */
export function mechanicalFault(prior: GameState | undefined, state: GameState, prose: string): string | null {
  const text = prose ?? '';
  const gained = prior ? inventoryGained(prior, state) : !!state.completedEvent?.itemsAdded;
  const missing = gained ? null : missingObjectIssue(state, state.completedEvent?.playerAction ?? '', text);
  if (missing) return missing;
  const buyFailed = state.completedEvent?.settledTurn?.kind === 'buy' && state.completedEvent.settledTurn.outcome !== 'success';
  if (buyFailed && /\b(?:set|laid|placed|handed|bought|paid)\b/i.test(unquotedNarration(text)) && /\b(?:iron|coal|crate|goods)\b/i.test(unquotedNarration(text))) {
    return 'The purchase did not happen. No coin was paid and no goods changed hands.';
  }
  if (buyFailed) {
    const price = (state.completedEvent?.settledTurn?.fact ?? '').match(/\b(\d+)\s+coin\b/i)?.[1];
    const quoted = [...text.matchAll(/["“]([^"”]+)["”]/g)].map((row) => row[1] ?? '').join(' ');
    if (price && /\b(?:coin|price|cost)\b/i.test(quoted) && !new RegExp(`\\b${price}\\b`).test(quoted) && /\b\d+\b/.test(quoted)) {
      return `The asking price is ${price} coin. The draft quotes another number.`;
    }
  }
  const drinks = (state.inventory ?? []).filter((item) => itemKinds(item).has('potion') && (item.quantity ?? 1) > 0);
  const spentOne = prior ? !!consumedItemThisTurn(prior, state) : !!state.completedEvent?.consumedItem;
  if (!spentOne && drinks.length && narratesDrinking(text)) return `Nothing was drunk this turn. ${drinks[0]!.name} is still full.`;
  const spent = prior ? spentStatPoints(state) > spentStatPoints(prior) : !!state.completedEvent?.statPointSpent;
  if (!spent && /\b(?:committed it to Constitution|pushed them into Constitution|spent a (?:stat )?point|point was waiting|HP total ticked up|points were allocated|settling of vitality|unseen points)\b/i.test(text)) {
    return 'No stat point was spent this turn.';
  }
  const level = state.character?.level ?? 1;
  if (level !== 1 && /\bLevel one\b/i.test(text)) return `The player is level ${level}.`;
  const hpNow = state.character?.hp ?? 0;
  const hpDropped = (prior && hpNow < (prior.character?.hp ?? hpNow))
    || (() => {
      const painted = [...(state.log ?? [])].reverse().find((e) => e?.role === 'gm' && e.systemWindow?.lines?.length);
      const line = painted?.systemWindow?.lines?.find((row) => /^HP:/i.test(row));
      const was = Number(line?.match(/HP:\s*(\d+)/i)?.[1]);
      return Number.isFinite(was) && hpNow < was;
    })();
  if (hpDropped && /\b(?:nothing had changed|nothing changed|told them nothing)\b/i.test(text)) {
    return 'The player lost health this turn. The draft says nothing changed.';
  }
  if (prior && (state.character?.hp ?? 0) <= (prior.character?.hp ?? 0) && /\bHP total ticked up\b/i.test(text)) {
    return 'Health did not go up this turn.';
  }
  const waiting = unspentPointsWaiting(state);
  if (waiting > 0 && /\b(?:no new points waited|no (?:stat )?points? (?:were |was )?waiting|nothing waited there|no unspent stat points?|no (?:unspent )?stat points? to assign|panel showed no unspent|free points dropped to zero|points dropped to zero|no free points(?: left)?)\b/i.test(text)) {
    return `The player still has ${waiting} unspent stat point${waiting === 1 ? '' : 's'}.`;
  }
  if (!spentOne && drinks.length && /\b(?:vial|draught|potion)\b(?:(?!\b(?:and|but|while)\b)[^.!?;,])*(?:[.!?;,]\s+(?:(?:and|but)\s+)?it)?\s(?:was|is|sat) empty\b/i.test(text)) {
    return `${drinks[0]!.name} is still full. Nothing was drunk this turn.`;
  }
  if (drinks.some(isHealingItem) && /\b(?:no healing draught|found no healing draught|no draught there)\b/i.test(text)) {
    return `The player carries ${drinks.find(isHealingItem)!.name}.`;
  }
  for (const item of state.inventory ?? []) {
    const name = (item.name ?? '').trim();
    const qty = item.quantity ?? 1;
    if (!name || qty < 2) continue;
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b(?:only(?:\\s+had)?\\s+one|a single|just one|only one)\\s+${esc}\\b`, 'i').test(text)) return `The player carries ${qty} of ${name}, not one.`;
    if (new RegExp(`\\b${esc}\\b[^.!?]{0,40}\\b(?:only(?:\\s+had)?\\s+one|a single|just one)\\b`, 'i').test(text)) return `The player carries ${qty} of ${name}, not one.`;
  }
  return null;
}

function unspentPointsWaiting(state: GameState): number {
  if (state.engineMode !== 'litrpg' || !state.character || state.character.srd) return 0;
  const earned = Math.max(0, (state.character.level ?? 1) - 1);
  return Math.max(0, earned - spentStatPoints(state));
}

export function travelEnds(state: GameState): { from: string; here: string; moved: boolean } {
  const here = (state.currentLocation ?? '').trim();
  const dest = (state.journey?.to ?? state.journey?.aimedToward ?? '').trim();
  const candidates = [
    state.previousLocationSheet?.name,
    state.circling?.prevPlace,
    state.journey?.origin,
    state.journey?.from,
  ].map((n) => (n ?? '').trim()).filter(Boolean);
  const from = candidates.find((n) => n.toLowerCase() !== here.toLowerCase() && (!dest || n.toLowerCase() !== dest.toLowerCase())) ?? '';
  const moved = state.circling?.movedTurn != null && state.circling.movedTurn === state.turn;
  return { from, here, moved };
}

export function travelDirectionConstraint(state: GameState): string {
  const { from, here, moved } = travelEnds(state);
  if (!here) return '';
  if (!moved) return `TRAVEL: still at ${here}. Do not narrate leaving, walking away, or walking out of ${here}${from ? `, and do not narrate leaving ${from}` : ''}.`;
  if (state.lifelineFact) return `TRAVEL: none on foot. The lifeline carried them to ${here}, and they woke there.`;
  if (!from) return `TRAVEL: arrived at ${here}. Do not narrate setting out from ${here} or aiming for ${here}.`;
  return `TRAVEL: from ${from} to ${here}. Narrate arrival at ${here}. Never write that they left ${here}, walked out of ${here}, walked away from ${here}, set out from ${here}, or aimed for ${here}.`;
}

export function proseReversesTravel(state: GameState, prose: string): boolean {
  const { from, here, moved } = travelEnds(state);
  if (!here) return false;
  const text = prose ?? '';
  const esc = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const departs = (place: string) => !!place && new RegExp(`\\b(?:left|walked out of|stepped out of|walked away from|set out from|out of)\\s+(?:the\\s+)?(?:busy\\s+|lit-up\\s+)?${esc(place)}\\b`, 'i').test(text);
  if (/\bset out from\s+(?:the\s+)?([^,.]{2,60}?),\s*aiming for\s+(?:the\s+)?\1\b/i.test(text)) return true;
  if (new RegExp(`\\b(?:set out from|aiming for)\\s+(?:the\\s+)?${esc(here)}\\b`, 'i').test(text) && (!from || moved)) return true;
  if (departs(here)) return true;
  if (here && new RegExp(`\\bleft\\b[^.!?]{0,48}\\b${esc(here)}\\b[^.!?]{0,24}\\bbehind\\b`, 'i').test(text)) return true;
  if (!moved && departs(from)) return true;
  if (!moved && from) {
    const tail = from.split(/\s+/).pop() ?? '';
    if (tail.length > 3 && new RegExp(`\\bleft\\b[^.!?]{0,48}\\b${esc(tail)}\\b`, 'i').test(text)) return true;
  }
  if (moved && from && new RegExp(`\\b(?:arrived at|walked into|entered)\\s+${esc(from)}\\b`, 'i').test(text)) return true;
  const dest = (state.journey?.to ?? state.journey?.aimedToward ?? (moved ? here : '')).trim();
  if (dest && dest.toLowerCase() !== (from || '').toLowerCase() && departs(dest)) return true;
  if (dest) {
    const tail = dest.split(/\s+/).pop() ?? '';
    if (
      tail.length > 3
      && new RegExp(`\\bset out from\\b[^.!?]{0,48}\\b${esc(tail)}\\b`, 'i').test(text)
      && new RegExp(`\\btoward(?:\\s+the)?\\s+${esc(tail)}\\b`, 'i').test(text)
    ) {
      return true;
    }
  }
  return false;
}

export function proseErasesHostiles(state: GameState, prose: string): boolean {
  if (!state.activeEncounter?.name) return false;
  return /\b(?:road|lane|street)\s+(?:was|ran)\s+(?:quiet|empty)|\bran empty and quiet\b/i.test(prose ?? '');
}

const ITEM_OR_PLACE_WORD = /^(?:Worn|Iron|Shortsword|Longsword|Sword|Blade|Tunic|Leather|Draught|Axe|Bow|Shield|Staff|Chapel|Table|Gate|Plaza|Road|Hall|Inn|Farm|Camp|Streets?|Antechamber|Board|Church|Keep|Market|Yard|Bridge|Tower|Mill|Shop|Lane|Path|Side|High|Patched|Minor|Healing|Coin|Exchange)$/i;

function knownPlaceOrItemNames(state: GameState): string[] {
  return [
    state.currentLocation,
    state.previousLocationSheet?.name,
    state.circling?.prevPlace,
    state.activeEncounter?.name,
    ...(state.places ?? []).map((p) => p.name),
    ...(state.inventory ?? []).map((i) => i.name),
  ].filter((n): n is string => !!n && n.trim().length > 1);
}

export function inventedPersonName(state: GameState, prose: string): string {
  const allow = [
    state.character?.name,
    state.currentLocation,
    state.activeEncounter?.name,
    state.sceneFacts?.lastKill?.name,
    ...(state.places ?? []).map((p) => p.name),
    ...(state.inventory ?? []).map((i) => i.name),
    ...(state.npcMemories ?? []).filter((m) => !m.shouldExit).map((m) => m.npcName),
    ...(state.companions ?? []).map((c) => c.name),
    ...compileNounAllowlist(state),
    ...(state.defeatedFoes ?? []),
  ].filter((n): n is string => !!n)
    .map((n) => n.toLowerCase());
  const known = knownPlaceOrItemNames(state).map((n) => n.toLowerCase());
  const text = prose ?? '';
  const re = /\b[A-Z][a-z]+\s+[A-Z][a-z]+\b/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    const name = match[0];
    // "The Void" is the front of "The Void-Touched Scavenger", not a new person.
    if (/^(?:The|A|An)\s/.test(name)) continue;
    const at = match.index;
    if (text.charAt(at + name.length) === '-' || (at > 0 && text.charAt(at - 1) === '-')) continue;
    const words = name.split(/\s+/);
    const pc = (state.character?.name ?? '').trim().toLowerCase();
    // A sentence opener plus the PC name ("Between Jax") is not a new person.
    if (/^(?:Between|Toward|Towards|After|Before|Under|Over|Across|Beside|Against|Through|Without|Within|During|While|Since|Until|Upon|Into|Onto|From|With|When|Where|Then|Once|Still|Just|Only|Even|Also|Later)$/i.test(words[0] ?? '')) continue;
    if (pc && words.some((word) => word.toLowerCase() === pc || pc.startsWith(`${word.toLowerCase()} `))) continue;
    const low = name.toLowerCase();
    // A known full name may license its own tail ("Orel Vane" inside "High Chanter Orel Vane").
    // A bare token such as "Frost" cannot license a new full name.
    if (allow.some((a) => a === low || a.endsWith(` ${low}`) || a.startsWith(`${low} `) || a.includes(` ${low} `))) continue;
    if (name.split(/\s+/).some((word) => ITEM_OR_PLACE_WORD.test(word))) continue;
    if (/^(?:Floor|Spire|Greyhollow|Ranking|Climber|Ash|High|Shadow)\b/.test(name)) continue;
    const tail = text.slice(at).toLowerCase();
    if (known.some((full) => full === low || full.startsWith(`${low} `) || full.endsWith(` ${low}`) || full.includes(` ${low} `) || (full.startsWith(`${low} `) && tail.startsWith(full)))) continue;
    return name;
  }
  return '';
}

export { isInternalMemoryNote, stripGeneratorTags };

/** Replace an ungrounded full name with a role already implied by the name, never a new person. */
export function groundedRoleForName(name: string): string {
  if (/\belder\b/i.test(name)) return 'the elder';
  if (/\b(?:frost|bandit|raider|thug|rider)\b/i.test(name)) return 'the bandit';
  return 'the stranger';
}

function knownCastSurnames(state: GameState): Set<string> {
  const names = [
    ...(state.npcMemories ?? []).filter((m) => !m.shouldExit).map((m) => m.npcName),
    ...(state.companions ?? []).map((c) => c.name),
    ...(state.sceneFacts?.present ?? []),
  ];
  const surnames = new Set<string>();
  for (const name of names) {
    const parts = (name ?? '').trim().split(/\s+/);
    const last = parts.length > 1 ? parts[parts.length - 1] ?? '' : '';
    if (/^[A-Z][a-z]+$/.test(last)) surnames.add(last.toLowerCase());
  }
  for (const surname of ['fenwick', 'hart', 'oakley', 'marl', 'hollin', 'elder', 'moss', 'linden']) surnames.add(surname);
  return surnames;
}

function knownNameForSurname(state: GameState, surname: string): string {
  const want = surname.toLowerCase();
  const hits = [
    ...(state.npcMemories ?? []).filter((m) => !m.shouldExit).map((m) => m.npcName),
    ...(state.sceneFacts?.present ?? []),
  ].filter((name) => (name ?? '').trim().split(/\s+/).pop()?.toLowerCase() === want);
  const unique = [...new Set(hits.map((name) => name.trim()).filter(Boolean))];
  return unique.length === 1 ? unique[0]! : '';
}

/** Drop a combat-log hit count, a dangling surname after "the stranger", and broken speech joins. */
export function polishStoryJoins(state: GameState, prose: string): string {
  let next = prose ?? '';
  next = next.replace(/\b(?:The stranger|(?:The\s+)?[A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)?)\s+hit them(?: \d+ times)?\.\s*/g, '');
  next = next.replace(/\bThe stranger,\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\b/g, '$1');
  next = next.replace(/\bThe stranger's\s+[a-z]+,\s+/g, '');
  next = next.replace(/\b([Tt]he stranger)\s+([A-Z][a-z]+)\b/g, (all, role: string, surname: string) => {
    if (!knownCastSurnames(state).has(surname.toLowerCase())) return all;
    const known = knownNameForSurname(state, surname);
    if (!known) return role;
    return role.startsWith('T') ? known : known.charAt(0).toLowerCase() + known.slice(1);
  });
  // A name filled in before a surname the draft had also written: "Hobb Rowan Rowan".
  next = next.replace(/\b([A-Z][a-z]+)\s+\1\b/g, (all, name: string) => (knownCastSurnames(state).has(name.toLowerCase()) ? name : all));
  next = next.replace(/\bSomeone in need said,/g, 'A person nearby said,');
  next = next.replace(/\.,\s+/g, '. ');
  // T35 leaked `.'. ` — an extra stop after a closed quote. Never swap the quote and the stop.
  next = next.replace(/([.!?])(['"”’])\.\s+/g, '$1$2 ');
  next = next.replace(/\.",\s+/g, '." ');
  next = next.replace(/\b(said|asked|answered|replied)\s*,\s*\./gi, '$1.');
  next = next.replace(/\b(said|asked|answered|replied)\s*\.\s*,/gi, '$1.');
  next = next.replace(/\b(said|asked)\s*,\s*,/gi, '$1,');
  for (const item of state.inventory ?? []) {
    const name = (item.name ?? '').trim();
    if (name.length < 3) continue;
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    next = next.replace(new RegExp(`\\b${esc}\\s*[x×ü]\\s*\\d+\\b`, 'gi'), name);
    next = next.replace(new RegExp(`\\b${esc}[x×ü]\\d+\\b`, 'gi'), name);
  }
  // "the quiet, dark the back streets" — keep the article on a real noun ("the wagons, but the Void").
  next = next.replace(
    /\bthe\s+((?:(?!(?:but|and|or|the|a|an)\b)[a-z]+,\s*)+(?:(?!(?:but|and|or|the|a|an)\b)[a-z]+))\s+the\s+(?=[a-z])/gi,
    (full, span: string) => {
      const last = (span.trim().split(/\s+/).pop() ?? '').toLowerCase();
      if (/ing$/.test(last) || /(?:ed|es)$/.test(last)) return full;
      return `the ${span} `;
    },
  );
  next = next.replace(/\bthe\s+the\b/gi, 'the');
  next = next.replace(/\bof the to\b/gi, 'of the');
  next = next.replace(/\bNo any\b/g, 'No');
  next = next.replace(/\bput them down lie\b/gi, 'put down the');
  next = next.replace(/\bempty-grouped\b/gi, 'empty');
  next = next.replace(/\bThe travel step resolved as done\.\s*/gi, '');
  next = next.replace(/\b(?:a|an)\s+suit\s+of\s+(?:the\s+)?((?:leather|chain|scale|plate|hide|studded leather|ring)\s+(?:armor|armour|mail))\b/gi, '$1');
  next = next.replace(/\bThe moment stayed with what was settled\.\s*/gi, '');
  next = next.replace(/\bThe turn stayed with the settled facts\.\s*/gi, '');
  next = next.replace(/\b[A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)? spoke with Jax\.\s*/gi, '');
  next = next.replace(/[^.!?]*\balready pushed [A-Z][\w'’-]+ to\.\s*/gi, '');
  next = next.replace(/\b([A-Za-z][\w'’-]*(?:\s+[A-Za-z][\w'’-]*){1,6})\s+\1\b/g, '$1');
  next = next.replace(/(^|[.!?]\s+)addressed\.\s*/gi, '$1');
  next = next.replace(/\s+\baddressed\b\.?/gi, '');
  next = next.replace(/\baddressed\.\s*/gi, '');
  next = next.replace(/\bInsight read:\s*/gi, '');
  next = next.replace(/\s+\./g, '.');
  next = next.replace(/On the road between places/gi, 'the road');
  next = next.replace(/\bOn road between places\b/gi, 'the road');
  next = next.replace(/\btoward the On road between places\b/gi, 'toward the next place');
  next = next.replace(/\balone the road\b/gi, 'alone on the road');
  next = next.replace(/\bthe\s+the\s+road\b/gi, 'the road');
  next = next.replace(/\bset out toward the road\b/gi, 'set out');
  next = next.replace(/\btraveled toward (?:the )?road\b/gi, 'traveled on');
  next = next.replace(/\broad to the road\b/gi, 'road ahead');
  const roadDest = ((state.journey?.to ?? '').trim() && !/^(?:the\s+)?road$/i.test((state.journey?.to ?? '').trim()) && (state.journey?.to ?? '').trim().toLowerCase() !== 'on the road between places')
    ? (state.journey?.to ?? '').trim()
    : ((state.currentLocation ?? '').trim() && !/road between places/i.test(state.currentLocation ?? '') && !/^(?:the\s+)?road$/i.test(state.currentLocation ?? '')
      ? (state.currentLocation ?? '').trim()
      : '');
  if (roadDest) {
    next = next.replace(/\bThe road toward the road\b/gi, `The road toward ${roadDest}`);
    next = next.replace(/\bwalked away from the road toward the road\b/gi, `walked away from the road toward ${roadDest}`);
    next = next.replace(/\bheaded for the road\b/gi, `headed for ${roadDest}`);
    next = next.replace(/\btoward the road\b/gi, `toward ${roadDest}`);
  }
  next = next.replace(/\bbetween\s+([^.]{2,48}?)\s+and\s+\1\b/gi, 'on the road');
  const foe = (state.sceneFacts?.lastKill?.name ?? '').trim();
  const actor = (state.character?.name ?? 'Jax').trim() || 'Jax';
  if (foe) {
    const actorEsc = actor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const foeEsc = foe.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    next = next.replace(new RegExp(`\\b${actorEsc}'s body lay\\s+(?!in\\b)`, 'gi'), `${foe}'s body lay `);
    next = next.replace(new RegExp(`\\b(?:On\\s+)?${actorEsc}'s body were\\b`, 'gi'), `On ${foe}'s body were`);
    next = next.replace(new RegExp(`\\bOn ${foeEsc}'s body were\\b`, 'gi'), `On ${foe}'s body were`);
  }
  next = next.replace(/\b((?:On the )?body lay) in ((?:leather|hide|scale|chain|plate|padded|studded|ring)\b)/gi, '$1 $2');
  next = next.replace(/\bTalked\s*\/\s*asked\s*\(T\d+\)\.?/gi, '');
  const seenSentences = new Set<string>();
  next = splitProseSentences(next).filter((sentence) => {
    const key = sentence.replace(/\s+/g, ' ').trim().toLowerCase();
    if (!key || seenSentences.has(key)) return false;
    seenSentences.add(key);
    return true;
  }).join(' ');
  next = next.replace(/([.!?])\1+/g, '$1');
  if (((next.match(/["“”]/g) ?? []).length % 2) === 1) {
    next = next.replace(/["“]([^"”]+)$/g, '"$1"');
  }
  next = next.replace(
    /\b([A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)?)\s+said,\s+\1\s+said,/g,
    '$1 said,',
  );
  next = next.replace(/\b([a-z]{2,})([A-Z][a-z]+)\b/g, '$1 $2');
  return next.replace(/\s+,/g, ',').replace(/\s{2,}/g, ' ').trim();
}

/** Drop sentences that name a person who is not on the allowed cast. Do not rewrite the name into a role. */
export function scrubInventedPersonNames(state: GameState, prose: string): string {
  const sentences = (prose ?? '').split(/(?<=[.!?])\s+/).filter(Boolean);
  const kept = sentences.map((sentence) => {
    let next = sentence;
    for (let i = 0; i < 4; i++) {
      const invented = inventedPersonName(state, next);
      if (!invented) break;
      const esc = invented.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      next = next.replace(new RegExp(`\\b${esc}\\b,?\\s*`, 'g'), '').replace(/\s+/g, ' ').trim();
    }
    return next;
  }).filter((sentence) => {
    if (!sentence || inventedPersonName(state, sentence)) return false;
    if (/\b(?:Hired said|Someone in need said)\b/i.test(sentence)) return false;
    const encounter = state.journey?.encounter;
    const leader = (encounter?.name ?? '').trim();
    const first = leader.split(/\s+/)[0] ?? '';
    if (encounter?.kind === 'thugs' && /^[A-Z][a-z]+$/.test(first) && new RegExp(`\\b${first}\\b`).test(sentence) && !sentence.includes(leader)) {
      return false;
    }
    return true;
  });
  return polishStoryJoins(state, kept.join(' '));
}

/** Prose that invents a crowd, shouting, or two arguing voices on an empty scene. */
export function proseInventsEmptyCrowd(state: GameState, playerAction: string, prose: string): boolean {
  if (!emptySceneCrowdConstraint(state, playerAction)) return false;
  return /\bthe crowd\b|\bshouting\b|\bshouted\b|\btwo voices\b/i.test(prose ?? '');
}
const WRITER_ATTACK = /^(?:press the attack|attack|strike|swing|stab|slash|hit|charge|fight)\b/i;
export function mentionAllowlistHas(allowlist: string[], token: string): boolean {
  const t = token.trim().toLowerCase();
  if (!t) return false;
  return allowlist.some((n) => {
    const a = n.toLowerCase();
    if (a === t || a.includes(t) || t.includes(a)) return true;
    const last = a.split(/\s+/).pop() ?? '';
    return last.length >= 4 && (last === t || t.endsWith(` ${last}`));
  });
}
function isInstructionVoice(text: string): boolean {
  return (
    /\bMy instruction says\b/i.test(text)
    || /\bThe instruction says\b/i.test(text)
    || /<system\b/i.test(text)
    || /\bledger[- ]honor\b/i.test(text)
    || /\bHonor the committed ledger\b/i.test(text)
    || /\bYOU MAY ONLY MENTION\b/.test(text)
    || /\bCOMPLETED EVENT:\b/.test(text)
    || /\bSTRICT:\s*Use only the nouns\b/i.test(text)
    || /\bNo token\b/i.test(text)
  );
}
function hasChoiceListLeak(text: string): boolean {
  if (!text?.trim()) return false;
  return (
    /(?:^|[.!?]\s+)\d+[.)]\s+[A-Z]/.test(text)
    || /\d+[.)]\s+(?:Meet|Descend|Observe|Scan|Inquire|Plunge|Turn to)\b/.test(text)
  );
}
function prematureLoot(prose: string, packet: CompletedEventPacket): boolean {
  if ((packet.loot ?? []).length > 0 || packet.outcome === 'looted') return false;
  if (packet.justKilled || packet.outcome === 'killed') return false;
  if (!packet.combatLive && packet.outcome !== 'hit' && packet.outcome !== 'bloodied' && packet.outcome !== 'spawned') {
    return false;
  }
  return /\b(?:search(?:ed)? the (?:body|corpse)|found (?:an? )?(?:iron )?dagger|handful of copper|pouch of coins)\b/i.test(
    prose
  );
}
function aliveVsDeadContradiction(prose: string, packet: CompletedEventPacket): boolean {
  // The kill turn: the engine settled the fight before the writer, and the writer is telling those blows.
  if (packet.justKilled || packet.outcome === 'killed') return false;
  if (packet.lastKill && !packet.combatLive && isDeadFoeReopenedAsLiving(prose, packet.lastKill, false)) return true;
  if (packet.combatLive && (packet.outcome === 'hit' || packet.outcome === 'bloodied' || packet.outcome === 'missed')) {
    return /\b(?:crumpled to the stones|kicked the corpse|the (?:skirmisher|foe|hunter) was done|search(?:ed)? the body)\b/i.test(
      prose
    );
  }
  return false;
}
/** "lay still in the alley": after a body-position verb, "still" is motionless, not "yet in". */
const POSTURE_STILL = '(?<!\\b(?:lay|lie|lies|lying|stood|stands|standing|sat|sits|sitting|kept|keeps|held|holds|froze|hung|went)\\s)';
const HERE_CLAIM = new RegExp(
  `\\b(?:you (?:are|stand|wait|remain) (?:in|at|inside)|here in|back (?:in|at)|${POSTURE_STILL}still (?:in|at))\\s+(?:the\\s+)?([^.,!?;:]{2,48})`,
  'i'
);
/** The place phrase ends where the clause goes on ("here in the Close and questions waited"). */
const CLAUSE_GOES_ON = /\s+(?:and|but|or|as|while|where|when|with|before|after|until|so|then|because|though)\b.*$/i;
/** A quoted line is what a person said ("We'll take it back at Contract Hall"), not where the camera is. */
const QUOTED_SPEECH = /["“][^"“”]*["”]/g;
/** The place a sentence says the camera is in ("still in the close" → "close"), or '' when it claims none. */
export function claimedHerePlace(prose: string): string {
  const narration = (prose ?? '').replace(QUOTED_SPEECH, ' ');
  return narration.match(HERE_CLAIM)?.[1]?.replace(/\s+/g, ' ').replace(CLAUSE_GOES_ON, '').trim() ?? '';
}
/** The claim is HERE by HERE's own words: "the Close" or "close" for Cathedral Close. */
export function claimNamesHere(claim: string, here: string): boolean {
  const words = (s: string) =>
    (s ?? '').toLowerCase().replace(/[^a-z0-9\s'-]/g, ' ').split(/\s+/).filter((w) => w && !/^(?:the|a|an|of)$/.test(w));
  const c = words(claim);
  const h = new Set(words(here));
  return c.length > 0 && h.size > 0 && c.every((w) => h.has(w));
}
function wrongHereOnPacket(prose: string, packet: CompletedEventPacket): boolean {
  const here = (packet.location ?? '').replace(/\.$/, '').trim();
  if (!here || here.length < 3) return false;
  if (packet.outcome === 'arrived' || packet.outcome === 'set out' || packet.verb === 'traveled') return false;
  const claimed = claimedHerePlace(prose);
  if (!claimed || claimed.length < 4) return false;
  const claimCore = claimed.replace(/^(the|a|an)\s+/i, '').trim();
  if (!claimCore || !/[A-Z]/.test(claimCore)) return false;
  if (claimNamesHere(claimCore, here)) return false;
  // "looked back at Jax's face" points at a person, not a place.
  const people = [packet.pc?.name, ...(packet.refEnum ?? []).filter((r) => tokenUseMatchesClass('speaker', r.klass)).map((r) => r.display)]
    .map((n) => (n ?? '').replace(/^(the|a|an)\s+/i, '').trim().toLowerCase())
    .filter((n) => n.length > 1);
  if (people.some((p) => claimCore.toLowerCase().startsWith(p))) return false;
  const h = here.toLowerCase();
  const c = claimCore.toLowerCase();
  if (h === c || h.includes(c) || c.includes(h)) return false;
  return true;
}
export function proseViolatesEventPacket(
  prose: string,
  packet: CompletedEventPacket
): boolean {
  const body = (prose ?? '').trim();
  if (!body) return false;
  // 08b — do not reject ordinary off-list Title-Case. DeepSeek must commit when facts hold.
  if (aliveVsDeadContradiction(body, packet)) return true;
  if (isInstructionVoice(body)) return true;
  if (hasChoiceListLeak(body)) return true;
  if (prematureLoot(body, packet)) return true;
  if (wrongHereOnPacket(body, packet)) return true;
  return false;
}
/** Brief 06: canned packet stitch banks deleted — live AI prose or honest empty only. */
export const PACKET_STITCH_FINGERPRINTS: readonly string[] = [];
const OLD_LANDING_STUB =
  /You acted at landing|That beat closed\.\|The next move was yours\.\|The blow landed/i;
/** 13a/13b — retired 1–2 line droughts. Never commit these as the story body. */
export const RETIRED_DROUGHT_STUB =
  /Whatever you tried had already happened|Dust hung at/i;
export function isDroughtStubProse(text: string): boolean {
  return RETIRED_DROUGHT_STUB.test((text ?? '').trim());
}
const LEDGER_WAIT_FP = /The name \S+ already stood|The room waited on what you did next/i;
const COMBAT_CLOSE_FP = /You close with |loot is legal|The exchange goes badly\. You go down/i;
export function isUnaskedCombatClose(prose: string, playerInput: string): boolean {
  if (!COMBAT_CLOSE_FP.test(prose ?? '')) return false;
  return !/\b(attack|fight|auto[- ]?fight|strike|draw|press the attack)\b/i.test(playerInput ?? '');
}
/** Last committed GM log row (story bubble already on the page). */
export function lastCommittedGmEntry(state: GameState): LogEntry | undefined {
  return [...(state.log ?? [])].reverse().find((e) => e.role === 'gm' && String(e.content ?? '').trim());
}
function lastCommittedGmBody(state: GameState): string {
  return String(lastCommittedGmEntry(state)?.content ?? '').replace(/\s+/g, ' ').trim();
}
function sameBeat(a: string, b: string): boolean {
  const left = (a ?? '').replace(/\s+/g, ' ').trim();
  const right = (b ?? '').replace(/\s+/g, ' ').trim();
  return !!left && !!right && left === right;
}
/**
 * Brief 49 — exact reprint of the already-shown story (keyed by turn log id).
 * Exact body match only: no overlap / first-four-words / phrase list (HISTORY H10).
 */
export function isAlreadyShownStoryReprint(
  prose: string,
  state: GameState,
  packet: Pick<CompletedEventPacket, 'alreadyShownStoryTurnId'>
): boolean {
  const id = (packet.alreadyShownStoryTurnId ?? '').trim();
  if (!id) return false;
  const row = (state.log ?? []).find((e) => e.role === 'gm' && e.id === id);
  const prev = String(row?.content ?? '').replace(/\s+/g, ' ').trim();
  const body = (prose ?? '').replace(/\s+/g, ' ').trim();
  return sameBeat(body, prev);
}
/** True when the candidate is the last GM, or a cut-down reprint of it. */
export function isLastGmReprint(prose: string, lastGm: string): boolean {
  const body = (prose ?? '').replace(/\s+/g, ' ').trim();
  const prev = (lastGm ?? '').replace(/\s+/g, ' ').trim();
  if (!body || !prev) return false;
  if (sameBeat(body, prev)) return true;
  if (prev.includes(body) && body.length >= 24) return true;
  const head = body.slice(0, Math.min(48, body.length));
  if (head.length >= 24 && prev.includes(head)) return true;
  return false;
}
/**
 * Page when the clause check withheld a verdict: never canned miss prose (brief 06).
 */
export function pageWhenClauseWithheld(
  _state: GameState,
  _packet: CompletedEventPacket | undefined,
  _playerInput: string
): string {
  return '';
}

/**
 * Writer timeout / empty / reprint: keep usable writer text; otherwise empty (Try again upstream).
 * No fight / spoken / last-resort painters — empty miss is honest Try again (brief 06).
 */
export function bookBodyAfterWriterMiss(
  state: GameState,
  _packet: CompletedEventPacket | undefined,
  playerInput: string,
  writerText = ''
): { prose: string; status?: string } {
  const lastGm = lastCommittedGmBody(state);
  const raw = sanitizeLockedNameBeat(state, (writerText ?? '').replace(/\s+/g, ' ').trim());
  if (
    raw.length >= 24
    && /[a-z]/i.test(raw)
    && !isDroughtStubProse(raw)
    && !isNameTelegramProse(raw)
    && !LEDGER_WAIT_FP.test(raw)
    && !proseAsksForPcName(raw)
    && !isLastGmReprint(raw, lastGm)
    && !isUnaskedCombatClose(raw, playerInput)
  ) {
    return { prose: raw };
  }
  return { prose: '', status: 'Writer miss — honest Try again' };
}
export function isPacketStitchProse(text: string): boolean {
  const body = (text ?? '').trim();
  if (!body) return false;
  if (OLD_LANDING_STUB.test(body) || RETIRED_DROUGHT_STUB.test(body)) return true;
  return PACKET_STITCH_FINGERPRINTS.some((fp) => body.includes(fp));
}
/**
 * Former packet-stitch writer: banks removed (brief 06). Callers get empty — never canned prose.
 */
export function assemblePacketStitch(
  _packet: CompletedEventPacket,
  _recentGm: string[] = []
): string {
  return '';
}
/**
 * After mechanics commit: attach packet, then the writer string.
 * Fate / useGame call this before callGm — packet always exists first.
 */
export function prepareRetrospectiveWriterInput(
  state: GameState,
  playerInput: string,
  extras?: PacketBuildExtras
): { state: GameState; packet: CompletedEventPacket; writerFacing: string } {
  const packet = buildCompletedEventPacket(state, playerInput, extras);
  const streaks = nextLoiterStreaks(state, playerInput);
  const facts = state.sceneFacts ?? emptySceneFacts(state.turn);
  const next = {
    ...state,
    completedEvent: packet,
    sceneFacts: {
      ...facts,
      inspectStreak: streaks.inspectStreak,
      waitStreak: streaks.waitStreak,
      loiterHere: streaks.loiterHere,
    },
  };
  return {
    state: next,
    packet,
    writerFacing: formatWriterFacingEvent(packet),
  };
}

/** Newly found kit ids this turn: Search commit ids, plus packet Loot names that map to REF ENUM kit rows. */
export function requiredFoundLootIds(packet: CompletedEventPacket): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  const add = (id: string) => {
    const key = (id ?? '').trim().toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    ids.push(id.trim());
  };
  const found = packet.factSheet?.searchFound;
  if (found && !found.nothing) {
    for (const id of found.ids ?? []) add(id);
  }
  for (const name of packet.loot ?? []) {
    const want = name.trim().toLowerCase();
    if (!want) continue;
    const row = (packet.refEnum ?? []).find(
      (r) =>
        (r.klass === 'kit' || r.klass === 'carried')
        && (r.display.trim().toLowerCase() === want || r.id.trim().toLowerCase() === want),
    );
    if (row) add(row.id);
  }
  return ids;
}

/** Required found-loot ids the writer did not bind. Empty refs leave every required id unbound. */
export function unboundFoundLootIds(
  packet: CompletedEventPacket,
  refs: TokenUseRef[] | undefined,
): string[] {
  const bound = new Set((refs ?? []).map((r) => (r.id ?? '').trim().toLowerCase()).filter(Boolean));
  return requiredFoundLootIds(packet).filter((id) => !bound.has(id.toLowerCase()));
}
