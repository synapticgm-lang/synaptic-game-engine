import { describe, expect, it } from 'vitest';
import { bannedLongMarkFixture, bannedShortMarkFixture } from '../bannedMarks';
import { loadStoryCatalog } from '../loader';
import { REPO_ROOT } from '../paths';
import type { StoryCatalog } from '../types';
import { findQuestCyclesForTest, validateStoryCatalog } from '../validator';

function cloneCatalog(): StoryCatalog {
  return structuredClone(loadStoryCatalog(REPO_ROOT));
}

describe('story studio validator', () => {
  it('runs against the real catalogue and reports structured issues', () => {
    const catalog = loadStoryCatalog(REPO_ROOT);
    const issues = validateStoryCatalog(catalog);
    expect(Array.isArray(issues)).toBe(true);
    expect(issues.every((issue) => issue.rule && issue.message && issue.severity)).toBe(true);
    expect(catalog.blueprints).toHaveLength(412);
  });

  it('flags duplicate ids, broken refs, orphan cast, missing givers, unreachable beats and cycles', () => {
    const catalog = cloneCatalog();
    catalog.npcs.push({ ...catalog.npcs[0], id: catalog.npcs[0].id });
    catalog.spines.push({
      ...catalog.spines[0],
      id: 'broken-spine',
      bibleId: 'no-such-campaign',
      beats: [],
    });
    catalog.openingBeats.push({
      id: 'broken-beat',
      bibleId: catalog.campaigns[0].id,
      location: 'Nowhere',
      page1: 'A quiet room.',
      beats: [],
      castNpcIds: ['missing-npc'],
      catalogNpcIds: [],
    });
    catalog.npcs.push({
      id: 'orphan-npc-xyz',
      name: 'Zzxxy Orphan',
      role: 'nobody',
      disposition: 'neutral',
      description: 'Stands in no scene.',
      aliases: [],
      hooks: [],
      bibleId: catalog.campaigns[0].id,
    });
    catalog.blueprints[0] = {
      ...catalog.blueprints[0],
      giverSlots: ['giver:not-a-real-role'],
      chain: {
        ...catalog.blueprints[0].chain,
        onSuccessUnlocks: ['missing-blueprint-id'],
      },
    };
    catalog.pyoaBooks[0] = {
      ...catalog.pyoaBooks[0],
      nodes: [
        ...catalog.pyoaBooks[0].nodes,
        {
          id: 'orphan-page',
          title: 'Unreachable page',
          stake: 'Nobody walks here.',
          page: 'This page is cut off.',
          exits: [{ id: 'x', label: 'Leave', to: 'missing-page' }],
        },
      ],
    };
    catalog.npcs[1] = {
      ...catalog.npcs[1],
      description: `${catalog.npcs[1].description} ${bannedLongMarkFixture()} ${bannedShortMarkFixture()}`,
    };

    const issues = validateStoryCatalog(catalog);
    const rules = new Set(issues.map((issue) => issue.rule));
    expect(rules.has('duplicate-id')).toBe(true);
    expect(rules.has('broken-ref')).toBe(true);
    expect(rules.has('orphan-npc')).toBe(true);
    expect(rules.has('missing-giver')).toBe(true);
    expect(rules.has('unreachable-beat')).toBe(true);
    expect(rules.has('banned-trademark')).toBe(true);
    expect(issues.some((issue) => issue.ids.includes('missing-npc'))).toBe(true);
    expect(issues.some((issue) => issue.ids.includes('orphan-page'))).toBe(true);
  });

  it('detects a synthetic quest-chain cycle', () => {
    const cycles = findQuestCyclesForTest(
      ['A', 'B', 'C'],
      [
        { from: 'A', to: 'B' },
        { from: 'B', to: 'A' },
        { from: 'B', to: 'C' },
      ],
    );
    expect(cycles.some((cycle) => cycle.includes('A') && cycle.includes('B'))).toBe(true);
  });
});
