/**
 * Locked scene physics: weather, ground, terrain constraints, and gate/exit access.
 * Code owns these facts. Opening cards and engine events write them; later prose cannot reset them.
 */
import type { ExitAccess, GameState, GroundCondition, SceneFacts, Weather } from './types.ts';

const RAIN = /\b(rain(?:ing)?|drizzle|downpour|soaked|muddy)\b/i;
const STORM = /\b(storm(?:ing)?|thunder|lightning)\b/i;
const SNOW = /\b(snow(?:ing)?|blizzard)\b/i;
const FOG = /\b(fog(?:gy)?|mist(?:y)?)\b/i;
const NO_WALLS = /\b(no walls|foundation stones|stone outline|rectangle in the turf|no roof)\b/i;
const GATE = /\b((?:keep|oak|greyhollow)\s+gate|the gate)\b/i;
const BARRED = /\b(barred|bar slides home|bar settled|gate stays barred|gate is barred)\b/i;
const LOCKED = /\b(gate is locked|locked gate)\b/i;
const LET_IN = /\b(let you in|muddy courtyard|inside the (?:bar|gate)|stand in the .{0,24}courtyard)\b/i;
const OUTSIDE = /\b(outside the (?:gate|keep)|before the gate|at the gate)\b/i;

function tidy(s: string | undefined | null): string {
  return (s ?? '').replace(/\s+/g, ' ').trim();
}

function openingHay(state: GameState): string {
  const card = state.openingEstablishment?.card;
  const place = (state.places ?? []).find(
    (p) => tidy(p.name).toLowerCase() === tidy(state.currentLocation).toLowerCase(),
  );
  return [
    state.currentLocation,
    state.openingEstablishment?.pickedHook,
    state.openingEstablishment?.pickedHookFallback,
    card?.place,
    card?.cast,
    state.openingEstablishment?.page1,
    state.openingEstablishment?.sceneProse,
    state.openingEstablishment?.pickedHookFallback,
    place?.description,
    place?.name,
  ]
    .filter(Boolean)
    .join(' ');
}

function weatherFromHay(hay: string, prev?: Weather): Weather {
  if (STORM.test(hay)) return 'storm';
  if (RAIN.test(hay)) return 'rain';
  if (SNOW.test(hay)) return 'snow';
  if (FOG.test(hay)) return 'fog';
  return prev && prev !== 'unknown' ? prev : 'unknown';
}

function groundFrom(weather: Weather | undefined, hay: string, indoor?: boolean): GroundCondition | undefined {
  if (indoor) return undefined;
  if (weather === 'rain' || weather === 'storm' || /\bmud(?:dy)?\b/i.test(hay)) return 'mud';
  if (/\bdust\b/i.test(hay)) return 'dust';
  return undefined;
}

function gateName(state: GameState, hay: string): string {
  const here = tidy(state.currentLocation);
  if (/gate/i.test(here)) return here;
  const hit = hay.match(/\b(Keep Gate|Greyhollow gate(?: after dark)?|oak gate)\b/i);
  return hit?.[1] ? tidy(hit[1]) : here || 'the gate';
}

function exitFromHay(state: GameState, hay: string, prev?: ExitAccess): ExitAccess | undefined {
  if (prev) return prev;
  if (!GATE.test(hay) && !/gate/i.test(tidy(state.currentLocation))) return undefined;
  const barred = BARRED.test(hay);
  const locked = LOCKED.test(hay);
  if (!barred && !locked) return undefined;
  const playerSide: ExitAccess['playerSide'] = LET_IN.test(hay)
    ? 'inside'
    : OUTSIDE.test(hay)
      ? 'outside'
      : /gate/i.test(tidy(state.currentLocation))
        ? 'outside'
        : 'inside';
  return {
    name: gateName(state, hay),
    state: locked && !barred ? 'locked' : 'barred',
    playerSide,
  };
}

