import type { Container, GameState, Item, Rarity } from './types.ts';
import { pocketOnlyKit, storeInPocket } from './systemHousing.ts';
import { canEquipAtLevel } from './rules/equipLevel.ts';

const RARITY_VALUE: Record<Rarity, number> = {
  Common: 1,
  Uncommon: 5,
  Rare: 20,
  Epic: 75,
  Legendary: 250,
};

export interface InventoryCapacity {
  totalSlots: number;
  usedSlots: number;
  availableSlots: number;
  hasMagicalContainer: boolean;
  materialsSlots: number;
  materialsUsed: number;
  materialsAvailable: number;
  containerBreakdown: { name: string; capacity: number; used: number; storageType: string; kind: string }[];
}

/**
 * Kit names are catalog labels, sometimes whole clauses ("The clothes you had on when the light took you").
 * Writer-facing labels must read mid-sentence: clause labels shrink to the bare head noun (the painter
 * adds the PC's possessive, so third-person prose never reads "your clothes"), a leading article drops
 * to lowercase.
 * tt-fix-4 — `plain` (tabletop): the writer gets a plain lowercase description ("chain mail", "holy water"),
 * never the catalog label ("Chain Mail", "Holy Water (Flask)"), so prose cannot paste a label. A possessive
 * name ("Edda's") and a name after "of" ("Ring of Aldous") keep their capitals.
 */
