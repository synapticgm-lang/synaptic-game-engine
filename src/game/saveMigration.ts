import type { GameState, PlayPhase } from './types';
import {
  CURRENT_SAVE_REPAIR_REVISION,
  normalizeDungeonMobLedger,
} from './dungeonMobLedger';
import { applyErrorRepairs } from './errorRepairWarden';
import { debugLogger } from './debugLogger';
import { emptyWorldLedger } from './worldSim';
import { isMetNpc, resolveNpcRecord, splitCompoundCastEntry } from './npcRecords';
import { seedBibleNpcRoster } from './npcMemory';
import { resolveActiveCampaignBible } from './campaignSeed';
import { healAnsweredCovers, resolveOpeningHookPick } from './openingEstablishment';
import { fitKitToHousing, isPlayableSave } from './defaults';
import { withMotiveLines } from './npcSheet';
import { foldLegacyLedgers } from './npcMemoryLedger';
import { setPlayPhase } from './playPhase';
import { applyPresenceFacts, withMemoryPresentFlag } from './presentAuthority';
import { repairCampaignStoryName } from './storySave';
import { isRoadLabel } from './travelJourney';
import { ensurePlaceOnMap, markTownsfolkSeeded } from './placeRegistry';
import { hubsForBibleId, matchHub, withSourcePlaceKinds } from './outdoorHubs';
import { withStatePlaceGround } from './placeGround';
import { foldLegacyDiscoveredLocations, markPlaceKnown } from './places';
import { normalizeSaveCollections, repairCharacterVitals } from './saveNormalize';
import { syncContainerOccupancy } from './inventory';
import { saveFileProblem } from './schemas';
import { normalizeOfferedActionKeys } from './sceneAffordances';
import { hydrateDroppedQuests } from './sideQuestCap';

export type SaveRepairSeverity = 'cosmetic' | 'semantic';

export type SaveRepairResult = {
  state: GameState;
  dirty: boolean;
  notes: string[];
  severity: SaveRepairSeverity;
  shouldNotify: boolean;
};

function defaultPlayPhase(state: GameState): { playPhase: PlayPhase; changed: boolean } {
  if (state.playPhase != null) {
    return { playPhase: state.playPhase, changed: false };
  }
  return { playPhase: 'live', changed: true };
}

/** D-107 — old saves: each `townsfolkPlaces` entry with a place record flags it; the rest are dropped, then the list. */
function migrateTownsfolkPlaces(state: GameState): GameState {
  if (!('townsfolkPlaces' in state)) return state;
  const { townsfolkPlaces, ...rest } = state as GameState & { townsfolkPlaces?: unknown };
  let next = rest as GameState;
  for (const name of Array.isArray(townsfolkPlaces) ? townsfolkPlaces : []) {
    if (typeof name === 'string') next = markTownsfolkSeeded(next, name);
  }
  return next;
}

function repairNpcRecords(state: GameState): { state: GameState; changed: boolean } {
  let changed = false;
  let next = state;

  const memories = (next.npcMemories ?? []).map((m) => {
    if (m.aliases !== undefined && m.met !== undefined && m.present !== undefined) return m;
    changed = true;
    return withMemoryPresentFlag(
      {
        ...m,
        aliases: m.aliases ?? [],
        met: m.met ?? isMetNpc(m),
      },
      m.present ?? false
    );
  });
  if (changed) next = { ...next, npcMemories: memories };

  const bible = resolveActiveCampaignBible(next);
  const seeded = seedBibleNpcRoster(next, bible);
  if ((seeded.npcMemories?.length ?? 0) !== (next.npcMemories?.length ?? 0)) {
    next = seeded;
    changed = true;
  }

  if (next.openingEstablishment && next.openingEstablishment.castNpcIds === undefined) {
    const pick = bible ? resolveOpeningHookPick(bible, next.seed) : null;
    next = {
      ...next,
      openingEstablishment: { ...next.openingEstablishment, castNpcIds: pick?.castNpcIds ?? [] },
    };
    changed = true;
  }

  const present = next.sceneFacts?.present;
  if (present?.some((p) => /\sand\s|&|,/i.test(p))) {
    const split: string[] = [];
    for (const entry of present) {
      if (!/\sand\s|&|,/i.test(entry)) {
        split.push(entry);
        continue;
      }
      for (const part of splitCompoundCastEntry(entry, next)) {
        const name = resolveNpcRecord(next, part)?.npcName;
        if (name && !split.includes(name)) split.push(name);
      }
    }
    next = applyPresenceFacts(next, { present: split });
    changed = true;
  }

  return { state: next, changed };
}

/**
 * Idempotent save normalization — run on every load/continue.
 * Returns dirty only when fields were actually added or corrected.
 */
