/**
 * Brief 56 — #98 RPG live FAIL (run 2026-11-30T12-43-39, seed 746289527).
 * After T3 “Call on Vessa: Get your bearings in Varleyholt Road”, completing the
 * derived opening journal (`opening-live-journal`, type main) opened Main Quest
 * Complete. Desired: that quest is not the story's main quest end.
 *
 * Do not fix mainQuestEnd / finishedStoryQuest in brief 56 — this fixture stays red
 * on 0cacf7a5 / current until a later brief owns the engine fix.
 */
import { createInitialState } from '../../game/defaults';
import { derivedJournalQuest } from '../../game/liveOpening';
import { mainQuestEndPrompt } from '../../game/mainQuestEnd';
import { attachOpeningInstance, type OpeningHookSnapshot } from '../../game/openingInstance';
import { finishedMainQuest } from '../../game/rpgEndings';
import { emptySceneFacts } from '../../game/sceneFacts';
import type { GameState, Quest } from '../../game/types';

const varleyHook: OpeningHookSnapshot = {
  place: { id: 'live-varleyholt', kind: 'road' },
  cast: [{ id: 'live-cast-vessa', role: 'fixer', pronouns: 'she/her', durability: 'durable' }],
  offer: { items: [] },
  rite: { steps: [{ id: 'live-rite-name', label: 'Give a name' }] },
  beatOrder: ['arrive'],
  location: 'Varleyholt Road',
  whoHere: 'Vessa at the corner table',
  openingOffer: '',
  pressingNeed: 'Vessa wants a cutter and a name.',
  page1:
    'Varleyholt Road runs damp and grey. Vessa waits at the corner table with two cups.',
};

/** State shaped like post–Get bearings on the #98 tape: opening journal completed. */
export function rpgAfterOpeningBearingsComplete98(): GameState {
  let state = createInitialState('Salt Road Heist', 'rpg') as GameState;
  state.campaignBibleId = 'salt-road-heist';
  state.seed = '746289527';
  state = attachOpeningInstance(state, varleyHook, varleyHook.page1);
  const place = state.openingEstablishment!.instance!.placeName;
  state = {
    ...state,
    currentLocation: place,
    turn: 3,
    playPhase: 'play',
    openingEstablishment: {
      ...state.openingEstablishment!,
      complete: true,
      pending: [],
      sceneWritten: true,
      sceneProse: varleyHook.page1,
      answers: { name: 'Maud Fairweather', where: place },
    },
    character: {
      ...state.character,
      name: 'Maud Fairweather',
      origin: 'criminal',
    },
    sceneFacts: { ...emptySceneFacts(3), present: ['Vessa'] },
    quests: [],
    mainQuestEndSeen: [],
  };
  const journal = derivedJournalQuest(state);
  const completed: Quest = {
    ...journal,
    status: 'completed',
    objectives: (journal.objectives ?? []).map((o) => ({ ...o, completed: true })),
  };
  return { ...state, quests: [completed] };
}

/**
 * Desired behaviour after Get bearings completes the opening journal.
 * Fails on current main (0cacf7a5) while finishedStoryQuest treats opening-live-journal as the story main.
 */
export function assertOpeningJournalIsNotStoryMainEnd(
  state: GameState = rpgAfterOpeningBearingsComplete98(),
): void {
  const finished = finishedMainQuest(state);
  if (finished?.id === 'opening-live-journal') {
    // Engine currently returns this; desired behaviour forbids treating it as story main end.
  }
  const prompt = mainQuestEndPrompt(state);
  if (prompt != null) {
    throw new Error(
      `#98 desired: mainQuestEndPrompt null after opening journal complete; got questId=${prompt.questId}`,
    );
  }
  if (state.playPhase === 'ended') {
    throw new Error('#98 desired: playPhase must not be ended after opening Get bearings');
  }
}
