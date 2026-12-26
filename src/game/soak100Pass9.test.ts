/**
 * 100-turn soak pass 9. Three remaining leaks from the straight-through 300-turn read of 81f9f586.
 * Offline only — no OpenRouter calls.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { buildCompletedEventPacket, formatWriterFacingEvent } from './completedEventPacket';
import { peopleHere } from './scenePresence';
import { STORYTELLER_RETRY_MESSAGE } from './openingWriterNotes';
import {
  runWriterTurnWithFightRetry,
  sealPostWriterProse,
  writerDraftProblems,
} from './writerTurn';
import { parsePlayerIntent } from './intentParser';
import type { GameState } from './types';

function draftCheck(state: GameState, playerInput: string) {
  return {
    state,
    playerInput,
    intent: parsePlayerIntent(playerInput, state),
    engineFact: `${playerInput}.`,
    previousGm: '',
  };
}

function lookState(): GameState {
  const base = createInitialState('Jax', 'litrpg', undefined, 'soak100i-look') as GameState;
  return {
    ...base,
    engineMode: 'litrpg',
    campaignBibleId: 'summoned-pact',
    currentLocation: 'Spire Gate Plaza',
    turn: 52,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: [], props: [], lastBeat: '', updatedTurn: 52 },
    inventory: [],
  } as GameState;
}

function forgeState(): GameState {
  const base = createInitialState('Jax', 'rpg', undefined, 'soak100i-forge') as GameState;
  return {
    ...base,
    engineMode: 'rpg',
    campaignBibleId: 'cursed-keep',
    currentLocation: 'Ash Hall',
    turn: 64,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'none', noise: 'quiet', present: ['Kellan Hart'], props: [], lastBeat: '', updatedTurn: 64 },
    inventory: [],
    npcMemories: [{
      npcId: 'kellan-hart',
      npcName: 'Kellan Hart',
      disposition: 'neutral',
      facts: [],
      lastSeenTurn: 64,
      location: 'Ash Hall',
      met: true,
    }],
  } as GameState;
}

function emptyStation(): GameState {
  const base = createInitialState('Jax', 'dnd', undefined, 'soak100i-station') as GameState;
  return {
    ...base,
    engineMode: 'dnd',
    campaignBibleId: 'cursed-keep',
    currentLocation: 'Overgrown Station',
    turn: 34,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'none', noise: 'quiet', present: [], props: [], lastBeat: '', updatedTurn: 34 },
    npcMemories: [],
  } as GameState;
}

function walkerState(): GameState {
  const base = createInitialState('Jax', 'dnd', undefined, 'soak100i-walker') as GameState;
  return {
    ...base,
    engineMode: 'dnd',
    campaignBibleId: 'cursed-keep',
    currentLocation: 'Graveyard path',
    turn: 87,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: {
      crowd: 'sparse',
      noise: 'quiet',
      present: ['Opened-Grave Walker', 'Bertil Quill'],
      props: [],
      lastBeat: '',
      updatedTurn: 87,
    },
    activeEncounter: {
      name: 'Opened-Grave Walker',
      hp: 8,
      maxHp: 8,
    },
    npcMemories: [
      {
        npcId: 'opened-grave-walker',
        npcName: 'Opened-Grave Walker',
        disposition: 'hostile',
        facts: [],
        lastSeenTurn: 87,
        location: 'Graveyard path',
        met: true,
      },
      {
        npcId: 'bertil-quill',
        npcName: 'Bertil Quill',
        disposition: 'neutral',
        facts: [],
        lastSeenTurn: 87,
        location: 'Graveyard path',
        met: true,
      },
    ],
  } as GameState;
}

describe('1 — exact bracket echoes and doubled place articles are cleaned', () => {
  it('Spire Gate Plaza [Spire Gate Plaza] and the wet the back streets fail, then the sealed page is plain', () => {
    const state = lookState();
    const bracket = 'Jax crossed Spire Gate Plaza [Spire Gate Plaza] and stopped. The Floor 1 Antechamber [Floor 1 Antechamber] stayed shut.';
    const doubled = 'Rain shone on the wet the back streets. Voices were loud in the empty the back streets.';
    const ofEcho = 'Jax walked the back streets of the back streets and kept going.';
    const hyphen = 'A Patched Leather Tunic -shaped shadow crossed the wall. Jax waited.';
    const foggy = 'The cart stood on the foggy at Blighted Farm. The lane stayed quiet.';
    expect(writerDraftProblems(bracket, draftCheck(state, 'Look around')).join(' ')).toMatch(/bracket|alias|echo/i);
    expect(writerDraftProblems(doubled, draftCheck(state, 'Look around')).join(' ')).toMatch(/doubled|article|echo|place/i);
    expect(writerDraftProblems(ofEcho, draftCheck(state, 'Look around')).join(' ')).toMatch(/echo|place|back streets/i);
    expect(writerDraftProblems(hyphen, draftCheck(state, 'Look around')).join(' ')).toMatch(/hyphen|shaped|fragment|place echo/i);
    expect(writerDraftProblems(foggy, draftCheck(state, 'Look around')).join(' ')).toMatch(/foggy|article|echo|place/i);
    const sealedBracket = sealPostWriterProse(state, bracket, 'Look around').prose;
    const sealedDoubled = sealPostWriterProse(state, doubled, 'Look around').prose;
    const sealedOf = sealPostWriterProse(state, ofEcho, 'Look around').prose;
    const sealedHyphen = sealPostWriterProse(state, hyphen, 'Look around').prose;
    const sealedFoggy = sealPostWriterProse(state, foggy, 'Look around').prose;
    expect(sealedBracket).toContain('Spire Gate Plaza');
    expect(sealedBracket).not.toMatch(/\[Spire Gate Plaza\]/);
    expect(sealedBracket).not.toMatch(/\[Floor 1 Antechamber\]/);
    expect(sealedDoubled).not.toMatch(/the wet the|the empty the/i);
    expect(sealedDoubled).toMatch(/back streets/i);
    expect(sealedDoubled).not.toMatch(/\brain\b/i);
    expect(sealedOf).not.toMatch(/back streets of the back streets/i);
    expect(sealedHyphen).toMatch(/Tunic-shaped/);
    expect(sealedHyphen).not.toMatch(/Tunic -shaped/);
    expect(sealedFoggy).not.toMatch(/on the foggy at/i);
    expect(sealedFoggy).toMatch(/at Blighted Farm/);
  });
});

describe('2 — ungrounded forged work and an empty-room crowd stay off the page', () => {
  it('held-out knife, laid-out work, and forged steel fail when Jax has no forge', async () => {
    const state = forgeState();
    const sell = 'I offer to sell or trade the knife I forged to Kellan';
    const held = 'Jax held out a small knife and said it was forged. Kellan watched the empty bench.';
    const work = 'Jax laid the work out on the bench. Kellan did not reach for it.';
    const steel = 'Jax showed what they had forged. As for the steel, the bench stayed bare.';
    expect(writerDraftProblems(held, draftCheck(state, sell)).join(' ')).toMatch(/invent|knife|forge|item|work|steel/i);
    expect(writerDraftProblems(work, draftCheck(state, 'I forge an iron knife blade at the anvil')).join(' ')).toMatch(/invent|knife|forge|item|work|steel/i);
    expect(writerDraftProblems(steel, draftCheck(state, 'I forge an iron knife blade at the anvil')).join(' ')).toMatch(/invent|knife|forge|item|work|steel/i);
    const turn = await runWriterTurnWithFightRetry({
      firstRaw: `${held} The hall stayed quiet.`,
      packet: buildCompletedEventPacket(state, sell),
      check: draftCheck(state, sell),
      rewrite: async () => '',
      repair: async () => '',
    });
    expect(turn.prose.trim().length).toBeGreaterThan(24);
    expect(turn.prose).not.toBe(STORYTELLER_RETRY_MESSAGE);
    expect(turn.prose).not.toMatch(/\bknife\b/i);
  });

  it('mediating villagers on an empty station is grounded, and an invented crowd fails', () => {
    const state = emptyStation();
    const act = 'I try to mediate between the villagers who are arguing';
    expect(peopleHere(state).length).toBeLessThan(2);
    const facing = formatWriterFacingEvent(buildCompletedEventPacket(state, act));
    expect(facing).toMatch(/FACT: There is no crowd or arguing villagers here/);
    expect(facing).toMatch(/narrate the empty place instead of inventing villagers/);
    const invented = 'The crowd at Overgrown Station shouted. Two voices argued beside the empty platform.';
    expect(writerDraftProblems(invented, draftCheck(state, act)).join(' ')).toMatch(/crowd|villager|empty|shout|argu/i);
  });
});

describe('3 — the addressed target must speak, and a truncated sentence fails', () => {
  it('Talk to Opened-Grave Walker rejects Bertil Quill\'s answer, and "someone was nearly." fails', async () => {
    const state = walkerState();
    const wrong = 'Bertil Quill said, "Why should I answer that?" The path stayed quiet.';
    const cut = 'Jax stepped onto the path. Someone was nearly.';
    expect(writerDraftProblems(wrong, draftCheck(state, 'Talk to Opened-Grave Walker')).join(' ')).toMatch(/Opened-Grave Walker|addressed|answer|speak/i);
    expect(writerDraftProblems(cut, draftCheck(state, 'Look around')).join(' ')).toMatch(/truncat|nearly|fragment|dangling/i);
    const sealed = sealPostWriterProse(state, cut, 'Look around').prose;
    expect(sealed).not.toMatch(/nearly\./);
    const kept = await runWriterTurnWithFightRetry({
      firstRaw: 'Opened-Grave Walker said, "The grave is open." Jax waited on the path.',
      packet: buildCompletedEventPacket(state, 'Talk to Opened-Grave Walker'),
      check: draftCheck(state, 'Talk to Opened-Grave Walker'),
      rewrite: async () => '',
      repair: async () => '',
    });
    expect(kept.prose.trim().length).toBeGreaterThan(24);
    expect(kept.prose).not.toBe(STORYTELLER_RETRY_MESSAGE);
    expect(kept.prose).toMatch(/Opened-Grave Walker/);
    expect(kept.prose).not.toMatch(/grave is open/);
  });
});
