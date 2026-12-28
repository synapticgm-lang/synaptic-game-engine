import { shouldUseComicGrid } from '@/game/comicImagePrompt';
import { promiseViews, questTargetViews } from '@/game/questView';
import { worldMapLayoutFor } from '@/game/worldMapLayout';
import { selectMapSkin } from '@/game/mapSkin';
import { visibleJournalQuests } from '@/game/questPlay';
import { isExplorableDungeon } from '@/game/placeAuthority';
import { isAloneArrivalOpening } from '@/game/openingEstablishment';
import { peopleHere } from '@/game/chipLegality';
import { useGame } from '@/game/useGame';
import { useBgImage } from '@/game/useBgImage';
import { applySettingsCosmetics, applyUiModeLayer } from '@/game/uiTheme';
import { canOpenMerchant } from '@/game/merchant';
import { applyAccessibilityToDocument } from '@/game/accessibility';
import { ensureTestCosmeticUnlock } from '@/game/cosmeticEntitlements';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { Hud } from '@/components/Hud';
import { LeftDrawer } from '@/components/LeftDrawer';
import { RightDrawer } from '@/components/RightDrawer';
import { CenterPanel } from '@/components/CenterPanel';
import { WelcomeModal } from '@/components/WelcomeModal';
import { ToastStack } from '@/components/ToastStack';
import { MainMenu } from '@/components/MainMenu';
import { SetupScreen } from '@/components/SetupScreen';
import { LoadingOverlay, ErrorModal } from '@/components/EngineOverlay';
import { BootSplash, AuthOverlay, WelcomeSplash } from '@/components/BootScreens';
import { AutoFightWarningModal } from '@/components/AutoFightWarningModal';
import { AutoFightTipModal, isAutoFightTipDismissed } from '@/components/AutoFightTipModal';
import { ShowPlayerLinesTipModal, isShowPlayerLinesTipDismissed } from '@/components/ShowPlayerLinesTipModal';
import { DiceTrayToolbar } from '@/components/qol/DiceTrayToolbar';
import { modeProfile } from '@/game/rules/modeProfile';
import { EpitaphBar } from '@/components/qol/EpitaphBar';
import { MainQuestCompleteModal } from '@/components/qol/MainQuestCompleteModal';
import { mainQuestEndPrompt } from '@/game/mainQuestEnd';
import { exportSessionToPdf, downloadPdf } from '@/services/pdfExportService';
import { LazyChunkBoundary, isChunkLoadError, safeLazy } from '@/utils/safeLazy';

const SettingsModal = safeLazy(() => import('@/components/SettingsModal').then(m => ({ default: m.SettingsModal })));
const ApiSetupModal = safeLazy(() => import('@/components/ApiSetupModal').then(m => ({ default: m.ApiSetupModal })));
const NewGameModal = safeLazy(() => import('@/components/NewGameModal').then(m => ({ default: m.NewGameModal })));
const QuestLogModal = safeLazy(() => import('@/components/QuestLogModal').then(m => ({ default: m.QuestLogModal })));
const WorldMapModal = safeLazy(() => import('@/components/WorldMapModal').then(m => ({ default: m.WorldMapModal })));
const TownMapModal = safeLazy(() => import('@/components/TownMapModal').then(m => ({ default: m.TownMapModal })));
const DungeonMapModal = safeLazy(() => import('@/components/DungeonMapModal').then(m => ({ default: m.DungeonMapModal })));
const DebugModal = safeLazy(() => import('@/components/DebugModal').then(m => ({ default: m.DebugModal })));
const GMLibrary = safeLazy(() => import('@/components/GMLibrary').then(m => ({ default: m.GMLibrary })));
const CharacterWindow = safeLazy(() => import('@/components/CharacterWindow').then(m => ({ default: m.CharacterWindow })));
const MerchantWindow = safeLazy(() => import('@/components/MerchantWindow').then(m => ({ default: m.MerchantWindow })));
const QuestUnlockModal = safeLazy(() => import('@/components/QuestUnlockModal').then(m => ({ default: m.QuestUnlockModal })));
const QuestFailModal = safeLazy(() => import('@/components/QuestFailModal').then(m => ({ default: m.QuestFailModal })));
const OutOfTurnsAdOffer = safeLazy(() => import('@/components/OutOfTurnsAdOffer').then(m => ({ default: m.OutOfTurnsAdOffer })));
const OutOfMemorableAdOffer = safeLazy(() => import('@/components/OutOfMemorableAdOffer').then(m => ({ default: m.OutOfMemorableAdOffer })));

