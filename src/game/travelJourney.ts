/** Travel legs, clock, road meetings, Extended Travel, camp (SRD 5.2.1). */
import { encounterOpenerIdea, openerIdeaFact, openerIdeaGist, pickOpenerIdea } from './openerIdeas';
import type {
  ActiveEncounter,
  GameState,
  HouseRules,
  JourneyTerrain,
  Weather,
  RoadCampOutcome,
  RoadEncounter,
  RoadEncounterKind,
  RouteStop,
  TimeOfDay,
  TravelJob,
  TravelJourney,
  WorldAtlasState,
} from './types';
import { resolveLocalAreaLevel, resolveThreatTier } from './placeAuthority';
import { tickAwayAttunements } from './rules/magicItems';
import { noteLegendsTold, retireQuietLegends } from './legends';
import { DEFAULT_HOUSE_RULES, houseRulesOf, pillarCopies } from './rules/houseRules';
import { hoursAtPace, paceCheckAdv, paceTag } from './rules/travelPace';
import {
  AUTO_CAMP_EXHAUSTION,
  mapPushOnIntent,
  type PushOnIntent,
  pushOnChoiceSet,
  pushOnConfirmFacts,
} from './rules/pushOnChoice';
import {
  CAMP_CHIP,
  CAMP_WATCHES,
  EXHAUSTION_DEATH,
  FIND_FACT,
  JOB_CHIP,
  MEETING_LOOK,
  MEETING_WANT,
  PLEA_HELP,
  PUSH_ON_CHIP,
  STARVE_DAYS,
  TRAVEL_DAY_HOURS,
  TRAVEL_JOB,
  TRAVEL_JOBS,
  TRAVEL_ON_CHIP,
  WATCH_HOURS,
  eatRation,
  encounterDistanceFt,
  exhaustionD20,
  exhaustionLevel,
  extendedTravelDc,
  gainExhaustion,
  makeRouteStops,
  meetingOn,
  minEncounterDistanceFt,
  needsNavigation,
  routeKey,
  terrainRow,
  travelEngineChip,
  weatherFor,
  weatherRuleOf,
} from './rules/travelDay';
import { modeProfile } from './rules/modeProfile';
import { HUNT_ANIMAL_PAD, isHuntPad } from './rules/wildlifeConfig';
import { commitDeath, isDead } from './rules/death';
export { roadDeathBookProse, travelBeatFact } from './roadDeath';
import { combineAdv, formatCheckRecord, proficiencyBonus, resolveCheckRecord, type CheckMod, type CheckResultRecord } from './checkRules';
import { skillCheckMods } from './checkMath';
import { isVr1RollLine, outcomeFactFromRecord } from './rules/rollView';
import { applyCampRest } from './recoveryRules';
import { sidekickOf } from './rules/sidekick';
import { recruitedCompanions, settleCampTalk } from './rules/companions';
import { rollLoot } from './lootTableRegistry';
import { gainLootMoney, lootMoneyText } from './rules/coins';
import { discoveryXpAmount } from './discoveryXpLedger';
import { applyCharacterXpGain } from './characterXp';
import { hidesPart } from './systemHousing';
import { deriveTabletopSheet } from './tabletop/characterBuild';
import { blockWithinXp, statBlockForEncounter } from './rules/srdMonsters';
import { encounterXpBudget, foesWithinBudget } from './xpRules';
import {
  hasWholeHubPhrase,
  hubAliasLabels,
  hubsForBibleId,
  isLeaveSceneAction,
  matchHub,
  parseTravelDestination,
  resolveLeaveSceneDestination,
} from './outdoorHubs';
import { dungeonRoomPlace, isPlaceOpenForExit, resolvePlace } from './places';
import { typedDestination, staysPut } from './placeSeek';
import { fuzzyTypedPhrase } from './typedNameMatch';
import { findSettlement } from './worldMapAuthority';
import { groundOfPlace } from './placeGround';
import { engineAllowsCombat } from './beatContract';
import { initEncounterTerminal } from './encounterTerminalFsm';
import { buildHereSpot, isOutOfTalkingRange, TALKING_RANGE_FT, withinPlaceSpot } from './hereSpot';
import { presentNpcRecords } from './npcRecords';
import { applyPresenceFacts, emptyPresenceFacts, exitNpc, seat, withMemoryPresentFlag } from './presentAuthority';
import { UNDERWAY_HERE, underwayHereLabel } from './locationName';
import { createHashRng, hashUnit, keyedRng } from './seededRng';
import { nameWords, pickPersonName } from './personNames';
import { replayPreFeature } from './replaySeam';
import { campAt, campEncounter, campHeadcount, campMemoryFact, campPeople, placeRoadCamp, recordCampOutcome } from './roadCamps';
import { resolveActionIdFromState, verbFromActionId } from './completedEventPacket';
import { resolveCampRob } from './lockAttempt';
import { recordPersonSeen, tag } from './timeline';
import { isLockablePcName } from './pcNameAuthority';
import { isSpeechOrProtest, parsePlayerIntent } from './intentParser';
import { barredExitBlocksTravel } from './scenePhysical';
import { inferIntent, PlayerIntent } from './intentEnums';
import { convertWriterCueFact, hasWriterCueChrome, plainFromWriterCueSentence } from './writerCueLines';
import { isBookForbiddenLedgerLine, ledgerLineToBookProse } from './ledgerToProse';
import type { JourneyMeetingApproach } from './journeyVerb';
export { isBookForbiddenLedgerLine } from './ledgerToProse';
export { JOURNEY_APPROACH_VERB, journeyVerbForActionId } from './journeyVerb';
export type { JourneyMeetingApproach, JourneyVerb } from './journeyVerb';
interface Endpoint {
  name: string;
  regionId?: string;
  /** A named place on the map (hub / settlement / region), not a room or a scene line. */
  mapped: boolean;
  outside: boolean;
  text: string;
  /** Threat tier of the place when the map knows it. */
  tier?: number;
  /** Ruin / graveyard / crypt / old battlefield. */
  haunted: boolean;
  /** D-147 — ground stored on the place record. */
  ground?: JourneyTerrain;
}
const OUTSIDE_KINDS = new Set(['landmark', 'ruin', 'fort', 'shore']);
const WILD_TEXT =
  /\b(forest|woods?|timber|pines?|treeline|trees|trail|road|track|march|marsh|reeds?|fen|bog|swamp|moor|hills?|mountains?|pass|ridge|wilds?|wilderness|steppe|dunes?)\b/i;
const HAUNT_TEXT =
  /\b(ruins?|ruined|graves?|graveyards?|cemeter(?:y|ies)|crypts?|tombs?|barrows?|ossuar(?:y|ies)|catacombs?|mausoleums?|battlefields?|battlegrounds?|haunted|undead)\b/i;
const TERRAIN_TESTS: Array<[JourneyTerrain, RegExp]> = [
  ['forest', /\b(forest|woods?|woodland|timber|pines?|treeline|trees)\b/i],
  ['marsh', /\b(marsh|reeds?|wetland|fen|bog|swamp|mire)\b/i],
  ['mountain', /\b(mountains?|pass|ridge|switchbacks?|highland|snowfields?|stair)\b/i],
  ['coast', /\b(coast(?:al)?|shore|sea|beach|tide|island|surf|reef)\b/i],
  ['streets', /\b(urban|city|streets?|district|ward|market|alley|metro)\b/i],
];
const GROUND_LABEL: Record<JourneyTerrain, string> = {
  forest: 'Forest path',
  marsh: 'Marsh track',
  mountain: 'Mountain pass',
  coast: 'Coast road',
  streets: 'Back streets',
  road: 'Open road',
};
export { UNDERWAY_HERE };
const ROAD_LABELS = new Set([...Object.values(GROUND_LABEL), UNDERWAY_HERE].map((l) => l.toLowerCase()));
/** Every route name the engine hands the writer: the ground labels, this trip's HERE words, its two ends. */
export function routeNames(state: Pick<GameState, 'journey'>): string[] {
  return [
    ...Object.values(GROUND_LABEL),
    UNDERWAY_HERE,
    underwayHereLabel(state) ?? '',
    state.journey?.ground ?? '',
    state.journey?.from ?? '',
    state.journey?.to ?? '',
  ].filter((n) => !!n.trim());
}
const tidy = (s: string | undefined | null) => (s ?? '').replace(/\s+/g, ' ').trim();
/** A road label or the underway HERE: journey state, never a place. */
export function isRoadLabel(name: string | undefined | null): boolean {
  return ROAD_LABELS.has(tidy(name).toLowerCase());
}
/** A road label, or the trip's own HERE words while underway: never a place card or a place ref. */
export function isTripHere(state: Pick<GameState, 'journey'>, name: string | undefined | null): boolean {
  if (isRoadLabel(name)) return true;
  const trip = underwayHereLabel(state);
  return !!trip && tidy(name).toLowerCase() === trip.toLowerCase();
}
/** The last real place on the trip: its origin, else the last visited place card that is not a road. */
function journeyOrigin(state: Pick<GameState, 'journey' | 'places' | 'currentLocation'>): string {
  const locked = tidy(state.journey?.origin);
  if (locked && !isRoadLabel(locked)) return locked;
  const from = tidy(state.journey?.from);
  if (from && !isRoadLabel(from)) return from;
  const visited = (state.places ?? [])
    .filter((p) => tidy(p.name) && !isRoadLabel(p.name) && typeof p.lastVisitedTurn === 'number')
    .sort((a, b) => (b.lastVisitedTurn ?? 0) - (a.lastVisitedTurn ?? 0));
  if (visited[0]) return tidy(visited[0].name);
  const here = tidy(state.currentLocation);
  return isRoadLabel(here) ? '' : here;
}

const HERE_NEST = /\s+[—–]\s+/;

/**
 * Place the party travels from: a hub leaf under a nested "Parent — Hub" street HERE,
 * else the dungeon title / room place, else the raw HERE label.
 * Live fault: hub arrivals nested as Parent — Hub so the next Travel left HERE unchanged.
 */
function travelHerePlace(
  state: Pick<GameState, 'currentLocation' | 'campaignBibleId' | 'places' | 'activeDungeon' | 'journey'>
): string {
  const raw = tidy(state.currentLocation);
  if (!raw || isRoadLabel(raw)) return journeyOrigin(state);
  const parts = raw.split(HERE_NEST);
  if (parts.length >= 2) {
    const leaf = (parts[parts.length - 1] ?? '').trim();
    const hub = matchHub(hubsForBibleId(state.campaignBibleId), leaf);
    if (hub) return hub.name;
    const known = resolvePlace(state.places, leaf);
    if (known && !known.closed && known.arcStatus !== 'closed') return known.name;
  }
  return dungeonRoomPlace(state, raw) ?? raw;
}

/** Same place by hub / place-record id, not substring includes (those stuck Travel at a nested HERE). */
function sameTravelPlace(
  state: Pick<GameState, 'campaignBibleId' | 'places'>,
  a: string,
  b: string
): boolean {
  const left = tidy(a);
  const right = tidy(b);
  if (!left || !right) return false;
  if (left.toLowerCase() === right.toLowerCase()) return true;
  const hubs = hubsForBibleId(state.campaignBibleId);
  const ha = matchHub(hubs, left);
  const hb = matchHub(hubs, right);
  if (ha && hb && ha.id === hb.id) return true;
  const pa = resolvePlace(state.places, left);
  const pb = resolvePlace(state.places, right);
  return !!pa && !!pb && pa.id === pb.id;
}

/** Hub / place display name for HERE and receipts. Typed action ids may keep the hub key. */
function travelDisplayName(
  state: Pick<GameState, 'campaignBibleId' | 'places'>,
  raw: string,
): string {
  const name = tidy(raw);
  if (!name) return name;
  const hub = matchHub(hubsForBibleId(state.campaignBibleId), name);
  if (hub?.name) return hub.name;
  const place = resolvePlace(state.places, name);
  return place?.name ?? name;
}

/**
 * True when the action names this known place. The place string comes from journey / exit
 * typed fields (j.from, j.to, origin) — not extracted by parsing label grammar.
 */
function actionNamesPlace(input: string, place: string): boolean {
  const needle = tidy(place).toLowerCase();
  return needle.length >= 2 && tidy(input).toLowerCase().includes(needle);
}

/**
 * Brief 14 click ids for travel / journey continue. Structural id shapes only — not free-text
 * English. `exit:Dest:travel` must not be read as leave-the-scene (the path segment is "exit").
 */
type TravelActionId =
  | { kind: 'to'; dest: string };

function parseTravelActionId(raw: string): TravelActionId | null {
  const t = tidy(raw);
  if (!t) return null;
  const exit = /^exit:(.+):travel$/i.exec(t);
  if (exit?.[1]) return { kind: 'to', dest: tidy(exit[1]) };
  const hub = /^INTENT_TRAVEL_HUB\|(.+)$/i.exec(t);
  if (hub?.[1]) return { kind: 'to', dest: tidy(hub[1]) };
  return null;
}

function turnBackAlong(state: GameState, j: TravelJourney): TravelCommit {
  const origin = tidy(j.origin) || tidy(j.from);
  const aimedToward = tidy(j.aimedToward) || tidy(j.to);
  const back: TravelJourney = {
    ...j,
    from: j.to,
    to: j.from,
    legsDone: j.legsTotal - j.legsDone,
    origin,
    aimedToward,
    reachedDestination: false,
    reversing: true,
  };
  const stamped = stampRoadProvenance({ ...state, journey: back }, {
    origin,
    aimedToward,
    reachedDestination: false,
    reversing: true,
  });
  const out = stepAlong(stamped, back);
  const ground = (out.state.journey?.ground ?? back.ground).toLowerCase();
  const withProv = stampRoadProvenance(out.state, {
    origin,
    aimedToward,
    reachedDestination: false,
    reversing: true,
  });
  if (out.arrived) {
    return {
      ...out,
      state: withProv,
      receipt: `${out.receipt ?? `Travel: reversing back to ${origin}`}; ${aimedToward} was never reached and was not departed`,
      facts: [
        ...(out.facts ?? []),
        `You turned back toward ${origin}. You never reached ${aimedToward} and did not leave it.`,
      ],
    };
  }
  return {
    ...out,
    state: withProv,
    receipt: `${out.receipt ?? `Travel: reversing on the ${ground} back toward ${origin}`}; ${aimedToward} was never reached`,
    facts: [
      ...(out.facts ?? []),
      `You are reversing on the road from the midpoint back toward ${origin}. You have not reached or departed ${aimedToward}.`,
    ],
  };
}

function stampRoadProvenance(
  state: GameState,
  road: NonNullable<GameState['sceneFacts']>['roadProvenance'],
): GameState {
  if (!road) return state;
  const facts = state.sceneFacts ?? emptyPresenceFacts(state.turn ?? 0);
  return { ...state, sceneFacts: { ...facts, roadProvenance: road } };
}
/** Hours per leg on each kind of ground. A short step inside a place is STEP_HOURS. */
const LEG_HOURS: Record<JourneyTerrain, number> = {
  streets: 0.5,
  road: 2,
  coast: 2,
  forest: 3,
  marsh: 3,
  mountain: 4,
};
const STEP_HOURS = 0.25;
const MAX_LEGS = 4;
function endpointFor(state: GameState, rawName: string): Endpoint {
  const name = (rawName ?? '').replace(/\s+/g, ' ').trim();
  const atlas = state.worldAtlas;
  const hub = matchHub(hubsForBibleId(state.campaignBibleId), name);
  const place = resolvePlace(state.places, hub?.name ?? name) ?? resolvePlace(state.places, name);
  const settlement = findSettlement(atlas, hub?.name ?? name) ?? findSettlement(atlas, name);
  const region = atlas?.regions.find(
    (r) => r.id === name.toLowerCase() || r.name.toLowerCase() === name.toLowerCase()
  );
  const text = [
    hub?.blurb,
    settlement?.blurb,
    settlement?.biome,
    place?.biome,
    place?.description,
    region?.blurb,
    ...(region?.tags ?? []),
  ]
    .filter(Boolean)
    .join(' ');
  const kind = settlement?.kind ?? place?.settlementKind;
  const outside =
    (hub?.threatTier ?? 0) >= 3
    || (!!kind && OUTSIDE_KINDS.has(kind))
    || WILD_TEXT.test(`${hub?.blurb ?? ''} ${settlement?.blurb ?? ''} ${place?.description ?? ''}`);
  const tier = hub?.threatTier ?? place?.threatTier ?? (kind && OUTSIDE_KINDS.has(kind) ? 2 : undefined);
  return {
    name,
    regionId: settlement?.regionId ?? place?.regionId ?? region?.id ?? atlas?.currentRegionId,
    mapped: !!(hub || settlement || region),
    outside,
    text,
    tier: typeof tier === 'number' && Number.isFinite(tier) ? tier : undefined,
    haunted: kind === 'ruin' || HAUNT_TEXT.test(text),
    ground: groundOfPlace(state, place ?? undefined, hub?.name ?? name),
  };
}
/** Shortest region path on the atlas graph (inclusive), or null when unconnected. */
function regionPath(atlas: WorldAtlasState, fromId: string, toId: string): string[] | null {
  if (fromId === toId) return [fromId];
  const prev = new Map<string, string>([[fromId, '']]);
  const queue = [fromId];
  while (queue.length) {
    const at = queue.shift()!;
    const region = atlas.regions.find((r) => r.id === at);
    for (const next of region?.connections ?? []) {
      if (prev.has(next)) continue;
      prev.set(next, at);
      if (next === toId) {
        const path = [toId];
        let step = at;
        while (step) {
          path.unshift(step);
          step = prev.get(step) ?? '';
        }
        return path;
      }
      queue.push(next);
    }
  }
  return null;
}
function regionText(atlas: WorldAtlasState | null | undefined, id: string | undefined): string {
  const r = id ? atlas?.regions.find((x) => x.id === id) : undefined;
  return r ? `${r.blurb} ${(r.tags ?? []).join(' ')}` : '';
}
/** First wild terrain wins; plain ground between towns is road. */
export function terrainFromText(...texts: string[]): JourneyTerrain {
  const hay = texts.join(' ');
  for (const [terrain, re] of TERRAIN_TESTS) {
    if (re.test(hay)) return terrain;
  }
  return 'road';
}
export interface MapGap {
  /** Moves needed. 1 = a step (arrive this turn). 2+ = ground between first. */
  steps: number;
  terrain: JourneyTerrain;
  hoursPerLeg: number;
  /** Threat tier (1–4) of the country between: the wilder end, else the zone. */
  areaTier: number;
  haunted: boolean;
}
/**
 * D-147 — ground of the leg between two places from the ground stored on their place records.
 * The destination's ground is the ground travelled toward; when it is built streets, the ground of the
 * place left decides, so a leg that starts on a road stays on the road. Undefined when neither record has ground.
 */
function groundBetween(a: Endpoint, b: Endpoint): JourneyTerrain | undefined {
  if (b.ground && b.ground !== 'streets') return b.ground;
  if (a.ground && a.ground !== 'streets') return a.ground;
  return b.ground ?? a.ground;
}

/** Distance between two places from the existing map (atlas regions, then place scale). */
export function mapGapBetween(state: GameState, from: string, to: string): MapGap {
  const a = endpointFor(state, from);
  const b = endpointFor(state, to);
  const known = [a.tier, b.tier].filter((t): t is number => typeof t === 'number');
  const areaTier = Math.max(1, Math.min(4, known.length ? Math.max(...known) : resolveThreatTier(state) ?? 1));
  if (!a.name || !b.name || a.name.toLowerCase() === b.name.toLowerCase()) {
    return { steps: 0, terrain: 'streets', hoursPerLeg: 0, areaTier, haunted: false };
  }
  const atlas = state.worldAtlas;
  const path =
    atlas && a.regionId && b.regionId ? regionPath(atlas, a.regionId, b.regionId) : null;
  const hops = path ? path.length - 1 : 0;
  let steps: number;
  let terrain: JourneyTerrain;
  const haunted =
    a.haunted || b.haunted || !!path?.slice(1, -1).some((id) => HAUNT_TEXT.test(regionText(atlas, id)));
  if (hops >= 1 && path) {
    steps = Math.min(MAX_LEGS, hops + 1);
    const between = path.slice(1, -1);
    terrain = between.length
      ? terrainFromText(...between.map((id) => regionText(atlas, id)))
      : terrainFromText(regionText(atlas, path[0]), regionText(atlas, path[1]), a.text, b.text);
  } else if (a.outside || b.outside) {
    steps = 2;
    terrain = groundBetween(a, b) ?? terrainFromText(b.outside ? b.text : '', a.outside ? a.text : '');
  } else if (b.mapped) {
    steps = 2;
    terrain = groundBetween(a, b) ?? 'streets';
  } else {
    steps = 1;
    terrain = groundBetween(a, b) ?? 'streets';
  }
  return {
    steps,
    terrain,
    hoursPerLeg: steps <= 1 ? STEP_HOURS : LEG_HOURS[terrain],
    areaTier,
    haunted,
  };
}

