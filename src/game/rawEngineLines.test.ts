/**
 * fixV — raw header / status / X-in-Y place lines must not become the book.
 * Structural: place ownership + ENGINE RESULT, not one seed's prose.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { buildCompletedEventPacket, formatWriterFacingEvent } from './completedEventPacket';
import {
  applyGraphExitTravel,
  buildLocalAreaMap,
  dungeonHereLabel,
  resolvePlayAreaMap,
} from './mapEngine';
import { writerEngineResult, writerTravelFact } from './travelJourney';

const OPENING = 'Dapplehaven Court';
const HUB = 'The Sump Court';

describe('fixV raw engine lines are not story', () => {
  it('street-map Travel toward a hub pin does not nest HERE as Parent — Hub', () => {
    const street = buildLocalAreaMap(OPENING, [HUB], undefined, {
      visitedLandmarkNames: [],
    });
    expect(street.nodes.some((n) => n.name === HUB)).toBe(true);
    const state = {
      ...createInitialState(),
      currentLocation: OPENING,
      activeDungeon: street,
      campaignBibleId: 'summoned-pact',
    };
    const next = applyGraphExitTravel(state, `Travel toward ${HUB}`);
    expect(next.currentLocation).toBe(OPENING);
    expect(next.currentLocation).not.toContain('—');
    expect(next.activeDungeon).toBe(street);
  });

  it('interior floor plans do not harvest hub place names as rooms', () => {
    const map = resolvePlayAreaMap(null, OPENING, [HUB, 'Antechamber'], undefined, 'fixv-interior');
    expect(map).toBeTruthy();
    const names = (map?.nodes ?? []).map((n) => n.name.toLowerCase());
    expect(names.some((n) => n.includes('sump'))).toBe(false);
    expect(names.some((n) => n.includes('antechamber') || n === 'antechamber')).toBe(true);
  });

  it('dungeonHereLabel stays for real floor-plan rooms only (helper still nests room keys)', () => {
    expect(dungeonHereLabel('Cathedral Undercroft', 'Corridor')).toBe(
      'Cathedral Undercroft — Corridor',
    );
  });

  it('writer packet locationLabel never paints Hub in Parent from a street nest', () => {
    const state = {
      ...createInitialState(),
      turn: 6,
      currentLocation: `${OPENING} — ${HUB}`,
      character: { ...createInitialState().character, name: 'Luca Doyle' },
      campaignBibleId: 'summoned-pact',
      activeDungeon: buildLocalAreaMap(OPENING, [HUB]),
      openingEstablishment: { complete: true, pending: [], answers: {} },
    };
    const packet = buildCompletedEventPacket(state, 'Search the area');
    const facing = formatWriterFacingEvent(packet);
    expect(facing).not.toMatch(/Sump Court in Dapplehaven/i);
    expect(facing).not.toMatch(/ · Luca Doyle/);
    expect(packet.location.toLowerCase()).not.toContain(' in ');
  });

  it('writerEngineResult drops Travel: road/time chrome instead of painting it as book', () => {
    const underway =
      'Travel: back streets between Brackcroft Road and Greyhollow Inn at a normal pace — leg 1 of 2 — +30 min, now afternoon; Greyhollow Inn still ahead.';
    const book = writerTravelFact(underway);
    expect(book).toMatch(/On the back streets toward Greyhollow Inn/i);
    expect(book).toMatch(/It is now afternoon/i);
    const engine = writerEngineResult(underway, 'Christiana Parker');
    expect(engine).not.toMatch(/On the back streets toward/i);
    expect(engine).not.toMatch(/It is now afternoon/i);
    expect(engine).not.toMatch(/^Travel:/i);
  });

  it('writerEngineResult still converts non-Travel dungeon receipts to book prose', () => {
    const plain = writerEngineResult('Dungeon room: Crypt, inside Keep.', 'Jax');
    expect(plain).toMatch(/stood in Crypt inside Keep/i);
  });
});
