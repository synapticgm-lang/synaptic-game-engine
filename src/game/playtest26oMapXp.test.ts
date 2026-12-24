import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { summonedPact } from '@/data/campaigns/summonedPact';
import { isInteriorPlace, INTERIOR_MAP_BLUEPRINT, STREET_MAP_BLUEPRINT } from './placeAuthority';
import {
  buildLocalAreaMap,
  resolvePlayAreaMap,
  shortBuildingTitle,
  shortRoomLabel,
} from './mapEngine';
import {
  mergeHubLandmarks,
  seedOutdoorHubPlaces,
  hubLandmarkNames,
  SUMMONED_PACT_HUBS,
} from './outdoorHubs';
import { applySandboxXpAwards, isLookAroundAction, SANDBOX_XP } from './sandboxXp';
import { hidesPart, rollSystemHousing } from './systemHousing';
import { reconcileXpStatusLines } from './systemLog';
import { emptyWorldLedger } from './worldSim';

const BURNT_HUSK = 'alone in a burnt husk that still has a shape';

describe('26o map — burnt husk interior + hub pins', () => {
  it('classifies burnt husk essay as interior', () => {
    expect(isInteriorPlace(BURNT_HUSK)).toBe(true);
    const map = resolvePlayAreaMap(null, BURNT_HUSK, [], undefined, 'husk-seed');
    expect(map?.blueprintId).toBe(INTERIOR_MAP_BLUEPRINT);
    expect(map?.blueprintId).not.toBe(STREET_MAP_BLUEPRINT);
    expect(map?.dungeonName).toMatch(/ruin|husk|building/i);
    expect(map?.dungeonName.length ?? 99).toBeLessThanOrEqual(44);
    const here = map?.nodes.find((n) => n.id === map.currentNodeId);
    expect(here?.name.length ?? 99).toBeLessThanOrEqual(28);
    expect(here?.name).not.toMatch(/alone in a burnt husk/i);
  });

  it('short labels truncate essay locations', () => {
    expect(shortBuildingTitle(BURNT_HUSK)).toMatch(/damaged ruin/i);
    expect(shortRoomLabel(BURNT_HUSK)).toBe('Entry');
  });

  it('seeds SP hubs into places and street map landmarks', () => {
    const places = seedOutdoorHubPlaces([], summonedPact);
    expect(places.length).toBeGreaterThanOrEqual(SUMMONED_PACT_HUBS.length);
    const state = {
      campaignBibleId: 'summoned-pact' as const,
      places,
    };
    expect(hubLandmarkNames(state).length).toBeGreaterThanOrEqual(6);
    const landmarks = mergeHubLandmarks([], state, 'Valespire Street');
    expect(landmarks.some((n) => /lowmarket/i.test(n))).toBe(true);
    expect(landmarks.some((n) => /cathedral close/i.test(n))).toBe(true);

    const street = buildLocalAreaMap('Valespire Street', landmarks, undefined, {
      visitedLandmarkNames: [],
    });
    expect(street.blueprintId).toBe(STREET_MAP_BLUEPRINT);
    expect(street.nodes.length).toBeGreaterThan(1);
    expect(street.visitedNodeIds).toEqual(['local_0']);
    expect(street.nodes.some((n) => /lowmarket/i.test(n.name))).toBe(true);
  });
});

