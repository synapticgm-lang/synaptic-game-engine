import type { CampaignArchetype } from './archetypes.ts';
import type { AccessibilitySettings } from './accessibility.ts';
import type { ActiveDungeonState } from './mapEngine.ts';
type ComicTextAnchor =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'bottom-center';

/** XP-D1 OPEN5 — creature kind on a wilds stock slot (same unions as creatureTables). */
export type WildsCreatureKind = 'beast' | 'humanoid' | 'undead' | 'monster';
/** XP-D1 OPEN5 — behaviour tag on a wilds stock slot. */
export type WildsBehaviourTag = 'passive' | 'skittish' | 'aggressive' | 'pack' | 'territorial';
/** XP-D1 OPEN5 — primary drop on a wilds stock slot. */
export type WildsPrimaryDrop = 'hide' | 'coin' | 'gear';
export type Rarity = 'Common' | 'Uncommon' | 'Rare' | 'Epic' | 'Legendary';

export interface ShopStockRow {
  name: string;
  quantity: number;
  level: number;
  rarity: Rarity;
  price: number;
  source: 'staple' | 'rotate' | 'import';
  /** In-game way to earn the same good without real money. */
  earnFree: 'craft' | 'dungeon' | 'cart';
}

export interface ShopShelf {
  worldDay: number;
  rows: ShopStockRow[];
  /** World day the next import may arrive. */
  importDueDay: number;
}

export type RoomPropKind = 'furniture' | 'armour' | 'weapon' | 'tool' | 'coin' | 'object' | 'other';

/** A filed room object. Old saves still store a plain string in `props`. */
export interface PlaceProp {
  label: string;
  /** `place`, or the id or name of a present NPC. */
  owner: string;
  fixed: boolean;
  takeable: boolean;
  level: number;
  rarity: Rarity;
  turn: number;
  kind: RoomPropKind;
  /** Folded clutter. Not takeable. */
  summary?: boolean;
  folded?: string[];
}
export interface Item {
  /** Starter allotment: not writer-visible as owned until the opening rite completes. */
  grantedByOpeningRite?: boolean;
  id: string;
  name: string;
  rarity: Rarity;
  quantity: number;
  description?: string;
  provenance?: string;
  equipped?: boolean;
  slot?: string;
  /** Equipped gear still occupies a slot in this container. */
  containerId?: string;
  /** Stored in the leftover pocket: not worn, not in a bag, not on the body. */
  storedInPocket?: boolean;
  itemLevel?: number;
  modifiers?: Partial<Record<AttributeKey, number>>;
  containerCapacity?: number;
  diceNotation?: string;
  itemType?: ItemType;
  baseValue?: number;
  /** Square inventory icon, WoW/BG3 style. */
  iconUrl?: string | null;
  /** Hosted icon gen failed for this item — compact fail on the slot, do not retry-spam. */
  iconFailed?: boolean;
  /** Tabletop: the wearer is attuned to this magic item (rules/magicItems). */
  attuned?: boolean;
  /** Tabletop: turn the PC learned this item's properties (Identify or a Short Rest); same rest cannot attune. */
  identifiedTurn?: number;
  /** Tabletop: cursed magic item — voluntary end of attunement is refused until the curse is broken. */
  cursed?: boolean;
}
export type ItemType = 'weapon' | 'armor' | 'consumable' | 'material' | 'container' | 'accessory' | 'quest';
export type StorageType = 'General' | 'Materials Only';
export type ContainerKind = 'physical' | 'magical';
export interface CraftingMaterial {
  id: string;
  name: string;
  rarity: Rarity;
  quantity: number;
  sourceType?: ItemType;
  description?: string;
}
export type AttributeKey = 'STR' | 'DEX' | 'CON' | 'INT' | 'WIS' | 'CHA';
export interface Attributes {
  STR: number;
  DEX: number;
  CON: number;
  INT: number;
  WIS: number;
  CHA: number;
}
export type TabletopClassId =
  | 'barbarian' | 'bard' | 'cleric' | 'druid' | 'fighter' | 'monk' | 'paladin' | 'ranger' | 'rogue' | 'sorcerer' | 'warlock' | 'wizard';
export type TabletopSpeciesId =
  | 'human' | 'elf' | 'dwarf' | 'halfling' | 'gnome' | 'orc' | 'dragonborn' | 'tiefling' | 'goliath';
export type TabletopBackgroundId = 'acolyte' | 'criminal' | 'sage' | 'soldier';
export type AbilityMethod = 'point-buy' | 'standard-array' | '4d6';
export type KitId = 'A' | 'B' | 'coin';
/** Tabletop (dnd) sheet made in inn-book creation. SRD 5.2.1 (CC-BY-4.0) skill names. */
export interface TabletopSheet {
  classId: TabletopClassId;
  speciesId: TabletopSpeciesId;
  backgroundId: TabletopBackgroundId;
  method: AbilityMethod;
  /** Scores before the background increase. */
  baseScores: Attributes;
  /** Background increase (+2 and +1). */
  bonus: Partial<Attributes>;
  /** 4d6 drop-lowest rolls in the order they were rolled (four dice each). */
  rolls?: number[][];
  skillProfs: string[];
  expertise: string[];
  languages: string[];
  originFeats: string[];
  kitId: KitId;
  source: 'build' | 'pregen' | 'quick' | 'library';
  /** Level-up HP: the fixed value (half the die + 1) or a roll of the Hit Die. Default fixed. */
  hpMethod?: 'fixed' | 'roll';
  /** Hit Die result taken at each level after the first (index 0 = level 2), before CON. */
  hpGains?: number[];
  /** Ability Score Improvements taken (level 4 …). */
  asi?: Array<{ level: number; bonus: Partial<Attributes> }>;
  /** Spells chosen; empty lists fall back to the class's default picks (rules/spells knownSpells). */
  spells?: { cantrips?: string[]; prepared?: string[]; spellbook?: string[] };
}
/** Runtime spell state of a tabletop caster (rules/spells). */
export interface CastingState {
  /** Slots spent per spell level (index 0 = level 1). */
  slotsUsed: number[];
  /** Mage Armor is on until the next Long Rest. */
  mageArmor?: boolean;
  /** Wizard Arcane Recovery used since the last Long Rest. */
  arcaneRecoveryUsed?: boolean;
}
export interface TabletopPicks {
  classId?: TabletopClassId;
  speciesId?: TabletopSpeciesId;
  backgroundId?: TabletopBackgroundId;
  method?: AbilityMethod;
  baseScores?: Attributes;
  rolls?: number[][];
  kitId?: KitId;
  source?: TabletopSheet['source'];
  /** Pasted / library starting level (1–20). House-rules startingLevel is used when omitted. */
  level?: number;
  /** Pasted skill list; when set, resolveSheet keeps it instead of re-picking. */
  skillProfs?: string[];
  /** Pasted Expertise skills; when set, resolveSheet keeps them. */
  expertise?: string[];
  languages?: string[];
  originFeats?: string[];
  spells?: TabletopSheet['spells'];
}
export type TabletopCreationStage = 'start' | 'class' | 'species' | 'background' | 'method' | 'scores' | 'kit' | 'confirm' | 'done';
export interface TabletopCreationState {
  stage: TabletopCreationStage;
  picks: TabletopPicks;
  /** The opening pad to give back once the sheet is done. */
  restorePad?: { turn: number; choices: string[] } | null;
}
/** A condition on a combatant during a round fight (SRD 5.2.1 names). */
export interface CombatCondition {
  name: string;
  /** Ends at the end of this combatant's next turn ('pc' or a foe id). */
  endsAfterTurnOf?: string;
  /** Put on during that combatant's own turn: it survives the end of this turn and ends after the next. */
  fresh?: boolean;
  source?: string;
  /** The save or check DC that ends it (Entangle's Restrained, Searing Smite's burning). */
  dc?: number;
}
export interface RoundFoeState {
  id: string;
  name: string;
  /** srdMonsters block id ('engine' = built from the encounter's own numbers). */
  blockId: string;
  hp: number;
  maxHp: number;
  initiative: number;
  conditions: CombatCondition[];
  /** Distance from the PC in feet (SRD 5.2.1). Unset = within 5 ft. */
  distanceFt?: number;
}
/** TT-X1 — remaining action / bonus / movement / reaction after the PC's turn. */
export interface PcCombatEconomy {
  actionAvailable: boolean;
  bonusAvailable: boolean;
  movementFt: number;
  reactionAvailable: boolean;
}
export interface RoundCombatState {
  encounterName: string;
  /** The round about to be played (1 before the first choice). */
  round: number;
  pcInitiative: number;
  foes: RoundFoeState[];
  pcConditions: CombatCondition[];
  /** TT-X1 — remaining action economy after the PC's last turn. */
  pcEconomy?: PcCombatEconomy;
  /** TT-X1 — wound/distance facts for the prose fact gate. */
  statusFacts?: Array<{ gateName: string; wound: string; distanceFt: number }>;
  /** Dodge: attacks against the PC have Disadvantage until its next turn. */
  dodging?: boolean;
  /** Hide: the Stealth total a foe's Perception must meet to find the PC. */
  hiddenStealth?: number | null;
  /** The Concentration spell the PC holds (Bless, Bane, Shield of Faith); it ends with the fight. */
  concentration?: string | null;
  /** The sidekick's HP in this fight (it is down at 0 until the fight ends). */
  sidekickHp?: number;
  /** An Expert sidekick's Help: the PC's next attack roll has Advantage. */
  helped?: boolean;
  /** The spellcaster sidekick's one heal this fight is used. */
  sidekickHealUsed?: boolean;
  /** Encounter difficulty's shift to every foe attack roll, fixed when the fight starts. */
  foeToHitShift?: number;
  /** The SRD 5.2.1 XP budget the foes were fitted to when the fight started (a foe over it fights at a lower CR). */
  budgetXp?: number;
  /** Solo scaling was on when the fight started (no ally): foe damage ×0.75 and no save riders. */
  solo?: boolean;
  /** Barbarian Rage is on (it ends with the fight, or on a turn with no attack). */
  raging?: boolean;
  /** T10PUSH — fight pad opened "Use something"; next chips are the remaining legal actions. */
  useMenu?: boolean;
  /** Barbarian Reckless Attack this round: attacks against the PC have Advantage until its next turn. */
  reckless?: boolean;
  /** Sorcerer Innate Sorcery is on for the rest of the fight. */
  innateSorcery?: boolean;
  /** Paladin Divine Favor is on for the rest of the fight. */
  divineFavor?: boolean;
  /** Monk Deflect Attacks used this round. */
  deflectUsed?: boolean;
}
/** One logged oracle roll: an uncertain world fact settled by a d100 (rules/oracle). */
export interface OracleEntry {
  turn: number;
  question: string;
  odds: string;
  chance: number;
  roll: number;
  answer: 'Yes, and' | 'Yes' | 'No' | 'No, and';
}
export interface DeathSaveState {
  successes: number;
  failures: number;
  stable?: boolean;
  dead?: boolean;
}
/** Settings the shared rules engine obeys. Sliders are 0–100; 50 leaves the engine's base pacing alone. */
export interface HouseRules {
  secretDeathSaves: boolean;
  cleave: boolean;
  flanking: boolean;
  strictEncumbrance: boolean;
  combatFrequency: number;
  socialRoleplay: number;
  worldBuilding: number;
  /** SRD 5.2.1 (default) or SRD 5.1: Heroic Inspiration rerolls (5.2.1) or gives Advantage (5.1); Human Resourceful is 5.2.1 only. */
  rulesVersion: TabletopRulesVersion;
  /** Ability score method the inn book offers ('choose' offers all three). */
  statMethod: 'choose' | AbilityMethod;
  /** Level a new tabletop character begins at (1–5). */
  startingLevel: number;
  /** XP thresholds, or one level per milestone (quest complete, dungeon cleared, an ending). */
  progression: 'xp' | 'milestone';
  /** Foes' rolls shown openly, or hidden (results only). The PC's own rolls stay open. */
  diceVisibility: 'open' | 'hidden';
  /** Foe HP, to-hit and numbers, separate from GM Strictness. */
  encounterDifficulty: EncounterDifficulty;
  /** One PC with no ally: fewer foes (one at level 1, at most four), foe HP and damage ×¾, no save-or-condition riders. */
  soloScaling: boolean;
  /** A sidekick who fights beside the PC. */
  sidekick: 'none' | SidekickKind;
  /** What a third failed death save means. */
  deathRule: 'srd' | 'revive' | 'mercy';
  /** Rest lengths: standard (1 h / 8 h), gritty (8 h / 7 days), heroic (5 min / 1 h). */
  restVariant: 'standard' | 'gritty' | 'heroic';
  /** Weight rule: off, carry limit (STR × 15), or variant (Speed and Disadvantage past STR × 5 / × 10). */
  encumbrance: 'off' | 'capacity' | 'variant';
  /** Critical hit damage: dice twice (SRD), one set at maximum plus a roll, or the dice total doubled. */
  critRule: CritRule;
  heroicInspiration: boolean;
  /** SRD Travel Pace: Fast 4 mph (Disadvantage on Perception, Survival, Stealth), Normal 3 (Stealth), Slow 2 (Advantage on Perception, Survival). */
  travelPace: 'fast' | 'normal' | 'slow';
  /**
   * T10PUSH — max player-facing chips at a tabletop choice point (fights, push-on, …).
   * Default 3; clamp 2..6. Free text is always allowed beside the chips.
   */
  choiceCountLimit: number;
  /**
   * T10RECAP — real hours away before the welcome-back card shows (default 6).
   * House-rules menu can reach this later; engine reads it only through recapAfterHoursOf.
   */
  recapAfterHours: number;
}
/** Coins by denomination (rules/coins). */
export interface CoinPurse {
  pp: number;
  gp: number;
  ep: number;
  sp: number;
  cp: number;
}
/** Session zero agreed before a tabletop game (SessionZeroPanel). Lines never appear; veils happen off-screen. */
export interface SessionZero {
  lines: string[];
  veils: string[];
  /** The saved sheet picked to play (sheet library id), or null to build at the inn book. */
  sheetId?: string | null;
}
export type TabletopRulesVersion = 'srd-5.2.1' | 'srd-5.1';
export type EncounterDifficulty = 'easy' | 'normal' | 'hard' | 'deadly';
export type SidekickKind = 'warrior' | 'expert' | 'spellcaster';
export type CritRule = 'double-dice' | 'max-plus-roll' | 'double-total';
export type EntityKind = 'pet' | 'demon' | 'minion' | 'familiar' | 'mount';
export interface SummonEntity {
  id: string;
  name: string;
  kind: EntityKind;
  hp: number;
  maxHp: number;
  attack: number;
  defense: number;
  abilities: string[];
  duration?: string;
  status?: string;
  active: boolean;
  /** Hidden XP total and level (engine-only; never shown to the writer or in STATUS). */
  xp?: number;
  level?: number;
}
export type RelationshipStatus = 'Friendly' | 'Hostile' | 'Neutral' | 'Rival' | 'Loyal';
export interface Relationship {
  id: string;
  npcName: string;
  portraitIcon?: string;
  status: RelationshipStatus;
  affinity: number;
  affinityMax: number;
  tier: number;
  bio: string;
  lastInteraction: string;
}
/** One LitRPG / Story RPG named skill: library id, skill XP level (SK-5), and the technique it evolved into. */
export interface NamedSkillState {
  id: string;
  /** Compat 0–3 (one step per named tier). Prefer `level`. */
  rank: number;
  /** Legacy use count; kept for old saves / technique bookkeeping. */
  uses: number;
  /** SK-5 skill level 0–50 (Master 10). */
  level?: number;
  /** XP toward the next skill level. */
  xp?: number;
  evolvedTo?: string;
  /** The last counted use (a repeat of the same line in the same scene is not counted again). */
  lastUse?: { line: string; scene: string };
  /** When the evolved technique was last used, for its library cooldown. */
  usedAt?: { scene: string; day: number; turn: number };
}
export interface Character {
  name: string;
  level: number;
  xp: number;
  xpToNext: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  sp: number;
  maxSp: number;
  strength?: number;
  attributes: Attributes;
  conditions: string[];
  bio: string;
  appearance: string;
  /** This-run presentation (woman / man / non-binary / custom). Account default lives on player profile. */
  gender?: string;
  /** Standing paper-doll portrait for the inventory screen. */
  portraitUrl?: string | null;
  /** Appearance + equipped gear key; regenerate portrait when this changes. */
  portraitKey?: string;
  /** Last portrait attempt for portraitKey failed — compact fail, retry when the look/kit changes. */
  portraitFailed?: boolean;
  armorClass?: number;
  /** 28c — weapon familiarity 0–100 per weapon category (checkRules). */
  weaponFamiliarity?: Partial<Record<'blade' | 'axe' | 'blunt' | 'polearm' | 'bow' | 'firearm' | 'unarmed', number>>;
  /** 28c — class/background weapon proficiencies; each sets familiarity to at least 70. */
  weaponProficiencies?: Array<'blade' | 'axe' | 'blunt' | 'polearm' | 'bow' | 'firearm' | 'unarmed'>;
  /** 29z3 — check-skill ranks granted by level-ups (checkMath skills). Missing = level-derived rank. */
  skills?: Partial<Record<'athletics' | 'perception' | 'investigation' | 'stealth' | 'thievery' | 'persuasion' | 'insight' | 'arcana' | 'survival', number>>;
  /** 29z3 — highest level whose skill rank has been granted. */
  skillsGrantedThrough?: number;
  /** Class with no tabletop sheet (LitRPG): the same SRD class data; a sheet's `srd.classId` wins. */
  classId?: TabletopClassId;
  /** Story RPG origin: one of the SRD backgrounds, shown as where the character comes from (rules/rpgOrigin). */
  origin?: TabletopBackgroundId;
  /** LitRPG free stat points spent (rules/abilityPoints), like a sheet's ASI list; unspent = earned − these. */
  statAllocations?: { level: number; bonus: Partial<Attributes> }[];
  /** The title the System shows on the window; unset until a title is earned. */
  activeTitle?: string;
  /** SRD 5.2.1 Exhaustion level (1-6); unset or 0 = none. */
  exhaustion?: number;
  /** How many of those Exhaustion levels came from Malnutrition; a Long Rest can't remove them until a full day's food. */
  malnutritionExhaustion?: number;
  /** LitRPG named skills from the skill library (rules/librarySkills), grown by real use. */
  namedSkills?: NamedSkillState[];
  /** Tabletop (dnd) sheet from inn-book creation; every derived number reads tabletop/characterBuild. */
  srd?: TabletopSheet;
  /** Tabletop caster's spent slots and lasting spells (rules/spells). */
  casting?: CastingState;
  /** Tabletop Heroic Inspiration held (one at a time). */
  heroicInspiration?: boolean;
  /** LitRPG System lifeline / Story RPG fate charm: 0 HP never ends the character (rules/death Package A). */
  lifeline?: string;
  /** Tabletop class feature uses spent since they last came back (rules/classFeatures). */
  featureUses?: Record<string, number>;
  entities?: SummonEntity[];
  summons?: SummonEntity[];
}
export interface Companion {
  id: string;
  name: string;
  type: 'party' | 'caretaker' | 'mount' | 'beast';
  role: string;
  hp: number;
  maxHp: number;
  maintenanceCost: string;
  assignment: string;
  notes: string;
  /** A summoned creature: like a pet, it takes no party share and keeps its own XP total. */
  summon?: boolean;
  /** Hidden XP total and level (engine-only; never shown to the writer or in STATUS). */
  xp?: number;
  level?: number;
  /** A tabletop sidekick who fights (house rule), with its armour class. */
  sidekick?: SidekickKind;
  ac?: number;
  /** A named NPC who joined in play (story RPG / LitRPG). Approval is that NPC's relationship record, never a number here. */
  recruited?: boolean;
  /** D-141: a tabletop hireling hired for daily coin, unskilled or skilled (SRD 5.2.1 services). */
  hireling?: 'unskilled' | 'skilled';
  /** The world-clock day through which this hireling's daily wage is paid. */
  hirelingPaidDay?: number;
  /** Approval warnings already given (0–2); the companion leaves after the last. */
  approvalWarnings?: number;
}
export interface Container {
  id: string;
  name: string;
  capacity: number;
  used: number;
  modifier: string;
  itemIds: string[];
  storageType?: StorageType;
  kind?: ContainerKind;
  equipped?: boolean;
  slot?: string;
}
export type PlayPhase = 'live' | 'down' | 'ended';
export type QuestStatus = 'active' | 'completed' | 'failed' | 'hidden';
export type QuestType = 'main' | 'side' | 'faction';
export type QuestUrgency = 'immediate' | 'time-sensitive' | 'flexible' | 'unknown';
/**
 * TT-G1 / OPT-4 discovery route (Three Clue Rule — The Alexandrian; pattern only).
 * Person + place/object + mode third (check/Study | skill/system | contact/standing).
 * Label is the plain action; CheckSpec lives on EngineChip, never in the label.
 */
