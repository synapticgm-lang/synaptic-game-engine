/**
 * Engine-made townsfolk: the first time the player is settled at a place with a record, code puts
 * 1–2 people there (name, job, sheet) and saves them with that location. They come back on a
 * revisit, count as present through their location, and so enter the REF ENUM like anyone here.
 * The opening place is filled from the first scene, unless the player starts alone (D-109).
 */
import type { GameState, NpcMemory } from './types';
import type { CompletedEventPacket, LedgerRef, PacketBuildExtras } from './completedEventPacket';
import { formatWriterFacingEvent, prepareRetrospectiveWriterInput } from './completedEventPacket';
import { applyCharacterXpGain } from './characterXp';
import { addressedCastName, buildTalkEnvelope } from './talkEnvelope';
import { presentNpcRecords } from './npcRecords';
import { ensureNpcSheet, npcSheetWriterLine, pickNpcSheet, type SheetPlace } from './npcSheet';
import { createHashRng } from './seededRng';
import { recordStanceFromAction } from './npcStance';
import { commitRescueAction, seatRescueDwellers } from './dungeonRescue';
import { recordPersonaFromAction, personaStanceWriterLine, decayPlaceMoods } from './npcPersona';
import { resolveActiveCampaignBible } from './campaignSeed';
import { nameWords, pickPersonName } from './personNames';
import { ensureNpcAgenda } from './npcMemory';
import { applyCompanionOwnActions } from './companionAgency';
import { peopleHere } from './chipLegality';
import { isExplorableDungeon } from './placeAuthority';
import { isTravelDestHere, markTownsfolkSeeded, placeKindAt, townsfolkSeededAt } from './placeRegistry';

/** How many generated people a place can hold. Tuning, not a measured balance pass. A camp, inn, or town keeps at least one person; a cell may be empty; a road never holds townsfolk (D-107 / D-121). */
export const PLACE_POPULATION: Record<SheetPlace, { min: number; max: number }> = {
  cell: { min: 0, max: 1 },
  dungeon: { min: 0, max: 0 },
  road: { min: 0, max: 0 },
  camp: { min: 1, max: 2 },
  inn: { min: 1, max: 3 },
  town: { min: 1, max: 3 },
};

export function populationFor(place: SheetPlace, rng: () => number): number {
  const band = PLACE_POPULATION[place];
  const span = band.max - band.min + 1;
  return band.min + Math.floor(rng() * span);
}

function placeKey(place: string): string {
  return place.replace(/\s+/g, ' ').trim().toLowerCase();
}

function takenNames(state: GameState): Set<string> {
  const out = nameWords([
    ...(state.npcMemories ?? []).flatMap((m) => [m.npcName, ...(m.aliases ?? [])]),
    state.character?.name,
  ]);
  // The bible's own cast keeps its names: no townsperson shares a word of them.
  for (const npc of resolveActiveCampaignBible(state)?.keyNPCs ?? []) {
    for (const w of (npc.name ?? '').toLowerCase().split(/\s+/)) if (w.length >= 3) out.add(w);
  }
  return out;
}

/** D-109: an opening where the player starts alone stays quiet until they first leave; townsfolk come on the first return. */
function quietAloneOpeningStay(state: GameState): boolean {
  if (state.openingEstablishment?.aloneArrival !== true) return false;
  return state.circling?.movedTurn == null && isTravelDestHere(state, state.circling?.openingPlace);
}

/**
 * First settled visit to a place with a record: add its townsfolk and flag the record (D-107, D-109).
 * The opening place is seeded like any other, except during an alone opening's first stay. A place with no record gets nobody.
 * The population band and the sheets follow the record's kind, never the name (D-110).
 */
