import { paintLiveOpeningPage, resolveTurn, type LiveTurnHost } from './resolveTurn';
import { placeVessel, stampPlaceVessel } from './vesselPlace';
import { useCallbackRef } from './useCallbackRef';
import {
  useEffect,
  useRef,
  useState,
  useCallback,
  startTransition,
} from 'react';
import type {
  GameState,
  Settings,
  LogEntry,
  GoogleUser,
  SaveSlotInfo,
  EngineMode,
  GmStrictness,
  ErrorKind,
  MapTier,
  ArtStylePreset,
  ComicOverlayEdit,
  Quest,
  SessionZero,
} from './types';
import { createInitialState } from './defaults';
import type { CampaignArchetype } from './archetypes';
import { buildArchetypeIntro } from './archetypes';
import { applySaveRepair, SAVE_REPAIR_TOAST } from './saveMigration';
import { attachWorldGeography, discoverTownLayout, ensureWorldTradeRoads } from './mapMutations';
import { ensureWorldGeography } from './azgaarWorld';
import { CURRENT_SAVE_REPAIR_REVISION, isCombatLocked } from './dungeonMobLedger';

import { isDungeonCard, parkDungeonCard, previewDungeonCard } from './dungeonCard';

import { applyPlayPhaseAfterHp } from './playPhase';
import { fightHpFromResult } from './recoveryRules';

import {
  loadGame,
  saveGame,
  deleteGame,
  loadSettings,
  saveSettings,
  exportSave,
  importSave,
} from './db';
import { downloadPlayDump, withOfferedChoices } from './playTranscript';
import { beginTabletopCreation, tabletopCreationPending, tabletopSheetIsFinal, takeBuiltSheet } from './tabletop/creationFlow';

import {
  authoredStartPage,
  ensurePyoaSpine,
  isAuthoredPyoaBook,
  spineChoiceLabels,
} from './pyoaSpine';
import {
  authoredPyoaChoiceLabels,
  authoredPyoaDiceLine,
  authoredPyoaPageText,
  initAuthoredPyoaGameState,
} from './pyoaAuthoredRuntime';
import { withLitrpgSystemWindow } from './litrpgSystemWindow';
import {
  syncGameToCloud,
  fetchLatestCloudSave,
  fetchAllCloudSaveSlots,
  deleteCloudSave,
  deleteCloudSavesExcept,
  gameStateToLocalSlot,
} from './cloudSync';

import { simulateCombat } from './combat';
import { approachOpener, approachReceipt, bestFightApproach } from './fightApproach';
import type { EnemyStats } from './combat';
import { profileForEncounter } from './lootTableRegistry';
import { gainLootMoney, lootMoneyText } from './rules/coins';
import {
  commitAutoFightLedger,
  ensureEncounterSpawnPreface,
  narrateAutoFightTemplate,
  scrubBeastifiedHumanoid,
} from './combatAuthority';

import { isAutoFightWarningDismissed } from '@/components/AutoFightWarningModal';
import { generateComicImage, generateVideo, VideoProviderNotConfiguredError } from '@/services/openRouterService';
import { enforcePerspective } from './perspectiveWarden';

import {
  bindSessionImageCache,
  clearSessionImageCache,
  getSessionCachedImage,
  hashImageCacheParts,
  putSessionCachedImage,
} from '@/services/sessionImageCache';

import { markComicJobSpent, releaseComicJobKey, shouldAttachComicResult } from './comicJobKeys';
import { ImageModerationError, softenPrompt } from './imageGen';
import {
  buildImagePromptForKind,
  shouldUseComicGrid,
  allowsImageGeneration,
  artStyleForImageKind,
  characterLookForArt,
  type ImagePromptKind,
  type ImagePromptContext,
} from './comicImagePrompt';

import { buildVisualConsistencyBlock } from './visualConsistency';
import { playerFacingImageFailLine, prepareKidSafeImagePrompt } from './visualCanon';
import { fallbackSuggestionForState, isSuggestionValidForState } from './suggestionValidation';

import { mergeTimeline } from './timeline';
import {
  applyCampaignCharacter,
  reconcileCampaignLoadout,
  resolveActiveCampaignBible,
  seedStateFromArchetype,
  seedStateFromCampaignBible,
} from './campaignSeed';
import type { CampaignBible } from '@/data/campaigns/types';
import {
  applyHarvestedOpeningCovers,
  ensureSystemReceipt,
  establishmentChoices,
  coverContinuePads,
  litrpgOpeningSystemPing,
  sanitizeOpeningNarration,
  pendingRequiredCovers,
  resolveOpeningMode,
  resolveOpeningPrompts,
  resolveOpeningRegistrar,
  resolveOpeningHookPick,
  seedCoverAnswers,
  isAloneArrivalPick,
  mergePreferredProfileIntoOpening,
  characterNameIsGeneric,
  ensureSealedOpeningBag,
  ensureStarterLookCharacter,
} from './openingEstablishment';
import { ensureOpeningNpcPinned, resolveOpeningPinnedNames } from './openingPin';
import { seedHookLockFromPickedHook } from './hookLock';
import { attachOpeningInstance, snapshotFromPickedHook } from './openingInstance';
import {
  buildFailedStorytellerPage,
  isBlankOpeningProse,
  openingProseLeaksStructuredJson,
} from './liveOpening';
import { compilePointerCardSlots, formatOpeningCardChrome } from './openingPointerCard';

import { applyCommittedNarrative, seedOpeningSceneFacts } from './sceneFacts';

import {
  formatCampaignStoryName,
  getCampaignBibleById,
  isKidRestrictedCampaign,
  isNsfwCampaign,
} from '@/data/campaigns';

import { restoreDraftAfterBlock } from './actionValidation';

import { groundedWeaponNames, scrubInventedWeapons } from './searchContinuity';

import { postFilterGmOutput } from './contentPostFilter';
import { filterKidModeText } from './kidModeSafety';

import { canSpend, capacityStatusMessage, storyStartTextTurnsForTier } from './capacityLedger';

import { isTesterCohort, setPlayAccountContext } from './testLab';

import { canOfferRewardedMemorable } from './rewardedAds';
import { cleanSessionZeroList, clipCustomTabletopRules } from './customTabletopRules';

import {
  isExplorableDungeon,
  isInteriorMap,
  isInteriorPlace,
  milestoneAreaOpts,
  normalizeSheetAuthority,
} from './placeAuthority';
import { cameraAllowsInteriorMap, resolveNextLocation } from './travelAuthority';
import { seedDungeonState, mergeSheetWithNode, currentDungeonNode } from './dungeonSeed';
import { advanceLocationMemory } from './locationMemory';

import {
  resolveLitrpgSystemPersonality,
  resolvePyoaGmPersonality,
  resolveRpgGmPersonality,
  resolveTabletopGmPersonality,
  type GmPersonalityId,
  type SystemPersonalityId,
} from './gmVoiceProfile';

import {
  applyAcceptedBeautyOffer,
  applyDismissedBeautyOffer,
  decideClassicMemorable,
  isClassicMemorableEnabled,
  isSittingHardBlocked,
  memorableBypassesWeeklyCap,
  memorableLogFields,
  splashPlateLabel,
} from './memorableMoments';
import { getProposedState, withEditedNarrative, ensureLocationSheet } from './pendingTurn';
import { acceptProposedState } from './ledgerRevision';
import { imagesKilled, signupsPaused } from './opsKillSwitches';
import {
  buildRevealVisibleText,
  revealDelayMs,
  splitIntoRevealChunks,
  type StreamingRevealState,
  type TurnPhase,
} from './streamReveal';
import { ensureCampaignContract } from './campaignContract';
import { canSoftOffer, withUpdatedHookArc } from './hookArc';

import { enrichQuests } from './questJournalEnrich';
import { seedWorldLedgerFactions } from './factionStandings';
import { seedStoryPlaces } from './storyDataBoundary';
import { keepKnownPlaces } from './places';
import {
  seedOutdoorHubPlaces,
  hubsForBible,
  mergeHubLandmarks,
  visitedHubLandmarkNames,
  hubLinkedQuestCount,
} from './outdoorHubs';
import { ensurePlaceOnMap } from './placeRegistry';
import { seedWorldMapPlaces } from './worldMapAuthority';

import { closeDungeon } from './dungeonLifecycle';

import { applyPresenceFacts } from './presentAuthority';
import { placeQuestGivers, seedOpeningCastLocations } from './npcRecords';
import { starterArrival } from './questGiver';

import { openSystemNotices } from './systemNoticeInbox';
import { applyCharacterXpGain } from './characterXp';
import { milestoneXp } from './xpRules';

import { withHouseRules } from './rules/houseRules';

import { modeProfile } from './rules/modeProfile';
import { applyAwayRest } from './rules/awayRest';
import { realEncounterCr } from './rules/srdMonsters';
import { settleCreationClass } from './rules/characterClass';
import { buildAwayRecap } from './awayRecap';
import { finishMainQuest, keepPlayingAfterMainQuest } from './mainQuestEnd';

import { ensureOpeningRite } from './openingRite';

import {
  parseActionTags,
  eventsToMilestone,
  eventsToLootVideo,
  stripChoiceList,
  extractChoiceLines,
  storyHasBody,
} from './parser';

import {
  clampLeakedOpeningQuests,
  extractNamedPlaces,
  harvestPlayText,
  isGenericMapPlace,
  mapAnchorName,
  newlyRevealedQuests,
  questsLockedDuringOpening,
  revealLocalStarterQuest,
  resumeMainQuestFocus,
} from './questPlay';
import { hookCtxFromState, withMatchedLitRpgSpine } from '@/data/quests/litrpgMainSpines';

import {
  initializeDungeon,
  moveToNode,
  isDoorLockedFor,
  exitDungeon as engineExitDungeon,
  resolvePlayAreaMap,
  dungeonHereLabel,
} from './mapEngine';
import { skillRanksOf } from './skillRanks';
import { skillGateBlockedLine } from './skillGates';
import type { Toast } from '@/components/ToastStack';

import { useVoice } from './useVoice';
import { withChoicesSpeech } from './accessibility';
import { logger } from './logger';
import { debugLogger } from './debugLogger';
import {
  supabase,
  signInWithGoogleOAuth,
  signOutSupabase,
  isSupabaseConfigured,
} from '@/lib/supabase';
import { syncEntitlementsFromServer } from './entitlementSync';
import {
  ingestCampaignPlates,
  pullPlayerProfileFromCloud,
  recordStoryStarted,
  applyUsualSelfToCharacter,
  loadPlayerProfile,
} from './playerProfile';
import { installTelemetryDebugBridge, setTelemetryContext, logErrorStack } from '@/services/telemetryService';

import type { Session } from '@supabase/supabase-js';

import { emptyWorldLedger } from './worldSim';
export const SETTINGS_EVENT_NAME = 'tactical-litrpg-settings-update';
const HABIT_STORAGE_KEY = 'tactical-litrpg-player-habits';
function uid(): string {
  return Math.random().toString(36).slice(2, 11);
}
/** Session-zero limits as saved on the campaign (null when nothing was set). */
function sessionZeroOf(sz: SessionZero | null | undefined): SessionZero | null {
  const lines = cleanSessionZeroList(sz?.lines);
  const veils = cleanSessionZeroList(sz?.veils);
  const sheetId = sz?.sheetId || null;
  return lines.length || veils.length || sheetId ? { lines, veils, sheetId } : null;
}
/**
 * Real time away: tabletop at a safe stop still takes a rest (state + rest receipt in the log).
 * Welcome-back lines are UI-only (T10RECAP) — buildAwayRecap never mutates the save.
 */
