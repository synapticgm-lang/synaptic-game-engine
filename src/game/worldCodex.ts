/**
 * World Codex — derived from live game state. Nothing here is written back to the save.
 * Places, met people, foes, and factions come from the records the engine already keeps.
 */
import type { BestiaryEntry, FactionStanding, GameState, LoreCard, NpcMemory, PlaceRecord } from './types';
import { discoveredPlaceRecords, isKnownOnlyPlace, isPlaceVisited } from './places';
import { isMetNpc } from './npcRecords';
import { normalizeWorldLedger } from './worldSim';

export const WORLD_CODEX_KINDS = ['place', 'npc', 'foe', 'faction', 'lore'] as const;
export type WorldCodexKind = (typeof WORLD_CODEX_KINDS)[number];
export type WorldCodexFilter = WorldCodexKind | 'all';

export interface WorldCodexEntry {
  id: string;
  kind: WorldCodexKind;
  name: string;
  summary: string;
  location?: string;
  role?: string;
  status?: string;
  keywords: string[];
  /** Live engine records are read-only; lorebook cards stay editable. */
  source: 'live' | 'lorebook';
  loreCard?: LoreCard;
}

function tidy(s: string | undefined | null): string {
  return (s ?? '').replace(/\s+/g, ' ').trim();
}

function keyOf(s: string): string {
  return tidy(s).toLowerCase();
}

function placeStatus(p: PlaceRecord, here: string): string {
  if (here && (keyOf(p.name) === keyOf(here) || p.aliases?.some((a) => keyOf(a) === keyOf(here)))) return 'here';
  if (isPlaceVisited(p)) return p.arcStatus === 'cleared' ? 'cleared' : 'visited';
  if (isKnownOnlyPlace(p) || p.discovered) return 'known of';
  return 'known of';
}

function placeSummary(p: PlaceRecord): string {
  return tidy(p.description) || tidy(p.arcSummary) || tidy(p.lastVisitSummary) || `${p.name} is on your map.`;
}

function npcStatus(m: NpcMemory): string {
  if (m.shouldExit && m.exitReason === 'defeated') return 'defeated';
  if (m.shouldExit && m.exitReason === 'escaped') return 'gone';
  if (m.present) return 'here';
  return m.relationshipStatus ?? m.disposition ?? 'met';
}

function npcSummary(m: NpcMemory): string {
  const bits = [tidy(m.relationshipSummary), ...(m.facts ?? []).map(tidy)].filter(Boolean);
  return bits[0] || `${m.npcName} is someone you have met.`;
}

function factionKnown(f: FactionStanding, discoveredNames: string[]): boolean {
  if (tidy(f.notes)) return true;
  if (f.standing && f.standing !== 'neutral') return true;
  const name = keyOf(f.name);
  return discoveredNames.some((loc) => loc.includes(name) || name.includes(loc));
}

function hostileKnown(h: { name: string; lastWeekSummary?: string }, bestiaryNames: Set<string>): boolean {
  if (tidy(h.lastWeekSummary)) return true;
  return bestiaryNames.has(keyOf(h.name));
}

function loreKind(card: LoreCard): WorldCodexKind {
  switch (card.type) {
    case 'location':
      return 'place';
    case 'npc':
      return 'npc';
    case 'faction':
      return 'faction';
    case 'item':
    case 'quest':
    case 'lore':
      return 'lore';
    default: {
      const _never: never = card.type;
      return _never;
    }
  }
}

