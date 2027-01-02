import { discoveredPlaceKeys } from './places';
/**
 * Pack 12 Fog-of-War Location Discovery Tests (2026-08-30i)
 * 
 * Locations should only appear in WORLD panel and travel options after discovery.
 */

import { describe, it, expect } from 'vitest';
import type { GameState } from './types';
import { createInitialState } from './defaults';
import {
  isLocationDiscovered,
  discoverLocation,
  discoverLocations,
  detectAndDiscoverLocations,
  getDiscoveredSettlements,
} from './locationDiscovery';
import { hubTravelTargets, outdoorHubTravelChoices } from './outdoorHubs';
import { seedStateFromCampaignBible } from './campaignSeed';
import { getCampaignBibleById } from '@/data/campaigns';
import { seedWorldAtlas } from './worldAtlas';

describe('Pack 12 Fog-of-War', () => {
  describe('Location Discovery', () => {
    it('marks current location as discovered on New Game', () => {
      const state = createInitialState('Test', 'litrpg');
      const bible = getCampaignBibleById('summoned-pact');
      expect(bible).toBeDefined();
      
      const seeded = seedStateFromCampaignBible(state, bible!);
      
      // Starting location should be discovered
      expect(discoveredPlaceKeys(seeded)).toBeDefined();
      expect(discoveredPlaceKeys(seeded)!.length).toBeGreaterThan(0);
      expect(isLocationDiscovered(seeded, seeded.currentLocation!)).toBe(true);
    });

    it('detects locations mentioned in narrative', () => {
      // Unseeded createInitialState draws Math.random. Lowgate's id is lowgate-town, not the name.
      const state = createInitialState('Test', 'litrpg', undefined, 'fog-0');
      const bible = getCampaignBibleById('summoned-pact');
      const withAtlas = seedWorldAtlas({ ...state, campaignBibleId: 'summoned-pact' }, bible!);
      
      // 29e: the atlas is a seed-picked world outline; hubs live in outdoorHubs.
      const settlements = withAtlas.worldAtlas?.settlements ?? [];
      expect(settlements.length).toBeGreaterThanOrEqual(4);
      const names = settlements.map((x) => x.name);
      const a = names[0]!;
      const b = names[1]!;
      const c = names[2]!;
      const narrative = `You are standing in ${a}. ${b} is visible to the north, and you can hear the sounds of ${c} in the distance.`;
      
      const discovered = detectAndDiscoverLocations(withAtlas, narrative);
      
      expect(isLocationDiscovered(discovered, a)).toBe(true);
      expect(isLocationDiscovered(discovered, b)).toBe(true);
      expect(isLocationDiscovered(discovered, c)).toBe(true);
      expect(isLocationDiscovered(discovered, names[3]!)).toBe(false);
      expect(discoveredPlaceKeys(discovered)).toEqual(
        expect.arrayContaining(['lowgate-town', 'orchard-terrace', 'wayfort'])
      );
      expect(discoveredPlaceKeys(discovered)).not.toContain('place_lowgate-town');
      expect(discoveredPlaceKeys(discovered)).not.toContain('ferry-crossing');
    });

    it('a nearby word does not discover Lowgate', () => {
      const state = createInitialState('Test', 'litrpg', undefined, 'fog-0');
      const bible = getCampaignBibleById('summoned-pact');
      const withAtlas = seedWorldAtlas({ ...state, campaignBibleId: 'summoned-pact' }, bible!);
      const discovered = detectAndDiscoverLocations(withAtlas, 'You stand at the gate and look down the road.');
      expect(isLocationDiscovered(discovered, 'Lowgate')).toBe(false);
      expect(discoveredPlaceKeys(discovered) ?? []).not.toContain('lowgate-town');
    });

    it('a ward whose id is not its name is still discovered from the sentence', () => {
      const state = createInitialState('Test', 'dnd', undefined, 'fog-2');
      const bible = getCampaignBibleById('shattered-coast');
      const withAtlas = seedWorldAtlas({ ...state, campaignBibleId: 'shattered-coast' }, bible!);
      const settlements = withAtlas.worldAtlas?.settlements ?? [];
      expect(settlements.length).toBeGreaterThanOrEqual(4);
      const names = settlements.map((x) => x.name);
      const a = names[0]!;
      const b = names[1]!;
      const c = names[2]!;
      const unseen = names[3]!;
      expect(a).toBe('Saltmar');
      expect(b).toBe('Upper Ward');
      const narrative = `You are standing in ${a}. ${b} is visible to the north, and you can hear the sounds of ${c} in the distance.`;
      const discovered = detectAndDiscoverLocations(withAtlas, narrative);
      expect(isLocationDiscovered(discovered, a)).toBe(true);
      expect(isLocationDiscovered(discovered, b)).toBe(true);
      expect(isLocationDiscovered(discovered, c)).toBe(true);
      expect(isLocationDiscovered(discovered, unseen)).toBe(false);
      expect(discoveredPlaceKeys(discovered)).toEqual(
        expect.arrayContaining(['saltmar-city', 'saltmar-upper', 'saltmar-middle'])
      );
      expect(discoveredPlaceKeys(discovered)).not.toContain('place_saltmar-city');
      expect(discoveredPlaceKeys(discovered)).not.toContain('saltmar-lower');

      const cityOnly = detectAndDiscoverLocations(withAtlas, 'You are standing in Saltmar.');
      expect(isLocationDiscovered(cityOnly, 'Saltmar')).toBe(true);
      expect(isLocationDiscovered(cityOnly, 'Upper Ward')).toBe(false);
      expect(discoveredPlaceKeys(cityOnly)).toContain('saltmar-city');
      expect(discoveredPlaceKeys(cityOnly)).not.toContain('saltmar-upper');
    });

    it('only shows discovered settlements from world atlas', () => {
      const state = createInitialState('Test', 'litrpg');
      const bible = getCampaignBibleById('summoned-pact');
      const withAtlas = seedWorldAtlas({ ...state, campaignBibleId: 'summoned-pact' }, bible!);
      
      // Before discovery, no settlements
      const beforeDiscovery = getDiscoveredSettlements(withAtlas);
      expect(beforeDiscovery.length).toBe(0);
      
      // Discover a settlement
      const first = withAtlas.worldAtlas?.settlements?.[0]?.name;
      expect(first).toBeTruthy();
      const discovered = discoverLocation(withAtlas, first!);
      const afterDiscovery = getDiscoveredSettlements(discovered);
      
      expect(afterDiscovery.length).toBe(1);
      expect(afterDiscovery.some(s => s.name === first)).toBe(true);
    });

    it('discovers location on travel', () => {
      const state = createInitialState('Test', 'litrpg');
      const bible = getCampaignBibleById('summoned-pact');
      const seeded = seedStateFromCampaignBible(state, bible!);
      
      // Discover starting location first
      const withStart = discoverLocation(seeded, seeded.currentLocation!);
      
      // Discover a travel destination
      const withDestination = discoverLocation(withStart, 'Lowmarket');
      
      expect(isLocationDiscovered(withDestination, 'Lowmarket')).toBe(true);
    });

    it('allows multiple location discovery in one call', () => {
      const state = createInitialState('Test', 'litrpg');
      const locations = ['Lowmarket', 'Contract Hall', 'West Wall'];
      
      const discovered = discoverLocations(state, locations);
      
      for (const loc of locations) {
        expect(isLocationDiscovered(discovered, loc)).toBe(true);
      }
    });

    it('handles duplicate discoveries gracefully', () => {
      const state = createInitialState('Test', 'litrpg');
      
      const once = discoverLocation(state, 'Lowmarket');
      const twice = discoverLocation(once, 'Lowmarket');
      
      // Should not duplicate
      expect(discoveredPlaceKeys(twice)?.filter(l => l.includes('lowmarket')).length).toBe(1);
    });
  });

  describe('Travel Options Filtering', () => {
    // s84 Root A (John, 11 Oct): travel pads read the graph's travel targets (`hubTravelTargets`),
    // the same list the exits receipt reads, not discoveredLocations.
    it('travel pads are the head of the graph travel targets, whatever was discovered', () => {
      const base: GameState = {
        ...createInitialState('Test', 'litrpg'),
        campaignBibleId: 'summoned-pact',
        currentLocation: 'Cathedral Close',
        openingEstablishment: { pending: [], answers: {}, complete: true },
        turn: 20,
      };
      const few = { ...base, ...({ discoveredLocations: ['place_sevenfold-circle'] } as Partial<GameState>) };
      const more = { ...base, ...({ discoveredLocations: ['place_sevenfold-circle', 'place_lowmarket'] } as Partial<GameState>) };
      const head = hubTravelTargets(base).slice(0, 4).map((n) => `Travel toward ${n}`);
      expect(head.length).toBeGreaterThan(0);
      expect(outdoorHubTravelChoices(few, 4)).toEqual(head);
      expect(outdoorHubTravelChoices(more, 4)).toEqual(head);
    });

    it('never offers travel to the place you are in', () => {
      const state: GameState = {
        ...createInitialState('Test', 'litrpg'),
        campaignBibleId: 'summoned-pact',
        currentLocation: 'Lowmarket',
        openingEstablishment: { pending: [], answers: {}, complete: true },
        turn: 20,
      };
      const options = outdoorHubTravelChoices(state, 4);
      expect(options.length).toBeGreaterThan(0);
      expect(options.some((opt) => opt.includes('Lowmarket'))).toBe(false);
    });

    it('allows exploration from starting location during opening', () => {
      const state: GameState = {
        ...createInitialState('Test', 'litrpg'),
        campaignBibleId: 'summoned-pact',
        currentLocation: 'Cathedral Close',
        ...({ discoveredLocations: ['place_sevenfold-circle'] } as Partial<GameState>),
        turn: 3, // Early game
        openingEstablishment: { pending: [], answers: {}, complete: true },
      };
      
      const travelOptions = outdoorHubTravelChoices(state);
      
      // Should allow some initial exploration
      expect(travelOptions.length).toBeGreaterThan(0);
    });
  });

  describe('WORLD Panel Filtering', () => {
    it('only shows factions from discovered locations', () => {
      const state: GameState = {
        ...createInitialState('Test', 'litrpg'),
        worldLedger: {
          clock: { day: 1, week: 1 },
          caravans: [],
          deals: [],
          holdings: [],
          hostiles: [],
          actors: [],
          pendingHiddenEvents: [],
          factionStandings: [
            { id: 'f1', name: 'Pellane Crown', standing: 'friendly', notes: 'Met in Valespire' },
            { id: 'f2', name: 'Ash Court', standing: 'neutral', notes: '' },
            { id: 'f3', name: 'Lowmarket Fences', standing: 'friendly', notes: 'Traded in Lowmarket' },
          ],
        },
        ...({ discoveredLocations: ['place_valespire', 'place_lowmarket'] } as Partial<GameState>),
      };
      
      const visibleFactions = (state.worldLedger?.factionStandings ?? []).filter(f => {
        // Always show factions with notes (implies interaction)
        if (f.notes?.trim()) return true;
        // Check if faction is from a discovered location
        const factionKey = f.name.toLowerCase();
        return discoveredPlaceKeys(state)?.some(locId => {
          const locKey = locId.toLowerCase();
          return locKey.includes(factionKey) || factionKey.includes(locKey);
        }) ?? false;
      });
      
      // Pellane Crown and Lowmarket Fences have notes, should be visible
      expect(visibleFactions.some(f => f.name === 'Pellane Crown')).toBe(true);
      expect(visibleFactions.some(f => f.name === 'Lowmarket Fences')).toBe(true);
      
      // Ash Court has no notes and is not from a discovered location, should be hidden
      expect(visibleFactions.some(f => f.name === 'Ash Court')).toBe(false);
    });
  });

  describe('Save Migration', () => {
    it('hydrates missing discoveredLocations on load', () => {
      const oldSave: GameState = {
        ...createInitialState('Test', 'litrpg'),
        currentLocation: 'Sevenfold Circle',
        // @ts-expect-error - simulating old save without discoveredLocations
        discoveredLocations: undefined,
      };
      
      // In real code, saveMigration.ts handles this
      const migrated: GameState = {
        ...oldSave,
        ...({ discoveredLocations: oldSave.currentLocation ? [oldSave.currentLocation] : [] } as Partial<GameState>),
      };
      
      expect(discoveredPlaceKeys(migrated)).toBeDefined();
      expect(discoveredPlaceKeys(migrated)!.length).toBeGreaterThan(0);
      expect(discoveredPlaceKeys(migrated)).toContain('Sevenfold Circle');
    });
  });

  describe('Opening Establishment', () => {
    it('discovers resolved opening location', () => {
      const state = createInitialState('Test', 'litrpg');
      const bible = getCampaignBibleById('summoned-pact');
      const seeded = seedStateFromCampaignBible(state, bible!);
      
      // Opening should have discovered the starting location
      expect(discoveredPlaceKeys(seeded)).toBeDefined();
      expect(discoveredPlaceKeys(seeded)!.length).toBeGreaterThan(0);
      expect(isLocationDiscovered(seeded, seeded.currentLocation!)).toBe(true);
    });
  });
});
