import { describe, expect, it } from 'vitest';
import { compileRefEnum, formatWriterFacingEvent } from './completedEventPacket';
import { resolvePlace } from './places';
import { prepareWriterInputWithTownsfolk, seedTownsfolkHere, townsfolkWriterLines } from './townsfolk';
import type { GameState, NpcMemory, PlaceRecord } from './types';

/** D-107: only a place with a record gets townsfolk. Midnight Well has none unless a test adds it. */
const INN: PlaceRecord = { id: 'place_greyhollow-inn', name: 'Greyhollow Inn' };
const WELL: PlaceRecord = { id: 'place_midnight-well', name: 'Midnight Well' };

const ALDOUS: NpcMemory = {
  npcId: 'ck-aldous',
  npcName: 'Father Aldous',
  disposition: 'neutral',
  facts: ['Bible roster: quest-patron'],
  lastSeenTurn: 0,
  location: 'Midnight Well',
};

function state(over: Partial<GameState> = {}): GameState {
  return {
    turn: 3,
    currentLocation: 'Midnight Well',
    campaignBibleId: 'cursed-keep',
    npcMemories: [ALDOUS],
    places: [INN],
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: {},
    inventory: [],
    log: [],
    ...over,
  } as unknown as GameState;
}

/** Opening place (no record, so nobody) seen once, then the player walks to the inn. */
function atInn(): GameState {
  const opened = seedTownsfolkHere(state());
  return seedTownsfolkHere({ ...opened, turn: 5, currentLocation: 'Greyhollow Inn' });
}

