/**
 * Batch 02i — closed pad universe (Lock A only).
 * Starve at enumeration: choiceEdge / legalEdges must not birth
 * Travel / Leave while a live fight excludes travel.
 * Mid writer OFF.
 */
import { publicStampIdentityHolds, readPublicStampIdentity } from './publicStampFiles';
import { describe, expect, it } from 'vitest';
import { HUD_BUILD_STAMP } from '../components/Hud';
import { BUILD_STAMP } from './runManifest';
import { STAGNATION_MID_WRITER_ENABLED } from './writerPolicy';
import { compileChoices } from './choiceCompiler';
import { enumerateLegalEdges } from './choiceEdge';
import { isLeaveFamilyPad, isTravelPad } from './padUniverse';
import { createInitialState } from './defaults';
import { emptySceneFacts } from './sceneFacts';
import type { GameState } from './types';

function travelYoYoState(): GameState {
  let state = createInitialState(undefined, 'litrpg');
  return {
    ...state,
    openingEstablishment: { pending: [], answers: {}, complete: true, aloneArrival: false },
    currentLocation: 'West Wall',
    campaignBibleId: 'summoned-pact',
    turn: 43,
    log: [
      { id: 'a', role: 'player', content: 'Travel toward Lowmarket', timestamp: 1 },
      { id: 'b', role: 'gm', content: 'You reach Lowmarket.', timestamp: 2 },
      { id: 'c', role: 'player', content: 'Talk to Lowmarket Fence', timestamp: 3 },
      { id: 'd', role: 'gm', content: 'The fence waits.', timestamp: 4 },
      { id: 'e', role: 'player', content: 'Travel toward West Wall', timestamp: 5 },
      { id: 'f', role: 'gm', content: 'You reach West Wall.', timestamp: 6 },
    ],
    sceneFacts: { ...emptySceneFacts(43), present: ['Wall Sergeant'] },
  } as unknown as GameState;
}

function stubEncounter() {
  return {
    name: 'Pact-Hunter Skirmisher',
    level: 1,
    hp: 16,
    maxHp: 16,
    armorClass: 12,
    strength: 12,
    dexterity: 12,
    constitution: 12,
    xpReward: 30,
    goldReward: 5,
  };
}

describe('Batch 02i stamps', () => {
  it('HUD and BUILD are 2026-09-02i and Mid writer stays OFF', () => {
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

describe('Batch 02i — closed pad universe', () => {
  it('combat still gets fight pads while travel is excluded', () => {
    const state = {
      ...travelYoYoState(),
      activeEncounter: stubEncounter(),
    } as unknown as GameState;
    const edges = enumerateLegalEdges(state);
    expect(edges.some((e) => /Press the attack/i.test(e.label))).toBe(true);
    expect(edges.some((e) => isTravelPad(e.label) || isLeaveFamilyPad(e.label))).toBe(false);

    const compiled = compileChoices(
      state,
      ['Travel toward Lowmarket', 'Leave through the nearest exit', 'Inspect the wall'],
      undefined,
      'Travel toward West Wall'
    );
    expect(compiled.choices.length).toBeGreaterThan(0);
    expect(compiled.choices.some((c) => /press the attack|flee|parley/i.test(c))).toBe(true);
    expect(compiled.choices.some((c) => isTravelPad(c) || isLeaveFamilyPad(c))).toBe(false);
  });
});
