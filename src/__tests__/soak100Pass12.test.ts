/**
 * 100-turn soak pass 12. Salvage must not ship a guard-violating draft.
 * Offline only — no OpenRouter calls.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from '../game/defaults';
import { buildCompletedEventPacket } from '../game/completedEventPacket';
import { withMissingFightFacts } from '../game/beatCommitGate';
import { engineResultFact } from '../game/engineResult';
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

function baseState(mode: 'litrpg' | 'rpg' | 'dnd', seed: string): GameState {
  const base = createInitialState('Jax', mode, undefined, seed) as GameState;
  return {
    ...base,
    engineMode: mode,
    campaignBibleId: mode === 'dnd' ? 'cursed-keep' : 'summoned-pact',
    currentLocation: mode === 'dnd' ? 'Greyhollow Inn' : 'Spire Gate Plaza',
    turn: 12,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Faye Hart'], props: [], lastBeat: '', updatedTurn: 12 },
    npcMemories: [{
      npcId: 'faye-hart',
      npcName: 'Faye Hart',
      disposition: 'neutral',
      facts: ['Lowgate keeps its gate shut after dusk.'],
      lastSeenTurn: 12,
      location: mode === 'dnd' ? 'Greyhollow Inn' : 'Spire Gate Plaza',
      met: true,
    }],
  } as GameState;
}

describe('1 — salvage cannot ship invented names or an item in a person slot', () => {
  it('Elric Frost and Wymark Elder are rejected, and a failed retry seals them out', async () => {
    const state = baseState('litrpg', 'soak100l-cast');
    const raw = 'Elric Frost and his men lay still. Wymark Elder lay among the others. The road stayed quiet.';
    expect(writerDraftProblems(raw, draftCheck(state, 'Look around')).join(' ')).toMatch(/Elric|Wymark|cast/i);
    const sealed = sealPostWriterProse(state, raw, 'Look around').prose;
    expect(sealed).not.toMatch(/Elric Frost|Wymark Elder/);
    const turn = await runWriterTurnWithFightRetry({
      firstRaw: raw,
      packet: buildCompletedEventPacket(state, 'Look around'),
      check: draftCheck(state, 'Look around'),
      rewrite: async () => '',
      repair: async () => '',
    });
    expect(turn.prose).not.toMatch(/Elric Frost|Wymark Elder/);
    expect(turn.prose).not.toBe(STORYTELLER_RETRY_MESSAGE);
    expect(turn.prose.trim().length).toBeGreaterThan(24);
  });

  it('Worn Iron Shortsword cannot own a palm', () => {
    const state = {
      ...baseState('litrpg', 'soak100l-item'),
      inventory: [{ id: 'sword', name: 'Worn Iron Shortsword', quantity: 1, rarity: 'Common' as const }],
    } as GameState;
    const raw = "The worn leather of their bow's grip settles into Worn Iron Shortsword's palm. Jax waited.";
    expect(writerDraftProblems(raw, draftCheck(state, 'Look around')).join(' ')).toMatch(/item|palm|person/i);
    const sealed = sealPostWriterProse(state, raw, 'Look around').prose;
    expect(sealed).not.toMatch(/Worn Iron Shortsword's palm/);
    expect(sealed).toMatch(/Jax's palm/);
  });
});

describe('2 — mechanical truth is sealed, not only hinted', () => {
  it('an unspent point, a horseshoe, and forged-steel praise leave the sealed page', async () => {
    const prior = {
      ...baseState('litrpg', 'soak100l-mech'),
      character: { ...baseState('litrpg', 'soak100l-mech').character, hp: 31, maxHp: 31, attributes: { ...baseState('litrpg', 'soak100l-mech').character.attributes, CON: 14 } },
    } as GameState;
    const state = { ...prior, completedEvent: buildCompletedEventPacket(prior, 'Look around', { priorState: prior }) } as GameState;
    const spent = 'They pushed them into Constitution. The HP total ticked up. Jax waited.';
    expect(writerDraftProblems(spent, draftCheck(state, 'Look around', 'No stat point was spent.', prior)).join(' ')).toMatch(/mechanical|Constitution|stat/i);
    expect(sealPostWriterProse(state, spent, 'Look around').prose).not.toMatch(/Constitution|HP total ticked up/);

    const craft = {
      ...baseState('rpg', 'soak100l-craft'),
      currentLocation: 'Ash Hall',
      completedEvent: buildCompletedEventPacket(baseState('rpg', 'soak100l-craft'), 'Look around', { priorState: baseState('rpg', 'soak100l-craft') }),
    } as GameState;
    const shoe = 'Jax worked it into a rough horseshoe. Dara said, "You\'ve got the touch for it."';
    const knife = 'Jax offered the knife they\'d forged. Kellan said, "I saw you hammer it. It\'s sharp."';
    const steel = 'Lisle said, "I can vouch for that steel." The hall stayed quiet.';
    expect(writerDraftProblems(shoe, draftCheck(craft, 'Look around', 'No item was made.', craft)).join(' ')).toMatch(/mechanical|horseshoe|forge|craft/i);
    expect(sealPostWriterProse(craft, shoe, 'Look around').prose).not.toMatch(/horseshoe|got the touch/i);
    expect(sealPostWriterProse(craft, knife, 'Look around').prose).not.toMatch(/hammer it|forged/i);
    expect(sealPostWriterProse(craft, steel, 'Look around').prose).not.toMatch(/vouch for that steel/i);
    const turn = await runWriterTurnWithFightRetry({
      firstRaw: spent,
      packet: state.completedEvent!,
      check: draftCheck(state, 'Look around', 'No stat point was spent.', prior),
      rewrite: async () => '',
      repair: async () => '',
    });
    expect(turn.prose).not.toMatch(/Constitution|HP total ticked up/);
    expect(turn.prose).not.toBe(STORYTELLER_RETRY_MESSAGE);
  });
});

describe('3 — a downed foe cannot hit, and a flee stays the player\'s escape', () => {
  it('victory does not append a hit after the foe is down', () => {
    const fact = engineResultFact([
      'Fight: You attack the Sleepless Bell-Warden and hit for 6.',
      'Fight: The Sleepless Bell-Warden attacks you and hits you for 3.',
      'Fight: VICTORY vs Sleepless Bell-Warden in 2 rounds. The fight is over: Sleepless Bell-Warden is down and cannot fight on.',
    ]);
    const state = {
      ...baseState('dnd', 'soak100l-hit'),
      engineMode: 'dnd' as const,
      turn: 95,
      sceneFacts: {
        crowd: 'none',
        noise: 'quiet',
        present: [],
        props: [],
        lastBeat: '',
        updatedTurn: 95,
        lastKill: { name: 'Sleepless Bell-Warden', outcome: 'victory' as const, turn: 95, remains: true },
      },
      completedEvent: buildCompletedEventPacket(
        {
          ...baseState('dnd', 'soak100l-hit'),
          engineMode: 'dnd' as const,
          turn: 95,
          sceneFacts: {
            crowd: 'none',
            noise: 'quiet',
            present: [],
            props: [],
            lastBeat: '',
            updatedTurn: 95,
            lastKill: { name: 'Sleepless Bell-Warden', outcome: 'victory' as const, turn: 95, remains: true },
          },
        } as GameState,
        'Press the attack',
        { engineResult: fact },
      ),
    } as GameState;
    const told = 'Jax drove the warden down beside the bell. The Sleepless Bell-Warden did not get up.';
    const out = withMissingFightFacts(state, told, { who: 'Jax', him: 'them' });
    expect(out).not.toMatch(/hit them/);
    expect(sealPostWriterProse(state, `${told} Sleepless Bell-Warden hit them.`, 'Press the attack').prose).not.toMatch(/hit them/);
  });

  it('a successful flee cannot lunge or send the foe running', () => {
    const state = baseState('dnd', 'soak100l-flee');
    const raw = 'Jax lunged at Coach Road Rider, who turned and ran. The road opened ahead.';
    expect(writerDraftProblems(raw, draftCheck(state, 'Try to flee', 'Jax fled. Outcome: escaped.')).join(' ')).toMatch(/flee|lunged|ran/i);
    const sealed = sealPostWriterProse(state, raw, 'Try to flee').prose;
    expect(sealed).not.toMatch(/lunged|turned and ran/i);
  });
});

describe('4 — talk, read, labels, and travel stay grounded', () => {
  it('a choice label, an empty promise, a blank Read, and a reversed walk fail and seal clean', async () => {
    const state = baseState('dnd', 'soak100l-talk');
    const label = 'Faye Hart said, "Talk to Faye." The inn stayed quiet.';
    expect(writerDraftProblems(label, draftCheck(state, 'Talk to Faye Hart')).join(' ')).toMatch(/label|Talk to|quote|answer/i);
    expect(sealPostWriterProse(state, label, 'Talk to Faye Hart').prose).not.toMatch(/Talk to Faye/);

    const promise = 'Faye Hart said, "I\'ll tell you what I know," and looked away. The fire held.';
    expect(writerDraftProblems(promise, draftCheck(state, 'Talk to Faye Hart')).join(' ')).toMatch(/answer|promise|tell|talk|quote/i);
    const sealedTalk = sealPostWriterProse(state, promise, 'Talk to Faye Hart').prose;
    expect(sealedTalk).toMatch(/Lowgate|said/i);

    const read = 'Faye Hart stood by the bar and said nothing new. The room stayed ordinary.';
    expect(writerDraftProblems(read, draftCheck({ ...state, lastCheckResult: { label: 'Insight', d20s: [16], kept: 16, advState: 'normal', mods: [], total: 16, dc: 10, outcome: 'success' } }, 'Read Faye Hart', 'Insight succeeded.')).join(' ')).toMatch(/read|tell|insight/i);
    const sealedRead = sealPostWriterProse({ ...state, lastCheckResult: { label: 'Insight', d20s: [16], kept: 16, advState: 'normal', mods: [], total: 16, dc: 10, outcome: 'success' } }, read, 'Read Faye Hart').prose;
    expect(sealedRead).toMatch(/Faye Hart|read/i);
    expect(sealedRead).not.toMatch(/showed a clear tell/i);

    const stayed = {
      ...baseState('litrpg', 'soak100l-travel'),
      currentLocation: 'the back streets',
      previousLocationSheet: { name: 'Spire Gate Plaza' },
      circling: { stale: {}, lastProgressTurn: 49, prevPlace: 'Spire Gate Plaza', lastLocation: 'the back streets', movedTurn: 40 },
      turn: 49,
    } as GameState;
    const away = 'Jax walked away from the busy Spire Gate Plaza. The lane stayed narrow.';
    expect(writerDraftProblems(away, draftCheck(stayed, 'Look around')).join(' ')).toMatch(/travel|left|direction|away/i);
    expect(sealPostWriterProse(stayed, away, 'Look around').prose).not.toMatch(/walked away from the busy Spire Gate Plaza/);

    const road = {
      ...stayed,
      turn: 60,
      currentLocation: 'Floor 1 Antechamber',
      previousLocationSheet: { name: 'the road' },
      circling: { stale: {}, lastProgressTurn: 60, prevPlace: 'the road', lastLocation: 'Floor 1 Antechamber', movedTurn: 60 },
    } as GameState;
    const out = 'Jax walked the last stretch out of Floor 1 Antechamber. The hall stayed dark.';
    expect(writerDraftProblems(out, draftCheck(road, 'Walk on', 'Arrived at Floor 1 Antechamber.')).join(' ')).toMatch(/Antechamber|travel|out of|direction/i);
    expect(sealPostWriterProse(road, out, 'Walk on').prose).not.toMatch(/out of Floor 1 Antechamber/);
  });
});
