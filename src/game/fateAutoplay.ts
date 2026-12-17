

/**
 * Headless Fate autoplay — seedable Fate's Pick + New Game setup.
 * Brief 16: each turn is resolveTurnHeadless (same resolveTurn as live play).
 * Capacity: enableAutoplayTestLab() so Free week-cap never stops the run.
 */
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { clampSystemHousing, isSystemHousingId, rollSystemHousing } from './systemHousing';
import {
  applyAutoPlayerStallRules,
  actionFamily,
  chipProgressScore,
  chipProgressWeights,
  storyChip,
  turnProgress,
} from './choiceRanking';
import { applyRememberedThreatPick } from './placeThreats';




import {
  getCampaignBibleById,
  getCampaignBiblesByEngineMode,
  formatCampaignStoryName,
  type CampaignBible,
} from '@/data/campaigns';


import {
  setTrainLogFileAppend,
  setTrainLogSession,
} from './trainLog';



import {
  enableAutoplayWriter,
  getAutoplayWriterOverride,
  parseAutoplayWriterKind,
  type AutoplayWriterKind,
} from './autoplayWriter';
import { rowProvenance, TRAINING_SEATS, type RowProvenance, type TrainingSeat } from './modelIds';


import { seedStateFromCampaignBible, applyCampaignCharacter } from './campaignSeed';
import { ensureCampaignContract } from './campaignContract';


import { FREE_INPUT_DO, FREE_INPUT_SAY } from './sceneAffordances';
import {
  consecutiveTravelFamilyPicks,
  isTravelFamilyChip,
  pickFromFourSlots,
  shouldSkipFourSlot,
} from './fourSlotPads';
import { isCrowdFillerToken, speakablePresentPeople } from './chromeAuthority';
import { createDefaultSettings, createInitialState, fitKitToHousing } from './defaults';
/** AI agent goal modes for guided autoplay. */
export type AiAgentMode = 'default' | 'maxlevel' | 'storyfollower' | 'completionist';

import { fatePickPool, mulberry32, pickWeightedChoice, type Rng } from './fatePick';
import { systemPromptPad } from './rules/abilityPoints';
import { classOfferPad, settleCreationClass } from './rules/characterClass';
import { formatTabletopSheet, seedNumber } from './tabletop/characterBuild';
import { autoTabletopCreation, creationRecord } from './tabletop/creationFlow';
import { seedWorldLedgerFactions } from './factionStandings';
import {
  LAUNCH_GM_PERSONALITY_IDS,
  LAUNCH_LITRPG_SYSTEM_PERSONALITY_IDS,
  isGmVoiceProfileId,
  resolveLitrpgSystemPersonality,
  resolvePyoaGmPersonality,
  resolveRpgGmPersonality,
  resolveTabletopGmPersonality,
  type GmPersonalityId,
  type SystemPersonalityId,
} from './gmVoiceProfile';
import { withUpdatedHookArc } from './hookArc';

import { readWellbeing } from './wellbeing';





import {
  ensureSealedOpeningBag,
  isAloneArrivalPick,
  pendingRequiredCovers,
  resolveOpeningHookPick,
  resolveOpeningMode,
  resolveOpeningPrompts,
  resolveOpeningRegistrar,
  seedCoverAnswers,
  ensureStarterLookCharacter,
  withOpeningPadChips,
} from './openingEstablishment';

import { applyCommittedNarrative, seedOpeningSceneFacts } from './sceneFacts';
import { seedHookLockFromPickedHook } from './hookLock';
import {
  ensurePyoaSpine,
  initUmbraSpine,
  isAuthoredPyoaBook,
  spineChoiceLabels,
  authoredStartPage,
} from './pyoaSpine';
import { seedStoryPlaces } from './storyDataBoundary';
import {
  seedOutdoorHubPlaces,
  hubsForBible,
  hubLinkedQuestCount,
  mergeHubLandmarks,
  visitedHubLandmarkNames,
} from './outdoorHubs';
import { ensurePlaceOnMap } from './placeRegistry';
import { resolvePlayAreaMap } from './mapEngine';
import { cameraAllowsInteriorMap } from './travelAuthority';
import { placeVessel } from './vesselPlace';
import { previewDungeonCard } from './dungeonCard';



import {
  placeQuestGivers,
  seedOpeningCastLocations,
} from './npcRecords';
import { starterArrival } from './questGiver';

import { seedWorldMapPlaces } from './worldMapAuthority';







import {
  countRunReceipts,
  type ReceiptCounts,
} from './receiptTelemetry';
import type { RunManifest } from './runManifest';
import { BUILD_ID, BUILD_STAMP } from './runManifest';



import { characterXpGainBetween } from './characterXp';















import {
  classifyResponsePath,
  tallyResponsePaths,
  type ResponsePath,
  type WriterOutcome,
} from './talkEnvelope';



import {
  ensureOpeningRite,
  openingRiteAcceptChip,
  pickQuestProfileChoice,
} from './openingRite';


import { hashCanonicalState } from './replayHash';
import { validateEvalRun, type EvalHarnessResult } from './evalHarness';

import {
  isGatherPad,
  isHuntPad,
  isHurtHp,
  isOutdoorRestPad,
  SEEK_FIGHT_CHIP,
} from './rules/wildlifeConfig';


/** Chip-pick profile: random (default), quest (pinned rite / A2 chip), hunt-gather (XP-D1 OPEN5 wilds loop). */
export type FatePlayerProfile = 'random' | 'quest' | 'hunt-gather';

import {
  beatFingerprint,
  beatSimilarity,
} from './beatFingerprint';


import {
  buildPlayTranscript,
  buildStoryReviewExport,
  buildNarrationOnlyStoryExport,
  resolveOfferedChoices,
  withOfferedChoices,
} from './playTranscript';
import { peopleHere } from './chipLegality';
import { withLitrpgSystemWindow } from './litrpgSystemWindow';






import { isDying } from './tabletop/roundFight';





import { shapeLiveTurnPad } from './playerOptions';
import { resolveTurnHeadless } from './resolveTurn';



import { chipWouldMarch } from './travelJourney';
import {
  AUTO_CAMP_EXHAUSTION,
  autoplayMayConfirmPushOn,
  mapPushOnIntent,
  pushOnChoiceSet,
  pushOnConfirmFacts,
} from './rules/pushOnChoice';
import { readabilityGatePass } from './readabilityGate';
import { checkPlayerTurn, type TurnCheck, type TurnCheckKind } from './turnCheck';
import { checkTurnInvariants, type InvariantViolation } from './invariants/turnInvariants';


import { revealLocalStarterQuest } from './questPlay';
import { hookCtxFromState, withMatchedLitRpgSpine } from '@/data/quests/litrpgMainSpines';



import {
  disableAutoplayTestLab,
  enableAutoplayTestLab,
  type HostedAiTier,
} from './testLab';
import type { EngineMode, GameState, LogEntry, Settings } from './types';
export type { EngineMode };

import { emptyWorldLedger } from './worldSim';
import { storyStartTextTurnsForTier } from './capacityLedger';
import { setActiveSubscriptionTier } from './subscriptionTiers';

