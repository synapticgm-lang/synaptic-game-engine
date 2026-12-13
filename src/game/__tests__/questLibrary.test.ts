import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { QUEST_STRATEGIES } from '../writerContract';
import {
  QUEST_LIBRARY,
  blueprintsForProblemTag,
  blueprintsInPool,
  libraryMode,
  parseWorldSlot,
  questBlueprint,
  rolePool,
  validateQuestLibrary,
  type QuestLibrary,
} from '../../data/quests/questLibrary';

const HERE = dirname(fileURLToPath(import.meta.url));
const JSON_PATH = join(HERE, '../../data/quests/questLibrary.json');
const LOADER_PATH = join(HERE, '../../data/quests/questLibrary.ts');
const EXPECTED_SHA256 = 'DF1A09984E34E4F1FDA917C9637A5207DD25E0AEE4E851EF9A518F6CC36726DF';

function chainLinkCount(lib: QuestLibrary): number {
  let n = 0;
  for (const bp of lib.blueprints) {
    n += bp.chain.onSuccessUnlocks.length;
    n += bp.chain.onFailureUnlocks.length;
    n += bp.chain.onCompromiseUnlocks.length;
  }
  return n;
}

function webEdgeCount(lib: QuestLibrary): number {
  return lib.chainWebs.reduce((n, web) => n + web.edges.length, 0);
}

function cloneLib(): QuestLibrary {
  return structuredClone(QUEST_LIBRARY) as QuestLibrary;
}

