import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { QuestLogModal } from '@/components/QuestLogModal';
import { MAX_ACTIVE_SIDE_QUESTS, SIDE_QUEST_CAP_MESSAGE } from './sideQuestCap';
import type { Quest } from './types';

function side(id: string, over: Partial<Quest> = {}): Quest {
  return {
    id,
    name: over.name ?? id,
    description: 'A generated job',
    status: 'active',
    type: 'side',
    revealed: true,
    giver: 'Mara',
    location: 'Ashline Yard',
    objectives: [{ id: `${id}-1`, description: 'Finish the job', completed: false }],
    ...over,
  };
}

describe('QuestLogModal side-quest cap and drop/reclaim', () => {
  it('shows a Drop action on an active AI side quest', () => {
    const html = renderToStaticMarkup(
      createElement(QuestLogModal, {
        isOpen: true,
        onClose: () => undefined,
        quests: [side('gen-hub-yard-recover', { name: 'Recover the cache' })],
        onDropQuest: () => undefined,
      }),
    );
    expect(html).toContain('Drop side quest');
    expect(html).toContain('Dropped (0)');
  });

  it('shows the cap notice when active side quests are at the limit', () => {
    const quests = Array.from({ length: MAX_ACTIVE_SIDE_QUESTS }, (_, i) => side(`gen-side-${i + 1}`));
    const html = renderToStaticMarkup(
      createElement(QuestLogModal, {
        isOpen: true,
        onClose: () => undefined,
        quests,
      }),
    );
    expect(html).toContain(SIDE_QUEST_CAP_MESSAGE);
    expect(html).toContain('side-quest-cap-notice');
  });

  it('lists dropped AI quests and a Reclaim action when a slot is free', () => {
    const html = renderToStaticMarkup(
      createElement(QuestLogModal, {
        isOpen: true,
        onClose: () => undefined,
        quests: [],
        droppedQuests: [side('gen-side-1', { name: 'Find the ledger' })],
        onReclaimQuest: () => undefined,
      }),
    );
    expect(html).toContain('Find the ledger');
    expect(html).toContain('Reclaim');
    expect(html).toContain('dropped-quest-list');
  });

  it('blocks Reclaim in the journal when the cap is full', () => {
    const quests = Array.from({ length: MAX_ACTIVE_SIDE_QUESTS }, (_, i) => side(`gen-side-${i + 1}`));
    const html = renderToStaticMarkup(
      createElement(QuestLogModal, {
        isOpen: true,
        onClose: () => undefined,
        quests,
        droppedQuests: [side('gen-dropped', { name: 'Old errand' })],
        onReclaimQuest: () => undefined,
      }),
    );
    expect(html).toContain('Old errand');
    expect(html).toContain(SIDE_QUEST_CAP_MESSAGE);
  });
});
