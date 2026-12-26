import { describe, expect, it } from 'vitest';
import { bannedLongMarkFixture } from '../bannedMarks';
import { loadStoryCatalog } from '../loader';
import { isForbiddenWritePath, REPO_ROOT } from '../paths';
import { exportDraft, serialiseDraftJson, serialiseDraftTypescript } from '../serializer';
import type { DraftRecord } from '../types';

describe('story studio serialiser', () => {
  const catalog = loadStoryCatalog(REPO_ROOT);
  const bibleId = catalog.campaigns.find((c) => c.id === 'summoned-pact')?.id ?? catalog.campaigns[0].id;
  const npcId = catalog.npcs.find((n) => n.bibleId === bibleId)?.id ?? catalog.npcs[0].id;

  it('exports clean JSON and TypeScript for a valid draft beat', () => {
    const record: DraftRecord = {
      kind: 'beat',
      draft: {
        id: 'draft-beat-1',
        title: 'A quiet landing',
        bibleId,
        location: 'The mill landing',
        page1: 'You stand on wet boards. The river keeps moving.',
        beats: ['Hear the offer', 'Walk on'],
        castNpcIds: [npcId],
      },
    };
    const exported = exportDraft(record, catalog);
    expect(exported.ok).toBe(true);
    expect(exported.json).toContain('draft-beat-1');
    expect(exported.typescript).toContain('export const draftOpeningBeat');
    expect(serialiseDraftJson(record)).toContain('"kind": "beat"');
    expect(serialiseDraftTypescript(record)).toContain(bibleId);
  });

  it('rejects a draft that names a missing giver or a banned trademark', () => {
    const missingGiver: DraftRecord = {
      kind: 'quest',
      draft: {
        id: 'draft-quest-1',
        title: 'A missing hand-in',
        bibleId,
        description: 'Find the person who is not on the cast list.',
        objectives: ['Ask around'],
        rewards: 'A favour',
        giver: 'Nobody Real',
      },
    };
    expect(exportDraft(missingGiver, catalog).ok).toBe(false);

    const marked: DraftRecord = {
      kind: 'beat',
      draft: {
        id: 'draft-beat-bad',
        title: 'Bad mark',
        bibleId,
        location: 'Hall',
        page1: `This line mentions ${bannedLongMarkFixture()}.`,
        beats: [],
        castNpcIds: [],
      },
    };
    expect(exportDraft(marked, catalog).ok).toBe(false);
  });

  it('treats src/ and content/ as forbidden write targets', () => {
    expect(isForbiddenWritePath(`${REPO_ROOT}/src/data/campaigns/summonedPact.ts`)).toBe(true);
    expect(isForbiddenWritePath(`${REPO_ROOT}/content/pyoa/umbra/book.built.json`)).toBe(true);
    expect(isForbiddenWritePath(`${REPO_ROOT}/tools/story-studio/out/validation.json`)).toBe(false);
  });
});