/** Codex rows derived from the current save. Old saves with missing lists still load. */
export function worldCodexEntries(state: GameState | null | undefined): WorldCodexEntry[] {
  if (!state) return [];
  const here = tidy(state.currentLocation);
  const out: WorldCodexEntry[] = [];
  const seen = new Set<string>();
  const remember = (kind: WorldCodexKind, name: string) => {
    const k = `${kind}:${keyOf(name)}`;
    if (!keyOf(name) || seen.has(k)) return false;
    seen.add(k);
    return true;
  };

  const livePlaces = [
    ...discoveredPlaceRecords(state),
    ...(state.places ?? []).filter((p) => isPlaceVisited(p) && !p.discovered),
  ];
  for (const p of livePlaces) {
    if (!remember('place', p.name)) continue;
    out.push({
      id: `place:${p.id}`,
      kind: 'place',
      name: p.name,
      summary: placeSummary(p),
      location: p.parentHub || p.name,
      status: placeStatus(p, here),
      keywords: [p.name, ...(p.aliases ?? []), p.biome ?? '', p.kind ?? ''].map(tidy).filter(Boolean),
      source: 'live',
    });
  }

  for (const m of state.npcMemories ?? []) {
    if (!isMetNpc(m) || !remember('npc', m.npcName)) continue;
    out.push({
      id: `npc:${m.npcId}`,
      kind: 'npc',
      name: m.npcName,
      summary: npcSummary(m),
      location: tidy(m.location) || undefined,
      role: tidy(m.roleHint) || undefined,
      status: npcStatus(m),
      keywords: [m.npcName, ...(m.aliases ?? []), m.roleHint ?? '', m.location ?? ''].map(tidy).filter(Boolean),
      source: 'live',
    });
  }

  for (const r of state.relationships ?? []) {
    if (!remember('npc', r.npcName)) continue;
    out.push({
      id: `rel:${r.id}`,
      kind: 'npc',
      name: r.npcName,
      summary: tidy(r.bio) || tidy(r.lastInteraction) || `${r.npcName} is someone you know.`,
      role: r.status,
      status: r.status,
      keywords: [r.npcName, r.status, r.bio].map(tidy).filter(Boolean),
      source: 'live',
    });
  }

  for (const b of state.bestiary ?? []) {
    if (!remember('foe', b.name)) continue;
    out.push(foeFromBestiary(b));
  }

  const ledger = normalizeWorldLedger(state.worldLedger);
  const bestiaryNames = new Set((state.bestiary ?? []).map((b) => keyOf(b.name)));
  for (const h of ledger.hostiles ?? []) {
    if (!hostileKnown(h, bestiaryNames) || !remember('foe', h.name)) continue;
    out.push({
      id: `hostile:${h.id}`,
      kind: 'foe',
      name: h.name,
      summary: tidy(h.lastWeekSummary) || `${h.name} is a threat you have heard of.`,
      status: `rank ${h.level}`,
      keywords: [h.name, String(h.level)],
      source: 'live',
    });
  }

  const discoveredNames = discoveredPlaceRecords(state).map((p) => keyOf(p.name));
  for (const f of ledger.factionStandings ?? []) {
    if (!factionKnown(f, discoveredNames) || !remember('faction', f.name)) continue;
    out.push({
      id: `faction:${f.id}`,
      kind: 'faction',
      name: f.name,
      summary: tidy(f.notes) || `${f.name} stands ${f.standing} toward you.`,
      role: f.kind ?? 'faction',
      status: f.standing,
      keywords: [f.name, f.standing, f.kind ?? '', f.notes ?? ''].map(tidy).filter(Boolean),
      source: 'live',
    });
  }

  for (const card of state.lorebook ?? []) {
    const kind = loreKind(card);
    if (!remember(kind, card.name)) continue;
    out.push({
      id: `lore:${card.id}`,
      kind,
      name: card.name,
      summary: tidy(card.summary) || card.name,
      keywords: [card.name, ...(card.keywords ?? [])].map(tidy).filter(Boolean),
      source: 'lorebook',
      loreCard: card,
    });
  }

  return out;
}

function foeFromBestiary(b: BestiaryEntry): WorldCodexEntry {
  return {
    id: `bestiary:${b.id}`,
    kind: 'foe',
    name: b.name,
    summary: tidy(b.notes) || `${b.name} is a foe you have encountered.`,
    status: tidy(b.threat) || undefined,
    keywords: [b.name, b.threat, b.notes].map(tidy).filter(Boolean),
    source: 'live',
  };
}

export function filterWorldCodex(
  entries: readonly WorldCodexEntry[],
  opts: { query?: string; kind?: WorldCodexFilter } = {}
): WorldCodexEntry[] {
  const kind = opts.kind ?? 'all';
  const q = keyOf(opts.query ?? '');
  return entries.filter((e) => {
    if (kind !== 'all' && e.kind !== kind) return false;
    if (!q) return true;
    const hay = [e.name, e.summary, e.location ?? '', e.role ?? '', e.status ?? '', ...e.keywords]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });
}
