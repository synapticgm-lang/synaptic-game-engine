/**
 * Story RPG forge and repair. Tabletop crafting stays in downtimeTurn.
 * A real forge or repair at a smithy records the craft result and advances smithing.
 */
import type { GameState, Item } from './types';
import { addItem } from './inventory';

export interface StoryCraftResult {
  state: GameState;
  receipts: string[];
  fact: string;
}

const CRAFT_ACT = /\b(?:forge|forged|forging|smith|repair|mend|sharpen)\b/i;
const FORGE_ROOM = /\b(?:forge|anvil|smithy)\b/i;

function roomHasForge(state: GameState): boolean {
  const bits = [
    state.currentLocation,
    ...(state.sceneFacts?.props ?? []),
    ...(state.places ?? []).flatMap((place) => [place.name, place.description, place.kind]),
  ];
  return FORGE_ROOM.test(bits.filter(Boolean).join(' '));
}

function heldRepairTarget(state: GameState, action: string): Item | undefined {
  const held = state.inventory ?? [];
  const named = held.find((item) => action.toLowerCase().includes((item.name ?? '').toLowerCase()) && (item.name ?? '').length >= 3);
  if (named) return named;
  if (/\b(?:blade|knife|sword|horseshoe)\b/i.test(action)) {
    return held.find((item) => /\b(?:blade|knife|sword|horseshoe)\b/i.test(item.name ?? ''));
  }
  return undefined;
}

function craftItemName(action: string): string {
  if (/\brepair|mend|sharpen\b/i.test(action)) {
    const blade = action.match(/\b((?:dull\s+)?(?:blade|knife|sword))\b/i)?.[1];
    return blade ? blade.replace(/\bdull\s+/i, '').trim() : 'blade';
  }
  const named = action.match(/\b(?:forge|smith)\s+(?:a|an|the)?\s*([a-z][a-z\s-]{1,40})/i)?.[1];
  return (named ?? 'horseshoe').replace(/\s+at\s+.*$/i, '').trim() || 'horseshoe';
}

function bumpSmithing(state: GameState): GameState {
  const character = state.character;
  if (!character) return state;
  const skills = character.namedSkills ?? [];
  const current = skills.find((row) => row.id === 'blacksmithing');
  const level = Math.max(0, current?.level ?? 0) + 1;
  const next = current
    ? skills.map((row) => (row.id === 'blacksmithing' ? { ...row, level, xp: (row.xp ?? 0) + 1, uses: (row.uses ?? 0) + 1 } : row))
    : [...skills, { id: 'blacksmithing', rank: 1, uses: 1, level, xp: 1 }];
  return { ...state, character: { ...character, namedSkills: next } };
}

/** Resolve a Story RPG forge or repair. Null when the line is not smithing work. */
export function resolveStoryCraftTurn(state: GameState, input: string): StoryCraftResult | null {
  if (state.engineMode !== 'rpg' || !state.character) return null;
  const action = (input ?? '').replace(/\s+/g, ' ').trim();
  if (!action || !CRAFT_ACT.test(action)) return null;

  const repair = /\b(?:repair|mend|sharpen)\b/i.test(action);
  const held = repair ? heldRepairTarget(state, action) : undefined;
  const atForge = roomHasForge(state);
  const itemName = craftItemName(action);
  const turn = state.turn ?? 0;

  if (repair && !held) {
    return {
      state: {
        ...state,
        craftAttempt: { turn, succeeded: false, source: 'craft', itemName },
      },
      receipts: [`Craft: ${itemName} — not repaired (nothing held to repair)`],
      fact: `The repair did not happen. Nothing held could be repaired.`,
    };
  }
  if (!repair && !atForge) {
    return {
      state: {
        ...state,
        craftAttempt: { turn, succeeded: false, source: 'craft', itemName },
      },
      receipts: [`Craft: ${itemName} — not forged (no forge here)`],
      fact: `No ${itemName} was forged. There is no forge here.`,
    };
  }

  let next = state;
  if (repair && held) {
    const repairedName = (held.name ?? itemName).replace(/\bdull\s+/i, '').trim() || itemName;
    next = {
      ...next,
      inventory: (next.inventory ?? []).map((item) => (
        item.id === held.id ? { ...item, name: repairedName, description: 'Repaired at the forge.' } : item
      )),
    };
  } else {
    const made: Item = {
      id: `craft-${turn}-${itemName.toLowerCase().replace(/\s+/g, '-')}`,
      name: itemName.replace(/^\w/, (ch) => ch.toUpperCase()),
      rarity: 'Common',
      quantity: 1,
      description: 'Forged at the smithy.',
    };
    const added = addItem(next, made);
    if (added.ok) next = added.state;
  }

  next = bumpSmithing({
    ...next,
    craftAttempt: { turn, succeeded: true, source: 'craft', itemName },
  });
  const fact = repair
    ? `The ${itemName} was repaired at the forge.`
    : `A ${itemName} was forged at the anvil.`;
  return {
    state: next,
    receipts: [`Craft: ${itemName} — ${repair ? 'repaired' : 'forged'}`],
    fact,
  };
}
