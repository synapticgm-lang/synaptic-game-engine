/**
 * Story RPG forge and repair. Tabletop crafting stays in downtimeTurn.
 * A typed craft step names the product or held item. The current place owns the forge.
 */
import type { GameState, Item } from './types.ts';
import { uncarriedMaterial } from './claimedWork.ts';
import { addItem } from './inventory.ts';
import { placeHere } from './placeSeek.ts';
import { parsePlayerSteps, sheetContextFromState } from './intentParser.ts';

export interface StoryCraftResult {
  state: GameState;
  receipts: string[];
  fact: string;
}

/** Forge presence is the current place only: its name, record, and the props here. */
export function roomHasForge(state: GameState): boolean {
  return placeHere(state, 'forge');
}

function heldRepairTarget(state: GameState, product: string): Item | undefined {
  const held = state.inventory ?? [];
  const want = product.toLowerCase().replace(/^(?:of|on)\s+(?:the\s+)?/, '').trim();
  return held.find((item) => (item.name ?? '').toLowerCase() === want)
    ?? held.find((item) => {
      const name = (item.name ?? '').toLowerCase();
      return want.length >= 3 && (name.includes(want) || want.includes(name));
    });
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

function failedCraft(state: GameState, itemName: string, receipt: string, fact: string): StoryCraftResult {
  return {
    state: {
      ...state,
      craftAttempt: { turn: state.turn ?? 0, succeeded: false, source: 'craft', itemName },
    },
    receipts: [receipt],
    fact,
  };
}

/** Resolve a Story RPG forge or repair from the typed craft step. Null when the line is not smithing work. */
export function resolveStoryCraftTurn(state: GameState, input: string): StoryCraftResult | null {
  if (state.engineMode !== 'rpg' || !state.character) return null;
  const steps = parsePlayerSteps(input, sheetContextFromState(state)).steps;
  const craft = steps.find((step) => step.action === 'craft');
  const itemName = (craft?.target ?? '').trim();
  if (!craft || !itemName) return null;

  const repair = /\b(?:repair(?:s|ed|ing)?|mend(?:s|ed|ing)?|sharpen(?:s|ed|ing)?)\b/i.test(craft.clause ?? input);
  const held = repair ? heldRepairTarget(state, itemName) : undefined;
  const material = uncarriedMaterial(state, input);
  const atForge = roomHasForge(state);
  const turn = state.turn ?? 0;

  if (!atForge) {
    return failedCraft(
      state,
      itemName,
      `Craft: ${itemName} — not forged (no forge here)`,
      `No ${itemName} was forged. There is no forge here${material ? `, and ${state.character.name} carries no ${material}` : ''}.`,
    );
  }
  if (repair && !held) {
    return failedCraft(state, itemName, `Craft: ${itemName} — not repaired (nothing held to repair)`, 'The repair did not happen. Nothing held could be repaired.');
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
      name: itemName,
      rarity: 'Common',
      quantity: 1,
      description: 'Forged at the smithy.',
    };
    const added = addItem(next, made);
    if (!added.ok) {
      return failedCraft(state, itemName, `Craft: ${itemName} — not forged (no room in the bag)`, `No ${itemName} was forged. The bag had no room.`);
    }
    next = added.state;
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
