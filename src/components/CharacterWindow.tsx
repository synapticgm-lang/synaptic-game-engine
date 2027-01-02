import React, { useEffect, useMemo, useState } from 'react';
import type { GameState, Item, Rarity, Settings, AttributeKey } from '@/game/types';
import { RARITY_COLORS } from '@/game/types';
import { CharacterSheetView } from './CharacterSheetView';
import { CharacterProgression } from './CharacterProgression';
import {
  X, ChevronDown, ChevronUp, ChevronLeft, ChevronRight,
  HardHat, Shield, Shirt, Sword, Footprints,
  Trophy, ScrollText, TrendingUp,
  Heart, Droplet, Zap, Backpack, UserRound,
} from 'lucide-react';
import { getItemsInContainer } from '@/game/inventory';
import { wornGearBySlot, wornSlotLabel, type WornDisplaySlot } from '@/game/wornGearDisplay';
import { visibleAttributes } from '@/game/visibleAttributes';
import { equipItem, unequipItem } from '@/game/gearEquip';
import { stockItemIconSrc, stockPortraitSrc } from '@/game/stockInventoryArt';
import { equippedSetLabel } from '@/game/uiTheme';
import { progressPanel } from '@/game/progressPanel';
import { deriveTabletopSheet } from '@/game/tabletop/characterBuild';
import { houseRulesOf, tableRulesLine } from '@/game/rules/houseRules';
import { carryLine } from '@/game/rules/encumbrance';
import { carriedCoinLb, usesPurse, wealthLine } from '@/game/rules/coins';
import { listSheets, setDefaultSheet, sheetFromState } from '@/game/tabletop/sheetLibrary';
import { keepSheet } from '@/game/tabletop/sheetLibrarySync';
import { TabletopSheetLayout } from './TabletopSheetLayout';
import { equipBlockReason } from '@/game/rules/equipLevel';
import { ModalTabStrip } from './useModalShell';
import { activeTitleOf, earnedTitles, titlePerkText } from '@/game/rules/titles';
import { stanceLabel, stanceOf } from '@/game/rules/combatStance';
import { ACHIEVEMENTS } from '@/game/rules/achievements';

type BottomTab = 'character' | 'inventory' | 'titles' | 'dnd' | 'sheet' | 'progression';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  state: GameState;
  settings: Settings;
  initialTab?: BottomTab;
  /** Persist equip/unequip taps into the live save (same path as MerchantWindow). */
  onStateChange?: (next: GameState) => void;
  onToast?: (message: string, type?: 'info' | 'success' | 'error') => void;
  /** D-127: saved stat points open the existing ActionBar picker. */
  onSpendStatPoints?: () => void;
}

function LegsIcon({ size = 22, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M8 3h8l1 7-3 11h-4L7 10 8 3z" />
      <path d="M12 10v11" />
    </svg>
  );
}

const SLOT_META: Record<WornDisplaySlot, { icon: React.ReactNode; label: string }> = {
  Head: { icon: <HardHat size={22} />, label: 'Head' },
  Shoulders: { icon: <Shield size={22} />, label: 'Shoulders' },
  Chest: { icon: <Shirt size={22} />, label: 'Chest' },
  'Main Hand': { icon: <Sword size={22} />, label: 'Main Hand' },
  'Off Hand': { icon: <Shield size={22} />, label: 'Off Hand' },
  Legs: { icon: <LegsIcon />, label: 'Legs' },
  Feet: { icon: <Footprints size={22} />, label: 'Feet' },
};

const LEFT_SLOTS: WornDisplaySlot[] = ['Head', 'Chest', 'Legs', 'Feet'];
const RIGHT_SLOTS: WornDisplaySlot[] = ['Shoulders', 'Main Hand', 'Off Hand'];

const RARITY_GLOW: Record<Rarity, string> = {
  Common: 'border-slate-600',
  Uncommon: 'border-emerald-600',
  Rare: 'border-blue-600',
  Epic: 'border-purple-600',
  Legendary: 'border-amber-600',
};

const RARITY_BG: Record<Rarity, string> = {
  Common: 'bg-slate-800/60',
  Uncommon: 'bg-emerald-950/40',
  Rare: 'bg-blue-950/40',
  Epic: 'bg-purple-950/40',
  Legendary: 'bg-amber-950/40',
};