/** Stamp opening / place physics onto scene facts. Existing locks win. */
export function lockOpeningPhysicalFacts(state: GameState, facts: SceneFacts): SceneFacts {
  const hay = openingHay(state);
  const weather = facts.physicalLocked && facts.weather && facts.weather !== 'unknown'
    ? facts.weather
    : weatherFromHay(hay, facts.weather);
  const indoor = facts.indoor;
  const ground = facts.ground ?? groundFrom(weather, hay, indoor);
  const terrainConstraints = facts.terrainConstraints?.length
    ? facts.terrainConstraints
    : NO_WALLS.test(hay)
      ? ['no walls']
      : undefined;
  const exitAccess = exitFromHay(state, hay, facts.exitAccess);
  const locked = !!(
    facts.physicalLocked
    || (weather && weather !== 'unknown')
    || ground
    || terrainConstraints?.length
    || exitAccess
  );
  return {
    ...facts,
    weather,
    ...(ground ? { ground } : {}),
    ...(terrainConstraints ? { terrainConstraints } : {}),
    ...(exitAccess ? { exitAccess } : {}),
    ...(locked ? { physicalLocked: true } : {}),
  };
}

/** Keep locked physics across a prose harvest. */
export function preservePhysicalFacts(prev: SceneFacts | undefined, next: SceneFacts): SceneFacts {
  if (!prev?.physicalLocked) {
    return {
      ...next,
      ground: next.ground ?? prev?.ground,
      terrainConstraints: next.terrainConstraints ?? prev?.terrainConstraints,
      exitAccess: next.exitAccess ?? prev?.exitAccess,
      physicalLocked: next.physicalLocked ?? prev?.physicalLocked,
      lastAddressee: next.lastAddressee ?? prev?.lastAddressee,
    };
  }
  return {
    ...next,
    weather: prev.weather && prev.weather !== 'unknown' ? prev.weather : next.weather,
    ground: prev.ground ?? next.ground,
    terrainConstraints: prev.terrainConstraints ?? next.terrainConstraints,
    exitAccess: prev.exitAccess ?? next.exitAccess,
    physicalLocked: true,
    lastAddressee: next.lastAddressee ?? prev.lastAddressee,
  };
}

/** Writer-facing locked scene lines. Empty when nothing is locked. */
export function formatPhysicalSceneFacts(state: GameState): string[] {
  const f = state.sceneFacts;
  if (!f) return [];
  const lines: string[] = [];
  if (f.weather && f.weather !== 'unknown') lines.push(`Weather: ${f.weather}.`);
  if (f.indoor) lines.push('Place: indoor.');
  if (f.ground) lines.push(`Ground: ${f.ground}.`);
  if (f.terrainConstraints?.length) {
    lines.push(`Terrain: ${f.terrainConstraints.join('; ')}.`);
  }
  if (f.exitAccess) {
    const g = f.exitAccess;
    lines.push(
      `Exit access: ${g.name} is ${g.state}; the player is ${g.playerSide} it.`,
    );
  }
  if (!lines.length) return [];
  return ['LOCKED SCENE PHYSICS (engine facts; do not reset):', ...lines];
}

export function barredExitBlocksTravel(state: GameState, dest: string): string | null {
  const access = state.sceneFacts?.exitAccess;
  if (!access) return null;
  if (access.state !== 'barred' && access.state !== 'locked') return null;
  if (access.playerSide !== 'inside') return null;
  const destName = tidy(dest).toLowerCase();
  const gate = tidy(access.name).toLowerCase();
  if (destName && (destName === gate || destName.includes(gate) || gate.includes(destName))) return null;
  return access.name;
}

export function travelAwayFromBarredGateFact(state: GameState): string {
  const access = state.sceneFacts?.exitAccess;
  if (!access) return '';
  if (access.state !== 'barred' && access.state !== 'locked') return '';
  if (access.playerSide !== 'outside') return '';
  return `The player is outside ${access.name}, which is ${access.state}. Travel away turns from the closed gate onto the road; they do not step through ${access.name}.`;
}
