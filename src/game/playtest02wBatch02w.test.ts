/**
 * Batch 02w — Lock A leftover: starve at emission, not after refill.
 * 02i filtered Travel/Leave; stallInterrupt / assembleEnginePads / spine still
 * could birth the family. Mid writer OFF. No live GM call.
 */
import { publicStampIdentityHolds, readPublicStampIdentity } from './publicStampFiles';
import { describe, expect, it } from 'vitest';
import { HUD_BUILD_STAMP } from '../components/Hud';
import { BUILD_STAMP } from './runManifest';
import { STAGNATION_MID_WRITER_ENABLED } from './writerPolicy';
import { compileChoices } from './choiceCompiler';
import { enumerateLegalEdges } from './choiceEdge';
import { outdoorHubTravelChoices } from './outdoorHubs';
import { excludedPadFamilies, isLeaveFamilyPad, isTravelPad } from './padUniverse';
import { createInitialState } from './defaults';
import { emptySceneFacts } from './sceneFacts';
import type { GameState } from './types';

function leaveLoopState(): GameState {
  const state = createInitialState(undefined, 'pyoa');
  return {
    ...state,
    engineMode: 'pyoa',
    openingEstablishment: { pending: [], answers: {}, complete: true, aloneArrival: false },
    currentLocation: 'mill landing at Thornferry',
    campaignBibleId: 'thornferry-road',
    turn: 22,
    log: [
      { id: 'a', role: 'player', content: 'Leave through the nearest exit', timestamp: 1 },
      { id: 'b', role: 'gm', content: 'You step off the landing.', timestamp: 2 },
      { id: 'c', role: 'player', content: 'Walk away with consequence', timestamp: 3 },
      { id: 'd', role: 'gm', content: 'The mill stands behind you.', timestamp: 4 },
    ],
    sceneFacts: { ...emptySceneFacts(22), present: [] },
  } as GameState;
}

function firstDepartureState(): GameState {
  const state = createInitialState(undefined, 'litrpg');
  return {
    ...state,
    openingEstablishment: { pending: [], answers: {}, complete: true, aloneArrival: false },
    currentLocation: 'West Wall',
    campaignBibleId: 'summoned-pact',
    turn: 4,
    log: [{ id: 'a', role: 'gm', content: 'You stand on the West Wall in the rain.', timestamp: 1 }],
    sceneFacts: { ...emptySceneFacts(4), present: ['Wall Sergeant'] },
  } as GameState;
}

function assertClosedPad(pads: string[]) {
  expect(pads.length).toBeGreaterThan(0);
  // 28g — John: one hub exit chip overrides the yo-yo lock, but never back toward the yo-yo pair.
  const travel = pads.filter((c) => isTravelPad(c));
  expect(travel.length).toBeLessThanOrEqual(1);
  expect(travel.some((c) => /lowmarket|west wall/i.test(c))).toBe(false);
  expect(pads.filter((c) => isLeaveFamilyPad(c)).length).toBe(0);
}

describe('Batch 02w stamps', () => {
  it('HUD and BUILD are 2026-09-02w and Mid writer stays OFF', () => {
    expect(readPublicStampIdentity().build.length).toBeGreaterThan(0);
    expect(publicStampIdentityHolds()).toBe(true);
    expect(readPublicStampIdentity()).toMatchObject({
      hud: HUD_BUILD_STAMP,
      build: BUILD_STAMP,
      htmlComment: BUILD_STAMP,
      htmlMeta: BUILD_STAMP,
      versionHud: BUILD_STAMP,
      versionBuild: BUILD_STAMP,
    });
    expect(STAGNATION_MID_WRITER_ENABLED).toBe(false);
  });
});

describe('Batch 02w — closed pad universe leftover', () => {
  it('PYOA leave-loop does not re-birth Leave/Travel on edges or compile', () => {
    const state = leaveLoopState();
    expect(excludedPadFamilies(state).has('leave')).toBe(true);
    const edges = enumerateLegalEdges(state);
    expect(edges.some((e) => isLeaveFamilyPad(e.label) || isTravelPad(e.label))).toBe(false);
    const compiled = compileChoices(
      state,
      [
        'Leave through the nearest exit',
        'Walk away with consequence',
        'Accept the ending that follows',
        'Ask a direct question',
      ],
      undefined,
      'Walk away with consequence'
    );
    assertClosedPad(compiled.choices);
  });

  it('first departure from a hub still offers Travel', () => {
    const state = firstDepartureState();
    expect(excludedPadFamilies(state).has('travel')).toBe(false);
    const edges = enumerateLegalEdges(state);
    expect(edges.some((e) => e.kind === 'travel' || isTravelPad(e.label))).toBe(true);
  });

  it('outdoorHubTravelChoices offers Travel on first departure', () => {
    const first = {
      ...firstDepartureState(),
      discoveredLocations: ['sp-hub-lowmarket', 'sp-hub-west-wall'],
    };
    expect(excludedPadFamilies(first).has('travel')).toBe(false);
    expect(outdoorHubTravelChoices(first, 2).some((c) => isTravelPad(c))).toBe(true);
  });
});
