/**
 * Looking for a kind of place ("a forge", "somewhere to practise blacksmithing") is answered from the place ledger:
 * what this place holds, and which known place holds it. It is never a dig for loot and never the craft itself.
 */
import type { GameState, PlaceRecord } from './types.ts';

export type PlaceNeed = 'forge' | 'inn' | 'shop' | 'temple' | 'healer' | 'stable';

const NEED_WORDS: Record<PlaceNeed, RegExp> = {
  forge: /\b(?:forges?|smith(?:y|ies)|anvils?|(?:black)?smiths?(?:['’]s)?|(?:black)?smithing)\b/i,
  inn: /\b(?:inns?|taverns?|alehouses?|lodgings?)\b/i,
  shop: /\b(?:shops?|stores?|markets?|stalls?|merchants?|traders?)\b/i,
  temple: /\b(?:temples?|shrines?|chapels?)\b/i,
  healer: /\b(?:healers?|apothecar(?:y|ies)|herbalists?|infirmar(?:y|ies))\b/i,
  stable: /\b(?:stables?|liver(?:y|ies))\b/i,
};

/** The verbs of looking for something. "Find out" and "find my way" look for nothing here. */
export const SEEK_VERB = /\b(?:(?:look|search|hunt)(?:ing)?\s+(?:around\s+)?for|seek(?:ing)?|locat(?:e|ing)|find(?:ing)?(?!\s+(?:out|(?:my|our)\s+(?:way|feet|footing)|myself)\b))\b/i;

const ANYWHERE = /^(?:somewhere|anywhere|(?:a|any|some)\s+(?:place|spot|building|workplace))\b/i;
const HEAD_ENDS = /[,.;:!?]|\b(?:where|that|which|who|to|with|of|in|at|near|by|on|from|for|and|then)\b/i;
const DENIED = /\b(?:no|without(?:\s+an?)?)\s+(?:[\w-]+\s+)?$/i;

/** What the line looks for, as the words after its seek verb. Empty when it looks for nothing. */
export function soughtPhrase(clause: string): string {
  const text = (clause ?? '').replace(/\s+/g, ' ').trim();
  const verb = text.match(SEEK_VERB);
  return verb ? text.slice((verb.index ?? 0) + verb[0].length).trim() : '';
}

/** The kind of place a line looks for, or null when it looks for a thing or a person. */
export function soughtPlaceNeed(clause: string): PlaceNeed | null {
  const phrase = soughtPhrase(clause);
  if (!phrase) return null;
  const end = phrase.search(HEAD_ENDS);
  const head = ANYWHERE.test(phrase) ? phrase : end >= 0 ? phrase.slice(0, end) : phrase;
  return (Object.keys(NEED_WORDS) as PlaceNeed[]).find((need) => NEED_WORDS[need].test(head)) ?? null;
}

function textOffers(text: string, need: PlaceNeed): boolean {
  const hit = (text ?? '').match(NEED_WORDS[need]);
  return !!hit && !DENIED.test(text.slice(0, hit.index ?? 0));
}

function placeOffers(place: Pick<PlaceRecord, 'name' | 'kind' | 'description'> | undefined, need: PlaceNeed): boolean {
  return !!place && [place.name, place.kind, place.description].some((text) => textOffers(text ?? '', need));
}

/** The current place holds it: its name, its record, or a prop standing here. */
export function placeHere(state: GameState, need: PlaceNeed): boolean {
  const here = (state.currentLocation ?? '').trim();
  const record = (state.places ?? []).find((row) => (row.name ?? '').trim().toLowerCase() === here.toLowerCase());
  return textOffers(here, need) || placeOffers(record, need) || (state.sceneFacts?.props ?? []).some((prop) => textOffers(prop, need));
}

/** The settled answer to looking for a kind of place, or null when the line looks for something else. */
export function soughtPlaceFact(state: GameState, clause: string, hereName: string): string | null {
  const need = soughtPlaceNeed(clause);
  if (!need) return null;
  const noun = need === 'inn' ? 'an inn' : `a ${need}`;
  if (placeHere(state, need)) return `There is ${noun} at ${hereName}.`;
  const here = (state.currentLocation ?? '').trim().toLowerCase();
  const known = (state.places ?? []).find((row) => (row.name ?? '').trim().toLowerCase() !== here && placeOffers(row, need));
  return `There is no ${need} at ${hereName}.${known ? ` ${known.name} has one.` : ''}`;
}