/** Allowance cost of each stretch. Only a stretch whose own ground is mountain costs the extra turn. */
export function stretchTurnCosts(state: GameState, from: string, to: string): number[] {
  const gap = mapGapBetween(state, from, to);
  if (!gap.steps) return [];
  const a = endpointFor(state, from);
  const b = endpointFor(state, to);
  const atlas = state.worldAtlas;
  const path = atlas && a.regionId && b.regionId ? regionPath(atlas, a.regionId, b.regionId) : null;
  const terrains: JourneyTerrain[] = [];
  if (path && path.length >= 2 && atlas) {
    terrains.push(terrainFromText(regionText(atlas, path[0]!)));
    for (let i = 1; i < path.length; i++) terrains.push(terrainFromText(regionText(atlas, path[i]!)));
  }
  while (terrains.length < gap.steps) terrains.push(gap.terrain);
  return terrains.slice(0, gap.steps).map((terrain) => 1 + (terrain === 'mountain' ? 1 : 0));
}
const SLOT_START: Record<Exclude<TimeOfDay, 'unknown'>, number> = {
  dawn: 5,
  morning: 8,
  midday: 12,
  afternoon: 14,
  dusk: 18,
  evening: 19.5,
  night: 22,
};
export function timeOfDayForHour(hour: number): Exclude<TimeOfDay, 'unknown'> {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 5 && h < 7) return 'dawn';
  if (h >= 7 && h < 11) return 'morning';
  if (h >= 11 && h < 13) return 'midday';
  if (h >= 13 && h < 17.5) return 'afternoon';
  if (h >= 17.5 && h < 19.5) return 'dusk';
  if (h >= 19.5 && h < 21.5) return 'evening';
  return 'night';
}
type ClockState = Partial<Pick<GameState, 'worldHour' | 'worldDay' | 'roadDay' | 'sceneFacts'>>;
function currentHour(state: ClockState): number {
  if (typeof state.worldHour === 'number') return state.worldHour;
  const slot = state.sceneFacts?.timeOfDay;
  return slot && slot !== 'unknown' ? SLOT_START[slot] : 9;
}
/** The one world clock: hours since the save's first day began (worldDay × 24 + worldHour). */
export function worldClock(state: ClockState): number {
  return (state.worldDay ?? 0) * 24 + currentHour(state);
}
/** World-clock hour this waking day began: the last wake, or now when a full day has passed since. */
function roadDayStart(state: ClockState): number {
  const d = state.roadDay;
  return d && worldClock(state) - d.since < 24 ? d.since : worldClock(state);
}
/** This waking day's record (road hours, the day's food), read off the world clock (a night's sleep or 24 hours starts the next). */
function roadDayNow(state: ClockState): NonNullable<GameState['roadDay']> {
  const since = roadDayStart(state);
  const d = state.roadDay;
  return d && d.since === since ? d : { since, hours: 0 };
}
export function roadHoursToday(state: ClockState): number {
  return roadDayNow(state).hours;
}
/** A night's sleep ends the day: the next one starts on waking. */
export function wakeToNewDay<T extends ClockState>(state: T): T {
  return { ...state, roadDay: { since: worldClock(state), hours: 0 } };
}
function formatSpan(hours: number): string {
  if (hours < 1) return `${Math.round(hours * 60)} min`;
  return Number.isInteger(hours) ? `${hours}h` : `${hours.toFixed(1)}h`;
}
/** Move the clock; timeOfDay follows the hour. Returns the chrome fragment. */
export function advanceClock(state: GameState, hours: number): { state: GameState; note: string } {
  const total = currentHour(state) + hours;
  const hour = total % 24;
  const worldDay = (state.worldDay ?? 0) + Math.floor(total / 24);
  const slot = timeOfDayForHour(hour);
  const sceneFacts = state.sceneFacts ? { ...state.sceneFacts, timeOfDay: slot } : state.sceneFacts;
  let next: GameState = { ...state, worldHour: hour, ...(worldDay ? { worldDay } : {}), sceneFacts };
  const presentIds = presentNpcRecords(next).map((m) => m.npcId);
  next = noteLegendsTold(next, presentIds);
  if ((worldDay || 0) !== (state.worldDay ?? 0)) next = retireQuietLegends(next);
  return {
    state: tickAwayAttunements(next, worldDay * 24 + hour),
    note: `+${formatSpan(hours)}, now ${slot}`,
  };
}
export function isJourneyUnderway(state: Pick<GameState, 'journey'>): boolean {
  return !!state.journey && state.journey.legsDone < state.journey.legsTotal;
}
const WALK_ON = /^(?:walk on|keep (?:walking|going)|press on|carry on|continue (?:on|along|walking|the journey))\b/i;
const TURN_BACK = /^(?:turn back|go back|head back)\b/i;
/** A step of the ground between places (walk on / turn back), not a task in the scene. */
export function isJourneyStepLine(input: string): boolean {
  const t = (input ?? '').trim();
  return WALK_ON.test(t) || TURN_BACK.test(t);
}
/** Forward leg only (Walk on / press on) — not Turn back. Used so class chips cannot rest the onward chip (T10AG). */
export function isJourneyOnwardLine(input: string): boolean {
  return WALK_ON.test((input ?? '').trim());
}
type EncounterPadDefinition = {
  label: string;
  approach: JourneyMeetingApproach;
};

const TALK_PAD: Record<JourneyTerrain, EncounterPadDefinition> = {
  forest: { label: 'Talk to whoever is on the path', approach: 'talk' },
  marsh: { label: 'Talk to whoever is on the track', approach: 'talk' },
  mountain: { label: 'Talk to whoever is on the pass', approach: 'talk' },
  coast: { label: 'Talk to a traveler on the coast road', approach: 'talk' },
  streets: { label: 'Talk to someone in the street', approach: 'talk' },
  road: { label: 'Talk to a traveler on the road', approach: 'talk' },
};
const LIVES_PAD: Record<JourneyTerrain, EncounterPadDefinition> = {
  forest: { label: 'Deal with the animal in the trees', approach: 'deal' },
  marsh: { label: 'Deal with what moves in the reeds', approach: 'deal' },
  mountain: { label: 'Deal with the animal on the rocks', approach: 'deal' },
  coast: { label: 'Deal with what comes up from the shore', approach: 'deal' },
  streets: { label: 'Deal with the strays in the alley', approach: 'deal' },
  road: { label: 'Deal with what lurks by the roadside', approach: 'deal' },
};
const FIXED_ENCOUNTER_PADS: Partial<Record<RoadEncounterKind, EncounterPadDefinition[]>> = {
  meeting: [{ label: 'Greet whoever is coming', approach: 'greet' }],
  thugs: [
    { label: 'Face the thugs', approach: 'face' },
    { label: 'Talk your way past the thugs', approach: 'talk' },
  ],
  camp: [
    { label: 'Approach the camp', approach: 'approach' },
    { label: 'Skirt around the camp', approach: 'skirt' },
  ],
  undead: [
    { label: 'Face the dead', approach: 'face' },
    { label: 'Slip past the dead', approach: 'slip' },
  ],
  monster: [
    { label: 'Face the creature', approach: 'face' },
    { label: 'Hide from the creature', approach: 'hide' },
  ],
  villain: [
    { label: 'Face whoever blocks the way', approach: 'face' },
    { label: 'Talk to whoever blocks the way', approach: 'talk' },
  ],
  signs: [{ label: 'Study the signs', approach: 'study' }],
  plea: [
    { label: 'Help them', approach: 'help' },
    { label: 'Pass them by', approach: 'pass' },
  ],
  lair: [
    { label: 'Scout the lair', approach: 'scout' },
    { label: 'Give the lair a wide berth', approach: 'berth' },
  ],
};
const CHAMPION_PAD: EncounterPadDefinition = { label: "Face the camp's champion", approach: 'champion' };
const SNEAK_CAMP_PAD: EncounterPadDefinition = { label: 'Sneak into the camp', approach: 'sneak' }; // CR-1 (not a raid chip)
// q74-GATE — plain action pads for MEETING_WANT passage demands (CHIP CONTRACT §4: no outcome in label).
export const NAME_PASSAGE_PAD = 'Give the name they ask for';
export const TOLL_PASSAGE_PAD = 'Pay the toll';
export const GO_AROUND_PAD = 'Go around whoever blocks the way';
const NAME_PASSAGE_DEF: EncounterPadDefinition = { label: NAME_PASSAGE_PAD, approach: 'name' };
const TOLL_PASSAGE_DEF: EncounterPadDefinition = { label: TOLL_PASSAGE_PAD, approach: 'toll' };
const GO_AROUND_DEF: EncounterPadDefinition = { label: GO_AROUND_PAD, approach: 'go-around' };
export type PassageDemand = 'name' | 'toll' | 'purse';
export function passageDemand(enc: RoadEncounter | null | undefined): PassageDemand | null {
  const w = enc?.want;
  if (w === 'your name for a debt') return 'name';
  if (w === 'a toll for the road') return 'toll';
  if (w === 'your purse and nothing more') return 'purse';
  return null;
}
function fightPad(enc: RoadEncounter): string | null {
  if (enc.kind === 'camp') return enc.miniBoss ? CHAMPION_PAD.label : null;
  return FIGHT_KINDS.has(enc.kind) ? FIXED_ENCOUNTER_PADS[enc.kind]![0]!.label : null;
}
function encounterPadDefs(enc: RoadEncounter, terrain: JourneyTerrain, mode?: GameState['engineMode']): EncounterPadDefinition[] {
  if (roadMeetingOver(enc)) return [];
  // OPEN5 — "Hunt the animal" sits beside Deal-with (which still gives the animal room and escapes).
  if (enc.kind === 'wildlife') {
    const out = [LIVES_PAD[terrain]];
    if (mode === 'litrpg') out.push({ label: HUNT_ANIMAL_PAD, approach: 'hunt' });
    return out;
  }
  if (enc.kind === 'traveler') {
    // T10RC8 — Talk needs talking range (same seat list as peopleHere / ghost-chip).
    if (typeof enc.distanceFt === 'number' && enc.distanceFt > TALKING_RANGE_FT) return [];
    return [TALK_PAD[terrain]];
  }
  if (enc.kind === 'camp') {
    const pads: EncounterPadDefinition[] = [{ label: 'Approach the camp', approach: 'approach' }];
    if (enc.camp?.placeId) pads.push(SNEAK_CAMP_PAD);
    if (enc.miniBoss) pads.push(CHAMPION_PAD);
    pads.push({ label: 'Skirt around the camp', approach: 'skirt' });
    return pads;
  }
  const out = [...(FIXED_ENCOUNTER_PADS[enc.kind] ?? [])];
  const demand = passageDemand(enc);
  if (demand === 'name') out.push(NAME_PASSAGE_DEF);
  if (demand === 'toll' || demand === 'purse') out.push(TOLL_PASSAGE_DEF);
  if (enc.kind === 'villain') out.push(GO_AROUND_DEF);
  // T10RC8 — out-of-range: Face/Approach stay; Talk-your-way is not a seat (ghost-chip T177).
  // D-93a — a refused Talk is spent: Face / Pay / Turn back stay.
  if (enc.talkRefused || (typeof enc.distanceFt === 'number' && enc.distanceFt > TALKING_RANGE_FT)) {
    return out.filter((p) => p.approach !== 'talk');
  }
  return out;
}

function encounterPadByApproach(
  enc: RoadEncounter,
  terrain: JourneyTerrain,
  approach: JourneyMeetingApproach,
  mode?: GameState['engineMode'],
): EncounterPadDefinition | null {
  return encounterPadDefs(enc, terrain, mode).find((p) => p.approach === approach) ?? null;
}

function answersMeeting(
  enc: RoadEncounter,
  input: string,
  turn: number,
  terrain: JourneyTerrain,
  mode?: GameState['engineMode'],
  approach?: JourneyMeetingApproach,
): RoadEncounter | null {
  if (fightPad(enc) || roadMeetingOver(enc)) return null;
  const said = meetingMoveBase(input).toLowerCase();
  // OPEN5 — Hunt the animal is not "dealing with it": the hunt resolver (wildlifeActions) owns that meeting.
  if (isHuntPad(said)) return null;
  const defs = encounterPadDefs(enc, terrain, mode);
  const at = approach
    ? defs.findIndex((p) => p.approach === approach)
    : defs.findIndex((p) => p.label.toLowerCase() === said);
  if (at > 0 || (at === 0 && enc.kind === 'wildlife')) return { ...enc, escaped: true, escapedTurn: turn, closedTurn: turn };
  if (at === 0 && enc.kind === 'plea') return { ...enc, engaged: true, closedTurn: turn };
  // T10RC1 — Greet / Talk / Approach closes distanceFt into talking range (same awayFrom gate).
  if (at === 0 && typeof enc.distanceFt === 'number' && enc.distanceFt > TALKING_RANGE_FT) {
    return { ...enc, distanceFt: 5 };
  }
  return null;
}
function helpPlea(state: GameState, enc: RoadEncounter): { state: GameState; encounter: RoadEncounter; fact: string; extra: string[] } {
  const help = PLEA_HELP[enc.want ?? ''];
  if (!help) return { state, encounter: enc, fact: enc.want ? `You stopped and helped: ${enc.want}.` : 'You stopped and helped them.', extra: [] };
  if (!help.ration || !survival(state)) return { state, encounter: enc, fact: help.fact, extra: [] };
  const eat = eatRation(state.inventory ?? []);
  if (!eat.ate) return { state, encounter: { ...enc, engaged: false, escaped: true, escapedTurn: state.turn }, fact: help.cannot ?? help.fact, extra: [] };
  return { state: { ...state, inventory: eat.inventory }, encounter: enc, fact: help.fact, extra: [`Rations: 1 day given away (${eat.left} left)`] };
}
export function roadMeetingOver(enc: RoadEncounter): boolean {
  return !!enc.engaged || !!enc.escaped || !!enc.lost;
}
function encounterPads(enc: RoadEncounter, terrain: JourneyTerrain, mode?: GameState['engineMode']): string[] {
  return encounterPadDefs(enc, terrain, mode).map((p) => p.label);
}
const FAIL_COST_TAIL = /,\s*but fail and (?:they|it) attacks?$/i;
export function meetingMoveBase(chip: string): string {
  return (chip ?? '').replace(/\s+/g, ' ').trim().replace(FAIL_COST_TAIL, '');
}
const TURN_BACK_REST_TURNS = 4;
/** Soft / lethal Extended Travel warn tails (same wording on every move chip that would march). */
const MARCH_WARN_SOFT = ', but each failed save wears you down more';
const MARCH_WARN_LETHAL = ', but one failed save now kills you';
const MARCH_WARN_TAIL = /,\s*but (?:one failed save now kills you|each failed save wears you down more)$/i;

/** Strip a stamped march warning so commit / destination parse still see the bare chip. */
export function stripMarchWarn(chip: string): string {
  return (chip ?? '').replace(MARCH_WARN_TAIL, '').replace(/\s+/g, ' ').trim();
}

/**
 * SRD 5.2.1 Extended Travel: each hour past 8 in a day forces a Constitution save
 * (DC 10 + hours past 8); fail → 1 Exhaustion; Exhaustion level 6 = death (WotC CC BY 4.0).
 * Engine prediction from road hours + exhaustion — not a chip-text regex.
 */
export type MarchPrediction = { wouldMarch: boolean; lethalFail: boolean };

export function predictMarch(
  state: Partial<Pick<GameState, 'character' | 'engineMode' | 'roadDay' | 'worldHour' | 'worldDay'>> & ClockState,
  hours: number,
  terrain?: JourneyTerrain
): MarchPrediction {
  if (!survival({ engineMode: state.engineMode } as GameState)) return { wouldMarch: false, lethalFail: false };
  if (terrain === 'streets' || !(hours > 0)) return { wouldMarch: false, lethalFail: false };
  const wouldMarch = roadHoursToday(state) + hours > TRAVEL_DAY_HOURS;
  const lethalFail = wouldMarch && exhaustionLevel(state.character) + 1 >= EXHAUSTION_DEATH;
  return { wouldMarch, lethalFail };
}

function marchWarnSuffix(pred: MarchPrediction): string {
  if (!pred.wouldMarch) return '';
  return pred.lethalFail ? MARCH_WARN_LETHAL : MARCH_WARN_SOFT;
}

/** Hours this move chip would add to today's road day (null = not a march move). */
function hoursForMoveChip(state: GameState, chip: string): { hours: number; terrain?: JourneyTerrain } | null {
  const bare = stripMarchWarn(chip);
  const j = state.journey;
  if (j && isJourneyUnderway(state)) {
    if (/^push on\b/i.test(bare) || WALK_ON.test(bare) || /^travel on\.?$/i.test(bare)) {
      return { hours: j.hoursPerLeg, terrain: j.terrain };
    }
    if (TURN_BACK.test(bare)) return { hours: j.hoursPerLeg, terrain: j.terrain };
  }
  const dest = parseTravelDestination(bare, state.campaignBibleId);
  if (!dest) return null;
  const from = j && isJourneyUnderway(state) ? j.from : (state.currentLocation ?? '');
  const mapped = mapGapBetween(state, from, dest.name);
  if (mapped.steps <= 0 || mapped.hoursPerLeg <= 0) return null;
  const hours = hoursAtPace(state, mapped.hoursPerLeg, mapped.terrain);
  return { hours, terrain: mapped.terrain };
}

/** True when offering this chip would run Extended Travel CON saves (engine hours + exhaustion). */
export function chipWouldMarch(state: GameState, chip: string): boolean {
  const spec = hoursForMoveChip(state, chip);
  if (!spec) return false;
  return predictMarch(state, spec.hours, spec.terrain).wouldMarch;
}

/** True when a failed Extended Travel save on this chip would hit Exhaustion 6 (death). */
export function chipMarchLethal(state: GameState, chip: string): boolean {
  const spec = hoursForMoveChip(state, chip);
  if (!spec) return false;
  return predictMarch(state, spec.hours, spec.terrain).lethalFail;
}

function stampMarchWarn(state: GameState, chip: string): string {
  const bare = stripMarchWarn(chip);
  const spec = hoursForMoveChip(state, bare);
  if (!spec) return bare;
  const pred = predictMarch(state, spec.hours, spec.terrain);
  const tail = marchWarnSuffix(pred);
  return tail ? `${bare}${tail}` : bare;
}

/**
 * Every move chip that would trigger marchHours past the day carries the same exhaustion
 * warning. When the next fail is lethal (or exhaustion is already high while marching),
 * Make camp is offered first as the safety default — policy from predictMarch, not label match.
 */
export function withMarchWarnPads(state: GameState, choices: string[]): string[] {
  if (!survival(state)) return choices;
  let lethal = false;
  let highRisk = false;
  const stamped = choices.map((c) => {
    const next = stampMarchWarn(state, c);
    if (next !== stripMarchWarn(c)) {
      const spec = hoursForMoveChip(state, next);
      if (spec) {
        const pred = predictMarch(state, spec.hours, spec.terrain);
        if (pred.lethalFail) lethal = true;
        if (pred.wouldMarch && exhaustionLevel(state.character) >= 3) highRisk = true;
      }
    }
    return next;
  });
  if (!lethal && !highRisk) return stamped;
  const withoutCamp = stamped.filter((c) => travelEngineChip(stripMarchWarn(c)) !== 'camp');
  return [CAMP_CHIP, ...withoutCamp];
}

export type JourneyPadKind = 'onward' | 'travel-on' | 'turn-back' | 'camp' | 'push-on' | 'job' | 'meeting';

