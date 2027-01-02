/**
 * Property & Rent v1 — John's 13 Dec 2026 design.
 *
 * Buying is never a random shop roll: the player asks the settlement authority.
 * Rent belongs to whoever is in charge until the player owns the place, then the
 * player sets it. Repairs follow trade. Ruins can hide a surprise type. Restored
 * ruins resell at a small profit. Bare land is not for sale unless it comes with
 * a building or farm, or is granted for a major quest.
 *
 * Edge-safe: types, seeded rolls, and coin helpers only. No client UI imports.
 */
import type { GameState, NpcMemory, PlaceRecord, Quest } from './types.ts';
import { createHashRng } from './seededRng.ts';
import {
  gainLootMoney,
  payCoins,
  purseGold,
  purseOf,
  usesPurse,
} from './rules/coins.ts';

export type PropertySize = 'small' | 'medium' | 'large';
export type PropertyCategory = 'home' | 'business' | 'farm' | 'fort' | 'ruin';
export type PropertyCondition = 'ruined' | 'damaged' | 'restored';
export type PropertyBuiltType =
  | 'cottage'
  | 'house'
  | 'mansion'
  | 'bakery'
  | 'smithy'
  | 'tavern'
  | 'workshop'
  | 'farm'
  | 'hall'
  | 'fort'
  | 'ruin'
  | 'land';
export type PropertyMaterial = 'wood' | 'stone' | 'mixed';
export type PropertyTrade = 'carpenter' | 'stonemason' | 'smith';
export type TenantStatus = 'none' | 'vacant' | 'occupied' | 'driven-away';
export type SurpriseRevealType =
  | 'cottage'
  | 'house'
  | 'mansion'
  | 'bakery'
  | 'smithy'
  | 'tavern'
  | 'workshop'
  | 'farm'
  | 'hall'
  | 'fort';
export type RestorePlan = 'restore-as-was' | 'rebuild-as-new';
export type RentStance = 'low' | 'fair' | 'high' | 'gouging';
export type AuthorityKind = 'village-leader' | 'town-mayor' | 'local-ruler';

export interface OwnedProperty {
  id: string;
  name: string;
  settlement: string;
  placeId: string;
  authorityName: string;
  size: PropertySize;
  category: PropertyCategory;
  condition: PropertyCondition;
  surpriseRevealType: SurpriseRevealType | null;
  rentRate: number;
  tenantStatus: TenantStatus;
  purchaseCost: number;
  repairSpend: number;
  builtType: PropertyBuiltType;
  material: PropertyMaterial;
  surveyed: boolean;
  localGoodwill: number;
  lastRentCollectedTurn?: number;
  rebuiltAsNew?: boolean;
}

export interface PropertyListing {
  id: string;
  name: string;
  settlement: string;
  placeId: string;
  size: PropertySize;
  category: PropertyCategory;
  condition: PropertyCondition;
  builtType: PropertyBuiltType;
  material: PropertyMaterial;
  purchaseCost: number;
  /** Bare land with no building or farm. */
  bareLand?: boolean;
  /** Granted as a reward for a major / big quest — land grant allowed. */
  majorQuestReward?: boolean;
}

export interface SettlementAuthority {
  name: string;
  kind: AuthorityKind;
  settlement: string;
}

export interface PropertyActionResult {
  ok: boolean;
  reason?: string;
  state: GameState;
  property?: OwnedProperty;
  goldDelta?: number;
}

const AUTHORITY_ROLE =
  /\b(mayor|magistrate|elder|village leader|headman|reeve|ruler|lord|lady|chief|steward)\b/i;

const SIZE_RANK: Record<PropertySize, number> = { small: 0, medium: 1, large: 2 };

export function propertiesOf(state: Pick<GameState, 'properties'>): OwnedProperty[] {
  return Array.isArray(state.properties) ? state.properties : [];
}

export function withProperties(state: GameState, properties: OwnedProperty[]): GameState {
  return { ...state, properties };
}

