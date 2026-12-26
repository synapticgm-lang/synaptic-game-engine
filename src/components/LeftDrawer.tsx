import { X, ScrollText, Landmark, Users, Globe2 } from 'lucide-react';
import type { GameState } from '@/game/types';
import { visibleJournalQuests, activeDrawerQuests, resumeMainQuestFocus } from '@/game/questPlay';
import { discoveredPlaceKeys } from '@/game/places';
import { clockLabel, normalizeWorldLedger } from '@/game/worldSim';

interface Props {
  state: GameState;
  open: boolean;
  onClose: () => void;
  onResumeMain?: () => void;
}

export function LeftDrawer({ state, open, onClose, onResumeMain }: Props) {
  return (
    <>
      {open && <div className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={onClose} />}
      <aside
        data-open={open ? 'true' : 'false'}
        className={`sgm-info-panel sgm-mobile-drawer fixed left-0 top-0 h-[100svh] max-h-[100dvh] w-72 transform overflow-y-auto overflow-x-hidden border-r transition-transform duration-300 lg:static lg:z-0 lg:h-full lg:w-72 lg:translate-x-0 lg:visible lg:pointer-events-auto ${open ? 'z-40 translate-x-0 max-lg:visible max-lg:pointer-events-auto' : '-translate-x-full max-lg:invisible max-lg:pointer-events-none max-lg:-z-10 lg:translate-x-0 lg:visible lg:pointer-events-auto'}`}
      >
        <div className="flex items-center justify-between border-b border-[color:color-mix(in_srgb,var(--sgm-accent,#64748b)_28%,#44403c)] px-4 py-3 lg:hidden">
          <span className="sgm-info-heading">Journal</span>
          <button onClick={onClose} className="sgm-panel-muted hover:text-[color:var(--sgm-text,#e2e8f0)]"><X size={18} /></button>
        </div>

        <div className="space-y-5 p-4">
          <WorldSection state={state} />
          <SquadSection state={state} />
          <QuestsSection state={state} onResumeMain={onResumeMain} />
          <ShrinesSection state={state} />
        </div>
      </aside>
    </>
  );
}

