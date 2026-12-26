/**
 * Active side-quest cap and drop/reclaim for AI-generated side quests.
 * Main / spine quests never count toward the cap and cannot be dropped here.
 */
import type { GameState, Quest } from './types.ts';

const bareName = (s: string) =>
  (s ?? '').toLowerCase().replace(/\s+/g, ' ').trim().replace(/^(?:the|a|an)\s+/, '');

/** Same person match as questGiver.isGiverName, kept local so the edge graph stays small. */
function giverNameMatch(name: string, giver: string): boolean {
  const a = bareName(name);
  const b = bareName(giver);
  if (!a || !b) return false;
  return a === b || ` ${a} `.includes(` ${b} `) || ` ${b} `.includes(` ${a} `);
}

/** Authoritative limit on active side quests. Main and spine quests are never blocked by this. */
export const MAX_ACTIVE_SIDE_QUESTS = 5;

export const SIDE_QUEST_CAP_MESSAGE =
  'You are at the active side-quest limit. Finish or drop a side quest to make room.';

export const QUEST_RECLAIM_KIND = 'quest-reclaim';
const RECLAIM_PREFIX = `${QUEST_RECLAIM_KIND}:`;

const AI_QUEST_ID = /^(gen-|mid-|play-)/;

type QuestJournal = Pick<GameState, 'quests'> & Partial<Pick<GameState, 'droppedQuests' | 'currentLocation' | 'sceneFacts' | 'npcMemories' | 'offeredPad'>>;

export function droppedQuestList(state: QuestJournal): Quest[] {
  return Array.isArray(state.droppedQuests) ? state.droppedQuests : [];
}

/** Older saves have no dropped-quest field; load them with an empty list. */
export function hydrateDroppedQuests(state: GameState): GameState {
  if (Array.isArray(state.droppedQuests)) return state;
  return { ...state, droppedQuests: [] };
}

export function isActiveSideQuest(q: Quest): boolean {
  return q.type === 'side' && q.status === 'active' && q.revealed !== false;
}

export function activeSideQuestCount(state: QuestJournal): number {
  return (state.quests ?? []).filter(isActiveSideQuest).length;
}

export function atSideQuestCap(state: QuestJournal): boolean {
  return activeSideQuestCount(state) >= MAX_ACTIVE_SIDE_QUESTS;
}

export function canAcceptSideQuest(state: QuestJournal, quest?: Quest): boolean {
  if (quest && quest.type === 'main') return true;
  if (quest && (state.quests ?? []).some((q) => q.id === quest.id && isActiveSideQuest(q))) return true;
  return !atSideQuestCap(state);
}

export function isAiGeneratedSideQuest(q: Quest): boolean {
  if (q.type === 'main') return false;
  if (q.blueprintId) return true;
  if (AI_QUEST_ID.test(q.id ?? '')) return true;
  return /\bOPT-2/.test(q.provenance ?? '');
}

export function canDropSideQuest(q: Quest): boolean {
  return isAiGeneratedSideQuest(q) && isActiveSideQuest(q);
}

/** Journal rows plus dropped records, so a dropped blueprint is not offered again as new work. */
export function knownQuestRecords(state: QuestJournal): Quest[] {
  return [...(state.quests ?? []), ...droppedQuestList(state)];
}

export function canPlaceQuestInJournal(state: QuestJournal, quest: Quest): boolean {
  if (quest.type === 'main') return true;
  if (quest.type !== 'side') return true;
  return canAcceptSideQuest(state, quest);
}

/**
 * Keep newly activated side quests only while a slot is free. Main quests always pass.
 * A blocked side that was already on the save stays in its previous state; a brand-new blocked side is left out.
 */
export function admitNewlyActiveSideQuests(
  before: Quest[],
  after: Quest[],
): { quests: Quest[]; blocked: Quest[] } {
  const priorActive = new Set(before.filter(isActiveSideQuest).map((q) => q.id));
  let slots = MAX_ACTIVE_SIDE_QUESTS - after.filter((q) => isActiveSideQuest(q) && priorActive.has(q.id)).length;
  const blocked: Quest[] = [];
  const quests: Quest[] = [];
  for (const q of after) {
    if (!isActiveSideQuest(q) || priorActive.has(q.id)) {
      quests.push(q);
      continue;
    }
    if (slots > 0) {
      slots -= 1;
      quests.push(q);
      continue;
    }
    blocked.push(q);
    const prev = before.find((b) => b.id === q.id);
    if (prev) quests.push(prev);
  }
  return { quests, blocked };
}

