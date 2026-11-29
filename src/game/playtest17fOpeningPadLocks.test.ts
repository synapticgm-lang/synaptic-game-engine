/**
 * 2026-09-17f — site-wide opening / pad locks from the 4×T10 AI-player tape.
 * A locked name never reprints the page-1 name-ask.
 * B second who/want is already-told; third+ same pad leaves stitch.
 * C no Attack/Flee/Parley on a name cover.
 * D Inspect the panel is LitRPG only.
 * Mid writer OFF. No SNAPSHOT/CRAFT.
 */
import {
  publicStampIdentityHolds,
  readPublicStampIdentity,
} from './publicStampFiles';
import {
  describe,
  expect,
  it,
} from 'vitest';
import {
  HUD_BUILD_STAMP,
} from '../components/Hud';
import {
  BUILD_STAMP,
} from './runManifest';
import {
  STAGNATION_MID_WRITER_ENABLED,
} from './writerPolicy';
import {
  createInitialState,
} from './defaults';
import {
  emptySceneFacts,
} from './sceneFacts';

import {
  initEncounterTerminal,
} from './encounterTerminalFsm';
import {
  compileGraphChoiceLabels,
} from './graphChoices';
import {
  compileChoices,
  namedPropPadsFromBeat,
} from './choiceCompiler';
import {
  resolveOfferedChoices,
} from './playTranscript';
import {
  coverContinuePads,
  shouldStitchOpeningContinue,
  shouldStarveCombatPadsOnCover,
} from './openingEstablishment';
import type { GameState } from './types';

function nameCover(mode: GameState['engineMode'], bibleId: string, over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Cover lock', mode);
  return {
    ...base,
    campaignBibleId: bibleId,
    engineMode: mode,
    turn: 1,
    currentLocation: 'the opening room',
    character: { ...base.character, name: 'Unknown Survivor' },
    openingEstablishment: {
      pending: [{ id: 'name', kind: 'name', question: 'What name do they get from you?' }],
      answers: { where: 'the opening room' },
      complete: false,
      sceneWritten: true,
      mode: 'weave',
      aloneArrival: false,
    },
    sceneFacts: {
      ...emptySceneFacts(1),
      lastBeat: 'A blue panel hangs. Someone waits.',
      props: ['blue panel'],
    },
    choices: ['Attack', 'Flee', 'Parley', 'Give your name'],
    ...over,
  };
}

describe('playtest17f — site-wide opening / pad locks', () => {
  it('HUD/BUILD are 17f, Mid writer OFF', () => {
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

  it('combat pads are absent during a name cover', () => {
    const cover = nameCover('litrpg', 'summoned-pact');
    expect(shouldStarveCombatPadsOnCover(cover)).toBe(true);
    expect(coverContinuePads(cover).join(' ')).not.toMatch(/Attack|Flee|Parley/i);
    expect(resolveOfferedChoices(cover).join(' ')).not.toMatch(/Attack|Flee|Parley|Press the attack/i);
    const enc = initEncounterTerminal(
      {
        name: 'Pact-Hunter Skirmisher',
        level: 1,
        hp: 17,
        maxHp: 20,
        armorClass: 12,
        strength: 12,
        dexterity: 12,
        constitution: 12,
        xpReward: 25,
        goldReward: 5,
      },
      cover
    );
    const fighting = { ...cover, activeEncounter: enc };
    expect(compileGraphChoiceLabels(fighting).join(' ')).not.toMatch(/Attack|Flee|Parley|Press the attack/i);
    const compiled = compileChoices(fighting, ['Attack', 'Flee', 'Parley', 'Give your name']);
    expect(compiled.choices.join(' ')).not.toMatch(/Attack|Flee|Parley|Press the attack/i);
  });

  it('panel chip is absent on dnd and rpg fixtures', () => {
    const dnd = nameCover('dnd', 'cursed-keep', {
      character: { ...createInitialState('Cursed Keep', 'dnd').character, name: 'Jax' },
      openingEstablishment: {
        pending: [],
        answers: { where: 'Greyhollow tavern common room', name: 'Jax' },
        complete: true,
        sceneWritten: true,
        mode: 'weave',
        aloneArrival: false,
      },
      currentLocation: 'Greyhollow tavern common room',
      log: [
        { id: 'p1', turn: 1, role: 'player', content: 'Ask what they want', timestamp: 1 },
      ],
    });
    const rpg = nameCover('rpg', 'salt-road-heist', {
      character: { ...createInitialState('Salt Road Heist', 'rpg').character, name: 'Jax' },
      openingEstablishment: {
        pending: [],
        answers: { where: 'a Salt Road tavern hire', name: 'Jax' },
        complete: true,
        sceneWritten: true,
        mode: 'weave',
        aloneArrival: false,
      },
      currentLocation: 'a Salt Road tavern hire',
      log: [
        { id: 'p1', turn: 1, role: 'player', content: 'Ask what they want', timestamp: 1 },
      ],
    });
    expect(coverContinuePads(dnd).join(' ')).not.toMatch(/Inspect the panel/i);
    expect(coverContinuePads(rpg).join(' ')).not.toMatch(/Inspect the panel/i);
    expect(namedPropPadsFromBeat(dnd)).not.toContain('Inspect the panel');
    expect(namedPropPadsFromBeat(rpg)).not.toContain('Inspect the panel');
    expect(shouldStitchOpeningContinue(dnd, 'Inspect the panel')).toBe(false);
    expect(shouldStitchOpeningContinue(rpg, 'Inspect the panel')).toBe(false);
    const litrpg = nameCover('litrpg', 'summoned-pact', {
      character: { ...createInitialState('The Summoned Pact', 'litrpg').character, name: 'Jax' },
      openingEstablishment: {
        pending: [],
        answers: { where: 'a ruined watchtower', name: 'Jax' },
        complete: true,
        sceneWritten: true,
        mode: 'weave',
        aloneArrival: true,
      },
      systemHousing: undefined,
      log: [
        { id: 'p1', turn: 1, role: 'player', content: 'Ask what they want', timestamp: 1 },
      ],
    });
    expect(coverContinuePads(litrpg)).toContain('Inspect the panel');
  });
});
