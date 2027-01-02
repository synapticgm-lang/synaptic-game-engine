/**
 * The one reader for "which carried item does this phrase mean".
 * Exact name first, then every descriptive word must fit the item: a word of its name, or a word for the kind of
 * thing it is. A word that fits neither ("mystery draught") names something the player does not carry.
 */
import type { Item } from './types.ts';
import { potionHealDice } from './rules/magicItems.ts';

export type CarriedItem = Pick<Item, 'id' | 'name'> & Partial<Pick<Item, 'quantity' | 'itemType' | 'description' | 'equipped'>>;

export type ItemKind = 'healing' | 'potion' | 'food' | 'scroll' | 'weapon' | 'blade' | 'sword' | 'armor' | 'shield' | 'container' | 'light' | 'consumable';

const SWORDS = ['sword', 'shortsword', 'longsword', 'greatsword', 'broadsword', 'rapier', 'scimitar', 'sabre', 'saber', 'cutlass'];
const EDGED = [...SWORDS, 'dagger', 'knife', 'blade'];

/** Nouns that say what an item is. The first list a word sits in is not exclusive: a dagger is a blade and a weapon. */
const KIND_NOUNS: Record<ItemKind, readonly string[]> = {
  healing: [],
  potion: ['potion', 'draught', 'draft', 'elixir', 'tonic', 'philtre', 'vial', 'flask', 'phial', 'brew', 'tincture'],
  food: ['ration', 'bread', 'loaf', 'meat', 'jerky', 'cheese', 'apple', 'stew', 'pie', 'food'],
  scroll: ['scroll'],
  weapon: [...EDGED, 'axe', 'handaxe', 'battleaxe', 'greataxe', 'mace', 'hammer', 'warhammer', 'maul', 'spear', 'javelin', 'halberd', 'glaive', 'pike', 'lance', 'trident', 'staff', 'quarterstaff', 'club', 'flail', 'whip', 'bow', 'shortbow', 'longbow', 'crossbow', 'sling'],
  blade: EDGED,
  sword: SWORDS,
  armor: ['armor', 'armour', 'tunic', 'jerkin', 'mail', 'breastplate', 'hauberk', 'robe', 'vest', 'plate', 'coat'],
  shield: ['shield', 'buckler'],
  container: ['bag', 'satchel', 'pack', 'backpack', 'pouch', 'sack', 'box', 'chest', 'case', 'crate', 'purse'],
  light: ['torch', 'lantern', 'lamp', 'candle'],
  consumable: [],
};

/** What a player may call each kind. Plurals are folded before the lookup. */
const KIND_WORDS: Record<ItemKind, readonly string[]> = {
  healing: ['healing', 'health', 'heal', 'curative', 'restorative', 'medicine', 'medicinal', 'remedy', 'cure'],
  potion: [...KIND_NOUNS.potion, 'bottle', 'drink'],
  food: ['food', 'ration', 'meal', 'snack', 'provision'],
  scroll: ['scroll'],
  weapon: ['weapon', 'arm', 'steel'],
  blade: ['blade'],
  sword: ['sword'],
  armor: ['armor', 'armour'],
  shield: ['shield'],
  container: ['container', 'bag', 'pack', 'box', 'chest'],
  light: ['light', 'torch', 'lantern'],
  consumable: ['consumable', 'supply'],
};

const KINDS = Object.keys(KIND_NOUNS) as ItemKind[];
const HEALS = /\b(?:heal\w*|health|curative|restorative)\b|\b(?:restores?|regains?|recovers?)\b[^.]{0,24}\b(?:HP|hit points?|health|wounds?)\b/i;
const USE_VERB = /\b(?:use|using|drink|drinking|quaff|quaffing|sip|swallow|swallowing|down|gulp|eat|eating|consume|consuming|apply|take|taking|open|opening|equip|wield|throw|deploy|attune|draw|ready|show|give|offer|sell|repair|mend|sharpen|uncork)\b/i;
/** Verbs that can only be done by using the thing up. */
export const SWALLOW_VERB = /\b(?:drink|quaff|swallow|gulp|eat|consume|uncork)\b/i;
/** Where the object phrase ends: whatever follows says how, where, or why. */
const PHRASE_END = /[,.;:!?]|\b(?:to|for|and|then|while|before|after|with|on|at|in|into|onto|so|because|from|against|until|as|if|but|that|which|who|when)\b/i;
const FILLER = new Set(['a', 'an', 'the', 'my', 'some', 'one', 'another', 'of', 'last', 'next', 'other', 'spare', 'remaining', 'own', 'carried', 'single', 'full', 'whole', 'more', 'up', 'out', 'down', 'off', 'both', 'two', 'i', 'have', 'got', 'quickly', 'now', 'it', 'something', 'anything', 'item', 'thing']);

