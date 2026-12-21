import { useEffect, useRef, useState, useMemo } from 'react';
import { acceptSttNotice, STT_NOTICE_BODY, STT_NOTICE_TITLE, sttNoticeAccepted } from '@/game/sttNotice';
import { Send, Dice5, X, Mic, Square, Volume2, RefreshCw, Settings as SettingsIcon, AlertTriangle, FileDown, Backpack, LayoutGrid, MessageSquare, Terminal, Swords, BookOpen, EyeOff, Eye, List, Type } from 'lucide-react';
import { EnemyTargetFrame } from './EnemyTargetFrame';

import type { GameState, LogEntry, EngineMode, DiceAnimationMode, LoreCard, ArtStylePreset, StatVerbosity, ComicOverlayEdit, ComicLayoutMode, ComicReadingDirection } from '@/game/types';
import { filterSystemLogForEngine, statusLinesForVerbosity } from '@/game/systemLog';
import {
  collapseNotificationStatus,
  deriveSystemNotifications,
  presentSystemNotices,
  usesSystemNoticeChip,
} from '@/game/systemNotice';
import { systemNoticeInboxOf } from '@/game/systemNoticeInbox';
import { LitrpgSystemWindowPanel } from './LitrpgSystemWindow';
import { SgmIcon } from './icons/SgmIcon';
import { CheckSystemChip } from './CheckSystemChip';
import { SystemNoticeWindow } from './SystemNoticeWindow';
import { proseForSpeech, type VoiceState } from '@/game/useVoice';
import { liveRegionPoliteness } from '@/game/accessibility';
import { FormattedText } from './FormattedText';
import { logger } from '@/game/logger';
import { ComicGrid } from './comic/ComicGrid';
import { NarrativeView } from './NarrativeView';
import { ActionBar } from './qol/ActionBar';
import { scrollPlayLogToNewProse } from '@/game/playLogScroll';
import { unspentStatPoints } from '@/game/rules/abilityPoints';
import { isGiveNameCoverChip } from '@/game/openingEstablishment';
import { LooseItemsBar } from './qol/LooseItemsBar';
import { RewindBar } from './qol/RewindBar';
import { TurnConfirmBar } from './qol/TurnConfirmBar';
import { shouldShowTurnAsk, TURN_ASK, hasRealGmStory, shouldSkipDuplicatePlayerBubble } from '@/game/turnAsk';
import {
  isTurnUiBlocked,
  resolveRevealContent,
  turnPhaseStatusMessage,
  type StreamingRevealState,
  type TurnPhase,
} from '@/game/streamReveal';
import { BeautyMomentOfferLink } from './BeautyMomentOffer';
import { BubbleSpeakControl } from './BubbleSpeakControl';
import { GmResponseFeedback } from './GmResponseFeedback';
import { splashPlateLabel, splashUnavailableLine } from '@/game/memorableMoments';
import { MemorablePlateChrome } from './comic/MemorablePlateChrome';
import { stripRepairMarkdown } from '@/game/repairEngine';
import type { PendingRepair } from '@/game/types';
import { tabletopCreationPending } from '@/game/tabletop/creationFlow';
import { houseRulesOf } from '@/game/rules/houseRules';
import { modeProfile } from '@/game/rules/modeProfile';
import { creationRng } from '@/game/tabletop/characterBuild';
import type { SavedSheet } from '@/game/tabletop/sheetLibrary';
import { CharacterBuilderPanel } from './CharacterBuilderPanel';
import { WelcomeBackCard } from './WelcomeBackCard';
import { DicePreview, liveDiceItem } from './DicePreview';
import { RollLine, RollDisplayContext, RollHintLine } from './RollDie';

const HIDE_OPTIONS_KEY = 'synapticgm-hide-options';
const HIDE_TEXT_KEY = 'synapticgm-hide-text';
/** Survives CenterPanel remount -- 25f one-time clear must not re-fire mid-opening. */
const HIDE_CLEARED_FOR_KEY = 'synapticgm-hide-cleared-for';

function readBoolPref(key: string, fallback = false): boolean {
  try {
    const raw = sessionStorage.getItem(key);
    if (raw === null) return fallback;
    return raw === '1';
  } catch {
    return fallback;
  }
}

function writeBoolPref(key: string, value: boolean): void {
  try {
    sessionStorage.setItem(key, value ? '1' : '0');
  } catch {
    /* ignore quota / private mode */
  }
}

function readClearedForSave(): string | null {
  try {
    return sessionStorage.getItem(HIDE_CLEARED_FOR_KEY);
  } catch {
    return null;
  }
}

function writeClearedForSave(saveKey: string): void {
  try {
    sessionStorage.setItem(HIDE_CLEARED_FOR_KEY, saveKey);
  } catch {
    /* ignore quota / private mode */
  }
}

