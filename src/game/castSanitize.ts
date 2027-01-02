/**
 * Only registered game systems create people. A save may still hold a name that prose once minted.
 * Those names leave actionable presence. Their memory rows stay, marked so they are not offered again.
 */
import { resolveActiveCampaignBible } from './campaignSeed';
import { openingCastNames } from './openingEstablishment';
import { exitNpc, unseat } from './presentAuthority';
import type { GameState, NpcMemory } from './types';

const keyOf = (name: string) => (name ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

/** Names the engine itself put in the world: bible roster, opening cast, companions, encounters, generated sheets. */
export function registeredPersonNames(state: GameState): Set<string> {
  const names = new Set<string>();
  const add = (raw?: string | null) => {
    const key = keyOf(raw ?? '');
    if (key) names.add(key);
  };
  const bible = resolveActiveCampaignBible(state);
  for (const npc of bible?.keyNPCs ?? []) {
    add(npc.name);
    for (const alias of npc.aliases ?? []) add(alias);
  }
  for (const name of openingCastNames(state)) add(name);
  for (const row of state.companions ?? []) add(row.name);
  add(state.activeEncounter?.name);
  add(state.sceneFacts?.pendingEncounter?.name);
  add(state.journey?.encounter?.name);
  for (const memory of state.npcMemories ?? []) {
    if (hasEngineOrigin(memory)) {
      add(memory.npcName);
      for (const alias of memory.aliases ?? []) add(alias);
    }
  }
  return names;
}

function hasEngineOrigin(memory: NpcMemory): boolean {
  return !!(
    memory.sheet
    || memory.durability
    || memory.listedSignature
    || memory.roleHint
    || memory.motiveLines?.length
  );
}

function legitimate(name: string, registered: Set<string>): boolean {
  const key = keyOf(name);
  if (!key) return false;
  if (registered.has(key)) return true;
  const first = key.split(/\s+/)[0] ?? '';
  return [...registered].some((known) => known === key || known.startsWith(`${key} `) || known.split(/\s+/)[0] === first && known.includes(' '));
}

/**
 * Strip unverified people from presence, vignette cast, and choice-facing memory.
 * Idempotent. Does not delete the historical memory row.
 */
export function sanitizePhantomCast(state: GameState): { state: GameState; changed: boolean; removed: string[] } {
  const registered = registeredPersonNames(state);
  const removed: string[] = [];
  const note = (name: string) => {
    if (!removed.some((row) => keyOf(row) === keyOf(name))) removed.push(name);
  };
  const unverified = (name: string) => {
    if (legitimate(name, registered)) return false;
    note(name);
    return true;
  };

  let next = state;
  for (const name of [...(state.sceneFacts?.present ?? [])]) {
    if (unverified(name)) next = unseat(next, name, 'repair');
  }
  for (const name of [...(state.sceneFacts?.openVignette?.cast ?? [])]) {
    if (unverified(name)) next = unseat(next, name, 'repair');
  }
  for (const memory of state.npcMemories ?? []) {
    if (!legitimate(memory.npcName, registered)) {
      note(memory.npcName);
      if (!(memory.shouldExit && memory.present === false)) {
        next = exitNpc(next, memory.npcName, 'function-complete');
      }
    }
  }

  const vignette = next.sceneFacts?.openVignette;
  if (vignette) {
    const cast = vignette.cast.filter((name) => legitimate(name, registered));
    if (cast.length !== vignette.cast.length) {
      const facts = next.sceneFacts!;
      next = {
        ...next,
        sceneFacts: {
          ...facts,
          openVignette: cast.length ? { ...vignette, cast } : { ...vignette, cast: [], status: 'closed' },
        },
      };
    }
  }

  if (!removed.length) return { state, changed: false, removed: [] };
  const presentSame = (next.sceneFacts?.present ?? []).join('\0') === (state.sceneFacts?.present ?? []).join('\0');
  const memorySame = (next.npcMemories ?? []).every((memory, i) => memory === (state.npcMemories ?? [])[i]);
  const castSame = (next.sceneFacts?.openVignette?.cast ?? []).join('\0') === (state.sceneFacts?.openVignette?.cast ?? []).join('\0');
  if (presentSame && memorySame && castSame) return { state, changed: false, removed: [] };
  return { state: next, changed: true, removed };
}
