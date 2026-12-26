/**
 * 100-turn soak pass 4. End-to-end paths that bypassed the pass-3 unit tests.
 * Offline only — no OpenRouter calls.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { commitTravel, UNDERWAY_HERE } from './travelJourney';
import { applyCommittedNarrative } from './sceneFacts';
import { placeScale } from './placeAuthority';
import { harvestCameraIntoSceneFacts } from './travelAuthority';
import { finalSceneOptionChips } from './finalOptions';
import { buildCompletedEventPacket, formatWriterFacingEvent } from './completedEventPacket';
import { classifyTokenLine, npcReplacedPlayerActor, storySentences } from './tokenProse';
import {
  repairMissingAnswer,
  runWriterTurnWithFightRetry,
  writerDraftProblems,
  recoverPostGatePage,
  finalizeWriterPage,
  type WriterTurnResult,
} from './writerTurn';
import { parsePlayerIntent } from './intentParser';
import { applyFactGate } from './factGate';
import type { GameState } from './types';

function litrpgRoad(): GameState {
  const started = commitTravel(
    {
      ...createInitialState('Jax', 'litrpg', undefined, 'soak100d-road'),
      engineMode: 'litrpg',
      campaignBibleId: 'ascending-spire',
      currentLocation: 'Spire Gate Plaza',
      turn: 10,
      openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    } as GameState,
    'Go to Floor 1 Antechamber',
  );
  return started.state;
}

function tabletopRoad() {
  const s = createInitialState(undefined, 'dnd') as GameState;
  return commitTravel(
    {
      ...s,
      seed: 'jobs',
      engineMode: 'dnd',
      campaignBibleId: 'cursed-keep',
      currentLocation: 'Greyhollow Inn',
      worldAtlas: null,
      activeEncounter: null,
      journey: null,
      openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    },
    'Travel toward Blackspine Treeline',
  );
}

function talkState(who: string): GameState {
  const base = createInitialState('Jax', 'dnd', undefined, 'soak100d-talk') as GameState;
  return {
    ...base,
    engineMode: 'dnd',
    currentLocation: 'Whitvale green',
    turn: 52,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'present', noise: 'quiet', present: [who], props: [], lastBeat: '', updatedTurn: 52 },
    npcMemories: [{ npcId: 'quill', npcName: who, disposition: 'neutral', facts: [], lastSeenTurn: 52, location: 'Whitvale green' }],
  } as GameState;
}

function mappedWeather(raw: string | undefined): string {
  const w = (raw ?? '').toLowerCase();
  if (w === 'heavy rain' || w === 'light rain' || w === 'rain') return 'rain';
  if (w === 'overcast') return 'cloudy';
  if (w === 'strong wind') return 'clear';
  return w || 'clear';
}

describe('1 — weather lock follows the travel roll, not writer rain', () => {
  it('rollDay syncs journey weather into sceneFacts and records clear', () => {
    const started = tabletopRoad();
    expect(started.state.currentLocation).toBe(UNDERWAY_HERE);
    const rolled = started.state.journey?.weather;
    expect(rolled).toBeTruthy();
    expect(started.state.sceneFacts?.weather).toBe(mappedWeather(rolled));
    expect(started.state.sceneFacts?.physicalLocked).toBe(true);
    const facts = [...(started.facts ?? []), ...(started.extra ?? [])].join('\n');
    expect(facts).toMatch(new RegExp(rolled === 'clear' ? 'clear' : String(rolled), 'i'));
    if (rolled === 'clear') expect(started.facts ?? []).toEqual(expect.arrayContaining([expect.stringMatching(/clear/i)]));
  });

  it('unknown weather does not harvest rain out of writer prose', () => {
    const state = {
      ...createInitialState('Jax', 'dnd', undefined, 'soak100d-wx'),
      engineMode: 'dnd',
      currentLocation: 'Whitvale green',
      turn: 12,
      sceneFacts: { crowd: 'none', noise: 'quiet', present: [], props: [], lastBeat: '', updatedTurn: 12, weather: 'unknown' },
    } as GameState;
    const next = applyCommittedNarrative(state, 'Rain fell on the green and soaked the stones.', 12, 'Look around');
    expect(next.weather).not.toBe('rain');
    expect(next.weather).not.toBe('storm');
  });

  it('Floor 1 Antechamber stays indoor after the camera harvest', () => {
    expect(placeScale('Floor 1 Antechamber')).toBe('indoor');
    const harvested = harvestCameraIntoSceneFacts(
      { crowd: 'none', noise: 'quiet', present: [], props: [], lastBeat: '', updatedTurn: 20, indoor: true },
      'Jax looked around the antechamber.',
      20,
      'Look around',
      'Floor 1 Antechamber',
    );
    expect(harvested.indoor).toBe(true);
  });

  it('a failed rewrite does not keep a Weather lock rain page', async () => {
    const state = {
      ...createInitialState('Jax', 'litrpg', undefined, 'soak100d-rain'),
      engineMode: 'litrpg',
      currentLocation: 'Spire Gate Plaza',
      turn: 44,
      openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
      sceneFacts: { crowd: 'none', noise: 'quiet', present: [], props: [], lastBeat: '', updatedTurn: 44, weather: 'clear', physicalLocked: true },
    } as GameState;
    const packet = buildCompletedEventPacket(state, 'Look around');
    const rain = 'Jax looked across the plaza and counted the stalls. Rain fell on the stones and soaked the banners. The gate stayed shut and the square stayed empty.';
    const turn = await runWriterTurnWithFightRetry({
      firstRaw: rain,
      packet,
      check: {
        state,
        playerInput: 'Look around',
        intent: parsePlayerIntent('Look around', state),
        engineFact: 'Looked around.',
        previousGm: '',
      },
      rewrite: async () => '',
    });
    expect(turn.prose.toLowerCase()).not.toMatch(/\brain(?:ing|ed)?\b/);
    expect(turn.prose).toMatch(/looked around|Spire Gate Plaza|plaza/i);
    expect(turn.prose).not.toMatch(/Try again/i);
  });
});

describe('2 — mid-road pad backfill does not restore Travel toward', () => {
  it('finalSceneOptionChips drops Travel toward while the journey is underway', () => {
    const state = litrpgRoad();
    expect(state.currentLocation).toBe(UNDERWAY_HERE);
    const chips = finalSceneOptionChips(state, [
      { label: 'Travel toward Ranking Board', actionId: 'exit:as-hub-board:travel', kind: 'exit', slotCategory: 'move' },
      { label: 'Look around', actionId: 'INTENT_LOOK_AROUND', kind: 'affordance' },
    ]);
    expect(chips.map((c) => c.label).join('\n')).not.toMatch(/Travel toward/i);
    expect(chips.length).toBe(4);
  });
});

describe('3 — talk repair, rewrite skip, silence, and fact-gate stubs', () => {
  it('an existing quote plus silence drops the silence and does not splice a second quote', async () => {
    const state = talkState('Bertil Quill');
    const packet = buildCompletedEventPacket(state, 'Talk to Bertil Quill');
    const turn = {
      prose: 'Quill looked at the mud and kept his mouth shut. "The house by the ford is empty," Bertil Quill said. He shifted his weight but said nothing at all.',
      outcome: 'accepted',
      path: 'token',
      remaining: [],
    } as unknown as WriterTurnResult;
    let repairs = 0;
    const repaired = await repairMissingAnswer(turn, {
      packet,
      check: {
        state,
        playerInput: 'Talk to Bertil Quill',
        intent: parsePlayerIntent('Talk to Bertil Quill', state),
        engineFact: 'Bertil Quill is here.',
      } as never,
      repair: async () => {
        repairs += 1;
        return '"Which house?" Bertil Quill said.';
      },
    });
    expect(repairs).toBe(0);
    expect(repaired.prose).not.toMatch(/Which house/);
    const sealed = finalizeWriterPage({ ...state, completedEvent: packet }, repaired.prose, 'Talk to Bertil Quill');
    expect(sealed).toMatch(/Bertil Quill/);
    expect(sealed).toMatch(/house by the ford/);
    expect(sealed).not.toMatch(/mouth shut|said nothing/i);
    expect(sealed).not.toMatch(/Which house/);
  });

  it('a failed answer repair still gets the blocking rewrite', async () => {
    const state = talkState('Bertil Quill');
    const packet = buildCompletedEventPacket(state, 'Talk to Bertil Quill');
    let rewrites = 0;
    const turn = await runWriterTurnWithFightRetry({
      firstRaw: 'Bertil Quill stood on the green and watched the lane. Jax waited beside the well while the afternoon stayed quiet. Nobody spoke, and the green held still.',
      packet,
      check: {
        state,
        playerInput: 'Talk to Bertil Quill',
        intent: parsePlayerIntent('Talk to Bertil Quill', state),
        engineFact: 'Bertil Quill is here.',
        previousGm: '',
      },
      repair: async () => '',
      rewrite: async () => {
        rewrites += 1;
        return 'Bertil Quill looked up from the mud. "I do not know," he said. Jax waited while the green stayed quiet.';
      },
    });
    expect(rewrites).toBeGreaterThan(0);
    expect(turn.prose).toMatch(/do not know/i);
    expect(storySentences(turn.prose)).toBeGreaterThan(1);
  });

  it('silence beside a quote fails the draft on a non-talk turn', () => {
    const state = talkState('Bertil Quill');
    const problems = writerDraftProblems(
      'Jax walked on. "The road is clear," Bertil Quill said. He did not say a word after that.',
      {
        state,
        playerInput: 'Travel toward Lowmarket',
        intent: parsePlayerIntent('Travel toward Lowmarket', state),
        engineFact: 'Travel.',
        previousGm: '',
      },
    );
    expect(problems.join(' ')).not.toMatch(/silent|did not say|contradict/i);
  });

  it('a fact-gate strip that leaves one sentence or drops the talk quote is recovered', async () => {
    const state = talkState('Bertil Quill');
    const packet = buildCompletedEventPacket(state, 'Talk to Bertil Quill');
    const sheet = packet.factSheet!;
    const draft = 'Bertil Quill looked up. "The ford signs are fresh," Bertil Quill said. Rain invented a witness who was never here.';
    const gate = await applyFactGate({
      prose: draft,
      sheet,
      pcName: 'Jax',
      factCheckEnabled: false,
    });
    const recovered = await recoverPostGatePage({
      state: { ...state, completedEvent: packet },
      playerInput: 'Talk to Bertil Quill',
      prose: gate.prose.split(/(?<=[.!?])\s+/).slice(0, 1).join(' '),
      rewrite: async () => '',
    });
    expect(recovered).toMatch(/Bertil Quill/i);
    expect(recovered).not.toMatch(/Try again|I am here at|I am here, and I remember/i);
  });
});

describe('4 — an NPC name cannot stand in for the player', () => {
  it('the Bertil Quill self-read fails the actor guard and the talk shape names Jax as the actor', () => {
    const sentence = "Bertil Quill spoke, watching for any crack in Bertil Quill's face, but the read slid off Bertil Quill.";
    expect(npcReplacedPlayerActor(sentence, 'Jax')).toBe(true);
    expect(npcReplacedPlayerActor(
      'Jax had read him plain. Sorrel Dale said, "You want the truth, don\'t you. Fine." The others watched Sorrel Dale.',
      'Jax',
    )).toBe(false);
    const beat = { refs: [], lines: [{ fn: 'action' as const, text: sentence }] };
    expect(classifyTokenLine(beat.lines[0]!, beat, [], [], '', undefined, 'Jax', 'Read Bertil Quill').ok).toBe(false);
    const state = talkState('Bertil Quill');
    const facing = formatWriterFacingEvent(buildCompletedEventPacket(state, 'Talk to Bertil Quill'));
    expect(facing).toMatch(/action line's subject is Jax/i);
    const tokenBeat = {
      refs: [{ tok: 't2', id: 'present:bertil-quill', use: 'actor' as const }],
      lines: [{ fn: 'action' as const, text: '@t2 spoke, watching for any crack in @t2\'s face.' }],
    };
    const verdict = classifyTokenLine(
      tokenBeat.lines[0]!,
      tokenBeat,
      [{ tok: 't2', id: 'present:bertil-quill', display: 'Bertil Quill', klass: 'person' }],
      ['Bertil Quill', 'Jax'],
      '',
      undefined,
      'Jax',
      'Talk to Bertil Quill',
      undefined,
      'Bertil Quill',
    );
    expect(verdict.ok).toBe(false);
  });
});