export type QuestRouteKind =
  | 'person'
  | 'place'
  | 'object'
  | 'check'
  | 'study'
  | 'skill'
  | 'system'
  | 'contact'
  | 'standing'
  | 'approach';
export interface QuestRoute {
  id: string;
  kind: QuestRouteKind;
  /** Plain action chip label (never rewritten with a skill/difficulty tag). */
  label: string;
  entityId?: string;
  placeId?: string | null;
  /** Failed attempt — route stays open; never removes siblings. */
  failed?: boolean;
  /** This route already revealed the lead. */
  revealed?: boolean;
}
export interface QuestObjective {
  id: string;
  description: string;
  completed: boolean;
  optional?: boolean;
  /**
   * Explicit place this step is taken (OPT-4 / TT-G1). Prefer this over legacy `place`.
   * Null/undefined = placeless decision step (routes expand as affordances).
   */
  placeId?: string | null;
  /** @deprecated Prefer placeId — kept for older saves until G1b data pass. */
  place?: string;
  /** Who this step is taken with, when its wording names no "Speak with" person. */
  people?: string[];
  /** A step inside `place`: the room word its room label must carry ("hall"), or "inside" for any room in it. */
  room?: string;
  /** The step as an action: its verb ("Haul up") and object ("the heavy bucket"). Its chip is the two joined. */
  verb?: string;
  object?: string;
  /** The item or person this step is about, put in the world when the quest was made. The step ticks only when it is found or met. */
  target?: QuestTarget;
  /** ≥3 discovery routes (TT-G1); decision steps list approach routes here. */
  routes?: QuestRoute[];
  /** D-143 — the typed opening beat this opening-journal step was made from. */
  openingBeat?: string;
  /** The action that takes this step, set by the quest generator from its strategy: talk with the person, or another action. */
  stepAction?: 'talk' | 'other';
}
export interface QuestTarget {
  kind: 'item' | 'person';
  name: string;
  /** Where it was put. A person with no place is met wherever they are. */
  place?: string;
  /** Inside the place's dungeon card: the room it was put in. */
  nodeId?: string;
  /** The turn the engine recorded the player finding or meeting it. */
  foundTurn?: number;
}
export interface ChoiceJournalEntry {
  turn: number;
  kind: 'deed' | 'decision' | 'origin' | 'romance' | 'ending';
  /** Who the choice was about, when it was a person. */
  npc?: string;
  text: string;
}
export interface LitrpgFloorLadder {
  /** Highest floor cleared (0 before the first boss falls). */
  cleared: number;
  /** One rung per cleared floor: the dungeon and the boss that fell there. */
  bosses: { floor: number; dungeon: string; boss: string; turn: number }[];
}
export interface Quest {
  id: string;
  name: string;
  description: string;
  status: QuestStatus;
  type: QuestType;
  recommendedLevel?: number;
  /** Place name or id reference — prefer resolving tier from Place / locationSheet. */
  location?: string;
  /** Where the quest sends the player when that is not `location` (a starter given at the card place). */
  leadsTo?: string;
  /** The person who gives this quest; an NPC record at `location` when it is a named person. */
  giver?: string;
  /** Danger tier for the quest site — prefer reading from Place when locationRef exists. */
  dangerTier?: MapTier;
  locationRef?: string;
  objectives?: QuestObjective[];
  /**
   * When false/undefined, quest is tracked but not spoiled to the player or GM scene focus.
   * Set true after the story/System reveals it, or the player asks about quests.
   */
  revealed?: boolean;
  revealedTurn?: number | null;
  activatedTurn?: number | null;
  completedTurn?: number | null;
  /** Min turns between revealed → active (default 1). */
  minTurnsBeforeActive?: number;
  /** Min turns between active → completed (default 1). */
  minTurnsBeforeComplete?: number;
  /** When true, quest fails if the tabletop run ends (SRD death). Never used for LitRPG/RPG lifeline. */
  runScoped?: boolean;
  /** Explicit fail-on-death flag; defaults with runScoped. Tabletop only. */
  failOnDeath?: boolean;
  /** Fail reason when status is failed. */
  failReason?: string;
  /** Designer-set switches. A rescue stores requireHeal here when that quest needs a heal. */
  variables?: { requireHeal?: boolean };
  rewards?: {
    xp?: number;
    gold?: number;
    items?: string[];
    /**
     * Story RPG (OPT-2m): personal favour stake — completing the favour moves this
     * faction/contact standing by `delta` (engine ledger; writer narrates only).
     */
    standingStake?: { faction: string; delta: number; note?: string };
  };
  /** Plain-language why this quest exists / what to do next (player journal). */
  whatNext?: string;
  /** Open discovery leads for the current step (TT-G1 journal). */
  openLeads?: string[];
  /** Provenance for Simple Why? (bible seed, story beat, System notice). */
  provenance?: string;
  /** Brief 103 — Quest Library blueprint this quest was built from (an NPC offer or problem cue). */
  blueprintId?: string;
  /** Brief 104 — the chain this library quest belongs to (questChain.ts owns it). */
  chain?: QuestChainRecord;
  // Pack 12 Urgency Tracking
  urgency?: QuestUrgency;
  deadline?: number;  // turn number for urgent reminder
}
export interface ShrineEntry {
  id: string;
  name: string;
  type: string;
  description: string;
}
export interface BestiaryEntry {
  id: string;
  name: string;
  threat: string;
  notes: string;
}
export interface RollRecord {
  id: string;
  turn: number;
  raw: string;
}
export type MapTier = 1 | 2 | 3 | 4;
export interface HexCoordinates {
  q: number;
  r: number;
}
export interface Location3D extends HexCoordinates {
  tier: MapTier;
  z: number;
  elevation?: number;
}
export interface TradeCaravan {
  id: string;
  destination: string;
  routeRisk: 'safe' | 'dangerous';
  investment: number;
  expectedReturn: number;
  status: 'active' | 'returning' | 'completed' | 'ambushed';
}
export type WorkEthic = 'idle' | 'steady' | 'driven';
export type DealRisk = 'safe' | 'mixed' | 'dangerous';
export type HoldingKind = 'guild' | 'town' | 'shop' | 'camp';
export type HoldingOrder = 'jobs' | 'profit' | 'steal' | 'expand' | 'upgrade' | 'defend';
/** In-game calendar. Advances on player turns — not while the app is closed. */
export interface WorldClock {
  day: number;
  week: number;
}
export interface WorldDeal {
  id: string;
  name: string;
  partnerName: string;
  playerShare: number;
  risk: DealRisk;
  runsPerWeek: number;
  workEthic: WorkEthic;
  active: boolean;
  goldPaid: number;
  lastResolvedWeek: number;
  lastWeekSummary?: string;
  /** Order K: the commitment this deal is (kind 'deal'). */
  commitmentId?: string;
}
/** Order K: an engine-checkable condition. Set only for an engine-tracked quest or deal. */
export type CommitmentCondition =
  | { type: 'quest-complete'; questId: string }
  | { type: 'deal-runs'; dealId: string };
/** Order K: one record for a promise, deal, or agreement. The engine sets status. */
export interface Commitment {
  promiseId: string;
  madeTurn: number;
  dueTurn?: number;
  description: string;
  status: 'open' | 'kept' | 'broken' | 'waived' | 'impossible' | 'expired';
  trustDeltaOnKeep: number;
  trustDeltaOnBreak: number;
  beneficiaries: string[];
  witnesses: string[];
  kind?: 'promise' | 'deal' | 'agreement';
  /** 'player' or the NPC who made it. */
  by?: string;
  /** The NPC it is owed to, or 'player'. */
  to?: string;
  condition?: CommitmentCondition;
  checkedTurn?: number;
}
/** TT-T1 — kind of an engine open thread (Mythic-style list; pattern only). */
export type ThreadKind = 'quest' | 'npc-goal' | 'promise' | 'lead' | 'foe';
/** TT-T1 — engine condition that alone may close the thread. */
export type ThreadResolution =
  | { type: 'quest-complete'; questId: string }
  | { type: 'npc-goal-met'; npcId: string }
  | { type: 'commitment-kept'; promiseId: string }
  | { type: 'lead-resolved'; questId: string; lead: string }
  | { type: 'foe-defeated'; foeName: string };
/** TT-T1 — one open thread on the engine list. */
export type OpenThread = {
  id: string;
  kind: ThreadKind;
  label: string;
  entityId?: string;
  placeId?: string | null;
  lastSeenTurn: number;
  resolution: ThreadResolution;
};
/** TT-T1 / OPT-5 — scene planner pick for this turn (stall bring-forward optional). */
export type SceneThreadPlan = {
  plannedTurn: number;
  forwardIds: string[];
  /** OPT-5: stall brought a thread, agenda step, or OPT-2 situation this turn. */
  stallKind?: 'thread' | 'agenda' | 'situation';
  /** Engine event id for the stall fire (timeline / writer fact). */
  stallEventId?: string;
};
/** T10DIR — sole progression plan for this turn (written only by director.ts). */
export type DirectorNeed = 'none' | 'lead' | 'threat' | 'npc-act' | 'quest-offer' | 'travel';
export type DirectorDevelopment = {
  kind: 'threat' | 'npc-acting' | 'lead';
  /** Engine fact string the writer narrates (ledger / engine-facts path). */
  fact: string;
  placeId?: string;
  npcId?: string;
  questId?: string;
};
export type DirectorChipSpec = {
  label: string;
  reason: string;
  kind?: string;
};
export type DirectorPlan = {
  need: DirectorNeed;
  development?: DirectorDevelopment;
  chips: DirectorChipSpec[];
  turn: number;
};
/** T10DIR — stall development history + job-ask counters (director-owned). */
export type DirectorStallState = {
  last?: { kind: string; target: string };
  history: Array<{ kind: string; target: string; fact: string; turn: number }>;
  /** npcId → how many times the player asked this NPC about a job. */
  jobAsks?: Record<string, number>;
  /**
   * T10DIR2 — chip label (exact) → consecutive no-effect picks from engine receipts
   * (found nothing / no state change / failed check with no effect). Never keyed on chip text meaning.
   */
  noOpCounts?: Record<string, number>;
  /** Chip label ready for replaceNoOpChip when a count reaches 2. */
  noOpChip?: string | null;
};
/** OPT-5 — place arc changes from engine events (not prose). */
export type PlaceEngineEventKind = 'cleared' | 'closed' | 'reopened' | 'new-threat' | 'new-trader';
export type PlaceEngineEvent = {
  kind: PlaceEngineEventKind;
  placeId: string;
  detail?: string;
};
export interface WorldHolding {
  id: string;
  name: string;
  kind: HoldingKind;
  order: HoldingOrder;
  workEthic: WorkEthic;
  level: number;
  progress: number;
  treasury: number;
  heat: number;
  lastResolvedWeek: number;
  lastSeenTurn: number;
  lastWeekSummary?: string;
}
export interface WorldHostile {
  id: string;
  name: string;
  workEthic: WorkEthic;
  level: number;
  progress: number;
  lastResolvedWeek: number;
  lastWeekSummary?: string;
}
export interface WorldActor {
  id: string;
  name: string;
  workEthic: WorkEthic;
  level: number;
  profession?: string;
  professionLevel: number;
  lastResolvedWeek: number;
  lastSeenTurn: number;
}
/** Faction relationship on the living-world ledger (code-owned; writer narrates, does not invent standings). */
export type FactionStandingLevel =
  | 'hostile'
  | 'unfriendly'
  | 'neutral'
  | 'friendly'
  | 'allied';
