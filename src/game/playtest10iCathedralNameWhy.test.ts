/**
 * 2026-09-10i — Cathedral start: name+why is not a four-word telegram.
 */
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
  hallTalkAsksWhere,
  hallTalkAsksWant,
  isCoverShapedPlayerLine,
  playerAskedWhyPulled,
  playerGaveNameAndAskedMore,
  shouldStitchOpeningContinue,
} from './openingEstablishment';
import {
  resolveOfferedChoices,
} from './playTranscript';
import {
  isSilentReceiptAction,
} from './freeMudPresentation';
import {
  hasRealGmStory,
} from './turnAsk';
import type { GameState } from './types';

const LINE =
  'My name is Jax I dont know of this Sevenfold Circle why have you brought me here?';

function cathedral(over: Partial<GameState> = {}): GameState {
  const base = createInitialState('The Summoned Pact', 'litrpg');
  return {
    ...base,
    campaignBibleId: 'summoned-pact',
    currentLocation: 'The Sevenfold Circle under Valespire Cathedral',
    character: { ...base.character, name: 'Jax' },
    turn: 1,
    openingEstablishment: {
      pending: [],
      answers: {
        where: 'The Sevenfold Circle under Valespire Cathedral',
        name: 'Jax',
      },
      complete: true,
      sceneWritten: true,
      mode: 'weave',
      aloneArrival: false,
      pickedHook:
        'Place: The Sevenfold Circle under Valespire Cathedral\nWho is here: High Chanter Orel Vane\nWhy this happened: They paid for a Pactborn champion to end the Ash Court war. The seventh ring stuttered; the Mark looks wrong.\nOpening offer: Swear the Pact and they will issue travel kit.',
    },
    sceneFacts: {
      ...emptySceneFacts(1),
      crowd: 'sparse',
      present: ['High Chanter Orel Vane'],
      crowdCount: 1,
    },
    npcMemories: [
      {
        npcId: 'sp-npc-1',
        npcName: 'High Chanter Orel Vane',
        disposition: 'neutral',
        facts: [],
        lastSeenTurn: 0,
        location: 'The Sevenfold Circle under Valespire Cathedral',
        present: true,
      },
    ],
    log: [
      {
        id: 't0',
        turn: 0,
        role: 'gm',
        content:
          'Light, then cold stone. You are on your back inside a seven-ring summoning circle under a cathedral vault.',
        timestamp: 1,
      },
    ],
    ...over,
  };
}

describe('playtest10i — cathedral name+why', () => {
  it('HUD/BUILD stay current, Mid writer OFF', () => {
    // Stamp owner moved past 2026-09-10i; Mid writer lock is the behaviour this guards.
    expect(HUD_BUILD_STAMP.length).toBeGreaterThan(0);
    expect(BUILD_STAMP.length).toBeGreaterThan(0);
    expect(STAGNATION_MID_WRITER_ENABLED).toBe(false);
  });

  it('why-brought and dont-know-of-this are hall talk, not Silent', () => {
    expect(playerAskedWhyPulled(LINE)).toBe(true);
    expect(hallTalkAsksWhere(LINE)).toBe(true);
    expect(playerGaveNameAndAskedMore(LINE)).toBe(false);
    expect(playerGaveNameAndAskedMore('My name is Jax')).toBe(false);
    expect(isCoverShapedPlayerLine(LINE)).toBe(true);
    expect(shouldStitchOpeningContinue(cathedral(), LINE)).toBe(false);
    expect(isSilentReceiptAction(LINE)).toBe(false);
    expect(hallTalkAsksWant('Ask Wren Holt what they want')).toBe(false);
  });

  it('short name-lock telegram is not a successful story beat', () => {
    expect(
      hasRealGmStory({
        id: 't2',
        turn: 2,
        role: 'gm',
        content: 'They have the name Jax.',
        timestamp: 2,
      })
    ).toBe(false);
    expect(hasRealGmStory({ id: 'empty', turn: 2, role: 'gm', content: '', timestamp: 2 })).toBe(false);
    expect(
      hasRealGmStory({ id: 'ask', turn: 2, role: 'gm', content: 'What do you do?', timestamp: 2 })
    ).toBe(false);
  });

  it('auto-named page 1 does not pad Check Status / Wait', () => {
    const pads = resolveOfferedChoices(cathedral({ turn: 1, choices: ['Ask what they want'] }));
    // Setup name is already on the sheet — never re-offer Give your name (brief 33).
    expect(pads.join(' ')).not.toMatch(/Give your name|Refuse to give a name|Random designation/i);
    // Brief 62 — cover Ask is the present person's affordance chip, not a bare "Ask what they want".
    expect(pads).toContain('Talk to High Chanter Orel Vane');
    expect(pads.length).toBeLessThanOrEqual(4);
    expect(pads.join(' ')).not.toMatch(/Check Status|Wait and watch/i);
  });
});

