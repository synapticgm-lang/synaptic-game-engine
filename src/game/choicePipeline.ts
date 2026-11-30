import type { GameState, LoreCard, Settings } from './types';
import { extractChoiceLines, stripChoiceList, looksLikeChoiceOffer } from './parser';
import { playerFacingLocation } from './locationName';
import { pinnedModel } from './modelIds';
import {
  fallbackSuggestionForState,
  isLockedProgressionChoice,
  isSuggestionValidForState,
} from './suggestionValidation';
import { logger } from './logger';
import { getTierDefinition } from './subscriptionTiers';
import { applyStanceDensity, classifyPath, classifyStance, isCombatLockedTurn, stanceFallbacks } from './stanceDensity';
import { outdoorHubTravelChoices } from './outdoorHubs';
import { atMappedHubAfterOpening, hubArrivalChoicePads } from './hubEncounters';
import { settlementQuestCardChoices } from './settlementQuestCards';
import { isAtmospherePlaceName, resumeMainTravelChoice, travelChipTarget } from './questPlay';
import { isAloneArrivalOpening } from './openingEstablishment';
import { isInteriorMap } from './placeAuthority';
import { graphExitPads, isCameraRelativePad, listInteriorExitsFromHere } from './mapEngine';
import {
  closedUniverseFallbacks,
  excludedPadFamilies,
  isExcludedPadLabel,
  sealPadUniverse,
} from './padUniverse';
import { isClosedScenePersonPad } from './closedScenePerson';
import { isObjectPersonPad, ledgerSlotPeople } from './slotGlue';
import { isLastKillTalkPad, matchesLastKillName } from './combatAuthority';
import { isMetNpc, presentNpcRecords } from './npcRecords';
import { spineEngineChipLabels } from './pyoaSpine';
import { enumerateLegalEdges as enumerateBeatEdges, edgesToChoiceLabels as beatEdgeLabels } from './choiceEdge';
import { enumerateLegalEdges as enumerateGraphEdges, edgesToChoiceLabels as graphEdgeLabels } from './graphChoices';
import { PlayerIntent, inferIntent } from './intentEnums';
import { compileChoices } from './choiceCompiler';
import { dungeonCardChoices } from './dungeonCard';
import { openingOfferPads } from './openingEstablishment';
import { storyRpgDecisionChip } from './storyRpgProgress';
import { tabletopStepChip } from './tabletopQuestProgress';
import { shopChips } from './shopChips';
import { inspirationRerollPads } from './rules/houseRules';
import { originPad } from './rules/rpgOrigin';
import { isJourneyStepLine, isJourneyUnderway, journeyPads } from './travelJourney';
import { travelEngineChip } from './rules/travelDay';
import { checkForAction, type CheckSpec } from './checkMath';
import { isDying } from './tabletop/roundFight';
import { roundCombatChips, roundFightEngineAction } from './tabletop/combatChips';
import { firstFightChoiceSet } from './rules/firstFightChoice';
import { parsePlayerIntent } from './intentParser';
import {
  allocateAffordanceSlots,
  affordancesCoverGenerics,
  collectSceneAffordances,
  FREE_INPUT_DO,
  FREE_INPUT_SAY,
  isFreeInputChip,
  stampRecentOfferedActions,
} from './sceneAffordances';
import {
  actionFamily,
  fillerOfferExhausted,
  fillerOfferPlaceKey,
  fillerSceneKey,
  isFillerNoProgressChip,
  isGatherChip,
  isHuntChip,
  isSeekFightChip,
} from './choiceRanking';
import { finalSceneOptions, sceneOptionCount } from './finalOptions';

/**
 * Brief 47 — Ask/Talk pads bind from typed entity/action ids or CAST-built labels.
 * No verb-list / phrase scan over labels (HISTORY H2): "Press the attack" must not be treated as talk.
 * Returns null = not a talk chip (leave alone); 'drop' = talk-shaped but unbound / absent CAST.
 */
export function resolveAskTalkChip(
  label: string,
  state: GameState,
  opts?: { entityId?: string | null; actionId?: string | null },
): { label: string; entityId: string } | 'drop' | null {
  const raw = (label ?? '').replace(/\s+/g, ' ').trim();
  if (!raw) return null;
  const present = presentNpcRecords(state)
    .filter(isMetNpc)
    .filter((r) => !matchesLastKillName(r.npcName, state.sceneFacts?.lastKill));
  const idOf = (r: (typeof present)[number]) => (r.npcId || `npc:${r.npcName}`).trim();

  const typedPersonId = (rawId?: string | null): string | null => {
    const id = (rawId ?? '').trim();
    if (!id) return null;
    if (id.startsWith('npc:') || id.startsWith('foe:')) return id;
    if (id.startsWith('person:')) {
      const body = id
        .replace(/^person:/, '')
        .replace(/:(?:talk|agenda|insight|skill|system|standing|contact)$/i, '');
      if (body.startsWith('npc:') || body.startsWith('foe:')) return body;
      return body ? `npc:${body}` : null;
    }
    return null;
  };

  const fromTyped = typedPersonId(opts?.entityId) ?? typedPersonId(opts?.actionId);
  if (fromTyped) {
    const who = fromTyped.replace(/^(?:npc|foe):/, '');
    const hit = present.find(
      (r) => idOf(r) === fromTyped || r.npcName.toLowerCase() === who.toLowerCase(),
    );
    if (!hit) return 'drop';
    return { label: raw, entityId: idOf(hit) };
  }

  // Match label against CAST-built templates (data → label), not an English verb list.
  for (const r of present) {
    const name = r.npcName;
    const templates = [`Ask ${name} what they want`, `Talk to ${name}`];
    if (templates.some((t) => t.toLowerCase() === raw.toLowerCase())) {
      return { label: raw, entityId: idOf(r) };
    }
  }

  // Exact nameless product still emitted by older compilers (brief acceptance names this chip).
  if (raw.toLowerCase() === 'ask what they want') {
    if (present.length !== 1) return 'drop';
    const only = present[0]!;
    return { label: `Ask ${only.npcName} what they want`, entityId: idOf(only) };
  }

  return null;
}

/**
 * 4-tier narrative pipeline (authoritative ordering for choice generation):
 *   T1 Ground-truth state  — inventory, gold, companions, location, encounter
 *   T2 Info / lore cards   — active matched lore cards only
 *   T3 Turn story prose    — the GM narrative just produced (must ground every option)
 *   T4 Macro scene         — recent log window / active phase
 *
 * The choice tier (post-narrative) may ONLY propose actions supported by T1–T3.
 */

/** Environmental / crisis events that must appear in the story prose before a choice may reference them. */
const ENVIRONMENTAL_EVENT_RULES: { label: string; choiceRe: RegExp; narrativeKeys: RegExp }[] = [
  {
    label: 'tremor/quake',
    choiceRe: /\b(tremor|tremors|quake|earthquake|aftershock|shudder(?:ing)?\s+ground|ground\s+shak)/i,
    narrativeKeys: /\b(tremor|tremors|quake|earthquake|aftershock|shudder|shaking|rumble|ground\s+(?:shook|shakes|trembles))\b/i,
  },
  {
    label: 'alarm/siren',
    choiceRe: /\b(alarm|alarms|siren|sirens|klaxon|red\s*alert|security\s+alert)\b/i,
    narrativeKeys: /\b(alarm|alarms|siren|sirens|klaxon|red\s*alert|security\s+alert|warning\s+bell)\b/i,
  },
  {
    label: 'explosion/blast',
    choiceRe: /\b(explosion|explode|blast|detonation|bomb\s+goes?\s+off)\b/i,
    narrativeKeys: /\b(explosion|explode[ds]?|blast|detonation|boom)\b/i,
  },
  {
    label: 'collapse/cave-in',
    choiceRe: /\b(cave[- ]?in|collapse|collapsing|ceiling\s+cracks?|roof\s+falls?)\b/i,
    narrativeKeys: /\b(cave[- ]?in|collaps(?:e|ed|ing)|ceiling\s+crack|roof\s+fall|rubble)\b/i,
  },
  {
    label: 'flood',
    choiceRe: /\b(flood|flooding|water\s+rising|rising\s+water)\b/i,
    narrativeKeys: /\b(flood|flooding|water\s+(?:ris(?:e|es|ing)|pours?|rushes?))\b/i,
  },
  {
    label: 'fire outbreak',
    choiceRe: /\b(flee\s+the\s+fire|escape\s+the\s+fire|put\s+out\s+the\s+fire|burning\s+building)\b/i,
    narrativeKeys: /\b(fire|flames?|burning|inferno|blaze)\b/i,
  },
  {
    label: 'blackout',
    choiceRe: /\b(blackout|lights?\s+go\s+out|power\s+fail|in\s+the\s+dark)\b/i,
    narrativeKeys: /\b(blackout|lights?\s+(?:go|went|flicker)|power\s+fail|darkness\s+falls|plunge(?:d)?\s+into\s+dark)\b/i,
  },
  {
    label: 'raid/ambush signal',
    choiceRe: /\b(war\s*horn|raid\s+horn|ambush\s+signal|battle\s+horn)\b/i,
    narrativeKeys: /\b(war\s*horn|raid\s+horn|ambush|battle\s+horn|horns?\s+sound)\b/i,
  },
  {
    label: 'creature/threat reaction',
    choiceRe: /\b(hide\s+from|sneak\s+(?:past|away\s+from|around)|flee\s+(?:the|from)|retreat\s+from|ambush\s+the|stalk\s+the|creature|beast|monster|mutated|feline|goblin|predator)\b/i,
    narrativeKeys: /\b(creature|enemy|beast|monster|figure|silhouette|threat|hostile|mutated|feline|goblin|predator|adversary|foe|attacker|stalk|lurk|growl|snarl)\b/i,
  },
  {
    label: 'distant commotion',
    choiceRe: /\b(distant (?:shouting|screams?|gunfire)|three\s+blocks?|\d+\s+blocks?\s+(?:east|west|north|south)|down the (?:street|road) )\b/i,
    narrativeKeys: /\b(shout|scream|blocks?|commotion|distant|gunfire)\b/i,
  },
];

