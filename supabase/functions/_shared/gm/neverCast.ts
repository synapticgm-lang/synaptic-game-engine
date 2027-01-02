/**
 * 02aa — Never-CAST lock.
 * Ledger place / concept titles are never people: not present[], not CAST,
 * not Talk/Ask targets. In prose only a place title cannot act as a person;
 * a body (crown, faction, god) may know or watch.
 * Titles come from HERE / hubs / atlas / pins / hooks / quests / lore — not a
 * novel Gemini token list.
 */

import { getRegisteredLocations } from './entityRegistry.ts';
import { ledgerPlaceTitles, placeTitleNeedles } from './slotGlue.ts';

const PERSON_SUBJECT_VERB =
  '(?:looks?|stands?|says?|asks?|nods?|watches?|sits?|steps?|waits?|calls?|shifts?|answers?|speaks?|holds?|glances?|reads?|doesn\'t|does not|jaw|voice|eyes|fingers|hand|hands|gaze)';

const ARTICLE_OR_PREP = /^(?:the|a|an|at|in|on|from|into|near|under|over|to)\s+/i;

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function pushUnique(out: string[], raw?: string | null): void {
  const n = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (n.length < 3) return;
  if (!out.some((x) => x.toLowerCase() === n.toLowerCase())) out.push(n);
}

/** Capitalised runs in a card sentence ("Sevenfold Circle", "Pellane's court"), minus a sentence-start word alone. */
function cardProperNames(sentence: string): string[] {
  const out: string[] = [];
  for (const m of sentence.matchAll(/\b[A-Z][\w'’-]*(?:\s+(?:of\s+)?[A-Z][\w'’-]*)*/g)) {
    const run = m[0].replace(/^(?:The|A|An)\s+/, '').trim();
    if (run.length < 3 || /^(?:The|A|An|If|When|Someone|Somebody|They|You|Your|He|She|It|We|I)$/.test(run)) continue;
    if (m.index === 0 && !run.includes(' ') && m[0] === run) continue;
    out.push(run);
  }
  return out;
}

/** Extra concept titles from hooks / quests / lore / props — still ledger, not quotes. */
export function ledgerConceptTitles(state?: {
  lorebook?: Array<{ name?: string; type?: string }>;
  quests?: Array<{ name?: string }>;
  openingEstablishment?: { pickedHook?: string; answers?: { where?: string } } | null;
  sceneFacts?: { props?: string[]; hookLock?: { summary?: string } } | null;
  npcMemories?: Array<{ npcName?: string; aliases?: string[] }>;
} | null): string[] {
  const out: string[] = [];
  const add = (raw?: string | null) => {
    for (const n of placeTitleNeedles(raw)) pushUnique(out, n);
    const bare = (raw ?? '').replace(/\s+/g, ' ').trim().replace(ARTICLE_OR_PREP, '');
    const parts = bare.split(/\s+/).filter(Boolean);
    const last = parts[parts.length - 1] ?? '';
    if (parts.length >= 2 && last.length >= 4) {
      pushUnique(out, last);
      pushUnique(out, `The ${last}`);
    }
  };
  for (const card of state?.lorebook ?? []) {
    if (card.type === 'npc') continue;
    add(card.name);
  }
  for (const q of state?.quests ?? []) add(q.name);
  // The card is sentences: only its proper names are titles. Its "Who is here" slot names people, and a person
  // it names ("Ostler Joss") is still a person when another card line calls them by name ("Stay with Joss").
  const lines = (state?.openingEstablishment?.pickedHook ?? '').split('\n');
  const people = new Set<string>();
  for (const m of state?.npcMemories ?? []) {
    for (const n of [m.npcName, ...(m.aliases ?? [])]) if (n?.trim()) people.add(n.trim().toLowerCase());
  }
  for (const line of lines.filter((l) => /^\s*who\b/i.test(l))) {
    for (const name of cardProperNames(line.replace(/^[^:\n]{1,40}:\s*/, ''))) {
      const words = name.split(/\s+/);
      if (words.length < 2) continue;
      people.add(name.toLowerCase());
      people.add(words[words.length - 1]!.toLowerCase());
    }
  }
  for (const line of lines) {
    if (/^\s*who\b/i.test(line)) continue;
    for (const name of cardProperNames(line.replace(/^[^:\n]{1,40}:\s*/, ''))) {
      if (!people.has(name.toLowerCase())) add(name);
    }
  }
  add(state?.sceneFacts?.hookLock?.summary);
  for (const p of state?.sceneFacts?.props ?? []) add(p);
  return out;
}

// T10RC6fix3 — chipProblem calls peopleHere once per chip; each candidate hit isNeverCastTitle
// which used to rebuild this ~300-title list every time. Same state object => same titles.
const neverCastTitlesByState = new WeakMap<object, string[]>();

export function ledgerNeverCastTitles(state?: Parameters<typeof ledgerPlaceTitles>[0] & {
  sceneFacts?: {
    cameraLock?: { label?: string } | null;
    props?: string[];
    hookLock?: { summary?: string };
  } | null;
  lorebook?: Array<{ name?: string; type?: string }>;
  quests?: Array<{ name?: string }>;
  openingEstablishment?: { pickedHook?: string; answers?: { where?: string } } | null;
} | null): string[] {
  if (state && typeof state === 'object') {
    const hit = neverCastTitlesByState.get(state);
    if (hit) return hit;
  }

  const out: string[] = [];
  const add = (raw?: string | null) => {
    for (const n of placeTitleNeedles(raw)) pushUnique(out, n);
    const bare = (raw ?? '').replace(/\s+/g, ' ').trim().replace(ARTICLE_OR_PREP, '');
    if (bare.length >= 3) {
      pushUnique(out, `At ${bare}`);
      pushUnique(out, `In ${bare}`);
    }
  };
  for (const n of ledgerPlaceTitles(state)) pushUnique(out, n);
  add(state?.sceneFacts?.cameraLock?.label);
  for (const n of ledgerConceptTitles(state)) pushUnique(out, n);
  if (state && typeof state === 'object') neverCastTitlesByState.set(state, out);
  return out;
}

