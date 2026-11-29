import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { equipItem, unequipItem } from './gearEquip';
import type { GameState, Item } from './types';

function base(mode: GameState['engineMode']): GameState {
  const s = createInitialState(undefined, mode) as GameState;
  return { ...s, engineMode: mode, openingEstablishment: { ...(s.openingEstablishment as object), complete: true } as GameState['openingEstablishment'] };
}

function blade(over: Partial<Item> = {}): Item {
  return {
    id: 'blade',
    name: 'Short blade',
    rarity: 'Common',
    quantity: 1,
    itemType: 'weapon',
    slot: 'Main Hand',
    equipped: false,
    ...over,
  } as Item;
}

describe('character window gear — tap equip/unequip in all three modes', () => {
  for (const mode of ['litrpg', 'rpg', 'dnd'] as const) {
    it(`equip then unequip by id in ${mode}`, () => {
      const s = { ...base(mode), inventory: [blade()] };
      const on = equipItem(s, 'blade');
      expect(on.ok).toBe(true);
      expect(on.state.inventory.find((i) => i.id === 'blade')?.equipped).toBe(true);
      const off = unequipItem(on.state, 'blade');
      expect(off.ok).toBe(true);
      expect(off.state.inventory.find((i) => i.id === 'blade')?.equipped).toBe(false);
    });
  }

  it('CharacterWindow wires shared selectors and tap equip/unequip', () => {
    const src = readFileSync('src/components/CharacterWindow.tsx', 'utf8');
    expect(src).toMatch(/from ['"]@\/game\/visibleAttributes['"]/);
    expect(src).toMatch(/from ['"]@\/game\/wornGearDisplay['"]/);
    expect(src).toMatch(/equipItem/);
    expect(src).toMatch(/unequipItem/);
    expect(src).toMatch(/onStateChange/);
    expect(src).not.toMatch(/type EquipSlotKey =/);
  });

  it('Status and sheet views import the one attribute selector', () => {
    const sheet = readFileSync('src/components/CharacterSheetView.tsx', 'utf8');
    expect(sheet).toMatch(/from ['"]@\/game\/visibleAttributes['"]/);
    expect(sheet).not.toMatch(/c\.attributes\?\.STR/);
  });
});
