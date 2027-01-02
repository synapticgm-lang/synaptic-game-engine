import type { GameState, SceneFacts } from './types.ts';
import { applyFactLocks } from './factLocks.ts';
import { applySearchContinuityToFacts } from './searchContinuity.ts';
import { harvestCrowdIntoSceneFacts } from './crowdAuthority.ts';
import { harvestHookIntoSceneFacts } from './hookLock.ts';
import { filterChromeFromPresent, isEmptyRoomPersonSlot } from './chromeAuthority.ts';
import { harvestCameraIntoSceneFacts } from './travelAuthority.ts';
import {
  clearVignetteOnHubLeave,
  harvestVignetteIntoSceneFacts,
} from './vignetteLock.ts';
import { matchHub, hubsForBibleId } from './outdoorHubs.ts';
import { applyCardCrowdToFacts, buildSnapshotGist } from './openingPointerCard.ts';
import { applyFollowersToHereSpot, hereSpotAt, hereSpotOccupants } from './hereSpot.ts';
import { presenceFactsPatch } from './presentAuthority.ts';
import { isJourneyUnderway, isRoadLabel } from './travelJourney.ts';
import { UNDERWAY_HERE } from './locationName.ts';
import { isSystemWindowLabel } from './chromeAuthority.ts';
import { lockOpeningPhysicalFacts, preservePhysicalFacts } from './scenePhysical.ts';
import { proseSaysEmpty } from './chipRules.ts';
import { mentionsName } from './scenePresence.ts';

function propLabel(prop: string | { label?: string }): string {
  return (typeof prop === 'string' ? prop : prop.label ?? '').trim();
}

/** Articles do not make a different place. "The Stone Doors…" is the same landmark as "Stone Doors…". */
function placeKey(name: string): string {
  return name.trim().toLowerCase().replace(/^(?:the|a|an)\s+/, '');
}

function onRoadLeg(state: GameState): boolean {
  const here = (state.currentLocation ?? '').trim();
  return isJourneyUnderway(state) || here.toLowerCase() === UNDERWAY_HERE.toLowerCase() || isRoadLabel(here);
}

/** A name that belongs to another place is not a feature of the place the player is in. */
export function placeBoundNameHere(state: GameState, name: string): boolean {
  const key = placeKey(name);
  if (!key) return false;
  if (isSystemWindowLabel(name)) return true;
  if (onRoadLeg(state)) return false;
  const here = placeKey(state.currentLocation ?? '');
  const owner = placeKey(state.sceneFacts?.propsPlace ?? '');
  if (owner && here && owner !== here) return false;
  const places = state.places ?? [];
  for (const place of places) {
    const placeName = placeKey(place.name ?? '');
    if (!placeName || placeName === here) continue;
    // A name that is, or contains, another place stays with that place even if it was copied onto this one.
    if (key === placeName || (placeName.length >= 8 && key.includes(placeName))) return false;
    const parked = [...(place.props ?? []), ...(place.roomProps ?? [])].map(propLabel).filter(Boolean).map(placeKey);
    if (parked.includes(key) && placeKey(state.currentLocation ?? '') !== placeName) return false;
  }
  return true;
}

/**
 * Props and landmark names belong to the settled place that holds them.
 * A road leg carries none of the place just left, and a prop that names another place is not here.
 * The article on a landmark does not make it a different name.
 */
export function propsHere(state: GameState): string[] {
  return (state.sceneFacts?.props ?? []).filter((prop) => isSystemWindowLabel(prop) || placeBoundNameHere(state, prop));
}

/** Arrival/presence crowd words — not the empty-room claim (that is proseSaysEmpty / placeSaysEmpty). */
const CROWD =
  /\b(people|crowd|bystanders?|passers?[- ]?by|someone nearby|shouting|scream(?:ing)?|yelling)\b/i;
