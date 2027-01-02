/**
 * 100-turn soak pass 3. Red first, then the engine owners.
 * Offline only — no OpenRouter calls.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { buildCompletedEventPacket, formatWriterFacingEvent } from './completedEventPacket';
import { commitTravel, UNDERWAY_HERE } from './travelJourney';
import { compileChoices } from './choiceCompiler';
import { resolveTypedFreeText } from './typedFreeText';
import { runTurnSpine } from './turnSpine';
import { classifyTokenLine, acceptTokenOrLedgerStory } from './tokenProse';
import { writerDraftProblems, validateWriterDraft, repairMissingAnswer, type WriterTurnResult } from './writerTurn';
import { parsePlayerIntent, parsePlayerSteps, sheetContextFromState } from './intentParser';
import { classifySocialSkillAttempt, resolveSocialSkillAttempt } from './socialSkillAttempt';
import { runArcDirectorBeforeGm } from './arcDirector';
import { runPlayerCheck } from './checkMath';
import { applyCharacterXpGain } from './characterXp';
import type { GameState } from './types';

function litrpgRoad(): GameState {
  const started = commitTravel(
    {
      ...createInitialState('Jax', 'litrpg', undefined, 'soak100c-road'),
      engineMode: 'litrpg',
      campaignBibleId: 'ascending-spire',
      currentLocation: 'Spire Gate Plaza',
      turn: 10,
      openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    } as GameState,
    'Go to Floor 1 Antechamber',
  );
  let state = started.state;
  if (state.journey?.encounter) {
    state = {
      ...state,
      journey: { ...state.journey, encounter: { ...state.journey.encounter, escaped: true, closedTurn: state.turn } },
    };
  }
  return state;
}

function weatherState(mode: GameState['engineMode'], weather: 'cloudy' | 'fog' | 'clear', indoor: boolean): GameState {
  const base = createInitialState('Jax', mode, undefined, `soak100c-wx-${mode}-${weather}`) as GameState;
  return {
    ...base,
    engineMode: mode,
    currentLocation: indoor ? 'Floor 1 Antechamber' : 'Spire Gate Plaza',
    turn: 44,
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: {
      crowd: 'none',
      noise: 'quiet',
      present: [],
      props: [],
      lastBeat: '',
      updatedTurn: 44,
      weather,
      indoor,
      physicalLocked: true,
    },
    log: [
      { id: 'p1', role: 'player', content: 'Walk on', turn: 43, timestamp: 43 },
      { id: 'g1', role: 'gm', content: 'Jax walked along the open road in the rain. Rain fell on the road.', turn: 43, timestamp: 43 },
    ],
  } as GameState;
}

function talkState(mode: GameState['engineMode'], who: string): GameState {
  const base = createInitialState('Jax', mode, undefined, `soak100c-talk-${mode}`) as GameState;
  return {
    ...base,
    engineMode: mode,
    currentLocation: mode === 'dnd' ? 'Whitvale green' : 'Ash Hall',
    turn: 20,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'present', noise: 'quiet', present: [who], props: [], lastBeat: '', updatedTurn: 20 },
    npcMemories: [{ npcId: who.toLowerCase().replace(/\s+/g, '-'), npcName: who, disposition: 'neutral', facts: [], lastSeenTurn: 20, location: mode === 'dnd' ? 'Whitvale green' : 'Ash Hall' }],
  } as GameState;
}

describe('1 — LitRPG road trip arrives and Walk on is not an unplaced move', () => {
  it('mid-road pads do not offer Travel toward, and a side destination does not restart the leg', () => {
    const road = litrpgRoad();
    expect(road.currentLocation).toBe(UNDERWAY_HERE);
    expect(road.journey).toBeTruthy();
    const pads = compileChoices(road, ['Look around', 'Walk on', 'Travel toward Lowmarket']).choices;
    expect(pads.join('\n')).not.toMatch(/Travel toward/i);
    const towardDest = commitTravel(road, `Travel toward ${road.journey?.to}`);
    expect(towardDest.state.journey?.to ?? towardDest.state.currentLocation).toBe(road.journey?.to);
    expect((towardDest.state.journey?.legsDone ?? 99)).toBeGreaterThanOrEqual(road.journey?.legsDone ?? 0);
  });

  it('Walk on after the arrival commit is not an unplaced move, and the trip can finish', () => {
    let state = litrpgRoad();
    for (let i = 0; i < 6 && state.journey; i++) {
      const arrived = commitTravel(state, 'Walk on');
      const spine = runTurnSpine(arrived.state, 'Walk on');
      const typed = resolveTypedFreeText(arrived.state, 'Walk on');
      expect(spine.receipts.join(' '), `leg ${i}`).not.toMatch(/unplaced move/i);
      expect(typed.receipts.join(' '), `leg ${i}`).not.toMatch(/unplaced move/i);
      state = arrived.state;
    }
    expect(state.journey ?? null).toBeNull();
    expect(state.currentLocation).toMatch(/Floor 1 Antechamber/);
    const character = { ...state.character, level: 2, xp: 161, xpToNext: 187 };
    expect(applyCharacterXpGain(character, 40, 'litrpg').character.level).toBeGreaterThanOrEqual(3);
  });
});

describe('2 — non-rain weather and indoor rooms never narrate rain', () => {
  for (const mode of ['litrpg', 'rpg', 'dnd'] as const) {
    it(`${mode} rejects rain prose on overcast, fog, clear, and indoors`, () => {
      for (const weather of ['cloudy', 'fog', 'clear'] as const) {
        for (const indoor of [false, true]) {
          const state = weatherState(mode, weather, indoor);
          const facing = formatWriterFacingEvent(buildCompletedEventPacket(state, 'Look around'));
          expect(facing).toMatch(new RegExp(`Weather: ${weather}`));
          expect(facing.toLowerCase()).not.toMatch(/\brain(?:ing|ed)?\b/);
          const prose = indoor
            ? 'Rain fell from the ceiling of the Floor 1 Antechamber and streaked the stones.'
            : 'Jax walked along the open road in the rain. Rain fell on the road.';
          const problems = writerDraftProblems(prose, {
            state,
            playerInput: 'Look around',
            intent: parsePlayerIntent('Look around', state),
            engineFact: 'Looked around.',
            previousGm: '',
          });
          expect(problems.join(' '), `${mode} ${weather} indoor=${indoor}`).toMatch(/rain|weather/i);
          const accepted = acceptTokenOrLedgerStory(prose, state, buildCompletedEventPacket(state, 'Look around'), { lenient: true, noLedgerFallback: true });
          expect(accepted.prose.toLowerCase(), `${mode} ledger`).not.toMatch(/\brain(?:ing|ed)?\b/);
          const beat = { refs: [], lines: [{ fn: 'place' as const, text: prose }] };
          const verdict = classifyTokenLine(beat.lines[0]!, beat, [], [], facing.toLowerCase(), undefined, 'Jax', 'Look around');
          expect(verdict.ok, `${mode} token ${weather}`).toBe(false);
        }
      }
    });
  }
});

describe('3 — Talk to a present NPC gets quoted speech, never a spliced silence', () => {
  it('a mute Talk to page and a silence-beside-quote page both fail the draft gate', () => {
    const state = talkState('rpg', 'Lisle Moss');
    const check = {
      state,
      playerInput: 'Talk to Lisle Moss',
      intent: parsePlayerIntent('Talk to Lisle Moss', state),
      engineFact: 'Lisle Moss is here.',
      previousGm: '',
    };
    const mute = writerDraftProblems('Jax spoke with Lisle Moss. The hall stayed quiet.', check);
    expect(mute.join(' ')).toMatch(/answer|speech|quote/i);
    const spliced = writerDraftProblems(
      'Quill only looked at Jax, and then at the mud, and kept his mouth shut. "I saw a man with a tincture flask," Bertil Quill said. He shifted his weight but said nothing at all.',
      { ...check, state: talkState('dnd', 'Bertil Quill'), playerInput: 'Talk to Bertil Quill', intent: parsePlayerIntent('Talk to Bertil Quill', talkState('dnd', 'Bertil Quill')) },
    );
    const quill = talkState('dnd', 'Bertil Quill');
    const quillPacket = buildCompletedEventPacket(quill, 'Talk to Bertil Quill');
    expect(validateWriterDraft(
      'Quill only looked at Jax, and then at the mud, and kept his mouth shut. "I saw a man with a tincture flask," Bertil Quill said. He shifted his weight but said nothing at all.',
      { ...check, state: { ...quill, completedEvent: quillPacket }, playerInput: 'Talk to Bertil Quill', intent: parsePlayerIntent('Talk to Bertil Quill', quill) },
    ).some((issue) => issue.mandatory)).toBe(true);
    const stub = writerDraftProblems('Lisle Moss nodded.', check);
    expect(stub.join(' ')).toMatch(/thin|answer|speech|quote/i);
  });

  it('answer repair does not splice a quote beside kept-his-mouth-shut prose', async () => {
    const state = talkState('dnd', 'Bertil Quill');
    const packet = buildCompletedEventPacket(state, 'Talk to Bertil Quill');
    const turn = {
      prose: 'Quill only looked at Jax, and then at the mud, and kept his mouth shut. He shifted his weight but said nothing at all.',
      outcome: 'accepted',
      path: 'token',
      remaining: [],
    } as unknown as WriterTurnResult;
    const repaired = await repairMissingAnswer(turn, {
      packet,
      check: {
        state,
        playerInput: 'Talk to Bertil Quill',
        intent: parsePlayerIntent('Talk to Bertil Quill', state),
        engineFact: 'Bertil Quill is here.',
      } as never,
      repair: async () => '"I do not know," Bertil Quill said.',
    });
    expect(repaired.prose).not.toMatch(/tincture flask/i);
    expect(repaired.prose).toMatch(/do not know/i);
  });

  it('the talk packet names the addressee, and silent refusal still fails the draft', () => {
    const state = talkState('rpg', 'Lisle Moss');
    const facing = formatWriterFacingEvent(buildCompletedEventPacket(state, 'Talk to Lisle Moss'));
    expect(facing).toMatch(/TURN RECORD/);
    expect(facing).toMatch(/Lisle Moss/);
    expect(facing).not.toMatch(/kept his mouth shut|said nothing/i);
    const silent = writerDraftProblems('Lisle Moss kept his mouth shut. The hall stayed quiet.', {
      state,
      playerInput: 'Talk to Lisle Moss',
      intent: parsePlayerIntent('Talk to Lisle Moss', state),
      engineFact: 'Lisle Moss is here.',
      previousGm: '',
    });
    expect(silent.join(' ')).toMatch(/answer|speech|quote|silent|mouth shut/i);
  });
});

describe('4 — actor, item, repair offer, and social dice', () => {
  it('an NPC name cannot replace the player actor', () => {
    const text = "Lisle Moss stepped up to Lisle Moss in the dim space behind the high table. Lisle Moss did not answer at once. Lisle Moss's gaze moved from Lisle Moss's face.";
    const beat = { refs: [], lines: [{ fn: 'action' as const, text }] };
    const verdict = classifyTokenLine(beat.lines[0]!, beat, [], [], '', undefined, 'Jax', 'Talk to Lisle Moss');
    expect(verdict.ok).toBe(false);
    const state = talkState('rpg', 'Lisle Moss');
    const problems = writerDraftProblems(text, {
      state,
      playerInput: 'Talk to Lisle Moss',
      intent: parsePlayerIntent('Talk to Lisle Moss', state),
      engineFact: 'Lisle Moss is here.',
      previousGm: '',
    });
    expect(problems.join(' ')).toMatch(/actor|self|Lisle Moss/i);
  });

  it('an equipped item cannot fill a person slot', () => {
    const state = {
      ...createInitialState('Jax', 'litrpg', undefined, 'soak100c-kit'),
      engineMode: 'litrpg' as const,
      inventory: [{ id: 'sword', name: 'Worn Iron Shortsword', quantity: 1, equipped: true }],
    } as GameState;
    for (const text of ['Jax friend Worn Iron Shortsword waited by the door.', "Worn Iron Shortsword's neighbor watched the rain."]) {
      const beat = { refs: [], lines: [{ fn: 'action' as const, text }] };
      const verdict = classifyTokenLine(beat.lines[0]!, beat, [], [], 'worn iron shortsword', undefined, 'Jax', 'Look around');
      expect(verdict.ok, text).toBe(false);
      const problems = writerDraftProblems(`${text} The hall stayed still.`, {
        state,
        playerInput: 'Look around',
        intent: parsePlayerIntent('Look around', state),
        engineFact: 'Looked around.',
        previousGm: '',
      });
      expect(problems.join(' '), text).toMatch(/item|person/i);
    }
  });

  it('a repair offer is not Intimidation, and social dice are not locked at 20', () => {
    const state = talkState('rpg', 'Lisle Moss');
    const line = 'I offer to repair a dull blade for Lisle Moss';
    const steps = parsePlayerSteps(line, sheetContextFromState(state));
    expect(steps.steps.some((s) => s.action === 'intimidate')).toBe(false);
    expect(classifySocialSkillAttempt(state, line)?.skill ?? null).not.toBe('intimidation');
    const intent = parsePlayerIntent(line, state);
    const check = runPlayerCheck(state, intent, line);
    expect(check.skippedRoll).toBe(true);
    const faces = new Set<number>();
    for (let turn = 30; turn < 36; turn++) {
      const arc = runArcDirectorBeforeGm({ ...state, turn }, 'I haggle with Lisle Moss over the price.', {
        d20: check.skippedRoll ? undefined : check.d20,
      });
      const receipt = arc.systemReceipts.find((r) => /^(?:Deception|Persuasion|Barter|Intimidation): rolled /.test(r)) ?? '';
      expect(receipt, `turn ${turn}`).toMatch(/rolled \d+/);
      expect(receipt).not.toMatch(/Intimidation/);
      const face = Number(receipt.match(/rolled (\d+)/)?.[1] ?? 0);
      faces.add(face);
    }
    expect([...faces].some((n) => n !== 20)).toBe(true);
    const attempt = classifySocialSkillAttempt(state, 'I haggle with Lisle Moss over the price.');
    expect(attempt?.skill).toBe('barter');
    const rolled = resolveSocialSkillAttempt(state, attempt!, {});
    expect(rolled.record.kept).toBeGreaterThanOrEqual(1);
    expect(rolled.record.kept).toBeLessThanOrEqual(20);
  });
});
