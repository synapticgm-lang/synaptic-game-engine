/**
 * Shared IDs and mixer shape for the procedural audio engine.
 * Isolated from src/game so later HUD wiring can import without pulling turn logic.
 */

export const SFX_IDS = [
  'ui.tap',
  'ui.hover',
  'ui.confirm',
  'ui.cancel',
  'dice.rattle',
  'dice.settle',
  'combat.hit',
  'combat.crit',
  'combat.guard',
  'combat.spell',
  'combat.heal',
  'combat.defeat',
  'combat.victory',
  'loot.common',
  'loot.uncommon',
  'loot.rare',
  'loot.epic',
  'loot.legendary',
  'quest.accepted',
  'quest.ready',
  'quest.completed',
  'progress.levelUp',
  'system.notice',
] as const;

export type SfxId = (typeof SFX_IDS)[number];

export const AMBIENCE_IDS = [
  'tavern',
  'town',
  'forest',
  'dungeon',
  'combat',
  'rain',
] as const;

export type AmbienceId = (typeof AMBIENCE_IDS)[number];

/** Matches Item rarity labels used by the live ledger. */
export type LootRarity = 'Common' | 'Uncommon' | 'Rare' | 'Epic' | 'Legendary';

export const LOOT_RARITIES: readonly LootRarity[] = [
  'Common',
  'Uncommon',
  'Rare',
  'Epic',
  'Legendary',
];

export interface AudioMixerState {
  master: number;
  sfx: number;
  ambience: number;
  muted: boolean;
  /** False when AudioContext cannot be constructed (headless / SSR). */
  available: boolean;
}

export type AmbiencePhase = 'idle' | 'playing' | 'crossfading' | 'paused' | 'torn';

export interface AmbienceSnapshot {
  phase: AmbiencePhase;
  current: AmbienceId | null;
  incoming: AmbienceId | null;
  ducked: boolean;
}

export function isSfxId(value: string): value is SfxId {
  return (SFX_IDS as readonly string[]).includes(value);
}

export function isAmbienceId(value: string): value is AmbienceId {
  return (AMBIENCE_IDS as readonly string[]).includes(value);
}

export function isLootRarity(value: string): value is LootRarity {
  return (LOOT_RARITIES as readonly string[]).includes(value);
}