const PLOT_JUMP_PATTERNS: RegExp[] = [
  /\b(?:travel|journey|sail|fly|teleport|portal)\s+to\s+(?:the\s+)?[A-Z][\w'\-]+/i,
  /\b(?:leave|abandon)\s+(?:the\s+)?(?:town|city|kingdom|realm|world)\b/i,
  /\b(?:start|begin)\s+(?:a\s+)?(?:new\s+)?(?:quest|campaign|adventure)\b/i,
];

/** Strip choice lists / tags so grounding checks use prose facts only. */
export function normalizeStoryCorpus(gmText: string): string {
  let prose = stripChoiceList(gmText);
  prose = prose
    .replace(/<system-log>[\s\S]*?<\/system-log>/gi, ' ')
    .replace(/<panel>[\s\S]*?<\/panel>/gi, (block) => {
      const narratives = [...block.matchAll(/<narrative>([\s\S]*?)<\/narrative>/gi)].map((m) => m[1]);
      return narratives.join(' ');
    })
    .replace(/<[^>]+>/g, ' ')
    .replace(/\[[^\]]+\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return prose;
}

/** Strip habit/Fate decorative prefixes before grounding checks. */
export function stripChoiceDecorators(choice: string): string {
  return choice.replace(/^[\s✨🎲⭐️•\-–—]+/u, '').trim();
}

/** Strip stray "What do you do?" glued onto button labels; fix article mash. */
export function sanitizeChoiceLabel(choice: string): string {
  return stripChoiceDecorators(choice)
    .replace(/\s*[—–-]\s*what do you do\??\s*$/i, '')
    .replace(/\s+what do you do\??\s*$/i, '')
    .replace(/^\s*what do you do\??\s*$/i, '')
    .replace(/\byour the\b/gi, 'the')
    .replace(/\bthe the\b/gi, 'the')
    .replace(/\byour a\b/gi, 'a')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Broken English / unresolved scrub placeholders that must never be offered.
 * Allows natural "ask them" / "follow them" when "them" is a real pronoun object.
 */
export function isBrokenChoiceLabel(choice: string): boolean {
  const c = choice.trim();
  if (!c) return true;
  if (/\bthis place\b/i.test(c)) return true;
  if (/\bCheck your the\b|\byour the\b|\bthe the\b/i.test(c)) return true;
  if (/\bthe merchant,?\s+(dark|opaque|flour|berries|junk)\b/i.test(c)) return true;
  if (/\b(presence of them|open them|assume is them|rumored them|cluster of them|surfaces of them|two them|a few them)\b/i.test(c)) {
    return true;
  }
  // Orphan "them" as a noun (not "ask/tell/join/follow/help/warn them").
  if (/\bthem\b/i.test(c) && !/\b(?:ask|tell|join|follow|help|warn|thank|stop|ignore|watch|leave)\s+them\b/i.test(c)) {
    return true;
  }
  return false;
}

/** Alone arrival or empty-ruin prose — no crowd / voices / speaker inventions. */
export function isAloneOrEmptyScene(state: GameState, storyProse = ''): boolean {
  // Act-4: mapped outdoor hubs after opening allow city/yard presence (banked contacts).
  if (atMappedHubAfterOpening(state)) return false;
  if (isAloneArrivalOpening(state)) return true;
  if (state.openingEstablishment?.aloneArrival === true) return true;
  const hay = `${storyProse}\n${state.currentLocation ?? ''}`.toLowerCase();
  if (/\b(nobody|no one|alone|empty|only (?:your|my) (?:own )?footprints|nothing moves)\b/i.test(hay)) {
    if (!/\b(crowd|people (?:are|were|shout)|he says|she says|they say|voices?\s+outside)\b/i.test(hay)) {
      return true;
    }
  }
  return false;
}

/** Detect if the player is examining a UI element (System panel, interface, overlay, screen). */
export function isUIExaminationContext(storyProse: string): boolean {
  const lower = storyProse.toLowerCase();
  // Check for UI/panel keywords
  const hasUIKeyword = /\b(panel|interface|system (?:window|screen|overlay|display)|overlay|hud|status (?:screen|window|panel)|blue (?:panel|window|screen)|holographic|display)\b/i.test(lower);
  if (!hasUIKeyword) return false;
  
  // Check for examination verbs
  const hasExamineVerb = /\b(examin|inspect|observ|look(?:ing)? at|read(?:ing)?|stud(?:y|ying)|focus(?:ing)? on|glance(?:d)? at)\b/i.test(lower);
  
  // Strong signal: "the panel" or "the system" + examination
  const strongSignal = /\b(?:the|a|an) (?:panel|interface|system|overlay|display|screen)\b/i.test(lower) && hasExamineVerb;
  
  return strongSignal || (hasUIKeyword && hasExamineVerb);
}

const ALONE_FORBIDDEN_CHOICE =
  /\b(crowd|bystander|onlookers?|handlers?|voices?\s+(?:outside|beyond)|call out to (?:the )?(?:voices?|crowd|people)|inspect (?:the )?(?:speaker|emblem)|someone (?:nearby|listening|watching)|ask (?:the )?(?:crowd|people|locals)|people who saw|saw you arrive|you(?:'re| are) not alone)\b/i;

/** Choices that invent social presence on an empty/alone beat. */
export function inventsPresenceOnEmptyScene(
  choice: string,
  state: GameState,
  storyProse = ''
): boolean {
  if (!isAloneOrEmptyScene(state, storyProse)) return false;
  const cleaned = sanitizeChoiceLabel(choice);
  if (!ALONE_FORBIDDEN_CHOICE.test(cleaned)) return false;
  // Allow if the turn prose actually established that presence.
  if (ALONE_FORBIDDEN_CHOICE.test(storyProse)) return false;
  return true;
}

function loreCorpus(cards: LoreCard[]): string {
  return cards
    .map((c) => `${c.name} ${c.summary} ${(c.keywords ?? []).join(' ')}`)
    .join(' ')
    .toLowerCase();
}

export function environmentalEventViolations(choice: string, storyProse: string): string[] {
  const violations: string[] = [];
  for (const rule of ENVIRONMENTAL_EVENT_RULES) {
    if (rule.choiceRe.test(choice) && !rule.narrativeKeys.test(storyProse)) {
      violations.push(rule.label);
    }
  }
  return violations;
}

const THREAT_IN_PROSE =
  /\b(creature|enemy|beast|monster|figure|silhouette|threat|hostile|mutated|feline|goblin|predator|adversary|foe|attacker|stalk|lurk|growl|snarl|bandit|raider|assassin|wolf|undead|skeleton|zombie|orc|troll|demon|dragon|spider|serpent|guard\s+dog)\b/i;

/** Combat / threat-reaction choices need turn prose OR an active encounter. */
export function threatChoiceWithoutSetup(
  choice: string,
  storyProse: string,
  state: GameState
): boolean {
  const cleaned = stripChoiceDecorators(choice);
  // XP-D1 OPEN5 — engine drought / hunt pads are not "react to a visible foe" chips.
  // OPEN4 injected "Look for a fight" in rankChoices, then liveChips dropped it here
  // because \bfight\b matched with no threat in prose (open4 T50 Seek Fight offered 0).
  if (/^look for a fight$/i.test(cleaned)) return false;
  if (/^hunt the (?:wildlife nearby|animal)\b/i.test(cleaned)) return false;
  const isThreatReact =
    /\b(hide|sneak|ambush|creature|beast|monster|feline|goblin|retreat\s+from|flee\s+(?:the|from)|edge\s+toward.+cover|keep(?:ing)?\s+eyes?\s+on\s+the\s+(?:silhouette|figure|creature)|attack|fight|engage(?:\s+the)?|take\s+cover|draw\s+(?:your\s+)?weapon|charge(?:\s+the)?|strike\s+the|kill\s+the|nearest\s+enemy)\b/i.test(
      cleaned
    );
  if (!isThreatReact) return false;
  if (state.activeEncounter) return false;
  return !THREAT_IN_PROSE.test(storyProse);
}

function enemyIsDead(storyProse: string, state: GameState): boolean {
  if (state.activeEncounter && state.activeEncounter.hp <= 0) return true;
  if (!state.activeEncounter && /\b(collapsed|dead|corpse|lifeless|final hiss|ichor)\b/i.test(storyProse)) {
    return true;
  }
  return false;
}

export function fightChoiceAfterEnemyDead(
  choice: string,
  storyProse: string,
  state: GameState
): boolean {
  if (!enemyIsDead(storyProse, state)) return false;
  return /\b(lunge|strike|attack|fight|engage|maintain distance|active threat|draw (?:your )?weapon)\b/i.test(
    choice
  );
}

export function lootChoiceAfterHarvest(choice: string, state: GameState): boolean {
  if (!/\b(loot|inspect (?:the )?(?:body|corpse|hatchling)|usable materials|harvest)\b/i.test(choice)) {
    return false;
  }
  return (state.inventory ?? []).some((i) => /fang|ichor|carapace|trophy/i.test(i.name));
}

export function exploreStubInCombat(choice: string, state: GameState): boolean {
  if (!state.activeEncounter || state.activeEncounter.hp <= 0) return false;
  return /^(wait and listen|read the system panel|focus on the active threat|examine the immediate)\b/i.test(
    choice.trim()
  );
}

/** Observe/scan-the-enemy style options also need a present threat. */
export function observeThreatWithoutSetup(
  choice: string,
  storyProse: string,
  state: GameState
): boolean {
  const cleaned = stripChoiceDecorators(choice);
  const observesThreat =
    /\b(assess|observe|scan|watch|study|inspect)\b.{0,40}\b(enemy|enemies|threat|creature|beast|monster|foe|hostile|silhouette|figure)\b/i.test(
      cleaned
    ) || /\b(enemy|threat|creature)\b.{0,24}\b(assess|observe|scan|watch)\b/i.test(cleaned);
  if (!observesThreat) return false;
  if (state.activeEncounter) return false;
  return !THREAT_IN_PROSE.test(storyProse);
}

/**
 * Facts established BEFORE this GM reply — used so choices cannot invent NPCs/places
 * that only appear in the same turn's hallucinated prose.
 */
export function priorEstablishedProse(state: GameState, loreCards: LoreCard[] = []): string {
  const parts: string[] = [];
  if (state.currentLocation) parts.push(state.currentLocation);
  if (state.locationSheet?.name) parts.push(state.locationSheet.name);
  for (const it of state.locationSheet?.interactables ?? []) {
    if (it.name) parts.push(it.name);
  }
  for (const exit of state.locationSheet?.exits ?? []) {
    if (exit.label) parts.push(exit.label);
  }
  for (const f of (state.timeline ?? []).slice(-16)) parts.push(f.text);
  for (const c of loreCards) {
    if (c.revealed === true || (c.lastSeenTurn ?? 0) > 0) {
      parts.push(`${c.name} ${c.summary ?? ''}`);
    }
  }
  for (const entry of (state.log ?? []).slice(-6)) {
    if (entry.role === 'gm' || entry.role === 'player') {
      parts.push(stripChoiceList(entry.content).slice(0, 600));
    }
  }
  return parts.join('\n');
}

export function isChoiceGroundedInTurn(
  choice: string,
  storyProse: string,
  state: GameState,
  loreCards: LoreCard[] = []
): boolean {
  const cleaned = sanitizeChoiceLabel(choice);
  if (!cleaned) return false;
  // Named people/places/objects: prior ledger only (not this turn's invented prose).
  // Threat/environment checks below still use current turn prose.
  const established = priorEstablishedProse(state, loreCards);
  // Objects in THIS turn's prose may ground a choice; objects only in prior log/player
  // wording are not enough to invent a tire iron or a van the story never showed.
  if (!isSuggestionValidForState(cleaned, state, `${established}\n${storyProse}`)) return false;
  if (choiceNamesUnnarratedObject(cleaned, storyProse, state)) return false;
  if (inventsPresenceOnEmptyScene(cleaned, state, storyProse)) return false;

  const envHits = environmentalEventViolations(cleaned, storyProse);
  if (envHits.length > 0) return false;
  if (threatChoiceWithoutSetup(cleaned, storyProse, state)) return false;
  if (observeThreatWithoutSetup(cleaned, storyProse, state)) return false;
  if (fightChoiceAfterEnemyDead(cleaned, storyProse, state)) return false;
  if (lootChoiceAfterHarvest(cleaned, state)) return false;
  if (exploreStubInCombat(cleaned, state)) return false;
  // "X dungeon" choices need an active dungeon OR the current turn's story to say so —
  // not just a quest-card spoiler the player hasn't heard yet.
  if (/\bdungeon\b/i.test(cleaned) && !state.activeDungeon && !/\bdungeon\b/i.test(storyProse)) {
    return false;
  }

  for (const re of PLOT_JUMP_PATTERNS) {
    if (re.test(cleaned)) {
      // Allow only if the destination/event words also appear in established facts or lore.
      const tokens = cleaned.toLowerCase().match(/[a-z]{4,}/g) ?? [];
      const lore = loreCorpus(loreCards);
      const hay = `${established} ${lore} ${state.currentLocation ?? ''}`.toLowerCase();
      const grounded = tokens.some((t) => hay.includes(t) && !/^(travel|journey|leave|start|begin|abandon|quest|campaign|adventure|sail|fly|portal|teleport)$/.test(t));
      if (!grounded) return false;
    }
  }

  return true;
}

/** One engine chip: plain label + resolved action; CheckSpec lives here, never in the label string. */
export type EngineChip = {
  label: string;
  action: string;
  kind: ChipKind;
  check?: CheckSpec | null;
  entityId?: string;
  /** LitRPG/RPG cooldown floor restore (OPT1-8); never a skill/difficulty tag. */
  cooldownReturn?: boolean;
  /** q45b-SLOT — move|talk|act|scene. Free-input has none. */
  slotCategory?: import('./sceneAffordances').SlotCategory;
};

/** Which builder made a chip (tt-build-chipcheck): the kind names the resolver that runs it. */
export type ChipKind =
  | 'compiled'
  | 'beat'
  | 'exit'
  | 'hub'
  | 'spine'
  | 'fallback'
  | 'dungeon'
  | 'opening'
  | 'decision'
  | 'quest-step'
  | 'system'
  | 'journey'
  | 'shop'
  | 'inspiration-reroll'
  | 'affordance'
  | 'free-input'
  | 'dying';

let lastEngineChips: { state: GameState; key: string; chips: EngineChip[]; labels: Set<string> } | null = null;

/** Action+target key used to bind a writer/spine label to a builder chip (RC-K1). */
export function engineChipActionKey(label: string): string {
  const t = sanitizeChoiceLabel(label ?? '');
  if (!t) return '';
  const intent = inferIntent(t);
  if (intent === PlayerIntent.INTENT_OTHER) return '';
  // toward/towards before to — otherwise "Travel toward X" yields dest "ward x".
  const dest =
    t.match(/^(?:travel|talk|head|go|walk|return|make for|set out)\s+(?:toward|towards|to|for|into)?\s*(.+)$/i)?.[1]
      ?.toLowerCase()
      .replace(/^(?:the|a|an)\s+/, '')
      .trim() ?? '';
  const targets: string[] = [];
  for (const p of extractChoiceObjectPhrases(t)) targets.push(p.toLowerCase());
  targets.sort();
  const target = dest || targets.join('+');
  return target ? `${intent}|${target}` : `${intent}|`;
}

/**
 * The engine's own chips for this state (RC-K1): every builder pad carries its resolved action.
 * A writer label is offered only when it binds to one of these (same action + target).
 */
export function engineChips(state: GameState, storyProse = ''): EngineChip[] {
  const key = `${state.turn}|${state.log?.length ?? 0}|${storyProse}`;
  if (lastEngineChips?.state === state && lastEngineChips.key === key) return lastEngineChips.chips;
  // q73-DYING: while death saves run, the only builders are the death-save, potion and present-ally chips.
  if (isDying(state)) {
    const dying: EngineChip[] = [];
    const seenDying = new Set<string>();
    for (const raw of roundCombatChips(state) ?? []) {
      const label = sanitizeChoiceLabel(raw);
      if (!label) continue;
      const low = label.toLowerCase();
      if (seenDying.has(low)) continue;
      seenDying.add(low);
      const stabilise = low.startsWith('ask ');
      const potion = low.startsWith('drink');
      const action = potion ? 'dying:potion' : stabilise ? `dying:stabilise:${low}` : 'dying:death-save';
      const check: CheckSpec | null = stabilise
        ? { kind: 'skill', ability: 'WIS', dc: 10, dcShown: true, adv: 'normal' }
        : null;
      dying.push({
        label,
        action,
        kind: 'dying',
        check,
        entityId: stabilise ? label : undefined,
        slotCategory: 'act',
      });
    }
    lastEngineChips = { state, key, chips: dying, labels: seenDying };
    return dying;
  }
  // TRAINLOOP3 — live tabletop fight: roundCombatChips own the pad and must bind as fight:* so
  // applyOptionCooldown's liveFight filter keeps Attack / Use something / Disengage (not empty).
  if (state.engineMode === 'dnd' && state.character?.srd) {
    const enc = state.activeEncounter;
    if (enc && enc.hp > 0 && enc.phase !== 'pending' && enc.phase !== 'terminal') {
      const round = roundCombatChips(state);
      if (round?.length) {
        const fightChips: EngineChip[] = [];
        const seenFight = new Set<string>();
        for (const raw of round) {
          const label = sanitizeChoiceLabel(raw);
          if (!label) continue;
          const low = label.toLowerCase();
          if (seenFight.has(low)) continue;
          seenFight.add(low);
          fightChips.push({
            label,
            action: roundFightEngineAction(state, label),
            kind: 'affordance',
            check: checkForAction(state, parsePlayerIntent(label, state), label),
            entityId: `foe:${(enc.name ?? 'foe').trim()}`,
            slotCategory: 'scene',
          });
        }
        for (const raw of [FREE_INPUT_SAY, FREE_INPUT_DO]) {
          const label = sanitizeChoiceLabel(raw);
          if (!label) continue;
          const low = label.toLowerCase();
          if (seenFight.has(low)) continue;
          seenFight.add(low);
          fightChips.push({
            label,
            action: label === FREE_INPUT_SAY ? 'free-input:say' : 'free-input:do',
            kind: 'free-input',
            check: null,
          });
        }
        lastEngineChips = { state, key, chips: fightChips, labels: seenFight };
        return fightChips;
      }
    }
  }
  // T10TABFIGHT — first L1 tabletop fight gate owns the pad (Back off / Talk / Fight ≤ choiceCountLimit).
  // TRAINLOOP2 — mid-journey: keep journey continue / turn-back / meeting pads bound beside the triad
  // so a parked first-fight threat cannot starve Walk on / Turn back into dead Inspect chips.
  const firstFight = firstFightChoiceSet(state);
  if (firstFight.active && firstFight.options.length) {
    const ffChips: EngineChip[] = [];
    const seenFf = new Set<string>();
    for (const raw of firstFight.options) {
      const label = sanitizeChoiceLabel(raw);
      if (!label) continue;
      const low = label.toLowerCase();
      if (seenFf.has(low)) continue;
      seenFf.add(low);
      ffChips.push({
        label,
        action: `first-fight:${low}`,
        kind: 'system',
        check: null,
        slotCategory: 'act',
      });
    }
    if (isJourneyUnderway(state) && !state.activeEncounter) {
      for (const raw of journeyPads(state)) {
        const label = sanitizeChoiceLabel(raw);
        if (!label) continue;
        const low = label.toLowerCase();
        if (seenFf.has(low)) continue;
        seenFf.add(low);
        ffChips.push({
          label,
          action: engineChipActionKey(label) || `label:${low}`,
          kind: 'journey',
          check: null,
          // Leave slotCategory unset — applyOptionCooldown classifies journey movers;
          // a forced 'move' tag is stripped while travelPadBlocked (pending threat).
        });
      }
    }
    lastEngineChips = { state, key, chips: ffChips, labels: seenFf };
    return ffChips;
  }
  // T10W: origin setup owns the pad until recorded (session-zero; same exclusive shape as dying).
  const originOnly = originPad(state);
  if (originOnly?.length) {
    const originChips: EngineChip[] = [];
    const seenOrigin = new Set<string>();
    for (const raw of originOnly) {
      const label = sanitizeChoiceLabel(raw);
      if (!label) continue;
      const low = label.toLowerCase();
      if (seenOrigin.has(low)) continue;
      seenOrigin.add(low);
      originChips.push({
        label,
        action: engineChipActionKey(label) || `label:${low}`,
        kind: 'system',
        check: null,
        slotCategory: 'act',
      });
    }
    lastEngineChips = { state, key, chips: originChips, labels: seenOrigin };
    return originChips;
  }
  // Setup chips (class / stats / boxes) stay on the System row — not in the scene engine list.
  // Specific builders first, so a label two builders make keeps the kind of the one that resolves it.
  const sources: Array<[ChipKind, string[]]> = [
    ['inspiration-reroll', inspirationRerollPads(state)],
    ['shop', shopChips(state).map((c) => c.label)],
    ['quest-step', [tabletopStepChip(state) ?? '']],
    ['decision', [storyRpgDecisionChip(state) ?? '']],
    ['exit', graphEdgeLabels(enumerateGraphEdges(state))],
    ['journey', journeyPads(state)],
    ['hub', hubArrivalChoicePads(state)],
    ['beat', beatEdgeLabels(enumerateBeatEdges(state))],
    ['spine', spineEngineChipLabels(state)],
    ['dungeon', dungeonCardChoices(state)],
    ['opening', openingOfferPads(state)],
    ['compiled', compileChoices(state, []).choices],
    ['fallback', sceneSafeFallbacks(state, storyProse)],
  ];
  const seen = new Set<string>();
  const chips: EngineChip[] = [];
  // XP-D1 OPEN6 — register Hunt / Gather / Seek Fight before affordances so commitOfferedPad
  // always has an actionId (OPEN5: ranked Hunt died when affordance flood rebuilt the pad).
  {
    const rankedWilds = compileChoices(state, []).choices.filter(
      (c) => isHuntChip(c) || isGatherChip(c) || isSeekFightChip(c)
    );
    for (const raw of rankedWilds) {
      const label = sanitizeChoiceLabel(raw);
      if (!label) continue;
      const low = label.toLowerCase();
      if (seen.has(low)) continue;
      seen.add(low);
      const action = isHuntChip(label)
        ? 'wilds:hunt'
        : isGatherChip(label)
          ? 'wilds:gather'
          : isSeekFightChip(label)
            ? 'wilds:seek-fight'
            : `label:${low}`;
      chips.push({ label, action, kind: 'compiled', check: null, slotCategory: 'act' });
    }
  }
  // TT-C1 / OPT-1 / q42-OPT1m: scene affordances bind by actionId + entityId (plan §4);
  // LitRPG skill/system and RPG standing/contact actions live on the same entity pass.
  for (const a of allocateAffordanceSlots(collectSceneAffordances(state), undefined, state)) {
    let label = sanitizeChoiceLabel(a.label);
    if (!label) continue;
    let entityId = a.entityId;
    const talk = resolveAskTalkChip(label, state, { entityId, actionId: a.actionId });
    if (talk === 'drop') continue;
    if (talk) {
      label = talk.label;
      entityId = talk.entityId;
    }
    const low = label.toLowerCase();
    if (seen.has(low)) continue;
    seen.add(low);
    chips.push({
      label,
      action: a.actionId,
      kind: 'affordance',
      check: a.check,
      entityId,
      slotCategory: a.slotCategory,
      cooldownReturn: a.cooldownReturn === true ? true : undefined,
    });
  }
  // TT-C1 item 4: free-input chips always registered (do not count against the affordance cap).
  for (const freeLabel of [FREE_INPUT_SAY, FREE_INPUT_DO]) {
    const label = sanitizeChoiceLabel(freeLabel);
    if (!label) continue;
    const low = label.toLowerCase();
    if (seen.has(low)) continue;
    seen.add(low);
    chips.push({
      label,
      action: label === FREE_INPUT_SAY ? 'free-input:say' : 'free-input:do',
      kind: 'free-input',
      check: null,
    });
  }
  for (const [kind, raws] of sources) {
    for (const raw of raws) {
      let label = sanitizeChoiceLabel(raw);
      if (!label) continue;
      let entityId: string | undefined;
      const talk = resolveAskTalkChip(label, state, { entityId: null, actionId: null });
      if (talk === 'drop') continue;
      if (talk) {
        label = talk.label;
        entityId = talk.entityId;
      }
      const low = label.toLowerCase();
      if (seen.has(low)) continue;
      seen.add(low);
      // Brief 57 — offer chips keep opening:accept / opening:refuse (not label:…).
      let openingAction = '';
      if (kind === 'opening') {
        const offerChip = (state.openingEstablishment?.instance?.offerChips ?? []).find(
          (c) => (c.label ?? '').replace(/\s+/g, ' ').trim().toLowerCase() === low,
        );
        if (offerChip?.kind === 'accept' || offerChip?.kind === 'refuse') {
          openingAction = `opening:${offerChip.kind}`;
        } else {
          const pads = openingOfferPads(state);
          if ((pads[0] ?? '').replace(/\s+/g, ' ').trim().toLowerCase() === low) {
            openingAction = 'opening:accept';
          } else if ((pads[1] ?? '').replace(/\s+/g, ' ').trim().toLowerCase() === low) {
            openingAction = 'opening:refuse';
          }
        }
      }
      // TT-H1 / free-input: bind by own action id (plan §4), not label-parsed intent.
      const action =
        kind === 'inspiration-reroll'
          ? `inspiration-reroll:${low}`
          : openingAction
            ? openingAction
            : entityId
              ? `person:${entityId}:agenda`
              : engineChipActionKey(label) || `label:${low}`;
      // VR1-a: CheckSpec from checkForAction (pure). Label stays the plain action (§4 chip contract).
      const check = kind === 'inspiration-reroll' ? null : checkForAction(state, parsePlayerIntent(label, state), label);
      // q45b-SLOT: category from the builder record. Exit/hub move. A journey step
      // (walk on, turn back, travel-on/camp/push-on/job) moves; the meeting on the
      // stretch is the situation (fight / talk-past), so it takes SCENE.
      let slotCategory: import('./sceneAffordances').SlotCategory | undefined;
      if (kind === 'exit' || kind === 'hub') slotCategory = 'move';
      else if (kind === 'journey') {
        slotCategory = isJourneyStepLine(label) || travelEngineChip(label) ? 'move' : 'scene';
      }
      else if (
        kind === 'shop' ||
        kind === 'dungeon' ||
        kind === 'quest-step' ||
        kind === 'spine' ||
        kind === 'decision' ||
        kind === 'beat'
      ) {
        slotCategory = 'scene';
      } else if (entityId) slotCategory = 'talk';
      else if (kind !== 'free-input') slotCategory = 'act';
      chips.push({ label, action, kind, check, slotCategory, entityId });
    }
  }
  lastEngineChips = {
    state,
    key,
    chips,
    labels: new Set([...seen]),
  };
  return chips;
}

/**
 * Stamp CheckSpec-by-label onto pad / last GM log beside offeredChoices; record action ids for repeat.
 * Free-input chips (Say something / Do something else) stay on the offered-chip record with kind
 * `free-input` but never enter recentOfferedActions — they are never cooled (q43-OCD / plan §4).
 */
export function stampOfferedChipChecks(state: GameState, storyProse = ''): GameState {
  const chips = engineChips(state, storyProse);
  const checks: Record<string, CheckSpec> = {};
  for (let i = 0; i < chips.length; i++) {
    const c = chips[i]!;
    if (c.check) checks[c.label] = c.check;
  }
  const actionIds: string[] = [];
  const offeredChips: NonNullable<import('./types').LogEntry['offeredChips']> = [];
  const padChips = state.offeredPad?.chips;
  if (padChips && padChips.length) {
    // q44-OCD2: the cooled pad is the record. Do not rebuild from uncooled engine chips.
    for (let i = 0; i < padChips.length; i++) {
      const c = padChips[i]!;
      let label = c.label;
      let entityId = c.entityId;
      let actionId = c.actionId;
      const talk = resolveAskTalkChip(label, state, { entityId, actionId });
      if (talk === 'drop') continue;
      if (talk) {
        label = talk.label;
        entityId = talk.entityId;
        if (!actionId || actionId.startsWith('label:')) {
          actionId = `person:${entityId}:agenda`;
        }
      }
      if (actionId && c.kind !== 'free-input') actionIds.push(actionId);
      const rec: NonNullable<import('./types').LogEntry['offeredChips']>[number] = {
        label,
        actionId,
        kind: c.kind,
      };
      if (c.slotCategory) rec.slotCategory = c.slotCategory;
      if (c.cooldownReturn === true) rec.cooldownReturn = true;
      // Brief 47 — keep the bound entity id on the pad so the writer packet can honour it.
      if (entityId) rec.entityId = entityId;
      offeredChips.push(rec);
    }
  } else {
    for (let i = 0; i < chips.length; i++) {
      const c = chips[i]!;
      let label = c.label;
      let entityId = c.entityId;
      let action = c.action;
      const talk = resolveAskTalkChip(label, state, { entityId, actionId: action });
      if (talk === 'drop') continue;
      if (talk) {
        label = talk.label;
        entityId = talk.entityId;
        if (!action || action.startsWith('label:')) {
          action = `person:${entityId}:agenda`;
        }
      }
      if (action && c.kind !== 'free-input') actionIds.push(action);
      const rec: NonNullable<import('./types').LogEntry['offeredChips']>[number] = {
        label,
        actionId: action,
        kind: c.kind,
      };
      if (c.slotCategory) rec.slotCategory = c.slotCategory;
      if (c.cooldownReturn === true) rec.cooldownReturn = true;
      if (entityId) rec.entityId = entityId;
      offeredChips.push(rec);
    }
  }
  // T10AB — record which chip the player just picked so insight/agenda cannot re-offer in-scene.
  let pickedActionId: string | undefined;
  {
    const log = state.log ?? [];
    let playerLine = '';
    let playerAt = -1;
    for (let i = log.length - 1; i >= 0; i--) {
      if (log[i]?.role === 'player') {
        playerLine = (log[i]!.content ?? '').trim();
        playerAt = i;
        break;
      }
    }
    const low = playerLine.toLowerCase();
    if (low && playerAt > 0) {
      for (let i = playerAt - 1; i >= 0; i--) {
        const chips = log[i]?.offeredChips;
        if (log[i]?.role !== 'gm' || !chips?.length) continue;
        for (let c = 0; c < chips.length; c++) {
          const row = chips[c]!;
          if ((row.label ?? '').trim().toLowerCase() === low && row.actionId) {
            pickedActionId = row.actionId;
            break;
          }
        }
        break;
      }
    }
  }
  let next = stampRecentOfferedActions(state, actionIds, pickedActionId);
  const log = [...(next.log ?? [])];
  let at = -1;
  for (let i = log.length - 1; i >= 0; i--) if (log[i]?.role === 'gm') { at = i; break; }
  if (at >= 0) {
    log[at] = {
      ...log[at]!,
      offeredChips,
      ...(Object.keys(checks).length ? { offeredChipChecks: checks } : {}),
    };
  }
  return {
    ...next,
    log,
    offeredPad: next.offeredPad
      ? { ...next.offeredPad, checks: Object.keys(checks).length ? checks : next.offeredPad.checks, chips: offeredChips }
      : next.offeredPad,
  };
}

/** Label set for callers that only need membership (derived from engineChips). */
export function engineChipLabels(state: GameState, storyProse = ''): Set<string> {
  const key = `${state.turn}|${state.log?.length ?? 0}|${storyProse}`;
  if (lastEngineChips?.state === state && lastEngineChips.key === key) return lastEngineChips.labels;
  engineChips(state, storyProse);
  return lastEngineChips!.labels;
}

/**
 * Bind a candidate label to a builder chip (exact label, or same action + target).
 * No inferIntent-alone path: an unbound label is never legal (RC-K1).
 */
export function boundEngineChip(choice: string, state: GameState, storyProse = ''): EngineChip | null {
  const t = sanitizeChoiceLabel(choice ?? '');
  if (!t) return null;
  const chips = engineChips(state, storyProse);
  const low = t.toLowerCase();
  for (const chip of chips) {
    if (chip.label.toLowerCase() === low) return chip;
  }
  const key = engineChipActionKey(t);
  if (!key) return null;
  for (const chip of chips) {
    if (chip.action === key) return chip;
  }
  return null;
}

/**
 * A chip is offered only when a builder produced it for this state, or a writer label binds
 * to that builder's action + target. Pure label inference is not enough (RC-K1).
 */
export function isLegalEnginePad(choice: string, state?: GameState, storyProse = ''): boolean {
  const t = sanitizeChoiceLabel(choice ?? '');
  if (!t || !state) return false;
  return boundEngineChip(t, state, storyProse) != null;
}

/** Objects a choice names that the story must have narrated (generic surroundings, gear and wounds excluded). */
function concreteChoiceObjects(choice: string): string[] {
  const skip = /^(immediate|nearest|nearby|other|another|few|some|your|my|old|new|next|last|same)$/;
  // Generic place-holders only — not "street" (must be narrated when named).
  const genericPlace =
    /^(surroundings|environment|area|room|scene|ground|air|cover|gear|inventory|wounds?)$/;
  const out: string[] = [];
  for (const obj of extractChoiceObjectPhrases(choice)) {
    const core = obj.replace(/^(nearest|nearby|other|another|immediate|overturned|parked|open|ajar|distant)\s+/, '');
    if (core && !skip.test(core) && !genericPlace.test(core)) out.push(core);
  }
  return out;
}

/**
 * Inspect/examine/check… targets without articles, plus optional place after on/in/at…
 * e.g. "Inspect crystals on street" → crystals, street.
 */
const BARE_PROP_AFTER_VERB =
  /\b(?:inspect|examine|check|study|search|scout|approach|climb|touch|open|close|grab|use|look\s+at|peer\s+at|focus\s+on|pick\s+up|take)\s+(?!the\b|a\b|an\b|your\b|my\b)([a-z][\w'-]*(?:\s+[a-z][\w'-]*){0,2}?)(?:\s+(?:on|in|at|near|by|from|under|over|behind|beside|along|across|into|onto)\s+(?!the\b|a\b|an\b|your\b|my\b)([a-z][\w'-]*(?:\s+[a-z][\w'-]*){0,2}))?/gi;

/** Article + bare-noun prop phrases named by a choice (lowercased). */
export function extractChoiceObjectPhrases(choice: string): string[] {
  const out: string[] = [];
  for (const m of choice.matchAll(/\b(?:the|a|an)\s+([a-z][\w'-]*(?:\s+[a-z][\w'-]*){0,2})\b/gi)) {
    const phrase = (m[1] ?? '').toLowerCase().trim();
    if (phrase) out.push(phrase);
  }
  for (const m of choice.matchAll(BARE_PROP_AFTER_VERB)) {
    const head = (m[1] ?? '').toLowerCase().trim();
    const place = (m[2] ?? '').toLowerCase().trim();
    if (head) out.push(head);
    if (place) out.push(place);
  }
  return out;
}

/** Concrete props in a choice must appear in this turn's story, scene props, inventory, or the location sheet. */
export function choiceNamesUnnarratedObject(
  choice: string,
  storyProse: string,
  state: GameState
): boolean {
  const trimmed = choice.trim();
  if (isLegalEnginePad(trimmed, state, storyProse)) return false;

  const hay = [
    storyProse,
    ...(state.sceneFacts?.props ?? []),
    ...(state.inventory ?? []).map((i) => i.name),
    ...(state.containers ?? []).map((c) => c.name),
    state.currentLocation ?? '',
    state.locationSheet?.name ?? '',
    ...(state.locationSheet?.interactables ?? []).map((i) => i.name),
    ...(state.locationSheet?.exits ?? []).map((e) => e.label),
    state.activeEncounter?.name ?? '',
  ].join(' ').toLowerCase();

  for (const core of concreteChoiceObjects(choice)) {
    if (hay.includes(core) || core.split(/\s+/).some((w) => w.length >= 4 && hay.includes(w))) {
      continue;
    }
    if (
      /^(car|van|truck|bus|vehicle|wreck)$/.test(core)
      && /\b(car|van|truck|bus|vehicle|wreck)\b/.test(hay)
    ) {
      continue;
    }
    return true;
  }
  return false;
}

export function isLookAroundChoice(choice: string): boolean {
  return /\b(examin|inspect|observe|look around|scout)\b/i.test(choice)
    && /\b(surroundings|environment|area|street)\b/i.test(choice);
}

export function filterChoicesToTurnFacts(
  choices: string[],
  storyProse: string,
  state: GameState,
  loreCards: LoreCard[] = []
): { kept: string[]; rejected: { choice: string; reasons: string[] }[] } {
  const kept: string[] = [];
  const rejected: { choice: string; reasons: string[] }[] = [];

  for (const choice of choices) {
    const cleaned = sanitizeChoiceLabel(choice);
    if (!cleaned) {
      rejected.push({ choice, reasons: ['empty after label sanitize'] });
      continue;
    }
    const reasons: string[] = [];
    const established = priorEstablishedProse(state, loreCards);
    if (!isSuggestionValidForState(cleaned, state, `${established}\n${storyProse}`)) {
      reasons.push('violates state/inventory/companion/scene guardrails');
    }
    if (choiceNamesUnnarratedObject(cleaned, storyProse, state)) {
      reasons.push('names an object not in this turn\'s story');
    }
    if (inventsPresenceOnEmptyScene(cleaned, state, storyProse)) {
      reasons.push('invents crowd/voices/speaker on alone or empty scene');
    }
    if (isLockedProgressionChoice(cleaned, state)) {
      reasons.push('locked or level-gated feature');
    }
    const env = environmentalEventViolations(cleaned, storyProse);
    if (env.length) reasons.push(`unprompted environmental event: ${env.join(', ')}`);
    if (threatChoiceWithoutSetup(cleaned, storyProse, state)) {
      reasons.push('combat/threat reaction without creature/encounter in turn prose');
    }
    if (observeThreatWithoutSetup(cleaned, storyProse, state)) {
      reasons.push('observe-threat option without creature/encounter in turn prose');
    }
    if (!isChoiceGroundedInTurn(cleaned, storyProse, state, loreCards) && reasons.length === 0) {
      reasons.push('not grounded in turn story / lore cards');
    }
    if (reasons.length) rejected.push({ choice, reasons });
    else kept.push(cleaned);
  }

  return { kept, rejected };
}

/** In-prose numbered / inquire offers become chips even if grounding is fussy about role nouns. */
function restoreHarvestedOffers(rawChoices: string[], kept: string[]): string[] {
  const merged = [...kept];
  for (const choice of rawChoices) {
    const cleaned = sanitizeChoiceLabel(choice);
    if (!looksLikeChoiceOffer(cleaned)) continue;
    if (classifyStance(cleaned) === 'lookaround') continue;
    if (!merged.some((c) => c.toLowerCase() === cleaned.toLowerCase())) {
      merged.unshift(cleaned);
    }
  }
  return merged;
}

export async function callSmallModel(
  settings: Settings,
  systemPrompt: string,
  userPrompt: string,
  /** q71-TRAINLOG job tag (interpret | chip_gapfill). Required at the recorder; omit only fails the untagged test. */
  trainJob?: 'interpret' | 'chip_gapfill'
): Promise<string> {
  const { withTrainLogJob, currentTrainLogJob } = await import('./trainLog');
  const { recordCompletedChatCall } = await import('./openRouterChat');
  const run = async (): Promise<string> => {
    const job = trainJob ?? currentTrainLogJob();
    let provider: string = 'openrouter';
    let apiKey = settings.openrouterApiKey || settings.geminiApiKey;
    if ((settings.aiProvider === 'gemini' || !apiKey) && settings.openrouterApiKey) {
      provider = 'openrouter';
      apiKey = settings.openrouterApiKey;
    }
    let model =
      settings.customModelId?.trim() ||
      // Choices always use Free-tier cheap/fast model — never burn Mid/High writer on buttons
      getTierDefinition('free').writerOpenRouterId;
    if (settings.aiProvider === 'gemini' && !settings.openrouterApiKey) {
      provider = 'gemini';
      model = settings.customModelId?.trim() || getTierDefinition('free').writerGeminiId;
    }
    if (!apiKey) throw new Error('No API key configured for choice regeneration.');

    if (provider === 'gemini') {
      const modelName = model || 'gemini-2.0-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`;
      const started = Date.now();
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: { temperature: 0.4, maxOutputTokens: 512 },
        }),
      });
      if (!res.ok) throw new Error(`Choice tier Gemini error ${res.status}`);
      const data = await res.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      recordCompletedChatCall({
        system: systemPrompt,
        user: userPrompt,
        assistant: text,
        teacher_model: modelName,
        provider: 'google',
        latency_ms: Date.now() - started,
        finish_reason: data.candidates?.[0]?.finishReason ?? null,
        job,
      });
      return text;
    }

    const base =
      provider === 'openrouter'
        ? settings.baseUrl?.trim() || 'https://openrouter.ai/api/v1'
        : provider === 'groq'
          ? 'https://api.groq.com/openai/v1'
          : provider === 'ollama'
            ? 'http://localhost:11434/v1'
            : settings.baseUrl?.trim() || 'https://api.openai.com/v1';
    const modelName =
      model ||
      (provider === 'openrouter'
        ? pinnedModel('openrouter')
        : provider === 'groq'
          ? 'llama-3.3-70b-versatile'
          : 'gpt-4o-mini');

    const started = Date.now();
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: modelName,
        temperature: 0.4,
        max_tokens: 512,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    if (!res.ok) throw new Error(`Choice tier API error ${res.status}`);
    const data = await res.json();
    const text = data.choices?.[0]?.message?.content ?? '';
    recordCompletedChatCall({
      system: systemPrompt,
      user: userPrompt,
      assistant: text,
      teacher_model: modelName,
      provider: provider === 'openrouter' ? 'openrouter' : provider,
      latency_ms: Date.now() - started,
      finish_reason: data.choices?.[0]?.finish_reason ?? null,
      job,
    });
    return text;
  };
  if (trainJob) return withTrainLogJob(trainJob, run);
  return run();
}