export interface FactionStanding {
  id: string;
  name: string;
  standing: FactionStandingLevel;
  influence?: number;
  notes?: string;
  /** D-144 — whose standing this row holds when it is not a guild or faction: the quest giver, or a town or location. */
  kind?: 'faction' | 'guild' | 'person' | 'place';
}
/** How hard the sandbox hits — prompt tone only; numbers stay on the ledger. */
export type PowerScaling = 'gritty' | 'balanced' | 'overpowered';
export interface WorldLedger {
  clock: WorldClock;
  caravans: TradeCaravan[];
  deals: WorldDeal[];
  holdings: WorldHolding[];
  hostiles: WorldHostile[];
  actors: WorldActor[];
  pendingHiddenEvents: string[];
  /** Named faction standings — empty until the campaign establishes them. */
  factionStandings?: FactionStanding[];
}
export interface ActiveEncounter {
  name: string;
  canSpeak?: boolean;
  level: number;
  hp: number;
  maxHp: number;
  armorClass: number;
  strength: number;
  dexterity: number;
  constitution: number;
  xpReward: number;
  /** 28a — 5e Challenge Rating for milestone XP (e.g. '1/4', 2). Monster cards should set this. */
  cr?: string | number;
  goldReward: number;
  /** 29a Encounter Terminal FSM */
  encounterId?: string;
  phase?: 'pending' | 'engaged' | 'resolving' | 'terminal';
  /** Pending only: the turn the engine parked the foe and the turn its arrival clock runs out. */
  parkedTurn?: number;
  arrivalTurn?: number;
  startedTurn?: number;
  engagedTurnCount?: number;
  failedFleeCount?: number;
  failedParleyCount?: number;
  maxEngagedTurns?: number;
  maxFailedFlee?: number;
  maxFailedParley?: number;
  terminalOutcome?: 'escape' | 'victory' | 'defeat' | 'capture' | 'parleyResolved';
  source?: string;
  forcedSpawnKey?: string;
  /** Batch W — flee fail caught on the ledger; no casual travel clear. */
  caught?: boolean;
  /** How many stand in this fight (a group road meeting's rolled headcount). Unset is one foe. */
  count?: number;
  /**
   * XP-D1 OPEN5 — where `level` came from. 'table' = a wilds creature's own level (WoW killScale pay);
   * 'rolled' / unset = road / drought foe sized from the area (OPEN4 clamp pay).
   */
  levelSource?: 'table' | 'rolled';
  /** OPEN5 — table creature flags (elite pays ×2; elite/rare are challenge kills). */
  elite?: boolean;
  rare?: boolean;
  /** OPEN5 — wilds species id (creatureTables row) this foe was drawn from. */
  speciesId?: string;
  /** OPEN5 — table creature kind / hide / place stock, so the kill pays resources + spends stock. */
  creatureKind?: 'beast' | 'humanoid' | 'undead' | 'monster';
  skinnable?: boolean;
  /** Place the stock unit was drawn from (takeWildsKill key); unset = no stock to spend. */
  wildsPlace?: string;
}
/** 29y — a threat remembered at one place (the existing encounter, parked while no fight is live). */
export interface PlaceThreat {
  /** Place name as the engine had it (display only; the map key is the lowercased name). */
  place: string;
  encounter: ActiveEncounter;
  storedTurn: number;
  /** Parleys this threat has refused (engine check failed / refused on the ledger). */
  parleyRefused?: number;
  /** How the last try ended while it stayed: still live, the player lost, the player fled, or nothing settled it. */
  lastOutcome?: 'pending' | 'live' | 'defeat' | 'unsettled' | 'escaped';
}
/** One person locked for this save's opening: a minted name plus a private role note. */
export interface OpeningCastMember {
  role: string;
  name: string;
  /** Minted gender for this person; pronouns and self-introductions must match it. */
  gender?: 'male' | 'female';
  /** From typed hook cast data — not guessed from English. */
  pronouns?: 'he/him' | 'she/her' | 'they/them';
  /** From typed hook cast data — heirloom / roster durability. */
  durability?: 'durable' | 'passer';
}
/** A player-facing opening chip that names the actual offer. */
export interface OpeningOfferChip {
  kind: 'accept' | 'refuse' | 'alt';
  label: string;
  note: string;
}
/**
 * Fresh names and places minted from the seed at New Game, then locked for the rest of the save.
 * Hook cards describe roles; this record is the only proper-name list the opening may use.
 */
export interface OpeningInstance {
  placeName: string;
  placeKind: string;
  settlementName?: string;
  factionName?: string;
  factionKind?: string;
  cast: OpeningCastMember[];
  situation: string;
  pressing?: string;
  how?: string;
  whoYouAre?: string;
  offerSummary?: string;
  offerChips: OpeningOfferChip[];
  /** What accepting hands over: the offer's compiled item names (the card's offer record items). */
  offerItemNotes?: string[];
  /** Typed opening beat ids from the hook (brief 04); scene journal builds from these, not prose. */
  beatOrder?: string[];
  alone: boolean;
  /** A still-on-the-map hub the minted opening may sit near, not the locked place name. */
  nearbyLandmark?: string;
  /** An unnamed present group (for example the crew) used in Chapter One chrome. */
  groupLabel?: string;
  /** Catalog proper names retired for this save (must not appear in opening prose). */
  retiredNames: string[];
  /** Catalog name → locked name, longest first, for scrubbing leftover hook text. */
  nameMap?: Array<[string, string]>;
}
export interface OpeningEstablishment {
  pending: Array<{
    id: string;
    kind: 'name' | 'location' | 'appearance' | 'kit' | 'identity' | 'species';
    question: string;
    suggestions?: string[];
    style?: 'inworld' | 'system';
    required?: boolean;
  }>;
  answers: Record<string, string>;
  complete: boolean;
  registrar?: {
    voice: 'system' | 'inworld';
    label: string;
    startLine: string;
  };
  /** Setup fields the player declined (e.g. appearance). */
  declinedFields?: string[];
  /** First page already written — do not run a second registrar opening. */
  sceneWritten?: boolean;
  mode?: 'scene' | 'weave';
  /** Seed-picked opener from bible.openingHooks (stable for the run). */
  pickedHook?: string;
  /** Short card id (location slug) for packet / contract. */
  pickedHookId?: string;
  /**
   * Catalog / authored first-page copy kept for PYOA and old saves.
   * Never shown to the player as a silent backup when a live opening write fails.
   */
  pickedHookFallback?: string;
  /** Seed-minted names, places, and offer chips locked for this save. */
  instance?: OpeningInstance;
  /** Writer failed validation or the call died; UI shows a retry, never authored prose. */
  sceneWriteError?: string;
  /** Committed live page 1, kept for continuity while still in the opening scene. */
  sceneProse?: string;
  /** Matched campaign spine id — private writer rail only, never a journal title. */
  privateSpineId?: string;
  /** Authored page 1 retired from the player view; used only to reject reprints. */
  authoredPage1Retired?: string;
  /** True when this run’s opener has no summoners on page one. */
  aloneArrival?: boolean;
  /** 29c — opening NPC names pinned into scene presence for early turns. */
  pinnedNpcNames?: string[];
  /** Place where the opening pin was set; a pinned person without a placed record is here only there. */
  pinnedAt?: string;
  /** 27d — npc ids named on the picked opening card. */
  castNpcIds?: string[];
  /** Locked why-you’re-here from the hook card (first lock; sceneFacts is live authority). */
  hookLock?: import('./hookLock.ts').HookLock;
  /** The picked card compiled once at New Game: place, cast and props read from its own slots. */
  card?: OpeningCardRecord;
  /** The card's opening offer once the player has taken or turned it down; open while unset. */
  offerTaken?: 'accepted' | 'refused';
  /** Page-1 / offer pads tagged as accept or refuse when they were shaped. */
  offerPadKinds?: Array<{ label: string; kind: 'accept' | 'refuse' }>;
  /** Authored first-page prose stored at New Game (PYOA book start / stitch source). */
  page1?: string;
}
/** The card's opening offer compiled once: what is handed over, and the accept and refuse lines. */
export interface OpeningOfferRecord {
  /** Carryable objects accepting puts in the inventory. */
  items: string[];
  /** What accepting grants that is not carried: a place (a bunk aboard) or words / standing (a cover story). */
  benefits?: string[];
  accept: string;
  refuse: string;
  /** What the chips call it: "the work" when the offer is a job, else "the offer". */
  noun: 'work' | 'offer';
}
export interface OpeningCardRecord {
  /** HERE for the opening: the card's own head noun, with the hub as parent when it sits in one. */
  place?: string;
  parentHub?: string;
  /** Cast label from the card's "Who is here" line; empty when the slot names nobody. */
  cast: string;
  /** Single people named in that slot, as the writer may mention them. */
  castNames: string[];
  /** Things the card's page places in the scene ("wrapped relic"). */
  props: string[];
  /** Proper names printed mid-sentence on the card (Crown, Valespire) — never sentence-start words. */
  names: string[];
  /** The card's opening offer, when someone here hands over kit for an answer. */
  offer?: OpeningOfferRecord;
}
/**
 * Brief 12 — every displayed option is a legal engine action id plus the writer's wording.
 * Build on this actionId; do not add a second id field.
 */
export type PlayerOption = {
  actionId: string;
  label: string;
  /** Bound scene entity (npc:/sign:/place:/…); writer packet target ids read this, not the label. */
  entityId?: string;
};

/** XP-D1 OPEN5 — one species row in a place's wilds stock. */
export interface WildsSlot {
  speciesId: string;
  name: string;
  level: number;
  kind: WildsCreatureKind;
  behaviour: WildsBehaviourTag;
  elite?: boolean;
  rare?: boolean;
  stock: number;
  maxStock: number;
  skinnable: boolean;
  primaryDrop: WildsPrimaryDrop;
}

/** XP-D1 OPEN5 — wilds creature stock for one place id. */
export interface WildsStock {
  placeId: string;
  regionId: string;
  slots: WildsSlot[];
  /** World-clock hour (day*24 + hour) the stock was last topped up. */
  lastRefillHour: number;
  /** Gathering stays safe until this world hour after the guards were cleared. */
  guardClearedUntilHour?: number;
  /** The "area is quiet" notice was shown for this grace window (guardClearedUntilHour value). */
  quietShownFor?: number;
}

/** XP-D1 OPEN5 — gatherable node stock for one place id. */
export interface NodeStock {
  placeId: string;
  nodes: Array<{ id: string; kind: 'ore' | 'herb'; tier: number; stock: number; maxStock: number }>;
  lastRefillHour: number;
}

