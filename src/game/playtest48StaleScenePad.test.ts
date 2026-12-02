/**
 * Brief 48 — next options from the scene after the committed action, not a stale pad.
 * H3: no cooldown; H13: place-bound chips use committed placeId / HERE.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { finalSceneOptions } from './finalOptions';
import { derivedJournalQuest, deriveOpeningJournal } from './liveOpening';
import { attachOpeningInstance, type OpeningHookSnapshot } from './openingInstance';
import {
  collectSceneAffordances,
  placeBoundOpenStepChip,
  stampRecentOfferedActions,
} from './sceneAffordances';
import { emptySceneFacts } from './sceneFacts';
import { forwardThreadAffordance } from './openThreads';
import type { GameState, OpenThread } from './types';

const hook: OpeningHookSnapshot = {
  place: { id: 'live-cranemoor', kind: 'square' },
  cast: [{ id: 'live-cast-edda', role: 'handler', pronouns: 'she/her', durability: 'durable' }],
  offer: { items: [{ id: 'live-deal', label: 'a sealed deal', carryable: false }] },
  rite: { steps: [{ id: 'live-rite-name', label: 'Give a name' }] },
  beatOrder: ['arrive', 'offer'],
  location: 'Cranemoor Place',
  whoHere: 'Edda Cinder waiting with a sealed deal',
  openingOffer: 'Edda offers a sealed deal, or you keep your own kit.',
  pressingNeed: 'Edda wants an answer.',
  page1: 'Cranemoor Place holds the morning market. Edda Cinder waits with a sealed deal.',
};

function rpgAt(place: string): GameState {
  const base = createInitialState('Salt Road Heist', 'rpg');
  base.campaignBibleId = 'salt-road-heist';
  base.seed = 'brief-48';
  const attached = attachOpeningInstance(base, hook, hook.page1);
  const openPlace = attached.openingEstablishment!.instance!.placeName;
  const state: GameState = {
    ...attached,
    currentLocation: place === 'OPEN' ? openPlace : place,
    character: { ...attached.character, origin: 'soldier' },
    openingEstablishment: {
      ...attached.openingEstablishment!,
      complete: true,
      pending: [],
      sceneWritten: true,
      answers: { ...(attached.openingEstablishment?.answers ?? {}), where: openPlace },
    },
    turn: 8,
    sceneFacts: { ...emptySceneFacts(8), present: ['Edda Cinder'] },
  };
  return { ...state, quests: [derivedJournalQuest(state)] };
}

function openPlaceOf(state: GameState): string {
  return state.openingEstablishment!.instance!.placeName;
}

describe('brief 48 — stale scene pad', () => {
  it('opening bearings objective carries placeId of the opening place', () => {
    const state = rpgAt('OPEN');
    const place = openPlaceOf(state);
    const journal = deriveOpeningJournal(state);
    expect(journal.objectives.some((o) => o.includes(place))).toBe(true);
    expect(journal.objectivePlaceIds?.some((p) => p === place)).toBe(true);
    const quest = derivedJournalQuest(state);
    const bearings = (quest.objectives ?? []).find((o) => /bearings/i.test(o.description));
    expect(bearings?.placeId).toBe(place);
  });

  it('Get your bearings in X is offered only while HERE is X', () => {
    const atOpen = rpgAt('OPEN');
    const place = openPlaceOf(atOpen);
    const chip = placeBoundOpenStepChip(atOpen);
    expect(chip).toBe(`Get your bearings in ${place}`);
    const padsHere = collectSceneAffordances(atOpen).map((a) => a.label);
    expect(padsHere).toContain(`Get your bearings in ${place}`);

    const away = rpgAt('Harbor Fence');
    expect(placeBoundOpenStepChip(away)).toBeNull();
    const padsAway = collectSceneAffordances(away).map((a) => a.label);
    expect(padsAway.some((l) => l.includes(`Get your bearings in ${openPlaceOf(away)}`))).toBe(false);
  });

  it('finalSceneOptions drops off-site bearings candidates after travel', () => {
    const state = rpgAt('Harbor Fence');
    const place = openPlaceOf(state);
    const stale = `Get your bearings in ${place}`;
    const scene = finalSceneOptions(state, [
      stale,
      'Travel toward Salt Road Waystation',
      'Look around',
      'Wait',
    ]);
    expect(scene).toHaveLength(4);
    expect(scene).not.toContain(stale);
  });

  it('Pursue picked once in this scene is not re-offered until the scene key changes', () => {
    let state = rpgAt('Salt Road Waystation');
    const thread: OpenThread = {
      id: 'quest:opening-live-journal',
      kind: 'quest',
      label: "Edda Cinder's favour",
      entityId: 'quest:opening-live-journal',
      placeId: 'Salt Road Waystation',
      lastSeenTurn: 1,
      resolution: { type: 'quest-complete', questId: 'opening-live-journal' },
    };
    state = {
      ...state,
      openThreads: [thread],
      sceneThreadPlan: {
        plannedTurn: state.turn ?? 8,
        forwardIds: [thread.id],
      },
      sceneFacts: { ...emptySceneFacts(8), present: [] },
    };
    const before = forwardThreadAffordance(state);
    expect(before?.label).toMatch(/^Pursue /i);
    const actionId = before!.actionId;
    expect(collectSceneAffordances(state).some((a) => a.actionId === actionId)).toBe(true);

    state = stampRecentOfferedActions(state, [actionId], actionId);
    expect(collectSceneAffordances(state).some((a) => a.actionId === actionId)).toBe(false);

    // New place key: lead still open — chip may return (brief 19 ranks repeats lower; no cooldown).
    state = {
      ...state,
      currentLocation: 'Salt Road Waystation · yard',
      openThreads: [{ ...thread, placeId: 'Salt Road Waystation · yard' }],
    };
    state = stampRecentOfferedActions(state, ['look:around']);
    expect(forwardThreadAffordance(state)?.actionId).toBe(actionId);
    expect(collectSceneAffordances(state).some((a) => a.actionId === actionId)).toBe(true);
  });

  it('Pursue for a place-bound quest is not offered after leaving that place', () => {
    const open = rpgAt('OPEN');
    const place = openPlaceOf(open);
    const state: GameState = {
      ...rpgAt('Harbor Fence'),
      openThreads: [
        {
          id: 'quest:opening-live-journal',
          kind: 'quest',
          label: "Edda Cinder's favour",
          entityId: 'quest:opening-live-journal',
          placeId: place,
          lastSeenTurn: 1,
          resolution: { type: 'quest-complete', questId: 'opening-live-journal' },
        },
      ],
      sceneThreadPlan: {
        plannedTurn: 8,
        forwardIds: ['quest:opening-live-journal'],
      },
    };
    expect(forwardThreadAffordance(state)).toBeNull();
  });
});