/** Brief 12 — no choice-tier model rewrite. Refill from legal engine chips only. */
function regenerateChoices(
  state: GameState,
  _loreCards: LoreCard[],
  storyProse: string,
  _settings: Settings,
  _rejectedSummary: string
): string[] {
  void _loreCards;
  void _settings;
  void _rejectedSummary;
  return engineChips(state, storyProse)
    .filter((c) => c.kind !== 'free-input')
    .map((c) => c.label)
    .filter(Boolean);
}

/** Scene-local fallbacks used by the pipeline and ActionBar when GM choices fail. */
export function sceneSafeFallbacks(
  state: GameState,
  storyProse = '',
  lastPlayerAction = ''
): string[] {
  const justLooked = isLookAroundChoice(lastPlayerAction)
    || /\b(look around|surroundings|scout|circuit)\b/i.test(lastPlayerAction);
  const alone = isAloneOrEmptyScene(state, storyProse);
  const options: string[] = [];
  let mappedExit = '';

  // Path1 Direct / Physical
  if (!justLooked) options.push(fallbackSuggestionForState(state));
  if (/\b(car|van|vehicle|truck|wreck)\b/i.test(storyProse)) {
    options.push('Search the vehicle more carefully');
  }
  // Path2 Diplomatic / Trade / Faction — honor alone invent gate + UI context
  const isUIContext = isUIExaminationContext(storyProse);
  if (!alone && !isUIContext && /\b(people|crowd|someone|scream|shout)\b/i.test(storyProse)) {
    options.push('Call out to a bystander');
  }
  if (!alone && !isUIContext && /\b(crystal|crack)\b/i.test(storyProse)) {
    options.push('Inspect the crystals breaking the street');
  }
  if (/\b(alley)\b/i.test(storyProse) && !alone && !isUIContext) options.push('Check the nearest alley');

  // Path3 Solitary / Stealth
  if (alone) {
    options.push('Search the ruin carefully');
    options.push('Find a way out');
    const dungeon = state.activeDungeon;
    let hasDungeonExitChoice = false;
    if (dungeon && isInteriorMap(dungeon)) {
      const graphPads = graphExitPads(dungeon);
      if (graphPads.length) {
        options.push(...graphPads);
        mappedExit = graphPads[0]!;
        hasDungeonExitChoice = true;
      } else {
        const exits = listInteriorExitsFromHere(dungeon);
        const door = exits.find((e) => e.kind === 'door' || e.kind === 'stairs');
        if (door) {
          if (!isAtmospherePlaceName(door.name)) {
            mappedExit = `Approach the ${door.noun} to ${door.name}`;
            options.push(mappedExit);
          }
          hasDungeonExitChoice = true;
        } else if (exits[0]) {
          options.push(`Approach the ${exits[0].noun} cautiously`);
          hasDungeonExitChoice = true;
        }
      }
    }
    if (/\b(gap|door|arch|doorway|rubble|debris|stone|corridor)\b/i.test(storyProse)) {
      const preferGap =
        /\b(gap|crack|broken wall)\b/i.test(storyProse) && !/\b(door|doorway|corridor)\b/i.test(storyProse);
      options.push(preferGap ? 'Approach the gap cautiously' : 'Approach the doorway cautiously');
      hasDungeonExitChoice = true;
    }
    // If we have an interior dungeon but no specific exit choice yet, add generic doorway option
    if (dungeon && isInteriorMap(dungeon) && !hasDungeonExitChoice) {
      options.push('Approach the doorway cautiously');
    }
  }
  options.push('Wait and listen carefully');

  const companion = (state.companions ?? []).find((c) => c.name?.trim());
  if (companion?.name) {
    options.push(`Check in with ${companion.name.trim()}`);
    options.push('Scout ahead alone while they hold position');
  }

  if (/\b(panel|system)\b/i.test(storyProse)) {
    options.push('Read the System panel more closely');
    // When examining UI, add UI-specific options
    if (isUIExaminationContext(storyProse)) {
      options.push('Examine sections of the panel');
      options.push('Dismiss the panel');
      options.push('Continue reading');
    }
  }
  if (state.activeEncounter && state.activeEncounter.hp > 0) {
    options.push('Strike with what you are holding');
    options.push('Guard and watch for the next opening');
  } else if (/\b(corpse|dead|collapsed)\b/i.test(storyProse)) {
    options.push('Check your wounds');
    options.push('Look for the next room or exit');
  } else if (!isCombatLockedTurn(state)) {
    // Skip social/dialogue options when examining UI elements
    if (
      !alone
      && !isUIExaminationContext(storyProse)
      && (/\b(he says|she says|they say|asks you|merchant|guard|innkeep|someone|crowd|people)\b/i.test(storyProse)
        || (state.companions ?? []).length > 0
        || (state.npcMemories ?? []).some((m) => (state.turn - (m.lastSeenTurn ?? 0)) <= 4))
    ) {
      options.push('Ask what is going on');
      const refuse = stanceFallbacks(state).hard;
      if (refuse) options.push(refuse);
    }
    if ((state.locationSheet?.exits ?? []).length > 0 || !state.activeDungeon) {
      options.push(alone ? 'Find a way out' : 'Walk away / go another direction');
    }
  }
  // OPT-1 item 4 cut: prose-regex "Approach cautiously" — affordances cover door/path objects.
  if (!affordancesCoverGenerics(state) && /\b(door|gate|path|corridor|alley|gap|arch)\b/i.test(storyProse)) {
    options.push('Approach cautiously');
  }
  const interactables = state.locationSheet?.interactables ?? [];
  for (const item of interactables.slice(0, 2)) {
    if (item.name?.trim()) options.push(`Inspect the ${item.name.trim()}`);
  }
  if (!justLooked && options.length < 3) {
    options.push('Examine the immediate surroundings');
  }

  // Prefer a Direct / Diplomatic / Solitary spread when possible.
  const unique = Array.from(new Set(options.map(sanitizeChoiceLabel).filter(Boolean)));
  const byPath: Record<string, string[]> = { direct: [], diplomatic: [], solitary: [], other: [] };
  for (const opt of unique) {
    byPath[classifyPath(opt)].push(opt);
  }
  const ordered: string[] = [];
  for (const key of ['direct', 'diplomatic', 'solitary', 'other'] as const) {
    for (const opt of byPath[key]) {
      if (ordered.length >= sceneOptionCount(state.engineMode)) break;
      if (inventsPresenceOnEmptyScene(opt, state, storyProse)) continue;
      ordered.push(opt);
    }
  }
  // The floor plan's own way out is the move on an alone interior; the spread cap must not drop it.
  const exitLabel = mappedExit ? sanitizeChoiceLabel(mappedExit) : '';
  if (exitLabel && !ordered.includes(exitLabel)) {
    if (ordered.length >= sceneOptionCount(state.engineMode)) ordered[sceneOptionCount(state.engineMode) - 1] = exitLabel;
    else ordered.push(exitLabel);
  }
  return ordered.slice(0, sceneOptionCount(state.engineMode));
}

