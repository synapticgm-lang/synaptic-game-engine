/**
 * 28a — Milestone XP only (XP-PLAN.md). One engine function, amounts from xpRules.
 * Pays: encounter end (victory or neutralised), dungeon cleared, quest step, quest complete,
 * a story-significant person won over by a passed social check, a named place reached by a quest
 * objective or a passed discovery check, and the LitRPG "First Steps" achievement (first quest step).
 * No drip (talk / look / inspect / vendor / travel / picking a road / surviving turns).
 * Callers run this once per turn, after the turn's text is chosen.
 */

import type { GameEvent } from './parser';
import type { ActiveEncounter, FactionStanding, GameState, Item, NpcMemory, Quest } from './types';
import { hubAliasLabels, hubsForBibleId, matchHub } from './outdoorHubs';
import { milestoneAreaOpts } from './placeAuthority';
import {
  finishSettlementQuestCard,
  settlementCardForChip,
  settlementCardResolvedBy,
  settlementPlaceHere,
  takeSettlementQuestCard,
} from './settlementQuestCards';
import { applyWitnessedDeed, presentNpcNames } from './npcRelationships';
import { addStandingSteps, detectStanceTreatment, questStandingTarget } from './factionStandings';
import { replayPreFeature } from './replaySeam';
import { parsePlayerIntent } from './intentParser';
import { placeIdFromName } from './places';
import { getSpineNode } from './pyoaSpine';
import { LITRPG_MILESTONE_XP, NO_CR_XP_REASON, deedXp, encounterKind, milestoneXp, type DeedStep, type MilestoneKind } from './xpRules';
import {
  countFightRepeats,
  countIdentityCompletions,
  countIdentitySteps,
  engineQuestLevel,
  fightRepeatKey,
  questCompleteRepeatKey,
  questIdentity,
  questStepRepeatKey,
  repeatShare,
} from './rules/xpPace';
import { realEncounterCr } from './rules/srdMonsters';
import { chestProfileForGrade, rollLoot } from './lootTableRegistry';
import { weaponCategory } from './checkRules';
import { stepChip } from './choiceRanking';
import { hidesPart } from './systemHousing';
import { settleDeeds } from './rules/achievements';
import { isOpeningRiteQuestId } from './openingRite';
import { finalChainBonus } from './questChain';

/** Reference LitRPG milestone amounts under the old key names (drip keys are 0). */
export const SANDBOX_XP = {
  discoverHub: LITRPG_MILESTONE_XP.significantPlace,
  clearIncidental: LITRPG_MILESTONE_XP.encounter,
  questTick: LITRPG_MILESTONE_XP.questStep,
  questCompleteSide: LITRPG_MILESTONE_XP.questComplete,
  questCompleteMain: LITRPG_MILESTONE_XP.questComplete,
  nonLethalResolve: LITRPG_MILESTONE_XP.encounter,
  npcMeet: LITRPG_MILESTONE_XP.significantPerson,
  vendorBrowse: 0,
  landmarkInspect: 0,
} as const;

export interface SandboxXpResult {
  xp: number;
  /** STATUS XP lines (empty when housing hides experience). */
  notes: string[];
  /**
   * XP-D1 OPEN3 — same XP lines for the Check System inbox even when STATUS hides experience.
   * Display only for the notice stack; engine awards still use `xp` / `notes`.
   */
  noticeNotes: string[];
  awardKeys: string[];
  places: GameState['places'];
  /** 29r — items granted this turn (settlement card finish). */
  items: Item[];
  /** STATUS lines for loot, LitRPG achievements ("Achievement: …") and titles ("Title earned: …"). */
  lootNotes: string[];
  /** Brief 104 — coin from a chain bonus treasure roll (tabletop chests hold coin). */
  gold: number;
  /** 29s — NPC relationships after a witnessed deed this turn; undefined when none changed. */
  npcRelationships?: NonNullable<GameState['arcDirector']>['npcRelationships'];
  /** D-144 — the one standing store after a chain standing bonus; undefined when none changed. */
  factionStandings?: FactionStanding[];
}

