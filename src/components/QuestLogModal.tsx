import React, { useState } from 'react';
import type { ChoiceJournalEntry, Quest, QuestStatus } from '@/game/types';
import { isJournalQuest } from '@/game/questPlay';
import { isGenericQuestProvenance } from '@/game/questJournalEnrich';
import { choiceJournalLine } from '@/game/choiceJournal';
import type { PromiseView, QuestTargetView } from '@/game/questView';
import {
  atSideQuestCap,
  canDropSideQuest,
  MAX_ACTIVE_SIDE_QUESTS,
  SIDE_QUEST_CAP_MESSAGE,
} from '@/game/sideQuestCap';
import { SgmIcon } from './icons/SgmIcon';
import { useModalShell } from './useModalShell';

interface QuestLogModalProps {
  isOpen: boolean;
  onClose: () => void;
  quests: Quest[];
  /** Dropped AI-generated side quests the player can reclaim. */
  droppedQuests?: Quest[];
  onDropQuest?: (questId: string) => void;
  onReclaimQuest?: (questId: string) => void;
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
  waived: 'bg-slate-500/20 text-slate-300 border-slate-500/30',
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
  droppedQuests = [],
  onDropQuest,
  onReclaimQuest,
  herePlace,
  choices = [],
  targets = {},
  promises = [],
}) => {
  const [filter, setFilter] = useState<QuestStatus | 'all' | 'choices' | 'promises' | 'dropped'>('active');
  const knownQuests = quests.filter(isKnownQuest);
  const atCap = atSideQuestCap({ quests });
  const [selectedQuestId, setSelectedQuestId] = useState<string | null>(
    knownQuests[0]?.id ?? null
  );
  const { shellRef, dialogProps, titleId } = useModalShell({
    onClose,
    open: isOpen,
    titleId: 'quest-journal-title',
  });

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

  const filteredQuests = filter === 'dropped'
    ? droppedQuests
    : knownQuests.filter((q) => {
      if (filter === 'all') return true;
      if (filter === 'active') return q.status === 'active' && q.revealed === true;
      return q.status === filter;
    });
  const jobsHere = knownQuests.filter(
    (q) => q.status === 'active' && q.revealed === true && isJobHere(q, herePlace),
  );

  const selectedQuest =
    knownQuests.find((q) => q.id === selectedQuestId)
    || droppedQuests.find((q) => q.id === selectedQuestId)
    || filteredQuests[0]
    || droppedQuests[0];
  const selectedDropped = !!selectedQuest && droppedQuests.some((q) => q.id === selectedQuest.id);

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
    <div
      ref={shellRef}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-x-hidden p-3 sm:p-4 bg-black/80 backdrop-blur-sm"
      {...dialogProps}
    >
      <div className="sgm-turn-frame sgm-info-panel relative flex h-[min(80vh,100dvh)] min-h-0 w-full max-w-4xl flex-col overflow-hidden rounded-xl shadow-2xl">
        <div className="sgm-turn-frame-bar h-1 w-full shrink-0" />
        <div className="flex items-center justify-between px-4 py-4 sm:px-6 border-b border-slate-800/80 bg-black/20">
          <div className="flex min-w-0 items-center gap-3">
            <span className="sgm-info-accent font-mono text-[10px] uppercase tracking-[0.2em]">System</span>
            <h2 id={titleId} className="sgm-modal-header sgm-info-heading truncate text-xl font-bold tracking-wide uppercase">
              Quest Journal
            </h2>
          </div>
          <button
            data-dismiss=""
            onClick={onClose}
            className="sgm-modal-close flex h-11 w-11 items-center justify-center p-2 text-slate-400 hover:text-white rounded-lg transition-colors"
            aria-label="Close quest journal"
          >
            <SgmIcon lucide="close" size={18} />
          </button>
        </div>

        <div className="flex flex-wrap border-b border-slate-800/80 bg-black/10 px-3 sm:px-6 gap-2 pt-2" role="tablist" aria-label="Quest journal tabs">
          {(['active', 'completed', 'failed', 'all'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={filter === tab}
              onClick={() => setFilter(tab)}
              className={`min-h-[44px] px-3 py-2 text-sm font-semibold capitalize border-b-2 transition-colors sm:px-4 ${
                filter === tab
                  ? 'sgm-info-tab-on'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab} ({tabCount(tab)})
            </button>
          ))}
          {choices.length > 0 && (
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'choices'}
              onClick={() => setFilter('choices')}
              data-testid="choice-journal-tab"
              className={`min-h-[44px] px-3 py-2 text-sm font-semibold border-b-2 transition-colors sm:px-4 ${
                filter === 'choices' ? 'sgm-info-tab-on' : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              Choices ({choices.length})
            </button>
          )}
          {promises.length > 0 && (
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'promises'}
              onClick={() => setFilter('promises')}
              data-testid="promises-tab"
              className={`min-h-[44px] px-3 py-2 text-sm font-semibold border-b-2 transition-colors sm:px-4 ${
                filter === 'promises' ? 'sgm-info-tab-on' : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              Promises ({promises.length})
            </button>
          )}
          <button
            onClick={() => setFilter('dropped')}
            data-testid="dropped-quests-tab"
            className={`px-4 py-2 text-sm font-semibold border-b-2 transition-colors ${
              filter === 'dropped' ? 'sgm-info-tab-on' : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Dropped ({droppedQuests.length})
          </button>
        </div>

        {filter === 'promises' ? (
          <div className="sgm-modal-body flex-1 space-y-2 p-6" data-testid="promise-list">
            {promises.map((p) => (
              <div key={p.id} className="flex flex-col gap-1 rounded-lg border border-slate-800 bg-slate-900/50 p-3 text-sm text-slate-200 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <span className="font-semibold">{p.kind} to {p.to}</span>
                  <span className="text-slate-300">: {p.what}</span>
                  {p.dueTurn != null && <span className="ml-2 text-xs text-slate-400">due by turn {p.dueTurn}</span>}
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
              <p key={`${c.turn}-${i}`} className="rounded-lg border border-slate-800 bg-slate-900/50 p-3 text-sm text-slate-200">
                {choiceJournalLine(c)}
              </p>
            ))}
          </div>
        ) : (
        <div className="flex flex-1 flex-col overflow-hidden sm:flex-row">
          <div className="sgm-modal-body max-h-[35%] space-y-2 border-b border-slate-800/60 p-4 sm:max-h-none sm:w-1/3 sm:border-b-0 sm:border-r">
            {atCap ? (
              <p className="mb-3 rounded-lg border border-amber-700/50 bg-amber-950/30 p-3 text-xs text-amber-200" data-testid="side-quest-cap-notice">
                {SIDE_QUEST_CAP_MESSAGE} ({MAX_ACTIVE_SIDE_QUESTS} active side quests.)
              </p>
            ) : null}
            {jobsHere.length > 1 ? (
              <div className="mb-3" data-testid="hub-jobs">
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">Jobs here</p>
                {jobsHere.map((quest) => {
                  const isSelected = selectedQuest?.id === quest.id;
                  return (
                    <button
                      key={`hub-${quest.id}`}
                      onClick={() => setSelectedQuestId(quest.id)}
                      className={`mb-2 w-full text-left p-3 rounded-lg border transition-all ${
                        isSelected
                          ? 'sgm-info-tab-on border shadow-md'
                          : 'bg-slate-900/50 border-slate-800 hover:border-slate-600'
                      }`}
                    >
                      <div className="font-bold text-sm text-slate-200 truncate">{quest.name}</div>
                      <div className="text-xs text-cyan-400">
                        {quest.giver ? `From ${quest.giver}` : 'Side job'}
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : null}
            {filter !== 'dropped' && droppedQuests.length > 0 ? (
              <div className="mb-3" data-testid="dropped-quest-list">
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">Dropped</p>
                {droppedQuests.map((quest) => {
                  const isSelected = selectedQuest?.id === quest.id;
                  return (
                    <button
                      key={`dropped-${quest.id}`}
                      onClick={() => setSelectedQuestId(quest.id)}
                      className={`mb-2 w-full text-left p-3 rounded-lg border transition-all ${
                        isSelected
                          ? 'sgm-info-tab-on border shadow-md'
                          : 'bg-slate-900/50 border-slate-800 hover:border-slate-600'
                      }`}
                    >
                      <div className="font-bold text-sm text-slate-200 truncate">{quest.name}</div>
                      <div className="text-xs text-slate-400">Dropped — reclaim when a slot is free</div>
                    </button>
                  );
                })}
              </div>
            ) : null}
            {filteredQuests.length === 0 ? (
              <div className="text-center py-8 text-slate-500 text-sm">
                {filter === 'dropped' ? 'No dropped side quests.' : 'No quests found in this category.'}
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
                        : 'bg-slate-900/50 border-slate-800 hover:border-slate-600'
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
                      {filter === 'dropped'
                        ? <span className="px-2 py-0.5 text-xs font-bold rounded bg-slate-500/20 text-slate-300 border border-slate-500/30">Dropped</span>
                        : getStatusBadge(quest.status)}
                    </div>
                    <div className="font-bold text-sm text-slate-200 truncate">
                      {quest.name}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="sgm-modal-body flex-1 bg-slate-950/30 p-6">
            {selectedQuest ? (
              <div className="space-y-6">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className={`text-xs uppercase font-bold tracking-widest ${
                      selectedQuest.type === 'main' ? 'text-amber-400' : 'text-cyan-400'
                    }`}>
                      {selectedQuest.type === 'main' ? 'Main Campaign Quest' : 'Side Quest'}
                    </span>
                    {selectedDropped
                      ? <span className="px-2 py-0.5 text-xs font-bold rounded bg-slate-500/20 text-slate-300 border border-slate-500/30">Dropped</span>
                      : getStatusBadge(selectedQuest.status)}
                  </div>
                  <h3 className="sgm-info-heading text-2xl font-bold mb-2">
                    {selectedQuest.name}
                  </h3>
                  {!selectedDropped && canDropSideQuest(selectedQuest) && onDropQuest ? (
                    <button
                      type="button"
                      data-testid="drop-side-quest"
                      onClick={() => onDropQuest(selectedQuest.id)}
                      className="mb-3 rounded-lg border border-slate-600 px-3 py-1.5 text-sm text-slate-200 hover:border-slate-400"
                    >
                      Drop side quest
                    </button>
                  ) : null}
                  {selectedDropped && onReclaimQuest ? (
                    atCap ? (
                      <p className="mb-3 text-sm text-amber-200" data-testid="reclaim-blocked-cap">
                        {SIDE_QUEST_CAP_MESSAGE}
                      </p>
                    ) : (
                      <button
                        type="button"
                        data-testid="reclaim-side-quest"
                        onClick={() => onReclaimQuest(selectedQuest.id)}
                        className="mb-3 rounded-lg border border-sky-600 px-3 py-1.5 text-sm text-sky-200 hover:border-sky-400"
                      >
                        Reclaim
                      </button>
                    )
                  ) : null}
                  <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm text-slate-300" data-testid="quest-summary">
                    <dt className="text-slate-500">Kind</dt>
                    <dd>{selectedQuest.type === 'main' ? 'Main' : 'Side'}</dd>
                    {selectedQuest.giver ? (
                      <>
                        <dt className="text-slate-500">Giver</dt>
                        <dd>{selectedQuest.giver}</dd>
                      </>
                    ) : null}
                    {selectedQuest.location ? (
                      <>
                        <dt className="text-slate-500">Place</dt>
                        <dd>{selectedQuest.location}</dd>
                      </>
                    ) : null}
                    <dt className="text-slate-500">Goal</dt>
                    <dd>{selectedQuest.description}</dd>
                  </dl>
                </div>

                {selectedQuest.objectives?.length ? (
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
                      Objectives
                    </h4>
                    <div className="space-y-2">
                      {selectedQuest.objectives.map((obj) => (
                        <div
                          key={obj.id}
                          className={`flex items-start gap-3 p-3 rounded-lg border ${
                            obj.completed
                              ? 'bg-emerald-950/20 border-emerald-800/40 text-slate-300'
                              : 'bg-slate-900/80 border-slate-800 text-slate-200'
                          }`}
                        >
                          <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] uppercase tracking-wide">
                            <SgmIcon name={obj.completed ? 'check-mark' : 'circle'} size={13} />
                            {obj.completed ? 'Done' : 'Not done'}
                          </span>
                          <div className="flex-1 text-sm">
                            <p className={obj.completed ? 'line-through text-slate-400' : ''}>
                              {obj.description}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                {targets[selectedQuest.id] ? (
                  <div className="p-3 rounded-lg border border-slate-800 bg-slate-900/40" data-testid="quest-target">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">Current step</h4>
                    <p className="text-sm text-slate-200">{targets[selectedQuest.id]!.step}</p>
                    {(targets[selectedQuest.id]!.target || targets[selectedQuest.id]!.place) && (
                      <p className="mt-1 text-xs text-slate-400">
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
                    <p className="text-sm text-slate-300">{selectedQuest.whatNext}</p>
                  </div>
                ) : null}

                {selectedQuest.openLeads?.length ? (
                  <div className="p-3 rounded-lg border border-slate-800 bg-slate-900/40" data-testid="quest-open-leads">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                      Open leads
                    </h4>
                    <ul className="space-y-1 text-sm text-slate-200">
                      {selectedQuest.openLeads.map((lead) => (
                        <li key={lead}>• {lead}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {selectedQuest.provenance
                  && !isGenericQuestProvenance(selectedQuest.provenance) ? (
                  <div className="p-3 rounded-lg border border-slate-800 bg-slate-900/40">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                      Why this is on file
                    </h4>
                    <p className="text-xs text-slate-400">{selectedQuest.provenance}</p>
                  </div>
                ) : null}

                {formatQuestRewards(selectedQuest.rewards) && (
                  <div className="sgm-info-tab-on p-4 rounded-lg border">
                    <h4 className="sgm-info-heading text-xs font-bold uppercase tracking-wider mb-1">
                      Quest Rewards
                    </h4>
                    <p className="text-sm text-slate-300">{formatQuestRewards(selectedQuest.rewards)}</p>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center h-full text-slate-500">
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