describe('26o XP — reasons + look-around suppress', () => {
  it('isLookAroundAction catches playtest look verbs', () => {
    expect(isLookAroundAction('Have a look around the area whats near by')).toBe(true);
    expect(isLookAroundAction('Looking around the outside of the building')).toBe(true);
    expect(isLookAroundAction('explore-the-cell')).toBe(true);
    expect(isLookAroundAction('Explore my cell')).toBe(true);
    expect(isLookAroundAction('Inspect the room')).toBe(true);
    expect(isLookAroundAction('Inspect the cell')).toBe(true);
    expect(isLookAroundAction('Get your bearings')).toBe(true);
    expect(isLookAroundAction('Travel toward Lowmarket')).toBe(false);
    expect(isLookAroundAction('Examine the notice slate')).toBe(false);
  });

  it('strips bare GM XP; keeps reasoned code notes', () => {
    expect(
      reconcileXpStatusLines(['XP Gained: 10', 'Loot: ash'], [
        'XP Gained: 10 (quest progress: Get your bearings)',
      ])
    ).toEqual(['Loot: ash', 'XP Gained: 10 (quest progress: Get your bearings)']);
    expect(reconcileXpStatusLines(['XP Gained: 15'], [])).toEqual([]);
  });

  it('look-around does not award quest-tick or invent discover XP', () => {
    const before = [
      {
        id: 'sp-quest-1',
        name: "The Circle's Price",
        description: 'Bearings',
        status: 'active' as const,
        type: 'main' as const,
        revealed: true,
        objectives: [
          {
            id: 'a',
            description: 'Get your bearings in this ruin',
            completed: false,
          },
        ],
      },
    ];
    const after = [
      {
        ...before[0],
        objectives: [{ ...before[0].objectives[0], completed: true }],
      },
    ];
    const state = {
      ...createInitialState('Act3', 'litrpg'),
      campaignBibleId: 'summoned-pact',
      places: seedOutdoorHubPlaces([], summonedPact),
      sandboxAwardKeys: [] as string[],
      worldLedger: emptyWorldLedger(),
      currentLocation: BURNT_HUSK,
    };
    const look = applySandboxXpAwards(state, {
      playerAction: 'Have a look around the area whats near by',
      locationName: BURNT_HUSK,
      previousLocationName: BURNT_HUSK,
      questsBefore: before,
      questsAfter: after,
      events: [],
      turn: 16,
    });
    // 28a — no quest-step XP for a bearings tick (the turn-5 "First Steps" achievement may still pay).
    expect(look.notes.some((n) => /quest step/i.test(n))).toBe(false);
  });

  it('explore-the-cell / bearings tick awards no quest-tick XP', () => {
    const before = [
      {
        id: 'sp-quest-1',
        name: "The Circle's Price",
        description: 'Bearings',
        status: 'active' as const,
        type: 'main' as const,
        revealed: true,
        objectives: [
          {
            id: 'a',
            description: 'Get your bearings in this arrival (floor, cell, )',
            completed: false,
          },
        ],
      },
    ];
    const after = [
      {
        ...before[0],
        objectives: [{ ...before[0].objectives[0], completed: true }],
      },
    ];
    const state = {
      ...createInitialState('Jax', 'litrpg'),
      campaignBibleId: 'summoned-pact',
      places: [],
      sandboxAwardKeys: [] as string[],
      worldLedger: emptyWorldLedger(),
      currentLocation: 'iron-bar cell',
    };
    const explore = applySandboxXpAwards(state, {
      playerAction: 'explore-the-cell',
      locationName: 'iron-bar cell',
      previousLocationName: 'iron-bar cell',
      questsBefore: before,
      questsAfter: after,
      events: [],
      turn: 3,
    });
    expect(explore.xp).toBe(0);
    expect(explore.notes).toEqual([]);

    const typedHello = applySandboxXpAwards(state, {
      playerAction: 'hello',
      locationName: 'iron-bar cell',
      previousLocationName: 'iron-bar cell',
      questsBefore: before,
      questsAfter: after,
      events: [],
      turn: 3,
    });
    expect(typedHello.xp).toBe(0);
    expect(typedHello.notes).toEqual([]);
  });

  it('a hub pays discover XP once only when a quest or a discovery check earns the place', () => {
    // hubxp-0 rolls private_window (experience on). hubxp-1 rolls leftover_pocket, which still pays and hides the line.
    const shown = 'hubxp-0';
    const hidden = 'hubxp-1';
    expect(rollSystemHousing(shown).housing).toBe('private_window');
    expect(hidesPart(rollSystemHousing(shown), 'experience')).toBe(false);
    expect(rollSystemHousing(hidden).housing).toBe('leftover_pocket');
    expect(hidesPart(rollSystemHousing(hidden), 'experience')).toBe(true);

    const quests = [
      {
        id: 'bearings',
        name: 'Bearings',
        description: 'The road',
        status: 'active' as const,
        type: 'main' as const,
        revealed: true,
        objectives: [{ id: 'a', description: 'Reach Lowmarket', completed: false }],
      },
    ];
    const arrive = (
      seed: string,
      over: { quests?: typeof quests; discovery?: boolean; keys?: string[]; places?: ReturnType<typeof seedOutdoorHubPlaces> } = {},
    ) => {
      const state = {
        ...createInitialState('Act3', 'litrpg', undefined, seed),
        campaignBibleId: 'summoned-pact',
        places: over.places ?? seedOutdoorHubPlaces([], summonedPact),
        sandboxAwardKeys: over.keys ?? [],
        worldLedger: emptyWorldLedger(),
        currentLocation: BURNT_HUSK,
      };
      return applySandboxXpAwards(state, {
        playerAction: 'Travel toward Lowmarket',
        locationName: 'Lowmarket',
        previousLocationName: over.keys ? 'Lowmarket' : BURNT_HUSK,
        questsBefore: over.quests ?? [],
        questsAfter: over.quests ?? [],
        events: [],
        turn: over.keys ? 5 : 3,
        ...(over.discovery === undefined ? {} : { discoveryCheckSucceeded: over.discovery }),
      });
    };

    for (const seed of [shown, hidden]) {
      const unearned = arrive(seed);
      expect(unearned.xp).toBe(0);
      expect(unearned.notes.some((n) => /reached Lowmarket/i.test(n))).toBe(false);
      expect((unearned.places ?? []).some((p) => /lowmarket/i.test(p.name))).toBe(true);

      const missed = arrive(seed, { discovery: false });
      expect(missed.xp).toBe(0);

      const earned = arrive(seed, { quests });
      expect(earned.xp).toBe(SANDBOX_XP.discoverHub);
      expect(earned.notes.some((n) => /reached Lowmarket/i.test(n))).toBe(seed === shown);
      const again = arrive(seed, { quests, keys: earned.awardKeys, places: earned.places });
      expect(again.xp).toBe(0);

      const found = arrive(seed, { discovery: true });
      expect(found.xp).toBe(SANDBOX_XP.discoverHub);
      expect(found.notes.some((n) => /reached Lowmarket/i.test(n))).toBe(seed === shown);
      const foundAgain = arrive(seed, { discovery: true, keys: found.awardKeys, places: found.places });
      expect(foundAgain.xp).toBe(0);
    }
  });
});
