/**
 * Shared rules engine — mode profiles. Every mode runs the same maths (rules/*, checkMath, combat,
 * characterXp, recoveryRules); a profile only decides how those numbers reach the player.
 * - Tabletop: rolls, DCs, AC and HP shown openly.
 * - LitRPG: the same numbers as System windows, levels, skill ranks and receipts.
 * - Story RPG: the same numbers, mostly hidden; told as prose and standing.
 *
 * Brief 41 / DUPLICATION.md D7+D8: option count, XP switches, starting XP bar, story-chip style
 * and voice channel live here. Callers read the profile; they do not branch on engineMode for those.
 */
import type { EngineMode } from '../types.ts';

/** Milestone XP table key (amounts stay in xpRules; this is the switch only). */
export type ModeXpTable = 'srd' | 'units' | 'milestone';

/** Level bar for sheet xpToNext (SRD thresholds vs pace curve). */
export type ModeXpBar = 'srd' | 'pace';

/**
 * How choiceRanking builds / pins the quest step chip.
 * - unit: LitRPG / Story RPG (live quests, skip bearings on chip, pin step, gather/hurt pads)
 * - tabletop: main-spine only
 * - off: PYOA (no story-chip ranking path)
 */
export type ModeStoryChipStyle = 'unit' | 'tabletop' | 'off';

/** New Game / prompt voice channel (gmVoiceProfile). */
export type ModeVoiceKind = 'tabletop-gm' | 'system' | 'story-gm' | 'pyoa';

export interface ModeProfile {
  mode: EngineMode;
  /** The mode's player-facing name. */
  label: string;
  /** Every number on STATUS (tabletop), System receipts (LitRPG), or prose only (story RPG). */
  numbers: 'open' | 'system' | 'hidden';
  /** Level-up STATUS: every number (Hit Die, HP, PB, features) or the one level line. */
  levelUpDetail: boolean;
  /** Rest STATUS: the full rest line (kind, hours, clock, Hit Die) or the short HP line. */
  restDetail: boolean;
  /** How a proficient skill is named: SRD proficiency, a System rank, or growth. */
  skillWord: 'proficiency' | 'rank' | 'growth';
  /**
   * Auto Fight (one-shot resolve) is offered. Tabletop fights run round by round through the round engine,
   * which applies the table rules and death saves; Pick Your Own Adventure has no fights.
   */
  autoFight: boolean;
  /** Rations, Extended Travel saves and Exhaustion on the road (rules/travelDay); off in the story modes. */
  travelSurvival: boolean;
  /** Exact scene option count (LitRPG/RPG 4, tabletop 3). PYOA keeps 4 for non-authored pads. */
  sceneOptionCount: number;
  /** Milestone XP awards are on. */
  xpEnabled: boolean;
  /** Difficulty (strictness) scales milestone XP. */
  xpDifficulty: boolean;
  /** Over-level area multiplier (legacy; off for all current modes). */
  xpOverLevel: boolean;
  /** Low-foe share cut (legacy; off for all current modes). */
  xpLowFoe: boolean;
  /** Which milestone XP table the mode uses. */
  xpTable: ModeXpTable;
  /** Starting / post-level xpToNext bar source. */
  xpBar: ModeXpBar;
  /** Quest-step chip ranking behaviour. */
  storyChipStyle: ModeStoryChipStyle;
  /** Prompt / New Game voice channel. */
  voiceKind: ModeVoiceKind;
}

const PROFILES: Readonly<Record<EngineMode, ModeProfile>> = {
  dnd: {
    mode: 'dnd',
    label: 'Tabletop',
    numbers: 'open',
    levelUpDetail: true,
    restDetail: true,
    skillWord: 'proficiency',
    autoFight: false,
    travelSurvival: true,
    sceneOptionCount: 3,
    xpEnabled: true,
    xpDifficulty: false,
    xpOverLevel: false,
    xpLowFoe: false,
    xpTable: 'srd',
    xpBar: 'srd',
    storyChipStyle: 'tabletop',
    voiceKind: 'tabletop-gm',
  },
  litrpg: {
    mode: 'litrpg',
    label: 'LitRPG',
    numbers: 'system',
    levelUpDetail: false,
    restDetail: false,
    skillWord: 'rank',
    autoFight: true,
    travelSurvival: false,
    sceneOptionCount: 4,
    xpEnabled: true,
    xpDifficulty: true,
    xpOverLevel: false,
    xpLowFoe: false,
    xpTable: 'units',
    xpBar: 'pace',
    storyChipStyle: 'unit',
    voiceKind: 'system',
  },
  rpg: {
    mode: 'rpg',
    label: 'Story RPG',
    numbers: 'hidden',
    levelUpDetail: false,
    restDetail: false,
    skillWord: 'growth',
    autoFight: true,
    travelSurvival: false,
    sceneOptionCount: 4,
    xpEnabled: true,
    xpDifficulty: true,
    xpOverLevel: false,
    xpLowFoe: false,
    xpTable: 'units',
    xpBar: 'pace',
    storyChipStyle: 'unit',
    voiceKind: 'story-gm',
  },
  pyoa: {
    mode: 'pyoa',
    label: 'Pick Your Own Adventure',
    numbers: 'hidden',
    levelUpDetail: false,
    restDetail: false,
    skillWord: 'growth',
    autoFight: false,
    travelSurvival: false,
    sceneOptionCount: 4,
    xpEnabled: false,
    xpDifficulty: false,
    xpOverLevel: false,
    xpLowFoe: false,
    xpTable: 'milestone',
    xpBar: 'pace',
    storyChipStyle: 'off',
    voiceKind: 'pyoa',
  },
};

export function modeProfile(mode: EngineMode | undefined): ModeProfile {
  return PROFILES[mode ?? 'litrpg'] ?? PROFILES.litrpg;
}

/**
 * Whether a mode-bound setting shows. With a story loaded it shows only for that story's mode. With no save
 * loaded it shows, named with every mode it applies to.
 */
export function settingScope(loaded: EngineMode | undefined, applies: (p: ModeProfile) => boolean): { show: boolean; modes: string } {
  if (loaded) return { show: applies(modeProfile(loaded)), modes: '' };
  return { show: true, modes: Object.values(PROFILES).filter(applies).map((p) => p.label).join(' / ') };
}