export type JourneyPadChip = {
  label: string;
  actionId: string;
  kind: string;
  slotCategory?: 'move' | 'talk' | 'act' | 'scene';
  entityId?: string;
  journeyKind?: JourneyPadKind;
  approach?: JourneyMeetingApproach;
  meetingKind?: RoadEncounterKind;
  job?: TravelJob;
  pushOnIntent?: PushOnIntent;
  pushOnOption?: string;
};

const JOURNEY_ONWARD_ACTION_ID = 'journey:onward';
const JOURNEY_TRAVEL_ON_ACTION_ID = 'journey:travel-on';
const JOURNEY_TURN_BACK_ACTION_ID = 'journey:turn-back';
const JOURNEY_CAMP_ACTION_ID = 'journey:camp';

function journeyChip(
  label: string,
  actionId: string,
  journeyKind: JourneyPadKind,
  extra?: Partial<JourneyPadChip>,
): JourneyPadChip {
  return {
    label,
    actionId,
    kind: 'journey',
    slotCategory: 'move',
    journeyKind,
    ...(extra ?? {}),
  };
}

function onwardChip(): JourneyPadChip {
  return journeyChip('Walk on', JOURNEY_ONWARD_ACTION_ID, 'onward');
}

function travelOnChip(): JourneyPadChip {
  return journeyChip(TRAVEL_ON_CHIP, JOURNEY_TRAVEL_ON_ACTION_ID, 'travel-on');
}

function turnBackChip(origin: string): JourneyPadChip {
  return journeyChip(`Turn back toward ${origin}`, JOURNEY_TURN_BACK_ACTION_ID, 'turn-back');
}

function campChip(): JourneyPadChip {
  return journeyChip(CAMP_CHIP, JOURNEY_CAMP_ACTION_ID, 'camp');
}

function jobPadChip(state: Partial<Pick<GameState, 'engineMode'>> & ClockState, j: TravelJourney): JourneyPadChip | null {
  if (!travelDay(j) || state.engineMode === 'rpg' || state.engineMode === 'pyoa') return null;
  const pick = (['lookout', 'forager', 'guide'] as TravelJob[]).find(
    (job) => j.jobResults?.[job] === undefined && jobOpen(state as GameState, j, job),
  );
  if (!pick) return null;
  return journeyChip(JOB_CHIP[pick], `journey:job:${pick}`, 'job', { job: pick });
}

function meetingChip(enc: RoadEncounter, pad: EncounterPadDefinition): JourneyPadChip {
  return journeyChip(
    pad.label,
    `journey:meeting:${enc.kind}:${pad.approach}`,
    'meeting',
    { approach: pad.approach, meetingKind: enc.kind, slotCategory: 'scene' },
  );
}

function withMarchWarnJourneyChips(state: GameState, chips: JourneyPadChip[]): JourneyPadChip[] {
  if (!survival(state)) return chips;
  let lethal = false;
  let highRisk = false;
  const stamped = chips.map((chip) => {
    const label = stampMarchWarn(state, chip.label);
    if (label !== stripMarchWarn(chip.label)) {
      const spec = hoursForMoveChip(state, label);
      if (spec) {
        const pred = predictMarch(state, spec.hours, spec.terrain);
        if (pred.lethalFail) lethal = true;
        if (pred.wouldMarch && exhaustionLevel(state.character) >= 3) highRisk = true;
      }
    }
    return label === chip.label ? chip : { ...chip, label };
  });
  if (!lethal && !highRisk) return stamped;
  const withoutCamp = stamped.filter((chip) => chip.journeyKind !== 'camp');
  return [campChip(), ...withoutCamp];
}

/**
 * Typed chips for the ground between. Each id is minted where the pad is made.
 */
export function journeyPadChips(
  state: Pick<GameState, 'journey' | 'places' | 'currentLocation'> &
    Partial<Pick<GameState, 'circling' | 'turn' | 'engineMode' | 'character' | 'activeEncounter' | 'campaignBibleId' | 'roadDay' | 'worldHour' | 'worldDay' | 'seed' | 'houseRules' | 'pendingPushOnConfirm'>> &
    ClockState,
): JourneyPadChip[] {
  const j = state.journey;
  if (!j || !isJourneyUnderway(state)) return [];
  // Same rule as withJourneyPads: a live fight keeps combat pads; Walk on / turn-back stay off.
  if (state.activeEncounter) return [];
  const full = state as GameState;
  // T10PUSH — forced-march choice set from ONE owner (Push on / Turn back / Make camp + confirm).
  const pushSet = pushOnChoiceSet(full);
  if (pushSet.active && !laneBlocked(j.encounter)) {
    return pushSet.chips.map((chip) =>
      journeyChip(chip.label, chip.actionId, 'push-on', {
        pushOnIntent: chip.pushOnIntent,
        pushOnOption: chip.pushOnOption,
      }));
  }
  const met = j.encounter ? encounterPadDefs(j.encounter, j.terrain, state.engineMode) : [];
  const spent = dayIsSpent(state, j);
  const forward = laneBlocked(j.encounter)
    ? []
    : spent
      ? [] // spent + survival is always pushSet.active above; non-survival spent keeps walk/travel below
      : [onwardChip()];
  const travelOn = forward.length && canTravelOn(state, j) ? [travelOnChip()] : [];
  // Non-survival modes (no Extended Travel): spent day still offers camp + onward without the push-on triad.
  const spentNonSurvival =
    spent && !survival(full) && !laneBlocked(j.encounter)
      ? [campChip(), onwardChip()]
      : [];
  const job = spent || (j.encounter && !roadMeetingOver(j.encounter)) ? null : jobPadChip(state, j);
  const origin = journeyOrigin(state);
  const bounced = state.circling?.shortReturnTurn;
  const onward = forward.length || spentNonSurvival.length;
  const rested = onward > 0 && bounced != null && (state.turn ?? 0) - bounced < TURN_BACK_REST_TURNS;
  // Builder order is the count owner's tie-break: the way on, this stretch's meeting, the way back,
  // then the optional extras — so a 3-slot pad keeps Turn back over Travel on / a travel job.
  const chips = [
    ...forward,
    ...spentNonSurvival,
    ...met.map((pad) => meetingChip(j.encounter!, pad)),
    ...(origin && !rested ? [turnBackChip(origin)] : []),
    ...travelOn,
    ...(job ? [job] : [] as JourneyPadChip[]),
  ];
  return withMarchWarnJourneyChips(full, chips);
}

/** Chips for the ground between: walk on, this stretch's meeting (if any), turn back. */
export function journeyPads(
  state: Pick<GameState, 'journey' | 'places' | 'currentLocation'> &
    Partial<Pick<GameState, 'circling' | 'turn' | 'engineMode' | 'character' | 'activeEncounter' | 'campaignBibleId' | 'roadDay' | 'worldHour' | 'worldDay' | 'seed' | 'houseRules' | 'pendingPushOnConfirm'>> &
    ClockState,
): string[] {
  return journeyPadChips(state).map((chip) => chip.label);
}
/** XP-D1 OPEN6 - Hunt / Gather / Seek Fight chips. They ride an underway road but are NOT road movers (never re-attached past the pad cap). */
export function isWildsStretchLabel(label: string): boolean {
  const t = label.trim();
  return /^hunt the (?:wildlife nearby|animal)\b/i.test(t) || /^gather herbs and resources nearby$/i.test(t) || /^look for a fight$/i.test(t);
}
/** A ground-between chip: walk on / turn back, travel engine chip, or this stretch's meeting pads. */
export function isJourneyPad(state: Pick<GameState, 'journey'> & Partial<Pick<GameState, 'engineMode'>>, choice: string): boolean {
  const t = meetingMoveBase(choice).toLowerCase();
  const j = state.journey;
  const met = j?.encounter ? encounterPads(j.encounter, j.terrain, state.engineMode) : [];
  // XP-D1 OPEN6 — Hunt / Gather / Seek Fight on an underway road are wilds-on-the-stretch chips
  // (s85 exclusive road list still holds; they count as journey pads, not scene invents).
  const wildsOnStretch = isJourneyUnderway(state) && isWildsStretchLabel(t);

  return (
    WALK_ON.test(t) ||
    /^turn back toward\s+\S/i.test(t) ||
    !!travelEngineChip(t) ||
    met.some((p) => meetingMoveBase(p).toLowerCase() === t) ||
    wildsOnStretch
  );
}
/** Meetings that can be faced as a fight. */
const FIGHT_KINDS = new Set<RoadEncounterKind>(['thugs', 'undead', 'monster', 'villain']);
/** A hostile meeting still standing in the lane. Walk on is not a free pass past it; a flee that got clear is. */
function laneBlocked(enc: RoadEncounter | null | undefined): boolean {
  return !!enc && !roadMeetingOver(enc) && FIGHT_KINDS.has(enc.kind);
}
/** Share of hostile meetings that are a rare spawn (uncommon, not every meeting). */
export const RARE_SPAWN_CHANCE = 0.12;
/** Share of camps that hold a mini-boss. */
export const CAMP_MINI_BOSS_CHANCE = 0.5;
export interface StretchContext {
  terrain: JourneyTerrain;
  haunted: boolean;
  areaTier: number;
  /** Leg index being walked (1-based). */
  stretch: number;
  legsTotal: number;
  quietStretches: number;
}
/** The area tier from which the ground is dangerous. */
const DANGEROUS_TIER = 3;
/** Kinds that fit the ground. Monsters and villains only where the area is dangerous (tier 3+). */
export function encounterPool(ctx: StretchContext): RoadEncounterKind[] {
  const high = ctx.areaTier >= DANGEROUS_TIER;
  const edgeOfWilds = ctx.stretch <= 1 || ctx.stretch >= ctx.legsTotal - 1;
  const pool: RoadEncounterKind[] = [];
  if (ctx.haunted) pool.push('undead', 'undead', 'undead', 'signs');
  if (ctx.terrain === 'forest' || ctx.terrain === 'marsh' || ctx.terrain === 'mountain') {
    pool.push('wildlife', 'wildlife', 'signs', 'lair');
    if (edgeOfWilds && ctx.terrain !== 'mountain') pool.push('camp');
    if (high) pool.push('monster');
  } else if (ctx.terrain === 'road' || ctx.terrain === 'coast') {
    pool.push('traveler', 'meeting', 'plea', 'camp', 'signs', 'thugs');
    if (high) pool.push('villain', 'monster');
  } else {
    pool.push('traveler', 'meeting', 'plea', 'thugs');
    if (high) pool.push('villain');
  }
  return pool;
}
const SOCIAL_KINDS = new Set<RoadEncounterKind>(['traveler', 'meeting']);
/** Pool with kinds repeated by pillar sliders (Combat/Social/Exploration); 50/50/50 = unweighted. */
export function weightedEncounterPool(pool: RoadEncounterKind[], rules: Pick<HouseRules, 'combatFrequency' | 'socialRoleplay' | 'worldBuilding'>): RoadEncounterKind[] {
  const copies = (k: RoadEncounterKind) =>
    pillarCopies(FIGHT_KINDS.has(k) ? rules.combatFrequency : SOCIAL_KINDS.has(k) ? rules.socialRoleplay : rules.worldBuilding);
  const out = pool.flatMap((k) => Array<RoadEncounterKind>(copies(k)).fill(k));
  return out.length ? out : pool;
}
type PillarRules = Pick<HouseRules, 'combatFrequency' | 'socialRoleplay' | 'worldBuilding'>;
/** Hostile share from pillar sliders (Combat vs Social/Exploration); at 50/50/50 ≈ 1/3. */
export function hostileShare(rules: PillarRules): number {
  const hostile = pillarCopies(rules.combatFrequency);
  const other = (pillarCopies(rules.socialRoleplay) + pillarCopies(rules.worldBuilding)) / 2;
  return hostile + 2 * other > 0 ? hostile / (hostile + 2 * other) : 0;
}
const at = (n: number, roll: number) => Math.min(n - 1, Math.max(0, Math.floor(roll * n)));
/** Hostile or not first (by `hostileShare`), then the kind inside that group by the sliders. */
export function pickMeetingKind(pool: RoadEncounterKind[], kindRoll: number, rules: PillarRules): RoadEncounterKind | null {
  const weighted = weightedEncounterPool(pool, rules);
  const hostile = weighted.filter((k) => FIGHT_KINDS.has(k));
  const other = weighted.filter((k) => !FIGHT_KINDS.has(k));
  if (!hostile.length || !other.length) {
    const only = hostile.length ? hostile : other;
    return only.length ? only[at(only.length, kindRoll)]! : null;
  }
  const calm = 1 - hostileShare(rules);
  if (kindRoll < calm) return other[at(other.length, kindRoll / calm)]!;
  return hostile[at(hostile.length, (kindRoll - calm) / (1 - calm))]!;
}
/** One watch meeting check (d6 via meetingOn; spawnRoll = rare/mini-boss). Null = quiet. */
export function rollRoadEncounter(
  ctx: StretchContext,
  level: number,
  chanceRoll: number,
  kindRoll: number,
  spawnRoll = 1,
  rules: PillarRules = DEFAULT_HOUSE_RULES
): RoadEncounter | null {
  if (chanceRoll >= meetingOn(ctx.haunted || ctx.areaTier >= DANGEROUS_TIER) / 6) return null;
  const kind = pickMeetingKind(encounterPool(ctx), kindRoll, rules);
  if (!kind) return null;
  const enc: RoadEncounter = { kind, level, stretch: ctx.stretch, dangerous: ctx.areaTier >= DANGEROUS_TIER };
  if (FIGHT_KINDS.has(kind) && spawnRoll < RARE_SPAWN_CHANCE) enc.rare = true;
  if (kind === 'camp' && spawnRoll < CAMP_MINI_BOSS_CHANCE) enc.miniBoss = true;
  return enc;
}
/** A replayed tape's recorded meeting roll (`replaySeam`); live play and new runs use the d6 per watch. */
const RECORDED_CHANCE = 0.4;
const RECORDED_QUIET_STEP = 0.25;
const RECORDED_MAX_QUIET = 2;
function recordedTapePool(ctx: StretchContext): RoadEncounterKind[] {
  const high = ctx.areaTier >= DANGEROUS_TIER;
  const edgeOfWilds = ctx.stretch <= 1 || ctx.stretch >= ctx.legsTotal - 1;
  const pool: RoadEncounterKind[] = [];
  if (ctx.haunted) pool.push('undead', 'undead', 'undead');
  if (ctx.terrain === 'forest' || ctx.terrain === 'marsh' || ctx.terrain === 'mountain') {
    pool.push('wildlife', 'wildlife');
    if (edgeOfWilds && ctx.terrain !== 'mountain') pool.push('camp');
    if (high) pool.push('monster');
  } else if (ctx.terrain === 'road' || ctx.terrain === 'coast') {
    pool.push('traveler', 'meeting', 'thugs', 'camp');
    if (high) pool.push('villain', 'monster');
  } else {
    pool.push('traveler', 'meeting', 'thugs');
    if (high) pool.push('villain');
  }
  return pool;
}
function recordedTapeMeeting(
  ctx: StretchContext,
  level: number,
  chanceRoll: number,
  kindRoll: number,
  spawnRoll: number,
  rules: PillarRules
): RoadEncounter | null {
  const chance = ctx.quietStretches >= RECORDED_MAX_QUIET ? 1 : RECORDED_CHANCE + RECORDED_QUIET_STEP * ctx.quietStretches;
  if (chanceRoll >= chance) return null;
  const pool = weightedEncounterPool(recordedTapePool(ctx), rules);
  if (!pool.length) return null;
  const kind = pool[at(pool.length, kindRoll)]!;
  const enc: RoadEncounter = { kind, level, stretch: ctx.stretch, dangerous: ctx.areaTier >= DANGEROUS_TIER };
  if (FIGHT_KINDS.has(kind) && spawnRoll < RARE_SPAWN_CHANCE) enc.rare = true;
  if (kind === 'camp' && spawnRoll < CAMP_MINI_BOSS_CHANCE) enc.miniBoss = true;
  return enc;
}
const FOE_NAME: Partial<Record<RoadEncounterKind, string>> = {
  thugs: 'the thugs',
  undead: 'the restless dead',
  monster: 'the creature',
  camp: "the camp's champion",
};
/**
 * The live foe for a faced meeting, at the area level. A rare spawn is a little tougher than the
 * ordinary foe on that ground; a camp mini-boss is a level higher with about twice the HP. The name is
 * a concrete short name. A villain is not the chip phrase. The chips may still say face or talk.
 */
const VILLAIN_NAMES = ['Rook Vale', 'Sarn Holt', 'Mara Quinn', 'Bren Tull'];
function concreteRoadFoeName(enc: RoadEncounter): string {
  if (enc.kind !== 'villain') return FOE_NAME[enc.kind] ?? 'the foe';
  const n = Math.abs(enc.stretch * 7 + Math.round(enc.level) * 3) % VILLAIN_NAMES.length;
  return VILLAIN_NAMES[n]!;
}
export function roadFoe(enc: RoadEncounter): ActiveEncounter {
  const lvl = Math.max(1, Math.round(enc.level));
  const boss = enc.kind === 'camp' && !!enc.miniBoss;
  const level = boss ? lvl + 1 : lvl;
  const hp = 10 + level * 4;
  const ac = 10 + Math.min(5, Math.ceil(level / 2));
  const xp = 20 + level * 5;
  const gold = 3 + level * 2;
  const mult = boss ? 2.2 : enc.rare ? 1.25 : 1;
  const maxHp = Math.round(hp * mult);
  const step = boss ? 3 : enc.rare ? 1 : 0;
  return {
    name: concreteRoadFoeName(enc),
    level,
    hp: maxHp,
    maxHp,
    armorClass: ac + (boss ? 2 : step),
    strength: 10 + level + step,
    dexterity: 10 + (boss ? 2 : 0),
    constitution: 10 + level + step,
    xpReward: Math.round(xp * (boss ? 2 : enc.rare ? 1.25 : 1)),
    goldReward: Math.round(gold * (boss ? 2 : enc.rare ? 1.5 : 1)),
    source: boss ? 'road-camp-elite' : enc.rare ? 'road-rare-spawn' : 'road-encounter',
    ...(enc.count && enc.count > 1 ? { count: enc.count } : {}),
  };
}
/**
 * Encounter level from the area tier by the treasure rule (tier â†’ level, clamped to party Â±3).
 * Ordinary ground (below the dangerous tier) meets the player at most one level above them.
 */