export interface GameState {
  /** Save generation. Clients reject anything below CURRENT_SAVE_VERSION. */
  version: number;
  /** Schema repair generation — independent of version gate. */
  saveRepairRevision?: number;
  /** Player was notified about saveRepairRevision (toast once per revision). */
  lastSeenSaveRepairRevision?: number;
  /** Error Repair Warden revision — alone quest / arrival coherence on Continue. */
  errorRepairRevision?: number;
  /** Forward play lock — default live; ended/down batches set on commit. */
  playPhase?: PlayPhase;
  saveId: string;
  storyName: string;
  /** When the campaign save was started — shown beside the name, never baked into storyName. */
  storyStartedAt?: number;
  engineMode: EngineMode;
  campaignArchetype?: CampaignArchetype;
  lastUpdated: number;
  character: Character;
  inventory: Item[];
  containers: Container[];
  materials: CraftingMaterial[];
  companions: Companion[];
  quests: Quest[];
  shrines: ShrineEntry[];
  bestiary: BestiaryEntry[];
  relationships: Relationship[];
  log: LogEntry[];
  rolls: RollRecord[];
  turn: number;
  /** Last explicit System-panel read. Combat popups do not replace this snapshot. */
  lastExplicitSystemRead?: {
    turn: number;
    level: number;
    hp: number;
    maxHp: number;
    stats: Partial<Record<AttributeKey, number>>;
  };
  /** Whether the player forged or found the latest item. Praise follows a successful craft only. */
  craftAttempt?: {
    turn: number;
    succeeded: boolean;
    source: 'craft' | 'found';
    itemName?: string;
  };
  seed: string;
  pendingImagePrompt?: string[] | null;
  choices?: string[];
  /** The chips compiled once at commit for `turn`; the log, the ActionBar and Fate read this one list. */
  offeredPad?: {
    turn: number;
    choices: string[];
    /** VR1 — CheckSpec by plain label (UI tags); never rewrite choice strings. */
    checks?: Record<string, import('./checkMath.ts').CheckSpec>;
    /** OPT1-8 — per-chip engine record (actionId / kind / cooldownReturn). */
    chips?: Array<PlayerOption & {
      kind: string;
      slotCategory?: 'move' | 'talk' | 'act' | 'scene';
      cooldownReturn?: boolean;
      entityId?: string;
    }>;
  } | null;
  /** Tabletop inn-book character creation in progress (engine-only pages, no writer). */
  tabletopCreation?: TabletopCreationState;
  /** Shared rules engine: a turn-based fight in progress (one player choice per round). */
  roundCombat?: RoundCombatState | null;
  /** Copied from Settings at the start of each turn. `auto` settles the fight at once; unset and `full` stay round by round. */
  combatResolveMode?: 'full' | 'auto';
  /** Shared rules engine: the PC is at 0 HP and making death saves. */
  deathSaves?: DeathSaveState | null;
  /** House rules and pillar sliders the engine reads, copied from Settings at the start of each turn. */
  houseRules?: HouseRules;
  /** Milestone keys (quest complete, ending) that already earned Heroic Inspiration. */
  inspirationKeys?: string[];
  /** TT-H1: last VR1 CheckResultRecord eligible for a Heroic Inspiration reroll chip. */
  lastCheckResult?: import('./checkRules.ts').CheckResultRecord;
  /** VR1-c: how many checks of each kind have shown a beginner hint (first 3 auto). */
  rollHintSeenByKind?: Partial<Record<import('./checkMath.ts').CheckKind, number>>;
  /** TT-H1: turn of the last engine GM Inspiration award (≈20-turn gap). */
  lastInspirationAwardTurn?: number;
  /**
   * TT-C1b / OPT-1: ongoing situation (stealth approach, chase, search, combat turn, climb…).
   * Action ids listed here are never treated as option repeats while the situation lasts.
   * Set/cleared by the rollers/resolvers that own the situation (never from label regex).
   */
  activeSituation?: {
    kind: string;
    id: string;
    since: number;
    actionIds: string[];
  } | null;
  /** Scene fingerprint for option repeat (place + present + eventSeq). */
  optionSceneKey?: {
    placeId: string;
    presentIds: string[];
    eventSeq: number;
  };
  /** Recent offered action ids per turn (repeat suppression + OPT-7). */
  recentOfferedActions?: Array<{
    turn: number;
    sceneKey: string;
    actionIds: string[];
    pickedActionId?: string;
  }>;
  /** TT-C1b: free-input chip opened the box; next typed send resolves via checkForAction. */
  pendingFreeInput?: 'say' | 'do' | null;
  /**
   * T10PUSH — Push on confirm step (forced march). Set when the player picks Push on;
   * Confirm applies the march; Cancel clears with nothing applied.
   */
  pendingPushOnConfirm?: {
    currentLevel: number;
    nextLevel: number;
    consequence: string;
  } | null;
  /**
   * T10TABFIGHT — level-1 tabletop first-fight gate (Back off / Talk / Fight).
   * Parked instead of going live; cleared when the player picks an option.
   */
  pendingFirstFight?: {
    encounter: ActiveEncounter;
    warning: string;
  } | null;
  /** True after the first-fight triad was answered with Talk or Fight (Back off leaves it open). */
  firstFightGateDone?: boolean;
  lorebook: LoreCard[];
  /** Append-only factual event timeline (compressed memory). */
  timeline?: TimelineFact[];
  /**
   * q72 — minimal creature/item/exit records keyed by id.
   * People stay on `npcMemories` (no second people store).
   */
  entityRecords?: Record<string, TimelineEntityRecord>;
  /** q72 — open visit log for the place the player is in now (whole stay). */
  placeVisitLog?: PlaceVisitLog | null;
  /** Optional story-beat checkpoints. Loading one drops every later turn. */
  storySavePoints?: StorySavePoint[];
  /** Campaign bible id when seeded from GM Library / archetype match. */
  campaignBibleId?: string | null;
  /**
   * Full bible snapshot for player-authored custom campaigns (id `player-custom-*`).
   * Catalog lookup cannot find these; opening quests and reconcile use this.
   */
  campaignBibleSnapshot?: import('./campaignBibleTypes.ts').CampaignBible | null;
  /** Short premise injected every turn as Guide Book rails. */
  campaignPremise?: string | null;
  /**
   * Writer-only stamps (e.g. mystery culprit). Never show in player HUD / journal.
   * Keys such as culpritId, culpritName, culpritRole, culpritMotive.
   */
  hiddenStamps?: Record<string, string>;
  /** Genre-native PYOA fork/spine/ending rails. Writer-only. */
  campaignStyleRail?: string | null;
  /**
   * Extra text turns granted once at New Game (hook honeymoon). Spend before daily/pack.
   * Opening covers do not consume these or the daily ledger.
   */
  storyStartTextTurnsRemaining?: number;
  /** Campaign-start interview (where / clothes / folk). Undefined on old saves = already playing. */
  openingEstablishment?: OpeningEstablishment;
  /**
   * XP-D1 OPEN — LitRPG one-step Opening Rite (accept → Level 2). Absent on non-LitRPG / old saves.
   */
  openingRite?: import('./openingRiteFacts.ts').OpeningRiteState;
  /** After the last establishment answer, generate the real opening scene once. */
  pendingGeneratedOpening?: boolean;
  /**
   * Brief 06 — writer miss on a story turn: Try again re-sends this act once.
   * Cleared on a successful writer page. Does not advance turn/XP while set.
   * Brief 70 — `pad` is the offered pad the act was clicked on; Try again puts it back before the resend.
   * D-100 — `typed` keeps the free-typing-box source of the act, so Try again resends it as typed.
   */
  pendingWriterRetry?: { act: string; pad?: GameState['offeredPad']; typed?: boolean } | null;
  /** Per-NPC memory ledger. */
  npcMemories?: NpcMemory[];
  /**
   * M5 — per-place scene mood (−50..50), decays each harvest; keyed by currentLocation.
   * Engine-owned, saved with the game (no DB migration).
   */
  personaMood?: Record<string, number>;
  /**
   * M5 — nudges recorded this turn (harvested into TurnLog, then cleared).
   * Display names only inside each record.
   */
  personaNudges?: Array<{
    npcName: string;
    tag: string;
    cause: string;
    applied: Record<string, string>;
    drift?: Record<string, number>;
    moodDelta: number;
    after: { trust: number; fondness: number; fear: number };
    socialShift: number;
  }>;
  /**
   * M7 — companion own-acts this turn (refuse / disagree / act-alone / stay), harvested into
   * FactSheet beat.steps + TurnLog engineBeats, then cleared. Display names only.
   */
  companionOwnActs?: Array<{
    name: string;
    kind: 'disagree' | 'refuse' | 'act-alone' | 'stay' | 'come';
    detail: string;
  }>;
  /** Bound last-beat scene (crowd, noise, props). Authority over improvisation. */
  sceneFacts?: SceneFacts;
  /** P-5e: things the story brought across from another world (a summoned person's kit and the like). */
  crossedOver?: string[];
  previousSceneFacts?: SceneFacts;
  /**
   * Order M steps 5–6 — compact Previous scene (pinned promises/threats/names/clues only).
   * Current lives on the place's `sceneLedger`. Never calls closeDungeon.
   */
  scenePrevious?: ScenePrevious;
  /**
   * Monotonic campaign ledger revision. Bumped on every accepted turn commit.
   * Pending proposals carry expectedRevision and must match this to accept.
   */
  ledgerRevision?: number;
  /** Discarded retry drafts — never world truth; debug / Expert continuity only. */
  speculativeTakes?: SpeculativeTake[];
  /** Append-only high-impact world changes (inventory, presence, quests, combat). */
  stateTxLog?: import('./stateTx.ts').StateTx[];
  /** P0.0: Forward-Progress Governor state (Manus #1 priority). */
  progressGovernor?: import('./forwardProgressGovernor.ts').ProgressGovernorState;
  /** P0+P1 quality governance telemetry (2026-08-27w). */
  qualityGovernance?: import('./qualityGovernance.ts').QualityGovernanceState;
  /** Craft-book compiler boosts + last signals (2026-08-31g). */
  craftLedger?: import('./craftBookCompiler.ts').CraftLedger;
  /** Session thumbs-up beats (shape samples). Long-term store is gm_response_feedback. */
  craftKeepers?: import('./craftKeepers.ts').CraftKeeper[];
  /** Path A ArcDirector — authoritative beat commits (2026-08-28a). */
  arcDirector?: import('./arcDirector.ts').ArcDirectorState;
  /**
   * OPT-2 — quest generator spacing until q39-T1b moves it into the thread planner.
   * lastTurn = turn of last generated quest; unboundLog = dropped writer quest-add proposals.
   */
  questGen?: { lastTurn: number; unboundLog?: string[] };
  /**
   * TT-T1 — Mythic-style open-thread list (engine-owned). Updated by `planSceneThreads`.
   * A thread closes only when its resolution condition is met.
   */
  openThreads?: OpenThread[];
  /** TT-T1 — which open threads the scene planner brought forward this turn. */
  sceneThreadPlan?: SceneThreadPlan;
  /** T10DIR — sole progression plan (director.ts only). */
  directorPlan?: DirectorPlan;
  /** T10DIR — stall development records + job-ask counters (director.ts only). */
  directorStall?: DirectorStallState;
  /** Immutable run manifest for eval/replay binding. */
  runManifest?: import('./runManifest.ts').RunManifest;
  /** B026 sealed manifest snapshot (pre-GM). */
  sealedManifest?: import('./sealedManifest.ts').SceneManifest;
  /** 08a — completed event packet attached after mechanics, before GM. */
  completedEvent?: import('./completedEventPacket.ts').CompletedEventPacket;
  /** B007 replay hash chain for eval verifier. */
  replayHashes?: import('./replayHash.ts').ReplayHashRecord[];
  /** B025 PYOA branch ledger — Millstone Charter paths. */
  pyoaBranchLedger?: import('./pyoaBranchLedger.ts').PyoaBranchLedger;
  /** PYOA spine v1 — Thornferry curated nodes (other bibles omit). */
  pyoaSpine?: import('./pyoaSpine.ts').PyoaSpineState;
  /** Authored offline PYOA book play (six bundled gamebooks: pick + 2d6 dice). */
  pyoaBookPlay?: import('./pyoaBookTypes.ts').PyoaBookPlayState;
  /** Frozen opening invariants for this run. */
  campaignContract?: import('./campaignContract.ts').CampaignContract | null;
  /** Soft drifts against campaignContract (Expert / continuity). */
  campaignDivergences?: import('./campaignContract.ts').CampaignDivergence[];
  /** Soft-offer / retention stage (identity → choice → consequence). */
  hookArc?: import('./hookArc.ts').HookArcState;
  /** Recent accepted prose fingerprints for retry novelty. */
  recentBeatFingerprints?: string[];
  /** Recent offered choices for deduplication across turns (sliding window). */
  recentChoices?: Array<{ turn: number; choices: string[] }>;
  /** Current location sheet (interactables / exits). */
  locationSheet?: LocationSheet | null;
  /** Sheet for the place just left — injected with current for dual-location memory. */
  previousLocationSheet?: LocationSheet | null;
  /** Pack 1 pity: consecutive non-Epic+ chests per danger tier. */
  lootPity?: LootPityState;
  /** Pack 3 first-session beat sheet. */
  tutorialProgress?: TutorialProgress;
  /** LitRPG class choice the System opened at the end of the tutorial; cleared once a class is taken. */
  classOffer?: { turn: number; choices: TabletopClassId[] } | null;
  /** Story RPG journal of choices the engine committed (deeds, decisions, origin, romance, ending). */
  choiceJournal?: ChoiceJournalEntry[];
  /** Main quests whose "You have completed the main quest" popup the player already answered. */
  mainQuestEndSeen?: string[];
  /** LitRPG floor ladder: each dungeon whose boss falls is a floor; the next floor's stair unlocks. */
  litrpgFloors?: LitrpgFloorLadder;
  /** Pack 4/5 Place registry — name/tier/arc authority. */
  places?: PlaceRecord[];
  /** Pack 6 long-campaign compressed memory. */
  campaignMemory?: CampaignMemoryState;
  /**
   * Progressive status reveal: minimal until rest/level/boss unlocks full.
   * Mirrors tutorialProgress.fullStatusUnlocked for UI.
   */
  statusReveal?: 'minimal' | 'core' | 'full';
  /** Diegetic content rewrite awaiting Proceed / cancel (Pack 7). */
  pendingContentRewrite?: { rewritten: string; message: string; original: string } | null;
  /** Local repair banner — blocks GM until player picks a contrastive option. */
  pendingRepair?: PendingRepair | null;
  /** AI turn awaiting player accept / edit / reroll. */
  pendingTurn?: PendingTurnProposal | null;
  gold: number;
  /** Tabletop sheet characters: the coins carried, and the `gold` value they were last settled at (rules/coins). */
  purse?: { coins: CoinPurse; gold: number } | null;
  /** Tabletop session zero (limits and the sheet picked). Absent on old saves. */
  sessionZero?: SessionZero | null;
  gmStrictness: GmStrictness;
  statDisplayMode: StatDisplayMode;
  turnFrameTheme: TurnFrameTheme;
  currentLocation?: string;
  currentCoordinates?: Location3D;
  activeDungeon?: ActiveDungeonState | null;
  /** 28j — anti-circling memory used by choiceRanking. */
  circling?: CirclingMemory;
  /**
   * XP-D1 OPEN3 — LitRPG / Story RPG Check System stack (unread badge + lines).
   * Not a scene-choice pad; opening is free (no turn / no XP). Tabletop / PYOA unused.
   */
  systemNoticeInbox?: { unread: number; lines: string[] };
  worldLedger?: WorldLedger;
  /** Order K: promises, deals and agreements recorded from the turn record. */
  commitments?: Commitment[];
  /** Idempotent keys for off-spine XP banks (discover / quest / non-lethal). */
  sandboxAwardKeys?: string[];
  /**
   * O1-C — cleared interiors keyed by place id. Map as walked + compact item deltas only
   * (left / moved / taken). Untouched seeded loot is re-derived on re-entry; no foes stored.
   */
  clearedSites?: Record<string, ClearedSiteRecord>;
  /** 29z3 — locks the player tried without the skill (the next level-up rank prefers these). */
  skillGateTries?: Array<{ id: string; label: string; skill: string; rank: number; turn: number }>;
  /** LK-1 — pick fail streak + alarm memory per lock id (shared mechanism, not a second checker). */
  lockAttempts?: Record<string, { failsInRow: number; alarmSpotted?: boolean; alarmDisarmed?: boolean; alarmSounded?: boolean }>;
  /** Journal Resume main pin — map chrome highlights this place name. */
  mapFocusPlace?: string | null;
  activeEncounter?: ActiveEncounter | null;
  /** 29y — a hostile threat that entered the scene at a place, kept there until beaten or fled. Keyed by place. */
  placeThreats?: Record<string, PlaceThreat>;
  /** Foes beaten for good. They never reseat as living actors, chips, or writer cast. */
  defeatedFoes?: string[];
  /**
   * q65-DOWNLOCK Package A — last named hub with no live/pending fight and no open dungeon
   * (same place gate as `isSafeHubRest`). Wake target on lifeline; falls back to the start hub.
   */
  lastSafeHub?: string | null;
  /** Coin dropped at the death spot; recoverable once within the configured turn window. */
  deathCoinCache?: {
    place: string;
    amount: number;
    droppedTurn: number;
    recovered?: boolean;
  } | null;
  /** No drought/ambush spawn while `turn < ambushGraceUntilTurn`. */
  ambushGraceUntilTurn?: number | null;
  /** Weakened expires at this turn (exclusive), or earlier on a long rest. */
  weakenedUntilTurn?: number | null;
  /** Turn the lifeline already fired (idempotent per turn). */
  lifelineFiredTurn?: number | null;
  /** STATUS lines from the last lifeline; callers merge into systemLog then clear. */
  lifelineReceipts?: string[];
  /** Writer fact from the last lifeline recovery. */
  lifelineFact?: string | null;
  /**
   * Premade world landmass outline + fogged regions (LitRPG/tabletop/RPG open worlds).
   * null = closed story (typical PYOA) — no continent atlas.
   */
  worldAtlas?: WorldAtlasState | null;
  /** Capped live legends. Speech never appends to this list. */
  legends?: LegendRecord[];
  /** Rumours that left the live list. Their places stay in the world. */
  legendArchive?: LegendArchiveLine[];
  /**
   * XP-D1 OPEN5 — per-region creature level band, seeded once (regionLevels.ensureRegionBands).
   * Absent = treat as { low: 1, high: 3 }. AI never sets bands.
   */
  regionLevelBands?: Record<string, { regionId: string; low: number; high: number }>;
  /**
   * XP-D1 OPEN5 — per-region ore/herb tiers (regionLevels.ensureRegionResources).
   * Absent = no gathering resources known. null tier = none of that kind in the region.
   */
  regionResourceProfiles?: Record<
    string,
    {
      regionId: string;
      oreTier: number | null;
      herbTier: number | null;
      richWeak: boolean;
      oreId?: string;
      herbId?: string;
    }
  >;
  /** XP-D1 OPEN5 — wilds creature stock per place id. Absent = not seeded yet. */
  wildsByPlace?: Record<string, WildsStock>;
  /** XP-D1 OPEN5 — gatherable node stock per place id. Absent = not seeded yet. */
  nodeStockByPlace?: Record<string, NodeStock>;
  /**
   * XP-D1 OPEN5/OPEN7 — wilds hunt XP earned at the current player level (resets on level-up).
   * OPEN7: report-only (counts / XP earned); never refuses or reduces pay.
   */
  wildsHuntLedger?: { playerLevel: number; regularPaid: number; challengePaid: number };
  /**
   * XP-D1 OPEN7 — after a hunt/fight defeat, Hunt pays 0 and is not pushed until this turn index
   * (exclusive). Absent / past = no cooldown.
   */
  wildsHuntDeathCooldownUntilTurn?: number;
  /** XP-D1 OPEN7 — foe name key from the defeat that started the death cooldown (same-place re-fight). */
  wildsHuntDeathFoeKey?: string;
  /**
   * XP-D1 OPEN7 addendum — outdoor short rest cooldown (exclusive turn index).
   * While turn < this, another outdoor short rest is refused (hub long rest still allowed).
   */
  outdoorShortRestCooldownUntilTurn?: number;
  /** XP-D1 OPEN5 — one-shot plain notices for the next STATUS beat; consumers clear after showing. Absent = none. */
  wildlifeNotices?: string[];
  /** XP-D1 OPEN5 — player level the last "you can now wear X" sweep ran at. Absent = not seen yet. */
  gearNoticeLevel?: number;
  /** 29u — crossing a mapped gap: HERE is the ground between two places until the last leg. */
  journey?: TravelJourney | null;
  /** Named stops per route (key from the two ends), made once on the first trip and saved. */
  routeStops?: Record<string, RouteStop[]>;
  /** What the travel engine settled this turn, as plain facts for the writer. */
  travelBeat?: TravelBeat | null;
  /** 29u — hour of day (0–24) moved by travel time; sceneFacts.timeOfDay follows it. */
  worldHour?: number;
  /** Whole days passed on the world clock; with worldHour it is the game's one clock. */
  worldDay?: number;
  /** Engine-owned shop shelves, keyed by merchant id. Buying and selling edit the rows. */
  shopShelves?: Record<string, ShopShelf>;
  /** This waking day's road hours (SRD Extended Travel) and whether a day's food was found; `since` is the world-clock hour the day began. */
  roadDay?: { since: number; hours: number; fed?: boolean };
  /** World-clock hour the last long rest began (SRD: one long rest per 24 hours). */
  lastLongRestAt?: number;
  /** Days in a row with nothing to eat (SRD 5.2.1 Malnutrition), across trips. */
  daysWithoutFood?: number;
  /** Tabletop: Hit Dice spent on short rests since the last long rest (the character holds one per level). */
  hitDiceSpent?: number;
  /** Tabletop: every oracle question asked and the d100 that answered it (rules/oracle). */
  oracleLog?: OracleEntry[];
  /** Tabletop: attuned items away (dropped/sold); count to the 3-cap until 24 h world clock (SRD Attunement). */
  awayAttuned?: { id: string; name: string; since: number }[];
  /** Classic memorable-splash cadence. Absent on old saves = nothing fired yet. */
  memorableMoments?: MemorableMomentState;
  /**
   * Player-supplied tabletop rules for this campaign only.
   * Empty / absent = SynapticGM Tabletop Fantasy core. Never a licensed rulebook we ship.
   */
  customTabletopRules?: string;
  /**
   * Tabletop GM personality for this campaign (`engineMode === 'dnd'`).
   * Prompt voice only — not rules tightness (`gmStrictness`) and not TTS.
   * Persists on the save. Absent on old saves = chilled.
   */
  gmPersonality?: import('./gmVoiceProfile.ts').GmPersonalityId;
  /**
   * LitRPG System personality for this campaign (`engineMode === 'litrpg'`).
   * Prompt voice only — not TTS. Persists on the save.
   * Absent on old saves = Settings `gmVoiceProfileId`, then cold registrar.
   */
  systemPersonality?: import('./gmVoiceProfile.ts').SystemPersonalityId;
  /**
   * LitRPG system housing, rolled once from the seed at story start and frozen.
   * Absent on old saves and non-LitRPG modes.
   */
  systemHousing?: import('./systemHousing.ts').SystemHousingConfig;
  /**
   * Simulationist sandbox power tone. Absent on old saves = balanced (repair hydrates).
   * Prompt only — HP/XP/loot still come from code.
   */
  powerScaling?: PowerScaling;
  /**
   * Current-zone threat tier until the active place/sheet carries `threatTier`.
   * Prefer `locationSheet.threatTier` / place record when set.
   */
  threatTier?: number;
}
export type RepairSituation = import('./repairEngine.ts').RepairSituation;
export interface PendingRepair {
  id: string;
  situation: RepairSituation;
  playerInput: string;
  message: string;
  options: string[];
  createdAt: number;
}
export type BeautyOfferStatus = 'pending' | 'accepted' | 'dismissed';
export type MemorableOfferKind = 'beauty' | 'ruler-audience' | 'writer-tag';
/** One unlocked memorable plate (Audible-style “you earned this moment”). */
export interface StoryPlate {
  id: string;
  beat: string;
  title: string;
  turn: number;
}
/** Player-offered splash (beauty, ruler audience, or writer milestone tag). */
export interface BeautyMomentOffer {
  kind?: MemorableOfferKind;
  personKey?: string;
  personLabel?: string;
  imagePrompt: string;
  status: BeautyOfferStatus;
}
/** Persisted flags so classic memorable art stays sparse and does not re-fire the opener. */
export interface MemorableMomentState {
  openingSplashFired?: boolean;
  lastSplashTurn?: number;
  sessionSplashCount?: number;
  /** When this sitting's splash count started. Stale sittings reset the cap. */
  sittingStartedAt?: number;
  /** @deprecated First combat is never auto and is never offered on its own. */
  firstCombatSplashFired?: boolean;
  /** @deprecated Ordinary NPC meets no longer auto-splash. Kept for old saves. */
  firstNpcSplashFired?: boolean;
  legendarySplashFired?: boolean;
  deathSplashFired?: boolean;
  /** PYOA true ending plate — once per campaign. Never LitRPG / tabletop / Story RPG. */
  endingSplashFired?: boolean;
  /**
   * Blueprint id of the campaign’s first real dungeon graph (not street).
   * Pinned on first entry so a later dungeon cannot be mistaken for the first.
   */
  firstDungeonBlueprintId?: string;
  /** Once true, no later dungeon final-boss auto-splash — even if detection is messy. */
  firstDungeonBossSplashFired?: boolean;
  /** First-dungeon boss key that auto-splashed. Later dungeons must not auto. */
  dungeonBossSplashKeys?: string[];
  /** Normalized ruler keys already offered or given a first-audience splash. */
  rulerNamesSplashed?: string[];
  /** Normalized person keys already offered a beauty picture. */
  beautyOfferedKeys?: string[];
  lastBeautyOfferTurn?: number;
  /** Unlocked memorable plates — shown on the character Titles tab. */
  storyPlates?: StoryPlate[];
}
export interface WorldAtlasRegionState {
  id: string;
  name: string;
  blurb: string;
  connections: string[];
  tags?: string[];
  revealed: boolean;
}
export type JourneyTerrain = 'forest' | 'marsh' | 'mountain' | 'coast' | 'streets' | 'road';
/** 29u — a trip across the map that takes more than one step. */
export interface TravelJourney {
  from: string;
  to: string;
  /** Map label for the ground walked on (HERE while underway). */
  ground: string;
  terrain: JourneyTerrain;
  /** Moves from `from` to `to`; the last one arrives. */
  legsTotal: number;
  legsDone: number;
  hoursPerLeg: number;
  startedTurn: number;
  /** 29w — threat tier (1–4) of the country the road runs through; encounter level follows it. */
  areaTier?: number;
  /** 29w — a ruin, graveyard, crypt or old battlefield lies along the way. */
  haunted?: boolean;
  /** 29w — this stretch's chance roll. null = a quiet stretch (walk and time only). */
  encounter?: RoadEncounter | null;
  /** 29w — quiet stretches in a row on this trip (a long trip is not all quiet). */
  quietStretches?: number;
  /** Travel day of this trip, 1-based; a camp starts the next one. */
  day?: number;
  /** Hours walked since the last meeting check (one check per watch). */
  hoursSinceCheck?: number;
  /**
   * T10AG — exploration hours spent on this leg by typed free text (SRD Travel Pace: time passes
   * while the party acts on the road). When ≥ hoursPerLeg, the leg completes like Walk on.
   */
  legHoursSpent?: number;
  /** Today's weather, rolled once per day of travel. */
  weather?: TravelWeather;
  /** Who does each travel job today ('you' or a companion's name). */
  jobs?: Partial<Record<TravelJob, string>>;
  /** The job the player chose to take ('guide' when never chosen). */
  pcJob?: TravelJob;
  /** Day the job rolls were last made. */
  jobsRolledDay?: number;
  /** Today's job results (true = the roll passed). A job with no roll today is absent. */
  jobResults?: Partial<Record<TravelJob, boolean>>;
  /** The guide failed today's navigation roll: this stretch went the wrong way. */
  lost?: boolean;
  /** Stretches lost to bad navigation on this trip (each one adds a stretch). */
  lostLegs?: number;
  /** Place the player actually left when this trip started. Never an unreached destination. */
  origin?: string;
  /** Destination this trip aimed at when it started. */
  aimedToward?: string;
  /** True only after the player actually arrived at `aimedToward`. */
  reachedDestination?: boolean;
  /** True while walking back toward origin before `aimedToward` was reached. */
  reversing?: boolean;
}
export type TravelWeather = 'clear' | 'overcast' | 'light rain' | 'heavy rain' | 'strong wind' | 'fog';
export type TravelJob = 'guide' | 'lookout' | 'forager';
/** A named stop on a route between two places: made once, saved, the same on the way back. */
export interface RouteStop {
  name: string;
  /** Leg of the trip, counted from the route's first end, the stop sits on. */
  leg: number;
  /** Something to find here, when the lookout spots it. */
  find?: 'cache' | 'tracks' | 'lore stone' | 'shrine';
  /** The find was spotted (it is then known and never pays twice). */
  found?: boolean;
}
/** The travel engine's plain facts for the writer on the turn they happened. */
export interface TravelBeat {
  turn: number;
  facts: string[];
}
export type RoadEncounterKind =
  | 'wildlife'
  | 'traveler'
  | 'meeting'
  | 'thugs'
  | 'camp'
  | 'undead'
  | 'monster'
  | 'villain'
  | 'signs'
  | 'plea'
  | 'lair';