/**
 * D-144 — quest completion gold, scaled by player level: 5 gold per level. The research note
 * (property-and-rent) puts early quests at about 5 to 12 gold, mid-level at about 25 to 55 and
 * high-level at 100 or more, which is 5 gold times the level at levels 1-2, 5-11 and 20.
 */
export const QUEST_GOLD_PER_LEVEL = 5;

export function questCompletionGold(playerLevel: number, repeatShare = 1): number {
  const level = Math.max(1, Math.floor(playerLevel || 1));
  return Math.max(1, Math.round(QUEST_GOLD_PER_LEVEL * level * repeatShare));
}

function hasAward(keys: string[] | undefined, key: string): boolean {
  return (keys ?? []).includes(key);
}

/** Small first-time awards (a person won over, a place earned): at most this many pay per in-game day. */
export const SMALL_XP_PER_DAY = 3;
export const SMALL_XP_DAY_KEY = 'small-xp:';
const SMALL_KINDS: ReadonlySet<MilestoneKind> = new Set<MilestoneKind>(['significantPerson', 'significantPlace']);

/** Room/cell/floor scout nouns — looking at these is bearings, not a named landmark. */
const GENERIC_SCOUT_TARGET =
  /^(?:area|room|ruin|cell|floor|surroundings|vicinity|place|scene|immediate(?:\s+surroundings)?|bars|iron\s+bars|cage|chamber|vault|camp|arrival|environment|here|inside|building|outside)$/i;

/**
 * Normalize chip labels (`explore-the-cell`) and typed lines to comparable text.
 */
