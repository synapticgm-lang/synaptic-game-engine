import React, { useEffect, useState } from 'react';
import type { GameState, GoogleUser, Settings as GameSettings } from '../game/types';
import { Bug, ChevronDown, ChevronUp, Settings, Map, Compass, Recycle, Backpack, Globe2, UserRound, BookOpen, Landmark } from 'lucide-react';
import { loadCapacityLedger } from '../game/capacityLedger';
import { getTierDefinition, type SubscriptionTierId } from '../game/subscriptionTiers';
import { explainWhy, recentStateTxReceipts } from '../game/stateTx';
import { effectiveWriterTier, hasUnlimitedTextCapacity, isFounderPlayAccount } from '../game/testLab';
import { equippedSetLabel, equippedSetName } from '../game/uiTheme';
import { houseRulesOf } from '../game/rules/houseRules';

/** Visible after a hard refresh -- if this is missing, Vercel is still serving the 16 Aug bundle. */
import { BUILD_ID, BUILD_STAMP } from '../game/runManifest';
/** Bare tag for literal tests; display uses BUILD_ID (tag+sha). */
export const HUD_BUILD_STAMP = BUILD_STAMP;
export const HUD_BUILD_ID = BUILD_ID;
const HUD_BUILD_TITLE =
  'Every setting and panel reads the save; phone drawers open from the HUD';

interface Props {
  state: GameState;
  googleUser: GoogleUser | null;
  settings: GameSettings;
  onSignIn: () => void;
  onSignOut: () => void;
  onSync: () => void;
  onSettings: () => void;
  onApiSettings: () => void;
  onToggleLeft: () => void;
  onToggleRight: () => void;
  onOpenQuestLog: () => void;
  onOpenCharacter: () => void;
  onOpenMerchant: () => void;
  onOpenPropertyLedger: () => void;
  onOpenMap: () => void;
  /** WM-b: the world map (atlas). */
  onOpenWorldMap?: () => void;
  onOpenDebug: () => void;
  syncPhase: string;
  lastSavedTurn?: number | null;
}

