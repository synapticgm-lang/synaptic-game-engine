/**
 * Brief 79 fault H — transitStuckLoop (Millstone Road s8100): after Make camp → wildlife → Deal with it, the journey
 * builder offers Walk on / Travel on / Keep lookout / Turn back and the 3-slot tabletop bar (`commitOfferedPad`)
 * cut Turn back, before and after `openFirstFightGate`. A journey must keep its way back on the bar.
 */
import { describe, expect, it } from 'vitest';
import { buildNewGameState, stampOpening } from './fateAutoplay';
import { commitOfferedPad } from './playTranscript';
import { placeExits } from './placeRegistry';
import { commitTravel, isJourneyUnderway, journeyPads } from './travelJourney';
import { openFirstFightGate } from './rules/firstFightChoice';
import type { GameState, LogEntry, TravelJourney } from './types';

function millstoneAfterDeal(): GameState {
  const { state } = buildNewGameState({ bibleId: 'millstone-road', characterName: 'Jax', seed: 8100, personality: 'chilled-gm', engineMode: 'dnd' });
  const opened = stampOpening(state);
  const line: LogEntry = { id: 'p', role: 'player', content: 'Look around', timestamp: 0, turn: 10 };
  let at: GameState = {
    ...opened,
    turn: 10,
    log: [...opened.log, line],
    openingEstablishment: { ...(opened.openingEstablishment ?? { pending: [], answers: {}, complete: false }), pending: [], complete: true, sceneWritten: true },
  };
  const ford = placeExits(at, at.currentLocation ?? '').find((e) => /ford camp/i.test(e))!;
  if (!/ford camp/i.test(at.currentLocation ?? '')) {
    at = commitTravel(at, `Travel toward ${ford}`).state;
    for (let i = 0; i < 16 && isJourneyUnderway(at); i++) at = commitTravel(at, 'Walk on').state;
  }
  const ridge = placeExits(at, at.currentLocation ?? '').find((e) => /ridge watch/i.test(e))!;
  at = commitTravel(at, `Travel toward ${ridge}`).state;
  let camped = commitTravel(at, 'Make camp');
  for (let i = 0; i < 40 && camped.event !== 'camp'; i++) {
    camped = commitTravel({ ...at, seed: `camp-${i}`, journey: { ...at.journey!, encounter: null } satisfies TravelJourney }, 'Make camp');
  }
  at = camped.state;
  const j = at.journey!;
  at = { ...at, journey: { ...j, encounter: { kind: 'wildlife', level: 1, stretch: j.legsDone || 1, dangerous: false, want: 'food and nothing more', distanceFt: 40 } } };
  const deal = journeyPads(at).find((p) => /^Deal with/.test(p))!;
  return commitTravel(at, deal).state;
}

describe('brief 79 fault H — the journey keeps Turn back on the bar', () => {
  it('must-fail-first: Millstone s8100 after the wildlife deal, with and without the first-fight gate', () => {
    const after = millstoneAfterDeal();
    expect(isJourneyUnderway(after)).toBe(true);
    const gated = openFirstFightGate(after, {
      name: 'Road Bandit', level: 1, hp: 11, maxHp: 11, armorClass: 12, strength: 11, dexterity: 12, constitution: 12, xpReward: 25, goldReward: 2,
    });
    for (const s of [after, gated]) {
      const ids = (commitOfferedPad({ ...s, offeredPad: null }).offeredPad?.chips ?? []).map((c) => c.actionId);
      expect(ids).toContain('journey:onward');
      expect(ids).toContain('journey:turn-back');
    }
  });
});
