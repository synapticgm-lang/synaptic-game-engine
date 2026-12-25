/**
 * 100-turn soak pass 17. Stat-point receipts, the last Try again collapse, and leftover prose leaks.
 * Offline only — no OpenRouter calls.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from '../game/defaults';
import {
  proseBreaksMechanicalTruth,
  prosePraisesUngroundedCraft,
  scrubInventedPersonNames,
} from '../game/completedEventPacket';
import { addItem, stackUnequippedDuplicates } from '../game/inventory';
import { clampSystemHousing } from '../game/systemHousing';
import { runArcDirectorBeforeGm } from '../game/arcDirector';
import { settleStatPoints, unspentStatPoints } from '../game/rules/abilityPoints';
import { resolveTypedFreeText } from '../game/typedFreeText';
import { runTurnSpine } from '../game/turnSpine';
import { STORYTELLER_RETRY_MESSAGE } from '../game/openingWriterNotes';
import { buildCompletedEventPacket } from '../game/completedEventPacket';
import { parsePlayerIntent } from '../game/intentParser';
import {
  recoverPostGatePage,
  runWriterTurnWithFightRetry,
  sealPostWriterProse,
  writerDraftProblems,
} from '../game/writerTurn';
import type { GameState, Item } from '../game/types';

function draftCheck(state: GameState, playerInput: string, engineFact = `${playerInput}.`, priorState?: GameState) {
  return {
    state,
    playerInput,
    intent: parsePlayerIntent(playerInput, state),
    engineFact,
    previousGm: '',
    priorState,
  };
}

function baseState(mode: 'litrpg' | 'rpg' | 'dnd', seed: string): GameState {
  const base = createInitialState('Jax', mode, undefined, seed) as GameState;
  return {
    ...base,
    engineMode: mode,
    campaignBibleId: mode === 'dnd' ? 'cursed-keep' : mode === 'rpg' ? 'embercourt-oath' : 'summoned-pact',
    currentLocation: mode === 'dnd' ? 'Greyhollow Inn' : mode === 'rpg' ? 'Ash Hall' : 'Floor 2 Stair',
    turn: 64,
    character: {
      ...base.character,
      name: 'Jax',
      level: 2,
      statAllocations: [],
      attributes: { STR: 14, DEX: 12, CON: 14, INT: 12, WIS: 10, CHA: 10 },
    },
    systemHousing: clampSystemHousing({ housing: 'private_window', parts: { level: true, experience: true, health: true, power_pool: true } as never }),
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Hobb Fenwick', 'Kellan Hart', 'Lisle'], props: [], lastBeat: '', updatedTurn: 64 },
    npcMemories: [
      { npcId: 'hobb', npcName: 'Hobb Fenwick', disposition: 'neutral', facts: ['The stair stays open after dusk.'], lastSeenTurn: 64, location: 'Ash Hall', met: true },
      { npcId: 'kellan', npcName: 'Kellan Hart', disposition: 'neutral', facts: ['The ash door stays barred after dusk.'], lastSeenTurn: 64, location: 'Ash Hall', met: true },
      { npcId: 'lisle', npcName: 'Lisle', disposition: 'neutral', facts: ['The hall forge stays cold until dusk.'], lastSeenTurn: 64, location: 'Ash Hall', met: true },
    ],
  } as GameState;
}

const T64 = 'I check my System panel for unspent stat points and put them into Constitution, then check my new HP.';

describe('1 — LitRPG stat-point accounting stays exact', () => {
  it('one Strength spend leaves one point, and the live Constitution line spends the last point', () => {
    const two = {
      ...baseState('litrpg', 'soak100q-str'),
      turn: 21,
      character: {
        ...baseState('litrpg', 'soak100q-str').character,
        level: 3,
        statAllocations: [],
        attributes: { STR: 14, DEX: 12, CON: 14, INT: 12, WIS: 10, CHA: 10 },
      },
    } as GameState;
    expect(unspentStatPoints(two)).toBe(2);
    const once = settleStatPoints(two, 'spend stat points on Strength');
    expect(once.state.character.attributes.STR).toBe(15);
    expect(unspentStatPoints(once.state)).toBe(1);
    expect(once.receipts.join(' ')).toMatch(/1 unspent stat point remains/);
    expect(once.receipts.join(' ')).not.toMatch(/0 unspent stat points remain/);
    const again = settleStatPoints(once.state, 'spend stat points on Strength');
    expect(again.state.character.attributes.STR).toBe(16);
    expect(unspentStatPoints(again.state)).toBe(0);

    const arc = runArcDirectorBeforeGm(two, 'spend stat points on Strength');
    const spine = runTurnSpine(arc.state, 'spend stat points on Strength');
    const spineSpend = settleStatPoints(spine.state, 'spend stat points on Strength');
    expect(spineSpend.state.character.attributes.STR).toBe(15);
    expect(unspentStatPoints(spineSpend.state)).toBe(1);

    const con = baseState('litrpg', 'soak100q-con');
    expect(unspentStatPoints(con)).toBe(1);
    const typed = resolveTypedFreeText(con, T64);
    const typedSpend = settleStatPoints(typed.state ?? con, T64);
    expect(typedSpend.state.character.attributes.CON).toBe(15);
    expect(unspentStatPoints(typedSpend.state)).toBe(0);
    const settled = settleStatPoints(con, T64);
    expect(settled.settled).toBe(true);
    expect(settled.state.character.attributes.CON).toBe(15);
    expect(unspentStatPoints(settled.state)).toBe(0);
    const arcCon = runArcDirectorBeforeGm(con, T64);
    const spineCon = runTurnSpine(arcCon.state, T64);
    const late = settleStatPoints(spineCon.state, T64);
    expect(late.state.character.attributes.CON).toBe(15);
    expect(unspentStatPoints(late.state)).toBe(0);

    const pocket = {
      ...con,
      systemHousing: clampSystemHousing({ housing: 'leftover_pocket', parts: {} as never }),
    } as GameState;
    const hidden = settleStatPoints(pocket, T64);
    expect(hidden.settled).toBe(true);
    expect(hidden.state.character.attributes.CON).toBe(15);
    expect(unspentStatPoints(hidden.state)).toBe(0);
  });
});

describe('2 — a usable HTTP 200 draft never becomes Try again', () => {
  it('retry and post-gate recovery keep a repaired page', async () => {
    const road = baseState('rpg', 'soak100q-retry');
    const draft = 'Hobb Fenwick waited by the ash door. The hall stayed quiet while the latch held.';
    const kept = await runWriterTurnWithFightRetry({
      firstRaw: draft,
      packet: buildCompletedEventPacket(road, 'Look around', { typed: true }),
      check: draftCheck(road, 'Look around'),
      rewrite: async () => '',
      repair: async () => '',
    });
    expect(kept.prose).not.toBe(STORYTELLER_RETRY_MESSAGE);
    expect(kept.prose.trim().length).toBeGreaterThan(24);

    const recovered = await recoverPostGatePage({
      state: road,
      playerInput: 'Look around',
      prose: draft,
      rewrite: async () => '',
    });
    expect(recovered).not.toBe(STORYTELLER_RETRY_MESSAGE);
    expect(recovered.trim().length).toBeGreaterThan(24);
    expect(sealPostWriterProse(road, draft, 'Look around').prose.trim().length).toBeGreaterThan(24);
  });
});

describe('3 — scrubber joins, combat-log lines, and punctuation stay grammatical', () => {
  it('known surnames stay whole, combat-log hits leave prose, and broken said joins are cleaned', () => {
    const road = baseState('rpg', 'soak100q-scrub');
    const fenwick = scrubInventedPersonNames(road, 'Mira Fenwick nodded once. The hall stayed quiet.');
    expect(fenwick).not.toMatch(/The stranger Fenwick/);
    expect(fenwick).not.toMatch(/\bMira Fenwick\b/);
    const dangling = scrubInventedPersonNames(road, 'The stranger Fenwick waited by the door. The hall stayed quiet.');
    expect(dangling).not.toMatch(/The stranger Fenwick/);
    expect(dangling).not.toMatch(/The stranger Fenwick/);
    const hart = scrubInventedPersonNames(road, 'The stranger Hart watched the ash door. The hall stayed quiet.');
    expect(hart).not.toMatch(/The stranger Hart/);

    const combat = sealPostWriterProse(road, 'The stranger hit them 2 times. The hall stayed quiet after the blow.', 'Press the attack').prose;
    expect(combat).not.toMatch(/hit them \d+ times/);

    const joined = sealPostWriterProse(road, 'Hobb Fenwick said., "The stair stays open after dusk." The hall stayed quiet.', 'Talk to Hobb Fenwick').prose;
    expect(joined).not.toMatch(/said\.,|said,\.|asked\.,/);
    const asked = sealPostWriterProse(road, 'Kellan Hart asked., "Does the ash door stay barred?" The hall stayed quiet.', 'Talk to Kellan Hart').prose;
    expect(asked).not.toMatch(/asked\.,|said\.,/);

    const doubled = scrubInventedPersonNames(
      { ...baseState('litrpg', 'soak100q-the'), currentLocation: 'the back streets' } as GameState,
      'Jax walked the quiet, dark the back streets. The rain had stopped.',
    );
    expect(doubled).not.toMatch(/dark the back streets/);
    expect(doubled).toMatch(/the quiet, dark back streets|quiet, dark back streets/);
    const keptArticle = scrubInventedPersonNames(
      road,
      'Jax broke for the gap between the wagons, but the Void-Touched Scavenger came out of the dark.',
    );
    expect(keptArticle).toMatch(/but the Void-Touched Scavenger/);
  });
});

describe('4 — NPC speech stays the NPC\'s own, and unmade metalwork is not praised', () => {
  it('player offers, the speaker\'s own name, and hinge praise stay off the sealed page', () => {
    const road = baseState('rpg', 'soak100q-echo');
    const offer = 'I\'m not here to make threats. I\'m here to help. Tell me what you need.';
    const echoed = 'Lisle said, "I\'m not here to make threats. I\'m here to help. Tell me what you need." The hall stayed quiet.';
    expect(writerDraftProblems(echoed, draftCheck(road, offer)).join(' ')).toMatch(/voice|player|question|line/i);
    expect(sealPostWriterProse(road, `${echoed} Lisle said, "The hall forge stays cold until dusk."`, offer).prose)
      .not.toMatch(/not here to make threats|Tell me what you need/i);

    const useful = 'Just looking for a chance to be useful. Know anyone needing a spare set of hands?';
    const dara = 'Dara said, "Just looking for a chance to be useful. Know anyone needing a spare set of hands?" The hall stayed quiet.';
    const daraState = {
      ...road,
      sceneFacts: { ...road.sceneFacts!, present: ['Dara'] },
      npcMemories: [{ npcId: 'dara', npcName: 'Dara', disposition: 'neutral', facts: ['The ash door stays barred after dusk.'], lastSeenTurn: 64, location: 'Ash Hall', met: true }],
    } as GameState;
    expect(sealPostWriterProse(daraState, `${dara} Dara said, "The ash door stays barred after dusk."`, useful).prose)
      .not.toMatch(/spare set of hands|chance to be useful/i);

    const named = 'Hobb Fenwick said, "You\'re Hobb. I heard the name." The hall stayed quiet.';
    expect(writerDraftProblems(named, draftCheck(road, 'Talk to Hobb Fenwick')).join(' ')).toMatch(/voice|name|self|speaker/i);
    expect(sealPostWriterProse(road, named, 'Talk to Hobb Fenwick').prose).not.toMatch(/You're Hobb|You’re Hobb/);

    const praise = 'Rhea said, "The hinge is seated true, and the strike is clean." The hall stayed quiet.';
    const rhea = {
      ...road,
      completedEvent: { itemsAdded: false },
      sceneFacts: { ...road.sceneFacts!, present: ['Rhea'] },
      npcMemories: [{ npcId: 'rhea', npcName: 'Rhea', disposition: 'neutral', facts: ['The hall forge stays cold until dusk.'], lastSeenTurn: 64, location: 'Ash Hall', met: true }],
    } as GameState;
    expect(prosePraisesUngroundedCraft(rhea, praise)).toBe(true);
    expect(sealPostWriterProse(rhea, praise, 'Talk to Rhea').prose).not.toMatch(/hinge is seated true|strike is clean/i);
  });
});

describe('5 — Read tells, held draughts, and duplicate inventory rows stay honest', () => {
  it('manner looks leave Read pages, a held draught is not denied, and duplicate items stack', () => {
    const table = {
      ...baseState('dnd', 'soak100q-read'),
      lastCheckResult: { label: 'Insight', d20s: [16], kept: 16, advState: 'normal', mods: [], total: 16, dc: 10, outcome: 'success' },
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Baroness Mirelle'], props: [], lastBeat: '', lastCheckTurn: 27, updatedTurn: 27 },
      npcMemories: [{ npcId: 'mirelle', npcName: 'Baroness Mirelle', disposition: 'neutral', facts: ['Manner: informant'], lastSeenTurn: 27, location: 'Greyhollow Inn', met: true }],
      turn: 27,
    } as GameState;
    const leak = 'Baroness Mirelle showed a clear tell: an informant look. The inn stayed quiet.';
    expect(sealPostWriterProse(table, leak, 'Read Baroness Mirelle').prose).not.toMatch(/informant look|informant manner|cowardly manner/i);
    const manner = sealPostWriterProse(table, 'Baroness Mirelle showed a clear tell: a guarded manner. The inn stayed quiet.', 'Read Baroness Mirelle').prose;
    expect(manner).not.toMatch(/guarded manner|informant look/i);

    const bare = {
      ...table,
      npcMemories: [{ npcId: 'mirelle', npcName: 'Baroness Mirelle', disposition: 'neutral', facts: [], lastSeenTurn: 27, location: 'Greyhollow Inn', met: true }],
      log: [],
    } as GameState;
    const first = sealPostWriterProse(bare, 'The inn stayed quiet.', 'Read Baroness Mirelle').prose;
    const second = sealPostWriterProse({
      ...bare,
      turn: 28,
      log: [{ id: 'g1', turn: 27, role: 'gm', content: first, timestamp: 1 }],
    } as GameState, 'The inn stayed quiet.', 'Read Baroness Mirelle').prose;
    expect(first).not.toMatch(/held the pause a beat longer than the room needed/);
    expect(second).not.toMatch(/held the pause a beat longer than the room needed/i);
    expect(second).not.toMatch(/held the pause a beat longer than the room needed/);

    const draught = {
      ...baseState('litrpg', 'soak100q-draught'),
      inventory: [{ id: 'draught', name: 'Minor Healing Draught', rarity: 'Common', quantity: 3 }],
    } as GameState;
    const lie = 'Jax reached into the pocket and their fingers found no healing draught there. The stair stayed quiet.';
    expect(proseBreaksMechanicalTruth(draught, draught, lie)).toBe(true);
    expect(sealPostWriterProse(draught, lie, 'Search the pocket').prose).not.toMatch(/no healing draught/i);

    const box: Item = { id: 'box-1', name: 'Bronze Reward Box', rarity: 'Common', quantity: 1 };
    const sword: Item = { id: 'sword-1', name: 'Longsword', rarity: 'Common', quantity: 1 };
    const bag = {
      ...baseState('litrpg', 'soak100q-bag'),
      inventory: [box, sword],
    } as GameState;
    const boxed = addItem(bag, { ...box, id: 'box-2' });
    expect(boxed.ok).toBe(true);
    expect(boxed.state.inventory.filter((item) => item.name === 'Bronze Reward Box')).toHaveLength(1);
    expect(boxed.state.inventory.find((item) => item.name === 'Bronze Reward Box')?.quantity).toBe(2);
    const armed = addItem(boxed.state, { ...sword, id: 'sword-2' });
    expect(armed.state.inventory.filter((item) => item.name === 'Longsword')).toHaveLength(1);
    expect(armed.state.inventory.find((item) => item.name === 'Longsword')?.quantity).toBe(2);
    const stacked = stackUnequippedDuplicates([box, { ...box, id: 'box-3' }, sword, { ...sword, id: 'sword-3' }]);
    expect(stacked.filter((item) => item.name === 'Bronze Reward Box')).toHaveLength(1);
    expect(stacked.find((item) => item.name === 'Longsword')?.quantity).toBe(2);
  });
});