export default function App() {
  const game = useGame();
  const bgImage = useBgImage(game.state, game.settings);
  const [elapsed, setElapsed] = useState(0);
  const [userInGame, setUserInGame] = useState(false);
  const [showQuestLog, setShowQuestLog] = useState(false);
  const [showWorldMap, setShowWorldMap] = useState(false);
  const [townMapId, setTownMapId] = useState<string | null>(null);
  const [showMapModal, setShowMapModal] = useState(false);
  const [showDebug, setShowDebug] = useState(false);
  const [showGMLibrary, setShowGMLibrary] = useState(false);
  const [libraryBibleId, setLibraryBibleId] = useState<string | undefined>(undefined);
  const [showAutoFightTip, setShowAutoFightTip] = useState(false);
  const [showPlayerLinesTip, setShowPlayerLinesTip] = useState(false);
  const [characterInitialTab, setCharacterInitialTab] = useState<'character' | 'sheet'>('character');
  const [statSpendPickerOpen, setStatSpendPickerOpen] = useState(false);
  const onStatSpendPickerOpenChange = useCallback((open: boolean) => {
    setStatSpendPickerOpen(open);
  }, []);

  useEffect(() => {
    if (!game.showLoadingOverlay) { setElapsed(0); return; }
    const start = Date.now();
    const interval = setInterval(() => setElapsed(Date.now() - start), 100);
    return () => clearInterval(interval);
  }, [game.showLoadingOverlay]);

  useEffect(() => {
    ensureTestCosmeticUnlock();
  }, []);

  useEffect(() => {
    // UI-10: mode trim and Kid Mode layer ride on the equipped theme.
    applyUiModeLayer({ engineMode: game.state?.engineMode, contentMode: game.settings.contentMode });
    applySettingsCosmetics(game.settings);
  }, [
    game.settings.uiThemeId,
    game.settings.fontPackId,
    game.settings.diceCosmeticId,
    game.settings.turnFrameCosmeticId,
    game.settings.systemWindowCosmeticId,
    game.settings.contentMode,
    game.state?.engineMode,
  ]);

  // ACC-1: text size, contrast, motion and font are applied once, centrally, on <html>.
  useEffect(() => {
    applyAccessibilityToDocument(game.settings);
  }, [game.settings]);

  // Tip once per device after opening covers — never over the first name ask.
  useEffect(() => {
    if (!userInGame || !game.state) return;
    if (isAutoFightTipDismissed()) return;
    if (!modeProfile(game.state.engineMode).autoFight) return;
    if (game.state.openingEstablishment && !game.state.openingEstablishment.complete) return;
    const t = window.setTimeout(() => setShowAutoFightTip(true), 600);
    return () => window.clearTimeout(t);
  }, [
    userInGame,
    game.state?.saveId,
    game.state?.engineMode,
    game.state?.openingEstablishment?.complete,
  ]);

  // One-time tip on the first turn: player lines are hidden by default.
  useEffect(() => {
    if (!userInGame || !game.state) return;
    if (isShowPlayerLinesTipDismissed()) return;
    if (game.state.openingEstablishment && !game.state.openingEstablishment.complete) return;
    if ((game.state.turn ?? 0) < 1) return;
    const t = window.setTimeout(() => setShowPlayerLinesTip(true), 700);
    return () => window.clearTimeout(t);
  }, [
    userInGame,
    game.state?.saveId,
    game.state?.turn,
    game.state?.openingEstablishment?.complete,
  ]);

  const hasSave = !!game.localSlot || !!game.cloudSlot;
  const shouldAutoResume = game.settings.postLoginBehavior === 'AUTO_RESUME' && hasSave;
  const saveManagement = {
    localSlot: game.localSlot,
    cloudSlots: game.cloudSlots,
    currentSaveId: game.state?.saveId ?? game.localSlot?.saveId ?? null,
    onDeleteSave: game.deleteSavedGame,
    onDeleteExtraSaves: game.deleteExtraSaves,
    onDeleteAllSaves: game.deleteAllSaves,
    onExport: game.handleExport,
    onDownloadTranscript: game.handleDownloadTranscript,
    onImport: game.handleImport,
  };

  // Auto-resume logic
  useEffect(() => {
    if (shouldAutoResume && !userInGame && game.bootPhase === 'hub') {
      setUserInGame(true);
      if (!game.state) game.continueGame();
    }
  }, [shouldAutoResume, userInGame, game.bootPhase, game.state, game]);

  if (game.bootPhase === 'welcome') {
    return (
      <>
        <WelcomeSplash onTap={game.handleWelcomeTap} />
        <ToastStack toasts={game.toasts} onDismiss={game.dismissToast} />
      </>
    );
  }

  const signedInGoogle = !!game.googleUser && !game.googleUser.isGuest;

  if (game.bootPhase === 'auth' || (!signedInGoogle && game.bootPhase !== 'welcome' && game.bootPhase !== 'syncing')) {
    return (
      <>
        <BootSplash phase="syncing" />
        <AuthOverlay onSignIn={game.handleBootSignIn} onToast={game.addToast} />
        <ToastStack toasts={game.toasts} onDismiss={game.dismissToast} />
      </>
    );
  }

  if (game.bootPhase === 'setup') {
    return (
      <>
        <SetupScreen
          initialContentMode={game.settings.contentMode}
          onComplete={game.handleSetupComplete}
        />
        <ToastStack toasts={game.toasts} onDismiss={game.dismissToast} />
      </>
    );
  }

  // If set to Main Menu, stay on MainMenu until explicit user action
  if (!userInGame && !shouldAutoResume) {
    return (
      <>
        <MainMenu
          hasSave={hasSave}
          localSlot={game.localSlot}
          cloudSlot={game.cloudSlot}
          googleSignedIn={!!game.googleUser && !game.googleUser.isGuest}
          googleEmail={game.googleUser?.email ?? undefined}
          isGuest={!!game.googleUser?.isGuest}
          settings={game.settings}
          onContinue={() => {
            setUserInGame(true);
            game.continueGame();
          }}
          onNewGame={() => {
            setLibraryBibleId(undefined);
            game.setShowNewGame(true);
          }}
          onSettings={() => game.setShowSettings(true)}
          onOpenLibrary={() => setShowGMLibrary(true)}
          onSaveCosmetics={(patch) => game.updateSettings({ ...game.settings, ...patch })}
        />
        {game.showSettings && (
          <Suspense fallback={null}>
            <SettingsModal
              settings={game.settings}
              storyName={game.localSlot?.storyName ?? ''}
              onSave={game.updateSettings}
            onSaveCustomTabletopRules={game.updateCustomTabletopRules}
            onMemorableEnabledMidCampaign={() => {
              game.addToast(
                'Memorable pictures on. The next book-worthy beat uses 1 of your weekly splashes.',
                'info',
              );
            }}
              onStoryNameChange={game.updateStoryName}
              onSetContentMode={game.setContentMode}
              onVerifyPin={game.verifyContentPin}
              {...saveManagement}
              supportUserId={game.googleUser && !game.googleUser.isGuest ? game.googleUser.id ?? null : null}
              googleSignedIn={!!game.googleUser && !game.googleUser.isGuest}
              accountEmail={game.googleUser && !game.googleUser.isGuest ? game.googleUser.email ?? null : null}
              onClose={() => game.setShowSettings(false)}
            />
          </Suspense>
        )}
        {game.showNewGame && (
          <Suspense fallback={null}>
            <NewGameModal
              contentMode={game.settings.contentMode}
              settings={game.settings}
              onSettingsChange={game.updateSettings}
              onStart={(...args) => {
                setUserInGame(true);
                game.startNewGame(...args);
              }}
              onClose={() => {
                setLibraryBibleId(undefined);
                game.setShowNewGame(false);
              }}
              initialBibleId={libraryBibleId}
            />
          </Suspense>
        )}
        <Suspense fallback={null}>
          <GMLibrary
            open={showGMLibrary}
            contentMode={game.settings.contentMode}
            onClose={() => setShowGMLibrary(false)}
            onSelectCampaign={(_archetype, _engineMode, bibleId) => {
              if (bibleId) {
                setLibraryBibleId(bibleId);
                game.setShowNewGame(true);
              }
              setShowGMLibrary(false);
            }}
          />
        </Suspense>
        <ToastStack toasts={game.toasts} onDismiss={game.dismissToast} />
      </>
    );
  }

  if (game.bootPhase === 'syncing') {
    return (
      <>
        <BootSplash phase={game.bootPhase} />
        <ToastStack toasts={game.toasts} onDismiss={game.dismissToast} />
      </>
    );
  }

  const state = game.state;
  const isComicView = shouldUseComicGrid(
    game.settings,
    game.comicMode,
    game.narrativeMode
  );

  if (!state) {
    return (
      <>
        <MainMenu
          hasSave={hasSave}
          localSlot={game.localSlot}
          cloudSlot={game.cloudSlot}
          googleSignedIn={!!game.googleUser && !game.googleUser.isGuest}
          googleEmail={game.googleUser?.email ?? undefined}
          isGuest={!!game.googleUser?.isGuest}
          settings={game.settings}
          onContinue={() => {
            setUserInGame(true);
            game.continueGame();
          }}
          onNewGame={() => {
            setLibraryBibleId(undefined);
            game.setShowNewGame(true);
          }}
          onSettings={() => game.setShowSettings(true)}
          onOpenLibrary={() => setShowGMLibrary(true)}
          onSaveCosmetics={(patch) => game.updateSettings({ ...game.settings, ...patch })}
        />
        {game.showSettings && (
          <Suspense fallback={null}>
            <SettingsModal
              settings={game.settings}
              storyName={game.localSlot?.storyName ?? ''}
              onSave={game.updateSettings}
            onSaveCustomTabletopRules={game.updateCustomTabletopRules}
            onMemorableEnabledMidCampaign={() => {
              game.addToast(
                'Memorable pictures on. The next book-worthy beat uses 1 of your weekly splashes.',
                'info',
              );
            }}
              onStoryNameChange={game.updateStoryName}
              onSetContentMode={game.setContentMode}
              onVerifyPin={game.verifyContentPin}
              {...saveManagement}
              supportUserId={game.googleUser && !game.googleUser.isGuest ? game.googleUser.id ?? null : null}
              googleSignedIn={!!game.googleUser && !game.googleUser.isGuest}
              accountEmail={game.googleUser && !game.googleUser.isGuest ? game.googleUser.email ?? null : null}
              onClose={() => game.setShowSettings(false)}
            />
          </Suspense>
        )}
        {game.showNewGame && (
          <Suspense fallback={null}>
            <NewGameModal
              contentMode={game.settings.contentMode}
              settings={game.settings}
              onSettingsChange={game.updateSettings}
              onStart={(...args) => {
                setUserInGame(true);
                game.startNewGame(...args);
              }}
              onClose={() => {
                setLibraryBibleId(undefined);
                game.setShowNewGame(false);
              }}
              initialBibleId={libraryBibleId}
            />
          </Suspense>
        )}
        <Suspense fallback={null}>
          <GMLibrary
            open={showGMLibrary}
            contentMode={game.settings.contentMode}
            onClose={() => setShowGMLibrary(false)}
            onSelectCampaign={(_archetype, _engineMode, bibleId) => {
              if (bibleId) {
                setLibraryBibleId(bibleId);
                game.setShowNewGame(true);
              }
              setShowGMLibrary(false);
            }}
          />
        </Suspense>
        <ToastStack toasts={game.toasts} onDismiss={game.dismissToast} />
      </>
    );
  }

  return (
    <div className="sgm-play-shell relative flex min-h-0 w-full max-w-full flex-1 flex-col overflow-hidden bg-transparent text-slate-100">
      <Hud
        state={state}
        googleUser={game.googleUser}
        settings={game.settings}
        onSignIn={game.handleGoogleSignIn}
        onSignOut={game.googleUser?.isGuest ? game.handleGuestSignOut : game.handleGoogleSignOut}
        onSync={game.handleCloudSync}
        onSettings={() => game.setShowSettings(true)}
        onApiSettings={() => game.setShowApiSetup(true)}
        onToggleLeft={() => game.setLeftOpen(true)}
        onToggleRight={() => game.setRightOpen(true)}
        onOpenQuestLog={() => {
          setShowQuestLog(true);
        }}
        onOpenWorldMap={state.worldAtlas ? () => {
          game.ensureSavedWorldGeography();
          setShowWorldMap(true);
        } : undefined}
        onOpenCharacter={() => {
          setCharacterInitialTab('character');
          game.setShowCharacterWindow(true);
        }}
        onOpenMerchant={() => {
          // shop-b: tabletop trades only with a merchant at this place (NPC records + role), never via prose.
          if (!canOpenMerchant(state)) {
            game.addToast('Nobody here is trading. Find a merchant first.', 'info');
            return;
          }
          game.setShowMerchantWindow(true);
        }}
        onOpenMap={() => {
          game.hydratePlayFromLog?.();
          setShowMapModal(true);
        }}
        onOpenDebug={() => setShowDebug(true)}
        syncPhase={game.syncPhase}
        lastSavedTurn={game.lastSavedTurn}
      />

      <div className="sgm-play-body flex min-h-0 flex-1 basis-0 overflow-hidden w-full lg:flex-row">
        <LeftDrawer
          state={state}
          open={game.leftOpen}
          onClose={() => game.setLeftOpen(false)}
          onResumeMain={() => {
            game.resumeMainQuest?.();
            setShowMapModal(true);
          }}
        />

        <main className="sgm-play-main">
          <div className="flex min-h-0 flex-1 basis-0 flex-col overflow-hidden">
          <CenterPanel
            state={state}
            busy={game.busy}
            turnPhase={game.turnPhase}
            streamingReveal={game.streamingReveal}
            error={game.error}
            errorKind={game.errorKind}
            currentImage={game.currentImage}
            bgImage={bgImage.url}
            bgOpacity={bgImage.opacity}
            showRolls={game.showRolls}
            engineMode={state.engineMode}
            diceAnimation={game.settings.diceAnimation}
            statVerbosity={game.settings.statVerbosity}
            voice={game.voice}
            comicMode={isComicView}
            narrativeMode={game.narrativeMode}
            artStylePreset={game.settings.artStylePreset}
            comicLayout={game.settings.comicLayout}
            comicReadingDirection={game.settings.comicReadingDirection}
            imagesGenerating={game.imagesGenerating}
            canRewind={game.canRewind}
            onRetryPanelImage={game.retryPanelImage}
            onRetryMemorableImage={game.retryMemorableImage}
            onAcceptBeautyOffer={game.acceptBeautyOffer}
            onDismissBeautyOffer={game.dismissBeautyOffer}
            contentMode={game.settings.contentMode}
            showPlayerLines={!!game.settings.showPlayerLines}
            welcomeBackRecap={game.welcomeBackRecap}
            onDismissWelcomeBack={game.dismissWelcomeBackRecap}
            onUpdatePanelOverlay={game.updatePanelOverlay}
            onSend={game.sendAction}
            onUseBuiltSheet={game.applyBuiltSheet}
            onDismissPendingRepair={game.dismissPendingRepair}
            restoreDraft={game.restoreDraft}
            onRestoreDraftConsumed={game.clearRestoreDraft}
            onToggleRolls={() => game.setShowRolls(!game.showRolls)}
            onStartListening={game.voice.startListening}
            onStopListening={game.voice.stopListening}
            onStopSpeaking={game.voice.stopSpeaking}
            onRetry={game.retryAction}
            onOpenApiSettings={() => { game.clearError(); game.setShowSettings(true); }}
            onRewind={game.rewindOneTurn}
            onAcceptPendingTurn={game.acceptPendingTurn}
            onDiscardPendingTurn={game.discardPendingTurn}
            onRerollPendingTurn={game.rerollPendingTurn}
            onEditPendingNarrative={game.editPendingNarrative}
            sessionPresentationLocked={
              !!state && (state.turn > 0 || (state.log?.length ?? 0) > 1)
            }
            onToggleComicMode={() => {
              // Session presentation is locked once a campaign is underway —
              // visualMode / art style are chosen at New Game only.
              const locked = !!state && (state.turn > 0 || (state.log?.length ?? 0) > 1);
              if (locked) return;
              if (game.narrativeMode) {
                game.setNarrativeMode(false);
                game.setComicMode(false);
              } else if (game.comicMode) {
                game.setComicMode(false);
                game.setNarrativeMode(true);
              } else {
                game.setComicMode(true);
                game.setNarrativeMode(false);
              }
            }}
            onAutoFight={() => game.autoFight()}
            onOpenCharacter={() => {
              setCharacterInitialTab('character');
              game.setShowCharacterWindow(true);
            }}
            onOpenCharacterSheet={(tab) => {
              setCharacterInitialTab(tab);
              game.setShowCharacterWindow(true);
            }}
            onOpenSystemNotices={game.openSystemNotices}
            statSpendPickerOpen={statSpendPickerOpen}
            onStatSpendPickerOpenChange={onStatSpendPickerOpenChange}
          />
          </div>
          {(() => {
            const prompt = mainQuestEndPrompt(state);
            return prompt && !game.busy ? (
              <MainQuestCompleteModal
                prompt={prompt}
                litrpg={state.engineMode === 'litrpg'}
                busy={game.busy}
                onContinue={() => game.answerMainQuestEnd('continue')}
                onFinish={() => game.answerMainQuestEnd('finish')}
              />
            ) : null;
          })()}
          {state.playPhase === 'ended' && (
            <EpitaphBar
              storyName={state.storyName}
              turn={state.turn}
              onNewGame={() => {
            setLibraryBibleId(undefined);
            game.setShowNewGame(true);
          }}
              onExport={async () => {
                try {
                  const blob = await exportSessionToPdf(state, {
                    format: 'us_trade',
                    title: state.storyName || state.character.name || 'My Adventure',
                    author: state.character.name || 'Anonymous Hero',
                    artStylePreset: game.settings.artStylePreset,
                    includeEpilogue: true,
                    includeStatsPage: false,
                    bakeOverlays: true,
                  });
                  const safeName = (state.storyName || state.character.name || 'story')
                    .replace(/[^a-z0-9-_]+/gi, '_')
                    .replace(/^_+|_+$/g, '') || 'story';
                  downloadPdf(blob, `${safeName}-epilogue.pdf`);
                  game.addToast('Story exported with epilogue.', 'success');
                } catch (e) {
                  game.addToast(e instanceof Error ? e.message : 'Export failed.', 'error');
                }
              }}
              onMainMenu={() => {
                game.unloadActiveCampaign?.(state.saveId);
              }}
            />
          )}
        </main>

        <RightDrawer state={state} open={game.rightOpen} onClose={() => game.setRightOpen(false)} onUpdateLorebook={game.updateLorebook} uiThemeId={game.settings.uiThemeId} />
      </div>

      {game.showSettings && (
        <Suspense fallback={null}>
          <SettingsModal
            settings={game.settings}
            storyName={state.storyName}
            engineMode={state.engineMode}
            gameState={state}
            onSave={game.updateSettings}
            onCampaignStrictness={game.setCampaignStrictness}
            onSaveCustomTabletopRules={game.updateCustomTabletopRules}
            onMemorableEnabledMidCampaign={() => {
              game.addToast(
                'Memorable pictures on. The next book-worthy beat uses 1 of your weekly splashes.',
                'info',
              );
            }}
            onStoryNameChange={game.updateStoryName}
            onSetContentMode={game.setContentMode}
            onVerifyPin={game.verifyContentPin}
            {...saveManagement}
            supportUserId={game.googleUser && !game.googleUser.isGuest ? game.googleUser.id ?? null : null}
            googleSignedIn={!!game.googleUser && !game.googleUser.isGuest}
            accountEmail={game.googleUser && !game.googleUser.isGuest ? game.googleUser.email ?? null : null}
            onClose={() => game.setShowSettings(false)}
            currentBgUrl={bgImage.url}
          />
        </Suspense>
      )}
      {game.showApiSetup && (
        <Suspense fallback={null}>
          <ApiSetupModal
            settings={game.settings}
            onSave={game.updateSettings}
            onSetContentMode={game.setContentMode}
            onClose={() => game.setShowApiSetup(false)}
          />
        </Suspense>
      )}
      {game.showNewGame && (
        <Suspense fallback={null}>
            <NewGameModal
            contentMode={game.settings.contentMode}
            settings={game.settings}
            onSettingsChange={game.updateSettings}
            onStart={game.startNewGame}
            onClose={() => {
              setLibraryBibleId(undefined);
              game.setShowNewGame(false);
            }}
            initialBibleId={libraryBibleId}
          />
        </Suspense>
      )}
      {game.showWelcome && (
        <WelcomeModal
          onSignIn={game.handleGoogleSignIn}
          onToast={game.addToast}
        />
      )}

      {/* Quest Journal Modal */}
      <Suspense fallback={null}>
        <QuestLogModal
          isOpen={showQuestLog}
          onClose={() => setShowQuestLog(false)}
          quests={state ? visibleJournalQuests(state) : []}
          herePlace={state?.currentLocation}
          choices={state?.choiceJournal ?? []}
          targets={state ? questTargetViews(state) : {}}
          promises={state ? promiseViews(state) : []}
        />
      </Suspense>

      {/* WM-b: world map (atlas) */}
      <Suspense fallback={null}>
        <WorldMapModal
          isOpen={showWorldMap}
          onClose={() => setShowWorldMap(false)}
          layout={state && showWorldMap ? worldMapLayoutFor(state) : null}
          title={state?.worldAtlas?.outlineName}
          skin={selectMapSkin({ bibleId: state?.campaignBibleId, outlineId: state?.worldAtlas?.outlineId, engineMode: state?.engineMode })}
          onOpenTown={(id) => {
            game.ensureTownLayout(id);
            setTownMapId(id);
          }}
          gameState={state}
          onStateChange={(next) => game.updateGameState(next)}
        />
      </Suspense>

      <Suspense fallback={null}>
        <TownMapModal
          isOpen={!!townMapId}
          onClose={() => setTownMapId(null)}
          town={townMapId && state ? state.townLayouts?.[townMapId] ?? null : null}
          skin={selectMapSkin({ bibleId: state?.campaignBibleId, outlineId: state?.worldAtlas?.outlineId, engineMode: state?.engineMode })}
          gameState={state}
          onStateChange={(next) => game.updateGameState(next)}
        />
      </Suspense>

      {/* Dungeon Fog of War Map Modal */}
      <Suspense fallback={null}>
        <DungeonMapModal
          isOpen={showMapModal}
          onClose={() => setShowMapModal(false)}
          activeDungeon={state.activeDungeon ?? null}
          currentLocation={state.currentLocation}
          mapFocusPlace={state.mapFocusPlace}
          currentCoordinates={state.currentCoordinates}
          combatLocked={!!(state.activeEncounter && state.activeEncounter.hp > 0)}
          aloneArrival={isAloneArrivalOpening(state)}
          peopleHereCount={peopleHere(state).length}
          skin={selectMapSkin({ bibleId: state?.campaignBibleId, outlineId: state?.worldAtlas?.outlineId, engineMode: state?.engineMode })}
          onEnsureLocalMap={game.hydratePlayFromLog}
          onLoadDungeon={(blueprintId, dungeonName, isProcedural, tier, nodeCount) => {
            if (game.loadDungeon) {
              const mapTier = ([1, 2, 3, 4] as const).includes(tier as 1 | 2 | 3 | 4)
                ? (tier as 1 | 2 | 3 | 4)
                : 4;
              game.loadDungeon(blueprintId, dungeonName, isProcedural, mapTier, nodeCount);
            }
          }}
          onMoveNode={(nodeId) => {
            if (game.moveDungeonNode) {
              game.moveDungeonNode(nodeId);
            }
          }}
          onExitDungeon={() => {
            const leaveDungeon = isExplorableDungeon(state.activeDungeon);
            if (leaveDungeon && game.exitDungeon) {
              game.exitDungeon();
            }
            setShowMapModal(false);
          }}
          gameState={state}
          onStateChange={(next) => game.updateGameState(next)}
        />
      </Suspense>

      <LoadingOverlay visible={game.showLoadingOverlay} elapsed={elapsed} theme={state.turnFrameTheme} retryStatus={game.retryStatus} onCancel={game.cancelTurn} />
      <ErrorModal
        visible={!!game.errorKind && game.errorKind !== 'rate-limit'}
        errorKind={game.errorKind}
        errorMessage={game.error ?? ''}
        onRetry={game.retryAction}
        onOpenApiSettings={() => { game.clearError(); game.setShowSettings(true); }}
        onDismiss={game.clearError}
        theme={state.turnFrameTheme}
      />
      {showDebug && (
        <LazyChunkBoundary
          onFail={(err) => {
            setShowDebug(false);
            game.addToast(
              isChunkLoadError(err)
                ? 'Debug panel out of date after an update — hard-refresh, then try again.'
                : 'Debug panel failed to open. Hard-refresh and try again.',
              'error'
            );
          }}
        >
          <Suspense fallback={null}>
            <DebugModal
              state={state}
              settings={game.settings}
              onClose={() => setShowDebug(false)}
              addToast={game.addToast}
            />
          </Suspense>
        </LazyChunkBoundary>
      )}

      <Suspense fallback={null}>
        <GMLibrary
          open={showGMLibrary}
          contentMode={game.settings.contentMode}
          onClose={() => setShowGMLibrary(false)}
          onSelectCampaign={(_archetype, _engineMode, bibleId) => {
            if (bibleId) {
              setLibraryBibleId(bibleId);
              game.setShowNewGame(true);
            }
            setShowGMLibrary(false);
          }}
        />
      </Suspense>

      {game.showCharacterWindow && (
        <Suspense fallback={null}>
          <CharacterWindow
            isOpen={game.showCharacterWindow}
            onClose={() => game.setShowCharacterWindow(false)}
            state={state}
            settings={game.settings}
            initialTab={characterInitialTab}
            onStateChange={(newState) => game.updateGameState(newState)}
            onToast={game.addToast}
            onSpendStatPoints={() => setStatSpendPickerOpen(true)}
          />
        </Suspense>
      )}

      {game.showMerchantWindow && (
        <Suspense fallback={null}>
          <MerchantWindow
            isOpen={game.showMerchantWindow}
            onClose={() => game.setShowMerchantWindow(false)}
            state={state}
            onStateChange={(newState) => game.updateGameState(newState)}
            onToast={game.addToast}
          />
        </Suspense>
      )}

      {game.failedQuests.length > 0 && (
        <Suspense fallback={null}>
          <QuestFailModal
            quests={game.failedQuests}
            onClose={game.dismissFailedQuests}
            onOpenJournal={() => {
              game.dismissFailedQuests();
              setShowQuestLog(true);
            }}
          />
        </Suspense>
      )}

      {game.unlockedQuests.length > 0 && (
        <Suspense fallback={null}>
          <QuestUnlockModal
            quests={game.unlockedQuests}
            onClose={game.dismissUnlockedQuests}
            onOpenJournal={() => {
              game.dismissUnlockedQuests();
              setShowQuestLog(true);
            }}
          />
        </Suspense>
      )}

      <Suspense fallback={null}>
        <OutOfTurnsAdOffer
          open={game.outOfTurnsAdOffer}
          contentMode={game.settings.contentMode}
          onClose={game.dismissOutOfTurnsAdOffer}
          onGranted={(turns) => {
            game.addToast(`+${turns} turns from ad — you’re good to keep playing.`, 'success');
          }}
        />
        <OutOfMemorableAdOffer
          open={game.outOfMemorableAdOffer}
          contentMode={game.settings.contentMode}
          onClose={game.dismissOutOfMemorableAdOffer}
          onGranted={() => {
            game.addToast('+1 memorable picture from ad — the next book-worthy beat can splash.', 'success');
          }}
        />
      </Suspense>

      <ToastStack
        toasts={game.toasts}
        onDismiss={game.dismissToast}
        saveStatus={game.saveStatus || 'idle'}
      />
      {/* Dice tray is tabletop-fantasy-only — never cover the action input in LitRPG / RPG / classic text. */}
      {state.engineMode === 'dnd' && !isComicView && (
        <DiceTrayToolbar diceAnimation={game.settings.diceAnimation ?? 'normal'} />
      )}

      {game.autoFightWarning && (
        <AutoFightWarningModal
          enemyName={game.autoFightWarning.enemy.name}
          enemyLevel={game.autoFightWarning.enemy.level}
          playerLevel={state.character.level}
          onProceed={() => game.autoFightWarning.resolve(true)}
          onCancel={() => game.autoFightWarning.resolve(false)}
        />
      )}

      {showAutoFightTip && !game.autoFightWarning && !showPlayerLinesTip && (
        <AutoFightTipModal
          combatResolveMode={game.settings.combatResolveMode ?? 'full'}
          onEnableAuto={() => {
            game.updateSettings({
              ...game.settings,
              combatResolveMode: 'auto',
            });
          }}
          onDismiss={() => setShowAutoFightTip(false)}
        />
      )}

      {showPlayerLinesTip && !game.autoFightWarning && (
        <ShowPlayerLinesTipModal
          showPlayerLines={!!game.settings.showPlayerLines}
          onEnableShow={() => {
            game.updateSettings({
              ...game.settings,
              showPlayerLines: true,
            });
          }}
          onDismiss={() => setShowPlayerLinesTip(false)}
        />
      )}
    </div>
  );
}