/** 29w — a chance meeting on one stretch. Kind and level only; the writer names it. */
export interface RoadEncounter {
  kind: RoadEncounterKind;
  level: number;
  /** Leg index (legsDone) the roll was made on. */
  stretch: number;
  /** Area tier 3+ — wildlife there is not harmless. */
  dangerous: boolean;
  /** 29x — an uncommon spawn: a little tougher, slightly better loot, still the area level. */
  rare?: boolean;
  /** 29x — a camp that holds a mini-boss (a real fight through the combat engine). */
  miniBoss?: boolean;
  /** How many stand in a group meeting (thugs, the restless dead). The engine rolls it; the writer never picks it. */
  count?: number;
  /** 29x — the fight on this stretch was opened; once it is over the meeting is dealt with. */
  engaged?: boolean;
  /** The player fled past this meeting: not beaten, no longer in the lane. */
  escaped?: boolean;
  /** Turn the escape happened on. */
  escapedTurn?: number;
  /** The player lost the fight against this meeting: it is over and no longer in the lane, not beaten. */
  lost?: boolean;
  /** Turn the meeting closed on (won, talked down, fled past or lost): it is still in that turn's beat. */
  closedTurn?: number;
  /** D-93a — a Talk here failed outside round combat: the meeting still stands and Talk is not offered again. */
  talkRefused?: boolean;
  /** What the other side wants, shown before anyone fights. */
  want?: string;
  /** How far off it is first seen (SRD 5.2.1 Travel Terrain encounter distance). */
  distanceFt?: number;
  /** The lookout missed it: a hostile meeting surprises the party. */
  surprisesParty?: boolean;
  /** tt-build-roadmeet — the seeded name of the one who speaks for a people meeting (a group's leader, a camp's keeper). */
  name?: string;
  /** tt-build-roadmeet — the seeded one-line description the writer is handed with the name (a plea's comes from the plea). */
  about?: string;
  /** OP-1: id of the opener idea picked by seed for a meeting/traveler (src/data/openerIdeas.json); the writer gets its gist, never a quote. */
  openerIdea?: string;
  /** tt-build-camps — the placed camp this meeting is (its place id, headcount and what the player last did there). */
  camp?: { placeId: string; headcount: number; memory?: RoadCampOutcome };
}
/** tt-build-camps — what the player did at a placed road camp, remembered on its place record. */
export type RoadCampOutcome = 'cleared' | 'parleyed' | 'robbed' | 'fled';
/** tt-build-camps — a road camp placed once on a route stretch: who is there and what happened, kept on the save. */
export interface RoadCampRecord {
  /** `routeKey` of the road it sits on. */
  route: string;
  /** Leg of the route, counted from the route's first end (the same on the way back). */
  leg: number;
  leader: string;
  /** Everyone in the camp, the leader first; the headcount is its length. */
  people: string[];
  miniBoss: boolean;
  level: number;
  /** The first meeting's look and want, met again on every pass. */
  about?: string;
  want?: string;
  outcome?: RoadCampOutcome;
  outcomeTurn?: number;
}
/** Premade settlement on the world map (29e). */
export interface WorldAtlasSettlement {
  id: string;
  name: string;
  regionId: string;
  kind: 'city' | 'town' | 'village' | 'shore' | 'landmark' | 'ruin' | 'fort' | 'district';
  biome: string;
  blurb: string;
  aliases?: string[];
  allowsDungeon?: boolean;
  questTags?: string[];
}
export type LegendAccuracy = 'truth' | 'half' | 'false';
export type LegendStatus = 'rumour' | 'lead' | 'found' | 'resolved' | 'debunked';
export type LegendTargetKind = 'item' | 'place' | 'npc' | 'dungeon';

/** One engine-owned legend. The target is a record the engine already placed. */
export interface LegendRecord {
  id: string;
  regionId: string;
  publicRumour: string;
  accuracy: LegendAccuracy;
  /** Off the fact sheet until status is found or resolved. */
  hiddenTruth: string;
  target: { kind: LegendTargetKind; id: string; label: string; level?: number };
  status: LegendStatus;
  links: string[];
  createdTurn: number;
  /** World day this rumour was last on the sheet for someone present. */
  lastToldDay: number;
  origin: 'world' | 'dungeon' | 'quest';
  /** Still in the registry, but not on the sheet. */
  quiet?: boolean;
}

export interface LegendArchiveLine {
  id: string;
  regionId: string;
  publicRumour: string;
  targetLabel: string;
}

export interface WorldAtlasState {
  outlineId: string;
  outlineName: string;
  description: string;
  currentRegionId: string;
  regions: WorldAtlasRegionState[];
  /** Fixed towns/cities/shores — AI must not invent new ones. */
  settlements?: WorldAtlasSettlement[];
}
export interface SaveSlotInfo {
  saveId: string;
  storyName: string;
  /** Campaign start time for the save list date line (falls back to lastUpdated when absent). */
  startedAt?: number;
  characterName: string;
  lastUpdated: number;
  turn: number;
  level: number;
  source: 'local' | 'cloud';
}
export type PanelImageStatus = 'pending' | 'ready' | 'error' | 'failed';
export type MediaKind = 'image' | 'video';
export type LogEntryKind = 'standard' | 'milestone' | 'loot-video';
/** Pre-export editor overrides for a single speech/caption chip on a comic panel. */
export interface ComicOverlayEdit {
  segmentIndex: number;
  /** Normalized X (0–1) of the chip's top-left corner within the panel frame. */
  x?: number;
  /** Normalized Y (0–1) of the chip's top-left corner within the panel frame. */
  y?: number;
  /** Optional replacement text written in Editor Mode before PDF bake. */
  text?: string;
}
export interface ComicPanel {
  imagePrompt: string;
  narrative: string;
  imageUrl?: string | null;
  imageStatus?: PanelImageStatus;
  /** Cinematography framing from the Phase 2 LLM Director script (e.g. "WIDE SHOT"), when this
   *  panel was produced by `generatePanelScript` rather than the GM's inline `<panel>` tags.
   *  Optional/undefined for legacy panels — purely informational, not yet rendered in the UI. */
  cameraAngle?: string;
  /** Preferred negative-space location emitted by the Director; canvas analysis may refine it. */
  textAnchor?: ComicTextAnchor;
  /** User-adjusted bubble positions/text from the pre-export Comic Page Editor. */
  overlayEdits?: ComicOverlayEdit[];
  /** Revision-scoped job key — stale attaches discarded when mismatched. */
  artJobKey?: string;
  beatRevision?: number;
}
export interface LogEntry {
  id: string;
  turn: number;
  role: 'gm' | 'player' | 'system';
  content: string;
  timestamp: number;
  systemLog?: string[];
  panels?: ComicPanel[];
  imageUrls?: string[];
  imageStatus?: PanelImageStatus;
  /** Marks this entry for special layout treatment (full-page illustration, loot-video callout). */
  entryKind?: LogEntryKind;
  mediaKind?: MediaKind;
  videoUrl?: string | null;
  lootItemName?: string;
  lootItemRarity?: Rarity;
  /** Quiet, skippable offer — only when Memorable is on and the turn describes noteworthy beauty. */
  beautyOffer?: BeautyMomentOffer;
  /** Player-facing plate title for memorable art (not the word Milestone). */
  splashTitle?: string;
  /** Toast line when the plate unlocks (e.g. Achievement unlocked — So it begins). */
  splashToast?: string;
  /** Compact player-facing reason when memorable art failed (never the word Milestone). */
  imageFailMessage?: string;
  /** Prompt used for the memorable plate — kept so a failed opener can retry. */
  splashImagePrompt?: string;
  /**
   * Post-pipeline choice labels the player actually saw after this GM beat
   * (ActionBar pad: filterInventedContextChoices / assembleEnginePads / opening chips).
   * Absent on older saves — transcript omits the Options section.
   */
  offeredChoices?: string[];
  /** VR1 — CheckSpec keyed by plain offered label (beside offeredChoices). */
  offeredChipChecks?: Record<string, import('./checkMath.ts').CheckSpec>;
  /**
   * VR1-c beginner roll hint for this beat. autoShown = first 3 of that kind;
   * otherwise the UI shows "?" and reveals text on tap (when showRollHints is on).
   */
  rollHint?: { kind: import('./checkMath.ts').CheckKind; text: string; autoShown: boolean };
  /**
   * OPT-1 / OPT1-8 — engine offered-chip record (actionId + kind + cooldownReturn).
   * Labels stay plain; UI tags come from offeredChipChecks / CheckSpec.
   */
  offeredChips?: Array<PlayerOption & {
    kind: string;
    slotCategory?: 'move' | 'talk' | 'act' | 'scene';
    cooldownReturn?: boolean;
    entityId?: string;
  }>;
  /** Diegetic LitRPG System window (blue panel) — ledger chrome, not STATUS. */
  systemWindow?: { heading: string; lines: string[] };
  /** Craft-book rule ids compiled for this beat (Debug / Download play). */
  craftApplied?: string[];
  /** Last thumbs vote on this GM bubble (CRAFT boost, optional). */
  gmFeedback?: 'up' | 'down';
  /** Compact SNAPSHOT the writer saw — dumps diagnose packet lies. Never the full prompt. */
  snapshotGist?: import('./openingPointerCard.ts').SnapshotGist;
  /**
   * 28l — raw writer problems this beat survived (empty / reasoning-only / cut-off reply, recycled or
   * unresolved prose). Training signal sent with thumbs; never a reason to fail the turn.
   */
  writerIssues?: string[];
  /** s77 — warden, commit-gate and pad-cooldown notes for this beat. Telemetry only; never STATUS or the writer's record. */
  wardenNotes?: string[];
  /** 28w — provider-reported token use summed over this beat's model calls (null fields = not reported). */
  writerUsage?: {
    tokensIn: number | null;
    tokensOut: number | null;
    tokensCached: number | null;
    modelCalls: number | null;
    modelId: string | null;
  };
  /**
   * 08c Free MUD-modern: `mud-receipt` = code receipt is primary; content/flavorQuote is optional 1-liner.
   */
  presentation?: 'mud-receipt' | 'standard';
  /** Optional italic flavor quote under the receipt (Free micro-prompt). */
  flavorQuote?: string;
}
/** Distinct rule engines chosen at campaign setup. `'dnd'` is tabletop fantasy (saved key). */
export type EngineMode = 'litrpg' | 'dnd' | 'rpg' | 'pyoa';
/** Story RPG and pick-your-own-adventure: no LitRPG HUD, no tabletop dice. */
export function isFictionEngine(mode: EngineMode | undefined): boolean {
  return mode === 'rpg' || mode === 'pyoa';
}
export type DiceAnimationMode = 'static' | 'normal' | 'excited';
export type ContentMode = 'kid' | 'adult';
export type GmStrictness = 'forgiving' | 'standard' | 'hardcore';
export type StatDisplayMode = 'inline' | 'tapToReveal';
export type StatVerbosity = 'detailed' | 'core' | 'minimal';
export type StatFrequency = 'every-turn' | 'every-5-turns' | 'end-of-combat';
/** hybrid: story prose close third person on the PC; System voice / choices second person. */
export type NarrativePerspective = 'first-person' | 'second-person' | 'third-person' | 'hybrid';
export type ViolenceLevel = 'none' | 'mild' | 'graphic';
export type CursingLevel = 'none' | 'mild' | 'strong';
/** 29z9k — plain (about age 9–11), standard (adult voice), child (Kid Mode content rules). */
export type ReadingLevel = 'plain' | 'standard' | 'child';
export type MapTriggerMode = 'tactical' | 'immersive';
export type FogRevealThreshold = 'adjacent' | 'current' | 'full';
export type AiProvider = 'gemini' | 'openrouter' | 'openai' | 'anthropic' | 'groq' | 'ollama';
export interface TurnFrameTheme {
  icon: string;
  accentColor: string;
  frameStyle: string;
}
export type KeyStatus = 'untested' | 'validating' | 'valid' | 'invalid';
export type ErrorKind = 'rate-limit' | 'network' | 'generic';
export type LoreCardType = 'npc' | 'location' | 'item' | 'quest' | 'faction' | 'lore';
export interface LoreCard {
  id: string;
  name: string;
  type: LoreCardType;
  keywords: string[];
  summary: string;
  visualAnchor?: string;
  lastSeenTurn: number;
  /** When false/undefined, this is GM-only background — do not treat the title as a place the player has visited. */
  revealed?: boolean;
}
/** Append-only factual chronicle — no narrative fluff. */
export type TimelineFactKind =
  | 'location'
  | 'combat'
  | 'damage'
  | 'heal'
  | 'item'
  | 'quest'
  | 'npc'
  | 'person'
  | 'creature'
  | 'place'
  | 'exit'
  | 'said'
  | 'dungeon'
  | 'discovery'
  | 'world'
  | 'scene'
  | 'other';