function StatBar({ label, current, max, color, icon }: { label: string; current: number; max: number; color: string; icon: React.ReactNode }) {
  const pct = max > 0 ? Math.min(100, Math.round((current / max) * 100)) : 0;
  return (
    <div>
      <div className="flex items-center justify-between text-xs mb-1">
        <span className="flex items-center gap-1 text-slate-300 font-medium">
          {icon}
          {label}
        </span>
        <span className="font-mono text-slate-200">{current}/{max}</span>
      </div>
      <div className="h-2.5 rounded-full bg-slate-800 overflow-hidden border border-slate-700">
        <div className={`h-full rounded-full transition-all duration-300 ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function EquipSlot({
  slotKey,
  item,
  selected,
  onSelect,
}: {
  slotKey: WornDisplaySlot;
  item?: Item;
  selected: boolean;
  onSelect: (item: Item | undefined, slotKey: WornDisplaySlot) => void;
}) {
  const meta = SLOT_META[slotKey];
  const rarity: Rarity = item?.rarity ?? 'Common';
  const borderClass = selected ? 'sgm-info-slot-on border-2' : RARITY_GLOW[rarity];
  const bgClass = RARITY_BG[rarity];
  const rarityColor = RARITY_COLORS[rarity];

  return (
    <button
      type="button"
      onClick={() => onSelect(item, slotKey)}
      className={`relative flex flex-col items-center justify-center rounded-lg border-2 ${borderClass} ${bgClass} h-14 w-14 shrink-0 sm:h-16 sm:w-16 md:h-20 md:w-20 transition-all hover:scale-105 overflow-hidden`}
      title={item ? `${item.name} (${rarity})` : meta.label}
      aria-label={item ? `${meta.label}: ${item.name}` : `Empty ${meta.label}`}
      aria-pressed={selected}
    >
      {item ? (
        <img src={stockItemIconSrc(item)} alt="" className="absolute inset-0 h-full w-full object-contain p-1" />
      ) : (
        <span className={item ? '' : 'text-slate-600'} style={item ? { color: rarityColor } : undefined}>
          {meta.icon}
        </span>
      )}
      <span className="absolute bottom-0 left-0 right-0 text-[9px] text-slate-200 bg-black/55 text-center hidden sm:block">{meta.label}</span>
      {item?.itemLevel != null && (
        <span className="absolute bottom-0.5 right-1 text-[10px] font-mono font-bold text-slate-200 bg-black/70 px-0.5 rounded">
          {item.itemLevel}
        </span>
      )}
    </button>
  );
}

function ItemInspectCard({
  item,
  slotLabel,
  onClose,
  onUnequip,
  playerLevel = 1,
  engineMode,
}: {
  item: Item;
  slotLabel: string;
  onClose: () => void;
  onUnequip?: () => void;
  playerLevel?: number;
  engineMode?: GameState['engineMode'];
}) {
  const rarityColor = RARITY_COLORS[item.rarity];
  const mods = Object.entries(item.modifiers ?? {}).filter(([, v]) => typeof v === 'number' && v !== 0) as [AttributeKey, number][];
  const levelBlock = equipBlockReason(item, playerLevel, engineMode);

  return (
    <div
      className="sgm-turn-frame sgm-info-panel w-full max-w-sm rounded-lg border p-3 shadow-2xl"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="sgm-frame-header flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-serif text-sm font-bold leading-tight" style={{ color: rarityColor }}>{item.name}</h3>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {item.rarity}
            {item.itemType ? ` · ${item.itemType}` : ''}
            {` · ${slotLabel}`}
            {item.itemLevel != null ? ` · iLvl ${item.itemLevel}` : ''}
          </p>
          {levelBlock && (
            <p className="mt-1 text-[11px] text-amber-300/90">{levelBlock}</p>
          )}
        </div>
        <button type="button" onClick={onClose} className="shrink-0 rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-slate-200" title="Close">
          <X size={14} />
        </button>
      </div>
      {item.diceNotation && (
        <p className="mt-2 text-xs font-mono text-amber-300">{item.diceNotation}</p>
      )}
      {mods.length > 0 && (
        <ul className="mt-2 grid grid-cols-3 gap-1">
          {mods.map(([key, val]) => (
            <li key={key} className="rounded bg-slate-800/80 px-1.5 py-1 text-center">
              <div className="text-[9px] text-slate-500">{key}</div>
              <div className={`text-xs font-mono font-bold ${val > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {val > 0 ? `+${val}` : val}
              </div>
            </li>
          ))}
        </ul>
      )}
      {item.description && (
        <p className="mt-2 text-xs leading-relaxed text-slate-300">{item.description}</p>
      )}
      {item.provenance && (
        <p className="mt-1 text-[10px] text-slate-500">{item.provenance}</p>
      )}
      {!item.description && mods.length === 0 && !item.diceNotation && (
        <p className="mt-2 text-xs italic text-slate-500">No listed stats.</p>
      )}
      {item.equipped && onUnequip && (
        <button
          type="button"
          data-testid="unequip-item"
          onClick={onUnequip}
          className="sgm-sheet-btn mt-3 w-full px-2 py-1.5 text-xs"
        >
          Unequip
        </button>
      )}
    </div>
  );
}

