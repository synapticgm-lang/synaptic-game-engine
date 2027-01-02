/**
 * Read-only loader for authored campaigns, spines, cast, quests, beats and books.
 * Imports live data modules and JSON. Never writes to src/ or content/.
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { RAW_CAMPAIGN_BIBLES } from '../../src/data/campaigns/index';
import { OPENING_HOOK_DECKS } from '../../src/data/campaigns/openingHookDecks';
import type { CampaignBible, OpeningBeatCard, OpeningHookCard } from '../../src/data/campaigns/types';
import { LITRPG_MAIN_SPINES } from '../../src/data/quests/litrpgMainSpines';
import { STORY_RPG_MAIN_SPINES } from '../../src/data/quests/storyRpgMainSpines';
import { TABLETOP_MAIN_SPINES } from '../../src/data/quests/tabletopMainSpines';
import { QUEST_LIBRARY, parseWorldSlot } from '../../src/data/quests/questLibrary';
import { WORLD_OUTLINES } from '../../src/data/worldOutlines';
import { LITRPG_ENCOUNTERS } from '../../src/data/encounters/litrpg';
import { DND_ENCOUNTERS } from '../../src/data/encounters/dnd';
import { RPG_ENCOUNTERS } from '../../src/data/encounters/rpg';
import { PYOA_ENCOUNTERS } from '../../src/data/encounters/pyoa';
import { hubsForBibleId } from '../../src/game/outdoorHubs';
import { THORNFERRY_SPINE } from '../../src/game/pyoaSpine';
import { COMBAT_BEATS, QUEST_BEATS, TRAVEL_BEATS } from '../../src/game/beatRegistry';
import { listPyoaAuthoredBooks } from '../../src/game/pyoaBookCatalog';
import umbraBook from '../../src/data/pyoa/umbraBook.json';
import { REPO_ROOT } from './paths';
import type {
  CatalogBlueprint,
  CatalogCampaign,
  CatalogEncounter,
  CatalogHub,
  CatalogNpc,
  CatalogOpeningBeat,
  CatalogPlace,
  CatalogPyoaBook,
  CatalogPyoaNode,
  CatalogQuest,
  CatalogSpine,
  StoryCatalog,
} from './types';

const HAND_IN_KEYS = new Set(['recipient', 'target', 'owner', 'destination']);

function asBeatCard(card: OpeningHookCard): OpeningBeatCard | null {
  return typeof card === 'string' ? null : card;
}

function hookCardsForBible(bible: CampaignBible): OpeningHookCard[] {
  if (bible.openingHooks && bible.openingHooks.length > 0) return bible.openingHooks;
  return OPENING_HOOK_DECKS[bible.id] ?? [];
}

function collectQuestPeople(quest: CampaignBible['starterQuests'][number]): string[] {
  const people = new Set<string>();
  for (const anchor of quest.objectiveAnchors ?? []) {
    for (const person of anchor?.people ?? []) people.add(person);
  }
  return [...people];
}

function collectQuestPlaces(quest: CampaignBible['starterQuests'][number]): string[] {
  const places = new Set<string>();
  for (const anchor of quest.objectiveAnchors ?? []) {
    if (anchor?.place) places.add(anchor.place);
    if (anchor?.placeId) places.add(anchor.placeId);
  }
  return [...places];
}

function loadCampaigns(): {
  campaigns: CatalogCampaign[];
  npcs: CatalogNpc[];
  quests: CatalogQuest[];
  openingBeats: CatalogOpeningBeat[];
} {
  const campaigns: CatalogCampaign[] = [];
  const npcs: CatalogNpc[] = [];
  const quests: CatalogQuest[] = [];
  const openingBeats: CatalogOpeningBeat[] = [];

  for (const bible of RAW_CAMPAIGN_BIBLES) {
    const npcIds: string[] = [];
    for (const npc of bible.keyNPCs ?? []) {
      npcIds.push(npc.id);
      npcs.push({
        id: npc.id,
        name: npc.name,
        role: npc.role,
        disposition: npc.disposition,
        description: npc.description,
        aliases: npc.aliases ?? [],
        hooks: npc.hooks ?? [],
        bibleId: bible.id,
      });
    }

    const questIds: string[] = [];
    for (const quest of bible.starterQuests ?? []) {
      questIds.push(quest.id);
      quests.push({
        id: quest.id,
        title: quest.title,
        description: quest.description,
        objectives: quest.objectives ?? [],
        rewards: quest.rewards ?? '',
        type: quest.type,
        bibleId: bible.id,
        people: collectQuestPeople(quest),
        places: collectQuestPlaces(quest),
      });
    }

    const openingBeatIds: string[] = [];
    hookCardsForBible(bible).forEach((card, index) => {
      const typed = asBeatCard(card);
      const placeId = typed?.place?.id;
      const id = `${bible.id}:${placeId || 'hook'}:${index + 1}`;
      openingBeatIds.push(id);
      openingBeats.push({
        id,
        bibleId: bible.id,
        location: typed?.location || typed?.where || bible.startingLocation || '',
        page1: typed?.page1 || typed?.text || (typeof card === 'string' ? card : typed?.fallback || ''),
        beats: typed?.beats ?? [],
        castNpcIds: typed?.castNpcIds ?? [],
        catalogNpcIds: (typed?.cast ?? []).map((c) => c.catalogNpcId).filter((v): v is string => Boolean(v)),
        placeId: typed?.place?.id,
      });
    });

    campaigns.push({
      id: bible.id,
      title: bible.title,
      engineMode: bible.engineMode,
      startingLocation: bible.startingLocation ?? '',
      worldOutlineId: bible.worldOutlineId,
      npcIds,
      questIds,
      openingBeatIds,
    });
  }

  return { campaigns, npcs, quests, openingBeats };
}

function loadSpines(): CatalogSpine[] {
  const spines: CatalogSpine[] = [];
  for (const spine of LITRPG_MAIN_SPINES) {
    spines.push({
      id: spine.spineId,
      bibleId: spine.bibleId,
      title: spine.title,
      mode: 'litrpg',
      whoWantsWhat: spine.whoWantsWhat,
      firstObjective: spine.firstObjective,
      refuseOrWalkAway: spine.refuseOrWalkAway,
      mapPin: spine.mapPin,
      beats: spine.threeBeats,
      openingFamily: spine.openingFamily,
    });
  }
  for (const spine of STORY_RPG_MAIN_SPINES) {
    spines.push({
      id: spine.spineId,
      bibleId: spine.bibleId,
      title: spine.title,
      mode: 'story-rpg',
      whoWantsWhat: spine.whoWantsWhat,
      firstObjective: spine.firstObjective,
      refuseOrWalkAway: spine.refuseOrWalkAway,
      mapPin: spine.mapPin,
      beats: spine.threeBeats,
      openingFamily: spine.openingFamily,
    });
  }
  for (const spine of TABLETOP_MAIN_SPINES) {
    spines.push({
      id: spine.spineId,
      bibleId: spine.bibleId,
      title: spine.title,
      mode: 'tabletop',
      whoWantsWhat: spine.whoWantsWhat,
      firstObjective: spine.firstObjective,
      refuseOrWalkAway: spine.refuseOrWalkAway,
      mapPin: spine.mapPin,
      beats: spine.threeBeats,
      openingFamily: spine.openingFamily,
    });
  }
  return spines;
}

function loadHubs(campaigns: CatalogCampaign[]): CatalogHub[] {
  const hubs: CatalogHub[] = [];
  for (const campaign of campaigns) {
    for (const hub of hubsForBibleId(campaign.id)) {
      hubs.push({
        id: hub.id,
        name: hub.name,
        bibleId: campaign.id,
        blurb: hub.blurb,
        linkedQuestIds: hub.linkedQuestIds ?? [],
      });
    }
  }
  return hubs;
}

function loadPlaces(hubs: CatalogHub[], openingBeats: CatalogOpeningBeat[], spines: CatalogSpine[]): CatalogPlace[] {
  const places: CatalogPlace[] = [];
  const seen = new Set<string>();
  const add = (place: CatalogPlace) => {
    const key = `${place.source}:${place.id}`;
    if (seen.has(key)) return;
    seen.add(key);
    places.push(place);
  };

  for (const outline of WORLD_OUTLINES) {
    for (const settlement of outline.settlements) {
      add({
        id: settlement.id,
        name: settlement.name,
        kind: settlement.kind,
        source: `world-outline:${outline.id}`,
      });
    }
    for (const region of outline.regions) {
      add({
        id: region.id,
        name: region.name,
        kind: 'region',
        source: `world-outline:${outline.id}`,
      });
    }
  }
  for (const hub of hubs) {
    add({ id: hub.id, name: hub.name, kind: 'hub', source: 'outdoor-hub', bibleId: hub.bibleId });
  }
  for (const beat of openingBeats) {
    if (beat.location) {
      add({
        id: beat.placeId || `${beat.bibleId}:${beat.location}`,
        name: beat.location,
        kind: 'opening',
        source: 'opening-beat',
        bibleId: beat.bibleId,
      });
    }
  }
  for (const spine of spines) {
    if (spine.mapPin) {
      add({
        id: `${spine.id}:pin`,
        name: spine.mapPin,
        kind: 'map-pin',
        source: 'main-spine',
        bibleId: spine.bibleId,
      });
    }
  }
  return places;
}

function slotRole(slot: string): string | null {
  const parsed = parseWorldSlot(slot);
  if (!parsed) return null;
  return parsed.role || parsed.kind || null;
}

function loadBlueprints(): CatalogBlueprint[] {
  return QUEST_LIBRARY.blueprints.map((bp) => {
    const giverSlots: string[] = [];
    const handInSlots: string[] = [];
    for (const slot of bp.worldSlots ?? []) {
      const parsed = parseWorldSlot(slot);
      if (!parsed) continue;
      if (parsed.key === 'giver') giverSlots.push(slot);
      if (HAND_IN_KEYS.has(parsed.key)) handInSlots.push(slot);
    }
    return {
      id: bp.id,
      title: bp.title,
      pool: bp.pool,
      modes: bp.modes,
      hookConcept: bp.hookConcept,
      worldSlots: bp.worldSlots,
      giverSlots,
      handInSlots,
      twistIds: bp.twistIds,
      chain: bp.chain,
      resolutionPaths: bp.resolutionPaths,
    };
  });
}

function normalisePyoaNode(raw: Record<string, unknown>): CatalogPyoaNode {
  const exitsRaw = Array.isArray(raw.exits) ? raw.exits : [];
  return {
    id: String(raw.id ?? ''),
    title: String(raw.title ?? raw.stake ?? raw.id ?? ''),
    stake: String(raw.stake ?? raw.brief ?? ''),
    page: String(raw.page ?? ''),
    place: typeof raw.place === 'string' ? raw.place : undefined,
    endingId: (raw.endingId as string | null | undefined) ?? null,
    exits: exitsRaw.map((exit, index) => {
      const row = exit as Record<string, unknown>;
      return {
        id: String(row.id ?? `x${index}`),
        label: String(row.label ?? row.intent ?? row.to ?? ''),
        to: String(row.to ?? ''),
      };
    }),
  };
}

function loadPyoaBooks(repoRoot: string): CatalogPyoaBook[] {
  const books: CatalogPyoaBook[] = [];

  books.push({
    id: 'thornferry-road',
    title: 'Thornferry Road',
    startId: THORNFERRY_SPINE[0]?.id ?? 'tf-landing',
    source: 'src/game/pyoaSpine.ts',
    nodes: THORNFERRY_SPINE.map((node) =>
      normalisePyoaNode(node as unknown as Record<string, unknown>),
    ),
  });

  const umbra = umbraBook as { bibleId?: string; startId?: string; nodes?: Array<Record<string, unknown>> };
  books.push({
    id: umbra.bibleId || 'umbra-protocol',
    title: 'The Umbra Protocol',
    startId: umbra.startId || 'up-bell-tower',
    source: 'src/data/pyoa/umbraBook.json',
    nodes: (umbra.nodes ?? []).map(normalisePyoaNode),
  });

  for (const entry of listPyoaAuthoredBooks()) {
    if (entry.id === 'umbra-protocol') continue;
    const bookPath = join(repoRoot, 'content/pyoa', entry.folder, 'book.json');
    if (!existsSync(bookPath)) continue;
    const raw = JSON.parse(readFileSync(bookPath, 'utf8')) as {
      title?: string;
      slug?: string;
      start?: string;
      nodes?: Array<Record<string, unknown>>;
    };
    books.push({
      id: entry.bibleId,
      title: raw.title || entry.title,
      startId: raw.start || raw.nodes?.[0]?.id?.toString() || '',
      source: relative(repoRoot, bookPath),
      nodes: (raw.nodes ?? []).map(normalisePyoaNode),
    });
  }

  return books;
}

function loadBeatTemplates() {
  return [...Object.values(COMBAT_BEATS), ...Object.values(QUEST_BEATS), ...Object.values(TRAVEL_BEATS)].map(
    (beat) => ({
      id: beat.id,
      kind: beat.kind,
      proseDirective: beat.proseDirective,
      biblePrefix: beat.biblePrefix,
    }),
  );
}

function loadEncounters(): CatalogEncounter[] {
  return [...LITRPG_ENCOUNTERS, ...DND_ENCOUNTERS, ...RPG_ENCOUNTERS, ...PYOA_ENCOUNTERS].map((row) => ({
    id: row.id,
    title: row.title,
    foeName: row.foeName,
    hubId: row.hubId,
    mode: row.mode,
  }));
}

function listScannedFiles(repoRoot: string): string[] {
  const files = [
    'src/data/campaigns/index.ts',
    'src/data/campaigns/openingHookDecks.ts',
    'src/data/quests/litrpgMainSpines.ts',
    'src/data/quests/storyRpgMainSpines.ts',
    'src/data/quests/tabletopMainSpines.ts',
    'src/data/quests/questLibrary.json',
    'src/data/worldOutlines.ts',
    'src/data/pyoa/umbraBook.json',
    'src/game/pyoaSpine.ts',
    'src/game/outdoorHubs.ts',
    'src/game/beatRegistry.ts',
  ];
  const pyoaRoot = join(repoRoot, 'content/pyoa');
  if (existsSync(pyoaRoot)) {
    for (const folder of readdirSync(pyoaRoot)) {
      const book = join(pyoaRoot, folder, 'book.json');
      if (existsSync(book) && statSync(book).isFile()) {
        files.push(relative(repoRoot, book));
      }
    }
  }
  return files;
}

/** Load the authored catalogue. Read-only: no writes, no network. */
export function loadStoryCatalog(repoRoot = REPO_ROOT): StoryCatalog {
  const { campaigns, npcs, quests, openingBeats } = loadCampaigns();
  const spines = loadSpines();
  const hubs = loadHubs(campaigns);
  return {
    loadedAt: new Date().toISOString(),
    repoRoot,
    campaigns,
    npcs,
    quests,
    openingBeats,
    spines,
    hubs,
    places: loadPlaces(hubs, openingBeats, spines),
    blueprints: loadBlueprints(),
    chainWebs: QUEST_LIBRARY.chainWebs.map((web) => ({
      id: web.id,
      title: web.title,
      hub: web.hub,
      edges: web.edges,
    })),
    twists: QUEST_LIBRARY.twists.map((twist) => ({ id: twist.id, text: twist.text })),
    skills: QUEST_LIBRARY.skills.map((skill) => ({
      code: skill.code,
      name: skill.name,
      giver: skill.giver,
      roles: skill.roles ?? [],
    })),
    npcRolePools: QUEST_LIBRARY.npcRolePools,
    pyoaBooks: loadPyoaBooks(repoRoot),
    beatTemplates: loadBeatTemplates(),
    encounters: loadEncounters(),
    scannedFiles: listScannedFiles(repoRoot),
  };
}

export function catalogCounts(catalog: StoryCatalog): Record<string, number> {
  return {
    campaigns: catalog.campaigns.length,
    npcs: catalog.npcs.length,
    quests: catalog.quests.length,
    openingBeats: catalog.openingBeats.length,
    spines: catalog.spines.length,
    hubs: catalog.hubs.length,
    places: catalog.places.length,
    blueprints: catalog.blueprints.length,
    chainWebs: catalog.chainWebs.length,
    pyoaBooks: catalog.pyoaBooks.length,
    pyoaNodes: catalog.pyoaBooks.reduce((n, book) => n + book.nodes.length, 0),
    beatTemplates: catalog.beatTemplates.length,
    encounters: catalog.encounters.length,
  };
}

export { parseWorldSlot, slotRole, QUEST_LIBRARY };
