/**
 * Edge stub — LitRPG ledger sheet for the hosted writer (thin).
 * Full src/game/litrpgSystemWindow.ts pulls rules/characterClass, librarySkills JSON, etc.
 * Only parts the frozen housing turned on. HP and MP stay off this line.
 * A worn device prints only the sheet fields its housing turned on.
 */
import { isDeniedPcName, isLockablePcName, sanitizePcName, UNNAMED_ADVENTURER } from './pcNameAuthority.ts';
import { isPartOn, writerFacts, type SystemPartId } from './systemHousing.ts';
import type { GameState } from './types.ts';

const GENERIC_NAMES = /^(adventurer|survivor|unknown survivor|hero|wanderer|unknown)$/i;

function characterNameIsGeneric(name?: string): boolean {
  const n = name?.trim() ?? '';
  return !n || GENERIC_NAMES.test(n) || isDeniedPcName(n) || !isLockablePcName(n);
}

function lockedSystemName(state: GameState): string | null {
  const fromCover = sanitizePcName(state.openingEstablishment?.answers?.name);
  if (fromCover && !characterNameIsGeneric(fromCover)) return fromCover;
  const fromChar = sanitizePcName(state.character?.name);
  if (
    fromChar
    && fromChar !== UNNAMED_ADVENTURER
    && !characterNameIsGeneric(fromChar)
  ) {
    return fromChar;
  }
  return null;
}

function pocketLine(state: GameState, withNotes: boolean): string {
  const items = writerFacts(state).pocket
    .map((i) => {
      const nm = i?.name?.trim();
      if (!nm) return '';
      const note = withNotes ? i.description?.trim() : '';
      return note ? `${nm} (${note})` : nm;
    })
    .filter(Boolean);
  return `Pocket: ${items.length ? items.join(', ') : 'empty'}`;
}

/** XP-D1 OPEN — rite completion chrome for the turn it lands (all housings, incl. leftover_pocket). */
function openingRiteWindowLines(state: GameState): string[] {
  const rite = state.openingRite;
  if (!rite?.done || rite.completedAtTurn == null || rite.completedAtTurn !== (state.turn ?? 0)) {
    return [];
  }
  const lines: string[] = [];
  if (rite.title) lines.push(`Quest complete: ${rite.title}`);
  if ((rite.xpPaid ?? 0) > 0) lines.push(`+${rite.xpPaid} XP`);
  if ((state.character?.level ?? 1) >= 2) lines.push('Level 2 reached');
  return lines;
}

function buildLitrpgSystemWindow(state: GameState): { heading: string; lines: string[] } | null {
  if (state.engineMode !== 'litrpg') return null;
  const c = state.character;
  const name = lockedSystemName(state);
  const registered = !!name;
  const housing = state.systemHousing;
  if (housing?.housing === 'leftover_pocket') {
    return {
      heading: 'SYSTEM',
      lines: [`Name: ${name ?? '—'}`, pocketLine(state, false), ...openingRiteWindowLines(state)],
    };
  }
  const on = (part: SystemPartId) => !housing || isPartOn(housing, part);
  const lines: string[] = [`Name: ${name ?? '—'}`];
  if (on('level')) lines.push(`Level ${c?.level ?? 1}`);
  if (on('health')) lines.push(`HP ${c?.hp ?? 0} / ${c?.maxHp ?? 0}`);
  if (on('power_pool') && typeof c?.mp === 'number' && (c.maxMp ?? 0) > 0) {
    lines.push(`MP ${c.mp} / ${c.maxMp}`);
  }
  if (on('level') && c?.attributes) {
    const scores = (['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'] as const)
      .filter((key) => typeof c.attributes?.[key] === 'number')
      .map((key) => `${key} ${c.attributes![key]}`);
    if (scores.length) lines.push(`Stats: ${scores.join(', ')}`);
  }
  if (on('skills')) {
    const named = (c?.namedSkills ?? [])
      .map((row) => row.id)
      .filter(Boolean)
      .slice(0, 3);
    if (named.length) lines.push(`Skills: ${named.join(', ')}`);
  }
  if (housing && isPartOn(housing, 'active_effects') && (c?.conditions ?? []).length) {
    lines.push(`Effects: ${(c?.conditions ?? []).join(', ')}`);
  }
  if (housing && isPartOn(housing, 'pocket')) {
    lines.push(pocketLine(state, housing.housing === 'worn_device'));
  }
  if (state.campaignBibleId === 'summoned-pact') {
    lines.push(registered ? 'Registration: designation locked' : 'Registration: incomplete');
    lines.push('Mark: Pactborn / Calamity Mark — unresolved');
    if (!state.openingEstablishment?.complete) {
      lines.push('Gift: unresolved — Appraisal names it');
    }
  } else {
    lines.push(registered ? 'Interface: online' : 'Interface: online — awaiting designation');
  }
  if (on('experience')) lines.push(`XP ${c?.xp ?? 0}/${c?.xpToNext ?? 0}`);
  lines.push(...openingRiteWindowLines(state));
  return { heading: 'SYSTEM', lines };
}

function ledgerReadsPrefix(housing: string | undefined): string {
  switch (housing) {
    case 'worn_device': return 'The device reads:';
    case 'private_window': return 'The window reads:';
    case 'world_status': return 'Known in the world:';
    default: return 'The panel read:';
  }
}

