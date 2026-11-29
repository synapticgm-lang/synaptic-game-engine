/**
 * 11f — ledger deficit trap: write unlocked name after covers;
 * hall topics by inclusion; leftover ask same turn.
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
  applyOpeningAnswer,
  hallTalkAsksRefuse,
  hallTalkAsksWant,
  shouldStitchOpeningContinue,
} from './openingEstablishment';
import {
  isSilentReceiptAction,
} from './freeMudPresentation';
import type { GameState } from './types';

function saltDoneUnnamed(): GameState {
  const base = createInitialState('Salt Road Heist', 'rpg');
  return {
    ...base,
    campaignBibleId: 'salt-road-heist',
    engineMode: 'rpg',
    currentLocation: 'a Salt Road tavern hire',
    character: { ...base.character, name: '' },
    openingEstablishment: {
      pending: [],
      answers: { where: 'a Salt Road tavern hire' },
      complete: true,
      sceneWritten: true,
      mode: 'weave',
      aloneArrival: false,
      pickedHook: 'Location: a Salt Road tavern hire\nWho is here / who summoned: Vessa',
    },
    sceneFacts: emptySceneFacts(1),
  };
}

function cathedralNamed(): GameState {
  const base = createInitialState('The Summoned Pact', 'litrpg');
  return {
    ...base,
    campaignBibleId: 'summoned-pact',
    engineMode: 'litrpg',
    currentLocation: 'The Sevenfold Circle under Valespire Cathedral',
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: {
      pending: [],
      answers: { where: 'The Sevenfold Circle under Valespire Cathedral', name: 'Jax' },
      complete: true,
      sceneWritten: true,
      mode: 'weave',
      aloneArrival: false,
      pickedHook:
        'Location: The Sevenfold Circle under Valespire Cathedral\nWho is here / who summoned: Robed figures and a chanter\nWhy this happened: They paid for a Pactborn champion.',
    },
    sceneFacts: emptySceneFacts(1),
  };
}

function greyhollowNamed(): GameState {
  const base = createInitialState('Cursed Keep', 'dnd');
  return {
    ...base,
    campaignBibleId: 'cursed-keep',
    engineMode: 'dnd',
    currentLocation: 'Greyhollow tavern common room',
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: {
      pending: [],
      answers: { where: 'Greyhollow tavern common room', name: 'Jax' },
      complete: true,
      sceneWritten: true,
      mode: 'weave',
      aloneArrival: false,
      pickedHook: 'Location: Greyhollow tavern common room\nWho is here: the innkeep and a quiet room',
    },
    sceneFacts: emptySceneFacts(1),
  };
}

describe('playtest11f — ledger deficit + topic inclusion', () => {
  it('HUD/BUILD are 11f, Mid writer OFF', () => {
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

  it('does not write a chat name after covers', async () => {
    const { state } = await applyOpeningAnswer(saltDoneUnnamed(), 'My name is Jax.');
    expect(state.character.name).not.toBe('Jax');
    expect(state.openingEstablishment?.answers.name).toBeUndefined();
  });

  it('does not overwrite a locked name', async () => {
    const { state } = await applyOpeningAnswer(cathedralNamed(), 'Call me Ren');
    expect(state.character.name).toBe('Jax');
    expect(state.openingEstablishment?.answers.name).toBe('Jax');
  });

  it('want inclusion catches actually-want; I-want-to-leave is not hall want', () => {
    expect(hallTalkAsksWant('What do you actually want from me?')).toBe(true);
    expect(hallTalkAsksWant("What's your actual deal?")).toBe(true);
    expect(hallTalkAsksWant('I want to leave')).toBe(false);
    expect(shouldStitchOpeningContinue(saltDoneUnnamed(), 'What do you actually want from me?')).toBe(
      false
    );
  });

  it('Wait+refuse is hall refuse, not Silent', () => {
    const line = 'Wait and see what happens if I refuse';
    expect(hallTalkAsksRefuse(line)).toBe(true);
    expect(hallTalkAsksRefuse('Refuse to give a name')).toBe(false);
    expect(shouldStitchOpeningContinue(greyhollowNamed(), line)).toBe(false);
    expect(isSilentReceiptAction(line)).toBe(false);
    expect(isSilentReceiptAction('Wait')).toBe(true);
    expect(shouldStitchOpeningContinue(greyhollowNamed(), 'Wait')).toBe(false);
  });

  it('name plus leftover ask does not take the name from chat', async () => {
    const { state } = await applyOpeningAnswer(
      saltDoneUnnamed(),
      "My name is Jax. What's your actual deal?"
    );
    expect(state.character.name).not.toBe('Jax');
  });

  it('kit inspect is not a hall-talk stitch', () => {
    expect(shouldStitchOpeningContinue(cathedralNamed(), 'Check what I am carrying')).toBe(false);
    expect(isSilentReceiptAction('Check what I am carrying')).toBe(false);
  });

  it('Look and Wait are not a hall-talk stitch', () => {
    expect(shouldStitchOpeningContinue(greyhollowNamed(), 'Look around')).toBe(false);
    expect(shouldStitchOpeningContinue(saltDoneUnnamed(), 'Look around')).toBe(false);
  });
});