/** q72 — engine tag verbs (text is rendered from these, never stored as free prose). */
export type TimelineVerb =
  | 'appeared'
  | 'met'
  | 'left'
  | 'died'
  | 'gained'
  | 'lost'
  | 'used'
  | 'dropped'
  | 'arrived'
  | 'discovered'
  | 'opened'
  | 'accepted'
  | 'step'
  | 'done'
  | 'failed'
  | 'said'
  | 'cleared'
  | 'sprung'
  | 'found';
/** q72 — kinds written by `tag()` (legacy kinds on old saves stay readable). */
export type TimelineTagKind =
  | 'person'
  | 'creature'
  | 'item'
  | 'place'
  | 'exit'
  | 'quest'
  | 'combat'
  | 'said';
/** q72 — minimal creature/item record (people stay on npcMemories). */
export interface TimelineEntityRecord {
  kind: 'creature' | 'item' | 'exit' | 'place' | 'quest' | 'combat';
  name: string;
  firstTurn: number;
  lastTurn: number;
  place?: string;
  notes: string[];
}
/** A checkpoint at a story beat. The snapshot is a size-capped save file of the whole game. */
export interface StorySavePoint {
  id: string;
  beat: string;
  turn: number;
  /** A save-file snapshot of the whole game at this beat, size-capped. */
  snapshot: string;
}

/** q72 — whole-stay visit log for the current place (outside the 40-cap / RECENT window). */
export interface PlaceVisitLog {
  placeId: string;
  placeName: string;
  sinceTurn: number;
  events: TimelineFact[];
}
export type CrowdPresence = 'present' | 'sparse' | 'none' | 'unknown';
export type SceneNoise = 'shouting' | 'voices' | 'quiet' | 'unknown';
export type TimeOfDay = 'dawn' | 'morning' | 'midday' | 'afternoon' | 'dusk' | 'evening' | 'night' | 'unknown';
export type Weather = 'clear' | 'rain' | 'storm' | 'snow' | 'fog' | 'cloudy' | 'unknown';
/** Ground underfoot while a weather lock is live. Rain keeps mud; dust is only for dry ground. */
export type GroundCondition = 'mud' | 'dust' | 'dry' | 'stone' | 'unknown';
/** Gate or named exit the engine has closed. */
export type ExitAccessState = 'open' | 'barred' | 'locked';
export interface ExitAccess {
  name: string;
  state: ExitAccessState;
  playerSide: 'inside' | 'outside';
}
export type TensionLevel = 'combat' | 'danger' | 'tense' | 'calm' | 'unknown';
/** A position inside one place: the spot, and who is or is not within talking range of it. */
export interface HereSpot {
  place: string;
  spot: string;
  turn: number;
  nearby: string[];
  awayFrom: string[];
}
/** Bound last-beat facts. Prose cannot empty a present crowd without time passing. */
export interface SceneFacts {
  crowd: CrowdPresence;
  noise: SceneNoise;
  present: string[];
  /**
   * Location-bound anonymous roles (clerk, trader). Occupancy only — never CAST named[].
   * Dropped on real travel. 02p closed-scene person.
   */
  anonymousRoles?: string[];
  /** People trimmed on the last committed leave/travel — not CAST/HERE until a legal return. */
  leftBehind?: string[];
  /** Where the player stands inside the current place after a move that did not leave it. */
  hereSpot?: HereSpot;
  props: string[];
  /** Structured objects filed from kept narration. The string `props` list stays for windows and old saves. */
  roomProps?: PlaceProp[];
  lastBeat: string;
  updatedTurn: number;
  // Pack 12 Extended Tracking
  timeOfDay?: TimeOfDay;
  weather?: Weather;
  indoor?: boolean;
  tension?: TensionLevel;
  /** Ground underfoot, locked with weather (rain → mud). */
  ground?: GroundCondition;
  /** Established terrain constraints such as "no walls". */
  terrainConstraints?: string[];
  /** Named gate / exit access and which side the player stands on. */
  exitAccess?: ExitAccess;
  /** Opening or engine locked the physical scene; later prose cannot reset it. */
  physicalLocked?: boolean;
  /** Last road trip provenance so a turn-back cannot narrate an unreached destination as left behind. */
  roadProvenance?: {
    origin: string;
    aimedToward: string;
    reachedDestination: boolean;
    reversing: boolean;
  };
  /** 29b — turn when exit/flee outdoor authority was committed (blocks snap-back scrub). */
  exitAuthorityTurn?: number;
  /** Targets already searched and established empty (here / debris / exterior / loc:…). */
  searchedEmpty?: string[];
  /** Named containers established empty (box / crate / bag when declared empty). */
  emptyContainers?: string[];
  /**
   * Brief 51 — this-turn Search result. Ids the writer may bind as finds (kit:/present:),
   * or found-nothing. Cleared on the next non-search commit.
   */
  searchFoundIds?: string[];
  searchFoundNothing?: boolean;
  /**
   * Locked headcount of people here (named + unnamed occupancy).
   * Writer cannot invent a larger or smaller gathering unless someone enters or leaves.
   */
  crowdCount?: number;
  /**
   * Locked why-you’re-here / summon nature (accident vs intended vs bargain vs pawn).
   * Writer cannot reverse it unless the player or a ledger event changes it.
   */
  hookLock?: import('./hookLock.ts').HookLock;
  /**
   * Locked camera (outdoor vs indoor + label). Map/dungeon cannot snap rooms
   * without a player travel/enter commit.
   */
  cameraLock?: import('./travelAuthority.ts').CameraLock;
  /** Last committed player intent family — choice pad follows this, not leftover covers. */
  lastPlayerIntent?: {
    family: 'demand' | 'inspect' | 'flee' | 'name' | 'talk' | 'travel' | 'other';
    text: string;
    turn: number;
  };
  /**
   * 10c — consecutive inspect / wait in this HERE (loiter prose banks only).
   * H3 / John 27 Nov: not a pad cooldown or streak cap — never removes options.
   * Reset on travel, leave, talk, combat, or location change.
   */
  inspectStreak?: number;
  waitStreak?: number;
  loiterHere?: string;
  /** Auto-fight / terminal victory — corpse stays until looted or left. */
  lastKill?: import('./combatAuthority.ts').LastKill;
  /**
   * Drought/arc attached an encounter before the foe was narrated.
   * Next combat beat must show this name (preface) before fight prose.
   */
  pendingSpawnPreface?: string;
  /**
   * Drought/arc preview parked until the foe is in present[] or the
   * spawn preface is committed this turn. Not a live fight.
   */
  pendingEncounter?: ActiveEncounter;
  /**
   * Consecutive sealed-manifest recovery stitches committed as GM body.
   * Cap at 1 — next empty GM must FAIL (Class A), not another stub.
   * H3 / John 27 Nov: not a pad streak cap — never removes Wait/Status options.
   */
  engineRecoveryStreak?: number;
  /**
   * Open hub social/argument vignette — locked cast + props until leave/resolve.
   * Drought must not invent a brand-new argument cast each turn.
   */
  openVignette?: import('./vignetteLock.ts').OpenVignette;
  /** Last committed SNAPSHOT gist — next turn is a delta from this. */
  lastSnapshotGist?: import('./openingPointerCard.ts').SnapshotGist;
  /** 02aa — items given/delivered this scene; prose cannot put them back in hand. */
  givenAway?: string[];
  /** 02aa — crises resolved this scene (flood/gate); prose cannot rewind them live. */
  resolvedCrises?: string[];
  /**
   * 08c Tag & Trigger — namespaced bool-ish flags (e.g. `sgm.sp.skirmishClearBounty`).
   * Not a full JSON bible matrix; thin stub only.
   */
  worldTags?: string[];
  /** 29z9j — the place the current `props` belong to (props move with the place on travel). */
  propsPlace?: string;
  /** XP-D1 OPEN — pending Opening Rite offer sentence for the writer (LitRPG only). */
  openingRiteOffer?: string;
  /** XP-D1 OPEN — refuse path: System/summoner persists, no punishment. */
  openingRiteRefusePersist?: string;
  /** OPT-3 — last pressure-clock agenda advance this turn (world fact for the writer packet). */
  agendaWorldFact?: string;
  /** OPT-5 — stall planner engine event this turn (thread / agenda / situation). */
  stallWorldFact?: string;
  /**
   * T10RPGLOOP — stall road Walk on progress receipt (`Nudge:…`) for turnProgress / LOOP STOP.
   * Must-narrate stallWorldFact alone is not progress.
   */
  stallProgressReceipt?: string;
  /** OPT-5 — last place arc event (cleared / closed / reopened / threat / trader). */
  placeWorldFact?: string;
  /**
   * q77c — dying reached via real encounter → round combat → fight resolver to 0 HP
   * (stress injectDying). dying-stall invariant only applies when this is set.
   */
  dyingFromFight?: boolean;
  /**
   * M2 — last person the player addressed (carry-over when a later step names nobody).
   * Display name only; set by the multi-step reader / typed free-text resolver.
   */
  lastAddressee?: string;
}
export interface TimelineFact {
  /** Entity / ref id for tagged events; legacy rows keep a uuid here. */
  id: string;
  turn: number;
  kind: TimelineFactKind;
  /** Rendered from verb+kind+name+detail for new tags; old saves keep prose as-is. */
  text: string;
  at: number;
  /** q72 — engine verb; absent on pre-q72 rows. */
  verb?: TimelineVerb;
  name?: string;
  detail?: string;
  place?: string;
}
/** Live situation packet rebuilt each turn from structured state. */
export interface SituationPacket {
  location: string;
  coordinates?: string;
  encounter: string;
  dungeon: string;
  presentEntities: string[];
  activeQuests: string[];
  recentFacts: string[];
  // WS-7 Wave 1: Social Context
  socialContext?: {
    /** Active crisis (if any) */
    crisisId?: string;
    crisisName?: string;
    /** Committed stakes */
    stakes?: {
      gain: string;
      loss: string;
      owner: string;
      deadline?: number;
    };
    /** Available leverage assets */
    leverage?: Array<{
      type: string;
      targetNpc: string;
      exhausted: boolean;
    }>;
    /** NPC relationships (visible to GM for tone/reaction) */
    relationships?: Array<{
      npcName: string;
      trust: number;
      disposition: string;
    }>;
  };
}
export type NpcMood = 'friendly' | 'angry' | 'scared' | 'sad' | 'cautious' | 'neutral' | 'unknown';
/** Per-NPC memory so knowledge does not bleed across characters. */
export type HeirloomReason = 'retired-higher-band' | 'family-relic' | 'war-trophy' | 'temple-charge';

/** One engine-owned weapon. Level may sit above the town's band. */
export interface NpcHeirloom {
  label: string;
  reason: HeirloomReason;
  level: number;
  rarity: Rarity;
  /** `npcId` while they hold it, or `player` after an engine transfer. */
  holderId: string;
  settlementId: string;
}

/** NPC key moment (memory event). Brief 42 (D-135) stores these on the person's NpcMemory row. */
export interface NpcKeyMoment {
  /** Event ID */
  id: string;

  /** NPC actor */
  npcId: string;

  /** Event category */
  category: 'first_meet' | 'quest_disposition' | 'betrayal' | 'deal' | 'favor' |
            'revelation' | 'role_change' | 'death' | 'relationship_change' |
            'faction_broadcast' | 'gossip' | 'public_announcement' | 'rescue' | 'witness';

  /** Turn committed */
  turn: number;

  /** Event data */
  data: Record<string, unknown>;

  /** Provenance */
  provenance: 'direct' | 'witnessed' | 'trusted_source' | 'public' | 'faction';

  /** Visibility scope */
  visibility: 'private' | 'witnessed' | 'faction' | 'hub' | 'public';

  /** Retention policy */
  retention: 'permanent' | 'campaign' | 'arc' | 'scene';
}

/** Brief 42 (D-135) — a key moment in the shape retrieval reads. */
export interface KeyMoment {
  id: string;
  npcId?: string;
  actorId: string;
  turn: number;
  category: string;
  summary?: string;
  fact?: string;
  retention?: string;
  topicId?: string;
  factionId?: string;
}

