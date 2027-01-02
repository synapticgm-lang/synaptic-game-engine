/**
 * Logged Pass 56 lines that Repair #56 did not cover:
 * take the package from the holder, and talk to a person whose name contains Blade.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings, createInitialState } from './defaults';
import { resolveTurnHeadless } from './resolveTurn';
import { parsePlayerSteps, sheetContextFromState } from './intentParser';
import { placeTabletopQuestTargets } from './tabletopQuestProgress';
import { applyTabletopSheet, resolveSheet } from './tabletop/characterBuild';
import { pinDice } from './seededRng';
import { resetWriterQueue } from '../__tests__/replayBank/writerQueue';
import type { GameState, Quest } from './types';

vi.setConfig({ testTimeout: 90_000 });
vi.mock('./aiService', async (orig) => (await import('../__tests__/replayBank/writerQueue')).mockAiService(await orig()));

const full = { ...createDefaultSettings(), combatResolveMode: 'full' as const };
const CHAPEL = 'Stone Doors of the Side Chapel';

function story(over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', 'rpg', undefined, 'rr-loop') as GameState;
  return {
    ...base,
    engineMode: 'rpg',
    campaignBibleId: 'embercourt-oath',
    currentLocation: CHAPEL,
    turn: 162,
    seed: 'rr-loop',
    character: { ...base.character, name: 'Jax', hp: 24, maxHp: 31 },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    combatResolveMode: 'full',
    inventory: [{ id: 'axe', name: 'Hand Axe', rarity: 'Common', quantity: 1, itemType: 'weapon' }],
    places: [{ id: 'chapel', name: CHAPEL, description: 'Chapel doors.', kind: 'town', exits: ['Delve Mouth'], props: [] }],
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Col Elder'], props: [], lastBeat: '', updatedTurn: 161, propsPlace: CHAPEL },
    npcMemories: [{ npcId: 'col-elder', npcName: 'Col Elder', disposition: 'neutral', facts: [], lastSeenTurn: 161, location: CHAPEL, met: true, roleHint: 'elder' }],
    ...over,
  } as GameState;
}

beforeAll(() => {
  const store = new Map<string, string>();
  const localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: () => null,
    length: 0,
  };
  Object.assign(globalThis, { localStorage, window: { localStorage } });
});
beforeEach(() => resetWriterQueue());
afterEach(() => resetWriterQueue());

describe('Pass 56 logged package line', () => {
  it('I take the package from Col Elder. hands the package over and does not search', async () => {
    const quest: Quest = {
      id: 'mer-01',
      name: 'Mind the Shop',
      description: 'Carry the package.',
      status: 'active',
      type: 'side',
      giver: 'Col Elder',
      location: CHAPEL,
      objectives: [
        { id: 'take', description: 'Take the package from Col Elder', completed: false, people: ['Col Elder'], stepAction: 'other' },
        { id: 'carry', description: 'Carry it safely past bandit country', completed: false, stepAction: 'other' },
        { id: 'hand', description: 'Hand it over at Delve Mouth', completed: false, stepAction: 'other' },
      ],
    };
    const hall = placeTabletopQuestTargets(story({ quests: [quest] }));
    const line = 'I take the package from Col Elder.';
    const steps = parsePlayerSteps(line, sheetContextFromState(hall)).steps;
    expect(steps[0]?.action).toBe('take');
    expect(steps[0]?.target ?? '').toMatch(/package/i);
    expect(steps[0]?.target ?? '').not.toMatch(/Col Elder/i);
    expect(steps[0]?.addressee ?? '').toMatch(/Col Elder/i);
    const before = (hall.inventory ?? []).map((item) => item.name);
    const next = await resolveTurnHeadless(hall, full, line, { dryRun: true, typed: true });
    const gained = (next.inventory ?? []).map((item) => item.name).filter((name) => !before.includes(name));
    expect(gained.some((name) => /package/i.test(name))).toBe(true);
    expect(gained.some((name) => /longsword/i.test(name))).toBe(false);
    expect(next.quests?.[0]?.objectives?.[0]?.completed).toBe(true);
    const text = `${next.completedEvent?.engineResult ?? ''} ${next.completedEvent?.settledTurn?.fact ?? ''}`;
    expect(text).not.toMatch(/no Package here to take|found nothing to take|searched/i);
  });
});

describe('Pass 56 logged talk to Hired Blade', () => {
  it('Talk to Hired Blade stays talk, and a threat stays a threat', async () => {
    const moot = story({
      engineMode: 'dnd',
      campaignBibleId: 'verdant-blight',
      currentLocation: 'Village Moot',
      inventory: [],
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Hired Blade', 'Merrit Hask'], props: [], lastBeat: '', updatedTurn: 15 },
      npcMemories: [
        { npcId: 'hired-blade', npcName: 'Hired Blade', disposition: 'neutral', facts: [], lastSeenTurn: 15, location: 'Village Moot', met: true },
        { npcId: 'merrit', npcName: 'Merrit Hask', disposition: 'neutral', facts: [], lastSeenTurn: 15, location: 'Village Moot', met: true },
      ],
    });
    const talk = parsePlayerSteps('Talk to Hired Blade', sheetContextFromState(moot)).steps;
    const firm = parsePlayerSteps(
      'I say to Hired Blade, calmly but firmly: "That is not the whole truth. What are you leaving out?"',
      sheetContextFromState(moot),
    ).steps;
    const threat = parsePlayerSteps('I threaten Hired Blade.', sheetContextFromState(moot)).steps;
    expect(talk[0]?.action).toBe('talk');
    expect(firm[0]?.action).not.toBe('intimidate');
    expect(threat[0]?.action).toBe('intimidate');
    const next = await resolveTurnHeadless(moot, full, 'Talk to Hired Blade', { dryRun: true, typed: false });
    const receipt = `${next.completedEvent?.engineResult ?? ''} ${next.log?.slice(-1)[0]?.systemLog?.join(' ') ?? ''}`;
    expect(receipt).not.toMatch(/intimidate|pulls away and will not stay to be handled|Grapple/i);
  });
});

describe('Pass 56 logged stop-fighting line', () => {
  it('I try to persuade my opponent to stop fighting and settle this peacefully. is one parley', async () => {
    pinDice(() => 0.05);
    const s0 = createInitialState('Jax', 'dnd') as GameState;
    const sheet = resolveSheet({
      classId: 'fighter',
      speciesId: 'human',
      backgroundId: 'soldier',
      method: 'point-buy',
      baseScores: { STR: 15, DEX: 8, CON: 14, INT: 8, WIS: 12, CHA: 10 },
      kitId: 'A',
      source: 'build',
    });
    const base = applyTabletopSheet({ ...s0, engineMode: 'dnd' }, sheet);
    const live = {
      ...base,
      character: { ...base.character, name: 'Jax' },
      campaignBibleId: 'verdant-blight',
      currentLocation: 'Village Moot',
      turn: 482,
      seed: 'rr-parley',
      openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
      firstFightGateDone: true,
      combatResolveMode: 'full',
      activeEncounter: {
        name: 'Skeleton',
        level: 1,
        hp: 13,
        maxHp: 13,
        armorClass: 13,
        strength: 10,
        dexterity: 14,
        constitution: 15,
        xpReward: 50,
        goldReward: 0,
      },
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Skeleton', 'Bertil Coyne'], props: [], lastBeat: '', updatedTurn: 481, propsPlace: 'Village Moot' },
      npcMemories: [
        { npcId: 'skel', npcName: 'Skeleton', disposition: 'hostile', facts: [], lastSeenTurn: 481, location: 'Village Moot', met: true },
        { npcId: 'bertil', npcName: 'Bertil Coyne', disposition: 'neutral', facts: [], lastSeenTurn: 481, location: 'Village Moot', met: true },
      ],
    } as GameState;
    const line = 'I try to persuade my opponent to stop fighting and settle this peacefully.';
    const steps = parsePlayerSteps(line, sheetContextFromState(live)).steps;
    expect(steps).toHaveLength(1);
    expect(steps[0]?.action).toBe('persuade');
    const next = await resolveTurnHeadless(live, full, line, { dryRun: true, typed: true });
    const receipt = `${(next.log ?? []).slice(-1)[0]?.systemLog?.join(' ') ?? ''} ${(next.completedEvent?.readerStepResults ?? []).map((row) => `${row.done ? 'done' : 'not done'}: ${row.tried} (${row.reason})`).join(' ')}`;
    const fact = `${next.completedEvent?.settledTurn?.fact ?? ''} ${next.completedEvent?.engineResult ?? ''}`;
    expect(receipt).toMatch(/not done: persuade to Skeleton \(parley failed\)/i);
    expect(receipt).not.toMatch(/no action left this round|vs DC 10|(?<!not )done: persuade/i);
    expect(fact).toMatch(/parley failed|refused terms|fight continued|stood down/i);
    expect(fact).not.toMatch(/cannot speak|No living person is here to answer/i);
    expect(next.activeEncounter?.name).toBe('Skeleton');
    pinDice(null);
  });
});
