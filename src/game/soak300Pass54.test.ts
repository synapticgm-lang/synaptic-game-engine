/**
 * Pass 54 — refused rest receipts, a downed healing drink, a drop before the PC acts,
 * and Story RPG props that stay at their place.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings, createInitialState } from './defaults';
import { applyTabletopSheet, resolveSheet } from './tabletop/characterBuild';
import { applyRestHeal, restBlockedReason, restRefusalReason } from './recoveryRules';
import { resolveTypedFreeText } from './typedFreeText';
import { resolveTurnHeadless } from './resolveTurn';
import { resolveEngineFight } from './engineFight';
import { buildCompletedEventPacket } from './completedEventPacket';
import { formatSceneBlock } from './sceneBlock';
import { UNDERWAY_HERE } from './locationName';
import { resetWriterQueue } from '../__tests__/replayBank/writerQueue';
import type { GameState } from './types';

vi.setConfig({ testTimeout: 90_000 });
vi.mock('./aiService', async (orig) => (await import('../__tests__/replayBank/writerQueue')).mockAiService(await orig()));

const full = { ...createDefaultSettings(), combatResolveMode: 'full' as const };
const CHAPEL = 'Stone Doors of the Side Chapel';
const ORCHARD = 'Orchard Terrace';

function fighter(over: Partial<GameState> = {}): GameState {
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
  return {
    ...base,
    engineMode: 'dnd',
    campaignBibleId: 'cursed-keep',
    turn: 200,
    seed: 'pass54',
    currentLocation: 'Greyhollow Inn',
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    combatResolveMode: 'full',
    ...over,
  } as GameState;
}

function litRest(hp = 23): GameState {
  return {
    ...createInitialState('Jax', 'litrpg', undefined, 'pass54-rest'),
    engineMode: 'litrpg',
    campaignBibleId: 'ascending-spire',
    currentLocation: 'Spire Gate Plaza',
    turn: 235,
    character: { ...createInitialState('Jax', 'litrpg').character, name: 'Jax', hp, maxHp: 47 },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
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

describe('Pass 54 — a refused rest is not logged done', () => {
  it('LitRPG T235: a rest that restores nothing logs not done with the refusal', async () => {
    const lit = litRest();
    expect(restBlockedReason(lit)).toBeNull();
    const heal = applyRestHeal(lit, 'I rest');
    expect(heal.blocked).toBe(true);
    expect(heal.receipt).toMatch(/could not restore/i);
    expect(heal.state.character.hp).toBe(23);
    expect(restRefusalReason(lit, 'I rest')).toMatch(/could not restore/i);
    const steps = resolveTypedFreeText(lit, 'I rest');
    expect(steps.receipts.join(' ')).toMatch(/not done: rest/i);
    expect(steps.receipts.join(' ')).toMatch(/could not restore/i);
    expect(steps.receipts.some((line) => /^done: rest\b/i.test(line))).toBe(false);
    const next = await resolveTurnHeadless(lit, full, 'I rest', { dryRun: true, typed: true });
    expect(next.character.hp).toBe(23);
    expect(next.completedEvent?.settledTurn?.eventOutcome).toBe('blocked');
    const receipt = (next.completedEvent?.readerStepResults ?? []).map((row) => `${row.done ? 'done' : 'not done'}: ${row.tried}${row.done ? '' : ` (${row.reason})`}`).join(' ');
    expect(receipt).toMatch(/not done: rest/i);
    expect(receipt).toMatch(/could not restore/i);
    expect((next.completedEvent?.readerStepResults ?? []).some((row) => row.tried === 'rest' && row.done)).toBe(false);
  });

  it('a brief rest that heals is still logged done', async () => {
    const lit = litRest();
    const next = await resolveTurnHeadless(lit, full, 'I take a brief rest.', { dryRun: true, typed: true });
    expect(next.character.hp).toBeGreaterThan(23);
    const receipt = (next.completedEvent?.readerStepResults ?? []).map((row) => `${row.done ? 'done' : 'not done'}: ${row.tried}`).join(' ');
    expect(receipt).toMatch(/done: rest/i);
    expect(receipt).not.toMatch(/not done: rest/i);
  });
});

describe('Pass 54 — a downed healing drink stays done', () => {
  it('Tabletop T201: drinking while dying logs done after the draught is already spent', async () => {
    const base = fighter();
    const dying = fighter({
      turn: 201,
      character: { ...base.character, name: 'Jax', hp: 0, maxHp: base.character.maxHp, conditions: ['Unconscious'] },
      deathSaves: { successes: 0, failures: 0 },
      inventory: (base.inventory ?? []).map((item) => item.name === 'Minor Healing Draught' ? { ...item, quantity: 1 } : { ...item }),
      activeEncounter: null,
      roundCombat: null,
    });
    const drank = resolveEngineFight(dying, 'I drink a healing potion.');
    expect(drank?.state.character.hp ?? 0).toBeGreaterThan(0);
    expect((drank?.state.inventory ?? []).some((item) => item.name === 'Minor Healing Draught')).toBe(false);
    const after = resolveTypedFreeText(drank!.state, 'I drink a healing potion.', dying);
    expect(after.receipts.join(' ')).toMatch(/done: use_item/i);
    expect(after.receipts.join(' ')).not.toMatch(/nothing like that is carried/i);
    const next = await resolveTurnHeadless(dying, full, 'I drink a healing potion.', { dryRun: true, typed: true });
    expect(next.character.hp).toBeGreaterThan(0);
    expect((next.inventory ?? []).some((item) => item.name === 'Minor Healing Draught')).toBe(false);
    const receipt = (next.completedEvent?.readerStepResults ?? []).map((row) => `${row.done ? 'done' : 'not done'}: ${row.tried}${row.done ? '' : ` (${row.reason})`}`).join(' ');
    expect(receipt).toMatch(/done: use_item/i);
    expect(receipt).not.toMatch(/nothing like that is carried/i);
  });
});

describe('Pass 54 — a drop before the PC acts is a writer fact', () => {
  it('Tabletop T200: round facts say the PC did not attack when foes drop them first', async () => {
    const open = fighter({
      turn: 200,
      character: { ...fighter().character, name: 'Jax', hp: 4, maxHp: fighter().character.maxHp },
      activeEncounter: {
        name: 'Road Thugs',
        level: 3,
        hp: 40,
        maxHp: 40,
        armorClass: 12,
        strength: 16,
        dexterity: 18,
        constitution: 14,
        xpReward: 50,
        goldReward: 0,
      } as GameState['activeEncounter'],
      roundCombat: null,
    });
    let dropped: { state: GameState; facts: string } | null = null;
    for (let seed = 1; seed <= 40 && !dropped; seed++) {
      const trial = { ...open, seed: `pass54-drop-${seed}` };
      const fought = resolveEngineFight(trial, 'I attack the thugs with my weapon.');
      const facts = fought?.facts ?? '';
      if ((fought?.state.character.hp ?? 1) <= 0 && !/You (?:attack|hit|land)/i.test(facts)) {
        dropped = { state: trial, facts };
      }
    }
    expect(dropped).toBeTruthy();
    expect(dropped!.facts).toMatch(/You did not get an attack/);
    expect(dropped!.facts).toMatch(/dropped before you could act/);
    expect(dropped!.facts).not.toMatch(/You attack .+ and miss/i);
    let live: GameState | null = null;
    for (let seed = 1; seed <= 30 && !live; seed++) {
      const trial = { ...open, seed: `pass54-live-${seed}` };
      const turn = await resolveTurnHeadless(trial, full, 'I attack the thugs with my weapon.', { dryRun: true, typed: true });
      const engine = `${turn.completedEvent?.engineResult ?? ''} ${turn.completedEvent?.settledTurn?.fact ?? ''}`;
      if ((turn.character.hp ?? 1) <= 0 && !/You (?:attack|hit|land)/i.test(engine)) live = turn;
    }
    expect(live).toBeTruthy();
    const engine = `${live!.completedEvent?.engineResult ?? ''} ${live!.completedEvent?.settledTurn?.fact ?? ''}`;
    expect(engine).toMatch(/You did not get an attack/);
    expect(engine).toMatch(/dropped before you could act/);
  });
});

describe('Pass 54 — Story RPG props stay at the settled place', () => {
  const places = [
    { id: 'chapel', name: CHAPEL, description: 'Chapel doors.', kind: 'town', exits: [ORCHARD], props: [{ label: 'chapel eaves', owner: 'place', fixed: true, takeable: false, level: 1, rarity: 'Common', turn: 1 }] },
    { id: 'orchard', name: ORCHARD, description: 'Farm terraces.', kind: 'village', exits: [CHAPEL], props: [] },
  ];

  function story(over: Partial<GameState> = {}): GameState {
    return {
      ...createInitialState('Jax', 'rpg', undefined, 'pass54-rpg'),
      engineMode: 'rpg',
      campaignBibleId: 'embercourt-oath',
      currentLocation: ORCHARD,
      turn: 147,
      character: { ...createInitialState('Jax', 'rpg').character, name: 'Jax', hp: 20, maxHp: 31 },
      openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
      places,
      sceneFacts: {
        crowd: 'sparse',
        noise: 'quiet',
        present: [],
        props: [CHAPEL, 'chapel eaves'],
        lastBeat: '',
        updatedTurn: 146,
        propsPlace: CHAPEL,
      },
      ...over,
    } as GameState;
  }

  it('T147/T156: chapel props do not appear on Orchard Terrace', () => {
    const orchard = story();
    const scene = formatSceneBlock(orchard);
    const packet = buildCompletedEventPacket(orchard, 'Look around');
    const items = (text: string) => text.split('\n').find((line) => line.startsWith('ITEMS:')) ?? '';
    expect(items(scene)).not.toMatch(/Stone Doors of the Side Chapel/);
    expect(items(scene)).not.toMatch(/chapel eaves/);
    expect(items(packet.sceneBlock ?? '')).not.toMatch(/Stone Doors of the Side Chapel/);
    expect(items(packet.sceneBlock ?? '')).not.toMatch(/chapel eaves/);
  });

  it('T180/T293: a road leg clears chapel props and landmark names', () => {
    const road = story({
      currentLocation: UNDERWAY_HERE,
      turn: 180,
      journey: {
        from: CHAPEL,
        to: ORCHARD,
        legsDone: 2,
        legsTotal: 4,
        terrain: 'road',
        hoursPerLeg: 2,
      } as GameState['journey'],
      sceneFacts: {
        crowd: 'sparse',
        noise: 'quiet',
        present: [],
        props: [CHAPEL, 'chapel eaves'],
        lastBeat: '',
        updatedTurn: 179,
        propsPlace: CHAPEL,
      },
    });
    const scene = formatSceneBlock(road);
    const packet = buildCompletedEventPacket(road, 'Walk on');
    expect(scene).not.toMatch(/chapel eaves/);
    expect(scene).not.toMatch(/walked out of Stone Doors/i);
    expect(packet.sceneBlock ?? '').not.toMatch(/chapel eaves/);
    expect(`${packet.sceneBlock ?? ''} ${packet.movement ?? ''}`).not.toMatch(/chapel eaves/);
  });

  it('a chapel landmark does not stay after propsPlace was rewritten to the new place', () => {
    const stale = story({
      sceneFacts: {
        crowd: 'sparse',
        noise: 'quiet',
        present: [],
        props: [CHAPEL, 'chapel eaves'],
        lastBeat: '',
        updatedTurn: 146,
        propsPlace: ORCHARD,
      },
    });
    const scene = formatSceneBlock(stale);
    const items = scene.split('\n').find((line) => line.startsWith('ITEMS:')) ?? '';
    expect(items).not.toMatch(/Stone Doors of the Side Chapel/);
    expect(items).not.toMatch(/chapel eaves/);
  });
});