/** Ledger sheet in prose for a status read. The label follows the frozen housing. HP and MP stay off this line. A leftover pocket prints the pocket only. */
export function ledgerSheetLine(state: GameState): string {
  const housing = state.systemHousing;
  if (housing?.housing === 'leftover_pocket') return `${pocketLine(state, false)}.`;
  const sheet = buildLitrpgSystemWindow(state);
  if (!sheet) return '';
  const quest = (state.quests ?? []).find((q) => q.status === 'active');
  const next = quest?.objectives?.find((o) => !o.completed)?.description;
  const parts = sheet.lines.filter((l) => !/^(?:HP|MP)\s/.test(l));
  if (quest?.name && (!housing || isPartOn(housing, 'quest_list'))) {
    parts.push(next ? `Quest: ${quest.name}, next: ${next}` : `Quest: ${quest.name}`);
  }
  return `${ledgerReadsPrefix(housing?.housing)} ${parts.join('; ')}.`;
}

function windowField(line: string): [string, string] {
  const colon = line.indexOf(':');
  if (colon > 0) return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()];
  const m = line.match(/^(\S+)\s+(.*)$/);
  return m ? [m[1]!, m[2]!.trim()] : [line.trim(), ''];
}

function shortChange(was: string, now: string): [string, string] {
  const a = was.match(/^(\d+)\s*\/\s*(\d+)$/);
  const b = now.match(/^(\d+)\s*\/\s*(\d+)$/);
  return a && b && a[2] === b[2] ? [a[1]!, b[1]!] : [was, now];
}

/** The window the player last saw: the newest GM entry that carries the painted plate. */
function lastPaintedWindow(state: GameState): { heading: string; lines: string[] } | null {
  const hit = [...(state.log ?? [])].reverse().find((e) => e?.role === 'gm' && e.systemWindow?.lines?.length);
  return hit?.systemWindow ?? null;
}

/** Snapshot taken only when the player explicitly reads the System panel. */
export function recordExplicitSystemRead(state: GameState): GameState {
  const c = state.character;
  return {
    ...state,
    lastExplicitSystemRead: {
      turn: state.turn ?? 0,
      level: c?.level ?? 1,
      hp: c?.hp ?? 0,
      maxHp: c?.maxHp ?? 0,
      stats: { ...(c?.attributes ?? {}) },
    },
  };
}

function explicitReadWindow(state: GameState): { heading: string; lines: string[] } | null {
  const snap = state.lastExplicitSystemRead;
  if (!snap) return null;
  return {
    heading: 'SYSTEM',
    lines: [`Level: ${snap.level}`, `HP: ${snap.hp} / ${snap.maxHp}`],
  };
}

/** What changed since the previous explicit System read. A combat popup is not that previous read. */
export function ledgerReadChanges(state: GameState): string[] | null {
  const now = buildLitrpgSystemWindow(state);
  const before = now ? (explicitReadWindow(state) ?? lastPaintedWindow(state)) : null;
  if (!now || !before) return null;
  const was = new Map(before.lines.map(windowField));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of now.lines) {
    const [k, v] = windowField(line);
    seen.add(k);
    const old = was.get(k);
    if (old === undefined) out.push(line);
    else if (old !== v) {
      const [a, b] = shortChange(old, v);
      out.push(`${k} ${a} → ${b}`);
    }
  }
  for (const k of was.keys()) if (!seen.has(k)) out.push(`${k} gone`);
  return out;
}

/** Full structured sheet for an explicit System read: level, HP, MP, XP, stats, and skills. */
export function ledgerReadSnapshot(state: GameState): string {
  const sheet = buildLitrpgSystemWindow(state);
  if (!sheet) return '';
  const lines = [...sheet.lines];
  if (!lines.some((line) => /^Skills:/i.test(line))) {
    const named = (state.character?.namedSkills ?? [])
      .map((row) => (row.level != null ? `${row.id} ${row.level}` : row.id))
      .filter(Boolean);
    lines.push(`Skills: ${named.length ? named.join(', ') : 'none recorded'}`);
  }
  return lines.join('; ');
}

/** The writer's change line for a ledger read. The full sheet is supplied beside it. */
export function ledgerChangeFact(changes: string[] | null | undefined): string {
  if (!changes) return 'First read: the game shows the whole window; there is nothing earlier to compare.';
  return changes.length ? `Changed since the last read: ${changes.join('; ')}.` : 'Nothing changed since the last read.';
}

/** A code-written ledger-read line for a stitch: what the player did, then only what changed. */
export function ledgerReadStitch(housing: string | null | undefined, changes: string[] | null | undefined): string {
  const did =
    housing === 'worn_device' ? 'You read the worn device.'
    : housing === 'private_window' ? 'You looked inward.'
    : housing === 'world_status' ? 'You took stock of what the world knew of you.'
    : housing === 'leftover_pocket' ? 'You reached into the pocket.'
    : 'You read the System window.';
  const what = !changes
    ? 'It showed what it always showed.'
    : changes.length
      ? `Since the last read: ${changes.join('; ')}.`
      : 'Nothing on it had changed since the last read.';
  return `${did} ${what}`;
}
