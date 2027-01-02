/* eslint-disable @typescript-eslint/ban-ts-comment, @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars, prefer-const, no-constant-condition, no-constant-binary-expression -- brief 15 pure move of sendAction */
// @ts-nocheck — pure move of useGame sendAction; host ports are the same closures.
/**
 * One live-play turn pipeline (brief 15 / R9 part A).
 * Stages are typed; stage modules (factGate, factLocks, stateTx, aiService callGm,
 * parser extractUpdates, …) are imported only here so useGame cannot grow a fourth copy.
 *
 * Autoplay / live-drive share this in brief 16 — do not re-wire stages there.
 */
import {
  withChoicesSpeech,
} from './accessibility';
import {
  validateActionHard,
} from './actionValidation';
import {
  isPhysicalPlayLine,
} from './actionResolution';
import {
  callGm,
  callGmCheck,
  callGmRepair,
  type GmResult,
} from './aiService';
import { processGmCompletion } from './aiServiceShared';
import { buildWriterRequest, type WriterRequest } from './masterPrompt';
import { isUnwrittenLiveOpening, OPENING_PAGE_JSON_SCHEMA } from './openingWriterNotes';
import { tokenBeatSchemaFor } from './tokenBeatSchema';
import { LINE_FNS } from './writerContract';
import {
  commitTalkStageAfterTurn,
  runArcDirectorBeforeGm,
  formatArcDirectorMandateBlock,
  formatArcStatusReceipts,
  preserveArcQuestProgress,
  xpGainVoiceAside,
  type ArcDirectorResult,
} from './arcDirector';
import {
  beatCommitFromReceipts,
  validateProseAgainstBeat,
} from './beatCommit';
import {
  isBlockedPaint,
  notesForCommittedBody,
  sentenceRejectedInDraft,
} from './beatCommitGate';
import {
  beatFingerprint,
} from './beatFingerprint';
import {
  mergeCampaignDivergences,
} from './campaignContract';
import {
  advanceCampaignMemory,
  upsertNpcRelationshipSummary,
} from './campaignMemory';
import {
  canSpend,
  spendCapacity,
  refundCapacity,
  capacityStatusMessage,
} from './capacityLedger';
import {
  applyCharacterXpGain,
} from './characterXp';
import {
  checkForAction,
  runPlayerCheck,
  type CheckSpec,
} from './checkMath';
import {
  dropAbsentListenerChips,
} from './chipLegality';
import {
  playerInputGateBlock,
} from './choiceCompiler';
import {
  isChoiceGroundedInTurn,
  normalizeStoryCorpus,
  assembleEnginePads,
  resolvePipelineChoices,
  sceneSafeFallbacks,
} from './choicePipeline';
import {
  creditCommittedProgress,
  creditFillerOffers,
  nudgeIfStuck,
  recordCirclingTurn,
} from './choiceRanking';
import {
  isChromePersonToken,
} from './chromeAuthority';
import {
  ensureEncounterSpawnPreface,
} from './combatAuthority';
import {
  formatCombatReceipt,
  formatFleeReceipt,
} from './combatReceipt';
import {
  resolveComicPanelPlan,
  resolveP0PanelCeiling,
} from './comicBeatSpec';
import {
  evaluateComicEligibility,
  buildComicBeatDedupeKey,
} from './comicEligibility';
import {
  shouldUseComicGrid,
  allowsImageGeneration,
  type ImagePromptKind,
} from './comicImagePrompt';
import {
  buildComicJobKey,
  reserveComicJobKey,
} from './comicJobKeys';
import {
  comicPanelScriptToPanel,
  buildComicSpeechQueue,
} from './comicScriptAdapter';
import {
  checkPacketInvariants,
  handedRefs,
  isDroughtStubProse,
  isLastGmReprint,
  isLedgerReadAction,
  isUnaskedCombatClose,
  ledgerActionStitch,
  pageWhenClauseWithheld,
  readerFlags,
  type LedgerRef,
  type TokenUseRef,
} from './completedEventPacket';
import { isTypedSystemRead, sealSettledTurn } from './turnPrimaryEvent';
import {
  postFilterGmOutput,
} from './contentPostFilter';
import {
  debugLogger,
} from './debugLogger';
import {
  advanceDungeonCard,
  isDungeonCard,
  previewDungeonCard,
} from './dungeonCard';
import {
  maybeAutoCloseDungeon,
} from './dungeonLifecycle';
import {
  markDefeatedMobAtCurrentNode,
  DUNGEON_NEUTRALIZED_MILESTONE,
} from './dungeonMobLedger';
import {
  seedDungeonState,
  mergeSheetWithNode,
  currentDungeonNode,
} from './dungeonSeed';
import {
  engineResultFact,
} from './engineResult';
import {
  maybeEnterInteriorDungeon,
} from './enterInterior';
import { engageQuestFoeHere } from './questFoe';
import {
  classifyTurnFailure,
  gmProxyTimeoutMsForState,
  shouldAutoRetryTurn,
  transportRetryBackoffMs,
  turnFailExhaustedMessage,
  turnFailPlayerMessage,
  turnTransportRetryMessage,
  TURN_TRANSPORT_MAX_AUTO_RETRIES,
} from './errorRepairWarden';
import {
  applyFactGate,
  isUnsureFactCheckEnabled,
  makeUnsureFactChecker,
} from './factGate';
import {
  mutateFactionOnQuestEvent,
  mutateFactionOnStance,
} from './factionStandings';
import {
  applyFactLocks,
} from './factLocks';
import {
  runFastForward,
} from './fastForward';

/** Single allowance for Skip-ahead (brief 16 / D2). Was copied as `maxTurns: 6` in three places. */
export const FAST_FORWARD_MAX_TURNS = 6;
import {
  composeFreeMudTurn,
  formatMicroFlavorPrompt,
  mudDisplayBody,
  shouldSkipMicroFlavor,
  shouldUseSilentMudTurn,
  type FreeMudTurn,
} from './freeMudPresentation';
import {
  simulateMerchantTurn,
} from './gameEngine';
import {
  equipFromInput,
} from './gearEquip';
import {
  beginGmCaptureTurn,
  describeCapturedInput,
} from './gmCaptureContext';
import {
  drainWriterRawIssues,
  drainWriterUsage,
  gmProxyHost,
  noteWriterRawIssue,
} from './gmProxy';
import {
  canSoftOffer,
  withUpdatedHookArc,
} from './hookArc';
import {
  hubBeatAwardKey,
  resolveHubArrival,
} from './hubEncounters';
import {
  mediatePlayerInput,
} from './inputMediation';
import {
  parsePlayerIntent,
  groundPlayerAction,
  playerVisibleActionText,
  gmFacingPlayerAction,
  isSaferSceneLeak,
  playerTypedDialogue,
  isSpeechOrProtest,
  isRoomLayoutExploreAsk,
} from './intentParser';
import {
  filterKidModeText,
} from './kidModeSafety';
import {
  scanAndScrubLeaks,
} from './leakScanner';
import {
  generatePanelScript,
} from '@/services/llmDirectorService';
import {
  equippedWeaponName,
  remainingDungeonMobs,
  spawnRoomEncounter,
  type LedgerCombatRound,
  type LedgerFleeRound,
} from './ledgerCombat';
import {
  nextLedgerRevision,
} from './ledgerRevision';
import {
  resolveLedgerTrap,
  formatTrapReceipt,
} from './ledgerTrap';
import {
  recordExplicitSystemRead,
  withLitrpgSystemWindow,
} from './litrpgSystemWindow';
import {
  applySuccessfulLiveOpening,
  buildFailedStorytellerPage,
  isBlankOpeningProse,
  isStorytellerRetryChip,
  openingProseLeaksStructuredJson,
  PACKET_INVARIANT_RETRY_MESSAGE,
  STORYTELLER_RETRY_MESSAGE,
  writeLiveOpening,
} from './liveOpening';
import {
  applyLocalityWarden,
} from './locality';
import {
  detectAndDiscoverLocations,
  discoverLocation,
} from './locationDiscovery';
import {
  advanceLocationMemory,
  syncSheetToMovedHere,
} from './locationMemory';
import {
  encounterOriginPlace,
} from './locationName';
import {
  resolveLockAttempt,
} from './lockAttempt';
import {
  parseLooseItemPickup,
  pickUpLooseItem,
} from './looseItems';
import {
  resolvePlayAreaMap,
  applyGraphExitTravel,
} from './mapEngine';
import {
  maybeRatingRewrite,
} from './maturity';
import {
  decideClassicMemorable,
  memorableBypassesWeeklyCap,
  memorableLogFields,
  openingSplashStillDue,
} from './memorableMoments';
import {
  applyAccusationFromInput,
} from './mysteryCulprit';
import {
  harvestNarrativePeople,
  scrubInventedGeography,
} from './narrativeHarvest';
import {
  sanitizeNarrativeMechanics,
  ensureTurnProse,
  ensureDamageNarration,
  ensureEncounterNarration,
  stripUnearnedXpProse,
  stripResidualMechanicTags,
} from './narrativeSanitize';
import {
  scrubOfficialPlaceholder,
} from './narrativeScrub';
import {
  shareTreatmentWithWitnesses,
} from './npcCrossIntegration';
import { peopleWithLegacyLedgers, withoutLegacyPeopleLedger } from './npcMemoryLedger';
import {
  applyNpcExitToPresent,
  applySocialLedgerTurn,
  mergeNpcMemoriesFromTurn,
  applyHostilePresentLeave,
  recordNpcTreatmentFromAction,
} from './npcMemory';
import {
  placeQuestGivers,
  presentNpcRecords,
} from './npcRecords';
import {
  scrubOneCameraFight,
} from './oneCameraFight';
import {
  applyHarvestedOpeningCovers,
  applyOpeningAnswer,
  applySystemRename,
  ensureSystemReceipt,
  establishmentChoices,
  coverContinuePads,
  withOpeningPadChips,
  litrpgOpeningSystemPing,
  sanitizeOpeningNarration,
  sanitizeLockedNameBeat,
  isOpeningEstablishmentPending,
  isOpeningCoverTurn,
  shouldStitchOpeningContinue,
  isOpeningSetupChipLabel,
  mergePreferredProfileIntoOpening,
  tryHandleQuickResponseButton,
  hallTalkTopics,
} from './openingEstablishment';
import {
  applyOpeningOfferChoice,
} from './openingOffer';
import {
  compactTrafficGist,
  formatOpeningCardChrome,
} from './openingPointerCard';
import {
  applyOpeningRiteTurn,
} from './openingRite';
import {
  planSceneThreads,
} from './openThreads';
import {
  imagesKilled,
} from './opsKillSwitches';
import {
  buildOutcomeToken,
  formatOutcomeTokenForPrompt,
} from './outcomeToken';
import {
  mergeHubLandmarks,
  visitedHubLandmarkNames,
  matchHub,
  hubsForBibleId,
} from './outdoorHubs';
import {
  resolvePanelBudget,
} from './panelBudget';
import {
  extractUpdates,
  extractNewItems,
  parseActionTags,
  stripActionTags,
  matchLoreCards,
  eventsToLoreCards,
  parseTurnFrame,
  eventsToQuestUpdates,
  eventsToEncounterUpdate,
  parsePanels,
  eventsToMilestone,
  eventsToLootVideo,
  eventsToVisualUpdate,
  stripChoiceList,
  extractChoiceLines,
  stripTurnCloser,
  storyHasBody,
  looksLikeChoiceOffer,
} from './parser';
import {
  buildPendingProposal,
  touchLocationSheet,
} from './pendingTurn';
import {
  enforcePerspective,
} from './perspectiveWarden';
import {
  isExplorableDungeon,
  isInteriorMap,
  isInteriorPlace,
  normalizeSheetAuthority,
} from './placeAuthority';
import {
  applyWriterNewPlaces,
  ensurePlaceOnMap,
  newPlacesFromWriterPayload,
} from './placeRegistry';
import {
  touchPlaceVisit,
  upsertPlaceFromSheet,
} from './places';
import {
  shapeLiveTurnPad,
} from './playerOptions';
import {
  interpretPlayerUtterance,
  isJunkSetupValue,
} from './playerUtterance';
import {
  applyPlayPhaseAfterHp,
  deathQuestReceipt,
  isPlayInputLocked,
  setPlayPhase,
} from './playPhase';
import {
  commitOfferedTurn,
  withOfferedChoices,
} from './playTranscript';
import {
  applyPresentTrimOnTravel,
} from './presentAuthority';
import {
  scrubFalseArrivalWhenHere,
} from './proseWarden';
import {
  authoredPyoaDiceLine,
  authoredPyoaPageText,
} from './pyoaAuthoredRuntime';
import {
  pyoaRejectsFreeText,
} from './pyoaChoiceLock';
import {
  authoredPageText,
  authoredStartPage,
  ensurePyoaSpine,
  isAuthoredPyoaBook,
  spineChoiceLabels,
} from './pyoaSpine';
import {
  applyGovernanceCommit,
  applyGovernanceToProse,
  filterGovernanceChoices,
  keepGmReplyAfterClientError,
  processMetaInput,
} from './qualityGovernance';
import {
  applyQuestAddProposals,
  playerFacingQuestNotes,
  ensureQuestFloor,
} from './questGenerator';
import {
  starterArrival,
} from './questGiver';
import {
  applyQuestHooksFromLedger,
} from './questHooks';
import {
  enrichQuests,
} from './questJournalEnrich';
import {
  extractNamedPlaces,
  isGenericMapPlace,
  mapAnchorName,
  newlyRevealedQuests,
  questsLockedDuringOpening,
  revealLocalStarterQuest,
  revealQuestsFromBanks,
  syncQuestsFromPlay,
  applyBiomeSaneQuestSites,
  revealQuestsFromHubLinks,
} from './questPlay';
import {
  buildClarifiedInput,
  detectRepairSituation,
  extractRepairOptions,
  isExploreOrLayoutAsk,
  isInformationalOrAsk,
  matchRepairOption,
  pickRepairCopy,
  resolveRepairVoiceId,
} from './repairEngine';
import {
  fileKeptRoomProps,
} from './roomProps';
import {
  carryLimitOn,
  resolveInspirationReroll,
  stampLastCheckResult,
  withHouseRules,
} from './rules/houseRules';
import {
  looksLikeStatSpendLine,
  settleStatPoints,
  statSpendFromInput,
  unspentStatPoints,
} from './rules/abilityPoints';
import {
  formatPreRollLine,
  formatResultLine,
  planBeginnerRollHint,
} from './rules/rollView';
import {
  inferItemType,
} from './salvage';
import {
  applySandboxXpAwards,
} from './sandboxXp';
import {
  syncActiveTitle,
} from './rules/titles';
import {
  FREE_INPUT_SAY,
  isFreeInputChip,
} from './sceneAffordances';
import {
  applyCommittedNarrative,
  extractSceneFacts,
  seedOpeningSceneFacts,
  rewriteContinuityBreak,
  detectSceneContradiction,
} from './sceneFacts';
import {
  buildTurnMandate,
  detectSceneHijack,
  filterHijackChoices,
  maybeRevealQuestsFromPlayerAction,
  stripHijackSentences,
} from './sceneFocus';
import {
  advanceSceneLedger,
  stampSceneLedger,
} from './sceneLedger';
import {
  attachSealedManifest,
  buildSealedManifest,
  formatSealedManifestBlock,
  clearEngineRecoveryStreak,
} from './sealedManifest';
import {
  recentGmBeatTexts,
} from './semanticLoopDetector';
import {
  openTalkQuestCard,
  spokenLines,
} from './settlementQuestCards';
import {
  resolveShopChip,
} from './shopChips';
import { applyQuestOfferTurn } from './questOffers';
import { applyQuestChainTurn } from './questChain';
import {
  grantLevelSkills,
} from './skillGates';
import {
  commitTurnRecord,
} from './stateTx';
import {
  applyStoryRpgTurn,
  romanceAllowed,
  stepOriginCreation,
} from './storyRpgProgress';
import {
  applyStructuralEvents,
} from './structuralEvents';
import {
  setActiveSubscriptionTier,
} from './subscriptionTiers';
import {
  findUnsupportedItemClaims,
} from './suggestionValidation';
import {
  filterSystemLogForEngine,
  suppressNoOpStatusEcho,
  reconcileXpStatusLines,
} from './systemLog';
import {
  appendSystemNotices,
} from './systemNoticeInbox';
import {
  stepTabletopCreation,
  tabletopCreationPending,
  tabletopSheetIsFinal,
} from './tabletop/creationFlow';
import {
  isDying,
  usesRoundCombat,
} from './tabletop/roundFight';
import {
  applyTabletopQuestTurn,
} from './tabletopQuestProgress';
import {
  applyCombatClearTag,
  consumeTagTriggerOnInput,
} from './tagTrigger';
import {
  formatTalkWriterFacing,
  engineOwnedWriterPage,
} from './talkEnvelope';
import {
  recordPublicationTrace,
} from './publicationTrace';
import {
  effectiveWriterTier,
  enableAutoplayTestLab,
  hasUnlimitedTextCapacity,
} from './testLab';
import {
  applyCollectedFacts,
  collectTurnTimelineFacts,
  leavePlaceVisit,
  mergeTimeline,
  tag,
} from './timeline';
import {
  classifyRemoteThrow,
  resolveAmbientTrapBypass,
  resolveInventoryTrapThrow,
} from './tokenD';
import type {
  SpokenLine,
} from './tokenProse';
import {
  prepareWriterInputWithTownsfolk,
} from './townsfolk';
import {
  captureTurnEngineFacts,
  repairParentExtra,
  withTrainLogJob,
} from './trainLog';
import {
  cameraAllowsInteriorMap,
  enforceCameraOnProse,
  enforceCameraOnState,
  resolveNextLocation,
} from './travelAuthority';
import {
  commitTravel,
  pinClockTimeOfDay,
  roadDeathBookProse,
  travelEngineLines,
  travelOutcome,
} from './travelJourney';
import { settledChangeReceipt } from './settledReceipt';
import {
  hasRealGmStory,
} from './turnAsk';
import {
  runTurnSpine,
} from './turnSpine';
import {
  advanceTutorialBeats,
  ensureTutorialQuest,
  emptyTutorialProgress,
} from './tutorialBeats';
import type {
  GameState,
  LogEntry,
  RollRecord,
  Item,
  Quest,
  Settings,
} from './types';
import {
  placeVessel,
  stampPlaceVessel,
} from './vesselPlace';
import {
  clearVignetteOnHubLeave,
  hubBeatContactIfPresent,
  openVignetteFromHubBeat,
} from './vignetteLock';
import {
  buildVisualConsistencyBlock,
} from './visualConsistency';
import {
  runWarden,
  sanitizeExtractedCharacterUpdates,
} from './warden';
import {
  formatCheckInCard,
  gaugeCheckIn,
  loadGauge,
  saveGauge,
} from './wellbeing';
import {
  maybeRevealFromLocation,
} from './worldAtlas';
import {
  applyWorldEvents,
  daysForPlayerAction,
  formatTickForGm,
  normalizeWorldLedger,
  reportsForVisit,
  tickWorld,
} from './worldSim';
import {
  dropInsultGear,
} from './wornGear';
import {
  stackUnequippedDuplicates,
} from './inventory';
import {
  registerWriterIntroductions,
} from './writerIntroductions';
import {
  resolveWriterTierForTurn,
} from './writerPolicy';
import {
  engineFactWithSearchFound,
  factGateIdRejectionRepairs,
  factGateIdRepairPayload,
  finalizeWriterPage,
  runWriterTurnWithFightRetry,
  renderWriterDraft,
  writerTurnIssues,
} from './writerTurn';
import {
  writerWordsGuard,
} from './writerWords';
import {
  getCampaignBibleById,
  isNsfwCampaign,
} from '@/data/campaigns';
import {
  hookCtxFromState,
  withMatchedLitRpgSpine,
} from '@/data/quests/litrpgMainSpines';
import {
  logPlayerAction,
  logRollResults,
  logApiLatency,
  logErrorStack,
} from '@/services/telemetryService';
import {
  logWriterTurn,
} from '@/services/writerTurnLog';

/** Typed turn stages owned by resolveTurn (brief 15 / D1). */
export type ResolveTurnStage =
  | 'intent'
  | 'rules'
  | 'writerRequest'
  | 'factCheck'
  | 'stateCommit'
  | 'options';

export const RESOLVE_TURN_STAGES: readonly ResolveTurnStage[] = [
  'intent',
  'rules',
  'writerRequest',
  'factCheck',
  'stateCommit',
  'options',
] as const;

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
  | {
      kind: 'turn';
      entryId: string;
      prompts: string[];
      promptKind: ImagePromptKind;
      visualContext: string;
      isMilestone?: boolean;
      heroImage?: boolean;
      bypassCapacity?: boolean;
      skipUnlockToast?: boolean;
    }
  | { kind: 'intro'; prompt: string; promptKind: ImagePromptKind; visualContext: string };

interface VideoGenJob {
  entryId: string;
  prompt: string;
  visualContext: string;
}

/**
 * Ports from useGame / headless drivers. Indexed signature keeps the moved body compiling;
 * sendAction and resolveTurnHeadless pass the fields they need.
 */
export interface LiveTurnHost {
  [key: string]: any;
  /** Brief 16 — autoplay dry-run / stress stub; live play leaves this unset. */
  callGmOverride?: (
    state: GameState,
    payload: string,
    settings: Settings,
    loreCards?: unknown[],
    onRateLimit?: (attempt: number, delayMs: number) => void,
    signal?: AbortSignal,
    timeoutMs?: number,
    writerRequest?: WriterRequest,
  ) => Promise<GmResult>;
}

function uid(): string {
  return Math.random().toString(36).slice(2, 11);
}

function saveHabit(actionText: string, gmResponseText: string) {
  const HABIT_STORAGE_KEY = 'tactical-litrpg-player-habits';
  try {
    const raw = localStorage.getItem(HABIT_STORAGE_KEY);
    const habits = raw ? JSON.parse(raw) : {};
    const cleanAction = actionText.trim();
    if (cleanAction.length < 3 || cleanAction.length > 120) return;
    const key = cleanAction.toLowerCase();
    const existing = habits[key] || {
      action: cleanAction,
      count: 0,
      lastUsed: Date.now(),
      triggerContexts: [] as string[],
    };
    existing.count += 1;
    existing.lastUsed = Date.now();
    const lowerGm = gmResponseText.toLowerCase();
    if (lowerGm.includes('slain') || lowerGm.includes('defeat') || lowerGm.includes('dead') || lowerGm.includes('victory') || lowerGm.includes('collapsed')) {
      if (!existing.triggerContexts.includes('combat_end')) existing.triggerContexts.push('combat_end');
    }
    if (lowerGm.includes('enter') || lowerGm.includes('step into') || lowerGm.includes('door opens')) {
      if (!existing.triggerContexts.includes('room_entry')) existing.triggerContexts.push('room_entry');
    }
    habits[key] = existing;
    localStorage.setItem(HABIT_STORAGE_KEY, JSON.stringify(habits));
  } catch {
    /* ignore */
  }
}

/** D-100 — a failure page keeps the typed-box source of its act, so Try again resends it as typed. */
function keepTypedSource<T extends { state: GameState }>(page: T, typed: boolean): T {
  const retry = page.state.pendingWriterRetry;
  return typed && retry ? { ...page, state: { ...page.state, pendingWriterRetry: { ...retry, typed: true } } } : page;
}

/**
 * Live play turn. useGame sendAction is a thin caller that builds the host and calls this.
 * No behaviour change vs the former inline sendAction body.
 * `typed` is true only for a line from the free-typing box (D-100); clicks leave it false.
 */