export function repairSaveSchema(state: GameState): SaveRepairResult {
  if ((state.saveRepairRevision ?? 0) >= CURRENT_SAVE_REPAIR_REVISION) {
    const shouldNotify =
      (state.lastSeenSaveRepairRevision ?? 0) < CURRENT_SAVE_REPAIR_REVISION;
    return { state, dirty: false, notes: [], severity: 'cosmetic', shouldNotify };
  }

  const notes: string[] = [];
  let sawSemantic = false;
  let dirty = false;
  let next = state;

  const note = (msg: string, kind: SaveRepairSeverity = 'cosmetic') => {
    notes.push(msg);
    dirty = true;
    if (kind === 'semantic') sawSemantic = true;
  };

  // One-time read-repair: missing playPhase on old saves → live via the sole writer.
  const phase = defaultPlayPhase(next);
  if (phase.changed) {
    next = setPlayPhase(next, phase.playPhase);
    note('default playPhase live', 'cosmetic');
  }

  const mobLedger = normalizeDungeonMobLedger(next, (msg) => note(msg, 'semantic'));
  if (mobLedger.changed) {
    next = mobLedger.state;
  }

  if (next.powerScaling == null) {
    next = { ...next, powerScaling: 'balanced' };
    note('default powerScaling balanced', 'cosmetic');
  }

  const ledger = next.worldLedger;
  if (ledger && !Array.isArray(ledger.factionStandings)) {
    next = {
      ...next,
      worldLedger: { ...ledger, factionStandings: [] },
    };
    note('hydrate worldLedger.factionStandings', 'cosmetic');
  } else   if (!ledger) {
    next = {
      ...next,
      worldLedger: emptyWorldLedger(),
    };
    note('hydrate empty worldLedger with factionStandings', 'cosmetic');
  }

  // D-136: discovery lives on place records. An old save's discoveredLocations moves onto them.
  const hadLegacyDiscovery = 'discoveredLocations' in next;
  if (hadLegacyDiscovery) {
    next = foldLegacyDiscoveredLocations(next, (key) => matchHub(hubsForBibleId(next.campaignBibleId), key)?.name);
    note('discoveredLocations moved onto place records', 'cosmetic');
  } else if (!(next.places ?? []).some((p) => p.discovered)) {
    // Pack 12 fog-of-war: an old save with no discovery knows its starting location.
    const startingLocation = next.currentLocation?.trim();
    if (startingLocation) {
      next = markPlaceKnown(next, startingLocation);
      note('starting location recorded as known on its place record', 'cosmetic');
    }
  }

  const npcRecords = repairNpcRecords(next);
  if (npcRecords.changed) {
    next = npcRecords.state;
    note('27d npc records: aliases/met/present + card-only NPCs', 'cosmetic');
  }

  if (dirty) {
    next = {
      ...next,
      saveRepairRevision: CURRENT_SAVE_REPAIR_REVISION,
    };
  }

  const severity: SaveRepairSeverity = sawSemantic ? 'semantic' : 'cosmetic';
  const shouldNotify =
    severity === 'semantic'
    && (next.lastSeenSaveRepairRevision ?? 0) < CURRENT_SAVE_REPAIR_REVISION;

  return { state: next, dirty, notes, severity, shouldNotify };
}

export const SAVE_REPAIR_TOAST =
  'Save updated for new hazard and quest rules.';

/** Apply repair after load; optional persist is handled by caller. */
export function repairOpeningPlayGate(state: GameState): { state: GameState; changed: boolean } {
  const est = state.openingEstablishment;
  if (!est) return { state, changed: false };
  let next = state;
  let changed = false;
  if (est.complete && state.pendingGeneratedOpening) {
    next = { ...next, pendingGeneratedOpening: false };
    changed = true;
  }
  if (est.pending.length === 0 && est.complete !== true) {
    next = {
      ...next,
      openingEstablishment: { ...est, complete: true },
    };
    changed = true;
  }
  return { state: next, changed };
}