export type FateMode = 'fate' | 'first-pad';
export type FateAutoplayCliOpts = {
  turns: number;
  seed: number;
  bibleId: string;
  /** LitRPG systemPersonality or gmPersonality for other modes. */
  personality: string;
  /** 28b — `--inputs "a|b|c"` scripted player lines (blank = normal pick). */
  inputs?: string[];
  /** `--route <place>` — from turn 2, travel toward this place until arrived, then normal picks. */
  routeTo?: string;
  /** `--typed-mix <0-100>` - percent of turns whose input is written by a cheap AI player model (rest = chip picks). */
  typedMix?: number;
  /** `--typed-model <id>` - OpenRouter model for the typed player. */
  typedModel?: string;
  /** `--typed-source <dir>` - file hand-off for typed lines (no model call). */
  typedSource?: string;
  engineMode?: EngineMode;
  aiTier: HostedAiTier;
  mode: FateMode;
  aiAgentMode?: AiAgentMode;
  /** XP-D1 OPEN — `random` (default) or `quest` (prefer pinned rite / A2 story chip). */
  playerProfile?: FatePlayerProfile;
  dryRun: boolean;
  matrix: boolean;
  /** Balanced matrix: 10 per test mode (LitRPG / tabletop / RPG). */
  matrix40: boolean;
  /** Cap matrix combos (0 = no cap). */
  matrixLimit: number;
  /**
   * ~7h StoryForge night @ observed matrix-40×100 pace (~1.6s p50, ~2070 turns/h):
   * 3×500 AI-agent spines + 3× matrix-40×100 ≈ 13,500 turns (~6.5h).
   */
  nightStoryforge: boolean;
  /** 4 engine modes × 3 AI agents × turns (default 300) → 4 mode Gemini packs + telemetry. */
  modesAgents300: boolean;
  /** Run only the 27w worst cell per mode (4 runs under --modes-agents-300). */
  worstCellsOnly?: boolean;
  /** Run only the 29b alternate-flagship cell per mode (4 runs under --modes-agents-300). */
  altCellsOnly?: boolean;
  /** Regenerate mode Gemini packs from an existing batch (no re-run). */
  splitModesGemini?: boolean;
  /** Also write optional combined 12-run Gemini file (default off). */
  combinedGemini?: boolean;
  /** Resume an existing modes-agents batch folder (skip completed cells). */
  resumeDir?: string;
  resumeFrom?: string;
  /** Batch folder for --split-modes-gemini. */
  batchDir?: string;
  outRoot: string;
  characterName: string;
  /** GM writer: default (hosted Free via edge), or flash-lite / openrouter / gateway (all OpenRouter). */
  writer?: AutoplayWriterKind;
  /** `--writer-model <provider/model>` — OpenRouter model id; default Flash Lite. */
  writerModel?: string;
};
export type MatrixCombo = {
  engineMode: EngineMode;
  bibleId: string;
  bibleTitle: string;
  personalityId: string;
  seed: number;
};
export type TurnTelemetry = {
  turn: number;
  startedAt: string;
  endedAt: string;
  durationMs: number;
  bibleId: string;
  engineMode?: EngineMode;
  personalityId: string;
  seed: number;
  fatePick: string;
  offeredChoices: string[];
  offeredChoiceIds: string[];
  /** q43-OCD — offered-chip record (label, actionId, kind, cooldownReturn) for cooldown / OPT-7. */
  offeredChips?: Array<{
    label: string;
    actionId: string;
    kind: string;
    cooldownReturn?: boolean;
  }>;
  playerInput: string;
  gmText: string;
  systemLog: string[];
  questUnlocks: string[];
  itemsEquipped: string[];
  itemsUsed: string[];
  xpGained?: number;
  level?: number;
  characterXp?: number;
  xpToNext?: number;
  /** OPEN7 addendum — HP snapshot after the turn (for T50 death reports). */
  hp?: number;
  maxHp?: number;
  /** XP-D1 OPEN3 — Check System chip (outside scene pads); free open, no turn cost. */
  checkSystemOffered?: boolean;
  checkSystemOpened?: boolean;
  unopenedSystemNotices?: number;
  /** 28b — every stored place card (hub revisit check: a card is built once, reused on return). */
  placeCards?: Array<{ name: string; cardBuiltTurn?: number; description?: string; exits?: string[] }>;
  loopFlags: { officialCount: number; atmosphereRepeat: boolean; strangerCount: number };
  error?: string;
  failKind?: string;
  transportRetries: number;
  /** Gateway DNS ENOTFOUND — harness pauses / aborts cell. */
  dnsFailure?: boolean;
  repairNote?: string;
  dryRun?: boolean;
  receiptCounts?: ReceiptCounts;
  arcStatusReceipts?: string[];
  /** 29z1 — turnProgress for this turn (loop stop + thumbs no-progress count). */
  progress?: boolean;
  progressReasons?: string[];
  /** 29z2 — tester check: P0 (ghost/impossible chip, ignored action, open-ground interior, unset quest place) + thumbs-down. */
  turnCheck?: TurnCheck;
  /** q76c — checkTurnInvariants hits this turn (also merged into turnCheck.p0 / .down). */
  turnInvariants?: InvariantViolation[];
  sealedManifestHash?: string;
  replayHash?: string;
  renderFallbackUsed?: boolean;
  snapshotGist?: import('./openingPointerCard').SnapshotGist;
  /** 08c Free MUD — optional flavor quote + receipt lines for scoring. */
  presentation?: 'mud-receipt' | 'standard';
  flavorQuote?: string;
  receiptLines?: string[];
  /** 12f — A page1 / B cover / C hall / D Silent / E callGm */
  responsePath?: ResponsePath;
  /** 12f — E only: first accept, quality retry, or stitch/render fallback */
  writerOutcome?: WriterOutcome;
  /** Lap 13 — the sentences the commit gate rejected, their reasons, and the engine fact. */
  rejectedWriterText?: string;
  rejectedReason?: string;
  /** Lap 13 — each rejected sentence and its one repair (a `bug` means the repair failed). */
  sentenceRepairs?: import('./writerTurn').SentenceRepair[];
  /** Lap 37 — a talk turn's missing quoted answer and its one repair request. */
  answerRepair?: import('./writerTurn').SentenceRepair;
  /** The engine settled a fight the first draft left out: how the beat was made whole. */
  fightRetry?: 'retried' | 'added' | 'painted';
  draftRetry?: 'retried' | 'painted';
  /** RC-R1 — fight outcome shown once on the engine combat-log channel (not in prose). */
  outcomeShown?: 'engine';
  /** A whole-beat warden block (unresolved / collage): logged, the draft stays. */
  blockedPaintReason?: string;
  engineFact?: string;
  /** Open quests the writer must not read out (the fact checker's step-leak list when the packet hides them). */
  openQuests?: Array<{ title: string; step: string }>;
  /** 28g — diagnostics: raw writer reply (first 600 chars), token line verdicts, accept path. */
  writerRawHead?: string;
  /** Full raw writer reply, so a draft-vs-final check can see every line. */
  writerRaw?: string;
  /** Text after each post-writer step that changed it (render first, final last). */
  stageTrace?: { stage: string; text: string }[];
  tokenVerdicts?: string[];
  tokenPath?: string;
  retryTokenVerdicts?: string[];
  /** 28l — writer HTTP calls this turn (incl. transport retries) and ms spent in them. */
  writerCalls?: number;
  writerMs?: number;
  /** 28l — code-found problems on the first draft, and whether a stitch/canned line was painted. */
  draftProblems?: string[];
  /** 29z9 — who / want / where: code added the addressee's own line, or found no real line to add (logged, not marked). */
  spokenLine?: import('./spokenAnswer').SpokenAnswer;
  stitchedLine?: boolean;
  /** 28l — raw writer issues on the committed beat (training signal; see `writerTurnIssues`). */
  writerIssues?: string[];
  wardenNotes?: string[];
  /** 28w — provider-reported token use summed over this turn's model calls (null = not reported). */
  writerUsage?: import('./gmProxy').TurnWriterUsageWithCost;
  /** Typed-input mix: how this turn's input was made (chip pick, typed, odd) and the player-model call it cost. */
  typedPlayer?: Record<string, unknown>;
  /**
   * M1 — full structured TurnLog (stable shape for orders 7 / 10B). Also mirrored on turns.jsonl.
   * No DB table.
   */
  turnLog?: import('./turnLog').TurnLog;
} & Partial<RowProvenance>;
export type RunSummary = {
  runId: string;
  bibleId: string;
  bibleTitle: string;
  engineMode: EngineMode;
  personalityId: string;
  seed: number;
  requestedTurns: number;
  completedTurns: number;
  dryRun: boolean;
  aiTier: HostedAiTier;
  aiAgentMode?: AiAgentMode;
  playerProfile?: FatePlayerProfile;
  startedAt: string;
  endedAt: string;
  errorCount: number;
  timeoutCount: number;
  transportRetryCount: number;
  latencyMs: { p50: number; p95: number; mean: number };
  issueTurns: Array<{ turn: number; error?: string; failKind?: string }>;
  outDir: string;
  runManifest?: RunManifest;
  receiptTotals?: ReceiptCounts;
  evalHarness?: EvalHarnessResult;
  finalReplayHash?: string;
  /** OPEN7 addendum — Fight: DEFEAT / lifeline count for the T50 report. */
  deathCount?: number;
  readabilityGate?: {
    pass: boolean;
    p0Count: number;
    p1Count?: number;
    violations: Array<{ kind: string; turn: number; quote: string }>;
  };
  /** 12f — A–E share + E accept/retry/fallback */
  pathCounts?: ReturnType<typeof tallyResponsePaths>;
};
function uid(): string {
  return globalThis.crypto?.randomUUID?.() ?? `t-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}
function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx] ?? 0;
}
function latencyStats(ms: number[]): { p50: number; p95: number; mean: number } {
  if (!ms.length) return { p50: 0, p95: 0, mean: 0 };
  const sorted = [...ms].sort((a, b) => a - b);
  const mean = Math.round(ms.reduce((a, b) => a + b, 0) / ms.length);
  return { p50: percentile(sorted, 50), p95: percentile(sorted, 95), mean };
}
export function isBlankCanvasBible(id: string): boolean {
  return id.startsWith('blank-canvas');
}
/** PYOA books are unfinished: never tested. Only these modes run in harnesses. */
export const TEST_ENGINE_MODES: readonly EngineMode[] = ['litrpg', 'dnd', 'rpg'];
export const DEFAULT_TEST_BIBLE_BY_MODE: Readonly<Record<string, string>> = {
  litrpg: 'summoned-pact',
  dnd: 'cursed-keep',
  rpg: 'salt-road-heist',
};
/** `--game-mode` value → engine mode (tabletop = dnd). Null for PYOA / unknown. */
export function parseTestGameMode(raw: string): EngineMode | null {
  const v = raw.trim().toLowerCase();
  if (v === 'litrpg') return 'litrpg';
  if (v === 'tabletop' || v === 'dnd') return 'dnd';
  if (v === 'rpg' || v === 'story-rpg') return 'rpg';
  return null;
}
/** True for any bible that plays as PYOA (its engine mode is pyoa, e.g. Thornferry Road). */
export function isTestExcludedBible(id: string): boolean {
  const bible = getCampaignBibleById(id);
  return !bible || bible.engineMode === 'pyoa';
}
function testableBibles(engineMode: EngineMode): CampaignBible[] {
  return getCampaignBiblesByEngineMode(engineMode).filter(
    (b) => !isBlankCanvasBible(b.id) && !isTestExcludedBible(b.id)
  );
}
/** Launch matrix: mode × ready premade (skip blank) × Launch narrator (full cartesian). */
export function enumerateLaunchMatrix(baseSeed = 1): MatrixCombo[] {
  const combos: MatrixCombo[] = [];
  let i = 0;
  for (const engineMode of TEST_ENGINE_MODES) {
    const bibles = testableBibles(engineMode);
    const personalities =
      engineMode === 'litrpg'
        ? LAUNCH_LITRPG_SYSTEM_PERSONALITY_IDS
        : LAUNCH_GM_PERSONALITY_IDS;
    for (const bible of bibles) {
      for (const personalityId of personalities) {
        combos.push({
          engineMode,
          bibleId: bible.id,
          bibleTitle: bible.title,
          personalityId,
          seed: baseSeed + i,
        });
        i += 1;
      }
    }
  }
  return combos;
}
/**
 * One cell per ready premade (skip blank): first Launch narrator for that mode.
 * Used by auto-improve curriculum so we cover every bible without full cartesian.
 */
export function enumeratePremadesOnce(baseSeed = 1): MatrixCombo[] {
  const combos: MatrixCombo[] = [];
  let i = 0;
  for (const engineMode of TEST_ENGINE_MODES) {
    const bibles = testableBibles(engineMode);
    const personalities =
      engineMode === 'litrpg'
        ? LAUNCH_LITRPG_SYSTEM_PERSONALITY_IDS
        : LAUNCH_GM_PERSONALITY_IDS;
    const personalityId = personalities[0]!;
    for (const bible of bibles) {
      combos.push({
        engineMode,
        bibleId: bible.id,
        bibleTitle: bible.title,
        personalityId,
        seed: baseSeed + i,
      });
      i += 1;
    }
  }
  return combos;
}
/**
 * Balanced matrix: 10 per test mode (LitRPG / tabletop / RPG); PYOA is never tested.
 * Every premade at least once when count ≤ 10; extras cycle narrator + seed.
 * Modes with more than 10 ready premades use the first 10; the rest are deferred (listed in notes).
 */
export function buildBalancedMatrix40(baseSeed = 1): {
  combos: MatrixCombo[];
  deferred: Array<{ engineMode: EngineMode; bibleId: string; bibleTitle: string }>;
  notes: string[];
} {
  const perMode = 10;
  const combos: MatrixCombo[] = [];
  const deferred: Array<{ engineMode: EngineMode; bibleId: string; bibleTitle: string }> = [];
  const notes: string[] = [];
  let slot = 0;
  for (const engineMode of TEST_ENGINE_MODES) {
    const all = testableBibles(engineMode);
    const personalities =
      engineMode === 'litrpg'
        ? LAUNCH_LITRPG_SYSTEM_PERSONALITY_IDS
        : LAUNCH_GM_PERSONALITY_IDS;
    let chosen = all;
    if (all.length > perMode) {
      chosen = all.slice(0, perMode);
      for (const b of all.slice(perMode)) {
        deferred.push({ engineMode, bibleId: b.id, bibleTitle: b.title });
      }
      notes.push(
        `${engineMode}: ${all.length} premades → using first ${perMode}; deferred: ${deferred
          .filter((d) => d.engineMode === engineMode)
          .map((d) => d.bibleId)
          .join(', ')}`
      );
    }
    for (let i = 0; i < perMode; i++) {
      const bible = chosen[i % chosen.length]!;
      const personalityId = personalities[i % personalities.length]!;
      combos.push({
        engineMode,
        bibleId: bible.id,
        bibleTitle: bible.title,
        personalityId,
        seed: baseSeed + slot,
      });
      slot += 1;
    }
    if (all.length < perMode) {
      notes.push(
        `${engineMode}: ${all.length} premades → ${perMode} runs (extras cycle narrator/seed on repeated premades)`
      );
    } else if (all.length === perMode) {
      notes.push(`${engineMode}: ${all.length} premades × cycled narrators = ${perMode} runs`);
    }
  }
  return { combos, deferred, notes };
}
export function matrixBudgetLines(turnsPerRun: number, comboCount?: number): string[] {
  const full = enumerateLaunchMatrix();
  const n = comboCount ?? full.length;
  const byMode = new Map<EngineMode, number>();
  for (const c of full) {
    byMode.set(c.engineMode, (byMode.get(c.engineMode) ?? 0) + 1);
  }
  const runs12hOptimistic = Math.floor((12 * 60) / Math.max(1, (turnsPerRun * 45) / 60));
  const runs12hPessimistic = Math.floor((12 * 60) / Math.max(1, (turnsPerRun * 75) / 60));
  const m40 = buildBalancedMatrix40();
  const m40Min = Math.round((m40.combos.length * turnsPerRun * 45) / 60);
  const m40Max = Math.round((m40.combos.length * turnsPerRun * 75) / 60);
  return [
    `Full Launch cartesian: ${full.length} combos (mode × premade × narrator; blank skipped).`,
    ...[...byMode.entries()].map(([m, c]) => `  - ${m}: ${c}`),
    `At N=${turnsPerRun}: full cartesian ≈ ${Math.round((n * turnsPerRun * 45) / 60)}–${Math.round((n * turnsPerRun * 75) / 60)} min.`,
    `Balanced matrix-40: ${m40.combos.length} runs → ≈ ${m40Min}–${m40Max} min (~${(m40Min / 60).toFixed(1)}–${(m40Max / 60).toFixed(1)} h) at 45–75s/turn.`,
    `12h sequential ≈ ${runs12hPessimistic}–${runs12hOptimistic} runs of N=${turnsPerRun}.`,
    ...m40.notes.map((line) => `  note: ${line}`),
  ];
}
function resolvePersonalities(
  engineMode: EngineMode,
  personalityRaw: string
): { systemPersonality?: SystemPersonalityId; gmPersonality?: GmPersonalityId; personalityId: string } {
  if (engineMode === 'litrpg') {
    const id = resolveLitrpgSystemPersonality(personalityRaw);
    return { systemPersonality: id, personalityId: id };
  }
  if (engineMode === 'dnd') {
    const id = resolveTabletopGmPersonality(personalityRaw);
    return { gmPersonality: id, personalityId: id };
  }
  if (engineMode === 'rpg') {
    const id = resolveRpgGmPersonality(personalityRaw);
    return { gmPersonality: id, personalityId: id };
  }
  const id = resolvePyoaGmPersonality(personalityRaw);
  return { gmPersonality: id, personalityId: id };
}
export function buildNewGameState(opts: {
  bibleId: string;
  characterName: string;
  seed: number;
  personality: string;
  engineMode?: EngineMode;
  /** Tabletop: walk the inn-book creation pages with seeded picks. Off for runs recorded before creation. */
  tabletopCreation?: boolean;
}): { state: GameState; bible: CampaignBible; personalityId: string } {
  const bible = getCampaignBibleById(opts.bibleId);
  if (!bible) throw new Error(`Unknown bible id: ${opts.bibleId}`);
  if (isBlankCanvasBible(bible.id)) {
    throw new Error(`Blank canvas ${bible.id} is skipped for autoplay — pick a ready premade.`);
  }
  const engineMode = opts.engineMode ?? bible.engineMode;
  const voices = resolvePersonalities(engineMode, opts.personality);
  const storyName = formatCampaignStoryName(bible.title);
  const base = createInitialState(storyName, engineMode, bible.archetype, String(opts.seed));
  let systemHousing: GameState['systemHousing'] = undefined;
  if (engineMode === 'litrpg') {
    const rolled = rollSystemHousing(String(opts.seed));
    const pin = process.env.SGM_AUTOPLAY_HOUSING;
    systemHousing = isSystemHousingId(pin)
      ? clampSystemHousing({ housing: pin, parts: rolled.parts })
      : rolled;
  }
  // Force deterministic seed string for opening hook pick
  const seededBase: GameState = {
    ...base,
    seed: String(opts.seed),
    saveId: `fate-${opts.seed}-${bible.id}-${Date.now()}`,
    systemHousing,
  };
  const seeded = fitKitToHousing(seedStateFromCampaignBible(seededBase, bible));
  const namedSeeded = { ...seeded, storyName };
  const mergedCharacter = ensureStarterLookCharacter(
    applyCampaignCharacter(
      { ...namedSeeded.character, name: opts.characterName || 'Jax' },
      bible
    )
  );
  const openingMode = resolveOpeningMode(bible, engineMode);
  const openingPromptsRaw = resolveOpeningPrompts(bible, engineMode, bible.archetype);
  const registrar = resolveOpeningRegistrar(bible, engineMode, bible.archetype);
  const picked = resolveOpeningHookPick(bible, namedSeeded.seed);
  const coverAnswers = {
    ...seedCoverAnswers(bible, mergedCharacter, picked?.location),
    name: mergedCharacter.name,
  };
  const aloneArrival = isAloneArrivalPick(picked);
  const openingPrompts = openingPromptsRaw;
  // Auto-complete covers so Fate is never blocked on name/look chips.
  const pendingCovers = pendingRequiredCovers(openingPrompts, mergedCharacter, openingMode, coverAnswers);
  for (const p of pendingCovers) {
    if (p.kind === 'name') coverAnswers.name = mergedCharacter.name;
    if (p.kind === 'location') {
      coverAnswers.where = coverAnswers.where || picked?.location || bible.startingLocation || 'Here';
    }
    if (p.kind === 'appearance') {
      coverAnswers.look = coverAnswers.look || 'everyday street clothes, tired eyes';
      coverAnswers.wear = coverAnswers.wear || coverAnswers.look;
    }
    if (p.kind === 'kit') {
      coverAnswers.kit = coverAnswers.kit || 'street clothes';
    }
  }
  const honeymoon = storyStartTextTurnsForTier('free');
  const rawNewState: GameState = {
    ...namedSeeded,
    character: mergedCharacter,
    currentLocation:
      picked?.location
      || coverAnswers.where
      || bible.startingLocation
      || namedSeeded.currentLocation,
    currentCoordinates: { q: 0, r: 0, tier: 2, z: 0 },
    choices: [],
    log: [],
    worldLedger: seedWorldLedgerFactions(emptyWorldLedger(), bible),
    places: seedStoryPlaces(
      seedWorldMapPlaces(
        seedOutdoorHubPlaces([], bible, namedSeeded.worldAtlas),
        namedSeeded.worldAtlas,
        { seed: namedSeeded.seed, authoredQuestCount: (s) => hubLinkedQuestCount(bible, s) }
      ),
      bible,
      hubsForBible(bible).length > 0
    ),
    sandboxAwardKeys: [],
    mapFocusPlace: null,
    pendingGeneratedOpening: false,
    storyStartTextTurnsRemaining: honeymoon,
    pyoaSpine: bible.id === 'umbra-protocol' ? initUmbraSpine() : namedSeeded.pyoaSpine,
    openingEstablishment: {
      pending: [],
      answers: coverAnswers,
      complete: true,
      registrar,
      sceneWritten: true,
      mode: openingMode,
      pickedHook: picked?.text,
      pickedHookId: picked?.location
        ? picked.location.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48)
        : undefined,
      pickedHookFallback: picked?.page1 || picked?.fallback,
      aloneArrival,
      hookLock: seedHookLockFromPickedHook(picked?.text, picked?.fallback, 0),
      castNpcIds: picked?.castNpcIds ?? [],
      ...(picked?.card ? { card: picked.card } : {}),
    },
    gmPersonality: voices.gmPersonality,
    systemPersonality: voices.systemPersonality,
  };
  const sealed = ensureSealedOpeningBag(settleCreationClass(rawNewState), openingPromptsRaw);
  const state = withUpdatedHookArc(
    ensureCampaignContract(
      {
        ...sealed,
        quests: revealLocalStarterQuest(
          sealed.quests ?? [],
          withMatchedLitRpgSpine(bible.starterQuests ?? [], hookCtxFromState({
            ...sealed,
            campaignBibleId: bible.id,
          })),
          { ...starterArrival({ ...sealed, campaignBibleId: bible.id }), alone: aloneArrival }
        ),
        recentBeatFingerprints: [],
        stateTxLog: [],
      },
      bible
    )
  );
  const placed = placeQuestGivers(seedOpeningCastLocations(state));
  const withRite = ensureOpeningRite(placed);
  const built = engineMode === 'dnd' && opts.tabletopCreation
    ? autoTabletopCreation(withRite, mulberry32(seedNumber(`tt-fate:${opts.seed}`)))
    : withRite;
  return { state: built, bible, personalityId: voices.personalityId };
}
export function stampOpening(state: GameState): GameState {
  // q50-MAP2 — opening HERE on the place record with hub-graph exits (no atlas / discovered write).
  state = ensureOpeningRite(ensurePlaceOnMap(state, state.currentLocation));
  const text = isAuthoredPyoaBook(state.campaignBibleId)
    ? authoredStartPage().trim()
    : (state.openingEstablishment?.pickedHookFallback?.trim()
      || state.openingEstablishment?.pickedHook?.trim()
      || '');
  const seeded = seedOpeningSceneFacts({ ...state, turn: 1 });
  const facts = applyCommittedNarrative({ ...state, sceneFacts: seeded, turn: 1 }, text, 1);
  const gmBase: LogEntry = {
    id: uid(),
    turn: 0,
    role: 'gm',
    content: text,
    timestamp: Date.now(),
    systemLog: state.engineMode === 'dnd' ? formatTabletopSheet(state) : [],
  };
  const withChoices = {
    ...state,
    turn: 0,
    log: [gmBase],
    choices: [],
  };
  const gm = withLitrpgSystemWindow(withOfferedChoices(gmBase, withChoices), state);
  const authoredChips = isAuthoredPyoaBook(state.campaignBibleId)
    ? spineChoiceLabels(ensurePyoaSpine(state))
    : null;
  const labels = authoredChips ?? gm.offeredChoices ?? resolveOfferedChoices(withChoices);
  const next: GameState = {
    ...withChoices,
    turn: 1,
    sceneFacts: facts,
    log: [gm],
    choices: labels,
  };
  // Brief 57 — bind action ids onto the opening pad without four-slot reshape (keeps Search/Look).
  const opened = withOpeningPadChips(next, labels);
  // D-123 / briefs 106+108 — the opening scene already has a map for HERE (street or interior).
  // resolveTurn only built activeDungeon after the first pick, so turn 1 showed map none.
  const here = (opened.currentLocation ?? '').trim();
  if (!here || opened.activeDungeon) return opened;
  const landmarks = mergeHubLandmarks([], opened, here);
  const areaMap = resolvePlayAreaMap(
    null,
    here,
    landmarks,
    opened.currentCoordinates,
    opened.seed || opened.saveId || 'opening',
    {
      visitedLandmarkNames: visitedHubLandmarkNames(opened),
      allowInterior: cameraAllowsInteriorMap(opened),
      underground: (site) => previewDungeonCard(opened, site),
      vessel: placeVessel(opened, here),
    },
  );
  return areaMap ? { ...opened, activeDungeon: areaMap } : opened;
}
/** Extract quest unlocks from this turn by comparing quest arrays. */
function extractQuestUnlocksFromTurn(prev: GameState, next: GameState): string[] {
  const prevIds = new Set((prev.quests ?? []).filter(q => q.revealed).map(q => q.id));
  const unlocked = (next.quests ?? [])
    .filter(q => q.revealed && !prevIds.has(q.id))
    .map(q => q.name);
  return unlocked;
}
/** Extract items equipped this turn by comparing equipped slots. */
function extractEquippedItems(prev: GameState, next: GameState): string[] {
  const prevEquipped = new Set(
    (prev.inventory ?? []).filter(i => i.equipped).map(i => i.name)
  );
  const equipped = (next.inventory ?? [])
    .filter(i => i.equipped && !prevEquipped.has(i.name))
    .map(i => i.name);
  return equipped;
}
/** Extract items used/consumed this turn by comparing inventory counts. */
function extractUsedItems(prev: GameState, next: GameState): string[] {
  const prevCounts = new Map<string, number>();
  for (const item of prev.inventory ?? []) {
    prevCounts.set(item.name, (prevCounts.get(item.name) ?? 0) + (item.quantity ?? 1));
  }
  const used: string[] = [];
  const nextCounts = new Map<string, number>();
  for (const item of next.inventory ?? []) {
    nextCounts.set(item.name, (nextCounts.get(item.name) ?? 0) + (item.quantity ?? 1));
  }
  for (const [name, prevCount] of prevCounts) {
    const nextCount = nextCounts.get(name) ?? 0;
    if (nextCount < prevCount) {
      used.push(name);
    }
  }
  return used;
}
/** Detect loop/stuck patterns for StoryForge filtering. */
function detectLoopFlags(gmText: string, state: GameState): {
  officialCount: number;
  atmosphereRepeat: boolean;
  strangerCount: number;
} {
  const officialCount = (gmText.match(/\bthe official\b/gi) || []).length;
  const strangerCount = (gmText.match(/\bthe stranger\b/gi) || []).length;
  const recent = state.recentBeatFingerprints ?? [];
  const fp = beatFingerprint(gmText);
  const atmosphereRepeat = recent.length > 0 && recent.slice(-3).some((r) => beatSimilarity(fp, r) >= 0.72);
  return { officialCount, atmosphereRepeat, strangerCount };
}
/** Free-input chips (Say something / Do something else) open the text box in the app; a chip pick never sends their label as the move (typed lines come from --typed-mix). */
function chipsOnly(offered: string[]): string[] {
  const strip = (s: string) => s.trim().replace(/[.\u2026\s]+$/u, '').toLowerCase();
  const free = new Set([FREE_INPUT_SAY, FREE_INPUT_DO].map(strip));
  const rest = offered.filter((c) => !free.has(strip(c)));
  return rest.length ? rest : offered;
}
/** Smart choice picker based on AI agent goals. */
function pickGoalOrientedChoice(
  offered: string[],
  state: GameState,
  mode: AiAgentMode,
  rng: Rng
): string {
  // 28o — default play prefers chips that move the game on (unexplored exits, quest step), same scores as the chip rank.
  if (mode === 'default' || offered.length === 0) {
    return pickWeightedChoice(offered, chipProgressWeights(state, offered), rng);
  }
  // Score each choice based on the agent's goal
  const scored = offered.map((choice, index) => {
    let score = 0;
    const lower = choice.toLowerCase();
    if (mode === 'maxlevel') {
      // Prefer combat, explore, quest, travel (XP drip), vendor
      if (/\b(?:fight|attack|engage|battle|challenge|strike|defend)\b/i.test(choice)) score += 8;
      if (/\b(?:accept|take on|pursue|resume).*quest|quest focus|pact work\b/i.test(choice)) score += 6;
      if (/\b(?:travel toward|travel to|return to)\b/i.test(choice)) score += 5;
      if (/\b(?:explore|search|investigate|scout|map)\b/i.test(choice)) score += 4;
      if (/\b(?:ask|talk|speak|inquire)\b/i.test(choice)) score += 3;
      if (/\b(?:browse|prices|wares|junk|fence|vendor|stall)\b/i.test(choice)) score += 3;
      if (/\b(?:walk the battlement|listen from a corner|watch the gate queue)\b/i.test(choice)) score -= 4;
      if (/\b(?:rest|wait|idle|look around)\b/i.test(choice)) score -= 5;
    } else if (mode === 'storyfollower') {
      // Prefer main quest, dialogue, and story beats
      if (/\b(?:main|primary|quest focus|pact|resume)\b/i.test(choice)) score += 7;
      if (/\b(?:talk|speak|ask|tell|inquire)\b/i.test(choice)) score += 5;
      if (/\b(?:continue|proceed|follow|accept)\b/i.test(choice)) score += 3;
      if (/\b(?:travel toward|travel to)\b/i.test(choice)) score += 2;
      if (/\b(?:walk the battlement|browse the nearest stall)\b/i.test(choice)) score -= 3;
      const mainQuest = (state.quests ?? []).find((q) => q.revealed && q.type === 'main');
      if (mainQuest && lower.includes(mainQuest.name.toLowerCase())) score += 6;
      const side = (state.quests ?? []).find((q) => q.revealed && q.type === 'side' && q.status === 'active');
      if (side && lower.includes(side.name.toLowerCase())) score += 4;
    } else if (mode === 'completionist') {
      // Prefer side quests, exploration, and collecting
      if (/\bside\b.*\bquest\b|\botherworld junk\b|\bfence\b/i.test(choice)) score += 7;
      if (/\b(?:explore|search|investigate|scout|map)\b/i.test(choice)) score += 5;
      if (/\b(?:collect|gather|loot|salvage|browse)\b/i.test(choice)) score += 4;
      if (/\b(?:travel toward|travel to|visit)\b/i.test(choice)) score += 4;
      if (/\b(?:ask|talk|inquire)\b/i.test(choice)) score += 3;
      if (/\b(?:listen from a corner|walk the battlement)\b/i.test(choice)) score -= 4;
      const isTravel = /\btravel (?:to|toward)\b/i.test(choice);
      if (isTravel) {
        const visited = new Set(
          (state.places ?? [])
            .filter((p) => (p.lastVisitedTurn != null && p.lastVisitedTurn >= 0) || p.arcStatus === 'visited' || p.arcStatus === 'cleared')
            .map((p) => p.name.toLowerCase())
        );
        const hubInChoice = (state.places ?? []).find((p) => lower.includes(p.name.toLowerCase()));
        if (hubInChoice && !visited.has(hubInChoice.name.toLowerCase())) {
          score += 5;
        }
      }
    }
    // Shared: penalize recently offered identical labels (from recentChoices)
    const recent = (state.recentChoices ?? []).slice(-5).flatMap((e) => e.choices.map((c) => c.toLowerCase().trim()));
    if (recent.filter((c) => c === lower).length >= 2) score -= 6;
    score -= Math.min(6, chipProgressScore(state, choice) - 3);
    return { choice, index, score };
  });
  // Sort by score (descending), then shuffle tied scores
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return rng() - 0.5;
  });
  // Pick from top 3 scored choices randomly (or all if fewer)
  const topChoices = scored.slice(0, Math.min(3, scored.length));
  const picked = topChoices[Math.floor(rng() * topChoices.length)];
  return picked.choice;
}
/**
 * Harness behaviour (not a game rule): a move chip that the travel engine predicts would run
 * Extended Travel CON saves (chipWouldMarch — hours + exhaustion) is not picked twice in a row
 * unless it is the only option. Soft "wears you down" Push-on counts — same source as pad warnings,
 * not a LETHAL_CHIP_RE text match (T10RC4 / s9512 soft-label repeat).
 *
 * T10PUSH — never confirm a push when the engine's confirm facts say next Exhaustion ≥ 5;
 * read the option set from pushOnChoiceSet (no second copy).
 */
const LETHAL_CHIP_RE = /\b(?:kills? you|will kill you|you (?:will )?die|means? death|fatal|lethal)\b/i;

/** T10PUSH — autoplay must never open/confirm a push whose next Exhaustion level is ≥ 5. */
export function isDeadlyPushOnPick(label: string, state: GameState): boolean {
  const intent = mapPushOnIntent(label);
  if (intent === 'confirm') return !autoplayMayConfirmPushOn(state);
  if (intent === 'push on') {
    if (pushOnChoiceSet(state).forceCamp) return true;
    return pushOnConfirmFacts(state).nextLevel >= AUTO_CAMP_EXHAUSTION;
  }
  return false;
}

/**
 * T10COMBO — while dying, autoplay prefers an ally stabilise chip over "Fight for breath"
 * (death-save spam). Free text is never rewritten; this only rewrites chip picks.
 */
export function preferDyingStabilise(offered: string[], pick: string, state: GameState): string {
  if (!isDying(state)) return pick;
  const stab = offered.find((c) => /stabilis/i.test(c));
  if (!stab) return pick;
  if (/fight for breath/i.test(pick)) return stab;
  return pick;
}

const ATTACKISH_CHIP_RE =
  /\b(?:hunt the|seek fight|look for a fight|face |press the attack|attack |fight |engage )\b/i;

/**
 * OPEN7 addendum — test-player only: when HP ≤ 50%, prefer rest/heal/flee/travel over Hunt/Seek/Face.
 * Does not change free-typed behaviour. Exported for table-driven tests.
 */
export function preferHurtRecoveryPick(offered: string[], pick: string, state: GameState): string {
  const hp = state.character?.hp ?? 0;
  const maxHp = state.character?.maxHp ?? 0;
  if (!isHurtHp(hp, maxHp)) return pick;
  const pool = offered.length ? offered : [pick];
  const leave = pool.find((c) => /^leave(?:\s+the\s+scene)?\b/i.test(c));
  // OPEN7B — dead-crowd (crowd-filler / corpse room, nobody speakable) Leave outranks Rest
  // so the talk loop breaks. FOURSLOT5 Rest-first (hurt chapel / settlement) must not swallow
  // that Leave pin when the scene is a corpse room.
  const present = state.sceneFacts?.present ?? [];
  const speakable =
    speakablePresentPeople(peopleHere(state)).length
    + speakablePresentPeople(present).length;
  const deadCrowd =
    speakable === 0
    && (present.some((p) => isCrowdFillerToken(p)) || !!state.sceneFacts?.lastKill?.remains);
  if (leave && deadCrowd) return leave;
  // FOURSLOT4 / FOURSLOT5 — Rest at a safe/settlement spot outranks Leave/Travel when someone
  // speakable is here (or the room is not a corpse dump).
  const rest = pool.find(
    (c) =>
      isOutdoorRestPad(c)
      || /^take a short rest\b/i.test(c)
      || /\b(?:rest|make camp|bind (?:your|my) wounds|heal|vial|potion|drink|bandage)\b/i.test(c)
  );
  if (rest) return rest;
  // FOURSLOT4 — after consecutive Travel/Leave, do not force another Leave/Travel while a lead exists.
  const travelStreak = consecutiveTravelFamilyPicks(state);
  if (travelStreak >= 1) {
    const lead = pool.find(
      (c) =>
        !isTravelFamilyChip(c)
        && !/^(?:say something|do something else)/i.test(c)
        && !/\bflee|run away|withdraw\b/i.test(c)
    );
    if (lead) return lead;
  }
  const flee = pool.find((c) => /\bflee|run away|withdraw|disengage\b/i.test(c));
  if (flee) return flee;
  // OPEN7B — do not spin on crowd-only Talk/Ask when Leave/Honour/Search can move the run on.
  if (/^(?:talk to|ask|answer|follow up with)\s+the people here\b/i.test(pick) || /^ask the people here\b/i.test(pick)) {
    const onward = pool.find(
      (c) =>
        /^honour\b/i.test(c)
        || /^follow up:/i.test(c)
        || /^search\b/i.test(c)
        || /^leave\b/i.test(c)
        || /^travel\b/i.test(c)
    );
    if (onward) return onward;
  }
  if (ATTACKISH_CHIP_RE.test(pick) || isHuntPad(pick) || pick === SEEK_FIGHT_CHIP) {
    const safe = pool.find((c) => !ATTACKISH_CHIP_RE.test(c) && !isHuntPad(c) && c !== SEEK_FIGHT_CHIP);
    if (safe) return safe;
    const wait = pool.find((c) => /^wait\b/i.test(c) || actionFamilyLikeWait(c));
    if (wait) return wait;
  }
  return pick;
}

function actionFamilyLikeWait(label: string): boolean {
  return /\b(?:wait|catch (?:your|my) breath|look around)\b/i.test(label);
}

export function isLethalChipLabel(label: string, state?: GameState): boolean {
  if (state) {
    if (isDeadlyPushOnPick(label, state)) return true;
    return chipWouldMarch(state, label);
  }
  return LETHAL_CHIP_RE.test(label);
}
let lastAutoPickWasLethal = false;
/** hunt-gather profile memory: what the last wilds pad was (null = neither). */
let lastWildsPick: 'hunt' | 'gather' | null = null;
export function resetLethalPickStreak(): void {
  lastAutoPickWasLethal = false;
  lastWildsPick = null;
}
export function avoidRepeatLethalPick(
  offered: string[],
  pick: string,
  rng: Rng,
  prevWasLethal: boolean,
  state?: GameState
): string {
  // T10PUSH: deadly push confirm is never picked, even on the first try.
  if (state && isDeadlyPushOnPick(pick, state)) {
    const safe = offered.filter((c) => !isDeadlyPushOnPick(c, state));
    if (safe.length) return preferDyingStabilise(offered, safe[Math.floor(rng() * safe.length)]!, state);
  }
  let next = pick;
  if (prevWasLethal && isLethalChipLabel(pick, state)) {
    const safe = offered.filter((c) => !isLethalChipLabel(c, state));
    if (safe.length) next = safe[Math.floor(rng() * safe.length)]!;
  }
  return state ? preferDyingStabilise(offered, next, state) : next;
}
/** OPEN9 — consecutive same-family filler picks at one place (autoplay must not take a 3rd). */
let lastFillerFamilyPick: { place: string; fam: string; streak: number } | null = null;

function pickChipAvoidingLethalRepeat(
  offered: string[],
  state: GameState,
  mode: AiAgentMode,
  rng: Rng,
  playerProfile: FatePlayerProfile = 'random'
): string {
  const set = pushOnChoiceSet(state);
  // Prefer the engine's push-on option set when that choice point is live.
  const pool = set.active && set.options.length ? set.options : offered;
  const candidates = chipsOnly(pool.length ? pool : offered);
  // OPEN9 — Opening Rite accept chip first while open (all profiles, incl. random).
  {
    const rite = openingRiteAcceptChip(state);
    if (rite) {
      const hit = candidates.find((c) => c.toLowerCase() === rite.toLowerCase());
      if (hit) {
        lastAutoPickWasLethal = isLethalChipLabel(hit, state);
        lastWildsPick = null;
        lastFillerFamilyPick = null;
        return hit;
      }
    }
  }
  // OPEN7 / OPEN9 / FOURSLOT — hurt: Step-back rest when no fight (or flee when fight allows).
  // Leave still wins via preferHurtRecoveryPick (OPEN7B).
  if (isHurtHp(state.character?.hp ?? 0, state.character?.maxHp ?? 0)) {
    const fourPick = shouldSkipFourSlot(state)
      ? (candidates[0] ?? 'Wait')
      : pickFromFourSlots(state, candidates, rng);
    const hurtPick = preferHurtRecoveryPick(candidates, fourPick, state);
    const pick = avoidRepeatLethalPick(candidates, hurtPick, rng, lastAutoPickWasLethal, state);
    lastAutoPickWasLethal = isLethalChipLabel(pick, state);
    lastWildsPick = null;
    lastFillerFamilyPick = null;
    return pick;
  }
  // XP-D1 OPEN5 — hunt-gather: a wilds loop. Hunt when offered, Gather right after a Hunt, else the quest chip.
  let huntGatherPick: string | undefined;
  if (playerProfile === 'hunt-gather') {
    const hunt = candidates.find((c) => isHuntPad(c));
    const gather = candidates.find((c) => isGatherPad(c));
    if (gather && lastWildsPick === 'hunt') huntGatherPick = gather;
    else if (hunt) huntGatherPick = hunt;
    else if (gather && lastWildsPick !== 'gather') huntGatherPick = gather;
    lastWildsPick = huntGatherPick
      ? (isHuntPad(huntGatherPick) ? 'hunt' : 'gather')
      : null;
  }
  // OPEN9 — when Gather stock exists, prefer Gather over aimless Walk/Travel (not Rest / quest).
  if (!huntGatherPick) {
    const gather = candidates.find((c) => isGatherPad(c));
    const story = storyChip(state);
    if (
      gather
      && !isHurtHp(state.character?.hp ?? 0, state.character?.maxHp ?? 0)
      && !(story && candidates.some((c) => c.toLowerCase() === story.toLowerCase()))
    ) {
      const aimless = candidates.find(
        (c) => /^walk on\b/i.test(c) || /^travel toward\b/i.test(c)
      );
      if (aimless) huntGatherPick = gather;
    }
  }
  // FOURSLOT — default / random profiles pick only from the four slots (weighted).
  const raw =
    huntGatherPick
      ? huntGatherPick
      : playerProfile === 'quest' || playerProfile === 'hunt-gather'
      ? pickQuestProfileChoice(
          candidates,
          state,
          () => pickGoalOrientedChoice(candidates, state, mode, rng),
          storyChip(state),
          (chip) => chipProgressScore(state, chip) <= 2
        )
      : shouldSkipFourSlot(state)
        ? pickGoalOrientedChoice(candidates, state, mode, rng)
        : pickFromFourSlots(state, candidates, rng);
  let pick = avoidRepeatLethalPick(candidates, raw, rng, lastAutoPickWasLethal, state);
  // OPEN9 — never pick a 3rd same-family filler in a row at the same place while another chip exists.
  {
    const fam = actionFamily(pick);
    const place = (state.currentLocation ?? '').replace(/\s+/g, ' ').trim().toLowerCase().replace(/^(?:the|a|an)\s+/, '');
    const isFiller =
      fam === 'search' || fam === 'look' || fam === 'inspect' || fam === 'use';
    if (isFiller && lastFillerFamilyPick && lastFillerFamilyPick.place === place && lastFillerFamilyPick.fam === fam) {
      if (lastFillerFamilyPick.streak >= 2) {
        const other = candidates.find((c) => {
          const f = actionFamily(c);
          return f !== fam && !isFreeInputish(c);
        });
        if (other) pick = other;
      }
      lastFillerFamilyPick = {
        place,
        fam: actionFamily(pick),
        streak:
          actionFamily(pick) === fam ? lastFillerFamilyPick.streak + 1 : 1,
      };
    } else if (isFiller) {
      lastFillerFamilyPick = { place, fam, streak: 1 };
    } else {
      lastFillerFamilyPick = null;
    }
  }
  lastAutoPickWasLethal = isLethalChipLabel(pick, state);
  return pick;
}
function isFreeInputish(c: string): boolean {
  return /^(?:say something|do something else)/i.test((c ?? '').trim());
}
const writerPromptSink: { dir?: string; turn: number } = { turn: 0 };
/**
 * One headless turn: Fate pick (input driver) then the shared resolveTurn (brief 16 / D1).
 */
export async function headlessFateTurn(
  state: GameState,
  settings: Settings,
  rng: Rng,
  meta: {
    bibleId: string;
    personalityId: string;
    seed: number;
    mode: FateMode;
    aiAgentMode: AiAgentMode;
    dryRun: boolean;
    playerProfile?: FatePlayerProfile;
    /** Typed human line (live-drive opening script). Skips chip pick. */
    playerInputOverride?: string;
  }
): Promise<{ state: GameState; telemetry: TurnTelemetry }> {
  const started = Date.now();
  const startedAt = new Date(started).toISOString();
  const offeredPadAtStart = state.offeredPad;
  const sceneOffered = shapeLiveTurnPad(
    state,
    offeredPadAtStart?.choices?.length ? offeredPadAtStart.choices : resolveOfferedChoices(state),
  );
  const offered = fatePickPool(sceneOffered, systemPromptPad(state, classOfferPad(state))?.chips);
  const fatePick =
    meta.playerInputOverride?.trim()
      ? meta.playerInputOverride.trim()
      : meta.mode === 'first-pad'
        ? offered[0] ?? 'Look around'
        : applyRememberedThreatPick(
            state,
            offered,
            applyAutoPlayerStallRules(
              state,
              offered,
              pickChipAvoidingLethalRepeat(
                offered,
                state,
                meta.aiAgentMode,
                rng,
                meta.playerProfile ?? 'random'
              )
            ).pick
          ).pick;

  const next = await resolveTurnHeadless(state, settings, fatePick, { dryRun: meta.dryRun });
  const ended = Date.now();
  const lastGm = [...(next.log ?? [])].reverse().find((e) => e.role === 'gm');
  const lastPlayer = [...(next.log ?? [])].reverse().find((e) => e.role === 'player');
  const playerInput = (lastPlayer?.content ?? fatePick).trim() || fatePick;
  const gmText = lastGm?.content ?? '';
  const systemLog = lastGm?.systemLog ?? [];

  return {
    state: next,
    telemetry: {
      turn: next.turn,
      startedAt,
      endedAt: new Date(ended).toISOString(),
      durationMs: ended - started,
      bibleId: meta.bibleId,
      engineMode: state.engineMode,
      personalityId: meta.personalityId,
      seed: meta.seed,
      fatePick,
      offeredChoices: offered,
      offeredChoiceIds: offered.map((_, i) => 'choice-' + next.turn + '-' + i),
      playerInput,
      gmText,
      systemLog,
      questUnlocks: extractQuestUnlocksFromTurn(state, next),
      itemsEquipped: extractEquippedItems(state, next),
      itemsUsed: extractUsedItems(state, next),
      loopFlags: detectLoopFlags(gmText, state),
      transportRetries: 0,
      dryRun: meta.dryRun || undefined,
      responsePath: classifyResponsePath({
        state,
        playerInput,
        subscriptionTier: settings.subscriptionTier,
      }),
      hp: next.character?.hp,
      maxHp: next.character?.maxHp,
      level: next.character?.level,
      characterXp: next.character?.xp,
      xpToNext: next.character?.xpToNext,
      xpGained: characterXpGainBetween(state.character, next.character, state.engineMode),
    },
  };
}

/** JSON that cannot throw on cycles (CAST/state leaks) or kill a T50 write. */
function safeJsonLine(value: unknown, pretty = false): string {
  const seen = new WeakSet<object>();
  try {
    return JSON.stringify(
      value,
      (_key, val) => {
        if (val && typeof val === 'object') {
          if (seen.has(val as object)) return '[Circular]';
          seen.add(val as object);
        }
        if (typeof val === 'string' && val.length > 200_000) {
          return `${val.slice(0, 200_000)}…[truncated]`;
        }
        return val;
      },
      pretty ? 2 : undefined
    );
  } catch (err) {
    return JSON.stringify({ error: err instanceof Error ? err.message : String(err) });
  }
}
export async function runFateAutoplay(opts: {
  turns: number;
  seed: number;
  bibleId: string;
  personality: string;
  engineMode?: EngineMode;
  aiTier: HostedAiTier;
  mode: FateMode;
  aiAgentMode?: AiAgentMode;
  playerProfile?: FatePlayerProfile;
  dryRun: boolean;
  outRoot: string;
  characterName: string;
  /** When set, forces Flash Lite (or default hosted) for this run via client GM path. */
  writer?: AutoplayWriterKind;
  /** OpenRouter model id for the client writer; default Flash Lite. */
  writerModel?: string;
  /** 28b — scripted player lines per turn (harness only); a blank entry = normal pick. */
  inputs?: string[];
  /** `--route <place>` — from turn 2, travel toward this place until arrived, then normal picks. */
  routeTo?: string;
  /** Per-turn player input from a harness (typed-input mix). Wins over `inputs`; undefined = normal pick. */
  inputProvider?: (ctx: { turnIndex: number; state: GameState; prev?: TurnTelemetry }) => Promise<{ input?: string; meta?: Record<string, unknown> }>;
  /** 28g — LOOP STOP auto-stop (default on). false or env SGM_AUTOPLAY_LOOP_STOP=off turns it off. */
  loopStop?: boolean;
  /** 28j — continue from <runDir>/snapshot.json. */
  resumeFrom?: string;
}): Promise<RunSummary> {
  enableAutoplayTestLab(opts.aiTier);
  setActiveSubscriptionTier(opts.aiTier);
  const writerKind = opts.writer ?? 'default';
  const writerOverride = enableAutoplayWriter(writerKind, opts.writerModel);
  if (writerOverride) {
    console.log(
      `[autoplay-writer] ${writerOverride.route} model=${writerOverride.model} — ${writerOverride.note}`
    );
  }
  const settings: Settings = {
    ...createDefaultSettings(),
    subscriptionTier: opts.aiTier,
    classicMemorableImages: false,
    visualMode: 'classic',
    gmVoiceProfileId: isGmVoiceProfileId(opts.personality) ? opts.personality : 'cold-system',
  };
  const tabletopCreationRun = process.env.SGM_AUTOPLAY_TT_CREATION !== 'off';
  const { state: raw, bible, personalityId } = buildNewGameState({
    bibleId: opts.bibleId,
    characterName: opts.characterName,
    seed: opts.seed,
    personality: opts.personality,
    engineMode: opts.engineMode,
    tabletopCreation: tabletopCreationRun,
  });
  let state = stampOpening(raw);
  if (raw.character.srd) console.log(`[fate-autoplay] tabletop creation: ${creationRecord(raw)}`);
  let startIndex = 0;
  if (opts.resumeFrom) {
    const snapPath = join(opts.resumeFrom, 'snapshot.json');
    const snap = JSON.parse(readFileSync(snapPath, 'utf8')) as { loopIndex: number; state: GameState };
    state = snap.state;
    startIndex = snap.loopIndex;
    console.log(`[fate-autoplay] resumed from ${snapPath} at loop turn ${startIndex} (game turn ${state.turn})`);
  }
  const rng = mulberry32(opts.seed);
  resetLethalPickStreak();
  const runId = new Date().toISOString().replace(/[:.]/g, '-');
  const profile: FatePlayerProfile =
    opts.playerProfile === 'quest' || opts.playerProfile === 'hunt-gather' ? opts.playerProfile : 'random';
  const slug = `${bible.id}_${personalityId}_s${opts.seed}${profile === 'quest' ? '_quest' : profile === 'hunt-gather' ? '_huntgather' : ''}`;
  const outDir = join(opts.outRoot, `${runId}_${slug}`);
  mkdirSync(outDir, { recursive: true });
  writerPromptSink.dir = join(outDir, 'writer-prompts');
  mkdirSync(writerPromptSink.dir, { recursive: true });
  const turns: TurnTelemetry[] = [];
  const startedAt = new Date().toISOString();
  let fatal: string | undefined;
  let dnsFailStreak = 0;
  // 28g — LOOP STOP: the same GM line on its second repeat (3rd time), or 5 turns in a row with
  // no progress (29z1: turnProgress — a new chip label is not progress; a bounce is not movement).
  const loopStopOn = opts.loopStop !== false && process.env.SGM_AUTOPLAY_LOOP_STOP !== 'off';
  const gmSeen = new Map<string, number>();
  let noProgress = 0;
  const routeTo = opts.routeTo?.trim() ?? '';
  let routeReached = false;
  const turnsPath = join(outDir, 'turns.jsonl');
  const callsPath = join(outDir, 'calls.jsonl');
  const heartbeatPath = join(outDir, 'heartbeat.json');
  const crashPath = join(outDir, 'crash.log');
  // Truncate turns file once; append per turn so a mid-run kill keeps all completed turns.
  writeFileSync(turnsPath, '');
  // q71-TRAINLOG — one calls.jsonl owner (client + hosted callLog rows share run_id / turn_no).
  writeFileSync(callsPath, '');
  setTrainLogFileAppend((path, line) => {
    try {
      appendFileSync(path, line, { encoding: 'utf8' });
    } catch {
      /* never throw into the game turn */
    }
  });
  setTrainLogSession({
    run_id: `${runId}_${slug}`,
    save_id: state.saveId ?? null,
    mode: state.engineMode ?? null,
    genre: bible.id,
    build_stamp: BUILD_STAMP,
    // Real-player ai_traffic OFF; autoplay keeps OFF (personal-data gate).
    aiTrafficEnabled: false,
    callsPath,
  });
  // 28j — GameState snapshot every 10 turns and at stop (resume with --resume-from <runDir>).
  const writeSnapshot = (loopIndex: number) =>
    writeFileSync(join(outDir, 'snapshot.json'), JSON.stringify({ loopIndex, turn: state.turn, savedAt: new Date().toISOString(), state }) + '\n');
  try {
    for (let i = startIndex; i < opts.turns; i++) {
      const turnNo = i + 1;
      if (state.playPhase === 'ended') {
        fatal = `PLAY ENDED: the run is over before turn ${turnNo}`;
        console.log(`[fate-autoplay] ${fatal}`);
        break;
      }
      writerPromptSink.turn = turnNo;
      setTrainLogSession({ turn_no: turnNo, save_id: state.saveId ?? null, mode: state.engineMode ?? null });
      writeFileSync(
        heartbeatPath,
        JSON.stringify(
          {
            pid: process.pid,
            turn: turnNo,
            of: opts.turns,
            bibleId: bible.id,
            seed: opts.seed,
            aiAgentMode: opts.aiAgentMode ?? 'default',
            at: new Date().toISOString(),
          },
          null,
          2
        ) + '\n'
      );
      try {
        const turnStart = state;
        if (routeTo && (state.currentLocation ?? '').trim().toLowerCase() === routeTo.toLowerCase()) routeReached = true;
        const routeLine = routeTo && !routeReached && i >= 1 ? `Travel toward ${routeTo}` : undefined;
        const provided = routeLine || !opts.inputProvider
          ? undefined
          : await opts.inputProvider({ turnIndex: i, state, prev: turns[turns.length - 1] });
        const result = await headlessFateTurn(state, settings, rng, {
          bibleId: bible.id,
          personalityId,
          seed: opts.seed,
          mode: opts.mode,
          aiAgentMode: opts.aiAgentMode ?? 'default',
          dryRun: opts.dryRun,
          playerProfile: opts.playerProfile ?? 'random',
          playerInputOverride: routeLine ?? provided?.input ?? (opts.inputs?.[i] || undefined),
        });
        state = result.state;
        if (provided?.meta) result.telemetry.typedPlayer = provided.meta;
        {
          // 29z1 — the one progress meaning, stored on the row for the loop stop and the thumbs count.
          const tel = result.telemetry;
          const p = turnProgress(turnStart, state, [...(tel.arcStatusReceipts ?? []), ...(tel.systemLog ?? [])]);
          tel.progress = p.progressed;
          tel.progressReasons = p.reasons;
          // T10DIR2 — no-op chips keyed on engine receipts (found nothing / no-effect fail), not chip text.
          {
            const { noteDirectorNoOpFromReceipts } = await import('./director');
            const chip = String(tel.fatePick || tel.playerInput || '').trim();
            state = noteDirectorNoOpFromReceipts(
              state,
              chip,
              [...(tel.arcStatusReceipts ?? []), ...(tel.systemLog ?? []), tel.engineFact ?? ''],
              p.progressed,
            );
          }
          const prev = turns[turns.length - 1];
          if (!tel.error) {
            tel.turnCheck = checkPlayerTurn(turnStart, state, { ...tel, previousPick: prev ? prev.fatePick || prev.playerInput : undefined });
            // q76c — report-only invariants into the lap row; P0 → turnCheck.p0 → CHECK_FAIL.
            const choices = tel.offeredChoices ?? [];
            const input = tel.playerInput || tel.fatePick || '';
            const typed = !!tel.playerInput && !choices.some((c) => c === tel.playerInput);
            const offered =
              tel.offeredChips && tel.offeredChips.length > 0
                ? tel.offeredChips.map((c) => ({ label: c.label, kind: c.kind }))
                : choices;
            const inv = checkTurnInvariants(turnStart, state, {
              offeredOptions: offered,
              playerInput: input,
              typed,
              prose: tel.gmText ?? '',
              answered: !!(tel.gmText && tel.gmText.trim()),
              visibleAnswer: tel.gmText ?? '',
            });
            tel.turnInvariants = inv;
            for (let i = 0; i < inv.length; i++) {
              const v = inv[i]!;
              const flag = { kind: v.code as TurnCheckKind, detail: v.detail };
              if (v.severity === 'P0') tel.turnCheck.p0.push(flag);
              else tel.turnCheck.down.push(flag);
            }
          }
        }
        Object.assign(result.telemetry, turnProvenance(result.telemetry, writerOverride?.model));
        turns.push(result.telemetry);
        appendFileSync(turnsPath, safeJsonLine(result.telemetry) + '\n');
        if (turnNo % 10 === 0) writeSnapshot(turnNo);
        console.log(
          `[fate-autoplay] turn ${turnNo}/${opts.turns} ${result.telemetry.durationMs}ms pick="${String(result.telemetry.fatePick ?? '').slice(0, 56)}"${
            result.telemetry.error ? ` ERR=${result.telemetry.error}` : ''
          }${result.telemetry.failKind ? ` kind=${result.telemetry.failKind}` : ''}`
        );
        if (result.telemetry.error && result.telemetry.failKind === 'auth') {
          fatal = result.telemetry.error;
          break;
        }
        // 31i — DNS ENOTFOUND: pause cell after 2 consecutive (do not stamp 34 instant stubs)
        if (result.telemetry.dnsFailure || result.telemetry.failKind === 'network_dns') {
          dnsFailStreak += 1;
          if (dnsFailStreak >= 2) {
            fatal = 'DNS ENOTFOUND — pausing curriculum cell (Gateway unreachable)';
            console.warn(`[fate-autoplay] ${fatal} after turn ${turnNo}`);
            break;
          }
        } else {
          dnsFailStreak = 0;
        }
        if (loopStopOn) {
          const tel = result.telemetry;
          const gm = String(tel.gmText ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
          const seen = gm.length >= 24 ? (gmSeen.get(gm) ?? 0) + 1 : 0;
          if (gm.length >= 24) gmSeen.set(gm, seen);
          noProgress = tel.progress ? 0 : noProgress + 1;
          const reason =
            seen >= 3
              ? `same GM line a third time: "${gm.slice(0, 80)}"`
              : noProgress >= 5
                ? '5 turns with no progress (no XP, loot, quest change, fight won, new place or social change)'
                : '';
          if (reason) {
            fatal = `LOOP STOP: ${reason} (turn ${turnNo})`;
            console.warn(`[fate-autoplay] ${fatal}`);
            break;
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? `${err.name}: ${err.message}\n${err.stack || ''}` : String(err);
        appendFileSync(
          crashPath,
          `[${new Date().toISOString()}] turn ${turnNo} threw:\n${msg}\n\n`
        );
        const failedAt = Date.now();
        const failTel: TurnTelemetry = {
          turn: state.turn + 1,
          startedAt: new Date(failedAt).toISOString(),
          endedAt: new Date(failedAt).toISOString(),
          durationMs: 0,
          bibleId: bible.id,
          engineMode: state.engineMode,
          personalityId,
          seed: opts.seed,
          fatePick: '(crash)',
          offeredChoices: [],
          offeredChoiceIds: [],
          playerInput: '(crash — see crash.log)',
          gmText: '',
          systemLog: [`Autoplay turn threw: ${err instanceof Error ? err.message : String(err)}`],
          questUnlocks: [],
          itemsEquipped: [],
          itemsUsed: [],
          loopFlags: { officialCount: 0, atmosphereRepeat: false, strangerCount: 0 },
          transportRetries: 0,
          error: err instanceof Error ? err.message : String(err),
          failKind: 'client_bug',
        };
        Object.assign(failTel, turnProvenance(failTel, writerOverride?.model));
        turns.push(failTel);
        appendFileSync(turnsPath, safeJsonLine(failTel) + '\n');
        // Keep going — one bad turn must not kill a multi-hour batch.
      }
    }
  } finally {
    writerPromptSink.dir = undefined;
    // Keep Test Lab override for matrix multi-run; caller clears at process end.
  }
  const endedAt = new Date().toISOString();
  const servedModel = servedWriterModel(turns);
  const durations = turns.map((t) => t.durationMs);
  const issueTurns = turns
    .filter((t) => t.error || t.failKind)
    .map((t) => ({ turn: t.turn, error: t.error, failKind: t.failKind }));
  // FOURSLOT3 — do not count foe "went down" / "defeated X" victories as player deaths.
  const deathCount = turns.filter((t) =>
    (t.systemLog ?? []).some((l) =>
      /Fight:\s*DEFEAT|\b[Ll]ifeline:|you were defeated|went down, and the fight was lost/i.test(String(l))
    )
  ).length;
  const summary: RunSummary = {
    runId,
    bibleId: bible.id,
    bibleTitle: bible.title,
    engineMode: state.engineMode,
    personalityId,
    seed: opts.seed,
    requestedTurns: opts.turns,
    completedTurns: turns.length,
    dryRun: opts.dryRun,
    aiTier: opts.aiTier,
    aiAgentMode: opts.aiAgentMode,
    playerProfile: opts.playerProfile ?? 'random',
    startedAt,
    endedAt,
    errorCount: turns.filter((t) => t.error).length,
    timeoutCount: turns.filter((t) => t.failKind === 'timeout').length,
    transportRetryCount: turns.reduce((n, t) => n + (t.transportRetries || 0), 0),
    latencyMs: latencyStats(durations),
    issueTurns,
    outDir,
    runManifest: state.runManifest,
    receiptTotals: countRunReceipts(state),
    finalReplayHash: hashCanonicalState(state),
    pathCounts: tallyResponsePaths(turns),
    deathCount,
  };
  summary.evalHarness = validateEvalRun(state, summary, turns);
  const readability = readabilityGatePass(state);
  // 29z2 — tester turn-check P0s fail the run the same way as readability P0s.
  const turnP0 = turns.flatMap((t) =>
    (t.turnCheck?.p0 ?? []).map((f) => ({ kind: `turn-${f.kind}`, turn: t.turn, quote: f.detail.slice(0, 160) }))
  );
  summary.readabilityGate = {
    pass: readability.pass && turnP0.length === 0,
    p0Count: readability.p0Count + turnP0.length,
    p1Count: readability.p1Count,
    violations: [...readability.violations, ...turnP0],
  };
  writeFileSync(join(outDir, 'transcript.md'), buildPlayTranscript(state));
  if (state.runManifest) {
    writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(state.runManifest, null, 2) + '\n');
  }
  writeFileSync(
    join(outDir, 'story-for-gemini.md'),
    buildStoryReviewExport(state, {
      personalityId,
      aiAgentMode: opts.aiAgentMode,
      seed: opts.seed,
      codeBaseline: '2026-08-26u+ client (HUD stamp at export)',
      errorNote:
        summary.errorCount > 0
          ? `${summary.errorCount} errors / ${summary.timeoutCount} timeouts (see summary.json issueTurns)`
          : 'no turn errors recorded in summary',
    })
  );
  writeFileSync(
    join(outDir, 'story-narration-only.md'),
    buildNarrationOnlyStoryExport(state, {
      personalityId,
      aiAgentMode: opts.aiAgentMode,
      seed: opts.seed,
      codeBaseline: BUILD_ID,
      errorNote:
        summary.errorCount > 0
          ? `${summary.errorCount} errors / ${summary.timeoutCount} timeouts`
          : undefined,
    })
  );
  writeSnapshot(startIndex + turns.length);
  writeFileSync(join(outDir, 'turns.jsonl'), turns.map((t) => safeJsonLine(t)).join('\n') + '\n');
  writeFileSync(join(outDir, 'summary.json'), safeJsonLine(summary, true) + '\n');
  writeFileSync(join(outDir, 'eval.json'), safeJsonLine(summary.evalHarness, true) + '\n');
  writeFileSync(
    join(outDir, 'meta.json'),
    JSON.stringify(
      {
        ...summary,
        ...rowProvenance({
          teacherModel: servedModel ?? getAutoplayWriterOverride()?.model ?? writerOverride?.model ?? null,
          mode: state.engineMode,
        }),
        fatal,
        ...(raw.character.srd ? { tabletopCreation: true, tabletopBuild: creationRecord(raw) } : {}),
        capacity: 'autoplay Test Lab override (unlimited text/memorable for this process only)',
        note: 'For review + optional StoryForge/SFT ingest. Not auto-trained into live GM.',
        writer: writerOverride
          ? {
              kind: writerOverride.kind,
              model: servedModel ?? getAutoplayWriterOverride()?.model ?? writerOverride.model,
              baseUrl: writerOverride.baseUrl,
              route: writerOverride.route,
              note: getAutoplayWriterOverride()?.note ?? writerOverride.note,
              startedModel: writerOverride.model,
            }
          : {
              kind: 'default',
              model: servedModel,
              route: 'gm-turn',
              note: 'No --writer override; model is the id gm-turn reported for the turns it wrote (null when none came back).',
            },
        activeOverride: getAutoplayWriterOverride()
          ? {
              model: getAutoplayWriterOverride()!.model,
              route: getAutoplayWriterOverride()!.route,
            }
          : null,
      },
      null,
      2
    ) + '\n'
  );
  return summary;
}
/** Provenance of one turn row: the id the provider returned for this turn, else the model the run asked for. */
export function turnProvenance(
  tel: Pick<TurnTelemetry, 'writerUsage' | 'engineMode'> & { playerInput?: string },
  requestedModel?: string | null
): RowProvenance {
  return rowProvenance({
    teacherModel: tel.writerUsage?.modelId ?? requestedModel ?? null,
    mode: tel.engineMode ?? null,
    wellbeingFlagged: readWellbeing(tel.playerInput ?? '').flags.length > 0,
  });
}
/** The model id(s) the writer server reported for the run's turns, in first-seen order; null when none reported. */
export function servedWriterModel(turns: ReadonlyArray<Pick<TurnTelemetry, 'writerUsage'>>): string | null {
  const ids = [...new Set(turns.map((t) => t.writerUsage?.modelId).filter((id): id is string => !!id))];
  return ids.length ? ids.join(', ') : null;
}
export function parseFateArgs(argv: string[]): FateAutoplayCliOpts {
  const defaults: FateAutoplayCliOpts = {
    turns: 20,
    seed: 1,
    bibleId: 'summoned-pact',
    personality: 'cold-system',
    aiTier: 'free',
    mode: 'fate',
    playerProfile: 'random',
    dryRun: false,
    matrix: false,
    matrix40: false,
    matrixLimit: 0,
    nightStoryforge: false,
    modesAgents300: false,
    outRoot: join(process.cwd(), 'scripts', 'fate-autoplay', 'runs'),
    characterName: 'Jax',
    writer: 'default',
  };
  const out = { ...defaults };
  let bibleGiven = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i] ?? '';
    if (a === '--turns') out.turns = Math.max(1, Number(next()) || 20);
    else if (a === '--seed') out.seed = Number(next()) || 1;
    else if (a === '--bible') {
      out.bibleId = next();
      bibleGiven = true;
    } else if (a === '--personality') out.personality = next();
    else if (a === '--engine' || a === '--mode-engine' || a === '--game-mode') {
      const raw = next();
      const mode = parseTestGameMode(raw);
      if (!mode) throw new Error(`Unsupported test game mode "${raw}" (use litrpg | tabletop | rpg; PYOA is never tested).`);
      out.engineMode = mode;
    }
    else if (a === '--ai-tier') {
      const t = next();
      out.aiTier = t === 'mid' || t === 'high' ? t : 'free';
    } else if (a === '--pick-mode') {
      const m = next();
      out.mode = m === 'first-pad' ? 'first-pad' : 'fate';
    } else if (a === '--ai-agent-mode') {
      const m = next();
      out.aiAgentMode = ['maxlevel', 'storyfollower', 'completionist'].includes(m)
        ? (m as AiAgentMode)
        : 'default';
    } else if (a === '--player-profile') {
      const m = next().trim().toLowerCase();
      out.playerProfile = m === 'quest' ? 'quest' : m === 'hunt-gather' ? 'hunt-gather' : 'random';
    } else if (a === '--writer') {
      out.writer = parseAutoplayWriterKind(next());
    } else if (a === '--writer-model') out.writerModel = next().trim();
    else if (a === '--seat') {
      const seat = next().trim().toLowerCase();
      if (!(seat in TRAINING_SEATS)) throw new Error(`Unknown --seat "${seat}" (use ${Object.keys(TRAINING_SEATS).join(' | ')}).`);
      out.writer = 'flash-lite';
      out.writerModel = TRAINING_SEATS[seat as TrainingSeat];
    }
    else if (a === '--dry-run') out.dryRun = true;
    else if (a === '--matrix-40' || a === '--matrix40') out.matrix40 = true;
    else if (a === '--matrix') out.matrix = true;
    else if (a === '--matrix-limit') out.matrixLimit = Math.max(0, Number(next()) || 0);
    else if (a === '--night-storyforge' || a === '--night-sf') out.nightStoryforge = true;
    else if (a === '--modes-agents-300' || a === '--modes-agents') out.modesAgents300 = true;
    else if (a === '--worst-cells-only' || a === '--worst-cells') out.worstCellsOnly = true;
    else if (a === '--alt-cells-only' || a === '--alt-cells') out.altCellsOnly = true;
    else if (a === '--split-modes-gemini') out.splitModesGemini = true;
    else if (a === '--combined-gemini') out.combinedGemini = true;
    else if (a === '--resume-dir') out.resumeDir = next();
    else if (a === '--resume-from') out.resumeFrom = next();
    else if (a === '--batch-dir') out.batchDir = next();
    else if (a === '--inputs') out.inputs = next().split('|').map((s) => s.trim());
    else if (a === '--route') out.routeTo = next();
    else if (a === '--typed-mix') out.typedMix = Math.max(0, Math.min(100, Number(next()) || 0));
    else if (a === '--typed-model') out.typedModel = next();
    else if (a === '--typed-source') out.typedSource = next();
    else if (a === '--out') out.outRoot = next();
    else if (a === '--name') out.characterName = next();
    else if (a === '--help' || a === '-h') {
      out.turns = -1;
    }
  }
  if (out.engineMode && !bibleGiven) out.bibleId = DEFAULT_TEST_BIBLE_BY_MODE[out.engineMode] ?? out.bibleId;
  return out;
}
export { disableAutoplayTestLab, enableAutoplayTestLab };