export function roadEncounterLevel(state: GameState, areaTier: number): number {
  const area = resolveLocalAreaLevel({
    ...state,
    activeDungeon: null,
    locationSheet: null,
    places: [],
    journey: null,
    threatTier: areaTier,
  });
  return areaTier >= DANGEROUS_TIER ? area.level : Math.min(area.level, area.partyLevel + 1);
}
/** Seed for this trip (the save, both ends, the turn it set out). */
function tripKey(state: GameState, j: TravelJourney): string {
  return `${state.seed ?? ''}|${j.from}|${j.to}|${j.startedTurn}`;
}
function stretchContext(j: TravelJourney): StretchContext {
  return {
    terrain: j.terrain,
    haunted: !!j.haunted,
    areaTier: j.areaTier ?? 1,
    stretch: j.legsDone,
    legsTotal: j.legsTotal,
    quietStretches: j.quietStretches ?? 0,
  };
}
/** One meeting check at `key` (sized/dressed); returns state with any fight2d person tag. */
function meetingCheck(state: GameState, j: TravelJourney, key: string, unwatched: boolean): { encounter: RoadEncounter | null; state: GameState } {
  const areaTier = j.areaTier ?? 1;
  const encounter = rollRoadEncounter(stretchContext(j), roadEncounterLevel(state, areaTier), hashUnit(`${key}|chance`), hashUnit(`${key}|kind`), engineAllowsCombat(state) ? hashUnit(`${key}|spawn`) : 1, houseRulesOf(state));
  if (!encounter) return { encounter: null, state };
  sizeMeeting(state, encounter, key);
  const want = MEETING_WANT[encounter.kind]?.[at(MEETING_WANT[encounter.kind]!.length, hashUnit(`${key}|want`))];
  if (want) encounter.want = want;
  const next = nameMeeting(state, encounter, key, j);
  encounter.distanceFt = unwatched ? minEncounterDistanceFt(j.terrain) : encounterDistanceFt(j.terrain, keyedRng(`${key}|distance`));
  if (unwatched && FIGHT_KINDS.has(encounter.kind)) encounter.surprisesParty = true;
  return { encounter, state: next };
}
/** End a road meeting — stays behind (not a companion). */
function leaveRoadMeeting(state: GameState, enc: RoadEncounter | null | undefined): GameState {
  if (!enc || roadMeetingOver(enc)) return state;
  const label = SPEAKING_KINDS.has(enc.kind) ? ENCOUNTER_LABEL[enc.kind] : '';
  const who = (enc.name ?? label).trim();
  if (!who) return state;
  const behind = underwayHereLabel(state) || 'the road behind';
  let next = tag({ ...state, currentLocation: UNDERWAY_HERE }, 'left', 'person', { id: `person:${who}`, name: who }, 'stayed on the road');
  if (label && label.toLowerCase() !== who.toLowerCase()) next = tag(next, 'left', 'person', { id: `person:${label}`, name: label }, 'stayed on the road');
  const keyWho = who.toLowerCase();
  const keyLabel = label.toLowerCase();
  return { ...next, npcMemories: (next.npcMemories ?? []).map((m) => (m.npcName.toLowerCase() === keyWho || m.npcName.toLowerCase() === keyLabel ? { ...m, location: behind } : m)) };
}
/** Stretch meeting check (seed-stable). Unwatched hostile = surprised (SRD). Returns journey + person-tagged state. */
function rollStretch(state: GameState, j: TravelJourney, check = true): { journey: TravelJourney; state: GameState } {
  const quiet = j.quietStretches ?? 0;
  const base = leaveRoadMeeting(state, j.encounter);
  if (replayPreFeature()) {
    const key = `${tripKey(base, j)}|${j.legsDone}`;
    const encounter = recordedTapeMeeting(stretchContext(j), roadEncounterLevel(base, j.areaTier ?? 1), hashUnit(`${key}|chance`), hashUnit(`${key}|kind`), engineAllowsCombat(base) ? hashUnit(`${key}|spawn`) : 1, houseRulesOf(base));
    if (encounter) sizeMeeting(base, encounter, key);
    const who = encounter && SPEAKING_KINDS.has(encounter.kind) ? ENCOUNTER_LABEL[encounter.kind] : '';
    const place = underwayHereLabel({ journey: j }) || UNDERWAY_HERE;
    const tagged = who ? tag({ ...base, currentLocation: place }, 'met', 'person', { id: `person:${who}`, name: who }, 'met on the road') : base;
    return { journey: { ...j, encounter, quietStretches: encounter ? 0 : quiet + 1, hoursSinceCheck: 0 }, state: tagged };
  }
  if (!check) return { journey: { ...j, encounter: null, quietStretches: quiet + 1 }, state: base };
  const key = `${tripKey(base, j)}|${j.legsDone}`;
  const rolled = meetingCheck(base, j, key, j.jobResults?.lookout === false);
  return { journey: { ...j, encounter: rolled.encounter, quietStretches: rolled.encounter ? 0 : quiet + 1, hoursSinceCheck: 0 }, state: rolled.state };
}
/** People meetings the engine names: the one who speaks for them (a group's leader, a camp's keeper). */
const NAMED_KINDS = new Set<RoadEncounterKind>(['traveler', 'meeting', 'plea', 'villain', 'thugs', 'camp']);
/** tt-build-roadmeet — seeded name + look; fight2d writes one `person:` timeline tag for this trip HERE. */
function nameMeeting(state: GameState, encounter: RoadEncounter, key: string, j: TravelJourney): GameState {
  if (!NAMED_KINDS.has(encounter.kind)) return state;
  const rng = createHashRng('road-meeting', key);
  const taken = nameWords([...(state.npcMemories ?? []).flatMap((m) => [m.npcName, ...(m.aliases ?? [])]), ...campPeople(state), state.character?.name]);
  const name = pickPersonName(rng, taken);
  if (!name) return state;
  encounter.name = name;
  const who = PLEA_HELP[encounter.want ?? '']?.who;
  const looks = MEETING_LOOK[encounter.kind] ?? [];
  if (encounter.kind === 'plea') {
    if (who && encounter.want?.startsWith(`${who} `)) encounter.about = `${who}, who ${encounter.want.slice(who.length + 1)}`;
  } else if (looks.length) {
    encounter.about = looks[at(looks.length, rng())]!;
  }
  const idea = pickOpenerIdea(encounter.kind, key);
  if (idea) encounter.openerIdea = idea.id;
  return recordPersonSeen({ ...state, currentLocation: underwayHereLabel({ journey: j }) || UNDERWAY_HERE, journey: j }, name, 'met on the road');
}
/** Meetings that stand as a group: the engine rolls how many (tabletop: no bigger than the SRD 5.2.1 budget). */
function sizeMeeting(state: GameState, encounter: RoadEncounter, key: string): void {
  if (GROUP_KINDS.has(encounter.kind)) {
    encounter.count = 2 + Math.floor(hashUnit(`${key}|count`) * 3);
    if (state.engineMode === 'dnd') {
      // Tabletop: the group is no bigger than the SRD 5.2.1 budget for this party (the fight fits the same budget).
      const band = { easy: 0, normal: 1, hard: 2, deadly: 2 }[houseRulesOf(state).encounterDifficulty] as 0 | 1 | 2;
      const party = 1 + ((state.companions ?? []).length ? 1 : 0);
      const budget = encounterXpBudget(state.character?.level || 1, party, band);
      const block = blockWithinXp(statBlockForEncounter(roadFoe(encounter)), budget);
      encounter.count = foesWithinBudget(block.cr, encounter.count, budget);
      if (encounter.count < 2) delete encounter.count;
    }
  }
}
/** Meetings that stand as a group: the engine rolls how many. */
const GROUP_KINDS = new Set<RoadEncounterKind>(['thugs', 'undead']);
const COUNT_WORD = ['', 'one', 'two', 'three', 'four'];
/** The rolled headcount, as the receipt and the writer fact both print it. */
function meetingCount(e: RoadEncounter): string {
  const n = e.count && COUNT_WORD[e.count];
  return n ? `, ${n} of them` : '';
}
const ENCOUNTER_LABEL: Record<RoadEncounterKind, string> = {
  wildlife: 'wildlife',
  traveler: 'a traveler',
  meeting: 'a stranger',
  thugs: 'thugs',
  camp: 'a camp',
  undead: 'the restless dead',
  monster: 'a monster',
  villain: 'a villain',
  signs: 'signs on the way',
  plea: 'someone in need',
  lair: 'a lair',
};
/** The ledger label of a road meeting: the writer's ref, the speaker it may name and the turn check all read this one. */
export function roadMeetingLabel(kind: RoadEncounterKind): string {
  return ENCOUNTER_LABEL[kind];
}
/** The stretch already has a life: what the meeting is doing there before the player arrives. */
const ENCOUNTER_LIFE: Record<RoadEncounterKind, string> = {
  wildlife: 'going about its own day',
  traveler: 'on their own errand',
  meeting: 'on their own errand',
  thugs: 'working this stretch',
  camp: 'camped here for its own reason',
  undead: 'bound to this ground',
  monster: 'hunting its own ground',
  villain: 'here on their own business',
  signs: 'left by whatever passed this way',
  plea: 'in trouble on the road',
  lair: 'off to one side of the way',
};
/** What is seen, not who: signs and a lair are the scene, not a meeting with anyone. */
const SCENE_KINDS = new Set<RoadEncounterKind>(['signs', 'lair']);
/** What the meeting wants (or, for signs, a plea or a lair, what is seen), as the writer and the receipt both say it. */
function meetingWant(e: RoadEncounter): string {
  if (!e.want) return '';
  return SCENE_KINDS.has(e.kind) || e.kind === 'plea' ? e.want : `wants: ${e.want}`;
}
/**
 * tt-fix-9 — the live road meeting a speaker label (or the meeting's name) stands for, by its class. Null for signs,
 * a lair or a plea (their want describes a scene, not what one says). Its `want`, when recorded, is what it wants.
 */
/**
 * OP-1: the backed line for a road meeting's speaker is the gist of its opener idea (tt-fix-4 treats it as the
 * backing for what they say, never as a quote). Empty when the name is not this stretch's live meeting.
 */
export function roadMeetingOpenerLines(state: Pick<GameState, 'journey'>, name: string): string[] {
  const gist = openerIdeaGist(encounterOpenerIdea(roadMeetingSpeaker(state.journey, name)));
  return gist ? [gist] : [];
}
export function roadMeetingSpeaker(j: TravelJourney | null | undefined, speaker: string): RoadEncounter | null {
  const e = j?.encounter;
  if (!e || roadMeetingOver(e) || SCENE_KINDS.has(e.kind) || e.kind === 'plea') return null;
  const bare = (s: string) => s.replace(/^(?:the|a|an)\s+/i, '').trim().toLowerCase();
  return [ENCOUNTER_LABEL[e.kind], e.name ?? ''].some((n) => !!n && bare(n) === bare(speaker)) ? e : null;
}
/**
 * Who a meeting is, as its event names them: "Wat Thatch, a farmer, who begs help with a stuck cart", "Osric Marl,
 * a traveler leaning on a walking staff", "thugs, three of them, led by Garth Rudd, with a broken nose".
 * An unnamed meeting (wildlife, the dead, a tape recorded before names) is its label and count.
 */
function meetingWho(e: RoadEncounter): string {
  const base = e.kind === 'wildlife' && e.dangerous ? 'dangerous wildlife' : ENCOUNTER_LABEL[e.kind];
  const look = e.about ? `, ${e.about}` : '';
  if (!e.name) return `${base}${meetingCount(e)}`;
  if (e.kind === 'plea') return `${e.name}${look}`;
  if (e.kind === 'thugs') return `${base}${meetingCount(e)}, led by ${e.name}${look}`;
  if (e.kind === 'camp') return `${base}${campHeadcount(e)} kept by ${e.name}${look}`;
  return `${e.name}, ${base}${e.about ? ` ${e.about}` : ''}`;
}
/**
 * Writer fact (tt-build-roadmeet: an event in the ENGINE RESULT): the meeting on this stretch is on the page
 * before any chip meets it. Who or what, and what it wants; the writer tells it in its own words.
 */
export function roadMeetingFact(j: TravelJourney | null | undefined): string {
  const e = j?.encounter;
  if (!e || roadMeetingOver(e)) return '';
  const want = meetingWant(e);
  if (SCENE_KINDS.has(e.kind)) {
    return `Event on this stretch: ${want || ENCOUNTER_LABEL[e.kind]}. Show it plainly in the story, so the next choice can meet it.`;
  }
  const near = e.surprisesParty ? ' It was not seen until it was close.' : '';
  const told = e.kind === 'plea' && !!e.about;
  const intent = !want || told ? '' : e.kind === 'plea' ? ` ${want.charAt(0).toUpperCase()}${want.slice(1)}.` : ` What ${e.name ?? 'it'} ${want}.`;
  const memory = campMemoryFact(e);
  const opener = openerIdeaFact(encounterOpenerIdea(e));
  return `Event on this stretch: the road brings ${meetingWho(e)}.${intent}${memory ? ` ${memory}` : ''}${opener ? ` ${opener}` : ''}${near} Show it plainly in the story (seen or heard, not named as a list), what it wants before any blow, so the next choice can meet it.`;
}
/** The turn's engine result with this stretch's road meeting event after it (tt-build-roadmeet). */
export function withRoadMeetingEvent(state: Pick<GameState, 'journey'>, engineResult?: string): string {
  const j = state.journey;
  const event = j && j.legsDone < j.legsTotal ? roadMeetingFact(j) : '';
  return [engineResult?.trim(), event].filter(Boolean).join('\n');
}
const TIME_SLOT = '(dawn|morning|midday|afternoon|dusk|evening|night)';
/** tt-fix-4 — travel receipt → destination + plain time (STATUS keeps legs/spans). */
export function writerTravelFact(receipt: string): string | null {
  const r = (receipt ?? '').replace(/\s+/g, ' ').trim().replace(/\.$/, '');
  if (!/^Travel:/i.test(r)) return null;
  const slot = r.match(new RegExp(`\\bnow ${TIME_SLOT}\\b`, 'i'))?.[1] ?? r.match(new RegExp(`\\(${TIME_SLOT}\\)`, 'i'))?.[1];
  const time = slot ? ` It is now ${slot}.` : '';
  const to =
    r.match(/;\s*([^;]+?) still ahead\b/)?.[1]
    ?? r.match(/\bbetween .+? and (.+?)(?: at a \w+ pace)?(?: \(| —|;|$)/)?.[1];
  const ground = r.match(/^Travel: (?:still on )?(?:the )?(.+?) between /i)?.[1];
  const on = ground ? `On the ${ground} toward ${to}` : `Toward ${to}`;
  if (to && /the way on is blocked/i.test(r)) return `${on}; the way on is blocked.${time}`;
  if (to) return `${on}.${time}`;
  const dest = r.match(/^Travel: .* to (.+?)(?: at a \w+ pace)?(?: — |$)/)?.[1];
  return dest ? `Arrived at ${dest}.${time}` : null;
}
/**
 * Ledger receipts → book sentences (or drop). Travel: stays STATUS-only (`isBookForbiddenLedgerLine`);
 * do not convert it into road/time book lines ("On the back streets…. It is now afternoon.") — those
 * were painted as the page when the writer echoed ENGINE RESULT (fixV). Movement still lives on
 * Moved-this-turn. Not inside "Extended Travel:" (q31-L4).
 * `subject` is the PC display name for Must-narrate → third-person past (T10R).
 * T10AJ — ledger labels convert (or drop) BEFORE cue convert so "Dungeon room:" never pastes when
 * Must narrate is also on the fact (cue path used to skip the dungeon converters).
 */
export function writerEngineResult(fact: string, subject?: string): string {
  let travel = fact ?? '';
  // T10U — death beat is the death sentence only (no Check failure / Extended Travel chrome /
  // stray push-on travel sentence mixed into the book). SRD 5.2.1 Exhaustion 6 = death.
  if (/\bYou are dead\./i.test(travel)) {
    const death =
      travel.match(
        /(?:The forced march wore you down past what a body can bear\.\s*)?Your breath stops on the road\.\s*You are dead\./i,
      )?.[0]
      ?? travel.match(/[^.]*You are dead\./i)?.[0]?.trim();
    if (death) {
      const line = death.endsWith('.') ? death : `${death}.`;
      return /The forced march|Your breath stops/i.test(line)
        ? line
        : `The forced march wore you down past what a body can bear. Your breath stops on the road. You are dead.`;
    }
  }
  // T10AH/T10AJ — peel + convert STATUS/dungeon/check ledger before cue convert.
  travel = travel
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .map((s) => ledgerLineToBookProse(s, subject))
    .filter((s) => s && !isRoadLabel(s))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  // T10P — cue-heavy facts convert as whole blocks (periods inside Must narrate must not leak).
  if (hasWriterCueChrome(travel)) {
    const converted = convertWriterCueFact(travel, subject);
    if (converted) return converted;
  }
  const parts = travel.split('. ');
  const out: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    let s = (i < parts.length - 1 ? `${parts[i]}.` : parts[i]!).trim();
    while (s.includes('  ')) s = s.split('  ').join(' ');
    if (!s || isRoadLabel(s) || isBookForbiddenLedgerLine(s)) continue;
    // T10E — writer cue lines (shared writerCueLines) → plain narration; never player chrome.
    const cue = plainFromWriterCueSentence(s, subject);
    if (cue.cue) {
      if (cue.plain) out.push(cue.plain.endsWith('.') ? cue.plain : `${cue.plain}.`);
      continue;
    }
    const plain = ledgerLineToBookProse(s, subject);
    if (plain) out.push(plain.endsWith('.') || plain.endsWith('?') || plain.endsWith('!') ? plain : `${plain}.`);
  }
  return out.join(' ');
}
const SPEAKING_KINDS = new Set<RoadEncounterKind>(['traveler', 'meeting', 'thugs', 'villain', 'plea']);
/** The meeting in this beat: open on this stretch, or closed by this turn's own talk, fight or flight. */
function meetingOnBeat(state: Pick<GameState, 'journey' | 'turn'>): RoadEncounter | null {
  const j = state.journey;
  const e = j?.encounter;
  if (!e || j!.legsDone >= j!.legsTotal || SCENE_KINDS.has(e.kind)) return null;
  if (!roadMeetingOver(e)) return e;
  return e.closedTurn != null && e.closedTurn === state.turn ? e : null;
}
/** Who or what the road meeting puts in this beat, with the engine's count ("thugs, four of them"). */
export function roadMeetingOnBeat(state: Pick<GameState, 'journey' | 'turn'>): { label: string; count: number } | null {
  const e = meetingOnBeat(state);
  if (!e) return null;
  return { label: `${ENCOUNTER_LABEL[e.kind]}${meetingCount(e)}`, count: Math.max(1, e.count ?? 1) };
}
/** Road-meeting event row (name else label). The row is the meeting class, never a person present. */
export function roadMeetingRef(state: Pick<GameState, 'journey' | 'turn' | 'sceneFacts' | 'currentLocation' | 'npcMemories' | 'log'>): { display: string; note: string } | null {
  const e = meetingOnBeat(state);
  if (!e || !SPEAKING_KINDS.has(e.kind)) return null;
  // T10RC1 — out-of-range road names are not speaker/actor refs (same isOutOfTalkingRange gate).
  const introduced = !!e.name && roadLeaderIntroduced(state, e.name);
  const closed = roadMeetingOver(e);
  // A victory beat must not hand the writer an unintroduced generated leader name.
  const hideName = closed && !!e.name && !introduced;
  const display = hideName ? ENCOUNTER_LABEL[e.kind] : (e.name ?? ENCOUNTER_LABEL[e.kind]);
  if (isOutOfTalkingRange(state as GameState, display)) return null;
  const idea = encounterOpenerIdea(e);
  // OP-1: the picked idea is the backing for what this person says (its gist), never a line to quote.
  const gist = idea ? `; opens with: ${idea.situation}, ${idea.intent}` : '';
  const who = hideName ? `${ENCOUNTER_LABEL[e.kind]}${meetingCount(e)}` : meetingWho(e);
  return { display, note: `${who}; met on the road, not someone already here${gist}` };
}
/** Receipt fragment for this stretch (chrome + ENGINE RESULT; the writer names who or what). */
function encounterNote(j: TravelJourney): string {
  const e = j.encounter;
  if (!e) return '; quiet stretch, nobody met on the road';
  const base = e.kind === 'wildlife' && e.dangerous ? 'dangerous wildlife' : `${ENCOUNTER_LABEL[e.kind]}${campHeadcount(e)}`;
  if (e.escaped) return fightPad(e) ? `; got away from ${base}, not beaten` : `; passed by ${base}`;
  if (e.lost) return `; lost the fight to ${base}, not beaten`;
  if (e.engaged) return e.kind === 'plea' ? `; helped ${base}` : `; ${base} dealt with`;
  const label = e.kind === 'camp' && e.miniBoss
    ? `${base} with a mini-boss`
    : e.rare
      ? `rare spawn, ${base}`
      : base;
  const want = meetingWant(e);
  const off = e.distanceFt ? `, ${e.distanceFt} ft off` : '';
  const close = e.surprisesParty ? ', not spotted until close' : '';
  return `; chance meeting: ${label} (level ${e.level})${meetingCount(e)}, ${ENCOUNTER_LIFE[e.kind]}${want ? `; ${want}` : ''}${off}${close}`;
}
const FIGHT_WORDS = /^(?:face|fight|attack|charge|challenge)\b/i;
const MEETING_FIGHT_APPROACH = new Set<JourneyMeetingApproach>(['face', 'hunt', 'champion', 'deal']);
function meetingApproachOpensFight(approach: JourneyMeetingApproach | undefined): boolean {
  return !!approach && MEETING_FIGHT_APPROACH.has(approach);
}
/** The player faces a meeting that can be fought and has not been fought yet. */
function facesFight(input: string, enc: RoadEncounter): boolean {
  const pad = fightPad(enc);
  if (!pad || roadMeetingOver(enc)) return false;
  return input.toLowerCase() === pad.toLowerCase() || FIGHT_WORDS.test(input);
}
const ROAD_FOE_SOURCES = new Set(['road-encounter', 'road-rare-spawn', 'road-camp-elite']);
const FLEE_WORDS = /\b(flee|run away|escape|retreat|withdraw|bolt)\b/i;
/** Meeting approaches that run a check (talk = parley, slip/skirt/hide/go-around = flee). */
const MEETING_MOVE: Partial<Record<JourneyMeetingApproach, 'parley' | 'flee'>> = {
  talk: 'parley',
  slip: 'flee',
  skirt: 'flee',
  hide: 'flee',
  'go-around': 'flee',
};
/** The check this meeting's talk / slip / go-around chip runs. Null otherwise. */
export function roadMeetingMove(
  state: Pick<GameState, 'journey' | 'engineMode'>,
  raw: string,
  approach?: JourneyMeetingApproach,
): 'parley' | 'flee' | null {
  const enc = state.journey?.encounter;
  if (!enc || !fightPad(enc) || roadMeetingOver(enc)) return null;
  const pad = approach
    ? encounterPadByApproach(enc, state.journey!.terrain, approach, state.engineMode)
    : encounterPadDefs(enc, state.journey!.terrain, state.engineMode).find(
      (p) => meetingMoveBase(p.label).toLowerCase() === meetingMoveBase(raw).toLowerCase(),
    ) ?? null;
  if (!pad) return null;
  return MEETING_MOVE[pad.approach] ?? null;
}
/** q74-GATE: pay / name / typed ask vs lane block. Success clears; fail opens fight. No fail text in labels. */
export function resolveRoadPassage(
  state: GameState,
  raw: string,
  approach?: JourneyMeetingApproach,
  fromOfferedChip = false,
): TravelCommit | null {
  const j = state.journey;
  const enc = j?.encounter;
  if (!j || !enc || !isJourneyUnderway(state) || !laneBlocked(enc) || state.activeEncounter) return null;
  const input = meetingMoveBase(raw ?? '');
  if (!input) return null;
  const base = input.toLowerCase();
  if (fromOfferedChip) {
    if (approach && (roadMeetingMove(state, input, approach) || meetingApproachOpensFight(approach))) return null;
  } else if (roadMeetingMove(state, input, approach) || facesFight(input, enc) || FLEE_WORDS.test(input)) {
    return null;
  }
  const demand = passageDemand(enc);
  const where = `Travel: still on the ${j.ground.toLowerCase()} between ${j.from} and ${j.to} (${timeOfDayForHour(currentHour(state))})`;
  const namePad = approach === 'name' || base === NAME_PASSAGE_PAD.toLowerCase();
  const tollPad = approach === 'toll' || base === TOLL_PASSAGE_PAD.toLowerCase();
  const giveName = namePad || inferIntent(input) === PlayerIntent.INTENT_GIVE_NAME;
  if (demand === 'name' && (giveName || (!tollPad && isSpeechOrProtest(input)))) {
    if (!isLockablePcName(state.character?.name)) {
      const foe = liveRoadFoe(state, enc);
      return { state: { ...state, currentLocation: UNDERWAY_HERE, journey: { ...j, encounter: { ...enc, engaged: true } }, activeEncounter: foe }, handled: true, arrived: false, outcome: 'fight opened', receipt: `${where}; passage refused — no name on the sheet; fight: ${foe.name}` };
    }
    return { state: { ...settleRoadMeeting(state, 'parleyResolved'), currentLocation: UNDERWAY_HERE }, handled: true, arrived: false, outcome: 'slipped away', receipt: `${where}; gave the name ${state.character!.name} for the ledger; way on is clear` };
  }
  if ((demand === 'toll' || demand === 'purse') && tollPad) {
    const cost = Math.max(1, Math.round(enc.level));
    if ((state.gold ?? 0) < cost) {
      const foe = liveRoadFoe(state, enc);
      return { state: { ...state, currentLocation: UNDERWAY_HERE, journey: { ...j, encounter: { ...enc, engaged: true } }, activeEncounter: foe }, handled: true, arrived: false, outcome: 'fight opened', receipt: `${where}; passage refused — cannot pay the ${cost} GP toll; fight: ${foe.name}` };
    }
    return { state: { ...settleRoadMeeting({ ...state, gold: (state.gold ?? 0) - cost }, 'parleyResolved'), currentLocation: UNDERWAY_HERE }, handled: true, arrived: false, outcome: 'slipped away', receipt: `${where}; paid ${cost} GP toll; way on is clear` };
  }
  return null;
}
function liveRoadFoe(state: GameState, enc: RoadEncounter): ActiveEncounter {
  return initEncounterTerminal(roadFoe(enc), state, { forcedSpawnKey: `road-${enc.kind}` });
}
export function roadFoeForEngine(state: GameState, raw: string): ActiveEncounter | null {
  const j = state.journey;
  const enc = j?.encounter;
  const settles = engineAllowsCombat(state) || state.engineMode === 'rpg';
  if (!enc || state.activeEncounter || !isJourneyUnderway(state) || !settles) return null;
  const input = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (facesFight(input, enc)) return liveRoadFoe(state, enc);
  if (FLEE_WORDS.test(input) && laneBlocked(enc)) return liveRoadFoe(state, enc);
  if (roadMeetingMove(state, input)) return liveRoadFoe(state, enc);
  return null;
}
export function isRoadFoe(state: Pick<GameState, 'journey'>, foe: ActiveEncounter | null | undefined): boolean {
  return !!foe && !!state.journey?.encounter && ROAD_FOE_SOURCES.has(foe.source ?? '');
}
/** True when the player already heard this road leader's generated name. */
export function roadLeaderIntroduced(state: Pick<GameState, 'npcMemories' | 'log'>, name: string): boolean {
  const want = (name ?? '').trim();
  if (!want) return false;
  const mem = (state.npcMemories ?? []).find((m) => (m.npcName ?? '').trim().toLowerCase() === want.toLowerCase());
  if (mem?.introSpoken || (mem?.said ?? []).length) return true;
  const esc = want.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return (state.log ?? []).some((row) => row.role === 'gm' && new RegExp(`\\b${esc}\\b`, 'i').test(row.content ?? ''));
}

