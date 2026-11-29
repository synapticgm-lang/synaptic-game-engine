/**
 * 11b — cover who/why is spoken, mode-safe, and "pull me here" is not an item.
 */
import { publicStampIdentityHolds, readPublicStampIdentity } from './publicStampFiles';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HUD_BUILD_STAMP } from '../components/Hud';
import { BUILD_STAMP } from './runManifest';
import { STAGNATION_MID_WRITER_ENABLED } from './writerPolicy';
import { createDefaultSettings, createInitialState } from './defaults';
import { emptySceneFacts } from './sceneFacts';
import {
  coverContinuePads,
  hallTalkAsksRefuse,
  hallTalkAsksWant,
  shouldStitchOpeningContinue,
} from './openingEstablishment';
import { headlessFateTurn } from './fateAutoplay';
import { mulberry32 } from './fatePick';
import type { GameState } from './types';

function cathedral(): GameState {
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

function greyhollow(): GameState {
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
      pickedHook:
        'Location: Greyhollow tavern common room\nWho is here: the innkeep and a quiet room\nWhy this happened: The woodcutter wants help for the missing child. The mayor wants the keep unnamed.\nIf you refuse: Greyhollow will not help you if you name the keep.',
    },
    sceneFacts: emptySceneFacts(1),
  };
}

describe('playtest11b — cover talk spoken + mode lock', () => {
  it('HUD/BUILD stay on the 11 line, Mid writer OFF', () => {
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


  it('refuse is not the want slot and does not steal the name chip', () => {
    expect(hallTalkAsksWant('Why should I help you?')).toBe(true);
    expect(hallTalkAsksWant('What happens if I refuse?')).toBe(false);
    expect(hallTalkAsksRefuse('What happens if I refuse?')).toBe(true);
    expect(hallTalkAsksRefuse('if I refuse')).toBe(true);
    expect(hallTalkAsksRefuse('Refuse to give a name')).toBe(false);
    expect(hallTalkAsksWant('Refuse to give a name')).toBe(false);
  });




  it('name-locked species cover does not keep Give your name', () => {
    const dnd = {
      ...greyhollow(),
      openingEstablishment: {
        ...greyhollow().openingEstablishment!,
        complete: false,
        pending: [{ id: 'species', kind: 'species' as const, question: 'What folk are you?' }],
      },
    };
    expect(coverContinuePads(dnd).join(' ')).not.toMatch(/Give your name/i);
  });

  it('Who chip starves after a who-ask', () => {
    const asked = {
      ...cathedral(),
      log: [
        { id: 'p', turn: 2, role: 'player' as const, content: 'Who are you?', timestamp: 2 },
      ],
    };
    expect(coverContinuePads(asked).join(' ')).not.toMatch(/Who are you/i);
  });

  it('first hall Q&A after covers goes to the writer (17g); Look/Wait too', () => {
    const done = greyhollow();
    expect(done.openingEstablishment?.complete).toBe(true);
    expect(shouldStitchOpeningContinue(done, 'Ask what they want')).toBe(false);
    expect(shouldStitchOpeningContinue(done, 'Who are you?')).toBe(false);
    expect(shouldStitchOpeningContinue(done, 'What happens if I refuse?')).toBe(false);
    expect(shouldStitchOpeningContinue(done, 'Look around')).toBe(false);
    expect(shouldStitchOpeningContinue(done, 'Wait')).toBe(false);
    const resolveSrc = readFileSync(resolve(__dirname, 'resolveTurn.ts'), 'utf8');
    expect(resolveSrc).toContain('shouldStitchOpeningContinue');
    const fateSrc = readFileSync(resolve(__dirname, 'fateAutoplay.ts'), 'utf8');
    expect(fateSrc).toContain('resolveTurnHeadless');
    const useGame = readFileSync(resolve(__dirname, 'useGame.ts'), 'utf8');
    expect(useGame).toContain('resolveTurn');
  });

  it('Fate-picked Ask what they want after covers is a writer path, not hall stitch', async () => {
    const settings = createDefaultSettings();
    const rng = mulberry32(42);
    const look = await headlessFateTurn(greyhollow(), settings, rng, {
      bibleId: 'cursed-keep',
      personalityId: 'dry-wit',
      seed: 42,
      mode: 'fate',
      aiAgentMode: 'storyfollower',
      dryRun: true,
      playerInputOverride: 'Look around',
    });
    expect(look.telemetry.repairNote ?? '').not.toMatch(/hall_talk_stitch/);
    expect(look.telemetry.dryRun).toBe(true);
    expect(shouldStitchOpeningContinue(greyhollow(), 'Ask what they want')).toBe(false);
    expect(shouldStitchOpeningContinue(greyhollow(), 'Who are you?')).toBe(false);
  });
});
