/**
 * One worn-gear display mapper so Body / Chest (and Boots / Feet) cannot drift across views.
 * Slot aliases live in wornGear; this module is the only UI-facing list and label.
 */
import type { Item } from './types';
import { findEquippedInSlot, normalizeEquipSlot, type DisplayEquipSlot } from './wornGear';

export type WornDisplaySlot = DisplayEquipSlot;

/** Paper-doll / profile order — every view reads this list, not a local copy. */
export const WORN_DISPLAY_SLOTS: WornDisplaySlot[] = [
  'Head',
  'Shoulders',
  'Chest',
  'Main Hand',
  'Off Hand',
  'Legs',
  'Feet',
];

/** Map an engine slot (Body, Boots, …) to the one display slot. Body and Chest both → Chest. */
export function wornDisplaySlot(slot?: string): WornDisplaySlot | undefined {
  return normalizeEquipSlot(slot);
}

/** Label for UI — never shows Body when the doll uses Chest. */
export function wornSlotLabel(slot?: string): string {
  return wornDisplaySlot(slot) ?? (slot?.trim() || '');
}

export function wornGearInSlot(inventory: Item[] | undefined, slot: WornDisplaySlot): Item | undefined {
  return findEquippedInSlot(inventory ?? [], slot);
}

export function wornGearBySlot(inventory: Item[] | undefined): Record<WornDisplaySlot, Item | undefined> {
  const map = {} as Record<WornDisplaySlot, Item | undefined>;
  for (const slot of WORN_DISPLAY_SLOTS) {
    map[slot] = wornGearInSlot(inventory, slot);
  }
  return map;
}
