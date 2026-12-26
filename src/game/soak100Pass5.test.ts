/**
 * 100-turn soak pass 5. Five remaining faults from the straight-through 300-turn read.
 * Offline only — no OpenRouter calls.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { applyTabletopQuestTurn, placeTabletopQuestTargets } from './tabletopQuestProgress';
import { buildCompletedEventPacket, formatWriterFacingEvent } from './completedEventPacket';
import { classifyTokenLine, plainLineFactProblem } from './tokenProse';
import { formatSceneBlock } from './sceneBlock';
import {
  repairMissingAnswer,
  sealPostWriterProse,
  finalizeWriterPage,
  validateWriterDraft,
  writerDraftProblems,
  type WriterTurnResult,
} from './writerTurn';
import { parsePlayerIntent } from './intentParser';
import type { GameState } from './types';

function litrpgHere(place: string, turn: number): GameState {
  const base = createInitialState('Jax', 'litrpg', undefined, `soak100e-${place}-${turn}`) as GameState;
  return {
    ...base,
    engineMode: 'litrpg',
    campaignBibleId: 'ascending-spire',
    currentLocation: place,
    turn,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: [], props: [], lastBeat: '', updatedTurn: turn, weather: 'clear', indoor: true },
  } as GameState;
}

function talkState(mode: GameState['engineMode'], who: string): GameState {
  const base = createInitialState('Jax', mode, undefined, `soak100e-talk-${mode}`) as GameState;
  const place = mode === 'dnd' ? 'Whitvale green' : 'Ash Hall';
  return {
    ...base,
    engineMode: mode,
    currentLocation: place,
    turn: 47,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'present', noise: 'quiet', present: [who], props: [], lastBeat: '', updatedTurn: 47 },
    npcMemories: [{
      npcId: who.toLowerCase().replace(/\s+/g, '-'),
      npcName: who,
      disposition: 'neutral',
      facts: [],
      lastSeenTurn: 47,
      location: place,
    }],
  } as GameState;
}

function draftCheck(state: GameState, playerInput: string) {
  return {
    state,
    playerInput,
    intent: parsePlayerIntent(playerInput, state),
    engineFact: `${playerInput}.`,
    previousGm: '',
  };
}

describe('1 — a place name cannot fill a person or recipient slot', () => {
  it('Floor 1 Antechamber cannot hold a palm or be asked to take the tag', () => {
    const state = litrpgHere('Floor 1 Antechamber', 1);
    const sentence = "Jax held out Floor 1 Antechamber's empty palm and asked the Floor 1 Antechamber to take the Climber's Tag.";
    const beat = { refs: [], lines: [{ fn: 'action' as const, text: sentence }] };
    const refs = [{ tok: 't1', id: 'here', display: 'Floor 1 Antechamber', klass: 'place' as const }];
    const verdict = classifyTokenLine(beat.lines[0]!, beat, refs, ['Jax', 'Floor 1 Antechamber'], '', undefined, 'Jax', "Claim the Climber's Tag");
    expect(verdict.ok).toBe(false);
    expect(plainLineFactProblem(sentence, state)).toMatch(/place|person|recipient/i);
    const problems = writerDraftProblems(sentence, draftCheck(state, "Claim the Climber's Tag"));
    expect(problems.join(' ')).toMatch(/place|person|recipient/i);
  });
});

describe('2 — a Defeat stage completes only on a real live-combat defeat', () => {
  it('a missed empty-air swing with no enemy does not finish Defeat Floor Warden', () => {
    const state = {
      ...litrpgHere('Spire Gate Plaza', 88),
      quests: [{
        id: 'first-ascent',
        name: 'First Ascent',
        description: 'Clear Floor 1.',
        status: 'active' as const,
        revealed: true,
        type: 'main' as const,
        location: 'Spire Gate Plaza',
        objectives: [
          { id: 'fa-warden', description: 'Defeat Floor Warden', completed: false, place: 'Spire Gate Plaza' },
        ],
      }],
      completedEvent: { outcome: 'missed', combatLive: false },
    } as GameState;
    const placed = placeTabletopQuestTargets(state);
    const swung = applyTabletopQuestTurn(placed, 'I attack');
    expect(swung.state.quests![0]!.objectives![0]!.completed).toBe(false);
    expect(swung.receipts.join(' ')).not.toMatch(/Quest stage:.*Defeat Floor Warden/i);

    const won = applyTabletopQuestTurn({
      ...placed,
      sceneFacts: {
        ...(placed.sceneFacts ?? { crowd: 'sparse', noise: 'quiet', present: [], props: [], lastBeat: '', updatedTurn: 88 }),
        lastKill: { name: 'Floor Warden', outcome: 'victory', turn: 87, remains: true },
      },
      completedEvent: { outcome: 'killed', combatLive: false },
    } as GameState, 'I attack');
    expect(won.state.quests![0]!.objectives![0]!.completed).toBe(true);
  });
});

describe('3 — bracketed alias tags never reach the page', () => {
  it('Kellan Hart [Kellan] fails the line gate and the sealed page drops the tag', () => {
    const state = talkState('rpg', 'Kellan Hart');
    state.sceneFacts = { ...state.sceneFacts!, present: ['Kellan Hart', 'Lisle Moss'] };
    state.npcMemories = [
      ...(state.npcMemories ?? []),
      { npcId: 'lisle-moss', npcName: 'Lisle Moss', disposition: 'neutral', facts: [], lastSeenTurn: 95, location: 'Ash Hall' },
    ];
    const sentence = "Kellan Hart [Kellan] watched Jax's eyes move. Lisle Moss [Lisle] shifted a step.";
    const beat = { refs: [], lines: [{ fn: 'react' as const, text: sentence }] };
    const verdict = classifyTokenLine(
      beat.lines[0]!,
      beat,
      [
        { tok: 't2', id: 'kellan', display: 'Kellan Hart', klass: 'person' },
        { tok: 't3', id: 'lisle', display: 'Lisle Moss', klass: 'person' },
      ],
      ['Kellan Hart', 'Lisle Moss', 'Jax'],
      '',
      undefined,
      'Jax',
      'Look around',
    );
    expect(verdict.ok).toBe(false);
    const sealed = sealPostWriterProse(state, sentence, 'Look around');
    expect(sealed.prose).not.toMatch(/\[[A-Z][a-z]+\]/);
    expect(sealed.prose).toMatch(/Kellan Hart watched/);
    expect(sealed.prose).toMatch(/Lisle Moss shifted/);
    const facing = formatWriterFacingEvent(buildCompletedEventPacket(state, 'Look around'));
    expect(facing).not.toMatch(/Kellan Hart \[Kellan\]|Lisle Moss \[Lisle\]/);
    expect(formatSceneBlock(state)).not.toMatch(/Kellan Hart \[Kellan\]|Lisle Moss \[Lisle\]/);
  });
});

describe('4 — mouth stayed closed is silence beside a quote', () => {
  it('his mouth stayed closed beside a said-tag fails and is stripped', async () => {
    const state = talkState('dnd', 'Bertil Quill');
    const page = 'Bertil Quill looked at Jax, and his mouth stayed closed. "The ford signs are fresh," Bertil Quill said. Jax waited on the green.';
    const packet = buildCompletedEventPacket(state, 'Talk to Bertil Quill');
    const checked = { ...draftCheck(state, 'Talk to Bertil Quill'), state: { ...state, completedEvent: packet } };
    const problems = writerDraftProblems(page, checked);
    expect(problems.join(' ') + validateWriterDraft(page, checked).map((issue) => issue.detail).join(' ')).toMatch(/silent|mouth|contradict|response|answer/i);

    const turn = {
      prose: page,
      outcome: 'accepted',
      path: 'token',
      remaining: [],
    } as unknown as WriterTurnResult;
    const sealed = finalizeWriterPage({ ...state, completedEvent: packet }, page, 'Talk to Bertil Quill');
    expect(sealed).not.toMatch(/mouth stayed closed|lips stayed pressed/i);
    expect(sealed).toMatch(/Bertil Quill/);
    expect(sealed).not.toMatch(/ford signs are fresh/);
  });
});

describe('5 — a landed quote does not echo the same reply', () => {
  it('the prepended direct quote drops the indirect paraphrase that repeats it', async () => {
    const state = talkState('rpg', 'Kellan Hart');
    const packet = buildCompletedEventPacket(state, 'Talk to Kellan Hart');
    const turn = {
      prose: 'Kellan Hart looked up from the rail. Kellan Hart said the ford was watched. Jax waited by the door.',
      outcome: 'accepted',
      path: 'token',
      remaining: [],
    } as unknown as WriterTurnResult;
    const repaired = await repairMissingAnswer(turn, {
      packet,
      check: draftCheck(state, 'Talk to Kellan Hart'),
      repair: async () => '"The ford was watched," Kellan Hart said.',
    });
    expect(repaired.prose).toMatch(/The ford was watched/);
    const echoes = repaired.prose.match(/ford was watched/gi) ?? [];
    expect(echoes.length).toBe(1);
    expect(repaired.prose).not.toMatch(/said the ford was watched/i);
  });
});
