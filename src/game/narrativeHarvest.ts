/** Harvest only registry names. Place names blanked here are this turn's road stop plus hubs, places and rooms. */

import type { GameState, LoreCard } from './types';
import type { LedgerRef, TokenUseRef } from './completedEventPacket';
import { harvestCrowdIntoSceneFacts } from './crowdAuthority';
import { harvestHookIntoSceneFacts } from './hookLock';
import { looksLikeGeographyInvent, isLegalMapPlace } from './worldMapAuthority';
import { isCommonNounPersonName, isFunctionWordPersonToken, isHubRoleCompoundToken, isNonPersonNameToken } from './chromeAuthority';
import { compileNounAllowlist, mentionAllowlistHas } from './completedEventPacket';
import { canHarvestAsNamedPerson } from './entityRegistry';
import { npcRecordNames, resolveNpcRecord } from './npcRecords';
import { openingCastNames } from './openingEstablishment';
import { matchesLastKillName } from './combatAuthority';
import { harvestRoleOccupancy } from './closedScenePerson';
import { applyPyoaCharterProseBurn } from './pyoaBranchLedger';
import {
  isLeaveBehindFarewell,
  locationChangedRecently,
  openingPinNames,
} from './sceneContextTail';
import { isPlannerUiPersonToken } from './chromeAuthority';
import { isNeverCastTitle } from './neverCast';
import { applyClosedFactHarvest } from './closedFactLedger';
import { hubAliasLabels, hubsForBibleId } from './outdoorHubs';
import { roadMeetingLabel } from './travelJourney';
import { seat, setPresentList } from './presentAuthority';