/**
 * H3 / John 27 Nov: never remove a legal option for how often it was offered.
 * Kept as a pass-through so call sites compile; repeats rank lower in finalSceneOptions.
 */
function deduplicateChoicesAcrossRecentTurns(
  choices: string[],
  _state: GameState
): string[] {
  return [...choices];
}

export function assembleEnginePads(
  choices: string[],
  state: GameState,
  storyProse = '',
  lastPlayerAction = ''
): string[] {
  const n = sceneOptionCount(state.engineMode);
  const excluded = excludedPadFamilies(state);
  let merged = Array.from(
    new Set(
      choices
        .map((c) => sanitizeChoiceLabel(c))
        .filter(Boolean)
        .filter((c) => !isExcludedPadLabel(c, excluded))
        .filter((c) => !isLastKillTalkPad(c, state.sceneFacts?.lastKill))
        .filter((c) => !isClosedScenePersonPad(c, state))
        .filter((c) => !isObjectPersonPad(c, ledgerSlotPeople(state)))
        .filter((c) => {
          const name = (state.character?.name ?? '').trim();
          if (name.length >= 2 && c.toLowerCase() === name.toLowerCase()) return false;
          return true;
        })
        .filter((c) => isChoiceGroundedInTurn(c, storyProse, state) || looksLikeChoiceOffer(c))
    )
  );
  // H3 / John 27 Nov: after Look, Look stays legal and ranks lower — never drop by last action.
  if (state.activeDungeon && isInteriorMap(state.activeDungeon)) {
    merged = merged.filter((c) => !isCameraRelativePad(c));
  }
  // Act-4: resume main when off-spine — 02i: not if travel is excluded
  const resumeChoice = resumeMainTravelChoice(state, merged);
  if (resumeChoice && merged.length < n && !isExcludedPadLabel(resumeChoice, excluded)) {
    if (!inventsPresenceOnEmptyScene(resumeChoice, state, storyProse)) {
      if (!merged.some((c) => c.toLowerCase() === resumeChoice.toLowerCase())) merged.push(resumeChoice);
    }
  }
  for (const cardPad of settlementQuestCardChoices(state, 1)) {
    if (merged.length >= n) break;
    if (!merged.some((c) => c.toLowerCase() === cardPad.toLowerCase())) merged.push(cardPad);
  }
  // Act-4: hub arrival beat pads
  for (const hubPad of hubArrivalChoicePads(state, 2)) {
    if (merged.length >= n) break;
    if (isExcludedPadLabel(hubPad, excluded) || isClosedScenePersonPad(hubPad, state) || isObjectPersonPad(hubPad, ledgerSlotPeople(state))) continue;
    if (inventsPresenceOnEmptyScene(hubPad, state, storyProse)) continue;
    if (!merged.some((c) => c.toLowerCase() === hubPad.toLowerCase())) merged.push(hubPad);
  }
  // Outdoor hub travel pads (Act-3) — only if the universe still allows Travel.
  if (!excluded.has('travel')) {
    for (const hubChoice of outdoorHubTravelChoices(state, 2)) {
      if (merged.length >= n) break;
      if (isExcludedPadLabel(hubChoice, excluded)) continue;
      if (inventsPresenceOnEmptyScene(hubChoice, state, storyProse)) continue;
      const target = travelChipTarget(hubChoice)?.toLowerCase();
      if (target && state.journey?.to?.trim().toLowerCase() === target) continue;
      if (!merged.some((c) => c.toLowerCase() === hubChoice.toLowerCase() || (!!target && travelChipTarget(c)?.toLowerCase() === target))) {
        merged.push(hubChoice);
      }
    }
  }
  if (merged.length < n) {
    // First fallback pass: collect grounded choices from sceneSafeFallbacks
    const fallbacksRaw = sceneSafeFallbacks(state, storyProse, lastPlayerAction);
    const fallbacks: string[] = [];
    for (let i = 0; i < fallbacksRaw.length; i++) {
      const c = fallbacksRaw[i]!;
      if (!isExcludedPadLabel(c, excluded)) fallbacks.push(c);
    }
    let fallbacksAdded = 0;
    for (const extra of fallbacks) {
      if (merged.length >= n) break;
      if (fallbacksAdded >= fallbacks.length) break;
      if (!isChoiceGroundedInTurn(extra, storyProse, state)) continue;
      let dup = false;
      for (let j = 0; j < merged.length; j++) {
        if (merged[j]!.toLowerCase() === extra.toLowerCase()) {
          dup = true;
          break;
        }
      }
      if (!dup) {
        merged.push(extra);
        fallbacksAdded++;
      }
    }
    if (merged.length < n && fallbacksAdded < fallbacks.length) {
      for (const extra of fallbacks) {
        if (merged.length >= n) break;
        if (inventsPresenceOnEmptyScene(extra, state, storyProse)) continue;
        let dup = false;
        for (let j = 0; j < merged.length; j++) {
          if (merged[j]!.toLowerCase() === extra.toLowerCase()) {
            dup = true;
            break;
          }
        }
        if (!dup) merged.push(extra);
      }
    }
  }
  if (merged.length === 0) {
    console.warn('[assembleEnginePads] All choices filtered - adding closed-universe fallback');
    merged.push(...closedUniverseFallbacks(state, excluded));
  }
  const keptMerged: string[] = [];
  for (let i = 0; i < merged.length; i++) {
    if (!isExcludedPadLabel(merged[i]!, excluded)) keptMerged.push(merged[i]!);
  }
  merged = keptMerged;
  if (merged.length === 0) {
    merged.push(...closedUniverseFallbacks(state, excluded));
  }

  let cappedEnd: string[];
  /** Journey builder owns the pad — exclusive road list (s85); free-input stays off while underway. */
  let roadOwnsPad = false;
  if (!affordancesCoverGenerics(state)) {
    // Stance/path density may invent labels; keep only engine-backed chips (dead-chip contract).
    const densed = applyStanceDensity(merged, state, storyProse, lastPlayerAction);
    const legal: string[] = [];
    for (let i = 0; i < densed.length; i++) {
      const label = densed[i]!;
      if (isLegalEnginePad(label, state, storyProse)) legal.push(label);
    }
    cappedEnd = legal;
    if (!cappedEnd.length) {
      for (let i = 0; i < merged.length && cappedEnd.length < n; i++) {
        const label = sanitizeChoiceLabel(merged[i]!);
        if (label && isLegalEnginePad(label, state, storyProse)) cappedEnd.push(label);
      }
    }
  } else {
    // OPT-1 item 4: entity-bound labels + free chips; no first-come slice(0,4).
    // Engine-record backing only — stance/path density must not inject unregistered pads
    // (RPG "Use the situation as leverage" / "Act on faction…" were dead-chip in G-O1-rpg).
    // Plan §4 item 4: required kinds win over the optional cap. Journey pads are the underway
    // travel record (Walk on / Face the meeting) — affordances do not replace them. OPT-1m mode
    // thirds must not starve the road list when coverGenerics is true.
    // XP-D1 OPEN6 — wilds / Seek Fight chips from rankChoices must survive this rebuild
    // (OPEN5 T50: affordance dump + roadOwnsPad dropped Hunt every outdoor turn).
    const isWildsEngineChip = (label: string) =>
      isHuntChip(label) || isGatherChip(label) || isSeekFightChip(label);
    const pushUnique = (out: string[], seen: Set<string>, label: string) => {
      const low = label.toLowerCase();
      if (seen.has(low)) return;
      seen.add(low);
      out.push(label);
    };
    const takeWildsFromMerged = (out: string[], seen: Set<string>) => {
      for (let i = 0; i < merged.length; i++) {
        const label = sanitizeChoiceLabel(merged[i]!);
        if (!label || !isWildsEngineChip(label)) continue;
        // RankChoices already gated outdoor / mode / stock; do not let affordance flood drop them.
        pushUnique(out, seen, label);
      }
    };
    const road = journeyPads(state);
    const out: string[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < road.length; i++) {
      const label = sanitizeChoiceLabel(road[i]!);
      if (!label) continue;
      if (!isLegalEnginePad(label, state, storyProse)) continue;
      pushUnique(out, seen, label);
    }
    if (road.length > 0) {
      // Underway: road owns travel/meeting chips; still keep Hunt/Gather/Seek from rankChoices.
      takeWildsFromMerged(out, seen);
      cappedEnd = out;
      roadOwnsPad = true;
    } else {
      // Wilds first so a crowded CAST cannot starve Hunt / Gather / Seek Fight.
      takeWildsFromMerged(out, seen);
      // OPEN6 filler family cap on affordance rebuild — LitRPG / Story RPG only.
      // H3 / John 27 Nov: no REPEAT_COOLDOWN_TURNS — never starve inspect/search by offer count.
      const applyFillerCap =
        state.engineMode === 'litrpg' || state.engineMode === 'rpg';
      const aff = allocateAffordanceSlots(collectSceneAffordances(state), undefined, state);
      for (let i = 0; i < aff.length; i++) {
        const label = sanitizeChoiceLabel(aff[i]!.label);
        if (!label) continue;
        if (applyFillerCap && fillerOfferExhausted(state, label)) continue;
        const blocked = state.circling?.fillerBlockedFamilies;
        if (
          applyFillerCap
          && blocked?.length
          && state.circling?.fillerBlockSceneKey
          && blocked.includes(actionFamily(label))
        ) {
          continue;
        }
        pushUnique(out, seen, label);
      }
      for (let i = 0; i < merged.length; i++) {
        const label = sanitizeChoiceLabel(merged[i]!);
        if (!label || isFreeInputChip(label) || isWildsEngineChip(label)) continue;
        if (applyFillerCap && fillerOfferExhausted(state, label)) continue;
        if (!isLegalEnginePad(label, state, storyProse)) continue;
        if (out.length >= n + 1) break;
        pushUnique(out, seen, label);
      }
      cappedEnd = out;
    }
  }
  // TT-C1 item 4: free-input chips always offered off-road (do not count against the affordance cap).
  // While journeyPads own the turn, keep the exclusive road list (same as compileOfferedChoices
  // early-return when coverGenerics is false and the journey is underway).
  if (!roadOwnsPad) {
    for (const free of [FREE_INPUT_SAY, FREE_INPUT_DO]) {
      const label = sanitizeChoiceLabel(free);
      if (!label) continue;
      let has = false;
      for (let i = 0; i < cappedEnd.length; i++) {
        if (cappedEnd[i]!.toLowerCase() === label.toLowerCase()) {
          has = true;
          break;
        }
      }
      if (!has) cappedEnd.push(label);
    }
  }
  // XP-D1 OPEN7 — hard filler family cap ≤2 at the END of every pad path (journey / affordance /
  // hand-built). Free text never blocked. Hunt / Gather / Seek / Check System / quest / Travel stay.
  cappedEnd = enforceFillerFamilyCap(cappedEnd, state);
  // FOURSLOT6 — seal before final count so a post-filter strip cannot leave a short pad
  // (8101 journey shorts / 8103 T38 lone Seek). finalSceneOptions refill also requires
  // isFourSlotLegal (02i/02w — never re-birth Travel/Leave after starve).
  cappedEnd = sealPadUniverse(cappedEnd, state, excluded);
  // One count owner: finalOptions (exactly 4 LitRPG/RPG, 3 tabletop). No four-slot filler layer.
  cappedEnd = finalSceneOptions(state, cappedEnd);
  // Free-input stays after the scene count (ActionBar hides them; Fate/engine chips keep Say/Do).
  if (!roadOwnsPad) {
    for (const free of [FREE_INPUT_SAY, FREE_INPUT_DO]) {
      const label = sanitizeChoiceLabel(free);
      if (!label) continue;
      if (!cappedEnd.some((c) => c.toLowerCase() === label.toLowerCase())) cappedEnd.push(label);
    }
  }
  return cappedEnd;
}

