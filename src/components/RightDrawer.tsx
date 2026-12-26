import { useState } from 'react';
import { X, Backpack, Swords, Heart, Zap, Plus, Search, Trash2, ChevronDown, ChevronUp, Layers, AlertTriangle } from 'lucide-react';
import type { GameState, Rarity, LoreCard, LoreCardType } from '@/game/types';
import { RARITY_COLORS } from '@/game/types';
import { computeInventoryCapacity, getItemsInContainer } from '@/game/inventory';
import { findEquippedInSlot, type DisplayEquipSlot } from '@/game/wornGear';
import { equippedSetLabel } from '@/game/uiTheme';
import { progressPanel } from '@/game/progressPanel';
import { approvalBandLabel } from '@/game/rules/companions';
import { filterWorldCodex, worldCodexEntries, WORLD_CODEX_KINDS, type WorldCodexEntry, type WorldCodexFilter } from '@/game/worldCodex';
import { SgmIcon, type GameIconName } from './icons/SgmIcon';
import { useDrawerEscape } from './useModalShell';

interface Props {
  state: GameState;
  open: boolean;
  onClose: () => void;
  onUpdateLorebook?: (cards: LoreCard[]) => void;
  uiThemeId?: string;
}

const EQUIP_SLOTS: DisplayEquipSlot[] = ['Head', 'Shoulders', 'Chest', 'Main Hand', 'Off Hand', 'Legs', 'Feet'];