interface Props {
  state: GameState;
  busy: boolean;
  turnPhase?: TurnPhase;
  streamingReveal?: StreamingRevealState | null;
  error: string | null;
  errorKind: import('@/game/types').ErrorKind | null;
  currentImage: string | null;
  bgImage: string | null;
  bgOpacity: number;
  showRolls: boolean;
  engineMode: EngineMode;
  diceAnimation: DiceAnimationMode;
  statVerbosity: StatVerbosity;
  voice: VoiceState;
  comicMode: boolean;
  narrativeMode?: boolean;
  artStylePreset: ArtStylePreset;
  comicLayout?: ComicLayoutMode;
  comicReadingDirection?: ComicReadingDirection;
  imagesGenerating?: number;
  canRewind: boolean;
  /** `typed` is true only for a line from the free-typing box (D-100); clicks leave it unset. */
  onSend: (input: string, typed?: boolean) => void;
  onDismissPendingRepair?: () => void;
  onToggleRolls: () => void;
  onRetry: () => void;
  onOpenApiSettings: () => void;
  onStartListening: () => void;
  onStopListening: () => void;
  onStopSpeaking: () => void;
  onRewind: () => void;
  onAcceptPendingTurn?: () => void;
  onDiscardPendingTurn?: () => void;
  onRerollPendingTurn?: () => void;
  onEditPendingNarrative?: (text: string) => void;
  onToggleComicMode: () => void;
  /** When true, comic/narrative/classic view cycling is disabled for the active session. */
  sessionPresentationLocked?: boolean;
  onAutoFight: () => void;
  onOpenCharacter: () => void;
  /** Opens CharacterWindow on the sheet tab (from System notice panel). */
  onOpenCharacterSheet?: (tab: 'sheet') => void;
  /** XP-D1 OPEN3 — clear Check System unread (free; no turn). */
  onOpenSystemNotices?: () => void;
  /** D-127: Yes / Check System / character sheet opened the existing stat-point picker. */
  statSpendPickerOpen?: boolean;
  onStatSpendPickerOpenChange?: (open: boolean) => void;
  onRetryPanelImage?: (entryId: string, panelIndex: number) => void;
  onRetryMemorableImage?: (entryId: string) => void;
  onUpdatePanelOverlay?: (entryId: string, panelIndex: number, edit: ComicOverlayEdit) => void;
  restoreDraft?: string | null;
  onRestoreDraftConsumed?: () => void;
  onAcceptBeautyOffer?: (entryId: string) => void;
  onDismissBeautyOffer?: (entryId: string) => void;
  contentMode?: string | null;
  /** When false (default), player typed lines are omitted from the story feed. */
  showPlayerLines?: boolean;
  /** Tabletop inn-book creation: a sheet from the builder page goes to the same confirm page as the chips. */
  onUseBuiltSheet?: (sheet: SavedSheet) => void;
  /** T10RECAP — session-only welcome-back lines from buildAwayRecap. */
  welcomeBackRecap?: string[] | null;
  onDismissWelcomeBack?: () => void;
}

