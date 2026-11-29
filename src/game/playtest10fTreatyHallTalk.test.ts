/**
 * 2026-09-10f — Treaty tent: one-line lock was Silent + perpetual stitch.
 * Talk after covers must hit the writer. Receipt verbs stay Silent.
 */
import {
  publicStampIdentityHolds,
  readPublicStampIdentity,
} from './publicStampFiles';
import {
  readFileSync,
} from 'node:fs';
import {
  resolve,
} from 'node:path';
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
  coverContinuePads,
  hallTalkAsksWant,
  isOpeningHallTalkTurn,
  shouldStitchOpeningContinue,
} from './openingEstablishment';
import {
  isSilentReceiptAction,
  shouldUseSilentMudTurn,
} from './freeMudPresentation';
import {
  assemblePacketStitch,
  buildCompletedEventPacket,
} from './completedEventPacket';
import type { GameState } from './types';

const useGame = readFileSync(resolve(__dirname, './useGame.ts'), 'utf8');

const TREATY_PAGE1 =
  'Canvas walls billow. You are on your back on a timber platform in a treaty tent beside the Cinderflow road. A blue panel hangs at chin height over maps and two seals on one table. Pellane plate on one side, Ash cloaks and iron censers on the other. Both already want your name on a banner. Two kits sit on opposite chests — offered, not equipped.';

const TREATY_HOOK = [
  'Location: a treaty tent on the Cinderflow road',
  'Who is here / who summoned: Pellane and Ash Court envoys using you as a living token',
  'Why this happened: They summoned a soul to sign a pause in the war. Both sides want you named as theirs.',
  'Opening offer (optional — player may refuse): Pick a banner and that side issues kit and a seat at the table. Pick neither and you keep Earth kit while both sides freeze.',
].join('\n');

function treaty(over: Partial<GameState> = {}): GameState {
  const base = createInitialState('The Summoned Pact', 'litrpg');
  return {
    ...base,
    campaignBibleId: 'summoned-pact',
    seed: 'treaty-tent-10f',
    currentLocation: 'a treaty tent on the Cinderflow road',
    character: { ...base.character, name: 'Unknown Survivor' },
    openingEstablishment: {
      pending: [
        {
          id: 'name',
          kind: 'name',
          question: 'They need a name before they will say what they want. What is yours?',
        },
      ],
      answers: { where: 'a treaty tent on the Cinderflow road' },
      complete: false,
      sceneWritten: true,
      mode: 'weave',
      aloneArrival: false,
      pickedHook: TREATY_HOOK,
      pickedHookFallback: TREATY_PAGE1,
    },
    sceneFacts: { ...emptySceneFacts(1), present: ['bystanders'] },
    log: [
      {
        id: 't0',
        turn: 0,
        role: 'gm',
        content: TREATY_PAGE1,
        timestamp: 1,
      },
    ],
    ...over,
  };
}

function namedJax(over: Partial<GameState> = {}): GameState {
  const t = treaty();
  return treaty({
    turn: 3,
    character: { ...t.character, name: 'Jax' },
    openingEstablishment: {
      ...t.openingEstablishment!,
      answers: { ...t.openingEstablishment!.answers, name: 'Jax' },
      pending: [],
      complete: true,
    },
    ...over,
  });
}

describe('playtest10f — treaty tent one-line lock', () => {
  it('HUD/BUILD stay on the 10 line, Mid writer OFF', () => {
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

  it('the story loop does not stitch hall talk', () => {
    const turn = readFileSync(resolve(__dirname, './resolveTurn.ts'), 'utf8');
    expect(useGame).not.toContain('stitchOpeningContinue');
    expect(turn).toContain('shouldUseSilentMudTurn');
    expect(useGame).not.toMatch(/await callOpeningGm\(/);
    expect(useGame).not.toMatch(/keepSentLineOnFail\(contentSanitized/);
  });

  it('Ask what they want is hall talk; after name lock first ask is callGm (17g), name-give on cover stitches', () => {
    expect(hallTalkAsksWant('Ask what they want')).toBe(true);
    expect(hallTalkAsksWant('Ask Wren Holt what they want')).toBe(false);
    expect(isOpeningHallTalkTurn(namedJax(), 'Ask what they want')).toBe(true);
    expect(shouldStitchOpeningContinue(namedJax(), 'Ask what they want')).toBe(false);
    expect(shouldStitchOpeningContinue(namedJax(), 'Where am whats going on')).toBe(false);
    expect(shouldStitchOpeningContinue(treaty(), 'My name is Jax')).toBe(false);
  });

  it('talk after complete is not a Silent skip; Look around is not Silent skip either', () => {
    expect(isSilentReceiptAction('Ask what they want')).toBe(false);
    expect(isSilentReceiptAction('Who are you')).toBe(false);
    expect(isSilentReceiptAction('Whats going on')).toBe(false);
    expect(isSilentReceiptAction('Look around')).toBe(true);
    expect(isSilentReceiptAction('Wait')).toBe(true);
    expect(
      shouldUseSilentMudTurn({
        subscriptionTier: 'free',
        openingComplete: true,
        playerInput: 'Ask what they want',
      })
    ).toBe(false);
    expect(
      shouldUseSilentMudTurn({
        subscriptionTier: 'free',
        openingComplete: true,
        playerInput: 'Look around',
      })
    ).toBe(false);
  });

  it('Silent fallback for Ask what they want is not “No one listed”', () => {
    const packet = buildCompletedEventPacket(namedJax(), 'Ask what they want');
    const stitch = assemblePacketStitch(packet);
    expect(stitch).toBe('');
  });

  it('after the want-ask, pads move on — no recycle, no hub travel', () => {
    const asked = namedJax({
      log: [
        ...treaty().log,
        { id: 'p', turn: 2, role: 'player', content: 'Ask what they want', timestamp: 2 },
      ],
    });
    const pads = coverContinuePads(asked);
    // Fixture has no typed offer record (brief 02). Pad is scene chips only — want already answered.
    expect(pads).toContain('Who are you');
    expect(pads).not.toContain('Ask what they want');
    expect(pads.join(' ')).not.toMatch(/Give your name|Refuse to give a name/i);
    expect(pads.length).toBeLessThanOrEqual(4);
    expect(pads.join(' ')).not.toMatch(/Lowmarket|Walk away|Press for leverage/i);
  });
});

