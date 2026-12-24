/**
 * DeepSeek 1214 live-play root causes: packet + travel + search + talk + tense.
 * Offline only — no OpenRouter calls.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { commitTravel, journeyPads } from './travelJourney';
import {
  buildCompletedEventPacket,
  compileRefEnum,
  formatWriterFacingEvent,
  movementFact,
  resolveOutcome,
} from './completedEventPacket';
import { prepareWriterInputWithTownsfolk } from './townsfolk';
import { seedOpeningSceneFacts, applyCommittedNarrative } from './sceneFacts';
import { lockOpeningPhysicalFacts } from './scenePhysical';
import { openSeededLootable } from './looseItems';
import { assembleWriterSystemPrompt } from './masterPrompt';
import { validateWriterOutput, writerPlainInstructions } from './writerContract';
import { acceptTokenOrLedgerStory, classifyTokenLine } from './tokenProse';
import { repairMissingAnswer, type WriterTurnResult } from './writerTurn';
import { parsePlayerIntent } from './intentParser';
import { renderRepairRequest } from './gmSideRequests';
import { collectSceneAffordances } from './sceneAffordances';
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

describe('7 — speaker and entity token roles', () => {
  function camp(): GameState {
    return {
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
  }

  it('binds the addressed NPC token as the speech speaker, not the first bystander', () => {
    const threat = 'If they are lying to me, I will make sure the watch hears every word of this deal. What are they hiding?';
    const prepared = prepareWriterInputWithTownsfolk(camp(), threat, { typed: true });
    const sefaTok = prepared.writerFacing.match(/SPEAKER TOKEN: @(t\d+) is Sefa Elder/)?.[1];
    const vessaTok = prepared.writerFacing.match(/(t\d+)\s+\S+\s+person\s+"Vessa"/)?.[1];
    expect(sefaTok).toBeTruthy();
    expect(prepared.writerFacing).toMatch(/ROLE: PERSON tokens may speak/);
    if (vessaTok) expect(prepared.writerFacing).not.toMatch(new RegExp(`"speaker_tok":"${vessaTok}"`));
    expect(prepared.writerFacing).toMatch(new RegExp(`"speaker_tok":"${sefaTok}"`));
  });

  it('rejects a place or item speaker_tok and a bystander primary speech line', () => {
    const placeSpeaker = validateWriterOutput(
      JSON.stringify({
        refs: [{ tok: 't1', id: 'here', use: 'place' }],
        lines: [{ fn: 'speech', text: 'Stay.', speaker_tok: 't1' }],
      }),
      'token_prose',
    );
    expect(placeSpeaker.ok).toBe(false);
    expect(placeSpeaker.issues).toContain('speaker-role');

    const itemSpeaker = validateWriterOutput(
      JSON.stringify({
        refs: [{ tok: 't2', id: 'kit:worn-iron-shortsword', use: 'worn' }],
        lines: [{ fn: 'speech', text: 'Stay.', speaker_tok: 't2' }],
      }),
      'token_prose',
    );
    expect(itemSpeaker.ok).toBe(false);

    const state = camp();
    const threat = 'What are they hiding?';
    const prepared = prepareWriterInputWithTownsfolk(state, threat, { typed: true });
    const packet = prepared.packet;
    const refs = packet.refEnum ?? compileRefEnum(prepared.state, [], { action: threat });
    const vessa = refs.find((r) => r.display === 'Vessa')!;
    const here = refs.find((r) => r.id === 'here')!;
    const wrong = acceptTokenOrLedgerStory(
      JSON.stringify({
        refs: [
          { tok: here.tok, id: here.id, use: 'place' },
          { tok: vessa.tok, id: vessa.id, use: 'speaker' },
        ],
        lines: [
          { fn: 'place', text: `@${here.tok} held the low talk of the camp.`, speaker_tok: null },
          { fn: 'action', text: 'Jax waited for an answer.', speaker_tok: null },
          { fn: 'speech', text: 'You want to hear what I am hiding.', speaker_tok: vessa.tok },
          { fn: 'hook', text: 'The cup stayed on the wood.', speaker_tok: null },
        ],
      }),
      state,
      packet,
      { lenient: true, noLedgerFallback: true },
    );
    expect(wrong.prose).not.toMatch(/Vessa said/);

    const sefa = refs.find((r) => r.display === 'Sefa Elder')!;
    const genuine = acceptTokenOrLedgerStory(
      JSON.stringify({
        refs: [
          { tok: here.tok, id: here.id, use: 'place' },
          { tok: sefa.tok, id: sefa.id, use: 'speaker' },
        ],
        lines: [
          { fn: 'place', text: `@${here.tok} held the low talk of the camp.`, speaker_tok: null },
          { fn: 'action', text: 'Jax waited for an answer.', speaker_tok: null },
          { fn: 'speech', text: 'The caravan is late, and nobody here trusts the road.', speaker_tok: sefa.tok },
          { fn: 'hook', text: 'The cup stayed on the wood.', speaker_tok: null },
        ],
      }),
      prepared.state,
      packet,
      { lenient: true, noLedgerFallback: true },
    );
    expect(genuine.prose).toMatch(/Sefa Elder said/);
    expect(genuine.prose).toMatch(/caravan is late/);
    expect(genuine.prose).not.toMatch(/I heard what you asked/);

    const searchRefs = compileRefEnum(state, [], { action: 'Search the cobbles' });
    const place = searchRefs.find((r) => r.klass === 'place')!;
    const beat = { refs: [{ tok: place.tok, id: place.id, use: 'place' as const }], lines: [] };
    expect(classifyTokenLine({ fn: 'action', text: `@${place.tok} crouched low and ran their hands over the cobbles.` }, beat, searchRefs).reason).toBe('token-role');
  });
});

describe('8 — generic Talk grounding', () => {
  it('grounds a missing Talk reply in the place and the player words, not a motive catchphrase', () => {
    const state = {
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
    } as GameState;
    const prepared = prepareWriterInputWithTownsfolk(state, 'Talk to Sefa Elder', { typed: true });
    expect(prepared.writerFacing).toMatch(/Do not quote a stock motive or biography line/);
    expect(prepared.writerFacing).not.toMatch(/I heard what you asked/);
  });

  it('retries a mute addressed Talk and lands the repaired reply, never the canned stub', async () => {
    const state = {
      ...createInitialState('Jax', 'rpg'),
      character: { ...createInitialState('Jax', 'rpg').character, name: 'Jax' },
      currentLocation: 'Salt Road Waystation',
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
        { npcId: 'sefa', npcName: 'Sefa Elder', location: 'Salt Road Waystation', disposition: 'hostile', facts: [], lastSeenTurn: 1, aliases: [], met: true, present: true },
        { npcId: 'vessa', npcName: 'Vessa', location: 'Salt Road Waystation', disposition: 'friendly', facts: [], lastSeenTurn: 1, aliases: [], met: true, present: true },
      ],
    } as GameState;
    const playerInput = 'If they are lying to me, I will make sure the watch hears every word of this deal. What are they hiding?';
    const packet = prepareWriterInputWithTownsfolk(state, playerInput, { typed: true }).packet;
    const prose = 'Jax leaned in across the bar and said it flat. Vessa watched from the end of the bar.';
    const turn = { prose, path: 'json', outcome: 'accepted', problems: [], remaining: [], firstDraft: prose } as unknown as WriterTurnResult;
    const asked: string[] = [];
    const out = await repairMissingAnswer(turn, {
      packet,
      check: { state, playerInput, intent: parsePlayerIntent(playerInput, state), engineFact: '', previousGm: '' },
      repair: async (req) => {
        asked.push(renderRepairRequest(req));
        return '"The watch can hear whatever it likes. The caravan is not your business," Sefa Elder said.';
      },
    });
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatch(/Player said:/);
    expect(asked[0]).toMatch(/Sefa Elder/);
    expect(asked[0]).not.toMatch(/I heard what you asked/);
    expect(out.prose).toMatch(/Sefa Elder said/);
    expect(out.prose).toMatch(/caravan is not your business/);
    expect(out.prose).not.toMatch(/I heard what you asked/);
    expect(out.prose).not.toMatch(/Vessa said/);
  });
});


describe('10 — opening talk pad keeps the opening speaker first', () => {
  it('offers Talk to the opening cast speaker before a later harvested bystander', () => {
    const state = {
      ...createInitialState('Jax', 'rpg', undefined, 'opening-pad'),
      character: { ...createInitialState('Jax', 'rpg').character, name: 'Jax' },
      currentLocation: 'Salt Road Waystation',
      turn: 0,
      openingEstablishment: {
        pending: [],
        answers: { where: 'Salt Road Waystation' },
        complete: false,
        sceneWritten: true,
        card: { castNames: ['Sefa Elder'], cast: 'Sefa Elder', place: 'Salt Road Waystation' },
      },
      sceneFacts: {
        crowd: 'sparse',
        noise: 'voices',
        present: ['Vessa', 'Sefa Elder'],
        props: [],
        lastBeat: '',
        updatedTurn: 0,
      },
      npcMemories: [
        { npcId: 'vessa', npcName: 'Vessa', location: 'Salt Road Waystation', disposition: 'friendly', facts: [], lastSeenTurn: 0, aliases: [], met: true, present: true },
        { npcId: 'sefa', npcName: 'Sefa Elder', location: 'Salt Road Waystation', disposition: 'hostile', facts: [], lastSeenTurn: 0, aliases: [], met: true, present: true },
      ],
    } as unknown as GameState;
    const labels = collectSceneAffordances(state).map((c) => c.label);
    const sefa = labels.findIndex((l) => /Sefa Elder/.test(l));
    const vessa = labels.findIndex((l) => /Vessa/.test(l));
    expect(sefa, labels.join(' | ')).toBeGreaterThanOrEqual(0);
    if (vessa >= 0) expect(sefa, labels.join(' | ')).toBeLessThan(vessa);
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