describe('quest library data and loader', () => {
  it('keeps the copied JSON byte-identical to the verified pack hash', () => {
    const buf = readFileSync(JSON_PATH);
    expect(buf.length).toBe(469253);
    expect(createHash('sha256').update(buf).digest('hex').toUpperCase()).toBe(EXPECTED_SHA256);
  });

  it('loads the real file with the claimed counts and a clean validator', () => {
    const lib = QUEST_LIBRARY;
    expect(lib.meta.version).toBe('0.3-research');
    expect(lib.twists).toHaveLength(40);
    expect(lib.skills).toHaveLength(33);
    expect(lib.scenarios).toHaveLength(14);
    expect(Object.keys(lib.npcRolePools)).toHaveLength(88);
    expect(lib.blueprints).toHaveLength(412);
    expect(lib.chainWebs).toHaveLength(25);
    expect(lib.problemTags).toHaveLength(25);
    expect(lib.conversationExamples).toHaveLength(6);
    expect(lib.blueprints.filter((b) => b.pool === 'core')).toHaveLength(96);
    expect(lib.blueprints.filter((b) => b.pool.startsWith('skill:'))).toHaveLength(231);
    expect(lib.blueprints.filter((b) => b.pool.startsWith('scenario:'))).toHaveLength(84);
    expect(lib.blueprints.filter((b) => b.pool === 'conversation')).toHaveLength(1);
    expect(lib.blueprints.find((b) => b.pool === 'conversation')?.id).toBe('CNV-01');
    expect(chainLinkCount(lib)).toBe(1360);
    expect(webEdgeCount(lib)).toBe(150);
    expect(validateQuestLibrary(lib)).toEqual([]);
  });

  it('has unique ids and titles, and every claimed floor holds', () => {
    const ids = QUEST_LIBRARY.blueprints.map((b) => b.id);
    const titles = QUEST_LIBRARY.blueprints.map((b) => b.title);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(titles).size).toBe(titles.length);
    for (const bp of QUEST_LIBRARY.blueprints) {
      expect(bp.worldSlots.length).toBeGreaterThanOrEqual(3);
      expect(bp.resolutionPaths.length).toBeGreaterThanOrEqual(3);
      expect(QUEST_STRATEGIES as readonly string[]).toContain(bp.engineStrategy);
      for (const mode of bp.modes) {
        expect(['tabletop', 'litrpg', 'story-rpg']).toContain(mode);
      }
      for (const slot of bp.worldSlots) {
        expect(parseWorldSlot(slot)).not.toBeNull();
      }
    }
  });

  it('resolves lookups for ids, pools, roles and problem tags', () => {
    expect(questBlueprint('INV-01')?.title).toBe('The Missing Neighbour');
    expect(questBlueprint('NO-SUCH')).toBeUndefined();
    expect(blueprintsInPool('core')).toHaveLength(96);
    expect(blueprintsInPool('skill:BLK').every((b) => b.pool === 'skill:BLK')).toBe(true);
    expect(blueprintsInPool('conversation').map((b) => b.id)).toEqual(['CNV-01']);
    const smith = rolePool('smith');
    expect(smith.length).toBeGreaterThan(0);
    expect(smith.map((b) => b.id)).toEqual(QUEST_LIBRARY.npcRolePools.smith);
    expect(rolePool('no-such-role')).toEqual([]);
    const lostPet = blueprintsForProblemTag('lost-pet');
    expect(lostPet.map((b) => b.id)).toContain('CNV-01');
    expect(blueprintsForProblemTag('no-such-tag')).toEqual([]);
  });

  it('maps engine modes and leaves PYOA without library quests', () => {
    expect(libraryMode('litrpg')).toBe('litrpg');
    expect(libraryMode('dnd')).toBe('tabletop');
    expect(libraryMode('rpg')).toBe('story-rpg');
    expect(libraryMode('pyoa')).toBeNull();
  });

  it('parses world slots into key, kind, role or ref, nearness and count', () => {
    expect(parseWorldSlot('giver:resident')).toMatchObject({
      key: 'giver',
      kind: 'resident',
      role: 'resident',
    });
    expect(parseWorldSlot('target:person@nearby-place')).toMatchObject({
      key: 'target',
      kind: 'person',
      nearness: 'nearby-place',
    });
    expect(parseWorldSlot('clue-people:2')).toMatchObject({
      key: 'clue-people',
      count: 2,
    });
    expect(parseWorldSlot('suspect:person x3')).toMatchObject({
      key: 'suspect',
      kind: 'person',
      count: 3,
    });
    expect(parseWorldSlot('target:item(ledger)@counting-house')).toMatchObject({
      key: 'target',
      kind: 'item',
      ref: 'ledger',
      nearness: 'counting-house',
    });
    expect(parseWorldSlot('')).toBeNull();
    expect(parseWorldSlot('nocolon')).toBeNull();
    expect(parseWorldSlot(':missing-key')).toBeNull();
    expect(parseWorldSlot('missing-value:')).toBeNull();
  });

  it('fails the validator on a duplicate id, a dangling link, and an unknown strategy', () => {
    const dup = cloneLib();
    dup.blueprints = [...dup.blueprints, { ...dup.blueprints[0] }];
    expect(validateQuestLibrary(dup).some((e) => /duplicate id/i.test(e))).toBe(true);

    const dangling = cloneLib();
    dangling.blueprints = dangling.blueprints.map((b, i) =>
      i === 0
        ? {
            ...b,
            chain: {
              ...b.chain,
              onSuccessUnlocks: [...b.chain.onSuccessUnlocks, 'NO-SUCH-QUEST'],
            },
          }
        : b,
    );
    expect(validateQuestLibrary(dangling).some((e) => /dangling|NO-SUCH-QUEST/i.test(e))).toBe(true);

    const strategy = cloneLib();
    strategy.blueprints = strategy.blueprints.map((b, i) =>
      i === 0 ? { ...b, engineStrategy: 'not-a-strategy' } : b,
    );
    expect(validateQuestLibrary(strategy).some((e) => /strategy/i.test(e))).toBe(true);
  });

  it('imports QUEST_STRATEGIES and does not retype the strategy names', () => {
    const src = readFileSync(LOADER_PATH, 'utf8');
    expect(src).toMatch(/QUEST_STRATEGIES/);
    expect(src).toMatch(/from ['"].*writerContract['"]/);
    expect(src).not.toMatch(/['"]deliver['"]\s*,\s*['"]defeat['"]/);
    expect(src).not.toMatch(/['"]defeat['"]\s*,\s*['"]recover['"]/);
  });
});