/** After a road victory the generated leader is gone, even when the fight was logged as the thugs. */
export function markRoadLeaderDefeated(state: GameState, enc: RoadEncounter | null | undefined): GameState {
  const leader = (enc?.name ?? '').trim();
  if (!leader) return state;
  const beaten = [...(state.defeatedFoes ?? [])];
  if (!beaten.some((n) => n.toLowerCase() === leader.toLowerCase())) beaten.push(leader);
  const label = enc ? ENCOUNTER_LABEL[enc.kind] : '';
  if (label && !beaten.some((n) => n.toLowerCase() === label.toLowerCase())) beaten.push(label);
  let next = exitNpc({ ...state, defeatedFoes: beaten }, leader, 'defeated');
  if (label) next = exitNpc(next, label, 'defeated');
  return { ...next, defeatedFoes: beaten };
}

export function settleRoadMeeting(
  state: GameState,
  outcome: 'victory' | 'escape' | 'parleyResolved' | 'defeat' | 'capture'
): GameState {
  const j = state.journey;
  if (!j?.encounter) return state;
  const enc = j.encounter;
  const next: RoadEncounter =
    outcome === 'escape'
      ? { ...enc, escaped: true, escapedTurn: state.turn, closedTurn: state.turn }
      : outcome === 'victory' || outcome === 'parleyResolved'
        ? { ...enc, engaged: true, closedTurn: state.turn }
        : { ...enc, lost: true, closedTurn: state.turn };
  const memory = CAMP_MEMORY[outcome];
  const kept = enc.camp && memory ? recordCampOutcome(state, enc.camp.placeId, memory) : state;
  const closed = { ...kept, journey: { ...j, encounter: next } };
  return outcome === 'victory' ? markRoadLeaderDefeated(closed, enc) : closed;
}
/** D-93a — the meeting's Talk failed outside round combat: the meeting stays open with Talk spent. */
export function refuseRoadTalk(state: GameState): GameState {
  const j = state.journey;
  if (!j?.encounter) return state;
  return { ...state, journey: { ...j, encounter: { ...j.encounter, talkRefused: true } } };
}
/** What a settled fight at a placed camp leaves the camp remembering (a loss leaves it as it was). */
const CAMP_MEMORY: Partial<Record<Parameters<typeof settleRoadMeeting>[1], RoadCampOutcome>> = {
  victory: 'cleared',
  parleyResolved: 'parleyed',
  escape: 'fled',
};
/** What the travel engine did this turn (the packet's Outcome, never read from the player's words). */
export type TravelEngineOutcome = 'set out' | 'arrived' | 'fight opened' | 'blocked' | 'unchanged' | 'slipped away';
export interface TravelCommit {
  state: GameState;
  /** This turn's travel owned HERE (moved, started, advanced, or stayed on the ground). */
  handled: boolean;
  /** Arrived at a destination this turn. */
  arrived: boolean;
  /** A leg of a trip started or advanced this turn without arriving. */
  underway?: boolean;
  /** STATUS + ENGINE RESULT line (chrome, not prose). */
  receipt?: string;
  /** The typed engine result for this turn (every branch sets it). */
  outcome: TravelEngineOutcome;
  /** More STATUS lines (weather, job rolls, saves, rations, rest, finds), shown by mode. */
  extra?: string[];
  /** Writer facts for this beat (kept on `state.travelBeat`). */
  facts?: string[];
  /** What stopped "Travel on" on this stretch. */
  event?: 'meeting' | 'lost' | 'find' | 'day spent' | 'camp';
  /** Push-on chip slot; writer uses it over the landing hour. */
  pushOnSlot?: TimeOfDay;
}
/** Extended Travel extras + Travel receipt for the writer (push-on clock). */
export function travelEngineLines(commit: TravelCommit): string[] {
  const lines: string[] = [];
  for (let i = 0; i < (commit.extra ?? []).length; i++) {
    const t = commit.extra![i]!.trim();
    // Record-backed STATUS: formatCheckRecord label "Extended Travel: Constitution save…" (VR1-b CheckResultRecord).
    // Exhaustion death line stays on STATUS via arc receipts; story death is the fact below (T10AQ).
    if (t.toLowerCase().startsWith('extended travel:') || isVr1RollLine(t) || t.startsWith('Constitution save')) lines.push(t);
  }
  for (let i = 0; i < (commit.facts ?? []).length; i++) {
    const f = commit.facts![i]!.trim();
    // T10AQ — Exhaustion 6 death must enter ENGINE RESULT (writerEngineResult isolates the death sentence).
    // Check success/failure alone left "You are dead" only on travelBeat; spine speech then owned the page.
    if (f === 'Check success.' || f === 'Check failure.' || /\bYou are dead\./i.test(f)) lines.push(f);
  }
  if (!commit.receipt) return lines;
  let r = commit.receipt.trim();
  while (r.includes('  ')) r = r.split('  ').join(' ');
  if (commit.pushOnSlot) {
    const at = r.toLowerCase().indexOf(' now ');
    if (at >= 0) {
      let end = at + 5;
      while (end < r.length) {
        const c = r.charCodeAt(end);
        if ((c < 65 || c > 90) && (c < 97 || c > 122)) break;
        end++;
      }
      r = `${r.slice(0, at + 5)}${commit.pushOnSlot}${r.slice(end)}`;
    }
  }
  lines.push(r);
  return lines;
}
/** What the travel engine did this turn, for the writer's Outcome (never decided by the player's words). */
export function travelOutcome(
  commit: TravelCommit | null | undefined,
  hereBefore: string,
  after: GameState
): { arrived: boolean; underway: boolean; outcome: TravelEngineOutcome } {
  if (commit?.arrived) return { arrived: true, underway: false, outcome: 'arrived' };
  if (commit?.underway) return { arrived: false, underway: true, outcome: 'set out' };
  if (commit && commit.outcome !== 'unchanged') return { arrived: false, underway: false, outcome: commit.outcome };
  const here = tidy(after.currentLocation);
  const moved =
    !!here
    && here.toLowerCase() !== tidy(hereBefore).toLowerCase()
    && !isRoadLabel(here)
    && !isJourneyUnderway(after);
  return { arrived: moved, underway: false, outcome: moved ? 'arrived' : 'unchanged' };
}
function unchanged(state: GameState): TravelCommit {
  return { state, handled: false, arrived: false, outcome: 'unchanged' };
}
function arrive(state: GameState, dest: string, hours: number, from: string, terrain?: JourneyTerrain, trip = false): TravelCommit {
  dest = travelDisplayName(state, dest);
  from = travelDisplayName(state, from);
  const clock = advanceClock({ ...leaveRoadMeeting(state, state.journey?.encounter), currentLocation: dest, journey: null }, hours);
  const facts = trip ? arrivalFacts(state, dest) : [];
  return {
    state: clock.state, handled: true, arrived: true, outcome: 'arrived',
    receipt: `Travel: ${from} to ${dest}${paceTag(state, terrain)} — ${clock.note}`,
    ...(facts.length ? { facts } : {}),
  };
}
/**
 * Arrival after a trip: one hook waiting there. The first sight of the place is its card text, handed once by
 * the writer's HERE block (placeFirstSight), not a second time here.
 */
function arrivalFacts(state: GameState, dest: string): string[] {
  const hub = matchHub(hubsForBibleId(state.campaignBibleId), dest);
  const hook = arrivalHook(state, dest, hub?.linkedQuestIds ?? []);
  return hook ? [hook] : [];
}
function arrivalHook(state: GameState, dest: string, linked: string[]): string | null {
  const here = dest.toLowerCase();
  const names = (s?: string) => {
    const t = (s ?? '').toLowerCase().trim();
    return t.length >= 4 && (t.includes(here) || here.includes(t));
  };
  const open = (state.quests ?? []).filter((q) => q.status !== 'completed' && q.status !== 'failed');
  const lead = open.find(
    (q) => (q.revealed || q.status === 'active')
      && (names(q.location) || names(q.leadsTo) || names(q.locationRef) || (q.objectives ?? []).some((o) => !o.completed && names(o.place)))
  );
  if (lead) {
    const step = (lead.objectives ?? []).find((o) => !o.completed)?.description;
    return `A lead waits here: ${lead.name}${step ? ` — ${step}` : ''}.`;
  }
  const word = linked.map((id) => open.find((q) => q.id === id)).find(Boolean);
  return word ? `Word here points to ${word.name}.` : null;
}
/** The trip as it stands before its first stretch. */
function plannedTrip(state: GameState, from: string, to: string, gap: MapGap): TravelJourney {
  return {
    from,
    to,
    ground: GROUND_LABEL[gap.terrain],
    terrain: gap.terrain,
    legsTotal: gap.steps,
    legsDone: 0,
    hoursPerLeg: gap.hoursPerLeg,
    startedTurn: state.turn ?? 0,
    areaTier: gap.areaTier,
    haunted: gap.haunted,
    quietStretches: 0,
    day: 1,
    hoursSinceCheck: 0,
    origin: from,
    aimedToward: to,
    reachedDestination: false,
    reversing: false,
  };
}
/** `via` is the road the player is already on (a redirect mid-trip); the receipt sets out from it, not from `from`. */
function startJourney(state: GameState, from: string, to: string, gap: MapGap, via?: string): TravelCommit {
  const planned = plannedTrip(state, from, to, gap);
  const set: TravelJourney = { ...planned, legsDone: 1 };
  const march = marchHours(state, gap.terrain, tripKey(state, set), gap.hoursPerLeg);
  if (march.spent != null) return campSpent(march, march.spent, planned);
  if (march.dead) return diedOnRoad(march, stillOn(march.state, set, 'you died on the road'), set);
  const day = rollDay(march.state, set);
  const stretch = rollStretch(day.state, day.journey);
  const camp = withRoadCamp(stretch.state, stretch.journey);
  const journey = camp.journey;
  const stop = passStop(withRouteStops(camp.state, journey), journey);
  const clock = advanceClock({
    ...stampRoadProvenance(stop.state, {
      origin: from,
      aimedToward: to,
      reachedDestination: false,
      reversing: false,
    }),
    currentLocation: UNDERWAY_HERE,
    journey,
  }, gap.hoursPerLeg);
  const extra = [...march.status, ...day.status, ...stop.status, ...daySpentLines(day.state, journey)];
  const facts = [...march.facts, ...day.facts, ...stop.facts, ...camp.facts, ...(dayIsSpent(day.state, journey) ? ["The day's travel is nearly spent."] : [])];
  return {
    state: clock.state,
    handled: true,
    arrived: false,
    underway: true,
    outcome: 'set out',
    ...(extra.length ? { extra } : {}),
    ...(facts.length ? { facts } : {}),
    ...stretchEvent(march.state, journey, day.lost, stop.found),
    receipt: via
      ? `Travel: off ${via}, now toward ${to}${paceTag(state, gap.terrain)} — leg 1 of ${journey.legsTotal} — ${clock.note}; ${to} still ahead${encounterNote(journey)}`
      : `Travel: ${journey.ground.toLowerCase()} between ${from} and ${to}${paceTag(state, gap.terrain)} — leg 1 of ${journey.legsTotal} — ${clock.note}; ${to} still ahead${encounterNote(journey)}`,
  };
}
function goTo(state: GameState, from: string, dest: string, via?: string): TravelCommit {
  dest = travelDisplayName(state, dest);
  from = travelDisplayName(state, from);
  if (isTripHere(state, dest)) return unchanged(state);
  const mapped = mapGapBetween(state, from, dest);
  if (mapped.steps <= 0) return unchanged(state);
  const gap: MapGap = { ...mapped, hoursPerLeg: hoursAtPace(state, mapped.hoursPerLeg, mapped.terrain) };
  if (gap.steps === 1) {
    const march = marchHours(state, gap.terrain, `${state.seed ?? ''}|${from}|${dest}|${state.turn ?? 0}`, gap.hoursPerLeg);
    if (march.spent != null) return campSpent(march, march.spent, plannedTrip(state, from, dest, gap));
    if (march.dead) return diedOnRoad(march, `Travel: on the way from ${from} toward ${dest}; you died on the road`, null);
    const a = arrive(march.state, dest, gap.hoursPerLeg, via ?? from, gap.terrain);
    return {
      ...a,
      ...(march.status.length ? { extra: march.status } : {}),
      ...(march.facts.length ? { facts: [...march.facts, ...(a.facts ?? [])] } : {}),
    };
  }
  return startJourney(state, from, dest, gap, via);
}
function stepAlong(state: GameState, j: TravelJourney, saves = true): TravelCommit {
  // Fresh leg clock after Walk on / exploration fill (T10AG legHoursSpent).
  j = { ...j, legHoursSpent: 0 };
  const legsDone = j.legsDone + 1;
  const march = marchHours(state, j.terrain, tripKey(state, j), j.hoursPerLeg, saves);
  if (march.spent != null) return campSpent(march, march.spent, j);
  if (march.dead) return diedOnRoad(march, stillOn(march.state, j, 'you died on the road'), j);
  const sinceCheck = (j.hoursSinceCheck ?? 0) + j.hoursPerLeg;
  const day = rollDay(march.state, { ...j, legsDone, lost: false, hoursSinceCheck: sinceCheck });
  const extra = [...march.status, ...day.status];
  const facts = [...march.facts, ...day.facts];
  if (legsDone >= day.journey.legsTotal) {
    // T10AC — arrival receipt names the recorded journey.from place, not the ground label
    // ("back streets"), so STATUS matches the place actually left / reached.
    const dest = j.reversing ? (j.origin ?? j.to) : j.to;
    const left = j.reversing ? (j.origin ? `the road back toward ${j.origin}` : j.from) : j.from;
    const a = arrive(day.state, dest, j.hoursPerLeg, left, j.terrain, true);
    const all = [...facts, ...(a.facts ?? [])];
    return { ...a, ...(extra.length ? { extra } : {}), ...(all.length ? { facts: all } : {}) };
  }
  const stretch = rollStretch(day.state, day.journey, sinceCheck >= WATCH_HOURS);
  const camp = withRoadCamp(stretch.state, stretch.journey);
  const journey = camp.journey;
  const stop = passStop(withRouteStops(camp.state, journey), journey);
  const clock = advanceClock({ ...stop.state, currentLocation: UNDERWAY_HERE, journey }, j.hoursPerLeg);
  extra.push(...stop.status, ...daySpentLines(day.state, journey));
  facts.push(...stop.facts, ...camp.facts, ...(dayIsSpent(day.state, journey) ? ["The day's travel is nearly spent."] : []));
  return {
    state: clock.state,
    handled: true,
    arrived: false,
    underway: true,
    outcome: 'set out',
    ...(extra.length ? { extra } : {}),
    ...(facts.length ? { facts } : {}),
    ...stretchEvent(march.state, journey, day.lost, stop.found),
    receipt: `Travel: ${j.ground.toLowerCase()} between ${j.from} and ${j.to}${paceTag(state, j.terrain)} — leg ${legsDone} of ${journey.legsTotal} — ${clock.note}; ${j.to} still ahead${encounterNote(journey)}`,
  };
}
const survival = (state: Pick<GameState, 'engineMode'>) => modeProfile(state.engineMode).travelSurvival;
const travelDay = (j: TravelJourney) => j.terrain !== 'streets';
function stretchEvent(state: ClockState, j: TravelJourney, lost: boolean, found: boolean): Pick<TravelCommit, 'event'> {
  const event: TravelCommit['event'] =
    j.encounter && !roadMeetingOver(j.encounter) ? 'meeting' : lost ? 'lost' : found ? 'find' : dayIsSpent(state, j) ? 'day spent' : undefined;
  return event ? { event } : {};
}
/** The next stretch would take today's road hours on the world clock past 8 (SRD Extended Travel). */
export function dayIsSpent(state: ClockState, j: TravelJourney): boolean {
  return travelDay(j) && roadHoursToday(state) + j.hoursPerLeg > TRAVEL_DAY_HOURS;
}
function canTravelOn(state: ClockState, j: TravelJourney): boolean {
  return (
    !dayIsSpent(state, j)
    && (j.areaTier ?? 1) < DANGEROUS_TIER
    && !j.haunted
    && (!j.encounter || roadMeetingOver(j.encounter))
    && j.legsTotal - j.legsDone >= 2
  );
}
function slotNow(state: GameState): string {
  return timeOfDayForHour(currentHour(state));
}