const SHOUTING = /\b(shout(?:ing)?|scream(?:ing)?|yell(?:ing)?|panic|crying out)\b/i;
const QUIET = /\b(silent|silence|quiet|stillness|hushed)\b/i;
const PANEL = /\b(blue panel|system panel|blue screen)\b/i;
const DIALOGUE = /"[^"]{3,}"|<\s*dialogue\b/i;
/** Narrated time that actually clears a crowd — not "hours ago" on turn one. */
const TIME_PASSED = /\b(after (?:a |the )?crowd (?:left|fled|scattered)|street (?:cleared|emptied)|crowd (?:thins|disperses|moves on)|(?:was|were) not always (?:so|this way|empty)|festival (?:is |has )?(?:over|ended|concluded)|(?:once|earlier) (?:there (?:was|were)|crowded))\b/i;
/** Calm / safety claims that ignore a live combat or danger tension. */
const LIVE_DANGER_RESET =
  /\b((?:the )?(?:danger|threat) (?:is gone|has passed|passes|fades|lifts)|calm (?:settles|returns)|(?:everyone|everybody) smiles|the room is safe(?: now)?)\b/i;

// Pack 12 Extended Pattern Detection
const TIME_DAWN = /\b(dawn|daybreak|first light|sunrise begins)\b/i;
const TIME_MORNING = /\b(morning|sunrise|early (?:day|light)|a\.?m\.?)\b/i;
const TIME_MIDDAY = /\b(midday|noon|mid-day|high sun)\b/i;
const TIME_AFTERNOON = /\b(afternoon|p\.?m\.?(?! 1[01]| [89]))\b/i;
const TIME_DUSK = /\b(dusk|twilight|fading light)\b/i;
const TIME_EVENING = /\b(evening|sundown|sunset)\b/i;
const TIME_NIGHT = /\b(night(?:fall)?|darkness|moon(?:light)?|stars|midnight)\b/i;

const WEATHER_RAIN = /\b(rain(?:ing)?|drizzle|downpour)\b/i;
const WEATHER_STORM = /\b(storm(?:ing)?|thunder|lightning|gale)\b/i;
const WEATHER_SNOW = /\b(snow(?:ing)?|blizzard|frost|ice)\b/i;
const WEATHER_FOG = /\b(fog(?:gy)?|mist(?:y)?|haze)\b/i;
const WEATHER_CLOUDY = /\b(cloud(?:y|s)?|overcast|grey sky)\b/i;
const WEATHER_CLEAR = /\b(clear|sunny|bright|blue sky)\b/i;

/** Combat while an encounter is live; a won or left fight clears it. Prose words never set the mood. */
export function engineTension(
  state: Pick<GameState, 'activeEncounter'>,
  current: SceneFacts['tension']
): SceneFacts['tension'] {
  const enc = state.activeEncounter;
  if (enc && !(typeof enc.hp === 'number' && enc.hp <= 0)) return 'combat';
  return current === 'combat' ? 'unknown' : current;
}

/**
 * Is there a crowd around the player? On the road the journey owns who is there: the stretch's own
 * meeting is a person, never a crowd, so a place's crowd does not follow the player onto the road.
 */
export function crowdHere(state: Pick<GameState, 'sceneFacts' | 'journey'>): boolean {
  if (isJourneyUnderway(state)) return false;
  const f = state.sceneFacts;
  return f?.crowd === 'present' || f?.crowd === 'sparse' || (f?.crowdCount ?? 0) > 0;
}

/** Prose on the road never seats a crowd; the next place locks its own headcount. */
function roadCrowd(state: Pick<GameState, 'journey'>, facts: SceneFacts): SceneFacts {
  if (!isJourneyUnderway(state)) return facts;
  return presenceFactsPatch(facts, {
    crowd: 'none',
    crowdCount: undefined,
    present: (facts.present ?? []).filter((p) => !/^bystanders?$/i.test(p)),
  });
}

export function emptySceneFacts(turn = 0): SceneFacts {
  return {
    crowd: 'unknown',
    noise: 'unknown',
    present: [],
    props: [],
    lastBeat: '',
    updatedTurn: turn,
    timeOfDay: 'unknown',
    weather: 'unknown',
    indoor: undefined,
    tension: 'unknown',
  };
}

