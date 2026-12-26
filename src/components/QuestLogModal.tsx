import React, { useState } from 'react';
import type { ChoiceJournalEntry, Quest, QuestStatus } from '@/game/types';
import { isJournalQuest } from '@/game/questPlay';
import { isGenericQuestProvenance } from '@/game/questJournalEnrich';
import { choiceJournalLine } from '@/game/choiceJournal';
import type { PromiseView, QuestTargetView } from '@/game/questView';
import { SgmIcon } from './icons/SgmIcon';

interface QuestLogModalProps {
  isOpen: boolean;
  onClose: () => void;
  quests: Quest[];
  /** Current place — side jobs here are listed as hub work, not mixed into the main quest. */
  herePlace?: string;
  /** Story RPG journal of choices; the Choices tab shows only when it has entries. */
  choices?: ChoiceJournalEntry[];
  /** QV-a: each active quest's open step target and whether the player is there (questView.questTargetViews). */
  targets?: Record<string, QuestTargetView>;
  /** QV-b: Order K commitments (questView.promiseViews); the Promises tab shows only when there are some. */
  promises?: PromiseView[];
}

const PROMISE_BADGE: Record<string, string> = {
  open: 'bg-sky-500/20 text-sky-300 border-sky-500/30',
  kept: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
  broken: 'bg-rose-500/20 text-rose-400 border-rose-500/30',
  expired: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
  impossible: 'bg-rose-500/20 text-rose-400 border-rose-500/30',
  waived: 'sgm-panel-card sgm-panel-muted',
};

function isKnownQuest(q: Quest): boolean {
  return isJournalQuest(q);
}

function hereKey(place?: string): string {
  return (place ?? '').trim().toLowerCase();
}

function isJobHere(q: Quest, here?: string): boolean {
  if (!here) return false;
  if (q.type === 'main') return false;
  const loc = hereKey(q.location);
  return loc !== '' && loc === hereKey(here);
}