function normalizeActionText(action: string): string {
  return (action ?? '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Circle's Price "get your bearings" / orient steps.
 */
export function isBearingsStyleObjective(description: string): boolean {
  const d = (description ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (!d) return false;
  return /\bbearings?\b/.test(d) || /\borient(?:ation|ing)?\b/.test(d);
}

/**
 * XP-D1 A2 — only an explicit Ping / System-bearings action pays a bearings objective.
 * Look-around / explore-the-cell / typed hello stay unpaid (26o / 28a).
 */
export function isBearingsPayAction(action: string): boolean {
  const a = normalizeActionText(action);
  if (!a) return false;
  if (/\bping\b/.test(a) && /\bbearings\b/.test(a)) return true;
  if (/\bping the system\b/.test(a)) return true;
  return false;
}

/**
 * True look-around / same-place re-scout.
 * Specific examine/inspect/listen of a named target is NOT look-around.
 */
export function isLookAroundAction(action: string): boolean {
  const a = normalizeActionText(action);
  if (!a) return false;
  if (/^(?:travel\s+toward|return\s+to)\b/.test(a)) return false;
  if (/\b(?:get|take)(?:\s+(?:your|my|our))?\s+bearings\b/.test(a)) return true;
  if (
    /\b(?:look\s+around|have\s+a\s+look|looking\s+around|whats?\s+near|what'?s\s+nearby|inspect\s+the\s+immediate|scout\s+the\s+(?:area|room|ruin|cell|chamber)|examine\s+the\s+(?:area|room|surroundings)|search\s+the\s+ruin\s+carefully|wait\s+and\s+listen)\b/.test(
      a
    )
    || /^(?:look|wait|observe)\b/.test(a)
    || /^(?:explore|scout)(?:\s+(?:here|inside|around))?$/.test(a)
  ) {
    return true;
  }
  const scout = a.match(
    /\b(?:explore|scout|search|inspect|examine|check|study|look(?:\s+at)?)\s+(?:the\s+|my\s+|this\s+|a\s+)?([\w\s'’.]{2,48}?)(?:\s+more\s+closely)?[.?!]?$/
  );
  const target = (scout?.[1] ?? '').replace(/\s+/g, ' ').trim();
  if (target && GENERIC_SCOUT_TARGET.test(target)) return true;
  return false;
}

function normalizeNpcKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
}

/** Story-significant person: opening card, bible roster, or a named person present here. */
function isSignificantNpc(state: GameState, m: NpcMemory): boolean {
  if ((state.openingEstablishment?.castNpcIds ?? []).includes(m.npcId)) return true;
  if ((m.facts ?? []).some((f) => /\bBible roster:/i.test(String(f)))) return true;
  const name = (m.npcName ?? '').trim();
  if (!name || /^(?:a|an|the)\s+/i.test(name)) return false;
  const present = (state.sceneFacts?.present ?? []).some((n) => String(n).trim().toLowerCase() === name.toLowerCase());
  return m.present === true || present;
}

/** 29s — harm a witness would see: a hard act that attacks a present local by name, or steals. */
function isWitnessedHarm(state: GameState, action: string): boolean {
  if (detectStanceTreatment(action) !== 'hard') return false;
  if (parsePlayerIntent(action).kind === 'attack') {
    const low = action.toLowerCase();
    return presentNpcNames(state).some((n) => low.includes(n.toLowerCase()));
  }
  return /\b(?:steal|steals|stole|rob|robs|robbed)\b/i.test(action);
}

export const DEED_FIRST_KILL = 'achv:first-kill';
export const DEED_FIGHTS_COUNT = 'achv:fights-won-3';
export const DEED_FIGHTS_CAPSTONE = 'achv:fights-won-10';
export const FIGHTS_COUNT_STEP = 3;
export const FIGHTS_CAPSTONE_STEP = 10;

/** Fights won or talked down: one paid `encounter:<id>:<turn>` key per fight (engineFight marks two ids on the same turn). */
export function fightsWon(keys: string[] | undefined): number {
  const turns = new Set<string>();
  for (const k of keys ?? []) {
    if (!k.startsWith('encounter:')) continue;
    turns.add(k.slice(k.lastIndexOf(':') + 1));
  }
  return turns.size;
}

/** The engine already recorded a kill (last kill on the scene, or a victory receipt). */
function hasKilled(state: GameState): boolean {
  if (state.sceneFacts?.lastKill?.outcome === 'victory') return true;
  return (state.arcDirector?.encounterClearedReceipts ?? []).some((r) => r.outcome === 'victory');
}

const RARITY_ORDER: Item['rarity'][] = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'];

/** A weapon the player owns (equipped first): its kind and grade. */
function ownedTool(state: GameState): { category: string; rank: number } | null {
  const tools = (state.inventory ?? []).filter((i) => /hand|weapon|main/i.test(i.slot ?? ''));
  const held = tools.find((i) => i.equipped) ?? tools[0];
  if (!held?.name) return null;
  const category = weaponCategory(held.name);
  if (category === 'unarmed') return null;
  return { category, rank: RARITY_ORDER.indexOf(held.rarity ?? 'Common') };
}

/**
 * One grade-1 chest item, rolled the way a finished settlement card rolls it. When the player owns a
 * weapon, a better one of the same kind wins, then the same kind, then the first roll.
 */
export function deedItem(state: GameState, key: string): Item | null {
  const tool = ownedTool(state);
  let first: Item | null = null;
  let sameKind: Item | null = null;
  for (let i = 0; i < 12; i++) {
    const loot = rollLoot({ profile: chestProfileForGrade(1), state, seed: `${state.seed ?? 'seed'}:${key}:${i}` });
    const item = loot.items[0];
    if (!item) continue;
    first ??= item;
    if (!tool || loot.categories[0] !== tool.category) continue;
    if (RARITY_ORDER.indexOf(item.rarity ?? 'Common') > tool.rank) return item;
    sameKind ??= item;
  }
  return sameKind ?? first;
}

/**
 * Apply one turn of milestone XP. Idempotent via sandboxAwardKeys.
 * Also stamps hub visits on the places ledger (unchanged behaviour).
 */
export function applySandboxXpAwards(
  state: GameState,
  opts: {
    playerAction: string;
    locationName?: string;
    previousLocationName?: string;
    questsBefore: Quest[];
    questsAfter: Quest[];
    events: GameEvent[];
    encounterCleared?: boolean;
    enemyKilled?: boolean;
    /** 28a — the encounter that was live at the start of this turn (for CR / boss). */
    endedEncounter?: ActiveEncounter | null;
    turn: number;
    /** 29s — the turn's code check result; a failed check never resolves a card's stake. */
    checkSucceeded?: boolean;
    /** A rolled (not skipped) CHA check passed this turn. */
    socialCheckSucceeded?: boolean;
    /** A rolled (not skipped) INT/WIS check passed this turn. */
    discoveryCheckSucceeded?: boolean;
  }
): SandboxXpResult {
  // A housing with experience off still pays and records every award, hidden: no XP line.
  const xpHidden = hidesPart(state.systemHousing, 'experience');
  const xpNotes: string[] = [];
  const awardKeys = [...(state.sandboxAwardKeys ?? [])];
  let xp = 0;
  let places = [...(state.places ?? [])];
  const mode = state.engineMode;
  const level = state.character?.level ?? 1;
  const partySize = 1 + (state.companions ?? []).filter((c) => c.type === 'party' && !c.sidekick).length;
  const areaOpts = milestoneAreaOpts(state);

  const day = Math.floor(Number(state.worldLedger?.clock?.day ?? 0)) || 0;
  const smallDayPrefix = `${SMALL_XP_DAY_KEY}${day}:`;
  const pay = (
    key: string,
    kind: MilestoneKind,
    label: string,
    cr?: string | number | null,
    count?: number,
    foeLevel?: number,
    extra?: { contentLevel?: number; repeatShare?: number; alsoKeys?: string[] }
  ): number => {
    if (hasAward(awardKeys, key)) return 0;
    awardKeys.push(key);
    for (const k of extra?.alsoKeys ?? []) {
      if (!hasAward(awardKeys, k)) awardKeys.push(k);
    }
    const r = milestoneXp(mode, kind, {
      level,
      partySize,
      cr,
      count,
      strictness: state.gmStrictness,
      ...areaOpts,
      foeLevel,
      contentLevel: extra?.contentLevel,
      repeatShare: extra?.repeatShare,
    });
    if (r.amount <= 0) {
      if (r.detail === NO_CR_XP_REASON) xpNotes.push(`XP: none (${label} — ${r.detail})`);
      return 0;
    }
    if (SMALL_KINDS.has(kind)) {
      if (awardKeys.filter((k) => k.startsWith(smallDayPrefix)).length >= SMALL_XP_PER_DAY) return 0;
      awardKeys.push(`${smallDayPrefix}${key}`);
    }
    xp += r.amount;
    xpNotes.push(`XP Gained: ${r.amount} (${label}${r.detail ? ` — ${r.detail}` : ''})`);
    return r.amount;
  };

  const loc = opts.locationName ?? state.currentLocation;
  const prevLoc = (opts.previousLocationName ?? '').trim().toLowerCase();
  const locKey = (loc ?? '').trim().toLowerCase();
  const locationChanged = !!locKey && !!prevLoc && locKey !== prevLoc;
  const lookAround = isLookAroundAction(opts.playerAction);
  const hub = matchHub(hubsForBibleId(state.campaignBibleId), loc);
  const action = (opts.playerAction ?? '').trim();

  // A place pays only when a quest objective sends the player there or a rolled discovery check finds it.
  const openObjectives = opts.questsBefore.flatMap((q) =>
    (q.objectives ?? []).filter((o) => !o.completed).map((o) => (o.description ?? '').toLowerCase())
  );
  const placeEarned = (name: string): boolean => {
    const n = name.replace(/\s+/g, ' ').trim().toLowerCase();
    if (!n) return false;
    return opts.discoveryCheckSucceeded === true || openObjectives.some((d) => d.includes(n));
  };

  // Significant place: first real arrival at a named hub. The opening place is never "reached".
  if (hub) {
    const arrived = locationChanged || /^(?:travel\s+toward|return\s+to)\b/i.test(action);
    if (arrived && placeEarned(hub.name)) pay(`discover-hub:${hub.id}`, 'significantPlace', `reached ${hub.name}`);
    const placeId = placeIdFromName(hub.name);
    const existing = places.find(
      (p) => p.id === placeId || p.name.toLowerCase() === hub.name.toLowerCase()
    );
    if (!lookAround) {
      if (existing) {
        places = places.map((p) =>
          p.id === existing.id ? { ...p, lastVisitedTurn: opts.turn, arcStatus: p.arcStatus ?? 'visited' } : p
        );
      } else if (arrived) {
        places.push({
          id: placeId,
          name: hub.name,
          aliases: hubAliasLabels(hub),
          threatTier: hub.threatTier,
          mapScale: 'street',
          arcStatus: 'visited',
          lastVisitedTurn: opts.turn,
        });
      }
    } else if (existing && existing.lastVisitedTurn != null) {
      places = places.map((p) => (p.id === existing.id ? { ...p, lastVisitedTurn: opts.turn } : p));
    }
  }

  // Encounter end: victory, parley, or engine-recognised alternative win (intimidate / spare / trap).
  // Escape / defeat / capture pay nothing. Farm ladder is the one owner (fightRepeatKey).
  const ended = opts.endedEncounter ?? null;
  let wonThisTurn = opts.enemyKilled === true;
  let bossWon = false;
  if (ended && opts.encounterCleared !== false && !state.activeEncounter) {
    const receipts = state.arcDirector?.encounterClearedReceipts ?? [];
    const rec = [...receipts].reverse().find((r) => r.name === ended.name && r.turn >= opts.turn - 2);
    const outcome = rec?.outcome ?? (opts.enemyKilled ? 'victory' : ended.terminalOutcome);
    const reason = `${rec?.resolutionReason ?? ''} ${ended.terminalOutcome ?? ''}`.toLowerCase();
    const altWin =
      /\b(?:intimidat|scare(?:d)?\s+off|threaten(?:ed)?\s+away|spare(?:d)?|trap(?:ped)?|ambush(?:ed)?\s+clear)\b/.test(
        reason
      )
      || /\b(?:intimidat|spare|trap)\b/.test((opts.playerAction ?? '').toLowerCase())
        && (outcome === 'victory' || outcome === 'parleyResolved');
    const paysFight =
      outcome === 'victory' || outcome === 'parleyResolved' || (altWin && outcome !== 'escape' && outcome !== 'defeat' && outcome !== 'capture');
    if (outcome === 'victory' || altWin) wonThisTurn = true;
    if ((outcome === 'victory' || altWin) && encounterKind(ended) === 'boss') bossWon = true;
    if (paysFight) {
      const placeId = placeIdFromName(loc ?? state.currentLocation ?? 'here');
      const farmKey = fightRepeatKey(placeId, ended.name);
      const farmN = mode === 'dnd' || mode === 'pyoa' ? 0 : countFightRepeats(awardKeys, farmKey);
      const farmShare = mode === 'dnd' || mode === 'pyoa' ? 1 : repeatShare(farmN);
      const label =
        outcome === 'victory' && !altWin
          ? `defeated ${ended.name}`
          : outcome === 'parleyResolved'
            ? `resolved ${ended.name}`
            : `resolved ${ended.name}`;
      pay(
        `encounter:${ended.encounterId ?? normalizeNpcKey(ended.name)}:${rec?.turn ?? opts.turn}`,
        encounterKind(ended),
        label,
        mode === 'dnd' ? realEncounterCr(ended) : ended.cr,
        ended.count,
        ended.level,
        {
          repeatShare: farmShare,
          alsoKeys: mode === 'dnd' || mode === 'pyoa' ? [] : [`${farmKey}:${farmN}`],
        }
      );
    }
  }

  // Dungeon cleared (closeDungeon marks the site place 'cleared').
  for (const p of places) {
    if (p.arcStatus === 'cleared') pay(`dungeon-clear:${p.id}`, 'dungeonCleared', `cleared ${p.name}`);
  }

  // Significant person: someone on the opening card or bible roster, here, won over by a passed social check.
  const memories = state.npcMemories ?? [];
  if (
    opts.socialCheckSucceeded === true
    && /\b(?:ask|talk|speak|tell|greet|approach|inquire|press|offer|persuade|convince|negotiate|bargain|bribe|intimidate|threaten)\b/i.test(action)
  ) {
    const low = action.toLowerCase();
    const present = new Set((state.sceneFacts?.present ?? []).map((n) => String(n).trim().toLowerCase()));
    for (const m of memories) {
      if (!isSignificantNpc(state, m)) continue;
      const names = [m.npcName, ...(m.aliases ?? [])].map((n) => (n ?? '').trim().toLowerCase()).filter(Boolean);
      const here = m.present === true || names.some((n) => present.has(n));
      if (!here || !names.some((n) => low.includes(n))) continue;
      pay(`npc-meet:${normalizeNpcKey(m.npcName)}`, 'significantPerson', `met ${m.npcName}`);
    }
  }

  // Quest steps and quest completion. Engine owns XP — Quest.rewards.xp is ignored (AI hint only).
  // A quest born this turn (floor bounty / favour / reveal) is not in questsBefore — still pay when
  // stages or completion flip on this turn. Spacing-window deferrals never swallow XP.
  const beforeById = new Map(opts.questsBefore.map((q) => [q.id, q]));
  const completedNow: Array<{ quest: Quest; paid: number; share: number }> = [];
  for (const after of opts.questsAfter) {
    // XP-D1 OPEN2 — Opening Rite fill is the only L1→L2 pay for that quest; never also
    // pay quest-step / quest-complete / First Steps off the rite journal row.
    if (isOpeningRiteQuestId(after.id)) continue;
    const before = beforeById.get(after.id);
    // Missing before ⇒ treat as brand-new active with nothing done yet.
    const beforeStatus = before?.status ?? 'active';
    const beforeDone = new Set((before?.objectives ?? []).filter((o) => o.completed).map((o) => o.id));
    // AI-supplied rewards.xp must never become the paid amount (kept on the quest for item hints only).
    void after.rewards?.xp;
    const qLevel = engineQuestLevel(level, after, areaOpts.areaLevel);
    // Same giver+quest identity: one ladder index for all steps of this instance (not per objective).
    const identity = questIdentity(after);
    const stepN = mode === 'dnd' || mode === 'pyoa' ? 0 : countIdentitySteps(awardKeys, identity);
    const stepShare = mode === 'dnd' || mode === 'pyoa' ? 1 : repeatShare(stepN);
    let pushedStepRound = mode === 'dnd' || mode === 'pyoa';
    for (const obj of after.objectives ?? []) {
      if (!obj.completed || beforeDone.has(obj.id)) continue;
      // Look-around / explore never pay a quest tick (26o). Bearings / orient pay only on
      // an explicit Ping action (XP-D1 A2) — not on look-around, explore-the-cell, or hello.
      if (lookAround) continue;
      if (isBearingsStyleObjective(obj.description) && !isBearingsPayAction(opts.playerAction)) continue;
      const label = stepChip(obj) ?? obj.description.replace(/\s+/g, ' ').replace(/[.!?]+$/, '').trim();
      pay(`quest-tick:${after.id}:${obj.id}`, 'questStep', `quest step: ${label}`, undefined, undefined, undefined, {
        contentLevel: qLevel,
        repeatShare: stepShare,
        alsoKeys: pushedStepRound ? [] : [questStepRepeatKey(identity, stepN)],
      });
      pushedStepRound = true;
    }
    if (after.status === 'completed' && beforeStatus !== 'completed') {
      // Per-quest-id idempotency (one instance never pays twice) + giver::task identity ladder.
      const n = countIdentityCompletions(awardKeys, identity);
      const share = mode === 'dnd' || mode === 'pyoa' ? 1 : repeatShare(n);
      const paid = pay(`quest-complete:${after.id}`, 'questComplete', `quest complete: ${after.name}`, undefined, undefined, undefined, {
        contentLevel: qLevel,
        repeatShare: share,
        alsoKeys: mode === 'dnd' || mode === 'pyoa' ? [] : [questCompleteRepeatKey(identity, n)],
      });
      completedNow.push({ quest: after, paid, share });
    }
  }

  // 29s — picking a card chip takes the card (no pay); a later turn that resolves its stake finishes it once.
  const lootNotes: string[] = [];
  const items: Item[] = [];
  let npcRelationships: NonNullable<GameState['arcDirector']>['npcRelationships'] | undefined;
  let gold = 0;

  // Brief 104 — the final quest of a chain pays the capped chain bonus on its engine completion XP (after the
  // repeat ladder), plus the row's extra loot roll at the chain's highest band. Tabletop keeps SRD XP as written.
  for (const { quest, paid } of completedNow) {
    const bonus = finalChainBonus(opts.questsAfter, quest);
    const key = `chain-bonus:${quest.chain?.id}`;
    if (!bonus || hasAward(awardKeys, key)) continue;
    awardKeys.push(key);
    const label = `chain bonus: ${bonus.length} quests`;
    const extraXp = mode === 'dnd' ? 0 : Math.round(paid * bonus.xpPct);
    if (extraXp > 0) {
      xp += extraXp;
      xpNotes.push(`XP Gained: ${extraXp} (${label}, +${Math.round(bonus.xpPct * 100)}%)`);
    }
    if (!bonus.extraLoot) continue;
    const loot = rollLoot({
      profile: chestProfileForGrade(1),
      state,
      seed: `${state.seed ?? 'seed'}:${key}`,
      tier: bonus.band,
      rarityStep: bonus.rarityStep,
      maxRarity: bonus.maxRarity,
    });
    for (const item of loot.items) {
      items.push(item);
      lootNotes.push(`Loot: [${item.rarity}] ${item.name} (${label})`);
    }
    if (loot.gold > 0) {
      gold += loot.gold;
      lootNotes.push(`Gold: +${loot.gold} (${label})`);
    }
  }
  // D-144 — every quest completed this turn pays level-scaled gold; the final quest of a chain adds the
  // chain's gold percentage on it, and a chain of 4-5 adds its standing step. Receipts are STATUS lines only.
  let factionStandings: FactionStanding[] | undefined;
  if (!replayPreFeature()) {
    for (const { quest, share } of completedNow) {
      const goldKey = `quest-gold:${quest.id}`;
      if (hasAward(awardKeys, goldKey)) continue;
      awardKeys.push(goldKey);
      const base = questCompletionGold(level, share);
      gold += base;
      lootNotes.push(`Gold: +${base} (quest complete: ${quest.name})`);
      const bonus = finalChainBonus(opts.questsAfter, quest);
      if (!bonus) continue;
      const label = `chain bonus: ${bonus.length} quests`;
      const extraGold = Math.round(base * bonus.goldPct);
      if (extraGold > 0) {
        gold += extraGold;
        lootNotes.push(`Gold: +${extraGold} (${label}, +${Math.round(bonus.goldPct * 100)}%)`);
      }
      if (bonus.standingSteps <= 0) continue;
      const standings = factionStandings ?? state.worldLedger?.factionStandings;
      const target = questStandingTarget(quest, standings, loc);
      if (!target) continue;
      factionStandings = addStandingSteps(standings, target, bonus.standingSteps, `Chain of ${bonus.length} quests completed.`);
      lootNotes.push(`Standing: +${bonus.standingSteps} with ${target.name} (${label})`);
    }
  }

  const cardLocations = [opts.previousLocationName, loc];
  const chipCard = settlementCardForChip({ ...state, places }, action, cardLocations);
  if (chipCard) {
    if (chipCard.takenTurn == null) places = takeSettlementQuestCard(places, chipCard.id, opts.turn);
  } else {
    const resolved = settlementCardResolvedBy({ ...state, places }, action, cardLocations, opts.turn, {
      checkSucceeded: opts.checkSucceeded,
      lookAround,
    });
    const fin = resolved ? finishSettlementQuestCard({ ...state, places, sandboxAwardKeys: awardKeys }, resolved.id) : null;
    if (fin?.card && fin.awardKey) {
      places = fin.places;
      awardKeys.push(fin.awardKey);
      xp += fin.xp;
      xpNotes.push(...fin.notes);
      lootNotes.push(...fin.lootNotes);
      if (fin.item) items.push(fin.item);
      npcRelationships =
        applyWitnessedDeed(state.arcDirector?.npcRelationships, {
          kind: 'good',
          id: fin.card.id,
          turn: opts.turn,
          witnesses: presentNpcNames(state),
        }) ?? undefined;
    }
  }

  // 29s — harm the NPCs here saw (attacking a local by name, or stealing at a settlement place).
  if (settlementPlaceHere({ places, currentLocation: loc ?? '' }) && isWitnessedHarm(state, action)) {
    npcRelationships =
      applyWitnessedDeed(npcRelationships ?? state.arcDirector?.npcRelationships, {
        kind: 'harm',
        id: String(opts.turn),
        turn: opts.turn,
        witnesses: presentNpcNames(state),
      }) ?? npcRelationships;
  }

  // Main-path spine: the node walk is the main quest even when no journal objective ticks.
  const spine = state.pyoaSpine;
  if (spine?.visited?.length) {
    // Only the node the player stands on can pay, and only when earned (choosing a road pays nothing).
    const current = spine.visited.length > 1 ? spine.visited[spine.visited.length - 1] : undefined;
    const place = current ? getSpineNode(current)?.place?.replace(/\s+/g, ' ').trim() : undefined;
    if (place && placeEarned(place)) pay(`spine-place:${place.toLowerCase()}`, 'significantPlace', `reached ${place}`);
    if (spine.endingId) pay(`spine-ending:${spine.endingId}`, 'questComplete', 'main path: an ending reached');
  }

  // LitRPG achievement (engine event, no AI): the first quest step.
  if (mode === 'litrpg') {
    const firstStep = awardKeys.some((k) => k.startsWith('quest-tick:') || k.startsWith('quest-complete:'));
    if (firstStep) pay('achv:first-steps', 'achievement', 'Achievement: First Steps');
  }

  // 29z1 — fight deeds the engine already counts (first kill; fights won), paid once each by mode.
  // Tabletop pays a fight by challenge rating only: no deed XP there.
  if (mode === 'litrpg' || mode === 'rpg') {
    const payDeed = (key: string, step: DeedStep, label: string): boolean => {
      if (hasAward(awardKeys, key)) return false;
      awardKeys.push(key);
      const r = deedXp(mode, step, { level, strictness: state.gmStrictness, ...areaOpts });
      if (r.amount > 0) {
        xp += r.amount;
        xpNotes.push(`XP Gained: ${r.amount} (${label}${r.detail ? ` — ${r.detail}` : ''})`);
      }
      return true;
    };
    const grant = (key: string, label: string) => {
      const item = deedItem(state, key);
      if (!item) return;
      items.push(item);
      lootNotes.push(`Loot: [${item.rarity}] ${item.name} (${label})`);
    };
    if ((wonThisTurn || hasKilled(state)) && payDeed(DEED_FIRST_KILL, 'first', 'Achievement: First Kill') && mode === 'rpg') {
      grant(DEED_FIRST_KILL, 'Achievement: First Kill');
    }
    const won = fightsWon(awardKeys);
    if (won >= FIGHTS_COUNT_STEP) payDeed(DEED_FIGHTS_COUNT, 'count', `Achievement: ${FIGHTS_COUNT_STEP} fights won`);
    if (won >= FIGHTS_CAPSTONE_STEP) payDeed(DEED_FIGHTS_CAPSTONE, 'capstone', `Achievement: ${FIGHTS_CAPSTONE_STEP} fights won`);
  }

  // LitRPG achievements pay their reward box and any title (rules/achievements); the notices ride with the loot.
  if (mode === 'litrpg') {
    const deeds = settleDeeds(state, {
      awardKeys,
      bossWon,
      skillEvolved: (state.character?.namedSkills ?? []).some((r) => !!r.evolvedTo),
    });
    awardKeys.splice(0, awardKeys.length, ...deeds.awardKeys);
    items.push(...deeds.items);
    lootNotes.push(...deeds.notes);
  }

  void opts.events;
  // STATUS may hide XP lines (leftover_pocket); Check System inbox still needs the same lines.
  return {
    xp,
    notes: xpHidden ? [] : xpNotes,
    noticeNotes: xpNotes,
    awardKeys,
    places,
    items,
    lootNotes,
    gold,
    npcRelationships,
    factionStandings,
  };
}
