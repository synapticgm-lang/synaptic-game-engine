/**
 * 100-turn soak pass 15. Seal keeps the model's page, Constitution spend lands, and leftover leaks stay off.
 * Offline only — no OpenRouter calls.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from '../game/defaults';
import { isTalkTurn } from '../game/actionResolution';
import { parsePlayerIntent } from '../game/intentParser';
import {
  groundedRoleForName,
  inventedPersonName,
  proseBreaksMechanicalTruth,
  scrubInventedPersonNames,
} from '../game/completedEventPacket';
import { runArcDirectorBeforeGm } from '../game/arcDirector';
import { settleStatPoints, statSpendFromInput, unspentStatPoints } from '../game/rules/abilityPoints';
import { stripStrayAtWords } from '../game/tokenProse';
import { runTurnSpine } from '../game/turnSpine';
import {
  sealPostWriterProse,
  writerDraftProblems,
} from '../game/writerTurn';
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
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Hale', 'Kellan Hart', 'Bertil'], props: [], lastBeat: '', updatedTurn: 64 },
    npcMemories: [
      { npcId: 'hale', npcName: 'Hale', disposition: 'neutral', facts: ['The stair stays open after dusk.'], lastSeenTurn: 64, location: 'Floor 2 Stair', met: true },
      { npcId: 'kellan', npcName: 'Kellan Hart', disposition: 'neutral', facts: ['The ash door stays barred after dusk.'], lastSeenTurn: 64, location: 'Ash Hall', met: true },
      { npcId: 'bertil', npcName: 'Bertil', disposition: 'neutral', facts: ['The moot stays closed until dusk.'], lastSeenTurn: 64, location: 'Greyhollow Inn', met: true },
    ],
  } as GameState;
}

const CANNED = /stayed at .+\. The moment held without a new claim|The question landed, and the answer stayed with what this room already showed/i;
const BARTER = 'I haggle with the merchant over the price.';
const SPEND = 'spend stat points on Constitution';

describe('1 — canned fallback sentences never replace a real page', () => {
  it('barter and Talk keep the model prose instead of a stay-page or a question-landed line', () => {
    const road = {
      ...baseState('rpg', 'soak100o-barter'),
      currentLocation: 'Ash Hall',
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Kellan Hart'], props: [], lastBeat: '', updatedTurn: 19 },
    } as GameState;
    const barter = 'Jax haggled the merchant down and paid the lower price. The stall stayed open.';
    expect(parsePlayerIntent(BARTER, road).kind).not.toBe('talk');
    expect(isTalkTurn(BARTER, parsePlayerIntent(BARTER, road))).toBe(false);
    expect(isTalkTurn(BARTER, { kind: 'talk', label: 'Talk / protest', targets: [] })).toBe(false);
    const sealedBarter = sealPostWriterProse(road, barter, BARTER).prose;
    expect(sealedBarter).toMatch(/haggled the merchant down/i);
    expect(sealedBarter).not.toMatch(CANNED);

    const talk = baseState('rpg', 'soak100o-talk');
    const asked = 'Ask Kellan Hart where the ash door leads.';
    const answer = 'Kellan Hart said, "The ash door leads down to the chapel stair." The hall stayed quiet.';
    expect(isTalkTurn(asked, parsePlayerIntent(asked, talk))).toBe(true);
    const sealedTalk = sealPostWriterProse(talk, answer, asked).prose;
    expect(sealedTalk).toMatch(/ash door stays barred after dusk/i);
    expect(sealedTalk).not.toMatch(/chapel stair/i);
    expect(sealedTalk).not.toMatch(CANNED);

    const hollow = sealPostWriterProse(talk, 'The hall stayed quiet.', asked).prose;
    expect(hollow).not.toMatch(CANNED);
    expect(sealPostWriterProse(talk, '', 'Look around').prose).not.toMatch(CANNED);
  });
});

describe('2 — Constitution spend lands and @? leaves the page', () => {
  it('plural points, CON, and the live panel line all spend the waiting point', () => {
    const state = baseState('litrpg', 'soak100o-con');
    expect(unspentStatPoints(state)).toBe(1);
    expect(state.character.attributes.CON).toBe(14);
    for (const line of [SPEND, 'spend stat point on Constitution', 'spend stat point(s) on Constitution', '+1 CON', 'stat:CON', 'label:+1 con']) {
      expect(statSpendFromInput(state, line), line).toEqual({ CON: 1 });
      const settled = settleStatPoints(state, line);
      expect(settled.settled, line).toBe(true);
      expect(settled.state.character.attributes.CON, line).toBe(15);
      expect(unspentStatPoints(settled.state), line).toBe(0);
    }
    const arc = runArcDirectorBeforeGm(state, SPEND);
    const spine = runTurnSpine(arc.state, SPEND);
    const spineSpend = settleStatPoints(spine.state, SPEND);
    expect(spineSpend.state.character.attributes.CON).toBe(15);
    expect(unspentStatPoints(spineSpend.state)).toBe(0);

    const lie = 'The panel showed no unspent stat points to assign. @? The stair stayed narrow.';
    expect(proseBreaksMechanicalTruth(state, state, lie)).toBe(true);
    expect(stripStrayAtWords(lie)).toMatch(/@\?/);
    const sealed = sealPostWriterProse(state, lie, SPEND).prose;
    expect(sealed).not.toMatch(/no unspent stat points/i);
    expect(sealed).not.toMatch(/@\?/);
    expect(writerDraftProblems(lie, draftCheck(state, SPEND)).join(' ')).toMatch(/mechanical|token|unspent/i);
  });
});

describe('3 — names, failed persuasion, and Hale echoes stay off the sealed page', () => {
  it('unknown names become a grounded role, failed persuasion cannot agree, and Hale cannot repeat Jax', () => {
    const lit = baseState('litrpg', 'soak100o-names');
    const frost = 'Elric Frost blocked the landing. The stair stayed narrow.';
    const elder = 'Wymark Elder waited by the rail. The hall stayed quiet.';
    expect(inventedPersonName(lit, frost)).toBe('Elric Frost');
    expect(inventedPersonName(lit, elder)).toBe('Wymark Elder');
    expect(groundedRoleForName('Elric Frost')).toBe('the bandit');
    expect(groundedRoleForName('Wymark Elder')).toBe('the elder');
    expect(groundedRoleForName('Mira Vale')).toBe('the stranger');
    expect(scrubInventedPersonNames(lit, frost)).not.toMatch(/Elric Frost|The bandit blocked/);
    expect(sealPostWriterProse(lit, frost, 'Look around').prose).not.toMatch(/Elric Frost|the other figure|The stranger/);
    expect(sealPostWriterProse(lit, elder, 'Look around').prose).not.toMatch(/Wymark Elder|the other figure|The stranger/);
    expect(sealPostWriterProse(lit, elder, 'Look around').prose.trim().length).toBeGreaterThan(8);

    const road = baseState('rpg', 'soak100o-figure');
    const figure = 'Mira Vale watched the door. The hall stayed quiet.';
    expect(sealPostWriterProse(road, figure, 'Look around').prose).not.toMatch(/Mira Vale|the other figure|The stranger|Hired said|Someone in need/i);
    expect(sealPostWriterProse(road, figure, 'Look around').prose.trim().length).toBeGreaterThan(8);

    const social = {
      ...baseState('dnd', 'soak100o-social'),
      lastCheckResult: { label: 'Persuasion', d20s: [3], kept: 3, advState: 'normal', mods: [], total: 3, dc: 12, outcome: 'failure' as const },
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Bertil'], props: [], lastBeat: '', updatedTurn: 29 },
    } as GameState;
    for (const line of [
      'Bertil said, "Very well, I will help you." The inn stayed quiet.',
      'Bertil said, "You have my support." The inn stayed quiet.',
      'Bertil said, "I will stand with you." The inn stayed quiet.',
    ]) {
      expect(writerDraftProblems(line, draftCheck(social, 'Persuade Bertil to help', 'Persuasion check failed.')).join(' ')).toMatch(/social|persuasion|agree/i);
      expect(sealPostWriterProse(social, line, 'Persuade Bertil to help').prose).not.toMatch(/I will help you|my support|stand with you/i);
    }

    const hale = baseState('litrpg', 'soak100o-hale');
    const asked = 'Ask Hale What floor am I on? What\'s left to clear?';
    for (const line of [
      'Hale said, "What floor am I on? What\'s left to clear?" The stair stayed narrow.',
      'Hale said, "What\'s left to clear?" The stair stayed narrow.',
      'Hale said, "What is left to beat?" The stair stayed narrow.',
      'Hale repeated What floor am I on? The stair stayed narrow.',
    ]) {
      expect(writerDraftProblems(line, draftCheck(hale, asked)).join(' ')).toMatch(/voice|question|player|quote/i);
      const sealed = sealPostWriterProse(hale, `${line} Hale said, "The stair stays open after dusk."`, asked).prose;
      expect(sealed).not.toMatch(/What floor am I on|What's left to clear|What is left to beat/i);
      expect(sealed).toMatch(/do not know|stair stays open after dusk/i);
    }
  });
});