export function extractSceneFacts(narrative: string, prev?: SceneFacts, turn = 0): SceneFacts {
  const text = narrative.replace(/<system>[\s\S]*?<\/system>/gi, ' ');
  // T10AI — same empty signal as chip legality / gate (placeSaysEmpty), not a second word maze.
  // Empty wins over a leftover "crowd" noun ("ask the crowd" when the lane held nobody).
  // Full departure (crowdDepartedByRecord) only when no prior present name is still seated —
  // "no one else" keeps Wren; "held nobody" with nobody named writes the empty record.
  const emptied = proseSaysEmpty(text);
  const crowdPresent = CROWD.test(text) && !emptied;

  const present = new Set(prev?.present ?? []);
  // T10AN — people the here-spot still holds at this place (incl. out of talking range) stay on the ledger.
  for (const n of hereSpotOccupants({ sceneFacts: prev, currentLocation: prev?.hereSpot?.place })) {
    if (n) present.add(n);
  }
  // T10X — filler bystanders only when no ledger cast/group is already present (else writer reacts at invent).
  const hasLedgerPeople = [...present].some(
    (p) => p && !/^(bystanders?|handlers?|onlookers?|watchers?|crowd|people|voices)$/i.test(p.trim()),
  );
  if (crowdPresent && !hasLedgerPeople) present.add('bystanders');
  if (hasLedgerPeople) present.delete('bystanders');
  let departed = false;
  if (emptied) {
    // T10Q5R — empty prose mentioning "Nobody" must not keep a placeholder seat of that name.
    const seated = [...present].filter((p) => p && !isEmptyRoomPersonSlot(p) && mentionsName(text, p));
    // T10AN — hereSpot occupants (away or nearby) are still in the room; silence ≠ departure.
    const spotPeople = [
      ...(prev?.hereSpot?.awayFrom ?? []),
      ...(prev?.hereSpot?.nearby ?? []),
    ].map((n) => n.trim()).filter((n) => n && !isEmptyRoomPersonSlot(n));
    present.clear();
    for (const p of seated) present.add(p);
    for (const p of spotPeople) present.add(p);
    departed = present.size === 0 && spotPeople.length === 0;
  }

  let crowd: SceneFacts['crowd'] = prev?.crowd ?? 'unknown';
  if (departed) crowd = 'none';
  else if (crowdPresent) crowd = 'present';
  if (crowd === 'none' || hasLedgerPeople || present.size > 0) present.delete('bystanders');

  // Noise, indoor and tension are the engine's (opening card, move, place, encounter); prose only copies them.
  let noise: SceneFacts['noise'] = prev?.noise ?? 'unknown';
  if (crowd === 'present' && noise === 'unknown') noise = 'voices';

  // Props come from engine records (the opening card, loot, dungeon rooms), never from prose words.
  const props = new Set(prev?.props ?? []);

  // Pack 12 Extended Extraction
  let timeOfDay: SceneFacts['timeOfDay'] = prev?.timeOfDay ?? 'unknown';
  if (TIME_DAWN.test(text)) timeOfDay = 'dawn';
  else if (TIME_MORNING.test(text)) timeOfDay = 'morning';
  else if (TIME_MIDDAY.test(text)) timeOfDay = 'midday';
  else if (TIME_AFTERNOON.test(text)) timeOfDay = 'afternoon';
  else if (TIME_DUSK.test(text)) timeOfDay = 'dusk';
  else if (TIME_EVENING.test(text)) timeOfDay = 'evening';
  else if (TIME_NIGHT.test(text)) timeOfDay = 'night';

  let weather: SceneFacts['weather'] = prev?.weather ?? 'unknown';
  const cleared = /\b(?:rain|storm|drizzle) (?:had |has )?stopped\b|\bskies cleared\b|\brain stopped\b/i.test(text);
  // Locked opening / engine weather is not rewritten by later prose (dust after rain, dry wall after mud).
  // A committed clear is a weather change and stays locked as the new fact.
  if (prev?.physicalLocked && cleared) {
    weather = /\b(?:overcast|cloud)/i.test(text) ? 'cloudy' : 'clear';
  } else if (!prev?.physicalLocked) {
    // Code owns rain and storm. Prose never promotes a sky into rain or storm.
    if (WEATHER_SNOW.test(text)) weather = 'snow';
    else if (WEATHER_FOG.test(text)) weather = 'fog';
    else if (WEATHER_CLOUDY.test(text)) weather = 'cloudy';
    else if (WEATHER_CLEAR.test(text)) weather = 'clear';
    else if ((!prev?.weather || prev.weather === 'unknown') && (WEATHER_STORM.test(text) || WEATHER_RAIN.test(text))) weather = 'clear';
  }

  const indoor: boolean | undefined = prev?.indoor;
  const tension: SceneFacts['tension'] = prev?.tension ?? 'unknown';

  const lastBeat = [
    crowd === 'present' ? 'people are present' : crowd === 'none' ? 'street empty' : '',
    noise === 'shouting' ? 'people are shouting' : noise === 'quiet' ? 'it is quiet' : '',
    PANEL.test(text) ? 'System panel is visible' : '',
    timeOfDay && timeOfDay !== 'unknown' ? `${timeOfDay}` : '',
    indoor !== undefined ? (indoor ? 'indoors' : 'outdoors') : '',
  ].filter(Boolean).join('; ');

  return {
    crowd,
    noise,
    present: filterChromeFromPresent([...present]),
    props: [...props],
    lastBeat: lastBeat || prev?.lastBeat || '',
    updatedTurn: turn,
    timeOfDay,
    weather,
    indoor,
    tension,
    // T10AI — full departure unlocks headcount; seated "no one else" keeps the lock.
    crowdCount: departed ? undefined : prev?.crowdCount,
    hookLock: prev?.hookLock,
    cameraLock: prev?.cameraLock,
    lastPlayerIntent: prev?.lastPlayerIntent,
    hereSpot: prev?.hereSpot,
    inspectStreak: prev?.inspectStreak,
    waitStreak: prev?.waitStreak,
    loiterHere: prev?.loiterHere,
    lastKill: prev?.lastKill,
    pendingSpawnPreface: prev?.pendingSpawnPreface,
    pendingEncounter: prev?.pendingEncounter,
    engineRecoveryStreak: prev?.engineRecoveryStreak,
    openVignette: prev?.openVignette,
    lastSnapshotGist: prev?.lastSnapshotGist,
    givenAway: prev?.givenAway,
    resolvedCrises: prev?.resolvedCrises,
    worldTags: prev?.worldTags,
    propsPlace: prev?.propsPlace,
    lastAddressee: prev?.lastAddressee,
    ground: prev?.ground,
    terrainConstraints: prev?.terrainConstraints,
    exitAccess: prev?.exitAccess,
    physicalLocked: prev?.physicalLocked,
    roadProvenance: prev?.roadProvenance,
  };
}

