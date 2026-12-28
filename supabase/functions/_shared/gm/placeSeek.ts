/**
 * Looking for a kind of place ("a forge", "somewhere to practise blacksmithing") is answered from the place ledger:
 * what this place holds, and which known place holds it. It is never a dig for loot and never the craft itself.
 */
import type { GameState, PlaceRecord } from './types.ts';
import { hubsForBibleId } from './outdoorHubs.ts';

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

const GOES = String.raw`(?:travel|journey|ride|march|hike|set\s+(?:out|off)|make\s+(?:my|our)\s+way|go|head|walk|move|return)(?:l?ing)?(?:\s+(?:back|out|over|on|straight|directly))*`;
const TOWARD = String.raw`\s+(?:to|toward|towards|into|for)\s+`;
const GOES_TO = new RegExp(String.raw`\b${GOES}${TOWARD}(.+)$`, 'i');
/** What may stand before a line's own verb: the player, a manner or an intention. */
const LEAD_IN = String.raw`(?:(?:i|we|then|now|next|and|so|let['’]s|i['’]ll|i['’]d|will|would|shall|should|must|can|\w+ly|(?:try|want|decide|start|begin|plan|need|like|am\s+going)\s+to)\s+)*`;
const OPENS_BY_GOING = new RegExp(String.raw`^${LEAD_IN}(${GOES})${TOWARD}(.+)$`, 'i');
const ONLY_TRAVELS = /^(?:travel|journey|ride|march|hike|set|make)/i;
/** What follows a destination and says why, when or how, not where. */
const NOT_WHERE = /\s*[,;:.!?]|\s+(?:(?:in\s+order\s+)?to|so|for|and|then|where|while|before|because|if|with|via|by|again|now|in\s+(?:search|hopes?)|on\s+foot|(?:look|search|hunt|seek|hop|carry|follow|keep)ing)\b/;
const ARTICLE = /^(?:the|an?)\s+/i;
const PLACE_PHRASE = /^(?:(?:the|an?|my|our|his|her|their|that|this)\s+\w|[A-Z])/;

function placeOpening(phrase: string, places: readonly string[]): string | null {
  const text = phrase.toLowerCase().replace(ARTICLE, '');
  const names = places.filter((name) => {
    const key = (name ?? '').trim().toLowerCase().replace(ARTICLE, '');
    return key.length >= 3 && text.startsWith(key) && !/[\w'’-]/.test(text[key.length] ?? '');
  });
  return names.sort((a, b) => b.length - a.length)[0] ?? null;
}

/** Where the line says it is going: a known place by its whole name, else the words up to the reason for going. */
export function typedDestination(line: string, places: readonly string[] = []): string | null {
  const phrase = ((line ?? '').replace(/\s+/g, ' ').trim().match(GOES_TO)?.[1] ?? '').replace(ARTICLE, '');
  if (!phrase) return null;
  const end = phrase.search(NOT_WHERE);
  return placeOpening(phrase, places) ?? ((end >= 0 ? phrase.slice(0, end) : phrase).trim() || null);
}

/** The line is a trip to somewhere else, whatever it is for ("travel to Lowgate to buy nails"). */
export function opensByTravelling(line: string, places: readonly string[], here: string | null | undefined, people: readonly string[] = []): boolean {
  const hit = (line ?? '').replace(/\s+/g, ' ').trim().match(OPENS_BY_GOING);
  if (!hit) return false;
  const phrase = hit[2] ?? '';
  const place = placeOpening(phrase, places);
  if (place) return place.trim().toLowerCase() !== (here ?? '').trim().toLowerCase();
  if (placeOpening(phrase, people)) return false;
  return ONLY_TRAVELS.test(hit[1] ?? '') ? PLACE_PHRASE.test(phrase) : /^[A-Z][\w'’-]+\s+[A-Z]/.test(phrase);
}

const STILL_ACT = new RegExp(
  String.raw`^${LEAD_IN}(?:look|examine|inspect|study|search|observe|watch|survey|scan|ask|tell|talk|speak|say|question|listen|wait|rest|read|check|sharpen|repair|mend|craft|wonder|think|pause)\b`,
  'i',
);
const THEN_GOES = new RegExp(String.raw`(?:[,;.]|\band\b|\bthen\b)\s+${LEAD_IN}(?:${GOES}|enter|step|leave|climb|descend|follow|explore|push|press|sneak)\b`, 'i');

/** Looking, asking or working where the player stands. Naming a place in it is not walking there. */
export function staysPut(line: string): boolean {
  const text = (line ?? '').replace(/\s+/g, ' ').trim();
  return STILL_ACT.test(text) && !THEN_GOES.test(text);
}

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
  const hubs = hubsForBibleId(state.campaignBibleId).map((hub) => ({ name: hub.name, kind: hub.kind, description: hub.blurb }));
  const known = [...(state.places ?? []), ...hubs].find((row) => (row.name ?? '').trim().toLowerCase() !== here && placeOffers(row, need));
  return `There is no ${need} at ${hereName}.${known ? ` ${known.name} has one.` : ''}`;
}