export interface NpcMemory {
  npcId: string;
  npcName: string;
  disposition: 'hostile' | 'neutral' | 'friendly' | 'allied' | 'romanced' | 'unknown';
  facts: string[];
  lastSeenTurn: number;
  /** Pack 6 short relationship texture for prompts. */
  relationshipSummary?: string;
  // Pack 12 Mood Tracking
  currentMood?: NpcMood;
  lastMoodChange?: number;
  /** 12a — first harvest / spoken intro already landed. */
  introSpoken?: boolean;
  /** 12a — locked PC name this NPC has heard. */
  knownPlayerName?: string;
  /** Meetings on later visits (0 on the first visit; mentions on the same visit never add one). */
  meetCount?: number;
  /** The place visit (currentVisitKey) this person was last seen on. */
  seenVisit?: string;
  /** 12a — exhausted dialogue basins (`intro`, later topics). */
  completedTopics?: string[];
  /** Gap 1 — quoted words this person spoke, keyed by quoteId (brief 26), with turn and topic. */
  said?: { quoteId: string; topic: string; turn: number; line: string }[];
  /** 12a — stranger on first harvest; acquaintance after a later meet. */
  relationshipStatus?: 'stranger' | 'acquaintance' | 'ally' | 'rival' | 'friend' | 'enemy';
  /** 12c — bible / inferred role (merchant stays; quest-patron may exit). */
  roleHint?: string;
  /** From typed opening cast (or authored roster). Not inferred from English job words. */
  durability?: 'durable' | 'passer';
  /** Engine-rolled heirloom. One per durable NPC, at most one in a settlement. */
  heirloom?: NpcHeirloom;
  /** Authored roster signature. Not rolled, and never joined by a second famous item. */
  listedSignature?: string;
  /** Legend ids this person may retell. Seeded once with the sheet. */
  knownLegendIds?: string[];
  /** 12c — item names this merchant already sold the player. */
  purchases?: string[];
  /** 12c — quest-giver function complete; drop from CAST / Talk. */
  shouldExit?: boolean;
  exitReason?: 'quest-accepted' | 'goods-sold' | 'function-complete' | 'stall-pressure' | 'defeated' | 'escaped';
  /** 27d — other names this same person is called (title forms, short forms). */
  aliases?: string[];
  /** 27d — player has actually met this person in play. */
  met?: boolean;
  /** 27d — refreshed at merge time from sceneFacts.present; read-time truth is presentNpcRecords(). */
  present?: boolean;
  /** 27f — where this NPC is. Seeded at New Game from the opening card; set when left behind. Companions move only by consent (M7); read-time presence comes from this (presentNpcRecords). */
  location?: string;
  /** Generated townsfolk only: code-picked sheet, saved on first meet (see npcSheet.ts). */
  sheet?: NpcSheet;
  /** 3-5 things this person says about what they want, in their own voice. Seeded with the sheet or the bible roster row. */
  motiveLines?: string[];
  /** Motive lines already spoken, least recent first. */
  motiveUsed?: string[];
  stance?: NpcStance;
  /**
   * M5 — engine-owned personality (traits, relationship, tagged history).
   * Seeded once from id/name/role/description; saved on the NPC record (no DB migration).
   */
  persona?: NpcPersona;
  /**
   * OPT-3 — Doran & Parberry motivation plus a bound target (set once; see npcAgenda.ts).
   * Source: Doran and Parberry 2011 quest-structure motivations.
   */
  goal?: NpcGoal;
  /** OPT-3 — what they need from the world / the player (set once). */
  need?: string;
  /** OPT-3 — what they would give or trade; a merchant's offer is its stock (set once). */
  offer?: string;
  /**
   * OPT-3 / TT-C2 — SRD 5.2.1 glossary Attitude: Friendly, Indifferent, or Hostile
   * (Advantage on Influence is applied in q37-C2a; this field is the record).
   */
  attitude?: NpcAttitude;
  /** OPT-3 — 1–2 personality traits (set once from bible or role template). */
  traits?: string[];
  /** OPT-3 — how they speak (set once from bible or role template). */
  speechRegister?: string;
  /** OPT-3 — agenda engine steps advanced (pressure clock); 0 = initial. */
  agendaStep?: number;
  /** Brief 103 — this person's quest offer or raised problem (one at a time; questOffers.ts owns it). */
  cue?: QuestCue;
  /** Brief 103 — visits this person already rolled an unprompted offer / a talk cue on, and problem tags already raised. */
  offerRolls?: { ambient?: string; talk?: string; raised?: string[] };
  /** Brief 42 (D-135) — key moments this person holds, moved here from the arcDirector ledger. Never trimmed. */
  keyMoments?: NpcKeyMoment[];
  /** Brief 42 (D-135) — the same moments in the retrieval shape. */
  memories?: KeyMoment[];
  /** Brief 42 (D-135) — turn the key moments last changed. */
  lastUpdated?: number;
  /** Brief 42 (D-135) — keys that stop the same key moment being stored twice. */
  dedupeKeys?: string[];
  /**
   * Brief 42 (D-135) — this row exists only to hold key moments from the old ledger.
   * It is not a person the player has met, and it is never present on its own.
   */
  memoryOnly?: boolean;
}
/**
 * Brief 103 — an unprompted offer (ambient) or a problem raised in conversation (talk), bound to real places.
 * flavour: raised but nothing could bind (no offer); offered: the chip is up this visit; quiet: the scene ended.
 */
/**
 * Brief 104 — a library quest's place in its chain: the chain id (its first quest's id), the step (1 = first),
 * and, once it resolved, whether the seeded roll chained on (a follow-on was offered) or the chain ended here.
 */
export interface QuestChainRecord {
  id: string;
  step: number;
  next?: 'chained' | 'ended';
}
export interface QuestCue {
  /** chain: a follow-on offered when the giver's earlier library quest resolved (brief 104). */
  source: 'ambient' | 'talk' | 'chain';
  blueprintId: string;
  tag?: string;
  turn: number;
  /** currentVisitKey of the scene visit it was raised on; empty while a chain follow-on waits for the giver's next visit. */
  visit: string;
  /** A chain follow-on: the earlier quest it follows and how that quest ended. */
  follows?: { questId: string; name: string; outcome: 'success' | 'failure' };
  state: 'flavour' | 'offered' | 'accepted' | 'quiet';
  /** The quest built and validated at offer time; accepting commits exactly this quest (D-117). */
  quest?: Quest;
  /** Set on accept; the quest then lives only in `GameState.quests`. */
  questId?: string;
}
/**
 * Doran and Parberry 2011 motivation classes (quest structure). Bound target lives on NpcGoal.target.
 */
export type DoranMotivation =
  | 'Knowledge'
  | 'Comfort'
  | 'Reputation'
  | 'Serenity'
  | 'Protection'
  | 'Conquest'
  | 'Wealth'
  | 'Ability'
  | 'Equipment';
/** OPT-3 goal: motivation class + bound target entity/place/job in the record. */
export interface NpcGoal {
  motivation: DoranMotivation;
  target: string;
  /**
   * Brief 53 — short player-facing Ask-chip topic (`Ask {name} about {topic}`).
   * Never a first-person want line or a motive-strip fragment.
   */
  topic?: string;
}
/**
 * SRD 5.2.1 glossary Attitude (Friendly / Indifferent / Hostile).
 * Influence Willing/Hesitant/Unwilling reads the goal; attitude sets Advantage (TT-C2).
 */
export type NpcAttitude = 'friendly' | 'indifferent' | 'hostile';
/** A generated person's sheet. A part the place filter left no pick for is blank, never invented. */
export interface NpcSheet {
  job: string;
  motive: string;
  fear: string;
  speech: string;
  secret: string;
  place: string;
  /** OPT-3 agenda fields (same once-set rule as NpcMemory; promoted onto the memory record). */
  goal?: NpcGoal;
  need?: string;
  offer?: string;
  attitude?: NpcAttitude;
  traits?: string[];
  speechRegister?: string;
}
/** How someone is now toward the player — moved only by an engine-recorded event; the sheet never changes. */
export interface NpcStance {
  now: 'grateful' | 'warm' | 'wary' | 'afraid' | 'hostile';
  /** Why, in words the writer can use: "Jax freed them from the cell". */
  cause: string;
  turn: number;
  /** Event ids already applied; the same event never applies twice. */
  events: string[];
}

/** M5 — Big-Five + honesty/pride/greed scores (5..95). */
export interface NpcPersonaTraits {
  openness: number;
  conscientiousness: number;
  extraversion: number;
  agreeableness: number;
  neuroticism: number;
  honesty: number;
  pride: number;
  greed: number;
}

/** M5 — relationship to the player (−100..100 each). */
export interface NpcPersonaRel {
  trust: number;
  fondness: number;
  fear: number;
}

/** M5 — one tagged history event on a person. */
export interface NpcPersonaHistoryEvent {
  turn: number;
  tag: string;
  cause: string;
  deltas: Record<string, string>;
  after: NpcPersonaRel;
}

/**
 * M5 — full per-person personality. Traits seed once; relationship + history move on events.
 * Personality maths never invent suicidal ideation or permanent death.
 */
export interface NpcPersona {
  traits: NpcPersonaTraits;
  /** Seed snapshot (for recovery baselines). */
  traits0: NpcPersonaTraits;
  rel: NpcPersonaRel;
  history: NpcPersonaHistoryEvent[];
}
/** Location sheet — spatial facts for the current zone. */
export type MapScale = 'district' | 'street' | 'interior' | 'dungeon';
export interface LocationInteractable {
  id: string;
  name: string;
  state: string;
  kind?: 'chest' | 'door' | 'hazard' | 'secret' | 'prop';
  /** Player-visible; hidden loot/trap truth lives on MapNode.hidden. */
  revealed?: boolean;
  lootableId?: string;
}
export interface LocationExit {
  id: string;
  label: string;
  locked?: boolean;
  keyItem?: string;
}
/** q50e — exit source id (sheet `ex.id`, or the hub/place id) plus the place label. */
export interface PlaceExitRow {
  id: string;
  label: string;
}
export interface LocationSheet {
  name: string;
  climate?: string;
  timeOfDay?: string;
  /** Dungeon/site danger T1–T4 — single authority for System/journal (not map scale). */
  dangerTier?: MapTier;
  /**
   * Simulationist zone threat (vs player level). Prefer this over GameState.threatTier
   * when the sheet knows the zone; falls back to dangerTier / GameState.threatTier in prompts.
   */
  threatTier?: number;
  /** Which map view this place uses. */
  mapScale?: MapScale;
  interactables: LocationInteractable[];
  exits: LocationExit[];
  presentNpcIds: string[];
}
/** Per-tier dry-chest counts for Epic+ pity (Pack 1). */
export interface LootPityState {
  byTier: Partial<Record<1 | 2 | 3 | 4, number>>;
}
/** 28j — anti-circling memory (engine): stale loiter families per place, last progress turn, previous place, nudges, visits. */
export interface CirclingMemory {
  /** place key → action family → last turn it was tried with no new result. */
  stale: Record<string, Record<string, number>>;
  lastProgressTurn: number;
  lastLocation?: string;
  prevPlace?: string;
  /** Turn of the last arrival that ended a road trip (prevPlace was left on an earlier turn). */
  tripArrivalTurn?: number;
  nudgedTurn?: number;
  /** 28l — last nudge line and the next source to try (sources rotate). */
  lastNudge?: string;
  nudgeCursor?: number;
  /** 28x - every nudge line already fired this save (never fired again unchanged). */
  firedNudges?: string[];
  visits?: Record<string, number>;
  /** 28o — place key → exact action label → last turn it was tried there with no progress. */
  tried?: Record<string, Record<string, number>>;
  /** 28o — last places arrived at, newest last (yo-yo demote beyond the previous place). */
  recentPlaces?: string[];
  /** 28o — action families of the last turns, newest last. */
  recentFamilies?: string[];
  /** 29y — the turn the engine last committed a change of place (the writer is told whether this turn moved). */
  movedTurn?: number;
  /** The journey leg at the last record (from>to>startedTurn>legsDone): a reroute or new leg on the road is a move. */
  lastLeg?: string;
  /** 29z9j — the turn the player turned back into the place they left within two turns (same scene, not a new arrival). */
  shortReturnTurn?: number;
  /** 29y — the place the run started in (the first circling record). */
  openingPlace?: string;
  /**
   * T10WARDEN2 — last non-progress act+engine-result key (`actResultKey`).
   * Pads that match demote next; free text is never rejected.
   */
  lastDeadActResult?: string;
  /**
   * XP-D1 OPEN4 — meaningful scene key for filler *offer* counts (place/quest/fight/kit/level/NPC;
   * not raw XP). Resets when the key changes.
   */
  fillerOfferSceneKey?: string;
  /** Filler label actionKey → times offered under fillerOfferSceneKey (ranking only; H3). */
  fillerOfferCounts?: Record<string, number>;
}
/** O1-C — compact cleared-interior record (map as walked + item deltas; no foes). */
export interface ClearedSiteRecord {
  map: {
    blueprintId: string;
    dungeonName: string;
    siteName?: string;
    tier: MapTier;
    dangerTier?: MapTier;
    areaLevel?: number;
    currentZLevel: number;
    visitedNodeIds: string[];
    clearedNodeIds: string[];
    nodes: Array<{
      id: string;
      name: string;
      description: string;
      connections: string[];
      tags?: string[];
      isSecret?: boolean;
      coordinates?: { x: number; y: number };
      zLevel?: number;
      footprint?: { w: number; h: number };
      edgeKinds?: Record<string, string>;
      openedLootableIds: string[];
      looseLeft: Array<{ id: string; label: string; inventoryItemId?: string; item?: Item }>;
    }>;
  };
  items: {
    left: Array<{ id: string; nodeId: string; item: Item }>;
    moved: Array<{ id: string; fromNodeId: string; toNodeId: string }>;
    taken: string[];
  };
}
/** Order M — one scene ledger on the place. Engine-written. Current until exit; then condensed. */
export interface SceneLedger {
  openedTurn: number;
  said: string[];
  promises: string[];
  threats: string[];
  clues: string[];
  asked: { q: string; answered: boolean }[];
  present: string[];
  described: { key: string; line: string }[];
  spot: string;
}
/** Order M steps 5–6 — compact Previous slot (pinned only; ≤ ~200 chars in SCENE). */
export interface ScenePrevious {
  label: string;
  promises: string[];
  threats: string[];
  clues: string[];
  asked: { q: string; answered: boolean }[];
  names: string[];
  summary: string;
}
/** Durable Place record (Pack 4/5) — single authority for name + tiers. */
/** D-110 — what a place is for the people it holds. Authored where the record is made; never read from the name. */
export const PLACE_KINDS = ['town', 'inn', 'camp', 'road', 'cell', 'dungeon'] as const;
export type PlaceKind = (typeof PLACE_KINDS)[number];

/** Kinds the writer may give a place it introduces (`newPlaces[].kind`): a place kind, or a place it found shut. */
export const WRITER_CLOSED_PLACE_KINDS = ['closed', 'sealed'] as const;
export const WRITER_PLACE_KINDS = [...PLACE_KINDS, ...WRITER_CLOSED_PLACE_KINDS] as const;
export type WriterClosedPlaceKind = (typeof WRITER_CLOSED_PLACE_KINDS)[number];
export type WriterPlaceKind = (typeof WRITER_PLACE_KINDS)[number];