export function Hud({ state, settings, onSettings, onToggleLeft, onToggleRight, onOpenMap, onOpenWorldMap, onOpenQuestLog, onOpenCharacter, onOpenMerchant, onOpenPropertyLedger, onOpenDebug, lastSavedTurn }: Props) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [setNameOpen, setSetNameOpen] = useState(false);

  const c = state?.character;
  const hpPercent = c && c.maxHp > 0 ? Math.round((c.hp / c.maxHp) * 100) : 100;
  const heroicInsp =
    state?.engineMode === 'dnd' && houseRulesOf(state).heroicInspiration && state.character?.heroicInspiration
      ? 'Inspiration'
      : null;
  const ledger = loadCapacityLedger();
  const unlimitedText = hasUnlimitedTextCapacity();
  const founderLab = isFounderPlayAccount() && unlimitedText;
  /** Debug, build id and Test Lab chrome — staff / founder only (existing staff check). */
  const showStaffChrome = isFounderPlayAccount();
  const tier = (
    unlimitedText
      ? effectiveWriterTier(settings.subscriptionTier)
      : (settings.subscriptionTier ?? ledger.tier)
  ) as SubscriptionTierId;
  const dailyCap = getTierDefinition(tier).textTurnsPerDay;
  const storyStartLeft = Math.max(0, state.storyStartTextTurnsRemaining ?? 0);
  const turnsLeft = unlimitedText
    ? '∞'
    : String(
        Math.max(0, dailyCap + ledger.textAdBonusToday - ledger.textDailySpent)
          + ledger.textPackBalance
          + storyStartLeft
      );
  const turnsTitle = founderLab
    ? `Test Lab on — unlimited capacity. AI catalog: ${tier.toUpperCase()}.`
    : unlimitedText
      ? 'Turns available. Opening setup answers are free.'
      : storyStartLeft > 0
        ? `Turns left: daily cap ${dailyCap}/day on this tier, plus packs, plus ${storyStartLeft} story-start bonus. Opening setup answers are free.`
        : `Daily text turns remaining (cap ${dailyCap}/day on this tier, plus packs). Opening setup answers are free.`;


  // Adaptive Secondary Resource Check (Supports MP, SP, Power, Rage, etc.)
  const hasSecondary = c?.mp !== undefined || c?.sp !== undefined;
  const secondaryCurrent = c?.mp ?? c?.sp ?? 0;
  const secondaryMax = c?.maxMp ?? c?.maxSp ?? 0;
  const secondaryLabel = c?.mp !== undefined ? 'MP' : 'SP';
  const secondaryPercent = secondaryMax > 0 ? Math.round((secondaryCurrent / secondaryMax) * 100) : 100;

  const handleBugClick = () => {
    onOpenDebug();
  };

  const showSalvage = state.engineMode !== 'dnd' && state.engineMode !== 'pyoa';
  const setLabel = equippedSetLabel(settings.uiThemeId);
  const setName = equippedSetName(settings.uiThemeId);

  useEffect(() => {
    if (!setNameOpen) return;
    const close = () => setSetNameOpen(false);
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [setNameOpen]);

  return (
    <header className="sgm-hud relative sticky top-0 z-40 flex w-full shrink-0 flex-col gap-1.5 border-b px-2 py-2 text-xs text-slate-200 backdrop-blur sm:flex-row sm:items-center sm:justify-between sm:px-4 sm:py-2.5">
      
      {/* Left: equipped set (tappable on mobile) + stamp / turns */}
      <div className="flex min-w-0 w-full items-center gap-1.5 sm:w-1/4">
        <div className="mr-1 hidden min-w-0 max-w-[11rem] flex-col leading-tight md:flex">
          <span className="sgm-hud-brand font-bold">Synaptic GM</span>
          <span className="sgm-equipped-set truncate" title={setLabel}>{setLabel}</span>
        </div>
        <button
          type="button"
          className="sgm-hud-set-name sgm-equipped-set min-w-0 flex-1 truncate text-left md:hidden"
          title={setLabel}
          aria-expanded={setNameOpen}
          aria-label={setLabel}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setSetNameOpen((open) => !open)}
        >
          {setName}
        </button>
        {showStaffChrome && (
          <span className="shrink-0 whitespace-nowrap font-mono text-[9px] text-rose-300/80 sm:hidden" title={HUD_BUILD_TITLE}>
            {HUD_BUILD_ID}
          </span>
        )}
        {showStaffChrome && (
          <span
            className="hidden shrink-0 whitespace-nowrap font-mono text-[10px] text-rose-300/90 sm:inline sm:text-[11px]"
            title={HUD_BUILD_TITLE}
          >
            {HUD_BUILD_ID}
          </span>
        )}
        {showStaffChrome && lastSavedTurn != null && (
          <span className="hidden shrink-0 font-mono text-[10px] text-slate-500 sm:inline" title="Last committed turn saved on this device">
            T{lastSavedTurn} saved
          </span>
        )}
        <span
          className="shrink-0 whitespace-nowrap font-mono text-[10px] text-amber-200/90 sm:text-[11px]"
          title={turnsTitle}
        >
          {unlimitedText ? (
            <>∞ turns</>
          ) : (
            <>
              {turnsLeft} turn{turnsLeft === '1' ? '' : 's'}
              {storyStartLeft > 0 ? (
                <span className="hidden text-amber-200/60 sm:inline"> · {storyStartLeft} start</span>
              ) : null}
            </>
          )}
        </span>
        {(state.stateTxLog?.length ?? 0) > 0 ? (
          <button
            type="button"
            className="hidden font-mono text-[10px] text-slate-500 underline-offset-2 hover:text-cyan-300 hover:underline sm:inline"
            title={recentStateTxReceipts(state, 3).join(' · ') || 'Ledger'}
            onClick={() => {
              window.alert(explainWhy(state));
            }}
          >
            Why?
          </button>
        ) : null}
        <div className="ml-auto flex shrink-0 items-center gap-1 md:hidden">
          {showStaffChrome && (
            <button
              onClick={handleBugClick}
              title={`${HUD_BUILD_TITLE}${lastSavedTurn != null ? ` · last saved T${lastSavedTurn}` : ''}`}
              className="flex items-center justify-center rounded border border-rose-800 bg-rose-950/60 p-1.5 text-rose-400 transition-colors hover:bg-rose-900"
              aria-label={`Debug ${HUD_BUILD_STAMP}`}
            >
              <Bug size={14} />
            </button>
          )}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="flex h-11 w-11 items-center justify-center rounded border border-slate-700 bg-slate-900 p-1.5 text-slate-300"
            title="Toggle Menu Icons"
            aria-label="Toggle menu"
          >
            {mobileMenuOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      </div>

      {setNameOpen && (
        <div
          className="sgm-hud-set-popover absolute left-2 top-full z-50 mt-1 max-w-[min(20rem,calc(100vw-1rem))] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 shadow-xl md:hidden"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">Equipped set</div>
          <div className="mt-0.5 text-sm text-slate-100">{setName}</div>
        </div>
      )}

      {/* HP / MP — full-width second row on phone so bars are not squeezed */}
      {c && (
      <div className="mx-auto flex min-w-0 w-full items-center justify-center gap-2 sm:max-w-lg sm:flex-1 sm:gap-6">
        {/* HP Bar — value above bar on narrow so numbers never collide */}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex items-center justify-between gap-1 sm:hidden">
            <span className="text-[9px] font-bold text-rose-400 font-mono shrink-0">HP</span>
            <span className="text-[9px] font-mono font-bold text-slate-100 whitespace-nowrap tabular-nums">
              {c.hp}/{c.maxHp}
            </span>
          </div>
          <div className="flex items-center gap-1 sm:gap-2 min-w-0">
            <span className="hidden sm:inline text-sm font-bold text-rose-400 font-mono shrink-0">HP</span>
            <div className="flex-1 min-w-0 h-2.5 sm:h-6 bg-slate-900 rounded-full overflow-hidden border border-rose-900/70 shadow-inner">
              <div className="bg-gradient-to-r from-rose-700 to-rose-500 h-full rounded-full transition-all duration-300" style={{ width: `${hpPercent}%` }} />
            </div>
            <span className="hidden sm:inline text-sm font-mono font-bold text-slate-100 whitespace-nowrap shrink-0">{c.hp}/{c.maxHp}</span>
          </div>
        </div>

        {/* Adaptive Resource Bar (MP / SP), only when the character has one */}
        {hasSecondary && (
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex items-center justify-between gap-1 sm:hidden">
            <span className="text-[9px] font-bold text-sky-400 font-mono shrink-0">{secondaryLabel}</span>
            <span className="text-[9px] font-mono font-bold text-slate-100 whitespace-nowrap tabular-nums">
              {secondaryCurrent}/{secondaryMax}
            </span>
          </div>
          <div className="flex items-center gap-1 sm:gap-2 min-w-0">
            <span className="hidden sm:inline text-sm font-bold text-sky-400 font-mono shrink-0">{secondaryLabel}</span>
            <div className="flex-1 min-w-0 h-2.5 sm:h-6 bg-slate-900 rounded-full overflow-hidden border border-sky-900/70 shadow-inner">
              <div className="bg-gradient-to-r from-sky-600 to-sky-400 h-full rounded-full transition-all duration-300" style={{ width: `${secondaryPercent}%` }} />
            </div>
            <span className="hidden sm:inline text-sm font-mono font-bold text-slate-100 whitespace-nowrap shrink-0">{secondaryCurrent}/{secondaryMax}</span>
          </div>
        </div>
        )}
        {/* TT-H1: Heroic Inspiration held — status-bar indicator (tabletop). */}
        {heroicInsp ? (
          <span
            data-testid="hud-heroic-inspiration"
            className="shrink-0 rounded border border-amber-700/70 bg-amber-950/50 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wide text-amber-300 sm:text-[11px]"
            title="Heroic Inspiration (SRD 5.2.1): spend to reroll one die"
          >
            {heroicInsp}
          </span>
        ) : null}
      </div>
      )}

      {/* Desktop icon tray */}
      <div className="hidden w-auto shrink-0 items-center justify-end gap-2 sm:w-1/4 md:flex">
        <div className="flex items-center gap-2">
          {showStaffChrome && (
            <button
              onClick={handleBugClick}
              title={`${HUD_BUILD_TITLE}${lastSavedTurn != null ? ` · last saved T${lastSavedTurn}` : ''}`}
              className="p-2 bg-rose-950/60 border border-rose-800 text-rose-400 rounded hover:bg-rose-900 transition-colors flex items-center gap-1 text-[11px] font-mono"
            >
              <Bug size={14} /> Debug {HUD_BUILD_STAMP}
            </button>
          )}
          {/* The side drawers are pinned open from lg up; below that these open them. */}
          <button onClick={onToggleLeft} title="World, squad and quests" aria-label="World, squad and quests" className="flex h-11 w-11 items-center justify-center bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded text-slate-300 transition-colors lg:hidden">
            <Globe2 size={15} />
          </button>
          <button onClick={onToggleRight} title="Adventurer panel" aria-label="Adventurer panel" className="flex h-11 w-11 items-center justify-center bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded text-slate-300 transition-colors lg:hidden">
            <UserRound size={15} />
          </button>
          <button onClick={onOpenMap} title="Map Engine" aria-label="Adventure map" className="flex h-11 w-11 items-center justify-center bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded text-slate-300 transition-colors">
            <Map size={15} />
          </button>
          {onOpenWorldMap && (
          <button onClick={onOpenWorldMap} title="World map" aria-label="World map" data-testid="world-map-button" className="flex h-11 w-11 items-center justify-center bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded text-slate-300 transition-colors">
            <Globe2 size={15} />
          </button>
          )}
          <button onClick={onOpenQuestLog} title="Quests" aria-label="Quest journal" className="flex h-11 w-11 items-center justify-center bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded text-slate-300 transition-colors">
            <Compass size={15} />
          </button>
          <button onClick={onOpenCharacter} title="Inventory & Character" aria-label="Inventory and character" className="flex h-11 w-11 items-center justify-center bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded text-slate-300 transition-colors">
            <Backpack size={15} />
          </button>
          <button onClick={onOpenPropertyLedger} title="Property Ledger" aria-label="Property Ledger" data-testid="property-ledger-button" className="flex h-11 w-11 items-center justify-center bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded text-slate-300 transition-colors">
            <Landmark size={15} />
          </button>
          {showSalvage && (
          <button onClick={onOpenMerchant} title="Salvage — System sell / salvage" className="p-2 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded text-slate-300 transition-colors">
            <Recycle size={15} />
          </button>
          )}
          <button onClick={onSettings} title="Settings" className="p-2 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded text-slate-300 transition-colors">
            <Settings size={15} />
          </button>
        </div>

      </div>

      {/* Collapsible Mobile Menu Tray */}
      {mobileMenuOpen && (
        <div className="absolute top-full left-0 z-50 flex w-full max-w-full flex-wrap items-center justify-around gap-1 overflow-x-hidden border-b border-slate-800 bg-slate-950 px-1 py-3 shadow-xl animate-fadeIn md:hidden" role="toolbar" aria-label="Play menu">
          <button type="button" onClick={() => { setMobileMenuOpen(false); onToggleLeft(); }} aria-label="Journal" className="flex min-h-[44px] min-w-[44px] flex-col items-center gap-1 p-2 text-slate-300">
            <BookOpen size={16} className="sgm-info-accent" />
            <span className="text-[10px]">Journal</span>
          </button>
          <button type="button" onClick={() => { setMobileMenuOpen(false); onToggleRight(); }} aria-label="Adventurer" className="flex min-h-[44px] min-w-[44px] flex-col items-center gap-1 p-2 text-slate-300">
            <UserRound size={16} className="sgm-info-accent" />
            <span className="text-[10px]">Adventurer</span>
          </button>
          <button type="button" onClick={onOpenMap} aria-label="Adventure map" className="flex min-h-[44px] min-w-[44px] flex-col items-center gap-1 p-2 text-slate-300">
            <Map size={16} className="sgm-info-accent" />
            <span className="text-[10px]">Map</span>
          </button>
          {onOpenWorldMap && (
          <button type="button" onClick={() => { setMobileMenuOpen(false); onOpenWorldMap(); }} aria-label="World map" className="flex min-h-[44px] min-w-[44px] flex-col items-center gap-1 p-2 text-slate-300">
            <Globe2 size={16} className="sgm-info-accent" />
            <span className="text-[10px]">World map</span>
          </button>
          )}
          <button type="button" onClick={onOpenQuestLog} aria-label="Quest journal" className="flex min-h-[44px] min-w-[44px] flex-col items-center gap-1 p-2 text-slate-300">
            <Compass size={16} className="text-amber-400" />
            <span className="text-[10px]">Quests</span>
          </button>
          <button type="button" onClick={onOpenCharacter} aria-label="Inventory" className="flex min-h-[44px] min-w-[44px] flex-col items-center gap-1 p-2 text-slate-300">
            <Backpack size={16} className="sgm-info-accent" />
            <span className="text-[10px]">Inventory</span>
          </button>
          <button type="button" onClick={() => { setMobileMenuOpen(false); onOpenPropertyLedger(); }} aria-label="Property Ledger" className="flex min-h-[44px] min-w-[44px] flex-col items-center gap-1 p-2 text-slate-300">
            <Landmark size={16} className="sgm-info-accent" />
            <span className="text-[10px]">Property</span>
          </button>
          {showSalvage && (
          <button type="button" onClick={onOpenMerchant} aria-label="Salvage" className="flex min-h-[44px] min-w-[44px] flex-col items-center gap-1 p-2 text-slate-300">
            <Recycle size={16} className="sgm-info-accent" />
            <span className="text-[10px]">Salvage</span>
          </button>
          )}
          <button type="button" onClick={onSettings} aria-label="Settings" className="flex min-h-[44px] min-w-[44px] flex-col items-center gap-1 p-2 text-slate-300">
            <Settings size={16} className="sgm-info-accent" />
            <span className="text-[10px]">Settings</span>
          </button>
        </div>
      )}

    </header>
  );
}