/**
 * OPEN7 / OPEN8 / OPEN9 — one final owner for Search/Read/Analyze/Open/Inspect/Look family offer cap.
 * Drops filler labels whose family is exhausted or blocked for this place (OPEN9 place key).
 * OPEN8 — also counts within this pad list so two Open boxes cannot both land when the
 * family is already at 1, and three cannot land when counts are fresh (cap ≤2 total).
 * Never strips Hunt, Gather, Seek Fight, Check System, quest-progress, Travel, or free-input.
 */
export function enforceFillerFamilyCap(choices: string[], state: GameState): string[] {
  if (state.engineMode !== 'litrpg' && state.engineMode !== 'rpg') return choices;
  const sceneKey = fillerSceneKey(state);
  const placeOfferKey = fillerOfferPlaceKey(state);
  const blocked =
    state.circling?.fillerBlockSceneKey === sceneKey
    && state.circling.fillerBlockedFamilies?.length
      ? new Set(state.circling.fillerBlockedFamilies)
      : null;
  const mem = state.circling;
  const samePlace = !!mem?.fillerOfferSceneKey && mem.fillerOfferSceneKey === placeOfferKey;
  const running: Record<string, number> = {};
  if (samePlace && mem?.fillerOfferCounts) {
    for (const [k, v] of Object.entries(mem.fillerOfferCounts)) {
      if (k.startsWith('fam:')) running[k] = v ?? 0;
    }
  }
  const out: string[] = [];
  for (const raw of choices) {
    const label = (raw ?? '').trim();
    if (!label) continue;
    if (isHuntChip(label) || isGatherChip(label) || isSeekFightChip(label)) {
      out.push(label);
      continue;
    }
    if (/^check system\b/i.test(label) || isFreeInputChip(label) || !isFillerNoProgressChip(label)) {
      out.push(label);
      continue;
    }
    const fam = actionFamily(label);
    if (blocked?.has(fam)) continue;
    if (fillerOfferExhausted(state, label)) continue;
    const famKey = `fam:${fam}`;
    const prior = running[famKey] ?? 0;
    if (prior >= 2) continue;
    running[famKey] = prior + 1;
    out.push(label);
  }
  return out;
}