function AttributeGrid({ state }: { state: GameState }) {
  const entries = visibleAttributes(state);
  if (entries.length === 0) {
    return (
      <p className="text-[11px] text-slate-500 italic">
        Full attributes unlock after your first rest, level-up, or tutorial boss.
      </p>
    );
  }

  return (
    <div className="grid grid-cols-3 gap-2">
      {entries.map(({ key, value }) => (
        <div key={key} className="rounded-md bg-slate-800/60 border border-slate-700 px-2 py-1.5 text-center">
          <div className="text-[10px] text-slate-500 font-medium">{key}</div>
          <div className="text-sm font-mono font-bold text-slate-100">{value == null ? '—' : value}</div>
        </div>
      ))}
    </div>
  );
}

function SidePanel({ state }: { state: GameState }) {
  const c = state.character;
  const shown = progressPanel(state);
  const reveal = state.statusReveal ?? (state.tutorialProgress?.fullStatusUnlocked ? 'full' : 'minimal');
  return (
    <div className="sgm-sheet-inset h-full w-64 space-y-4 overflow-y-auto border-l border-slate-800/60 bg-slate-950/95 p-3 sm:w-56">
      <div>
        <h3 className="sgm-info-heading mb-2 text-sm uppercase tracking-wider">Vitals</h3>
        <div className="space-y-2">
          <StatBar label="Health" current={c.hp} max={c.maxHp} color="bg-gradient-to-r from-rose-700 to-rose-500" icon={<Heart size={12} className="text-rose-400" />} />
          {(reveal !== 'minimal') && (
            <StatBar label="Mana" current={c.mp} max={c.maxMp} color="bg-gradient-to-r from-sky-600 to-sky-400" icon={<Droplet size={12} className="text-sky-400" />} />
          )}
          {reveal === 'full' && c.sp !== undefined && c.maxSp !== undefined && c.maxSp > 0 && (
            <StatBar label="Stamina" current={c.sp} max={c.maxSp} color="bg-gradient-to-r from-emerald-600 to-emerald-400" icon={<Zap size={12} className="text-emerald-400" />} />
          )}
        </div>
      </div>
      <div>
        <h3 className="sgm-info-heading mb-2 text-sm uppercase tracking-wider">Attributes</h3>
        <AttributeGrid state={state} />
      </div>
      <div>
        <h3 className="sgm-info-heading mb-2 text-sm uppercase tracking-wider">Progress</h3>
        <div className="space-y-1 text-xs text-slate-300">
          {shown.className && state.engineMode !== 'dnd' && <div className="flex justify-between"><span>Class</span><span className="font-bold">{shown.className}</span></div>}
          {shown.level != null && <div className="flex justify-between"><span>Level</span><span className="font-mono font-bold text-amber-400">{shown.level}</span></div>}
          {reveal !== 'minimal' && shown.xp && (
            <div className="flex justify-between"><span>XP</span><span className="font-mono">{shown.xp.xp}/{shown.xp.toNext}</span></div>
          )}
          {reveal === 'full' && c.armorClass != null && <div className="flex justify-between"><span>Armor Class</span><span className="font-mono font-bold">{c.armorClass}</span></div>}
          {state.engineMode === 'litrpg' && activeTitleOf(state) && (
            <div className="flex justify-between" data-testid="side-title"><span>Title</span><span className="font-bold text-amber-200">{activeTitleOf(state)!.name}</span></div>
          )}
          {(state.activeEncounter || state.roundCombat || (state.combatStance && state.combatStance !== 'balanced')) && (
            <div className="flex justify-between" data-testid="side-stance"><span>Stance</span><span>{stanceLabel(stanceOf(state))}</span></div>
          )}
          <div className="flex justify-between items-center gap-2">
            <span>{usesPurse(state) ? 'Coins' : 'Gold'}</span>
            <span className="sgm-coin-chip sgm-coin font-mono font-bold" data-testid="wealth-line">{usesPurse(state) ? wealthLine(state) : state.gold ?? 0}</span>
          </div>
        </div>
      </div>
      {c.conditions.length > 0 && (
        <div>
          <h3 className="sgm-info-heading mb-2 text-sm uppercase tracking-wider">Conditions</h3>
          <div className="flex flex-wrap gap-1">
            {c.conditions.map((cond) => (
              <span key={cond} className="rounded border border-rose-500/30 bg-rose-500/15 px-1.5 py-0.5 text-[10px] text-rose-300">{cond}</span>
            ))}
          </div>
        </div>
      )}
      {reveal === 'full' && c.bio && (
        <div>
          <h3 className="sgm-info-heading mb-2 text-sm uppercase tracking-wider">Biography</h3>
          <p className="text-xs leading-relaxed text-slate-300">{c.bio}</p>
        </div>
      )}
    </div>
  );
}

