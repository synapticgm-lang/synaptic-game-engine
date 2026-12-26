import { useState } from 'react';
import { X, Backpack, Swords, Heart, Zap, Plus, Search, Trash2, Save, ChevronDown, ChevronUp, Shield, Layers, AlertTriangle } from 'lucide-react';
import type { GameState, Rarity, LoreCard, LoreCardType } from '@/game/types';
import { RARITY_COLORS } from '@/game/types';
import { computeInventoryCapacity, getItemsInContainer } from '@/game/inventory';
import { findEquippedInSlot, type DisplayEquipSlot } from '@/game/wornGear';
import { equippedSetLabel } from '@/game/uiTheme';
import { progressPanel } from '@/game/progressPanel';
import { approvalBandLabel } from '@/game/rules/companions';
import { SgmIcon, type GameIconName } from './icons/SgmIcon';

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

  const c = state.character;
  const shown = progressPanel(state);
  const setLabel = equippedSetLabel(uiThemeId);

  return (
    <>
      {open && <div className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={onClose} />}
      <aside
        data-open={open ? 'true' : 'false'}
        className={`sgm-info-panel sgm-mobile-drawer fixed right-0 top-0 h-[100svh] max-h-[100dvh] w-80 transform overflow-y-auto overflow-x-hidden border-l transition-transform duration-300 lg:static lg:z-0 lg:h-full lg:w-80 lg:translate-x-0 lg:visible lg:pointer-events-auto ${open ? 'z-40 translate-x-0 max-lg:visible max-lg:pointer-events-auto' : 'translate-x-full max-lg:invisible max-lg:pointer-events-none max-lg:-z-10 lg:translate-x-0 lg:visible lg:pointer-events-auto'}`}
      >
        <div className="flex items-center justify-between border-b border-[color:color-mix(in_srgb,var(--sgm-accent,#64748b)_28%,#44403c)] px-4 py-3">
          <span className="sgm-info-heading">Adventurer Panel</span>
          <button onClick={onClose} className="sgm-panel-muted hover:text-[color:var(--sgm-text,#e2e8f0)]"><X size={18} /></button>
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

            <div className="sgm-panel-muted grid grid-cols-2 gap-2 text-xs">
              <span className="flex items-center gap-1"><Heart size={12} className="text-rose-500" /> {c.hp}/{c.maxHp}</span>
              {typeof c.mp === 'number' && (c.maxMp ?? 0) > 0 && (
                <span className="flex items-center gap-1"><Zap size={12} className="text-sky-400" /> {c.mp}/{c.maxMp}</span>
              )}
              {typeof c.sp === 'number' && (c.maxSp ?? 0) > 0 && <span>SP {c.sp}/{c.maxSp}</span>}
              {shown.level != null && <span>Lv {shown.level}</span>}
            </div>
            <div className="sgm-panel-muted mt-2 grid grid-cols-3 gap-1 border-t border-[color:color-mix(in_srgb,var(--sgm-accent,#64748b)_22%,#44403c)] pt-2 text-[10px]">
              {Object.entries(c.attributes ?? {}).map(([k, v]) => (
                <span key={k}>{k} {v}</span>
              ))}
            </div>

            {/* Expandable Character Profile & Equipment */}
            {showProfile && (
              <div className="mt-3 space-y-3 border-t border-[color:color-mix(in_srgb,var(--sgm-accent,#64748b)_22%,#44403c)] pt-3">
                <div className="flex flex-col items-center">
                  <div className="sgm-info-slot-on sgm-panel-card mb-1 flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border-2">
                    <SgmIcon name="checked-shield" size={28} />
                  </div>
                  <div className="sgm-panel-text text-xs font-semibold">{c.name}</div>
                  {shown.className && <div className="sgm-panel-muted text-[10px]">Class: {shown.className}</div>}
                </div>

                <div>
                  <div className="sgm-panel-muted mb-1 text-[10px] uppercase tracking-wider">Equipped Gear</div>
                  <div className="space-y-1">
                    {EQUIP_SLOTS.map(slot => {
                      const item = findEquippedInSlot(state.inventory, slot);
                      if (!item) {
                        return (
                          <div key={slot} className="sgm-panel-card sgm-panel-muted flex items-center justify-between rounded px-2 py-1 text-[11px]">
                            <span>{slot}</span>
                            <span className="italic">empty</span>
                          </div>
                        );
                      }
                      const color = RARITY_COLORS[item.rarity] || '#cbd5e1';
                      return (
                        <div key={slot} className="sgm-panel-card flex items-center justify-between rounded px-2 py-1 text-[11px]">
                          <span className="sgm-panel-muted">{slot}</span>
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
          <div className="sgm-panel-card flex gap-1 rounded-lg p-1">
            {(['gear', 'materials', 'containers', 'companions', 'codex'] as const).map(t => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`flex-1 rounded-md px-2 py-1.5 text-xs font-medium capitalize transition-colors ${tab === t ? 'sgm-info-tab-on' : 'sgm-panel-muted hover:text-[color:var(--sgm-text,#e2e8f0)]'}`}
              >
                {t}
              </button>
            ))}
          </div>

          {/* Gear Tab */}
          {tab === 'gear' && (
            <div className="space-y-1.5">
              <CapacityBar state={state} />
              <div className="sgm-panel-muted text-[10px] uppercase tracking-wider">Equipped</div>
              {state.inventory.filter(i => i.equipped).map(i => (
                <ItemCard key={i.id} item={i} />
              ))}
              <div className="sgm-panel-muted mt-3 text-[10px] uppercase tracking-wider">Unequipped / Inventory</div>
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
                <p className="sgm-panel-muted text-xs">No containers equipped.</p>
              ) : (
                state.containers.map(con => {
                  const contents = getItemsInContainer(state, con.id);
                  const used = contents.length;
                  const expanded = expandedBagId === con.id;
                  return (
                    <div
                      key={con.id}
                      onClick={() => setExpandedBagId(expanded ? null : con.id)}
                      className="sgm-panel-card cursor-pointer rounded-lg p-2.5 transition"
                    >
                      <div className="flex items-center justify-between">
                        <span className="sgm-panel-text flex items-center gap-1.5 text-xs"><Backpack size={14} /> {con.name}</span>
                        <span className="sgm-panel-muted flex items-center gap-1.5 text-[10px]">
                          {used}/{con.capacity}
                          {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        </span>
                      </div>
                      <div className="sgm-sheet-bar mt-1.5">
                        <div className="sgm-info-fill h-full rounded-full" style={{ width: `${con.capacity > 0 ? (used / con.capacity) * 100 : 0}%` }} />
                      </div>
                      {expanded && (
                        <div className="mt-2 space-y-1 border-t border-[color:color-mix(in_srgb,var(--sgm-accent,#64748b)_22%,#44403c)] pt-2 pl-2">
                          <div className="sgm-panel-muted text-[10px] font-medium">Contents:</div>
                          {contents.length > 0 ? (
                            contents.map((item) => (
                              <div key={item.id} className="sgm-panel-text flex justify-between gap-2 text-xs">
                                <span className="truncate">• {item.name}</span>
                                <span className="sgm-panel-muted shrink-0">
                                  {item.equipped
                                    ? <span className="text-emerald-400">equipped{item.slot ? ` · ${item.slot}` : ''}</span>
                                    : item.quantity > 1 ? `x${item.quantity}` : null}
                                </span>
                              </div>
                            ))
                          ) : (
                            <div className="sgm-panel-muted text-[11px] italic">Bag is empty</div>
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
                <p className="sgm-panel-muted text-xs">No companions, mounts, or beasts.</p>
              ) : (
                state.companions.map(comp => (
                  <div key={comp.id} className="sgm-panel-card rounded-lg p-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="sgm-panel-text font-medium">{comp.name}</span>
                      <span className="sgm-panel-muted capitalize">{comp.type}</span>
                    </div>
                    <div className="sgm-panel-muted mt-1">{comp.role}</div>
                    {comp.recruited && (
                      <div className="mt-1 text-emerald-300" data-testid="companion-approval">Approval: {approvalBandLabel(state, comp.name)}</div>
                    )}
                    <div className="sgm-panel-muted mt-1 flex items-center gap-1"><Swords size={11} /> {comp.hp}/{comp.maxHp} HP</div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Codex Tab */}
          {tab === 'codex' && (
            <CodexTab lorebook={state.lorebook ?? []} onUpdate={onUpdateLorebook} />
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
    <div className="sgm-panel-card rounded-md border-l-2 px-2.5 py-1.5 text-xs" style={{ borderColor: color }}>
      <div className="flex items-center justify-between">
        <span className="font-medium" style={{ color }}>{item.name}</span>
        {item.quantity > 1 && <span className="sgm-panel-muted">x{item.quantity}</span>}
      </div>
      <div className="sgm-panel-muted flex items-center gap-2 text-[10px]">
        <span className="uppercase" style={{ color }}>{item.rarity}</span>
        {item.equipped && <span className="text-emerald-400">equipped{item.slot ? ` · ${item.slot}` : ''}</span>}
        {bonuses.length
          ? bonuses.map(([k, n]) => <span key={k}>{k} {n! > 0 ? '+' : ''}{n}</span>)
          : item.equipped ? <span className="sgm-panel-muted">no bonuses</span> : null}
      </div>
      {item.description && <div className="sgm-panel-muted text-[10px]">{item.description}</div>}
      {item.provenance && <div className="sgm-panel-muted text-[10px]">{item.provenance}</div>}
    </div>
  );
}

function CapacityBar({ state }: { state: GameState }) {
  const cap = computeInventoryCapacity(state);
  const pct = cap.totalSlots > 0 ? Math.min(100, (cap.usedSlots / cap.totalSlots) * 100) : 0;
  const isFull = cap.availableSlots === 0;

  return (
    <div className="sgm-panel-card rounded-md p-2">
      <div className="sgm-panel-muted mb-1 flex items-center justify-between text-[10px]">
        <span className="flex items-center gap-1"><Backpack size={11} /> Inventory</span>
        <span className={isFull ? 'text-rose-400 font-bold' : ''}>{cap.usedSlots}/{cap.totalSlots}</span>
      </div>
      <div className="sgm-sheet-bar overflow-hidden">
        <div className={`h-full rounded-full transition-all ${isFull ? 'bg-rose-500' : 'sgm-info-fill'}`} style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1">
        {cap.containerBreakdown.map((c, i) => (
          <span key={i} className={`rounded border px-1.5 py-0.5 text-[9px] ${c.kind === 'magical' ? 'border-purple-500/30 bg-purple-500/10 text-purple-300' : 'sgm-panel-card sgm-panel-muted'}`}>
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
      <div className="sgm-panel-card rounded-md p-2">
        <div className="sgm-panel-muted mb-1 flex items-center justify-between text-[10px]">
          <span className="flex items-center gap-1"><Layers size={11} /> Materials</span>
          <span>{cap.materialsUsed} / {cap.materialsSlots === 0 && cap.hasMagicalContainer ? '∞' : cap.materialsSlots || '—'}</span>
        </div>
        {!cap.hasMagicalContainer && (
          <div className="sgm-sheet-bar overflow-hidden">
            <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${matPct}%` }} />
          </div>
        )}
        <div className="mt-1.5">
          {cap.hasMagicalContainer ? (
            <p className="text-[9px] text-purple-300/70 flex items-center gap-1"><Layers size={9} /> Magical container active — materials stack infinitely.</p>
          ) : (
            <p className="sgm-panel-muted flex items-center gap-1 text-[9px]"><AlertTriangle size={9} /> No materials container — mats use inventory slots.</p>
          )}
        </div>
      </div>

      {state.materials.length === 0 ? (
        <p className="sgm-panel-muted py-4 text-center text-xs">No crafting materials yet. Salvage items to obtain materials.</p>
      ) : (
        state.materials.map((mat) => (
          <div key={mat.id} className="sgm-panel-card rounded-md border-l-2 px-2.5 py-1.5 text-xs" style={{ borderColor: RARITY_COLORS[mat.rarity] }}>
            <div className="flex items-center justify-between">
              <span className="font-medium" style={{ color: RARITY_COLORS[mat.rarity] }}>{mat.name}</span>
              <span className="sgm-panel-muted">x{mat.quantity}</span>
            </div>
            <div className="sgm-panel-muted text-[10px] uppercase">{mat.rarity}</div>
          </div>
        ))
      )}
    </div>
  );
}

const LORE_TYPES: LoreCardType[] = ['npc', 'location', 'item', 'quest', 'faction', 'lore'];
const LORE_TYPE_ICONS: Record<LoreCardType, GameIconName> = {
  npc: 'person', location: 'position-marker', item: 'broadsword', quest: 'flag-objective', faction: 'crossed-swords', lore: 'scroll-unfurled',
};

function CodexTab({ lorebook, onUpdate }: { lorebook: LoreCard[]; onUpdate?: (cards: LoreCard[]) => void }) {
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<LoreCard | null>(null);
  const [creating, setCreating] = useState(false);

  const filtered = lorebook.filter(c => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return c.name.toLowerCase().includes(q) || c.summary.toLowerCase().includes(q) || c.keywords.some(k => k.toLowerCase().includes(q));
  });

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

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search size={14} className="sgm-panel-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search codex..."
            className="sgm-panel-input w-full rounded-lg py-1.5 pl-8 pr-3 text-xs focus:border-[color:var(--sgm-accent,#ef4444)] focus:outline-none"
          />
        </div>
        <button
          onClick={() => setCreating(true)}
          className="sgm-info-fill flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-white transition-colors"
        >
          <Plus size={14} /> New
        </button>
      </div>

      {filtered.length === 0 ? (
        <p className="sgm-panel-muted py-6 text-center text-xs">
          {lorebook.length === 0 ? 'No lore entries yet. The GM will auto-create cards as you explore.' : 'No matching entries.'}
        </p>
      ) : (
        filtered.map(card => (
          <button
            key={card.id}
            onClick={() => setEditing(card)}
            className="sgm-panel-card w-full rounded-lg p-2.5 text-left transition-colors"
          >
            <div className="flex items-center gap-2">
              <SgmIcon name={LORE_TYPE_ICONS[card.type]} size={14} />
              <span className="sgm-panel-text flex-1 text-xs font-medium">{card.name}</span>
              <span className="sgm-panel-muted text-[10px] uppercase">{card.type}</span>
            </div>
            <p className="sgm-panel-muted mt-1 line-clamp-2 text-[11px]">{card.summary}</p>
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
        <span className="sgm-panel-text text-sm font-medium">{card ? 'Edit Entry' : 'New Entry'}</span>
        <button onClick={onCancel} className="sgm-panel-muted hover:text-[color:var(--sgm-text,#e2e8f0)]"><X size={16} /></button>
      </div>
      <div>
        <label className="sgm-panel-muted mb-1 block text-[11px]">Name</label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="sgm-panel-input w-full rounded-lg px-3 py-1.5 text-xs focus:border-[color:var(--sgm-accent,#ef4444)] focus:outline-none"
        />
      </div>
      <div>
        <label className="sgm-panel-muted mb-1 block text-[11px]">Type</label>
        <select
          value={type}
          onChange={(e) => setType(e.target.value as LoreCardType)}
          className="sgm-panel-input w-full rounded-lg px-3 py-1.5 text-xs focus:border-[color:var(--sgm-accent,#ef4444)] focus:outline-none"
        >
          {LORE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
      <div>
        <label className="sgm-panel-muted mb-1 block text-[11px]">Keywords (comma-separated; the GM recalls this card when one comes up)</label>
        <input
          value={keywords}
          onChange={(e) => setKeywords(e.target.value)}
          className="sgm-panel-input w-full rounded-lg px-3 py-1.5 text-xs focus:border-[color:var(--sgm-accent,#ef4444)] focus:outline-none"
        />
      </div>
      <div>
        <label className="sgm-panel-muted mb-1 block text-[11px]">Summary</label>
        <textarea
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          rows={3}
          className="sgm-panel-input w-full resize-none rounded-lg px-3 py-1.5 text-xs focus:border-[color:var(--sgm-accent,#ef4444)] focus:outline-none"
        />
      </div>
      <div className="flex justify-end gap-2">
        {onDelete && (
          <button onClick={onDelete} className="mr-auto flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs text-rose-400 hover:bg-rose-950/40">
            <Trash2 size={12} /> Delete
          </button>
        )}
        <button onClick={onCancel} className="sgm-panel-muted rounded-lg px-3 py-1.5 text-xs">Cancel</button>
        <button onClick={handleSave} className="sgm-info-fill rounded-lg px-3 py-1.5 text-xs font-medium text-white">Save</button>
      </div>
    </div>
  );
}