function extractRegisteredNpcs(prose: string, bibleId: string | null | undefined, state: GameState): string[] {
  if (!prose?.trim()) return [];
  
  // Get all valid NPCs for this campaign
  const validNpcs = npcRecordNames(state);
  if (!validNpcs.length) return [];
  
  const found = new Set<string>();
  const lower = prose.toLowerCase();
  
  // Only find NPCs that are explicitly in the registry AND eligible as named people
  for (const npcName of validNpcs) {
    if (!canHarvestAsNamedPerson(npcName, bibleId, validNpcs)) continue;
    const npcLower = npcName.toLowerCase();
    // Simple word boundary check
    const pattern = new RegExp(`\\b${npcLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (pattern.test(lower)) {
      found.add(npcName);
    }
  }
  
  // Also check for explicit <npc>Name</npc> tags (if LLM uses them)
  const tagPattern = /<npc>([^<]+)<\/npc>/gi;
  let tagMatch: RegExpExecArray | null;
  while ((tagMatch = tagPattern.exec(prose))) {
    const taggedName = (tagMatch[1] ?? '').trim();
    if (taggedName.length >= 2 && canHarvestAsNamedPerson(taggedName, bibleId, validNpcs)) {
      found.add(taggedName);
    }
  }
  
  return [...found].slice(0, 8);
}

/** The prose with known place names blanked: hubs, aliases, the save's places, this turn's road stop, dungeon rooms. */
export function maskPlaceNames(state: GameState, prose: string): string {
  const handed = compileNounAllowlist(state);
  const stops: string[] = [];
  for (const stop of Object.values(state.routeStops ?? {}).flat()) {
    const want = stop.name.toLowerCase();
    for (const n of handed) {
      if (n.toLowerCase() !== want) continue;
      stops.push(want.startsWith('the ') ? stop.name.slice(4) : stop.name);
      break;
    }
  }
  const names = [
    ...hubsForBibleId(state.campaignBibleId).flatMap((h) => [h.name, ...hubAliasLabels(h)]),
    ...(state.places ?? []).map((p) => p.name),
    ...stops,
    ...(state.activeDungeon?.nodes ?? []).map((n) => n.name),
  ]
    .map((n) => (n ?? '').replace(/\s+/g, ' ').trim())
    .filter((n) => n.split(' ').length >= 2 || /['’]s\b/.test(n))
    .sort((a, b) => b.length - a.length);
  let out = prose;
  for (const n of names) {
    const esc = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['’]/g, "['’]");
    out = out.replace(new RegExp(`\\b${esc}\\b`, 'gi'), ' ');
  }
  return out;
}

/** Lock B — harvest multi-word proper names / hub contacts from prose (not COMMON_NPCS). */
function extractProperNamesFromProse(prose: string, bibleId: string | null | undefined, state: GameState): string[] {
  if (!prose?.trim()) return [];
  const knownNames = npcRecordNames(state);
  if (!knownNames.length) return [];
  const found = new Set<string>();
  const patterns = [
    /\b(?:Brother|Sister|Father|Captain|High Chanter|Envoy)\s+[A-Z][a-z'-]+\b/g,
    /\b[A-Z][a-z'-]+\s+[A-Z][a-z'-]+\b/g,
    /\bWren\s+Holt\b/g,
  ];
  const knownLow = new Set(knownNames.map((n) => n.toLowerCase()));
  for (const re of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(prose))) {
      const name = (m[0] ?? '').trim();
      // T10U — cast / bible only. Never invent novel Title-Case pairs ("Then Jax") from prose.
      if (
        name.length >= 3
        && knownLow.has(name.toLowerCase())
        && canHarvestAsNamedPerson(name, bibleId, knownNames)
      ) {
        found.add(name);
      }
    }
  }
  return [...found];
}

function ensureNpcLore(lorebook: LoreCard[], name: string, turn: number, hasRecord = true): LoreCard[] {
  if (lorebook.some((c) => c.name.toLowerCase() === name.toLowerCase() && c.type === 'npc')) {
    return lorebook.map((c) =>
      c.name.toLowerCase() === name.toLowerCase() && c.type === 'npc'
        ? { ...c, lastSeenTurn: turn, revealed: true }
        : c
    );
  }
  if (!hasRecord) return lorebook;
  return [
    ...lorebook,
    {
      id: `harvest-npc-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}`,
      name,
      type: 'npc',
      keywords: [name],
      summary: `Met in play. Details unfold through conversation.`,
      lastSeenTurn: turn,
      revealed: true,
    },
  ];
}

export function harvestNarrativeIntoLedger(
  state: GameState,
  prose: string,
  turn: number,
  bound?: { refs?: TokenUseRef[]; refEnum?: LedgerRef[] }
): GameState {
  return harvestNarrativePeople(state, prose, turn, bound).state;
}

/**
 * Same harvest, plus the named people the committed beat showed. Meetings are written from
 * these names by `npcMemory.applySocialLedgerTurn`, not here.
 */
export function harvestNarrativePeople(
  state: GameState,
  prose: string,
  turn: number,
  bound?: { refs?: TokenUseRef[]; refEnum?: LedgerRef[] }
): { state: GameState; people: string[] } {
  if (!prose?.trim()) return { state, people: [] };

  const refEnum = bound?.refEnum ?? state.completedEvent?.refEnum ?? [];
  const fromTokenRefs = (bound?.refs ?? state.completedEvent?.tokenRefs ?? [])
    .filter((r) => r.use === 'speaker' || r.use === 'actor' || r.use === 'addressed')
    .map((r) => {
      const row = refEnum.find(
        (e) => e.tok === r.tok || (!!r.id && e.id.toLowerCase() === r.id.toLowerCase())
      );
      return row && row.klass !== 'meeting' ? row.display : '';
    })
    .filter(Boolean);

  // 14a — occupancy from refs; road meeting name/label is EVENT, never present.
  const enc = state.journey?.encounter;
  let peopleProse = maskPlaceNames(state, prose);
  for (const bit of [enc?.name, enc ? roadMeetingLabel(enc.kind) : '']) {
    const n = (bit ?? '').trim();
    while (n) {
      const at = peopleProse.toLowerCase().indexOf(n.toLowerCase());
      if (at < 0) break;
      peopleProse = `${peopleProse.slice(0, at)} ${peopleProse.slice(at + n.length)}`;
    }
  }
  const registeredNpcs = (fromTokenRefs.length ? fromTokenRefs : [
    ...extractRegisteredNpcs(peopleProse, state.bibleId ?? state.campaignBibleId, state),
    ...extractProperNamesFromProse(peopleProse, state.bibleId ?? state.campaignBibleId, state),
  ]).filter((n, i, arr) => arr.findIndex((x) => x.toLowerCase() === n.toLowerCase()) === i);
  
  if (!registeredNpcs.length) {
    const crowded = {
      ...state,
      sceneFacts: harvestHookIntoSceneFacts(
        harvestCrowdIntoSceneFacts(state.sceneFacts, prose, turn),
        prose,
        turn
      ),
    };
    return {
      state: applyClosedFactHarvest(
        applyPyoaCharterProseBurn(harvestRoleOccupancy(crowded, prose), prose),
        prose
      ),
      people: [],
    };
  }

  const next = state;
  let lorebook = [...(next.lorebook ?? [])];
  const npcMemories = next.npcMemories ?? [];
  let people: string[] = [];
  const present = new Set([...(next.sceneFacts?.present ?? [])]);

  const traveled = locationChangedRecently(state);
  const openingPins = openingPinNames(state).map((n) => n.toLowerCase());
  const leaveBehindBeat = isLeaveBehindFarewell(prose);
  const companionsKeep = new Set<string>();
  if (state.companion) companionsKeep.add(state.companion.toLowerCase());
  for (const c of state.companions ?? []) {
    if (c.name) companionsKeep.add(c.name.toLowerCase());
  }

  const ledgerNouns = compileNounAllowlist(state, openingCastNames(state));
  // T10Q5 — this-turn speaker/actor/addressed refs are already on the writer page. compileRefEnum
  // extras drop anyone not yet in peopleHere, so allowlist alone cannot seat a newly painted name;
  // license those displays directly (and skip the allowlist gate for fromTokenRefs below).
  for (const r of bound?.refEnum ?? []) {
    if (!r.display || (r.klass !== 'person' && r.klass !== 'companion')) continue;
    if (!mentionAllowlistHas(ledgerNouns, r.display)) ledgerNouns.push(r.display);
  }
  const licensedByRefs = new Set(fromTokenRefs.map((n) => n.trim().toLowerCase()));
  const pc = state.character?.name?.trim().toLowerCase() ?? '';
  const pcFirst = pc.split(/\s+/)[0] ?? '';
  const isPc = (n: string) => {
    const l = n.trim().toLowerCase();
    if (!pc) return false;
    if (l === pc || (!/\s/.test(l) && l === pcFirst)) return true;
    // T10U — discourse glue + PC name ("Then Jax") is still the PC, never an NPC entity.
    const parts = l.split(/\s+/);
    return parts.length === 2 && parts[1] === pcFirst && /^(then|next|after|before|later|now|so|well)$/i.test(parts[0]!);
  };
  // A bare first name is the full-name person already known by it; two with that first name: neither.
  const fullNames = () => [...new Set([...present, ...registeredNpcs, ...npcMemories.map((m) => m.npcName)])]
    .filter((n) => /\s/.test(n.trim()) && !isPc(n));
  const foldFirstName = (n: string): string | null => {
    if (/\s/.test(n.trim())) return n;
    const key = n.trim().toLowerCase();
    const hits = fullNames().filter((f) => f.trim().split(/\s+/)[0]!.toLowerCase() === key);
    return hits.length === 0 ? n : hits.length === 1 ? hits[0]! : null;
  };
  for (const raw of registeredNpcs) {
    if (isPc(raw)) continue;
    const name = foldFirstName(raw);
    if (!name) continue;
    if (!canHarvestAsNamedPerson(name, state.bibleId ?? state.campaignBibleId, npcRecordNames(state))) {
      console.warn(`[narrativeHarvest 02j] Rejected role/anonymous NPC: ${name}`);
      continue;
    }
    // 13c — registry membership is not occupancy. Hall-talk invents (Orel Vane) stay off present[].
    // T10Q5 — this-turn bound refs already licensed the name on the page; seat them.
    if (!licensedByRefs.has(name.toLowerCase()) && !mentionAllowlistHas(ledgerNouns, name)) {
      continue;
    }
    if (isPlannerUiPersonToken(name)) continue;
    if (isNeverCastTitle(name, state)) continue;
    const leftBehind = (state.sceneFacts?.leftBehind ?? []).map((n) => n.toLowerCase());
    if (
      traveled
      && (
        openingPins.includes(name.toLowerCase())
        || leftBehind.includes(name.toLowerCase())
        || /^(handler|priests?)$/i.test(name)
      )
    ) {
      continue;
    }
    if (leaveBehindBeat && traveled && !companionsKeep.has(name.toLowerCase())) continue;
    const lastKill = state.sceneFacts?.lastKill;
    if (
      lastKill?.outcome === 'victory' &&
      !state.activeEncounter &&
      matchesLastKillName(name, lastKill)
    ) {
      continue;
    }
    const defeated = (state.defeatedFoes ?? []).map((n) => n.trim().toLowerCase());
    if (defeated.some((n) => n && (n === name.toLowerCase() || name.toLowerCase().includes(n) || n.includes(name.toLowerCase())))) {
      continue;
    }
    // P0-3 Batch 02f: They / Child / hub-role compounds never enter present[] / CAST.
    if (isNonPersonNameToken(name) || isHubRoleCompoundToken(name)) continue;
    if (isCommonNounPersonName(name, openingCastNames(state))) continue;
    
    // Skip if this string is actually a map settlement (already canonical)
    if (isLegalMapPlace(next, name) && looksLikeGeographyInvent(name)) continue;
    // Prose may mention a registered person. It cannot seat someone who was not already here.
    const alreadyHere = [...present].some((row) => row.toLowerCase() === name.toLowerCase())
      || companionsKeep.has(name.toLowerCase());
    if (!alreadyHere) continue;

    lorebook = ensureNpcLore(lorebook, name, turn, !!resolveNpcRecord({ ...next, npcMemories }, name));
    if (!people.some((p) => p.toLowerCase() === name.toLowerCase())) people.push(name);
    present.add(name);
  }

  const lastKill = state.sceneFacts?.lastKill;
  let presentList = [...present];
  if (lastKill?.outcome === 'victory' && !state.activeEncounter) {
    presentList = presentList.filter((p) => !matchesLastKillName(p, lastKill));
  }
  presentList = presentList.filter((p) => !isPlannerUiPersonToken(p) && !isNeverCastTitle(p, state) && !isFunctionWordPersonToken(p) && !isCommonNounPersonName(p, openingCastNames(state)));
  presentList = [...new Set(
    presentList.filter((p) => !isPc(p)).map(foldFirstName).filter((p): p is string => !!p)
  )];
  const roadSkip = new Set<string>();
  for (const bit of [enc?.name, enc ? roadMeetingLabel(enc.kind) : '']) {
    const k = (bit ?? '').trim().toLowerCase();
    if (k) roadSkip.add(k);
  }
  if (roadSkip.size) {
    presentList = presentList.filter((p) => !roadSkip.has(p.toLowerCase()));
    people = people.filter((p) => !roadSkip.has(p.toLowerCase()));
  }
  // T10Q5fix / T10SM1 — REPLACE present with the harvested list (fold bare first names, drop
  // PC) via setPresentList, then seat() to stamp HERE location + present flag. ADD-only seat
  // left stale bare names / PC on the prior list (s73 fold test).
  const capped = presentList.slice(0, 12);
  let withNames = setPresentList({ ...next, lorebook }, capped);
  for (const name of capped) {
    withNames = seat(withNames, name);
  }
  const crowded = { ...withNames, sceneFacts: harvestHookIntoSceneFacts(harvestCrowdIntoSceneFacts(withNames.sceneFacts!, prose, turn), prose, turn) };
  return { state: applyClosedFactHarvest(applyPyoaCharterProseBurn(harvestRoleOccupancy(crowded, prose), prose), prose), people };
}

/** Strip / rewrite invented city/town names that are not on the world map. */
export function scrubInventedGeography(
  prose: string,
  state: GameState
): string {
  if (!prose || !state.worldAtlas?.settlements?.length) return prose;
  // Soft: replace "the city of X" when X unknown with nearest settlement name
  return prose.replace(
    /\b(?:the\s+)?(?:city|town|village|port)\s+of\s+([A-Z][a-zA-Z' -]{2,40})\b/g,
    (full, rawName: string) => {
      const name = rawName.trim();
      if (isLegalMapPlace(state, name)) return full;
      const fallback =
        state.worldAtlas!.settlements!.find((s) =>
          s.regionId === state.worldAtlas!.currentRegionId
        )?.name ?? state.worldAtlas!.settlements![0]!.name;
      return full.replace(name, fallback);
    }
  );
}
