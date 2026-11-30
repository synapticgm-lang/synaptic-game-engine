/**
 * Brief 54 — live writer packet must not call a committed pick "unchanged".
 * Built from #97 live FAIL tapes (RPG T1 Quick start; LitRPG T5 Get bearings).
 * Sanity only; person-read live game is acceptance.
 */
import { describe, expect, it } from 'vitest';
import {
  buildCompletedEventPacket,
  formatWriterFacingEvent,
  resolveActionIdFromState,
  resolveOutcome,
  verbFromActionId,
} from './completedEventPacket';
import { createInitialState } from './defaults';
import { derivedJournalQuest } from './liveOpening';
import { attachOpeningInstance, type OpeningHookSnapshot } from './openingInstance';
import { ORIGIN_QUICK_START_CHIP } from './rules/rpgOrigin';
import { collectSceneAffordances } from './sceneAffordances';
import { emptySceneFacts } from './sceneFacts';
import { stepOriginCreation } from './storyRpgProgress';
import type { GameState } from './types';

/** #97 RPG T1 — salt-road-heist, Ortleholt Road opening already on the book. */
const rpgHook: OpeningHookSnapshot = {
  place: { id: 'live-ortleholt', kind: 'road' },
  cast: [{ id: 'live-cast-vessa', role: 'fixer', pronouns: 'she/her', durability: 'durable' }],
  offer: { items: [] },
  rite: { steps: [{ id: 'live-rite-name', label: 'Give a name' }] },
  beatOrder: ['arrive'],
  location: 'Ortleholt Road',
  whoHere: 'Vessa waiting at the corner table',
  openingOffer: '',
  pressingNeed: 'Vessa wants a cutter and a name.',
  page1:
    'The Salt Road runs straight as a hangman\'s rope. Ortleholt Road smells of wet gravel. Vessa waits.',
};

/** #97 LitRPG T5 — Cottershaw Loft, Get your bearings chip from place-bound open step. */
const loftHook: OpeningHookSnapshot = {
  place: { id: 'live-cottershaw', kind: 'loft' },
  cast: [{ id: 'live-cast-joss', role: 'handler', pronouns: 'he/him', durability: 'durable' }],
  offer: { items: [{ id: 'live-kit', label: 'hay-loft kit', carryable: true }] },
  rite: { steps: [{ id: 'live-rite-name', label: 'Give a name' }] },
  beatOrder: ['arrive', 'offer'],
  location: 'Cottershaw Loft',
  whoHere: 'Joss waiting with a hay-loft kit',
  openingOffer: 'Joss offers a hay-loft kit, or you keep your own kit.',
  pressingNeed: 'Joss wants a name on the register.',
  page1:
    'The light let go into hay. Cottershaw Loft rafters ran off into dark. Joss cleared the hatch.',
};

function rpgAfterOriginQuickStart(): GameState {
  let state = createInitialState('Salt Road Heist', 'rpg') as GameState;
  state.campaignBibleId = 'salt-road-heist';
  state.seed = '97-rpg-t1';
  state = attachOpeningInstance(state, rpgHook, rpgHook.page1);
  const place = state.openingEstablishment!.instance!.placeName;
  state = {
    ...state,
    currentLocation: place,
    turn: 0,
    openingEstablishment: {
      ...state.openingEstablishment!,
      complete: true,
      pending: [],
      sceneWritten: true,
      sceneProse: rpgHook.page1,
      answers: { name: 'Osbert Wainwright', where: place },
    },
    character: { ...state.character, name: 'Osbert Wainwright', origin: undefined },
    sceneFacts: { ...emptySceneFacts(0), present: ['Vessa'] },
    quests: [],
  };
  state = { ...state, quests: [derivedJournalQuest(state)] };
  const step = stepOriginCreation(state, ORIGIN_QUICK_START_CHIP);
  expect(step).not.toBeNull();
  expect(step!.state.character.origin).toBeTruthy();
  // Live path: commitOfferedTurn rebuilds the next pad; origin id still resolves from character.origin.
  return { ...step!.state, offeredPad: null };
}