export function applySaveRepair(state: GameState): SaveRepairResult {
  const shaped = normalizeSaveCollections(state);
  const vitals = repairCharacterVitals(shaped?.state ?? state);
  let result = repairSaveSchema(vitals.state);
  if (shaped?.changed) {
    result = {
      ...result,
      state: result.state,
      dirty: true,
      notes: [...shaped.notes, ...result.notes],
    };
  }
  if (vitals.changed) {
    result = {
      ...result,
      state: { ...result.state, character: vitals.state.character },
      dirty: true,
      notes: [...result.notes, ...vitals.notes],
      severity: 'semantic',
    };
  }
  const dropped = hydrateDroppedQuests(result.state);
  if (dropped !== result.state) {
    result = {
      ...result,
      state: dropped,
      dirty: true,
      notes: [...result.notes, 'dropped side quests hydrated'],
    };
  }
  const opening = repairOpeningPlayGate(result.state);
  if (opening.changed) {
    result = {
      ...result,
      state: opening.state,
      dirty: true,
      notes: [...result.notes, 'opening play gate normalized'],
    };
  }
  const healedCovers = healAnsweredCovers(result.state);
  if (healedCovers !== result.state) {
    result = {
      ...result,
      state: healedCovers,
      dirty: true,
      notes: [...result.notes, 'answered opening questions cleared from the queue'],
    };
  }
  const pocketKit = fitKitToHousing(result.state);
  if (pocketKit !== result.state) {
    result = {
      ...result,
      state: pocketKit,
      dirty: true,
      notes: [...result.notes, 'leftover pocket: body bag removed, satchel items stored in the pocket'],
    };
  }
  const voiced = withMotiveLines(result.state, resolveActiveCampaignBible(result.state));
  if (voiced !== result.state) {
    result = { ...result, state: voiced, dirty: true, notes: [...result.notes, 'npc motive lines seeded'] };
  }
  const named = repairCampaignStoryName(result.state);
  if (named !== result.state) {
    result = {
      ...result,
      state: named,
      dirty: true,
      notes: [...result.notes, 'campaign storyName encoding/date repaired'],
    };
  }
  const circling = result.state.circling;
  if (circling?.openingPlace && isRoadLabel(circling.openingPlace)) {
    result = {
      ...result,
      state: { ...result.state, circling: { ...circling, openingPlace: undefined } },
      dirty: true,
      notes: [...result.notes, 'road label cleared from the opening place'],
    };
  }
  const kinded = withSourcePlaceKinds(result.state.places, result.state.campaignBibleId);
  if (kinded !== result.state.places) {
    result = {
      ...result,
      state: { ...result.state, places: kinded },
      dirty: true,
      notes: [...result.notes, 'hub and atlas place kinds set on place records'],
    };
  }
  // D-147 — records saved before ground data existed take the ground of their source.
  const groundedState = withStatePlaceGround(result.state);
  if (groundedState !== result.state) {
    result = {
      ...result,
      state: groundedState,
      dirty: true,
      notes: [...result.notes, 'place ground set on place records'],
    };
  }
  const townsfolkFlags = migrateTownsfolkPlaces(result.state);
  if (townsfolkFlags !== result.state) {
    result = {
      ...result,
      state: townsfolkFlags,
      dirty: true,
      notes: [...result.notes, 'townsfolkPlaces moved onto place records'],
    };
  }
  if (!Array.isArray(result.state.properties)) {
    result = {
      ...result,
      state: { ...result.state, properties: [] },
      dirty: true,
      notes: [...result.notes, 'properties defaulted to an empty ledger'],
    };
  }
  const errors = applyErrorRepairs(result.state);
  if (errors.dirty) {
    result = {
      ...result,
      state: errors.state,
      dirty: true,
      notes: [...result.notes, ...errors.notes.map((n) => `${n.code}: ${n.detail}`)],
      severity: errors.notes.some((n) => n.class === 'quest_coherence' || n.class === 'opening_contract')
        ? 'semantic'
        : result.severity,
    };
  }
  // Brief 42 (D-135): the old arcDirector key-moment ledger moves onto the person rows in state.npcMemories.
  if (result.state.arcDirector && 'npcMemories' in result.state.arcDirector) {
    result = {
      ...result,
      dirty: true,
      state: foldLegacyLedgers(result.state),
      notes: [...result.notes, 'arcDirector npcMemories moved onto the person rows in npcMemories'],
    };
  }
  if (result.dirty) {
    debugLogger.record('STATE_UPDATE', 'Save schema repaired', {
      notes: result.notes,
      severity: result.severity,
      revision: CURRENT_SAVE_REPAIR_REVISION,
      errorRepair: errors.notes,
    });
  }
  return result;
}

/**
 * Shared local / import / cloud restore. Normalizes collections before occupancy
 * so a missing log or non-array inventory cannot throw on Continue.
 */
export function restoreLoadedGameState(raw: unknown): { state: GameState; dirty: boolean } | null {
  const shaped = normalizeSaveCollections(raw);
  if (!shaped) return null;
  if (saveFileProblem(shaped.state)) return null;
  const occupied = syncContainerOccupancy(shaped.state);
  if (!isPlayableSave(occupied)) return null;
  const repaired = applySaveRepair(occupied);
  const registered = ensurePlaceOnMap(repaired.state, repaired.state.currentLocation);
  const normalized = normalizeOfferedActionKeys(registered);
  return {
    state: normalized,
    dirty: shaped.changed || repaired.dirty || normalized !== repaired.state,
  };
}
