/**
 * Batch 13b — after page 1, live turns call the writer.
 * Sign / Wait / Who / Look must not commit Dust-hung drought as the book.
 * Mid writer OFF. No SNAPSHOT/CRAFT.
 */
import { publicStampIdentityHolds, readPublicStampIdentity } from './publicStampFiles';
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { HUD_BUILD_STAMP } from '../components/Hud';
import { BUILD_STAMP } from './runManifest';
import { STAGNATION_MID_WRITER_ENABLED } from './writerPolicy';
import { createInitialState } from './defaults';
import { emptySceneFacts } from './sceneFacts';
import {
  assemblePacketStitch,
  bookBodyAfterWriterMiss,
  buildCompletedEventPacket,
  isDroughtStubProse,
} from './completedEventPacket';
import {
  shouldStitchOpeningContinue,
  storyBeatWriterPath,
} from './openingEstablishment';
import { shouldUseSilentMudTurn } from './freeMudPresentation';
import { classifyResponsePath } from './talkEnvelope';
import type { GameState } from './types';

const DROUGHT = /Whatever you tried had already happened|Dust hung at/i;
const SIGN_READ = 'sign the book read the page. outline what the page says';

const HOOK = [
  'Location: a Crown archive stack behind iron mesh',
  'Who is here / who summoned: Archivist Lene Quill and a silent Scale witness',
  'Why this happened: They tried to summon a forbidden name out of the stack. The name arrived wearing Earth clothes.',
  'Opening offer (optional — player may refuse): Read the one page they allow and they will issue a reader’s ribbon and a copied line.',
].join('\n');

const PAGE1 =
  'Dust and iron mesh. You are on the archive floor behind the stack, a circle of library-chalk around a pulled folio. A blue panel hangs over empty shelves. Archivist Lene Quill has one page turned face-down. A Scale witness does not speak. A reader’s ribbon lies on the folio — offered if you take the page, not if you grab the rest.';

function crown(over: Partial<GameState> = {}): GameState {
  const state = createInitialState('The Summoned Pact', 'litrpg');
  return {
    ...state,
    campaignBibleId: 'summoned-pact',
    seed: 'dp4yq4yh',
    turn: 7,
    currentLocation: 'a Crown archive stack behind iron mesh',
    character: { ...state.character, name: 'Jax' },
    openingEstablishment: {
      pending: [],
      answers: { where: 'a Crown archive stack behind iron mesh', name: 'Jax' },
      complete: true,
      sceneWritten: true,
      mode: 'weave',
      aloneArrival: false,
      pickedHook: HOOK,
      pickedHookFallback: PAGE1,
    },
    sceneFacts: {
      ...emptySceneFacts(7),
      present: ['Archivist Lene Quill', 'a silent Scale witness'],
    },
    log: [
      {
        id: 'g0',
        turn: 0,
        role: 'gm',
        content: PAGE1,
        timestamp: 0,
      },
    ],
    ...over,
  };
}

describe('playtest13b — writer owns the book after page 1', () => {
  it('HUD/BUILD are 13b, Mid writer OFF', () => {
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

  it('sign / Wait / Look / first Who go to callGm after page 1 (17g)', () => {
    const state = crown();
    const callGm = vi.fn();
    for (const line of [SIGN_READ, 'Wait', 'Look around', 'Who are you'] as const) {
      expect(shouldStitchOpeningContinue(state, line)).toBe(false);
      expect(
        shouldUseSilentMudTurn({
          subscriptionTier: 'free',
          openingComplete: true,
          playerInput: line,
        })
      ).toBe(false);
      expect(storyBeatWriterPath(state, line)).toBe('callGm');
      expect(classifyResponsePath({ state, playerInput: line, subscriptionTier: 'free' })).toBe('E');
      const body = assemblePacketStitch(buildCompletedEventPacket(state, line, { typed: true }));
      expect(body).toBe('');
      expect(isDroughtStubProse(body)).toBe(false);
      callGm(line);
    }
    expect(callGm).toHaveBeenCalledTimes(4);
    expect(callGm).toHaveBeenCalledWith(SIGN_READ);
    expect(callGm).toHaveBeenCalledWith('Wait');
    expect(callGm).toHaveBeenCalledWith('Look around');
    expect(callGm).toHaveBeenCalledWith('Who are you');
  });

  it('writer miss after empty GM is empty (honest Try again upstream), not Dust hung', () => {
    const drought =
      'Dust hung at a Crown archive stack behind iron mesh. Whatever you tried had already happened.';
    expect(isDroughtStubProse(drought)).toBe(true);
    const miss = bookBodyAfterWriterMiss(crown(), buildCompletedEventPacket(crown(), SIGN_READ, { typed: true }), SIGN_READ, '');
    expect(miss.prose).toBe('');
    expect(miss.prose).not.toMatch(DROUGHT);
  });

  it('live and Fate skip premade continue after sceneWritten', () => {
    const live = readFileSync(resolve(__dirname, './useGame.ts'), 'utf8');
    const fate = readFileSync(resolve(__dirname, './fateAutoplay.ts'), 'utf8');
    const turn = readFileSync(resolve(__dirname, './resolveTurn.ts'), 'utf8');
    expect(live).toContain('resolveTurn');
    expect(turn).toContain('openingSceneWritten');
    expect(turn).toContain('bookBodyAfterWriterMiss');
    expect(turn).toContain('callGm');
    expect(fate).toContain('resolveTurnHeadless');
    expect(turn).toContain('buildFailedStorytellerPage');
    expect(turn).toContain('applyOpeningAnswer');
  });
});