export function RightDrawer({ state, open, onClose, onUpdateLorebook, uiThemeId }: Props) {
  const [tab, setTab] = useState<'gear' | 'materials' | 'containers' | 'companions' | 'codex'>('gear');
  const [showProfile, setShowProfile] = useState(false);
  const [activeItemId, setActiveItemId] = useState<string | null>(null);
  const [expandedBagId, setExpandedBagId] = useState<string | null>(null);
  useDrawerEscape(open, onClose);

  const c = state.character;
  const shown = progressPanel(state);
  const setLabel = equippedSetLabel(uiThemeId);

  return (
    <>
      {open && <div className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={onClose} />}
      <aside
        data-open={open ? 'true' : 'false'}
        aria-label="Adventurer panel"
        className={`sgm-info-panel sgm-mobile-drawer fixed right-0 top-0 h-[100svh] max-h-[100dvh] w-80 max-w-[100vw] transform overflow-y-auto overflow-x-hidden border-l transition-transform duration-300 lg:static lg:z-0 lg:h-full lg:w-80 lg:translate-x-0 lg:visible lg:pointer-events-auto ${open ? 'z-40 translate-x-0 max-lg:visible max-lg:pointer-events-auto' : 'translate-x-full max-lg:invisible max-lg:pointer-events-none max-lg:-z-10 lg:translate-x-0 lg:visible lg:pointer-events-auto'}`}
      >
        <div className="flex items-center justify-between border-b border-[color:color-mix(in_srgb,var(--sgm-accent,#64748b)_28%,#44403c)] px-4 py-3">
          <span className="sgm-info-heading">Adventurer Panel</span>
          <button type="button" onClick={onClose} aria-label="Close adventurer panel" className="flex h-11 w-11 items-center justify-center text-slate-400 hover:text-slate-200"><X size={18} /></button>
        </div>

        <div className="p-4 space-y-4">
          {/* Adventurer Summary Card */}
          <div className="sgm-turn-frame sgm-info-panel rounded-lg border p-3">
            <div className="sgm-frame-header flex items-start justify-between gap-2 mb-2">
              <div className="min-w-0 flex-1">
                <span className="sgm-info-heading relative z-[3] text-sm block truncate">{c.name || 'Adventurer'}</span>
                <span className="sgm-equipped-set relative z-[3] mt-0.5 block truncate" title={setLabel}>{setLabel}</span>
              </div>
              <button
                onClick={() => setShowProfile(!showProfile)}
                className="sgm-info-tab-on shrink-0 text-[10px] px-2 py-0.5 rounded border transition"
              >
                {showProfile ? 'Hide Profile' : 'Show Profile'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs text-slate-400">
              <span className="flex items-center gap-1"><Heart size={12} className="text-rose-500" /> {c.hp}/{c.maxHp}</span>
              {typeof c.mp === 'number' && (c.maxMp ?? 0) > 0 && (
                <span className="flex items-center gap-1"><Zap size={12} className="text-sky-400" /> {c.mp}/{c.maxMp}</span>
              )}
              {typeof c.sp === 'number' && (c.maxSp ?? 0) > 0 && <span>SP {c.sp}/{c.maxSp}</span>}
              {shown.level != null && <span>Lv {shown.level}</span>}
            </div>
            <div className="mt-2 grid grid-cols-3 gap-1 text-[10px] text-slate-500 border-t border-[color:color-mix(in_srgb,var(--sgm-accent,#64748b)_22%,#44403c)] pt-2">
              {Object.entries(c.attributes ?? {}).map(([k, v]) => (
                <span key={k}>{k} {v}</span>
              ))}
            </div>

            {/* Expandable Character Profile & Equipment */}
            {showProfile && (
              <div className="mt-3 pt-3 border-t border-slate-800 space-y-3">
                <div className="flex flex-col items-center">
                  <div className="sgm-info-slot-on w-16 h-16 rounded-full bg-slate-800 border-2 overflow-hidden mb-1 flex items-center justify-center text-slate-400">
                    <SgmIcon name="checked-shield" size={28} />
                  </div>
                  <div className="text-xs font-semibold text-slate-200">{c.name}</div>
                  {shown.className && <div className="text-[10px] text-slate-400">Class: {shown.className}</div>}
                </div>

                <div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-1">Equipped Gear</div>
                  <div className="space-y-1">
                    {EQUIP_SLOTS.map(slot => {
                      const item = findEquippedInSlot(state.inventory, slot);
                      if (!item) {
                        return (
                          <div key={slot} className="flex items-center justify-between rounded bg-slate-950/50 px-2 py-1 text-[11px] text-slate-600">
                            <span>{slot}</span>
                            <span className="italic">empty</span>
                          </div>
                        );
                      }
                      const color = RARITY_COLORS[item.rarity] || '#cbd5e1';
                      return (
                        <div key={slot} className="flex items-center justify-between rounded bg-slate-950 px-2 py-1 text-[11px]">
                          <span className="text-slate-500">{slot}</span>
                          <span className="font-medium truncate max-w-[120px]" style={{ color }}>{item.name}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Navigation Tabs */}
          <div className="flex flex-wrap gap-1 rounded-lg bg-slate-900 p-1" role="tablist" aria-label="Adventurer panel tabs">
            {(['gear', 'materials', 'containers', 'companions', 'codex'] as const).map(t => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={`min-h-[44px] flex-1 rounded-md px-2 py-1.5 text-xs font-medium capitalize transition-colors ${tab === t ? 'sgm-info-tab-on' : 'text-slate-400 hover:text-slate-200'}`}
              >
                {t}
              </button>
            ))}
          </div>

          {/* Gear Tab */}
          {tab === 'gear' && (
            <div className="space-y-1.5">
              <CapacityBar state={state} />
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Equipped</div>
              {state.inventory.filter(i => i.equipped).map(i => (
                <ItemCard key={i.id} item={i} />
              ))}
              <div className="mt-3 text-[10px] uppercase tracking-wider text-slate-500">Unequipped / Inventory</div>
              {state.inventory.filter(i => !i.equipped).map(i => (
                <ItemCard key={i.id} item={i} />
              ))}
            </div>
          )}

          {/* Materials Tab */}
          {tab === 'materials' && (
            <MaterialsTab state={state} />
          )}

          {/* Containers Tab with Bag Contents Dropdown */}
          {tab === 'containers' && (
            <div className="space-y-2">
              {state.containers.length === 0 ? (
                <p className="text-xs text-slate-500">No containers equipped.</p>
              ) : (
                state.containers.map(con => {
                  const contents = getItemsInContainer(state, con.id);
                  const used = contents.length;
                  const expanded = expandedBagId === con.id;
                  return (
                    <div
                      key={con.id}
                      onClick={() => setExpandedBagId(expanded ? null : con.id)}
                      className="cursor-pointer rounded-lg border border-slate-800 bg-slate-900 p-2.5 hover:border-slate-700 transition"
                    >
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-xs text-slate-200"><Backpack size={14} /> {con.name}</span>
                        <span className="flex items-center gap-1.5 text-[10px] text-slate-500">
                          {used}/{con.capacity}
                          {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-800">
                        <div className="sgm-info-fill h-full rounded-full" style={{ width: `${con.capacity > 0 ? (used / con.capacity) * 100 : 0}%` }} />
                      </div>
                      {expanded && (
                        <div className="mt-2 pt-2 border-t border-slate-800 space-y-1 pl-2">
                          <div className="text-[10px] text-slate-400 font-medium">Contents:</div>
                          {contents.length > 0 ? (
                            contents.map((item) => (
                              <div key={item.id} className="text-xs text-slate-300 flex justify-between gap-2">
                                <span className="truncate">• {item.name}</span>
                                <span className="shrink-0 text-slate-500">
                                  {item.equipped
                                    ? <span className="text-emerald-400">equipped{item.slot ? ` · ${item.slot}` : ''}</span>
                                    : item.quantity > 1 ? `x${item.quantity}` : null}
                                </span>
                              </div>
                            ))
                          ) : (
                            <div className="text-[11px] text-slate-500 italic">Bag is empty</div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Companions Tab */}
          {tab === 'companions' && (
            <div className="space-y-2">
              {state.companions.length === 0 ? (
                <p className="text-xs text-slate-500">No companions, mounts, or beasts.</p>
              ) : (
                state.companions.map(comp => (
                  <div key={comp.id} className="rounded-lg border border-slate-800 bg-slate-900 p-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-slate-200">{comp.name}</span>
                      <span className="capitalize text-slate-500">{comp.type}</span>
                    </div>
                    <div className="mt-1 text-slate-500">{comp.role}</div>
                    {comp.recruited && (
                      <div className="mt-1 text-emerald-300" data-testid="companion-approval">Approval: {approvalBandLabel(state, comp.name)}</div>
                    )}
                    <div className="mt-1 flex items-center gap-1 text-slate-500"><Swords size={11} /> {comp.hp}/{comp.maxHp} HP</div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Codex Tab */}
          {tab === 'codex' && (
            <CodexTab state={state} onUpdate={onUpdateLorebook} />
          )}
        </div>
      </aside>
    </>
  );
}

function ItemCard({ item }: { item: { name: string; rarity: Rarity; quantity: number; provenance?: string; description?: string; equipped?: boolean; slot?: string; modifiers?: Partial<Record<string, number>> } }) {
  const color = RARITY_COLORS[item.rarity] || '#cbd5e1';
  const bonuses = Object.entries(item.modifiers ?? {}).filter(([, n]) => typeof n === 'number' && n !== 0);
  return (
    <div className="rounded-md border-l-2 bg-slate-900 px-2.5 py-1.5 text-xs" style={{ borderColor: color }}>
      <div className="flex items-center justify-between">
        <span className="font-medium" style={{ color }}>{item.name}</span>
        {item.quantity > 1 && <span className="text-slate-500">x{item.quantity}</span>}
      </div>
      <div className="flex items-center gap-2 text-[10px] text-slate-500">
        <span className="uppercase" style={{ color }}>{item.rarity}</span>
        {item.equipped && <span className="text-emerald-400">equipped{item.slot ? ` · ${item.slot}` : ''}</span>}
        {bonuses.length
          ? bonuses.map(([k, n]) => <span key={k}>{k} {n! > 0 ? '+' : ''}{n}</span>)
          : item.equipped ? <span className="text-slate-600">no bonuses</span> : null}
      </div>
      {item.description && <div className="text-[10px] text-slate-400">{item.description}</div>}
      {item.provenance && <div className="text-[10px] text-slate-600">{item.provenance}</div>}
    </div>
  );
}

function CapacityBar({ state }: { state: GameState }) {
  const cap = computeInventoryCapacity(state);
  const pct = cap.totalSlots > 0 ? Math.min(100, (cap.usedSlots / cap.totalSlots) * 100) : 0;
  const isFull = cap.availableSlots === 0;

  return (
    <div className="rounded-md border border-slate-800 bg-slate-900 p-2">
      <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
        <span className="flex items-center gap-1"><Backpack size={11} /> Inventory</span>
        <span className={isFull ? 'text-rose-400 font-bold' : ''}>{cap.usedSlots}/{cap.totalSlots}</span>
      </div>
      <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
        <div className={`h-full rounded-full transition-all ${isFull ? 'bg-rose-500' : 'sgm-info-fill'}`} style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1">
        {cap.containerBreakdown.map((c, i) => (
          <span key={i} className={`text-[9px] px-1.5 py-0.5 rounded border ${c.kind === 'magical' ? 'border-purple-500/30 text-purple-300 bg-purple-500/10' : 'border-slate-700 text-slate-400 bg-slate-800/50'}`}>
            {c.name} ({c.used}/{c.capacity})
          </span>
        ))}
      </div>
    </div>
  );
}

function MaterialsTab({ state }: { state: GameState }) {
  const cap = computeInventoryCapacity(state);
  const matPct = cap.materialsSlots > 0 ? Math.min(100, (cap.materialsUsed / cap.materialsSlots) * 100) : 0;

  return (
    <div className="space-y-2">
      <div className="rounded-md border border-slate-800 bg-slate-900 p-2">
        <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
          <span className="flex items-center gap-1"><Layers size={11} /> Materials</span>
          <span>{cap.materialsUsed} / {cap.materialsSlots === 0 && cap.hasMagicalContainer ? '∞' : cap.materialsSlots || '—'}</span>
        </div>
        {!cap.hasMagicalContainer && (
          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${matPct}%` }} />
          </div>
        )}
        <div className="mt-1.5">
          {cap.hasMagicalContainer ? (
            <p className="text-[9px] text-purple-300/70 flex items-center gap-1"><Layers size={9} /> Magical container active — materials stack infinitely.</p>
          ) : (
            <p className="text-[9px] text-slate-500 flex items-center gap-1"><AlertTriangle size={9} /> No materials container — mats use inventory slots.</p>
          )}
        </div>
      </div>

      {state.materials.length === 0 ? (
        <p className="py-4 text-center text-xs text-slate-500">No crafting materials yet. Salvage items to obtain materials.</p>
      ) : (
        state.materials.map((mat) => (
          <div key={mat.id} className="rounded-md border-l-2 bg-slate-900 px-2.5 py-1.5 text-xs" style={{ borderColor: RARITY_COLORS[mat.rarity] }}>
            <div className="flex items-center justify-between">
              <span className="font-medium" style={{ color: RARITY_COLORS[mat.rarity] }}>{mat.name}</span>
              <span className="text-slate-500">x{mat.quantity}</span>
            </div>
            <div className="text-[10px] text-slate-500 uppercase">{mat.rarity}</div>
          </div>
        ))
      )}
    </div>
  );
}

const LORE_TYPES: LoreCardType[] = ['npc', 'location', 'item', 'quest', 'faction', 'lore'];
const CODEX_KIND_ICONS: Record<WorldCodexEntry['kind'], GameIconName> = {
  npc: 'person', place: 'position-marker', foe: 'broadsword', faction: 'crossed-swords', lore: 'scroll-unfurled',
};
const CODEX_FILTERS: WorldCodexFilter[] = ['all', ...WORLD_CODEX_KINDS];

function CodexTab({ state, onUpdate }: { state: GameState; onUpdate?: (cards: LoreCard[]) => void }) {
  const lorebook = state.lorebook ?? [];
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<WorldCodexFilter>('all');
  const [editing, setEditing] = useState<LoreCard | null>(null);
  const [creating, setCreating] = useState(false);
  const [picked, setPicked] = useState<WorldCodexEntry | null>(null);

  const entries = worldCodexEntries(state);
  const filtered = filterWorldCodex(entries, { query: search, kind });

  const handleSave = (card: LoreCard) => {
    if (!onUpdate) return;
    const existing = lorebook.findIndex(c => c.id === card.id);
    const updated = existing >= 0
      ? lorebook.map(c => (c.id === card.id ? card : c))
      : [...lorebook, card];
    onUpdate(updated);
    setEditing(null);
    setCreating(false);
  };

  const handleDelete = (id: string) => {
    if (!onUpdate) return;
    onUpdate(lorebook.filter(c => c.id !== id));
    setEditing(null);
  };

  if (creating || editing) {
    return (
      <LoreCardEditor
        card={editing}
        onSave={handleSave}
        onCancel={() => { setEditing(null); setCreating(false); }}
        onDelete={editing ? () => handleDelete(editing.id) : undefined}
      />
    );
  }

  if (picked) {
    return (
      <div className="space-y-3" data-testid="codex-detail">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium text-slate-200">{picked.name}</span>
          <button type="button" onClick={() => setPicked(null)} aria-label="Back to codex" className="flex h-11 min-w-[44px] items-center justify-center text-slate-400 hover:text-slate-200">
            <X size={16} />
          </button>
        </div>
        <p className="text-[10px] uppercase tracking-wider text-slate-500">{picked.kind}</p>
        {picked.role ? <p className="text-xs text-slate-300">Role: {picked.role}</p> : null}
        {picked.location ? <p className="text-xs text-slate-300">Place: {picked.location}</p> : null}
        {picked.status ? <p className="text-xs text-slate-300">Status: {picked.status}</p> : null}
        <p className="text-xs text-slate-400">{picked.summary}</p>
        {picked.source === 'lorebook' && picked.loreCard ? (
          <button
            type="button"
            onClick={() => { setEditing(picked.loreCard!); setPicked(null); }}
            className="min-h-[44px] rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200"
          >
            Edit note
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-2" data-testid="world-codex">
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search codex..."
            aria-label="Search codex"
            className="min-h-[44px] w-full rounded-lg border border-slate-700 bg-slate-800 py-1.5 pl-8 pr-3 text-xs text-slate-150 placeholder-slate-500 focus:border-[color:var(--sgm-accent,#ef4444)] focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="sgm-info-fill flex min-h-[44px] items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-white transition-colors"
        >
          <Plus size={14} /> New
        </button>
      </div>
      <div className="flex flex-wrap gap-1" role="tablist" aria-label="Codex filters">
        {CODEX_FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={kind === f}
            onClick={() => setKind(f)}
            className={`min-h-[44px] rounded-md px-2 py-1.5 text-[10px] font-medium capitalize ${kind === f ? 'sgm-info-tab-on' : 'text-slate-400 hover:text-slate-200'}`}
          >
            {f}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <p className="py-6 text-center text-xs text-slate-500">
          {entries.length === 0 ? 'No lore entries yet. Places, people, and foes appear here as you meet them.' : 'No matching entries.'}
        </p>
      ) : (
        filtered.map(entry => (
          <button
            key={entry.id}
            type="button"
            onClick={() => setPicked(entry)}
            className="min-h-[44px] w-full rounded-lg border border-slate-800 bg-slate-900 p-2.5 text-left transition-colors hover:bg-slate-800"
          >
            <div className="flex items-center gap-2">
              <SgmIcon name={CODEX_KIND_ICONS[entry.kind]} size={14} />
              <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-200">{entry.name}</span>
              <span className="text-[10px] uppercase text-slate-500">{entry.kind}</span>
            </div>
            <p className="mt-1 text-[11px] text-slate-400 line-clamp-2">
              {[entry.role, entry.location, entry.status].filter(Boolean).join(' · ') || entry.summary}
            </p>
          </button>
        ))
      )}
    </div>
  );
}

function LoreCardEditor({ card, onSave, onCancel, onDelete }: any) {
  const [name, setName] = useState(card?.name ?? '');
  const [type, setType] = useState<LoreCardType>(card?.type ?? 'npc');
  const [keywords, setKeywords] = useState((card?.keywords ?? []).join(', '));
  const [summary, setSummary] = useState(card?.summary ?? '');

  const handleSave = () => {
    if (!name.trim()) return;
    onSave({
      id: card?.id ?? `lore-${Date.now()}`,
      name: name.trim(),
      type,
      keywords: keywords.split(',').map((k: string) => k.trim()).filter(Boolean),
      summary: summary.trim(),
      lastSeenTurn: card?.lastSeenTurn ?? 0,
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-slate-200">{card ? 'Edit Entry' : 'New Entry'}</span>
        <button onClick={onCancel} className="text-slate-400 hover:text-slate-200"><X size={16} /></button>
      </div>
      <div>
        <label className="mb-1 block text-[11px] text-slate-500">Name</label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-100 focus:border-[color:var(--sgm-accent,#ef4444)] focus:outline-none"
        />
      </div>
      <div>
        <label className="mb-1 block text-[11px] text-slate-500">Type</label>
        <select
          value={type}
          onChange={(e) => setType(e.target.value as LoreCardType)}
          className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-100 focus:border-[color:var(--sgm-accent,#ef4444)] focus:outline-none"
        >
          {LORE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
      <div>
        <label className="mb-1 block text-[11px] text-slate-500">Keywords (comma-separated; the GM recalls this card when one comes up)</label>
        <input
          value={keywords}
          onChange={(e) => setKeywords(e.target.value)}
          className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-100 focus:border-[color:var(--sgm-accent,#ef4444)] focus:outline-none"
        />
      </div>
      <div>
        <label className="mb-1 block text-[11px] text-slate-500">Summary</label>
        <textarea
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          rows={3}
          className="w-full resize-none rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-100 focus:border-[color:var(--sgm-accent,#ef4444)] focus:outline-none"
        />
      </div>
      <div className="flex justify-end gap-2">
        {onDelete && (
          <button onClick={onDelete} className="mr-auto flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs text-rose-400 hover:bg-rose-950/40">
            <Trash2 size={12} /> Delete
          </button>
        )}
        <button onClick={onCancel} className="rounded-lg px-3 py-1.5 text-xs text-slate-400">Cancel</button>
        <button onClick={handleSave} className="sgm-info-fill rounded-lg px-3 py-1.5 text-xs font-medium text-white">Save</button>
      </div>
    </div>
  );
}