export function mergeSceneFacts(prev: SceneFacts | undefined, next: SceneFacts): SceneFacts {
  if (!prev) return next;
  const asList = (v: unknown): string[] =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  const prevPresent = asList(prev.present);
  const nextPresent = asList(next.present);
  const prevProps = asList(prev.props);
  const nextProps = asList(next.props);
  // T10AI — crowd none is a departure: do not union stale faces back onto an empty beat.
  const crowd = next.crowd !== 'unknown' ? next.crowd : prev.crowd;
  const present =
    crowd === 'none'
      ? filterChromeFromPresent(nextPresent)
      : filterChromeFromPresent(Array.from(new Set([...prevPresent, ...nextPresent])));
  return {
    crowd,
    noise: next.noise !== 'unknown' ? next.noise : prev.noise,
    present,
    props: (prev.propsPlace ?? '') !== (next.propsPlace ?? '') && (prev.propsPlace || next.propsPlace)
      ? [...nextProps]
      : Array.from(new Set([...prevProps, ...nextProps])),
    lastBeat: next.lastBeat || prev.lastBeat,
    updatedTurn: next.updatedTurn,
    timeOfDay: next.timeOfDay !== 'unknown' ? next.timeOfDay : prev.timeOfDay,
    weather: prev.physicalLocked && prev.weather && prev.weather !== 'unknown' && next.weather === 'rain' && prev.weather !== 'rain'
      ? prev.weather
      : next.weather !== 'unknown' ? next.weather : prev.weather,
    indoor: next.indoor !== undefined ? next.indoor : prev.indoor,
    tension: next.tension !== 'unknown' ? next.tension : prev.tension,
    searchedEmpty: Array.from(new Set([...asList(prev.searchedEmpty), ...asList(next.searchedEmpty)])),
    emptyContainers: Array.from(new Set([...asList(prev.emptyContainers), ...asList(next.emptyContainers)])),
    crowdCount: crowd === 'none' ? next.crowdCount : next.crowdCount ?? prev.crowdCount,
    hookLock: next.hookLock ?? prev.hookLock,
    cameraLock: next.cameraLock ?? prev.cameraLock,
    lastPlayerIntent: next.lastPlayerIntent ?? prev.lastPlayerIntent,
    hereSpot: next.hereSpot ?? prev.hereSpot,
    inspectStreak: next.inspectStreak !== undefined ? next.inspectStreak : prev.inspectStreak,
    waitStreak: next.waitStreak !== undefined ? next.waitStreak : prev.waitStreak,
    loiterHere: next.loiterHere !== undefined ? next.loiterHere : prev.loiterHere,
    lastKill: next.lastKill ?? prev.lastKill,
    pendingSpawnPreface:
      next.pendingSpawnPreface !== undefined
        ? next.pendingSpawnPreface
        : prev.pendingSpawnPreface,
    pendingEncounter:
      next.pendingEncounter !== undefined ? next.pendingEncounter : prev.pendingEncounter,
    engineRecoveryStreak:
      next.engineRecoveryStreak !== undefined
        ? next.engineRecoveryStreak
        : prev.engineRecoveryStreak,
    openVignette: next.openVignette ?? prev.openVignette,
    lastSnapshotGist: next.lastSnapshotGist ?? prev.lastSnapshotGist,
    givenAway: Array.from(new Set([...asList(prev.givenAway), ...asList(next.givenAway)])),
    resolvedCrises: Array.from(new Set([...asList(prev.resolvedCrises), ...asList(next.resolvedCrises)])),
    worldTags: Array.from(new Set([...asList(prev.worldTags), ...asList(next.worldTags)])),
    propsPlace: next.propsPlace ?? prev.propsPlace,
    lastAddressee: next.lastAddressee ?? prev.lastAddressee,
    ground: next.ground ?? prev.ground,
    terrainConstraints: next.terrainConstraints ?? prev.terrainConstraints,
    exitAccess: next.exitAccess ?? prev.exitAccess,
    physicalLocked: next.physicalLocked ?? prev.physicalLocked,
    roadProvenance: next.roadProvenance ?? prev.roadProvenance,
  };
}

