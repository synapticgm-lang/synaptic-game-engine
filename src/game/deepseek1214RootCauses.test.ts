/**
 * DeepSeek 1214 live-play root causes: packet + travel + search + talk + tense.
 * Offline only — no OpenRouter calls.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { commitTravel, journeyPads } from './travelJourney';
import {
  buildCompletedEventPacket,
  formatWriterFacingEvent,
  movementFact,
  resolveOutcome,
} from './completedEventPacket';
import { prepareWriterInputWithTownsfolk } from './townsfolk';
import { seedOpeningSceneFacts, applyCommittedNarrative } from './sceneFacts';
import { lockOpeningPhysicalFacts } from './scenePhysical';
import { openSeededLootable } from './looseItems';
import { assembleWriterSystemPrompt } from './masterPrompt';
import { writerPlainInstructions } from './writerContract';
import { applyTabletopSheet, resolveSheet } from './tabletop/characterBuild';
import { DEFAULT_HOUSE_RULES } from './rules/houseRules';
import { pinDice } from './seededRng';
import { mulberry32 } from './fatePick';
import type { GameState, Settings } from './types';

const RUIN = 'alone on the stone outline of a building that is gone';
const settings = { contentMode: 'adult', perspective: 'third-person' } as Settings;

function ruinState(): GameState {
  const s = createInitialState(undefined, 'litrpg', undefined, 'root-ruin') as GameState;
  return {
    ...s,
    campaignBibleId: 'summoned-pact',
    currentLocation: RUIN,
    worldAtlas: null,
    activeEncounter: null,
    journey: null,
    turn: 3,
    character: { ...s.character, name: 'Jax' },
    openingEstablishment: {
      pending: [],
      answers: {},
      complete: true,
      sceneWritten: true,
      aloneArrival: true,
      page1: 'Heavy rain. You are alone on cold foundation stones. No walls, no roof, no door.',
      pickedHookFallback: 'Heavy rain. No walls.',
    },
    places: [{
      id: 'ruin',
      name: RUIN,
      mapScale: 'street',
      arcStatus: 'open',
      lastVisitedTurn: 3,
      description: 'Heavy rain. Foundation stones and a rectangle in the turf. No walls.',
    }],
    sceneFacts: seedOpeningSceneFacts({
      ...s,
      currentLocation: RUIN,
      openingEstablishment: {
        pending: [],
        answers: {},
        complete: true,
        aloneArrival: true,
        page1: 'Heavy rain. You are alone on cold foundation stones. No walls, no roof, no door.',
      },
      places: [{
        id: 'ruin',
        name: RUIN,
        description: 'Heavy rain. Foundation stones. No walls.',
      }],
    }),
  };
}

function dnd(patch: Partial<GameState> = {}): GameState {
  const s0 = createInitialState('Jax', 'dnd');
  const sheet = resolveSheet({
    classId: 'rogue',
    speciesId: 'halfling',
    backgroundId: 'criminal',
    method: 'point-buy',
    baseScores: { STR: 8, DEX: 15, CON: 14, INT: 10, WIS: 12, CHA: 10 },
    kitId: 'A',
    source: 'build',
  });
  return applyTabletopSheet(
    {
      ...s0,
      engineMode: 'dnd',
      houseRules: { ...DEFAULT_HOUSE_RULES, choiceCountLimit: 3 },
      character: { ...s0.character, name: 'Jax' },
      ...patch,
    },
    sheet,
  );
}

describe('1 — travel direction and unreached-destination provenance', () => {
  it('turning back mid-road never treats Cathedral Close as reached or departed', () => {
    const first = commitTravel(ruinState(), 'Travel toward Cathedral Close');
    expect(first.arrived).toBe(false);
    expect(first.state.journey?.origin).toBe(RUIN);
    expect(first.state.journey?.aimedToward).toBe('Cathedral Close');
    expect(first.state.journey?.reachedDestination).toBe(false);

    const back = commitTravel(first.state, `Turn back toward ${RUIN}`);
    expect(back.state.sceneFacts?.roadProvenance?.aimedToward).toBe('Cathedral Close');
    expect(back.state.sceneFacts?.roadProvenance?.reachedDestination).toBe(false);
    expect(back.receipt ?? '').toMatch(/never reached/i);
    expect(back.receipt ?? '').not.toMatch(/Cathedral Close to /);

    const packet = buildCompletedEventPacket(
      { ...back.state, turn: (back.state.turn ?? 0) + 1 },
      `Turn back toward ${RUIN}`,
    );
    const facing = formatWriterFacingEvent(packet);
    const move = movementFact(back.state, `Turn back toward ${RUIN}`);
    expect(`${facing}\n${move}\n${back.receipt}`).toMatch(/never reached/i);
    expect(`${move}\n${back.receipt}\n${(back.facts ?? []).join('\n')}`).toMatch(/never reached Cathedral Close|Cathedral Close was never reached/);
    expect(back.receipt ?? '').not.toMatch(/left Cathedral Close/i);
    expect(journeyPads(first.state).some((p) => /Turn back toward/.test(p))).toBe(true);
  });
});

describe('2 — persistent scene physics and barred exits', () => {
  it('locks rain, mud, and no-walls from the opening and keeps them after later prose', () => {
    const seeded = ruinState();
    expect(seeded.sceneFacts?.weather).toBe('rain');
    expect(seeded.sceneFacts?.ground).toBe('mud');
    expect(seeded.sceneFacts?.terrainConstraints).toEqual(['no walls']);
    const harvested = applyCommittedNarrative(seeded, 'Footprints were still pressed in the dust by the dry wall.', seeded.turn ?? 3, 'Look around');
    const after = { ...seeded, sceneFacts: harvested };
    expect(after.sceneFacts?.weather).toBe('rain');
    expect(after.sceneFacts?.ground).toBe('mud');
    expect(after.sceneFacts?.terrainConstraints).toEqual(['no walls']);
    const facing = formatWriterFacingEvent(buildCompletedEventPacket(after, 'Look around'));
    expect(facing).toMatch(/Weather: rain/);
    expect(facing).toMatch(/Ground: mud/);
    expect(facing).toMatch(/no walls/);
  });

  it('blocks travel through a barred gate from inside, and packets an outside turn-away', () => {
    const inside = dnd({
      campaignBibleId: 'cursed-keep',
      currentLocation: 'Keep Gate',
      sceneFacts: {
        crowd: 'none',
        noise: 'quiet',
        present: [],
        props: [],
        lastBeat: '',
        updatedTurn: 1,
        exitAccess: { name: 'Keep Gate', state: 'barred', playerSide: 'inside' },
        physicalLocked: true,
      },
    });
    const blocked = commitTravel(inside, 'Travel toward Greyhollow Inn');
    expect(blocked.outcome).toBe('blocked');
    expect(blocked.arrived).toBe(false);
    expect(blocked.receipt ?? '').toMatch(/barred/i);
    expect(resolveOutcome(blocked.state, 'traveled', 'Travel toward Greyhollow Inn', { arrived: false, underway: false, outcome: 'blocked' })).toBe('blocked');

    const outside = dnd({
      campaignBibleId: 'cursed-keep',
      currentLocation: 'Keep Gate',
      sceneFacts: {
        crowd: 'none',
        noise: 'quiet',
        present: [],
        props: [],
        lastBeat: '',
        updatedTurn: 2,
        exitAccess: { name: 'Keep Gate', state: 'barred', playerSide: 'outside' },
        physicalLocked: true,
      },
      circling: { movedTurn: 2, lastLocation: 'Keep Gate' } as GameState['circling'],
      turn: 2,
    });
    const facing = formatWriterFacingEvent(buildCompletedEventPacket(outside, 'Travel toward Greyhollow Inn'));
    expect(facing).toMatch(/outside Keep Gate/);
    expect(facing).toMatch(/do not step through Keep Gate/);
  });
});

describe('3 — addressed NPC response binding', () => {
  it('binds the addressed NPC, the player utterance, and bystanders who cannot replace the reply', () => {
    const state: GameState = {
      ...createInitialState('Jax', 'rpg'),
      character: { ...createInitialState('Jax', 'rpg').character, name: 'Jax' },
      currentLocation: 'Consul Caravan Camp',
      turn: 2,
      openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
      sceneFacts: {
        crowd: 'sparse',
        noise: 'voices',
        present: ['Sefa Elder', 'Vessa'],
        props: [],
        lastBeat: '',
        updatedTurn: 2,
        lastAddressee: 'Sefa Elder',
      },
      npcMemories: [
        { npcId: 'sefa', npcName: 'Sefa Elder', location: 'Consul Caravan Camp', disposition: 'hostile', facts: [], lastSeenTurn: 1, aliases: [], met: true, present: true },
        { npcId: 'vessa', npcName: 'Vessa', location: 'Consul Caravan Camp', disposition: 'friendly', facts: [], lastSeenTurn: 1, aliases: [], met: true, present: true },
      ],
    };
    const threat = 'If they are lying to me, I will make sure the watch hears every word of this deal. What are they hiding?';
    const prepared = prepareWriterInputWithTownsfolk(state, threat, { typed: true });
    expect(prepared.packet.verb).toBe('spoke');
    expect(prepared.writerFacing).toMatch(/ADDRESSEE: Sefa Elder/);
    expect(prepared.writerFacing).toMatch(/addressedNpcMustRespond: true/);
    expect(prepared.writerFacing).toMatch(/playerActionOrUtterance: .*What are they hiding/);
    expect(prepared.writerFacing).toMatch(/BYSTANDERS: .*Vessa/);
    expect(prepared.writerFacing).toMatch(/looks at Jax/);
    expect(prepared.state.sceneFacts?.lastAddressee).toBe('Sefa Elder');
  });
});

describe('4 — entity labels and speech schema', () => {
  it('writer contract keeps place and person names separate and speech tags out of quotes', () => {
    const prompt = assembleWriterSystemPrompt(ruinState(), settings);
    const contract = writerPlainInstructions('token_prose');
    expect(prompt).toMatch(/past tense/i);
    expect(contract).toMatch(/speaker_tok owns attribution/);
    expect(contract).toMatch(/Never glue a place name onto a person name/);
    const packet = formatWriterFacingEvent(buildCompletedEventPacket(ruinState(), 'Look around'));
    expect(packet).toMatch(/place names and person names as separate nouns/);
    expect(packet).toMatch(/speech lines holding only the spoken words/);
    expect(packet).not.toMatch(/include attribution yourself/);
  });
});

describe('5 — one Investigation per tabletop search', () => {
  it('reuses the turn check instead of rolling a second Investigation', () => {
    pinDice(mulberry32(1214));
    const before = dnd({
      currentLocation: 'Gatehouse',
      turn: 5,
      lastCheckResult: {
        label: 'Investigation',
        d20s: [6],
        kept: 6,
        advState: 'normal',
        mods: [],
        total: 6,
        dc: 15,
        outcome: 'failure',
        spec: { kind: 'skill', ability: 'INT', skill: 'investigation', dc: 15, dcShown: false, adv: 'normal' },
      },
      sceneFacts: {
        crowd: 'none',
        noise: 'quiet',
        present: [],
        props: ['a chalk mark on the lintel'],
        lastBeat: '',
        updatedTurn: 5,
      },
    });
    const out = openSeededLootable(before, 'Search the area');
    const rolls = out.receipts.filter((r) => /Investigation|d20/i.test(r));
    expect(rolls).toEqual([]);
    expect(out.receipts.join('\n')).toMatch(/find no useful sign/);
    expect(out.receipts.join('\n')).not.toMatch(/notice /);
  });
});

describe('6 — past-tense lock on the live writer packet', () => {
  it('locks past tense on the sealed packet and the assembled writer prompt', () => {
    const facing = formatWriterFacingEvent(buildCompletedEventPacket(ruinState(), 'Look around'));
    expect(facing).toMatch(/past tense/i);
    expect(facing).toMatch(/whole beat stays in past tense/);
    expect(assembleWriterSystemPrompt(ruinState(), settings)).toMatch(/past tense/i);
  });
});

describe('opening physical lock helper', () => {
  it('reads rain and no-walls from opening text without rewriting the card', () => {
    const locked = lockOpeningPhysicalFacts(ruinState(), {
      crowd: 'none',
      noise: 'quiet',
      present: [],
      props: [],
      lastBeat: '',
      updatedTurn: 1,
      weather: 'unknown',
    });
    expect(locked.physicalLocked).toBe(true);
    expect(locked.weather).toBe('rain');
  });
});
