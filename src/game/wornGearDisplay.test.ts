import { describe, expect, it } from 'vitest';
import { wornDisplaySlot, wornGearBySlot, wornGearInSlot, wornSlotLabel, WORN_DISPLAY_SLOTS } from './wornGearDisplay';
import type { Item } from './types';

function item(over: Partial<Item>): Item {
  return { id: 'i1', name: 'Kit', rarity: 'Common', quantity: 1, ...over } as Item;
}

describe('wornGearDisplay — one slot mapper for every view', () => {
  it('maps Body and Chest to the same display slot', () => {
    expect(wornDisplaySlot('Body')).toBe('Chest');
    expect(wornDisplaySlot('Chest')).toBe('Chest');
    expect(wornSlotLabel('Body')).toBe('Chest');
  });

  it('finds worn gear by display slot whether the item stored Body or Chest', () => {
    const body = item({ id: 'clothes', name: 'Street clothes', equipped: true, slot: 'Body' });
    expect(wornGearInSlot([body], 'Chest')?.id).toBe('clothes');
    expect(wornGearBySlot([body]).Chest?.name).toBe('Street clothes');
  });

  it('exposes one ordered display slot list', () => {
    expect(WORN_DISPLAY_SLOTS).toEqual([
      'Head', 'Shoulders', 'Chest', 'Main Hand', 'Off Hand', 'Legs', 'Feet',
    ]);
  });
});