function withAwayRest(state: GameState, awayMs: number): { state: GameState; welcomeBack: string[] | null } {
  const away = applyAwayRest(state, awayMs);
  let next = state;
  if (away) {
    const now = Date.now();
    const row: LogEntry = {
      id: uid(),
      turn: away.state.turn,
      role: 'system',
      content: away.recap.join('\n'),
      timestamp: now,
    };
    next = { ...away.state, log: [...away.state.log, row], lastUpdated: now };
  }
  return { state: next, welcomeBack: buildAwayRecap(next, awayMs) };
}
interface ActionHabit {
  action: string;
  count: number;
  lastUsed: number;
  triggerContexts: string[];
}
function loadHabits(): Record<string, ActionHabit> {
  try {
    const raw = localStorage.getItem(HABIT_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}
function getContentMode(settings: Settings): 'kid' | 'adult' {
  return settings.contentMode === 'kid' ? 'kid' : 'adult';
}
function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}
type ImageGenJob =
  | {
      kind: 'panels';
      entryId: string;
      prompts: string[];
      promptKind: ImagePromptKind;
      visualContext: string;
      playerActionContext?: string;
      beatRevision?: number;
      jobKeys?: string[];
    }
  | {
      kind: 'panel-retry';
      entryId: string;
      panelIndex: number;
      prompt: string;
      promptKind: ImagePromptKind;
      visualContext: string;
      playerActionContext?: string;
      beatRevision?: number;
      jobKey?: string;
    }
  | { kind: 'turn'; entryId: string; prompts: string[]; promptKind: ImagePromptKind; visualContext: string; isMilestone?: boolean; heroImage?: boolean; bypassCapacity?: boolean; skipUnlockToast?: boolean }
  | { kind: 'intro'; prompt: string; promptKind: ImagePromptKind; visualContext: string };
interface VideoGenJob {
  entryId: string;
  prompt: string;
  visualContext: string;
}
type PostCommitSpeech =
  | { kind: 'sequence'; texts: string[]; entryId?: string }
  | { kind: 'text'; text: string; entryId?: string };
interface PostCommitTurnEffects {
  snapshot: GameState;
  imageJobs: ImageGenJob[];
  videoJob: VideoGenJob | null;
  speech: PostCommitSpeech;
}
function settleOrphanedImageJobs(state: GameState): GameState {
  let changed = false;
  const log = state.log.map((entry) => {
    if (entry.panels?.length) {
      const panels = entry.panels.map((panel) => {
        if (panel.imageStatus !== 'pending') return panel;
        changed = true;
        return { ...panel, imageUrl: null, imageStatus: 'failed' as const };
      });
      const hadPendingEntry = entry.imageStatus === 'pending';
      if (hadPendingEntry) changed = true;
      return {
        ...entry,
        panels,
        imageStatus: hadPendingEntry
          ? (panels.some((panel) => panel.imageUrl) ? ('ready' as const) : ('error' as const))
          : entry.imageStatus,
      };
    }
    if (entry.imageStatus === 'pending') {
      changed = true;
      return { ...entry, imageStatus: 'error' as const };
    }
    return entry;
  });
  return changed ? { ...state, log, lastUpdated: Date.now() } : state;
}
function getLearnedChoices(gmText: string): string[] {
  const habits = loadHabits();
  const lowerGm = gmText.toLowerCase();
  const learned: string[] = [];
  const isCombatEnd = lowerGm.includes('slain') || lowerGm.includes('defeat') || lowerGm.includes('dead') || lowerGm.includes('victory') || lowerGm.includes('collapsed');
  const isRoomEntry = lowerGm.includes('enter') || lowerGm.includes('chamber') || lowerGm.includes('hallway') || lowerGm.includes('room');
  const sortedHabits = Object.values(habits).sort((a, b) => b.count - a.count);
  for (const habit of sortedHabits) {
    if (habit.count >= 2) {
      if (isCombatEnd && habit.triggerContexts.includes('combat_end')) {
        learned.push(habit.action);
      } else if (isRoomEntry && habit.triggerContexts.includes('room_entry')) {
        learned.push(habit.action);
      }
    }
    if (learned.length >= 2) break;
  }
  return learned;
}
/**
 * Habit-augmented wrapper around the narrative parser's pure `extractChoiceLines` — blends
 * in the player's own learned habitual actions (tracked locally) as bonus suggestions. The
 * actual numbered/bulleted-list interception and stripping lives in `parser.ts` since that's
 * genuinely parsing the GM's narrative text, not a UI/habit concern.
 */
export function extractChoicesFromText(text: string, state?: GameState, storyProse = ''): string[] {
  if (!text) return ['🎲 Let Fate Decide'];
  const choices = extractChoiceLines(text);
  const learned = getLearnedChoices(text);
  for (const habitAction of learned) {
    if (!choices.some((c) => c.toLowerCase() === habitAction.toLowerCase())) {
      choices.push(`✨ ${habitAction}`);
    }
  }
  const validatedChoices = state
    ? choices.filter((choice) => isSuggestionValidForState(choice, state, storyProse))
    : choices;
  if (validatedChoices.length === 0) {
    if (state && choices.length > 0) return [fallbackSuggestionForState(state)];
    return ['🎲 Let Fate Decide'];
  }
  return validatedChoices;
}
export type SyncPhase = 'idle' | 'syncing';
export type BootPhase = 'welcome' | 'auth' | 'setup' | 'hub' | 'syncing' | 'ready';
export function useGame() {
  debugLogger.record('SYSTEM', 'useGame hook initialized — loading settings from storage');
  installTelemetryDebugBridge();
  const loadedSettings = loadSettings();
  if (!loadedSettings.visualMode) {
    loadedSettings.visualMode = 'classic';
  }
  if (!loadedSettings.comicLayout) {
    loadedSettings.comicLayout = 'paged';
  }
  if (!loadedSettings.comicReadingDirection) {
    loadedSettings.comicReadingDirection = 'ltr';
  }
  debugLogger.record('SYSTEM', 'Settings loaded', {
    aiProvider: loadedSettings.aiProvider,
    visualMode: loadedSettings.visualMode,
    artStylePreset: loadedSettings.artStylePreset,
    contentMode: loadedSettings.contentMode,
    hasGeminiKey: !!loadedSettings.geminiApiKey,
    hasOpenRouterKey: !!loadedSettings.openrouterApiKey
  });
  setTelemetryContext({ aiProvider: loadedSettings.aiProvider });
  const [state, setState] = useState<GameState | null>(null);
  const [settings, setSettings] = useState<Settings>(loadedSettings);
  const [googleUser, setGoogleUser] = useState<GoogleUser | null>(null);
  const [bootPhase, setBootPhase] = useState<BootPhase>('welcome');
  const [busy, setBusy] = useState(false);
  const [turnPhase, setTurnPhase] = useState<TurnPhase>('idle');
  const [streamingReveal, setStreamingReveal] = useState<StreamingRevealState | null>(null);
  const turnInFlightRef = useRef(false);
  const turnAbortRef = useRef<AbortController | null>(null);
  const revealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revealRunRef = useRef(0);
  const phaseTimersRef = useRef<{ reading?: ReturnType<typeof setTimeout>; resolving?: ReturnType<typeof setTimeout> }>({});
  const [lastSavedTurn, setLastSavedTurn] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<ErrorKind | null>(null);
  const [showLoadingOverlay, setShowLoadingOverlay] = useState(false);
  const [retryStatus, setRetryStatus] = useState<string | null>(null);
  const [lastInput, setLastInput] = useState('');
  const lastInputRef = useRef('');
  const lastInputTypedRef = useRef(false);
  const [restoreDraft, setRestoreDraft] = useState<string | null>(null);
  const [currentImages, setCurrentImages] = useState<string[]>([]);
  const [showSettings, setShowSettings] = useState(false);
  const [showApiSetup, setShowApiSetup] = useState(false);
  const [showNewGame, setShowNewGame] = useState(false);
  const [showRolls, setShowRolls] = useState(false);
  const [showMapModal, setShowMapModal] = useState(false);
  const [leftOpen, setLeftOpen] = useState(false);
  const [rightOpen, setRightOpen] = useState(false);
  const [showWelcome, setShowWelcome] = useState(false);
  const [showCharacterWindow, setShowCharacterWindow] = useState(false);
  const [showMerchantWindow, setShowMerchantWindow] = useState(false);
  const [unlockedQuests, setUnlockedQuests] = useState<Quest[]>([]);
  const [failedQuests, setFailedQuests] = useState<Quest[]>([]);
  /** T10RECAP — session-only welcome-back lines; dismiss clears; never written into the save. */
  const [welcomeBackRecap, setWelcomeBackRecap] = useState<string[] | null>(null);
  const [syncPhase, setSyncPhase] = useState<SyncPhase>('idle');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [outOfTurnsAdOffer, setOutOfTurnsAdOffer] = useState(false);
  const [outOfMemorableAdOffer, setOutOfMemorableAdOffer] = useState(false);
  const [cloudSlot, setCloudSlot] = useState<SaveSlotInfo | null>(null);
  const [cloudSlots, setCloudSlots] = useState<SaveSlotInfo[]>([]);
  const [localSlot, setLocalSlot] = useState<SaveSlotInfo | null>(null);
  const [comicMode, setComicMode] = useState(settings.visualMode === 'comic');
  const [narrativeMode, setNarrativeMode] = useState(false);
  const [canRewind, setCanRewind] = useState(false);
  const [imagesGenerating, setImagesGenerating] = useState(0);
  const [autoFightWarning, setAutoFightWarning] = useState<{ enemy: EnemyStats; resolve: (proceed: boolean) => void } | null>(null);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const persistDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const imageGenJobsRef = useRef<ImageGenJob[]>([]);
  const [imageGenEpoch, setImageGenEpoch] = useState(0);
  const imageGenRunningRef = useRef(false);
  const lastImageFailToastAtRef = useRef(0);
  /** Last comic-lite spend beat key — duplicate suppression across consecutive turns. */
  const lastComicBeatKeyRef = useRef<string | null>(null);
  // Loot-video jobs run on a fully separate queue/effect so a slow (30s-2min+) video
  // request can never block the image panel queue for subsequent turns.
  const videoGenJobsRef = useRef<VideoGenJob[]>([]);
  const [videoGenEpoch, setVideoGenEpoch] = useState(0);
  const videoGenRunningRef = useRef(false);
  const [videosGenerating, setVideosGenerating] = useState(0);
  // Turn side effects are staged here and consumed by an effect only after React has
  // committed the merged GameState. This keeps persistence, TTS, and media queue dispatch
  // out of state calculation and removes any dependency on updater execution timing.
  const postCommitTurnEffectsRef = useRef<PostCommitTurnEffects[]>([]);
  const pendingEffectsRef = useRef<PostCommitTurnEffects | null>(null);
  const [postCommitTurnEpoch, setPostCommitTurnEpoch] = useState(0);
  const postCommitTurnRunningRef = useRef(false);
  const voice = useVoice(settings.ttsEnabled, settings.voicePackId, settings.ttsVoiceURI, { ttsRate: settings.ttsRate, ttsVolume: settings.ttsVolume });
  const clearRevealTimer = useCallback(() => {
    if (revealTimerRef.current) {
      clearTimeout(revealTimerRef.current);
      revealTimerRef.current = null;
    }
  }, []);
  const clearPhaseTimers = useCallback(() => {
    if (phaseTimersRef.current.reading) clearTimeout(phaseTimersRef.current.reading);
    if (phaseTimersRef.current.resolving) clearTimeout(phaseTimersRef.current.resolving);
    phaseTimersRef.current = {};
  }, []);
  const resetTurnUi = useCallback(() => {
    revealRunRef.current += 1;
    clearRevealTimer();
    clearPhaseTimers();
    setTurnPhase('idle');
    setStreamingReveal(null);
  }, [clearPhaseTimers, clearRevealTimer]);
  const startStreamingReveal = useCallbackRef((entryId: string, fullText: string) => {
    const runId = ++revealRunRef.current;
    clearRevealTimer();
    clearPhaseTimers();
    const chunks = splitIntoRevealChunks(fullText);
    if (chunks.length <= 1) {
      setStreamingReveal({ entryId, fullText, visibleText: fullText, done: true });
      setTurnPhase('idle');
      return;
    }
    setTurnPhase('revealing');
    setStreamingReveal({ entryId, fullText, visibleText: chunks[0], done: false });
    let index = 0;
    const tick = () => {
      if (revealRunRef.current !== runId) return;
      index += 1;
      if (index >= chunks.length) {
        setStreamingReveal({ entryId, fullText, visibleText: fullText, done: true });
        setTurnPhase('idle');
        revealTimerRef.current = null;
        return;
      }
      setStreamingReveal({
        entryId,
        fullText,
        visibleText: buildRevealVisibleText(chunks, index),
        done: false,
      });
      revealTimerRef.current = setTimeout(tick, revealDelayMs(index, chunks[index]));
    };
    revealTimerRef.current = setTimeout(tick, revealDelayMs(0, chunks[0]));
  });
  useEffect(() => () => {
    clearRevealTimer();
    clearPhaseTimers();
  }, [clearPhaseTimers, clearRevealTimer]);
  const snapshotRef = useRef<GameState | null>(null);
  const isHydratedRef = useRef(false);
  const stateRef = useRef<GameState | null>(null);
  stateRef.current = state;
  const settingsRef = useRef<Settings>(settings);
  settingsRef.current = settings;
  const googleUserRef = useRef<GoogleUser | null>(googleUser);
  googleUserRef.current = googleUser;
  const comicModeRef = useRef(comicMode);
  comicModeRef.current = comicMode;
  const narrativeModeRef = useRef(narrativeMode);
  narrativeModeRef.current = narrativeMode;
  const lastAutoResolvedEncounterRef = useRef<string | null>(null);
  useEffect(() => {
    window.history.pushState({ page: 'game' }, '');
    const handlePopState = () => {
      window.history.pushState({ page: 'game' }, '');
      if (showSettings) { setShowSettings(false); return; }
      if (showMapModal) { setShowMapModal(false); return; }
      if (showRolls) { setShowRolls(false); return; }
      if (showNewGame) { setShowNewGame(false); return; }
      if (showApiSetup) { setShowApiSetup(false); return; }
      if (showCharacterWindow) { setShowCharacterWindow(false); return; }
      if (showMerchantWindow) { setShowMerchantWindow(false); return; }
      if (leftOpen || rightOpen) { setLeftOpen(false); setRightOpen(false); return; }
      if (stateRef.current) {
        setState(null);
        stateRef.current = null;
        setBootPhase('hub');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [showSettings, showMapModal, showRolls, showNewGame, showApiSetup, showCharacterWindow, showMerchantWindow, leftOpen, rightOpen]);
  const refreshSaveSlots = useCallbackRef(async () => {
    try {
      const local = await loadGame();
      setLocalSlot(gameStateToLocalSlot(local));
      if (local) ingestCampaignPlates(local);
      const allCloud = await fetchAllCloudSaveSlots();
      setCloudSlots(allCloud);
      setCloudSlot(allCloud[0] ?? null);
      debugLogger.record('SYSTEM', 'Save slots refreshed', {
        hasLocal: !!local,
        hasCloud: allCloud.length > 0,
        cloudCount: allCloud.length,
        localTurn: local?.turn,
        cloudTurn: allCloud[0]?.turn,
      });
    } catch (err) {
      debugLogger.record('ERROR', 'Failed to refresh save slots', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });
  const applySupabaseSession = useCallbackRef((session: Session | null) => {
    if (!session?.user) {
      setPlayAccountContext(null);
      setTelemetryContext({ playerId: 'guest' });
      if (googleUserRef.current && !googleUserRef.current.isGuest) {
        setGoogleUser(null);
      }
      if (googleUserRef.current?.isGuest) {
        setGoogleUser(null);
      }
      setCloudSlot(null);
      setCloudSlots([]);
      setBootPhase((phase) => (phase === 'hub' || phase === 'ready' ? 'auth' : phase));
      void refreshSaveSlots();
      return;
    }
    const meta = session.user.user_metadata ?? {};
    const nextUser: GoogleUser = {
      id: session.user.id,
      credential: session.access_token,
      name: (meta.full_name as string | undefined) ?? (meta.name as string | undefined),
      email: session.user.email ?? undefined,
      picture: (meta.avatar_url as string | undefined) ?? (meta.picture as string | undefined),
      isGuest: false,
    };
    setGoogleUser(nextUser);
    googleUserRef.current = nextUser;
    setPlayAccountContext({
      signedIn: true,
      email: session.user.email ?? null,
      userId: session.user.id,
    });
    setTelemetryContext({ playerId: session.user.id });
    if (isTesterCohort()) {
      const locked: Settings = {
        ...settingsRef.current,
        visualMode: 'classic',
        artStylePreset: 'classic-book',
        classicMemorableImages: false,
        subscriptionTier: 'free',
      };
      setSettings(locked);
      settingsRef.current = locked;
      saveSettings(locked);
      setComicMode(false);
      setNarrativeMode(false);
    }
    debugLogger.record('SYSTEM', 'Supabase session active', {
      userId: session.user.id,
      email: session.user.email,
    });
    // OAuth redirect returns here — skip welcome/auth gates when a session exists.
    setBootPhase((phase) => (phase === 'welcome' || phase === 'auth' ? 'hub' : phase));
    isHydratedRef.current = true;
    void refreshSaveSlots();
    void syncEntitlementsFromServer().then((result) => {
      if (!result.ok || result.skipped) return;
      const next = loadSettings();
      setSettings(next);
      settingsRef.current = next;
      debugLogger.record('SYSTEM', 'Entitlements synced from server', {
        planId: result.planId,
        textPackBalance: result.textPackBalance,
        cosmeticsGranted: result.cosmeticsGranted,
        error: result.error,
      });
    });
    void pullPlayerProfileFromCloud();
  });
  useEffect(() => {
    // Coming back to the tab after real time away: the same away rest Continue runs, counted from when the tab hid.
    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      const live = stateRef.current;
      if (!hiddenAt || !live || !isHydratedRef.current || turnInFlightRef.current) return;
      const away = withAwayRest(live, Date.now() - Math.max(hiddenAt, live.lastUpdated || 0));
      hiddenAt = 0;
      if (away.welcomeBack) setWelcomeBackRecap(away.welcomeBack);
      if (away.state === live) return;
      stateRef.current = away.state;
      setState(away.state);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);
  useEffect(() => {
    // Always surface the IndexedDB save on the hub; cloud slot fills in after auth.
    void refreshSaveSlots();
  }, [refreshSaveSlots]);
  useEffect(() => {
    if (!supabase) {
      debugLogger.record('WARN', 'Supabase not configured — Google OAuth + Ops telemetry disabled', {
        hasUrl: !!import.meta.env.VITE_SUPABASE_URL,
        hasAnonKey: !!import.meta.env.VITE_SUPABASE_ANON_KEY,
      });
      return;
    }
    let active = true;
    void supabase.auth.getSession().then(({ data: { session } }) => {
      if (active) applySupabaseSession(session);
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      applySupabaseSession(session);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [applySupabaseSession]);
  useEffect(() => {
    setTelemetryContext({
      aiProvider: settings.aiProvider,
      engineMode: state?.engineMode ?? null,
      saveId: state?.saveId ?? null,
    });
  }, [settings.aiProvider, state?.engineMode, state?.saveId]);
  useEffect(() => {
    const handleSettingsUpdate = (event: Event) => {
      const customEvent = event as CustomEvent<Settings>;
      if (customEvent.detail) {
        setSettings(customEvent.detail);
        settingsRef.current = customEvent.detail;
        setComicMode(customEvent.detail.visualMode === 'comic');
        setNarrativeMode(customEvent.detail.visualMode === 'narrative');
      }
    };
    window.addEventListener(SETTINGS_EVENT_NAME, handleSettingsUpdate);
    return () => window.removeEventListener(SETTINGS_EVENT_NAME, handleSettingsUpdate);
  }, []);
  const addToast = useCallback((message: string, type: Toast['type'] = 'info') => {
    const id = uid();
    setToasts((prev) => [...prev, { id, message, type }]);
  }, []);
  const offerMemorableAdIfCapHit = useCallback((skippedForCapacity?: boolean) => {
    if (
      skippedForCapacity
      && canOfferRewardedMemorable(settingsRef.current.contentMode)
      && canSoftOffer(stateRef.current, { contentMode: settingsRef.current.contentMode })
    ) {
      setOutOfMemorableAdOffer(true);
    }
  }, []);
  const notifyImageFailure = useCallback((error: unknown) => {
    const now = Date.now();
    if (now - lastImageFailToastAtRef.current < 8000) return;
    lastImageFailToastAtRef.current = now;
    addToast(playerFacingImageFailLine(error), 'info');
  }, [addToast]);
  const sceneImageContext = useCallback((
    visualConsistency?: string,
    playerActionContext?: string
  ): ImagePromptContext => {
    const s = stateRef.current;
    const lastGm = [...(s?.log ?? [])].reverse().find((e) => e.role === 'gm')?.content;
    return {
      visualConsistency,
      playerActionContext,
      characterLook: characterLookForArt(s?.character) || undefined,
      engineMode: s?.engineMode,
      currentLocation: s?.locationSheet?.name || s?.currentLocation,
      campaignPremise: s?.campaignPremise ?? undefined,
      campaignArchetype: s?.campaignArchetype,
      campaignBibleId: s?.campaignBibleId,
      storyText: lastGm,
      sceneFacts: s?.sceneFacts,
    };
  }, []);
  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);
  const persist = useCallbackRef(async (s: GameState) => {
    if (!isHydratedRef.current) return;
    debugLogger.record('STATE_UPDATE', 'Persisting game state to storage', {
      turn: s.turn,
      logEntries: s.log.length,
      storyName: s.storyName
    });
    setSaveStatus('saving');
    await saveGame(s);
    ingestCampaignPlates(s);
    setLastSavedTurn(s.turn);
    // Best-effort cloud SSOT for signed-in players (IndexedDB stays primary offline cache).
    void syncGameToCloud(s, settingsRef.current).then((result) => {
      if (!result.ok && result.error && result.error !== 'Not signed in' && result.error !== 'Supabase not configured') {
        debugLogger.record('ERROR', 'Cloud save sync failed', { error: result.error });
      }
    });
    setSaveStatus('saved');
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => { setSaveStatus('idle'); }, 2500);
  });
  const keepSentLineOnFail = useCallbackRef((line: string) => {
    const sent = line.trim();
    const live = stateRef.current;
    const snap = snapshotRef.current;
    if (live?.log.some((e) => e.role === 'player' && e.content === sent)) {
      const kept = { ...live, pendingTurn: null };
      stateRef.current = kept;
      setState(kept);
      void persist(kept);
    } else if (snap && sent) {
      const playerEntry: LogEntry = {
        id: uid(),
        turn: snap.turn,
        role: 'player',
        content: sent,
        timestamp: Date.now(),
      };
      const kept = { ...snap, log: [...snap.log, playerEntry], pendingTurn: null };
      stateRef.current = kept;
      setState(kept);
      void persist(kept);
    }
    if (sent) setRestoreDraft(sent);
  });
  const pinBlockedDraft = useCallbackRef((line: string) => {
    const blocked = restoreDraftAfterBlock(line, lastInputRef.current);
    lastInputRef.current = blocked; setLastInput(blocked); setRestoreDraft(blocked);
  });
  const clearActionDraft = useCallbackRef(() => {
    lastInputRef.current = ''; setLastInput(''); setRestoreDraft(null);
  });
  const fetchPanelImage = useCallbackRef(async (
    prompt: string,
    settings: Settings,
    promptKind: ImagePromptKind,
    context?: ImagePromptContext,
    hero?: boolean,
    bypassCapacity?: boolean
  ): Promise<string | null> => {
    if (imagesKilled()) {
      debugLogger.record('SYSTEM', 'Ops kill switch: images off');
      if (promptKind === 'milestone-illustration') {
        throw new Error('Hosted image service is unavailable.');
      }
      return null;
    }
    // Classic text: skip routine art; optional memorable-moment splashes still allowed.
    if (!allowsImageGeneration(settings, promptKind)) {
      debugLogger.record('SYSTEM', 'Skipping image generation for classic text mode', { promptKind });
      return null;
    }
    const mode = getContentMode(settings);
    let scenePrompt = prompt;
    if (mode === 'kid') {
      const prepared = prepareKidSafeImagePrompt(prompt, { skipIfUnsalvageable: true });
      if (prepared.skip) {
        debugLogger.record('SYSTEM', 'Skipping kid-unsafe image before API call', {
          promptKind,
        });
        return null;
      }
      scenePrompt = prepared.prompt;
    }
    const builtPrompt = buildImagePromptForKind(scenePrompt, settings, mode, promptKind, context);
    const saveId = stateRef.current?.saveId?.trim() ?? '';
    const promptHash = saveId
      ? hashImageCacheParts([
          saveId,
          promptKind,
          builtPrompt,
          artStyleForImageKind(settings, promptKind),
          settings.colorVariant,
          settings.imageModel,
          mode,
        ])
      : null;
    if (saveId && promptHash) {
      bindSessionImageCache(saveId);
      try {
        const cached = await getSessionCachedImage(saveId, promptHash);
        if (cached) {
          debugLogger.record('STATE_UPDATE', 'Session image cache hit', {
            saveId,
            promptKind,
            promptHash,
          });
          return cached;
        }
      } catch (cacheError) {
        debugLogger.record('WARN', 'Session image cache read failed — generating fresh', {
          error: cacheError instanceof Error ? cacheError.message : String(cacheError),
        });
      }
    }
    const requestImage = (finalPrompt: string) =>
      generateComicImage(finalPrompt, mode, settings, {
        useRawPrompt: true,
        hero: hero === true,
        memorableMoment: promptKind === 'milestone-illustration',
        bypassCapacity: bypassCapacity === true,
        inventoryArt: promptKind === 'item-icon' || promptKind === 'character-portrait',
      });
    const storeIfPossible = async (imageUrl: string | null) => {
      if (!imageUrl || !saveId || !promptHash) return imageUrl;
      try {
        await putSessionCachedImage({
          saveId,
          promptHash,
          imageUrl,
          promptKind,
        });
      } catch {
        // Cache write failures must not fail the turn.
      }
      return imageUrl;
    };
    try {
      const imageUrl = await requestImage(builtPrompt);
      if (!imageUrl) {
        if (promptKind === 'milestone-illustration') {
          throw new Error('Hosted image service is unavailable.');
        }
        return null;
      }
      return await storeIfPossible(imageUrl);
    } catch (e) {
      if (e instanceof ImageModerationError) {
        if (mode === 'kid') {
          notifyImageFailure(e);
          throw e;
        }
        try {
          const softened = buildImagePromptForKind(softenPrompt(scenePrompt), settings, mode, promptKind, context);
          const imageUrl = await requestImage(softened);
          if (!imageUrl) return null;
          return await storeIfPossible(imageUrl);
        } catch (retryErr) {
          notifyImageFailure(retryErr ?? e);
          throw retryErr ?? e;
        }
      }
      debugLogger.record('ERROR', 'Panel image generation failed', {
        error: e instanceof Error ? e.message : String(e),
        prompt: prompt.slice(0, 100),
        promptKind,
        timedOut: e instanceof Error && e.message.includes('timed out'),
      });
      if (promptKind === 'item-icon' || promptKind === 'character-portrait') {
        return null;
      }
      notifyImageFailure(e);
      throw e;
    }
  });
  /** Legendary Loot Video generation — pluggable backend, gracefully returns null until a provider is configured. */
  const fetchLootVideo = useCallbackRef(async (
    prompt: string,
    settings: Settings,
    context?: ImagePromptContext
  ): Promise<string | null> => {
    const mode = getContentMode(settings);
    let scenePrompt = prompt;
    if (mode === 'kid') {
      const prepared = prepareKidSafeImagePrompt(prompt, { skipIfUnsalvageable: true });
      if (prepared.skip) {
        debugLogger.record('SYSTEM', 'Skipping kid-unsafe loot video before API call');
        return null;
      }
      scenePrompt = prepared.prompt;
    }
    const builtPrompt = buildImagePromptForKind(scenePrompt, settings, mode, 'milestone-illustration', context);
    try {
      const videoUrl = await generateVideo(builtPrompt, settings);
      return videoUrl || null;
    } catch (e) {
      debugLogger.record(e instanceof VideoProviderNotConfiguredError ? 'WARN' : 'ERROR', 'Loot video generation failed', {
        error: e instanceof Error ? e.message : String(e),
        prompt: prompt.slice(0, 100),
      });
      return null;
    }
  });
  const schedulePersist = useCallbackRef((snapshot: GameState) => {
    if (persistDebounceRef.current) clearTimeout(persistDebounceRef.current);
    persistDebounceRef.current = setTimeout(() => {
      persist(snapshot);
    }, 800);
  });
  const commitImageState = useCallbackRef((updater: (prev: GameState) => GameState) => {
    const previous = stateRef.current;
    if (!previous) return;
    const updated = updater(previous);
    stateRef.current = updated;
    startTransition(() => {
      setState(updated);
    });
    queueMicrotask(() => {
      schedulePersist(updated);
    });
  });
  /** Immediate state commit when a panel image URL arrives — avoids placeholder lag. */
  const commitPanelImageReady = useCallbackRef((updater: (prev: GameState) => GameState) => {
    const previous = stateRef.current;
    if (!previous) return;
    const updated = updater(previous);
    stateRef.current = updated;
    setState(updated);
    queueMicrotask(() => {
      schedulePersist(updated);
    });
  });
  const enqueueImageGen = useCallbackRef((job: ImageGenJob) => {
    const settings = settingsRef.current;
    if (!allowsImageGeneration(settings, job.promptKind)) {
      debugLogger.record('SYSTEM', 'Skipping image job enqueue for classic text mode', {
        kind: job.kind,
        promptKind: job.promptKind,
      });
      return;
    }
    if (job.kind === 'turn' && job.isMilestone && !job.skipUnlockToast) {
      const entry = stateRef.current?.log.find((e) => e.id === job.entryId);
      addToast(entry?.splashToast?.trim() || `Achievement unlocked — ${splashPlateLabel(entry ?? { turn: 0 })}`, 'success');
    }
    imageGenJobsRef.current.push(job);
    setImageGenEpoch((epoch) => epoch + 1);
  });
  const enqueueVideoGen = useCallbackRef((job: VideoGenJob) => {
    videoGenJobsRef.current.push(job);
    setVideoGenEpoch((epoch) => epoch + 1);
  });
  /** Commits a loot-video URL/status onto its dedicated LogEntry. */
  const commitVideoReady = useCallbackRef((updater: (prev: GameState) => GameState) => {
    const previous = stateRef.current;
    if (!previous) return;
    const updated = updater(previous);
    stateRef.current = updated;
    setState(updated);
    queueMicrotask(() => {
      schedulePersist(updated);
    });
  });
  useEffect(() => {
    if (imageGenRunningRef.current || imageGenJobsRef.current.length === 0) return;
    const jobs = imageGenJobsRef.current.splice(0);
    if (jobs.length === 0) return;
    imageGenRunningRef.current = true;
    const runJobs = async () => {
      try {
        for (const job of jobs) {
          if (job.kind === 'panels') {
            setImagesGenerating(job.prompts.length);
            // Deliberately sequential: starting multiple provider requests at once caused
            // rate-limit failures and stranded panel records in `pending`. Panel N+1 does not
            // begin until panel N has either resolved successfully or been marked `failed`.
            for (const [panelIndex, prompt] of job.prompts.entries()) {
              const commitPanelResult = (imageUrl: string | null, imageStatus: 'ready' | 'failed') => {
                const jobKey = job.jobKeys?.[panelIndex];
                commitPanelImageReady((prev) => {
                  const entry = prev.log.find((e) => e.id === job.entryId);
                  const panel = entry?.panels?.[panelIndex];
                  if (!panel) {
                    if (jobKey) releaseComicJobKey(jobKey);
                    return prev;
                  }
                  if (
                    jobKey
                    && panel.artJobKey
                    && panel.artJobKey !== jobKey
                  ) {
                    debugLogger.record('WARN', 'Discarding stale comic panel attach (job key mismatch)', {
                      entryId: job.entryId,
                      panelIndex,
                      jobKey,
                      panelArtJobKey: panel.artJobKey,
                    });
                    releaseComicJobKey(jobKey);
                    return prev;
                  }
                  if (
                    typeof job.beatRevision === 'number'
                    && typeof panel.beatRevision === 'number'
                    && !shouldAttachComicResult({
                      jobBeatRevision: job.beatRevision,
                      currentBeatRevision: panel.beatRevision,
                    })
                  ) {
                    debugLogger.record('WARN', 'Discarding stale comic panel attach', {
                      entryId: job.entryId,
                      panelIndex,
                      jobBeatRevision: job.beatRevision,
                      panelBeatRevision: panel.beatRevision,
                    });
                    if (jobKey) releaseComicJobKey(jobKey);
                    return prev;
                  }
                  if (imageUrl && jobKey) markComicJobSpent(jobKey);
                  const log = prev.log.map((logEntry) => {
                    if (logEntry.id !== job.entryId || !logEntry.panels?.[panelIndex]) return logEntry;
                    const panels = logEntry.panels.map((p, idx) =>
                      idx === panelIndex
                        ? { ...p, imageUrl, imageStatus }
                        : p
                    );
                    const allSettled = panels.every(
                      (p) =>
                        p.imageStatus === 'ready'
                        || p.imageStatus === 'error'
                        || p.imageStatus === 'failed'
                    );
                    return {
                      ...logEntry,
                      panels,
                      imageStatus: allSettled
                        ? (panels.some((p) => p.imageUrl) ? ('ready' as const) : ('error' as const))
                        : ('pending' as const),
                    };
                  });
                  return { ...prev, log, lastUpdated: Date.now() };
                });
              };
              try {
                debugLogger.record('API_REQUEST', `Generating panel image ${panelIndex + 1}/${job.prompts.length}`, {
                  entryId: job.entryId,
                  prompt: prompt.slice(0, 100),
                  promptKind: job.promptKind,
                });
                const imageUrl = await fetchPanelImage(prompt, settingsRef.current, job.promptKind, sceneImageContext(
                  job.visualContext,
                  panelIndex === 0 ? job.playerActionContext : undefined
                ));
                if (!imageUrl) throw new Error('Image provider returned an empty image URL.');
                commitPanelResult(imageUrl, 'ready');
              } catch (err) {
                debugLogger.record('ERROR', 'Unexpected panel image job failure', {
                  entryId: job.entryId,
                  panelIndex,
                  error: err instanceof Error ? err.message : String(err),
                });
                // Explicit terminal state for this exact panel. The next panel still runs.
                commitPanelResult(null, 'failed');
              } finally {
                setImagesGenerating((count) => Math.max(0, count - 1));
              }
              await yieldToMainThread();
            }
            continue;
          }
          if (job.kind === 'panel-retry') {
            setImagesGenerating((count) => count + 1);
            const panelIndex = job.panelIndex;
            const commitPanelResult = (imageUrl: string | null, imageStatus: 'ready' | 'failed') => {
              commitPanelImageReady((prev) => {
                const log = prev.log.map((entry) => {
                  if (entry.id !== job.entryId || !entry.panels?.[panelIndex]) return entry;
                  const panels = entry.panels.map((panel, idx) =>
                    idx === panelIndex
                      ? { ...panel, imageUrl, imageStatus }
                      : panel
                  );
                  const allSettled = panels.every(
                    (panel) =>
                      panel.imageStatus === 'ready'
                      || panel.imageStatus === 'error'
                      || panel.imageStatus === 'failed'
                  );
                  return {
                    ...entry,
                    panels,
                    imageStatus: allSettled
                      ? (panels.some((panel) => panel.imageUrl) ? ('ready' as const) : ('error' as const))
                      : ('pending' as const),
                  };
                });
                return { ...prev, log, lastUpdated: Date.now() };
              });
            };
            try {
              debugLogger.record('API_REQUEST', 'Retrying failed panel image', {
                entryId: job.entryId,
                panelIndex,
                prompt: job.prompt.slice(0, 100),
              });
              const imageUrl = await fetchPanelImage(job.prompt, settingsRef.current, job.promptKind, sceneImageContext(
                job.visualContext,
                job.playerActionContext
              ));
              if (!imageUrl) throw new Error('Image provider returned an empty image URL.');
              commitPanelResult(imageUrl, 'ready');
            } catch (err) {
              debugLogger.record('ERROR', 'Panel image retry failed', {
                entryId: job.entryId,
                panelIndex,
                error: err instanceof Error ? err.message : String(err),
              });
              commitPanelResult(null, 'failed');
            } finally {
              setImagesGenerating((count) => Math.max(0, count - 1));
            }
            await yieldToMainThread();
            continue;
          }
          if (job.kind === 'turn') {
            setImagesGenerating(job.prompts.length);
            const urls: string[] = [];
            let failMessage: string | undefined;
            for (const prompt of job.prompts) {
              try {
                const imageUrl = await fetchPanelImage(
                  prompt,
                  settingsRef.current,
                  job.promptKind,
                  sceneImageContext(job.visualContext),
                  job.heroImage === true,
                  job.bypassCapacity === true
                );
                if (imageUrl) urls.push(imageUrl);
                else failMessage = failMessage ?? 'Hosted image service is unavailable.';
              } catch (err) {
                failMessage = playerFacingImageFailLine(err);
                debugLogger.record('ERROR', 'Unexpected turn image job failure', {
                  entryId: job.entryId,
                  error: err instanceof Error ? err.message : String(err),
                });
              }
              setImagesGenerating((count) => Math.max(0, count - 1));
              await yieldToMainThread();
            }
            commitImageState((prev) => {
              const log = prev.log.map((entry) => {
                if (entry.id !== job.entryId) return entry;
                if (urls.length > 0) {
                  return {
                    ...entry,
                    imageUrls: urls,
                    imageStatus: 'ready' as const,
                    imageFailMessage: undefined,
                  };
                }
                return {
                  ...entry,
                  entryKind: job.isMilestone ? ('milestone' as const) : entry.entryKind,
                  imageUrls: [],
                  imageStatus: 'error' as const,
                  imageFailMessage: failMessage || 'Hosted image service is unavailable.',
                };
              });
              return { ...prev, log, lastUpdated: Date.now() };
            });
            if (urls.length > 0 && !job.isMilestone) {
              startTransition(() => setCurrentImages(urls));
            }
            continue;
          }
          if (job.kind === 'intro') {
            setImagesGenerating(1);
            try {
              const imageUrl = await fetchPanelImage(job.prompt, settingsRef.current, job.promptKind, sceneImageContext(job.visualContext));
              if (imageUrl) {
                startTransition(() => setCurrentImages([imageUrl]));
              }
            } catch (err) {
              debugLogger.record('ERROR', 'Unexpected intro image job failure', {
                error: err instanceof Error ? err.message : String(err),
              });
            }
            setImagesGenerating(0);
          }
        }
      } catch (err) {
        // Belt-and-suspenders: every job type already isolates its own errors above via its
        // own try/catch, but if something still escapes (for example a state commit bug or
        // abort), any panel/entry that never got a definitive ready/failed status would
        // otherwise stay "pending" forever and the UI spinner would spin indefinitely. Sweep
        // every job from this batch and force-resolve anything still pending to "failed" so
        // the fallback placeholder always renders instead.
        debugLogger.record('ERROR', 'Image generation queue failed unexpectedly — force-resolving stuck panels to error', {
          error: err instanceof Error ? err.message : String(err),
        });
        const stuckEntryIds = new Set(
          jobs
            .filter((j) => j.kind === 'panels' || j.kind === 'panel-retry' || j.kind === 'turn')
            .map((j) => j.entryId)
        );
        if (stuckEntryIds.size > 0) {
          commitPanelImageReady((prev) => {
            const log = prev.log.map((entry) => {
              if (!stuckEntryIds.has(entry.id)) return entry;
              if (entry.panels && entry.panels.length > 0) {
                const panels = entry.panels.map((p) =>
                  p.imageStatus === 'pending' ? { ...p, imageStatus: 'failed' as const } : p
                );
                return {
                  ...entry,
                  panels,
                  imageStatus: entry.imageStatus === 'pending' ? ('error' as const) : entry.imageStatus,
                };
              }
              return entry.imageStatus === 'pending' ? { ...entry, imageStatus: 'error' as const } : entry;
            });
            return { ...prev, log, lastUpdated: Date.now() };
          });
        }
      } finally {
        imageGenRunningRef.current = false;
        setImagesGenerating(0);
        if (imageGenJobsRef.current.length > 0) {
          setImageGenEpoch((epoch) => epoch + 1);
        }
      }
    };
    void runJobs();
  }, [imageGenEpoch, commitImageState, commitPanelImageReady, fetchPanelImage]);
  // Separate queue for Legendary Loot Videos — deliberately isolated from the image queue
  // above so a slow/hanging video request can never delay panel images on later turns.
  useEffect(() => {
    if (videoGenRunningRef.current || videoGenJobsRef.current.length === 0) return;
    const jobs = videoGenJobsRef.current.splice(0);
    if (jobs.length === 0) return;
    let cancelled = false;
    videoGenRunningRef.current = true;
    const runVideoJobs = async () => {
      try {
        for (const job of jobs) {
          if (cancelled) return;
          setVideosGenerating((count) => count + 1);
          let videoUrl: string | null = null;
          try {
            debugLogger.record('API_REQUEST', 'Generating loot video', {
              entryId: job.entryId,
              prompt: job.prompt.slice(0, 100),
            });
            videoUrl = await fetchLootVideo(job.prompt, settingsRef.current, sceneImageContext(job.visualContext));
          } catch (err) {
            debugLogger.record('ERROR', 'Unexpected loot video job failure', {
              entryId: job.entryId,
              error: err instanceof Error ? err.message : String(err),
            });
          }
          if (!cancelled) {
            commitVideoReady((prev) => {
              const log = prev.log.map((entry) =>
                entry.id === job.entryId
                  ? { ...entry, videoUrl: videoUrl ?? null, imageStatus: videoUrl ? ('ready' as const) : ('error' as const) }
                  : entry
              );
              return { ...prev, log, lastUpdated: Date.now() };
            });
          }
          setVideosGenerating((count) => Math.max(0, count - 1));
        }
      } catch (err) {
        debugLogger.record('ERROR', 'Loot video queue failed unexpectedly', {
          error: err instanceof Error ? err.message : String(err),
        });
      } finally {
        videoGenRunningRef.current = false;
        setVideosGenerating(0);
        if (!cancelled && videoGenJobsRef.current.length > 0) {
          setVideoGenEpoch((epoch) => epoch + 1);
        }
      }
    };
    void runVideoJobs();
    return () => {
      cancelled = true;
    };
  }, [videoGenEpoch, commitVideoReady, fetchLootVideo]);
  useEffect(() => {
    if (postCommitTurnRunningRef.current || postCommitTurnEffectsRef.current.length === 0) return;
    const batches = postCommitTurnEffectsRef.current.splice(0);
    postCommitTurnRunningRef.current = true;
    const runPostCommitEffects = async () => {
      try {
        for (const batch of batches) {
          try {
            await persist(batch.snapshot);
          } catch (persistError) {
            debugLogger.record('ERROR', 'Turn state persistence failed after commit', {
              error: persistError instanceof Error ? persistError.message : String(persistError),
            });
          }
          for (const imageJob of batch.imageJobs) {
            enqueueImageGen(imageJob);
          }
          if (batch.videoJob) {
            enqueueVideoGen(batch.videoJob);
          }
        }
      } finally {
        postCommitTurnRunningRef.current = false;
        if (postCommitTurnEffectsRef.current.length > 0) {
          setPostCommitTurnEpoch((epoch) => epoch + 1);
        }
      }
    };
    void runPostCommitEffects();
  }, [postCommitTurnEpoch, enqueueImageGen, enqueueVideoGen, persist]);
  // Explicitly defined loadDungeon function to resolve the ReferenceError
  const loadDungeon = useCallbackRef((blueprintId: string, dungeonName: string, isProcedural: boolean = false, tier: MapTier = 4, nodeCount?: number) => {
    const previous = stateRef.current;
    if (!previous) return;
    let dungeonState = initializeDungeon(blueprintId, dungeonName, isProcedural, tier, previous.currentCoordinates, nodeCount);
    dungeonState = seedDungeonState(dungeonState, previous.seed || 'seed');
    if (settingsRef.current.fogRevealThreshold === 'full') {
      dungeonState.visitedNodeIds = dungeonState.nodes.map(n => n.id);
    }
    const locMem = advanceLocationMemory(previous, dungeonName);
    const sheet = mergeSheetWithNode(
      locMem.locationSheet ?? ensureLocationSheet({ ...previous, ...locMem }),
      currentDungeonNode(dungeonState)
    );
    const updated: GameState = {
      ...previous,
      ...locMem,
      locationSheet: sheet,
      activeDungeon: dungeonState,
      currentLocation: dungeonName,
      timeline: mergeTimeline(previous.timeline, [
        {
          id: uid(),
          turn: previous.turn,
          kind: 'dungeon',
          text: `Entered dungeon: ${dungeonName}`,
          at: Date.now(),
        },
      ]),
      lastUpdated: Date.now(),
    };
    stateRef.current = updated;
    setState(updated);
    void persist(updated);
    addToast(`Entered: ${dungeonName}`, 'info');
  });
  const hydratePlayFromLog = useCallbackRef((opts?: { persist?: boolean }) => {
    const previous = stateRef.current;
    if (!previous) return;
    const blob = harvestPlayText(previous.log, [
      previous.currentLocation ?? '',
      previous.locationSheet?.name ?? '',
    ]);
    const clamped = clampLeakedOpeningQuests(previous);
    const quests = clamped.quests ?? [];
    const harvested = extractNamedPlaces(blob);
    const place = mapAnchorName(
      previous.currentLocation || previous.locationSheet?.name,
      harvested
    );
    // Interior floor plans: harvested rooms only. Street maps: also seed Act-3 hub pins.
    const landmarks = isInteriorPlace(place)
      ? harvested
      : mergeHubLandmarks(harvested, previous, place);
    let areaMap = previous.activeDungeon ?? null;
    const vessel = placeVessel(previous, place, blob);
    // Sticky per place: a vessel the log establishes stays a ship on every later visit.
    const stampedPlaces = stampPlaceVessel(previous, place, vessel).places;
    if (!isExplorableDungeon(areaMap)) {
      areaMap = resolvePlayAreaMap(
        areaMap,
        place,
        landmarks,
        previous.currentCoordinates,
        previous.seed || previous.saveId || 'interior',
        {
          visitedLandmarkNames: visitedHubLandmarkNames(previous),
          allowInterior: cameraAllowsInteriorMap(previous),
          underground: (site) => previewDungeonCard(previous, site),
          vessel,
        }
      );
    }
    const nextLocation = resolveNextLocation(previous, {
      proposed: isGenericMapPlace(previous.currentLocation) && place ? place : previous.currentLocation,
    });
    const questsChanged = JSON.stringify(quests) !== JSON.stringify(previous.quests ?? []);
    const mapChanged = areaMap !== previous.activeDungeon;
    const locationChanged = nextLocation !== previous.currentLocation;
    const vesselStamped = stampedPlaces !== previous.places;
    if (!questsChanged && !mapChanged && !locationChanged && !vesselStamped) return;
    const sheet = previous.locationSheet
      ? normalizeSheetAuthority(previous.locationSheet, areaMap)
      : previous.locationSheet;
    const updated: GameState = {
      ...previous,
      quests,
      places: stampedPlaces,
      activeDungeon: areaMap,
      currentLocation: nextLocation,
      locationSheet: sheet ?? previous.locationSheet,
      lastUpdated: Date.now(),
    };
    stateRef.current = updated;
    setState(updated);
    if (opts?.persist !== false) void persist(updated);
  });
  const ensureLocalMap = useCallbackRef(() => {
    hydratePlayFromLog();
  });
  const ensureTownLayout = useCallbackRef((settlementId: string) => {
    const previous = stateRef.current;
    if (!previous || !settlementId) return;
    const next = discoverTownLayout(previous, settlementId);
    if (next === previous) return;
    stateRef.current = next;
    setState(next);
    void persist(next);
  });
  const ensureSavedWorldGeography = useCallbackRef(() => {
    const previous = stateRef.current;
    if (!previous?.worldAtlas) return;
    if (previous.worldAtlas.geography?.coasts?.length) {
      const repaired = ensureWorldTradeRoads(previous);
      if (repaired !== previous) {
        stateRef.current = repaired;
        setState(repaired);
        void persist(repaired);
      }
      return;
    }
    void ensureWorldGeography(previous.worldAtlas, previous.seed || previous.saveId).then((atlas) => {
      const latest = stateRef.current;
      if (!latest?.worldAtlas || latest.worldAtlas.geography?.coasts?.length) return;
      const next = ensureWorldTradeRoads(attachWorldGeography({ ...latest, worldAtlas: atlas }, atlas.geography!));
      stateRef.current = next;
      setState(next);
      void persist(next);
    });
  });
  const moveDungeonNode = useCallbackRef((targetNodeId: string) => {
    const previous = stateRef.current;
    if (!previous?.activeDungeon) return;
    if (isCombatLocked(previous)) {
      addToast('Combat in progress — resolve the fight or flee before moving.', 'error');
      return;
    }
    if (isDoorLockedFor(previous.activeDungeon, targetNodeId, skillRanksOf(previous.character))) {
      const lock = previous.activeDungeon.nodes.find((n) => n.id === targetNodeId)?.hidden?.doorLock;
      if (lock) addToast(skillGateBlockedLine('The door', lock, previous), 'error');
      return;
    }
    let updatedDungeon = moveToNode(previous.activeDungeon, targetNodeId, skillRanksOf(previous.character));
    updatedDungeon = seedDungeonState(updatedDungeon, previous.seed || 'seed');
    const threshold = settingsRef.current.fogRevealThreshold ?? 'adjacent';
    // Interior floor plans show the full building outline; only mark rooms the player entered.
    if (!isInteriorMap(updatedDungeon)) {
      if (threshold === 'full') {
        updatedDungeon.visitedNodeIds = updatedDungeon.nodes.map(n => n.id);
      } else if (threshold === 'adjacent') {
        const currentNode = updatedDungeon.nodes.find(n => n.id === targetNodeId);
        if (currentNode) {
          const visited = new Set([...updatedDungeon.visitedNodeIds, ...currentNode.connections]);
          updatedDungeon.visitedNodeIds = Array.from(visited);
        }
      }
    }
    const node = currentDungeonNode(updatedDungeon);
    const placeName = node
      ? dungeonHereLabel(updatedDungeon.dungeonName, node.name)
      : previous.currentLocation;
    const locMem = advanceLocationMemory(previous, placeName);
    const sheet = mergeSheetWithNode(
      locMem.locationSheet ?? ensureLocationSheet({ ...previous, ...locMem }),
      node
    );
    const updated = {
      ...previous,
      ...locMem,
      locationSheet: sheet,
      activeDungeon: updatedDungeon,
      lastUpdated: Date.now(),
    };
    stateRef.current = updated;
    setState(updated);
    void persist(updated);
  });
  const exitDungeon = useCallbackRef(() => {
    const previous = stateRef.current;
    if (!previous) return;
    if (isCombatLocked(previous)) {
      addToast('Combat in progress — resolve the fight or flee before leaving.', 'error');
      return;
    }
    const backName = previous.previousLocationSheet?.name || previous.currentLocation || 'Outside';
    const locMem = advanceLocationMemory(previous, backName);
    // O1-C — any interior parks/condenses (map + deltas); never drop the layout.
    const updated = isDungeonCard(previous.activeDungeon)
      ? { ...parkDungeonCard(previous, { toSite: true }), lastUpdated: Date.now() }
      : previous.activeDungeon
        ? {
            ...closeDungeon(
              { ...previous, ...locMem },
              { cleared: !!previous.activeDungeon.cleared, summary: 'Left interior' }
            ),
            lastUpdated: Date.now(),
          }
        : {
            ...previous,
            ...locMem,
            activeDungeon: engineExitDungeon(),
            lastUpdated: Date.now(),
          };
    stateRef.current = updated;
    setState(updated);
    void persist(updated);
    setShowMapModal(false);
    addToast('Exited active map zone', 'info');
  });
  /** A sheet from the character builder page: the same confirm page as the inn-book chips. */
  const applyBuiltSheet = useCallbackRef((sheet: unknown) => {
    const current = stateRef.current;
    if (!current || busy || turnInFlightRef.current || !tabletopCreationPending(current)) return;
    const built = takeBuiltSheet(withHouseRules(current, settingsRef.current), sheet);
    stateRef.current = built;
    setState(built);
    void persist(built);
  });
  /** The main-quest popup: carry on in the open world, or end the run (story RPG takes its ending) and open New Game. */
  const answerMainQuestEnd = useCallbackRef((choice: 'continue' | 'finish') => {
    const current = stateRef.current;
    if (!current || busy || turnInFlightRef.current) return;
    let next = keepPlayingAfterMainQuest(current);
    if (choice === 'finish') {
      const done = finishMainQuest(current);
      const at = Date.now();
      const rows: LogEntry[] = done.receipts.length
        ? [{ id: uid(), turn: done.state.turn, role: 'system', content: done.receipts.join('\n'), timestamp: at }]
        : [];
      next = { ...done.state, log: [...done.state.log, ...rows], lastUpdated: at };
    }
    stateRef.current = next;
    setState(next);
    void persist(next);
    if (choice === 'finish') setShowNewGame(true);
  });
  /** `typed` is true only for a line from the free-typing box (D-100). */
  const sendAction = useCallbackRef(async (input: string, typed = false) => {
    const host: LiveTurnHost = {
      stateRef,
      setState,
      settingsRef,
      settings,
      busy,
      turnPhase,
      streamingReveal,
      turnInFlightRef,
      turnAbortRef,
      snapshotRef,
      lastInputRef,
      lastInputTypedRef,
      phaseTimersRef,
      postCommitTurnEffectsRef,
      comicModeRef,
      narrativeModeRef,
      lastComicBeatKeyRef,
      pendingEffectsRef,
      setBusy,
      setError,
      setErrorKind,
      setShowLoadingOverlay,
      setRetryStatus,
      setTurnPhase,
      setStreamingReveal,
      setCanRewind,
      setLastInput,
      setRestoreDraft,
      setPostCommitTurnEpoch,
      setUnlockedQuests,
      setFailedQuests,
      setOutOfTurnsAdOffer,
      addToast,
      pinBlockedDraft,
      persist,
      voice,
      resetTurnUi,
      keepSentLineOnFail,
      hydratePlayFromLog,
      clearPhaseTimers,
      startStreamingReveal,
      enqueueImageGen,
      offerMemorableAdIfCapHit,
      paintLiveOpeningPage,
      extractChoicesFromText,
    };
    await resolveTurn(host, input, typed);
  });
  const acceptPendingTurn = useCallbackRef(() => {
    const previous = stateRef.current;
    if (!previous?.pendingTurn) return;
    const proposed = getProposedState(previous.pendingTurn);
    if (!proposed) {
      addToast('Pending turn data missing — discard and retry', 'error');
      return;
    }
    const accepted = acceptProposedState(
      previous,
      proposed,
      previous.pendingTurn.expectedRevision
    );
    if (!accepted.ok) {
      addToast(accepted.reason, 'error');
      return;
    }
    const committed = accepted.committed;
    stateRef.current = committed;
    setState(committed);
    void persist(committed);
    const effects = pendingEffectsRef.current;
    pendingEffectsRef.current = null;
    if (effects) {
      if (settingsRef.current.ttsEnabled) {
        const speech = withChoicesSpeech(effects.speech, committed.choices, settingsRef.current.readChoicesAloud);
        if (speech.kind === 'sequence') {
          voice.speakSequence(speech.texts, { entryId: effects.speech.entryId });
        } else {
          voice.speak(speech.text, { entryId: effects.speech.entryId });
        }
      }
      postCommitTurnEffectsRef.current.push({ ...effects, snapshot: committed });
      setPostCommitTurnEpoch((epoch) => epoch + 1);
    }
    snapshotRef.current = null;
    setCanRewind(false);
    addToast('Turn committed to World State Ledger', 'info');
  });
  const discardPendingTurn = useCallbackRef(() => {
    const snapshot = snapshotRef.current;
    pendingEffectsRef.current = null;
    if (snapshot) {
      stateRef.current = { ...snapshot, pendingTurn: null };
      setState({ ...snapshot, pendingTurn: null });
      void persist({ ...snapshot, pendingTurn: null });
      snapshotRef.current = null;
      setCanRewind(false);
    } else {
      const previous = stateRef.current;
      if (!previous) return;
      const cleared = {
        ...previous,
        pendingTurn: null,
        log: previous.log.filter((e) => e.id !== previous.pendingTurn?.playerEntryId),
      };
      stateRef.current = cleared;
      setState(cleared);
      void persist(cleared);
    }
    addToast('Pending turn discarded', 'info');
  });
  const editPendingNarrative = useCallbackRef((narrative: string) => {
    const previous = stateRef.current;
    if (!previous?.pendingTurn) return;
    const updated = withEditedNarrative(previous.pendingTurn, narrative);
    const next = { ...previous, pendingTurn: updated };
    stateRef.current = next;
    setState(next);
  });
  const rerollPendingTurn = useCallbackRef(async () => {
    const previous = stateRef.current;
    const action = previous?.pendingTurn?.playerAction;
    if (!previous || !action) return;
    // Roll back to pre-action snapshot, then resubmit the same action.
    const snapshot = snapshotRef.current;
    pendingEffectsRef.current = null;
    if (snapshot) {
      stateRef.current = { ...snapshot, pendingTurn: null };
      setState({ ...snapshot, pendingTurn: null });
    } else {
      stateRef.current = { ...previous, pendingTurn: null };
      setState({ ...previous, pendingTurn: null });
    }
    await sendAction(action);
  });
  const startNewGame = useCallbackRef(async (
    character: Partial<GameState['character']>,
    storyName?: string,
    engineMode: EngineMode = 'litrpg',
    gmStrictness: GmStrictness = 'standard',
    archetype?: CampaignArchetype,
    selectedVisualMode?: 'comic' | 'classic',
    selectedArtStyle?: ArtStylePreset,
    classicMemorableImages?: boolean,
    comicLayout?: Settings['comicLayout'],
    comicReadingDirection?: Settings['comicReadingDirection'],
    bibleId?: string,
    customTabletopRules?: string,
    playerBible?: CampaignBible,
    gmPersonality?: GmPersonalityId,
    systemPersonality?: SystemPersonalityId,
    useUsualSelf?: boolean,
    openerSeed?: string,
    sessionZero?: SessionZero | null,
  ) => {
    debugLogger.beginPlaySession('new-game');
    setWelcomeBackRecap(null);
    if (settingsRef.current.ttsEnabled) {
      voice.primeTts();
    }
    if (!googleUserRef.current || googleUserRef.current.isGuest) {
      addToast('Sign in with Google to play.', 'error');
      setBootPhase('auth');
      return;
    }
    if (
      selectedVisualMode ||
      selectedArtStyle ||
      typeof classicMemorableImages === 'boolean' ||
      comicLayout ||
      comicReadingDirection
    ) {
      const updated = { ...settingsRef.current } as Settings;
      if (isTesterCohort()) {
        updated.visualMode = 'classic';
        updated.artStylePreset = 'classic-book';
        updated.classicMemorableImages = false;
      } else if (selectedVisualMode) {
        updated.visualMode = selectedVisualMode;
        if (selectedVisualMode === 'classic') {
          updated.artStylePreset = 'classic-book';
        } else if (selectedArtStyle) {
          updated.artStylePreset = selectedArtStyle;
        }
      } else if (selectedArtStyle) {
        updated.artStylePreset = selectedArtStyle;
      }
      if (!isTesterCohort() && typeof classicMemorableImages === 'boolean') {
        updated.classicMemorableImages = classicMemorableImages;
      }
      if (comicLayout) updated.comicLayout = comicLayout;
      if (comicReadingDirection) updated.comicReadingDirection = comicReadingDirection;
      setSettings(updated);
      settingsRef.current = updated;
      saveSettings(updated);
      setComicMode(updated.visualMode === 'comic');
      setNarrativeMode(false);
    }
    const bible = playerBible ?? (bibleId ? getCampaignBibleById(bibleId) : undefined);
    if (bible && isKidRestrictedCampaign(bible) && settingsRef.current.contentMode === 'kid') {
      addToast(
        isNsfwCampaign(bible)
          ? 'This adventure is NSFW. Exit Kid Mode (PIN) to play it.'
          : `This adventure is ${bible.ageRating}+. Exit Kid Mode (PIN) to play it.`,
        'error'
      );
      return;
    }
    const resolvedArchetype = bible?.archetype ?? archetype;
    const resolvedName =
      storyName?.trim()
      || (bible ? formatCampaignStoryName(bible.title) : undefined);
    const base = createInitialState(resolvedName, engineMode, resolvedArchetype, openerSeed);
    const seeded = bible
      ? seedStateFromCampaignBible(base, bible)
      : seedStateFromArchetype(base, engineMode, resolvedArchetype ?? base.campaignArchetype);
    const namedSeeded = bible
      ? { ...seeded, storyName: resolvedName || formatCampaignStoryName(bible.title) }
      : seeded;
    const introContent = buildArchetypeIntro(
      engineMode,
      resolvedArchetype ?? 'ai_random',
      character.name ?? 'Survivor',
    );
    const mergedCharacterRaw = bible
      ? applyCampaignCharacter({ ...namedSeeded.character, ...character }, bible)
      : { ...namedSeeded.character, ...character };
    const profile = loadPlayerProfile();
    const applyProfile =
      useUsualSelf !== false
      && !!profile.preferredName.trim()
      && (useUsualSelf === true || characterNameIsGeneric(mergedCharacterRaw.name));
    const mergedCharacter = ensureStarterLookCharacter(
      applyProfile
        ? applyUsualSelfToCharacter(mergedCharacterRaw, profile)
        : mergedCharacterRaw
    );
    const openingMode = resolveOpeningMode(bible, engineMode);
    const openingPromptsRaw = resolveOpeningPrompts(
      bible,
      engineMode,
      resolvedArchetype ?? namedSeeded.campaignArchetype
    );
    const registrar = resolveOpeningRegistrar(
      bible,
      engineMode,
      resolvedArchetype ?? namedSeeded.campaignArchetype
    );
    const picked = resolveOpeningHookPick(bible, namedSeeded.seed);
    const coverAnswers = seedCoverAnswers(bible, mergedCharacter, picked?.location);
    const aloneArrival = isAloneArrivalPick(picked);
    const openingPrompts = openingPromptsRaw;
    const authoredBibleId = bible?.id ?? namedSeeded.campaignBibleId;
    const umbraBookNew = isAuthoredPyoaBook(authoredBibleId);
    const pendingCovers = umbraBookNew
      ? []
      : pendingRequiredCovers(openingPrompts, mergedCharacter, openingMode, coverAnswers);
    const authoredBoot = umbraBookNew
      ? initAuthoredPyoaGameState(
          {
            ...namedSeeded,
            engineMode: 'pyoa',
            campaignBibleId: authoredBibleId,
          },
          authoredBibleId!
        )
      : null;
    const umbraSpine = authoredBoot?.pyoaSpine;
    const umbraStartChips = authoredBoot
      ? (authoredPyoaChoiceLabels(authoredBoot).length
          ? authoredPyoaChoiceLabels(authoredBoot)
          : spineChoiceLabels({
              ...namedSeeded,
              engineMode: 'pyoa',
              campaignBibleId: authoredBibleId,
              pyoaSpine: umbraSpine,
            }))
      : [];
    const pickedHook = picked?.text;
    const pickedHookFallback = picked?.page1 || picked?.fallback;
    const pickedHookId = compilePointerCardSlots({
      ...namedSeeded,
      currentLocation: picked?.location || namedSeeded.currentLocation,
      openingEstablishment: {
        pending: [],
        answers: {},
        complete: false,
        pickedHook,
        pickedHookFallback,
        aloneArrival,
      },
    } as GameState)?.id;
    const seededHookLock = seedHookLockFromPickedHook(pickedHook, pickedHookFallback, 0);
    const honeymoon = storyStartTextTurnsForTier(settingsRef.current.subscriptionTier ?? 'free');
    const rawNewState: GameState = clampLeakedOpeningQuests({
      ...namedSeeded,
      gmStrictness,
      character: mergedCharacter,
      currentLocation:
        picked?.location
        || coverAnswers.where
        || bible?.startingLocation
        || namedSeeded.currentLocation,
      currentCoordinates: { q: 0, r: 0, tier: 2, z: 0 },
      choices: umbraBookNew
        ? umbraStartChips
        : pendingCovers.length
          ? establishmentChoices(pendingCovers, namedSeeded)
          : [],
      pyoaSpine: umbraSpine ?? namedSeeded.pyoaSpine,
      pyoaBookPlay: authoredBoot?.pyoaBookPlay ?? namedSeeded.pyoaBookPlay,
      log: [],
      worldLedger: seedWorldLedgerFactions(emptyWorldLedger(), bible),
      places: keepKnownPlaces(
        namedSeeded.places,
        seedStoryPlaces(
          seedWorldMapPlaces(
            seedOutdoorHubPlaces([], bible, namedSeeded.worldAtlas),
            namedSeeded.worldAtlas,
            { seed: namedSeeded.seed, authoredQuestCount: (s) => hubLinkedQuestCount(bible, s) }
          ),
          bible,
          hubsForBible(bible).length > 0
        ),
        picked?.location || coverAnswers.where || bible?.startingLocation || namedSeeded.currentLocation
      ),
      sandboxAwardKeys: [],
      mapFocusPlace: null,
      pendingGeneratedOpening: true,
      storyStartTextTurnsRemaining: honeymoon,
      openingEstablishment: {
        pending: pendingCovers,
        answers: coverAnswers,
        complete: umbraBookNew || pendingCovers.length === 0,
        registrar,
        sceneWritten: false,
        mode: openingMode,
        pickedHook,
        pickedHookId,
        pickedHookFallback,
        aloneArrival,
        hookLock: seededHookLock,
        castNpcIds: picked?.castNpcIds ?? [],
        ...(picked?.card ? { card: picked.card } : {}),
      },
      customTabletopRules:
        engineMode === 'dnd' ? clipCustomTabletopRules(customTabletopRules).text || undefined : undefined,
      sessionZero: engineMode === 'dnd' ? sessionZeroOf(sessionZero) : null,
      gmPersonality:
        engineMode === 'dnd' || engineMode === 'rpg' || engineMode === 'pyoa'
          ? engineMode === 'pyoa'
            ? resolvePyoaGmPersonality(gmPersonality)
            : engineMode === 'rpg'
              ? resolveRpgGmPersonality(gmPersonality)
              : resolveTabletopGmPersonality(gmPersonality)
          : undefined,
      systemPersonality:
        engineMode === 'litrpg' ? resolveLitrpgSystemPersonality(systemPersonality) : undefined,
    });
    const sealedNewState = ensureSealedOpeningBag(settleCreationClass(rawNewState), openingPromptsRaw);
    const pinnedNames = aloneArrival
      ? []
      : resolveOpeningPinnedNames(
          {
            ...sealedNewState,
            openingEstablishment: {
              ...sealedNewState.openingEstablishment!,
              pickedHook,
              pickedHookFallback,
              aloneArrival,
            },
          },
          bible
        );
    const withPinnedPresent = pinnedNames.length
      ? applyPresenceFacts(
          {
            ...sealedNewState,
            openingEstablishment: {
              ...sealedNewState.openingEstablishment!,
              pinnedNpcNames: pinnedNames,
            },
          },
          {
            present: [
              ...(sealedNewState.sceneFacts?.present ?? []).filter(
                (p) => !pinnedNames.some((n) => n.toLowerCase() === p.toLowerCase())
              ),
              ...pinnedNames,
            ],
          }
        )
      : {
          ...sealedNewState,
          openingEstablishment: {
            ...sealedNewState.openingEstablishment!,
            pinnedNpcNames: pinnedNames,
          },
        };
    const pinnedState = ensureOpeningNpcPinned(withPinnedPresent, bible);
    // Seed the rite only after attachOpeningInstance so the journal uses minted
    // names, not a pre-attached catalog "Sign the pact" / Orel Vane quest.
    let newState = seedOpeningCastLocations(
      mergePreferredProfileIntoOpening(
        withUpdatedHookArc(
          ensureCampaignContract(
            {
              ...pinnedState,
              quests: enrichQuests(pinnedState.quests ?? []),
              recentBeatFingerprints: [],
              stateTxLog: [],
            },
            bible
          )
        )
      ).state
    );
    if (!umbraBookNew) {
      const spineCtx = hookCtxFromState({
        ...newState,
        openingEstablishment: {
          ...(newState.openingEstablishment ?? { pending: [], answers: {}, complete: false }),
          pickedHook: picked?.text,
          pickedHookFallback: picked?.page1 || picked?.fallback,
        },
      });
      const spineMatch = withMatchedLitRpgSpine(bible?.starterQuests ?? [], spineCtx);
      const privateSpineId = spineMatch.find((s) => /-spine-/.test(s.id))?.id;
      newState = attachOpeningInstance(newState, snapshotFromPickedHook(picked), picked?.text);
      if (privateSpineId || newState.openingEstablishment) {
        newState = {
          ...newState,
          openingEstablishment: {
            ...newState.openingEstablishment!,
            ...(privateSpineId ? { privateSpineId } : {}),
          },
        };
      }
    }
    newState = ensureOpeningRite(newState);
    setState(newState);
    stateRef.current = newState;
    clearActionDraft();
    bindSessionImageCache(newState.saveId);
    isHydratedRef.current = true;
    debugLogger.record('STATE_UPDATE', 'New game state created and hydrated', {
      turn: newState.turn,
      storyName: newState.storyName,
      engineMode: newState.engineMode,
      logEntries: newState.log.length
    });
    persist(newState);
    recordStoryStarted();
    setShowNewGame(false);
    setUnlockedQuests([]);
    setFailedQuests([]);
    setBusy(true);
    setError(null);
    try {
      // q50-MAP2 — opening HERE on the place record with hub-graph exits (no atlas / discovered write).
      newState = ensurePlaceOnMap(newState, newState.currentLocation);
      if (!umbraBookNew) {
        const pendingNow = newState.openingEstablishment?.pending ?? [];
        const coversOpen = pendingNow.length > 0 && newState.openingEstablishment?.complete !== true;
        // Brief 21 / H15 — tabletop sheet before page 1. Never send the opening request
        // until Begin play (or an already-final sheet). Covers stay chips-only beside creation.
        if (engineMode === 'dnd' && !tabletopSheetIsFinal(newState)) {
          const originChoices = coversOpen ? establishmentChoices(pendingNow, newState) : [];
          const committed = beginTabletopCreation({
            ...newState,
            turn: (newState.turn ?? 0) + 1,
            log: [],
            choices: originChoices,
            pendingGeneratedOpening: true,
            openingEstablishment: {
              ...newState.openingEstablishment!,
              sceneWritten: false,
            },
            lastUpdated: Date.now(),
          });
          stateRef.current = committed;
          setState(committed);
          void persist(committed);
        } else if (coversOpen) {
          // Name / origin covers are chips only — no canned startLine+question GM page.
          // First book story entry is the live AI opening after covers complete.
          const originChoices = establishmentChoices(pendingNow, newState);
          const committed = beginTabletopCreation({
            ...newState,
            turn: (newState.turn ?? 0) + 1,
            log: [],
            choices: originChoices,
            pendingGeneratedOpening: true,
            openingEstablishment: {
              ...newState.openingEstablishment!,
              sceneWritten: false,
            },
            lastUpdated: Date.now(),
          });
          stateRef.current = committed;
          setState(committed);
          void persist(committed);
        } else {
          const painted = await paintLiveOpeningPage(newState, settingsRef.current);
          stateRef.current = painted.state;
          setState(painted.state);
          if (!painted.failed && settingsRef.current.ttsEnabled) {
            const last = [...painted.state.log].reverse().find((e) => e.role === 'gm');
            if (last) voice.speak(painted.prose, { entryId: last.id });
          }
          void persist(painted.state);
          if (painted.unlocks.length) setUnlockedQuests(painted.unlocks);
        }
      } else {
      // Stitch first — page 1 is a committed card scene. GM continues that lock.
      const stitchText = authoredPyoaPageText(authoredBoot ?? newState) || authoredStartPage();
      const openingTurnEarly = newState.turn + 1;
      const seededEarly = seedOpeningSceneFacts({ ...newState, turn: openingTurnEarly });
      const factsEarly = applyCommittedNarrative(
        { ...newState, sceneFacts: seededEarly, turn: openingTurnEarly },
        stitchText,
        openingTurnEarly
      );
      const lockedEst = newState.openingEstablishment
        ? { ...newState.openingEstablishment, sceneWritten: true }
        : newState.openingEstablishment;
      const stitchGmEarly: LogEntry = withLitrpgSystemWindow(
        {
          id: uid(),
          turn: newState.turn,
          role: 'gm',
          content: stitchText,
          timestamp: Date.now(),
          systemLog: [formatOpeningCardChrome(newState)],
        },
        newState
      );
      const lockedOpening: GameState = {
        ...newState,
        turn: openingTurnEarly,
        sceneFacts: factsEarly,
        log: [stitchGmEarly],
        openingEstablishment: lockedEst,
        lastUpdated: Date.now(),
      };
      stateRef.current = lockedOpening;
      setState(lockedOpening);
      void persist(lockedOpening);
      // Page 1 is the stitch already on screen. A later GM rewrite is what
      // swapped a readable opener for "someone here" salad on live 08d.
      const openingRaw = stitchText;
      let openingText = stitchText;
      openingText = ensureSystemReceipt(newState, sanitizeOpeningNarration(openingText));
      openingText = enforcePerspective(openingText, settingsRef.current, newState.character.name);
      if (settingsRef.current.contentMode === 'kid') {
        openingText = filterKidModeText(openingText);
      }
      if (umbraBookNew) {
        openingText =
          authoredPyoaPageText(authoredBoot ?? newState) ||
          authoredStartPage() ||
          stitchText;
        const diceOpen = authoredPyoaDiceLine(authoredBoot ?? newState);
        if (diceOpen) openingText = `${openingText}\n\n${diceOpen}`;
      }
      void extractChoicesFromText(openingText, newState);
      const cleanOpening = stripChoiceList(openingText);
      if (isBlankOpeningProse(cleanOpening) || openingProseLeaksStructuredJson(cleanOpening)) {
        const failed = buildFailedStorytellerPage(newState).state;
        stateRef.current = failed;
        setState(failed);
        void persist(failed);
      } else {
      const openingBible = resolveActiveCampaignBible(newState) ?? getCampaignBibleById(newState.campaignBibleId ?? '');
      // Never unlock / modal during name-look covers — dim overlay blocked play on mobile.
      const journalReady =
        !questsLockedDuringOpening(newState)
        && newState.openingEstablishment?.complete === true;
      const questsAfterScene = journalReady
        ? revealLocalStarterQuest(
            newState.quests ?? [],
            withMatchedLitRpgSpine(
              openingBible?.starterQuests ?? [],
              hookCtxFromState(newState)
            ),
            starterArrival(newState)
          )
        : newState.quests ?? [];
      const openingUnlocks = journalReady
        ? newlyRevealedQuests(newState.quests ?? [], questsAfterScene)
        : [];
      const openingTurn = newState.turn + 1;
      const openingEvents = parseActionTags(openingRaw || openingText);
      const openingMemorable = decideClassicMemorable(
        {
          settings: settingsRef.current,
          state: newState,
          turn: openingTurn,
          storyText: cleanOpening,
          writerTag: eventsToMilestone(openingEvents),
          events: openingEvents,
          lootVideo: eventsToLootVideo(openingEvents),
          isOpeningSceneTurn: true,
          characterHp: newState.character.hp,
          characterConditions: newState.character.conditions ?? [],
          gainedItems: [],
        },
        canSpend('memorable')
      );
      offerMemorableAdIfCapHit(openingMemorable.skippedForCapacity);
      const harvestedOpening = umbraBookNew
        ? {
            ...(newState.openingEstablishment ?? {
              pending: [] as NonNullable<GameState['openingEstablishment']>['pending'],
              answers: {},
              complete: true,
            }),
            pending: [],
            complete: true,
            sceneWritten: true,
          }
        : newState.openingEstablishment
          ? applyHarvestedOpeningCovers(newState.openingEstablishment, cleanOpening)
          : newState.openingEstablishment;
      const openingChoicesForPad = umbraBookNew
        ? spineChoiceLabels(ensurePyoaSpine(newState))
        : harvestedOpening?.pending?.length
          ? establishmentChoices(harvestedOpening.pending, newState)
          : coverContinuePads({
              ...newState,
              openingEstablishment: harvestedOpening ?? newState.openingEstablishment,
            });
      const openingEstForPad = harvestedOpening
        ? { ...harvestedOpening, sceneWritten: true }
        : harvestedOpening;
      const openingGmBase: LogEntry = {
        id: uid(),
        turn: newState.turn,
        role: 'gm',
        content: cleanOpening,
        timestamp: Date.now(),
        systemLog: [
          formatOpeningCardChrome(newState),
          ...litrpgOpeningSystemPing(newState),
          ...openingUnlocks.map((q) => `Quest Unlocked: ${q.name}`),
        ],
        ...memorableLogFields(openingMemorable),
      };
      const openingGm = withLitrpgSystemWindow(
        withOfferedChoices(openingGmBase, {
          ...newState,
          choices: openingChoicesForPad,
          openingEstablishment: openingEstForPad,
          log: [openingGmBase],
        }),
        newState
      );
      const seeded = seedOpeningSceneFacts({ ...newState, turn: openingTurn });
      const sceneFacts = applyCommittedNarrative(
        { ...newState, sceneFacts: seeded, turn: openingTurn },
        cleanOpening,
        openingTurn
      );
      const committed: GameState = beginTabletopCreation(placeQuestGivers({
        ...newState,
        turn: openingTurn,
        sceneFacts,
        quests: questsAfterScene,
        log: [openingGm],
        choices: openingChoicesForPad,
        pendingGeneratedOpening: false,
        openingEstablishment: openingEstForPad,
        memorableMoments: openingMemorable.nextState,
        lastUpdated: Date.now(),
      }));
      stateRef.current = committed;
      setState(committed);
      if (settingsRef.current.ttsEnabled) {
        voice.speak(cleanOpening, { entryId: openingGm.id });
      }
      void persist(committed);
      if (openingUnlocks.length) setUnlockedQuests(openingUnlocks);
      if (
        openingMemorable.request
        && allowsImageGeneration(settingsRef.current, 'milestone-illustration')
      ) {
        enqueueImageGen({
          kind: 'turn',
          entryId: openingGm.id,
          prompts: [openingMemorable.request.imagePrompt],
          promptKind: 'milestone-illustration',
          visualContext: buildVisualConsistencyBlock(committed, []),
          isMilestone: true,
          heroImage: false,
          bypassCapacity: memorableBypassesWeeklyCap(openingMemorable.beat),
        });
      }
      }
      }
    } catch (err) {
      logger.error('new-game', 'Opening write failed', { err: String(err) });
      if (umbraBookNew) {
        try {
          const fallbackText = authoredPyoaPageText(authoredBoot ?? newState) || authoredStartPage();
          const fallbackChoices = spineChoiceLabels(ensurePyoaSpine(newState));
          const fallbackEst = newState.openingEstablishment
            ? { ...newState.openingEstablishment, sceneWritten: true, complete: true, pending: [] }
            : newState.openingEstablishment;
          const fallbackGmBase: LogEntry = {
            id: uid(),
            turn: newState.turn,
            role: 'gm',
            content: fallbackText,
            timestamp: Date.now(),
            systemLog: litrpgOpeningSystemPing(newState),
          };
          const fallbackGm = withLitrpgSystemWindow(
            withOfferedChoices(fallbackGmBase, {
              ...newState,
              choices: fallbackChoices,
              openingEstablishment: fallbackEst,
              log: [fallbackGmBase],
            }),
            newState
          );
          const fallback: GameState = beginTabletopCreation({
            ...newState,
            turn: newState.turn + 1,
            log: [fallbackGm],
            choices: fallbackChoices,
            pendingGeneratedOpening: false,
            openingEstablishment: fallbackEst,
            lastUpdated: Date.now(),
          });
          stateRef.current = fallback;
          setState(fallback);
          void persist(fallback);
        } catch (fallbackErr) {
          logger.error('new-game', 'Opening fallback failed', { err: String(fallbackErr) });
          setError('Opening failed to paint. Try New Game again.');
        }
      } else {
        const retryState = buildFailedStorytellerPage(newState).state;
        stateRef.current = retryState;
        setState(retryState);
        void persist(retryState);
      }
    } finally {
      setBusy(false);
      setShowLoadingOverlay(false);
      setRetryStatus(null);
    }
    const introIsComic = shouldUseComicGrid(
      settingsRef.current,
      comicModeRef.current,
      narrativeModeRef.current
    );
    if (introIsComic) {
      enqueueImageGen({
        kind: 'intro',
        prompt: introContent.slice(0, 200),
        promptKind: 'comic-panel',
        visualContext: buildVisualConsistencyBlock(stateRef.current ?? newState, []),
      });
    }
  });
  const autoFight = useCallbackRef(async () => {
    const liveCurrent = stateRef.current;
    if (!liveCurrent || !liveCurrent.activeEncounter) return;
    if (!modeProfile(liveCurrent.engineMode).autoFight) return;
    const enemy: EnemyStats = {
      name: liveCurrent.activeEncounter.name,
      level: liveCurrent.activeEncounter.level,
      hp: liveCurrent.activeEncounter.hp,
      maxHp: liveCurrent.activeEncounter.maxHp,
      attack: Math.max(1, Math.floor(liveCurrent.activeEncounter.strength / 2)),
      defense: Math.max(0, Math.floor(liveCurrent.activeEncounter.constitution / 4)),
      armorClass: liveCurrent.activeEncounter.armorClass,
      xpReward: liveCurrent.activeEncounter.xpReward,
      goldReward: liveCurrent.activeEncounter.goldReward,
      // 28d — engine loot profile + CR (D&D treasure band).
      lootProfile: profileForEncounter(liveCurrent.activeEncounter),
      cr: liveCurrent.activeEncounter.cr,
    };
    const needsWarning = enemy.level > liveCurrent.character.level;
    if (needsWarning) {
      const dismissed = isAutoFightWarningDismissed();
      if (!dismissed) {
        const proceed = await new Promise<boolean>((resolve) => {
          setAutoFightWarning({
            enemy,
            resolve: (ok: boolean) => {
              setAutoFightWarning(null);
              resolve(ok);
            },
          });
        });
        if (!proceed) return;
      }
    }
    await runAutoFight(enemy, liveCurrent);
  });
  const runAutoFight = useCallbackRef(async (enemy: EnemyStats, startState: GameState) => {
    setBusy(true);
    setError(null);
    try {
      let liveCurrent = startState;
      // 28r — Auto Fight uses the best approach the gear/skills unlock.
      const approach = bestFightApproach(liveCurrent, enemy);
      const result = simulateCombat(liveCurrent, enemy, { approach });
      let narrativeText = narrateAutoFightTemplate(enemy.name, result);
      if (approach.id !== 'melee') {
        narrativeText = narrativeText.replace(/^You close with [^.]*\./, approachOpener(approach, enemy.name));
      }
      narrativeText = postFilterGmOutput(narrativeText, settingsRef.current);
      if (settingsRef.current.contentMode === 'kid') {
        narrativeText = filterKidModeText(narrativeText);
      }
      narrativeText = scrubInventedWeapons(
        narrativeText,
        groundedWeaponNames(liveCurrent),
        'bare hands',
        liveCurrent.character?.name
      );
      narrativeText = scrubBeastifiedHumanoid(narrativeText, enemy.name);
      {
        const prefaced = ensureEncounterSpawnPreface(liveCurrent, narrativeText);
        narrativeText = prefaced.prose;
        liveCurrent = prefaced.state;
        if (prefaced.receipts.length) {
          liveCurrent = {
            ...liveCurrent,
            systemLog: [...(liveCurrent.systemLog ?? []), ...prefaced.receipts],
          };
        }
      }
      // M4 — auto-fight prose: no proseWarden; ledger fight facts already committed.
      const newTurn = liveCurrent.turn + 1;
      // 28a2 — auto-fight pays the same encounter milestone as every other path (xpRules).
      const autoXp = result.victory
        ? milestoneXp(liveCurrent.engineMode, 'encounter', {
            level: liveCurrent.character.level,
            partySize: 1 + (liveCurrent.companions ?? []).filter((c) => c.type === 'party').length,
            cr: liveCurrent.engineMode === 'dnd' ? realEncounterCr(liveCurrent.activeEncounter) : liveCurrent.activeEncounter?.cr,
            strictness: liveCurrent.gmStrictness,
            ...milestoneAreaOpts(liveCurrent),
          })
        : { amount: 0, detail: '' };
      const autoEvents = parseActionTags(narrativeText);
      const autoMemorable = decideClassicMemorable(
        {
          settings: settingsRef.current,
          state: liveCurrent,
          turn: newTurn,
          storyText: narrativeText,
          writerTag: eventsToMilestone(autoEvents),
          events: autoEvents,
          lootVideo: eventsToLootVideo(autoEvents),
          characterHp: result.finalPlayerHp,
          characterConditions: liveCurrent.character.conditions ?? [],
          gainedItems: result.loot.map((item) => ({ name: item.name, rarity: item.rarity })),
          defeatedEnemyName: result.victory ? enemy.name : null,
        },
        canSpend('memorable')
      );
      offerMemorableAdIfCapHit(autoMemorable.skippedForCapacity);
      const hpAfter = fightHpFromResult(liveCurrent, result.victory, result.finalPlayerHp, result.damageReceived ?? 0);
      const playerEntry: LogEntry = {
        id: uid(),
        turn: newTurn,
        role: 'player',
        content: `[Auto-Fight] Engaging ${enemy.name}...`,
        timestamp: Date.now(),
      };
      const gmEntry: LogEntry = {
        id: uid(),
        turn: newTurn,
        role: 'gm',
        content: narrativeText,
        timestamp: Date.now(),
        systemLog: [
          `Auto-Resolve Combat: ${result.victory ? 'VICTORY' : 'DEFEAT'}`,
          ...(approachReceipt(approach) ? [approachReceipt(approach)!] : []),
          `Rounds: ${result.rounds}`,
          `Damage Dealt: ${result.damageDealt}`,
          `Damage Received: ${result.damageReceived}`,
          `Player HP: ${liveCurrent.character.hp} -> ${hpAfter}`,
          ...(autoXp.amount > 0 ? [`XP Gained: ${autoXp.amount} (defeated ${enemy.name}${autoXp.detail ? ` — ${autoXp.detail}` : ''})`] : []),
          `Gold Gained: ${lootMoneyText(result.goldGained, result.coinsGained) ?? 0}`,
          ...(result.loot.length > 0 ? [`Loot: ${result.loot.map(l => `[${l.rarity}] ${l.name}`).join(', ')}`] : []),
          ...(result.lootLines ?? []),
        ],
        ...memorableLogFields(autoMemorable),
      };
      const updatedCharacter = { ...liveCurrent.character, hp: hpAfter, mp: result.finalPlayerMp };
      Object.assign(
        updatedCharacter,
        applyCharacterXpGain(updatedCharacter, autoXp.amount, liveCurrent.engineMode).character
      );
      const updatedInventory = [...liveCurrent.inventory, ...result.loot];
      const ledger = commitAutoFightLedger(
        { ...liveCurrent, turn: newTurn },
        { victory: result.victory, finalPlayerHp: result.finalPlayerHp }
      );
      let updated: GameState = gainLootMoney({
        ...ledger,
        character: updatedCharacter,
        inventory: updatedInventory,
        gold: liveCurrent.gold,
        lootPity: result.lootPity
          ? { byTier: { ...(liveCurrent.lootPity?.byTier ?? {}), [result.lootPity.tier]: result.lootPity.next } }
          : liveCurrent.lootPity,
        memorableMoments: autoMemorable.nextState,
        log: [...liveCurrent.log, playerEntry, gmEntry],
        sceneFacts: {
          ...(ledger.sceneFacts ?? liveCurrent.sceneFacts),
          lastKill: ledger.sceneFacts?.lastKill ?? liveCurrent.sceneFacts?.lastKill,
          lastBeat: narrativeText.slice(0, 180),
          updatedTurn: newTurn,
        },
        lastUpdated: Date.now(),
      }, result.goldGained, result.coinsGained);
      {
        const phasedAuto = applyPlayPhaseAfterHp(updated, updated.character.hp ?? 0, newTurn);
        const extra = phasedAuto.lifelineReceipts ?? [];
        updated = {
          ...phasedAuto,
          lifelineReceipts: undefined,
          log: updated.log.map((e, i, arr) =>
            i === arr.length - 1 && e.role === 'gm' && extra.length
              ? { ...e, systemLog: [...(e.systemLog ?? []), ...extra] }
              : e
          ),
        };
      }
      snapshotRef.current = liveCurrent;
      setCanRewind(true);
      setState(updated);
      stateRef.current = updated;
      await persist(updated);
      snapshotRef.current = null;
      setCanRewind(false);
      if (
        autoMemorable.request
        && storyHasBody(narrativeText)
        && allowsImageGeneration(settingsRef.current, 'milestone-illustration')
      ) {
        enqueueImageGen({
          kind: 'turn',
          entryId: gmEntry.id,
          prompts: [autoMemorable.request.imagePrompt],
          promptKind: 'milestone-illustration',
          visualContext: buildVisualConsistencyBlock(updated, []),
          isMilestone: true,
          bypassCapacity: memorableBypassesWeeklyCap(autoMemorable.beat),
        });
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Auto-fight failed.';
      const stack = err instanceof Error ? err.stack : undefined;
      const failState = stateRef.current ?? startState;
      debugLogger.record('ERROR', 'Auto-fight failed', { error: message, stack });
      logErrorStack(`Auto-fight failed: ${message}`, stack, {
        saveId: failState.saveId,
        turn: failState.turn,
      });
      setError(message);
    } finally {
      setBusy(false);
    }
  });
  // Preferred Auto Fight mode: resolve new encounters without round-by-round turns.
  useEffect(() => {
    const encounter = state?.activeEncounter;
    if (!encounter) {
      lastAutoResolvedEncounterRef.current = null;
      return;
    }
    if (settings.combatResolveMode !== 'auto' || busy) return;
    const key = `${encounter.name}:${encounter.maxHp}:${encounter.level}`;
    if (lastAutoResolvedEncounterRef.current === key) return;
    lastAutoResolvedEncounterRef.current = key;
    void autoFight();
  }, [state?.activeEncounter?.name, state?.activeEncounter?.maxHp, state?.activeEncounter?.level, settings.combatResolveMode, busy, autoFight]);
  const acceptBeautyOffer = useCallbackRef((entryId: string) => {
    const current = stateRef.current;
    if (!current) return;
    if (!isClassicMemorableEnabled(settingsRef.current)) return;
    if (!canSoftOffer(current, { contentMode: settingsRef.current.contentMode, midCombat: !!current.activeEncounter })) {
      addToast('Splash offers unlock after your first identity, choice, and consequence.', 'info');
      return;
    }
    if (!canSpend('memorable')) {
      if (
        canOfferRewardedMemorable(settingsRef.current.contentMode)
        && canSoftOffer(current, { contentMode: settingsRef.current.contentMode })
      ) {
        setOutOfMemorableAdOffer(true);
      } else {
        addToast(capacityStatusMessage('memorable'), 'info');
      }
      return;
    }
    if (isSittingHardBlocked(current.memorableMoments ?? {}, current.turn)) {
      addToast('This sitting’s splash limit is used. Death can still illustrate; other moments wait.', 'info');
      return;
    }
    let offerPrompt = current.log.find((item) => item.id === entryId)?.beautyOffer?.imagePrompt ?? '';
    if (settingsRef.current.contentMode === 'kid' && offerPrompt) {
      const prepared = prepareKidSafeImagePrompt(offerPrompt, { skipIfUnsalvageable: true });
      if (prepared.skip) {
        addToast('That picture would not be kid-safe. The story continues without it.', 'info');
        const dismissed = applyDismissedBeautyOffer(current, entryId);
        if (dismissed) {
          stateRef.current = dismissed;
          setState(dismissed);
          void persist(dismissed);
        }
        return;
      }
      offerPrompt = prepared.prompt;
    }
    const applied = applyAcceptedBeautyOffer(current, entryId);
    if (!applied) return;
    stateRef.current = applied.next;
    setState(applied.next);
    void persist(applied.next);
    if (allowsImageGeneration(settingsRef.current, 'milestone-illustration')) {
      enqueueImageGen({
        kind: 'turn',
        entryId,
        prompts: [offerPrompt || applied.prompt],
        promptKind: 'milestone-illustration',
        visualContext: buildVisualConsistencyBlock(applied.next, []),
        isMilestone: true,
      });
    }
  });
  const dismissBeautyOffer = useCallbackRef((entryId: string) => {
    const current = stateRef.current;
    if (!current) return;
    const next = applyDismissedBeautyOffer(current, entryId);
    if (!next) return;
    stateRef.current = next;
    setState(next);
    void persist(next);
  });
  const retryMemorableImage = useCallbackRef((entryId: string) => {
    const current = stateRef.current;
    if (!current) return;
    const entry = current.log.find((item) => item.id === entryId);
    const prompt = entry?.splashImagePrompt?.trim();
    if (!prompt) {
      debugLogger.record('WARN', 'retryMemorableImage ignored — missing splash prompt', { entryId });
      return;
    }
    if (!allowsImageGeneration(settingsRef.current, 'milestone-illustration')) return;
    commitImageState((prev) => {
      const log = prev.log.map((logEntry) =>
        logEntry.id === entryId
          ? {
              ...logEntry,
              entryKind: 'milestone' as const,
              imageStatus: 'pending' as const,
              imageUrls: undefined,
              imageFailMessage: undefined,
            }
          : logEntry
      );
      return { ...prev, log, lastUpdated: Date.now() };
    });
    enqueueImageGen({
      kind: 'turn',
      entryId,
      prompts: [prompt],
      promptKind: 'milestone-illustration',
      visualContext: buildVisualConsistencyBlock(current, []),
      isMilestone: true,
      heroImage: false,
      bypassCapacity: true,
      skipUnlockToast: true,
    });
  });
  const retryPanelImage = useCallbackRef((entryId: string, panelIndex: number) => {
    const current = stateRef.current;
    if (!current) return;
    const entry = current.log.find((item) => item.id === entryId);
    const panel = entry?.panels?.[panelIndex];
    if (!panel?.imagePrompt?.trim()) {
      debugLogger.record('WARN', 'retryPanelImage ignored — missing panel prompt', { entryId, panelIndex });
      return;
    }
    // Flip only this panel back to pending so the spinner returns without mutating other
    // panels or interrupting the turn loop / GM busy flag.
    commitPanelImageReady((prev) => {
      const log = prev.log.map((logEntry) => {
        if (logEntry.id !== entryId || !logEntry.panels?.[panelIndex]) return logEntry;
        const panels = logEntry.panels.map((item, idx) =>
          idx === panelIndex
            ? { ...item, imageUrl: null, imageStatus: 'pending' as const }
            : item
        );
        return { ...logEntry, panels, imageStatus: 'pending' as const };
      });
      return { ...prev, log, lastUpdated: Date.now() };
    });
    const visualContext = buildVisualConsistencyBlock(current, []);
    enqueueImageGen({
      kind: 'panel-retry',
      entryId,
      panelIndex,
      prompt: panel.imagePrompt,
      promptKind: 'comic-panel',
      visualContext,
      playerActionContext: panelIndex === 0
        ? current.log.filter((item) => item.role === 'player').pop()?.content
        : undefined,
    });
  });
  /** Section 8 — persist pre-export Editor Mode bubble drag/text overrides onto a panel. */
  const updatePanelOverlay = useCallbackRef((
    entryId: string,
    panelIndex: number,
    edit: ComicOverlayEdit
  ) => {
    const current = stateRef.current;
    if (!current) return;
    const entry = current.log.find((item) => item.id === entryId);
    if (!entry?.panels?.[panelIndex]) {
      debugLogger.record('WARN', 'updatePanelOverlay ignored — panel not found', { entryId, panelIndex });
      return;
    }
    const updated: GameState = {
      ...current,
      lastUpdated: Date.now(),
      log: current.log.map((logEntry) => {
        if (logEntry.id !== entryId || !logEntry.panels?.[panelIndex]) return logEntry;
        const panels = logEntry.panels.map((panel, idx) => {
          if (idx !== panelIndex) return panel;
          const prior = panel.overlayEdits ?? [];
          const existing = prior.find((item) => item.segmentIndex === edit.segmentIndex);
          const merged = { ...existing, ...edit, segmentIndex: edit.segmentIndex };
          return {
            ...panel,
            overlayEdits: [
              ...prior.filter((item) => item.segmentIndex !== edit.segmentIndex),
              merged,
            ],
          };
        });
        return { ...logEntry, panels };
      }),
    };
    setState(updated);
    stateRef.current = updated;
    void persist(updated);
  });
  const abortPendingPersists = () => {
    if (persistDebounceRef.current) {
      clearTimeout(persistDebounceRef.current);
      persistDebounceRef.current = null;
    }
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
  };
  const unloadActiveCampaign = (saveId?: string) => {
    abortPendingPersists();
    const activeId = stateRef.current?.saveId;
    if (saveId && activeId && activeId !== saveId) return;
    if (!stateRef.current && !saveId) return;
    isHydratedRef.current = false;
    setState(null);
    stateRef.current = null;
    setWelcomeBackRecap(null);
    setBootPhase('hub');
    setShowSettings(false);
    isHydratedRef.current = true;
  };
  const handleExport = useCallbackRef(() => {
    const current = stateRef.current;
    if (current) {
      exportSave(current);
      return;
    }
    void loadGame().then((local) => {
      if (local) exportSave(local);
      else addToast('No save to export.', 'error');
    });
  });
  const handleDownloadTranscript = useCallbackRef(() => {
    const current = stateRef.current;
    if (current?.log?.length) {
      downloadPlayDump(current);
      return;
    }
    void loadGame().then((local) => {
      if (local?.log?.length) downloadPlayDump(local);
      else addToast('No play log to download.', 'error');
    });
  });
  const handleImport = useCallbackRef(async (file: File) => {
    try {
      const imported = await importSave(file);
      const repaired = applySaveRepair(
        clampLeakedOpeningQuests(
          reconcileCampaignLoadout(settleOrphanedImageJobs(imported))
        )
      );
      let recovered = repaired.state;
      if (repaired.shouldNotify) {
        addToast(SAVE_REPAIR_TOAST, 'info');
        recovered = { ...recovered, lastSeenSaveRepairRevision: CURRENT_SAVE_REPAIR_REVISION };
      }
      recovered = ensurePlaceOnMap(recovered, recovered.currentLocation);
      const awayMs = recovered.lastUpdated ? Date.now() - recovered.lastUpdated : 0;
      const away = withAwayRest(recovered, awayMs);
      recovered = away.state;
      setWelcomeBackRecap(away.welcomeBack);
      setState(recovered);
      stateRef.current = recovered;
      clearActionDraft();
      bindSessionImageCache(recovered.saveId);
      setTelemetryContext({ saveId: recovered.saveId, engineMode: recovered.engineMode });
      isHydratedRef.current = true;
      await persist(recovered);
      await refreshSaveSlots();
      addToast('Save imported.', 'success');
    } catch (e) {
      addToast(e instanceof Error ? e.message : 'Failed to import save.', 'error');
    }
  });
  const deleteSavedGame = useCallbackRef(async (saveId: string) => {
    const trimmed = saveId.trim();
    if (!trimmed) return;
    abortPendingPersists();
    const local = await loadGame();
    const isLocal = local?.saveId === trimmed;
    const isActive = stateRef.current?.saveId === trimmed;
    if (isActive) unloadActiveCampaign(trimmed);
    if (isLocal || isActive) {
      await deleteGame();
    }
    const cloudResult = await deleteCloudSave(trimmed);
    if (!cloudResult.ok && cloudResult.error && cloudResult.error !== 'Not signed in' && cloudResult.error !== 'Supabase not configured') {
      addToast(`Cloud delete failed: ${cloudResult.error}`, 'error');
    }
    await clearSessionImageCache(trimmed);
    await refreshSaveSlots();
    addToast('Save deleted.', 'success');
  });
  const deleteExtraSaves = useCallbackRef(async () => {
    abortPendingPersists();
    const keepSaveId =
      stateRef.current?.saveId
      ?? localSlot?.saveId
      ?? cloudSlots[0]?.saveId
      ?? null;
    const extras = cloudSlots.filter((slot) => slot.saveId !== keepSaveId);
    const result = await deleteCloudSavesExcept(keepSaveId);
    if (!result.ok && result.error && result.error !== 'Not signed in' && result.error !== 'Supabase not configured') {
      addToast(`Could not clear extra saves: ${result.error}`, 'error');
      return;
    }
    for (const slot of extras) {
      void clearSessionImageCache(slot.saveId);
    }
    await refreshSaveSlots();
    const cleared = result.deleted || extras.length;
    addToast(cleared ? `Cleared ${cleared} leftover save${cleared === 1 ? '' : 's'}.` : 'No extra cloud saves to clear.', 'success');
  });
  const deleteAllSaves = useCallbackRef(async () => {
    abortPendingPersists();
    const ids = new Set<string>();
    if (stateRef.current?.saveId) ids.add(stateRef.current.saveId);
    if (localSlot?.saveId) ids.add(localSlot.saveId);
    for (const slot of cloudSlots) ids.add(slot.saveId);
    unloadActiveCampaign();
    await deleteGame();
    const result = await deleteCloudSavesExcept(null);
    if (!result.ok && result.error && result.error !== 'Not signed in' && result.error !== 'Supabase not configured') {
      addToast(`Cloud delete failed: ${result.error}`, 'error');
    }
    for (const id of ids) {
      void clearSessionImageCache(id);
    }
    await refreshSaveSlots();
    addToast('All saved games deleted.', 'success');
  });
  return {
    state, settings, googleUser, bootPhase, busy, turnPhase, streamingReveal, error, errorKind, showLoadingOverlay, retryStatus, currentImages, currentImage: currentImages[0] ?? null,
    imagesGenerating, videosGenerating,
    saveStatus, showSettings, setShowSettings, showApiSetup, setShowApiSetup, showNewGame, setShowNewGame,
    showRolls, setShowRolls, showMapModal, setShowMapModal, leftOpen, setLeftOpen, rightOpen, setRightOpen,
    showWelcome, setShowWelcome, showCharacterWindow, setShowCharacterWindow, showMerchantWindow, setShowMerchantWindow,
    unlockedQuests, dismissUnlockedQuests: () => setUnlockedQuests([]),
    failedQuests, dismissFailedQuests: () => setFailedQuests([]),
    welcomeBackRecap,
    dismissWelcomeBackRecap: () => setWelcomeBackRecap(null),
    syncPhase, toasts, dismissToast, addToast, cloudSlot, cloudSlots, localSlot,
    outOfTurnsAdOffer,
    dismissOutOfTurnsAdOffer: () => setOutOfTurnsAdOffer(false),
    outOfMemorableAdOffer,
    dismissOutOfMemorableAdOffer: () => setOutOfMemorableAdOffer(false),
    sendAction,
    /** XP-D1 OPEN3 — Check System open clears unread; free (no turn / no XP). */
    openSystemNotices: () => {
      const s = stateRef.current;
      if (!s) return;
      const next = openSystemNotices(s);
      setState(next);
      stateRef.current = next;
    },
    applyBuiltSheet,
    answerMainQuestEnd,
    cancelTurn: () => {
      turnAbortRef.current?.abort();
      resetTurnUi();
      const line =
        lastInputRef.current.trim()
        || [...(stateRef.current?.log ?? [])].reverse().find((e) => e.role === 'player')?.content
        || '';
      keepSentLineOnFail(line);
      setShowLoadingOverlay(false);
      setRetryStatus(null);
      turnInFlightRef.current = false;
      setBusy(false);
      addToast('Turn cancelled. Your line is still here.', 'info');
    },
    restoreDraft,
    clearRestoreDraft: () => setRestoreDraft(null),
    lastSavedTurn,
    retryAction: () => { if (lastInput.trim()) sendAction(lastInput, lastInputTypedRef.current); },
    retryPanelImage,
    retryMemorableImage,
    acceptBeautyOffer,
    dismissBeautyOffer,
    updatePanelOverlay,
    clearError: () => setError(null),
    autoFight, autoFightWarning, cancelAutoFightWarning: () => setAutoFightWarning(null),
    resumeMainQuest: () => {
      const s = stateRef.current;
      if (!s) return null as string | null;
      const focus = resumeMainQuestFocus(s);
      if (!focus.quest) {
        addToast('No active main quest to resume.', 'info');
        return null as string | null;
      }
      const pin = focus.placePin ?? focus.quest.location ?? focus.quest.name;
      const updated = {
        ...s,
        mapFocusPlace: pin,
        lastUpdated: Date.now(),
      };
      setState(updated);
      stateRef.current = updated;
      persist(updated);
      const dist =
        focus.distanceHint === 'here'
          ? ' You are at the pin.'
          : focus.distanceHint === 'elsewhere'
            ? ' You are away from the pin.'
            : '';
      const next = focus.nextObjective ? ` Next: ${focus.nextObjective}` : '';
      addToast(`Main quest pinned: ${pin}.${next}${dist}`, 'info');
      return pin;
    },
    startNewGame, updateSettings: (s: Settings) => {
      setSettings(s);
      settingsRef.current = s;
      saveSettings(s);
      // House rules on the Settings page are stamped on the running tabletop campaign (the values the engine reads).
      // GM Strictness lives only on the save; `setCampaignStrictness` edits it.
      const live = stateRef.current;
      if (live && live.engineMode === 'dnd') {
        const updated = withHouseRules(live, s);
        stateRef.current = updated;
        setState(updated);
        void persist(updated);
      }
    },
    setCampaignStrictness: (strictness: GmStrictness) => {
      const live = stateRef.current;
      if (!live || live.gmStrictness === strictness) return;
      const updated = { ...live, gmStrictness: strictness };
      stateRef.current = updated;
      setState(updated);
      void persist(updated);
    },
    updateCustomTabletopRules: async (text: string) => {
      const s = stateRef.current;
      if (!s) return;
      const clipped = clipCustomTabletopRules(text).text;
      const updated = {
        ...s,
        customTabletopRules: clipped || undefined,
        lastUpdated: Date.now(),
      };
      setState(updated);
      stateRef.current = updated;
      await persist(updated);
    },
    handleExport, handleDownloadTranscript, handleImport, deleteSavedGame, deleteExtraSaves, deleteAllSaves, unloadActiveCampaign,
    updateStoryName: async (name) => {
      const s = stateRef.current;
      if (!s) return;
      const updated = { ...s, storyName: name, lastUpdated: Date.now() };
      setState(updated);
      stateRef.current = updated;
      await persist(updated);
    },
    setContentMode: (mode, pin) => {
      setSettings((prev) => {
        if (prev.kidModeLocked && mode === 'adult') return prev;
        const updated = { ...prev, contentMode: mode, contentPin: mode === 'kid' && pin ? pin : prev.contentPin };
        saveSettings(updated);
        return updated;
      });
      if (mode === 'adult') {
        try {
          sessionStorage.removeItem('synapticgm-parent-purchase-ok-until');
        } catch {
          /* ignore */
        }
      }
    },
    verifyContentPin: (pin) => settingsRef.current.contentPin === pin,
    rewindOneTurn: () => {
      const snapshot = snapshotRef.current;
      if (!snapshot) return;
      setState(snapshot);
      stateRef.current = snapshot;
      snapshotRef.current = null;
      setCanRewind(false);
      persist(snapshot);
    },
    /** Escape a stuck repair hold — clears pendingRepair and drops the orphaned player bubble. */
    dismissPendingRepair: () => {
      const s = stateRef.current;
      if (!s?.pendingRepair) return;
      const repairInput = s.pendingRepair.playerInput.replace(/\s+/g, ' ').trim().toLowerCase();
      const log = [...s.log];
      for (let i = log.length - 1; i >= 0; i--) {
        const e = log[i];
        if (e.role !== 'player') continue;
        if (e.content.replace(/\s+/g, ' ').trim().toLowerCase() === repairInput) {
          log.splice(i, 1);
        }
        break;
      }
      const next = { ...s, pendingRepair: null, log, lastUpdated: Date.now() };
      stateRef.current = next;
      setState(next);
      pinBlockedDraft(s.pendingRepair.playerInput);
      void persist(next);
      addToast('Clarification cancelled. Your line is back in the box — send again or rephrase.', 'info');
    },
    acceptPendingTurn,
    discardPendingTurn,
    editPendingNarrative,
    rerollPendingTurn,
    canRewind, comicMode, setComicMode, narrativeMode, setNarrativeMode,
    updateLorebook: (cards) => setState((prev) => prev ? { ...prev, lorebook: cards, lastUpdated: Date.now() } : prev),
    updateGameState: (newState: GameState) => { setState(newState); stateRef.current = newState; persist(newState); },
    applyCampaignBible: (bibleId: string) => {
      const previous = stateRef.current;
      if (!previous) return;
      const bible = getCampaignBibleById(bibleId);
      if (!bible) {
        addToast('Campaign bible not found', 'error');
        return;
      }
      if (isKidRestrictedCampaign(bible) && settingsRef.current.contentMode === 'kid') {
        addToast(
          isNsfwCampaign(bible)
            ? 'This adventure is NSFW. Exit Kid Mode (PIN) to play it.'
            : `This adventure is ${bible.ageRating}+. Exit Kid Mode (PIN) to play it.`,
          'error'
        );
        return;
      }
      const seeded = seedStateFromCampaignBible(previous, bible);
      const named = {
        ...seeded,
        storyName: formatCampaignStoryName(bible.title),
        lastUpdated: Date.now(),
      };
      stateRef.current = named;
      setState(named);
      void persist(named);
      addToast(`Loaded campaign rails: ${bible.title}`, 'info');
    },
    loadDungeon, ensureLocalMap, ensureTownLayout, ensureSavedWorldGeography, hydratePlayFromLog, moveDungeonNode, exitDungeon,
    handleGuestSignIn: async () => {
      addToast('Sign in with Google to play.', 'info');
      setBootPhase('auth');
    },
    continueGame: async () => {
      if (!googleUserRef.current || googleUserRef.current.isGuest) {
        addToast('Sign in with Google to play.', 'error');
        setBootPhase('auth');
        return;
      }
      debugLogger.beginPlaySession('continue');
      debugLogger.record('SYSTEM', 'continueGame invoked — resolving local + Supabase cloud save');
      setSyncPhase('syncing');
      try {
        const local = await loadGame();
        const cloud = await fetchLatestCloudSave();
        const localTs = local?.lastUpdated ?? 0;
        const cloudTs = cloud?.updatedAtMs ?? 0;
        const localTurn = local?.turn ?? -1;
        const cloudTurn = cloud?.state?.turn ?? -1;
        const useCloud =
          !!cloud &&
          (!local || cloudTurn > localTurn || (cloudTurn === localTurn && cloudTs > localTs));
        const saved = useCloud ? cloud!.state : local;
        if (!saved) {
          debugLogger.record('WARN', 'continueGame found no local or cloud save');
          addToast('No save found on this device or in the cloud.', 'error');
          return;
        }
        // Image requests are intentionally not persisted/resumed. A saved `pending` status
        // therefore has no live promise behind it and must become a terminal fallback state.
        const recoveredRaw = clampLeakedOpeningQuests(
          reconcileCampaignLoadout(settleOrphanedImageJobs(saved))
        );
        const repaired = applySaveRepair(recoveredRaw);
        let recovered = repaired.state;
        if (repaired.shouldNotify) {
          addToast(SAVE_REPAIR_TOAST, 'info');
          recovered = { ...recovered, lastSeenSaveRepairRevision: CURRENT_SAVE_REPAIR_REVISION };
        }
        const profileMerged = mergePreferredProfileIntoOpening(recovered);
        if (profileMerged.applied) {
          recovered = profileMerged.state;
          addToast(`Using your saved name (${profileMerged.state.character.name}).`, 'info');
        }
        const lastActive = saved.lastUpdated || (useCloud ? cloudTs : 0);
        const away = withAwayRest(recovered, lastActive ? Date.now() - lastActive : 0);
        recovered = ensurePlaceOnMap(away.state, away.state.currentLocation);
        setWelcomeBackRecap(away.welcomeBack);
        if (useCloud && cloud) {
          // Restore locked presentation settings from the cloud row when present.
          const nextSettings: Settings = {
            ...settingsRef.current,
            ...(cloud.visualMode ? { visualMode: cloud.visualMode } : {}),
            ...(cloud.artStylePreset ? { artStylePreset: cloud.artStylePreset } : {}),
          };
          setSettings(nextSettings);
          settingsRef.current = nextSettings;
          saveSettings(nextSettings);
          setComicMode(nextSettings.visualMode === 'comic');
          setNarrativeMode(false);
          window.dispatchEvent(new CustomEvent(SETTINGS_EVENT_NAME, { detail: nextSettings }));
          addToast('Restored save from cloud (Supabase).', 'success');
        }
        debugLogger.record('STATE_UPDATE', 'Saved game loaded — hydrating state', {
          source: useCloud ? 'supabase' : 'local',
          turn: recovered.turn,
          storyName: recovered.storyName,
          logEntries: recovered.log.length,
          engineMode: recovered.engineMode,
        });
        setState(recovered);
        stateRef.current = recovered;
        clearActionDraft();
        bindSessionImageCache(recovered.saveId);
        setTelemetryContext({ saveId: recovered.saveId, engineMode: recovered.engineMode });
        isHydratedRef.current = true;
        // Always write the chosen save into IndexedDB so offline continue works.
        await saveGame(recovered);
        const slot = gameStateToLocalSlot(recovered);
        setLocalSlot(slot);
        if (useCloud && slot) setCloudSlot({ ...slot, source: 'cloud' });
        if (repaired.dirty || useCloud) {
          await persist(recovered);
        }
      } finally {
        setSyncPhase('idle');
      }
    },
    handleSetupComplete: async (contentMode: Settings['contentMode']) => {
      const newSettings = { ...settingsRef.current, contentMode, aiProvider: 'openrouter' as const } as Settings;
      setSettings(newSettings);
      saveSettings(newSettings);
      setTelemetryContext({ aiProvider: 'openrouter' });
      isHydratedRef.current = true;
      setBootPhase('hub');
    },
    handleGuestSignOut: () => {
      setPlayAccountContext(null);
      setGoogleUser(null);
      setTelemetryContext({ playerId: 'guest' });
      setBootPhase('auth');
    },
    handleBootSignIn: async () => {
      if (signupsPaused()) {
        addToast('New sign-ins are temporarily paused. Try again later.', 'error');
        return;
      }
      if (!isSupabaseConfigured) {
        addToast('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.', 'error');
        return;
      }
      const { error } = await signInWithGoogleOAuth();
      if (error) {
        addToast(error.message, 'error');
        debugLogger.record('ERROR', 'Google OAuth sign-in failed', { error: error.message });
      }
    },
    handleWelcomeTap: () => setBootPhase('auth'),
    handleGoogleSignIn: async () => {
      if (signupsPaused()) {
        addToast('New sign-ins are temporarily paused. Try again later.', 'error');
        return;
      }
      const { error } = await signInWithGoogleOAuth();
      if (error) {
        addToast(error.message, 'error');
        debugLogger.record('ERROR', 'Google OAuth sign-in failed', { error: error.message });
      }
    },
    handleGoogleSignOut: async () => {
      await signOutSupabase();
      setPlayAccountContext(null);
      setGoogleUser(null);
      setTelemetryContext({ playerId: 'guest' });
      setBootPhase('auth');
    },
    handleCloudSync: async () => {},
    voice,
  };
}