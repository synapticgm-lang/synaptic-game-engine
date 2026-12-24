/**
 * Batch 08b — shrink Title-Case gate, authored stitch, ledger-noun slots, no Talk lastKill.
 */
import { describe, expect, it } from 'vitest';
import { HUD_BUILD_STAMP } from '../components/Hud';
import { BUILD_STAMP } from './runManifest';
import { STAGNATION_MID_WRITER_ENABLED } from './writerPolicy';
import { SUBSCRIPTION_TIERS } from './subscriptionTiers';
import { createInitialState } from './defaults';
import { emptySceneFacts } from './sceneFacts';
import { runArcDirectorBeforeGm } from './arcDirector';
import { classifyBeatCommit } from './beatCommitGate';
import { compileChoices } from './choiceCompiler';
import { compileGraphChoiceLabels, enumerateLegalEdges } from './graphChoices';
import {
  assemblePacketStitch,
  buildCompletedEventPacket,
  proseViolatesEventPacket,
} from './completedEventPacket';
import { initEncounterTerminal } from './encounterTerminalFsm';
import type { GameState } from './types';

function litrpgState(partial: Partial<GameState> = {}): GameState {
  const state = createInitialState(undefined, 'litrpg');
  return {
    ...state,
    campaignBibleId: 'summoned-pact',
    engineMode: 'litrpg',
    turn: 12,
    currentLocation: 'West Wall',
    openingEstablishment: {
      pending: [],
      answers: {},
      complete: true,
      aloneArrival: false,
    },
    sceneFacts: emptySceneFacts(12),
    ...partial,
  };
}

function liveSkirmish(hp = 3): GameState {
  const base = litrpgState();
  const enc = initEncounterTerminal(
    {
      name: 'Pact-Hunter Skirmisher',
      level: 1,
      hp,
      maxHp: 16,
      armorClass: 12,
      strength: 12,
      dexterity: 12,
      constitution: 12,
      xpReward: 25,
      goldReward: 5,
    },
    base
  );
  return {
    ...base,
    activeEncounter: enc,
    sceneFacts: {
      ...emptySceneFacts(12),
      present: ['Pact-Hunter Skirmisher'],
      tension: 'combat',
    },
  };
}

describe('08b stamps + Free writer + Mid OFF', () => {
  it('HUD/BUILD at or after 08b, Mid writer OFF, Free is DeepSeek', () => {
    expect(HUD_BUILD_STAMP >= '2026-09-08b').toBe(true);
    expect(BUILD_STAMP >= '2026-09-08b').toBe(true);
    expect(STAGNATION_MID_WRITER_ENABLED).toBe(false);
    expect(SUBSCRIPTION_TIERS.free.writerOpenRouterId).toBe('deepseek/deepseek-v4.1-flash');
  });
});

describe('08b — gate shrink', () => {
  it('living lastKill is still rejected', () => {
    const after = runArcDirectorBeforeGm(liveSkirmish(3), 'Attack the Pact-Hunter Skirmisher');
    // s77 Root A — the kill turn tells the engine's settled fight; a dead foe acting is rejected on the turns after.
    const next = { ...after.state, turn: after.state.turn + 1 } as GameState;
    const packet = buildCompletedEventPacket(next, 'Look around', { typed: true });
    expect(
      proseViolatesEventPacket(
        'The Pact-Hunter Skirmisher looks up and nods in greeting.',
        packet
      )
    ).toBe(true);
    expect(
      classifyBeatCommit(
        { ...next, completedEvent: packet },
        'The Pact-Hunter Skirmisher looks up and nods in greeting.',
        'Look around'
      ).reasons
    ).toContain('event-packet');
  });

  it('invented Title-Case in otherwise legal combat prose is not enough to force stitch', () => {
    const after = runArcDirectorBeforeGm(liveSkirmish(3), 'Attack the Pact-Hunter Skirmisher');
    const packet = buildCompletedEventPacket(after.state, 'Attack the Pact-Hunter Skirmisher', { typed: true });
    const prose =
      'The skirmisher staggered at West Wall. Standing stones caught the light. Your strike landed. The body stayed on the stones.';
    expect(proseViolatesEventPacket(prose, packet)).toBe(false);
    const gate = classifyBeatCommit(
      { ...after.state, completedEvent: packet },
      prose,
      'Attack the Pact-Hunter Skirmisher'
    );
    expect(gate.reasons).not.toContain('event-packet');
    expect(gate.accept).toBe(true);
  });
});

describe('08b — authored stitch slots', () => {
  it('stitch has no pad-intent nouns', () => {
    const askGoing = buildCompletedEventPacket(litrpgState(), 'Ask what is going on', { typed: true });
    expect(askGoing.target ?? '').not.toMatch(/what is going on/i);
    const s1 = assemblePacketStitch(askGoing);
    expect(s1).toBe('');

    const askDirect = buildCompletedEventPacket(litrpgState(), 'Ask a direct question', { typed: true });
    expect(askDirect.target ?? '').not.toMatch(/direct question/i);
    expect(assemblePacketStitch(askDirect)).toBe('');

    const attackHold = buildCompletedEventPacket(liveSkirmish(10), 'Attack with what you are holding', { typed: true });
    expect(attackHold.target ?? '').not.toMatch(/what you are holding/i);
    const s3 = assemblePacketStitch(attackHold);
    expect(s3).toBe('');
  });

  it('inspect during a fight yields no canned stitch', () => {
    const packet = buildCompletedEventPacket(liveSkirmish(10), 'Look around', { typed: true });
    expect(packet.outcome).toBe('inspected');
    expect(assemblePacketStitch(packet)).toBe('');
  });

  it('packet stitch banks are gone (brief 06)', () => {
    const packet = buildCompletedEventPacket(liveSkirmish(10), 'Look around', { typed: true });
    expect(assemblePacketStitch(packet, [])).toBe('');
    expect(assemblePacketStitch(packet, ['x'])).toBe('');
  });
});

describe('08b — no Talk lastKill pads', () => {
  it('graph + compiler never offer Talk lastKill after a kill', () => {
    const after = runArcDirectorBeforeGm(liveSkirmish(3), 'Attack the Pact-Hunter Skirmisher');
    const withCorpsePresent = {
      ...after.state,
      sceneFacts: {
        ...after.state.sceneFacts!,
        present: ['Pact-Hunter Skirmisher', ...(after.state.sceneFacts?.present ?? [])],
      },
    };
    const edges = enumerateLegalEdges(withCorpsePresent);
    expect(edges.some((e) => /Talk to .*Skirmisher/i.test(e.label))).toBe(false);
    const graph = compileGraphChoiceLabels(withCorpsePresent);
    expect(graph.some((l) => /Talk to .*Skirmisher/i.test(l))).toBe(false);
    const compiled = compileChoices(withCorpsePresent, [
      'Talk to Pact-Hunter Skirmisher',
      'Ask Pact-Hunter Skirmisher what they want',
      'Look around',
    ]);
    expect(compiled.choices.some((c) => /Talk to .*Skirmisher/i.test(c))).toBe(false);
    expect(compiled.choices.some((c) => /Ask .*Skirmisher/i.test(c))).toBe(false);

    const spoke = buildCompletedEventPacket(withCorpsePresent, 'Talk to Pact-Hunter Skirmisher', { typed: true });
    const stitch = assemblePacketStitch(spoke);
    expect(stitch).toBe('');
  });
});