function stillOn(state: GameState, j: TravelJourney, what: string): string {
  return `Travel: still on the ${j.ground.toLowerCase()} between ${j.from} and ${j.to} (${slotNow(state)}); ${what}; ${j.to} still ahead`;
}

/** Who travels with the PC and can take a job: the tabletop sidekick, else the first recruited companion. */
function travelHelper(state: GameState): string | null {
  return sidekickOf(state)?.name ?? recruitedCompanions(state)[0]?.name ?? null;
}

function jobOpen(state: GameState, j: TravelJourney, job: TravelJob): boolean {
  if (job === 'guide') return needsNavigation(j.terrain, j.weather);
  if (job === 'forager') return survival(state) && !roadDayNow(state).fed;
  return true;
}

/** The PC's job (by choice, else lead the way where the way must be found, else look-out); a companion takes the next. */
function assignJobs(state: GameState, j: TravelJourney): Partial<Record<TravelJob, string>> {
  const pc: TravelJob = j.pcJob ?? (needsNavigation(j.terrain, j.weather) ? 'guide' : 'lookout');
  const jobs: Partial<Record<TravelJob, string>> = { [pc]: 'you' };
  const helper = travelHelper(state);
  const next = helper ? TRAVEL_JOBS.find((k) => k !== pc && jobOpen(state, j, k)) : undefined;
  if (helper && next) jobs[next] = helper;
  return jobs;
}

/**
 * VR1-b: STATUS from the shared CheckResultRecord via formatCheckRecord (one maths path; label names the job).
 * Pre-roll ("rolling a d20…") stays on the live chip UI — silent rollers already rolled, so STATUS is the result only
 * (bare "d20" with no kept die must not enter STATUS or die chrome counts a phantom).
 * SRD 5.2.1 Travel Terrain DCs (WotC CC BY 4.0) still set the record's dc.
 */
function checkLines(state: GameState, rec: CheckResultRecord): string[] {
  if (modeProfile(state.engineMode).numbers === 'hidden') return [];
  return [formatCheckRecord(rec, state.engineMode)];
}

/**
 * One travel job's roll for the day. The PC rolls Wisdom (Survival / Perception) with its own sheet; a companion
 * rolls PB + 1 (a GM call: trained in its job, Wisdom +1). Pace and weather give Advantage or Disadvantage.
 */
function jobRoll(state: GameState, j: TravelJourney, job: TravelJob, who: string, key: string): CheckResultRecord {
  const rule = TRAVEL_JOB[job];
  const onRoad = { ...state, journey: j };
  const mods: CheckMod[] = who === 'you'
    ? skillCheckMods(onRoad, 'WIS', rule.skill)
    : [{ label: `${who}`, value: proficiencyBonus(state.character?.level) + 1 }];
  const adv = combineAdv(paceCheckAdv(onRoad, rule.skill), rule.skill === 'perception' ? weatherRuleOf(j.weather).perception ?? 'normal' : 'normal');
  const label = who === 'you' ? rule.label : `${rule.label} (${who})`;
  const dc = rule.dc(terrainRow(j.terrain));
  const rec = resolveCheckRecord({ label, mods, dc, adv, rng: keyedRng(key) });
  // VR1 CheckSpec — SRD 5.2.1: ability check when the outcome is uncertain (WotC CC BY 4.0).
  rec.spec = { kind: 'skill', ability: 'WIS', skill: rule.skill, dc, dcShown: false, adv };
  return rec;
}

interface JobSettle {
  state: GameState;
  journey: TravelJourney;
  status: string[];
  facts: string[];
  lost: boolean;
}

/** A failed guide loses the way (the trip runs a stretch longer); a forager who finds food feeds the day (any trip). */
function settleJob(state: GameState, j: TravelJourney, job: TravelJob, who: string, key: string): JobSettle {
  if (!jobOpen(state, j, job)) return { state, journey: j, status: [], facts: [], lost: false };
  const rec = jobRoll(state, j, job, who, key);
  const ok = rec.outcome === 'success';
  const name = who === 'you' ? 'You' : who;
  let journey: TravelJourney = { ...j, jobResults: { ...(j.jobResults ?? {}), [job]: ok } };
  const status = checkLines(state, rec);
  const facts: string[] = [outcomeFactFromRecord(rec)];
  const lost = job === 'guide' && !ok;
  if (lost) {
    journey = { ...journey, lost: true, lostLegs: (j.lostLegs ?? 0) + 1, legsTotal: j.legsTotal + 1 };
    if (modeProfile(state.engineMode).numbers !== 'hidden') status.push('Lost: the way goes wrong for a stretch (+1 stretch)');
    facts.push(`${name} lost the way for a while; this stretch went wrong and the trip runs a stretch longer.`);
  }
  let s = state;
  if (job === 'forager') {
    if (ok) s = { ...state, roadDay: { ...roadDayNow(state), fed: true } };
    facts.push(ok ? `${name} found enough to eat along the way.` : `${name} found nothing to eat along the way.`);
  }
  return { state: s, journey, status, facts, lost };
}

interface DayRoll {
  state: GameState;
  journey: TravelJourney;
  status: string[];
  facts: string[];
  lost: boolean;
}

/** Travel-day weather words mapped onto the scene-fact weather the writer is locked to. */
function sceneWeatherFromTravel(weather: string): Weather {
  const w = weather.toLowerCase();
  if (w === 'light rain' || w === 'heavy rain' || w === 'rain') return 'rain';
  if (w === 'overcast' || w === 'cloudy') return 'cloudy';
  if (w === 'fog') return 'fog';
  if (w === 'snow') return 'snow';
  if (w === 'storm') return 'storm';
  return 'clear';
}

/** The start of a travel day: the weather roll (a d20), then each job's roll. Once a day. */
function rollDay(state: GameState, j: TravelJourney): DayRoll {
  const day = j.day ?? 1;
  if (!travelDay(j) || j.jobsRolledDay === day) return { state, journey: j, status: [], facts: [], lost: false };
  const key = `${tripKey(state, j)}|day${day}`;
  const weather = weatherFor(1 + Math.floor(hashUnit(`${key}|weather`) * 20));
  let journey: TravelJourney = { ...j, day, weather, jobsRolledDay: day, jobResults: {}, lost: false };
  journey = { ...journey, jobs: assignJobs(state, journey) };
  const numbers = modeProfile(state.engineMode).numbers;
  const rule = weatherRuleOf(weather);
  const status: string[] = numbers === 'hidden' ? [] : [`Weather: ${weather}${numbers === 'open' && rule.rule ? ` (${rule.rule})` : ''}`];
  const facts: string[] = [`The weather on the road today: ${weather}.`];
  let lost = false;
  const prior = state.sceneFacts ?? emptyPresenceFacts(state.turn ?? 0);
  let s: GameState = {
    ...state,
    sceneFacts: { ...prior, weather: sceneWeatherFromTravel(weather), physicalLocked: true },
  };
  for (const job of TRAVEL_JOBS) {
    const who = journey.jobs?.[job];
    if (!who) continue;
    const r = settleJob(s, journey, job, who, `${key}|${job}`);
    s = r.state;
    journey = r.journey;
    status.push(...r.status);
    facts.push(...r.facts);
    lost = lost || r.lost;
  }
  return { state: s, journey, status, facts, lost };
}

/** The PC takes a travel job for the road (a chip). A job not rolled yet today is rolled now. */
function takeJob(state: GameState, j: TravelJourney, job: TravelJob): TravelCommit {
  const done = j.jobResults?.[job] !== undefined;
  let journey: TravelJourney = { ...j, pcJob: job, jobs: { ...(j.jobs ?? {}), [job]: 'you' } };
  let s = state;
  const extra: string[] = [];
  const facts: string[] = [];
  if (!done && jobOpen(state, j, job)) {
    const r = settleJob(state, journey, job, 'you', `${tripKey(state, j)}|day${j.day ?? 1}|pc-${job}`);
    s = r.state;
    journey = r.journey;
    extra.push(...r.status);
    facts.push(...r.facts);
  }
  const what = { guide: 'you lead the way', lookout: 'you keep lookout', forager: 'you forage as you go' }[job];
  return {
    state: { ...s, currentLocation: UNDERWAY_HERE, journey },
    handled: true,
    arrived: false,
    outcome: 'unchanged',
    receipt: stillOn(state, journey, done ? `${what} (already done today)` : what),
    ...(extra.length ? { extra } : {}),
    facts: [`${what.charAt(0).toUpperCase()}${what.slice(1)}.`, ...facts],
  };
}

function conSaveMods(state: GameState): CheckMod[] {
  const sheet = deriveTabletopSheet(state);
  const con = sheet?.saves.find((s) => s.key === 'CON')?.total ?? Math.floor(((state.character.attributes?.CON ?? 10) - 10) / 2);
  const mods: CheckMod[] = [{ label: 'CON save', value: con }];
  const tired = exhaustionLevel(state.character);
  if (tired) mods.push({ label: `exhaustion ${tired}`, value: exhaustionD20(state.character) });
  return mods;
}

/** One more Exhaustion level; at level 6 the character dies (SRD 5.2.1), settled by the table's death rule. */
function exhaust(state: GameState, rng: () => number, deathFact: string): { state: GameState; lines: string[]; fact?: string } {
  const before = exhaustionLevel(state.character);
  const character = gainExhaustion(state.character, 1);
  const after = exhaustionLevel(character);
  if (after >= EXHAUSTION_DEATH) {
    const end = commitDeath({ ...state, character }, 'danger', rng, deathFact);
    const s = end.dead ? end.state : { ...end.state, character: { ...end.state.character, exhaustion: EXHAUSTION_DEATH - 1 } };
    return { state: s, lines: [`Exhaustion: level ${before} → ${after}, death`, ...end.receipts], fact: end.fact };
  }
  return { state: { ...state, character }, lines: [`Exhaustion: level ${before} → ${after}`] };
}

/**
 * SRD Extended Travel (tabletop): the road hours go on the world clock's day, and each hour past 8 in that day
 * calls a Constitution save, DC 10 + the hours past 8. `key` is the trip's dice key.
 */
interface March {
  state: GameState;
  status: string[];
  facts: string[];
  /** Hours walked before Exhaustion reached the level that forces camp. Set only when the stretch was cut short. */
  spent?: number;
  /** The march killed the PC (Exhaustion 6): the trip stops where they fell, and nothing more is rolled. */
  dead?: boolean;
}

function marchHours(state: GameState, terrain: JourneyTerrain, key: string, hours: number, saves = true): March {
  if (terrain === 'streets') return { state, status: [], facts: [] };
  const today = roadDayNow(state);
  const since = today.since;
  const before = today.hours;
  const after = before + hours;
  const logged: GameState = { ...state, roadDay: { ...today, hours: after } };
  if (!saves || !survival(state) || after <= TRAVEL_DAY_HOURS) return { state: logged, status: [], facts: [] };
  let s = logged;
  const status: string[] = [];
  let failed = 0;
  let deathFact: string | undefined;
  const facts: string[] = [];
  for (let h = Math.max(TRAVEL_DAY_HOURS, Math.floor(before)) + 1; h <= Math.floor(after) && !isDead(s) && !deathFact; h++) {
    // Every way onto the road comes through here, so no stretch can walk past the level where the party must camp.
    if (exhaustionLevel(s.character) >= AUTO_CAMP_EXHAUSTION) {
      const walked = Math.max(0, h - 1 - before);
      if (failed) facts.push('The forced march wore you down; you are more exhausted than before.');
      return { state: { ...s, roadDay: { ...today, hours: before + walked } }, status, facts, spent: walked };
    }
    const dc = extendedTravelDc(h - TRAVEL_DAY_HOURS);
    // SRD 5.2.1 Forced March / Extended Travel: Constitution saving throw (WotC CC BY 4.0).
    const rec = resolveCheckRecord({
      label: 'Extended Travel: Constitution save',
      mods: conSaveMods(s),
      dc,
      rng: keyedRng(`${key}|march|${since}|${h}`),
    });
    rec.spec = { kind: 'save', ability: 'CON', dc, dcShown: true, adv: 'normal' };
    status.push(...checkLines(s, rec));
    facts.push(outcomeFactFromRecord(rec));
    if (rec.outcome === 'failure') {
      const ex = exhaust(s, keyedRng(`${key}|death|${since}|${h}`), 'The forced march wore you down past what a body can bear. Your breath stops on the road. You are dead.');
      s = ex.state;
      status.push(...ex.lines);
      deathFact = ex.fact;
      failed++;
    }
  }
  if (isDead(s)) return { state: s, status, facts: [...facts, deathFact ?? ''], dead: true };
  if (deathFact) facts.push(deathFact);
  else if (failed) facts.push('The forced march wore you down; you are more exhausted than before.');
  return { state: s, status, facts };
}

/** The PC cannot walk the rest of this stretch: the hours walked pass, and camp is made where they stand. */
function campSpent(march: March, walked: number, journey: TravelJourney): TravelCommit {
  const camped = makeCamp({ ...advanceClock(march.state, walked).state, journey }, journey);
  return {
    ...camped,
    extra: [...march.status, ...(camped.extra ?? [])],
    facts: [...march.facts, 'You were too exhausted to walk any farther that day and had to stop.', ...(camped.facts ?? [])],
  };
}

/** The trip ends where the march killed the PC: no weather, jobs, stretch or arrival after death. */
function diedOnRoad(march: March, receipt: string, journey: TravelJourney | null): TravelCommit {
  return {
    state: journey ? { ...march.state, currentLocation: UNDERWAY_HERE, journey } : march.state,
    handled: true,
    arrived: false,
    outcome: 'unchanged',
    extra: march.status,
    facts: march.facts,
    receipt,
  };
}

function daySpentLines(state: GameState, j: TravelJourney): string[] {
  if (!dayIsSpent(state, j)) return [];
  const numbers = modeProfile(state.engineMode).numbers;
  if (numbers === 'hidden') return [];
  return numbers === 'open' && survival(state)
    ? [`Travel day: ${formatSpan(roadHoursToday(state))} on the road — make camp, or push on (CON save each hour past 8)`]
    : ['Travel day: spent — make camp or push on'];
}

/** This route's named stops, made once and kept on the save (the same stops either way). */
function withRouteStops(state: GameState, j: TravelJourney): GameState {
  if (!travelDay(j)) return state;
  const key = routeKey(j.from, j.to);
  if (state.routeStops?.[key]) return state;
  const base = j.legsTotal - (j.lostLegs ?? 0);
  const stops = makeRouteStops(j.terrain, base, (k) => hashUnit(`${state.seed ?? ''}|${key}|${k}`));
  return { ...state, routeStops: { ...(state.routeStops ?? {}), [key]: stops } };
}

/** A find pays the discovery XP once (0 in tabletop, where XP comes from monster CR only). */
function payFindXp(state: GameState, key: string, find: string): { state: GameState; status: string[] } {
  if ((state.sandboxAwardKeys ?? []).includes(key)) return { state, status: [] };
  const amount = discoveryXpAmount(state, 'secret');
  const keys = [...(state.sandboxAwardKeys ?? []), key];
  if (amount <= 0) return { state: { ...state, sandboxAwardKeys: keys }, status: [] };
  const leveled = applyCharacterXpGain(state.character, amount, state.engineMode, state.systemHousing);
  const line = hidesPart(state.systemHousing, 'experience') ? [] : [`XP Gained: ${amount} (road find: ${find})`];
  return { state: { ...state, character: leveled.character, sandboxAwardKeys: keys }, status: [...line, ...leveled.notes] };
}

/** Where this stretch sits on its route: the route key and the leg counted from the route's first end (null off a travel day or while lost). */
function routeLeg(j: TravelJourney): { key: string; leg: number } | null {
  if (!travelDay(j) || j.lost) return null;
  const key = routeKey(j.from, j.to);
  const flipped = key.split(' ~ ')[0] !== tidy(j.from).toLowerCase();
  const base = j.legsTotal - (j.lostLegs ?? 0);
  const progress = j.legsDone - (j.lostLegs ?? 0);
  return { key, leg: flipped ? base - progress : progress };
}

function withRoadCamp(state: GameState, j: TravelJourney): { state: GameState; journey: TravelJourney; facts: string[] } {
  const at = routeLeg(j);
  const enc = j.encounter;
  const same = { state, journey: j, facts: [] as string[] };
  if (!at || replayPreFeature()) return same;
  const placed = campAt(state, at.key, at.leg);
  if (placed) {
    const met = campEncounter(placed, enc ?? { stretch: j.legsDone, dangerous: (j.areaTier ?? 1) >= DANGEROUS_TIER });
    if (met) return { state, journey: { ...j, encounter: met, quietStretches: 0 }, facts: [] };
    const journey = enc?.kind === 'camp' ? { ...j, encounter: null } : j;
    return { state, journey, facts: [`The way passes ${placed.name}, empty since you cleared it.`] };
  }
  if (enc?.kind !== 'camp' || enc.camp) return same;
  const made = placeRoadCamp(state, at.key, at.leg, enc);
  return { state: made.state, journey: { ...j, encounter: made.encounter }, facts: [] };
}

/** The named stop on this stretch, and its find if the look-out spotted it (once). Not while the way is lost. */
function passStop(state: GameState, j: TravelJourney): { state: GameState; status: string[]; facts: string[]; found: boolean } {
  const none = { state, status: [] as string[], facts: [] as string[], found: false };
  const at = routeLeg(j);
  const key = at?.key ?? '';
  const stops = state.routeStops?.[key];
  if (!at || !stops?.length) return none;
  const i = stops.findIndex((s) => s.leg === at.leg);
  if (i < 0) return none;
  const stop = stops[i]!;
  const facts = [`The way passes ${stop.name}.`];
  if (!stop.find || stop.found || j.jobResults?.lookout !== true) return { ...none, facts };
  const found: RouteStop[] = stops.map((s, k) => (k === i ? { ...s, found: true } : s));
  let next: GameState = { ...state, routeStops: { ...(state.routeStops ?? {}), [key]: found } };
  const status: string[] = [];
  facts.push(`The look-out spotted ${FIND_FACT[stop.find]} at ${stop.name}.`);
  if (stop.find === 'cache') {
    const loot = rollLoot({ profile: 'chestBronze', state: next, seed: `${state.seed ?? 'seed'}:road:${key}:${stop.name}` });
    next = gainLootMoney({ ...next, inventory: [...(next.inventory ?? []), ...loot.items] }, loot.gold, loot.coins);
    if (loot.items.length) status.push(`Loot: ${loot.items.map((it) => `[${it.rarity}] ${it.name}`).join(', ')}`);
    const money = lootMoneyText(loot.gold, loot.coins);
    if (money) status.push(`Gold Gained: ${money}`);
  }
  if (modeProfile(state.engineMode).numbers !== 'hidden') status.unshift(`Find: ${stop.find} at ${stop.name}`);
  const xp = payFindXp(next, `road-find:${key}:${stop.name}`, stop.find);
  return { state: xp.state, status: [...status, ...xp.status], facts, found: true };
}