export function CenterPanel({ state, busy, turnPhase = 'idle', streamingReveal = null, error, errorKind, currentImage, bgImage, bgOpacity, showRolls, engineMode, diceAnimation, statVerbosity, voice, comicMode, narrativeMode, artStylePreset, comicLayout = 'paged', comicReadingDirection = 'ltr', imagesGenerating = 0, canRewind, onSend, onDismissPendingRepair, onToggleRolls, onStartListening, onStopListening, onStopSpeaking, onRetry, onOpenApiSettings, onRewind, onAcceptPendingTurn, onDiscardPendingTurn, onRerollPendingTurn, onEditPendingNarrative, onToggleComicMode, sessionPresentationLocked = false, onAutoFight, onOpenCharacter, onOpenCharacterSheet, onOpenSystemNotices, statSpendPickerOpen = false, onStatSpendPickerOpenChange, onRetryPanelImage, onRetryMemorableImage, onUpdatePanelOverlay, restoreDraft, onRestoreDraftConsumed, onAcceptBeautyOffer, onDismissBeautyOffer, contentMode, showPlayerLines = false, onUseBuiltSheet, welcomeBackRecap = null, onDismissWelcomeBack }: Props) {
  const [input, setInput] = useState('');
  const [sttNoticeOpen, setSttNoticeOpen] = useState(false);
  const inbox = systemNoticeInboxOf(state);
  const [unreadSystemNotices, setUnreadSystemNotices] = useState(0);
  const [recentSystemNotices, setRecentSystemNotices] = useState<string[]>([]);
  const [systemNoticeOpen, setSystemNoticeOpen] = useState(false);
  const [statSpendAskDismissed, setStatSpendAskDismissed] = useState(false);
  const waitingStatPoints = unspentStatPoints(state);
  const prevWaitingStatPoints = useRef(waitingStatPoints);
  const lastCountedNoticeGmId = useRef<string | null>(null);
  const actionInputRef = useRef<HTMLTextAreaElement>(null);
  const onMicStart = () => {
    if (sttNoticeAccepted()) onStartListening();
    else setSttNoticeOpen(true);
  };
  const [builderOpen, setBuilderOpen] = useState(false);
  const creating = tabletopCreationPending(state);
  const statMethod = houseRulesOf(state).statMethod;
  const lastGmId = useMemo(() => [...state.log].reverse().find((e) => e.role === 'gm')?.id ?? null, [state.log]);
  const rollDisplay = useMemo(() => ({ mode: diceAnimation, newestEntryId: lastGmId }), [diceAnimation, lastGmId]);

  // XP-D1 OPEN3 — prefer engine inbox (survives housing-hidden XP); fall back to GM STATUS derive.
  useEffect(() => {
    setUnreadSystemNotices(0);
    setRecentSystemNotices([]);
    setSystemNoticeOpen(false);
    lastCountedNoticeGmId.current = null;
  }, [state.saveId]);

  useEffect(() => {
    if (!usesSystemNoticeChip(engineMode)) return;
    if (inbox.unread > 0 || inbox.lines.length) {
      setUnreadSystemNotices(inbox.unread);
      setRecentSystemNotices(inbox.lines);
      return;
    }
    const lastGm = [...state.log].reverse().find((e) => e.role === 'gm');
    if (!lastGm || lastGm.id === lastCountedNoticeGmId.current) return;
    lastCountedNoticeGmId.current = lastGm.id;
    const notices = deriveSystemNotifications(
      filterSystemLogForEngine(lastGm.systemLog ?? [], engineMode),
      engineMode,
    );
    if (!notices.length) return;
    setRecentSystemNotices((prev) => [...prev, ...notices].slice(-40));
    setUnreadSystemNotices((n) => n + notices.length);
  }, [state.log, engineMode, inbox.unread, inbox.lines]);

  const [diceRoll, setDiceRoll] = useState<string | null>(null);
  const [dismissedImage, setDismissedImage] = useState<string | null>(null);
  const [hideOptions, setHideOptions] = useState(() => readBoolPref(HIDE_OPTIONS_KEY));
  const [hideText, setHideText] = useState(() => readBoolPref(HIDE_TEXT_KEY));
  const userSetHideRef = useRef(false);
  const logRef = useRef<HTMLDivElement>(null);
  const isDnd = engineMode === 'dnd';
  const isPyoaChipsOnly = engineMode === 'pyoa' || state.engineMode === 'pyoa';
  const showRollsPanel = isDnd && showRolls && state.rolls.length > 0;
  const showSystemLog = statVerbosity !== 'minimal';
  const bothChromeHidden = hideOptions && hideText && !isPyoaChipsOnly;
  const turnUiBlocked = isTurnUiBlocked(busy, turnPhase, streamingReveal);
  const turnStatusMessage = busy ? turnPhaseStatusMessage(turnPhase) : null;

  const toggleHideOptions = () => {
    userSetHideRef.current = true;
    setHideOptions((prev) => {
      const next = !prev;
      writeBoolPref(HIDE_OPTIONS_KEY, next);
      return next;
    });
  };
  const toggleHideText = () => {
    userSetHideRef.current = true;
    setHideText((prev) => {
      const next = !prev;
      writeBoolPref(HIDE_TEXT_KEY, next);
      return next;
    });
  };

  // Once per New Game / save: clear stale Hide prefs so opening starts visible.
  // Never undo a tap the player already made (saveId flip used to re-clear).
  const hideClearedForSaveRef = useRef<string | null>(readClearedForSave());
  useEffect(() => {
    if (userSetHideRef.current) return;
    const est = state.openingEstablishment;
    if (!est || est.complete) return;
    const key = state.saveId;
    if (!key) return;
    const already = hideClearedForSaveRef.current === key || readClearedForSave() === key;
    if (already) {
      hideClearedForSaveRef.current = key;
      return;
    }
    hideClearedForSaveRef.current = key;
    writeClearedForSave(key);
    setHideText(false);
    setHideOptions(false);
    writeBoolPref(HIDE_TEXT_KEY, false);
    writeBoolPref(HIDE_OPTIONS_KEY, false);
  }, [state.saveId, state.openingEstablishment?.complete]);

  useEffect(() => {
    if (!isPyoaChipsOnly) return;
    setHideOptions(false);
    writeBoolPref(HIDE_OPTIONS_KEY, false);
  }, [isPyoaChipsOnly]);

  useEffect(() => {
    if (voice.transcript) setInput(voice.transcript);
  }, [voice.transcript]);

  // q64-DRAWGATE: apply blocked line only; ignore clearRestoreDraft identity churn.
  const restoreConsumedRef = useRef(onRestoreDraftConsumed);
  restoreConsumedRef.current = onRestoreDraftConsumed;
  const prevSaveIdRef = useRef(state.saveId);
  useEffect(() => {
    if (prevSaveIdRef.current === state.saveId) return;
    prevSaveIdRef.current = state.saveId;
    setInput('');
  }, [state.saveId]);
  useEffect(() => {
    if (restoreDraft == null) return;
    setInput(restoreDraft);
    restoreConsumedRef.current?.();
  }, [restoreDraft]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      scrollPlayLogToNewProse(logRef.current);
    }, 80);
    return () => window.clearTimeout(t);
  }, [state.log, state.pendingTurn, busy]);

  useEffect(() => {
    setStatSpendAskDismissed(false);
    onStatSpendPickerOpenChange?.(false);
  }, [state.saveId, onStatSpendPickerOpenChange]);

  useEffect(() => {
    if (waitingStatPoints <= 0) {
      setStatSpendAskDismissed(false);
      onStatSpendPickerOpenChange?.(false);
    } else if (waitingStatPoints > prevWaitingStatPoints.current) {
      setStatSpendAskDismissed(false);
      onStatSpendPickerOpenChange?.(false);
    }
    prevWaitingStatPoints.current = waitingStatPoints;
  }, [waitingStatPoints, onStatSpendPickerOpenChange]);

  useEffect(() => {
    if (!isDnd || diceAnimation === 'static' || !busy) return;
    // A waiting animation, not a result: the engine's check die.
    setDiceRoll('d20');
    const t = setTimeout(() => setDiceRoll(null), 900);
    return () => clearTimeout(t);
  }, [busy, isDnd, diceAnimation]);

  const handleSend = () => {
    if (isPyoaChipsOnly) return;
    if (!input.trim()) return;
    // q75r: never silently no-op on busy/pendingTurn — sendAction toasts / restores with feedback.
    onSend(input, true);
    setInput('');
  };

  const handleSpeakEntry = (entryId: string, text: string) => {
    voice.speak(text, { entryId, fromUserGesture: true });
  };

  return (
    <RollDisplayContext.Provider value={rollDisplay}>
    <div className="sgm-play-center relative flex min-h-0 flex-1 flex-col">
      {bgImage && (
        <div
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
          aria-hidden
        >
          <img
            src={bgImage}
            alt=""
            className="h-full w-full object-cover object-center"
            style={{ opacity: bgOpacity / 100 }}
          />
        </div>
      )}
      {welcomeBackRecap && welcomeBackRecap.length > 0 && onDismissWelcomeBack ? (
        <div className="relative z-20 shrink-0 px-3 pt-3 sm:px-6">
          <div className="mx-auto max-w-2xl">
            <WelcomeBackCard lines={welcomeBackRecap} onDismiss={onDismissWelcomeBack} />
          </div>
        </div>
      ) : null}
      {comicMode ? (
        <div className="sgm-play-story-panel relative z-10 min-h-0 flex-1 overflow-hidden">
            <ComicGrid
              log={state.log}
              lorebook={state.lorebook}
              busy={busy}
              diceAnimating={!!diceRoll}
              currentImage={currentImage}
              bgImage={bgImage}
              artStylePreset={artStylePreset}
              comicLayout={comicLayout}
              comicReadingDirection={comicReadingDirection}
              imagesGenerating={imagesGenerating}
              showPlayerLines={showPlayerLines}
              onRetryPanelImage={onRetryPanelImage}
              onRetryMemorableImage={onRetryMemorableImage}
              onUpdatePanelOverlay={onUpdatePanelOverlay}
            />
        </div>
      ) : narrativeMode ? (
        <div className="sgm-play-story-panel relative z-10 min-h-0 flex-1 overflow-hidden">
            <NarrativeView
              log={state.log}
              busy={busy}
              turnPhase={turnPhase}
              streamingReveal={streamingReveal}
              engineMode={engineMode}
              statVerbosity={statVerbosity}
              showPlayerLines={showPlayerLines}
              onAcceptBeautyOffer={onAcceptBeautyOffer}
              onDismissBeautyOffer={onDismissBeautyOffer}
              contentMode={contentMode}
              saveId={state.saveId}
              bibleId={state.campaignBibleId}
              ttsEnabled={voice.ttsEnabled}
              voiceSpeaking={voice.speaking}
              speakingEntryId={voice.speakingEntryId}
              onSpeakEntry={handleSpeakEntry}
              onStopSpeaking={onStopSpeaking}
            />
        </div>
      ) : (
        <div
          ref={logRef}
          className="sgm-play-story-panel relative z-10 min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 sm:px-6"
        >
          <div className="mx-auto max-w-2xl space-y-4">
            {/* ACC-1c: screen readers hear each new story beat; silent while read-aloud (TTS) is on. */}
            <div className="sr-only" role="status" aria-live={liveRegionPoliteness(voice.ttsEnabled)} aria-atomic="true">
              {proseForSpeech(state.log.filter((e) => e.role === 'gm').slice(-1)[0]?.content ?? '')}
            </div>
            {state.log.map((entry, index) => (
              shouldSkipDuplicatePlayerBubble(state.log, index)
                || (!showPlayerLines && entry.role === 'player') ? null : (
                <LogRow
                  key={entry.id}
                  entry={entry}
                  newestProse={entry.id === lastGmId}
                  lorebook={state.lorebook}
                  showSystemLog={showSystemLog}
                  statVerbosity={statVerbosity}
                  engineMode={engineMode}
                  showTurnAsk={shouldShowTurnAsk(state.log, index, turnUiBlocked)}
                  streamingReveal={streamingReveal}
                  onAcceptBeautyOffer={onAcceptBeautyOffer}
                  onDismissBeautyOffer={onDismissBeautyOffer}
                  onRetryMemorableImage={onRetryMemorableImage}
                  contentMode={contentMode}
                  saveId={state.saveId}
                  bibleId={state.campaignBibleId}
                  log={state.log}
                  ttsEnabled={voice.ttsEnabled}
                  voiceSpeaking={voice.speaking}
                  speakingEntryId={voice.speakingEntryId}
                  onSpeakEntry={handleSpeakEntry}
                  onStopSpeaking={onStopSpeaking}
                />
              )
            ))}
            {turnStatusMessage && (
              <div className="flex items-center gap-2 text-sm text-slate-500">
                <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-crimson-500" />
                {turnStatusMessage}
              </div>
            )}
            {busy && !turnStatusMessage && (
              <div className="flex items-center gap-2 text-sm text-slate-500">
                <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-crimson-500" />
                The world responds...
              </div>
            )}
            {diceRoll && (
              <div className="flex items-center justify-center py-4">
                <div className="sgm-dice-outcome flex h-16 w-16 items-center justify-center rounded-lg border border-crimson-700/40 bg-crimson-950/30 shadow-[0_0_24px_rgba(220,38,38,0.2)]">
                  <span className={diceAnimation === 'excited' ? `sgm-dice-roll-excited sgm-dice-fx-${liveDiceItem().diceSkin?.material ?? 'default'}` : 'sgm-dice-roll-normal'} style={{ display: 'inline-flex' }}>
                    <DicePreview die={20} size={40} />
                  </span>
                </div>
              </div>
            )}
            {voice.speaking && (
              <div className="flex items-center gap-2 rounded-lg border border-crimson-800/40 bg-crimson-950/20 px-3 py-2 text-sm text-crimson-300">
                <span className="flex h-4 items-end gap-0.5">
                  <span className="h-1.5 w-0.5 animate-[bounce_0.4s_ease-in-out_infinite] rounded-full bg-crimson-400" style={{ animationDelay: '0ms' }} />
                  <span className="h-3 w-0.5 animate-[bounce_0.5s_ease-in-out_infinite] rounded-full bg-crimson-400" style={{ animationDelay: '80ms' }} />
                  <span className="h-2 w-0.5 animate-[bounce_0.6s_ease-in-out_infinite] rounded-full bg-crimson-400" style={{ animationDelay: '160ms' }} />
                </span>
                <Volume2 size={14} />
                <span className="flex-1">GM is narrating...</span>
                <button onClick={onStopSpeaking} className="rounded-md p-1 text-crimson-400 hover:bg-crimson-900/40 transition-colors">
                  <Square size={12} />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {currentImage && !comicMode && currentImage !== dismissedImage && (
        <div className="border-t border-slate-800 px-3 py-2 sm:px-6">
          <div className="relative mx-auto max-w-2xl">
            <img src={currentImage} alt="Cinematic scene" className="max-h-48 w-full rounded-lg object-cover" />
            <button onClick={() => setDismissedImage(currentImage)} aria-label="Hide picture" className="absolute right-2 top-2 rounded-full bg-black/60 p-1 text-slate-300 hover:text-white">
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {showRollsPanel && (
        <div className="max-h-32 overflow-y-auto border-t border-slate-800 bg-slate-950/80 px-3 py-2 sm:px-6">
          <div className="mx-auto max-w-2xl space-y-1">
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Raw Roll History</div>
            {state.rolls.slice(-12).reverse().map(r => (
              <pre key={r.id} className="whitespace-pre-wrap font-mono text-[10px] text-slate-400">{r.raw}</pre>
            ))}
          </div>
        </div>
      )}

      {error && errorKind && (
        <div className="border-t border-amber-900/50 bg-amber-950/30 px-3 py-2.5 sm:px-6">
          <div className="mx-auto flex max-w-2xl items-center gap-2">
            <AlertTriangle size={14} className="shrink-0 text-amber-400" />
            <span className="flex-1 text-xs text-amber-200/90">
              {errorKind === 'rate-limit'
                ? 'Rate limit reached after automatic retries. Wait a minute, then retry.'
                : errorKind === 'network'
                  ? 'Network error — check your connection and retry.'
                  : error}
            </span>
            <button
              onClick={onRetry}
              className="flex items-center gap-1 rounded-md border border-amber-700/50 bg-amber-900/30 px-2 py-1 text-[11px] text-amber-200 hover:bg-amber-800/40 transition-colors"
            >
              <RefreshCw size={12} />
              Retry
            </button>
            <button
              onClick={onOpenApiSettings}
              className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/60 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800 transition-colors"
            >
              <SettingsIcon size={12} />
              Settings
            </button>
            <button
              onClick={() => logger.downloadLog()}
              title="Download debug log"
              className="flex items-center gap-1 rounded-md border border-slate-700/60 bg-slate-800/30 px-2 py-1 text-[11px] text-slate-400 hover:bg-slate-800/50 transition-colors"
            >
              <FileDown size={12} />
              Log
            </button>
          </div>
        </div>
      )}

      <div className="sgm-play-input-footer relative z-50 shrink-0 px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-3">
        <div className="mx-auto max-w-2xl">
          {state.pendingTurn && onAcceptPendingTurn && onDiscardPendingTurn && onRerollPendingTurn && onEditPendingNarrative && (
            <TurnConfirmBar
              pending={state.pendingTurn}
              busy={busy}
              onAccept={onAcceptPendingTurn}
              onDiscard={onDiscardPendingTurn}
              onReroll={onRerollPendingTurn}
              onEditNarrative={onEditPendingNarrative}
            />
          )}

          {creating && onUseBuiltSheet && (
            <div className="mb-2 flex items-center gap-2 text-xs">
              <button type="button" onClick={() => setBuilderOpen(true)} disabled={busy} className="sgm-sheet-btn px-3 py-1.5" data-testid="open-character-builder">
                Open the character builder
              </button>
              <span className="text-slate-500">or pick from the inn book below.</span>
            </div>
          )}
          {builderOpen && creating && onUseBuiltSheet && (
            <CharacterBuilderPanel
              fixedMethod={statMethod === 'choose' ? null : statMethod}
              saveDice={creationRng(state)}
              onUse={(sheet) => {
                setBuilderOpen(false);
                onUseBuiltSheet(sheet);
              }}
              onClose={() => setBuilderOpen(false)}
            />
          )}

          {state.pendingRepair && (
            <RepairBanner
              pending={state.pendingRepair}
              busy={busy}
              // D-100: a pick that clarifies the player's own typed line resends that line as typed.
              onPick={(opt) => onSend(opt, (state.pendingRepair?.situation as string | undefined) !== 'unsupported')}
              onDismiss={onDismissPendingRepair}
            />
          )}

          <div className="mb-1.5 flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleHideOptions}
              aria-pressed={hideOptions}
              aria-label={hideOptions ? 'Show options' : 'Hide options'}
              title={hideOptions ? 'Show choice buttons' : 'Hide choice buttons'}
              className={`flex min-h-[40px] items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                hideOptions
                  ? 'border-crimson-700/50 bg-crimson-950/40 text-crimson-300'
                  : 'border-slate-700 bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
              }`}
            >
              {hideOptions ? <Eye size={14} /> : <EyeOff size={14} />}
              <List size={14} className="opacity-70" />
              <span>{hideOptions ? 'Show options' : 'Hide options'}</span>
            </button>
            {isPyoaChipsOnly ? null : (
            <button
              type="button"
              onClick={toggleHideText}
              aria-pressed={hideText}
              aria-label={hideText ? 'Show text' : 'Hide text'}
              title={hideText ? 'Show the action box' : 'Hide the action box'}
              className={`flex min-h-[40px] items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                hideText
                  ? 'border-crimson-700/50 bg-crimson-950/40 text-crimson-300'
                  : 'border-slate-700 bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
              }`}
            >
              {hideText ? <Eye size={14} /> : <EyeOff size={14} />}
              <Type size={14} className="opacity-70" />
              <span>{hideText ? 'Show text' : 'Hide text'}</span>
            </button>
            )}
            {usesSystemNoticeChip(engineMode) && (
              <CheckSystemChip
                engineMode={engineMode}
                unread={unreadSystemNotices}
                onOpen={() => {
                  setSystemNoticeOpen(true);
                  setUnreadSystemNotices(0);
                  onOpenSystemNotices?.();
                }}
              />
            )}
            {bothChromeHidden && (
              <span className="ml-auto text-[10px] uppercase tracking-wider text-slate-600">
                More room for story
              </span>
            )}
          </div>

          <LooseItemsBar state={state} busy={busy || !!state.pendingTurn} onPickUp={onSend} />

          {state.playPhase !== 'ended' && state.playPhase !== 'down' && (
          <ActionBar
            state={state}
            busy={busy || !!state.pendingTurn}
            statSpendPickerOpen={statSpendPickerOpen}
            statSpendAskDismissed={statSpendAskDismissed}
            onStatSpendYes={() => onStatSpendPickerOpenChange?.(true)}
            onStatSpendNo={() => {
              setStatSpendAskDismissed(true);
              onStatSpendPickerOpenChange?.(false);
            }}
            onAction={(action) => {
              // Name-cover Give focuses the existing free-text box (same ref as STT); no send / GM line.
              if (
                state.openingEstablishment?.pending?.[0]?.kind === 'name'
                && isGiveNameCoverChip(action)
              ) {
                actionInputRef.current?.focus();
                return;
              }
              onSend(action);
            }}
            engineMode={engineMode}
            hidden={hideOptions}
          />
          )}
          {state.playPhase === 'down' && (
            <p className="mb-2 rounded-lg border border-rose-900/50 bg-rose-950/30 px-3 py-2 text-sm text-rose-200">
              You are down. Rest, recover, or seek aid before acting again.
            </p>
          )}
          {state.activeEncounter && (
            <div className="mb-2">
              <EnemyTargetFrame encounter={state.activeEncounter} foes={state.roundCombat?.foes} />
            </div>
          )}
          <div className="mb-2 flex flex-wrap items-center gap-1 text-slate-500">
            <button onClick={onOpenCharacter} title="Inventory & character" className="flex items-center gap-1 rounded-md px-2 py-1.5 text-[11px] transition-colors hover:bg-slate-800 hover:text-slate-300">
              <Backpack size={15} />
              <span className="hidden sm:inline">Inventory</span>
            </button>
            <button
              onClick={onToggleComicMode}
              disabled={sessionPresentationLocked}
              title={
                sessionPresentationLocked
                  ? 'Presentation locked for this session (chosen at New Game)'
                  : narrativeMode
                    ? 'Narrative view'
                    : comicMode
                      ? 'Comic grid view'
                      : 'Classic log view'
              }
              className={`rounded-md p-1.5 transition-colors ${
                sessionPresentationLocked
                  ? 'cursor-not-allowed opacity-40'
                  : comicMode || narrativeMode
                    ? 'bg-slate-800 text-crimson-400'
                    : 'hover:bg-slate-800 hover:text-slate-300'
              }`}
            >
              {narrativeMode ? <BookOpen size={15} /> : comicMode ? <LayoutGrid size={15} /> : <MessageSquare size={15} />}
            </button>
            <RewindBar canRewind={canRewind} onRewind={onRewind} />
            {state.activeEncounter && modeProfile(engineMode).autoFight && (
              <button onClick={onAutoFight} disabled={busy} title="Auto-resolve combat" className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${busy ? 'bg-slate-800 text-slate-500' : 'border border-crimson-700/40 bg-crimson-950/30 text-crimson-400 hover:bg-crimson-900/40'}`}>
                <Swords size={13} />
                <span className="hidden xs:inline">Auto-Fight</span>
              </button>
            )}
            {isDnd && (
              <button onClick={onToggleRolls} title="Toggle roll history" className={`rounded-md p-1.5 transition-colors ${showRolls ? 'bg-slate-800 text-crimson-400' : 'hover:bg-slate-800 hover:text-slate-300'}`}>
                <Dice5 size={15} />
              </button>
            )}
          </div>
          {sttNoticeOpen && (
            <div role="dialog" aria-label="Voice input notice" className="mb-2 rounded-lg border border-slate-700 bg-slate-900 p-3 text-sm text-slate-200">
              <p className="font-semibold">{STT_NOTICE_TITLE}</p>
              <p className="mt-1 text-slate-400">{STT_NOTICE_BODY}</p>
              <div className="mt-2 flex gap-2">
                <button
                  className="min-h-[44px] rounded-md border border-crimson-500 px-3 text-crimson-300 hover:bg-crimson-950/50"
                  onClick={() => { acceptSttNotice(); setSttNoticeOpen(false); onStartListening(); }}
                >
                  Use voice
                </button>
                <button
                  className="min-h-[44px] rounded-md border border-slate-700 px-3 text-slate-300 hover:bg-slate-800"
                  onClick={() => { setSttNoticeOpen(false); actionInputRef.current?.focus(); }}
                >
                  Type instead
                </button>
              </div>
            </div>
          )}
          {!hideText && !isPyoaChipsOnly && (
          <div className="flex gap-2">
            {voice.sttSupported && (
              <button
                onClick={voice.listening ? onStopListening : onMicStart}
                disabled={turnUiBlocked}
                title={voice.listening ? 'Stop listening' : 'Speak your action'}
                className={`flex shrink-0 items-center justify-center rounded-lg border px-3 transition-all disabled:cursor-not-allowed disabled:opacity-40 ${
                  voice.listening
                    ? 'border-crimson-500 bg-crimson-950/50 text-crimson-400'
                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
              >
                {voice.listening ? (
                  <span className="flex items-center gap-1.5">
                    <span className="flex h-4 items-end gap-0.5">
                      <span className="h-1.5 w-0.5 animate-[bounce_0.4s_ease-in-out_infinite] rounded-full bg-crimson-400" style={{ animationDelay: '0ms' }} />
                      <span className="h-3 w-0.5 animate-[bounce_0.5s_ease-in-out_infinite] rounded-full bg-crimson-400" style={{ animationDelay: '80ms' }} />
                      <span className="h-2 w-0.5 animate-[bounce_0.6s_ease-in-out_infinite] rounded-full bg-crimson-400" style={{ animationDelay: '160ms' }} />
                    </span>
                    <Square size={14} />
                  </span>
                ) : (
                  <Mic size={18} />
                )}
              </button>
            )}
            <textarea
              ref={actionInputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              disabled={turnUiBlocked}
              placeholder={voice.listening ? 'Listening...' : 'What do you do?'}
              rows={2}
              aria-label="Player action input"
              className="min-w-0 flex-1 resize-none rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-crimson-500 focus:outline-none focus:ring-1 focus:ring-crimson-500 disabled:opacity-50"
            />
            <button
              onClick={handleSend}
              disabled={turnUiBlocked || !input.trim()}
              className="flex shrink-0 items-center justify-center rounded-lg bg-crimson-600 px-4 text-white transition-colors hover:bg-crimson-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Send size={18} />
            </button>
          </div>
          )}
        </div>
      </div>
      {usesSystemNoticeChip(engineMode) && (
        <SystemNoticeWindow
          open={systemNoticeOpen}
          lines={recentSystemNotices}
          engineMode={engineMode}
          onClose={() => setSystemNoticeOpen(false)}
          onOpenCharacterSheet={() => {
            if (onOpenCharacterSheet) onOpenCharacterSheet('sheet');
            else onOpenCharacter();
          }}
          unspentStatPoints={waitingStatPoints}
          onSpendStatPoints={() => {
            setSystemNoticeOpen(false);
            setStatSpendAskDismissed(false);
            onStatSpendPickerOpenChange?.(true);
          }}
        />
      )}
    </div>
    </RollDisplayContext.Provider>
  );
}

function LogRow({ entry, lorebook, showSystemLog, statVerbosity, engineMode, showTurnAsk, streamingReveal, onAcceptBeautyOffer, onDismissBeautyOffer, onRetryMemorableImage, contentMode, saveId, bibleId, log, ttsEnabled = false, voiceSpeaking = false, speakingEntryId = null, onSpeakEntry, onStopSpeaking, newestProse = false }: { entry: LogEntry; lorebook?: LoreCard[]; showSystemLog: boolean; statVerbosity: StatVerbosity; engineMode: EngineMode; showTurnAsk: boolean; streamingReveal?: StreamingRevealState | null; onAcceptBeautyOffer?: (entryId: string) => void; onDismissBeautyOffer?: (entryId: string) => void; onRetryMemorableImage?: (entryId: string) => void; contentMode?: string | null; saveId?: string | null; bibleId?: string | null; log?: LogEntry[]; ttsEnabled?: boolean; voiceSpeaking?: boolean; speakingEntryId?: string | null; onSpeakEntry?: (entryId: string, text: string) => void; onStopSpeaking?: () => void; newestProse?: boolean }) {
  const { text: displayContent, isRevealing } = resolveRevealContent(entry.id, entry.content, streamingReveal);
  // Classic memorable plate: a rare, GM-flagged full-page illustration — rendered large and
  // distinct from the routine text log, instead of only surfacing via the small image strip.
  if (entry.entryKind === 'milestone') {
    const image = entry.imageUrls?.[0];
    const plate = splashPlateLabel(entry);
    const failed = !image && (entry.imageStatus === 'error' || entry.imageStatus === 'failed');
    return (
      <MemorablePlateChrome
        entryId={entry.id}
        turn={entry.turn}
        title={plate}
        imageUrl={image}
        status={failed ? 'failed' : image ? 'ready' : (entry.imageStatus ?? 'pending')}
        failMessage={splashUnavailableLine(entry)}
        enableZoom
        onRetry={
          onRetryMemorableImage && entry.splashImagePrompt
            ? () => onRetryMemorableImage(entry.id)
            : undefined
        }
        caption={
          <>
            <FormattedText content={entry.content} lorebook={lorebook} />
            <LitrpgSystemWindowPanel window={entry.systemWindow} />
          </>
        }
      />
    );
  }

  if (entry.mediaKind === 'video') {
    return (
      <div data-entry-id={entry.id} data-turn={entry.turn} data-panel-kind="loot-video" className="flex justify-center">
        <div className="w-full max-w-md space-y-2">
          <div className="flex justify-center">
            <span className="rounded-full border border-fuchsia-500/60 bg-fuchsia-950/40 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-fuchsia-300">
              <SgmIcon name="gems" size={11} className="mr-1" />Legendary Drop{entry.lootItemName ? `: ${entry.lootItemName}` : ''}
            </span>
          </div>
          <div className="overflow-hidden rounded-xl border-2 border-fuchsia-600/50 bg-slate-950 shadow-xl shadow-black/50">
            {entry.videoUrl ? (
              <video src={entry.videoUrl} controls autoPlay loop muted className="block max-h-[50vh] w-full object-contain" />
            ) : (
              <div className="flex min-h-[160px] items-center justify-center text-xs text-slate-500">
                {entry.imageStatus === 'error' ? 'Loot video unavailable' : 'Rendering legendary loot video…'}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (entry.role === 'player') {
    return (
      <div className="flex justify-end">
        <div className="sgm-prose-face max-w-[85%] rounded-lg rounded-br-sm border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-slate-200">
          {entry.content}
          {onSpeakEntry && onStopSpeaking && (
            <BubbleSpeakControl
              visible={ttsEnabled}
              entryId={entry.id}
              text={entry.content}
              speaking={voiceSpeaking}
              speakingEntryId={speakingEntryId}
              onPlay={onSpeakEntry}
              onStop={onStopSpeaking}
            />
          )}
        </div>
      </div>
    );
  }
  if (entry.role === 'system') {
    if (entry.content.includes('\n')) {
      return (
        <div className="mx-auto max-w-2xl whitespace-pre-line rounded-md border border-slate-700/70 bg-slate-900/50 px-3 py-2 text-left text-xs leading-relaxed text-slate-300">
          {entry.content}
        </div>
      );
    }
    return (
      <div className="text-center text-xs text-slate-500">{entry.content}</div>
    );
  }
  if (!hasRealGmStory(entry) && !showTurnAsk) {
    return null;
  }
  return (
    <div className="space-y-1.5">
      {hasRealGmStory(entry) && (
        <div className="sgm-prose-face rounded-lg border border-slate-700/80 bg-slate-950/92 px-4 py-3 shadow-lg shadow-black/40 backdrop-blur-sm" data-sgm-new-prose={newestProse ? 'true' : undefined}>
          <FormattedText content={displayContent} lorebook={lorebook} />
          <LitrpgSystemWindowPanel window={entry.systemWindow} />
          {isRevealing && (
            <span className="ml-0.5 inline-block h-3.5 w-0.5 animate-pulse bg-crimson-400/70 align-text-bottom" aria-hidden />
          )}
          {onSpeakEntry && onStopSpeaking && (
            <BubbleSpeakControl
              visible={ttsEnabled && !isRevealing}
              entryId={entry.id}
              text={entry.content}
              speaking={voiceSpeaking}
              speakingEntryId={speakingEntryId}
              onPlay={onSpeakEntry}
              onStop={onStopSpeaking}
            />
          )}
        </div>
      )}
      {hasRealGmStory(entry) && showSystemLog && (() => {
        const lines = collapseNotificationStatus(
          presentSystemNotices(
            statusLinesForVerbosity(filterSystemLogForEngine(entry.systemLog ?? [], engineMode), statVerbosity),
            engineMode,
          ),
          engineMode,
        );
        return lines.length > 0 ? (
          <SystemLogPanel lines={lines} verbosity="detailed" entryId={entry.id} rollHint={entry.rollHint} />
        ) : null;
      })()}
      {saveId && hasRealGmStory(entry) && !isRevealing && (
        <GmResponseFeedback
          saveId={saveId}
          turnNumber={entry.turn}
          logEntryId={entry.id}
          gmStory={displayContent}
          playerAction={(log ?? []).slice(0, (log ?? []).findIndex((e) => e.id === entry.id)).reverse().find((e) => e.role === 'player')?.content}
          gameMode={engineMode}
          bibleId={bibleId}
          writerIssues={entry.writerIssues}
          writerUsage={entry.writerUsage}
        />
      )}
      <BeautyMomentOfferLink
        offer={entry.beautyOffer}
        contentMode={contentMode}
        onAccept={onAcceptBeautyOffer ? () => onAcceptBeautyOffer(entry.id) : undefined}
        onDismiss={onDismissBeautyOffer ? () => onDismissBeautyOffer(entry.id) : undefined}
      />
      {showTurnAsk && <TurnAskLine />}
    </div>
  );
}

function TurnAskLine() {
  return (
    <p className="px-1 pt-1 text-sm font-medium text-slate-200">{TURN_ASK}</p>
  );
}

function RepairBanner({
  pending,
  busy,
  onPick,
  onDismiss,
}: {
  pending: PendingRepair;
  busy: boolean;
  onPick: (input: string) => void;
  onDismiss?: () => void;
}) {
  const options = pending.options.slice(0, 2);
  return (
    <div
      className="mb-2 rounded-lg border border-amber-700/40 bg-amber-950/30 px-3 py-2.5"
      role="region"
      aria-label="Clarify your action"
    >
      <p className="text-xs leading-relaxed text-amber-100/90">{stripRepairMarkdown(pending.message)}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.length >= 2
          && options.map((opt) => (
            <button
              key={opt}
              type="button"
              disabled={busy}
              onClick={() => onPick(opt)}
              className="rounded-md border border-amber-600/50 bg-amber-900/40 px-3 py-1.5 text-[11px] font-medium text-amber-100 transition-colors hover:bg-amber-800/50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {opt}
            </button>
          ))}
        {onDismiss && (
          <button
            type="button"
            disabled={busy}
            onClick={onDismiss}
            className="rounded-md border border-slate-600/60 bg-slate-900/50 px-3 py-1.5 text-[11px] font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Cancel clarification
          </button>
        )}
      </div>
    </div>
  );
}

function SystemLogPanel({
  lines,
  verbosity,
  entryId,
  rollHint,
}: {
  lines: string[];
  verbosity: StatVerbosity;
  entryId: string;
  rollHint?: LogEntry['rollHint'];
}) {
  const filtered = useMemo(() => statusLinesForVerbosity(lines, verbosity), [lines, verbosity]);

  if (filtered.length === 0 && !rollHint) return null;

  return (
    <div className="sgm-status-panel ml-4 mt-2 max-w-lg rounded-lg border border-l-4 px-3 py-2 shadow-inner">
      <div className="sgm-status-head mb-1 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.18em]">
        <Terminal size={10} /> Status
        <span className="font-sans normal-case tracking-normal text-[9px] opacity-70">Turn results</span>
      </div>
      <div className="space-y-0.5">
        {filtered.map((line, i) => (
          <div key={i} className="sgm-status-line font-mono text-[11px]">
            <RollLine line={line} entryId={entryId} />
          </div>
        ))}
        {rollHint ? <RollHintLine hint={rollHint} /> : null}
      </div>
    </div>
  );
}
