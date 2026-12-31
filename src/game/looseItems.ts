import type { GameState, Item, SceneFacts } from './types';
import { currentDungeonNode, lootableLockedFor, openLootableInDungeon } from './dungeonSeed';
import { skillRanksOf } from './skillRanks';
import { recordGateTry, skillGateBlockedLine, skillLabel } from './skillGates';
import { isExplorableDungeon } from './placeAuthority';
import type { LooseNodeItem } from './dungeonMobLedger';
import { chestProfileForGrade, rollLoot } from './lootTableRegistry';
import { isOpenContainerAction, isSearchTargetEmpty, normalizeSearchTarget, recordEmptySearch } from './searchContinuity';
import { matchesLastKillName } from './combatAuthority';
import { exitPlaceNames } from './placeNames';
import { prosePlaceName } from './locationName';
import { soughtPhrase, soughtPlaceFact } from './placeSeek';
import { addCoins, gainLootMoney, lootMoneyFound, lootMoneyText } from './rules/coins';
import { isRewardBoxOpenLine } from './rules/achievements';
import { parsePlayerIntent } from './intentParser';
import { runPlayerCheck } from './checkMath';
import { hubsForBibleId } from './outdoorHubs';
import { emptySceneFacts } from './sceneFacts';
import { stackUnequippedDuplicates } from './inventory';

/**
 * Brief 51 / 59 — one kit id for Search finds: stamped on searchFound and stored
 * on the inventory / loose-item record. No second slug beside the loot id.
 */
