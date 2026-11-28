/**
 * fixW — travel must move HERE; Turn back must face the origin in the packet.
 * Structural: commitTravel + movementFact / withMoveDestination, not one seed's prose.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import {
  applyGraphExitTravel,
  buildLocalAreaMap,
  resolvePlayAreaMap,
} from './mapEngine';
import { hubsForBibleId } from './outdoorHubs';
import { isStreetMap } from './placeAuthority';
import { buildCompletedEventPacket, movementFact } from './completedEventPacket';
import { commitTravel, travelOutcome, UNDERWAY_HERE } from './travelJourney';
import { recordCirclingTurn } from './choiceRanking';
import { withMoveDestination } from './writerTurn';
import type { GameState } from './types';

const BIBLE = 'salt-road-heist';
const ORIGIN = 'Fenwickfen Road';
const WAYSTATION = 'Salt Road Waystation';
const CAMP = 'Consul Caravan Camp';

function rpgAt(here: string, turn = 5): GameState {
  const s = createInitialState(undefined, 'rpg', undefined, `fixw-${turn}`) as GameState;
  const hubs = hubsForBibleId(BIBLE).map((h) => h.name);
  const map = resolvePlayAreaMap(null, here, hubs, undefined, `fixw-${turn}`, {
    visitedLandmarkNames: [],
    allowInterior: true,
  });
  return {
    ...s,
    campaignBibleId: BIBLE,
    currentLocation: here,
    turn,
    activeEncounter: null,
    journey: null,
    worldAtlas: null,
    openingEstablishment: { complete: true, pending: [], answers: {} },
    activeDungeon: map,
    circling: { stale: {}, lastLocation: here, lastProgressTurn: turn },
  };
}

function afterTravel(state: GameState, input: string): {
  state: GameState;
  commit: ReturnType<typeof commitTravel>;
  packet: ReturnType<typeof buildCompletedEventPacket>;
} {
  const before = state;
  const graph = applyGraphExitTravel(state, input);
  const graphMoved = graph.currentLocation !== state.currentLocation;
  const commit = graphMoved
    ? {
        state: graph as GameState,
        handled: true,
        arrived: true,
        outcome: 'arrived' as const,
        receipt: `Travel: graph to ${graph.currentLocation}`,
      }
    : commitTravel(state, input);
  const moved = commit.state;
  const circled = recordCirclingTurn(moved, input, commit.receipt ? [commit.receipt] : [], before);
  const packet = buildCompletedEventPacket(circled, input, {
    engineResult: commit.receipt,
    travel: travelOutcome(
      graphMoved ? null : commit,
      before.currentLocation ?? '',
      circled
    ),
  });
  return { state: circled, commit, packet };
}

describe('fixW travel moves the party; Turn back goes back', () => {
  it('Travel toward a hub from a street HERE does not nest Parent — Hub', () => {
    const start = rpgAt(ORIGIN, 6);
    expect(isStreetMap(start.activeDungeon)).toBe(true);
    const { state, commit } = afterTravel(start, `Travel toward ${WAYSTATION}`);
    expect(commit.handled).toBe(true);
    expect(state.currentLocation).not.toContain('—');
    // One-step arrive or first leg of a multi-leg trip — never a Parent — Hub nest.
    const here = (state.currentLocation ?? '').toLowerCase();
    expect(
      here === WAYSTATION.toLowerCase()
      || here === UNDERWAY_HERE.toLowerCase()
      || here.includes('road between')
    ).toBe(true);
  });

  it('Travel toward the next hub from the waystation moves HERE (no stuck reprint state)', () => {
    const atWay = {
      ...rpgAt(WAYSTATION, 7),
      // Live fault shape: nested street HERE left the party stuck.
      currentLocation: `${ORIGIN} — ${WAYSTATION}`,
      circling: {
        stale: {},
        lastLocation: `${ORIGIN} — ${WAYSTATION}`,
        lastProgressTurn: 6,
      },
    };
    const { state, commit, packet } = afterTravel(atWay, `Travel toward ${CAMP}`);
    expect(commit.handled, `receipt=${commit.receipt}`).toBe(true);
    expect(commit.outcome).not.toBe('unchanged');
    expect(state.currentLocation).not.toBe(atWay.currentLocation);
    expect(packet.outcome === 'arrived' || packet.outcome === 'set out').toBe(true);
    const move = movementFact(state, `Travel toward ${CAMP}`);
    expect(move).toMatch(/Moved this turn/i);
    expect(move).not.toMatch(/No move this turn/i);
  });

  it('Turn back mid-trip arrives at origin and the packet / stamp face the origin', () => {
    const start = rpgAt(ORIGIN, 4);
    const out = afterTravel(start, `Travel toward ${CAMP}`);
    expect(out.state.journey || out.state.currentLocation === UNDERWAY_HERE || isRoadish(out.state)).toBeTruthy();
    const underway = {
      ...out.state,
      journey: out.state.journey
        ? { ...out.state.journey, encounter: null }
        : {
            from: ORIGIN,
            to: CAMP,
            ground: 'Back streets',
            terrain: 'streets' as const,
            legsTotal: 2,
            legsDone: 1,
            hoursPerLeg: 0.5,
            startedTurn: 4,
            areaTier: 1,
            haunted: false,
            quietStretches: 0,
            day: 1,
            hoursSinceCheck: 0,
          },
      currentLocation: UNDERWAY_HERE,
      turn: 5,
    };
    const back = afterTravel(underway, `Turn back toward ${ORIGIN}`);
    expect(back.commit.arrived).toBe(true);
    expect(back.state.currentLocation?.toLowerCase()).toBe(ORIGIN.toLowerCase());
    expect(back.packet.outcome).toBe('arrived');
    const move = movementFact(back.state, `Turn back toward ${ORIGIN}`);
    expect(move).toMatch(/Moved this turn|Turned back this turn/i);
    expect(move.toLowerCase()).not.toContain(`toward ${CAMP.toLowerCase()}`);
    const stamped = withMoveDestination(
      back.state,
      'The lane stayed quiet under the morning light.'
    );
    expect(stamped.toLowerCase()).toContain(ORIGIN.toLowerCase());
    expect(stamped.toLowerCase()).not.toContain(`toward ${CAMP.toLowerCase()}`);
    expect(stamped.toLowerCase()).not.toContain(`headed toward ${CAMP.toLowerCase()}`);
  });

  it('Pursue at the journey origin while underway turns back to that place', () => {
    const underway: GameState = {
      ...rpgAt(ORIGIN, 6),
      currentLocation: UNDERWAY_HERE,
      journey: {
        from: ORIGIN,
        to: CAMP,
        ground: 'Back streets',
        terrain: 'streets',
        legsTotal: 2,
        legsDone: 1,
        hoursPerLeg: 0.5,
        startedTurn: 5,
        areaTier: 1,
        haunted: false,
        quietStretches: 0,
        day: 1,
        hoursSinceCheck: 0,
        encounter: null,
      },
    };
    const { state, commit, packet } = afterTravel(
      underway,
      `Pursue Col at ${ORIGIN}`
    );
    expect(commit.handled).toBe(true);
    expect(state.currentLocation?.toLowerCase()).toBe(ORIGIN.toLowerCase());
    expect(packet.outcome).toBe('arrived');
    const move = movementFact(state, `Pursue Col at ${ORIGIN}`);
    expect(move.toLowerCase()).not.toContain(`toward ${CAMP.toLowerCase()}`);
  });
});

function isRoadish(state: GameState): boolean {
  const here = (state.currentLocation ?? '').toLowerCase();
  return here.includes('road between') || here === UNDERWAY_HERE.toLowerCase();
}
