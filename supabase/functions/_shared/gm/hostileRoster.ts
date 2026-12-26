/**
 * One living-hostile roster. Encounter records and NPC state own hostility.
 * A display name is never enough.
 */
import type { GameState } from './types.ts';

function personKey(name: string): string {
  return (name ?? '').replace(/^(?:the|a|an)\s+/i, '').trim().toLowerCase();
}

function samePerson(a: string, b: string): boolean {
  const left = personKey(a);
  const right = personKey(b);
  if (!left || !right) return false;
  return left === right || left.startsWith(`${right} `) || right.startsWith(`${left} `);
}

function defeatedNameSet(state: GameState): Set<string> {
  return new Set(
    [
      ...(state.defeatedFoes ?? []),
      (state.activeEncounter?.hp ?? 1) <= 0 ? state.activeEncounter?.name : '',
      state.sceneFacts?.lastKill?.name,
    ]
      .map((name) => (name ?? '').trim().toLowerCase())
      .filter(Boolean),
  );
}

function isLivingName(state: GameState, name: string): boolean {
  const key = name.trim().toLowerCase();
  if (!key) return false;
  const pc = (state.character?.name ?? '').trim().toLowerCase();
  if (pc && key === pc) return false;
  const dead = defeatedNameSet(state);
  if ([...dead].some((row) => row === key || row.includes(key) || key.includes(row))) return false;
  return true;
}

function liveRoadEncounter(state: GameState) {
  const enc = state.journey?.encounter;
  if (!enc || enc.escaped || enc.lost) return null;
  return enc;
}

function presentNames(state: GameState): string[] {
  const here = (state.currentLocation ?? '').trim().toLowerCase();
  const road = liveRoadEncounter(state);
  const names = [
    ...(state.sceneFacts?.present ?? []),
    ...(state.npcMemories ?? [])
      .filter((row) => {
        const loc = (row.location ?? '').trim().toLowerCase();
        return !!loc && loc === here;
      })
      .map((row) => row.npcName),
    (state.activeEncounter?.hp ?? 1) > 0 ? state.activeEncounter?.name : '',
    road?.name,
    road?.kind === 'thugs' ? 'thugs' : '',
  ]
    .map((name) => (name ?? '').trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const name of names) {
    if (!out.some((row) => samePerson(row, name))) out.push(name);
  }
  return out;
}

function dispositionHostile(state: GameState, name: string): boolean {
  return (state.npcMemories ?? []).some((row) => samePerson(row.npcName ?? '', name) && (row.disposition ?? row.attitude) === 'hostile');
}

/** True when this living name is a hostile on the encounter or NPC record. */
export function isLivingHostile(state: GameState, name: string): boolean {
  const want = (name ?? '').trim();
  if (!want || !isLivingName(state, want)) return false;
  const encounter = (state.activeEncounter?.name ?? '').trim();
  if (encounter && (state.activeEncounter?.hp ?? 1) > 0 && samePerson(encounter, want)) return true;
  const road = liveRoadEncounter(state);
  if (road && (road.kind === 'thugs' || road.kind === 'monster' || road.kind === 'undead' || road.kind === 'villain' || road.dangerous)) {
    if (road.name && samePerson(road.name, want)) return true;
    if (road.kind === 'thugs' && samePerson('thugs', want)) return true;
  }
  return dispositionHostile(state, want);
}

/** Authoritative living hostiles for this turn. */
export function livingHostileRoster(state: GameState): string[] {
  const names: string[] = [];
  const encounter = (state.activeEncounter?.name ?? '').trim();
  if (encounter && (state.activeEncounter?.hp ?? 1) > 0 && isLivingName(state, encounter)) names.push(encounter);
  const road = liveRoadEncounter(state);
  if (road && (road.kind === 'thugs' || road.dangerous || road.kind === 'monster' || road.kind === 'undead' || road.kind === 'villain')) {
    const label = (road.name ?? '').trim() || (road.kind === 'thugs' ? 'thugs' : '');
    if (label && isLivingName(state, label) && !names.some((row) => samePerson(row, label))) names.push(label);
    if (road.kind === 'thugs' && !names.some((row) => samePerson(row, 'thugs'))) names.push('thugs');
  }
  for (const name of presentNames(state)) {
    if (isLivingHostile(state, name) && !names.some((row) => samePerson(row, name))) names.push(name);
  }
  return names;
}
