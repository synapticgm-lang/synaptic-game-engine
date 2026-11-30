/**
 * Shared open-thread helpers (no imports of director / openThreads).
 * Keeps director ↔ openThreads free of init cycles.
 */

import type { GameState, NpcMemory } from './types';
import { mentionsName, peopleHere } from './chipLegality';

/**
 * Bible hooks are GM notes shaped `Label: essay` (Secret / Moral anchor / Obstacle…).
 * Structural colon-label — not a deny-list of words. Never a player chip topic.
 */
export function isGmFacingNote(text: string): boolean {
  return /^[A-Za-z][A-Za-z0-9 /&'-]{0,40}:\s+\S/.test((text ?? '').trim());
}

/**
 * Want used on Follow-up / Ask-about chips: the agenda's player-facing topic only.
 * Brief 53 — never motive lines, need strings, or a pretty-printed want sentence.
 */
export function npcChipWant(m: NpcMemory): string {
  return (m.goal?.topic ?? '').trim();
}

/** Whether the NPC for an agenda / npc-goal thread is in the current scene. */
export function npcGoalPersonHere(state: GameState, npcId: string, npcName?: string): boolean {
  const name = (npcName ?? (npcId.startsWith('npc:') ? npcId.slice(4) : npcId)).trim();
  if (!name && !npcId) return false;
  const here = peopleHere(state);
  for (let i = 0; i < here.length; i++) {
    const h = here[i]!;
    if (name && (mentionsName(h, name) || mentionsName(name, h))) return true;
    const bare = npcId.startsWith('npc:') ? npcId.slice(4) : npcId;
    if (bare && (mentionsName(h, bare) || mentionsName(bare, h))) return true;
  }
  return false;
}