/**
 * System panel chrome is a LitRPG prop only, and only with no frozen housing. Other modes and every
 * housed system never carry it in HERE props or the beat.
 */
export function stripModeChromeProps(
  state: Pick<GameState, 'engineMode' | 'systemHousing'>,
  facts: SceneFacts
): SceneFacts {
  if (state.engineMode === 'litrpg' && !state.systemHousing) return facts;
  const props = facts.props ?? [];
  const beat = facts.lastBeat ?? '';
  const housedBeat = !!state.systemHousing && /system panel/i.test(beat);
  if (!props.some((p) => PANEL.test(p)) && !housedBeat) return facts;
  return {
    ...facts,
    props: props.filter((p) => !PANEL.test(p)),
    ...(housedBeat
      ? { lastBeat: beat.replace(/\.$/, '').split(';').map((s) => s.trim()).filter((s) => s && !/system panel/i.test(s)).join('; ') }
      : {}),
  };
}

export function seedOpeningSceneFacts(state: GameState): SceneFacts {
  return lockOpeningPhysicalFacts(state, stripModeChromeProps(state, seedOpeningSceneFactsRaw(state)));
}

function seedOpeningSceneFactsRaw(state: GameState): SceneFacts {
  const hookLock = state.sceneFacts?.hookLock ?? state.openingEstablishment?.hookLock;
  const integration = /system integration|every human on earth|integration protocol/i.test(
    state.campaignPremise ?? ''
  );
  if (integration) {
    return applyCardCrowdToFacts(state, {
      crowd: 'present',
      noise: 'shouting',
      present: ['bystanders'],
      props: ['blue panel', 'cracked street'],
      lastBeat: 'Crowd on the street, shouting; System panel at eye level.',
      updatedTurn: state.turn,
      timeOfDay: 'morning',
      weather: 'clear',
      indoor: false,
      tension: 'tense',
      hookLock,
      crowdCount: 5,
    });
  }

  const alone = state.openingEstablishment?.aloneArrival === true;
  const seeded = applyCardCrowdToFacts(state, {
    crowd: alone ? 'none' : 'present',
    noise: alone ? 'quiet' : 'voices',
    present: [],
    props: ['blue panel'],
    lastBeat: alone ? 'The room is empty of other people.' : 'Scene not yet numbered.',
    updatedTurn: state.turn,
    timeOfDay: 'unknown',
    weather: 'unknown',
    indoor: undefined,
    tension: 'tense',
    hookLock,
    crowdCount: alone ? 0 : undefined,
  });
  if (!alone) return seeded;

  const extracted = extractSceneFacts(
    state.log.filter((e) => e.role === 'gm').slice(-1)[0]?.content ?? '',
    state.sceneFacts,
    state.turn
  );
  return applyCardCrowdToFacts(
    state,
    presenceFactsPatch(extracted, {
      hookLock: extracted.hookLock ?? hookLock,
      crowd: 'none',
      crowdCount: 0,
      present: [],
    })
  );
}