function kitFoundId(name: string): string {
  const slug = (name ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `kit:${slug}`;
}

/** Assign the search-found kit id onto a rolled loot item before commit. */
function withSearchFoundKitId(item: Item): Item {
  return { ...item, id: kitFoundId(item.name) };
}

function placeKey(name: string): string {
  return (name ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Brief 51 — Search names a ledger place that is not HERE (quest pad / typed elsewhere).
 * Commit found-nothing; do not invent loot in the current room.
 */
/** Place named by an offered object:place:…:search chip for this line. */
function offeredSearchPlace(state: GameState, playerInput: string): string | null {
  const input = (playerInput ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (!input) return null;
  for (const c of state.offeredPad?.chips ?? []) {
    const id = (c.actionId ?? '').trim();
    if (!id.startsWith('object:place:') || !/:search$/i.test(id)) continue;
    const dest = id.replace(/^object:place:/i, '').replace(/:search$/i, '').trim();
    if (!dest) continue;
    const label = (c.label ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (input === id.toLowerCase() || (label && (input === label || input.includes(label)))) return dest;
  }
  return null;
}

function searchTargetsOtherPlace(state: GameState, playerInput: string): string | null {
  const text = (playerInput ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  const here = placeKey(state.currentLocation ?? '');
  const fromChip = offeredSearchPlace(state, text);
  if (fromChip) {
    const destKey = placeKey(fromChip);
    if (destKey && here && destKey !== here && !here.includes(destKey) && !destKey.includes(here)) {
      return fromChip;
    }
  }
  const names = new Set<string>();
  for (const p of state.places ?? []) {
    if (p?.name?.trim()) names.add(p.name.trim());
  }
  for (const h of hubsForBibleId(state.campaignBibleId)) {
    if (h?.name?.trim()) names.add(h.name.trim());
  }
  const low = text.toLowerCase();
  for (const name of names) {
    const key = placeKey(name);
    if (!key || key === here || (here && (here.includes(key) || key.includes(here)))) continue;
    if (low.includes(key)) return name;
  }
  return null;
}

/** Brief 51 — stamp this-turn Search found-ids or found-nothing on sceneFacts. */
export function stampSearchFound(state: GameState, ids: string[], nothing: boolean): GameState {
  const base: SceneFacts = state.sceneFacts ?? emptySceneFacts(state.turn ?? 0);
  return {
    ...state,
    sceneFacts: {
      ...base,
      searchFoundIds: [...ids],
      searchFoundNothing: nothing,
    },
  };
}

/** Clear a prior turn's Search commit when this turn is not a Search. */
export function clearSearchFound(state: GameState): GameState {
  const facts = state.sceneFacts;
  if (!facts || (facts.searchFoundIds == null && facts.searchFoundNothing == null)) return state;
  const next: SceneFacts = { ...facts };
  delete next.searchFoundIds;
  delete next.searchFoundNothing;
  return { ...state, sceneFacts: next };
}

function updateNodeLooseItems(
  state: GameState,
  updater: (items: LooseNodeItem[]) => LooseNodeItem[]
): GameState {
  const dungeon = state.activeDungeon;
  if (!isExplorableDungeon(dungeon)) return state;
  const node = currentDungeonNode(dungeon);
  if (!node?.hidden) return state;
  const looseItems = updater(node.hidden.looseItems ?? []);
  const nodes = dungeon.nodes.map((n) =>
    n.id === node.id ? { ...n, hidden: { ...n.hidden!, looseItems } } : n
  );
  return { ...state, activeDungeon: { ...dungeon, nodes } };
}

function newId(): string {
  return crypto.randomUUID();
}

/** Park a thrown inventory item on the current node floor. */
export function parkInventoryOnNode(state: GameState, itemId: string, label: string): GameState {
  const inv = state.inventory ?? [];
  const item = inv.find((i) => i.id === itemId);
  if (!item) return state;
  const nextInv = inv.filter((i) => i.id !== itemId);
  return updateNodeLooseItems(
    { ...state, inventory: nextInv },
    (items) => [...items, { id: newId(), label: label || item.name, inventoryItemId: item.id }]
  );
}

const PICKUP_RE = /^pick\s+up\s+(.+)$/i;
const PICKUP_ID = 'pickup:';

/** The floor bar's items as typed chips (D-100, `pickup:<item id>`). */
export function pickupChips(state: GameState): { label: string; actionId: string; kind: 'pickup' }[] {
  const dungeon = state.activeDungeon;
  if (!isExplorableDungeon(dungeon)) return [];
  return (currentDungeonNode(dungeon)?.hidden?.looseItems ?? []).map((l) => ({
    label: `Pick up ${l.label}`,
    actionId: `${PICKUP_ID}${l.id}`,
    kind: 'pickup' as const,
  }));
}

/** The loose item this line picks up: the item id from a `pickup:` chip id, or the label from "Pick up X". */
export function parseLooseItemPickup(actionText: string): string | null {
  const t = actionText.trim();
  if (t.startsWith(PICKUP_ID)) return t.slice(PICKUP_ID.length) || null;
  const m = t.match(PICKUP_RE);
  return m?.[1]?.trim() ?? null;
}

/** Ledger pickup — item returns to inventory; node entry removed. */
export function pickUpLooseItem(state: GameState, labelOrId: string): { state: GameState; item: Item | null } {
  const key = labelOrId.trim().toLowerCase().replace(/^(?:the|a|an)\s+/, '').replace(/[.!?]+$/, '');
  const dungeon = state.activeDungeon;
  if (!isExplorableDungeon(dungeon)) return { state, item: null };
  const node = currentDungeonNode(dungeon);
  const loose = node?.hidden?.looseItems ?? [];
  const hit = loose.find(
    (l) => l.id === labelOrId || l.label.trim().toLowerCase() === key
  );
  if (!hit || !node) return { state, item: null };

  const restored: Item = hit.item
    ? { ...hit.item }
    : {
        id: hit.inventoryItemId ?? newId(),
        name: hit.label,
        rarity: 'Common',
        quantity: 1,
      };

  const next = updateNodeLooseItems(state, (items) => items.filter((l) => l.id !== hit.id));
  return {
    state: { ...next, inventory: stackUnequippedDuplicates([...(next.inventory ?? []), restored]) },
    item: restored,
  };
}

/** Chips for this room: the first closed lootable, then up to two floor items. */
export function seededLootChips(state: GameState): string[] {
  const dungeon = state.activeDungeon;
  if (!isExplorableDungeon(dungeon) || state.activeEncounter) return [];
  const node = currentDungeonNode(dungeon);
  if (!node?.hidden) return [];
  const chips: string[] = [];
  const closed = node.hidden.lootables.find((l) => !l.opened);
  if (closed) chips.push(`Open the ${closed.label}`);
  for (const l of (node.hidden.looseItems ?? []).slice(0, 2)) chips.push(`Pick up ${l.label}`);
  return chips;
}

const OPEN_LOOTABLE_RE = /\b(open|loot|pry|search|rummage|inspect|examine|check)\b/i;
const CONTAINER_RE = /\b(chest|cache|coffer|crate|stash|console|container|box|locker)\b/i;

/**
 * Seeded (non-card) dungeons: open a closed lootable in this room. Items are rolled
 * by code and parked on the floor as loose items; gold goes straight to the purse.
 * Also settles "Pick up X" for callers that have no pickup short-circuit.
 */
export function openSeededLootable(
  state: GameState,
  playerInput: string
): { state: GameState; receipts: string[] } {
  const corpse = lootLastKillBody(state, playerInput);
  if (corpse) return corpse;
  const receipts: string[] = [];
  const dungeon = state.activeDungeon;
  if (!isExplorableDungeon(dungeon)) return searchOutsideDungeon(state, playerInput);
  const text = (playerInput ?? '').trim();

  const pickup = parseLooseItemPickup(text);
  if (pickup) {
    const picked = pickUpLooseItem(state, pickup);
    if (picked.item) receipts.push(`Loot: picked up ${picked.item.name}`);
    return { state: picked.state, receipts };
  }

  if (!OPEN_LOOTABLE_RE.test(text)) return { state, receipts };
  const node = currentDungeonNode(dungeon);
  const closed = (node?.hidden?.lootables ?? []).filter((l) => !l.opened);
  if (!node || !closed.length) return { state, receipts };
  const low = text.toLowerCase();
  const named = closed.find((l) => low.includes(l.label.toLowerCase()));
  const target = named ?? (CONTAINER_RE.test(text) || /\b(search|rummage)\b/i.test(text) ? closed[0] : undefined);
  if (!target) return { state, receipts };
  if (state.activeEncounter) {
    receipts.push(`Dungeon: the fight comes first; the ${target.label} stays shut.`);
    return { state, receipts };
  }

  const ranks = skillRanksOf(state.character);
  if (target.lock && lootableLockedFor(target, ranks)) {
    receipts.push(`Dungeon: ${skillGateBlockedLine(`The ${target.label}`, target.lock, state)}`);
    return { state: recordGateTry(state, { id: target.id, label: target.label, lock: target.lock }), receipts };
  }
  const opened = openLootableInDungeon(dungeon, target.id, ranks);
  if (!opened.loot) return { state, receipts };
  if (target.lock) receipts.push(`Dungeon: your ${skillLabel(target.lock.skill)} ${ranks[target.lock.skill]} opened the lock.`);
  const loot = rollLoot({
    profile: chestProfileForGrade(opened.loot.grade ?? 1),
    state,
    seed: `${state.seed ?? 'seed'}:${dungeon.dungeonName ?? node.id}:${target.id}`,
  });
  const cardGold = Math.max(0, opened.loot.gold ?? 0);
  const gold = loot.gold + cardGold;
  const coins = loot.coins ? addCoins(loot.coins, { gp: cardGold }) : undefined;
  let next: GameState = gainLootMoney({
    ...state,
    activeDungeon: opened.dungeon,
    lootPity: loot.nextPity != null
      ? { byTier: { ...(state.lootPity?.byTier ?? {}), [loot.pityTier]: loot.nextPity } }
      : state.lootPity,
  }, gold, coins);
  const money = lootMoneyText(gold, coins);
  const granted = loot.items.map(withSearchFoundKitId);
  next = updateNodeLooseItems(next, (items) => [
    ...items,
    ...granted.map((item) => ({ id: item.id, label: item.name, item })),
  ]);
  receipts.push(`Dungeon: you opened the ${opened.label ?? target.label}.`);
  if (granted.length) {
    receipts.push(`Loot: ${granted.map((i) => `[${i.rarity}] ${i.name}`).join(', ')} (on the floor; pick up to take)`);
  }
  if (money) receipts.push(`Gold Gained: ${money}`);
  if (state.engineMode === 'dnd') receipts.push(...loot.displayLines);
  if (!granted.length && !money) receipts.push(`Dungeon: the ${opened.label ?? target.label} was empty.`);
  const foundIds = granted.map((i) => i.id);
  return { state: stampSearchFound(next, foundIds, foundIds.length === 0), receipts };
}

const BODY_LOOT_VERB = /\b(loot|search|rummage|strip|pat down|go through|check)\b/i;
const BODY_NOUN = /\b(body|corpse|remains)\b/i;

/**
 * s82 Root B — looting the body of this scene's kill. The fight already paid its drop
 * (`simulateCombat`), so the engine commits "nothing more" and marks the body looted.
 */
function lootLastKillBody(
  state: GameState,
  playerInput: string
): { state: GameState; receipts: string[] } | null {
  const kill = state.sceneFacts?.lastKill;
  const text = (playerInput ?? '').trim();
  if (!kill?.name || kill.outcome !== 'victory' || !kill.remains || state.activeEncounter) return null;
  if (!BODY_LOOT_VERB.test(text)) return null;
  const target = text.replace(BODY_LOOT_VERB, '').replace(/\b(?:the|body|corpse|remains|of)\b/gi, ' ');
  if (!BODY_NOUN.test(text) && !matchesLastKillName(target, kill)) return null;
  return {
    state: stampSearchFound(
      { ...state, sceneFacts: { ...state.sceneFacts!, lastKill: { ...kill, looted: true } } },
      [],
      true,
    ),
    receipts: [`Search: you searched the body of ${kill.name} and found nothing more; what it carried came off it after the fight.`],
  };
}

const SEARCH_VERB = /\b(search|searches|searching|rummage|rummaging|scavenge|scavenging|sift|sifting|dig|digging)\b/i;
const CONTAINER_KEY = /^(crate|chest|barrel|box)$/;
const EXITS_LOOK = /^(?:check|scout|look for|find)\s+(?:the\s+)?(?:exits?|ways? out)\b/i;

/** Outside a dungeon: checking the exits commits HERE's exits (exitPlaceNames → placeExits; trip ends underway). */
function checkExits(state: GameState, text: string): { state: GameState; receipts: string[] } | null {
  if (!EXITS_LOOK.test(text)) return null;
  const here = state.currentLocation?.trim() || 'here';
  const ways = exitPlaceNames(state).map((w) => w.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 4);
  return {
    state,
    receipts: [
      ways.length
        ? `Exits: the ways out of ${here} lead to ${ways.join(', ')}.`
        : `Exits: no way out of ${here} leads to a mapped place.`,
    ],
  };
}

/**
 * Outside a dungeon: the engine decides a search or an opened container before the writer, as the
 * dungeon search does. A first search rolls loot it grants (a container always holds a roll; ground
 * may hold nothing). A searched target stays empty. The receipt is the ENGINE RESULT.
 */
function searchOutsideDungeon(
  state: GameState,
  playerInput: string
): { state: GameState; receipts: string[] } {
  const text = (playerInput ?? '').trim();
  // L2 — System reward-box opens are settleRewardBox only; never a world "box" search.
  if (isRewardBoxOpenLine(text)) return { state: clearSearchFound(state), receipts: [] };
  const place = state.activeEncounter ? null : soughtPlaceFact(state, text, prosePlaceName(state));
  if (place) return { state: clearSearchFound(state), receipts: [`Search: ${place}`] };
  const exits = state.activeEncounter ? null : checkExits(state, text);
  if (exits) return { ...exits, state: clearSearchFound(exits.state) };
  const opensContainer = isOpenContainerAction(text);
  const parsed = parsePlayerIntent(text, state);
  // Take maps to search for the check, but a take is not a ground search and does not roll loot.
  const parsedSearch = parsed.kind === 'search' && parsed.label !== 'take';
  if (state.activeEncounter || (!opensContainer && !SEARCH_VERB.test(text) && !parsedSearch)) {
    return { state: clearSearchFound(state), receipts: [] };
  }
  // Brief 51 — Search aimed at another ledger place does not invent loot HERE.
  const otherPlace = searchTargetsOtherPlace(state, text);
  if (otherPlace) {
    const here = state.currentLocation?.trim() || 'here';
    return {
      state: stampSearchFound(state, [], true),
      receipts: [
        `Search: you searched from ${here} toward ${otherPlace} and found nothing here; you are not at ${otherPlace}.`,
      ],
    };
  }
  const target = normalizeSearchTarget(text, state.currentLocation);
  if (target === 'bag') return { state: clearSearchFound(state), receipts: [] };
  const container = CONTAINER_KEY.test(target);
  const what = container
    ? `the ${target}`
    : target === 'here' || target.startsWith('loc:')
      ? state.currentLocation?.trim() || 'the area'
      : `the ${target}`;
  const facts = recordEmptySearch(state.sceneFacts, target, state.turn ?? 0);
  if (isSearchTargetEmpty(state.sceneFacts, target)) {
    return {
      state: stampSearchFound({ ...state, sceneFacts: facts }, [], true),
      receipts: [`Search: you searched ${what} again and found nothing new.`],
    };
  }
  // T10LOOT — tabletop "Search the area" (ground): SRD Investigation roll → clue/hint only.
  // No items, coins, or XP. Containers keep the existing loot roll. LitRPG/RPG ground search unchanged.
  // SRD 5.2.1 Ability Checks (WotC, CC BY 4.0): the DM calls for an ability check when a character
  // attempts something other than an attack that has a chance of failure; Investigation covers
  // searching for clues and making deductions.
  // A named search looks for that thing. It does not roll unrelated loot into the bag.
  const sought = soughtPhrase(text) || (/\bscrap/i.test(text) ? text.replace(/^.*?\bscrap(?:ping)?\b(?:\s+(?:for|through|in|around))?\s*/i, '').trim() || 'scrap' : '');
  if (!container && sought && !/^(?:here|around|the area|anything|something)\b/i.test(sought)) {
    return {
      state: stampSearchFound({ ...state, sceneFacts: facts }, [], true),
      receipts: [`Search: you searched for ${sought} and found nothing.`],
    };
  }
  if (state.engineMode === 'dnd' && !container) {
    const intent = parsePlayerIntent(text, state);
    const prior = state.lastCheckResult;
    const reused =
      !!prior
      && (prior.spec?.skill === 'investigation' || /investigation/i.test(prior.label));
    const check = reused
      ? { isSuccess: prior!.outcome === 'success', displayLine: undefined as string | undefined }
      : runPlayerCheck(state, intent, text);
    const receipts: string[] = [];
    if (!reused && check.displayLine) receipts.push(check.displayLine);
    const clue = tabletopSearchClue(state, what);
    if (check.isSuccess) {
      receipts.push(`Search: you searched ${what} and notice ${clue}.`);
    } else {
      receipts.push(`Search: you searched ${what} and find no useful sign.`);
    }
    // Clue-only: no kit/person find ids.
    return {
      state: stampSearchFound({ ...state, sceneFacts: facts }, [], true),
      receipts,
    };
  }
  const loot = rollLoot({
    profile: container ? 'chestBronze' : 'mob',
    state,
    seed: `${state.seed ?? 'seed'}:search:${(state.currentLocation ?? '').toLowerCase()}:${target}`,
  });
  const granted = loot.items.map(withSearchFoundKitId);
  const next: GameState = gainLootMoney({
    ...state,
    sceneFacts: facts,
    inventory: [...(state.inventory ?? []), ...granted],
    lootPity: loot.nextPity != null
      ? { byTier: { ...(state.lootPity?.byTier ?? {}), [loot.pityTier]: loot.nextPity } }
      : state.lootPity,
  }, loot.gold, loot.coins);
  const names = granted.map((i) => i.name);
  const money = lootMoneyText(loot.gold, loot.coins);
  const found = [...names, ...(money ? [lootMoneyFound(loot.gold, loot.coins)!] : [])];
  const foundIds = granted.map((i) => i.id);
  const verb = container ? `opened ${what}` : `searched ${what}`;
  const receipts = [`Search: you ${verb} and found ${found.length ? found.join(', ') : 'nothing'}.`];
  if (granted.length) receipts.push(`Loot: ${granted.map((i) => `[${i.rarity}] ${i.name}`).join(', ')}`);
  if (money) receipts.push(`Gold Gained: ${money}`);
  if (next.engineMode === 'dnd') receipts.push(...loot.displayLines);
  return {
    state: stampSearchFound(next, foundIds, foundIds.length === 0),
    receipts,
  };
}

/** Engine clue for a tabletop ground search — scene props / exits / presence, never loot. */
function tabletopSearchClue(state: GameState, where: string): string {
  const prop = (state.sceneFacts?.props ?? []).map((p) => (p ?? '').trim()).find(Boolean);
  if (prop) return `${prop} near ${where}`;
  const ways = exitPlaceNames(state).map((w) => w.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 2);
  if (ways.length) return `the way toward ${ways.join(' and ')} from here`;
  const who = (state.sceneFacts?.present ?? []).map((p) => (p ?? '').trim()).find(Boolean);
  if (who) return `signs that ${who} passed through recently`;
  return `a small detail of the ground at ${where}`;
}