function fail(state: GameState, reason: string): PropertyActionResult {
  return { ok: false, reason, state };
}

function norm(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

function namesMatch(a: string, b: string): boolean {
  const left = norm(a);
  const right = norm(b);
  if (!left || !right) return false;
  return left === right || left.includes(right) || right.includes(left);
}

function placeRecordFor(state: GameState, settlement: string): PlaceRecord | undefined {
  const key = norm(settlement);
  return (state.places ?? []).find(
    (p) => norm(p.name) === key || norm(p.id) === key || (p.aliases ?? []).some((a) => norm(a) === key),
  );
}

function isAbandonedPlace(state: GameState, settlement: string): boolean {
  const place = placeRecordFor(state, settlement);
  if (place?.kind === 'dungeon') return true;
  const blob = `${settlement} ${place?.settlementKind ?? ''} ${place?.description ?? ''}`;
  return /\b(abandoned|ruin|ruined|deserted)\b/i.test(blob);
}

function isVillageSettlement(state: GameState, settlement: string): boolean {
  const place = placeRecordFor(state, settlement);
  const kind = `${place?.settlementKind ?? ''} ${settlement}`;
  return /\b(village|hamlet|thorp)\b/i.test(kind);
}

function npcAtSettlement(npc: NpcMemory, settlement: string): boolean {
  const loc = npc.location ?? '';
  return !loc || namesMatch(loc, settlement);
}

function authorityFromNpcs(state: GameState, settlement: string): NpcMemory | undefined {
  const here = (state.npcMemories ?? []).filter((n) => npcAtSettlement(n, settlement));
  return here.find((n) => AUTHORITY_ROLE.test(`${n.roleHint ?? ''} ${n.npcName} ${n.sheet?.job ?? ''}`));
}

/** Who the player must ask before a property can change hands. */
export function resolveSettlementAuthority(
  state: GameState,
  settlement = state.currentLocation ?? '',
): SettlementAuthority {
  const place = settlement.trim() || 'this settlement';
  const npc = authorityFromNpcs(state, place);
  if (isAbandonedPlace(state, place)) {
    return {
      name: npc?.npcName ?? `the local ruler of ${place}`,
      kind: 'local-ruler',
      settlement: place,
    };
  }
  if (isVillageSettlement(state, place)) {
    return {
      name: npc?.npcName ?? `the village leader of ${place}`,
      kind: 'village-leader',
      settlement: place,
    };
  }
  return {
    name: npc?.npcName ?? `the mayor of ${place}`,
    kind: 'town-mayor',
    settlement: place,
  };
}

function askedTheAuthority(asked: string | undefined, authority: SettlementAuthority): boolean {
  if (!asked?.trim()) return false;
  if (namesMatch(asked, authority.name)) return true;
  switch (authority.kind) {
    case 'village-leader':
      return /\b(village leader|elder|headman|reeve)\b/i.test(asked);
    case 'town-mayor':
      return /\b(mayor|magistrate)\b/i.test(asked);
    case 'local-ruler':
      return /\b(local ruler|ruler|lord|lady|chief)\b/i.test(asked);
    default: {
      const _never: never = authority.kind;
      return _never;
    }
  }
}

function listingIsBareLand(listing: PropertyListing): boolean {
  if (listing.bareLand) return true;
  return listing.builtType === 'land';
}

function listingHasBuildingOrFarm(listing: PropertyListing): boolean {
  if (listing.category === 'farm' || listing.builtType === 'farm') return true;
  if (listing.category === 'ruin' || listing.condition === 'ruined') return true;
  return listing.builtType !== 'land' && listing.category !== undefined && !listing.bareLand;
}

function spendGold(state: GameState, gold: number): GameState | null {
  const cost = Math.max(0, Math.floor(gold));
  if (cost === 0) return state;
  if (usesPurse(state)) {
    const left = payCoins(purseOf(state) ?? {}, cost * 100);
    if (!left) return null;
    const nextGold = purseGold(left);
    return { ...state, gold: nextGold, purse: { coins: left, gold: nextGold } };
  }
  if ((state.gold ?? 0) < cost) return null;
  return { ...state, gold: (state.gold ?? 0) - cost };
}

function gainGold(state: GameState, gold: number): GameState {
  return gainLootMoney(state, Math.max(0, Math.floor(gold)));
}

function replaceProperty(state: GameState, next: OwnedProperty): GameState {
  const list = propertiesOf(state).map((p) => (p.id === next.id ? next : p));
  return withProperties(state, list);
}

function findOwned(state: GameState, propertyId: string): OwnedProperty | undefined {
  return propertiesOf(state).find((p) => p.id === propertyId);
}

export function categoryForBuiltType(builtType: PropertyBuiltType): PropertyCategory {
  switch (builtType) {
    case 'cottage':
    case 'house':
    case 'mansion':
      return 'home';
    case 'bakery':
    case 'smithy':
    case 'tavern':
    case 'workshop':
      return 'business';
    case 'farm':
      return 'farm';
    case 'hall':
    case 'fort':
      return 'fort';
    case 'ruin':
    case 'land':
      return 'ruin';
    default: {
      const _never: never = builtType;
      return _never;
    }
  }
}

export function materialForBuiltType(builtType: PropertyBuiltType): PropertyMaterial {
  switch (builtType) {
    case 'cottage':
    case 'farm':
    case 'bakery':
    case 'tavern':
    case 'workshop':
      return 'wood';
    case 'house':
    case 'smithy':
      return 'mixed';
    case 'mansion':
    case 'hall':
    case 'fort':
      return 'stone';
    case 'ruin':
    case 'land':
      return 'mixed';
    default: {
      const _never: never = builtType;
      return _never;
    }
  }
}

/** Trades a repair or rebuild needs: wood → carpenter, stone → stonemason, fittings → smith. */
export function requiredTrades(property: Pick<OwnedProperty, 'material' | 'builtType' | 'category' | 'surpriseRevealType'>): PropertyTrade[] {
  const trades: PropertyTrade[] = [];
  const material = property.material;
  switch (material) {
    case 'wood':
      trades.push('carpenter');
      break;
    case 'stone':
      trades.push('stonemason');
      break;
    case 'mixed':
      trades.push('carpenter', 'stonemason');
      break;
    default: {
      const _never: never = material;
      return _never;
    }
  }
  const fittingTypes: PropertyBuiltType[] = ['smithy', 'workshop', 'fort', 'hall', 'tavern'];
  const reveal = property.surpriseRevealType;
  if (
    fittingTypes.includes(property.builtType)
    || (reveal != null && fittingTypes.includes(reveal))
    || property.category === 'business'
    || property.category === 'fort'
  ) {
    if (!trades.includes('smith')) trades.push('smith');
  }
  return trades;
}

export function repairCostFor(property: Pick<OwnedProperty, 'size' | 'condition'>): number {
  const ruined = { small: 20, medium: 40, large: 80 }[property.size];
  switch (property.condition) {
    case 'ruined':
      return ruined;
    case 'damaged':
      return Math.max(8, Math.round(ruined / 2));
    case 'restored':
      return 0;
    default: {
      const _never: never = property.condition;
      return _never;
    }
  }
}

export function fairRentFor(
  property: Pick<OwnedProperty, 'size' | 'category' | 'builtType' | 'condition'>,
): number {
  if (property.condition !== 'restored') return 0;
  const size = SIZE_RANK[property.size];
  const category = property.category === 'ruin'
    ? categoryForBuiltType(property.builtType)
    : property.category;
  switch (category) {
    case 'home':
      return [4, 8, 14][size]!;
    case 'farm':
      return [10, 16, 24][size]!;
    case 'business':
      return [8, 16, 28][size]!;
    case 'fort':
      return [12, 20, 32][size]!;
    case 'ruin':
      return 0;
    default: {
      const _never: never = category;
      return _never;
    }
  }
}

export function rentStanceFor(rentRate: number, fairRent: number): RentStance {
  if (fairRent <= 0) return rentRate > 0 ? 'gouging' : 'fair';
  const ratio = rentRate / fairRent;
  if (ratio <= 0.7) return 'low';
  if (ratio <= 1.2) return 'fair';
  if (ratio <= 1.8) return 'high';
  return 'gouging';
}

function surprisePool(size: PropertySize, listedAs: PropertyBuiltType): SurpriseRevealType[] {
  switch (size) {
    case 'small':
      return ['cottage', 'bakery', 'smithy', 'workshop'];
    case 'medium':
      return ['house', 'bakery', 'smithy', 'tavern', 'workshop', 'hall'];
    case 'large':
      if (listedAs === 'mansion' || listedAs === 'hall' || listedAs === 'ruin') {
        return ['mansion', 'hall', 'fort', 'tavern'];
      }
      return ['mansion', 'hall', 'fort'];
    default: {
      const _never: never = size;
      return _never;
    }
  }
}

export function revealSurpriseRuinType(
  state: Pick<GameState, 'seed'>,
  property: Pick<OwnedProperty, 'id' | 'size' | 'builtType' | 'surpriseRevealType'>,
): SurpriseRevealType {
  if (property.surpriseRevealType) return property.surpriseRevealType;
  const pool = surprisePool(property.size, property.builtType);
  const rng = createHashRng(state.seed ?? 's', 'property-ruin', property.id);
  const idx = Math.floor(rng() * pool.length) % pool.length;
  return pool[idx]!;
}

export function rebuildChoicesFor(size: PropertySize): PropertyBuiltType[] {
  switch (size) {
    case 'small':
      return ['cottage', 'bakery', 'smithy', 'workshop'];
    case 'medium':
      return ['house', 'bakery', 'smithy', 'tavern', 'workshop', 'hall'];
    case 'large':
      return ['mansion', 'tavern', 'hall', 'fort'];
    default: {
      const _never: never = size;
      return _never;
    }
  }
}

function investedCost(property: OwnedProperty): number {
  return Math.max(0, property.purchaseCost) + Math.max(0, property.repairSpend);
}

/**
 * Resale value. Restored ruins and damaged buildings sell for a small profit over
 * purchase + repair. Businesses are worth more than homes. Never capped at 50%.
 */
export function resaleValue(property: OwnedProperty): number {
  const invested = investedCost(property);
  if (property.condition !== 'restored') {
    return Math.max(1, Math.round(property.purchaseCost * 0.7));
  }
  let value = Math.round(invested * 1.15);
  const category = property.category === 'ruin'
    ? categoryForBuiltType(property.builtType)
    : property.category;
  switch (category) {
    case 'home':
      break;
    case 'farm':
      value = Math.round(value * 1.1);
      break;
    case 'business':
      value = Math.round(value * 1.25);
      break;
    case 'fort':
      value = Math.round(value * 1.2);
      break;
    case 'ruin':
      break;
    default: {
      const _never: never = category;
      return _never;
    }
  }
  if (property.rebuiltAsNew && category === 'business') {
    value = Math.round(value * 1.1);
  }
  const floor = invested + 1;
  return Math.max(floor, value);
}

function ownedFromListing(
  listing: PropertyListing,
  authorityName: string,
): OwnedProperty {
  const ruined = listing.condition === 'ruined' || listing.category === 'ruin';
  return {
    id: listing.id,
    name: listing.name,
    settlement: listing.settlement,
    placeId: listing.placeId,
    authorityName,
    size: listing.size,
    category: ruined ? 'ruin' : listing.category,
    condition: listing.condition,
    surpriseRevealType: null,
    rentRate: 0,
    tenantStatus: 'none',
    purchaseCost: listing.majorQuestReward ? 0 : listing.purchaseCost,
    repairSpend: 0,
    builtType: ruined ? 'ruin' : listing.builtType,
    material: listing.material,
    surveyed: !ruined,
    localGoodwill: 50,
  };
}

/**
 * Buy from the settlement authority. Bare land is refused unless it comes with a
 * building or farm, or is a major-quest reward.
 */
export function buyPropertyFromAuthority(
  state: GameState,
  listing: PropertyListing,
  askedAuthority: string,
): PropertyActionResult {
  const authority = resolveSettlementAuthority(state, listing.settlement);
  const named = authority.name;
  if (!askedTheAuthority(askedAuthority, authority)) {
    return fail(
      state,
      `Ask ${named} before buying. Property is sold by the settlement authority, never as a random pick.`,
    );
  }
  if (propertiesOf(state).some((p) => p.id === listing.id)) {
    return fail(state, `${listing.name} is already yours.`);
  }
  if (listingIsBareLand(listing) && !listing.majorQuestReward) {
    return fail(state, 'Land alone is not for sale unless it comes with a building or farm.');
  }
  if (!listingHasBuildingOrFarm(listing) && !listing.majorQuestReward) {
    return fail(state, 'Land alone is not for sale unless it comes with a building or farm.');
  }
  const cost = listing.majorQuestReward ? 0 : listing.purchaseCost;
  const paid = spendGold(state, cost);
  if (!paid) {
    return fail(state, `Not enough gold to buy ${listing.name} (${cost} gold).`);
  }
  const property = ownedFromListing(listing, named);
  return {
    ok: true,
    state: withProperties(paid, [...propertiesOf(paid), property]),
    property,
    goldDelta: -cost,
  };
}

/** Major / big quest reward: land may be granted even when it would not be sold. */
export function grantPropertyFromMajorQuest(
  state: GameState,
  listing: PropertyListing,
  quest: Pick<Quest, 'id' | 'type' | 'name'>,
): PropertyActionResult {
  if (quest.type !== 'main') {
    return fail(state, 'Land is granted only for a major quest, never a small one.');
  }
  return buyPropertyFromAuthority(
    state,
    { ...listing, majorQuestReward: true, purchaseCost: 0 },
    resolveSettlementAuthority(state, listing.settlement).name,
  );
}

export function surveyAndRestoreRuin(
  state: GameState,
  args: {
    propertyId: string;
    hiredTrades: PropertyTrade[];
    plan?: RestorePlan;
    rebuildAs?: PropertyBuiltType;
    surveyOnly?: boolean;
  },
): PropertyActionResult {
  const owned = findOwned(state, args.propertyId);
  if (!owned) return fail(state, 'You do not own that property.');
  if (owned.condition === 'restored') return fail(state, `${owned.name} is already restored.`);

  const isRuin = owned.category === 'ruin' || owned.condition === 'ruined' || owned.builtType === 'ruin';
  const revealed: SurpriseRevealType = isRuin
    ? revealSurpriseRuinType(state, owned)
    : (owned.surpriseRevealType ?? asRevealType(owned.builtType));

  const surveyed: OwnedProperty = {
    ...owned,
    surveyed: true,
    surpriseRevealType: revealed,
  };

  if (args.surveyOnly || !args.plan) {
    return {
      ok: true,
      state: replaceProperty(state, surveyed),
      property: surveyed,
    };
  }

  let builtType: PropertyBuiltType;
  switch (args.plan) {
    case 'restore-as-was':
      builtType = isRuin ? revealed : owned.builtType;
      break;
    case 'rebuild-as-new': {
      const choice = args.rebuildAs;
      if (!choice || !rebuildChoicesFor(owned.size).includes(choice)) {
        return fail(state, `Choose a rebuild that fits a ${owned.size} ruin.`);
      }
      builtType = choice;
      break;
    }
    default: {
      const _never: never = args.plan;
      return _never;
    }
  }

  const nextShape: OwnedProperty = {
    ...surveyed,
    builtType,
    category: categoryForBuiltType(builtType),
    material: materialForBuiltType(builtType),
  };
  const needed = requiredTrades(nextShape);
  const hired = new Set(args.hiredTrades);
  const missing = needed.filter((t) => !hired.has(t));
  if (missing.length) {
    return fail(
      state,
      `Hire a ${missing.join(' and a ')} before restoring ${owned.name}.`,
    );
  }

  const cost = repairCostFor(owned);
  const paid = spendGold(state, cost);
  if (!paid) return fail(state, `Not enough gold to restore ${owned.name} (${cost} gold).`);

  const restored: OwnedProperty = {
    ...nextShape,
    name: restoredName(owned, builtType, args.plan),
    condition: 'restored',
    repairSpend: owned.repairSpend + cost,
    rentRate: 0,
    tenantStatus: 'vacant',
    rebuiltAsNew: args.plan === 'rebuild-as-new',
  };
  return {
    ok: true,
    state: replaceProperty(paid, restored),
    property: restored,
    goldDelta: -cost,
  };
}

function restoredName(owned: OwnedProperty, builtType: PropertyBuiltType, plan: RestorePlan): string {
  if (plan === 'restore-as-was' && owned.surpriseRevealType) {
    return `${owned.settlement} ${labelBuiltType(builtType)}`;
  }
  if (plan === 'rebuild-as-new') {
    return `${owned.settlement} ${labelBuiltType(builtType)}`;
  }
  return owned.name;
}

function asRevealType(builtType: PropertyBuiltType): SurpriseRevealType {
  switch (builtType) {
    case 'cottage':
    case 'house':
    case 'mansion':
    case 'bakery':
    case 'smithy':
    case 'tavern':
    case 'workshop':
    case 'farm':
    case 'hall':
    case 'fort':
      return builtType;
    case 'ruin':
    case 'land':
      return 'house';
    default: {
      const _never: never = builtType;
      return _never;
    }
  }
}

export function labelBuiltType(builtType: PropertyBuiltType): string {
  switch (builtType) {
    case 'cottage':
      return 'cottage';
    case 'house':
      return 'house';
    case 'mansion':
      return 'mansion';
    case 'bakery':
      return 'bakery';
    case 'smithy':
      return 'smithy';
    case 'tavern':
      return 'tavern';
    case 'workshop':
      return 'workshop';
    case 'farm':
      return 'farm';
    case 'hall':
      return 'hall';
    case 'fort':
      return 'fort';
    case 'ruin':
      return 'ruin';
    case 'land':
      return 'land';
    default: {
      const _never: never = builtType;
      return _never;
    }
  }
}

export function setPropertyRent(
  state: GameState,
  propertyId: string,
  rentRate: number,
): PropertyActionResult {
  const owned = findOwned(state, propertyId);
  if (!owned) return fail(state, 'You do not own that property.');
  if (owned.condition !== 'restored') {
    return fail(state, 'Restore the property before setting rent.');
  }
  const rate = Math.max(0, Math.floor(rentRate));
  const fair = fairRentFor(owned);
  const stance = rentStanceFor(rate, fair);
  let tenantStatus: TenantStatus = 'occupied';
  let localGoodwill = owned.localGoodwill;
  switch (stance) {
    case 'low':
      tenantStatus = rate === 0 ? 'vacant' : 'occupied';
      localGoodwill = Math.min(100, localGoodwill + 6);
      break;
    case 'fair':
      tenantStatus = 'occupied';
      break;
    case 'high':
      tenantStatus = 'occupied';
      localGoodwill = Math.max(0, localGoodwill - 8);
      break;
    case 'gouging':
      tenantStatus = 'driven-away';
      localGoodwill = Math.max(0, localGoodwill - 20);
      break;
    default: {
      const _never: never = stance;
      return _never;
    }
  }
  const next: OwnedProperty = { ...owned, rentRate: rate, tenantStatus, localGoodwill };
  return { ok: true, state: replaceProperty(state, next), property: next };
}

export function collectPropertyRent(state: GameState, propertyId: string): PropertyActionResult {
  const owned = findOwned(state, propertyId);
  if (!owned) return fail(state, 'You do not own that property.');
  if (owned.condition !== 'restored') {
    return fail(state, 'A ruined or damaged property pays no rent.');
  }
  if (owned.lastRentCollectedTurn === (state.turn ?? 0)) {
    return fail(state, `Rent for ${owned.name} is already collected this turn.`);
  }
  const stance = rentStanceFor(owned.rentRate, fairRentFor(owned));
  const vacant = owned.tenantStatus === 'driven-away' || owned.tenantStatus === 'vacant' || stance === 'gouging';
  const payout = vacant ? 0 : Math.max(0, owned.rentRate);
  const next: OwnedProperty = {
    ...owned,
    tenantStatus: vacant ? (stance === 'gouging' ? 'driven-away' : owned.tenantStatus) : 'occupied',
    lastRentCollectedTurn: state.turn ?? 0,
  };
  const paid = payout > 0 ? gainGold(replaceProperty(state, next), payout) : replaceProperty(state, next);
  return {
    ok: true,
    state: paid,
    property: next,
    goldDelta: payout,
    reason: vacant
      ? `No rent collected from ${owned.name}: the rent drove tenants and locals away.`
      : undefined,
  };
}

export function sellProperty(state: GameState, propertyId: string): PropertyActionResult {
  const owned = findOwned(state, propertyId);
  if (!owned) return fail(state, 'You do not own that property.');
  const value = resaleValue(owned);
  const remaining = propertiesOf(state).filter((p) => p.id !== propertyId);
  const paid = gainGold(withProperties(state, remaining), value);
  return {
    ok: true,
    state: paid,
    property: owned,
    goldDelta: value,
  };
}

function listingCost(size: PropertySize, condition: PropertyCondition, category: PropertyCategory): number {
  const base = { small: 28, medium: 55, large: 110 }[size];
  const cond = condition === 'ruined' ? 0.7 : condition === 'damaged' ? 0.85 : 1.2;
  const cat = category === 'business' ? 1.3 : category === 'farm' ? 1.15 : category === 'fort' ? 1.4 : 1;
  return Math.max(10, Math.round(base * cond * cat));
}

/** Seeded offerings the current settlement authority will sell. Never bare land. */
export function listingsForSettlement(
  state: GameState,
  settlement = state.currentLocation ?? '',
): PropertyListing[] {
  const place = settlement.trim();
  if (!place) return [];
  const record = placeRecordFor(state, place);
  const placeId = record?.id ?? place;
  const rng = createHashRng(state.seed ?? 's', 'property-listings', placeId);
  const ownedIds = new Set(propertiesOf(state).map((p) => p.id));
  const sizes: PropertySize[] = ['small', 'medium', 'large'];
  const ruinSize = sizes[Math.floor(rng() * sizes.length)]!;
  const listings: PropertyListing[] = [
    {
      id: `prop-${placeId}-ruin`,
      name: `${place} ruin`,
      settlement: place,
      placeId,
      size: ruinSize,
      category: 'ruin',
      condition: 'ruined',
      builtType: ruinSize === 'large' ? 'mansion' : 'house',
      material: ruinSize === 'large' ? 'stone' : 'mixed',
      purchaseCost: listingCost(ruinSize, 'ruined', 'ruin'),
    },
    {
      id: `prop-${placeId}-home`,
      name: `${place} damaged house`,
      settlement: place,
      placeId,
      size: 'medium',
      category: 'home',
      condition: 'damaged',
      builtType: 'house',
      material: 'mixed',
      purchaseCost: listingCost('medium', 'damaged', 'home'),
    },
    {
      id: `prop-${placeId}-farm`,
      name: `${place} farmstead`,
      settlement: place,
      placeId,
      size: 'medium',
      category: 'farm',
      condition: 'damaged',
      builtType: 'farm',
      material: 'wood',
      purchaseCost: listingCost('medium', 'damaged', 'farm'),
    },
  ];
  return listings.filter((row) => !ownedIds.has(row.id));
}

/** Until the player owns a place, rent belongs to the authority in charge. */
export function defaultRentHolder(authorityName: string): string {
  return authorityName;
}
