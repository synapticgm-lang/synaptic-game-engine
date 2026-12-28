/**
 * Pass 52 — street maps are not open dungeons, a refused rest is not done, the writer and quest credit
 * share one settled outcome, and props, corpses, and named searches stay where they belong.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings, createInitialState } from '../game/defaults';
import { applyCampRest, applyRestHeal, isSafeHubRest, restBlockedReason } from '../game/recoveryRules';
import { isSafeHubPlace } from '../game/rules/death';
import { resolveTypedFreeText } from '../game/typedFreeText';
import { buildCompletedEventPacket } from '../game/completedEventPacket';
import { resolveTurnHeadless } from '../game/resolveTurn';
import { mergeSceneFacts } from '../game/sceneFacts';
import { openSeededLootable } from '../game/looseItems';
import { resetWriterQueue } from './replayBank/writerQueue';
import type { EngineMode, GameState, Item, Quest } from '../game/types';

vi.setConfig({ testTimeout: 90_000 });
vi.mock('../game/aiService', async (orig) => (await import('./replayBank/writerQueue')).mockAiService(await orig()));

const settings = createDefaultSettings();

function scene(mode: EngineMode, place: string, people: string[], over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', mode, undefined, `pass52-${mode}`) as GameState;
  return {
    ...base,
    engineMode: mode,
    currentLocation: place,
    turn: 100,
    character: { ...base.character, name: 'Jax', hp: 17, maxHp: 31 },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    places: [{ id: 'p', name: place, description: 'A plain place.', kind: 'town', exits: ['Delve Mouth'] }],
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: people, props: [], lastBeat: '', updatedTurn: 100 },
    npcMemories: people.map((name) => ({ npcId: name.toLowerCase().replace(/ /g, '-'), npcName: name, disposition: 'neutral', facts: [], lastSeenTurn: 100, location: place, met: true, roleHint: 'local' })),
    ...over,
  } as unknown as GameState;
}

const street = { blueprintId: 'local-area', dungeonName: 'Village Moot', nodes: [], currentNodeId: null } as unknown as GameState['activeDungeon'];
const crypt = { blueprintId: 'first-blood', dungeonName: 'Opened Crypt', nodes: [], currentNodeId: 'entry' } as unknown as GameState['activeDungeon'];
const play = (state: GameState, line: string) => resolveTurnHeadless(state, settings, line, { dryRun: true, typed: true });
const thing = (name: string, over: Partial<Item> = {}): Item => ({ id: name.toLowerCase().replace(/ /g, '-'), name, rarity: 'Common', quantity: 1, itemType: 'misc', description: '', ...over } as Item);
const quest = (id: string, steps: { text: string; done?: boolean; place?: string }[]): Quest => ({
  id, name: id, status: 'active', revealed: true, type: 'main', description: '',
  objectives: steps.map((step, i) => ({ id: `${id}-${i}`, description: step.text, completed: !!step.done, placeId: step.place ?? null })),
} as unknown as Quest);
const mine = (state: GameState, id: string) => (state.quests.find((row) => row.id === id)?.objectives ?? []).map((o) => (o.completed ? 1 : 0)).join('');

beforeAll(() => {
  const store = new Map<string, string>();
  const localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), clear: () => store.clear(), key: () => null, length: 0 };
  Object.assign(globalThis, { localStorage, window: { localStorage } });
});
beforeEach(() => resetWriterQueue());

describe('Pass 52 — only a real dungeon blocks rest', () => {
  it('Village Moot with the local street map can finish a long rest', async () => {
    const moot = scene('dnd', 'Village Moot', ['Hale Jessop'], { campaignBibleId: 'greenmark', activeDungeon: street });
    expect(restBlockedReason(moot)).toBeNull();
    expect(isSafeHubRest(moot, 'I take a long rest for the night.')).toBe(true);
    expect(isSafeHubPlace(moot)).toBe(true);
    const healed = applyRestHeal(moot, 'I take a long rest for the night.');
    expect(healed.blocked).toBeFalsy();
    expect(healed.state.character.hp).toBe(31);
    const next = await play(moot, 'I take a long rest for the night.');
    expect(next.character.hp).toBe(31);
    expect(next.completedEvent?.settledTurn?.eventOutcome).not.toBe('blocked');
    expect(next.completedEvent?.outcome).not.toBe('blocked');
  });

  it('a real open dungeon still refuses rest, and the step receipt says not done', async () => {
    const inside = scene('dnd', 'Opened Crypt', ['Hale Jessop'], { campaignBibleId: 'greenmark', activeDungeon: crypt });
    expect(restBlockedReason(inside)).toMatch(/dungeon/i);
    const rest = applyRestHeal(inside, 'I take a long rest for the night.');
    expect(rest.blocked).toBe(true);
    expect(rest.state.character.hp).toBe(17);
    const steps = resolveTypedFreeText(inside, 'I take a long rest for the night.');
    expect(steps.receipts.join(' ')).toMatch(/not done: rest/i);
    expect(steps.receipts.some((line) => /^done: rest\b/i.test(line))).toBe(false);
    expect(steps.receipts.join(' ')).toMatch(/dungeon/i);
  });

  it('LitRPG camp and brief rest heal while the street map is open', async () => {
    const camp = scene('litrpg', 'Reedfen Village', ['Rhea Thatch'], {
      campaignBibleId: 'ascending-spire',
      activeDungeon: street,
      character: { ...scene('litrpg', 'Reedfen Village', []).character, name: 'Jax', hp: 19, maxHp: 47 },
    });
    expect(restBlockedReason(camp)).toBeNull();
    const night = applyCampRest(camp);
    expect(night.blocked).toBeFalsy();
    expect(night.state.character.hp).toBeGreaterThan(19);
    const brief = await play(camp, 'I take a brief rest.');
    expect(brief.character.hp).toBeGreaterThan(19);
    expect(brief.completedEvent?.settledTurn?.eventOutcome).not.toBe('blocked');
    expect(brief.completedEvent?.outcome).toBe(brief.completedEvent?.settledTurn?.eventOutcome);
  });
});

describe('Pass 52 — one settled outcome for quest credit and the writer', () => {
  it('LitRPG T142: exit and register does not complete the quest while the writer is told it was blocked', async () => {
    const plaza = scene('litrpg', 'Spire Gate Plaza', ['Dara Linden'], {
      campaignBibleId: 'ascending-spire',
      quests: [quest('ascent', [
        { text: 'Enter the Spire', done: true },
        { text: 'Survive Floor 1 laws', done: true },
        { text: 'Defeat Floor Warden', done: true },
        { text: 'Exit and register', place: 'Spire Gate Plaza' },
      ])],
    });
    const next = await play(plaza, 'I exit and register');
    const settled = next.completedEvent?.settledTurn?.eventOutcome;
    expect(next.completedEvent?.outcome).toBe(settled);
    expect(next.currentLocation).toBe('Spire Gate Plaza');
    if (settled === 'blocked') {
      expect(mine(next, 'ascent')).toBe('1110');
      expect(next.quests.find((row) => row.id === 'ascent')?.status).toBe('active');
    } else {
      expect(mine(next, 'ascent')).toBe('1111');
    }
  });
});

describe('Pass 52 — scenes and named searches stay in place', () => {
  it('Iron Grate and a mountain-pass corpse do not follow the player', () => {
    const merged = mergeSceneFacts(
      { crowd: 'sparse', noise: 'quiet', present: [], props: ['Iron Grate in the Cells'], lastBeat: '', updatedTurn: 10, propsPlace: 'Iron Grate in the Cells' },
      { crowd: 'sparse', noise: 'quiet', present: [], props: ['waystone'], lastBeat: '', updatedTurn: 11, propsPlace: 'Delve Mouth' },
    );
    expect(merged.props).toEqual(['waystone']);
    const here = scene('rpg', 'Delve Mouth', [], {
      campaignBibleId: 'embercourt-oath',
      previousLocationSheet: { name: 'Iron Grate in the Cells' } as GameState['previousLocationSheet'],
      sceneFacts: {
        crowd: 'none', noise: 'quiet', present: [], props: ['Iron Grate in the Cells'], lastBeat: '', updatedTurn: 100,
        propsPlace: 'Iron Grate in the Cells',
        lastKill: { name: 'Road Thug', outcome: 'victory', turn: 90, remains: true, place: 'Mountain Pass' },
      },
    });
    const packet = buildCompletedEventPacket(here, 'Look around');
    expect(packet.sceneBlock ?? '').not.toMatch(/Iron Grate/);
    expect(packet.refEnum?.some((row) => /Iron Grate/i.test(row.display ?? ''))).toBe(false);
    expect(packet.lastKill).toBeUndefined();
    expect(packet.sceneBlock ?? '').not.toMatch(/Road Thug/);
  });

  it('Story RPG T127: a scrap search does not spawn a Jerkin', async () => {
    const feast = scene('rpg', 'Embercourt feast', ['Col Elder'], { campaignBibleId: 'embercourt-oath', inventory: [] });
    const searched = openSeededLootable(feast, 'I search for scrap I could use.');
    expect((searched.state.inventory ?? []).some((item) => /jerkin/i.test(item.name))).toBe(false);
    const scrapped = openSeededLootable(feast, 'I scrap through the feast for anything useful.');
    expect((scrapped.state.inventory ?? []).some((item) => /jerkin/i.test(item.name))).toBe(false);
    const next = await play(feast, 'I search for scrap I could use.');
    expect((next.inventory ?? []).some((item) => /jerkin/i.test(item.name))).toBe(false);
    expect(next.completedEvent?.actionId ?? '').not.toMatch(/use_item/);
  });

  it('an arrival names the place left and the place reached', async () => {
    const start = scene('rpg', 'Steppe Caravan Post', ['Col Elder'], {
      campaignBibleId: 'embercourt-oath',
      places: [
        { id: 'post', name: 'Steppe Caravan Post', description: 'A plain post.', kind: 'town', exits: ['Delve Mouth'] },
        { id: 'mouth', name: 'Delve Mouth', description: 'A plain mouth.', kind: 'town', exits: ['Steppe Caravan Post'] },
      ],
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Col Elder'], props: ['Stone Doors'], lastBeat: '', updatedTurn: 100, propsPlace: 'Steppe Caravan Post' },
    });
    const next = await play(start, 'I travel to Delve Mouth.');
    expect(next.currentLocation === 'Delve Mouth' || next.journey?.to === 'Delve Mouth').toBe(true);
    const fact = `${next.completedEvent?.settledTurn?.fact ?? ''} ${next.completedEvent?.engineResult ?? ''}`;
    expect(fact).toMatch(/Delve Mouth/);
    expect(fact).not.toMatch(/Stone Doors/);
    if (next.currentLocation === 'Delve Mouth') expect(next.sceneFacts?.props ?? []).not.toContain('Stone Doors');
  });
});
