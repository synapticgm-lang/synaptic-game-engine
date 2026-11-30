/**
 * Brief 56 — #97 live FAIL fixtures shared with brief 54's test data shape
 * (RPG Quick start; LitRPG Get bearings). Built from the same public APIs so
 * packet helpers are not copied twice.
 */
import {
  buildCompletedEventPacket,
  formatWriterFacingEvent,
  resolveActionIdFromState,
  resolveOutcome,
  verbFromActionId,
} from '../../game/completedEventPacket';
import { createInitialState } from '../../game/defaults';
import { derivedJournalQuest } from '../../game/liveOpening';
import { attachOpeningInstance, type OpeningHookSnapshot } from '../../game/openingInstance';
import { ORIGIN_QUICK_START_CHIP } from '../../game/rules/rpgOrigin';
import { collectSceneAffordances } from '../../game/sceneAffordances';
import { emptySceneFacts } from '../../game/sceneFacts';
import { stepOriginCreation } from '../../game/storyRpgProgress';
import type { GameState } from '../../game/types';

/** #97 RPG T1 — salt-road-heist, Ortleholt Road opening already on the book. */
export const rpgHook97: OpeningHookSnapshot = {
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
export const loftHook97: OpeningHookSnapshot = {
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

export function rpgAfterOriginQuickStart97(): GameState {
  let state = createInitialState('Salt Road Heist', 'rpg') as GameState;
  state.campaignBibleId = 'salt-road-heist';
  state.seed = '97-rpg-t1';
  state = attachOpeningInstance(state, rpgHook97, rpgHook97.page1);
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
      sceneProse: rpgHook97.page1,
      answers: { name: 'Osbert Wainwright', where: place },
    },
    character: { ...state.character, name: 'Osbert Wainwright', origin: undefined },
    sceneFacts: { ...emptySceneFacts(0), present: ['Vessa'] },
    quests: [],
  };
  state = { ...state, quests: [derivedJournalQuest(state)] };
  const step = stepOriginCreation(state, ORIGIN_QUICK_START_CHIP);
  if (!step) throw new Error('liveFail97: origin Quick start did not settle');
  return { ...step.state, offeredPad: null };
}

export function litrpgAtLoftWithBearingsPad97(): {
  state: GameState;
  label: string;
  actionId: string;
  entityId: string;
  place: string;
} {
  let state = createInitialState(undefined, 'litrpg') as GameState;
  state.campaignBibleId = 'summoned-pact';
  state.seed = '97-litrpg-t5';
  state = attachOpeningInstance(state, loftHook97, loftHook97.page1);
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
      sceneProse: loftHook97.page1,
      answers: { name: 'Avery Walsh', where: place },
    },
    character: { ...state.character, name: 'Avery Walsh' },
    sceneFacts: { ...emptySceneFacts(5), present: ['Joss'] },
    quests: [],
  };
  state = { ...state, quests: [derivedJournalQuest(state)] };
  const label = `Get your bearings in ${place}`;
  const aff = collectSceneAffordances(state).find((a) => a.label === label);
  if (!aff?.actionId || !aff.entityId) throw new Error('liveFail97: bearings affordance missing');
  const withPad: GameState = {
    ...state,
    offeredPad: {
      turn: 5,
      choices: [label],
      chips: [
        {
          actionId: aff.actionId,
          label,
          kind: 'affordance',
          entityId: aff.entityId,
          slotCategory: 'scene',
        },
      ],
    },
  };
  return {
    state: withPad,
    label,
    actionId: aff.actionId,
    entityId: aff.entityId,
    place,
  };
}

export function assertRpgQuickStartPacketOk(state: GameState = rpgAfterOriginQuickStart97()): void {
  const originId = `origin:${state.character.origin}`;
  if (resolveActionIdFromState(state, ORIGIN_QUICK_START_CHIP) !== originId) {
    throw new Error(`expected action id ${originId}`);
  }
  if (verbFromActionId(originId) !== 'chose') throw new Error('expected chose verb');
  if (resolveOutcome(state, 'chose', ORIGIN_QUICK_START_CHIP) === ('unchanged' as never)) {
    throw new Error('chose resolved to unchanged');
  }
  const packet = buildCompletedEventPacket(state, ORIGIN_QUICK_START_CHIP);
  if (packet.outcome === ('unchanged' as never)) throw new Error('packet outcome unchanged');
  const facing = formatWriterFacingEvent(packet);
  if (/Committed facts did not change/i.test(facing)) throw new Error('no-op writer line');
}

export function assertLitrpgBearingsPacketOk(
  built: ReturnType<typeof litrpgAtLoftWithBearingsPad97> = litrpgAtLoftWithBearingsPad97(),
): void {
  const { state, label, actionId, entityId, place } = built;
  if (actionId === 'quest:open-step:act') throw new Error('stale open-step action');
  if (entityId === 'quest:open-step') throw new Error('stale open-step entity');
  if (!entityId.toLowerCase().includes(place.toLowerCase())) {
    throw new Error('bearings entity not place-bound');
  }
  const verb = verbFromActionId(actionId);
  if (verb !== 'inspected') throw new Error(`expected inspected got ${verb}`);
  if (resolveOutcome(state, verb!, label) === ('unchanged' as never)) {
    throw new Error('bearings resolved to unchanged');
  }
  const packet = buildCompletedEventPacket(state, label);
  if (packet.outcome === ('unchanged' as never)) throw new Error('packet outcome unchanged');
  if (!(packet.targetIds ?? []).some((id) => id.toLowerCase().includes(place.toLowerCase()))) {
    throw new Error('packet missing place target');
  }
}