/**
 * Night camp: the watch order, a meeting check each watch (a hostile one breaks the rest), the day's food
 * (tabletop rations, Malnutrition), the SRD rest, and a companion's talk by the fire. The next day starts on waking.
 */
function makeCamp(state: GameState, j: TravelJourney): TravelCommit {
  const key = `${tripKey(state, j)}|camp|${j.day ?? 1}|${state.turn ?? 0}`;
  const helper = travelHelper(state);
  const numbers = modeProfile(state.engineMode).numbers;
  const extra: string[] = numbers === 'hidden' ? [] : [helper ? `Camp: watches — you first, ${helper} second` : 'Camp: you keep the first watch; the second goes unwatched'];
  const facts: string[] = [
    helper
      ? `You made camp off the ${j.ground.toLowerCase()} and split the watches with ${helper}.`
      : `You made camp off the ${j.ground.toLowerCase()} and kept the first watch alone.`,
  ];
  let journey: TravelJourney = { ...j, encounter: null };
  let night: RoadEncounter | null = null;
  let watch = 0;
  let campState = state;
  for (let w = 1; w <= CAMP_WATCHES && !night && !replayPreFeature(); w++) {
    const rolled = meetingCheck(campState, journey, `${key}|w${w}`, !helper && w === 2);
    campState = rolled.state;
    night = rolled.encounter;
    watch = w;
  }
  const which = watch === 1 ? 'first' : 'second';
  if (night && FIGHT_KINDS.has(night.kind)) {
    journey = { ...journey, encounter: night };
    const clock = advanceClock(campState, watch === 1 ? 2 : 6);
    return {
      state: { ...clock.state, currentLocation: UNDERWAY_HERE, journey },
      handled: true,
      arrived: false,
      outcome: 'unchanged',
      event: 'meeting',
      receipt: stillOn(clock.state, journey, `camp broken in the ${which} watch${encounterNote(journey)}`),
      extra: [...extra, `Camp: the rest is broken in the ${which} watch (${clock.note})`],
      facts: [...facts, `In the ${which} watch the camp was disturbed; there was no rest.`],
    };
  }
  let s: GameState = campState;
  if (survival(s)) {
    const eat = roadDayNow(s).fed ? null : eatRation(s.inventory ?? []);
    if (!eat || eat.ate) {
      // A full day's food (SRD 5.2.1 Malnutrition) ends the hungry-day count and the Malnutrition hold on Exhaustion.
      const character = s.character.malnutritionExhaustion ? { ...s.character, malnutritionExhaustion: 0 } : s.character;
      s = { ...s, ...(eat ? { inventory: eat.inventory } : {}), character, daysWithoutFood: 0 };
      extra.push(eat ? `Rations: 1 day eaten (${eat.left} left)` : 'Rations: none eaten (foraged food)');
    } else {
      const days = (s.daysWithoutFood ?? 0) + 1;
      s = { ...s, daysWithoutFood: days };
      extra.push(`Rations: none — ${days} day${days === 1 ? '' : 's'} without food`);
      facts.push('There was nothing to eat.');
      if (days >= STARVE_DAYS) {
        const ex = exhaust(s, keyedRng(`starve|${s.turn ?? 0}|${days}`), 'Days without food took the last of your strength. You are dead.');
        s = { ...ex.state, character: { ...ex.state.character, malnutritionExhaustion: (s.character.malnutritionExhaustion ?? 0) + exhaustionLevel(ex.state.character) - exhaustionLevel(s.character) } };
        extra.push(`Malnutrition: ${ex.lines[0]}`, ...ex.lines.slice(1));
        if (ex.fact) facts.push(ex.fact);
      }
    }
  }
  const rest = applyCampRest({ ...s, journey });
  s = rest.state;
  if (rest.receipt) extra.push(rest.receipt, ...(rest.dieLine ? [rest.dieLine] : []), ...(rest.after ?? []));
  if (rest.fact) facts.push(rest.fact);
  if (helper) {
    facts.push(`By the fire ${helper} talked with you about the road behind and what waits ahead.`);
    const talk = settleCampTalk(s);
    if (talk) {
      s = talk.state;
      extra.push(...talk.receipts);
    }
  }
  const span = `from ${slotNow(state)} until ${slotNow(s)}`;
  facts.push(`The camp lasted ${span}.`);
  if (night) {
    const placed = withRoadCamp(s, { ...journey, encounter: night });
    s = placed.state;
    journey = placed.journey;
    facts.push(...placed.facts);
    if (journey.encounter) facts.push(`On waking, the camp is not alone.`);
  }
  journey = { ...journey, day: (j.day ?? 1) + 1, hoursSinceCheck: WATCH_HOURS, lost: false };
  return {
    state: wakeToNewDay({ ...s, currentLocation: UNDERWAY_HERE, journey }),
    handled: true,
    arrived: false,
    outcome: 'unchanged',
    event: 'camp',
    receipt: stillOn(s, journey, `camped ${span}${night ? encounterNote(journey) : ''}`),
    extra,
    facts,
  };
}

/** "Travel on": stretch after stretch until arrival or something worth a stop (a meeting, lost, a find, the day spent). */
function travelOn(state: GameState, j: TravelJourney): TravelCommit {
  let s = state;
  let cur = j;
  let hours = 0;
  let stretches = 0;
  const extra: string[] = [];
  const facts: string[] = [];
  let last: TravelCommit;
  for (;;) {
    last = stepAlong(s, cur);
    stretches++;
    hours += cur.hoursPerLeg;
    extra.push(...(last.extra ?? []));
    facts.push(...(last.facts ?? []));
    if (!last.underway || last.event || stretches >= 8 || !last.state.journey) break;
    s = last.state;
    cur = last.state.journey;
  }
  const end = last.arrived ? `, arrived at ${j.to}` : last.event ? `, stopped: ${last.event}` : '';
  const summary = `Travel on: ${stretches} stretch${stretches === 1 ? '' : 'es'}, +${formatSpan(hours)}${end}`;
  return { ...last, extra: [summary, ...extra], ...(facts.length ? { facts } : {}) };
}

/** The writer facts for this travel beat, kept on the save for this turn's packet. */
function withBeat(commit: TravelCommit): TravelCommit {
  const facts = commit.facts ?? [];
  if (!facts.length) return commit;
  return { ...commit, state: { ...commit.state, travelBeat: { turn: commit.state.turn ?? 0, facts } } };
}

/**
 * T10AQ-fix / T10RC6 / T10RC6fix2 — on an UNDERWAY stretch, drop stale place CAST from
 * sceneFacts.present and present:true flags. Companions stay. An in-range speakable meeting is
 * seated under its engine-chosen name via presentAuthority.seat (stamps record place to HERE so
 * presentNpcNames / peopleHere / ensureSpokenAnswer share one seat list). SRD 5.2.1 Stabilizing
 * a Creature (DC 10 Wisdom (Medicine)) still needs a present ally — seat writes that presence.
 */
