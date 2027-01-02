/**
 * Pure mapping from SynapticGM turn outcomes to SFX / ambience cues.
 * Does not touch Web Audio — callers play the returned ids.
 */

import {
  isAmbienceId,
  isLootRarity,
  type AmbienceId,
  type LootRarity,
  type SfxId,
} from './types';

export type GameAudioEvent =
  | { type: 'ui'; action: 'tap' | 'hover' | 'confirm' | 'cancel' }
  | { type: 'dice'; phase: 'rattle' | 'settle' }
  | {
      type: 'combat';
      outcome: 'hit' | 'crit' | 'guard' | 'spell' | 'heal' | 'defeat' | 'victory';
    }
  | { type: 'loot'; rarity: LootRarity | string }
  | { type: 'quest'; status: 'accepted' | 'ready' | 'completed' }
  | { type: 'levelUp' }
  | { type: 'systemNotice' }
  | { type: 'scene'; mood: string }
  | {
      type: 'turn';
      damage?: number;
      crit?: boolean;
      heal?: number;
      blocked?: boolean;
      lootRarity?: LootRarity | string | null;
      quest?: 'accepted' | 'ready' | 'completed' | null;
      levelUp?: boolean;
      dice?: boolean;
      systemNotice?: boolean;
      mood?: string | null;
      defeated?: boolean;
      victory?: boolean;
    };

export interface AudioCuePlan {
  sfx: SfxId[];
  ambience: AmbienceId | null;
}

const UI_SFX: Record<'tap' | 'hover' | 'confirm' | 'cancel', SfxId> = {
  tap: 'ui.tap',
  hover: 'ui.hover',
  confirm: 'ui.confirm',
  cancel: 'ui.cancel',
};

const COMBAT_SFX: Record<
  'hit' | 'crit' | 'guard' | 'spell' | 'heal' | 'defeat' | 'victory',
  SfxId
> = {
  hit: 'combat.hit',
  crit: 'combat.crit',
  guard: 'combat.guard',
  spell: 'combat.spell',
  heal: 'combat.heal',
  defeat: 'combat.defeat',
  victory: 'combat.victory',
};

const QUEST_SFX: Record<'accepted' | 'ready' | 'completed', SfxId> = {
  accepted: 'quest.accepted',
  ready: 'quest.ready',
  completed: 'quest.completed',
};

const LOOT_SFX: Record<LootRarity, SfxId> = {
  Common: 'loot.common',
  Uncommon: 'loot.uncommon',
  Rare: 'loot.rare',
  Epic: 'loot.epic',
  Legendary: 'loot.legendary',
};

const MOOD_ALIASES: Record<string, AmbienceId> = {
  tavern: 'tavern',
  hearth: 'tavern',
  inn: 'tavern',
  town: 'town',
  quiet: 'town',
  street: 'town',
  forest: 'forest',
  road: 'forest',
  wilds: 'forest',
  dungeon: 'dungeon',
  cavern: 'dungeon',
  cave: 'dungeon',
  combat: 'combat',
  tension: 'combat',
  fight: 'combat',
  rain: 'rain',
  storm: 'rain',
};

export function moodToAmbience(mood: string | null | undefined): AmbienceId | null {
  if (!mood) return null;
  const key = mood.trim().toLowerCase();
  if (isAmbienceId(key)) return key;
  return MOOD_ALIASES[key] ?? null;
}

export function rarityToSfx(rarity: string | null | undefined): SfxId | null {
  if (!rarity) return null;
  const titled = rarity.charAt(0).toUpperCase() + rarity.slice(1).toLowerCase();
  if (isLootRarity(rarity)) return LOOT_SFX[rarity];
  if (isLootRarity(titled)) return LOOT_SFX[titled];
  return null;
}

function emptyPlan(): AudioCuePlan {
  return { sfx: [], ambience: null };
}

export function mapGameEventToCues(event: GameAudioEvent): AudioCuePlan {
  switch (event.type) {
    case 'ui':
      return { sfx: [UI_SFX[event.action]], ambience: null };
    case 'dice':
      return {
        sfx: [event.phase === 'rattle' ? 'dice.rattle' : 'dice.settle'],
        ambience: null,
      };
    case 'combat':
      return {
        sfx: [COMBAT_SFX[event.outcome]],
        ambience: event.outcome === 'defeat' || event.outcome === 'victory' ? null : 'combat',
      };
    case 'loot': {
      const id = rarityToSfx(event.rarity);
      return { sfx: id ? [id] : [], ambience: null };
    }
    case 'quest':
      return { sfx: [QUEST_SFX[event.status]], ambience: null };
    case 'levelUp':
      return { sfx: ['progress.levelUp'], ambience: null };
    case 'systemNotice':
      return { sfx: ['system.notice'], ambience: null };
    case 'scene':
      return { sfx: [], ambience: moodToAmbience(event.mood) };
    case 'turn':
      return mapTurnOutcomes(event);
    default: {
      const _never: never = event;
      return _never;
    }
  }
}

function mapTurnOutcomes(event: Extract<GameAudioEvent, { type: 'turn' }>): AudioCuePlan {
  const plan = emptyPlan();
  if (event.dice) {
    plan.sfx.push('dice.rattle', 'dice.settle');
  }
  if (event.blocked) plan.sfx.push('combat.guard');
  if (event.crit) plan.sfx.push('combat.crit');
  else if ((event.damage ?? 0) > 0) plan.sfx.push('combat.hit');
  if ((event.heal ?? 0) > 0) plan.sfx.push('combat.heal');
  if (event.defeated) plan.sfx.push('combat.defeat');
  if (event.victory) plan.sfx.push('combat.victory');
  const loot = rarityToSfx(event.lootRarity ?? null);
  if (loot) plan.sfx.push(loot);
  if (event.quest) plan.sfx.push(QUEST_SFX[event.quest]);
  if (event.levelUp) plan.sfx.push('progress.levelUp');
  if (event.systemNotice) plan.sfx.push('system.notice');
  plan.ambience = moodToAmbience(event.mood ?? null);
  if (!plan.ambience && (event.damage || event.crit || event.blocked) && !event.victory && !event.defeated) {
    plan.ambience = 'combat';
  }
  return plan;
}