/** True when new prose wipes a bound crowd/noise without time passing. */
export function detectSceneContradiction(prev: SceneFacts | undefined, narrative: string): string | null {
  if (!prev) return null;
  if (TIME_PASSED.test(narrative)) return null;
  // T10AI — honest empty (shared placeSaysEmpty) is a departure beat, not a contradiction.
  if (proseSaysEmpty(narrative)) return null;
  if (prev.noise === 'shouting' && QUIET.test(narrative) && SHOUTING.test(narrative)) {
    return 'Prose claims silence while people are still shouting.';
  }
  if ((prev.tension === 'combat' || prev.tension === 'danger') && LIVE_DANGER_RESET.test(narrative)) {
    return 'Prose resets live danger or tension while the threat is still in the room.';
  }
  return null;
}

export function rewriteContinuityBreak(
  state: GameState,
  playerAction: string,
  brokenNarrative: string
): string {
  const next = applyFactLocks(state, brokenNarrative, playerAction);
  if (!detectSceneContradiction(state.sceneFacts, next)) return next;
  const beat = (state.sceneFacts?.lastBeat ?? '').trim();
  if (!beat) return next;
  const needle = beat.slice(0, Math.min(24, beat.length)).toLowerCase();
  if (needle && next.toLowerCase().includes(needle)) return next;
  const clause = /[.!?]$/.test(beat) ? beat : `${beat}.`;
  return `${next} ${clause}`.replace(/\s+/g, ' ').trim();
}

