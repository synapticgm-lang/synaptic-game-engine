/**
 * ChoiceCompiler — legal beat edges + semantic fingerprint cooldown (Wave 2 MVP).
 */
import type { GameState } from './types';
import { canonicalizeIntent, isTalkUltimatumExhausted } from './semanticLoopDetector';
import { filterCooldownChoices, isOnCooldown, type OptionCooldown } from './optionDiversityContract';
import {
  isTopicExhausted,
  talkChipAddressee,
  namedTalkTopicSpent,
  talkChipTopic,
  shouldForceNpcStageAdvance,
  presentNpcForPads,
} from './npcTopicFsm';
import {
  affordancesCoverGenerics,
  computeOptionSceneKey,
  FREE_INPUT_DO,
  FREE_INPUT_SAY,
  isFreeInputChip,
  optionSceneKeyString,
} from './sceneAffordances';
import { isSearchTargetEmpty, normalizeSearchTarget } from './searchContinuity';
import { isPyoaChipsOnly } from './pyoaChoiceLock';
import {
  dispositionBlocksPad,
  hasMetBefore,
  isRepeatPurchasePad,
  npcShouldExit,
} from './npcMemory';
import { applyDirectorChipPolicy } from './director';
import { hubTravelTargets, hubsForBibleId, matchHub } from './outdoorHubs';
import { systemStatusChip } from './systemHousing';
import { enumerateLegalEdges, edgesToChoiceLabels } from './choiceEdge';
import { compileGraphChoiceLabels, enumerateLegalEdges as enumerateGraphEdges } from './graphChoices';
import { 
  isEncounterEngaged, 
  fleeAvailable, 
  parleyAvailable, 
  canTravelInFsmState,
  canInspectInFsmState,
  canShopInFsmState,
  getAllowedCombatActions,
} from './encounterTerminalFsm';
import { countPlayerIntentStreak, countLoiterFamilyStreak, loiterFamilyKey } from './beatFingerprint';
import { isPyoaBranchLocked, eligiblePyoaPadsAfterLock } from './pyoaBranchLedger';
import {
  ensurePyoaSpine,
  isAuthoredPyoaBook,
  spineBibleSupported,
  spineChoiceLabels,
  spineForceEdgeAfterDelay,
  isSpineDelayPad,
} from './pyoaSpine';
import { authoredPyoaChoiceLabels } from './pyoaAuthoredRuntime';
import { isAuthoredPyoaBookId } from './pyoaBookCatalog';
import {
  isCombatFamilyPad,
  isHallTalkPlayerLine,
  isLitrpgSystemPanelMode,
  isNameOriginKitCoverChoice,
  isOpeningHallTalkTurn,
  isPlayDemand,
  shouldStarveCombatPadsOnCover,
  shouldStarveHallTopicPad,
} from './openingEstablishment';
import { isLookAroundAction } from './sandboxXp';
import { isAtmospherePlaceName } from './questPlay';
import { filterPadsAgainstOpenVignette } from './vignetteLock';
import {
  isCrowdFillerToken,
  isCrowdOnlyTalkPad,
  realPresentPeople,
  speakablePresentPeople,
} from './chromeAuthority';
import { peopleHere } from './scenePresence';
import { isInteriorMap } from './placeAuthority';
import { graphExitPads, isCameraRelativePad } from './mapEngine';
import { dungeonCardChoices, isDungeonCard } from './dungeonCard';
import { seededLootChips } from './looseItems';
import { inferIntent, isCombatIntent, isTravelIntent, isInspectIntent, PlayerIntent } from './intentEnums';
import {
  closedUniverseFallbacks,
  excludedPadFamilies,
  isExcludedPadLabel,
  isLeaveFamilyPad,
  isTravelPad,
  shouldStarveTravelPads,
} from './padUniverse';
import { finalSceneOptions } from './finalOptions';
import { isClosedScenePersonPad } from './closedScenePerson';
import { craftProgressionPolicy, isCraftStarvedPad } from './craftBookCompiler';
import { isObjectPersonPad, ledgerSlotPeople } from './slotGlue';
import { isLastKillTalkPad, matchesLastKillName } from './combatAuthority';
import { tagTriggerPads } from './tagTrigger';
import { pinStoryChipInTop, rankChoices } from './choiceRanking';
import { openingRiteIsOpen, pinOpeningRiteChip } from './openingRite';
import { withRememberedThreatChip } from './placeThreats';
import { isJourneyUnderway, withJourneyPads, withMarchWarnPads } from './travelJourney';
import { ENGINE_COMBAT_CHIP } from './chipLegality';
/** A fight move only the engine's live encounter can answer (same test as `chipProblem`). */
function isFightMoveChip(label: string): boolean {
  const t = label.trim();
  return ENGINE_COMBAT_CHIP.test(t) || /^(?:attack from hiding|engage the threat|change position)\b/i.test(t);
}
const WORLD_MOVING_PAD = /\b(travel|leave|exits?|ask|press for leverage|quest|attack|flee|parley|doorway|face the)\b/i;
export type PlayerIntentFamily = 'demand' | 'inspect' | 'flee' | 'name' | 'talk' | 'travel' | 'other';
export type LastPlayerIntent = {
  family: PlayerIntentFamily;
  text: string;
  turn: number;
};
export function classifyPlayerIntent(input: string | undefined): PlayerIntentFamily {
  const t = (input ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return 'other';
  if (isPlayDemand(t)) return 'demand';
  if (/\b(run away|flee|escape|retreat)\b/i.test(t)) return 'flee';
  if (isLookAroundAction(t) || /\b(inspect|examine|look around|scan)\b/i.test(t)) return 'inspect';
  if (/\b(travel|enter|go through|walk through|head to)\b/i.test(t)) return 'travel';
  if (isNameOriginKitCoverChoice(t) || /^(?:[A-Z][a-z'-]{1,20})$/.test(t)) return 'name';
  if (/\b(ask|talk|speak|say|tell)\b/i.test(t)) return 'talk';
  return 'other';
}
function lastPlayerLine(state: GameState): string {
  if (state.sceneFacts?.lastPlayerIntent?.text) return state.sceneFacts.lastPlayerIntent.text;
  for (let i = (state.log ?? []).length - 1; i >= 0; i--) {
    const e = state.log[i];
    if (e.role === 'player' && e.content?.trim()) return e.content.trim();
  }
  return '';
}
function leftoverCoverOrOpeningChip(choice: string): boolean {
  return (
    isNameOriginKitCoverChoice(choice)
    || /\b(give them (?:your |a )?name|tell them who you are|waiting for a name|ask what is going on|approach the doorway)\b/i.test(
      choice
    )
  );
}
function isLookOrExamineRoomPad(choice: string): boolean {
  return /\b(look around|examine the room|inspect the room|scout the (?:area|room|cell)|get (?:your )?bearings|whats going on|where am i)\b/i.test(
    choice
  );
}
function isGenericInspectPad(choice: string): boolean {
  return (
    isLookOrExamineRoomPad(choice)
    || /\b(sift|search the (?:same|debris|rubble|room again)|look for anything else)\b/i.test(choice)
  );
}
function isFirstSpeechLecturePad(choice: string): boolean {
  return /\b(ask who (?:they|he|she) (?:are|is)|ask (?:them|him|her) (?:their|his|her) name|introduce yourself|ask what(?:'s| is) going on|ask (?:them )?to explain (?:everything|the situation)|hear (?:their|his|her) story)\b/i.test(
    choice
  );
}
/** Identity intro only — not hall-talk "what's going on". */
function isIdentityIntroPad(choice: string): boolean {
  return /\b(ask who (?:they|he|she) (?:are|is)|ask (?:them|him|her) (?:their|his|her) name|introduce yourself)\b/i.test(
    choice
  );
}
function intentSupplements(family: PlayerIntentFamily, engaged: boolean, state: GameState): string[] {
  // OPT-1 item 4 / TT-C1 item 5: fixed per-family demand/inspect lists deleted when affordances cover.
  // Flee/engaged combat pads stay (not covered by scene object/person affordances).
  const covered = affordancesCoverGenerics(state);
  const kill = state.sceneFacts?.lastKill;
  if (family === 'flee' && !engaged && kill && kill.turn >= (state.turn ?? 0) - 1) return [];
  if (engaged) {
    if (family === 'flee') return ['Keep running', 'Try to flee', 'Find cover'];
    if (family === 'demand') return ['Demand they stand down', 'Press the attack'];
    return [];
  }
  if (covered) {
    if (family === 'flee') return ['Keep running', 'Look for an exit', 'Find cover'];
    return [];
  }
  if (family === 'demand') return ['Demand they send you back', 'Argue you do not belong here', 'Wait and watch'];
  if (family === 'inspect') return ['Check the exits', 'Wait and watch'];
  if (family === 'flee') return ['Keep running', 'Look for an exit', 'Find cover'];
  return [];
}
/** Named interactable from last beat / props (chest, door, panel) for pad supplement. */
export function namedPropPadsFromBeat(state: GameState): string[] {
  const props = state.sceneFacts?.props ?? [];
  const last = (state.sceneFacts?.lastBeat ?? '').toLowerCase();
  const pads: string[] = [];
  const consider = (re: RegExp, pad: string) => {
    if (props.some((p) => re.test(p)) || re.test(last)) {
      pads.push(pad);
    }
  };
  consider(/\bchests?\b/i, 'Check the chest');
  consider(/\bcrates?\b/i, 'Open the crate');
  consider(/\b(door|doorway)\b/i, 'Try the door');
  if (isLitrpgSystemPanelMode(state)) {
    consider(/\b(blue )?panel\b/i, systemStatusChip(state.systemHousing?.housing));
  }
  return pads;
}
function inspectTargetExhausted(state: GameState, choice: string): boolean {
  const canon = canonicalizeIntent(choice, state.turn);
  const loc = (state.currentLocation ?? 'unknown').toLowerCase();
  const ledger = state.qualityGovernance?.discoveryLedger ?? {};
  const searchedEmpty = state.sceneFacts?.searchedEmpty ?? [];
  const emptyContainers = state.sceneFacts?.emptyContainers ?? [];
  const lower = choice.toLowerCase();
  // T10AR — place Search that already found nothing is exhausted (same ledger as affordance starve).
  if (canon.action === 'search' || /^search the area$/i.test(choice)) {
    const target = normalizeSearchTarget(choice, state.currentLocation);
    if (isSearchTargetEmpty(state.sceneFacts, target)) return true;
  }
  // Batch G — open/check crate|chest|box|barrel even when action isn't "inspect"
  const containerMatch = lower.match(/\b(crate|chest|box|barrel|trunk)\b/);
  if (containerMatch && /\b(open|check|search|loot|rummage|inspect|examine)\b/.test(lower)) {
    const target = containerMatch[1]!;
    if (
      emptyContainers.some((t) => t.toLowerCase() === target || t.toLowerCase().includes(target))
      || searchedEmpty.some((t) => t.toLowerCase() === target || t.toLowerCase().includes(target))
    ) {
      return true;
    }
  }
  if (isGenericInspectPad(choice)) {
    const roomKey = `object:room@${loc}`;
    const hereKey = `object:here@${loc}`;
    if ((ledger[roomKey]?.inspectionCount ?? 0) >= 1 || (ledger[hereKey]?.inspectionCount ?? 0) >= 1) {
      return true;
    }
    if (searchedEmpty.some((t) => /\b(here|room|debris|rubble|cell)\b/i.test(t))) return true;
  }
  if (canon.action === 'inspect' && canon.target) {
    const target = canon.target.toLowerCase();
    const evidenceKey = `object:${target}@${loc}`;
    if ((ledger[evidenceKey]?.inspectionCount ?? 0) >= 1) return true;
    if (searchedEmpty.some((t) => t.toLowerCase() === target || t.toLowerCase().includes(target))) {
      return true;
    }
    if (emptyContainers.some((t) => t.toLowerCase() === target || t.toLowerCase().includes(target))) {
      return true;
    }
  }
  return false;
}
/** True when a pad is loot/scout/wait under a live encounter (Batch G combat lock). */
function isEncounterForbiddenPad(choice: string): boolean {
  const lower = choice.toLowerCase();
  if (/\b(flee|run away|escape|retreat|parley|negotiate|press the attack|attack|fight|strike|engage|change position|find cover|keep running)\b/.test(lower)) {
    return false;
  }
  if (/\b(enemy|threat|wound|blade|guard|raider|bandit|corpse|body)\b/.test(lower) && /\b(inspect|examine|check|study)\b/.test(lower)) {
    return false;
  }
  // Batch X — stall/fence browse under live fight
  if (
    /\b(inspect|examine|browse|pick up|study|check)\b/.test(lower)
    && /\b(stall|stalls|fence|wares|goods|trinkets|scrap|stones?|market)\b/.test(lower)
  ) {
    return true;
  }
  if (/\btalk to\b/.test(lower) && /\b(fence|stall|vendor|merchant)\b/.test(lower)) {
    return true;
  }
  return (
    /\b(open|check|loot|rummage)\b/.test(lower) && /\b(crate|chest|box|barrel|trunk|bag)\b/.test(lower)
  )
    || /\b(scout|wait and watch|^wait$|look around|examine the (?:room|area)|inspect the (?:room|area)|get (?:your )?bearings)\b/.test(lower)
    || isLookOrExamineRoomPad(choice);
}
/** Batch T — travel yo-yo lock while fight / standoff / parked drought encounter is live. */
function hasLiveStakes(state: GameState): boolean {
  return (
    isEncounterEngaged(state)
    || !!state.activeEncounter
  );
}
/** Batch W — generic leverage/ask pads that ignore live scene context. */
function isAbstractGenericPad(choice: string): boolean {
  const t = choice.trim();
  return /^(?:press for leverage|ask a direct question|listen for the real answer|leave through the nearest exit)$/i.test(
    t
  );
}
function countRecentAbstractPadUses(state: GameState, window = 8): number {
  const log = state.log ?? [];
  let seen = 0;
  let count = 0;
  for (let i = log.length - 1; i >= 0 && seen < window; i--) {
    const e = log[i];
    if (e?.role !== 'player') continue;
    seen += 1;
    if (isAbstractGenericPad(e.content ?? '')) count += 1;
  }
  return count;
}
/**
 * Batch Z Milestone 2 — Z-1: Filter pads by FSM state to prevent false-arrival violations.
 * Caught → combat-only pads
 * In combat → no travel/shop
 * Cleared → all pads allowed
 */
function filterPadsByFsmState(state: GameState, pads: string[], notes: string[]): string[] {
  const enc = state.activeEncounter ?? state.pendingEncounter;
  // Caught: ONLY combat pads (attack, plead, struggle, surrender)
  if (enc?.caught) {
    const allowed = getAllowedCombatActions(state);
    const filtered = pads.filter((pad) => {
      const intent = inferIntent(pad);
      const lower = pad.toLowerCase();
      // Allow only desperate combat actions
      if (allowed.attack && (intent === PlayerIntent.INTENT_ATTACK || /\b(attack|strike|fight|press the attack)\b/i.test(lower))) return true;
      if (allowed.plead && (intent === PlayerIntent.INTENT_PLEAD || /\b(plead|beg)\b/i.test(lower))) return true;
      if (allowed.struggle && (intent === PlayerIntent.INTENT_STRUGGLE || /\b(struggle|resist)\b/i.test(lower))) return true;
      if (allowed.surrender && (intent === PlayerIntent.INTENT_SURRENDER || /\b(surrender|yield)\b/i.test(lower))) return true;
      notes.push(`FSM caught drop: ${pad.slice(0, 40)}`);
      return false;
    });
    if (filtered.length === 0 && !shouldStarveCombatPadsOnCover(state)) {
      // Ensure at least one combat action
      filtered.push('Press the attack');
    }
    return filtered;
  }
  // In combat (not caught): combat actions + flee/parley if allowed, NO travel/shop
  if (isEncounterEngaged(state)) {
    const allowed = getAllowedCombatActions(state);
    return pads.filter((pad) => {
      const intent = inferIntent(pad);
      const lower = pad.toLowerCase();
      // Block travel pads
      if (isTravelIntent(intent) || /\b(travel|go to|head to|leave for)\b/i.test(lower)) {
        notes.push(`FSM combat drop travel: ${pad.slice(0, 40)}`);
        return false;
      }
      // Block shop pads
      if (intent === PlayerIntent.INTENT_SHOP || /\b(shop|merchant|buy|trade)\b/i.test(lower)) {
        notes.push(`FSM combat drop shop: ${pad.slice(0, 40)}`);
        return false;
      }
      // Allow combat actions if FSM allows
      if (intent === PlayerIntent.INTENT_ATTACK || /\b(attack|strike|fight|engage)\b/i.test(lower)) return true;
      if (allowed.flee && (intent === PlayerIntent.INTENT_FLEE || /\b(flee|run|escape)\b/i.test(lower))) return true;
      if (allowed.parley && (intent === PlayerIntent.INTENT_PARLEY || /\b(parley|negotiate|talk.*down)\b/i.test(lower))) return true;
      // Allow inspect if FSM allows
      if (isInspectIntent(intent) || /\b(inspect|examine|look|search)\b/i.test(lower)) {
        return canInspectInFsmState(state);
      }
      // Allow other non-travel/shop pads
      return true;
    });
  }
  // No active combat: apply normal FSM restrictions
  const filtered = pads.filter((pad) => {
    const intent = inferIntent(pad);
    const lower = pad.toLowerCase();
    // Check travel restriction
    if (isTravelIntent(intent) || /\b(travel|go to|head to|leave for|enter|exit)\b/i.test(lower)) {
      if (!canTravelInFsmState(state)) {
        notes.push(`FSM pending-enc drop travel: ${pad.slice(0, 40)}`);
        return false;
      }
    }
    // Check shop restriction
    if (intent === PlayerIntent.INTENT_SHOP || /\b(shop|merchant|buy|trade)\b/i.test(lower)) {
      if (!canShopInFsmState(state)) {
        notes.push(`FSM drop shop: ${pad.slice(0, 40)}`);
        return false;
      }
    }
    // Check inspect restriction
    if (isInspectIntent(intent) || /\b(inspect|examine|look|search)\b/i.test(lower)) {
      if (!canInspectInFsmState(state)) {
        notes.push(`FSM caught drop inspect: ${pad.slice(0, 40)}`);
        return false;
      }
    }
    return true;
  });
  return filtered;
}
export type ChoiceFingerprintFamily =
  | 'walk_away'
  | 'inspect'
  | 'charter'
  | 'gate_queue'
  | 'wait'
  | 'travel'
  | 'generic';
export interface ChoiceFingerprintRecord {
  family: ChoiceFingerprintFamily;
  turn: number;
  count: number;
}
export interface GateDisposition {
  target: string;
  cooldownUntilTurn: number;
  kind: 'reject' | 'transform';
  message: string;
}
/** B024 — Hub gate disposition types */
export type HubGateType =
  | 'entrance'   // First arrival at hub
  | 'loiter'     // Standing around/waiting
  | 'vendor'     // Merchant/shop interaction
  | 'quest'      // Quest-related interaction
  | 'travel';    // Leaving hub
export interface HubBeatRecord {
  hubId: string;
  gateType: HubGateType;
  turn: number;
  count: number;
}
const HUB_BEAT_CAPS: Record<HubGateType, number> = {
  entrance: 1,   // Only arrive once
  loiter: 3,     // Max 3 wait/loiter beats
  vendor: 2,     // Max 2 merchant interactions
  quest: 999,    // Quest interactions unlimited
  travel: 999,   // Travel unlimited
};
const LITRPG_HUB_EXIT_DEADLINE = 50; // LitRPG must leave hub by turn 50 if loitering
const FAMILY_LIMIT = 3;
const FAMILY_WINDOW = 50;
const FAMILY_COOLDOWN = 8;
function classifyChoiceFamily(choice: string): ChoiceFingerprintFamily {
  const lower = choice.toLowerCase();
  if (/\b(walk away|leave|go another|step back)\b/.test(lower)) return 'walk_away';
  if (/\b(scout(?:\s+for\s+danger)?|ready yourself|look around|get (?:your )?bearings)\b/.test(lower)) {
    return 'inspect';
  }
  if (/\b(inspect|examine|check|study|investigate|look at)\b/.test(lower)) return 'inspect';
  if (/\b(charter|millstone)\b/.test(lower)) return 'charter';
  if (/\b(gate|queue|registration|registrar)\b/.test(lower)) return 'gate_queue';
  if (/\b(wait|stand around|do nothing)\b/.test(lower)) return 'wait';
  if (/\b(travel|go to|head to|move to)\b/.test(lower)) return 'travel';
  return 'generic';
}
function isStallFamily(family: ChoiceFingerprintFamily): boolean {
  return (
    family === 'wait' ||
    family === 'walk_away' ||
    family === 'inspect' ||
    family === 'gate_queue' ||
    family === 'travel'
  );
}
function fingerprintUsage(
  records: ChoiceFingerprintRecord[],
  family: ChoiceFingerprintFamily,
  turn: number
): number {
  return records.filter(
    (r) => r.family === family && turn - r.turn <= FAMILY_WINDOW
  ).reduce((s, r) => s + r.count, 0);
}
function familyOnCooldown(
  records: ChoiceFingerprintRecord[],
  family: ChoiceFingerprintFamily,
  turn: number
): boolean {
  const recent = records
    .filter((r) => r.family === family)
    .sort((a, b) => b.turn - a.turn);
  if (!recent.length) return false;
  const usage = fingerprintUsage(records, family, turn);
  if (usage < FAMILY_LIMIT) return false;
  const last = recent[0];
  return turn - last.turn < FAMILY_COOLDOWN;
}
export function updateChoiceFingerprints(
  choices: string[],
  turn: number,
  prev: ChoiceFingerprintRecord[] | undefined
): ChoiceFingerprintRecord[] {
  const records = [...(prev ?? [])].filter((r) => turn - r.turn <= FAMILY_WINDOW);
  for (const c of choices) {
    const family = classifyChoiceFamily(c);
    const idx = records.findIndex((r) => r.family === family && r.turn === turn);
    if (idx >= 0) {
      records[idx] = { ...records[idx], count: records[idx].count + 1 };
    } else {
      records.push({ family, turn, count: 1 });
    }
  }
  return records.slice(-40);
}
export interface CompileChoicesResult {
  choices: string[];
  notes: string[];
  gateBlocked?: GateDisposition;
  /** Batch Y Milestone 1 — Y-2: Intent enums for SNAPSHOT (semantic actions, not UI strings). */
  intentEnums?: string[];
}
function gateTravelTarget(input: string): string | null {
  const m = input.match(/(?:travel to|go to|head to|move to)\s+(?:the\s+)?(.+)/i);
  return m?.[1]?.trim().slice(0, 60) ?? null;
}
const GATE_TARGET_PATTERNS =
  /\b(gate|queue|circle|registrar|registration|sevenfold|palace approach|contract hall)\b/i;
/** B024 — Classify hub gate type from input */
export function classifyHubGate(input: string): HubGateType {
  const lower = input.toLowerCase();
  if (/\b(arrive|enter|approach|reach)\b/.test(lower)) return 'entrance';
  if (/\b(wait|stand|loiter|do nothing)\b/.test(lower)) return 'loiter';
  if (/\b(buy|sell|trade|merchant|shop|vendor)\b/.test(lower)) return 'vendor';
  if (/\b(quest|mission|ask about|talk to)\b/.test(lower)) return 'quest';
  if (/\b(travel|leave|go to|head to)\b/.test(lower)) return 'travel';
  return 'loiter'; // Default to loiter
}
/** B024 — Check hub beat cap exhaustion */
export function isHubBeatCapped(
  state: GameState,
  hubId: string,
  gateType: HubGateType
): boolean {
  const records = state.arcDirector?.hubBeatRecords ?? [];
  const count = records
    .filter(r => r.hubId === hubId && r.gateType === gateType)
    .reduce((sum, r) => sum + r.count, 0);
  return count >= HUB_BEAT_CAPS[gateType];
}
/** B024 — Record hub beat usage */
export function recordHubBeat(
  state: GameState,
  hubId: string,
  gateType: HubGateType
): GameState {
  const records = state.arcDirector?.hubBeatRecords ?? [];
  const existing = records.find(r =>
    r.hubId === hubId && r.gateType === gateType && r.turn === state.turn
  );
  let nextRecords: HubBeatRecord[];
  if (existing) {
    nextRecords = records.map(r =>
      r === existing ? { ...r, count: r.count + 1 } : r
    );
  } else {
    nextRecords = [
      ...records,
      { hubId, gateType, turn: state.turn, count: 1 }
    ].slice(-40); // Keep last 40 records
  }
  return {
    ...state,
    arcDirector: {
      ...state.arcDirector,
      hubBeatRecords: nextRecords,
    },
  };
}
/** B024 — Check if LitRPG hub exit deadline exceeded */
export function shouldForceLitrpgHubExit(state: GameState): boolean {
  if (state.engineMode !== 'litrpg') return false;
  const hub = matchHub(hubsForBibleId(state.campaignBibleId), state.currentLocation);
  if (!hub) return false;
  const records = state.arcDirector?.hubBeatRecords ?? [];
  const hubRecords = records.filter(r => r.hubId === hub.id);
  if (!hubRecords.length) return false;
  // Count non-travel beats
  const loiterBeats = hubRecords.filter(r =>
    r.gateType === 'loiter' || r.gateType === 'vendor'
  );
  const totalLoiter = loiterBeats.reduce((sum, r) => sum + r.count, 0);
  // Force exit if too much loitering
  if (totalLoiter >= 4 && state.turn >= LITRPG_HUB_EXIT_DEADLINE) {
    return true;
  }
  return false;
}
/** Gate disposition matrix (B024) — reject/transform hub gate travel loops. */
export function checkGateDisposition(
  state: GameState,
  playerInput: string
): GateDisposition | null {
  const target = gateTravelTarget(playerInput);
  if (!target) return null;
  const lower = target.toLowerCase();
  if (!GATE_TARGET_PATTERNS.test(lower)) return null;
  const gates = state.arcDirector?.gateDispositions ?? {};
  const key = lower.replace(/[^a-z0-9]+/g, '-').slice(0, 40);
  const until = gates[key];
  if (until != null && state.turn < until) {
    return {
      target,
      cooldownUntilTurn: until,
      kind: 'reject',
      message: `Gate queue cooling down — try a different route or talk to someone present (until T${until}).`,
    };
  }
  if (hubBeatExhausted(state, `Travel toward ${target}`)) {
    return {
      target,
      cooldownUntilTurn: state.turn + 8,
      kind: 'transform',
      message: `Hub beats exhausted at this location — pick a crisis fork or talk path instead of ${target}.`,
    };
  }
  // B024 — Check typed gate caps
  const hub = matchHub(hubsForBibleId(state.campaignBibleId), state.currentLocation);
  if (hub) {
    const gateType = classifyHubGate(playerInput);
    if (isHubBeatCapped(state, hub.id, gateType)) {
      return {
        target,
        cooldownUntilTurn: state.turn + 6,
        kind: 'transform',
        message: `Hub ${gateType} beats capped — try a different action or leave this location.`,
      };
    }
  }
  return null;
}
export function recordGateRejection(state: GameState, target: string): GameState {
  const key = target.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
  const cooldownUntilTurn = state.turn + 6;
  return {
    ...state,
    arcDirector: {
      ...state.arcDirector,
      gateDispositions: {
        ...(state.arcDirector?.gateDispositions ?? {}),
        [key]: cooldownUntilTurn,
      },
    },
  };
}
function hubBeatExhausted(state: GameState, choice: string): boolean {
  const hub = matchHub(hubsForBibleId(state.campaignBibleId), state.currentLocation);
  if (!hub) return false;
  const keys = state.sandboxAwardKeys ?? [];
  const hubBeatKeys = keys.filter((k) => k.startsWith(`hub-beat:${hub.id}:`));
  if (hubBeatKeys.length < 2) return false;
  const lower = choice.toLowerCase();
  // I10 — after two hub beats at this hub, drop repeat travel/queue pads.
  if (/\b(gate|queue|registration|travel toward|return to)\b/.test(lower)) {
    return true;
  }
  return false;
}
/** Filter/supplement choice pad from legal edges + fingerprint cooldown. */
export function compileChoices(
  state: GameState,
  choices: string[],
  optionCooldowns?: Record<string, OptionCooldown>,
  playerInput?: string
): CompileChoicesResult {
  const notes: string[] = [];
  if (isJourneyUnderway(state) && !state.activeEncounter) {
    // T10DIR2 — road continuation chips (Walk on / Turn back / Travel toward) go through
    // the director plan (ping-pong / no-op / stall next-step), not a parallel producer.
    // XP-D1 OPEN5 — still run rankChoices so drought Seek Fight / always-on Hunt inject
    // (OPEN4 miss: journey early-return skipped rankChoices while turnsSinceCombat ≥ 8 on the road).
    const recent = (state.circling?.recentPlaces ?? []).map((p) => `Travel toward ${p}`);
    const journeyPads = withJourneyPads(state, choices);
    const ranked = rankChoices(state, journeyPads);
    const pads = applyDirectorChipPolicy(state, ranked.choices, {
      recentChips: recent,
      inFight: false,
    });
    return {
      choices: pads,
      notes: ['Journey pads: ground between places', ...ranked.notes, 'Director chip policy'],
    };
  }
  const turn = state.turn;
  const intentText = (playerInput ?? lastPlayerLine(state)).trim();
  const intent = classifyPlayerIntent(intentText);
  const fingerprints = state.arcDirector?.choiceFingerprints ?? [];
  const cooldownMap = new Map(Object.entries(optionCooldowns ?? state.qualityGovernance?.optionCooldowns ?? {}));
  const sceneNow = optionSceneKeyString(computeOptionSceneKey(state));
  const lastScene = (state.recentOfferedActions ?? []).at(-1)?.sceneKey ?? '';
  const cooledInThisScene = (label: string) =>
    (!lastScene || lastScene === sceneNow)
    && isOnCooldown(label, turn, cooldownMap).onCooldown;
  const excluded = excludedPadFamilies(state);
  const craftPolicy = craftProgressionPolicy(state, playerInput);
  if (craftPolicy.note) notes.push(craftPolicy.note);
  const legalEdges = enumerateLegalEdges(state);
  const edgeLabels = edgesToChoiceLabels(legalEdges);
  const sealedBeat = !!state.arcDirector?.activeBeatId || !!state.activeEncounter;
  const graphLabels = sealedBeat ? compileGraphChoiceLabels(state) : [];
  if (graphLabels.length) {
    notes.push(`Sealed-beat graph pads: ${graphLabels.length}`);
    if (state.activeEncounter) {
      notes.push('Encounter lock: graph pads only');
    }
  }
  const engaged = isEncounterEngaged(state);
  const liveStakes = hasLiveStakes(state);
  const travelStarve = excluded.has('travel') || shouldStarveTravelPads(state);
  const streak = countPlayerIntentStreak(state);
  const loiter = countLoiterFamilyStreak(state);
  const hardStreak = streak.count >= 5 && streak.key !== 'empty';
  const hardLoiter = loiter.count >= 4 && loiter.key === 'loiter';
  // Batch E → 02a — inspect/wait/scout treadmill in one room: tightened from ≥3 to ≥2.
  const inspectTreadmill = loiter.count >= 2 && loiter.key === 'loiter';
  const pyoaLocked = state.engineMode === 'pyoa' && isPyoaBranchLocked(state);
  const presentNpcs = presentNpcForPads(state);
  const npc = presentNpcs[0] ?? null;
  const npcKey = npc
    ? npc.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)
    : '';
  const npcTacticAdvance =
    !!npc
    && (shouldForceNpcStageAdvance(state, npc)
      || Object.keys(state.arcDirector?.topicCommits ?? {}).some((k) => k.includes(npcKey)));
  // Batch S — talk/press recycle with same NPC: force scene move (not another leverage pad)
  const talkRecycle =
    !engaged
    && !!npc
    && (shouldForceNpcStageAdvance(state, npc)
      || isTalkUltimatumExhausted(state)
      || (/\b(talk|ask|press|listen)\b/i.test(intentText)
        && (state.arcDirector?.npcTopics?.[npcKey] ?? []).length >= 2));
  const stallInterrupt = hardStreak || hardLoiter || inspectTreadmill || talkRecycle;
  // Travel / leave are the way out of a wait-inspect or talk treadmill; strip them only when the
  // stall itself was travel ping-pong or walking away.
  const stallUsed = new Set<string>([
    ...((hardLoiter || inspectTreadmill) ? loiter.families ?? [] : []),
    ...(hardStreak ? [loiterFamilyKey(streak.key) ?? ''] : []),
  ]);
  const stripsFamily = (family: ChoiceFingerprintFamily): boolean => {
    if (!isStallFamily(family)) return false;
    if (family === 'travel') return stallUsed.has('travel');
    if (family === 'walk_away') return stallUsed.has('walk_away');
    return true;
  };
  const coverCombatLock = shouldStarveCombatPadsOnCover(state);
  let filtered = (graphLabels.length ? graphLabels : choices).filter((c) => {
    const lower = c.toLowerCase();
    if (coverCombatLock && isCombatFamilyPad(c)) {
      notes.push(`Cover combat starve: ${c.slice(0, 32)}`);
      return false;
    }
    if (shouldStarveHallTopicPad(state, c)) {
      notes.push(`Hall topic starve: ${c.slice(0, 32)}`);
      return false;
    }
    if (!isLitrpgSystemPanelMode(state) && /\binspect the panel\b|\bsystem window\b/i.test(c)) {
      notes.push(`Non-LitRPG panel starve: ${c.slice(0, 32)}`);
      return false;
    }
    if (state.engineMode === 'pyoa' && !eligiblePyoaPadsAfterLock(state, c)) {
      notes.push(`Branch lock drop: ${c.slice(0, 32)}`);
      return false;
    }
    if (isCraftStarvedPad(c, craftPolicy)) {
      notes.push(`Craft progression drop: ${c.slice(0, 32)}`);
      return false;
    }
    const doorwayDest = c.match(/doorway(?: leading)? to\s+["“]?([^"”]+?)["”]?\s*$/i)?.[1];
    if (doorwayDest && isAtmospherePlaceName(doorwayDest)) {
      notes.push(`Atmosphere doorway drop: ${c.slice(0, 40)}`);
      return false;
    }
    if (
      state.activeDungeon
      && isInteriorMap(state.activeDungeon)
      && isCameraRelativePad(c)
    ) {
      notes.push(`Camera L/R drop: ${c.slice(0, 32)}`);
      return false;
    }
    if (isExcludedPadLabel(c, excluded)) {
      notes.push(
        isTravelPad(c) ? `Travel yo-yo lock: ${c.slice(0, 32)}` : `Leave treadmill lock: ${c.slice(0, 32)}`
      );
      return false;
    }
    if (isClosedScenePersonPad(c, state)) {
      notes.push(`Closed-scene person drop: ${c.slice(0, 32)}`);
      return false;
    }
    if (isObjectPersonPad(c, ledgerSlotPeople(state))) {
      notes.push(`Object-as-person pad drop: ${c.slice(0, 32)}`);
      return false;
    }
    // Batch W/X — starve abstract leverage/ask/leave when scene has named people or live fight
    const scenePeople = realPresentPeople(state.sceneFacts?.present ?? []);
    if ((engaged || scenePeople.length > 0) && isAbstractGenericPad(c)) {
      notes.push(`Abstract pad starve: ${c.slice(0, 32)}`);
      return false;
    }
    if (state.activeEncounter?.caught) {
      const combatOnly =
        /\b(press the attack|try to flee|parley|find cover|keep running|attack|strike|engage|continue (?:your )?assault)\b/i.test(
          c
        );
      if (!combatOnly) {
        notes.push(`Caught lock: ${c.slice(0, 32)}`);
        return false;
      }
    }
    if (engaged) {
      // 29a/31h/31r combat pad lock — fight/flee/parley only (no crate/scout/wait/travel)
      if (/\b(travel toward|travel to|go to|head to|head for|browse|merchant|shop|earth junk|phone|headphones|leatherman|keys from earth)\b/.test(lower)) {
        notes.push(`Encounter lock: ${c.slice(0, 32)}`);
        return false;
      }
      if (isEncounterForbiddenPad(c)) {
        notes.push(`Encounter lock idle/loot: ${c.slice(0, 32)}`);
        return false;
      }
      if (/\b(inspect|examine|check|study|look around|whats going on|where am i|wait and watch|walk away)\b/.test(lower) && !/\b(enemy|threat|wraith|hunter|wound|blade|guard|raider|bandit|corpse|body)\b/.test(lower)) {
        notes.push(`Encounter lock inspect: ${c.slice(0, 32)}`);
        return false;
      }
      if (/\b(flee|run away|escape|retreat)\b/.test(lower) && !fleeAvailable(state.activeEncounter)) {
        notes.push('Flee exhausted');
        return false;
      }
      if (/\b(parley|negotiate)\b/.test(lower) && !parleyAvailable(state.activeEncounter)) {
        notes.push('Parley exhausted');
        return false;
      }
    } else if (!state.activeEncounter && isFightMoveChip(c)) {
      // 31i — fight moves without a live encounter feed sealed stubs (a parked foe is not live)
      notes.push(`No-threat combat drop: ${c.slice(0, 32)}`);
      return false;
    }
    // 31i — after engine recovery, drop Wait/Status/Force-path that re-hit stubs
    if ((state.sceneFacts?.engineRecoveryStreak ?? 0) > 0) {
      if (/^(wait and watch|check status|force a path forward|change position|engage the threat)$/i.test(c.trim())) {
        notes.push(`Post-recovery meta drop: ${c.slice(0, 32)}`);
        return false;
      }
    }
    const family = classifyChoiceFamily(c);
    // 29b/29c — hard same-action + loiter interrupt: strip stall/travel families
    if (stallInterrupt && stripsFamily(family)) {
      notes.push(`Streak interrupt drop: ${family}`);
      return false;
    }
    if (family !== 'generic' && familyOnCooldown(fingerprints, family, turn)) {
      notes.push(`Cooldown family: ${family}`);
      return false;
    }
    // P1-5 — Drop exhausted inspect / sift-same targets (not CRAFT-only)
    if (inspectTargetExhausted(state, c)) {
      notes.push(`Inspect exhausted: ${c.slice(0, 32)}`);
      return false;
    }
    if (hubBeatExhausted(state, c)) {
      notes.push(`Hub beat exhausted: ${c.slice(0, 32)}`);
      return false;
    }
    if (
      (intent === 'demand' || intent === 'inspect' || intent === 'flee')
      && leftoverCoverOrOpeningChip(c)
    ) {
      notes.push(`Intent pad drop: ${c.slice(0, 32)}`);
      return false;
    }
    // After demand / flee, do not re-offer Examine the room as the lead stall
    if ((intent === 'demand' || intent === 'flee') && isLookOrExamineRoomPad(c)) {
      notes.push(`Intent stall drop: ${c.slice(0, 32)}`);
      return false;
    }
    // P1-6 — NPC tactic: drop first-speech lecture chips once topics advanced
    if (npcTacticAdvance && isFirstSpeechLecturePad(c)) {
      notes.push(`NPC tactic drop: ${c.slice(0, 32)}`);
      return false;
    }
    // 12a — after covers, do not re-offer who/name/introduce once this CAST is met.
    if (
      state.openingEstablishment?.complete
      && npc
      && hasMetBefore(state, npc)
      && isIdentityIntroPad(c)
    ) {
      notes.push(`Met-before intro drop: ${c.slice(0, 32)}`);
      return false;
    }
    // 12c — merchant already sold this item; quest-giver left; disposition vs kind/hard pads.
    if (state.openingEstablishment?.complete && isRepeatPurchasePad(state, c)) {
      notes.push(`Purchase memory drop: ${c.slice(0, 32)}`);
      return false;
    }
    if (
      state.openingEstablishment?.complete
      && npc
      && npcShouldExit(state, npc)
      && /\b(ask|talk|speak|listen|press|offer)\b/i.test(c)
    ) {
      notes.push(`Quest-giver exit drop: ${c.slice(0, 32)}`);
      return false;
    }
    if (state.openingEstablishment?.complete && dispositionBlocksPad(state, c)) {
      notes.push(`Disposition pad drop: ${c.slice(0, 32)}`);
      return false;
    }
    if (npc) {
      const topic = talkChipTopic(c, turn);
      const addressee = talkChipAddressee(state, c, npc) ?? npc;
      if (
        isTopicExhausted(addressee, topic, state.arcDirector?.npcTopics)
        && /\b(ask|talk|speak|listen|press)\b/i.test(c)
      ) {
        notes.push(`Topic exhausted pad: ${c.slice(0, 32)}`);
        return false;
      }
      if (isTalkUltimatumExhausted(state) && /\b(ask|talk|speak|listen|press)\b/i.test(c)) {
        notes.push(`Talk ultimatum recycle drop: ${c.slice(0, 32)}`);
        return false;
      }
    }
    return true;
  });
  if (stallInterrupt) {
    notes.push(
      talkRecycle
        ? `Dialogue treadmill interrupt: ${npc ?? 'npc'}`
        : hardLoiter
          ? `Hard loiter interrupt: ×${loiter.count}`
          : inspectTreadmill && !hardStreak
            ? `Inspect treadmill interrupt: ×${loiter.count}`
            : `Hard streak interrupt: ${streak.key}×${streak.count}`
    );
  }
  const cooldownResult = filterCooldownChoices(filtered, turn, cooldownMap);
  filtered = cooldownResult.filtered;
  if (cooldownResult.removed.length) {
    notes.push(`Pad cooldown removed ${cooldownResult.removed.length}`);
  }
  const hallTalk =
    isOpeningHallTalkTurn(state, playerInput)
    || isHallTalkPlayerLine(playerInput || lastPlayerLine(state));
  if (state.activeDungeon && isInteriorMap(state.activeDungeon) && !hallTalk) {
    for (const pad of graphExitPads(state.activeDungeon)) {
      if (filtered.some((f) => f.toLowerCase() === pad.toLowerCase())) continue;
      if (isAtmospherePlaceName(pad.replace(/^.*\s+to\s+/i, ''))) continue;
      filtered.push(pad);
      notes.push(`Graph exit pad: ${pad.slice(0, 40)}`);
      if (filtered.length >= 6) break;
    }
  }
  // 28i — inside a dungeon card: the room's own actions, the next unexplored room and the way out replace per-door pads.
  if (isDungeonCard(state.activeDungeon) && !state.activeEncounter) {
    const card = dungeonCardChoices(state);
    if (card.length) {
      filtered = [
        ...card,
        ...filtered.filter(
          (f) =>
            !card.some((c) => c.toLowerCase() === f.toLowerCase())
            && !/^(?:go through|walk toward|take the stairs|travel (?:to|toward)|enter)\b/i.test(f)
        ),
      ].slice(0, 6);
      notes.push(`Dungeon card chips: ${card.length}`);
    }
  } else if (state.activeDungeon && !isDungeonCard(state.activeDungeon)) {
    const loot = seededLootChips(state).filter(
      (c) => !filtered.some((f) => f.toLowerCase() === c.toLowerCase())
    );
    if (loot.length) {
      filtered = [...loot, ...filtered].slice(0, 6);
      notes.push(`Seeded loot chips: ${loot.length}`);
    }
  }
  // B018–B021 — pad primarily from legal beat edges when available
  // 02i — never re-birth a family the universe excluded
  if (legalEdges.length >= 3) {
    for (const label of edgeLabels) {
      if (filtered.some((f) => f.toLowerCase() === label.toLowerCase())) continue;
      if (cooledInThisScene(label) || namedTalkTopicSpent(state, label)) continue;
      if (isExcludedPadLabel(label, excluded)) continue;
      if (engaged && isLookOrExamineRoomPad(label)) continue;
      if (state.engineMode === 'pyoa' && !eligiblePyoaPadsAfterLock(state, label)) continue;
      filtered.push(label);
      if (filtered.length >= 6) break;
    }
    notes.push(`Legal edges: ${legalEdges.length}`);
  } else if (filtered.length < 3) {
    const supplements: string[] = [];
    for (const label of edgeLabels) {
      if (isExcludedPadLabel(label, excluded)) continue;
      if (cooledInThisScene(label) || namedTalkTopicSpent(state, label)) continue;
      if (!filtered.some((f) => f.toLowerCase() === label.toLowerCase())) {
        if (engaged && isLookOrExamineRoomPad(label)) continue;
        if (state.engineMode === 'pyoa' && !eligiblePyoaPadsAfterLock(state, label)) continue;
        supplements.push(label);
      }
    }
    if (!supplements.length) {
      const grounded = closedUniverseFallbacks(state, excluded);
      if (grounded.length) {
        supplements.push(...grounded);
        notes.push('Scene-grounded pad refill');
      }
      const mandate = state.arcDirector?.lastMandate ?? '';
      if (state.activeEncounter && !supplements.length && !coverCombatLock) {
        supplements.push('Press the attack');
        if (fleeAvailable(state.activeEncounter)) supplements.push('Try to flee');
        if (parleyAvailable(state.activeEncounter)) supplements.push('Parley');
      } else if (mandate.includes('crisis') || state.engineMode === 'pyoa') {
        if (pyoaLocked) {
          supplements.push('Choose the risky fork', 'Face the crisis now');
        } else {
          supplements.push('Choose the risky fork', 'Buy time', 'Call for help');
        }
      } else if (npcTacticAdvance) {
        // TRAINLOOP5 — "Change the subject" is never a bound engine chip (RC-K1 filter drops it).
        // Offer a state-changing Leave instead so planner and filter agree.
        if (!excluded.has('leave')) {
          supplements.push('Leave the scene');
          supplements.push('Walk away with consequence');
        }
      } else if (affordancesCoverGenerics(state)) {
        // OPT-1 item 4 / TT-C1 item 5: Scout/Inspect refill deleted when affordances cover.
      } else if (state.engineMode === 'litrpg') {
        // q42-OPT1m: LitRPG generic Ask/Scout/Inspect pads retired when affordances cover the scene.
        if (!affordancesCoverGenerics(state)) {
          supplements.push('Ask what they want', 'Scout the exit', 'Inspect the immediate surroundings');
        }
      } else if (stallInterrupt) {
        // 29b/29c — no wait/walk-away/travel refill under hard streak/loiter
        supplements.push('Scout the exit');
      } else {
        // 31i — drop Change position / Wait (meta verbs that mapped to stubs)
        supplements.push('Scout the exit', 'Inspect the surroundings');
      }
    }
    for (const s of supplements) {
      if (stallInterrupt && stripsFamily(classifyChoiceFamily(s))) continue;
      if (isExcludedPadLabel(s, excluded)) continue;
      if (state.engineMode === 'pyoa' && !eligiblePyoaPadsAfterLock(state, s)) continue;
      if (!filtered.some((f) => f.toLowerCase() === s.toLowerCase())) {
        filtered.push(s);
      }
      if (filtered.length >= 3) break;
    }
    notes.push(supplements.length ? 'Supplemented from edges/fallback' : 'Supplemented legal beat edges');
  }
  // Batch E/G — after inspect/wait/scout treadmill, force world-moving pads (not Scout/Wait).
  // 02w — once travel is starved (`excluded`) the interrupt never births Travel/Leave; before
  // that, a legal exit edge is the way out. Never invent an exit the room does not have.
  if (stallInterrupt && !engaged) {
    const interruptPads: string[] = [];
    if (state.activeEncounter) {
      interruptPads.unshift('Press the attack');
    }
    for (const label of edgeLabels) {
      if (isExcludedPadLabel(label, excluded)) continue;
      if (cooledInThisScene(label) || namedTalkTopicSpent(state, label)) continue;
      if (stripsFamily(classifyChoiceFamily(label))) continue;
      if (engaged && isLookOrExamineRoomPad(label)) continue;
      if (!interruptPads.some((p) => p.toLowerCase() === label.toLowerCase())) {
        interruptPads.push(label);
      }
      if (interruptPads.length >= 2) break;
    }
    if (interruptPads.length < 2) {
      interruptPads.push(
        ...closedUniverseFallbacks(state, excluded)
          .filter((p) => !stripsFamily(classifyChoiceFamily(p)))
          .slice(0, 2)
      );
    }
    for (const pad of interruptPads) {
      if (isExcludedPadLabel(pad, excluded)) continue;
      if (state.engineMode === 'pyoa' && !eligiblePyoaPadsAfterLock(state, pad)) continue;
      if (!filtered.some((f) => f.toLowerCase() === pad.toLowerCase())) {
        filtered.unshift(pad);
        notes.push(`Treadmill interrupt pad: ${pad.slice(0, 40)}`);
      }
      if (filtered.length >= 4) break;
    }
    // G6 — strip Scout/Wait after interrupt so Fate cannot soft-lock the novel
    filtered = filtered.filter((c) => {
      const lower = c.toLowerCase();
      if (/^(wait and watch|wait)$/i.test(c.trim()) || /\bscout\b/.test(lower)) {
        notes.push(`Post-loiter scout/wait drop: ${c.slice(0, 32)}`);
        return false;
      }
      if (talkRecycle && /\b(press for leverage|ask a direct question|talk to|ready yourself)\b/i.test(lower)) {
        notes.push(`Post-dialogue talk drop: ${c.slice(0, 32)}`);
        return false;
      }
      return true;
    });
  }
  // Chest / named prop pads when GM named them and not exhausted (never under live encounter)
  for (const pad of namedPropPadsFromBeat(state)) {
    if (engaged) continue;
    if (inspectTargetExhausted(state, pad)) continue;
    if (!filtered.some((f) => f.toLowerCase() === pad.toLowerCase())) {
      filtered.unshift(pad);
      notes.push(`Prop pad: ${pad}`);
    }
  }
  const intentPads = talkRecycle ? [] : intentSupplements(intent, engaged, state);
  if (intentPads.length) {
    for (const pad of intentPads) {
      if (isExcludedPadLabel(pad, excluded)) continue;
      if (state.engineMode === 'pyoa' && !eligiblePyoaPadsAfterLock(state, pad)) continue;
      if (inspectTargetExhausted(state, pad)) continue;
      // The stall interrupt's stripped families stay stripped this turn; a pad toward a way out still moves the world.
      if (stallInterrupt && !engaged && stripsFamily(classifyChoiceFamily(pad)) && !WORLD_MOVING_PAD.test(pad)) {
        notes.push(`Intent pad stall drop: ${pad.slice(0, 32)}`);
        continue;
      }
      if (!filtered.some((f) => f.toLowerCase() === pad.toLowerCase())) {
        filtered.unshift(pad);
      }
    }
    notes.push(`Intent pads: ${intent}`);
  }
  // Final pass: never leave Examine the room / Wait-Wait on locked PYOA or live encounter
  filtered = filtered.filter((c) => {
    if (engaged && (isLookOrExamineRoomPad(c) || isEncounterForbiddenPad(c))) return false;
    if (isExcludedPadLabel(c, excluded)) return false;
    if (isClosedScenePersonPad(c, state)) return false;
    if (isLastKillTalkPad(c, state.sceneFacts?.lastKill)) return false;
    if (isObjectPersonPad(c, ledgerSlotPeople(state))) return false;
    if (state.engineMode === 'pyoa' && !eligiblePyoaPadsAfterLock(state, c)) return false;
    if (talkRecycle && /\b(press for leverage|ask a direct question|talk to|ready yourself)\b/i.test(c)) {
      return false;
    }
    if (isCraftStarvedPad(c, craftPolicy)) return false;
    return true;
  });
  if (!engaged && (craftPolicy.starveInspect || craftPolicy.starveWait)) {
    for (const pad of craftPolicy.preferPads) {
      if (isExcludedPadLabel(pad, excluded)) continue;
      if (state.engineMode === 'pyoa' && !eligiblePyoaPadsAfterLock(state, pad)) continue;
      if (!filtered.some((f) => f.toLowerCase() === pad.toLowerCase())) {
        filtered.unshift(pad);
        notes.push(`Craft progression pad: ${pad.slice(0, 40)}`);
      }
    }
  }
  // Batch G — Fate soft-lock guard: after loiter exhaust, always keep ≥1 world-moving option
  if (!engaged && stallInterrupt) {
    const worldMoving = filtered.some((c) => WORLD_MOVING_PAD.test(c));
    if (!worldMoving) {
      const movers = [
        ...closedUniverseFallbacks(state, excluded).filter((p) => !stripsFamily(classifyChoiceFamily(p))),
        ...(state.activeDungeon && isInteriorMap(state.activeDungeon) ? graphExitPads(state.activeDungeon) : []),
      ];
      const fallback = movers.find(
        (p) => !isExcludedPadLabel(p, excluded) && !stripsFamily(classifyChoiceFamily(p))
      );
      if (fallback && !filtered.some((f) => f.toLowerCase() === fallback.toLowerCase())) {
        filtered.unshift(fallback);
        notes.push('Fate world-moving pad forced');
      }
    }
  }
  // Batch C — open hub vignette: do not invent a brand-new social cast
  const beforeVig = filtered.length;
  filtered = filterPadsAgainstOpenVignette(state, filtered);
  if (filtered.length < beforeVig) {
    notes.push(`Vignette cast lock dropped ${beforeVig - filtered.length}`);
  }
  // Engaged: ensure combat options exist for Fate — never on a name/cover beat, never for a parked foe off-page
  if (engaged && state.activeEncounter && !coverCombatLock) {
    if (!filtered.some((c) => /\b(attack|fight|press the attack|engage)\b/i.test(c))) {
      filtered.unshift('Press the attack');
    }
    if (fleeAvailable(state.activeEncounter) && !filtered.some((c) => /\bflee\b/i.test(c))) {
      filtered.push('Try to flee');
    }
    if (parleyAvailable(state.activeEncounter) && !filtered.some((c) => /\bparley\b/i.test(c))) {
      filtered.push('Parley');
    }
  }
  // Batch V — hub travel treadmill without combat: no another Travel
  if (travelStarve && !engaged && !liveStakes) {
    filtered = filtered.filter((c) => {
      if (isTravelPad(c)) {
        notes.push(`Travel-starve drop: ${c.slice(0, 32)}`);
        return false;
      }
      return true;
    });
  }
  // Authored offline gamebooks (pick + dice) — chips from pyoaBookPlay
  if (!engaged && state.engineMode === 'pyoa' && isAuthoredPyoaBookId(state.campaignBibleId) && state.pyoaBookPlay) {
    const authored = authoredPyoaChoiceLabels(state).slice(0, 6);
    if (authored.length) {
      return {
        choices: authored,
        notes: [...notes, 'PYOA authored book — chips only'],
        intentEnums: authored.map((c) => inferIntent(c)),
      };
    }
  }
  // PYOA spine v1 — Thornferry pads = legal exits (Fate = turn the page)
  if (!engaged && state.engineMode === 'pyoa' && spineBibleSupported(state.campaignBibleId)) {
    const spineState = ensurePyoaSpine(state);
    const legal = spineChoiceLabels(spineState);
    if (isAuthoredPyoaBook(state.campaignBibleId) && legal.length) {
      const authored = legal.slice(0, 6);
      return {
        choices: authored,
        notes: [...notes, 'PYOA authored book — chips only'],
        intentEnums: authored.map((c) => inferIntent(c)),
      };
    }
    const forceEdge = spineForceEdgeAfterDelay(spineState);
    if (legal.length) {
      if (forceEdge) {
        filtered = filtered.filter((c) => !isSpineDelayPad(c));
        notes.push('PYOA spine delay exhausted — force legal edge');
      }
      for (const label of legal) {
        if (isExcludedPadLabel(label, excluded)) continue;
        if (!filtered.some((f) => f.toLowerCase() === label.toLowerCase())) {
          filtered.unshift(label);
          notes.push(`PYOA spine edge: ${label.slice(0, 32)}`);
        }
      }
      // Prefer spine exits; keep at most 2 non-spine pads
      const spineSet = new Set(legal.map((l) => l.toLowerCase()));
      const spineFirst = filtered.filter((c) => spineSet.has(c.toLowerCase()));
      const rest = filtered.filter((c) => !spineSet.has(c.toLowerCase()) && !isSpineDelayPad(c));
      filtered = [...spineFirst, ...rest.slice(0, forceEdge ? 0 : 2)].slice(0, 6);
    } else if (spineState.pyoaSpine?.endingId) {
      filtered = filtered.filter((c) => !isSpineDelayPad(c));
      // 08d — once ending accepted / play ended, never re-offer Accept-ending buy-time.
      const endingDone =
        state.playPhase === 'ended'
        || spineState.pyoaSpine.flags?.endingAccepted === '1';
      if (
        !endingDone &&
        !excluded.has('leave') &&
        !filtered.some((c) => /\b(aftermath|close|end|accept)\b/i.test(c))
      ) {
        filtered.unshift('Accept the ending that follows');
      }
    }
    filtered = filtered.filter((c) => !isExcludedPadLabel(c, excluded));
  }
  // Batch Z Milestone 2 — Z-1: Filter pads by FSM state before finalizing
  // 02i — never refill from raw edgeLabels (those still include starved Travel/Leave)
  // 08d — hard-cull corpse social + topic-exhausted social before pad finalize
  const lastKill = state.sceneFacts?.lastKill;
  const topicForce =
    !!npc && shouldForceNpcStageAdvance(state, npc);
  const preFiltered = (filtered.length
    ? filtered.filter((c) => !isExcludedPadLabel(c, excluded))
    : closedUniverseFallbacks(state, excluded)
  ).filter((c) => {
    if (isLastKillTalkPad(c, lastKill)) {
      notes.push(`08d corpse social cull: ${c.slice(0, 36)}`);
      return false;
    }
    if (
      topicForce
      && npc
      && /\b(ask|talk|speak|listen|press|offer|bargain)\b/i.test(c)
      && (c.toLowerCase().includes(npc.toLowerCase()) || matchesLastKillName(c, lastKill))
    ) {
      notes.push(`08d topic-exhaust social cull: ${c.slice(0, 36)}`);
      return false;
    }
    return true;
  });
  const fsmChoices = filterPadsByFsmState(state, preFiltered, notes);
  let finalChoices = (fsmChoices.length
    ? fsmChoices
    : closedUniverseFallbacks(state, excluded)
  ).filter(
    (c) => !isExcludedPadLabel(c, excluded) && !isLastKillTalkPad(c, lastKill)
  );
  if (!finalChoices.length) {
    finalChoices = closedUniverseFallbacks(state, excluded);
    notes.push('Closed-universe empty-pad refill');
  }
  if (coverCombatLock) {
    finalChoices = finalChoices.filter((c) => !isCombatFamilyPad(c));
  }
  if (!state.activeEncounter) {
    const before = finalChoices.length;
    finalChoices = finalChoices.filter((c) => !isFightMoveChip(c));
    if (finalChoices.length < before) notes.push('No live foe: fight moves dropped');
    if (!finalChoices.length) {
      finalChoices = closedUniverseFallbacks(state, excluded).filter((c) => !isFightMoveChip(c));
    }
  }
  // 08d — after CLEAR / topic exhaust, force Leave/Loot/Travel if social was culled empty of progress
  if (
    lastKill?.name
    && lastKill.outcome === 'victory'
    && lastKill.remains
    && !state.activeEncounter
  ) {
    const hasProgress = finalChoices.some(
      (c) =>
        /\b(loot|leave|travel|walk away|inspect|claim)\b/i.test(c)
        && !isLastKillTalkPad(c, lastKill)
    );
    if (!hasProgress) {
      const forcePads = [
        ...(lastKill.looted ? [] : [`Loot the body of ${lastKill.name}`]),
        'Leave the scene',
        'Inspect the immediate surroundings',
      ].filter((p) => !isExcludedPadLabel(p, excluded));
      finalChoices = [...forcePads, ...finalChoices];
      notes.push('08d post-CLEAR force Leave/Loot');
    }
  }
  if (topicForce && !finalChoices.some((c) => /\b(leave|travel|walk away|loot|inspect)\b/i.test(c))) {
    const force = closedUniverseFallbacks(state, excluded).filter(
      (c) => !/\b(ask|talk|speak|listen|press|offer)\b/i.test(c)
    );
    finalChoices = [...force.slice(0, 2), ...finalChoices];
    notes.push('08d topic-exhaust force Leave/Travel/Inspect');
  }
  if (
    excluded.has('talk')
    && !finalChoices.some((c) => /\binspect\b/i.test(c))
    && !craftPolicy.starveInspect
  ) {
    finalChoices.push('Inspect the immediate surroundings');
    notes.push('Talk-loop world-moving pad');
  }
  // 28f/28g — hub exits. A named hub with no live threat always offers one travel chip, even under the
  // travel yo-yo lock (John, 28g) — the previous place is ranked last as 'Go back' by choiceRanking (28j).
  // Uncleared dungeon hubs come first, then unvisited hubs. At a dungeon hub the way in is offered.
  if (!engaged) {
    const hubs = hubsForBibleId(state.campaignBibleId);
    const hereHub = matchHub(hubs, state.currentLocation);
    const dungeonHubRe = /\b(dungeon|undercroft|crypt|catacombs?|delve)\b/i;
    const cleared = new Set(
      (state.places ?? []).filter((p) => p.arcStatus === 'cleared').map((p) => p.name.toLowerCase())
    );
    const isOpenDungeonHub = (h: { name: string; blurb?: string }) =>
      dungeonHubRe.test(`${h.name} ${h.blurb ?? ''}`) && !cleared.has(h.name.toLowerCase());
    if (hereHub && !state.activeDungeon && isOpenDungeonHub(hereHub)
      && !finalChoices.some((c) => /^enter\b/i.test(c))) {
      // The arrival already stands Jax in the hub, and a card room is not a place a chip names.
      const enter = 'Go inside';
      finalChoices = [...finalChoices.slice(0, 5), enter];
      notes.push(`Dungeon entry chip: ${enter.slice(0, 32)}`);
    }
    if (hereHub && !finalChoices.some((c) => isTravelPad(c) || isLeaveFamilyPad(c))) {
      const visited = new Set(
        (state.places ?? []).filter((p) => p.lastVisitedTurn != null).map((p) => p.name.toLowerCase())
      );
      const rank = (h: { name: string; blurb?: string }) =>
        (isOpenDungeonHub(h) ? 0 : 2) + (visited.has(h.name.toLowerCase()) ? 1 : 0);
      const targets = new Set(hubTravelTargets(state).map((n) => n.toLowerCase()));
      const candidates = hubs
        .filter((h) => h.id !== hereHub.id && targets.has(h.name.toLowerCase()))
        .sort((a, b) => rank(a) - rank(b));
      const exit = candidates[0] ? `Travel toward ${candidates[0].name}` : undefined;
      if (exit) {
        finalChoices = [...finalChoices.slice(0, 5), exit];
        notes.push(`Hub exit chip: ${exit.slice(0, 32)}`);
      }
    }
  }
  // 08c Tag & Trigger — thin bounty pad when worldTags fire (Summoned Pact hub).
  if (!engaged) {
    for (const pad of tagTriggerPads(state)) {
      if (isExcludedPadLabel(pad, excluded)) continue;
      if (!finalChoices.some((c) => c.toLowerCase() === pad.toLowerCase())) {
        finalChoices = [pad, ...finalChoices];
        notes.push(`Tag trigger pad: ${pad.slice(0, 40)}`);
      }
    }
  }
  // 28j — anti-circling rank: quest step / unvisited / unexplored / unmet first, stale loiter rested, 'Go back' last.
  {
    const ranked = rankChoices(state, finalChoices);
    finalChoices = ranked.choices;
    notes.push(...ranked.notes);
  }
  // T10DIR — director owns travel-to-here / ping-pong / no-op replacement / fight cap.
  {
    const recent = (state.circling?.recentPlaces ?? []).map((p) => `Travel toward ${p}`);
    const before = finalChoices;
    finalChoices = applyDirectorChipPolicy(state, finalChoices, {
      recentChips: recent,
      inFight: !!engaged,
      // noOpChip read from directorStall inside applyDirectorChipPolicy (engine-receipt keyed).
    });
    if (finalChoices !== before && finalChoices.length !== before.length) {
      notes.push('Director chip policy');
    }
  }
  // T10RC4 — Extended Travel warn on every move that would marchHours past 8; camp first when high risk.
  {
    const before = finalChoices;
    finalChoices = withMarchWarnPads(state, finalChoices);
    if (finalChoices !== before) notes.push('March warn pads');
  }
  // s83 Root C — a named person here keeps one talk chip; a role chip never stands in for them.
  if (!engaged) {
    const named = keepNamedTalkChip(state, finalChoices, (c) => filterCooldownChoices([c], turn, cooldownMap).filtered.length > 0);
    if (named !== finalChoices) notes.push('Named person talk chip');
    finalChoices = named;
  }
  // 29y — a threat remembered at this place keeps the fight chip on the card.
  if (!engaged && !coverCombatLock) {
    const withThreat = withRememberedThreatChip(state, finalChoices);
    if (withThreat !== finalChoices) notes.push('Remembered threat: fight chip');
    finalChoices = withThreat;
  }
  // T10AD / TT-C1 — sealed-beat graph replace + cooldown must not drop Say/Do free-input
  // into a Travel-only dead end while a present NPC was addressable (round 9g T7).
  // Journey underway and PYOA chips-only keep their exclusive lists.
  if (!isJourneyUnderway(state) && !isPyoaChipsOnly(state)) {
    for (const free of [FREE_INPUT_SAY, FREE_INPUT_DO]) {
      if (finalChoices.some((c) => isFreeInputChip(c) && c.toLowerCase() === free.toLowerCase())) continue;
      finalChoices = [...finalChoices, free];
      notes.push(`Free-input restore: ${free}`);
    }
  }
  // XP-D1 A2 — after director / named-talk / free-input, re-pin quest step into top 3 (litrpg/rpg only).
  {
    const before = finalChoices;
    finalChoices = pinStoryChipInTop(state, finalChoices, 2);
    if (finalChoices !== before && finalChoices.join('|') !== before.join('|')) {
      notes.push('Quest step chip pinned top-3');
    }
  }
  // OPEN7B — crowd-filler-only occupancy is not a talk scene (speech = "not present to answer").
  // Starve those pads and pin Leave/Travel first so the pad-4 slice cannot drop the only move-on.
  // Shared engine (all modes) — different functions from TRAINLOOP3 fight-pad work.
  // Gate move-on on covers done + no open LitRPG Opening Rite: empty speakable is common on
  // page-1 alone / pre-harvest, and Leave must not steal the rite accept pin (gate XPD1OPEN7B).
  if (!engaged) {
    const speakable = [
      ...speakablePresentPeople(peopleHere(state)),
      ...speakablePresentPeople(state.sceneFacts?.present),
      ...realPresentPeople(state.sceneFacts?.present).filter((n) => !isCrowdFillerToken(n)),
    ];
    if (speakable.length === 0) {
      const before = finalChoices.length;
      finalChoices = finalChoices.filter((c) => !isCrowdOnlyTalkPad(c));
      if (finalChoices.length < before) notes.push('OPEN7B: crowd-only talk starved');
      const openingDone = state.openingEstablishment?.complete === true;
      const riteOpen = openingRiteIsOpen(state);
      if (openingDone && !riteOpen) {
        const isMoveOn = (c: string) =>
          isTravelPad(c)
          || isLeaveFamilyPad(c)
          || /^leave(?:\s+the\s+scene)?\b/i.test(c)
          || /^travel\b/i.test(c)
          || /^walk (?:back|on|toward)\b/i.test(c);
        let moveIdx = finalChoices.findIndex(isMoveOn);
        if (moveIdx < 0) {
          finalChoices = ['Leave the scene', ...finalChoices];
          notes.push('OPEN7B: dead crowd scene → Leave the scene');
          moveIdx = 0;
        } else if (moveIdx > 0) {
          const [move] = finalChoices.splice(moveIdx, 1);
          finalChoices = [move!, ...finalChoices];
          notes.push('OPEN7B: pin move-on first');
        }
      }
    }
  }
  // XP-D1 OPEN — LitRPG Opening Rite accept chip first; after OPEN7B so Leave cannot displace it.
  {
    const before = finalChoices;
    finalChoices = pinOpeningRiteChip(state, finalChoices);
    if (finalChoices !== before && finalChoices.join('|') !== before.join('|')) {
      notes.push('Opening Rite chip pinned first');
    }
  }
  // One count owner: finalOptions (free-input stays after scene pads).
  const free = finalChoices.filter((c) => isFreeInputChip(c));
  const scene = finalSceneOptions(
    state,
    finalChoices.filter((c) => !isFreeInputChip(c)),
  );
  finalChoices = [...scene, ...free];
  // Batch Y Milestone 1 — Y-2: Generate intent enums for SNAPSHOT context
  const intentEnums = finalChoices.map((c) => inferIntent(c));
  return {
    choices: finalChoices,
    notes,
    intentEnums,
  };
}
const ROLE_TALK_CHIP =
  /^(?:talk to|speak (?:to|with)|chat with|greet|call out to|ask|offer\b.*?\bto)\s+(?:the|a|an)\s+[a-z]/i;
const TALK_CHIP = /^(?:talk to|speak (?:to|with)|chat with|greet|ask)\b/i;
/**
 * A met named person here whose own topics are not spent keeps one talk chip (from the legal talk
 * edges), and talk chips aimed at a role ("the fence", "a bystander") drop while that person is here.
 */
function keepNamedTalkChip(state: GameState, choices: string[], offerable: (chip: string) => boolean): string[] {
  const people = enumerateGraphEdges(state)
    .filter((e) => e.type === 'talk' && !!e.target && !shouldForceNpcStageAdvance(state, e.target) && !namedTalkTopicSpent(state, e.label))
    .map((e) => ({ name: e.target!, label: e.label }));
  if (!people.length) return choices;
  const kept = choices.filter((c) => !ROLE_TALK_CHIP.test(c.trim()));
  const hasNamed = kept.some(
    (c) => TALK_CHIP.test(c.trim()) && people.some((p) => c.toLowerCase().includes(p.name.toLowerCase()))
  );
  const next = people.find((p) => offerable(p.label));
  if (hasNamed || !next) return kept.length === choices.length ? choices : kept;
  return [...kept.slice(0, 1), next.label, ...kept.slice(1)];
}
export function playerInputGateBlock(
  state: GameState,
  input: string
): { blocked: boolean; message?: string; state: GameState } {
  const gate = checkGateDisposition(state, input);
  if (!gate) return { blocked: false, state };
  const next = recordGateRejection(state, gate.target);
  return { blocked: true, message: gate.message, state: next };
}