export function dropAiSideQuest(
  state: GameState,
  questId: string,
): { state: GameState; ok: boolean; note: string } {
  const quest = (state.quests ?? []).find((q) => q.id === questId);
  if (!quest) return { state, ok: false, note: 'That quest is not in the journal.' };
  if (!canDropSideQuest(quest)) {
    return { state, ok: false, note: 'Only an active generated side quest can be dropped.' };
  }
  const dropped: Quest = { ...quest, status: 'active', revealed: true };
  return {
    state: {
      ...state,
      quests: (state.quests ?? []).filter((q) => q.id !== questId),
      droppedQuests: [...droppedQuestList(state).filter((q) => q.id !== questId), dropped],
    },
    ok: true,
    note: `Dropped ${quest.name}. You can reclaim it later from the Quest Journal.`,
  };
}

export function reclaimDroppedSideQuest(
  state: GameState,
  questId: string,
): { state: GameState; ok: boolean; note: string } {
  const dropped = droppedQuestList(state);
  const quest = dropped.find((q) => q.id === questId);
  if (!quest) return { state, ok: false, note: 'That dropped quest is not on file.' };
  if (atSideQuestCap(state)) {
    return { state, ok: false, note: SIDE_QUEST_CAP_MESSAGE };
  }
  const restored: Quest = {
    ...quest,
    status: 'active',
    revealed: true,
  };
  const without = (state.quests ?? []).filter((q) => q.id !== questId);
  return {
    state: {
      ...state,
      quests: [...without, restored],
      droppedQuests: dropped.filter((q) => q.id !== questId),
    },
    ok: true,
    note: `Reclaimed ${quest.name}.`,
  };
}

function samePlace(a: string | undefined, b: string | undefined): boolean {
  const left = (a ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  const right = (b ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  return !!left && !!right && left === right;
}

/** Dropped AI quests whose giver is present or whose place is the current location. */
export function droppedQuestsHere(state: GameState): Quest[] {
  const here = state.currentLocation;
  const present = state.sceneFacts?.present ?? [];
  return droppedQuestList(state).filter((q) => {
    if (q.giver && present.some((name) => giverNameMatch(name, q.giver!))) return true;
    if (q.giver && (state.npcMemories ?? []).some((m) => m.present && giverNameMatch(m.npcName, q.giver!))) return true;
    return samePlace(q.location, here) || samePlace(q.leadsTo, here);
  });
}

export function droppedQuestReclaimChips(state: GameState): Array<{
  label: string;
  actionId: string;
  kind: typeof QUEST_RECLAIM_KIND;
  slotCategory: 'act';
  entityId: string;
}> {
  return droppedQuestsHere(state).map((q) => ({
    label: `Reclaim ${q.name}`,
    actionId: `${RECLAIM_PREFIX}${q.id}`,
    kind: QUEST_RECLAIM_KIND,
    slotCategory: 'act' as const,
    entityId: q.giver ? `npc:${q.giver}` : `quest:${q.id}`,
  }));
}

function parseReclaimId(actionId: string): string | null {
  if (!actionId.startsWith(RECLAIM_PREFIX)) return null;
  const id = actionId.slice(RECLAIM_PREFIX.length).trim();
  return id || null;
}

/**
 * Reclaim a dropped AI side quest from a pad chip, and note when a dropped quest's giver or place is here.
 */
export function applyDroppedQuestTurn(
  state: GameState,
  input: string,
): { state: GameState; receipts: string[]; cues: string[] } {
  const chips = state.offeredPad?.chips ?? [];
  const typed = (input ?? '').replace(/\s+/g, ' ').trim();
  const hit = chips.find(
    (c) => (c.actionId ?? '') === typed || (c.label ?? '').replace(/\s+/g, ' ').trim().toLowerCase() === typed.toLowerCase(),
  );
  const actionId = hit?.actionId ?? typed;
  const questId = parseReclaimId(actionId);
  const receipts: string[] = [];
  let next = state;
  if (questId) {
    const result = reclaimDroppedSideQuest(next, questId);
    next = result.state;
    receipts.push(result.note);
  }
  return { state: next, receipts, cues: [] as string[] };
}
