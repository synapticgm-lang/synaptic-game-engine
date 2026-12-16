/**
 * Brief 103 / D-104 (John, 13 Dec 2026) — who may offer a quest unprompted, by role-pool key.
 * giver: may offer from their role pool (ambient gate); colour: rarely; none: never unprompted, but may still raise
 * a problem in conversation. One entry per `npcRolePools` key except `system` (the LitRPG System panel, not a person).
 */
export type NpcOfferClass = 'none' | 'colour' | 'giver';

const GIVER = [
  'guildmaster', 'captain', 'watch captain', 'guard captain', 'mayor', 'magistrate', 'elder', 'harbourmaster',
  'steward', 'spymaster', 'herald', 'caravan master', 'foreman', 'festival master', 'weapon master', 'stablemaster',
] as const;

const COLOUR = [
  'alchemist', 'apothecary', 'bard', 'barmaid', 'beekeeper', 'brewer', 'builder', 'butcher', 'carpenter', 'carter',
  'cartographer', 'clerk', 'cook', 'enchanter', 'engineer', 'farmer', 'fence', 'ferryman', 'fisher', 'forester',
  'gamekeeper', 'guard', 'healer', 'herbalist', 'herder', 'hunter', 'innkeeper', 'jeweller', 'librarian',
  'livestock farmer', 'locksmith', 'mage', 'mason', 'merchant', 'miner', 'priest', 'ranger', 'saddler', 'scout',
  'scribe', 'shepherd', 'shipwright', 'shopkeeper', 'smith', 'stallholder', 'tailor', 'tanner', 'tinker',
  'toll keeper', 'trapper', 'watchman', 'weaver', 'woodcutter',
] as const;

const NONE = [
  'child', 'resident', 'family member', 'old friend', 'beggar', 'traveller', 'pilgrim', 'hermit', 'apprentice',
  'companion', 'noble', 'courtier', 'champion', 'gang boss', 'thief', 'smuggler', 'scholar', 'treasure hunter',
] as const;

export const QUEST_OFFER_CLASS_ROWS: ReadonlyArray<readonly [string, NpcOfferClass]> = [
  ...GIVER.map((role) => [role, 'giver'] as const),
  ...COLOUR.map((role) => [role, 'colour'] as const),
  ...NONE.map((role) => [role, 'none'] as const),
];

export const QUEST_OFFER_CLASSES: Readonly<Record<string, NpcOfferClass>> = Object.freeze(
  Object.fromEntries(QUEST_OFFER_CLASS_ROWS),
);
