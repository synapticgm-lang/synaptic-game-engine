import type { GameState, NpcMemory } from './types.ts';
import { isBlockedPersonChipName, isEmptyRoomPersonSlot } from './chromeAuthority.ts';
import { isCommonRoleNpc } from './entityRegistry.ts';
import { isOutOfTalkingRange } from './hereSpot.ts';
import { UNDERWAY_HERE, underwayHereLabel } from './locationName.ts';
import { resolvePlace } from './places.ts';
import { companionTravelConsent } from './companionAgency.ts';
import { withMemoryPresentFlag } from './presentAuthority.ts';
const SHEET_BOOKKEEPING = /^(?:Bible roster|Introduced in play|Seen in play|Treated kindly|Talked\s*\/\s*asked|Knows the player as|Authored line|Speech:|Flavour seed)/i;
const VOICE_NOTE = /^Speech:/i;
const GENERATOR_TAG = /\b(?:Flavour seed\s*\([^)]*\)\s*:|Bible roster\s*:|\(\s*Datasworn\s*\)|\bDatasworn\s*:)/i;
/** Strip generator / source tags so a trait can be spoken as in-world prose. */
export function stripGeneratorTags(fact: string): string {
  return (fact ?? '')
    .replace(/\bFlavour seed\s*\([^)]*\)\s*:\s*/gi, '')
    .replace(/\bBible roster\s*:\s*/gi, '')
    .replace(/\(\s*Datasworn\s*\)/gi, '')
    .replace(/\bDatasworn\s*:\s*/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}