function EmptyTabContent({ message }: { message: string }) {
  return (
    <div className="flex items-center justify-center h-full text-slate-600 text-sm italic">{message}</div>
  );
}

function StoryPlatesTab({ state }: { state: GameState }) {
  const plates = state.memorableMoments?.storyPlates ?? [];
  const titles = state.engineMode === 'litrpg' ? earnedTitles(state) : [];
  const worn = state.engineMode === 'litrpg' ? activeTitleOf(state) : null;
  const keys = state.sandboxAwardKeys ?? [];
  const deeds = state.engineMode === 'litrpg' ? ACHIEVEMENTS.filter((a) => keys.includes(a.key)) : [];
  if (plates.length === 0 && titles.length === 0 && deeds.length === 0) {
    return (
      <EmptyTabContent message="No moments unlocked in this story yet. Lifetime tallies live on your Profile." />
    );
  }
  return (
    <div className="space-y-4">
      {state.engineMode === 'litrpg' && (
        <div className="space-y-2" data-testid="litrpg-titles">
          <p className="text-[11px] uppercase tracking-wider text-slate-500">Titles</p>
          {titles.length === 0 ? (
            <p className="text-xs text-slate-500">No titles earned yet. Titles come from deeds the engine records.</p>
          ) : (
            titles.map((t) => (
              <div key={t.id} className="sgm-sheet-inset rounded-lg border border-amber-900/40 bg-slate-900/60 px-3 py-2">
                <p className="text-sm font-medium text-amber-200">
                  {t.name}
                  {worn?.name === t.name ? ' · worn' : ''}
                </p>
                <p className="text-[11px] text-slate-500">{titlePerkText(t)}</p>
              </div>
            ))
          )}
          {deeds.length > 0 && (
            <>
              <p className="text-[11px] uppercase tracking-wider text-slate-500">Achievements</p>
              {deeds.map((a) => (
                <div key={a.key} className="rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2">
                  <p className="text-sm text-slate-200">{a.name}</p>
                  <p className="text-[11px] text-slate-500">{a.tier}</p>
                </div>
              ))}
            </>
          )}
        </div>
      )}
      <div className="space-y-2">
        <p className="text-[11px] uppercase tracking-wider text-slate-500">This story only</p>
        <p className="text-[11px] text-slate-500">
          Moments from this save. Counts across every campaign are on your Profile.
        </p>
        {plates.length === 0 ? (
          <p className="text-xs italic text-slate-600">No story moments unlocked yet.</p>
        ) : (
          plates.map((plate) => (
            <div
              key={plate.id}
              className="sgm-sheet-inset rounded-lg border border-amber-900/40 bg-slate-900/60 px-3 py-2"
            >
              <p className="text-sm font-medium text-amber-200">{plate.title}</p>
              <p className="text-[11px] text-slate-500">Turn {plate.turn}</p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/** Keep this tabletop character's build in the saved-sheet library, optionally as the default for new games. */
function SaveSheetButtons({ state }: { state: GameState }) {
  const [note, setNote] = useState<string | null>(null);
  const save = (asDefault: boolean) => {
    const sheet = sheetFromState(state);
    if (!sheet) return;
    const existing = listSheets().find((s) => s.name === sheet.name && JSON.stringify(s.picks) === JSON.stringify(sheet.picks));
    const kept = existing ?? sheet;
    if (!existing) keepSheet(kept);
    if (asDefault) setDefaultSheet(kept.id);
    setNote(asDefault ? `${kept.name} is your default sheet for new tabletop games.` : `${kept.name} saved to your sheets.`);
  };
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="tabletop-save-sheet">
      <button type="button" onClick={() => save(false)} className="sgm-sheet-btn px-2 py-1">Save to my sheets</button>
      <button type="button" onClick={() => save(true)} className="sgm-sheet-btn px-2 py-1">Make default</button>
      {note && <span className="text-emerald-300">{note}</span>}
    </div>
  );
}

function DndSheet({ state }: { state: GameState }) {
  const c = state.character;
  const sheet = deriveTabletopSheet(state);
  const attrRows = visibleAttributes(state);

  const modifier = (val: number) => Math.floor((val - 10) / 2);
  const fmtMod = (m: number) => (m >= 0 ? `+${m}` : `${m}`);
  const conditions = c.conditions.length > 0 && (
    <div>
      <h4 className="sgm-sheet-label text-xs mb-1">Conditions</h4>
      <div className="flex flex-wrap gap-1">
        {c.conditions.map((cond) => (
          <span key={cond} className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30">{cond}</span>
        ))}
      </div>
    </div>
  );

  if (sheet) {
    return (
      <TabletopSheetLayout
        name={c.name}
        sheet={sheet}
        hp={c.hp}
        hpMethod={c.srd?.hpMethod === 'roll' ? 'roll' : 'fixed'}
        inventory={state.inventory}
        concentration={state.roundCombat?.concentration ?? null}
        footer={
          <div className="space-y-2 text-xs">
            {houseRulesOf(state).strictEncumbrance && (
              <p className="sgm-sheet-label" data-testid="tabletop-carry">{carryLine(state.inventory, sheet.scores.STR, houseRulesOf(state).encumbrance, carriedCoinLb(state))}</p>
            )}
            {sheet.untrainedArmor && (
              <p className="text-amber-300" data-testid="tabletop-untrained-armor">
                Not trained in {sheet.untrainedArmor}: Disadvantage on Strength and Dexterity rolls, and no spellcasting.
              </p>
            )}
            <p className="sgm-sheet-label" data-testid="tabletop-table-rules">{tableRulesLine(state)}</p>
            <SaveSheetButtons state={state} />
            {conditions}
          </div>
        }
      />
    );
  }

  return (
    <div className="space-y-3 text-slate-200">
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {attrRows.map(({ key, value }) => {
          const val = value ?? 0;
          const mod = modifier(val);
          return (
            <div key={key} className="flex items-center justify-between rounded-md bg-slate-800/60 border border-slate-700 px-3 py-2">
              <span className="text-xs text-slate-400 font-medium">{key}</span>
              <div className="flex items-baseline gap-2">
                <span className="text-sm font-mono font-bold text-slate-100">{value == null ? '—' : val}</span>
                {value != null && <span className="text-xs font-mono text-emerald-400">{fmtMod(mod)}</span>}
              </div>
            </div>
          );
        })}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
        <div className="rounded-md bg-slate-800/60 border border-slate-700 px-3 py-2 flex justify-between"><span className="text-slate-400">AC</span><span className="font-mono font-bold">{c.armorClass ?? 10}</span></div>
        <div className="rounded-md bg-slate-800/60 border border-slate-700 px-3 py-2 flex justify-between"><span className="text-slate-400">HP</span><span className="font-mono font-bold">{c.hp}/{c.maxHp}</span></div>
        <div className="rounded-md bg-slate-800/60 border border-slate-700 px-3 py-2 flex justify-between"><span className="text-slate-400">Level</span><span className="font-mono font-bold">{c.level}</span></div>
      </div>
      {conditions}
    </div>
  );
}

function canTapEquip(item: Item): boolean {
  return !!item.itemType && (item.itemType === 'weapon' || item.itemType === 'armor' || item.itemType === 'accessory');
}

function InventoryPanel({
  state,
  onToggleEquip,
}: {
  state: GameState;
  onToggleEquip?: (item: Item) => void;
}) {
  const bags = state.containers ?? [];
  const items = state.inventory ?? [];
  const [expandedBagId, setExpandedBagId] = useState<string | null>(bags[0]?.id ?? null);

  const gearButton = (item: Item) => {
    if (!onToggleEquip || !canTapEquip(item)) return null;
    return (
      <button
        type="button"
        data-testid={item.equipped ? `unequip-${item.id}` : `equip-${item.id}`}
        onClick={(e) => {
          e.stopPropagation();
          onToggleEquip(item);
        }}
        className="shrink-0 rounded border border-slate-600 bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-200 hover:border-slate-400"
      >
        {item.equipped ? 'Unequip' : 'Equip'}
      </button>
    );
  };

  return (
    <div className="space-y-3 text-left">
      {bags.length > 0 && (
        <div>
          <h4 className="mb-1 text-[10px] font-medium uppercase tracking-wider text-slate-500">Containers</h4>
          <ul className="space-y-1">
            {bags.map((bag) => {
              const contents = getItemsInContainer(state, bag.id);
              const used = contents.length;
              const expanded = expandedBagId === bag.id;
              return (
                <li key={bag.id}>
                  <button
                    type="button"
                    onClick={() => setExpandedBagId(expanded ? null : bag.id)}
                    className="w-full rounded border border-slate-700 bg-slate-900/60 px-2 py-1.5 text-left text-xs text-slate-200 hover:border-slate-600 transition"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span>
                        <span className="font-medium">{bag.name}</span>
                        <span className="ml-2 text-slate-500">{used}/{bag.capacity} slots · {bag.kind ?? 'physical'}</span>
                      </span>
                      {expanded ? <ChevronUp size={12} className="shrink-0 text-slate-500" /> : <ChevronDown size={12} className="shrink-0 text-slate-500" />}
                    </div>
                    {expanded && (
                      <div className="mt-1.5 pt-1.5 border-t border-slate-800 space-y-1">
                        <div className="text-[10px] text-slate-400 font-medium">Contents:</div>
                        {contents.length > 0 ? (
                          contents.map((item) => (
                            <div key={item.id} className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
                              <span className="truncate">• {item.name}</span>
                              <span className="flex shrink-0 items-center gap-1 text-slate-500">
                                {item.equipped
                                  ? <span className="text-emerald-400">equipped{item.slot ? ` · ${wornSlotLabel(item.slot)}` : ''}</span>
                                  : item.quantity > 1 ? `x${item.quantity}` : null}
                                {gearButton(item)}
                              </span>
                            </div>
                          ))
                        ) : (
                          <div className="text-[11px] italic text-slate-500">Bag is empty</div>
                        )}
                      </div>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <div>
        <h4 className="mb-1 text-[10px] font-medium uppercase tracking-wider text-slate-500">Carried</h4>
        {items.length === 0 ? (
          <p className="text-xs italic text-slate-500">Nothing carried.</p>
        ) : (
          <ul className="space-y-1.5">
            {items.map((it) => (
              <li key={it.id} className="rounded border border-slate-700 bg-slate-900/60 px-2 py-1.5">
                <div className="flex items-center justify-between gap-2">
                  <img src={stockItemIconSrc(it)} alt="" className="h-8 w-8 shrink-0 rounded object-contain border border-slate-700 bg-slate-950 p-0.5" />
                  <span className="text-xs font-medium text-slate-100 flex-1 truncate">{it.name}</span>
                  <span className="shrink-0 text-[10px] text-slate-500">
                    {it.equipped ? `Equipped${it.slot ? ` · ${wornSlotLabel(it.slot)}` : ''}` : `x${it.quantity}`}
                  </span>
                  {gearButton(it)}
                </div>
                {typeof it.description === 'string' && it.description && (
                  <p className="mt-0.5 text-[11px] text-slate-400">{it.description}</p>
                )}
                {it.provenance && <p className="text-[10px] text-slate-600">{it.provenance}</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function PaperDoll({
  state,
  equipped,
  inspect,
  onSelect,
}: {
  state: GameState;
  equipped: Record<WornDisplaySlot, Item | undefined>;
  inspect: { item: Item; slotKey: WornDisplaySlot } | null;
  onSelect: (item: Item | undefined, slotKey: WornDisplaySlot) => void;
}) {
  const c = state.character;

  return (
    <div className="relative flex h-full min-h-0 w-full items-center justify-center gap-2 px-2 py-3 sm:gap-3 sm:px-4">
      <div className="flex h-full flex-col justify-center gap-2">
        {LEFT_SLOTS.map((slotKey) => (
          <EquipSlot
            key={slotKey}
            slotKey={slotKey}
            item={equipped[slotKey]}
            selected={inspect?.slotKey === slotKey}
            onSelect={onSelect}
          />
        ))}
      </div>

      <div className="relative flex h-full min-h-0 min-w-0 flex-1 items-center justify-center">
        <div className="sgm-turn-frame sgm-info-panel relative h-full w-auto max-w-[min(100%,16rem)] overflow-hidden rounded-lg border-2 aspect-[3/5] sm:max-w-[min(100%,20rem)]">
          <img src={stockPortraitSrc(state)} alt={c.name} className="h-full w-full object-contain object-top" />
        </div>
      </div>

      <div className="flex h-full flex-col justify-center gap-2">
        {RIGHT_SLOTS.map((slotKey) => (
          <EquipSlot
            key={slotKey}
            slotKey={slotKey}
            item={equipped[slotKey]}
            selected={inspect?.slotKey === slotKey}
            onSelect={onSelect}
          />
        ))}
      </div>
    </div>
  );
}

export function CharacterWindow({ isOpen, onClose, state, settings, initialTab, onStateChange, onToast, onSpendStatPoints }: Props) {
  const [sidePanelOpen, setSidePanelOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<BottomTab>(initialTab ?? 'character');
  const [inspect, setInspect] = useState<{ item: Item; slotKey: WornDisplaySlot } | null>(null);

  const equipped = useMemo(() => wornGearBySlot(state.inventory), [state.inventory]);

  const onCharacter = activeTab === 'character';

  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);

  if (!isOpen) return null;

  const c = state.character;
  // Every tab reads the save; spells, slots and attunement live on Progress, fights on the play screen.
  const tabletop = state.engineMode === 'dnd';
  const tabs: { key: BottomTab; label: string; icon: React.ReactNode }[] = [
    { key: 'character', label: 'Character', icon: <UserRound size={14} /> },
    { key: 'inventory', label: 'Bags', icon: <Backpack size={14} /> },
    { key: 'sheet', label: tabletop ? 'Ready-made' : 'Status', icon: <ScrollText size={14} /> },
    { key: 'progression', label: 'Progress', icon: <TrendingUp size={14} /> },
    { key: 'titles', label: 'Titles', icon: <Trophy size={14} /> },
  ];

  if (state.engineMode === 'dnd') {
    tabs.push({ key: 'dnd', label: 'Tabletop Sheet', icon: <ScrollText size={14} /> });
  }

  const applyGear = (result: ReturnType<typeof equipItem>) => {
    if (!result.ok) {
      if (result.blockedLine) onToast?.(result.blockedLine, 'info');
      return;
    }
    onStateChange?.(result.state);
    if (result.line) onToast?.(result.line, 'success');
  };

  const handleToggleEquip = (item: Item) => {
    if (!onStateChange) return;
    applyGear(item.equipped ? unequipItem(state, item.id) : equipItem(state, item.id));
    setInspect(null);
  };

  const handleSelect = (item: Item | undefined, slotKey: WornDisplaySlot) => {
    if (!item) {
      setInspect(null);
      return;
    }
    setInspect((prev) => (prev?.slotKey === slotKey ? null : { item, slotKey }));
  };

  const handleTab = (key: BottomTab) => {
    setInspect(null);
    setActiveTab(key);
    if (key !== 'character') setSidePanelOpen(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/80 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="sgm-turn-frame sgm-info-panel relative flex h-[100dvh] w-full max-w-3xl flex-col overflow-hidden text-slate-100 shadow-2xl sm:h-[85vh] sm:max-h-[85vh] sm:rounded-xl sm:border">
        <div className="sgm-turn-frame-bar h-1 w-full shrink-0" />

        <div className="sgm-frame-header flex shrink-0 items-center justify-between border-b border-slate-800/80 bg-black/20 py-3 pr-4">
          <div className="flex min-w-0 flex-1 items-center gap-3 pr-2">
            <div className="min-w-0">
              <h2 className="sgm-info-heading relative z-[3] truncate text-lg font-bold">{c.name}</h2>
              <span className="sgm-equipped-set relative z-[3] mt-0.5 block truncate" title={equippedSetLabel(settings.uiThemeId)}>
                {equippedSetLabel(settings.uiThemeId)}
              </span>
            </div>
            {progressPanel(state).level != null && <span className="shrink-0 text-xs text-slate-500">Level {c.level}</span>}
          </div>
          <div className="flex items-center gap-2">
            {onCharacter && (
              <button
                type="button"
                onClick={() => setSidePanelOpen((o) => !o)}
                aria-pressed={sidePanelOpen}
                className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
                  sidePanelOpen
                    ? 'sgm-info-tab-on'
                    : 'border-slate-700 bg-slate-800 text-slate-300'
                }`}
              >
                {sidePanelOpen ? 'Hide stats' : 'Show stats'}
              </button>
            )}
            <button onClick={onClose} className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition-colors" title="Close">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          {onCharacter ? (
            <div className="relative min-h-0 min-w-0 flex-1">
              <PaperDoll
                state={state}
                equipped={equipped}
                inspect={inspect}
                onSelect={handleSelect}
              />
              {onCharacter && (
                <button
                  type="button"
                  onClick={() => setSidePanelOpen((o) => !o)}
                  className="absolute right-0 top-1/2 z-[5] -translate-y-1/2 rounded-l-md border border-r-0 border-slate-700 bg-slate-900/90 p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                  title={sidePanelOpen ? 'Hide stats' : 'Show stats'}
                  aria-label={sidePanelOpen ? 'Hide stats' : 'Show stats'}
                >
                  {sidePanelOpen ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
                </button>
              )}
            </div>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {activeTab === 'inventory' && (
                <InventoryPanel state={state} onToggleEquip={onStateChange ? handleToggleEquip : undefined} />
              )}
              {activeTab === 'titles' && <StoryPlatesTab state={state} />}
              {activeTab === 'dnd' && <DndSheet state={state} />}
              {activeTab === 'sheet' && (
                <>
                  {progressPanel(state).statPointsToSpend > 0 && onSpendStatPoints ? (
                    <button
                      type="button"
                      data-testid="sheet-spend-stats"
                      onClick={() => {
                        onSpendStatPoints();
                        onClose();
                      }}
                      className="mb-3 inline-flex min-h-[44px] items-center rounded-md border border-sky-500/50 bg-sky-950/50 px-3 py-1.5 text-[11px] font-medium text-sky-100 hover:bg-sky-900/60"
                    >
                      Spend stat points
                    </button>
                  ) : null}
                  <CharacterSheetView state={state} uiThemeId={settings.uiThemeId} />
                </>
              )}
              {activeTab === 'progression' && (
                <CharacterProgression
                  state={state}
                  onSpendStatPoints={
                    onSpendStatPoints
                      ? () => {
                          onSpendStatPoints();
                          onClose();
                        }
                      : undefined
                  }
                />
              )}
            </div>
          )}

          {onCharacter && sidePanelOpen && (
            <>
              <button
                type="button"
                className="absolute inset-0 z-10 bg-black/50 sm:hidden"
                aria-label="Hide stats"
                onClick={() => setSidePanelOpen(false)}
              />
              <div className="absolute inset-y-0 right-0 z-20 border-l border-slate-800 sm:relative sm:z-0">
                <SidePanel state={state} />
              </div>
            </>
          )}

          {inspect && (
            <div
              className="absolute inset-0 z-30 flex items-end justify-center bg-black/50 p-3 sm:items-center"
              onClick={() => setInspect(null)}
            >
              <ItemInspectCard
                item={inspect.item}
                slotLabel={SLOT_META[inspect.slotKey].label}
                onClose={() => setInspect(null)}
                onUnequip={onStateChange && inspect.item.equipped ? () => handleToggleEquip(inspect.item) : undefined}
                playerLevel={state.character?.level ?? 1}
                engineMode={state.engineMode}
              />
            </div>
          )}
        </div>

        <ModalTabStrip
          variant="footer"
          aria-label="Adventurer tabs"
          tabs={tabs.map((tab) => ({ id: tab.key, label: tab.label, icon: tab.icon }))}
          activeId={activeTab}
          onChange={(id) => handleTab(id as BottomTab)}
        />
      </div>
    </div>
  );
}