export function applyCommittedNarrative(
  state: GameState,
  narrative: string,
  turn: number,
  playerInput?: string
): SceneFacts {
  const read = extractSceneFacts(narrative, state.sceneFacts, turn);
  // When the clock runs (`travelJourney.advanceClock`), it owns time of day; prose words only copy it.
  const extracted =
    typeof state.worldHour === 'number' ? { ...read, timeOfDay: state.sceneFacts?.timeOfDay ?? read.timeOfDay } : read;
  let merged: SceneFacts;
  const crowdWasHere =
    state.sceneFacts?.crowd === 'present' || state.sceneFacts?.crowd === 'sparse';
  // T10AI — engine-recorded departure (crowd none after extract) is the leave beat:
  // do not restore old crowd. TIME_PASSED still unlocks. Empty prose alone with seated
  // names does not set crowd none, so restore does not fire for "no one else".
  if (
    crowdWasHere
    && extracted.crowd === 'none'
    && !TIME_PASSED.test(narrative)
    && !proseSaysEmpty(narrative)
  ) {
    merged = {
      ...mergeSceneFacts(state.sceneFacts, extracted),
      crowd: state.sceneFacts!.crowd,
      noise: state.sceneFacts!.noise === 'shouting' ? 'shouting' : extracted.noise,
      lastBeat: state.sceneFacts!.lastBeat,
      updatedTurn: turn,
      crowdCount: state.sceneFacts!.crowdCount,
    };
  } else {
    merged = mergeSceneFacts(state.sceneFacts, extracted);
  }
  merged = preservePhysicalFacts(state.sceneFacts, merged);
  if (playerInput) {
    const withSearch = applySearchContinuityToFacts(
      merged,
      playerInput,
      narrative,
      turn,
      state.currentLocation ?? state.locationSheet?.name
    );
    if (withSearch) merged = withSearch;
  }
  const crowded = harvestCrowdIntoSceneFacts(merged, narrative, turn);
  const hooked = harvestHookIntoSceneFacts(crowded, narrative, turn, playerInput);
  const camera = harvestCameraIntoSceneFacts(
    hooked,
    narrative,
    turn,
    playerInput,
    state.currentLocation ?? state.locationSheet?.name,
    state
  );
  const loc = state.currentLocation ?? state.locationSheet?.name;
  const hub = matchHub(hubsForBibleId(state.campaignBibleId), loc);
  let withVignette = harvestVignetteIntoSceneFacts(
    camera,
    narrative,
    turn,
    hub ? { id: hub.id, name: hub.name } : loc ? { id: loc, name: loc } : null,
    playerInput
  );
  withVignette =
    clearVignetteOnHubLeave(
      withVignette,
      state.previousLocationSheet?.name ?? state.sceneFacts?.cameraLock?.label,
      loc,
      (name) => matchHub(hubsForBibleId(state.campaignBibleId), name)?.id ?? null
    ) ?? withVignette;
  const withIntent = !playerInput?.trim()
    ? withVignette
    : (() => {
        const t = playerInput.replace(/\s+/g, ' ').trim();
        const family: NonNullable<SceneFacts['lastPlayerIntent']>['family'] =
          /\b(send me (?:back|home)|get me (?:out|back)|i refuse|i protest|i demand|back to (?:my )?(?:world|earth))\b/i.test(t)
          || /\b(?:(?:ever|i|we)\s+get\s+(?:back|home)|go\s+(?:back\s+)?home|return\s+(?:home|to\s+(?:my\s+)?(?:world|earth))|way\s+(?:back|home))\b/i.test(t)
            ? 'demand'
            : /\b(run away|flee|escape|retreat)\b/i.test(t)
              ? 'flee'
              : /\b(inspect|examine|look around|scan|get bearings)\b/i.test(t)
                ? 'inspect'
                : /\b(travel|enter|go through|walk through)\b/i.test(t)
                  ? 'travel'
                  : /\b(ask|talk|speak|say|tell)\b/i.test(t)
                    ? 'talk'
                    : 'other';
        return {
          ...withVignette,
          lastPlayerIntent: { family, text: t.slice(0, 160), turn },
        };
      })();
  const spotHere = hereSpotAt(withIntent.hereSpot, state.currentLocation);
  const followed = applyFollowersToHereSpot(spotHere, narrative);
  const rejoined = (spotHere?.awayFrom ?? []).filter((n) => !(followed?.awayFrom ?? []).includes(n));
  const moded = stripModeChromeProps(
    state,
    followed === withIntent.hereSpot
      ? withIntent
      : presenceFactsPatch(withIntent, {
          hereSpot: followed,
          present: Array.from(new Set([...(withIntent.present ?? []), ...rejoined])),
        })
  );
  const engineMood = roadCrowd(state, { ...moded, tension: engineTension(state, moded.tension) });
  return {
    ...engineMood,
    lastSnapshotGist: buildSnapshotGist({
      ...state,
      turn,
      sceneFacts: engineMood,
    }),
  };
}