const fold = (word: string): string => {
  if (/(?:ves)$/.test(word)) return word.replace(/ves$/, 'fe');
  if (/(?:ches|shes|xes|sses)$/.test(word)) return word.slice(0, -2);
  if (/ies$/.test(word)) return word.replace(/ies$/, 'y');
  return /[^s]s$/.test(word) && word.length > 3 ? word.slice(0, -1) : word;
};
const wordsOf = (text: string): string[] =>
  (text ?? '').toLowerCase().replace(/['’]s\b/g, '').split(/[^a-z0-9]+/).filter(Boolean).map(fold);

/** Every kind an item is, from its type, its name, and what its description says it does. */
export function itemKinds(item: CarriedItem): Set<ItemKind> {
  const name = wordsOf(item.name);
  const kinds = new Set<ItemKind>(KINDS.filter((kind) => KIND_NOUNS[kind].some((noun) => name.includes(noun))));
  if (item.itemType === 'weapon' || item.itemType === 'armor' || item.itemType === 'container' || item.itemType === 'consumable') kinds.add(item.itemType);
  if (kinds.has('potion') || kinds.has('food') || kinds.has('scroll')) kinds.add('consumable');
  // Worn or wielded gear that mentions health is still gear.
  if (kinds.has('consumable') && HEALS.test(`${item.name} ${item.description ?? ''}`)) kinds.add('healing');
  return kinds;
}

export function isHealingItem(item: CarriedItem): boolean {
  return itemKinds(item).has('healing');
}

/** The dice a healing item restores: its own text, else the potion table. */
export function healDiceOf(item: CarriedItem): string {
  const own = (item.description ?? '').match(/\b\d+d\d+(?:\s*[+-]\s*\d+)?/i)?.[0];
  return own ? own.replace(/\s+/g, '') : potionHealDice(item.name);
}

/** The words that describe the thing: the phrase after the verb, without articles and counts. */
function objectWords(phrase: string): string[] {
  const verb = phrase.match(USE_VERB);
  const rest = verb ? phrase.slice((verb.index ?? 0) + verb[0].length) : phrase;
  const end = rest.search(PHRASE_END);
  return wordsOf(end >= 0 ? rest.slice(0, end) : rest).filter((word) => !FILLER.has(word));
}

/** The carried item a phrase means, or null when some word of it describes nothing carried. */
export function resolveCarriedItem<T extends CarriedItem>(items: readonly T[] | null | undefined, phrase: string): T | null {
  const held = (items ?? []).filter((item) => (item.name ?? '').trim() && (item.quantity ?? 1) > 0);
  const text = (phrase ?? '').replace(/\s+/g, ' ').trim();
  if (!held.length || !text) return null;
  const spoken = ` ${wordsOf(text).join(' ')} `;
  const exact = held
    .filter((item) => spoken.includes(` ${wordsOf(item.name).join(' ')} `))
    .sort((a, b) => b.name.length - a.name.length)[0];
  if (exact) return exact;
  const words = objectWords(text);
  if (!words.length) return null;
  let best: T | null = null;
  let bestScore = -1;
  for (const item of held) {
    const name = wordsOf(item.name);
    const kinds = [...itemKinds(item)];
    const named = words.filter((word) => name.includes(word)).length;
    if (!words.every((word) => name.includes(word) || kinds.some((kind) => KIND_WORDS[kind].includes(word)))) continue;
    if (named > bestScore) {
      best = item;
      bestScore = named;
    }
  }
  return best;
}

/** The carried consumable a phrase means. */
export function resolveCarriedConsumable<T extends CarriedItem>(items: readonly T[] | null | undefined, phrase: string): T | null {
  return resolveCarriedItem((items ?? []).filter((item) => itemKinds(item).has('consumable')), phrase);
}