export interface PlaceRecord {
  id: string;
  name: string;
  loreName?: string;
  aliases?: string[];
  /** D-110 — place kind from authored data (hub bank, road camp). Absent means a settled place (town). */
  kind?: PlaceKind;
  dangerTier?: MapTier;
  /** Durable zone threat when the place registry owns it. */
  threatTier?: number;
  mapScale?: MapScale;
  dungeonRef?: string | null;
  arcSummary?: string;
  arcStatus?: 'open' | 'visited' | 'cleared' | 'closed';
  lastVisitedTurn?: number;
  /** 29e — biome for quest-site fitness */
  biome?: string;
  /** D-147 — ground or landscape of this place, as a journey terrain. Road legs read it for the writer-facing ground. */
  ground?: JourneyTerrain;
  settlementKind?: string;
  regionId?: string;
  /** True if seeded from premade world map (not GM invent). */
  mapCanonical?: boolean;
  allowsDungeon?: boolean;
  /** 27g place card — plain player-facing description, built once on first entry. */
  description?: string;
  /** Aboard a vessel: ship / boat template id, set once the story establishes it (map draws decks). */
  vessel?: string;
  /** 27g place card — plain exit names (the way back plus known hubs), built once on first entry. */
  exits?: string[];
  /** 27g place card — turn the card was built; set means reuse, never rebuild. */
  cardBuiltTurn?: number;
  /**
   * q50-MAP2 — local site's parent hub (settlement). Travel terrain comes from this hub's atlas
   * row; the local site itself is never a new worldAtlas.settlements entry.
   */
  parentHub?: string;
  /** q50-MAP2 — sealed/barred place: exits stay empty on purpose (m15 barred cell). */
  closed?: boolean;
  /** 29z9j — objects seen at this place (the HERE props it had when the player last left it). */
  props?: string[];
  /** Structured room objects parked with the place. */
  roomProps?: PlaceProp[];
  /** 28i — dungeon card: generated once at first entry (rooms, foes, mini-boss, chests, traps, secrets), reused on return. */
  dungeonCard?: ActiveDungeonState;
  /**
   * Order M — engine scene ledger for this place. The dungeon card stays the room store;
   * its current room fills `present` and `clues` here.
   */
  sceneLedger?: SceneLedger;
  /** tt-build-camps — a road camp placed on a route stretch (its rooms, people and loot are its `dungeonCard`). */
  roadCamp?: RoadCampRecord;
  /** 29q — settlement quest cards (two seeded once at creation, plus talk-opened). */
  questCards?: SettlementQuestCard[];
  /** 29q — set once the two seed cards were stamped; never stamp again. */
  questCardsSeeded?: boolean;
  /** D-107 / D-109 — the engine already placed its townsfolk here. */
  townsfolkSeeded?: boolean;
  /** D-136 — the player knows of this place (heard of, mentioned, offered or visited). */
  discovered?: boolean;
  /**
   * D-136 — recorded as known of only: not visited, and not properly on the map.
   * A visit (lastVisitedTurn, or arcStatus visited / cleared) puts it on the map.
   */
  knownOf?: boolean;
  /** D-136 — position in the order places became known, so readers keep the old list order. */
  knownOrder?: number;
  /** D-136 — the exact keys discovery recorded for this place (record id, settlement id, hub id or name). */
  discoveredKeys?: string[];
  /** q72 — compressed summary of the last completed stay at this place. */
  lastVisitSummary?: string;
  /** q72 — turn range of the last completed stay. */
  lastVisitTurns?: { from: number; to: number };
}
export interface SettlementQuestParams {
  who?: string;
  what?: string;
  where?: string;
}
export interface SettlementQuestCard {
  id: string;
  templateId: string;
  label: string;
  params: SettlementQuestParams;
  source: 'seed' | 'talk';
  status: 'open' | 'done';
  offeredTurn: number;
  /** 29s — turn the player picked this card's chip; the card stays open until its stake resolves. */
  takenTurn?: number;
}
export interface TutorialProgress {
  completed: Partial<
    Record<
      | 'awakening'
      | 'lookAround'
      | 'firstThreat'
      | 'stickyFail'
      | 'firstLoot'
      | 'firstQuest'
      | 'firstRest'
      | 'firstBoss',
      boolean
    >
  >;
  firstChestUncommonBiasPending: boolean;
  fullStatusUnlocked: boolean;
  stickyFailScheduled: boolean;
}
export interface TurnSummary {
  id: string;
  turn: number;
  text: string;
  /** Importance score 0-1 (Pack 12 - memory weighting). */
  importance?: number;
  /** Semantic embedding for retrieval (Pack 12 - 384d vector). */
  embedding?: number[];
}
export interface MemoryPin {
  id: string;
  kind: 'auto' | 'player' | 'quest';
  label: string;
  text: string;
  createdTurn: number;
  archived?: boolean;
}
export interface ConsequenceThread {
  id: string;
  text: string;
  createdTurn: number;
  unresolved: boolean;
}
export interface CampaignMemoryState {
  campaignSummary?: string | null;
  personalitySummary?: string | null;
  turnSummaries?: TurnSummary[];
  /** Chapter summaries (20-turn blocks, Pack 12). */
  chapterSummaries?: ChapterSummary[];
  /** Arc summaries (100-turn blocks, Pack 12). */
  arcSummaries?: ArcSummary[];
  pins: MemoryPin[];
  consequences?: ConsequenceThread[];
  lastCampaignSummaryTurn?: number;
  lastTurnSummaryTurn?: number;
  /** Last turn a chapter summary was created (Pack 12). */
  lastChapterSummaryTurn?: number;
}
export interface ChapterSummary {
  id: string;
  turnRange: [number, number];
  keyEvents: string[];
  questProgress: string;
  npcsIntroduced: string[];
  locationsMapped: string[];
  createdTurn: number;
}
export interface ArcSummary {
  id: string;
  turnRange: [number, number];
  summary: string;
  majorMilestones: string[];
  createdTurn: number;
}
/**
 * Speculative GM drafts and pending turn proposals.
 * `proposedState` is the full next snapshot applied on Accept when expectedRevision matches.
 */
/** A GM draft that was generated but not accepted as world truth. */
export interface SpeculativeTake {
  id: string;
  turnPlanned: number;
  expectedRevision: number;
  playerAction: string;
  narrative: string;
  reason: 'resolution-retry-discarded' | 'obligation-retry-discarded' | 'pending-discarded' | 'reroll-discarded';
  createdAt: number;
}
export interface PendingTurnProposal {
  id: string;
  playerAction: string;
  playerEntryId: string;
  narrative: string;
  systemLog: string[];
  choices: string[];
  wardenNotes: string[];
  intentLabel: string;
  deltaSummary: string[];
  comicPanels?: ComicPanel[];
  imagePrompt?: string[] | null;
  turnFrame?: TurnFrameTheme;
  createdAt: number;
  /** Ledger revision this proposal was planned against. */
  expectedRevision?: number;
  /** Full next GameState if accepted (local-only; stripped from cloud if huge). */
  proposedState?: GameState;
}
export type PostLoginBehavior = 'MAIN_MENU' | 'AUTO_RESUME';
export type BgMode = 'static' | 'adaptive' | 'off';
export type ArtStylePreset =
  | 'classic-book'
  | 'sin-city-noir'
  | 'manga-screentone'
  | 'dark-fantasy-mignola'
  | 'cyberpunk-cel'
  | 'western-pulp'
  | 'watercolor-lush'
  | 'euro-ligne-claire'
  | 'manhwa-webtoon'
  | 'ink-wash-sumi';
export type ColorVariant = 'default' | 'monochrome' | 'color';
export type PanelFrequency = 'minimal' | 'balanced' | 'high';
export type PanelBorderIntensity = 'subtle' | 'bold';
/** Paged = traditional multi-panel pages; webtoon = vertical single-column scroll. */
export type ComicLayoutMode = 'paged' | 'webtoon';
/** Panel / page reading order for comic mode. */
export type ComicReadingDirection = 'ltr' | 'rtl';
export const ART_STYLE_PRESETS: Array<{ value: ArtStylePreset; label: string; description: string; keywords: string }> = [
  { value: 'classic-book', label: 'Classic Book Illustration', description: 'Ink & watercolor, one scene (not a picture of a book)', keywords: 'ink-and-watercolor illustration, detailed ink line-art, soft muted watercolor washes, single scene filling the frame' },
  { value: 'sin-city-noir', label: 'Sin City Noir', description: 'Stark B&W with crimson accents', keywords: 'sin city noir, stark black and white, deep inks, crimson red accents, high contrast noir' },
  { value: 'manga-screentone', label: 'Manga / Screentone', description: 'Monochrome ink, speed lines, halftone', keywords: 'manga style, monochrome ink, speed lines, halftone screentone shading, japanese manga aesthetic' },
  { value: 'manhwa-webtoon', label: 'Manhwa / Webtoon Color', description: 'Full-color Korean webtoon look', keywords: 'full color manhwa webtoon, clean digital line art, soft cel shading, vertical scroll comic aesthetic' },
  { value: 'dark-fantasy-mignola', label: 'Dark Fantasy / Mignola', description: 'Blocky shadows, gothic palette', keywords: 'dark fantasy mignola style, heavy blocky shadows, muted gothic palette, comic book noir' },
  { value: 'cyberpunk-cel', label: 'Cyberpunk / Cel-Shaded', description: 'Neon highlights, vector line art', keywords: 'cyberpunk cel-shaded, vibrant neon highlights, crisp vector line art, futuristic aesthetic' },
  { value: 'western-pulp', label: 'Western Pulp', description: 'Bold 80s American comic inks', keywords: 'western pulp comic book, bold ink outlines, saturated primary colors, dynamic action poses, classic american comics' },
  { value: 'watercolor-lush', label: 'Lush Watercolor', description: 'Painterly washes, soft edges', keywords: 'lush watercolor comic illustration, soft wet-on-wet washes, delicate ink underdrawing, atmospheric color' },
  { value: 'euro-ligne-claire', label: 'Ligne Claire', description: 'Clear-line European bande dessinée', keywords: 'ligne claire, clear line european comic, even ink contours, flat clean colors, bande dessinee aesthetic' },
  { value: 'ink-wash-sumi', label: 'Sumi Ink Wash', description: 'East Asian brush & wash', keywords: 'sumi-e ink wash, expressive brush strokes, misty negative space, east asian ink painting comic aesthetic' },
];
/** ACC-1: accessibility fields live in AccessibilitySettings (accessibility.ts). */
export interface Settings extends AccessibilitySettings {
  ttsEnabled: boolean;
  /** Browser speechSynthesis voiceURI. Empty = auto (en-US / en-GB / first English). */
  ttsVoiceURI: string;
  sttEnabled: boolean;
  diceAnimation: DiceAnimationMode;
  /**
   * VR1-c — Show roll hints (default on for new players).
   * Off hides beginner check hints and the "?" help toggle; result lines still show.
   */
  showRollHints: boolean;
  contentMode: ContentMode;
  /** Wellbeing check-ins for repeated heavy moments (F1 / F5); off only pauses those. Default on. */
  wellbeingCheckIns?: boolean;
  kidModeLocked: boolean;
  contentPin: string | null;
  /** Pack 7 base rating. Kid Mode forces pg13 behavior. */
  maturityTier: 'pg13' | 'mature';
  sexualContent: boolean;
  substanceUse: boolean;
  darkThemes: 'none' | 'implied' | 'explored';
  /**
   * Website only: player opted into Bring Your Own Key (own text/image APIs).
   * Requires byokDisclaimerAccepted. Ignored on store builds and Kid Mode.
   */
  byokModeEnabled: boolean;
  /** Player accepted the BYOK responsibility disclaimer. */
  byokDisclaimerAccepted: boolean;
  /**
   * When true, rating rewrites pause for diegetic confirm ("System interprets…").
   * When false, rewrite applies automatically with a System note.
   */
  confirmContentRewrites: boolean;
  /** Legacy unused slot — text keys live on openrouterApiKey. Kept so old saves merge cleanly. */
  geminiApiKey: string;
  /** Admin BYOK OpenRouter (or compatible) text key. Required on Admin — no hosted fallback. */
  openrouterApiKey: string;
  /** Admin BYOK Flux / BFL image key. Used when imageProvider is `flux-direct`. */
  fluxApiKey: string;
  aiProvider: AiProvider;
  customModelId: string;
  baseUrl: string;
  /**
   * Image backend:
   * - `flux` = Flux via OpenRouter (current launch path; same tier model map as direct)
   * - `flux-direct` = BFL api.bfl.ai (later; needs fluxApiKey)
   * - `custom` = self-host OpenAI-compat / A1111 / Comfy
   * - `gemini` = legacy alias → OpenRouter Flux path
   */
  imageProvider: 'flux' | 'flux-direct' | 'gemini' | 'custom';
  imageBaseUrl: string;
  imageApiKey: string;
  imageEndpointType: 'openai' | 'automatic1111' | 'comfyui';
  imageModel: string;
  /**
   * Account subscription tier (free / mid / high).
   * Local until billing; drives writer model + capacity caps.
   */
  subscriptionTier: 'free' | 'mid' | 'high' | 'admin';
  /** Pluggable video-generation backend for loot_video moments. 'none' until a provider is configured. */
  videoProvider: 'none' | 'custom';
  videoBaseUrl: string;
  videoApiKey: string;
  videoModel: string;
  postLoginBehavior: PostLoginBehavior;
  visualMode: 'comic' | 'classic';
  /**
   * Classic Text mode only: when true, generate clean splash art for memorable
   * moments (opening, death, and the first dungeon’s final boss auto; other
   * book-worthy beats are tap-yes). Off until the player opts in. Routine panels stay off.
   */
  classicMemorableImages: boolean;
  /** Comic mode page packing vs vertical webtoon scroll. Locked for active sessions. */
  comicLayout: ComicLayoutMode;
  /** Comic reading order (LTR Western / RTL manga). Locked for active sessions. */
  comicReadingDirection: ComicReadingDirection;
  bgMode: BgMode;
  bgOpacity: number;
  artStylePreset: ArtStylePreset;
  colorVariant: ColorVariant;
  /** Active UI theme cosmetic id (e.g. theme.neon-protocol). */
  uiThemeId: string;
  /** Active font pack id. */
  fontPackId: string;
  /** Active dice cosmetic id. */
  diceCosmeticId: string;
  /** Active TTS voice pack id (when premium voices ship). */
  voicePackId: string;
  /** Active turn-frame cosmetic id. */
  turnFrameCosmeticId: string;
  /** Active System window style: system.cold-registrar, a bundle that includes it, or empty for the theme look (D-151). */
  systemWindowCosmeticId?: string;
  panelFrequency: PanelFrequency;
  halftoneOverlay: boolean;
  sfxPopups: boolean;
  speechBubbles: boolean;
  panelBorderIntensity: PanelBorderIntensity;
  gmStrictness: GmStrictness;
  statDisplayMode: StatDisplayMode;
  statVerbosity: StatVerbosity;
  statFrequency: StatFrequency;
  perspective: NarrativePerspective;
  /** 28n — 1 once stored settings moved off the old second-person default. */
  perspectiveDefaultRev?: number;
  /** GM/System narrative voice profile (prompt tone). Separate from TTS cosmetics. */
  gmVoiceProfileId?: import('./gmVoiceProfile.ts').GmVoiceProfileId;
  violenceLevel: ViolenceLevel;
  cursingLevel: CursingLevel;
  /** 29z9k — writer reading level. `child` only while Kid Mode is on (Kid Mode owns it). */
  readingLevel?: ReadingLevel;
  romanceSubplots: boolean;
  haremContent: boolean;
  statScreensEnabled: boolean;
  /** Tabletop chat formatting (boxed read-aloud). Saved as `dndMode`. */
  dndMode: boolean;
  mapTriggerMode: MapTriggerMode;
  fogRevealThreshold: FogRevealThreshold;
  combatFrequency: number;
  /**
   * Combat pacing for turn economy (all engine modes):
   * - `full` = round-by-round player control (more turns)
   * - `auto` = Auto Fight resolves encounters in ~1–2 turns
   */
  combatResolveMode: 'full' | 'auto';
  socialRoleplay: number;
  worldBuilding: number;
  strictEncumbrance: boolean;
  /**
   * When true (default), AI turns are proposed for Accept / Edit / Reroll
   * before World State Ledger commits.
   */
  requireTurnConfirm: boolean;
  secretDeathSaves: boolean;
  cleaveMechanics: boolean;
  flankingAdvantage: boolean;
  /** Tabletop table rules (Campaign settings); read through houseRulesFromSettings. */
  ttRulesVersion?: TabletopRulesVersion;
  ttStatMethod?: HouseRules['statMethod'];
  ttStartingLevel?: number;
  ttProgression?: HouseRules['progression'];
  ttDiceVisibility?: HouseRules['diceVisibility'];
  ttEncounterDifficulty?: EncounterDifficulty;
  ttSoloScaling?: boolean;
  ttSidekick?: HouseRules['sidekick'];
  ttDeathRule?: HouseRules['deathRule'];
  ttRestVariant?: HouseRules['restVariant'];
  /** Tabletop weight rule; when absent, Strict Encumbrance on means 'capacity'. */
  ttEncumbrance?: HouseRules['encumbrance'];
  ttCritRule?: CritRule;
  ttHeroicInspiration?: boolean;
  ttTravelPace?: HouseRules['travelPace'];
  /** T10PUSH — max chips at a tabletop choice point (2–6, default 3). */
  ttChoiceCountLimit?: number;
  /** T10RECAP — hours away before welcome-back card (default 6; house-rules menu later). */
  recapAfterHours?: number;
  /** When true, skip post-commit sentence reveal and show full GM prose immediately. */
  preferFullResponse?: boolean;
  /**
   * When true, show Pack 12 opening quick-response chip banks (name/look/kit/location).
   * Default false — free-text opening; player types in the box.
   */
  fastSetupChips?: boolean;
  /**
   * When true, show the player's own typed lines in the story feed.
   * Default false (hidden) — toggle lives in Settings → Narrative.
   */
  showPlayerLines?: boolean;
}
export const DEFAULT_TURN_FRAME: TurnFrameTheme = {
  icon: '🎲',
  accentColor: 'cyan-400',
  frameStyle: 'minimal-holo',
};
export interface GoogleUser {
  /** Supabase auth user id — quote this as Support ID when emailing support. */
  id?: string;
  credential: string;
  name?: string;
  email?: string;
  picture?: string;
  birthDate?: string;
  isGuest?: boolean;
}
export const RARITY_COLORS: Record<Rarity, string> = {
  Common: '#9ca3af',
  Uncommon: '#22c55e',
  Rare: '#3b82f6',
  Epic: '#a855f7',
  Legendary: '#f59e0b',
};
export type ProfessionType =
  | 'Blacksmithing'
  | 'Tailoring'
  | 'Enchanting'
  | 'Leatherworking'
  | 'Engineering'
  | 'Herbalism'
  | 'Skinning'
  | 'Mining';
export interface ProfessionSkill {
  type: ProfessionType;
  level: number;
  maxLevel: number;
}
export interface SalvageRequirement {
  profession: ProfessionType;
  minLevel: number;
  reason: string;
}