export function seedTownsfolkHere(state: GameState): GameState {
  const here = (state.currentLocation ?? '').trim();
  if (!here) return state;
  if (townsfolkSeededAt(state, here)) return state;
  // A fight or a walk between places has its own people; fill the place when the player is settled there.
  if (state.activeEncounter) return state;
  const j = state.journey;
  if (j && j.legsDone < j.legsTotal) return state;
  if (quietAloneOpeningStay(state)) return state;
  const flagged = markTownsfolkSeeded(state, here);
  if (flagged === state) return state;
  const place = placeKindAt(flagged, here);
  if (!place) return flagged;

  const key = placeKey(here);
  // Game seed first: the same hub must not mint the same people on every New Game (H8 / D16).
  const rng = createHashRng(
    'townsfolk',
    flagged.seed ?? flagged.saveId ?? '',
    flagged.campaignBibleId ?? '',
    key
  );
  const count = populationFor(place, rng);
  // A dungeon's rooms hold its foes and loot, not townsfolk. An empty roll adds nobody.
  if (isExplorableDungeon(flagged.activeDungeon) || count === 0) return flagged;
  const taken = takenNames(flagged);
  const people: NpcMemory[] = [];
  for (let i = 0; i < count; i++) {
    const name = pickPersonName(rng, taken);
    if (!name) continue;
    const sheet = pickNpcSheet(name, place, { campaignId: flagged.campaignBibleId });
    people.push(
      ensureNpcAgenda({
        npcId: `town-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        npcName: name,
        disposition: 'unknown',
        facts: [],
        lastSeenTurn: flagged.turn,
        met: false,
        location: here,
        sheet,
        goal: sheet.goal,
        need: sheet.need,
        offer: sheet.offer,
        attitude: sheet.attitude,
        traits: sheet.traits,
        speechRegister: sheet.speechRegister,
      }),
    );
  }
  return { ...flagged, npcMemories: [...(flagged.npcMemories ?? []), ...people] };
}

/** Sheet lines for the engine-made people here, each led by the REF ENUM token the writer must use. */
export function townsfolkWriterLines(state: GameState, refs: LedgerRef[]): string[] {
  const out: string[] = [];
  for (const m of presentNpcRecords(state)) {
    if (!m.sheet) continue;
    const ref = refs.find((r) => r.klass === 'person' && r.display.toLowerCase() === m.npcName.toLowerCase());
    const line = ref ? npcSheetWriterLine(m.npcName, m.sheet) : '';
    if (line) out.push(`@${ref!.tok} ${line}`);
  }
  return out;
}

/** M5 persona manner lines for everyone here, each led by their REF ENUM token. */
export function stanceLinesHere(state: GameState, refs: LedgerRef[]): string[] {
  const out: string[] = [];
  for (const m of presentNpcRecords(state)) {
    if (!m.persona && !m.stance) continue;
    const line = personaStanceWriterLine(state, m);
    const ref = line ? refs.find((r) => r.klass !== 'place' && r.display.toLowerCase() === m.npcName.toLowerCase()) : undefined;
    if (ref) out.push(`@${ref.tok} ${line}`);
  }
  return out;
}

/**
 * The pre-writer step with the place's townsfolk seeded, this turn's stance + persona event
 * recorded, and their sheets and stances on the packet.
 */
export function prepareWriterInputWithTownsfolk(
  state: GameState,
  playerInput: string,
  extras?: PacketBuildExtras,
): { state: GameState; packet: CompletedEventPacket; writerFacing: string } {
  const seeded = decayPlaceMoods(seedTownsfolkHere(seatRescueDwellers(commitRescueAction(state, playerInput).state)));
  // T10AA — road walkers / harvested companions get a sheet so spoken answers have motive content
  // (seedTownsfolkHere skips journeys; harvest alone left Hale/Wenna without lines).
  let sheeted = seeded;
  for (const name of peopleHere(seeded)) {
    sheeted = ensureNpcSheet(sheeted, name, seeded.currentLocation);
  }
  const withStance = recordStanceFromAction(sheeted, playerInput, { engineResult: extras?.engineResult });
  const peopled = recordPersonaFromAction(withStance, playerInput, { engineResult: extras?.engineResult });
  // M7: companions decide own acts (refuse / disagree / act-alone) from persona + wants.
  const withCompanionActs = applyCompanionOwnActions(peopled, playerInput);
  const awarded = (extras?.xp ?? 0) > 0 && withCompanionActs.character
    ? {
      ...withCompanionActs,
      character: applyCharacterXpGain(
        withCompanionActs.character,
        extras!.xp!,
        withCompanionActs.engineMode,
        withCompanionActs.systemHousing,
      ).character,
    }
    : withCompanionActs;
  const actEngine = (awarded.companionOwnActs ?? []).map((a) => a.detail).join(' ');
  const prepared = prepareRetrospectiveWriterInput(awarded, playerInput, {
    ...extras,
    engineResult: [extras?.engineResult, actEngine].filter(Boolean).join(' ') || extras?.engineResult,
    readerStepResults: [
      ...(extras?.readerStepResults ?? []),
      ...(awarded.companionOwnActs ?? []).map((a) => ({
        tried: playerInput,
        done: false,
        reason: a.detail,
      })),
    ],
  });
  const refs = prepared.packet.refEnum ?? [];
  const townsfolk = townsfolkWriterLines(prepared.state, refs);
  const stances = stanceLinesHere(prepared.state, refs);
  let packet: CompletedEventPacket = {
    ...prepared.packet,
    ...(townsfolk.length ? { townsfolk } : {}),
    ...(stances.length ? { stances } : {}),
  };
  const spoke = packet.outcome === 'spoke' || packet.verb === 'spoke';
  if (spoke && !packet.talkContext) {
    packet = { ...packet, talkContext: buildTalkEnvelope(prepared.state, packet.playerAction, packet) };
  }
  const addressed = spoke ? addressedCastName(prepared.state, packet.playerAction) : '';
  let nextState = prepared.state;
  if (addressed && nextState.sceneFacts) {
    nextState = { ...nextState, sceneFacts: { ...nextState.sceneFacts, lastAddressee: addressed } };
  }
  return { state: { ...nextState, completedEvent: packet }, packet, writerFacing: formatWriterFacingEvent(packet) };
}
