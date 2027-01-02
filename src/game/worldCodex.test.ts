import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { applySaveRepair } from './saveMigration';
import { filterWorldCodex, worldCodexEntries } from './worldCodex';
import type { GameState } from './types';

function base(): GameState {
  return createInitialState('Codex', 'litrpg', undefined, 'wave-g-codex');
}

describe('Wave G world codex', () => {
  it('lists discovered places, met NPCs, foes, and factions from live state', () => {
    const state = base();
    state.currentLocation = 'Greyhollow';
    state.places = [
      { id: 'g', name: 'Greyhollow', discovered: true, lastVisitedTurn: 1, description: 'A quiet town.' },
      { id: 'r', name: 'Ash Road', discovered: true, knownOf: true },
      { id: 'x', name: 'Hidden Vale' },
    ];
    state.npcMemories = [
      {
        npcId: 'mira',
        npcName: 'Mira',
        disposition: 'friendly',
        facts: ['Keeps the apothecary.'],
        lastSeenTurn: 2,
        met: true,
        roleHint: 'apothecary',
        location: 'Greyhollow',
        relationshipStatus: 'acquaintance',
      },
      {
        npcId: 'unmet',
        npcName: ' unseen clerk',
        disposition: 'unknown',
        facts: [],
        lastSeenTurn: 0,
        met: false,
      },
    ];
    state.bestiary = [{ id: 'w', name: 'Grave Wolf', threat: 'low', notes: 'Hunts the barrow path.' }];
    state.worldLedger = {
      clock: { day: 1, week: 0 },
      caravans: [],
      deals: [],
      holdings: [],
      hostiles: [
        { id: 'clock', name: 'Unseen Clock', workEthic: 'steady', level: 1, progress: 0, lastResolvedWeek: 0 },
        { id: 'heard', name: 'Ash Road Pack', workEthic: 'steady', level: 2, progress: 10, lastResolvedWeek: 1, lastWeekSummary: 'Tracks on the Ash Road.' },
      ],
      actors: [],
      pendingHiddenEvents: [],
      factionStandings: [{ id: 'watch', name: 'Town Watch', standing: 'friendly', notes: 'Helped at the gate.' }],
    };

    const entries = worldCodexEntries(state);
    expect(entries.some((e) => e.kind === 'place' && e.name === 'Greyhollow' && e.status === 'here')).toBe(true);
    expect(entries.some((e) => e.kind === 'place' && e.name === 'Ash Road' && e.status === 'known of')).toBe(true);
    expect(entries.some((e) => e.name === 'Hidden Vale')).toBe(false);
    const mira = entries.find((e) => e.kind === 'npc' && e.name === 'Mira')!;
    expect(mira.role).toBe('apothecary');
    expect(mira.location).toBe('Greyhollow');
    expect(mira.status).toBe('acquaintance');
    expect(entries.some((e) => e.kind === 'foe' && e.name === 'Grave Wolf')).toBe(true);
    expect(entries.some((e) => e.kind === 'foe' && e.name === 'Ash Road Pack')).toBe(true);
    expect(entries.some((e) => e.name === 'Unseen Clock')).toBe(false);
    expect(entries.some((e) => e.kind === 'faction' && e.name === 'Town Watch')).toBe(true);
    expect(entries.some((e) => e.name.includes('clerk'))).toBe(false);
  });

  it('filters by search text and kind', () => {
    const state = base();
    state.places = [{ id: 'g', name: 'Greyhollow', discovered: true, lastVisitedTurn: 1 }];
    state.bestiary = [{ id: 'w', name: 'Grave Wolf', threat: 'low', notes: 'Ash Road hunter.' }];
    const entries = worldCodexEntries(state);
    expect(filterWorldCodex(entries, { kind: 'foe' }).every((e) => e.kind === 'foe')).toBe(true);
    expect(filterWorldCodex(entries, { query: 'grey' }).map((e) => e.name)).toEqual(['Greyhollow']);
    expect(filterWorldCodex(entries, { query: 'ash', kind: 'foe' })[0]?.name).toBe('Grave Wolf');
    expect(filterWorldCodex(entries, { query: 'no-such-entry' })).toEqual([]);
  });

  it('old saves without the new lists still load and do not invent entries', () => {
    const raw = base() as GameState & { npcMemories?: unknown; places?: unknown; bestiary?: unknown };
    delete raw.npcMemories;
    delete raw.places;
    raw.bestiary = [];
    raw.lorebook = [{ id: 'n1', name: 'Old Note', type: 'lore', keywords: ['note'], summary: 'A saved card.', lastSeenTurn: 1 }];
    const repaired = applySaveRepair(raw).state;
    const entries = worldCodexEntries(repaired);
    expect(entries.some((e) => e.name === 'Old Note' && e.source === 'lorebook')).toBe(true);
    expect(worldCodexEntries({} as GameState)).toEqual([]);
  });

  it('does not write derived rows back onto the lorebook', () => {
    const state = base();
    state.lorebook = [];
    state.places = [{ id: 'g', name: 'Greyhollow', discovered: true, lastVisitedTurn: 1 }];
    const before = JSON.stringify(state.lorebook);
    worldCodexEntries(state);
    expect(JSON.stringify(state.lorebook)).toBe(before);
  });
});
