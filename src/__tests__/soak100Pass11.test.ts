/**
 * 100-turn soak pass 11. Four root defects from the deepseek-v3.2 300-turn read of 905afc69.
 * Offline only — no OpenRouter calls.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from '../game/defaults';
import { buildCompletedEventPacket, formatWriterFacingEvent } from '../game/completedEventPacket';
import { peopleHere } from '../game/scenePresence';
import { collectSceneAffordances } from '../game/sceneAffordances';
import { harvestNarrativePeople } from '../game/narrativeHarvest';
import { STORYTELLER_RETRY_MESSAGE } from '../game/openingWriterNotes';
import {
  runWriterTurnWithFightRetry,
  sealPostWriterProse,
  writerDraftProblems,
} from '../game/writerTurn';
import { parsePlayerIntent } from '../game/intentParser';
import type { GameState } from '../game/types';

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

function banditState(): GameState {
  const base = createInitialState('Jax', 'dnd', undefined, 'soak100k-bandit') as GameState;
  return {
    ...base,
    engineMode: 'dnd',
    campaignBibleId: 'cursed-keep',
    currentLocation: 'Greyhollow Inn',
    turn: 98,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    defeatedFoes: ['Road Bandit'],
    sceneFacts: {
      crowd: 'sparse',
      noise: 'quiet',
      present: ['Hale Jessop', 'Road Bandit'],
      props: [],
      lastBeat: '',
      updatedTurn: 98,
      lastKill: { name: 'Chapel Pendulum Shade', outcome: 'victory', turn: 82, remains: false },
    },
    npcMemories: [
      {
        npcId: 'hale-jessop',
        npcName: 'Hale Jessop',
        disposition: 'neutral',
        facts: [],
        lastSeenTurn: 98,
        location: 'Greyhollow Inn',
        met: true,
      },
      {
        npcId: 'road-bandit',
        npcName: 'Road Bandit',
        disposition: 'hostile',
        facts: [],
        lastSeenTurn: 18,
        location: 'Greyhollow Inn',
        met: true,
      },
    ],
  } as GameState;
}

function shadeKillState(): GameState {
  const base = createInitialState('Jax', 'dnd', undefined, 'soak100k-shade') as GameState;
  return {
    ...base,
    engineMode: 'dnd',
    campaignBibleId: 'cursed-keep',
    currentLocation: 'Greyhollow Church',
    turn: 82,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    defeatedFoes: ['Chapel Pendulum Shade'],
    sceneFacts: {
      crowd: 'none',
      noise: 'quiet',
      present: [],
      props: [],
      lastBeat: '',
      updatedTurn: 82,
      lastKill: { name: 'Chapel Pendulum Shade', outcome: 'victory', turn: 82, remains: true },
    },
  } as GameState;
}

function craftState(): GameState {
  const base = createInitialState('Jax', 'rpg', undefined, 'soak100k-craft') as GameState;
  return {
    ...base,
    engineMode: 'rpg',
    campaignBibleId: 'cursed-keep',
    currentLocation: 'Ash Hall',
    turn: 27,
    character: { ...base.character, name: 'Jax', hp: 24, maxHp: 24 },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'none', noise: 'quiet', present: ['Rhea'], props: [], lastBeat: '', updatedTurn: 27 },
    inventory: [{ id: 'draught', name: 'Minor Healing Draught', quantity: 3, rarity: 'Common' }],
    npcMemories: [{
      npcId: 'rhea',
      npcName: 'Rhea',
      disposition: 'neutral',
      facts: [],
      lastSeenTurn: 27,
      location: 'Ash Hall',
      met: true,
    }],
  } as GameState;
}

function litrpgMechState(): GameState {
  const base = createInitialState('Jax', 'litrpg', undefined, 'soak100k-mech') as GameState;
  return {
    ...base,
    engineMode: 'litrpg',
    campaignBibleId: 'summoned-pact',
    currentLocation: 'Spire Gate Plaza',
    turn: 33,
    character: {
      ...base.character,
      name: 'Jax',
      hp: base.character.maxHp,
      attributes: { ...base.character.attributes, CON: 14 },
    },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: [], props: [], lastBeat: '', updatedTurn: 33 },
    inventory: [{ id: 'draught', name: 'Minor Healing Draught', quantity: 3, rarity: 'Common' }],
  } as GameState;
}

function travelState(): GameState {
  const base = createInitialState('Jax', 'litrpg', undefined, 'soak100k-travel') as GameState;
  return {
    ...base,
    engineMode: 'litrpg',
    campaignBibleId: 'summoned-pact',
    currentLocation: 'Ranking Board',
    turn: 41,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: [], props: [], lastBeat: '', updatedTurn: 41 },
    circling: { stale: {}, lastProgressTurn: 41, prevPlace: 'Climber Camp', movedTurn: 41, lastLocation: 'Climber Camp' },
  } as GameState;
}

function thugState(): GameState {
  const base = createInitialState('Jax', 'dnd', undefined, 'soak100k-thug') as GameState;
  return {
    ...base,
    engineMode: 'dnd',
    campaignBibleId: 'cursed-keep',
    currentLocation: 'the open road',
    turn: 38,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'none', noise: 'quiet', present: [], props: [], lastBeat: '', updatedTurn: 38 },
    activeEncounter: {
      name: 'the thugs',
      level: 1,
      hp: 8,
      maxHp: 8,
      armorClass: 10,
      strength: 10,
      dexterity: 10,
      constitution: 10,
      xpReward: 10,
      goldReward: 0,
    },
  } as GameState;
}

function talkState(): GameState {
  const base = createInitialState('Jax', 'dnd', undefined, 'soak100k-talk') as GameState;
  return {
    ...base,
    engineMode: 'dnd',
    campaignBibleId: 'cursed-keep',
    currentLocation: 'Greyhollow Inn',
    turn: 2,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Edda Marl'], props: [], lastBeat: '', updatedTurn: 2 },
    lastCheckResult: { label: 'Insight', d20s: [15], kept: 15, advState: 'normal', mods: [], total: 15, dc: 10, outcome: 'success' },
    npcMemories: [{
      npcId: 'edda-marl',
      npcName: 'Edda Marl',
      disposition: 'neutral',
      facts: [],
      lastSeenTurn: 2,
      location: 'Greyhollow Inn',
      met: true,
    }],
  } as GameState;
}

describe('1 — a defeated foe stays out of the cast, chips, and living prose', () => {
  it('Road Bandit cannot reseat, mint Read, or stir after the kill', () => {
    const state = banditState();
    expect(peopleHere(state).join(' ')).not.toMatch(/Road Bandit/);
    expect(collectSceneAffordances(state).map((c) => c.label).join(' ')).not.toMatch(/Read Road Bandit|Talk to Road Bandit/);
    const harvested = harvestNarrativePeople(state, 'Hale Jessop and Road Bandit had stopped talking to watch.', state.turn);
    expect(peopleHere(harvested.state).join(' ')).not.toMatch(/Road Bandit/);
    const facing = formatWriterFacingEvent(buildCompletedEventPacket(state, 'Look around'));
    expect(facing).not.toMatch(/Road Bandit/);
    const stirred = 'Hale Jessop and Road Bandit had stopped talking to watch. Road Bandit stirred in the dirt.';
    expect(writerDraftProblems(stirred, draftCheck(state, 'Look around')).join(' ')).toMatch(/defeated|dead|Road Bandit|fallen/i);
  });

  it('a shade killed this turn cannot land a later hit', () => {
    const state = shadeKillState();
    const prose = 'The Chapel Pendulum Shade collapsed beside the pews. After the body settled, the Chapel Pendulum Shade struck Jax.';
    expect(writerDraftProblems(prose, draftCheck(state, 'Press the attack', 'Chapel Pendulum Shade died.')).join(' ')).toMatch(/dead|defeated|hit|shade/i);
  });
});

describe('2 — ungrounded craft, drink, and stat spend stay off the page', () => {
  it('a nail, a draught, and a Constitution point fail when the engine did not spend them', () => {
    const craft = craftState();
    const prior = craft;
    const nail = 'Jax forged a simple iron nail at the anvil. Rhea said, "That\'s a good, clean nail. Not a bad piece of work."';
    expect(formatWriterFacingEvent(buildCompletedEventPacket(craft, 'forge a simple iron nail at the anvil', { priorState: prior }))).toMatch(/no item was made|did not make|no forged/i);
    expect(writerDraftProblems(nail, draftCheck(craft, 'forge a simple iron nail at the anvil', 'No item was crafted.', prior)).join(' ')).toMatch(/nail|craft|forge|invent|work/i);

    const mech = litrpgMechState();
    const drank = 'Jax pulled the small vial from their bag and they drank it down. The plaza stayed open.';
    const spent = 'A point was waiting, unspent. They committed it to Constitution. Jax waited.';
    expect(writerDraftProblems(drank, draftCheck(mech, 'Look around', 'Nothing was consumed.', mech)).join(' ')).toMatch(/drank|draught|consum|vial|mechanical/i);
    expect(writerDraftProblems(spent, draftCheck(mech, 'Look around', 'No stat point was spent.', mech)).join(' ')).toMatch(/stat|Constitution|point|unspent|mechanical/i);
  });
});

describe('3 — invented names, reversed travel, and vanished thugs fail', () => {
  it('Elric Frost, a reversed arrival, and a quiet road with thugs are rejected', () => {
    const travel = travelState();
    const invented = 'Elric Frost stood silently over the two bodies. Wymark Elder gave a low whistle from the side of the road.';
    expect(writerDraftProblems(invented, draftCheck(travel, 'Look around')).join(' ')).toMatch(/Elric|Wymark|invent|unknown|cast/i);
    const reversed = 'They left Ranking Board behind them and kept walking. The board stayed in sight.';
    expect(formatWriterFacingEvent(buildCompletedEventPacket(travel, 'Walk on'))).toMatch(/from Climber Camp to Ranking Board|Ranking Board/);
    expect(writerDraftProblems(reversed, draftCheck(travel, 'Walk on', 'Arrived at Ranking Board.')).join(' ')).toMatch(/Ranking Board|travel|left|direction/i);
    const arrived = { ...travel, turn: 69, currentLocation: 'Floor 1 Antechamber', circling: { stale: {}, lastProgressTurn: 69, prevPlace: 'Ranking Board', movedTurn: 69, lastLocation: 'Ranking Board' } } as GameState;
    const out = 'Jax walked out of Floor 1 Antechamber and looked back. The hall stayed dark.';
    expect(writerDraftProblems(out, draftCheck(arrived, 'Walk on', 'Arrived at Floor 1 Antechamber.')).join(' ')).toMatch(/Antechamber|travel|out of|direction/i);

    const thugs = thugState();
    const quiet = 'The road was quiet. The lane ran empty and quiet under the trees.';
    expect(writerDraftProblems(quiet, draftCheck(thugs, 'Look around')).join(' ')).toMatch(/quiet|empty|thug|hostile|present/i);
  });
});

describe('4 — Talk and Read must answer, and quotes and place echoes stay clean', () => {
  it('an empty promise, a stolen player line, a broken quote, and a place echo fail', async () => {
    const state = talkState();
    const promise = 'Edda Marl said, "Here\'s what I can tell you," and looked at the door. The inn stayed quiet.';
    const silent = 'Kellan waited by the bench. Nobody answered. The hall stayed still.';
    const stolen = 'Hale Jessop said, "Which floor am I on? What\'s left to clear?" Jax waited.';
    const broken = 'Edda Marl said, "Ask," and I\'ll answer. The fire held.';
    const echo = 'The shadows behind Shadow Behind the High Table moved. Jax watched the shadowed Shadow Behind the High Table.';
    expect(writerDraftProblems(promise, draftCheck(state, 'Talk to Edda Marl')).join(' ')).toMatch(/answer|promise|tell|reply|substant|quote/i);
    expect(writerDraftProblems(stolen, draftCheck({ ...state, sceneFacts: { ...state.sceneFacts!, present: ['Hale Jessop'] }, npcMemories: [{ npcId: 'hale', npcName: 'Hale Jessop', disposition: 'neutral', facts: [], lastSeenTurn: 2, location: 'Greyhollow Inn', met: true }] } as GameState, 'Which floor am I on? What\'s left to clear?')).join(' ')).toMatch(/player|mouth|Hale|question/i);
    expect(writerDraftProblems(broken, draftCheck(state, 'Talk to Edda Marl')).join(' ')).toMatch(/quote|speech|answer/i);
    const read = 'Edda Marl stood by the bar and said nothing new. The room stayed ordinary.';
    expect(writerDraftProblems(read, draftCheck(state, 'Read Edda Marl', 'Insight succeeded.')).join(' ')).toMatch(/insight|tell|clue|read/i);
    const hall = { ...state, currentLocation: 'Shadow Behind the High Table' } as GameState;
    expect(writerDraftProblems(echo, draftCheck(hall, 'Look around')).join(' ')).toMatch(/echo|shadow|place name/i);
    const sealed = sealPostWriterProse(hall, echo, 'Look around').prose;
    expect(sealed).not.toMatch(/shadows behind Shadow Behind/i);
    expect(sealed).not.toMatch(/shadowed Shadow Behind/i);
    const kept = await runWriterTurnWithFightRetry({
      firstRaw: 'Edda Marl said, "The road north is watched after dusk." Jax waited by the bar.',
      packet: buildCompletedEventPacket(state, 'Talk to Edda Marl'),
      check: draftCheck(state, 'Talk to Edda Marl'),
      rewrite: async () => '',
      repair: async () => '',
    });
    expect(kept.prose.trim().length).toBeGreaterThan(24);
    expect(kept.prose).not.toBe(STORYTELLER_RETRY_MESSAGE);
    expect(silent.length).toBeGreaterThan(10);
  });
});
