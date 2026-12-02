/**
 * Brief 79 fault D2 — the 29y remembered-danger chip "Press the attack" is label-only
 * (`withRememberedThreatChip`), so the typed owner (`finalSceneOptionChips`, via
 * `commitOfferedTurn`) drops it. Back at a place with a parked threat, the bar must carry the
 * fight chip with a real fight action id, and that id must re-open the same foe's fight.
 */
import { describe, expect, it, vi, afterEach } from 'vitest';
import { createInitialState } from './defaults';
import { commitOfferedTurn } from './playTranscript';
import { resolveEngineFight } from './engineFight';
import { REMEMBERED_FIGHT_CHIP, placeThreatKey } from './placeThreats';
import type { ActiveEncounter, GameState } from './types';

const CHURCH = 'Greyhollow Church';
const FOE = 'Sleepless Bell-Warden';

function backAtChurch(): GameState {
  const s = createInitialState(undefined, 'dnd') as GameState;
  const foe: ActiveEncounter = {
    name: FOE, level: 2, hp: 12, maxHp: 30, armorClass: 13, strength: 14, dexterity: 10,
    constitution: 12, xpReward: 50, goldReward: 5, phase: 'engaged',
  };
  return {
    ...s,
    turn: 20,
    engineMode: 'dnd',
    campaignBibleId: 'cursed-keep',
    currentLocation: CHURCH,
    worldAtlas: null,
    activeEncounter: null,
    journey: null,
    quests: [],
    openingEstablishment: { ...s.openingEstablishment!, complete: true, pending: [], sceneWritten: true },
    sceneFacts: s.sceneFacts ? { ...s.sceneFacts, pendingEncounter: undefined } : s.sceneFacts,
    placeThreats: {
      [placeThreatKey(CHURCH)]: { place: CHURCH, encounter: foe, storedTurn: 18, parleyRefused: 0, lastOutcome: 'defeat' },
    },
    log: [
      { id: 'p1', role: 'player', content: 'Travel toward Greyhollow Church', timestamp: 1 },
      { id: 'g1', role: 'gm', content: 'You come back to Greyhollow Church.', timestamp: 2 },
    ] as GameState['log'],
  };
}

afterEach(() => vi.restoreAllMocks());

describe('brief 79 fault D2 — remembered danger is a typed chip', () => {
  it('must-fail-first: back at the church the bar carries Press the attack with a fight action id', () => {
    const committed = commitOfferedTurn({ ...backAtChurch(), offeredPad: null });
    const chip = (committed.offeredPad?.chips ?? []).find((c) => c.label === REMEMBERED_FIGHT_CHIP);
    expect(chip?.actionId).toBe(`fight:foe:${FOE}:attack`);
  });

  it('the fight action id re-opens the same foe through the engine fight', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const fight = resolveEngineFight(backAtChurch(), `fight:foe:${FOE}:attack`);
    expect(fight?.receipts.join(' ')).toMatch(/Sleepless Bell-Warden/);
  });
});