/** The turn's own words (player line, engine result) name this item: a word of four letters or more is in them. */
export function turnUsesKit(itemName: string, turnText: string): boolean {
  const text = (turnText ?? '').toLowerCase();
  if (!text.trim()) return false;
  const words = kitRefDisplay(itemName, true).toLowerCase().split(/[^a-z']+/).filter((w) => w.length >= 4);
  return words.some((w) => new RegExp(`\\b${w}`).test(text));
}

export function kitRefDisplay(name: string, plain = false): string {
  const clean = (plain
    ? (name ?? '').replace(/\[[^\]]*\]\s*/g, '').replace(/\s*\([^)]*\)/g, '')
    : (name ?? '')
  ).replace(/\s+/g, ' ').trim();
  const clause = clean.match(
    /^(?:(?:the|a|an|your)\s+)?(.+?)\s+(?:you|that|which|who|when|where|from|brought|carried|worn)\b/i
  );
  if (clause && clause[1] && clause[1].split(' ').length <= 3) {
    return clause[1].toLowerCase();
  }
  if (plain) {
    const words = clean.split(' ');
    return words
      .map((w, i) => (/['’]s$/.test(w) || (i > 0 && /^of$/i.test(words[i - 1]!) && /^[A-Z]/.test(w)) ? w : w.toLowerCase()))
      .join(' ');
  }
  // "Travelling clothes" is a sentence-case description, not a name: it reads "travelling clothes" in prose.
  // Title Case names ("Chain Mail", "Silvered Dagger") keep their capitals.
  const words = clean.replace(/^(?:the|a|an)\s+/i, '').split(' ');
  if (words.length >= 2 && /^[A-Z][a-z'’-]+$/.test(words[0]!) && words.slice(1).every((w) => /^[a-z]/.test(w))) {
    return clean.toLowerCase();
  }
  return clean.replace(/^(The|A|An)\s+/, (a) => a.toLowerCase());
}

export function getEquippedContainers(state: GameState): Container[] {
  return (state.containers ?? []).filter((c) => c.equipped);
}

export function getPrimaryGeneralContainer(state: GameState): Container | undefined {
  const equipped = getEquippedContainers(state);
  const generalEquipped = equipped.filter((c) => (c.storageType ?? 'General') === 'General');
  if (generalEquipped[0]) return generalEquipped[0];
  if (equipped[0]) return equipped[0];
  const all = state.containers ?? [];
  return all.find((c) => (c.storageType ?? 'General') === 'General') ?? all[0];
}

function isGeneralStorage(container: Container): boolean {
  return (container.storageType ?? 'General') === 'General';
}

/**
 * Resolve which inventory items occupy a container.
 * Equipped items still count — they are worn but stored.
 * Unassigned items (legacy saves with empty itemIds) fall through to the primary general bag.
 */
export function getItemsInContainer(state: GameState, containerId: string): Item[] {
  const containers = state.containers ?? [];
  const container = containers.find((c) => c.id === containerId);
  if (!container) return [];

  const byId = new Map((state.inventory ?? []).map((item) => [item.id, item]));
  const seen = new Set<string>();
  const result: Item[] = [];

  const push = (item: Item | undefined) => {
    if (!item || seen.has(item.id)) return;
    seen.add(item.id);
    result.push(item);
  };

  for (const item of state.inventory ?? []) {
    if (item.containerId === containerId) push(item);
  }
  for (const id of container.itemIds ?? []) {
    push(byId.get(id));
  }

  const primary = getPrimaryGeneralContainer(state);
  if (primary?.id === containerId && isGeneralStorage(container)) {
    const claimedElsewhere = new Set<string>();
    for (const other of containers) {
      if (other.id === containerId) continue;
      for (const id of other.itemIds ?? []) claimedElsewhere.add(id);
    }
    for (const item of state.inventory ?? []) {
      if (item.containerId && item.containerId !== containerId) {
        claimedElsewhere.add(item.id);
      }
    }
    for (const item of state.inventory ?? []) {
      if (!item.containerId && !claimedElsewhere.has(item.id)) push(item);
    }
  }

  return result;
}

export function getContainerUsed(state: GameState, container: Container): number {
  return getItemsInContainer(state, container.id).length;
}

function findContainerWithSpace(state: GameState, item: Item): Container | undefined {
  if (item.containerId) {
    const named = (state.containers ?? []).find((c) => c.id === item.containerId);
    if (named) return named;
  }
  const equippedGeneral = getEquippedContainers(state).filter(isGeneralStorage);
  for (const container of equippedGeneral) {
    if (getItemsInContainer(state, container.id).length < container.capacity) {
      return container;
    }
  }
  return getPrimaryGeneralContainer(state);
}

/** Rebuild container.itemIds / used from live inventory. Equipped items occupy slots. */
export function syncContainerOccupancy(state: GameState): GameState {
  const containers = (state.containers ?? []).map((container) => {
    const items = getItemsInContainer(state, container.id);
    return {
      ...container,
      itemIds: items.map((item) => item.id),
      used: items.length,
    };
  });

  const ownerByItemId = new Map<string, string>();
  for (const container of containers) {
    for (const id of container.itemIds) {
      ownerByItemId.set(id, container.id);
    }
  }

  const inventory = (state.inventory ?? []).map((item) => {
    const ownerId = ownerByItemId.get(item.id);
    if (!ownerId || item.containerId === ownerId) return item;
    return { ...item, containerId: ownerId };
  });

  return { ...state, containers, inventory };
}

export function computeInventoryCapacity(state: GameState): InventoryCapacity {
  const containers = getEquippedContainers(state);
  const generalContainers = containers.filter(isGeneralStorage);
  const materialContainers = containers.filter((c) => c.storageType === 'Materials Only');

  const totalSlots = generalContainers.reduce((sum, c) => sum + c.capacity, 0);
  const usedSlots = generalContainers.reduce((sum, c) => sum + getContainerUsed(state, c), 0);
  const hasMagicalContainer = containers.some((c) => c.kind === 'magical');

  const materialsSlots = materialContainers.reduce((sum, c) => sum + c.capacity, 0);
  const materialsUsed = (state.materials ?? []).reduce((sum, m) => sum + m.quantity, 0);
  const materialsAvailable = Math.max(0, materialsSlots - materialsUsed);

  return {
    totalSlots: Math.max(0, totalSlots),
    usedSlots,
    availableSlots: Math.max(0, totalSlots - usedSlots),
    hasMagicalContainer,
    materialsSlots,
    materialsUsed,
    materialsAvailable,
    containerBreakdown: containers.map((c) => ({
      name: c.name,
      capacity: c.capacity,
      used: getContainerUsed(state, c),
      storageType: c.storageType ?? 'General',
      kind: c.kind ?? 'physical',
    })),
  };
}

export function canAddItem(state: GameState, item: Item): { ok: boolean; reason?: string } {
  if (pocketOnlyKit(state.systemHousing)) return { ok: true };
  const cap = computeInventoryCapacity(state);
  if (cap.availableSlots > 0) return { ok: true };
  return {
    ok: false,
    reason: `Your ${cap.containerBreakdown.map((c) => c.name).join(' and ') || 'pack'} is too full to carry this.`,
  };
}

export function canAddMaterials(state: GameState, count: number): { ok: boolean; reason?: string } {
  const cap = computeInventoryCapacity(state);

  if (cap.hasMagicalContainer) {
    return { ok: true };
  }

  if (cap.materialsAvailable >= count) {
    return { ok: true };
  }

  const generalAvailable = cap.availableSlots;
  if (generalAvailable >= count) {
    return { ok: true };
  }

  return {
    ok: false,
    reason: `Your ${cap.containerBreakdown.map((c) => c.name).join(' and ') || 'pack'} is too full to carry these materials.`,
  };
}

export function removeItem(state: GameState, itemId: string): GameState {
  const dropped = state.inventory.filter((i) => i.id === itemId);
  const cleared = syncContainerOccupancy({
    ...state,
    inventory: state.inventory.filter((i) => i.id !== itemId),
  });
  // E-CR2: attuned drop starts the 24 h away timer (SRD Attunement). Inline so edge inventory needs no magicItems.
  const attuned = dropped.filter((i) => i.attuned);
  if (!attuned.length) return cleared;
  const now = (cleared.worldDay ?? 0) * 24 + (typeof cleared.worldHour === 'number' ? cleared.worldHour : 9);
  const away = [...(cleared.awayAttuned ?? [])];
  for (const i of attuned) if (!away.some((a) => a.id === i.id)) away.push({ id: i.id, name: i.name, since: now });
  return { ...cleared, awayAttuned: away };
}

export function addItem(state: GameState, item: Item): { state: GameState; ok: boolean; reason?: string } {
  // XP-D1 OPEN6 — never auto-wear a drop/buy above playerLevel+2; it stays in the bag.
  let safe = item;
  if (
    safe.equipped
    && !canEquipAtLevel(safe, state.character?.level ?? 1, state.engineMode)
  ) {
    safe = { ...safe, equipped: false };
  }
  const stacked = stackDuplicateItem(state.inventory ?? [], safe);
  if (stacked) {
    return { state: syncContainerOccupancy({ ...state, inventory: stacked }), ok: true };
  }
  if (pocketOnlyKit(state.systemHousing)) {
    return { state: syncContainerOccupancy({ ...state, inventory: [...state.inventory, storeInPocket(safe)] }), ok: true };
  }
  const check = canAddItem(state, safe);
  if (!check.ok) return { state, ok: false, reason: check.reason };
  const bag = findContainerWithSpace(state, safe);
  const nextItem = bag && !safe.containerId ? { ...safe, containerId: bag.id } : safe;
  return {
    state: syncContainerOccupancy({ ...state, inventory: [...state.inventory, nextItem] }),
    ok: true,
  };
}

/** The bag name without a leading rarity word, so "Jerkin" and a second "Jerkin" are one stack. */
function stackName(item: Item): string {
  return (item.name ?? '').trim().toLowerCase().replace(/^(?:common|uncommon|rare|epic|legendary)\s+/, '');
}

/** Collapse duplicate unequipped names into one stacked row. */
export function stackUnequippedDuplicates(inventory: Item[]): Item[] {
  const out: Item[] = [];
  for (const item of inventory ?? []) {
    const stacked = stackDuplicateItem(out, item);
    if (stacked) {
      out.length = 0;
      out.push(...stacked);
    } else {
      out.push(item);
    }
  }
  return out;
}

/** Same unequipped name stacks as one row (`Longsword x2`) instead of a second bare copy. */
function stackDuplicateItem(inventory: Item[], item: Item): Item[] | null {
  if (item.equipped) return null;
  const name = stackName(item);
  if (!name) return null;
  const index = inventory.findIndex((row) => {
    if (row.equipped || stackName(row) !== name) return false;
    const rarityA = (row.rarity ?? '').trim();
    const rarityB = (item.rarity ?? '').trim();
    if (rarityA && rarityB && rarityA !== rarityB) return false;
    const levelA = row.itemLevel ?? 0;
    const levelB = item.itemLevel ?? 0;
    if (levelA && levelB && levelA !== levelB) return false;
    const typeA = (row.itemType ?? '').trim();
    const typeB = (item.itemType ?? '').trim();
    if (typeA && typeB && typeA !== typeB) return false;
    return true;
  });
  if (index < 0) return null;
  const add = Math.max(1, item.quantity ?? 1);
  return inventory.map((row, i) => (i === index ? { ...row, quantity: (row.quantity ?? 1) + add } : row));
}

export function getItemValue(item: Item): number {
  if (item.baseValue != null) return item.baseValue;
  return RARITY_VALUE[item.rarity] * Math.max(1, item.itemLevel ?? 1);
}