function litrpgAtLoftWithBearingsPad(): {
  state: GameState;
  label: string;
  actionId: string;
  entityId: string;
  place: string;
} {
  let state = createInitialState(undefined, 'litrpg') as GameState;
  state.campaignBibleId = 'summoned-pact';
  state.seed = '97-litrpg-t5';
  state = attachOpeningInstance(state, loftHook, loftHook.page1);
  const place = state.openingEstablishment!.instance!.placeName;
  state = {
    ...state,
    currentLocation: place,
    turn: 5,
    openingEstablishment: {
      ...state.openingEstablishment!,
      complete: true,
      pending: [],
      sceneWritten: true,
      sceneProse: loftHook.page1,
      answers: { name: 'Avery Walsh', where: place },
    },
    character: { ...state.character, name: 'Avery Walsh' },
    sceneFacts: { ...emptySceneFacts(5), present: ['Joss'] },
    quests: [],
  };
  state = { ...state, quests: [derivedJournalQuest(state)] };
  const label = `Get your bearings in ${place}`;
  const aff = collectSceneAffordances(state).find((a) => a.label === label);
  expect(aff).toBeTruthy();
  expect(aff!.actionId).toBeTruthy();
  expect(aff!.entityId).toBeTruthy();
  const withPad: GameState = {
    ...state,
    offeredPad: {
      turn: 5,
      choices: [label],
      chips: [
        {
          actionId: aff!.actionId,
          label,
          kind: 'affordance',
          entityId: aff!.entityId,
          slotCategory: 'scene',
        },
      ],
    },
  };
  return {
    state: withPad,
    label,
    actionId: aff!.actionId,
    entityId: aff!.entityId!,
    place,
  };
}

describe('brief 54 live packet must not say unchanged', () => {
  it('#97 RPG T1 Quick start: chose outcome, not unchanged; no no-op writer line', () => {
    const state = rpgAfterOriginQuickStart();
    const originId = `origin:${state.character.origin}`;
    expect(resolveActionIdFromState(state, ORIGIN_QUICK_START_CHIP)).toBe(originId);
    expect(verbFromActionId(originId)).toBe('chose');
    expect(resolveOutcome(state, 'chose', ORIGIN_QUICK_START_CHIP)).not.toBe('unchanged');

    const packet = buildCompletedEventPacket(state, ORIGIN_QUICK_START_CHIP);
    expect(packet.actionId).toBe(originId);
    expect(packet.verb).toBe('chose');
    expect(packet.outcome).not.toBe('unchanged');
    const facing = formatWriterFacingEvent(packet);
    expect(facing).toMatch(new RegExp(`ACTION ID:\\s*${originId}`));
    expect(facing).not.toContain('Committed facts did not change this turn');
  });

  it('#97 LitRPG T5 Get bearings: look/inspect verb + place target, not unchanged talk', () => {
    const { state, label, actionId, entityId, place } = litrpgAtLoftWithBearingsPad();
    expect(actionId).not.toBe('quest:open-step:act');
    expect(entityId).not.toBe('quest:open-step');
    expect(entityId.toLowerCase()).toContain(place.toLowerCase());

    const verb = verbFromActionId(actionId);
    expect(verb).toBe('inspected');
    expect(verb).not.toBe('spoke');
    expect(verb).not.toBe('acted');
    expect(resolveOutcome(state, verb, label)).not.toBe('unchanged');

    const packet = buildCompletedEventPacket(state, label);
    expect(packet.actionId).toBe(actionId);
    expect(packet.verb).toBe('inspected');
    expect(packet.outcome).not.toBe('unchanged');
    expect(packet.targetIds?.some((id) => id.toLowerCase().includes(place.toLowerCase()))).toBe(true);
    const facing = formatWriterFacingEvent(packet);
    expect(facing).not.toContain('Committed facts did not change this turn');
    expect(facing).not.toMatch(/ACTION ID:\s*quest:open-step:act/);
  });
});