describe('townsfolk', () => {
  it('the opening place gets its townsfolk from the first scene (D-109)', () => {
    const seeded = seedTownsfolkHere(state({ places: [WELL, INN] }));
    const town = seeded.npcMemories!.filter((m) => m.sheet);
    expect(town.length).toBeGreaterThanOrEqual(1);
    for (const m of town) expect(m.location).toBe('Midnight Well');
    expect(resolvePlace(seeded.places, 'Midnight Well')?.townsfolkSeeded).toBe(true);
  });

  it('an alone opening stays quiet for its first stay and fills on the first return (D-109)', () => {
    const alone = state({
      places: [WELL, INN],
      openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true, aloneArrival: true },
      circling: { stale: {}, lastProgressTurn: 3, openingPlace: 'Midnight Well', lastLocation: 'Midnight Well' },
    } as Partial<GameState>);
    expect(seedTownsfolkHere(alone)).toEqual(alone);
    const back = seedTownsfolkHere({ ...alone, turn: 9, circling: { ...alone.circling!, movedTurn: 9 } });
    expect(back.npcMemories!.filter((m) => m.sheet && m.location === 'Midnight Well').length).toBeGreaterThanOrEqual(1);
    expect(resolvePlace(back.places, 'Midnight Well')?.townsfolkSeeded).toBe(true);
  });

  it('a new place gets its people once, each with a sheet, saved at that place', () => {
    const inn = atInn();
    const town = inn.npcMemories!.filter((m) => m.sheet);
    expect(town.length).toBeGreaterThanOrEqual(1);
    expect(town.length).toBeLessThanOrEqual(3);
    for (const m of town) {
      expect(m.location).toBe('Greyhollow Inn');
      expect(m.met).toBe(false);
      expect(m.sheet!.job).toBeTruthy();
      expect(m.npcName).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
    }
    expect(seedTownsfolkHere({ ...inn, turn: 6 })).toEqual({ ...inn, turn: 6 });
  });

  it('coming back finds the same people with the same sheets', () => {
    const inn = atInn();
    const people = inn.npcMemories!.filter((m) => m.sheet);
    const away = seedTownsfolkHere({ ...inn, turn: 7, currentLocation: 'Back streets' });
    const back = seedTownsfolkHere({ ...away, turn: 9, currentLocation: 'Greyhollow Inn' });
    const again = back.npcMemories!.filter((m) => m.location === 'Greyhollow Inn');
    expect(again).toEqual(people);
    expect(townsfolkWriterLines(back, compileRefEnum(back))).toHaveLength(people.length);
  });

  it('the same place, campaign, and seed always makes the same people', () => {
    const a = atInn();
    const b = atInn();
    expect(a.npcMemories).toEqual(b.npcMemories);
  });

  it('different game seeds mint different townsfolk at the same place', () => {
    const openA = seedTownsfolkHere(state({ seed: 'town-seed-a' }));
    const openB = seedTownsfolkHere(state({ seed: 'town-seed-b' }));
    const a = seedTownsfolkHere({
      ...openA,
      seed: 'town-seed-a',
      turn: 5,
      currentLocation: 'Greyhollow Inn',
    });
    const b = seedTownsfolkHere({
      ...openB,
      seed: 'town-seed-b',
      turn: 5,
      currentLocation: 'Greyhollow Inn',
    });
    const namesA = a
      .npcMemories!.filter((m) => m.sheet)
      .map((m) => m.npcName)
      .sort()
      .join('|');
    const namesB = b
      .npcMemories!.filter((m) => m.sheet)
      .map((m) => m.npcName)
      .sort()
      .join('|');
    expect(namesA.length).toBeGreaterThan(0);
    expect(namesB.length).toBeGreaterThan(0);
    expect(namesA).not.toBe(namesB);
  });

  it('townsfolk are in the REF ENUM as people', () => {
    const inn = atInn();
    const refs = compileRefEnum(inn);
    for (const m of inn.npcMemories!.filter((x) => x.sheet)) {
      expect(refs.some((r) => r.display === m.npcName && r.klass === 'person')).toBe(true);
    }
  });

  it('roster people are untouched and never get a sheet', () => {
    const inn = atInn();
    expect(inn.npcMemories!.find((m) => m.npcId === 'ck-aldous')).toEqual(ALDOUS);
  });

  it('no seeding in a fight or partway along a road; the place fills later', () => {
    const opened = seedTownsfolkHere(state());
    const fight = seedTownsfolkHere({
      ...opened,
      currentLocation: 'Greyhollow Inn',
      activeEncounter: { name: 'Keep Wraith' } as GameState['activeEncounter'],
    });
    expect(fight.npcMemories).toEqual([ALDOUS]);
    expect(resolvePlace(fight.places, 'Greyhollow Inn')?.townsfolkSeeded).toBeFalsy();
    const road = seedTownsfolkHere({
      ...opened,
      currentLocation: 'Back streets',
      journey: { legsDone: 1, legsTotal: 3 } as GameState['journey'],
    });
    expect(road.npcMemories).toEqual([ALDOUS]);
  });

  it('the writer is given their sheet line, never the secret', () => {
    const opened = seedTownsfolkHere(state());
    const walked = { ...opened, turn: 5, currentLocation: 'Greyhollow Inn' } as GameState;
    const prepared = prepareWriterInputWithTownsfolk(walked, 'Look around');
    const people = prepared.state.npcMemories!.filter((m) => m.sheet);
    expect(people.length).toBeGreaterThanOrEqual(1);
    expect(people.length).toBeLessThanOrEqual(3);
    expect(prepared.packet.townsfolk).toHaveLength(people.length);
    expect(prepared.state.completedEvent).toBe(prepared.packet);
    expect(prepared.writerFacing).toBe(formatWriterFacingEvent(prepared.packet));
    for (const m of people) {
      const tok = prepared.packet.refEnum!.find((r) => r.display === m.npcName)!.tok;
      expect(prepared.writerFacing).toContain(`@${tok} ${m.npcName} (${m.sheet!.job})`);
      if (m.sheet!.secret) expect(prepared.writerFacing).not.toContain(m.sheet!.secret);
    }
  });

  it('each sheet line carries that person’s own token, and nobody without a token is listed', () => {
    const inn = atInn();
    const refs = compileRefEnum(inn);
    const lines = townsfolkWriterLines(inn, refs);
    for (const m of inn.npcMemories!.filter((x) => x.sheet)) {
      const tok = refs.find((r) => r.display === m.npcName)!.tok;
      expect(lines.filter((l) => l.startsWith(`@${tok} `))).toEqual([expect.stringContaining(m.npcName)]);
    }
    const names = new Set(inn.npcMemories!.filter((m) => m.sheet).map((m) => m.npcName));
    expect(townsfolkWriterLines(inn, refs.filter((r) => !names.has(r.display)))).toEqual([]);
  });

  it('a place with no townsfolk leaves the packet as it was', () => {
    const prepared = prepareWriterInputWithTownsfolk(state(), 'Look around');
    expect(prepared.packet.townsfolk).toBeUndefined();
    expect(prepared.writerFacing).not.toContain('PEOPLE HERE');
  });
});