function WorldSection({ state }: { state: GameState }) {
  const ledger = normalizeWorldLedger(state.worldLedger);
  const deals = ledger.deals.filter((d) => d.active);
  // Pack 12 fog-of-war: only show factions from discovered locations
  const allFactions = ledger.factionStandings ?? [];
  const factions = allFactions.filter((f) => {
    // Always show factions with notes (implies interaction)
    if (f.notes?.trim()) return true;
    // Check if faction is from a discovered location
    const factionKey = f.name.toLowerCase();
    return [...discoveredPlaceKeys(state), ...(state.places ?? []).filter((p) => p.discovered).map((p) => p.name)].some((locId) => {
      const locKey = locId.toLowerCase();
      return locKey.includes(factionKey) || factionKey.includes(locKey);
    });
  });
  const hasWork =
    deals.length > 0 || ledger.holdings.length > 0 || ledger.hostiles.length > 0 || factions.length > 0;

  const standingClass = (standing: string) => {
    if (standing === 'friendly' || standing === 'allied') return 'bg-emerald-900/60 text-emerald-300';
    if (standing === 'hostile' || standing === 'unfriendly') return 'bg-rose-900/60 text-rose-300';
    return 'bg-zinc-800 text-zinc-300';
  };

  return (
    <section>
      <h3 className="sgm-info-heading mb-2 flex items-center gap-2 text-sm uppercase tracking-wider">
        <Globe2 size={14} /> World
      </h3>
      <p className="sgm-panel-muted mb-2 text-xs">{clockLabel(ledger.clock)}</p>
      {!hasWork ? (
        <p className="sgm-panel-muted text-xs">No off-screen deals or holdings yet.</p>
      ) : (
        <ul className="space-y-1.5">
          {factions.map((f) => (
            <li key={f.id} className="sgm-panel-card rounded-md px-2.5 py-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="sgm-panel-text font-medium">{f.name}</span>
                <span className={`rounded px-1.5 py-0.5 text-[10px] uppercase tracking-wide ${standingClass(f.standing)}`}>
                  {f.standing}
                </span>
              </div>
              {f.notes?.trim() ? (
                <div className="sgm-panel-muted mt-0.5">{f.notes.trim()}</div>
              ) : null}
            </li>
          ))}
          {deals.map((d) => (
            <li key={d.id} className="sgm-panel-card rounded-md px-2.5 py-1.5 text-xs">
              <div className="sgm-panel-text font-medium">{d.name}</div>
              <div className="sgm-panel-muted">
                {Math.round(d.playerShare * 100)}% cut · {d.risk} · {d.goldPaid}g paid
              </div>
            </li>
          ))}
          {ledger.holdings.map((h) => (
            <li key={h.id} className="sgm-panel-card rounded-md px-2.5 py-1.5 text-xs">
              <div className="sgm-panel-text font-medium">{h.name}</div>
              <div className="sgm-panel-muted">
                {h.kind} · {h.order} · rank {h.level} · {h.treasury}g
              </div>
            </li>
          ))}
          {ledger.hostiles.map((h) => (
            <li key={h.id} className="sgm-panel-card rounded-md px-2.5 py-1.5 text-xs">
              <div className="sgm-panel-text font-medium">{h.name}</div>
              <div className="sgm-panel-muted">pressure {h.progress}/100 · rank {h.level}</div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SquadSection({ state }: { state: GameState }) {
  const party = state.companions.filter(c => c.type === 'party');
  return (
    <section>
      <h3 className="sgm-info-heading mb-2 flex items-center gap-2 text-sm uppercase tracking-wider">
        <Users size={14} /> Squad
      </h3>
      {party.length === 0 ? (
        <p className="sgm-panel-muted text-xs">No party members yet.</p>
      ) : (
        <ul className="space-y-1.5">
          {party.map(c => (
            <li key={c.id} className="sgm-panel-card rounded-md px-2.5 py-1.5 text-xs">
              <div className="sgm-panel-text font-medium">{c.name}</div>
              <div className="sgm-panel-muted">{c.role} · {c.hp}/{c.maxHp} HP</div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function QuestsSection({ state, onResumeMain }: { state: GameState; onResumeMain?: () => void }) {
  const resume = resumeMainQuestFocus(state);
  return (
    <section>
      <h3 className="sgm-info-heading mb-2 flex items-center gap-2 text-sm uppercase tracking-wider">
        <ScrollText size={14} /> Quests
      </h3>
      {(() => {
        const visible = activeDrawerQuests(state);
        if (visible.length === 0) {
          return <p className="sgm-panel-muted text-xs">No active quests.</p>;
        }
        return (
          <ul className="space-y-1.5">
            {visible.map((q) => {
              const isMain = resume.quest?.id === q.id;
              const next = isMain ? resume.nextObjective : null;
              return (
                <li key={q.id} className="sgm-panel-card rounded-md px-2.5 py-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="sgm-panel-text font-medium">{q.name}</div>
                    {isMain ? (
                      <span className="rounded px-1.5 py-0.5 text-[10px] uppercase tracking-wide bg-amber-900/50 text-amber-300">
                        Main
                      </span>
                    ) : null}
                  </div>
                  <div className={`capitalize ${q.status === 'active' ? 'text-amber-400' : q.status === 'completed' ? 'text-emerald-400' : 'text-rose-400'}`}>{q.status}</div>
                  {isMain && resume.resumeCopy ? (
                    <div className="sgm-panel-muted mt-1">{resume.resumeCopy}</div>
                  ) : next ? (
                    <div className="sgm-panel-muted mt-1">Next: {next}</div>
                  ) : null}
                  {isMain && resume.placePin ? (
                    <div className="sgm-panel-muted mt-0.5">
                      Pin: {resume.placePin}
                      {resume.distanceHint === 'here'
                        ? ' · here'
                        : resume.distanceHint === 'elsewhere'
                          ? ' · away'
                          : ''}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        );
      })()}
      {resume.quest && onResumeMain ? (
        <button
          type="button"
          onClick={onResumeMain}
          className="sgm-panel-card sgm-panel-text mt-2 w-full rounded-md px-2.5 py-1.5 text-left text-xs hover:border-amber-700/60 hover:text-amber-200"
        >
          Resume main{resume.placePin ? ` — ${resume.placePin}` : ''}{resume.distanceHint === 'elsewhere' ? ' (away)' : ''}
        </button>
      ) : null}
    </section>
  );
}

function ShrinesSection({ state }: { state: GameState }) {
  return (
    <section>
      <h3 className="sgm-info-heading mb-2 flex items-center gap-2 text-sm uppercase tracking-wider">
        <Landmark size={14} /> Shrines & Libraries
      </h3>
      {state.shrines.length === 0 ? (
        <p className="sgm-panel-muted text-xs">No persistent locations found.</p>
      ) : (
        <ul className="space-y-1.5">
          {state.shrines.map(s => (
            <li key={s.id} className="sgm-panel-card rounded-md px-2.5 py-1.5 text-xs">
              <div className="sgm-panel-text font-medium">{s.name}</div>
              <div className="sgm-panel-muted">{s.type}</div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}