export interface ChoicePipelineResult {
  choices: string[];
  regenerated: boolean;
  rejectedCount: number;
}

/**
 * Choice tier entrypoint: validate GM-produced options against the turn's story prose
 * + info cards; regenerate once if environmental/plot-jump violations are present.
 */
export async function resolvePipelineChoices(params: {
  gmText: string;
  state: GameState;
  loreCards: LoreCard[];
  settings: Settings;
  lastPlayerAction?: string;
}): Promise<ChoicePipelineResult> {
  const { gmText, state, loreCards, settings } = params;
  const lastPlayerAction = params.lastPlayerAction ?? '';
  const storyProse = normalizeStoryCorpus(gmText);
  const rawChoices = extractChoiceLines(gmText);

  const firstPass = filterChoicesToTurnFacts(rawChoices, storyProse, state, loreCards);
  const firstKept = restoreHarvestedOffers(rawChoices, firstPass.kept);
  // Brief 12 — keep writer wording that binds to a legal action id.
  const { bindWriterOptions } = await import('./playerOptions');
  const boundWriter = bindWriterOptions(state, firstKept, storyProse).map((o) => o.label);
  // Apply choice deduplication
  const dedupedFirstKept = deduplicateChoicesAcrossRecentTurns(
    boundWriter.length ? boundWriter : firstKept,
    state,
  );
  // Two grounded options are enough — pad locally instead of another model call.
  if (dedupedFirstKept.length >= 2 || rawChoices.some((c) => looksLikeChoiceOffer(c))) {
    return {
      choices: assembleEnginePads(dedupedFirstKept, state, storyProse, lastPlayerAction),
      regenerated: false,
      rejectedCount: firstPass.rejected.length,
    };
  }

  // Any environmental/plot violation OR too few survivors → regenerate from Tier 3 prose.
  const rejectedSummary = firstPass.rejected
    .map((r) => `- ${r.choice} (${r.reasons.join('; ')})`)
    .join('\n');

  logger.info('choice-pipeline', 'Regenerating choices after grounding failures', {
    kept: firstPass.kept.length,
    rejected: firstPass.rejected.length,
    rejectedSummary,
  });

  try {
    const regenerated = regenerateChoices(state, loreCards, storyProse, settings, rejectedSummary);
    const secondPass = filterChoicesToTurnFacts(regenerated, storyProse, state, loreCards);
    const merged = assembleEnginePads(
      restoreHarvestedOffers(
        rawChoices,
        Array.from(new Set([...secondPass.kept, ...firstPass.kept]))
      ),
      state,
      storyProse,
            lastPlayerAction
    );
    if (merged.length >= 2) {
      return {
        choices: merged,
        regenerated: true,
        rejectedCount: firstPass.rejected.length + secondPass.rejected.length,
      };
    }
  } catch (err) {
    logger.warn('choice-pipeline', 'Choice regeneration failed', {
      error: err instanceof Error ? err.message : String(err),
    });
  }

  const fallbacks = sceneSafeFallbacks(state, storyProse, lastPlayerAction);
  const merged = assembleEnginePads(
    restoreHarvestedOffers(rawChoices, Array.from(new Set([...firstPass.kept, ...fallbacks]))),
    state,
    storyProse,
        lastPlayerAction
  );
  return {
    choices: merged,
    regenerated: true,
    rejectedCount: firstPass.rejected.length,
  };
}

