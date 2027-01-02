import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { chipProgressScore, creditFillerOffers } from './choiceRanking';
import {
  finalSceneOptionChips,
  finalSceneOptions,
  isSetupOption,
  sceneOptionCount,
  setupOptionLabels,
} from './finalOptions';
import { closedUniverseFallbacks, excludedPadFamilies, isLeaveFamilyPad, isTravelPad } from './padUniverse';
import { emptySceneFacts } from './sceneFacts';
import { CLASS_QUICK_START_CHIP, classChip } from './rules/characterClass';
import { STAT_SYSTEM_CHOICE_CHIP, statChip } from './rules/abilityPoints';
import { beginTabletopCreation, creationChips, tabletopCreationPending } from './tabletop/creationFlow';
import { commitOfferedPad, resolveOfferedChoices } from './playTranscript';
import { allocateAffordanceSlots, collectSceneAffordances, isFreeInputChip } from './sceneAffordances';
import { normalizeSearchTarget } from './searchContinuity';
import { journeyPads } from './travelJourney';
import { filterGovernanceChoices } from './qualityGovernance';
import type { AttributeKey, EngineMode, GameState } from './types';

/** Labels finalSceneOptions may legally draw from for membership checks (no phrase matching). */
function refillMembership(state: GameState, candidates: string[]): Set<string> {
  const out = new Set(candidates.map((c) => c.toLowerCase()));
  for (const c of journeyPads(state)) out.add(c.toLowerCase());
  for (const a of allocateAffordanceSlots(collectSceneAffordances(state), undefined, state)) {
    out.add(a.label.toLowerCase());
  }
  for (const c of closedUniverseFallbacks(state, excludedPadFamilies(state))) {
    out.add(c.toLowerCase());
  }
  return out;
}

function base(mode: EngineMode): GameState {
  const s = createInitialState('Pad count check', mode);
  s.campaignBibleId = mode === 'dnd' ? 'cursed-keep' : mode === 'rpg' ? 'salt-road-heist' : 'summoned-pact';
  s.openingEstablishment = {
    ...(s.openingEstablishment as unknown as GameState['openingEstablishment']),
    complete: true,
    pending: [],
    answers: { ...(s.openingEstablishment?.answers ?? {}) },
    sceneWritten: true,
  };
  if (mode === 'rpg') s.character = { ...s.character, origin: 'soldier' };
  s.turn = 5;
  s.currentLocation = mode === 'dnd' ? 'Greyhollow Inn' : 'Idraridge Hollow';
  return s;
}