function withQuietRoadCast(commit: TravelCommit): TravelCommit {
  if (!commit.handled) return commit;
  const s = commit.state;
  const j = s.journey;
  if (!j || j.legsDone >= j.legsTotal) return commit;
  const here = (s.currentLocation ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (here !== UNDERWAY_HERE.toLowerCase()) return commit;
  const enc = j.encounter;
  const speakableLive =
    !!enc
    && enc.kind !== 'signs'
    && enc.kind !== 'lair'
    && enc.kind !== 'wildlife'
    && enc.kind !== 'monster'
    && !roadMeetingOver(enc)
    && enc.closedTurn == null;
  const meetingName =
    speakableLive
    && !(typeof enc!.distanceFt === 'number' && enc!.distanceFt > TALKING_RANGE_FT)
      ? ((enc!.name ?? '').trim() || null)
      : null;
  const companionKeys = new Set(
    (s.companions ?? [])
      .map((c) => (c.name ?? '').trim())
      .filter((n) => !!n)
      .map((n) => n.toLowerCase()),
  );
  if (meetingName) companionKeys.add(meetingName.toLowerCase());
  const facts = s.sceneFacts;
  const prevPresent = facts?.present ?? [];
  const nextPresent = prevPresent.filter((n) => companionKeys.has(n.trim().toLowerCase()));
  let memChanged = false;
  const nextMemories = (s.npcMemories ?? []).map((m) => {
    if (companionKeys.has((m.npcName ?? '').trim().toLowerCase())) return m;
    if (m.present !== true) return m;
    memChanged = true;
    return withMemoryPresentFlag(m, false);
  });
  const presentSame =
    nextPresent.length === prevPresent.length && nextPresent.every((p, i) => p === prevPresent[i]);
  if (presentSame && !memChanged && !meetingName) return commit;
  let patched: GameState = {
    ...s,
    ...(memChanged ? { npcMemories: nextMemories } : {}),
  };
  if (meetingName) {
    patched = seat(
      applyPresenceFacts(patched, {
        present: nextPresent,
        crowd: nextPresent.length || meetingName ? (facts?.crowd === 'none' ? 'sparse' : facts?.crowd) : 'none',
        crowdCount: Math.max(nextPresent.length, meetingName ? 1 : 0),
        updatedTurn: patched.turn ?? facts?.updatedTurn ?? 0,
      }),
      meetingName,
    );
    return { ...commit, state: patched };
  }
  if (!facts) {
    patched = applyPresenceFacts(patched, {
      crowd: 'none',
      noise: 'quiet',
      present: nextPresent,
    });
  } else if (
    nextPresent.length === 0
    && (facts.crowd === 'present' || (facts.crowdCount ?? 0) > 0)
  ) {
    patched = applyPresenceFacts(patched, {
      present: nextPresent,
      crowd: 'none',
      crowdCount: 0,
    });
  } else {
    patched = applyPresenceFacts(patched, { present: nextPresent });
  }
  return {
    ...commit,
    state: patched,
  };
}

/**
 * Hubless / story-place Travel toward X — destination from HERE's place.exits or an open
 * registered place. Mirrors sceneAffordances.recordedExitTravelDest without importing it
 * (placeRegistry ↔ travelJourney cycle).
 */
function storyPlaceTravelDest(state: GameState, input: string, here: string): string | null {
  const name = typedPlaceName(state, input);
  if (!name) return null;
  const hereKey = here.toLowerCase();
  if (name.toLowerCase() === hereKey) return null;
  const herePlace = resolvePlace(state.places, here);
  for (const e of herePlace?.exits ?? []) {
    if ((e ?? '').trim().toLowerCase() === name.toLowerCase()) return e.trim();
  }
  const hit = resolvePlace(state.places, name);
  if (!hit || hit.closed || hit.arcStatus === 'closed') return null;
  if (hit.name.toLowerCase() === hereKey) return null;
  return hit.name;
}

/** A typed move that names exactly one of HERE's recorded exits, whatever verb phrase it uses (D-113). */
function typedExitNamed(state: GameState, input: string, here: string): string | null {
  if (parsePlayerIntent(input, state).kind !== 'move') return null;
  // A destination given by name is the whole name: "Saddle Camp" is not the exit also called "the camp".
  const said = typedPlaceName(state, input);
  const named = (resolvePlace(state.places, here)?.exits ?? []).filter((e) => {
    const rec = resolvePlace(state.places, e);
    return [e, ...(rec?.aliases ?? [])].some((n) =>
      hasWholeHubPhrase(input, n) && (!said || hasWholeHubPhrase(n, said) || tidy(n).replace(/^the\s+/i, '').includes(' ')));
  });
  return named.length === 1 ? named[0]!.trim() : null;
}

/** Leaving a mapped place heads to another mapped place, never back into the room you came out of. */
function leaveDestination(state: GameState, here: string): string | null {
  // s82 Root C — the road (or this trip's HERE words) is never a place to leave for.
  const sheet = resolveLeaveSceneDestination(state);
  let dest = sheet && !isTripHere(state, sheet)
    ? sheet
    : resolveLeaveSceneDestination({ ...state, previousLocationSheet: null });
  // OPEN7B — Story RPG bibles with no outdoor hub bank (twin-lanterns etc.): fall back to places[].
  // A Leave chip that cannot move HERE is a refused chip and must not be the only progress path.
  if (!dest || isTripHere(state, dest) || dest.toLowerCase() === here.toLowerCase()) {
    const key = here.toLowerCase();
    for (const p of state.places ?? []) {
      const n = (p.name ?? '').replace(/\s+/g, ' ').trim();
      if (!n || n.toLowerCase() === key) continue;
      if (isRoadLabel(n) || isTripHere(state, n)) continue;
      if (p.closed || p.arcStatus === 'closed') continue;
      dest = n;
      break;
    }
  }
  if (!dest || !endpointFor(state, here).mapped || endpointFor(state, dest).mapped) return dest;
  const hubs = hubsForBibleId(state.campaignBibleId);
  const key = here.toLowerCase();
  return hubs.find((h) => h.name.toLowerCase() !== key && !key.includes(h.name.toLowerCase()))?.name ?? dest;
}

/**
 * T10AG — free text while underway spends a STEP_HOURS slice of the current leg (SRD 5.2.1 Travel
 * Pace / exploration time). Accumulated slices that reach hoursPerLeg complete the leg via stepAlong;
 * the PC is not teleported: the last leg is only ever walked by a travel act.
 * Look/Wait/inspect/read stay still-ahead (bounce rest + drought park must not count as a move).
 * An offered chip is judged by its typed verb, not its label (the status chip's label is the housing's).
 */
function isRoadLoiterPick(state: GameState, raw: string, input: string): boolean {
  const actionId = resolveActionIdFromState(state, raw);
  if (actionId) {
    const verb = verbFromActionId(actionId);
    return verb === 'inspected' || verb === 'waited' || verb === 'read';
  }
  return /^(?:wait|look|listen|rest|scout|survey|scan|inspect)\b/i.test(input);
}

function stillAheadOnRoad(
  state: GameState,
  j: TravelJourney,
  where: string,
  opts?: { slipped?: boolean; fact?: string | null; extra?: string[]; helpState?: GameState },
): TravelCommit {
  return {
    state: { ...(opts?.helpState ?? state), currentLocation: UNDERWAY_HERE, journey: j },
    handled: true,
    arrived: false,
    outcome: opts?.slipped ? 'slipped away' : 'unchanged',
    receipt: `${where}; ${j.to} still ahead${j.encounter ? encounterNote(j) : ''}`,
    ...(opts?.extra?.length ? { extra: opts.extra } : {}),
    ...(opts?.fact ? { facts: [opts.fact] } : {}),
  };
}

function spendExplorationOnRoad(state: GameState, j: TravelJourney): TravelCommit {
  const spent = (j.legHoursSpent ?? 0) + STEP_HOURS;
  // Time passes on the way, but only a travel act takes the last step in.
  if (spent + 1e-9 >= j.hoursPerLeg && j.legsDone + 1 < j.legsTotal) {
    return stepAlong(state, { ...j, legHoursSpent: 0 });
  }
  const journey: TravelJourney = { ...j, legHoursSpent: Math.min(spent, j.hoursPerLeg) };
  const clock = advanceClock({ ...state, currentLocation: UNDERWAY_HERE, journey }, STEP_HOURS);
  const slot = timeOfDayForHour(currentHour(clock.state));
  return {
    state: clock.state,
    handled: true,
    arrived: false,
    outcome: 'unchanged',
    receipt: `Travel: still on the ${j.ground.toLowerCase()} between ${j.from} and ${j.to} (${slot}); +${formatSpan(STEP_HOURS)} on the road; ${j.to} still ahead`,
  };
}

/**
 * Before the writer: an exit from one outdoor place to another.
 * A step arrives this turn; more than a step starts (or advances) the ground between.
 * While underway every other action stays on that ground.
 */
export function commitTravel(state: GameState, raw: string): TravelCommit {
  return withQuietRoadCast(withBeat(commitTravelStep(state, raw)));
}

/** The place a typed trip names, without the reason for going there. */
function typedPlaceName(state: Pick<GameState, 'campaignBibleId' | 'places'>, input: string): string | null {
  const hubs = hubsForBibleId(state.campaignBibleId);
  return typedDestination(input, [
    ...(state.places ?? []).flatMap((p) => [p.name, ...(p.aliases ?? [])]),
    ...hubs.flatMap((h) => [h.name, ...hubAliasLabels(h)]),
  ]);
}

/** A named hub, forgiving a typo in a typed destination ("travel to Lowmarkt"). A recorded place's own name is that place. */
function typedHub(input: string, state: Pick<GameState, 'campaignBibleId' | 'places'>) {
  const hubs = hubsForBibleId(state.campaignBibleId);
  const name = typedPlaceName(state, input);
  const exact = name ? matchHub(hubs, name) : null;
  if (exact || (name && resolvePlace(state.places, name))) return exact;
  const hub = parseTravelDestination(input, state.campaignBibleId);
  if (hub || !name) return hub;
  const hit = fuzzyTypedPhrase(name, hubs.map((h) => h.name));
  return hit ? hubs.find((h) => h.name === hit) ?? null : null;
}

const GOES_THROUGH = /\b(?:enter|(?:go|walk|step|head|pass|climb)(?:\s+back)?\s+(?:in|into|inside|through))\b\s*(?:the\s+)?([\w'’ -]*)/i;
const GATE_HUB = /\b(?:gate|gates|door|doors|entrance|threshold|portal)\b/i;

/** Standing at a gate, entering what it opens on is a move to the place past it: the other place its quest is linked to. */
function throughGate(state: GameState, input: string, here: string | null) {
  const inward = input.match(GOES_THROUGH);
  const hubs = hubsForBibleId(state.campaignBibleId);
  const gate = here ? matchHub(hubs, here) : null;
  if (!inward || !gate || !GATE_HUB.test(gate.name) || staysPut(input)) return null;
  const into = tidy((inward[1] ?? '').replace(/\b(?:through|via|by|showing|with|and)\b[\s\S]*$/i, '')).toLowerCase();
  const gateName = gate.name.toLowerCase();
  const namesTheGate = !into || /^(?:gates?|doors?|entrance|it|there)\b/.test(into) || gateName.includes(into) || into.split(/\s+/).some((word) => word.length >= 4 && gateName.includes(word));
  if (!namesTheGate) return null;
  const past = hubs.filter((hub) => hub.id !== gate.id && hub.linkedQuestIds?.some((id) => gate.linkedQuestIds?.includes(id)));
  return past.length === 1 ? past[0]! : null;
}

/**
 * An offered journey chip by its typed id, or by the `label:<label>` fallback id the engine-chip list
 * mints for it (`choicePipeline.engineChips`: `label:` + the chip's own label, lowercased).
 */
function offeredJourneyChipByActionId(state: GameState, actionId: string): JourneyPadChip | null {
  const id = tidy(actionId);
  if (!id) return null;
  const fallback = id.toLowerCase().startsWith('label:') ? stripMarchWarn(id.slice('label:'.length)).toLowerCase() : null;
  return journeyPadChips(state).find(
    (chip) => chip.actionId === id || (!!fallback && stripMarchWarn(chip.label).toLowerCase() === fallback),
  ) ?? null;
}

function commitTravelStep(state: GameState, raw: string): TravelCommit {
  const pickedJourneyChip = state.journey && isJourneyUnderway(state)
    ? offeredJourneyChipByActionId(state, raw)
    : null;
  const offeredJourneyPick = !!pickedJourneyChip;
  // March warn tails are pad chrome only — commit / destination parse use the bare move.
  const input = stripMarchWarn((raw ?? '').replace(/\s+/g, ' ').trim());
  // q73-DYING: same flag as isDying (roundFight). A death-save turn does not move.
  const ds = state.deathSaves;
  const dying = state.playPhase === 'ended' || (state.engineMode === 'dnd' && !!ds && !ds.dead && !ds.stable) || (state.engineMode === 'dnd' && !!ds?.dead);
  if (dying) {
    const enc = state.journey?.encounter;
    const note = state.journey && enc && (enc.lost || enc.escaped || enc.engaged) ? encounterNote(state.journey) : '';
    if (note) {
      return {
        state,
        handled: true,
        arrived: false,
        outcome: 'blocked',
        receipt: `Travel: still on the road${note}`,
      };
    }
    return unchanged(state);
  }
  if (!input || state.activeEncounter) return unchanged(state);
  if (state.journey && isJourneyUnderway(state)) {
    const origin = journeyOrigin(state) || state.journey.from;
    const j: TravelJourney = origin === state.journey.from ? state.journey : { ...state.journey, from: origin };
    state = j === state.journey ? state : { ...state, journey: j };
    // q74-GATE — pay / name / typed ask clears or fails the lane block before Walk-on blocked.
    const passage = resolveRoadPassage(state, input, pickedJourneyChip?.approach, offeredJourneyPick);
    if (passage) return passage;
    // Asking about a place, or looking toward it, is not walking to it.
    const free = !offeredJourneyPick && !staysPut(input);
    const named = free ? typedHub(input, state) : null;
    const namedTo = named && named.name.toLowerCase() === j.to.toLowerCase();
    const namedFrom = named && named.name.toLowerCase() === j.from.toLowerCase();
    const chip = offeredJourneyPick ? null : travelEngineChip(input);
    // T10PUSH — forced-march triad / confirm (single owner: pushOnChoiceSet).
    // T10COMBO — Travel toward / Travel on while the day is spent must not bypass the triad
    // (namedTo/travel-on used to call stepAlong and could march Exhaustion to SRD level 6).
    const pushSet = pushOnChoiceSet(state);
    const pushIntentRaw = offeredJourneyPick
      ? (pickedJourneyChip?.pushOnIntent ?? null)
      : mapPushOnIntent(input);
    const pushIntent =
      pushIntentRaw
      ?? (pushSet.active && (namedTo || chip === 'travel on') ? 'push on' : null);
    if (pushSet.active && !laneBlocked(j.encounter) && pushIntent) {
      const clearConfirm = (s: GameState): GameState =>
        s.pendingPushOnConfirm ? { ...s, pendingPushOnConfirm: null } : s;
      if (pushIntent === 'cancel') {
        return {
          state: clearConfirm(state),
          handled: true,
          arrived: false,
          outcome: 'unchanged',
          receipt: stillOn(state, j, 'push-on cancelled — nothing applied'),
          facts: ['You stepped back from the forced march. Nothing changed.'],
        };
      }
      if (pushIntent === 'make camp' || pushSet.forceCamp) {
        const camped = makeCamp(clearConfirm(state), j);
        if (pushSet.forceCamp) {
          return {
            ...camped,
            facts: [...(pushSet.facts ?? []), ...(camped.facts ?? [])],
          };
        }
        return camped;
      }
      if (pushIntent === 'turn back') {
        // T10PUSH: retreat without Extended Travel Exhaustion from this choice.
        const beforeEx = state.character.exhaustion ?? 0;
        const back: TravelJourney = {
          ...j,
          from: j.to,
          to: j.from,
          legsDone: j.legsTotal - j.legsDone,
        };
        const out = stepAlong(clearConfirm({ ...state, journey: back }), back, false);
        const restored = {
          ...out.state,
          character: { ...out.state.character, exhaustion: beforeEx },
          playPhase: state.playPhase,
          deathSaves: state.deathSaves,
        };
        return {
          ...out,
          state: restored,
          facts: [
            ...(out.facts ?? []).filter((f) => !/exhaustion|died on the road|breath stops/i.test(f)),
            'You turned back. The forced march did not wear you further.',
          ],
        };
      }
      if (pushIntent === 'push on') {
        // Never one click: open confirm. At exhaustion ≥5, force camp instead.
        if (exhaustionLevel(state.character) >= AUTO_CAMP_EXHAUSTION) {
          const camped = makeCamp(clearConfirm(state), j);
          return {
            ...camped,
            facts: [
              `Exhaustion is at level ${exhaustionLevel(state.character)}; the party must make camp (SRD level 6 is death).`,
              ...(camped.facts ?? []),
            ],
          };
        }
        const confirm = pushOnConfirmFacts(state);
        return {
          state: {
            ...state,
            pendingPushOnConfirm: {
              currentLevel: confirm.currentLevel,
              nextLevel: confirm.nextLevel,
              consequence: confirm.consequence,
            },
          },
          handled: true,
          arrived: false,
          outcome: 'unchanged',
          receipt: stillOn(state, j, 'awaiting push-on confirm'),
          facts: [confirm.consequence],
        };
      }
      if (pushIntent === 'confirm') {
        if (!state.pendingPushOnConfirm) {
          // Confirm without an open step does nothing — free text is not rejected.
          return {
            state,
            handled: true,
            arrived: false,
            outcome: 'unchanged',
            receipt: stillOn(state, j, 'no push-on to confirm'),
            facts: ['There was no forced march waiting to be confirmed.'],
          };
        }
        // Never confirm a push that could reach Exhaustion 6 (death). Level 5 already forced camp above.
        if (state.pendingPushOnConfirm.nextLevel >= EXHAUSTION_DEATH) {
          const camped = makeCamp(clearConfirm(state), j);
          return {
            ...camped,
            facts: [
              `Confirm refused: the next Exhaustion level would be death (SRD 5.2.1 level 6). The party makes camp.`,
              ...(camped.facts ?? []),
            ],
          };
        }
        const pushOnSlot = timeOfDayForHour(currentHour(state));
        const out = stepAlong(clearConfirm(state), j);
        return { ...out, pushOnSlot };
      }
    }
    // Turn back before onward: a "Turn back toward {from}" chip must never step forward
    // when typedHub also resolves (live Turn back still narrated the forward destination).
    // Destinations come from journey typed from/to (and typedHub / action ids), not label grammar.
    const clickId = parseTravelActionId(input);
    const idTargetsOrigin =
      pickedJourneyChip?.journeyKind === 'turn-back'
      || (pickedJourneyChip?.journeyKind === 'push-on' && pickedJourneyChip.pushOnIntent === 'turn back')
      || (clickId?.kind === 'to'
        && (sameTravelPlace(state, clickId.dest, j.from)
          || (!!origin && sameTravelPlace(state, clickId.dest, origin))));
    const idTargetsDest =
      pickedJourneyChip?.journeyKind === 'onward'
      || pickedJourneyChip?.journeyKind === 'travel-on'
      || (pickedJourneyChip?.journeyKind === 'push-on'
        && (pickedJourneyChip.pushOnIntent === 'push on' || pickedJourneyChip.pushOnIntent === 'confirm'))
      || (clickId?.kind === 'to' && sameTravelPlace(state, clickId.dest, j.to));
    const targetsOrigin =
      idTargetsOrigin
      || !!namedFrom
      || (free && !clickId && actionNamesPlace(input, j.from))
      || (free && !clickId && !!origin && actionNamesPlace(input, origin));
    const targetsDest =
      idTargetsDest
      || !!namedTo
      || (free && !clickId && actionNamesPlace(input, j.to));
    // Free-text leave only — never treat exit:Dest:travel action ids as leave-scene.
    if ((!offeredJourneyPick && TURN_BACK.test(input)) || targetsOrigin || (!offeredJourneyPick && !clickId && isLeaveSceneAction(input))) {
      return turnBackAlong(state, j);
    }
    const onward =
      idTargetsDest
      || (!offeredJourneyPick && WALK_ON.test(input))
      || (!offeredJourneyPick && targetsDest)
      || (!offeredJourneyPick && chip === 'travel on')
      || (!offeredJourneyPick && chip === 'push on')
      || (!offeredJourneyPick && /\b(?:force|push|clear|break)\b.{0,32}\b(?:path|way|through|forward|ahead)\b/i.test(input));
    if ((pickedJourneyChip?.journeyKind === 'camp' || (!offeredJourneyPick && chip === 'camp')) && !laneBlocked(j.encounter)) return makeCamp(state, j);
    const pickedJob = pickedJourneyChip?.journeyKind === 'job' ? pickedJourneyChip.job ?? null : null;
    if (pickedJob) return takeJob(state, j, pickedJob);
    if (!offeredJourneyPick && (chip === 'guide' || chip === 'lookout' || chip === 'forager')) return takeJob(state, j, chip);
    if (onward && laneBlocked(j.encounter)) {
      const slot = timeOfDayForHour(currentHour(state));
      return {
        state: { ...state, currentLocation: UNDERWAY_HERE },
        handled: true,
        arrived: false,
        outcome: 'blocked',
        receipt: `Travel: still on the ${j.ground.toLowerCase()} between ${j.from} and ${j.to} (${slot}); the way on is blocked`,
      };
    }
    if (pickedJourneyChip?.journeyKind === 'travel-on' || (!offeredJourneyPick && chip === 'travel on')) return travelOn(state, j);
    if (onward) {
      // Spent-day push is owned above; remaining onward is Walk on / Travel on before the day is spent.
      const pushOnSlot = !offeredJourneyPick && chip === 'push on' ? timeOfDayForHour(currentHour(state)) : undefined;
      const out = stepAlong(state, j);
      return pushOnSlot ? { ...out, pushOnSlot } : out;
    }
    if (clickId?.kind === 'to') {
      const road = `the ${j.ground.toLowerCase()} between ${j.from} and ${j.to}`;
      return goTo({ ...state, journey: null }, j.from, travelDisplayName(state, clickId.dest), road);
    }
    if (named) {
      const road = `the ${j.ground.toLowerCase()} between ${j.from} and ${j.to}`;
      return goTo({ ...state, journey: null }, j.from, named.name, road);
    }
    const slot = timeOfDayForHour(currentHour(state));
    const where = `Travel: still on the ${j.ground.toLowerCase()} between ${j.from} and ${j.to} (${slot})`;
    // The fight engine already settled a fight this turn (a faced meeting rolls before travel): no second fight.
    const settledThisTurn = state.arcDirector?.lastEncounterClearedTurn === state.turn;
    const offeredMeetingFight =
      pickedJourneyChip?.journeyKind === 'meeting'
      && meetingApproachOpensFight(pickedJourneyChip.approach);
    // Quiet stretch: encounter is null — never call facesFight/fightPad without a meeting.
    const encounter = j.encounter;
    const freeTypedFight = !offeredJourneyPick && !!encounter && facesFight(input, encounter);
    if (encounter && !settledThisTurn && (offeredMeetingFight || freeTypedFight) && engineAllowsCombat(state)) {
      const foe = liveRoadFoe(state, encounter);
      const journey: TravelJourney = { ...j, encounter: { ...encounter, engaged: true } };
      const what = encounter.kind === 'camp' ? 'mini-boss' : encounter.rare ? 'rare spawn' : 'foe';
      return {
        state: { ...state, currentLocation: UNDERWAY_HERE, journey, activeEncounter: foe },
        handled: true,
        arrived: false,
        outcome: 'fight opened',
        receipt: `${where}; fight: ${foe.name}, ${what} (level ${foe.level}, ${foe.maxHp} HP)`,
      };
    }
    // CR-1 — sneak into a placed camp and rob the stash (SK-3 → LK-1 lock → LK-1 alarm). No "raid" chip.
    if (
      j.encounter?.kind === 'camp'
      && j.encounter.camp?.placeId
      && (
        pickedJourneyChip?.approach === 'sneak'
        || (!offeredJourneyPick && meetingMoveBase(input).toLowerCase() === SNEAK_CAMP_PAD.label.toLowerCase())
      )
    ) {
      let place: import('./types').PlaceRecord | undefined;
      const places = state.places ?? [];
      for (let pi = 0; pi < places.length; pi++) {
        if (places[pi]!.id === j.encounter!.camp!.placeId) {
          place = places[pi];
          break;
        }
      }
      if (place?.roadCamp && place.dungeonCard) {
        const rob = resolveCampRob(state, place);
        if (rob) {
          let next = rob.state;
          if (rob.outcome === 'robbed') next = recordCampOutcome(next, place.id, 'robbed');
          const journey: TravelJourney = {
            ...j,
            encounter: rob.wake
              ? { ...j.encounter, engaged: true }
              : rob.outcome === 'robbed'
                ? { ...j.encounter, escaped: true, escapedTurn: state.turn, closedTurn: state.turn }
                : j.encounter,
          };
          const foe = rob.wake && engineAllowsCombat(state) ? liveRoadFoe(next, journey.encounter!) : null;
          return {
            state: {
              ...next,
              currentLocation: UNDERWAY_HERE,
              journey,
              ...(foe ? { activeEncounter: foe } : {}),
            },
            handled: true,
            arrived: false,
            outcome: foe ? 'fight opened' : rob.outcome === 'robbed' ? 'slipped away' : 'unchanged',
            receipt: foe
              ? `${where}; camp woke — fight: ${foe.name} (level ${foe.level}, ${foe.maxHp} HP)`
              : `${where}; ${rob.receipts[rob.receipts.length - 1] ?? 'camp rob'}`,
            extra: rob.receipts,
            facts: rob.outcome === 'robbed'
              ? [`You slipped the camp stash at ${place.name}.`]
              : rob.wake
                ? [`The camp at ${place.name} woke as you tried to rob it.`]
                : undefined,
          };
        }
      }
    }
    const answered = j.encounter
      ? answersMeeting(j.encounter, input, state.turn, j.terrain, state.engineMode, pickedJourneyChip?.approach)
      : null;
    const help = answered?.engaged && answered.kind === 'plea' ? helpPlea(state, answered) : null;
    const helped = answered ? { ...j, encounter: help?.encounter ?? answered } : j;
    const slipped = !help && !!helped.encounter?.escaped && helped.encounter.escapedTurn === state.turn;
    const fact = help?.fact ?? (slipped && answered?.kind === 'wildlife' ? 'You gave the animal room, and it went its own way.' : null);
    // Live / just-closed road meeting: keep the encounter receipt path (chance meeting / got away /
    // lost fight / dealt with). Never auto-spend the leg past an open meeting or fight outcome.
    if (answered || help || helped.encounter) {
      return stillAheadOnRoad(state, helped, where, {
        slipped,
        fact,
        extra: help?.extra,
        helpState: help?.state,
      });
    }
    // Look/Wait on a quiet stretch still spends the leg. A loiter must not park the trip forever.
    if (isRoadLoiterPick(state, raw, input) && (j.encounter || laneBlocked(j.encounter))) {
      return stillAheadOnRoad(state, j, where);
    }
    // T10AG — typed free text on a quiet stretch spends exploration time (SRD 5.2.1 Travel Pace).
    // Walk on still advances one full leg; arrival needs legsDone.
    return spendExplorationOnRoad(state, j);
  }
  const parkedOnRoad = isRoadLabel(state.currentLocation);
  const here = parkedOnRoad ? journeyOrigin(state) : travelHerePlace(state);
  // Un-nest Parent — Hub so the next Travel does not stay stuck on a street nest (fixW).
  const nestFixed =
    !parkedOnRoad
    && here
    && tidy(state.currentLocation).toLowerCase() !== here.toLowerCase()
    && HERE_NEST.test(tidy(state.currentLocation))
      ? { ...state, currentLocation: here, journey: null }
      : state;
  const clickId = parseTravelActionId(input);
  const idDest = clickId?.kind === 'to' ? clickId.dest : null;
  const hubs = hubsForBibleId(nestFixed.campaignBibleId);
  const typed = idDest ? null : throughGate(nestFixed, input, here) ?? typedHub(input, nestFixed);
  const namedExit = !idDest && !typed && here && !parkedOnRoad ? typedExitNamed(nestFixed, input, here) : null;
  const hub = idDest ? matchHub(hubs, idDest) : typed ?? (namedExit ? matchHub(hubs, namedExit) : null);
  // FORDCAMP sibling — hubless story-place exits (Village Moot from Overgrown Station) are on the
  // place record, not the hub bank. Resolve them before within-place spots so Travel toward X moves.
  const placeDest = !hub && !idDest && here
    ? storyPlaceTravelDest(nestFixed, input, here) ?? namedExit
    : null;
  // OPEN9 — typed dest label even when storyPlaceTravelDest nulls same-place (so already-here answers).
  const typedDestLabel = idDest ?? typedPlaceName(nestFixed, input);
  const spot =
    !hub && !placeDest && !idDest && here && !parkedOnRoad
      ? withinPlaceSpot(input, nestFixed.sceneFacts?.lastBeat ?? '')
      : null;
  if (spot) return moveWithinPlace(nestFixed, input, spot);
  // Free-text leave only — exit:Dest:travel is a travel id, not leave-the-scene.
  const dest =
    hub?.name
    ?? idDest
    ?? placeDest
    ?? (!clickId && isLeaveSceneAction(input) ? leaveDestination(nestFixed, here) : null);
  if (parkedOnRoad && dest && here && sameTravelPlace(nestFixed, dest, here)) {
    return arrive(nestFixed, dest, STEP_HOURS, here);
  }
  // OPEN9 — stale Travel-to-HERE: engine answers deterministically (no writer cue to ignore).
  // Same place by hub/place id only — substring includes() left Travel stuck on nested HERE.
  const alreadyCandidate = dest || typedDestLabel;
  const destIsHere = !!alreadyCandidate && !!here && sameTravelPlace(nestFixed, alreadyCandidate, here);
  if (alreadyCandidate && destIsHere) {
    const cleared = nestFixed.journey ? { ...nestFixed, journey: null } : nestFixed;
    return {
      state: cleared,
      handled: true,
      arrived: false,
      outcome: 'unchanged',
      receipt: `Travel: already at ${here || alreadyCandidate}`,
      facts: [`You are already at ${here || alreadyCandidate}. Nothing to travel toward.`],
    };
  }
  if (!dest || !isPlaceOpenForExit(nestFixed, dest)) {
    return unchanged(nestFixed.journey ? { ...nestFixed, journey: null } : nestFixed);
  }
  const barred = barredExitBlocksTravel(nestFixed, dest);
  if (barred) {
    return {
      state: nestFixed,
      handled: true,
      arrived: false,
      outcome: 'blocked',
      receipt: `Travel: ${barred} is barred. You cannot pass through it.`,
      facts: [`${barred} is barred. The way through it is closed.`],
    };
  }
  const moved = goTo({ ...nestFixed, journey: null }, here, dest);
  const facts = moved.state.sceneFacts;
  return moved.handled && facts?.hereSpot
    ? { ...moved, state: { ...moved.state, sceneFacts: { ...facts, hereSpot: undefined } } }
    : moved;
}

/** A move that stays in this place: a new spot on sceneFacts, people walked away from leave the player's side, HERE unchanged. */
function moveWithinPlace(state: GameState, input: string, spot: string): TravelCommit {
  const here = (state.currentLocation ?? '').replace(/\s+/g, ' ').trim();
  const people = presentNpcRecords(
    state.sceneFacts ? { ...state, sceneFacts: { ...state.sceneFacts, hereSpot: undefined } } : state
  ).map((r) => r.npcName);
  const hereSpot = buildHereSpot(state, input, spot, people);
  const base = state.sceneFacts ?? emptyPresenceFacts(state.turn ?? 0);
  // T10AN — out of talking range is hereSpot.awayFrom, not absence. Keep present[] so
  // place/snapshot text still names who is in the room (talk chips filter via isOutOfTalkingRange).
  const stillHere = Array.from(
    new Set([...(base.present ?? []), ...hereSpot.awayFrom, ...hereSpot.nearby].map((n) => n.trim()).filter(Boolean))
  );
  const out = hereSpot.awayFrom.length ? `; out of talking range: ${hereSpot.awayFrom.join(', ')}` : '';
  return {
    state: applyPresenceFacts(
      { ...state, journey: null },
      {
        present: stillHere,
        crowd: stillHere.length ? (base.crowd === 'none' ? 'present' : base.crowd) : base.crowd,
        hereSpot,
      }
    ),
    handled: true,
    arrived: false,
    outcome: 'unchanged',
    receipt: `Moved within ${here}: now on ${spot}${out}`,
  };
}

/** After the writer: the clock owns time of day on a travel turn (prose cannot rewind it). */
export function pinClockTimeOfDay<F extends { timeOfDay?: TimeOfDay } | undefined>(
  facts: F,
  state: Pick<GameState, 'worldHour'>
): F {
  if (!facts || typeof state.worldHour !== 'number') return facts;
  return { ...facts, timeOfDay: timeOfDayForHour(state.worldHour) };
}

/** Ground chips replace the pad while underway (a live fight keeps its own pads; a parked one does not). */
export function withJourneyPads(state: GameState, choices: string[]): string[] {
  if (!isJourneyUnderway(state)) return withMarchWarnPads(state, choices);
  if (state.activeEncounter) return choices;
  return journeyPads(state);
}