export async function resolveTurn(host: LiveTurnHost, input: string, typed = false): Promise<void> {
  const {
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
    callGmOverride,
  } = host;
    if (!input.trim()) return;
    // Training capture: the player's original line / button, before any rewriting (data only).
    const captureInputAtSend = describeCapturedInput(input, stateRef.current);
    // q75r: busy / mid-reveal never silently drop a typed line — toast + restore (clear UI feedback).
    if (busy || turnInFlightRef.current) {
      addToast('Still working on the last turn — wait a moment, then send again.', 'info');
      pinBlockedDraft(input);
      return;
    }
    if (
      turnPhase === 'reading'
      || turnPhase === 'resolving'
      || (turnPhase === 'revealing' && streamingReveal && !streamingReveal.done)
    ) {
      addToast('Still revealing the last beat — wait a moment, then send again.', 'info');
      pinBlockedDraft(input);
      return;
    }
    let current = stateRef.current;
    if (!current) return;
    // Brief 70 — the click as sent, before input is reassigned (Try again by chip kind).
    const retryClick = isStorytellerRetryChip(current, input);
    if (current.pendingTurn) {
      addToast('Accept, edit, or discard the pending turn first.', 'info');
      pinBlockedDraft(input);
      return;
    }
    if (isPlayInputLocked(current)) {
      addToast(
        current.playPhase === 'ended'
          ? 'This run has ended — start a new game or export your story.'
          : 'You are down — rest or recover before acting again.',
        'info'
      );
      pinBlockedDraft(input);
      return;
    }
    // Unlock TTS in this tap so the later async GM speak is allowed on Android Chrome.
    if (settingsRef.current.ttsEnabled) {
      voice.primeTts();
    }
    if (tabletopCreationPending(current)) {
      // The table rules (stat method, starting level, sidekick) apply while the sheet is built.
      const built = stepTabletopCreation(withHouseRules(current, settingsRef.current), input);
      // Brief 21 — after Begin play, write page 1 (sheet gear is on the opening request).
      const finishedSheet =
        tabletopCreationPending(current)
        && !tabletopCreationPending(built)
        && tabletopSheetIsFinal(built);
      const wantsLivePage =
        finishedSheet
        && built.engineMode === 'dnd'
        && built.openingEstablishment?.sceneWritten !== true
        && (
          !!built.pendingGeneratedOpening
          || isUnwrittenLiveOpening(built)
        )
        && !isOpeningEstablishmentPending(built);
      if (wantsLivePage) {
        const painted = await paintLiveOpeningPage(built, settingsRef.current);
        stateRef.current = painted.state;
        setState(painted.state);
        if (!painted.failed && settingsRef.current.ttsEnabled) {
          const last = [...painted.state.log].reverse().find((e) => e.role === 'gm');
          if (last) voice.speak(painted.prose, { entryId: last.id });
        }
        void persist(painted.state);
        if (painted.unlocks.length) setUnlockedQuests(painted.unlocks);
        setRestoreDraft(null);
        return;
      }
      // Sheet closed but name/look covers still open: drop confirm chips, hand the pad to covers.
      // Page 1 waits until covers complete (same paint path as other modes).
      if (finishedSheet && isOpeningEstablishmentPending(built)) {
        const pending = built.openingEstablishment?.pending ?? [];
        const coverChoices = establishmentChoices(pending, built, settingsRef.current);
        // Brief 57 opening-pad owner binds the cover chips (every shown cover label needs one).
        const handed = withOpeningPadChips({ ...built, choices: coverChoices, pendingGeneratedOpening: true });
        stateRef.current = handed;
        setState(handed);
        void persist(handed);
        setRestoreDraft(null);
        return;
      }
      stateRef.current = built;
      setState(built);
      void persist(built);
      return;
    }
    // T10W — Story RPG origin is session-zero (like tabletop inn-book): chip / named pick / Quick start
    // applies with no turn advance; free text falls through and Quick-starts inside applyStoryRpgTurn.
    // Brief 47 — origin / Quick start must paint a new page (or fall through to the writer), never silent return.
    let originReceipts: string[] = [];
    {
      const originStep = stepOriginCreation(current, input);
      if (originStep) {
        const at = Date.now();
        const originId = (originStep.state.character?.origin ?? '').trim();
        const pickLabel = input.trim();
        const originActionId = originId ? `origin:${originId}` : '';
        const stampedPad = originActionId
          ? {
              turn: originStep.state.turn ?? 0,
              choices: [pickLabel],
              chips: [
                {
                  actionId: originActionId,
                  label: pickLabel,
                  entityId: originActionId,
                  kind: 'compiled',
                },
              ],
            }
          : null;
        const withReceipts: GameState = {
          ...originStep.state,
          log: [
            ...originStep.state.log,
            {
              id: uid(),
              turn: originStep.state.turn,
              role: 'system',
              content: originStep.receipts.join('\n'),
              timestamp: at,
              systemLog: originStep.receipts,
            },
          ],
          lastUpdated: at,
          offeredPad: stampedPad,
        };
        const next = commitOfferedTurn(withReceipts);
        const needsOpening =
          next.engineMode === 'rpg'
          && next.openingEstablishment?.sceneWritten !== true
          && (
            !!next.pendingGeneratedOpening
            || isUnwrittenLiveOpening(next)
          );
        if (needsOpening) {
          const withPlayer: GameState = {
            ...next,
            log: [
              ...next.log,
              { id: uid(), turn: next.turn, role: 'player', content: pickLabel, timestamp: Date.now() },
            ],
            offeredPad: null,
          };
          const painted = await paintLiveOpeningPage(withPlayer, settingsRef.current);
          stateRef.current = painted.state;
          setState(painted.state);
          if (!painted.failed && settingsRef.current.ttsEnabled) {
            const last = [...painted.state.log].reverse().find((e) => e.role === 'gm');
            if (last) voice.speak(painted.prose, { entryId: last.id });
          }
          void persist(painted.state);
          if (painted.unlocks.length) setUnlockedQuests(painted.unlocks);
          setRestoreDraft(null);
          return;
        }
        // Page 1 already on the book: fall through so the writer paints a new beat for this pick.
        // Keep the origin chip on offeredPad so resolveActionIdFromState / target ids honour it.
        originReceipts = originStep.receipts;
        current = next;
        stateRef.current = current;
        setState(current);
        // Fall through — do not return. Normal path logs the player bubble once and calls the writer.
      }
    }
    if (
      isOpeningEstablishmentPending(current)
      && current.openingEstablishment?.pending[0]?.kind === 'name'
    ) {
      const profileFix = mergePreferredProfileIntoOpening(current);
      if (profileFix.applied) {
        current = profileFix.state;
        stateRef.current = current;
        setState(current);
        void persist(current);
        addToast(`Using your saved name (${current.character.name}).`, 'info');
      }
    }
    // Pack 12: Handle instant quick-response buttons
    if (isOpeningEstablishmentPending(current)) {
      const quickResponse = tryHandleQuickResponseButton(current, input);
      if (quickResponse) {
        stateRef.current = quickResponse;
        setState(quickResponse);
        void persist(quickResponse);
        turnInFlightRef.current = false;
        return;
      }
    }
    let skipRepairDetection = false;
    let transportRetriesUsed = 0;
    let heldGmText = '';
    let gmReplyCommitted = false;
    let result: GmResult | undefined;
    if (!current.pendingRepair && pyoaRejectsFreeText(current, input)) {
      addToast('Pick one of the listed options.', 'info');
      return;
    }
    if (current.pendingRepair) {
      const picked = matchRepairOption(input, current.pendingRepair);
      if (!picked) {
        addToast('Pick one of the repair options or tap a button below.', 'info');
        pinBlockedDraft(input);
        return;
      }
      input = current.pendingRepair.situation === 'unsupported'
        ? picked
        : buildClarifiedInput(current.pendingRepair.playerInput, picked);
      const cleared = { ...current, pendingRepair: null };
      stateRef.current = cleared;
      setState(cleared);
      current = cleared;
      skipRepairDetection = true;
    }
    const lastVisible = [...current.log].reverse().find((e) => {
      if (e.role === 'player') return !!e.content?.trim();
      if (e.role === 'gm') return hasRealGmStory(e);
      return false;
    });
    const sameAsLastPlayer =
      lastVisible?.role === 'player'
      && lastVisible.content.replace(/\s+/g, ' ').trim().toLowerCase()
        === input.replace(/\s+/g, ' ').trim().toLowerCase();
    const unansweredRetry = sameAsLastPlayer;
    turnInFlightRef.current = true;
    let loadingTimer: ReturnType<typeof setTimeout> | undefined;
    let sanitizedInput = '';
    let textTurnSpent = false;
    let honeymoonSpent = false;
    const refundSpentTextTurn = () => {
      if (textTurnSpent) {
        textTurnSpent = false;
        refundCapacity('text');
      }
      if (honeymoonSpent) {
        honeymoonSpent = false;
        const s = stateRef.current;
        if (s) {
          const restored = {
            ...s,
            storyStartTextTurnsRemaining: (s.storyStartTextTurnsRemaining ?? 0) + 1,
          };
          stateRef.current = restored;
          setState(restored);
        }
      }
    };
    try {
    debugLogger.record('TURN_START', 'sendAction invoked', {
      input: input.slice(0, 100),
      currentTurn: current.turn,
      busy
    });
    // Brief 06 — Try again after a story writer miss re-sends the same act once (no hidden retry).
    if (retryClick && current.pendingWriterRetry?.act) {
      const { act, pad } = current.pendingWriterRetry;
      typed = current.pendingWriterRetry.typed === true;
      const cleared: GameState = {
        ...current,
        ...(pad ? { offeredPad: pad, choices: pad.choices } : {}),
        pendingWriterRetry: null,
        log: (current.log ?? []).filter(
          (e) => e.content !== STORYTELLER_RETRY_MESSAGE && e.content !== PACKET_INVARIANT_RETRY_MESSAGE,
        ),
      };
      stateRef.current = cleared;
      setState(cleared);
      current = cleared;
      input = act;
    }
    const mode = settingsRef.current.contentMode === 'kid' ? 'kid' : 'adult';
    const mediated = mediatePlayerInput(input);
    if (mediated.action === 'block') {
      addToast(mediated.playerMessage ?? "That action isn't available.", 'info');
      pinBlockedDraft(input);
      turnInFlightRef.current = false;
      return;
    }
    if (mediated.wellbeing?.flags.length) {
      const reading = { ...mediated.wellbeing, under18: mediated.wellbeing.under18 || mode === 'kid' };
      const checkIn = gaugeCheckIn(loadGauge(), reading, {
        now: Date.now(),
        locale: typeof navigator === 'undefined' ? undefined : navigator.language,
        checkInsOn: settingsRef.current.wellbeingCheckIns !== false,
      });
      saveGauge(checkIn.gauge);
      if (checkIn.card) addToast(formatCheckInCard(checkIn.card), 'info');
    }
    const metaGov = processMetaInput(current, mediated.text);
    if (metaGov.state !== current) {
      current = metaGov.state;
      stateRef.current = current;
    }
    // Opening covers + establishment generation are free (hook the player before the meter bites).
    const freeOpeningTurn =
      isOpeningEstablishmentPending(current) || !!current.pendingGeneratedOpening;
    // Local repair — clarify before GM spend (conservative detectors; false negatives OK).
    if (
      !skipRepairDetection
      && !current.pendingRepair
      && !freeOpeningTurn
      && !isOpeningEstablishmentPending(current)
    ) {
      const repairSituation = detectRepairSituation(mediated.text, current);
      if (repairSituation) {
        const voiceId = resolveRepairVoiceId(current, settingsRef.current.gmVoiceProfileId);
        const copy = pickRepairCopy({
          situation: repairSituation,
          engineMode: current.engineMode,
          voiceId,
          kidMode: mode === 'kid',
        });
        const repairOptions = copy.options ?? extractRepairOptions(copy.message);
        const repairPlayerEntry: LogEntry = {
          id: uid(),
          turn: current.turn,
          role: 'player',
          content: mediated.text,
          timestamp: Date.now(),
        };
        setState((s) =>
          s
            ? {
                ...s,
                pendingRepair: {
                  id: crypto.randomUUID(),
                  situation: repairSituation,
                  playerInput: mediated.text,
                  message: copy.message,
                  options: repairOptions,
                  createdAt: Date.now(),
                },
                log: [...s.log, repairPlayerEntry],
              }
            : s
        );
        pinBlockedDraft(mediated.text);
        turnInFlightRef.current = false;
        return;
      }
    }
    // q75r3: restore every hard-gate refusal, always answered visibly (GM receipt + repair UI + toast).
    // Round combat still skips (q75 free speech / typed SRD actions). Never silent draft-only refuse.
    const roundTypedOpen =
      !!current.activeEncounter
      && !!current.roundCombat
      && current.roundCombat.encounterName === current.activeEncounter.name;
    if (
      !skipRepairDetection
      && !freeOpeningTurn
      && !isOpeningEstablishmentPending(current)
      && !isRoomLayoutExploreAsk(mediated.text)
      && !isInformationalOrAsk(mediated.text)
      && !isExploreOrLayoutAsk(mediated.text)
      && !roundTypedOpen
    ) {
      const lastGmStory =
        current.log.filter((e) => e.role === 'gm').slice(-1)[0]?.content ?? '';
      const validation = validateActionHard(mediated.text, current, lastGmStory);
      if (!validation.valid) {
        const errorMessage = validation.violations.join(' ');
        const receipt = validation.refusalBody || errorMessage;
        debugLogger.record('WARN', 'Hard gate blocked action', {
          codes: validation.violations.slice(0, 3),
          input: mediated.text.slice(0, 80),
          turn: current.turn,
        });
        const repairPlayerEntry: LogEntry = {
          id: uid(),
          turn: current.turn,
          role: 'player',
          content: mediated.text,
          timestamp: Date.now(),
        };
        const repairGmEntry: LogEntry = {
          id: uid(),
          turn: current.turn,
          role: 'gm',
          content: receipt,
          timestamp: Date.now() + 1,
        };
        setState((s) =>
          s
            ? {
                ...s,
                pendingRepair: {
                  id: crypto.randomUUID(),
                  situation: 'unsupported',
                  playerInput: mediated.text,
                  message: `Action blocked. ${errorMessage} Rephrase, pick **Look around**, or **Check what you carry**.`,
                  options: ['Look around', 'Check what you carry'],
                  createdAt: Date.now(),
                },
                log: [...s.log, repairPlayerEntry, repairGmEntry],
              }
            : s
        );
        addToast(errorMessage, 'info');
        turnInFlightRef.current = false;
        return;
      }
    }
    const honeymoonLeft = Math.max(0, current.storyStartTextTurnsRemaining ?? 0);
    // Sync tier + spend a text turn from story-start bonus, then capacity ledger.
    // Test Lab: route writer/image catalog via Free/Mid/High preview without burning caps.
    setActiveSubscriptionTier(
      hasUnlimitedTextCapacity()
        ? effectiveWriterTier(settingsRef.current.subscriptionTier)
        : (settingsRef.current.subscriptionTier ?? 'free')
    );
    if (!freeOpeningTurn && !isAuthoredPyoaBook(current.campaignBibleId)) {
      if (honeymoonLeft > 0) {
        honeymoonSpent = true;
      } else if (!canSpend('text')) {
        addToast(capacityStatusMessage('text'), 'info');
        if (canSoftOffer(current, { contentMode: settingsRef.current.contentMode })) {
          setOutOfTurnsAdOffer(true);
        }
        setRestoreDraft(input);
        turnInFlightRef.current = false;
        return;
      } else {
        spendCapacity('text');
        textTurnSpent = true;
      }
    }
    // Diegetic content rewrite confirm (Pack 7)
    const pendingRewrite = current.pendingContentRewrite;
    let rewriteSource = mediated.text;
    if (pendingRewrite) {
      const proceed = /^(proceed|yes|y|ok|okay|confirm|continue)\b/i.test(mediated.text.trim())
        || mediated.text.trim().toLowerCase() === pendingRewrite.rewritten.toLowerCase();
      if (proceed) {
        rewriteSource = pendingRewrite.rewritten;
        setState((s) => (s ? { ...s, pendingContentRewrite: null } : s));
      } else if (/^(cancel|no|nope|nevermind|try\s+else)\b/i.test(mediated.text.trim())) {
        setState((s) => (s ? { ...s, pendingContentRewrite: null } : s));
        addToast('System clears the interpretation. Try another action.', 'info');
        refundSpentTextTurn();
        setRestoreDraft(input);
        turnInFlightRef.current = false;
        return;
      } else {
        // New free-text cancels pending rewrite and continues with new text
        setState((s) => (s ? { ...s, pendingContentRewrite: null } : s));
      }
    } else {
      const nsfwTurn = isNsfwCampaign(getCampaignBibleById(stateRef.current?.campaignBibleId ?? ''));
      const soft = maybeRatingRewrite(mediated.text, settingsRef.current, { nsfw: nsfwTurn });
      if (soft) {
        if (settingsRef.current.confirmContentRewrites !== false) {
          setState((s) =>
            s
              ? {
                  ...s,
                  pendingContentRewrite: {
                    rewritten: soft.rewritten,
                    message: soft.diegeticMessage,
                    original: mediated.text,
                  },
                  choices: ['Proceed with System interpretation', 'Try something else'],
                  log: [
                    ...s.log,
                    {
                      id: crypto.randomUUID(),
                      turn: s.turn,
                      role: 'system',
                      content: soft.diegeticMessage,
                      timestamp: Date.now(),
                      systemLog: [soft.diegeticMessage],
                    },
                  ],
                }
              : s
          );
          addToast(soft.diegeticMessage, 'info');
          refundSpentTextTurn();
          turnInFlightRef.current = false;
          return;
        }
        rewriteSource = soft.rewritten;
        addToast(soft.diegeticMessage, 'info');
      }
    }
    // Brief 14 — a scene click arrives as actionId; the bubble shows the writer label.
    const clickChip = (current.offeredPad?.chips ?? []).find((c) => c.actionId === input.trim());
    const contentSanitized = playerVisibleActionText(clickChip?.label ?? rewriteSource, mode);
    const lastGmForGround = current.log.filter((l) => l.role === 'gm').pop()?.content ?? '';
    const storyProseForGround = normalizeStoryCorpus(lastGmForGround);
    const openingPending = isOpeningEstablishmentPending(current);
    const grounded = clickChip
      ? { text: contentSanitized, intent: parsePlayerIntent(contentSanitized, current), rewritten: false, notes: [] as string[] }
      : openingPending
      ? { text: contentSanitized, intent: parsePlayerIntent(contentSanitized, current), rewritten: false, notes: [] as string[] }
      : groundPlayerAction(contentSanitized, current, storyProseForGround);
    // Engine keeps the action id on click; typed free text stays the typed line (resolved later by lists).
    sanitizedInput = clickChip?.actionId
      ?? gmFacingPlayerAction(contentSanitized, grounded);
    // TT-C1 item 4: free-input chip opens the box; typed text later uses the same checkForAction path.
    if (isFreeInputChip(sanitizedInput) || isFreeInputChip(contentSanitized)) {
      const kind = (sanitizedInput === FREE_INPUT_SAY || contentSanitized === FREE_INPUT_SAY) ? 'say' : 'do';
      const next = { ...current, pendingFreeInput: kind as 'say' | 'do' };
      stateRef.current = next;
      setState(next);
      void persist(next);
      setRestoreDraft('');
      addToast(kind === 'say' ? 'Type what you say…' : 'Type what you do…', 'info');
      turnInFlightRef.current = false;
      return;
    }
    if (current.pendingFreeInput) {
      current = { ...current, pendingFreeInput: null };
      stateRef.current = current;
    }
    if (!openingPending) {
      // XP-D1 OPEN5 — typed "I put on / equip X": the level rule is checked first; too high = STATUS line, no turn.
      const equip = equipFromInput(current, sanitizedInput);
      if (equip?.blockedLine) {
        const line = `Gear: ${equip.blockedLine}`;
        const next: GameState = {
          ...current,
          log: [
            ...current.log,
            { id: uid(), turn: current.turn, role: 'system', content: line, timestamp: Date.now(), systemLog: [line] },
          ],
        };
        stateRef.current = next;
        setState(next);
        void persist(next);
        setRestoreDraft('');
        addToast(line, 'info');
        refundSpentTextTurn();
        turnInFlightRef.current = false;
        return;
      }
      if (equip?.ok) {
        current = equip.state;
        stateRef.current = current;
      }
      const gate = playerInputGateBlock(current, sanitizedInput);
      if (gate.state !== current) {
        current = gate.state;
        stateRef.current = current;
      }
      if (gate.blocked && gate.message) {
        addToast(gate.message, 'info');
      }
    }
    if (grounded.rewritten && sanitizedInput !== contentSanitized) {
      addToast(`Action grounded: ${grounded.notes[0] ?? 'adjusted to match scene/inventory'}`, 'info');
    }
    debugLogger.record('STATE_UPDATE', 'Input sanitized', {
      original: input.slice(0, 50),
      sanitized: sanitizedInput.slice(0, 50),
      grounded: grounded.rewritten,
      mode
    });
    logPlayerAction(sanitizedInput, {
      turn: current.turn,
      engineMode: current.engineMode,
      saveId: current.saveId,
    });
    setBusy(true);
    setError(null);
    setErrorKind(null);
    resetTurnUi();
    phaseTimersRef.current.reading = setTimeout(() => {
      if (turnInFlightRef.current) setTurnPhase('reading');
    }, 300);
    phaseTimersRef.current.resolving = setTimeout(() => {
      if (turnInFlightRef.current) setTurnPhase('resolving');
    }, 900);
    lastInputRef.current = input;
    if (host.lastInputTypedRef) host.lastInputTypedRef.current = typed;
    setLastInput(input);
    const lastGmText = lastGmForGround;
    saveHabit(sanitizedInput, lastGmText);
    loadingTimer = setTimeout(() => setShowLoadingOverlay(true), 2500);
    const hideChipSpeech =
      isOpeningEstablishmentPending(current) && isOpeningSetupChipLabel(contentSanitized);
    const playerEntry: LogEntry = {
      id: uid(),
      turn: current.turn,
      role: 'player',
      content: contentSanitized,
      timestamp: Date.now(),
    };
    snapshotRef.current = current;
    setCanRewind(true);
    turnAbortRef.current?.abort();
    const turnAbort = new AbortController();
    turnAbortRef.current = turnAbort;
    try {
      await persist(current);
    } catch (persistError) {
      debugLogger.record('ERROR', 'Pre-overlay persist failed', {
        error: persistError instanceof Error ? persistError.message : String(persistError),
      });
    }
    // Commit the optimistic player entry as a concrete snapshot. Do not derive later turn
    // work inside a React updater: updater execution may be deferred or repeated by React,
    // which previously left `stateRef` stale and made post-turn media jobs timing-dependent.
    // Strip the previous GM closer so "What do you do?" cannot sit under this new command.
    const priorLog = current.log.map((entry, i, arr) => {
      const laterGm = arr.slice(i + 1).some((e) => e.role === 'gm');
      if (entry.role !== 'gm' || laterGm) return entry;
      const stripped = stripChoiceList(entry.content);
      return stripped === entry.content ? entry : { ...entry, content: stripped };
    });
    const nextStoryStart = Math.max(
      0,
      (current.storyStartTextTurnsRemaining ?? 0) - (honeymoonSpent ? 1 : 0)
    );
    const optimisticState: GameState = unansweredRetry
      ? { ...current, pendingTurn: null, storyStartTextTurnsRemaining: nextStoryStart }
      : {
          ...current,
          storyStartTextTurnsRemaining: nextStoryStart,
          log: hideChipSpeech ? priorLog : [...priorLog, playerEntry],
        };
    stateRef.current = optimisticState;
    setState(optimisticState);
    void persist(optimisticState);
    hydratePlayFromLog({ persist: false });
      let liveCurrent = stateRef.current;
      let acceptedWriterPage = '';
      let statSpendSettled = false;
      let statSpendFact = '';
      const priorStateForGear: GameState = {
        ...liveCurrent,
        inventory: (liveCurrent.inventory ?? []).map((item) => ({ ...item })),
      };
      if (!liveCurrent) return;
      liveCurrent = withHouseRules(liveCurrent, settingsRef.current);
      liveCurrent = {
        ...liveCurrent,
        combatResolveMode: settingsRef.current.combatResolveMode === 'auto' ? 'auto' : 'full',
      };
      const questsAtTurnStart = liveCurrent.quests ?? [];
      const hereAtTurnStart = liveCurrent.currentLocation ?? '';
      const stateAtTurnStart = liveCurrent;
      // A craft or found-item receipt belongs to the turn that wrote it. The next turn starts clean.
      if (liveCurrent.craftAttempt) {
        liveCurrent = { ...liveCurrent, craftAttempt: undefined };
      }
      if (liveCurrent.lifelineFact && liveCurrent.lifelineFiredTurn !== liveCurrent.turn) {
        liveCurrent = { ...liveCurrent, lifelineFact: undefined };
      }
      let circlingRecorded: GameState | null = null;
      liveCurrent = applySystemRename(
        {
          ...liveCurrent,
          inventory: dropInsultGear(liveCurrent.inventory),
          character: isJunkSetupValue(liveCurrent.character.appearance)
            ? { ...liveCurrent.character, appearance: 'everyday street clothes' }
            : liveCurrent.character,
        },
        contentSanitized
      );
      const openingSceneWritten =
        liveCurrent.openingEstablishment?.sceneWritten === true
        || current.openingEstablishment?.sceneWritten === true;
      // 17g — after sceneWritten + locked name, only first already-told who/want/refuse stitches.
      // Page 1 / unlocked-name covers still stitch. Never reprint page-1 after a lock.
      if (
        shouldStitchOpeningContinue(liveCurrent, contentSanitized)
        || (
          !openingSceneWritten
          && liveCurrent.engineMode !== 'pyoa'
          && (
            !!liveCurrent.openingEstablishment?.sceneWriteError
            || retryClick
            || (
              liveCurrent.openingEstablishment?.complete === true
              && !!liveCurrent.pendingGeneratedOpening
            )
          )
        )
        || (
          !openingSceneWritten
          && (
            isOpeningCoverTurn(current)
            || isOpeningCoverTurn(liveCurrent)
            || isOpeningEstablishmentPending(current)
            || (
              !!liveCurrent.pendingGeneratedOpening
              && liveCurrent.openingEstablishment?.complete !== true
            )
          )
        )
      ) {
        const stepped = await applyOpeningAnswer(liveCurrent, contentSanitized, settingsRef.current);
        if (!stepped.generateOpening && !stepped.deferToPlay) {
          refundSpentTextTurn();
          stateRef.current = stepped.state;
          setState(stepped.state);
          void persist(stepped.state);
          setRestoreDraft(null);
          return;
        } else {
        const openingState = { ...stepped.state, pendingGeneratedOpening: false };
        const wantsLivePage =
          openingState.engineMode !== 'pyoa'
          && openingState.openingEstablishment?.sceneWritten !== true
          && (
            openingState.openingEstablishment?.complete === true
            || !!openingState.openingEstablishment?.sceneWriteError
            || retryClick
          );
        if (wantsLivePage) {
          const painted = await paintLiveOpeningPage(openingState, settingsRef.current);
          stateRef.current = painted.state;
          setState(painted.state);
          if (!painted.failed && settingsRef.current.ttsEnabled) {
            const last = [...painted.state.log].reverse().find((e) => e.role === 'gm');
            if (last) voice.speak(painted.prose, { entryId: last.id });
          }
          void persist(painted.state);
          if (painted.unlocks.length) setUnlockedQuests(painted.unlocks);
          setRestoreDraft(null);
          return;
        }
        // Non-PYOA must never fall through to authored page 1. If the live page
        // still hasn't been written, write it now rather than stitching catalog prose.
        if (openingState.engineMode !== 'pyoa' && openingState.openingEstablishment?.sceneWritten !== true) {
          const painted = await paintLiveOpeningPage(openingState, settingsRef.current);
          stateRef.current = painted.state;
          setState(painted.state);
          if (!painted.failed && settingsRef.current.ttsEnabled) {
            const last = [...painted.state.log].reverse().find((e) => e.role === 'gm');
            if (last) voice.speak(painted.prose, { entryId: last.id });
          }
          void persist(painted.state);
          if (painted.unlocks.length) setUnlockedQuests(painted.unlocks);
          setRestoreDraft(null);
          return;
        }
        // Setup-in-chat stitch is gone. This line is play.
        liveCurrent = openingState;
        stateRef.current = liveCurrent;
        setState(liveCurrent);
        }
      } else if (liveCurrent.openingEstablishment) {
        const stepped = await applyOpeningAnswer(liveCurrent, contentSanitized, settingsRef.current);
        liveCurrent = { ...stepped.state, pendingGeneratedOpening: false };
        stateRef.current = liveCurrent;
      }
      if (!liveCurrent.sceneFacts) {
        const lastGm = [...liveCurrent.log].reverse().find((e) => e.role === 'gm')?.content ?? '';
        liveCurrent = {
          ...liveCurrent,
          sceneFacts: lastGm
            ? extractSceneFacts(lastGm, undefined, liveCurrent.turn)
            : seedOpeningSceneFacts(liveCurrent),
        };
      }
      const typedAction = contentSanitized;
      const interpreted = await interpretPlayerUtterance({
        raw: typedAction,
        mode: 'play',
        lastScene: storyProseForGround,
        settings: settingsRef.current,
        // Local parse already has the act — skip the extra small-model round trip.
        skipModel: grounded.intent.kind !== 'other' || grounded.rewritten || isPhysicalPlayLine(typedAction) || looksLikeStatSpendLine(typedAction),
      });
      if (!grounded.rewritten && interpreted.messy && interpreted.meaning && !isPhysicalPlayLine(typedAction) && !looksLikeStatSpendLine(typedAction)) {
        const meaning = interpreted.meaning;
        if (
          !isSaferSceneLeak(meaning)
          && (playerTypedDialogue(typedAction) || !/\bI address\b/i.test(meaning))
        ) {
          sanitizedInput = meaning;
        }
      }
      const intentForMandate =
        interpreted.intent.kind !== 'other'
          ? interpreted.intent
          : grounded.intent.kind !== 'other'
            ? grounded.intent
            : parsePlayerIntent(sanitizedInput, liveCurrent);
      const accuseBible = getCampaignBibleById(liveCurrent.campaignBibleId ?? '');
      const accusedState = applyAccusationFromInput(liveCurrent, sanitizedInput, accuseBible);
      if (accusedState !== liveCurrent) {
        liveCurrent = accusedState;
        stateRef.current = accusedState;
      }
      // TT-H1: Inspiration reroll chip spends the stamped CheckResultRecord die (own ChipKind).
      const inspirationTurn = resolveInspirationReroll(liveCurrent, sanitizedInput);
      if (inspirationTurn) liveCurrent = inspirationTurn.state;
      // VR1-a: same CheckSpec for typed actions as for chips (checkForAction → runPlayerCheck record).
      const roundOwnsAttack = usesRoundCombat(liveCurrent)
        && !!(liveCurrent.roundCombat || liveCurrent.activeEncounter)
        && (intentForMandate.kind === 'attack' || /\b(?:attack|confront)\b/i.test(sanitizedInput));
      // A live fight's parley is rolled once by the fight. A second easy social check must not call it a success.
      const fightOwnsParley = !!(liveCurrent.activeEncounter && (liveCurrent.activeEncounter.hp ?? 1) > 0)
        && /\b(?:parley|persuade|stop fighting|stand down|talk (?:it|them) down)\b/i.test(sanitizedInput);
      const actionCheckSpec = inspirationTurn || roundOwnsAttack || fightOwnsParley ? null : checkForAction(liveCurrent, intentForMandate, sanitizedInput);
      const check = inspirationTurn
        ? ({
            d20: liveCurrent.lastCheckResult?.kept ?? 0,
            modifier: (liveCurrent.lastCheckResult?.total ?? 0) - (liveCurrent.lastCheckResult?.kept ?? 0),
            dc: liveCurrent.lastCheckResult?.dc ?? 0,
            isSuccess: liveCurrent.lastCheckResult?.outcome === 'success',
            isCriticalSuccess: false,
            isCriticalFailure: false,
            totalScore: liveCurrent.lastCheckResult?.total ?? 0,
            margin: (liveCurrent.lastCheckResult?.total ?? 0) - (liveCurrent.lastCheckResult?.dc ?? 0),
            label: liveCurrent.lastCheckResult?.label ?? 'Check',
            attr: 'CHA' as const,
            codeResolutionText: inspirationTurn.receipts[0] ?? '',
            narrativeOutcomeLabel: (liveCurrent.lastCheckResult?.outcome === 'success' ? 'SUCCESS' : 'FAILURE') as 'SUCCESS' | 'FAILURE',
            skippedRoll: true,
            record: liveCurrent.lastCheckResult,
            displayLine: inspirationTurn.receipts[0] ?? '',
          })
        : roundOwnsAttack || fightOwnsParley
          ? ({
              d20: 0,
              modifier: 0,
              totalScore: 0,
              margin: 0,
              dc: 0,
              isSuccess: true,
              isCriticalSuccess: false,
              isCriticalFailure: false,
              label: fightOwnsParley ? 'Parley' : 'Attack',
              attr: fightOwnsParley ? 'CHA' as const : 'STR' as const,
              codeResolutionText: '',
              narrativeOutcomeLabel: 'SUCCESS' as const,
              skippedRoll: true,
            })
          : runPlayerCheck(liveCurrent, intentForMandate, sanitizedInput);
      // The stamp is this turn's roll. A turn with no roll clears the last one, so an old failure decides nothing now.
      if (!inspirationTurn) liveCurrent = stampLastCheckResult(liveCurrent, check.record);
      const d20Roll = check.d20;
      const strMod = check.modifier;
      const difficultyClass = check.dc;
      const outcome = check;
      const pickupLabel = parseLooseItemPickup(sanitizedInput);
      if (pickupLabel) {
        const picked = pickUpLooseItem(liveCurrent, pickupLabel);
        if (picked.item) {
          const snap = snapshotRef.current ?? liveCurrent;
          const nextTurn = liveCurrent.turn + 1;
          const updated: GameState = {
            ...picked.state,
            turn: nextTurn,
            log: [
              ...snap.log,
              { id: uid(), turn: liveCurrent.turn, role: 'player', content: contentSanitized, timestamp: Date.now() },
              {
                id: uid(),
                turn: nextTurn,
                role: 'gm',
                content: `You pick up ${picked.item.name}.`,
                timestamp: Date.now(),
                systemLog: [`Picked up ${picked.item.name}`],
              },
            ],
            lastUpdated: Date.now(),
          };
          stateRef.current = updated;
          setState(updated);
          await persist(updated);
          snapshotRef.current = null;
          setCanRewind(false);
          resetTurnUi();
          turnInFlightRef.current = false;
          setBusy(false);
          addToast(`Picked up ${picked.item.name}.`, 'success');
          return;
        }
      }
      const tokenD = classifyRemoteThrow(liveCurrent, sanitizedInput);
      if (tokenD.kind === 'ambient') {
        liveCurrent = resolveAmbientTrapBypass(liveCurrent, tokenD.trapId);
      } else if (tokenD.kind === 'inventory') {
        liveCurrent = resolveInventoryTrapThrow(liveCurrent, tokenD);
      }
      let ledgerTrap: import('./ledgerTrap').LedgerTrapRound | null = null;
      let lockReceipts: string[] = [];
      if (
        tokenD.kind === 'none'
        && (
          /\b(disarm|disable\s+trap|pick\s+lock|lockpick|jimmy|unlock|spot|alarm)\b/i.test(sanitizedInput)
          || (intentForMandate.kind === 'search' && /\btrap|lock|chest|cache|alarm|safe\b/i.test(sanitizedInput))
        )
      ) {
        // LK-1: one lock/alarm resolve path (key, pick, fail streak, alarm) before trap fall-through.
        const lockResolved = resolveLockAttempt(liveCurrent, sanitizedInput, { pick: check });
        if (lockResolved) {
          liveCurrent = lockResolved.state;
          lockReceipts = lockResolved.receipts;
        } else {
          const trapResolved = resolveLedgerTrap(liveCurrent, check);
          if (trapResolved) {
            liveCurrent = trapResolved.state;
            ledgerTrap = trapResolved.round;
          }
        }
      }
      const dyingTurn = isDying(liveCurrent);
      if (!dyingTurn) liveCurrent = maybeEnterInteriorDungeon(liveCurrent, sanitizedInput);
      if (
        intentForMandate.kind === 'attack'
        || intentForMandate.kind === 'move'
        || /\b(enter|scout|forward|sneak|aisle|inside)\b/i.test(sanitizedInput)
      ) {
        liveCurrent = spawnRoomEncounter(liveCurrent);
      }
      const ledgerRound = null as LedgerCombatRound | null; // 28f — engineFight owns the outcome
      const ledgerFlee = null as LedgerFleeRound | null;
      if (intentForMandate.kind === 'attack' && !isDungeonCard(liveCurrent.activeDungeon)) {
        // 28f — spawn only. The fight / flee / parley outcome is settled once by the engine
        // (runArcDirectorBeforeGm → engineFight). The old round-by-round ledger paths are removed.
        liveCurrent = spawnRoomEncounter(liveCurrent);
      }
      // 28f — the Z-2 per-action combat roll is removed: engineFight (runArcDirectorBeforeGm) owns the outcome.
      const ledgerCombatPrompt = '';
      const outcomeToken = buildOutcomeToken(check, intentForMandate, {
        kitWeapon: equippedWeaponName(liveCurrent),
        combat: ledgerRound ?? undefined,
        flee: ledgerFlee ?? undefined,
        dungeonRemaining: remainingDungeonMobs(liveCurrent),
      });
      if (ledgerTrap) {
        outcomeToken.summary = `${outcomeToken.summary} ${ledgerTrap.summary}`;
      }
      const isDndEngine = liveCurrent.engineMode === 'dnd';
      const codeResolutionText = check.codeResolutionText;
      const narrativeOutcomeLabel = check.narrativeOutcomeLabel;
      const refuseGate =
        intentForMandate.kind === 'refuse' || intentForMandate.kind === 'talk' || isSpeechOrProtest(typedAction)
          ? `\n[SPEECH / PROTEST GATE]: The player spoke or protested. Honor their typed line as dialogue. Someone in the scene answers THAT line. Do not replace it with a pocket-search, kit recap, or physical follow-through. Do not skip their words. If they asked a clarifying question, answer with concrete terms — never stall with "awaits your response" or soft-reset the ask. If they are refusing / did not agree, narrate the System's cold acknowledgment in-fiction. Do not say "choose an action to continue." Never call anyone "someone nearby" as a name.`
          : '';
      logRollResults([
        {
          label: 'action_check',
          total: outcome.totalScore,
          detail: check.skippedRoll
            ? `Dialogue — no contested check`
            : `d20=${d20Roll} mod=${strMod} dc=${difficultyClass} ${check.label} ${outcome.isSuccess ? 'SUCCESS' : 'FAILURE'}`,
        },
      ]);
      // Never silently apply HP for failed skill checks — damage must come from explicit
      // <damage> tags (and be narrated). Silent -2 on every fail made HP drop "for no reason".
      // Crit-fail trap risk is hinted to the GM via code outcome; sticky HP still needs <damage>.
      const engineHpDelta = 0;
      let worldLedger = normalizeWorldLedger(liveCurrent.worldLedger);
      const preTick = tickWorld(
        worldLedger,
        daysForPlayerAction(sanitizedInput, intentForMandate),
        liveCurrent.seed,
        liveCurrent.character.level,
      );
      worldLedger = preTick.ledger;
      const caravanSim = simulateMerchantTurn(worldLedger.caravans);
      worldLedger = {
        ...worldLedger,
        caravans: caravanSim.updatedCaravans,
        pendingHiddenEvents: [...worldLedger.pendingHiddenEvents, ...caravanSim.newEvents],
      };
      const visitReports = reportsForVisit(
        worldLedger,
        sanitizedInput,
        liveCurrent.currentLocation,
      );
      let hiddenSimUpdate = formatTickForGm(preTick, visitReports);
      if (worldLedger.pendingHiddenEvents.length > 0) {
        const [revealedEvent, ...restEvents] = worldLedger.pendingHiddenEvents;
        worldLedger = { ...worldLedger, pendingHiddenEvents: restEvents };
        hiddenSimUpdate = `${hiddenSimUpdate}\n[DISCOVERED BACKGROUND EVENT]: ${revealedEvent}`;
      }
      liveCurrent.worldLedger = worldLedger;
      if (preTick.goldPaid > 0) {
        liveCurrent.gold = Math.max(0, (liveCurrent.gold ?? 0) + preTick.goldPaid);
      }
      let extraWeekGold = 0;
      const worldNotes: string[] = [];
      if (preTick.weeksResolved > 0 && preTick.goldPaid > 0) {
        worldNotes.push(`Weekly cut: +${preTick.goldPaid}g`);
      }
      let arcMandateBlock = '';
      let arcReceiptLine = '';
      let sealedManifestBlock = '';
      let pendingArcStatusReceipts: string[] = [];
      let systemsArc: ArcDirectorResult | undefined;
      if (!freeOpeningTurn && liveCurrent.openingEstablishment?.complete) {
        const arc = runArcDirectorBeforeGm(
          liveCurrent,
          statSpendFromInput(liveCurrent, typedAction)
            ? typedAction
            : statSpendFromInput(liveCurrent, sanitizedInput)
              ? sanitizedInput
              : /\b(?:spend|raise|put|add|assign|allocate|increase|boost|invest|pump)\b/i.test(typedAction) ? typedAction : sanitizedInput,
          {
          // Auto-success checks stamp d20 20 with no roll. Social skills roll their own die.
          d20: check.skippedRoll ? undefined : check.d20,
          success: check.isSuccess,
            longShot: (check.codeResolutionText ?? '').includes('long-shot') && (check.codeResolutionText ?? '').includes('success'),
          },
        );
        systemsArc = arc;
        liveCurrent = arc.state;
        const manifest = buildSealedManifest(liveCurrent, sanitizedInput, arc);
        liveCurrent = attachSealedManifest(liveCurrent, manifest);
        sealedManifestBlock = formatSealedManifestBlock(manifest);
        arcMandateBlock = formatArcDirectorMandateBlock(arc);
        pendingArcStatusReceipts = formatArcStatusReceipts(arc);
        if (arc.systemReceipts.length) {
          arcReceiptLine = `\n[ARC RECEIPTS]: ${arc.systemReceipts.join('; ')}`;
        }
        // OPT-2 — fill open-quest floor from the record (Doran→strategy→steps) before the writer.
        {
          const floor = ensureQuestFloor(liveCurrent);
          liveCurrent = floor.state;
          if (floor.notes.length) pendingArcStatusReceipts = [...pendingArcStatusReceipts, ...floor.notes];
        }
        // TT-T1 — open-thread list + bring at least one forward into this scene.
        liveCurrent = planSceneThreads(liveCurrent, sanitizedInput);
        if (liveCurrent.sceneFacts?.stallWorldFact) {
          const sw = liveCurrent.sceneFacts.stallWorldFact;
          if (!pendingArcStatusReceipts.includes(sw)) pendingArcStatusReceipts = [...pendingArcStatusReceipts, sw];
        }
        if (liveCurrent.sceneFacts?.stallProgressReceipt) {
          const sp = liveCurrent.sceneFacts.stallProgressReceipt;
          if (!pendingArcStatusReceipts.includes(sp)) pendingArcStatusReceipts = [...pendingArcStatusReceipts, sp];
          liveCurrent = {
            ...liveCurrent,
            sceneFacts: { ...liveCurrent.sceneFacts, stallProgressReceipt: undefined },
          };
        }
        stateRef.current = liveCurrent;
      }
      const arcXp = (systemsArc?.xpAwards ?? []).reduce((n, a) => n + (a.amount ?? 0), 0);
      {
        const claimed = consumeTagTriggerOnInput(liveCurrent, sanitizedInput);
        if (claimed.receipt) {
          liveCurrent = claimed.state;
          pendingArcStatusReceipts = [...pendingArcStatusReceipts, claimed.receipt];
          stateRef.current = liveCurrent;
        }
      }
      const offerTurn = applyOpeningOfferChoice(liveCurrent, sanitizedInput);
      liveCurrent = offerTurn.state;
      pendingArcStatusReceipts = [...pendingArcStatusReceipts, ...offerTurn.receipts];
      // XP-D1 OPEN — LitRPG Opening Rite accept / refuse (engine XP fill to L2). Unresolved stays open.
      {
        const riteTurn = applyOpeningRiteTurn(liveCurrent, sanitizedInput);
        liveCurrent = riteTurn.state;
        pendingArcStatusReceipts = [...pendingArcStatusReceipts, ...riteTurn.receipts];
      }
      const hereBeforeMove = liveCurrent.currentLocation ?? '';
      // Knocked out and carried to a hub this turn: the turn ends there, so no travel runs on top of it.
      const wokeElsewhere = liveCurrent.lifelineFiredTurn === liveCurrent.turn && hereBeforeMove !== hereAtTurnStart;
      const skipTo = sanitizedInput.match(/^skip ahead to\s+(.+?)\.?$/i)?.[1]?.trim();
      const fast = !dyingTurn && !wokeElsewhere && skipTo
        ? runFastForward(liveCurrent, { destination: skipTo, maxTurns: FAST_FORWARD_MAX_TURNS })
        : null;
      const fastMoved = !!(fast && !fast.refused);
      if (fastMoved && fast) {
        liveCurrent = fast.state;
        pendingArcStatusReceipts = [...pendingArcStatusReceipts, ...fast.receipts];
      }
      const graphMoved = dyingTurn || wokeElsewhere || fastMoved ? liveCurrent : applyGraphExitTravel(liveCurrent, sanitizedInput);
      const travelCommit = dyingTurn || wokeElsewhere || fastMoved || graphMoved !== liveCurrent ? null : commitTravel(liveCurrent, sanitizedInput);
      liveCurrent = travelCommit?.state ?? graphMoved;
      if (travelCommit?.receipt) {
        pendingArcStatusReceipts = [...pendingArcStatusReceipts, travelCommit.receipt, ...(travelCommit.extra ?? [])];
      }
      liveCurrent = syncSheetToMovedHere(liveCurrent, hereAtTurnStart);
      const leftPlace = wokeElsewhere ? hereAtTurnStart : hereBeforeMove;
      if (liveCurrent.currentLocation && liveCurrent.currentLocation !== leftPlace) {
        liveCurrent = applyPresentTrimOnTravel(liveCurrent, leftPlace, liveCurrent.currentLocation);
        // q50-MAP2 — arrival at a place with no record (or seed stub without exits).
        liveCurrent = ensurePlaceOnMap(liveCurrent, liveCurrent.currentLocation, leftPlace);
        const foeHere = engageQuestFoeHere(liveCurrent);
        if (foeHere) {
          liveCurrent = foeHere.state;
          pendingArcStatusReceipts = [...pendingArcStatusReceipts, foeHere.fact];
        }
      }
      // 28i — dungeon card turn (live parity with the harness).
      const dungeonTurn = dyingTurn
        ? { state: liveCurrent, receipts: [] as string[] }
        : advanceDungeonCard(liveCurrent, sanitizedInput, systemsArc?.systemReceipts ?? []);
      liveCurrent = dungeonTurn.state;
      pendingArcStatusReceipts = [...pendingArcStatusReceipts, ...dungeonTurn.receipts];
      const storyTurn = dyingTurn
        ? { state: liveCurrent, receipts: [] as string[] }
        : applyStoryRpgTurn(liveCurrent, sanitizedInput, { romance: romanceAllowed(settingsRef.current) });
      liveCurrent = storyTurn.state;
      pendingArcStatusReceipts = [...pendingArcStatusReceipts, ...storyTurn.receipts];
      const tabletopTurn = dyingTurn
        ? { state: liveCurrent, receipts: [] as string[] }
        : applyTabletopQuestTurn(liveCurrent, sanitizedInput, hereAtTurnStart, check.skippedRoll ? undefined : check.record?.outcome);
      liveCurrent = tabletopTurn.state;
      pendingArcStatusReceipts = [...pendingArcStatusReceipts, ...tabletopTurn.receipts];
      // Arrival can finish the entry step. The foe for the next step is engaged after that credit.
      if (!dyingTurn && liveCurrent.currentLocation && liveCurrent.currentLocation !== hereAtTurnStart) {
        const foeHere = engageQuestFoeHere(liveCurrent);
        if (foeHere) {
          liveCurrent = foeHere.state;
          pendingArcStatusReceipts = [...pendingArcStatusReceipts, foeHere.fact];
        }
      }
      // tt-build-chipcheck: a picked shop chip runs buyItem/sellItem; its receipt is the writer's fact.
      const shopTurn = dyingTurn ? null : resolveShopChip(liveCurrent, sanitizedInput);
      if (shopTurn) {
        liveCurrent = shopTurn.state;
        pendingArcStatusReceipts = [...pendingArcStatusReceipts, ...shopTurn.receipts];
      }
      const questOfferTurn = dyingTurn ? null : applyQuestOfferTurn(liveCurrent, sanitizedInput);
      if (questOfferTurn) {
        liveCurrent = questOfferTurn.state;
        pendingArcStatusReceipts = [...pendingArcStatusReceipts, ...questOfferTurn.receipts];
      }
      if (inspirationTurn) {
        pendingArcStatusReceipts = [...pendingArcStatusReceipts, ...inspirationTurn.receipts];
      }
      // 28j — anti-circling: record this turn, then a nudge from engine facts after 3 turns with no progress.
      liveCurrent = recordCirclingTurn(
        liveCurrent,
        sanitizedInput,
        [...(systemsArc?.systemReceipts ?? []), ...pendingArcStatusReceipts],
        stateAtTurnStart
      );
      const nudge = nudgeIfStuck(liveCurrent);
      liveCurrent = nudge.state;
      circlingRecorded = liveCurrent;
      pendingArcStatusReceipts = [...pendingArcStatusReceipts, ...nudge.receipts];
      stateRef.current = liveCurrent;
      // M3 — same turn spine as Fate (read → resolve with economy → commit → FactSheet/TurnLog via packet).
      const spine = runTurnSpine(liveCurrent, sanitizedInput, stateAtTurnStart);
      liveCurrent = spine.state;
      {
        const spendLine = statSpendFromInput(liveCurrent, typedAction)
          ? typedAction
          : statSpendFromInput(liveCurrent, sanitizedInput)
            ? sanitizedInput
            : statSpendFromInput(liveCurrent, contentSanitized)
              ? contentSanitized
              : '';
        if (spendLine) {
          const spent = settleStatPoints(liveCurrent, spendLine);
          if (spent.settled) {
            liveCurrent = spent.state;
            statSpendSettled = true;
            statSpendFact = spent.fact ?? '';
            pendingArcStatusReceipts = [...pendingArcStatusReceipts, ...spent.receipts];
          }
        }
      }
      stateRef.current = liveCurrent;
      for (let i = 0; i < spine.receipts.length; i++) {
        const line = spine.receipts[i]!;
        if (line && !pendingArcStatusReceipts.includes(line)) pendingArcStatusReceipts.push(line);
      }
      // A blocked deed leaves quests and the bag as they were. Credit waits until the act can settle.
      let questFacts = tabletopTurn.facts;
      let questCues = tabletopTurn.cues;
      const deed = sealSettledTurn(liveCurrent, sanitizedInput, {
        priorState: stateAtTurnStart,
        questSteps: questCues,
        engineResult: [...(tabletopTurn.facts ?? []), ...(spine.engineResult ? [spine.engineResult] : [])].join(' '),
        travel: travelOutcome(travelCommit, hereBeforeMove, liveCurrent),
      });
      if (deed.eventOutcome === 'blocked') {
        const questsMoved = JSON.stringify(liveCurrent.quests ?? []) !== JSON.stringify(stateAtTurnStart.quests ?? []);
        const bagMoved = JSON.stringify((liveCurrent.inventory ?? []).map((item) => [item.id, item.name, item.quantity ?? 1]))
          !== JSON.stringify((stateAtTurnStart.inventory ?? []).map((item) => [item.id, item.name, item.quantity ?? 1]));
        if (questsMoved || bagMoved) {
          liveCurrent = {
            ...liveCurrent,
            quests: stateAtTurnStart.quests,
            inventory: stateAtTurnStart.inventory,
          };
          pendingArcStatusReceipts = pendingArcStatusReceipts.filter((line) => !/^Quest stage:/i.test(line));
          questFacts = undefined;
          questCues = undefined;
        }
      }
      // 28g — the engine's resolved result for this action is a required fact for the writer and the warden.
      const engineFact = statSpendFact || engineResultFact([
        ...(systemsArc?.systemReceipts ?? []),
        ...(systemsArc?.fightFacts ? [systemsArc.fightFacts] : []),
        ...offerTurn.receipts,
        ...originReceipts,
        ...dungeonTurn.receipts,
        ...storyTurn.receipts,
        ...(questFacts ?? []),
        ...(shopTurn?.facts ?? []),
        ...(questOfferTurn?.receipts ?? []),
        ...nudge.receipts,
        ...(travelCommit ? travelEngineLines(travelCommit) : []),
        ...(spine.engineResult ? [spine.engineResult] : []),
      ], liveCurrent.engineMode);
      const readerStepResults = spine.readerStepResults.map((s) => ({
        tried: s.tried,
        done: s.done,
        reason: s.reason,
      }));
      const pendingSandboxXp = applySandboxXpAwards(
        liveCurrent,
        {
          playerAction: sanitizedInput,
          locationName: liveCurrent.currentLocation,
          previousLocationName: stateAtTurnStart.currentLocation,
          questsBefore: stateAtTurnStart.quests ?? [],
          questsAfter: liveCurrent.quests ?? [],
          events: [],
          encounterCleared: !!(stateAtTurnStart.activeEncounter && !liveCurrent.activeEncounter),
          enemyKilled: false,
          endedEncounter: stateAtTurnStart.activeEncounter ?? null,
          turn: (liveCurrent.turn ?? 0) + 1,
          checkSucceeded: check.isSuccess,
          socialCheckSucceeded: check.isSuccess && !check.skippedRoll && check.attr === 'CHA',
          discoveryCheckSucceeded:
            check.isSuccess && !check.skippedRoll && (check.attr === 'INT' || check.attr === 'WIS'),
        },
      ).xp;
      const pendingXp = arcXp + pendingSandboxXp;
      let progressionNotes: string[] = [];
      if (pendingXp > 0 && liveCurrent.character) {
        const levelBefore = liveCurrent.character.level ?? 1;
        const leveled = applyCharacterXpGain(liveCurrent.character, pendingXp, liveCurrent.engineMode, liveCurrent.systemHousing);
        liveCurrent = { ...liveCurrent, character: leveled.character };
        const granted = grantLevelSkills(liveCurrent, levelBefore);
        liveCurrent = granted.state;
        progressionNotes = [...leveled.notes, ...granted.receipts];
        pendingArcStatusReceipts = [...pendingArcStatusReceipts, ...progressionNotes];
      }
      const preparedEvent = prepareWriterInputWithTownsfolk(liveCurrent, sanitizedInput, {
        xp: pendingXp,
        progressionNotes,
        xpGained: pendingXp,
        engineResult: engineFact,
        readerStepResults: readerStepResults.length ? readerStepResults : undefined,
        questCues: questOfferTurn?.cues,
        questSteps: questCues,
        travel: travelOutcome(travelCommit, hereBeforeMove, liveCurrent),
        reader: readerFlags(settingsRef.current),
        priorState: priorStateForGear,
        typed,
      });
      liveCurrent = preparedEvent.state;
      if (!freeOpeningTurn && liveCurrent.openingEstablishment?.complete) {
        const manifest = buildSealedManifest(liveCurrent, sanitizedInput, systemsArc);
        liveCurrent = attachSealedManifest(liveCurrent, manifest);
        sealedManifestBlock = formatSealedManifestBlock(manifest);
      }
      stateRef.current = liveCurrent;
      const frozenEngineFacts = captureTurnEngineFacts(liveCurrent);
      const useMud = shouldUseSilentMudTurn({
        subscriptionTier: settingsRef.current.subscriptionTier,
        openingComplete: liveCurrent.openingEstablishment?.complete === true,
        freeOpeningTurn,
        playerInput: sanitizedInput,
      });
      let mudTurnLive: FreeMudTurn | null = null;
      const leaveOrTravelPad =
        /\b(leave(?:\s+through)?|travel|walk away|go another direction|head (?:to|toward)|exit|return to)\b/i.test(
          sanitizedInput
        );
      const unsupportedItems = leaveOrTravelPad
        ? []
        : findUnsupportedItemClaims(sanitizedInput, liveCurrent);
      const inventoryGate = unsupportedItems.length
        ? `\n[INVENTORY GATE — MANDATORY]: Player attempted to use item(s) NOT in inventory: ${unsupportedItems.join(', ')}. REJECT the use. Do not invent the item. Narrate the failed attempt, emit <system>Action failed: item not in inventory.</system>, and offer alternatives based on Equipped Gear / Inventory only.`
        : '';
      const groundingGate = grounded.notes.length
        ? `\n[SCENE GROUNDING GATE]: Player input was soft-corrected for: ${grounded.notes.join('; ')}. Stay inside Situation Packet + Inventory + Timeline. Do not invent the rejected premise.`
        : '';
      // Batch Z Milestone 2 — Z-2: Add ledger-first combat outcome to action gates
      const combatOutcomeGate = ledgerCombatPrompt 
        ? `\n${ledgerCombatPrompt}`
        : '';
      const actionGates = `${inventoryGate}${groundingGate}${refuseGate}${arcMandateBlock}${sealedManifestBlock}${arcReceiptLine}${combatOutcomeGate}`;
      const outcomeBlock = formatOutcomeTokenForPrompt(outcomeToken, !isDndEngine);
      // LitRPG/RPG: keep dice math out of the model-facing story cue so it is less likely to echo into prose.
      const outcomeCue = check.skippedRoll
        ? `DIALOGUE TURN (no contested check): Answer the player's spoken line / question directly. Do not invent a Social failure, soft-reset the ask, stall with "awaits your response", or paste a prior paragraph.`
        : `OUTCOME FOR THIS ACTION: ${isDndEngine ? codeResolutionText : narrativeOutcomeLabel}`;
      const deterministicStateBlock = isDndEngine
        ? `
--- DETERMINISTIC GAME ENGINE STATE (MANDATORY) ---
Character: ${liveCurrent.character.name} (Lvl ${liveCurrent.character.level})
HP: ${liveCurrent.character.hp}/${liveCurrent.character.maxHp}
Gold: ${liveCurrent.gold ?? 0}
${outcomeCue}
${outcomeBlock}${hiddenSimUpdate}${actionGates}
-------------------------------------------------
`
        : `
--- DETERMINISTIC GAME ENGINE STATE (MANDATORY) ---
Character: ${liveCurrent.character.name} (Lvl ${liveCurrent.character.level})
HP: ${liveCurrent.character.hp}/${liveCurrent.character.maxHp}
Gold: ${liveCurrent.gold ?? 0}
${outcomeCue}
${outcomeBlock}
${check.skippedRoll ? '' : `HIDDEN LEDGER OUTCOME: ${narrativeOutcomeLabel}. Narrate story consequences only.`}
Do NOT print dice notation, d20 lines, modifiers, DCs, "Strength Check:", "Action Check", "Action Resolved", or "CODE ENFORCED" anywhere — not in narrative, not in <narrative> panels, and not in <system-log>.
In <system-log>, only emit LitRPG/RPG progression lines when something actually changed (XP gain, loot, HP change). Never emit XP Gained: 0 or bare XP:0/300 / HP dumps. Story beat first, then System chrome — never System-only.${hiddenSimUpdate}${actionGates}
-------------------------------------------------
`;
      const recentNarrative = liveCurrent.log.slice(-4).map((e) => e.content).join(' ');
      const activeLoreCards = matchLoreCards(input, recentNarrative, liveCurrent.lorebook ?? []);
      // Cross-mode scene focus: reveal quests only when asked; bind the turn to the player's action.
      const revealedQuests = maybeRevealQuestsFromPlayerAction(liveCurrent, sanitizedInput);
      if (revealedQuests !== liveCurrent.quests) {
        liveCurrent.quests = revealedQuests;
        stateRef.current = { ...liveCurrent };
      }
      const turnMandate = buildTurnMandate(sanitizedInput, intentForMandate, liveCurrent, typedAction);
      const gmPlayerPayload = useMud
        ? (shouldSkipMicroFlavor() ? '' : formatMicroFlavorPrompt(preparedEvent.packet))
        : formatTalkWriterFacing(preparedEvent.packet, liveCurrent, { perspective: settingsRef.current.perspective });
      debugLogger.record('API_REQUEST', 'Calling callGm for narrative generation', {
        turn: liveCurrent.turn,
        inputLength: sanitizedInput.length,
        mudPresentation: useMud,
        silentEngine: useMud && shouldSkipMicroFlavor(),
        aiProvider: settingsRef.current.aiProvider,
        hasApiKey: !!(settingsRef.current.geminiApiKey || settingsRef.current.openrouterApiKey)
      });
      const gmStartTime = performance.now();
      const turnRequestId = crypto.randomUUID();
      beginGmCaptureTurn({ rootTurnId: turnRequestId, turnNo: liveCurrent.turn, input: captureInputAtSend, resolvedAction: sanitizedInput });
      const writerTierForBudget = resolveWriterTierForTurn(settingsRef.current.subscriptionTier ?? 'free');
      const gmTimeoutMs = gmProxyTimeoutMsForState(liveCurrent, { writerTier: writerTierForBudget });
      debugLogger.record('INFO', 'GM proxy budget', {
        turn: liveCurrent.turn,
        timeoutMs: gmTimeoutMs,
        writerTier: writerTierForBudget,
        honeymoon: liveCurrent.storyStartTextTurnsRemaining ?? 0,
        openingComplete: liveCurrent.openingEstablishment?.complete === true,
      });
      const rateLimitStatus = (attempt: number, delayMs: number) => {
        debugLogger.record('WARN', `Rate limited — retry ${attempt}/4`, { delayMs });
        setRetryStatus(`Rate limited — retry ${attempt}/4 in ${Math.round(delayMs / 1000)}s…`);
      };
      const callGmDurable = async (payload: string, rewriteRequest?: string): Promise<GmResult> => {
        const gmCall = callGmOverride ?? callGm;
        // The writer reads the packet, not `payload`, so what a rewrite must fix travels on the packet.
        const writerState = rewriteRequest
          ? { ...liveCurrent, completedEvent: { ...(liveCurrent.completedEvent ?? preparedEvent.packet), rewriteRequest } }
          : liveCurrent;
        // Brief 17 — writerRequest stage: build the typed request once; never send the full save.
        const openingPage = isUnwrittenLiveOpening(liveCurrent);
        const tokenSchema = openingPage ? OPENING_PAGE_JSON_SCHEMA : tokenBeatSchemaFor(liveCurrent);
        const writerRequest = buildWriterRequest(
          writerState,
          payload,
          settingsRef.current,
          activeLoreCards,
          tokenSchema,
        );
        let lastErr: unknown;
        for (let attempt = 0; attempt <= TURN_TRANSPORT_MAX_AUTO_RETRIES; attempt++) {
          if (turnAbort.signal.aborted) {
            throw lastErr instanceof Error ? lastErr : new Error('aborted');
          }
          try {
            return await gmCall(
              writerState,
              payload,
              settingsRef.current,
              activeLoreCards,
              rateLimitStatus,
              turnAbort.signal,
              gmTimeoutMs,
              writerRequest,
            );
          } catch (err) {
            lastErr = err;
            if (turnAbort.signal.aborted) throw err;
            const kind = classifyTurnFailure(err);
            if (!shouldAutoRetryTurn(kind) || attempt >= TURN_TRANSPORT_MAX_AUTO_RETRIES) {
              // Fate returns empty here; live paints honest Try again when the book body stays empty.
              if (shouldAutoRetryTurn(kind)) {
                debugLogger.record('WARN', 'GM transport exhausted — book body may miss', {
                  kind,
                  attempt: attempt + 1,
                  timeoutMs: gmTimeoutMs,
                  writerTier: writerTierForBudget,
                  turn: liveCurrent.turn,
                  host: gmProxyHost(),
                });
                return { text: '', imagePrompt: null, rolls: [], systemLog: [] };
              }
              throw err;
            }
            transportRetriesUsed = attempt + 1;
            const retryMsg = turnTransportRetryMessage(attempt + 1, kind);
            debugLogger.record('WARN', 'GM transport auto-retry', {
              attempt: attempt + 1,
              kind,
              timeoutMs: gmTimeoutMs,
              writerTier: writerTierForBudget,
              turn: liveCurrent.turn,
              host: gmProxyHost(),
              errMsg: err instanceof Error ? err.message : String(err ?? ''),
            });
            setRetryStatus(retryMsg);
            addToast(retryMsg, 'info');
            await new Promise((r) => setTimeout(r, transportRetryBackoffMs(attempt, kind)));
          }
        }
        if (lastErr && shouldAutoRetryTurn(classifyTurnFailure(lastErr))) {
                debugLogger.record('WARN', 'GM transport exhausted — book body may miss', {
            kind: classifyTurnFailure(lastErr),
            turn: liveCurrent.turn,
            host: gmProxyHost(),
          });
          return { text: '', imagePrompt: null, rolls: [], systemLog: [] };
        }
        throw lastErr instanceof Error ? lastErr : new Error('GM transport retries exhausted');
      };
      // 08d Silent Engine — receipt only; skip DeepSeek micro-flavor entirely.
      const authoredBook = isAuthoredPyoaBook(liveCurrent.campaignBibleId);
      const authoredBeatRaw = authoredBook
        ? (authoredPyoaPageText(liveCurrent) || authoredPageText(liveCurrent) || authoredStartPage()).trim()
        : '';
      const authoredDice = authoredBook ? authoredPyoaDiceLine(liveCurrent) : undefined;
      const authoredBeat = authoredDice
        ? `${authoredBeatRaw}\n\n${authoredDice}`.trim()
        : authoredBeatRaw;
      let writerRemaining: string[] = [];
      let writerProse: string | null = null;
      let writerProposals: import('./writerContract').WriterQuestProposal[] = [];
      let writerSpeech: SpokenLine[] | undefined;
      let engineSaid: { speaker: string; line: string } | undefined;
      let writerBound: { refs?: TokenUseRef[]; refEnum?: LedgerRef[] } | undefined;
      let harvestedPeople: string[] = [];
      drainWriterRawIssues();
      drainWriterUsage();
      // Brief 55 — before writerRequest / callGm (and before Silent skip): broken packets fail loudly.
      // Same check in runner / dev / production — no environment switch, no silent fallback.
      if (!authoredBook) {
        const invariant = checkPacketInvariants(liveCurrent, preparedEvent.packet);
        if (invariant) {
          noteWriterRawIssue('packet-invariant');
          debugLogger.record('WARN', 'packet-invariant', {
            check: invariant.check,
            actionId: invariant.actionId ?? null,
            turn: invariant.turn,
            detail: invariant.detail ?? null,
          });
          refundSpentTextTurn();
          const page = keepTypedSource(buildFailedStorytellerPage(stateAtTurnStart, {
            pendingAct: sanitizedInput,
            message: PACKET_INVARIANT_RETRY_MESSAGE,
          }), typed);
          stateRef.current = page.state;
          setState(page.state);
          void persist(page.state);
          setRestoreDraft(null);
          return;
        }
      }
      try {
        result =
          authoredBook
            ? { text: authoredBeat, imagePrompt: null, rolls: [], systemLog: [] }
            : useMud && shouldSkipMicroFlavor()
              ? { text: '', imagePrompt: null, rolls: [], systemLog: [] }
              : await callGmDurable(gmPlayerPayload);
        if (result.text?.trim()) heldGmText = result.text;
      } catch (err) {
        const kind = classifyTurnFailure(err);
        if (shouldAutoRetryTurn(kind) || kind === 'timeout' || kind === 'empty' || kind === 'network') {
          debugLogger.record('WARN', 'GM transport threw — book body may miss', {
            kind,
            timeoutMs: gmTimeoutMs,
            writerTier: writerTierForBudget,
            turn: liveCurrent.turn,
            host: gmProxyHost(),
          });
          result = { text: '', imagePrompt: null, rolls: [], systemLog: [] };
        } else {
          throw err;
        }
      }
      if (!result) result = { text: '', imagePrompt: null, rolls: [], systemLog: [] };
      if (useMud && !authoredBook) {
        mudTurnLive = composeFreeMudTurn(preparedEvent.packet, {
          arcReceipts: pendingArcStatusReceipts,
          flavorRaw: shouldSkipMicroFlavor() ? '' : result.text,
          gold: liveCurrent.gold,
          silent: shouldSkipMicroFlavor(),
        });
        liveCurrent = applyCombatClearTag(liveCurrent, preparedEvent.packet);
        stateRef.current = liveCurrent;
        result = {
          ...result,
          text: mudTurnLive.content.trim() || mudDisplayBody(mudTurnLive),
          systemLog: [...mudTurnLive.receiptLines, ...(result.systemLog ?? [])],
        };
      }
      // q50-MAP2 — structured newPlaces only (never prose). Validate + register before accept.
      liveCurrent = applyWriterNewPlaces(liveCurrent, newPlacesFromWriterPayload(result.text));
      stateRef.current = liveCurrent;
      // 29z8 — one writer pass: the first draft is the beat; code checks are logged, never re-asked.
      // Never swap a real GM beat for a stitched / canned line.
      // 08c Free MUD: receipt is enough — no writer turn.
      if (!useMud && !authoredBook) {
        const writerPacket = liveCurrent.completedEvent ?? preparedEvent.packet;
        const previousGm =
          [...liveCurrent.log].reverse().find((e) => e.role === 'gm')?.content ?? '';
        const writerTurn = await runWriterTurnWithFightRetry({
          firstRaw: result.text,
          packet: writerPacket,
          check: {
            state: liveCurrent,
            playerInput: sanitizedInput,
            intent: intentForMandate,
            engineFact,
            previousGm,
            priorState: priorStateForGear,
          },
          rewrite: async (problem) =>
            withTrainLogJob(
              'rewrite',
              async () => (await callGmDurable(`${gmPlayerPayload}\n\n${problem}`, problem)).text,
              { engine_facts: frozenEngineFacts, engine_facts_provenance: 'packet' }
            ),
          repair: (request) =>
            withTrainLogJob(
              'repair',
              () => callGmRepair(liveCurrent, request, settingsRef.current, turnAbort.signal, gmTimeoutMs),
              repairParentExtra({ engine_facts: frozenEngineFacts, engine_facts_provenance: 'packet', repair_pass: 1 })
            ),
        });
        for (const r of [...(writerTurn.repairs ?? []), ...(writerTurn.answerRepair ? [writerTurn.answerRepair] : [])]) {
          debugLogger.record(r.bug ? 'ERROR' : 'INFO', r.bug ? 'Sentence repair failed' : 'Sentence repaired', {
            turn: liveCurrent.turn,
            ...r,
          });
        }
        if (writerTurn.fightRetry) {
          debugLogger.record('WARN', 'Writer left the settled fight out', {
            turn: liveCurrent.turn,
            fightRetry: writerTurn.fightRetry,
          });
        }
        if (writerTurn.draftRetry) {
          debugLogger.record('WARN', 'Writer blocking draft', {
            turn: liveCurrent.turn,
            draftRetry: writerTurn.draftRetry,
            problems: writerTurn.problems,
          });
        }
        writerRemaining = writerTurn.remaining;
        if (writerTurn.proposals?.length) writerProposals = writerTurn.proposals;
        if (writerTurn.problems.length) {
          debugLogger.record('WARN', 'Writer draft problems', {
            turn: liveCurrent.turn,
            problems: writerTurn.problems,
            outcome: writerTurn.outcome,
            remaining: writerTurn.remaining,
          });
        }
        if (writerTurn.spoken?.status === 'added' || writerTurn.spoken?.status === 'no-line') {
          debugLogger.record(writerTurn.spoken.status === 'added' ? 'INFO' : 'WARN', 'Spoken answer', {
            turn: liveCurrent.turn,
            ...writerTurn.spoken,
          });
        }
        // q72: hold engine spokenAnswer for the timeline tag phase (not prose quotes).
        if (writerTurn.spoken?.status === 'added' && writerTurn.spoken.line && writerTurn.spoken.speaker) {
          engineSaid = { speaker: writerTurn.spoken.speaker, line: writerTurn.spoken.line };
        }
        result = {
          ...result,
          text: writerTurn.prose,
          systemLog: [
            ...(result.systemLog ?? []),
            ...(writerTurn.combatLog ? [writerTurn.combatLog] : []),
          ],
        };
        acceptedWriterPage = (writerTurn.prose ?? '').trim();
        // Accepted prose is immutable. The fact gate may log, but it does not rewrite a published page.
        if (!acceptedWriterPage) {
        // Code verdicts decide every span. A model runs only for UNSURE, and only when SGM_UNSURE_FACT_CHECK=on.
        {
          const sheet = writerPacket?.factSheet ?? liveCurrent.completedEvent?.factSheet;
          const draft = result.text ?? '';
          if (sheet && draft.trim()) {
            const unsureOn = isUnsureFactCheckEnabled();
            const engineFact = writerPacket?.engineResult ?? liveCurrent.completedEvent?.engineResult ?? '';
            const gate = await applyFactGate({
              prose: draft,
              sheet,
              refs: writerTurn.refs,
              refEnum: writerPacket?.refEnum ?? liveCurrent.completedEvent?.refEnum,
              pcName: liveCurrent.character?.name,
              allowNames: writerPacket?.allowlist,
              recentProse: recentGmBeatTexts(liveCurrent),
              factCheckEnabled: false,
              unsureCheckEnabled: unsureOn,
              unsureCheck: unsureOn
                ? makeUnsureFactChecker(sheet, (payload) => callGmCheck(liveCurrent, payload, settingsRef.current))
                : undefined,
              repair: (spans) =>
                withTrainLogJob(
                  'repair',
                  () =>
                    callGmRepair(
                      liveCurrent,
                      factGateIdRepairPayload(
                        spans.map((s) => ({ text: s.text, reason: s.reason })),
                        engineFactWithSearchFound(sheet.searchFound, engineFact)
                      ),
                      settingsRef.current,
                      turnAbort.signal,
                      gmTimeoutMs
                    ),
                  repairParentExtra({ engine_facts: frozenEngineFacts, engine_facts_provenance: 'packet', repair_pass: 1 })
                ),
            });
            for (const r of factGateIdRejectionRepairs(
              gate.spans.filter((s) => s.verdict === 'new/wrong').map((s) => ({ text: s.text, reason: s.reason })),
              engineFact
            )) {
              debugLogger.record('ERROR', 'Fact gate rejected by id', {
                turn: liveCurrent.turn,
                ...r,
              });
            }
            if (gate.objectNotes.length) {
              liveCurrent = fileKeptRoomProps(liveCurrent, gate.objectNotes);
              stateRef.current = liveCurrent;
            }
            if (gate.withheld) {
              const kept = (draft ?? '').replace(/\s+/g, ' ').trim();
              const sealedKept = kept.length >= 24 ? finalizeWriterPage(liveCurrent, kept, sanitizedInput) : '';
              // A usable HTTP 200 draft stays the page when seal or the withheld-clause path would empty it.
              const page = sealedKept
                || pageWhenClauseWithheld(liveCurrent, writerPacket, sanitizedInput);
              result = { ...result, text: page };
              debugLogger.record('WARN', 'Fact gate left no prose', { turn: liveCurrent.turn });
            } else {
              const sealed = finalizeWriterPage(liveCurrent, gate.prose, sanitizedInput);
              result = {
                ...result,
                text: sealed,
              };
            }
          }
        }
        }
        if (result.text?.trim()) heldGmText = result.text;
        writerProse = result.text;
        writerSpeech = writerTurn.speech;
        writerBound = {
          refs: writerTurn.path === 'json' || writerTurn.path === 'json-partial' ? writerTurn.refs : undefined,
          refEnum: writerPacket?.refEnum,
        };
        if (
          (writerTurn.path === 'json' || writerTurn.path === 'json-partial')
          && writerTurn.refs?.length
          && liveCurrent.completedEvent
        ) {
          liveCurrent = {
            ...liveCurrent,
            completedEvent: { ...liveCurrent.completedEvent, tokenRefs: writerTurn.refs },
          };
          stateRef.current = liveCurrent;
        }
        // q57-AIPSRV — one writer_turn ai_traffic row (fire-and-forget; Free MUD / authored book skip this block).
        logWriterTurn({
          saveId: liveCurrent.saveId,
          turnRequestId,
          turn: liveCurrent.turn,
          playerInput: sanitizedInput,
          finalText: result.text,
          firstDraft: writerTurn.firstDraft,
          writerPacket: gmPlayerPayload,
          bibleId: liveCurrent.campaignBibleId,
          engineMode: liveCurrent.engineMode,
          buildStamp: liveCurrent.runManifest?.buildStamp ?? null,
          gate: {
            outcome: writerTurn.outcome,
            problems: writerTurn.problems,
            remaining: writerTurn.remaining,
            repairs: (writerTurn.repairs?.length ?? 0) + (writerTurn.answerRepair ? 1 : 0),
            draftRetry: Boolean(writerTurn.draftRetry),
            fightRetry: Boolean(writerTurn.fightRetry),
          },
          state: liveCurrent,
        });
      }
      const gmLatency = Math.round(performance.now() - gmStartTime);
      setRetryStatus(null);
      debugLogger.record('API_RESPONSE', `callGm succeeded in ${gmLatency}ms`, {
        latency: gmLatency,
        responseLength: result.text?.length ?? 0,
        imagePrompt: result.imagePrompt?.slice(0, 100) ?? '',
        rollsCount: result.rolls?.length ?? 0
      });
      logApiLatency({
        label: 'callGm',
        latencyMs: gmLatency,
        provider: settingsRef.current.aiProvider,
        engineMode: liveCurrent.engineMode,
        playerInput: sanitizedInput,
        aiResponse: result.text,
        extra: { snapshotGist: compactTrafficGist(liveCurrent), turnRequestId },
      });
      if (result.rolls?.length) {
        logRollResults(
          result.rolls.map((raw) => ({ label: 'gm_roll', detail: raw })),
          gmLatency
        );
      }
      // VR1-a tabletop: pre-roll + result from the record. LitRPG/RPG keep 28c displayLine.
      const preSpec: CheckSpec | null = actionCheckSpec ?? (check.record?.spec as CheckSpec | undefined) ?? null;
      const vr1RollLines = isDndEngine && !check.skippedRoll && check.record
        ? [...(preSpec ? [formatPreRollLine(preSpec)] : []), formatResultLine(check.record)]
        : [];
      // VR1-c: beginner hint per CheckKind (first 3 auto; then "?" only). Setting off → no hint.
      const hintKind = (preSpec?.kind ?? check.record?.spec?.kind) as CheckSpec['kind'] | undefined;
      const hintPlan =
        isDndEngine && !check.skippedRoll && check.record && hintKind
          ? planBeginnerRollHint(hintKind, settingsRef.current.showRollHints, liveCurrent.rollHintSeenByKind)
          : null;
      if (hintPlan) liveCurrent = { ...liveCurrent, rollHintSeenByKind: hintPlan.nextSeen };
      const codeSystemLogLine =
        vr1RollLines.length === 0 && !check.skippedRoll && check.displayLine && (isDndEngine || check.record?.cue)
          ? check.displayLine
          : null;
      const rawSystemLog = [
        ...(mudTurnLive ? mudTurnLive.receiptLines : []),
        ...(result.systemLog ?? []),
        ...vr1RollLines,
        ...(codeSystemLogLine ? [codeSystemLogLine] : []),
        ...pendingArcStatusReceipts,
      ];
      const filteredSystemLog = filterSystemLogForEngine(rawSystemLog, liveCurrent.engineMode);
      const gmEntry: LogEntry = {
        id: uid(),
        turn: liveCurrent.turn + 1,
        role: 'gm',
        content: mudTurnLive
          ? mudTurnLive.content.trim() || mudDisplayBody(mudTurnLive)
          : result.text,
        timestamp: Date.now(),
        systemLog: Array.from(new Set(filteredSystemLog)),
        snapshotGist: compactTrafficGist(liveCurrent),
        ...(hintPlan && hintKind
          ? { rollHint: { kind: hintKind, text: hintPlan.text, autoShown: hintPlan.autoShow } }
          : {}),
        ...(mudTurnLive
          ? {
              presentation: 'mud-receipt' as const,
              flavorQuote: mudTurnLive.flavorQuote || undefined,
            }
          : {}),
      };
      // `events`/derived requests must be parsed BEFORE anything below references them
      // (e.g. `lootVideoEntry`) — declaring them later caused a
      // "Cannot access before initialization" crash in the job runner.
      const rawEvents = parseActionTags(result.text);
      const intent = intentForMandate;
      const establishedProseForScrub =
        [...liveCurrent.log].reverse().find((e) => e.role === 'gm')?.content ?? '';
      const warden = await runWarden(
        liveCurrent,
        rawEvents,
        result.text,
        sanitizedInput,
        intent,
        establishedProseForScrub,
        engineFact
      );
      // OPT-2 — writer quest-add is a proposal: bind to a generated quest or drop (`unbound quest`).
      const questAddGate = applyQuestAddProposals(warden.events, liveCurrent, writerProposals);
      liveCurrent = questAddGate.state;
      if (questAddGate.notes.length) {
        pendingArcStatusReceipts = [...pendingArcStatusReceipts, ...playerFacingQuestNotes(questAddGate.notes)];
      }
      const events = questAddGate.events;
      const words = writerWordsGuard(
        !!writerProse?.trim() && result.text === writerProse,
        (s, draft) => sentenceRejectedInDraft(liveCurrent, s, draft, sanitizedInput)
      );
      // Prefer claim-ground scrubbed prose for player-facing story (tags still from raw).
      // T10AK — engine seal outside writerWordsGuard after warden can drop dest / spoken reply.
      const afterWarden = words.step('runWarden', result.text, warden.scrubbedNarrative ?? result.text);
      const sealedAlready = (result.text ?? '').replace(/\s+/g, ' ').trim();
      const narrativeSource = afterWarden.replace(/\s+/g, ' ').trim() === sealedAlready
        ? result.text
        : finalizeWriterPage(liveCurrent, afterWarden, sanitizedInput);
      const appliedWorld = applyWorldEvents(worldLedger, events, worldLedger.clock.week);
      worldLedger = appliedWorld.ledger;
      worldNotes.push(...appliedWorld.notes);
      if (appliedWorld.extraDays > 0) {
        const postTick = tickWorld(
          worldLedger,
          appliedWorld.extraDays,
          liveCurrent.seed,
          liveCurrent.character.level,
        );
        worldLedger = postTick.ledger;
        extraWeekGold += postTick.goldPaid;
        if (postTick.goldPaid > 0) {
          worldNotes.push(`Time-pass cut: +${postTick.goldPaid}g`);
        }
        worldNotes.push(...postTick.weekSummaries.slice(0, 6));
      }
      const writerMilestone = eventsToMilestone(events);
      const lootVideoReq = eventsToLootVideo(events);
      const visualUpdate = eventsToVisualUpdate(events);
      // Legendary Loot Video gets its own dedicated log entry (separate media pipeline/queue
      // from images) so it renders as a distinct cinematic callout regardless of visual mode.
      const lootVideoEntry: LogEntry | null = lootVideoReq
        ? {
            id: uid(),
            turn: liveCurrent.turn + 1,
            role: 'system',
            content: `🎬 Legendary Drop: ${lootVideoReq.itemName}`,
            timestamp: Date.now(),
            entryKind: 'loot-video',
            mediaKind: 'video',
            videoUrl: null,
            imageStatus: 'pending',
            lootItemName: lootVideoReq.itemName,
            lootItemRarity: (lootVideoReq.itemRarity as Item['rarity']) ?? 'Legendary',
          }
        : null;
      const newRolls: RollRecord[] = [
        { id: uid(), turn: liveCurrent.turn + 1, raw: `[Code RNG] ${codeResolutionText}` },
        ...result.rolls.map((r) => ({ id: uid(), turn: liveCurrent.turn + 1, raw: r }))
      ];
      gmEntry.systemLog = filterSystemLogForEngine(gmEntry.systemLog ?? [], liveCurrent.engineMode);
      const updates = extractUpdates(liveCurrent, result.text);
      if (updates.character) {
        updates.character = {
          ...liveCurrent.character,
          ...sanitizeExtractedCharacterUpdates(updates.character, intent),
        };
        // If sanitize stripped everything meaningful beyond identity fields already on character,
        // keep XP progression lines only when present in the sanitized partial.
      }
      const regexLoot = extractNewItems(result.text);
      let cleanText = words.step(
        'stripTags+choiceList',
        narrativeSource,
        stripResidualMechanicTags(stripChoiceList(stripActionTags(narrativeSource)))
      );
      cleanText = postFilterGmOutput(cleanText, settingsRef.current, {
        nsfw: isNsfwCampaign(getCampaignBibleById(stateRef.current?.campaignBibleId ?? '')),
      });
      cleanText = words.step('ensureTurnProse', cleanText, ensureTurnProse(cleanText, sanitizedInput));
      if (cleanText.trim()) heldGmText = cleanText;
      {
        let govProse: ReturnType<typeof applyGovernanceToProse>;
        try {
          govProse = applyGovernanceToProse(liveCurrent, cleanText, sanitizedInput);
        } catch (govErr) {
          // q63 — governance runs after a 200 reply. Log a client error and keep that reply.
          govProse = { prose: cleanText, notes: [] };
          const message = govErr instanceof Error ? govErr.message : String(govErr ?? '');
          const stack = govErr instanceof Error ? govErr.stack : undefined;
          debugLogger.record('ERROR', 'post-reply client error — GM reply kept', {
            error: message,
            stack,
            turn: liveCurrent.turn,
          });
          logErrorStack(`post-reply client error: ${message}`, stack, { turn: liveCurrent.turn });
        }
        cleanText = words.step('applyGovernanceToProse', cleanText, govProse.prose);
        if (govProse.notes.length) warden.notes.push(...notesForCommittedBody(govProse.notes, cleanText === govProse.prose));
      }
      // 28l — a flagged beat stays the writer's prose (the one revision already ran); the flag only withholds XP.
      const blockedPaint = isBlockedPaint(warden.notes, liveCurrent, cleanText);
      if (blockedPaint && !storyHasBody(cleanText)) {
        cleanText = ledgerActionStitch(liveCurrent, sanitizedInput);
        warden.notes.push('Paint blocked: ledger stitch (empty beat)');
      }
      if (!useMud && !authoredBook) {
        const writerIssues = writerTurnIssues(drainWriterRawIssues(), [...warden.notes, ...writerRemaining]);
        if (writerIssues.length) gmEntry.writerIssues = writerIssues;
      }
      const writerUsage = drainWriterUsage();
      if (writerUsage) gmEntry.writerUsage = writerUsage;
      const storyBeforeCuts = cleanText;
      // Apply previously-unwired structural tags (items, dungeon, hex) after Warden filter.
      const structural = applyStructuralEvents(liveCurrent, events, {
        strictEncumbrance: carryLimitOn(liveCurrent, settingsRef.current),
        playerInput: sanitizedInput,
      });
      let workingState = structural.state;
      /** XP-D1 OPEN3 — Check System feed (includes XP even when housing hides STATUS XP). */
      let systemNoticeFeed: string[] = [];
      const parsedPanels = parsePanels(result.text);
      const newLoreCards = eventsToLoreCards(events, liveCurrent.turn + 1);
      const turnFrame = parseTurnFrame(result.text);
      const suggestionState: GameState = {
        ...workingState,
        lorebook:
          newLoreCards.length > 0
            ? [...(workingState.lorebook ?? []), ...newLoreCards]
            : workingState.lorebook,
      };
      // Choice tier (4-tier pipeline): ground options in this turn's story prose + active info cards.
      // Rejects unprompted environmental events / plot jumps and regenerates when needed.
      const pipelineChoices = authoredBook
        ? {
            choices: spineChoiceLabels(ensurePyoaSpine(suggestionState)),
            regenerated: false,
            rejectedCount: 0,
          }
        : await resolvePipelineChoices({
            gmText: narrativeSource,
            state: suggestionState,
            loreCards: activeLoreCards,
            settings: settingsRef.current,
            lastPlayerAction: sanitizedInput,
          });
      const habitAugmented = extractChoicesFromText(
        pipelineChoices.choices.map((c, i) => `${i + 1}. ${c}`).join('\n'),
        suggestionState,
        normalizeStoryCorpus(narrativeSource)
      );
      const storyProseForChoices = normalizeStoryCorpus(narrativeSource);
      const inventedEntityNames = warden.notes
        .map((n) => n.match(/(?:unestablished entity|Claim-ground scrub):\s*(.+)$/i)?.[1]?.trim().toLowerCase())
        .filter((n): n is string => !!n);
      const hijack = detectSceneHijack(sanitizedInput, narrativeSource, suggestionState);
      if (hijack.hijacked) {
        warden.notes.push(...hijack.notes);
        cleanText = words.step(
          'stripHijackSentences',
          cleanText,
          ensureTurnProse(stripHijackSentences(cleanText, hijack.keywordsHit), sanitizedInput)
        );
      }
      const parsedChoices = (habitAugmented.length > 0 ? habitAugmented : pipelineChoices.choices)
        .filter((choice) => isChoiceGroundedInTurn(choice, storyProseForChoices, suggestionState, activeLoreCards))
        .filter((choice) => {
          const lower = choice.toLowerCase();
          return !inventedEntityNames.some((name) => name.length >= 3 && lower.includes(name));
        });
      const focusFiltered = hijack.hijacked || !turnMandate.playerEngagedQuestFocus
        ? filterHijackChoices(parsedChoices, turnMandate.focusKeywords)
        : parsedChoices;
      // Keep the GM's story. Do not replace it with a local template.
      cleanText = words.step('applyFactLocks', cleanText, applyFactLocks(liveCurrent, cleanText, sanitizedInput));
      const groundedAfterResolve = focusFiltered.filter((choice) =>
        isChoiceGroundedInTurn(choice, normalizeStoryCorpus(cleanText), suggestionState, activeLoreCards)
      );
      const harvestedOffers = extractChoiceLines(narrativeSource).filter((c) => looksLikeChoiceOffer(c));
      const withInProseOffers = [...groundedAfterResolve];
      for (const offer of harvestedOffers) {
        if (!withInProseOffers.some((c) => c.toLowerCase() === offer.toLowerCase())) {
          withInProseOffers.unshift(offer);
        }
      }
      let finalChoices = assembleEnginePads(
        withInProseOffers.length > 0
          ? withInProseOffers
          : sceneSafeFallbacks(suggestionState, normalizeStoryCorpus(cleanText), sanitizedInput),
        suggestionState,
        normalizeStoryCorpus(cleanText),
                sanitizedInput
      );
      {
        const govChoices = filterGovernanceChoices(suggestionState, finalChoices, sanitizedInput);
        finalChoices = govChoices.choices;
        if (govChoices.notes.length) warden.notes.push(...govChoices.notes);
      }
      if (authoredBook) {
        const book = authoredPageText(suggestionState) || authoredBeat;
        if (book) cleanText = book;
        finalChoices = spineChoiceLabels(ensurePyoaSpine(suggestionState));
      } else {
        // Live turn pad only — origin / session-zero / opening pads are set elsewhere.
        finalChoices = shapeLiveTurnPad(suggestionState, finalChoices);
      }
      if (pipelineChoices.regenerated || pipelineChoices.rejectedCount > 0) {
        debugLogger.record('STATE_UPDATE', 'Choice pipeline enforced turn grounding', {
          regenerated: pipelineChoices.regenerated,
          rejectedCount: pipelineChoices.rejectedCount,
          finalCount: finalChoices.length,
        });
      }
      const isComicView = shouldUseComicGrid(
        settingsRef.current,
        comicModeRef.current,
        narrativeModeRef.current
      );
      // STRICT PANEL BUDGET: code-enforced ceiling, independent of whether the model honors
      // the prompt instruction. This is the actual cost-safety guarantee, not a request.
      const panelBudget = Math.min(
        resolvePanelBudget(settingsRef.current),
        resolveP0PanelCeiling(settingsRef.current)
      );
      const budgetedPanels = parsedPanels.slice(0, panelBudget);
      // Defensive: the GM sometimes runs the trailing choice list directly into the last
      // panel's <narrative> block instead of the top-level response text. Strip it there
      // too so numbered options never render as raw scene text inside a panel overlay.
      const sanitizedPanels = budgetedPanels.map((panel, idx) => {
        let narrative = panel.narrative;
        if (idx === budgetedPanels.length - 1) narrative = stripChoiceList(narrative);
        narrative = stripTurnCloser(narrative);
        narrative = sanitizeNarrativeMechanics(narrative, liveCurrent.engineMode).text;
        return { ...panel, narrative };
      });
      // P0 comic-lite: deterministic BeatSpec + source precedence (Director stays disabled).
      // Classic never reaches this branch (isComicView false → empty panels).
      const panelPlan = resolveComicPanelPlan({
        isComicView,
        gmPanels: sanitizedPanels,
        state: liveCurrent,
        storyText: cleanText,
        playerAction: sanitizedInput,
        settings: settingsRef.current,
        liveCeiling: panelBudget,
      });
      const eligibility = evaluateComicEligibility({
        settings: settingsRef.current,
        state: liveCurrent,
        storyText: cleanText,
        playerAction: sanitizedInput,
        lastComicBeatKey: lastComicBeatKeyRef.current,
        proposedArtPrompt: panelPlan.panels[0]?.imagePrompt,
      });
      let comicPanelsForLog =
        isComicView && eligibility.eligible && panelPlan.panels.length > 0
          ? panelPlan.panels.slice(0, panelBudget)
          : [];
      if (isComicView) {
        debugLogger.record('STATE_UPDATE', 'Comic-lite plan', {
          source: panelPlan.source,
          rejectReason: panelPlan.rejectReason ?? null,
          eligible: eligibility.eligible,
          skipReason: eligibility.skipReason,
          targetRate: eligibility.targetRate,
          panelCount: comicPanelsForLog.length,
        });
      }
      // Visual Consistency Manager: deterministic block built from canonical state
      // (character.appearance, equipped gear, active lore-card visual anchors), injected
      // into every image prompt in code — never left to the model to remember. Applying
      // `visualUpdate` here (BEFORE building this turn's image prompts, not after — state
      // won't actually commit the new appearance until the setState below) ensures a
      // same-turn transformation is reflected in that turn's own panels instead of lagging
      // one turn behind. When it's a radical form change, gear is also masked out so the
      // model doesn't keep drawing human clothes/weapons on a non-human body.
      const visualContext = buildVisualConsistencyBlock(liveCurrent, activeLoreCards, {
        appearanceOverride: visualUpdate?.description,
        formChange: visualUpdate?.formChange,
      });
      // Phase 2 — LLM Scripting Engine (Graphic Novel Director). In Comic Mode, ask a
      // dedicated Director pass to re-pace this turn's player action + deterministic math
      // outcome into a tighter, format-native panel script (explicit camera angles, and
      // caption/dialogue/sfx split into their own fields instead of inline tags). This is
      // strictly ADDITIVE on top of `callGm` above, never a replacement for it: `callGm`
      // remains the sole source of truth for every game-mechanics side effect (inventory,
      // quests, HP, encounters, choices, system-log) via `events`/`updates` computed from
      // `result.text` — the Director only ever replaces `comicPanelsForLog`, i.e. which panels
      // get rendered/imaged in `ComicGrid`. Text Mode and tabletop fantasy never reach this branch
      // (`isComicView` is false for both), so their pipelines are completely untouched. If the
      // Director call fails, times out, or returns something unusable, we silently keep the
      // GM's own `<panel>`-tag panels computed above — Comic Mode never blocks or breaks
      // waiting on this extra, optional pass. Skip it when the GM already wrote usable
      // panels — that extra call was holding the input box for up to 20s every turn.
      const gmPanelsUsable = sanitizedPanels.some((panel) => (panel.narrative ?? '').trim().length > 40);
      if (false && isComicView && panelBudget > 0 && !gmPanelsUsable) {
        try {
          const infoCards = [
            ...activeLoreCards.map((c) => `${c.name}: ${c.summary}`),
            visualContext,
          ].filter((s): s is string => !!s?.trim());
          const mathOutcome = {
            success: outcome.isSuccess,
            critical: outcome.isCriticalSuccess || outcome.isCriticalFailure,
            d20Roll,
            modifier: strMod,
            dc: difficultyClass,
            totalScore: outcome.totalScore,
            summary: codeResolutionText,
            systemLog: result?.systemLog ?? [],
          };
          const script = await generatePanelScript(sanitizedInput, mathOutcome, infoCards, mode, {
            apiKey: settingsRef.current.openrouterApiKey || settingsRef.current.geminiApiKey || undefined,
          });
          const scriptedPanels = script.panels.slice(0, panelBudget).map(comicPanelScriptToPanel);
          if (scriptedPanels.length > 0) {
            comicPanelsForLog = scriptedPanels;
            debugLogger.record('API_RESPONSE', 'LLM Director panel script applied', {
              panelCount: scriptedPanels.length,
            });
          }
        } catch (err) {
          debugLogger.record('WARN', 'LLM Director panel script failed — falling back to GM <panel> tags', {
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
      const tagGainedNames = new Set(
        structural.gainedItems.map((i) => i.name.toLowerCase())
      );
      // Regex [Rarity] Name loot is untrusted without structured tags or a search/combat pay-off.
      const allowRegexLoot =
        intent.kind === 'search' ||
        intent.kind === 'attack' ||
        events.some(
          (e) =>
            e.type === 'item-gain' ||
            e.type === 'loot-video' ||
            e.type === 'encounter-end'
        );
      const regexOnlyLoot = allowRegexLoot
        ? regexLoot.filter((ni) => !tagGainedNames.has(ni.name.toLowerCase()))
        : [];
      if (!allowRegexLoot && regexLoot.length > 0) {
        warden.notes.push(
          `Dropped untagged regex loot (${regexLoot.map((r) => r.name).join(', ')}) — require <item-gain>`
        );
      }
      const newInventoryItems: Item[] = regexOnlyLoot.map((ni) => ({
        id: uid(),
        name: ni.name,
        rarity: ni.rarity as Item['rarity'],
        quantity: 1,
        provenance: ni.provenance,
      }));
      let hpDelta = engineHpDelta;
      let playerDamageTaken = 0;
      if (ledgerRound) {
        playerDamageTaken = ledgerRound.received;
        hpDelta = 0;
        for (const e of events) {
          if (e.type === 'heal' && e.amount) hpDelta += e.amount;
        }
      } else if (ledgerFlee && !ledgerFlee.fled) {
        playerDamageTaken = ledgerFlee.received;
        hpDelta = 0;
        for (const e of events) {
          if (e.type === 'heal' && e.amount) hpDelta += e.amount;
        }
      } else {
        for (const e of events) {
          if (e.type === 'heal' && e.amount) hpDelta += e.amount;
          if (e.type === 'damage' && e.amount) {
            hpDelta -= e.amount;
            playerDamageTaken += e.amount;
          }
        }
      }
      if (playerDamageTaken > 0) {
        const appear = events.find((e) => e.type === 'enemy-appear');
        cleanText = ensureDamageNarration(
          cleanText,
          playerDamageTaken,
          appear?.enemyName ?? liveCurrent.activeEncounter?.name
        );
      }
      const appearEvent = events.find((e) => e.type === 'enemy-appear' && e.enemyName);
      if (appearEvent?.enemyName && !ledgerRound) {
        cleanText = ensureEncounterNarration(
          cleanText,
          appearEvent.enemyName,
          encounterOriginPlace(liveCurrent, `${cleanText}\n${lastGmText}`)
        );
      }
      let mergedSystemLog = filterSystemLogForEngine(
        Array.from(
          new Set([
            ...(gmEntry.systemLog ?? []),
            ...warden.systemLogExtra,
            ...structural.notes.filter((n) => /blocked|failed|full|Pity|Boss first|Run floor|Loot granted/i.test(n)),
            ...worldNotes,
            ...(ledgerRound
              ? [
                  formatCombatReceipt({ combat: ledgerRound }) ||
                    `Damage Dealt: ${ledgerRound.dealt} (${ledgerRound.enemyName} HP ${ledgerRound.enemyHpBefore} -> ${ledgerRound.enemyHpAfter})`,
                  ...(ledgerRound.received ? [`Damage Received: ${ledgerRound.received}`] : []),
                ]
              : []),
            ...(ledgerFlee ? [formatFleeReceipt({ flee: ledgerFlee })] : []),
            ...(ledgerTrap ? [formatTrapReceipt(ledgerTrap)] : []),
            ...lockReceipts,
            ...(isExplorableDungeon(liveCurrent.activeDungeon)
              && remainingDungeonMobs(liveCurrent).alive === 0
              && (ledgerRound?.enemyDead || ledgerFlee?.fled)
              ? [DUNGEON_NEUTRALIZED_MILESTONE]
              : []),
          ])
        ),
        liveCurrent.engineMode
      );
      {
        const knownLoc =
          liveCurrent.activeDungeon && isInteriorMap(liveCurrent.activeDungeon)
            ? liveCurrent.activeDungeon.nodes.find((n) => n.id === liveCurrent.activeDungeon!.currentNodeId)
                ?.name
            : liveCurrent.locationSheet?.name || liveCurrent.currentLocation;
        const knownQuest = (liveCurrent.quests ?? []).find(
          (q) => q.status === 'active' && q.revealed !== false
        )?.name;
        mergedSystemLog = suppressNoOpStatusEcho(mergedSystemLog, {
          location: knownLoc,
          questFocus: knownQuest,
        });
      }
      cleanText = words.step('applyFactLocks', cleanText, applyFactLocks(liveCurrent, cleanText, sanitizedInput));
      if (warden.continuityBreak || detectSceneContradiction(liveCurrent.sceneFacts, cleanText)) {
        cleanText = words.step(
          'rewriteContinuityBreak',
          cleanText,
          rewriteContinuityBreak(liveCurrent, sanitizedInput, cleanText)
        );
        warden.notes.push('Continuity break rewritten locally (crowd/noise kept).');
      }
      cleanText = words.step('stripUnearnedXpProse', cleanText, stripUnearnedXpProse(cleanText));
      if (!storyHasBody(cleanText) && storyHasBody(storyBeforeCuts)) {
        cleanText = storyBeforeCuts;
      }
      if (!storyHasBody(cleanText) && storyHasBody(stripChoiceList(stripActionTags(result.text)))) {
        cleanText = stripTurnCloser(
          stripResidualMechanicTags(stripChoiceList(stripActionTags(result.text)))
        );
      }
      if (!storyHasBody(cleanText) && mudTurnLive) {
        cleanText = mudDisplayBody(mudTurnLive);
      }
      {
        const lastGmRow = [...(liveCurrent.log ?? [])].reverse().find((e) => e.role === 'gm')?.content ?? '';
        recordPublicationTrace({
          stage: 'resolve-publish-enter',
          mode: liveCurrent.engineMode,
          turn: liveCurrent.turn,
          playerInput: sanitizedInput,
          proseBefore: cleanText,
          settled: preparedEvent.packet?.settledTurn,
        });
        // 28l — writer turns reach this only on a total outage (the writer turn already revised any
        // reprint / stub / unasked fight close); MUD receipt turns keep the old stub guard.
        // Brief 06 — no outageSpokenLine / fight last-resort fill; empty reaches Try again.
        const reprinted = cleanText.replace(/\s+/g, ' ').trim() === lastGmRow.replace(/\s+/g, ' ').trim() && !!cleanText.trim();
        if (
          !storyHasBody(cleanText)
          || reprinted
          || (useMud && (
            isDroughtStubProse(cleanText)
            || isLastGmReprint(cleanText, lastGmRow)
            || isUnaskedCombatClose(cleanText, sanitizedInput)
          ))
        ) {
          if (!useMud && !authoredBook && preparedEvent.packet?.settledTurn) {
            cleanText = engineOwnedWriterPage(liveCurrent, preparedEvent.packet);
            recordPublicationTrace({
              stage: 'resolve-engine-owned',
              mode: liveCurrent.engineMode,
              turn: liveCurrent.turn,
              playerInput: sanitizedInput,
              replacementStage: 'resolveTurn',
              replacementReason: 'empty-or-outage',
              publicationSource: 'engine-owned',
              proseAfter: cleanText,
            });
          } else if (!useMud && !authoredBook) {
            cleanText = '';
          }
        }
        // T10AQ — Exhaustion-6 / road death: death sentence owns the page (not a CAST reaction).
        const deathPage = roadDeathBookProse(liveCurrent);
        if (deathPage && !/\bYou are dead\./i.test(cleanText)) {
          cleanText = deathPage;
          recordPublicationTrace({
            stage: 'resolve-death',
            publicationSource: 'death-page',
            publishedProse: cleanText,
          });
        }
        recordPublicationTrace({
          stage: 'resolve-publish-leave',
          mode: liveCurrent.engineMode,
          turn: liveCurrent.turn,
          playerInput: sanitizedInput,
          proseAfter: cleanText,
          publishedProse: cleanText,
          publicationSource: deathPage ? 'death-page' : useMud ? 'mud-receipt' : authoredBook ? 'authored-book' : undefined,
        });
      }
      const settledFact = (preparedEvent.packet?.settledTurn?.fact ?? '').replace(/\.$/, '').trim();
      let settledPage = !!settledFact && cleanText.includes(settledFact) && /[a-z]/i.test(cleanText);
      if (!storyHasBody(cleanText) && !settledPage && !useMud && !authoredBook) {
        // Try again rolls the turn back, so it is only for a turn that settled nothing.
        const receipt = settledChangeReceipt(stateAtTurnStart, liveCurrent, cleanText);
        if (receipt) {
          cleanText = `${cleanText} ${receipt}`.trim();
          settledPage = true;
          recordPublicationTrace({
            stage: 'resolve-settled-receipt',
            mode: liveCurrent.engineMode,
            turn: liveCurrent.turn,
            playerInput: sanitizedInput,
            replacementStage: 'resolveTurn',
            replacementReason: 'settled-turn',
            publicationSource: 'engine-owned',
            proseAfter: cleanText,
          });
        }
      }
      if (!storyHasBody(cleanText) && !settledPage && !useMud && !authoredBook) {
        // Brief 06 — writer miss shows honest Try again; no canned last-resort / sealed stitch.
        debugLogger.record('WARN', 'Writer miss — honest Try again (no state advance)', {
          turn: stateAtTurnStart.turn,
        });
        refundSpentTextTurn();
        const page = keepTypedSource(buildFailedStorytellerPage(stateAtTurnStart, { pendingAct: sanitizedInput }), typed);
        stateRef.current = page.state;
        setState(page.state);
        void persist(page.state);
        setRestoreDraft(null);
        return;
      }
      if (!storyHasBody(cleanText) && !settledPage) {
        debugLogger.record('WARN', 'Refusing System-only turn — no story body', {
          turn: liveCurrent.turn,
          recoveryStreak: liveCurrent.sceneFacts?.engineRecoveryStreak ?? 0,
        });
        refundSpentTextTurn();
        keepSentLineOnFail(sanitizedInput || lastInputRef.current || input);
        setError('The story did not come through. Try that action again — this attempt was not charged.');
        return;
      }
      liveCurrent = clearEngineRecoveryStreak(liveCurrent);
      debugLogger.record('STATE_UPDATE', 'Merging GM response into game state', {
        turn: liveCurrent.turn,
        newTurn: liveCurrent.turn + 1,
        hpDelta,
        newItems: newInventoryItems.length + structural.gainedItems.length,
        newLoreCards: newLoreCards.length,
        wardenNotes: warden.notes.length,
        pendingImagePrompt: !!result.imagePrompt
      });
      // Build the complete next snapshot as a pure calculation. React updater functions must
      // stay side-effect-free and must not be used as a synchronization primitive for queues,
      // persistence, TTS, or any external service.
      const existingLoreIds = new Set((workingState.lorebook ?? []).map((c) => c.id));
      const mergedLorebook = [
        ...(workingState.lorebook ?? []),
        ...newLoreCards.filter((c) => !existingLoreIds.has(c.id)),
      ];
      const baseChar = { ...workingState.character, ...(updates.character ?? {}) };
      // A LitRPG spend settled this turn owns the sheet. Extracted HP lines must not restore the old scores.
      if (statSpendSettled && liveCurrent.character) {
        baseChar.attributes = liveCurrent.character.attributes;
        baseChar.statAllocations = liveCurrent.character.statAllocations;
        baseChar.maxHp = liveCurrent.character.maxHp;
      }
      if (ledgerRound) {
        baseChar.hp = ledgerRound.playerHpAfter;
      } else if (ledgerFlee && !ledgerFlee.fled) {
        baseChar.hp = ledgerFlee.playerHpAfter;
      } else if (ledgerTrap) {
        baseChar.hp = ledgerTrap.playerHpAfter;
      } else if (hpDelta !== 0) {
        baseChar.hp = Math.max(0, Math.min(baseChar.maxHp, (baseChar.hp ?? 0) + hpDelta));
      }
      if (visualUpdate) {
        baseChar.appearance = visualUpdate.description;
      }
      const hasFirearm = (workingState.inventory ?? []).some((i) =>
        /\b(pistol|handgun|revolver|rifle|shotgun|firearm|gun)\b/i.test(i.name)
      );
      cleanText = words.step(
        'applyLocalityWarden',
        cleanText,
        applyLocalityWarden(cleanText, workingState.currentLocation ?? liveCurrent.currentLocation, hasFirearm)
      );
      cleanText = words.step(
        'enforcePerspective',
        cleanText,
        enforcePerspective(cleanText, settingsRef.current, liveCurrent.character.name)
      );
      // Declared before the prose-warden / harvest block — using it above this line
      // was `ReferenceError: Cannot access 'nextTurn' before initialization` (client_bug toast).
      const nextTurn = liveCurrent.turn + 1;
      {
        if (systemsArc?.beatCommitted) {
          validateProseAgainstBeat(
            beatCommitFromReceipts({
              type: systemsArc.systemReceipts.some((r) => /^Encounter:/i.test(r))
                ? 'combat'
                : 'quest_stage',
              receipts: systemsArc.systemReceipts,
              xpAwards: systemsArc.xpAwards,
            }),
            cleanText
          );
        }
        // M4 — proseWarden retired; clause check already ran after the writer.
        {
          const prefaced = ensureEncounterSpawnPreface(workingState, cleanText);
          cleanText = words.step('ensureEncounterSpawnPreface', cleanText, prefaced.prose);
          workingState = prefaced.state;
          if (prefaced.receipts.length) {
            workingState = {
              ...workingState,
              systemLog: [...(workingState.systemLog ?? []), ...prefaced.receipts],
            };
          }
        }
        // Parley is settled by the engine before the writer. Published prose cannot clear or keep the encounter.
        cleanText = words.step('scrubOfficialPlaceholder', cleanText, scrubOfficialPlaceholder(cleanText, workingState));
        cleanText = words.step('scrubInventedGeography', cleanText, scrubInventedGeography(cleanText, workingState));
        const harvested = harvestNarrativePeople(workingState, cleanText, nextTurn, writerBound);
        workingState = harvested.state;
        harvestedPeople = harvested.people;
        workingState = maybeRevealFromLocation(workingState, workingState.currentLocation);
        workingState = maybeAutoCloseDungeon(workingState);
      }
      {
        const leak = scanAndScrubLeaks(cleanText);
        if (leak.notes.length) {
          debugLogger.record('WARN', 'Leak scanner scrubbed engine notes', { notes: leak.notes.slice(0, 4) });
          cleanText = words.step('scanAndScrubLeaks', cleanText, leak.clean);
        }
      }
      if (words.notes.length) {
        warden.notes.push(...words.notes);
        debugLogger.record('INFO', 'Writer words kept', { turn: liveCurrent.turn, notes: words.notes });
      }
      if (mode === 'kid') {
        const kidTalk = (s: string) => filterKidModeText(s);
        cleanText = kidTalk(cleanText);
        comicPanelsForLog = comicPanelsForLog.map((panel) => ({
          ...panel,
          narrative: kidTalk(panel.narrative),
          imagePrompt: kidTalk(panel.imagePrompt),
        }));
        for (const item of newInventoryItems) {
          item.name = kidTalk(item.name);
          if (item.description) item.description = kidTalk(item.description);
        }
        if (baseChar.appearance) baseChar.appearance = kidTalk(baseChar.appearance);
        mergedSystemLog = mergedSystemLog.map(kidTalk);
        for (const card of newLoreCards) {
          if (card.name) card.name = kidTalk(card.name);
          if (card.summary) card.summary = kidTalk(card.summary);
        }
        if (result.imagePrompt?.length) {
          result.imagePrompt = result.imagePrompt.map(kidTalk);
        }
      }
      // Stamp comic-lite job keys onto panels before they enter the committed log (idempotency).
      const comicPanelJobKeys: string[] = [];
      let comicBeatRevision = 0;
      if (isComicView && comicPanelsForLog.length > 0 && eligibility.eligible) {
        comicBeatRevision = nextLedgerRevision(liveCurrent);
        const stamped: typeof comicPanelsForLog = [];
        comicPanelsForLog.forEach((panel, panelIndex) => {
          const key = buildComicJobKey({
            gameId: liveCurrent.saveId || 'save',
            turnId: gmEntry.id,
            beatRevision: comicBeatRevision,
            panelIndex,
            attemptClass: 'initial',
          });
          const reserved = reserveComicJobKey(key);
          if (!reserved.ok) {
            debugLogger.record('WARN', 'Comic job key already reserved — skipping duplicate debit', {
              key,
            });
            return;
          }
          comicPanelJobKeys.push(key);
          stamped.push({
            ...panel,
            artJobKey: key,
            beatRevision: comicBeatRevision,
            imageStatus: 'pending',
          });
        });
        comicPanelsForLog = stamped;
        if (stamped.length > 0) {
          lastComicBeatKeyRef.current = buildComicBeatDedupeKey(liveCurrent);
        }
      }
      const inventoryAfterFormChange = visualUpdate?.formChange
        ? workingState.inventory.map((item) => {
            if (!item.equipped) return item;
            const type = inferItemType(item);
            return type === 'weapon' || type === 'armor' ? { ...item, equipped: false } : item;
          })
        : workingState.inventory;
      let updatedQuests = syncQuestsFromPlay(
        eventsToQuestUpdates(events, workingState.quests ?? [], nextTurn),
        mergedSystemLog,
        `${sanitizedInput}\n${mergedSystemLog.join('\n')}\n${workingState.currentLocation ?? ''}\n${(workingState.sceneFacts?.present ?? []).join(' ')}`,
        { locked: questsLockedDuringOpening(liveCurrent) }
      );
      updatedQuests = applyBiomeSaneQuestSites(workingState, updatedQuests);
      updatedQuests = ensureTutorialQuest(
        { ...workingState, quests: updatedQuests },
        nextTurn
      );
      updatedQuests = applyQuestHooksFromLedger(
        updatedQuests,
        {
          ...workingState,
          quests: updatedQuests,
          activeDungeon: workingState.activeDungeon ?? liveCurrent.activeDungeon,
        },
        nextTurn,
        { combat: ledgerRound }
      );
      {
        const heard = commitTalkStageAfterTurn(
          {
            ...workingState,
            quests: updatedQuests,
            arcDirector: liveCurrent.arcDirector ?? workingState.arcDirector,
            runManifest: liveCurrent.runManifest ?? workingState.runManifest,
          },
          writerSpeech,
          nextTurn,
          sanitizedInput
        );
        if (heard.receipts.length) {
          updatedQuests = heard.state.quests ?? updatedQuests;
          liveCurrent = { ...liveCurrent, arcDirector: heard.state.arcDirector, runManifest: heard.state.runManifest };
          workingState = { ...workingState, stateTxLog: heard.state.stateTxLog };
          pendingArcStatusReceipts = [...pendingArcStatusReceipts, ...heard.receipts];
        }
      }
      if (mode === 'kid') {
        updatedQuests = updatedQuests.map((q) => ({
          ...q,
          name: filterKidModeText(q.name),
          description: filterKidModeText(q.description),
          objectives: q.objectives?.map((o) => ({
            ...o,
            description: filterKidModeText(o.description),
          })),
        }));
      }
      const turnUnlocks = newlyRevealedQuests(questsAtTurnStart, updatedQuests);
      if (turnUnlocks.length) {
        mergedSystemLog.push(...turnUnlocks.map((q) => `Quest Unlocked: ${q.name}`));
        setUnlockedQuests(turnUnlocks);
      }
      const leveledUp = (baseChar.level ?? 1) > (liveCurrent.character.level ?? 1);
      const bossCleared =
        events.some((e) => e.type === 'encounter-end') &&
        isExplorableDungeon(workingState.activeDungeon);
      const tutorialAdv = advanceTutorialBeats(
        { ...workingState, tutorialProgress: workingState.tutorialProgress ?? emptyTutorialProgress() },
        {
          turn: nextTurn,
          playerAction: sanitizedInput,
          narrative: cleanText,
          systemLog: mergedSystemLog,
          checkFailed: !outcome.isSuccess,
          ledgerChanged:
            (baseChar.hp ?? 0) !== (liveCurrent.character.hp ?? 0)
            || (baseChar.conditions?.length ?? 0) !== (liveCurrent.character.conditions?.length ?? 0)
            || (baseChar.conditions ?? []).some((c, i) => c !== liveCurrent.character.conditions?.[i]),
          critFail: outcome.d20 === 1,
          gainedLoot: structural.gainedItems.length > 0,
          quests: updatedQuests,
          bossCleared,
          rested: /\b(rest|camp|sleep|recover)\b/i.test(sanitizedInput),
          leveled: leveledUp,
        }
      );
      if (tutorialAdv.systemNotes.length) {
        mergedSystemLog.push(...tutorialAdv.systemNotes);
      }
      let updatedEncounter = eventsToEncounterUpdate(events, workingState.activeEncounter ?? null);
      if (ledgerFlee?.fled) {
        updatedEncounter = null;
      } else if (ledgerRound) {
        // 29b — keep ledger HP / FSM fields; never trust GM full-heal rewrite
        if (ledgerRound.enemyDead) {
          updatedEncounter = null;
        } else {
          const base = updatedEncounter ?? liveCurrent.activeEncounter ?? workingState.activeEncounter;
          updatedEncounter = base
            ? { ...base, hp: Math.min(base.hp, ledgerRound.enemyHpAfter) }
            : null;
        }
      }
      const turnFacts = collectTurnTimelineFacts({
        turn: nextTurn,
        playerAction: sanitizedInput,
        stateBefore: liveCurrent,
        stateAfter: {
          currentLocation: workingState.currentLocation ?? updates.currentLocation,
          activeEncounter: updatedEncounter,
          activeDungeon: workingState.activeDungeon,
          character: baseChar,
          quests: updatedQuests,
        },
        events,
        systemLog: mergedSystemLog,
        newItemNames: [
          ...structural.gainedItems.map((i) => i.name),
          ...newInventoryItems.map((i) => i.name),
        ],
        wardenNotes: warden.notes,
        sceneBeat: applyCommittedNarrative(liveCurrent, cleanText, nextTurn, sanitizedInput).lastBeat,
      });
      // q72: leave old place visit before tagging arrived; tagged rows go through `tag`.
      const locAfter = workingState.currentLocation ?? updates.currentLocation;
      let timelineState: typeof workingState = { ...workingState, turn: nextTurn };
      if (locAfter && locAfter !== liveCurrent.currentLocation) {
        timelineState = leavePlaceVisit({ ...timelineState, currentLocation: liveCurrent.currentLocation });
        timelineState = { ...timelineState, currentLocation: locAfter };
      }
      timelineState = applyCollectedFacts(timelineState, turnFacts);
      if (engineSaid) {
        const spk = engineSaid.speaker;
        timelineState = tag(
          timelineState,
          'said',
          'said',
          { id: `person:${spk.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, name: spk },
          engineSaid.line.slice(0, 120)
        );
      }
      const mergedTimeline = timelineState.timeline ?? mergeTimeline(workingState.timeline, turnFacts);
      workingState = {
        ...workingState,
        timeline: mergedTimeline,
        entityRecords: timelineState.entityRecords,
        placeVisitLog: timelineState.placeVisitLog,
        places: timelineState.places ?? workingState.places,
        npcMemories: timelineState.npcMemories ?? workingState.npcMemories,
      };
      const npcMemoriesTreated = recordNpcTreatmentFromAction(
        mergeNpcMemoriesFromTurn(
          workingState,
          events,
          turnFacts,
          nextTurn
        ),
        sanitizedInput,
        nextTurn,
        [
          ...(workingState.companions ?? []).map((c) => c.name).filter((n): n is string => Boolean(n)),
          ...(workingState.sceneFacts?.present ?? []).filter(
            (n) => n.trim().length > 1 && !isChromePersonToken(n) && !/^(bystanders|cracked street)$/i.test(n)
          ),
        ]
      );
      const witnessShare = shareTreatmentWithWitnesses(
        {
          ...workingState,
          arcDirector: liveCurrent.arcDirector ?? workingState.arcDirector,
          npcMemories: npcMemoriesTreated,
          turn: nextTurn,
        },
        workingState.npcMemories,
        npcMemoriesTreated
      );
      const npcMemories = witnessShare.npcMemories;
      // T10Z — hard handling of someone present: they pull away (scene must respond).
      const hostileLeave = applyHostilePresentLeave(
        { ...workingState, npcMemories },
        sanitizedInput,
      );
      workingState = hostileLeave.state;
      for (const r of hostileLeave.receipts) {
        if (r && !mergedSystemLog.includes(r)) mergedSystemLog.push(r);
      }
      const resolvedLocation =
        workingState.currentLocation ??
        updates.currentLocation ??
        liveCurrent.currentLocation;
      const usedItemNames = events
        .filter((e) => e.type === 'item-use' && e.name)
        .map((e) => e.name!);
      const questChangeNotes: string[] = [];
      for (const e of events) {
        if (e.type === 'quest-add' && e.name) questChangeNotes.push(`Quest add: ${e.name}`);
        if (e.type === 'quest-complete') {
          const already = (liveCurrent.quests ?? []).some((q) => q.id === e.id && q.status === 'completed');
          if (!already) questChangeNotes.push(`Quest complete: ${e.id}`);
        }
      }
      const harvested = extractNamedPlaces(
        `${cleanText}\n${mergedSystemLog.join('\n')}\n${resolvedLocation ?? ''}`
      );
      const mapName = mapAnchorName(resolvedLocation, harvested);
      let finalLocationName = resolveNextLocation(workingState, {
        travelCommit,
        proposed: isGenericMapPlace(resolvedLocation) && mapName ? mapName : resolvedLocation,
      });
      const landmarks = isInteriorPlace(mapName || finalLocationName)
        && cameraAllowsInteriorMap(workingState, sanitizedInput)
        ? harvested
        : mergeHubLandmarks(
            harvested,
            {
              campaignBibleId: workingState.campaignBibleId ?? liveCurrent.campaignBibleId,
              places: workingState.places ?? liveCurrent.places,
            },
            mapName || finalLocationName
          );
      if (isExplorableDungeon(workingState.activeDungeon)) {
        workingState = {
          ...workingState,
          activeDungeon: seedDungeonState(
            workingState.activeDungeon!,
            workingState.seed || liveCurrent.seed || 'seed'
          ),
        };
      }
      const locMem = advanceLocationMemory(
        {
          ...workingState,
          locationSheet: workingState.locationSheet ?? liveCurrent.locationSheet,
          previousLocationSheet:
            workingState.previousLocationSheet ?? liveCurrent.previousLocationSheet,
        },
        finalLocationName
      );
      let locationSheet = locMem.locationSheet ?? touchLocationSheet(workingState, finalLocationName);
      if (isExplorableDungeon(workingState.activeDungeon)) {
        locationSheet = mergeSheetWithNode(
          locationSheet,
          currentDungeonNode(workingState.activeDungeon)
        );
      }
      let areaMap = workingState.activeDungeon ?? liveCurrent.activeDungeon ?? null;
      // Aboard a vessel (established by the opening, the place record, or this scene): sticky per place.
      const vessel = placeVessel(workingState, mapName, cleanText);
      workingState = stampPlaceVessel(workingState, mapName, vessel);
      if (!isExplorableDungeon(areaMap)) {
        areaMap = resolvePlayAreaMap(
          areaMap,
          mapName,
          landmarks,
          liveCurrent.currentCoordinates,
          liveCurrent.seed || liveCurrent.saveId || 'interior',
          {
            visitedLandmarkNames: visitedHubLandmarkNames({
              campaignBibleId: workingState.campaignBibleId ?? liveCurrent.campaignBibleId,
              places: workingState.places ?? liveCurrent.places,
            }),
            allowInterior: cameraAllowsInteriorMap(workingState, sanitizedInput),
            underground: (site) => previewDungeonCard(workingState, site),
            vessel,
          }
        );
      }
      locationSheet = normalizeSheetAuthority(locationSheet, areaMap);
      workingState = {
        ...workingState,
        currentLocation: finalLocationName,
        locationSheet,
        activeDungeon: areaMap,
      };
      workingState = enforceCameraOnState(workingState, sanitizedInput);
      cleanText = enforceCameraOnProse(cleanText, workingState, sanitizedInput, hereAtTurnStart);
      cleanText = scrubOneCameraFight(cleanText, workingState, sanitizedInput);
      cleanText = scrubFalseArrivalWhenHere(
        cleanText,
        finalLocationName,
        [],
        false,
        liveCurrent.currentLocation
      );
      areaMap = workingState.activeDungeon ?? areaMap;
      locationSheet = workingState.locationSheet ?? locationSheet;
      finalLocationName = workingState.currentLocation ?? finalLocationName;
      let deedRelationships: NonNullable<GameState['arcDirector']>['npcRelationships'] | undefined;
      let places = upsertPlaceFromSheet(
        touchPlaceVisit(
          workingState.places ?? liveCurrent.places ?? [],
          finalLocationName,
          nextTurn,
          workingState
        ),
        locationSheet,
        {
          dungeonRef:
            isExplorableDungeon(areaMap) ? areaMap?.blueprintId : undefined,
          state: workingState,
        }
      );
      const topLoot = structural.gainedItems[0];
      const campaignMemory = advanceCampaignMemory(
        {
          ...workingState,
          currentLocation: finalLocationName,
          character: baseChar,
          quests: updatedQuests,
        },
        nextTurn,
        {
          playerAction: sanitizedInput,
          narrative: cleanText,
          gainedLootRarity: topLoot?.rarity ?? null,
          questNote: questChangeNotes[0] ?? null,
          significantChoice: intentForMandate.kind === 'refuse' || /choose|accept|refuse/i.test(sanitizedInput),
          locationChanged:
            !!finalLocationName &&
            !!liveCurrent.currentLocation &&
            finalLocationName !== liveCurrent.currentLocation,
        }
      );
      const npcMemoriesWithRel = upsertNpcRelationshipSummary(npcMemories, nextTurn);
      const socialLedger = applySocialLedgerTurn({
        state: {
          ...workingState,
          npcMemories: npcMemoriesWithRel,
          quests: updatedQuests,
          openingEstablishment:
            workingState.openingEstablishment ?? liveCurrent.openingEstablishment,
        },
        playerAction: sanitizedInput,
        gainedItemNames: [
          ...structural.gainedItems.map((i) => i.name),
          ...newInventoryItems.map((i) => i.name),
          ...events
            .filter((e) => e.type === 'item-gain' && e.name)
            .map((e) => e.name!),
        ],
        questsBefore: liveCurrent.quests ?? [],
        questsAfter: updatedQuests,
        turn: nextTurn,
        talkTopics: hallTalkTopics(sanitizedInput),
        gmText: cleanText,
        speechLines: writerSpeech,
        metNames: harvestedPeople,
      });
      workingState = {
        ...workingState,
        npcMemories: socialLedger.npcMemories,
        sceneFacts: socialLedger.sceneFacts ?? workingState.sceneFacts,
      };
      let npcMemoriesSocial = socialLedger.npcMemories ?? npcMemoriesWithRel;
      const statusReveal = tutorialAdv.progress.fullStatusUnlocked
        ? 'full'
        : nextTurn >= 5
          ? 'core'
          : 'minimal';
      const deadEncounter = workingState.activeEncounter ?? liveCurrent.activeEncounter;
      const memorableDecision = decideClassicMemorable(
        {
          settings: settingsRef.current,
          state: {
            ...liveCurrent,
            activeDungeon: areaMap ?? workingState.activeDungeon ?? liveCurrent.activeDungeon,
          },
          turn: nextTurn,
          storyText: cleanText,
          writerTag: writerMilestone,
          events,
          lootVideo: lootVideoReq,
          // Dying (death saves still running) is not death: the death plate waits for the last failure.
          characterHp: isDying(workingState) ? 1 : baseChar.hp ?? liveCurrent.character.hp,
          characterConditions: baseChar.conditions ?? liveCurrent.character.conditions ?? [],
          gainedItems: [
            ...structural.gainedItems,
            ...newInventoryItems,
            ...events
              .filter((e) => e.type === 'item-gain' && e.name)
              .map((e) => ({ name: e.name!, rarity: e.rarity })),
          ],
          defeatedEnemyName: ledgerRound?.enemyDead
            ? ledgerRound.enemyName
            : deadEncounter && deadEncounter.hp <= 0
              ? deadEncounter.name
              : null,
        },
        canSpend('memorable')
      );
      offerMemorableAdIfCapHit(memorableDecision.skippedForCapacity);
      const milestoneReq = memorableDecision.request;
      const phased = applyPlayPhaseAfterHp(
        { ...workingState, character: baseChar, quests: updatedQuests },
        baseChar.hp ?? 0,
        nextTurn
      );
      updatedQuests = phased.quests ?? updatedQuests;
      if (phased.lifelineReceipts?.length) {
        for (const line of phased.lifelineReceipts) {
          if (!mergedSystemLog.includes(line)) mergedSystemLog.push(line);
        }
        Object.assign(baseChar, phased.character);
        workingState = {
          ...workingState,
          ...phased,
          character: baseChar,
          lifelineReceipts: undefined,
        };
        if (phased.currentLocation) finalLocationName = phased.currentLocation;
      }
      if ((baseChar.hp ?? 0) <= 0) {
        const receipt = deathQuestReceipt(phased);
        if (receipt && !mergedSystemLog.includes(receipt)) {
          mergedSystemLog.push(receipt);
        }
      } else {
        const failEvents = events.filter((e) => e.type === 'quest-fail' && e.id);
        if (failEvents.length) {
          const failed = failEvents
            .map((e) => updatedQuests.find((q) => q.id === e.id))
            .filter((q): q is Quest => !!q && q.status === 'failed');
          if (failed.length) setFailedQuests(failed);
        }
      }
      const committedChoices =
        mode === 'kid' ? finalChoices.map((c) => filterKidModeText(c)) : finalChoices;
      // Track recent choices for deduplication
      const updatedRecentChoices = [
        ...(liveCurrent.recentChoices ?? []),
        { turn: nextTurn, choices: committedChoices }
      ].slice(-10); // Keep last 10 turns
      // Act-3: faction stance/quest deltas + off-spine XP banks
      {
        const presentNames = [
          ...(workingState.companions ?? []).map((c) => c.name).filter((n): n is string => Boolean(n)),
          ...(workingState.sceneFacts?.present ?? []).filter(
            (n) => n.trim().length > 1 && !isChromePersonToken(n) && !/^(bystanders|cracked street)$/i.test(n)
          ),
        ];
        let factions = mutateFactionOnStance(
          worldLedger.factionStandings,
          sanitizedInput,
          presentNames
        );
        for (const e of events) {
          if (e.type === 'quest-add' && e.id) {
            factions = mutateFactionOnQuestEvent(factions, e.id, 'accept');
          }
          if (e.type === 'quest-complete' && e.id) {
            factions = mutateFactionOnQuestEvent(factions, e.id, 'complete');
          }
          if (e.type === 'quest-fail' && e.id) {
            factions = mutateFactionOnQuestEvent(factions, e.id, 'fail');
          }
        }
        // Newly revealed sides count as soft accept
        for (const q of turnUnlocks) {
          factions = mutateFactionOnQuestEvent(factions, q.id, 'accept');
        }
        worldLedger = { ...worldLedger, factionStandings: factions };
        // Act-4: hub arrival beat — only on travel / location change
        {
          const traveled = travelCommit?.arrived === true;
          const justArrived =
            !!finalLocationName
            && !!liveCurrent.currentLocation
            && finalLocationName !== liveCurrent.currentLocation;
          if (traveled || justArrived) {
            workingState = applyPresentTrimOnTravel(
              workingState,
              liveCurrent.currentLocation ?? '',
              finalLocationName ?? ''
            );
          }
          const arrival =
            traveled || justArrived
              ? resolveHubArrival(
                  {
                    ...workingState,
                    places,
                    sandboxAwardKeys: workingState.sandboxAwardKeys ?? liveCurrent.sandboxAwardKeys,
                  },
                  finalLocationName
                )
              : null;
          if (arrival) {
            const keys = [...(workingState.sandboxAwardKeys ?? liveCurrent.sandboxAwardKeys ?? [])];
            // One STATUS note per arrival (visit index); beat rotates via hubVisitCount.
            const visitIdx = keys.filter((k) => k.startsWith('hub-beat:' + arrival.hub.id + ':')).length;
            const beatKey = hubBeatAwardKey(arrival.hub.id, 'v' + String(visitIdx), nextTurn);
            if (!keys.includes(beatKey)) {
              keys.push(beatKey);
              mergedSystemLog.push(
                'Hub: ' + arrival.hub.name + ' — ' + arrival.beat.kind + ': ' + arrival.beat.pressure
              );
              // 29e follow-up — hub linkedQuestIds actually reveal
              const linkIds = [
                ...(arrival.hub.linkedQuestIds ?? []),
                ...(arrival.beat.revealQuestId ? [arrival.beat.revealQuestId] : []),
              ];
              updatedQuests = revealQuestsFromHubLinks(
                updatedQuests,
                linkIds,
                arrival.hub.name
              );
              updatedQuests = applyBiomeSaneQuestSites(workingState, updatedQuests);
              if (/^(social|vendor)$/i.test(arrival.beat.kind)) {
                const baseFacts = workingState.sceneFacts;
                const openVignette = openVignetteFromHubBeat({
                  hubId: arrival.hub.id,
                  hubName: arrival.hub.name,
                  beatId: arrival.beat.id,
                  kind: arrival.beat.kind,
                  contactName: hubBeatContactIfPresent(
                    [...(baseFacts?.present ?? []), ...presentNpcRecords(workingState).map((m) => m.npcName)],
                    arrival.beat.contactName
                  ),
                  pressure: arrival.beat.pressure,
                  turn: nextTurn,
                  prev: baseFacts?.openVignette,
                });
                if (openVignette && baseFacts) {
                  workingState = {
                    ...workingState,
                    sceneFacts: { ...baseFacts, openVignette },
                  };
                }
              }
              // Leaving a prior hub closes its vignette
              {
                const cleared = clearVignetteOnHubLeave(
                  workingState.sceneFacts,
                  liveCurrent.currentLocation,
                  finalLocationName,
                  (name) => matchHub(hubsForBibleId(workingState.campaignBibleId ?? liveCurrent.campaignBibleId), name)?.id ?? null
                );
                if (cleared && cleared !== workingState.sceneFacts) {
                  workingState = { ...workingState, sceneFacts: cleared };
                }
              }
              if (arrival.beat.revealQuestId) {
                updatedQuests = revealQuestsFromBanks(
                  updatedQuests,
                  sanitizedInput + '\n' + arrival.beat.pressure + '\n' + (arrival.beat.contactName ?? '') + '\n' + arrival.hub.name
                );
              }
              workingState = { ...workingState, sandboxAwardKeys: keys };
            }
          }
        }
        // Brief 104 — a library quest resolves in the engine stage or by an accepted quest event, so its chain is
        // rolled here, where both have landed and before its completion (and any chain bonus) is paid.
        const chained = applyQuestChainTurn(
          { ...workingState, quests: updatedQuests, npcMemories: npcMemoriesSocial },
          questsAtTurnStart
        );
        updatedQuests = chained.quests ?? updatedQuests;
        npcMemoriesSocial = chained.npcMemories ?? npcMemoriesSocial;
        const sandboxXp = applySandboxXpAwards(
          {
            ...workingState,
            places,
            worldLedger,
            sandboxAwardKeys: workingState.sandboxAwardKeys ?? liveCurrent.sandboxAwardKeys,
            arcDirector: liveCurrent.arcDirector ?? workingState.arcDirector,
          },
          {
            playerAction: sanitizedInput,
            locationName: finalLocationName,
            previousLocationName: liveCurrent.currentLocation,
            questsBefore: questsAtTurnStart,
            questsAfter: updatedQuests,
            events,
            encounterCleared: !!(ledgerRound?.enemyDead || ledgerFlee?.fled || (liveCurrent.activeEncounter && !updatedEncounter)),
            enemyKilled: !!ledgerRound?.enemyDead,
            endedEncounter: liveCurrent.activeEncounter ?? null,
            turn: nextTurn,
            checkSucceeded: check.isSuccess,
            socialCheckSucceeded: check.isSuccess && !check.skippedRoll && check.attr === 'CHA',
            discoveryCheckSucceeded:
              check.isSuccess && !check.skippedRoll && (check.attr === 'INT' || check.attr === 'WIS'),
          }
        );
        if (sandboxXp.npcRelationships) deedRelationships = sandboxXp.npcRelationships;
        if (sandboxXp.factionStandings) worldLedger = { ...worldLedger, factionStandings: sandboxXp.factionStandings };
        const sandboxNotes = [...sandboxXp.notes];
        systemNoticeFeed.push(...(sandboxXp.noticeNotes ?? sandboxXp.notes), ...sandboxXp.lootNotes);
        const sandboxKeys = sandboxXp.awardKeys;
        if (sandboxXp.xp > 0 && (liveCurrent.character?.level ?? 1) === (stateAtTurnStart.character?.level ?? 1)) {
          const startXp = stateAtTurnStart.character?.xp ?? 0;
          const already = Math.max(0, (baseChar.xp ?? 0) - startXp);
          if (sandboxXp.xp > already) baseChar.xp = (baseChar.xp ?? 0) + (sandboxXp.xp - already);
        }
        // STATUS XP: only code-awarded lines with reasons (strip bare GM invent).
        mergedSystemLog = reconcileXpStatusLines(mergedSystemLog, sandboxNotes);
        if (sandboxXp.lootNotes.length) mergedSystemLog = [...mergedSystemLog, ...sandboxXp.lootNotes];
        newInventoryItems.push(...sandboxXp.items);
        places = sandboxXp.places ?? places;
        workingState = syncActiveTitle({
          ...workingState,
          sandboxAwardKeys: sandboxKeys,
          places,
          ...(sandboxXp.gold > 0 ? { gold: (workingState.gold ?? liveCurrent.gold ?? 0) + sandboxXp.gold } : {}),
        });
      }
      // Cascade level-ups for ledger + sandbox XP this turn (code-owned progression).
      {
        const xpBefore = stateAtTurnStart.character?.xp ?? 0;
        const alreadyLeveled = (liveCurrent.character?.level ?? 1) > (stateAtTurnStart.character?.level ?? 1);
        const gained = alreadyLeveled ? 0 : Math.max(0, (baseChar.xp ?? 0) - xpBefore);
        if (alreadyLeveled && liveCurrent.character) {
          baseChar.level = liveCurrent.character.level;
          baseChar.xp = liveCurrent.character.xp;
          baseChar.xpToNext = liveCurrent.character.xpToNext;
          baseChar.maxHp = liveCurrent.character.maxHp;
          baseChar.hp = liveCurrent.character.hp;
          baseChar.skills = liveCurrent.character.skills;
          baseChar.skillsGrantedThrough = liveCurrent.character.skillsGrantedThrough;
        }
        if (gained > 0) {
          const leveled = applyCharacterXpGain({ ...baseChar, xp: xpBefore }, gained, liveCurrent.engineMode, liveCurrent.systemHousing);
          Object.assign(baseChar, leveled.character);
          if (leveled.notes.length) {
            mergedSystemLog = [...mergedSystemLog, ...leveled.notes];
            systemNoticeFeed.push(...leveled.notes);
          }
        }
        const xpVoice = xpGainVoiceAside(workingState, gained);
        workingState = xpVoice.state;
        const granted = grantLevelSkills({ ...workingState, character: baseChar }, stateAtTurnStart.character?.level ?? 1);
        Object.assign(baseChar, granted.state.character);
        if (granted.receipts.length) mergedSystemLog = [...mergedSystemLog, ...granted.receipts];
      }
      if (authoredBook) {
        const book = authoredPageText(workingState) || authoredBeat;
        if (book) cleanText = book;
        finalChoices = spineChoiceLabels(ensurePyoaSpine(workingState));
      }
      if (acceptedWriterPage && storyHasBody(acceptedWriterPage) && !authoredBook && !mudTurnLive && !/\bYou are dead\./i.test(cleanText)) {
        cleanText = acceptedWriterPage;
      }
      const gmLogEntryBase: LogEntry = {
        ...gmEntry,
        content: cleanText,
        systemLog: mergedSystemLog,
        ...(comicPanelsForLog.length > 0
          ? {
              panels: comicPanelsForLog.map((panel) => ({
                ...panel,
                imageUrl: null,
                imageStatus: 'pending' as const,
              })),
              imageStatus: 'pending' as const,
            }
          : result.imagePrompt?.length
            ? { imageStatus: 'pending' as const }
            : {}),
        ...memorableLogFields(memorableDecision),
      };
      const committedFacts = applyNpcExitToPresent({
        ...workingState,
        npcMemories: npcMemoriesSocial,
        sceneFacts: travelCommit?.handled
          ? pinClockTimeOfDay(applyCommittedNarrative(workingState, cleanText, nextTurn, sanitizedInput), liveCurrent)
          : applyCommittedNarrative(workingState, cleanText, nextTurn, sanitizedInput),
      }).sceneFacts;
      const committedTurnState: GameState = syncActiveTitle({
        ...workingState,
        ...updates,
        character: baseChar,
        currentLocation: finalLocationName,
        npcMemories: npcMemoriesSocial,
        sceneFacts: committedFacts,
        openingEstablishment: liveCurrent.openingEstablishment,
        log: [...liveCurrent.log, gmLogEntryBase],
      });
      let heardChoices = dropAbsentListenerChips(committedTurnState, committedChoices, cleanText);
      if (!authoredBook) {
        heardChoices = shapeLiveTurnPad(committedTurnState, heardChoices);
      }
      const gmLogEntry = withLitrpgSystemWindow(
        withOfferedChoices(gmLogEntryBase, { ...committedTurnState, choices: heardChoices }),
        committedTurnState,
        sanitizedInput
      );
      if (!authoredBook) {
        const talkCard = openTalkQuestCard(
          { places, currentLocation: finalLocationName },
          spokenLines(cleanText),
          nextTurn
        );
        if (talkCard.card) places = talkCard.places;
      }
      let mergedStateDraft: GameState = syncActiveTitle({
        ...workingState,
        ...updates,
        journey: liveCurrent.journey ?? null,
        worldHour: liveCurrent.worldHour,
        worldDay: liveCurrent.worldDay,
        roadDay: liveCurrent.roadDay,
        lastLongRestAt: liveCurrent.lastLongRestAt,
        daysWithoutFood: liveCurrent.daysWithoutFood,
        character: committedTurnState.character,
        lastExplicitSystemRead: (
          isTypedSystemRead({ ...liveCurrent, character: baseChar }, sanitizedInput)
          || isTypedSystemRead({ ...liveCurrent, character: baseChar }, typedAction)
          || isLedgerReadAction(sanitizedInput)
          || isLedgerReadAction(typedAction)
        )
          ? recordExplicitSystemRead({ ...liveCurrent, character: baseChar, turn: nextTurn }).lastExplicitSystemRead
          : liveCurrent.lastExplicitSystemRead,
        quests: enrichQuests(preserveArcQuestProgress(liveCurrent.quests, updatedQuests)),
        activeEncounter: updatedEncounter ?? liveCurrent.activeEncounter ?? null,
        currentLocation: finalLocationName,
        activeDungeon: areaMap,
        currentCoordinates: workingState.currentCoordinates ?? liveCurrent.currentCoordinates,
        timeline: mergedTimeline,
        locationSheet,
        previousLocationSheet: locMem.previousLocationSheet,
        tutorialProgress: tutorialAdv.progress,
        places,
        campaignMemory,
        statusReveal,
        pendingContentRewrite: null,
        previousSceneFacts: liveCurrent.sceneFacts,
        sceneFacts: committedFacts,
        campaignPremise: workingState.campaignPremise ?? liveCurrent.campaignPremise,
        campaignBibleId: workingState.campaignBibleId ?? liveCurrent.campaignBibleId,
        pendingTurn: null,
        ledgerRevision: nextLedgerRevision(liveCurrent),
        speculativeTakes: liveCurrent.speculativeTakes,
        memorableMoments: memorableDecision.nextState,
        log: [
          ...liveCurrent.log,
          gmLogEntry,
          ...(lootVideoEntry ? [lootVideoEntry] : []),
        ],
        rolls: [...liveCurrent.rolls, ...newRolls],
        inventory: stackUnequippedDuplicates([...inventoryAfterFormChange, ...newInventoryItems]),
        craftAttempt: liveCurrent.craftAttempt?.turn === liveCurrent.turn
          ? liveCurrent.craftAttempt
          : (newInventoryItems.length
            ? { turn: liveCurrent.turn, succeeded: false, source: 'found' as const, itemName: newInventoryItems[0]?.name }
            : undefined),
        lorebook: mergedLorebook,
        turn: nextTurn,
        pendingImagePrompt: result.imagePrompt,
        choices: heardChoices,
        recentChoices: updatedRecentChoices,
        gold: Math.max(0, (workingState.gold ?? liveCurrent.gold ?? 0) + extraWeekGold),
        worldLedger,
        sandboxAwardKeys: workingState.sandboxAwardKeys ?? liveCurrent.sandboxAwardKeys,
        mapFocusPlace: workingState.mapFocusPlace ?? liveCurrent.mapFocusPlace ?? null,
        npcMemories: peopleWithLegacyLedgers({
          ...workingState,
          npcMemories: npcMemoriesSocial,
          arcDirector: liveCurrent.arcDirector ?? workingState.arcDirector,
        }),
        arcDirector: withoutLegacyPeopleLedger(
          deedRelationships
            ? {
                ...(liveCurrent.arcDirector ?? workingState.arcDirector),
                npcRelationships: deedRelationships,
              }
            : liveCurrent.arcDirector ?? workingState.arcDirector
        ),
        runManifest: liveCurrent.runManifest ?? workingState.runManifest,
        ...(turnFrame ? { turnFrameTheme: turnFrame } : {}),
      });
      // T10SM1 — playPhase only via setPlayPhase (phased already went through applyPlayPhaseAfterHp).
      {
        const phase =
          phased.playPhase ?? workingState.playPhase ?? liveCurrent.playPhase ?? 'live';
        mergedStateDraft = setPlayPhase(mergedStateDraft, phase);
      }
      if (ledgerRound?.enemyDead) {
        mergedStateDraft = markDefeatedMobAtCurrentNode(
          mergedStateDraft,
          ledgerRound.enemyName
        );
      }
      const combatSummary = ledgerRound
        ? formatCombatReceipt({ combat: ledgerRound }) ?? undefined
        : undefined;
      const arcReceipts = pendingArcStatusReceipts;
      const record = commitTurnRecord(liveCurrent, mergedStateDraft, [...mergedSystemLog, ...arcReceipts], {
        combatSummary,
        why: `Player: ${sanitizedInput.slice(0, 120)}`,
      });
      let mergedState: GameState = advanceSceneLedger(liveCurrent, record.state);
      mergedState = stampSceneLedger(mergedState, cleanText, handedRefs(mergedState));
      mergedState = registerWriterIntroductions(mergedState, cleanText);
      // XP-D1 OPEN3 — Check System inbox from STATUS + hidden XP notes (outside scene pads).
      mergedState = appendSystemNotices(
        mergedState,
        [...mergedSystemLog, ...systemNoticeFeed, ...arcReceipts],
        liveCurrent.engineMode
      );
      // Engine grants this turn, read from the record (stateTx.commitTurnRecord), plus the arc receipts.
      {
        const allReceipts = [...arcReceipts, ...record.lines];
        if (allReceipts.length) {
          mergedState = {
            ...mergedState,
            log: mergedState.log.map((entry) =>
              entry.id === gmEntry.id
                ? {
                    ...entry,
                    systemLog: Array.from(
                      new Set([...(entry.systemLog ?? []), ...allReceipts])
                    ),
                  }
                : entry
            ),
          };
        }
      }
      mergedState = withUpdatedHookArc(mergedState);
      mergedState = mergeCampaignDivergences(mergedState);
      const fp = beatFingerprint(cleanText);
      mergedState = {
        ...mergedState,
        recentBeatFingerprints: [...(liveCurrent.recentBeatFingerprints ?? []), fp].slice(-12),
      };
      // Pack 12 fog-of-war: detect and mark locations discovered in this turn
      mergedState = detectAndDiscoverLocations(mergedState, cleanText);
      if (finalLocationName?.trim()) {
        mergedState = discoverLocation(mergedState, finalLocationName);
      }
      {
        const govCommit = applyGovernanceCommit(liveCurrent, mergedState, sanitizedInput);
        if (govCommit.xpAward && govCommit.xpAward.amount > 0 && !blockedPaint) {
          const leveled = applyCharacterXpGain(mergedState.character, govCommit.xpAward.amount, undefined, mergedState.systemHousing);
          mergedState = {
            ...mergedState,
            ...govCommit.patches,
            character: leveled.character,
          };
          if (leveled.notes.length) {
            mergedState = {
              ...mergedState,
              log: mergedState.log.map((entry) =>
                entry.id === gmEntry.id
                  ? {
                      ...entry,
                      systemLog: Array.from(
                        new Set([...(entry.systemLog ?? []), ...leveled.notes])
                      ),
                    }
                  : entry
              ),
            };
          }
          mergedState = {
            ...mergedState,
            log: mergedState.log.map((entry) =>
              entry.id === gmEntry.id
                ? {
                    ...entry,
                    systemLog: Array.from(
                      new Set([
                        ...(entry.systemLog ?? []),
                        `XP Gained: ${govCommit.xpAward!.amount} (${govCommit.xpAward!.reason})`,
                        ...govCommit.systemNotes,
                      ])
                    ),
                  }
                : entry
            ),
          };
        } else {
          mergedState = { ...mergedState, ...govCommit.patches };
          if (govCommit.systemNotes.length) {
            mergedState = {
              ...mergedState,
              log: mergedState.log.map((entry) =>
                entry.id === gmEntry.id
                  ? {
                      ...entry,
                      systemLog: Array.from(
                        new Set([...(entry.systemLog ?? []), ...govCommit.systemNotes])
                      ),
                    }
                  : entry
              ),
            };
          }
        }
      }
      if (circlingRecorded) mergedState = creditCommittedProgress(circlingRecorded, mergedState, sanitizedInput);
      // T10DIR2 — no-op chips from engine receipts (search empty / failed no-effect), not chip wording.
      if (circlingRecorded) {
        const { noteDirectorNoOpFromReceipts } = await import('./director');
        const { turnProgress } = await import('./choiceRanking');
        const p = turnProgress(circlingRecorded, mergedState, [
          ...(gmEntry.systemLog ?? []),
          String(mergedState.completedEvent?.engineResult ?? ''),
        ]);
        mergedState = noteDirectorNoOpFromReceipts(mergedState, sanitizedInput, [
          ...(gmEntry.systemLog ?? []),
          String(mergedState.completedEvent?.engineResult ?? ''),
        ], p.progressed);
      }
      // H3: credit offered filler so repeats rank lower; nothing drops them from the pad.
      if (!authoredBook) {
        heardChoices = shapeLiveTurnPad(mergedState, heardChoices);
      }
      mergedState = creditFillerOffers(mergedState, heardChoices);
      // q43-OCD: one shared pad commit (pad → stamp offered chips / recentOfferedActions → replay hash).
      // Do not reshape after this: commitOfferedTurn already owns the legal pad.
      mergedState = syncActiveTitle(commitOfferedTurn(
        { ...mergedState, choices: heardChoices, pendingWriterRetry: null },
        gmEntry.id
      ));
      const postCommitImageJobs: ImageGenJob[] = [];
      const allowSceneArt = storyHasBody(cleanText) && !imagesKilled();
      if (imagesKilled()) {
        debugLogger.record('SYSTEM', 'Ops kill switch: images off — skipping scene art');
      } else if (!allowSceneArt) {
        debugLogger.record('SYSTEM', 'Skipping scene images — no story body this turn');
      } else if (isComicView && comicPanelsForLog.length > 0 && comicPanelJobKeys.length > 0) {
        postCommitImageJobs.push({
          kind: 'panels',
          entryId: gmEntry.id,
          prompts: comicPanelsForLog.map((panel) => panel.imagePrompt),
          promptKind: 'comic-panel',
          visualContext,
          playerActionContext: sanitizedInput,
          beatRevision: comicBeatRevision,
          jobKeys: comicPanelJobKeys,
        });
      } else if (
        !isComicView &&
        allowsImageGeneration(settingsRef.current, 'classic-illustration') &&
        result.imagePrompt?.length
      ) {
        postCommitImageJobs.push({
          kind: 'turn',
          entryId: gmEntry.id,
          prompts: [result.imagePrompt[0]],
          promptKind: 'classic-illustration',
          visualContext,
        });
      }
      if (allowSceneArt && milestoneReq && allowsImageGeneration(settingsRef.current, 'milestone-illustration')) {
        postCommitImageJobs.push({
          kind: 'turn',
          entryId: gmEntry.id,
          prompts: [milestoneReq.imagePrompt],
          promptKind: 'milestone-illustration',
          visualContext,
          isMilestone: true,
          heroImage: false,
          bypassCapacity: memorableBypassesWeeklyCap(memorableDecision.beat),
        });
      }
      const postCommitVideoJob: VideoGenJob | null = lootVideoReq && lootVideoEntry
        ? {
            entryId: lootVideoEntry.id,
            prompt: lootVideoReq.imagePrompt,
            visualContext,
          }
        : null;
      const effectsPayload = {
        snapshot: mergedState,
        imageJobs: postCommitImageJobs,
        videoJob: postCommitVideoJob,
        speech: isComicView && comicPanelsForLog.length > 0
          ? { kind: 'sequence' as const, texts: buildComicSpeechQueue(comicPanelsForLog), entryId: gmEntry.id }
          : { kind: 'text' as const, text: cleanText, entryId: gmEntry.id },
      };
      // Pending-turn confirm is off for normal play — send action, get story back immediately.
      // (Setting retained for possible future opt-in; not exposed in UI.)
      const requireConfirm = false;
      if (requireConfirm) {
        const proposal = buildPendingProposal({
          playerAction: sanitizedInput,
          playerEntryId: playerEntry.id,
          intent,
          narrative: cleanText,
          systemLog: mergedSystemLog,
          choices: mode === 'kid' ? finalChoices.map((c) => filterKidModeText(c)) : finalChoices,
          wardenNotes: warden.notes,
          proposedState: mergedState,
          hpDelta,
          gainedItemNames: [
            ...structural.gainedItems.map((i) => i.name),
            ...newInventoryItems.map((i) => i.name),
          ],
          usedItemNames,
          questChangeNotes,
          comicPanels: comicPanelsForLog,
          imagePrompt: result.imagePrompt,
          turnFrame,
        });
        // Hold ledger commit: keep player entry + pending proposal only.
        const holdingState: GameState = {
          ...liveCurrent,
          pendingTurn: proposal,
          // Freeze choices until accept
          choices: [],
        };
        pendingEffectsRef.current = effectsPayload;
        stateRef.current = holdingState;
        setState(holdingState);
        gmReplyCommitted = true;
        void persist(holdingState);
        debugLogger.record('STATE_UPDATE', 'Turn proposed — awaiting player confirm', {
          turn: liveCurrent.turn,
          deltas: proposal.deltaSummary,
          wardenNotes: warden.notes.length,
        });
        addToast('Review the turn — Accept, Edit, Reroll, or Discard', 'info');
      } else {
        stateRef.current = mergedState;
        setState(mergedState);
        gmReplyCommitted = true;
        setRestoreDraft(null);
        if (settingsRef.current.ttsEnabled) {
          const speech = withChoicesSpeech(effectsPayload.speech, mergedState.choices, settingsRef.current.readChoicesAloud);
          if (speech.kind === 'sequence') {
            voice.speakSequence(speech.texts, { entryId: gmEntry.id });
          } else {
            voice.speak(speech.text, { entryId: gmEntry.id });
          }
        }
        try {
          await persist(mergedState);
        } catch (persistError) {
          debugLogger.record('ERROR', 'Immediate turn persist failed', {
            error: persistError instanceof Error ? persistError.message : String(persistError),
          });
        }
        debugLogger.record('STATE_UPDATE', 'State updated — turn incremented', {
          turn: mergedState.turn,
          logEntries: mergedState.log.length,
          imagePromptAttached: !!mergedState.pendingImagePrompt
        });
        postCommitTurnEffectsRef.current.push(effectsPayload);
        setPostCommitTurnEpoch((epoch) => epoch + 1);
        snapshotRef.current = null;
        setCanRewind(false);
        if (mergedState.playPhase === 'ended') {
          await persist(mergedState);
        }
        if (!settingsRef.current.preferFullResponse && storyHasBody(cleanText)) {
          startStreamingReveal(gmEntry.id, cleanText);
        } else {
          clearPhaseTimers();
          setTurnPhase('idle');
          setStreamingReveal(null);
        }
      }
      textTurnSpent = false;
      honeymoonSpent = false;
    } catch (e) {
      const reply = heldGmText.trim();
      if (reply && !gmReplyCommitted) {
        const live = stateRef.current ?? current;
        const kept = keepGmReplyAfterClientError(live, reply, e);
        stateRef.current = kept;
        setState(kept);
        void persist(kept);
        gmReplyCommitted = true;
        textTurnSpent = false;
        honeymoonSpent = false;
        resetTurnUi();
        return;
      }
      if (turnAbortRef.current?.signal.aborted) {
        debugLogger.record('WARN', 'sendAction aborted — player line kept');
        resetTurnUi();
        refundSpentTextTurn();
        keepSentLineOnFail(sanitizedInput || lastInputRef.current || input);
        addToast('Turn cancelled — your line is still in the box.', 'info');
        return;
      }
      const errMsg = e instanceof Error ? e.message : 'Unknown error';
      const stack = e instanceof Error ? e.stack : undefined;
      debugLogger.record('ERROR', 'sendAction failed', {
        error: errMsg,
        stack,
      });
      logErrorStack(`sendAction failed: ${errMsg}`, stack, {
        turn: current.turn,
        saveId: current.saveId,
      });
      logApiLatency({
        label: 'callGm',
        latencyMs: 0,
        provider: settingsRef.current.aiProvider,
        engineMode: current.engineMode,
        playerInput: sanitizedInput,
        failed: true,
        stack,
        extra: { snapshotGist: compactTrafficGist(current) },
      });
      refundSpentTextTurn();
      keepSentLineOnFail(sanitizedInput || lastInputRef.current || input);
      resetTurnUi();
      const failKind = classifyTurnFailure(e);
      const playerMsg =
        transportRetriesUsed > 0
          ? turnFailExhaustedMessage(failKind)
          : turnFailPlayerMessage(failKind);
      debugLogger.record('WARN', 'turn fail classified', {
        kind: failKind,
        attempt: transportRetriesUsed,
        host: gmProxyHost(),
        errMsg,
        transportRetriesUsed,
        timeoutMs: gmProxyTimeoutMsForState(current, {
          writerTier: effectiveWriterTier(settingsRef.current.subscriptionTier ?? 'free'),
        }),
        writerTier: effectiveWriterTier(settingsRef.current.subscriptionTier ?? 'free'),
        turn: current.turn,
      });
      setError(playerMsg);
      addToast(playerMsg, 'error');
    } finally {
      if (loadingTimer !== undefined) clearTimeout(loadingTimer);
      setShowLoadingOverlay(false);
      setRetryStatus(null);
      turnInFlightRef.current = false;
      setBusy(false);
      clearPhaseTimers();
      // Opening continue / early return used to leave turnPhase at reading/resolving
      // (timers already fired; finally did not idle). Textarea stayed locked until reload.
      setTurnPhase((phase) => (phase === 'reading' || phase === 'resolving' ? 'idle' : phase));
    }
}

type HeadlessTurnOpts = {
  /** Stress / offline: stub writer, no OpenRouter (brief 16 runner hook). */
  dryRun?: boolean;
  /** Optional live-opening writer override (tests / live-drive). */
  liveOpeningWriter?: import('./liveOpening').LiveOpeningWriter;
  /** D-100 — the input came from the free-typing box (never a click). */
  typed?: boolean;
};

function applyStateUpdate(
  current: GameState | null,
  next: GameState | null | ((prev: GameState | null) => GameState | null),
): GameState | null {
  return typeof next === 'function' ? next(current) : next;
}

/**
 * Single live-opening paint for useGame and headless hosts (brief 16 review).
 * Optional writer is for tests / live-drive; live play leaves it unset.
 */
export async function paintLiveOpeningPage(
  state: GameState,
  settings: Settings,
  writer?: import('./liveOpening').LiveOpeningWriter,
): Promise<{ state: GameState; prose: string; failed: boolean; unlocks: Quest[] }> {
  const result = await writeLiveOpening(
    state,
    settings,
    writer ? { writer } : undefined,
  );
  if (!result.ok) {
    const page = buildFailedStorytellerPage(state);
    return { state: page.state, prose: page.prose, failed: true, unlocks: [] };
  }
  let prose = stripChoiceList(result.prose);
  // parse (writeLiveOpening) → rewrite markup → leak gate
  prose = ensureSystemReceipt(state, sanitizeOpeningNarration(prose));
  // h3 — the existing locked-name clean-up runs on a normal opening page, not only writer-miss fallback.
  prose = sanitizeLockedNameBeat(state, prose);
  prose = enforcePerspective(prose, settings, state.character.name);
  if (settings.contentMode === 'kid') prose = filterKidModeText(prose);
  if (isBlankOpeningProse(prose) || openingProseLeaksStructuredJson(prose)) {
    const page = buildFailedStorytellerPage(state);
    return { state: page.state, prose: page.prose, failed: true, unlocks: [] };
  }
  // Scene quest is built from typed beats inside applySuccessfulLiveOpening — do not pass writer titles.
  // Brief 66 — stamp offeredPad at the committed turn here (no post-paint restamp).
  const turn = (state.turn ?? 0) + 1;
  const applied = applySuccessfulLiveOpening(state, prose, { pads: result.pads, padTurn: turn });
  const unlocks = newlyRevealedQuests(state.quests ?? [], applied.quests ?? []);
  const gmBase: LogEntry = {
    id: uid(),
    turn: state.turn,
    role: 'gm',
    content: prose,
    timestamp: Date.now(),
    systemLog: [
      formatOpeningCardChrome(applied),
      ...litrpgOpeningSystemPing(applied),
      ...unlocks.map((q) => `Quest Unlocked: ${q.name}`),
    ],
  };
  const gm = withLitrpgSystemWindow(
    withOfferedChoices(gmBase, {
      ...applied,
      turn,
      choices: applied.choices,
      log: [...(applied.log ?? []), gmBase],
    }),
    applied,
  );
  const seeded = seedOpeningSceneFacts({ ...applied, turn });
  const sceneFacts = applyCommittedNarrative({ ...applied, sceneFacts: seeded, turn }, prose, turn);
  const prior = (applied.log ?? []).filter((e) => e.content !== STORYTELLER_RETRY_MESSAGE);
  // Brief 21 — sheet is already final before this paint; do not reopen creation after page 1.
  const committed = placeQuestGivers({
    ...applied,
    turn,
    sceneFacts,
    log: [...prior, gm],
    choices: applied.choices,
    pendingGeneratedOpening: false,
    lastUpdated: Date.now(),
  });
  return { state: committed, prose, failed: false, unlocks };
}

/**
 * Headless host for autoplay / live-drive (brief 16). Same resolveTurn as live play;
 * UI ports are no-ops and capacity is unlocked for the process.
 */
export function createHeadlessTurnHost(
  initial: GameState,
  settings: Settings,
  opts?: HeadlessTurnOpts,
): LiveTurnHost {
  const stateRef: { current: GameState | null } = { current: initial };
  const settingsRef: { current: Settings } = { current: settings };
  let turnPhase: string = 'idle';
  const turnInFlightRef = { current: false };
  const turnAbortRef: { current: AbortController | null } = { current: null };
  const snapshotRef: { current: GameState | null } = { current: null };
  const lastInputRef = { current: '' };
  const phaseTimersRef: { current: ReturnType<typeof setTimeout>[] } = { current: [] };
  const postCommitTurnEffectsRef: { current: unknown[] } = { current: [] };
  const comicModeRef = { current: false };
  const narrativeModeRef = { current: 'classic' };
  const lastComicBeatKeyRef: { current: string | null } = { current: null };
  const pendingEffectsRef: { current: unknown[] } = { current: [] };
  const noop = () => {};
  const setState = (next: GameState | null | ((prev: GameState | null) => GameState | null)) => {
    stateRef.current = applyStateUpdate(stateRef.current, next);
  };
  const host: LiveTurnHost = {
    stateRef,
    setState,
    settingsRef,
    settings,
    busy: false,
    turnPhase,
    streamingReveal: null,
    turnInFlightRef,
    turnAbortRef,
    snapshotRef,
    lastInputRef,
    phaseTimersRef,
    postCommitTurnEffectsRef,
    comicModeRef,
    narrativeModeRef,
    lastComicBeatKeyRef,
    pendingEffectsRef,
    setBusy: noop,
    setError: noop,
    setErrorKind: noop,
    setShowLoadingOverlay: noop,
    setRetryStatus: noop,
    setTurnPhase: (next: string | ((prev: string) => string)) => {
      turnPhase = typeof next === 'function' ? next(turnPhase) : next;
      host.turnPhase = turnPhase;
    },
    setStreamingReveal: noop,
    setCanRewind: noop,
    setLastInput: (v: string) => {
      lastInputRef.current = v;
    },
    setRestoreDraft: noop,
    setPostCommitTurnEpoch: noop,
    setUnlockedQuests: noop,
    setFailedQuests: noop,
    setOutOfTurnsAdOffer: noop,
    addToast: noop,
    pinBlockedDraft: noop,
    persist: async () => {},
    voice: { primeTts: noop, speak: noop, speakSequence: noop },
    resetTurnUi: noop,
    keepSentLineOnFail: noop,
    hydratePlayFromLog: noop,
    clearPhaseTimers: () => {
      for (const t of phaseTimersRef.current) clearTimeout(t);
      phaseTimersRef.current = [];
    },
    startStreamingReveal: noop,
    enqueueImageGen: noop,
    offerMemorableAdIfCapHit: noop,
    paintLiveOpeningPage: (s: GameState, st: Settings) =>
      paintLiveOpeningPage(s, st, opts?.liveOpeningWriter),
    extractChoicesFromText: () => [] as string[],
  };
  if (opts?.dryRun) {
    // Brief 96 — same incomplete-GmResult class as brief 65: stub must return processGmCompletion
    // shape (rolls + imagePrompt). Brief 66: prose must be contract-valid token JSON from the
    // payload REF ENUM (LINE_FNS + here row), or acceptToken empties the page and commit still skips.
    host.callGmOverride = async (state, payload) => {
      const engineMode = state.engineMode ?? 'litrpg';
      const rows = [...String(payload ?? '').matchAll(/^t(\d+)\s+(\S+)\s+(\S+)\s+"([^"]*)"/gm)].map((m) => ({
        n: m[1]!,
        id: m[2]!,
        kind: m[3]!,
        display: m[4]!,
      }));
      const hereRow =
        rows.find((r) => r.id.toLowerCase() === 'here')
        ?? rows.find((r) => r.id.startsWith('place:'))
        ?? rows[0];
      const placeFn = LINE_FNS[0]!;
      const turn = String(payload ?? '').match(/^NOW:\s*T(\d+)/m)?.[1] ?? '';
      const hereTok = hereRow ? `t${hereRow.n}` : undefined;
      const refs = hereRow
        ? [{ tok: hereTok!, id: hereRow.id, use: 'place', display: hereRow.display }]
        : [];
      const lines = hereTok
        ? [{ fn: placeFn, text: turn ? `The beat of turn ${turn} landed at @${hereTok}.` : `The beat landed at @${hereTok}.` }]
        : [{ fn: placeFn, text: turn ? `The beat of turn ${turn} landed.` : 'The beat landed.' }];
      const result = processGmCompletion(JSON.stringify({ refs, lines }), engineMode);
      return {
        ...result,
        systemLog: [...(result.systemLog ?? []), 'Dry run — stub writer, no GM call'],
      };
    };
  }
  return host;
}

/**
 * One headless turn through the same resolveTurn live play uses (brief 16 / D1).
 */
export async function resolveTurnHeadless(
  state: GameState,
  settings: Settings,
  input: string,
  opts?: HeadlessTurnOpts,
): Promise<GameState> {
  enableAutoplayTestLab(
    settings.subscriptionTier === 'mid' || settings.subscriptionTier === 'high'
      ? settings.subscriptionTier
      : 'free',
  );
  const host = createHeadlessTurnHost(state, settings, opts);
  await resolveTurn(host, input, !!opts?.typed);
  return host.stateRef.current ?? state;
}