describe('finalOptions — exact 4/4/3 scene pad, setup excluded', () => {
  it('sceneOptionCount is 4 LitRPG / 4 RPG / 3 tabletop', () => {
    expect(sceneOptionCount('litrpg')).toBe(4);
    expect(sceneOptionCount('rpg')).toBe(4);
    expect(sceneOptionCount('dnd')).toBe(3);
  });

  /** Property: for any mode + any candidate list length, finalSceneOptions length is exactly 4/4/3. */
  it.each<[EngineMode, number]>([
    ['litrpg', 4],
    ['rpg', 4],
    ['dnd', 3],
  ])('property %s: any candidate length → exactly %i options', (mode, n) => {
    const state = base(mode);
    (state as unknown as GameState & { discoveredLocations?: string[] }).discoveredLocations = ['sp-hub-lowmarket', 'sp-hub-west-wall', 'sr-hub-nesscroft'];
    state.sceneFacts = { ...emptySceneFacts(state.turn ?? 5), present: [] };
    const pools = [
      [],
      ['Look around'],
      ['Look around', 'Wait'],
      ['Look around', 'Wait', 'Search the area'],
      ['Look around', 'Wait', 'Search the area', 'Leave the scene', 'Travel toward West Wall'],
      Array.from({ length: 12 }, (_, i) => `Inspect the crate mark ${i}`),
    ];
    for (const candidates of pools) {
      const scene = finalSceneOptions(state, candidates);
      expect(scene, `candidates=${candidates.length}`).toHaveLength(n);
      for (const label of scene) {
        expect(isSetupOption(state, label), label).toBe(false);
      }
    }
  });

  it.each<[EngineMode, number]>([
    ['litrpg', 4],
    ['rpg', 4],
    ['dnd', 3],
  ])('%s: mixed setup chips + short road pad → exactly %i scene options, no setup', (mode, n) => {
    const state = base(mode);
    state.currentLocation = 'On the road between Idraridge Hollow and Lowmarket';
    state.journey = {
      from: 'Idraridge Hollow',
      to: 'Lowmarket',
      startedTurn: (state.turn ?? 5) - 2,
      legsTotal: 3,
      legsDone: 1,
    } as unknown as GameState['journey'];
    if (mode === 'litrpg') {
      // 2 Dec decision A (#82): settled class puts play on the scene row while unspent level-2 stat chips stay setup-excluded.
      state.classOffer = null;
      state.character = {
        ...state.character,
        level: 2,
        classId: 'fighter',
        attributes: { STR: 10, DEX: 10, CON: 10, INT: 10, WIS: 10, CHA: 10 },
      };
    }

    const setupish =
      mode === 'litrpg'
        ? [
            ...(['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'] as AttributeKey[]).map(statChip),
            STAT_SYSTEM_CHOICE_CHIP,
            classChip('sorcerer'),
            classChip('bard'),
            classChip('fighter'),
            CLASS_QUICK_START_CHIP,
          ]
        : [];
    const shortRoad = ['Walk on', 'Turn back toward Idraridge Hollow'];
    // Brief 66: road + scene candidates carry real source actionIds (no unbound label pass-through).
    const mixed = [...setupish, ...shortRoad, 'Wait', 'Look around'];

    const scene = finalSceneOptions(state, mixed);
    expect(scene).toHaveLength(n);
    for (const label of scene) {
      expect(isSetupOption(state, label), label).toBe(false);
    }

    // Membership: scene pad comes from the non-setup candidates (H3 may reorder by rank).
    const sceneCandidates = new Set(mixed.filter((c) => !isSetupOption(state, c)).map((c) => c.toLowerCase()));
    for (const label of scene) {
      expect(sceneCandidates.has(label.toLowerCase()), label).toBe(true);
    }

    const setup = setupOptionLabels(state);
    for (const label of setupish) {
      if (setup.has(label.toLowerCase())) {
        expect(scene.map((c) => c.toLowerCase())).not.toContain(label.toLowerCase());
      }
    }
  });

  it('tabletop creation pending: offered row is creation chips only (session-zero)', () => {
    const state = beginTabletopCreation(base('dnd'));
    expect(tabletopCreationPending(state)).toBe(true);
    const expected = creationChips(state);
    expect(expected.length).toBeGreaterThan(0);
    // Scene-looking candidates must not win: resolveOfferedChoices owns session-zero.
    state.choices = ['Talk to Edda Crane', 'Travel toward Greyhollow Inn', 'Search the area'];
    state.offeredPad = {
      turn: state.turn ?? 0,
      choices: state.choices,
      chips: state.choices.map((label) => ({ label, actionId: `label:${label.toLowerCase()}`, kind: 'compiled' as const })),
    };
    const offered = resolveOfferedChoices(state);
    expect(offered).toEqual(expected);
    for (const label of offered) {
      expect(expected).toContain(label);
    }
  });

  it('LitRPG class offer pending owns the bar; once settled, scene row is exactly 4 when affordances are exhausted', () => {
    const state = base('litrpg');
    state.character = { ...state.character, classId: undefined, name: 'Jax', level: 1 };
    state.classOffer = { turn: state.turn ?? 5, choices: ['cleric', 'bard', 'druid'] };
    const place = state.currentLocation!;
    const searchKey = normalizeSearchTarget('Search the area', place);
    state.sceneFacts = { ...emptySceneFacts(state.turn ?? 5), present: [], searchedEmpty: [searchKey] };
    (state as unknown as GameState & { discoveredLocations?: string[] }).discoveredLocations = ['sp-hub-lowmarket', 'sp-hub-west-wall'];
    state.log = [
      { id: 'a', turn: 1, role: 'player', content: 'Travel toward Lowmarket', timestamp: 1 },
      { id: 'b', turn: 1, role: 'gm', content: 'You reach Lowmarket.', timestamp: 2 },
      { id: 'c', turn: 2, role: 'player', content: `Travel toward ${place}`, timestamp: 3 },
      { id: 'd', turn: 2, role: 'gm', content: `You reach ${place}.`, timestamp: 4 },
      { id: 'e', turn: 3, role: 'player', content: 'Travel toward Lowmarket', timestamp: 5 },
      { id: 'f', turn: 3, role: 'gm', content: 'Back.', timestamp: 6 },
    ];
    const setup = [
      classChip('cleric'),
      classChip('bard'),
      classChip('druid'),
      CLASS_QUICK_START_CHIP,
    ];
    const shortScene = [
      'Travel toward Lowmarket',
      'Find a way out',
      'Pursue First Read at Morrowleigh Hollow',
    ];
    const mixed = [...setup, ...shortScene];

    // 2 Dec decision A (#82): while classOffer is open, it owns the bar exclusively (never mixed with scene chips).
    expect(finalSceneOptions(state, mixed)).toEqual(setup);
    const committedOffer = commitOfferedPad({ ...state, choices: mixed, offeredPad: null });
    expect(resolveOfferedChoices(committedOffer)).toEqual(setup);

    // Once classOffer settles, the exhausted-affordance scene row is 4 with zero setup mix.
    const settled: GameState = {
      ...state,
      classOffer: null,
      character: { ...state.character, classId: 'cleric' },
      choices: mixed,
      offeredPad: null,
    };
    const scene = finalSceneOptions(settled, mixed);
    expect(scene).toHaveLength(4);
    const allowed = refillMembership(settled, shortScene);
    for (const label of scene) {
      expect(isSetupOption(settled, label), label).toBe(false);
      expect(allowed.has(label.toLowerCase()) || isTravelPad(label) || isLeaveFamilyPad(label), label).toBe(true);
    }
    const committedScene = commitOfferedPad(settled);
    const offered = resolveOfferedChoices(committedScene);
    expect(offered).toHaveLength(4);
    for (const label of offered) {
      expect(isSetupOption(settled, label), label).toBe(false);
    }
    for (const chip of committedScene.offeredPad?.chips ?? []) {
      expect(chip.actionId.startsWith('label:')).toBe(false);
    }
    const sceneCandidates = new Set(shortScene.map((c) => c.toLowerCase()));
    expect(offered.filter((c) => sceneCandidates.has(c.toLowerCase())).length).toBeGreaterThan(0);
  });

  it('LitRPG after Search exhausted (live summoned-pact T7 shape): exactly 4 by count and membership', () => {
    // Play-log 2026-11-28T05-17-41: T6 Search the area → T7 only Travel + Leave (2).
    let state = base('litrpg');
    state.character = { ...state.character, name: 'Jax', level: 1 };
    state.currentLocation = 'Idraridge Hollow';
    state.turn = 7;
    (state as unknown as GameState & { discoveredLocations?: string[] }).discoveredLocations = ['sp-hub-west-wall', 'sp-hub-lowmarket'];
    const place = state.currentLocation!;
    const searchKey = normalizeSearchTarget('Search the area', place);
    state.sceneFacts = { ...emptySceneFacts(7), present: [], searchedEmpty: [searchKey] };
    state = creditFillerOffers(state, [
      'Travel toward West Wall',
      'Search the area',
      'Leave the scene',
      'Inspect the immediate surroundings',
    ]);
    state = creditFillerOffers(state, [
      'Search the area',
      'Inspect the immediate surroundings',
      'Look around',
    ]);
    const short = ['Travel toward West Wall', 'Leave the scene'];
    const scene = finalSceneOptions(state, short);
    expect(scene).toHaveLength(4);
    const allowed = refillMembership(state, short);
    for (const label of scene) {
      expect(isSetupOption(state, label), label).toBe(false);
      expect(allowed.has(label.toLowerCase()) || isTravelPad(label) || isLeaveFamilyPad(label), label).toBe(true);
    }
    const committed = commitOfferedPad({ ...state, choices: short, offeredPad: null });
    expect(committed.choices ?? committed.offeredPad?.choices ?? []).toHaveLength(4);
  });

  it('RPG after Search (live salt-road-heist T7 shape): exactly 4 by count and membership', () => {
    // Play-log 2026-11-28T05-19-22: T6 Search → T7 three chips, Search gone, nothing refilled.
    let state = base('rpg');
    state.character = { ...state.character, name: 'Jax', origin: 'soldier' };
    state.currentLocation = 'Bar in Nesscroft Camp';
    state.turn = 7;
    (state as unknown as GameState & { discoveredLocations?: string[] }).discoveredLocations = ['sr-hub-nesscroft', 'sr-hub-waystation'];
    const searchKey = normalizeSearchTarget('Search the area', state.currentLocation!);
    state.sceneFacts = { ...emptySceneFacts(7), present: [], searchedEmpty: [searchKey] };
    state = creditFillerOffers(state, [
      'Travel toward Salt Road Waystation',
      'Search the area',
      'Pursue Nesscroft Camp at First Light',
      'Get your bearings in Nesscroft Camp',
    ]);
    state = creditFillerOffers(state, ['Search the area', 'Inspect the immediate surroundings']);
    // Live T7 after Search: three remaining scene chips (Search removed).
    const short = [
      'Travel toward Salt Road Waystation',
      'Pursue Nesscroft Camp at First Light',
      'Get your bearings in Nesscroft Camp',
    ];
    const scene = finalSceneOptions(state, short);
    expect(scene).toHaveLength(4);
    const allowed = refillMembership(state, short);
    for (const label of scene) {
      expect(isSetupOption(state, label), label).toBe(false);
      expect(allowed.has(label.toLowerCase()) || isTravelPad(label) || isLeaveFamilyPad(label), label).toBe(true);
    }
    // commitOfferedPad recompiles; unbound quest labels drop — use travel/leave survivors like live post-filter.
    const committed = commitOfferedPad({
      ...state,
      choices: ['Travel toward Salt Road Waystation', 'Leave the scene'],
      offeredPad: null,
    });
    expect(committed.choices ?? []).toHaveLength(4);
  });

  it.each<[EngineMode, number]>([
    ['litrpg', 4],
    ['rpg', 4],
    ['dnd', 3],
  ])('%s: filterGovernanceChoices empty-fallback still ends at exactly %i scene options', (mode, n) => {
    // Live useGame/fate assign gov.choices after assembleEnginePads; empty fallback
    // used to slice closedUniverse without finalOptions and could leave 1 chip.
    const state = base(mode);
    state.sceneFacts = { ...emptySceneFacts(state.turn ?? 5), present: [] };
    (state as unknown as GameState & { discoveredLocations?: string[] }).discoveredLocations = ['sp-hub-lowmarket', 'sp-hub-west-wall', 'sr-hub-nesscroft'];
    const { choices } = filterGovernanceChoices(state, [], '');
    const scene = choices.filter((c) => !isFreeInputChip(c));
    expect(scene).toHaveLength(n);
    for (const label of scene) {
      expect(isSetupOption(state, label), label).toBe(false);
    }
  });

  it('H3: repeated Look/Wait stay on the pad and rank after a fresh progress chip', () => {
    const state = base('litrpg');
    state.sceneFacts = { ...emptySceneFacts(state.turn ?? 5), present: [] };
    state.circling = {
      stale: {},
      lastProgressTurn: 0,
      tried: { [state.currentLocation!.toLowerCase()]: { 'look around': (state.turn ?? 5) - 1 } },
    } as unknown as GameState['circling'];
    const candidates = ['Look around', 'Travel toward West Wall', 'Wait', 'Search the area'];
    const scene = finalSceneOptions(state, candidates);
    expect(scene).toHaveLength(4);
    expect(scene).toContain('Look around');
    expect(scene).toContain('Wait');
    const lookScore = chipProgressScore(state, 'Look around');
    const travelScore = chipProgressScore(state, 'Travel toward West Wall');
    expect(lookScore).toBeGreaterThan(travelScore);
    expect(scene.indexOf('Travel toward West Wall')).toBeLessThan(scene.indexOf('Look around'));
  });

  it.each<[EngineMode, number]>([
    ['litrpg', 4],
    ['rpg', 4],
    ['dnd', 3],
  ])('%s road/journey short pad (Walk on | Turn back): exactly %i', (mode, n) => {
    const state = base(mode);
    if (mode === 'rpg') state.character = { ...state.character, origin: 'soldier' };
    state.currentLocation = 'On the road between Greyhollow Inn and Millstone Ford';
    state.sceneFacts = emptySceneFacts(state.turn ?? 5);
    state.journey = {
      from: 'Greyhollow Inn',
      to: 'Millstone Ford',
      startedTurn: (state.turn ?? 5) - 2,
      legsTotal: 3,
      legsDone: 1,
    } as unknown as GameState['journey'];
    const short = ['Walk on', 'Turn back toward Greyhollow Inn'];
    const scene = finalSceneOptions(state, short);
    expect(scene).toHaveLength(n);
    const allowed = refillMembership(state, short);
    for (const label of scene) {
      expect(isSetupOption(state, label), label).toBe(false);
      expect(allowed.has(label.toLowerCase()) || isTravelPad(label) || isLeaveFamilyPad(label), label).toBe(true);
    }
    const committed = commitOfferedPad({ ...state, choices: short, offeredPad: null });
    expect(committed.choices ?? []).toHaveLength(n);
  });

  it('RPG road after Search with Turn back rested (live salt-road-heist s56001 T12 shape): exactly 4 typed chips', () => {
    const state = base('rpg');
    state.character = { ...state.character, name: 'Jax', origin: 'criminal' };
    state.currentLocation = 'the back streets';
    state.turn = 12;
    const roadKey = normalizeSearchTarget('Search the area', state.currentLocation);
    const genericRoadKey = normalizeSearchTarget('Search the area', 'On the road between places');
    state.sceneFacts = { ...emptySceneFacts(12), present: [], searchedEmpty: [roadKey, genericRoadKey] };
    state.journey = {
      from: 'Safehouse Alley',
      to: 'Consul Caravan Camp',
      startedTurn: 10,
      legsTotal: 2,
      legsDone: 1,
      shortReturnTurn: 10,
    } as unknown as GameState['journey'];

    const short = ['Walk on', 'Wait', 'Look around'];
    const chips = finalSceneOptionChips(state, short);
    expect(chips).toHaveLength(4);
    const allowed = refillMembership(state, short);
    for (const chip of chips) {
      expect(chip.actionId.trim().length).toBeGreaterThan(0);
      expect(chip.actionId.startsWith('label:')).toBe(false);
      expect(isSetupOption(state, chip.label), chip.label).toBe(false);
      expect(allowed.has(chip.label.toLowerCase()), chip.label).toBe(true);
    }

    const committed = commitOfferedPad({ ...state, choices: short, offeredPad: null });
    expect(committed.offeredPad?.chips ?? []).toHaveLength(4);
    for (const chip of committed.offeredPad?.chips ?? []) {
      expect(chip.actionId.startsWith('label:')).toBe(false);
    }
  });
});