/** Internal telemetry is never a player-facing memory line. */
export function isInternalMemoryNote(fact: string): boolean {
  const text = fact ?? '';
  return SHEET_BOOKKEEPING.test(text)
    || GENERATOR_TAG.test(text)
    || /Introduced in play|Seen in play|Treated kindly|Talked\s*\/\s*asked|Bible roster:|Flavour seed|\bDatasworn\b|\bT\d+\b/i.test(text)
    || /^(?:manner:\s*)?addressed\.?$/i.test(text.trim())
    || /^manner:/i.test(text.trim());
}
export function sheetMemoryLine(m: NpcMemory, pcName?: string | null): string {
  if (!isMetNpc(m)) return '';
  const pc = (m.knownPlayerName || pcName || '').trim() || 'the player';
  const times = m.meetCount ?? 0;
  const bits: string[] = [];
  // Visit returns only (s73): "has met before" needs meetCount > 0. Same-visit intro stays meetCount 0.
  // T10U — met / introSpoken still carries disposition + "someone they know" so grab/collar cannot invent strangers.
  if (times > 0) bits.push(`has met ${pc} before (${times === 1 ? 'once' : `${times} times`})`);
  if (m.knownPlayerName) bits.push(`knows them as ${m.knownPlayerName}`);
  if (m.disposition && m.disposition !== 'unknown') bits.push(`disposition ${m.disposition}`);
  const history = m.facts.filter((f) => !SHEET_BOOKKEEPING.test(f) && !isInternalMemoryNote(f)).slice(-2);
  if (history.length) bits.push(`remembers: ${history.join('; ')}`);
  const head = bits.length ? `${m.npcName} ${bits.join(', ')}.` : `${m.npcName}.`;
  return `${head} They greet ${pc} as someone they know: no introducing themselves again, no asking the name again.`;
}
export function formatNpcMemoriesForPrompt(
  memories: NpcMemory[] | undefined,
  limit = 6,
  pcName?: string | null
): string {
  const list = (memories ?? []).slice(0, limit);
  if (!list.length) return '(none)';
  return list
    .map((m) => {
      const notes = m.facts.filter((f) => !VOICE_NOTE.test(f) && !isInternalMemoryNote(f)).slice(-3);
      const line = `${m.npcName} [${m.disposition}] — ${(notes.join('; ') || 'no notes')}${
        m.relationshipSummary ? ` | ${m.relationshipSummary}` : ''
      }`;
      const sheet = sheetMemoryLine(m, pcName);
      return sheet ? `${line}\n  ${sheet}` : line;
    })
    .join('\n');
}
export function sheetMemoryLinesHere(state: GameState): string[] {
  return presentNpcRecords(state)
    .map((m) => sheetMemoryLine(m, state.character?.name))
    .filter(Boolean);
}
const SLUG_GAP = /[^a-z0-9]+/g;
const COMPOUND_SPLIT = /\s*(?:,|\band\b|&)\s*/i;
const LEADING_ROLE_WORD = /^(?:the|a|an|tracker|quay-master|auditor|court clerk)\s+/i;
function namesOf(m: NpcMemory): string[] {
  return [m.npcName, ...(m.aliases ?? [])].filter(Boolean);
}
function exactRecord(memories: NpcMemory[], name: string): NpcMemory | undefined {
  const key = name.trim().toLowerCase();
  if (!key) return undefined;
  return memories.find((m) => namesOf(m).some((n) => n.trim().toLowerCase() === key));
}
export function resolveNpcRecord(state: GameState, name: string): NpcMemory | undefined {
  const memories = state.npcMemories ?? [];
  const t = (name ?? '').trim();
  if (!t) return undefined;
  const hit = exactRecord(memories, t);
  if (hit) return hit;
  // Title + remainder: "Auditor Venn Scale" / "Auditor Venn" → Venn Scale (T10Q alias entity).
  const stripped = t.replace(LEADING_ROLE_WORD, '').trim();
  if (stripped && stripped !== t) {
    const sHit = exactRecord(memories, stripped);
    if (sHit) return sHit;
  }
  const space = t.indexOf(' ');
  if (space > 0) {
    const rest = t.slice(space + 1).trim();
    if (rest) {
      const restHit = exactRecord(memories, rest);
      if (restHit) return restHit;
    }
  }
  // Prefix of a known name/alias ("Auditor Venn" ⊂ "Auditor Venn Scale"); single token = given name only.
  const q = (stripped || t).toLowerCase();
  if (q.length >= 3) {
    for (let i = 0; i < memories.length; i++) {
      const m = memories[i]!;
      for (const n of namesOf(m)) {
        const low = n.trim().toLowerCase();
        if (!low) continue;
        if (low === q || low.startsWith(q + ' ')) return m;
        if (!q.includes(' ')) {
          const parts = low.split(/\s+/).filter(Boolean);
          if (parts.length > 1 && parts[0] === q) return m;
        }
      }
    }
  }
  return undefined;
}
export function splitCompoundCastEntry(raw: string, state?: GameState): string[] {
  return (raw ?? '')
    .split(COMPOUND_SPLIT)
    .map((p) => p.trim())
    .map((p) => {
      if (!state) return p;
      const stripped = p.replace(LEADING_ROLE_WORD, '').trim();
      if (stripped !== p && stripped && resolveNpcRecord(state, stripped)) return stripped;
      return p;
    })
    .filter(Boolean);
}
export function canonicalNpcName(state: GameState, name: string): string | undefined {
  return resolveNpcRecord(state, name)?.npcName;
}
export function npcRecordNames(state: GameState): string[] {
  return (state.npcMemories ?? []).flatMap(namesOf);
}
export function recordsForEntries(state: GameState, entries: string[]): NpcMemory[] {
  const out: NpcMemory[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    for (const part of splitCompoundCastEntry(entry, state)) {
      const m = resolveNpcRecord(state, part);
      if (!m || seen.has(m.npcId) || m.memoryOnly) continue;
      seen.add(m.npcId);
      out.push(m);
    }
  }
  return out;
}
function samePlace(a: string | undefined, b: string | undefined): boolean {
  const x = (a ?? '').trim().toLowerCase();
  const y = (b ?? '').trim().toLowerCase();
  return !!x && x === y;
}
export function npcPlacedElsewhere(state: GameState, name: string): boolean {
  const m = resolveNpcRecord(state, name);
  return !!m?.location && !samePlace(m.location, state.currentLocation);
}
function companionRecords(state: GameState): NpcMemory[] {
  // Relationship list is companions[] only (no singular GameState.companion).
  const names = (state.companions ?? []).map((c) => c?.name).filter((n): n is string => !!n);
  const out: NpcMemory[] = [];
  for (const n of names) {
    const m = resolveNpcRecord(state, n);
    if (m && !out.includes(m)) out.push(m);
  }
  return out;
}
export function presentNpcRecords(state: GameState): NpcMemory[] {
  const out: NpcMemory[] = [];
  const seen = new Set<string>();
  const push = (m: NpcMemory) => {
    if (seen.has(m.npcId)) return;
    if (/\bwitness who knows the lead\b/i.test(m.npcName ?? '')) return;
    const defeated = [
      ...(state.defeatedFoes ?? []),
      state.sceneFacts?.lastKill?.outcome === 'victory' ? state.sceneFacts.lastKill.name : '',
    ].map((n) => (n ?? '').trim().toLowerCase()).filter(Boolean);
    const who = (m.npcName ?? '').trim().toLowerCase();
    if (who && defeated.some((n) => n === who || n.includes(who) || who.includes(n))) return;
    const pc = (state.character?.name ?? '').trim().toLowerCase();
    if (pc && who === pc) return;
    seen.add(m.npcId);
    out.push(m);
  };
  const journey = state.journey;
  const here = (state.currentLocation ?? '').trim().toLowerCase();
  const hereSlug = here.replace(SLUG_GAP, '-');
  const tripHere = underwayHereLabel(state).trim().toLowerCase();
  const onRoad = !!journey && journey.legsDone < journey.legsTotal && (here === UNDERWAY_HERE.toLowerCase() || (!!tripHere && here === tripHere));
  for (const m of state.npcMemories ?? []) {
    // T10AQ — UNDERWAY_HERE is one shared stamp for every road. Historical meets (Merrit / thugs)
    // must not resurrect on a quiet stretch; live meetings join via journey.encounter below.
    if (onRoad) continue;
    // Brief 42 (D-135): a row that only holds key moments from the old ledger is not a present person.
    if (m.memoryOnly) continue;
    if (m.location && samePlace(m.location, state.currentLocation)) push(m);
    else if (!m.location && hereSlug && m.npcId.startsWith(`writer:${hereSlug}:`)) push({ ...m, location: state.currentLocation });
  }
  if (!onRoad) {
    for (const m of recordsForEntries(state, state.sceneFacts?.present ?? [])) {
      if (!m.location) push(m);
    }
    // sceneLedger.present holds named people + roles. Resolve named hits; only invent
    // anonymous `role:` occupancy for common role nouns (clerk/guard/…). Empty-room
    // subjects ("Nobody") and novel Title-Case leaks must never become Talk chip targets.
    const roleLabels = [...(resolvePlace(state.places, state.currentLocation)?.sceneLedger?.present ?? []), ...(state.sceneFacts?.anonymousRoles ?? [])];
    for (let i = 0; i < roleLabels.length; i++) {
      const raw = (roleLabels[i] ?? '').replace(/\s+/g, ' ').trim();
      if (!raw || resolvePlace(state.places, raw) || isEmptyRoomPersonSlot(raw)) continue;
      const bare = raw.replace(LEADING_ROLE_WORD, '').trim() || raw;
      const display = bare === raw && raw.charCodeAt(0) >= 97 ? `the ${raw}` : raw;
      const hit = resolveNpcRecord(state, raw) ?? resolveNpcRecord(state, display) ?? resolveNpcRecord(state, bare);
      if (hit) { push(hit.location ? hit : { ...hit, location: state.currentLocation }); continue; }
      if (!isCommonRoleNpc(bare) && !isCommonRoleNpc(raw)) continue;
      push({ npcId: `role:${hereSlug}:${bare.toLowerCase().replace(SLUG_GAP, '-')}`.slice(0, 80), npcName: display, disposition: 'neutral', facts: [], lastSeenTurn: state.turn ?? 0, location: state.currentLocation });
    }
  }
  // M7: consenting companions travel with the player (presence HERE even if a stale stamp
  // still names the place left behind — old saves / fixtures without a move stamp).
  // Stays/refuses: only present when their record location is HERE, same as any NPC.
  for (const m of companionRecords(state)) {
    if (!m.location) {
      push({ ...m, location: state.currentLocation });
      continue;
    }
    if (samePlace(m.location, state.currentLocation)) {
      push(m);
      continue;
    }
    if (companionTravelConsent(state, m) === 'comes') {
      push({ ...m, location: state.currentLocation });
    }
  }
  const enc = onRoad ? journey?.encounter : undefined;
  if (enc && !enc.engaged && !enc.escaped && !enc.lost && enc.kind !== 'signs' && enc.kind !== 'lair' && enc.kind !== 'wildlife' && enc.kind !== 'monster') {
    const party: string[] = [];
    if (enc.name) party.push(enc.name);
    const placeId = enc.camp?.placeId;
    if (placeId) {
      const places = state.places ?? [];
      for (let i = 0; i < places.length; i++) {
        if (places[i]!.id !== placeId) continue;
        const folks = places[i]!.roadCamp?.people ?? [];
        for (let k = 0; k < folks.length; k++) party.push(folks[k]!);
      }
    }
    for (let i = 0; i < party.length; i++) {
      const name = party[i]!.trim();
      if (!name) continue;
      const hit = resolveNpcRecord(state, name);
      const id = `road:${name.toLowerCase().replace(SLUG_GAP, '-').slice(0, 40)}`;
      push(hit ? { ...hit, location: state.currentLocation } : { npcId: id, npcName: name, disposition: 'neutral', facts: [], lastSeenTurn: state.turn ?? 0, location: state.currentLocation });
    }
  }
  const pc = (state.character?.name ?? '').trim().toLowerCase();
  return out.filter((m) => !m.shouldExit && !isOutOfTalkingRange(state, m.npcName) && !isBlockedPersonChipName(m.npcName) && (!pc || (m.npcName ?? '').trim().toLowerCase() !== pc));
}
export function npcNamesAt(state: GameState, place: string): string[] {
  const at = (place ?? '').trim();
  // T10AQ — arriving on the shared road label must not refill CAST from every past road stamp.
  // Companions are added separately in trimPresentOnLocationChange; meetings use journey.encounter.
  if (!at || at.toLowerCase() === UNDERWAY_HERE.toLowerCase()) return [];
  return (state.npcMemories ?? []).filter((m) => samePlace(m.location, place)).map((m) => m.npcName);
}
export function seedOpeningCastLocations(state: GameState): GameState {
  const ids = new Set(state.openingEstablishment?.castNpcIds ?? []);
  const here = state.currentLocation;
  if (!ids.size || !here) return state;
  return { ...state, npcMemories: (state.npcMemories ?? []).map((m) => (ids.has(m.npcId) && !m.location ? { ...m, location: here } : m)) };
}
export function placeQuestGivers(state: GameState): GameState {
  let memories = state.npcMemories ?? [];
  let changed = false;
  for (const q of state.quests ?? []) {
    const giver = (q.giver ?? '').replace(/\s+/g, ' ').trim();
    const place = (q.location ?? '').trim();
    const giverWords = giver.split(/\s+/);
    const last = giverWords[giverWords.length - 1] ?? '';
    if (!q.revealed || !giver || !place || (giverWords[0] ?? '').toLowerCase() === 'the' || last.charCodeAt(0) < 65 || last.charCodeAt(0) > 90) continue;
    const hit = resolveNpcRecord({ ...state, npcMemories: memories }, giver);
    if (hit) {
      if (!hit.location) {
        memories = memories.map((m) => (m.npcId === hit.npcId ? { ...m, location: place } : m));
        changed = true;
      }
      continue;
    }
    memories = [{ npcId: `giver-${giver.toLowerCase().replace(SLUG_GAP, '-').slice(0, 32)}`, npcName: giver, disposition: 'neutral', facts: [`Quest giver: ${q.name}`], lastSeenTurn: 0, roleHint: 'quest-patron', aliases: [], met: false, present: false, location: place }, ...memories];
    changed = true;
  }
  return changed ? { ...state, npcMemories: memories } : state;
}
export function stampNpcLocationsOnMove(state: GameState, fromLocation: string, toLocation: string): GameState {
  const companions = new Set(companionRecords(state).map((m) => m.npcId));
  const hereBefore = new Set(presentNpcRecords({ ...state, currentLocation: fromLocation }).map((m) => m.npcId));
  const memories = state.npcMemories ?? [];
  const ownActs: NonNullable<GameState['companionOwnActs']> = [...(state.companionOwnActs ?? [])];
  const next = memories.map((m) => {
    if (companions.has(m.npcId)) {
      // M7: travel is consent from persona/stance/wants — not a forced follow.
      const decision = companionTravelConsent(state, m);
      if (decision === 'comes') {
        ownActs.push({ name: m.npcName, kind: 'come', detail: `${m.npcName} travels with you.` });
        return m.location === toLocation ? m : { ...m, location: toLocation };
      }
      ownActs.push({
        name: m.npcName,
        kind: decision === 'refuses' ? 'refuse' : 'stay',
        detail:
          decision === 'refuses'
            ? `${m.npcName} refuses to leave ${fromLocation || 'here'}.`
            : `${m.npcName} stays behind at ${fromLocation || 'here'}.`,
      });
      // Location stays put when they stay or refuse.
      return m.location ? m : { ...m, location: fromLocation };
    }
    if (!m.location && hereBefore.has(m.npcId)) return { ...m, location: fromLocation };
    return m;
  });
  const withActs = ownActs.length ? { ...state, companionOwnActs: ownActs } : state;
  const memoriesChanged = !next.every((m, i) => m === memories[i]);
  const base: GameState = memoriesChanged ? { ...withActs, npcMemories: next } : withActs;
  // Test fixtures may attach an npcRecords map; keep it in sync after consent travel.
  const priorRecords = (state as GameState & { npcRecords?: Record<string, NpcMemory> }).npcRecords;
  if (priorRecords) {
    const npcRecords: Record<string, NpcMemory> = {};
    for (const m of base.npcMemories ?? next) npcRecords[m.npcId] = m;
    return Object.assign(base, { npcRecords });
  }
  return base;
}
export function openingCastRecords(state: GameState): NpcMemory[] {
  const ids = state.openingEstablishment?.castNpcIds ?? [];
  const memories = state.npcMemories ?? [];
  return ids
    .map((id) => memories.find((m) => m.npcId === id))
    .filter((m): m is NpcMemory => !!m);
}
export function isMetNpc(m: NpcMemory): boolean {
  return m.met === true || !!m.introSpoken || (m.meetCount ?? 0) > 0;
}
export function syncNpcPresence(memories: NpcMemory[], state: GameState): NpcMemory[] {
  const here = new Set(presentNpcRecords({ ...state, npcMemories: memories }).map((m) => m.npcId));
  return memories.map((m) => withMemoryPresentFlag(m, here.has(m.npcId)));
}