export const QuestLogModal: React.FC<QuestLogModalProps> = ({
  isOpen,
  onClose,
  quests = [],
  herePlace,
  choices = [],
  targets = {},
  promises = [],
}) => {
  const [filter, setFilter] = useState<QuestStatus | 'all' | 'choices' | 'promises'>('active');
  const knownQuests = quests.filter(isKnownQuest);
  const [selectedQuestId, setSelectedQuestId] = useState<string | null>(
    knownQuests[0]?.id ?? null
  );

  function formatQuestRewards(rewards: Quest['rewards']): string {
    if (!rewards) return '';
    if (typeof rewards === 'string') return rewards;
    const bits: string[] = [];
    if (rewards.xp) bits.push(`${rewards.xp} XP`);
    if (rewards.gold) bits.push(`${rewards.gold} gold`);
    if (rewards.items?.length) bits.push(rewards.items.join(', '));
    return bits.join(' · ');
  }

  if (!isOpen) return null;

  const filteredQuests = knownQuests.filter((q) => {
    if (filter === 'all') return true;
    if (filter === 'active') return q.status === 'active' && q.revealed === true;
    return q.status === filter;
  });
  const jobsHere = knownQuests.filter(
    (q) => q.status === 'active' && q.revealed === true && isJobHere(q, herePlace),
  );

  const selectedQuest =
    knownQuests.find((q) => q.id === selectedQuestId) || filteredQuests[0];

  const tabCount = (tab: QuestStatus | 'all') =>
    tab === 'all' ? knownQuests.length : knownQuests.filter((q) => q.status === tab).length;

  const getStatusBadge = (status: QuestStatus) => {
    switch (status) {
      case 'active':
        return <span className="px-2 py-0.5 text-xs font-bold rounded bg-sky-500/20 text-sky-300 border border-sky-500/30">Active</span>;
      case 'completed':
        return <span className="px-2 py-0.5 text-xs font-bold rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">Completed</span>;
      case 'failed':
        return <span className="px-2 py-0.5 text-xs font-bold rounded bg-rose-500/20 text-rose-400 border border-rose-500/30">Failed</span>;
      default:
        return null;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="sgm-turn-frame sgm-info-panel relative flex h-[min(80vh,100dvh)] min-h-0 w-full max-w-4xl flex-col overflow-hidden rounded-xl shadow-2xl">
        <div className="sgm-turn-frame-bar h-1 w-full shrink-0" />
        <div className="flex items-center justify-between border-b border-[color:color-mix(in_srgb,var(--sgm-accent,#64748b)_28%,#44403c)] bg-black/20 px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="sgm-info-accent font-mono text-[10px] uppercase tracking-[0.2em]">System</span>
            <h2 className="sgm-modal-header sgm-info-heading text-xl font-bold tracking-wide uppercase">
              Quest Journal
            </h2>
          </div>
          <button
            data-dismiss=""
            onClick={onClose}
            className="sgm-modal-close sgm-panel-muted rounded-lg p-2 transition-colors hover:text-[color:var(--sgm-text,#e2e8f0)]"
            aria-label="Close quest journal"
          >
            <SgmIcon lucide="close" size={18} />
          </button>
        </div>

        <div className="flex gap-2 border-b border-[color:color-mix(in_srgb,var(--sgm-accent,#64748b)_28%,#44403c)] bg-black/10 px-6 pt-2">
          {(['active', 'completed', 'failed', 'all'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setFilter(tab)}
              className={`px-4 py-2 text-sm font-semibold capitalize border-b-2 transition-colors ${
                filter === tab
                  ? 'sgm-info-tab-on'
                  : 'border-transparent sgm-panel-muted hover:text-[color:var(--sgm-text,#e2e8f0)]'
              }`}
            >
              {tab} ({tabCount(tab)})
            </button>
          ))}
          {choices.length > 0 && (
            <button
              onClick={() => setFilter('choices')}
              data-testid="choice-journal-tab"
              className={`px-4 py-2 text-sm font-semibold border-b-2 transition-colors ${
                filter === 'choices' ? 'sgm-info-tab-on' : 'border-transparent sgm-panel-muted hover:text-[color:var(--sgm-text,#e2e8f0)]'
              }`}
            >
              Choices ({choices.length})
            </button>
          )}
          {promises.length > 0 && (
            <button
              onClick={() => setFilter('promises')}
              data-testid="promises-tab"
              className={`px-4 py-2 text-sm font-semibold border-b-2 transition-colors ${
                filter === 'promises' ? 'sgm-info-tab-on' : 'border-transparent sgm-panel-muted hover:text-[color:var(--sgm-text,#e2e8f0)]'
              }`}
            >
              Promises ({promises.length})
            </button>
          )}
        </div>

        {filter === 'promises' ? (
          <div className="sgm-modal-body flex-1 space-y-2 p-6" data-testid="promise-list">
            {promises.map((p) => (
              <div key={p.id} className="sgm-panel-card sgm-panel-text flex flex-col gap-1 rounded-lg p-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <span className="font-semibold">{p.kind} to {p.to}</span>
                  <span>: {p.what}</span>
                  {p.dueTurn != null && <span className="sgm-panel-muted ml-2 text-xs">due by turn {p.dueTurn}</span>}
                </div>
                <span className={`self-start rounded border px-2 py-0.5 text-xs font-bold capitalize sm:self-auto ${PROMISE_BADGE[p.status] ?? ''}`}>
                  {p.status}
                </span>
              </div>
            ))}
          </div>
        ) : filter === 'choices' ? (
          <div className="sgm-modal-body flex-1 space-y-2 p-6" data-testid="choice-journal">
            {[...choices].reverse().map((c, i) => (
              <p key={`${c.turn}-${i}`} className="sgm-panel-card sgm-panel-text rounded-lg p-3 text-sm">
                {choiceJournalLine(c)}
              </p>
            ))}
          </div>
        ) : (
        <div className="flex flex-1 flex-col overflow-hidden sm:flex-row">
          <div className="sgm-modal-body max-h-[35%] space-y-2 border-b border-[color:color-mix(in_srgb,var(--sgm-accent,#64748b)_22%,#44403c)] p-4 sm:max-h-none sm:w-1/3 sm:border-b-0 sm:border-r">
            {jobsHere.length > 1 ? (
              <div className="mb-3" data-testid="hub-jobs">
                <p className="sgm-panel-muted mb-2 text-xs font-bold uppercase tracking-wider">Jobs here</p>
                {jobsHere.map((quest) => {
                  const isSelected = selectedQuest?.id === quest.id;
                  return (
                    <button
                      key={`hub-${quest.id}`}
                      onClick={() => setSelectedQuestId(quest.id)}
                      className={`mb-2 w-full text-left p-3 rounded-lg border transition-all ${
                        isSelected
                          ? 'sgm-info-tab-on border shadow-md'
                          : 'sgm-panel-card'
                      }`}
                    >
                      <div className="sgm-panel-text truncate text-sm font-bold">{quest.name}</div>
                      <div className="text-xs text-cyan-400">
                        {quest.giver ? `From ${quest.giver}` : 'Side job'}
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : null}
            {filteredQuests.length === 0 ? (
              <div className="sgm-panel-muted py-8 text-center text-sm">
                No quests found in this category.
              </div>
            ) : (
              filteredQuests.map((quest) => {
                const isSelected = selectedQuest?.id === quest.id;
                return (
                  <button
                    key={quest.id}
                    onClick={() => setSelectedQuestId(quest.id)}
                    className={`w-full text-left p-3 rounded-lg border transition-all ${
                      isSelected
                        ? 'sgm-info-tab-on border shadow-md'
                        : 'sgm-panel-card'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className={`text-xs uppercase font-semibold tracking-wider ${
                        quest.type === 'main' ? 'text-amber-400' : 'text-cyan-400'
                      }`}>
                        <span className="inline-flex items-center gap-1">
                          <SgmIcon name={quest.type === 'main' ? 'round-star' : 'lightning-trio'} size={11} />
                          {quest.type === 'main' ? 'Main' : 'Side'}
                        </span>
                      </span>
                      {getStatusBadge(quest.status)}
                    </div>
                    <div className="sgm-panel-text truncate text-sm font-bold">
                      {quest.name}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="sgm-modal-body flex-1 p-6">
            {selectedQuest ? (
              <div className="space-y-6">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className={`text-xs uppercase font-bold tracking-widest ${
                      selectedQuest.type === 'main' ? 'text-amber-400' : 'text-cyan-400'
                    }`}>
                      {selectedQuest.type === 'main' ? 'Main Campaign Quest' : 'Side Quest'}
                    </span>
                    {getStatusBadge(selectedQuest.status)}
                  </div>
                  <h3 className="sgm-info-heading text-2xl font-bold mb-2">
                    {selectedQuest.name}
                  </h3>
                  <dl className="sgm-panel-text grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm" data-testid="quest-summary">
                    <dt className="sgm-panel-muted">Kind</dt>
                    <dd>{selectedQuest.type === 'main' ? 'Main' : 'Side'}</dd>
                    {selectedQuest.giver ? (
                      <>
                        <dt className="sgm-panel-muted">Giver</dt>
                        <dd>{selectedQuest.giver}</dd>
                      </>
                    ) : null}
                    {selectedQuest.location ? (
                      <>
                        <dt className="sgm-panel-muted">Place</dt>
                        <dd>{selectedQuest.location}</dd>
                      </>
                    ) : null}
                    <dt className="sgm-panel-muted">Goal</dt>
                    <dd>{selectedQuest.description}</dd>
                  </dl>
                </div>

                {selectedQuest.objectives?.length ? (
                  <div>
                    <h4 className="sgm-panel-muted mb-3 text-xs font-bold uppercase tracking-wider">
                      Objectives
                    </h4>
                    <div className="space-y-2">
                      {selectedQuest.objectives.map((obj) => (
                        <div
                          key={obj.id}
                          className={`flex items-start gap-3 p-3 rounded-lg border ${
                            obj.completed
                              ? 'border-emerald-800/40 bg-emerald-950/20 sgm-panel-text'
                              : 'sgm-panel-card sgm-panel-text'
                          }`}
                        >
                          <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] uppercase tracking-wide">
                            <SgmIcon name={obj.completed ? 'check-mark' : 'circle'} size={13} />
                            {obj.completed ? 'Done' : 'Not done'}
                          </span>
                          <div className="flex-1 text-sm">
                            <p className={obj.completed ? 'sgm-panel-muted line-through' : ''}>
                              {obj.description}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                {targets[selectedQuest.id] ? (
                  <div className="sgm-panel-card rounded-lg p-3" data-testid="quest-target">
                    <h4 className="sgm-panel-muted mb-1 text-xs font-bold uppercase tracking-wider">Current step</h4>
                    <p className="sgm-panel-text text-sm">{targets[selectedQuest.id]!.step}</p>
                    {(targets[selectedQuest.id]!.target || targets[selectedQuest.id]!.place) && (
                      <p className="sgm-panel-muted mt-1 text-xs">
                        {targets[selectedQuest.id]!.target ? <>{targets[selectedQuest.id]!.targetKind === 'person' ? 'Who' : 'What'}: {targets[selectedQuest.id]!.target}</> : null}
                        {targets[selectedQuest.id]!.target && targets[selectedQuest.id]!.place ? ' · ' : ''}
                        {targets[selectedQuest.id]!.place ? <>Where: {targets[selectedQuest.id]!.place}</> : null}
                      </p>
                    )}
                    {targets[selectedQuest.id]!.here === true && <p className="mt-1 text-xs font-semibold text-emerald-400" data-testid="quest-target-here">You are here</p>}
                    {targets[selectedQuest.id]!.here === 'door' && <p className="mt-1 text-xs font-semibold text-sky-300">Inside this place</p>}
                  </div>
                ) : null}

                {selectedQuest.whatNext ? (
                  <div className="sgm-info-tab-on p-4 rounded-lg border">
                    <h4 className="sgm-info-heading text-xs font-bold uppercase tracking-wider mb-1">
                      What next
                    </h4>
                    <p className="sgm-panel-text text-sm">{selectedQuest.whatNext}</p>
                  </div>
                ) : null}

                {selectedQuest.openLeads?.length ? (
                  <div className="sgm-panel-card rounded-lg p-3" data-testid="quest-open-leads">
                    <h4 className="sgm-panel-muted mb-2 text-xs font-bold uppercase tracking-wider">
                      Open leads
                    </h4>
                    <ul className="sgm-panel-text space-y-1 text-sm">
                      {selectedQuest.openLeads.map((lead) => (
                        <li key={lead}>• {lead}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {selectedQuest.provenance
                  && !isGenericQuestProvenance(selectedQuest.provenance) ? (
                  <div className="sgm-panel-card rounded-lg p-3">
                    <h4 className="sgm-panel-muted mb-1 text-xs font-bold uppercase tracking-wider">
                      Why this is on file
                    </h4>
                    <p className="sgm-panel-muted text-xs">{selectedQuest.provenance}</p>
                  </div>
                ) : null}

                {formatQuestRewards(selectedQuest.rewards) && (
                  <div className="sgm-info-tab-on p-4 rounded-lg border">
                    <h4 className="sgm-info-heading text-xs font-bold uppercase tracking-wider mb-1">
                      Quest Rewards
                    </h4>
                    <p className="sgm-panel-text text-sm">{formatQuestRewards(selectedQuest.rewards)}</p>
                  </div>
                )}
              </div>
            ) : (
              <div className="sgm-panel-muted flex h-full flex-col items-center justify-center">
                <p className="sgm-info-accent font-mono text-xs uppercase tracking-widest mb-2 opacity-80">System</p>
                <p>No quest on file yet. Survive. The System will ping you.</p>
              </div>
            )}
          </div>
        </div>
        )}
      </div>
    </div>
  );
};