/** Small words that join the parts of a title. Two names never have one between them. */
const JOINED = /\s(?:the|an?|of|in|at|on|by|under|over|behind|beneath|beyond|near|before|to|from|for)\s/;
/** What stands before a real person inside a title: "Tomb of Baron Aldric", "A Word with Mira Keene". */
const NAMES_SOMEONE = /(?:^|\s)(?:of|for|with|from|to|and|by)\s*$/i;

/** "Shadow Behind" and "High Table" are two halves of "Shadow Behind the High Table", not two people. */
export function isPieceOfTitle(name: string, title: string): boolean {
  const piece = (name ?? '').replace(/\s+/g, ' ').trim().replace(ARTICLE_OR_PREP, '');
  const whole = (title ?? '').replace(/\s+/g, ' ').trim();
  if (!piece.includes(' ') || whole.length <= piece.length || !JOINED.test(whole)) return false;
  const at = ` ${whole.toLowerCase()} `.indexOf(` ${piece.toLowerCase()} `);
  return at >= 0 && !NAMES_SOMEONE.test(whole.slice(0, at)) && !/^\s+and\b/i.test(whole.slice(at + piece.length));
}

type TitleLedger = Parameters<typeof ledgerPlaceTitles>[0] & {
  quests?: Array<{ name?: string; location?: string; objectives?: Array<{ place?: string | null; placeId?: string | null }> }>;
  worldLedger?: { factionStandings?: Array<{ name?: string }> } | null;
};

const titlesByState = new WeakMap<object, string[]>();

function savedTitles(state: TitleLedger & object): string[] {
  const known = titlesByState.get(state);
  if (known) return known;
  const titles = [
    ...ledgerPlaceTitles(state),
    ...(state.quests ?? []).flatMap((quest) => [quest.name, quest.location, ...(quest.objectives ?? []).flatMap((step) => [step.place, step.placeId])]),
    ...(state.worldLedger?.factionStandings ?? []).map((row) => row.name),
  ].filter((title): title is string => !!title && JOINED.test(title));
  titlesByState.set(state, titles);
  return titles;
}

/** The name is only part of a longer place, quest or faction title this save knows. */
export function isTitlePiece(name: string, state?: TitleLedger | null): boolean {
  if (!state || !(name ?? '').trim().includes(' ')) return false;
  return savedTitles(state).some((title) => isPieceOfTitle(name, title));
}

export function isNeverCastTitle(
  name: string,
  state?: Parameters<typeof ledgerNeverCastTitles>[0] | null
): boolean {
  const t = (name ?? '').replace(/\s+/g, ' ').trim();
  if (!t || t.length < 3) return false;
  if (isTitlePiece(t, state)) return true;
  const titles = ledgerNeverCastTitles(state);
  const folded = t.toLowerCase();
  const bare = t.replace(ARTICLE_OR_PREP, '').toLowerCase();
  for (const title of titles) {
    const n = title.toLowerCase();
    if (n === folded || n === bare) return true;
    if (folded === `the ${n}` || folded === `at ${n}` || folded === `in ${n}`) return true;
  }
  return false;
}

/** `Scattered Scale shifts` / `The Mark's eyes` / `At Saltmeet watches`. */
export function isPlaceTitlePersonSubject(text: string, titles: string[] = []): boolean {
  const t = text ?? '';
  if (!t.trim() || !titles.length) return false;
  for (const title of titles) {
    const esc = escapeRe(title);
    if (new RegExp(`\\b${esc}['’]s\\s+(?:${PERSON_SUBJECT_VERB})\\b`, 'i').test(t)) return true;
    if (new RegExp(`\\b${esc}\\s+${PERSON_SUBJECT_VERB}\\b`, 'i').test(t)) return true;
  }
  return false;
}

export function isPlaceTitleTalkPad(choice: string, titles: string[] = []): boolean {
  const c = (choice ?? '').trim();
  if (!c || !titles.length) return false;
  const m = c.match(/\b(?:talk(?:\s+to)?|ask|meet|press)\s+(?:the\s+)?(.+)$/i);
  if (!m?.[1]) return false;
  const target = m[1].replace(/\s+/g, ' ').trim();
  const folded = target.toLowerCase();
  return titles.some((title) => {
    const n = title.toLowerCase();
    return n === folded || folded === `the ${n}` || folded.endsWith(n);
  });
}

/** Registered location needles without a full GameState (harvest / CAST). */
export function matchesRegisteredLocationNeedle(name: string, bibleId?: string | null): boolean {
  const t = (name ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return false;
  const folded = t.toLowerCase();
  const bare = t.replace(ARTICLE_OR_PREP, '').toLowerCase();
  for (const loc of getRegisteredLocations(bibleId)) {
    if (loc.toLowerCase() === folded || loc.toLowerCase() === bare) return true;
    for (const n of placeTitleNeedles(loc)) {
      if (n.toLowerCase() === folded || n.toLowerCase() === bare) return true;
    }
  }
  return false;
}
