import type { Character, Item, Location3D, MapTier, PlaceProp, Rarity } from './types';
import { skillRanksOf } from './skillRanks';
import {
  INTERIOR_MAP_BLUEPRINT,
  STREET_MAP_BLUEPRINT,
  isExplorableDungeon,
  isInteriorMap,
  isInteriorPlace,
  isStreetMap,
  isUndergroundPlace,
} from './placeAuthority';
import { isAtmospherePlaceName, isDummyStreetNodeName, isGenericMapPlace, isInteriorRoomName } from './questPlay';
import { createHashRng } from './seededRng';
import { dungeonTitle } from './places';
import { insideTemplateFor, placeTemplateById, vesselTemplateForName } from './placeTemplates';
import { familyForPlace, instantiateBlueprint, pickBlueprint } from './interiorLayoutLibrary';
import { generateFloorplanInterior } from './floorplanFallback';
import { alignFloorStack, attachBeside, floorPlanIssues, packFloorRooms, planRoomOf } from './floorPlan';

export type MobRole = 'trash' | 'elite' | 'miniBoss' | 'boss';

export interface NodeHiddenLoot {
  rarity: Rarity;
  qty: number;
  gold?: number;
  itemHint?: string;
  pityKey?: string;
  /** 28d — chest grade 1–3 (Bronze / Silver / Gold). */
  grade?: 1 | 2 | 3;
}

/** Lock kind for LK-1 pick / alarm data (door | chest | safe | guarded). */
export type LockKind = 'door' | 'chest' | 'safe' | 'guarded';

/** Alarm on a lock: spot then disarm; a failed pick while unspotted sounds it. */
export interface LockAlarm {
  spotDc: number;
  disarmDc: number;
  /** True when the alarm makes a noise that alerts earshot watchers. */
  sounds: boolean;
}

/**
 * 29z3 — a lock that stays shut until the character has this check-skill rank.
 * LK-1 adds optional pick DC / tier, key id, alarm, and try time (shared with SkillGate).
 */
export interface SkillGate {
  skill: 'athletics' | 'thievery' | 'arcana';
  rank: number;
  kind?: LockKind;
  /** Tabletop pick DC (SRD default 15). */
  dc?: number;
  /** LitRPG / Story RPG SK-4 task tier. */
  tier?: 'Novice' | 'Apprentice' | 'Journeyman' | 'Expert' | 'Master';
  /** Inventory item name (or id) that opens with no roll. */
  key?: string;
  alarm?: LockAlarm;
  /** Hours the world clock advances on a failed pick (default from kind). */
  tryHours?: number;
}

export interface NodeHidden {
  /** 29z3 — the door into this room is locked behind a skill. */
  doorLock?: SkillGate;
  traps: Array<{
    id: string;
    dc: number;
    skillHint: 'perception' | 'investigation' | 'thievery' | 'athletics';
    damage?: number;
    revealed: boolean;
    disarmed: boolean;
    kind?: string;
  }>;
  lootables: Array<{
    id: string;
    label: string;
    opened: boolean;
    loot: NodeHiddenLoot;
    trapId?: string;
    /** 29z3 — safe / locked chest. */
    lock?: SkillGate;
  }>;
  secrets: Array<{
    id: string;
    clue?: string;
    revealed: boolean;
    unlocksNodeId?: string;
  }>;
  mobs: Array<{
    id: string;
    name: string;
    level: number;
    role: MobRole;
    spawned: boolean;
    /** True kill — ledger combat or legacy inferred on repair. */
    defeated?: boolean;
    /** Wounded parked blob; > 0 means the mob waits on this node (flee batch). */
    hpRemaining?: number | null;
  }>;
  /** Real inventory projectiles on the floor — separate from lootables (post-playtest batch). */
  looseItems?: Array<{
    id: string;
    label: string;
    inventoryItemId?: string;
    /** 28q — rolled chest item parked on the floor; pickup restores it as-is. */
    item?: Item;
  }>;
}

/** How a room link reads on the floor plan and in explore prose. */
export type InteriorEdgeKind = 'door' | 'damaged' | 'secret' | 'stairs';

export interface MapNode {
  id: string;
  name: string;
  description: string;
  connections: string[];
  tags?: string[];
  isSecret?: boolean;
  coordinates?: { x: number; y: number };
  zLevel?: number;
  /** Varied room size in layout units — not equal stamp squares. */
  footprint?: { w: number; h: number };
  /** Per-target edge style. Missing keys fall back via resolveInteriorEdgeKind. */
  edgeKinds?: Record<string, InteriorEdgeKind>;
  features?: {
    primary: string;
    secondary: string[];
  };
  subMapId?: string; // Link to nested tier map inside this node
  /** Engine-seeded traps/loot/secrets/mobs — set by dungeonSeed, not the LLM. */
  hidden?: NodeHidden;
  /** Objects described in this room and kept by the fact check. */
  roomProps?: PlaceProp[];
}

export interface MapBlueprint {
  id: string;
  category: 'house' | 'cave' | 'dungeon' | 'spaceship' | 'ship' | 'custom';
  size: 'small' | 'medium' | 'massive' | 'custom';
  scaleKmPerHex?: number; // Distance represented per hex step
  tags: string[];
  nodes: MapNode[];
}

export interface ActiveDungeonState {
  blueprintId: string;
  dungeonName: string;
  /** Exterior site this interior was opened from (29e). */
  siteName?: string;
  /** Map SCALE (1 world … 4 tactical). For local-area street maps this is 3 — not danger. */
  tier: MapTier;
  /** Dungeon danger T1–T4 for loot/enemies. Omit on street maps. */
  dangerTier?: MapTier;
  /** 28m — dungeon card level for treasure scaling (set when the card is built). */
  areaLevel?: number;
  parentCoordinates?: Location3D;
  currentZLevel: number;
  currentNodeId: string;
  visitedNodeIds: string[];
  clearedNodeIds: string[];
  nodes: MapNode[];
  dungeonRules?: {
    hazard?: string;
    bossNode?: string;
  };
  /** First clear of boss room still pending Epic+ guarantee. */
  bossFirstClearPending?: boolean;
  /** Guaranteed Rare+/Epic+ floor for this run (Pack 1). */
  runFloorMet?: boolean;
  /** 29e — marked cleared before close */
  cleared?: boolean;
  /**
   * Friendly people seeded with this card. Absent on cards built before rescue.
   * An empty list means the build ran and seeded nobody.
   */
  dwell?: DungeonDwell[];
  rescue?: CardRescue;
}

export type DwellKind = 'inhabitant' | 'captive';
export type DwellStatus = 'held' | 'released' | 'out' | 'lost';

export interface DungeonDwell {
  id: string;
  name: string;
  kind: DwellKind;
  nodeId: string;
  status: DwellStatus;
  /** Afraid captives use neutral; the stance line carries the fear. */
  disposition: 'neutral' | 'friendly';
  lockOpen?: boolean;
  healed?: boolean;
  /** Unlock is staged until the release itself commits. */
  pendingUnlock?: 'key' | 'pick';
  pendingHardPick?: boolean;
}

export interface RescueLock {
  captiveId: string;
  requiredLevel: number;
  unpickable: boolean;
  keyId: string;
}

export interface RescueKeyDef {
  id: string;
  label: string;
  captiveIds: string[];
  consumable: boolean;
  source: 'found' | 'jailer';
  held: boolean;
  nodeId?: string;
}

export interface CardRescue {
  /** Set when the quest is designed. Not a rule for every rescue. */
  requireHeal: boolean;
  locks: RescueLock[];
  keys: RescueKeyDef[];
  questId: string;
}

export const CORE_BLUEPRINTS: MapBlueprint[] = [
  {
    id: 'blueprint_cave_small_01',
    category: 'cave',
    size: 'small',
    scaleKmPerHex: 0.005,
    tags: ['subterranean', 'dark', 'natural'],
    nodes: [
      { id: 'node_mouth', name: 'Cave Entrance', description: 'A damp threshold where sunlight fades into shadow.', connections: ['node_tunnel'], tags: ['entry'], coordinates: { x: 0, y: 0 }, zLevel: 0 },
      { id: 'node_tunnel', name: 'Echoing Tunnel', description: 'Water drips rhythmically from jagged stalactites overhead.', connections: ['node_mouth', 'node_chamber'], tags: ['damp'], coordinates: { x: 0, y: 1 }, zLevel: 0 },
      { id: 'node_chamber', name: 'Stagnant Pool Chamber', description: 'A dark underground pool reflecting pale mineral light.', connections: ['node_tunnel'], tags: ['hazard', 'lootable'], coordinates: { x: 0, y: 2 }, zLevel: -1 }
    ]
  },
  {
    id: 'blueprint_spaceship_medium_01',
    category: 'spaceship',
    size: 'medium',
    scaleKmPerHex: 0.01,
    tags: ['sci-fi', 'industrial', 'steel'],
    nodes: [
      { id: 'node_airlock', name: 'Cargo Airlock', description: 'Heavy blast doors seal this pressurized entry bay.', connections: ['node_hallway'], tags: ['entry'], coordinates: { x: 1, y: 0 }, zLevel: 0 },
      { id: 'node_hallway', name: 'Main Maintenance Corridor', description: 'Flickering overhead panels illuminate grated metal flooring.', connections: ['node_airlock', 'node_bridge', 'node_engine'], tags: ['industrial'], coordinates: { x: 1, y: 1 }, zLevel: 0 },
      { id: 'node_bridge', name: 'Command Bridge', description: 'Dead control consoles and shattered glass shroud the captain\'s deck.', connections: ['node_hallway'], tags: ['control', 'lootable'], coordinates: { x: 0, y: 2 }, zLevel: 1 },
      { id: 'node_engine', name: 'Reactor Access Bay', description: 'A low electromagnetic hum vibrates through the bulkheads here.', connections: ['node_hallway'], tags: ['power', 'hazard'], coordinates: { x: 2, y: 2 }, zLevel: 0 }
    ]
  }
];

/**
 * Dynamically builds a blueprint based on AI-specified shape, size, and node count[cite: 2].
 * Allows any object (e.g. rowboat, starship, megastructure) to scale anywhere from 1 node to 100+ hexes[cite: 1, 2].
 */
export function generateProceduralBlueprint(
  shape: string, 
  name: string, 
  nodeCount: number = 8,
  zLevel: number = 0
): MapBlueprint {
  const nodes: MapNode[] = [];
  const count = Math.max(1, nodeCount);

  if (shape.toLowerCase().includes('web') || shape.toLowerCase().includes('spider')) {
    const hubId = 'node_web_core';
    nodes.push({
      id: hubId,
      name: `${name} - Core Hub`,
      description: 'The thick, vibrating center of the structure.',
      connections: [],
      tags: ['hub', 'center'],
      coordinates: { x: 3, y: 3 },
      zLevel,
      features: { primary: 'Central Core', secondary: ['Silk Strands', 'Vibrating Webs'] }
    });

    const spokeCount = Math.min(count - 1, 12);
    for (let i = 0; i < spokeCount; i++) {
      const angle = (i * 2 * Math.PI) / spokeCount;
      const x = Math.round(3 + Math.cos(angle) * 2);
      const y = Math.round(3 + Math.sin(angle) * 2);
      const nodeId = `node_web_spoke_${i + 1}`;

      nodes.push({
        id: nodeId,
        name: `${name} - Sector ${i + 1}`,
        description: `Section ${i + 1} radiating from the core hub.`,
        connections: [hubId],
        tags: i === spokeCount - 1 ? ['spoke', 'boss', 'lootable'] : i % 3 === 0 ? ['spoke', 'lootable'] : i % 3 === 1 ? ['spoke', 'hazard'] : ['spoke'],
        coordinates: { x, y },
        zLevel,
      });

      nodes[0].connections.push(nodeId);
      if (i > 0) {
        const prevId = `node_web_spoke_${i}`;
        nodes[nodes.length - 1].connections.push(prevId);
      }
    }
  } else {
    // Flexible Grid/Chain Fallback capable of scaling up to 100+ hexes[cite: 1, 2]
    const cols = Math.ceil(Math.sqrt(count));
    for (let i = 0; i < count; i++) {
      const id = `node_gen_${i + 1}`;
      const x = i % cols;
      const y = Math.floor(i / cols);
      const connections: string[] = [];

      if (i > 0) connections.push(`node_gen_${i}`);
      if (i < count - 1) connections.push(`node_gen_${i + 2}`);

      const tags: string[] =
        i === 0
          ? ['entry']
          : i === count - 1
            ? ['boss', 'lootable']
            : i % 3 === 1
              ? ['lootable']
              : i % 3 === 2
                ? ['hazard']
                : ['passage'];

      nodes.push({
        id,
        name: `${name} - Hex ${i + 1}`,
        description: `Navigable hex sector ${i + 1} of ${name}.`,
        connections,
        tags,
        coordinates: { x, y },
        zLevel,
        features: {
          primary: `Node ${i + 1} Interior`,
          secondary: ['Structural Wall', 'Access Access Point']
        }
      });
    }
  }

  return {
    id: `blueprint_proc_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    category: 'custom',
    size: count > 30 ? 'massive' : count > 8 ? 'medium' : 'small',
    tags: ['procedural', shape],
    nodes
  };
}

export function initializeDungeon(
  blueprintIdOrShape: string, 
  dungeonName: string, 
  isProcedural: boolean = false,
  tier: MapTier = 4,
  parentCoords?: Location3D,
  customNodeCount?: number
): ActiveDungeonState {
  let blueprint: MapBlueprint | undefined;

  if (isProcedural) {
    blueprint = generateProceduralBlueprint(blueprintIdOrShape, dungeonName, customNodeCount ?? 8);
  } else {
    blueprint = CORE_BLUEPRINTS.find((b) => b.id === blueprintIdOrShape);
    if (!blueprint) {
      blueprint = generateProceduralBlueprint('grid', dungeonName, customNodeCount ?? 6);
    }
  }

  const startNode = blueprint.nodes[0];
  const startNodeId = startNode ? startNode.id : 'node_start';
  const initialZ = startNode?.zLevel ?? 0;

  return {
    blueprintId: blueprint.id,
    dungeonName,
    tier,
    dangerTier: tier,
    parentCoordinates: parentCoords,
    currentZLevel: initialZ,
    currentNodeId: startNodeId,
    visitedNodeIds: [startNodeId],
    clearedNodeIds: [],
    nodes: blueprint.nodes,
    bossFirstClearPending: true,
    runFloorMet: false,
  };
}

/** True when a secret room/passage is open for travel (skill/story reveal, or already entered). */
export function isInteriorSecretUnlocked(
  dungeon: ActiveDungeonState,
  nodeId: string
): boolean {
  const node = dungeon.nodes.find((n) => n.id === nodeId);
  if (!node?.isSecret) return true;
  if (dungeon.visitedNodeIds.includes(nodeId)) return true;
  if ((node.tags ?? []).includes('secret-unlocked')) return true;
  return dungeon.nodes.some((n) =>
    (n.hidden?.secrets ?? []).some((s) => s.unlocksNodeId === nodeId && s.revealed)
  );
}

/** 29z3 — the door into this room is still locked for these skill ranks (an opened door stays open). */
export function isDoorLockedFor(
  dungeon: ActiveDungeonState,
  nodeId: string,
  ranks?: Partial<Record<string, number>>
): boolean {
  const node = dungeon.nodes.find((n) => n.id === nodeId);
  const lock = node?.hidden?.doorLock;
  if (!lock || (node?.tags ?? []).includes('door-opened')) return false;
  return (ranks?.[lock.skill] ?? 0) < lock.rank;
}

export function moveToNode(
  currentState: ActiveDungeonState,
  targetNodeId: string,
  ranks?: Partial<Record<string, number>>
): ActiveDungeonState {
  const currentNode = currentState.nodes.find((n) => n.id === currentState.currentNodeId);
  const targetNode = currentState.nodes.find((n) => n.id === targetNodeId);

  if (!currentNode || !targetNode || !currentNode.connections.includes(targetNodeId)) {
    return currentState;
  }
  if (isInteriorMap(currentState) && !isInteriorSecretUnlocked(currentState, targetNodeId)) {
    return currentState;
  }
  if (isDoorLockedFor(currentState, targetNodeId, ranks)) {
    return currentState;
  }

  const visitedSet = new Set(currentState.visitedNodeIds);
  visitedSet.add(targetNodeId);
  const nodes = targetNode.hidden?.doorLock && !(targetNode.tags ?? []).includes('door-opened')
    ? currentState.nodes.map((n) => (n.id === targetNodeId ? { ...n, tags: [...(n.tags ?? []), 'door-opened'] } : n))
    : currentState.nodes;

  return {
    ...currentState,
    nodes,
    currentNodeId: targetNodeId,
    currentZLevel: targetNode.zLevel ?? currentState.currentZLevel,
    visitedNodeIds: Array.from(visitedSet),
  };
}

export function exitDungeon(): undefined {
  return undefined;
}

function uniqueNames(names: string[], usable: (name: string) => boolean = usableStreetLabel): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of names) {
    const name = raw.replace(/\s+/g, ' ').trim();
    if (!name || !usable(name)) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name.slice(0, 64));
  }
  return out;
}

function usableStreetLabel(name: string): boolean {
  if (isDummyStreetNodeName(name)) return false;
  if (isGenericMapPlace(name)) return false;
  return true;
}

/** Intersection slots on a 3×3 block grid (center is "you are here"). */
const STREET_SLOTS: Array<{ x: number; y: number }> = [
  { x: 2, y: 2 },
  { x: 1, y: 2 },
  { x: 3, y: 2 },
  { x: 2, y: 1 },
  { x: 2, y: 3 },
  { x: 1, y: 1 },
  { x: 3, y: 1 },
  { x: 1, y: 3 },
  { x: 3, y: 3 },
];

function nextStreetSlot(dungeon: ActiveDungeonState): { x: number; y: number } {
  const used = new Set(dungeon.nodes.map((n) => `${n.coordinates?.x ?? 0},${n.coordinates?.y ?? 0}`));
  return STREET_SLOTS.find((slot) => !used.has(`${slot.x},${slot.y}`)) ?? { x: 3, y: 3 };
}

/**
 * Street-scale map of wherever the player said they are — Tesco Extra, a Kyoto alley, anywhere.
 * `tier: 3` is map SCALE (local ~1 km), not dungeon danger.
 * Extra landmarks (Act-3 hubs) stay fogged until listed in visitedLandmarkNames.
 */
export function buildLocalAreaMap(
  place: string,
  landmarks: string[] = [],
  parentCoords?: Location3D,
  opts?: { visitedLandmarkNames?: string[] }
): ActiveDungeonState {
  const rawHere = place.replace(/\s+/g, ' ').trim();
  const extras = uniqueNames(landmarks.filter((n) => n.toLowerCase() !== rawHere.toLowerCase()));
  const rawLabel = usableStreetLabel(rawHere) ? rawHere : extras[0] || 'Local streets';
  const here = localAreaTitle(rawLabel);
  const names = uniqueNames([
    here,
    ...extras.filter(
      (n) => n.toLowerCase() !== here.toLowerCase() && n.toLowerCase() !== rawLabel.toLowerCase()
    ),
  ]).slice(0, 8);
  const visitedExtra = new Set(
    (opts?.visitedLandmarkNames ?? []).map((n) => n.trim().toLowerCase()).filter(Boolean)
  );

  const nodes: MapNode[] = names.map((name, i) => {
    const neighbors: string[] = [];
    if (i > 0) neighbors.push('local_0');
    if (i === 0) {
      for (let j = 1; j < names.length; j++) neighbors.push(`local_${j}`);
    }
    const slot = STREET_SLOTS[i] ?? { x: (i % 3) + 1, y: Math.floor(i / 3) + 1 };
    return {
      id: `local_${i}`,
      name,
      description: i === 0 ? `You are here: ${name}.` : `${name}, near ${here}.`,
      connections: neighbors,
      coordinates: slot,
      zLevel: 0,
      tags: i === 0 ? ['here', 'entry'] : lookLikeEntrance(name) ? ['local', 'entrance', 'micro_dungeon'] : ['local'],
    };
  });

  const visitedNodeIds = nodes
    .filter((n, i) => i === 0 || visitedExtra.has(n.name.toLowerCase()))
    .map((n) => n.id);

  return {
    blueprintId: STREET_MAP_BLUEPRINT,
    dungeonName: here,
    tier: 3,
    // Street map: scale only — no dungeon danger tier
    dangerTier: undefined,
    parentCoordinates: parentCoords,
    currentZLevel: 0,
    currentNodeId: 'local_0',
    visitedNodeIds: visitedNodeIds.length ? visitedNodeIds : ['local_0'],
    clearedNodeIds: [],
    nodes,
  };
}

function localAreaTitle(label: string): string {
  const essay =
    label.length > 28
    || /\balone in\b|\boff the\b|\bsomewhere\b|\bburnt husk\b|\bhalf-collapsed\b/i.test(label);
  return essay ? shortBuildingTitle(label) : label;
}

/**
 * A usable HERE names another place than this street map. HERE is the map's place when it is the title, the
 * title HERE would get, or "title — pin" after a pin move.
 */
function streetMapIsElsewhere(dungeon: ActiveDungeonState, here: string): boolean {
  if (!usableStreetLabel(here) || !usableStreetLabel(dungeon.dungeonName)) return false;
  const title = dungeon.dungeonName.toLowerCase();
  return ![here, dungeonTitle(here), localAreaTitle(here)].some((name) => name.toLowerCase() === title);
}

/** Heuristic: named buildings that can open a seeded micro-dungeon. */
export function lookLikeEntrance(name: string): boolean {
  return /\b(store|shop|mart|tesco|ruins?|warehouse|bunker|basement|mall|station|garage|tower|facility|lab|clinic|hospital|school|church|temple|cave|dungeon|complex|depot|yard|factory|plant)\b/i.test(
    name
  );
}

/**
 * Drop dummy Cover/Side street nodes and junk titles (Every Mind, First Blood) from a saved street map.
 * A usable HERE naming another place gets that place's own map.
 */
export function presentLocalAreaMap(
  dungeon: ActiveDungeonState,
  fallbackPlace?: string
): ActiveDungeonState {
  if (!isStreetMap(dungeon)) return dungeon;
  const fallbackRaw = (fallbackPlace ?? '').replace(/\s+/g, ' ').trim();
  if (streetMapIsElsewhere(dungeon, fallbackRaw)) return buildLocalAreaMap(fallbackRaw, [], dungeon.parentCoordinates);
  const fallback = usableStreetLabel(fallbackRaw)
    ? fallbackRaw
    : usableStreetLabel(dungeon.dungeonName)
      ? dungeon.dungeonName
      : 'Local streets';
  const rawTitle = usableStreetLabel(dungeon.dungeonName) ? dungeon.dungeonName : fallback;
  const essayTitle =
    rawTitle.length > MAX_ROOM_LABEL
    || /\balone in\b|\boff the\b|\bsomewhere\b|\bburnt husk\b/i.test(rawTitle);
  const title = essayTitle ? shortBuildingTitle(rawTitle) : rawTitle;

  const keep: MapNode[] = [];
  for (const n of dungeon.nodes) {
    const junk = !usableStreetLabel(n.name);
    const nodeEssay =
      n.name.length > MAX_ROOM_LABEL
      || /\balone in\b|\boff the\b|\bsomewhere\b|\bburnt husk\b/i.test(n.name);
    if (junk && n.id !== dungeon.currentNodeId && n.id !== 'local_0') continue;
    const name = junk || (nodeEssay && (n.id === dungeon.currentNodeId || n.id === 'local_0'))
      ? title
      : n.name;
    keep.push(
      junk || name !== n.name
        ? { ...n, name, description: `You are here: ${name}.` }
        : n
    );
  }
  if (keep.length === 0) {
    return buildLocalAreaMap(title, [], dungeon.parentCoordinates);
  }
  const ids = new Set(keep.map((n) => n.id));
  return {
    ...dungeon,
    dungeonName: title,
    nodes: keep.map((n) => ({ ...n, connections: n.connections.filter((c) => ids.has(c)) })),
    visitedNodeIds: Array.from(new Set([...dungeon.visitedNodeIds.filter((id) => ids.has(id)), ...keep.map((n) => n.id)])),
    currentNodeId: ids.has(dungeon.currentNodeId) ? dungeon.currentNodeId : keep[0]!.id,
  };
}

export function addLandmarkToLocalMap(dungeon: ActiveDungeonState, landmark: string): ActiveDungeonState {
  dungeon = presentLocalAreaMap(dungeon);
  const name = landmark.replace(/\s+/g, ' ').trim();
  if (!usableStreetLabel(name)) return dungeon;
  if (dungeon.nodes.some((n) => n.name.toLowerCase() === name.toLowerCase())) return dungeon;
  if (dungeon.nodes.length >= 8) return dungeon;
  const id = `local_${dungeon.nodes.length}`;
  const here = dungeon.nodes.find((n) => n.id === dungeon.currentNodeId) ?? dungeon.nodes[0];
  const slot = nextStreetSlot(dungeon);
  const node: MapNode = {
    id,
    name,
    description: `${name}, near ${dungeon.dungeonName}.`,
    connections: here ? [here.id] : [],
    coordinates: slot,
    zLevel: 0,
    tags: lookLikeEntrance(name) ? ['local', 'entrance', 'micro_dungeon'] : ['local'],
  };
  const nodes = dungeon.nodes.map((n) =>
    n.id === here?.id ? { ...n, connections: [...n.connections, id] } : n
  );
  return {
    ...dungeon,
    nodes: [...nodes, node],
    visitedNodeIds: Array.from(new Set([...dungeon.visitedNodeIds, id])),
  };
}

function usableInteriorHere(name: string): boolean {
  if (!name) return false;
  if (isDummyStreetNodeName(name)) return false;
  if (isGenericMapPlace(name)) return false;
  return true;
}

/** Room label for harvest into a building plan — not a separate hub/place (Sump Court, Waystation). */
function usableInteriorRoom(name: string): boolean {
  return usableInteriorHere(name) && isInteriorRoomName(name);
}

const MAX_ROOM_LABEL = 28;
const MAX_BUILDING_TITLE = 44;

const ROOM_PHRASE =
  /\b((?:First|Second|Third|Upper|Lower|East|West|North|South)\s+)?(?:Chamber|Hall|Room|Vestry|Nave|Crypt|Cellar|Attic|Corridor|Passage|Stairs|Stairwell|Landing|Antechamber|Narthex|Choir|Cloister|Sanctum|Kitchen|Storeroom|Storage|Entry|Entrance)\b(?:\s+of\s+[A-Za-z][\w' -]{0,24})?/i;

const GENERIC_ROOM_LABELS = new Set(
  [
    'entry',
    'first chamber',
    'chamber',
    'corridor',
    'ruined hall',
    'hall',
    'side room',
    'side chamber',
    'stairs',
    'stairwell',
    'cellar',
    'attic',
    'upper landing',
    'upper hall',
    'storeroom',
    'storage',
    'back room',
    'antechamber',
    'collapse',
    'collapsed wing',
    'wall shell',
    'main room',
    'vault',
    'crypt',
    'ossuary',
    'loft',
    'gallery',
    'narthex',
    'nave',
    'aisle',
    'vestry',
    'choir',
    'sanctum',
    'reliquary',
    'belfry',
    'foyer',
    'salon',
    'dining hall',
    'study',
    'wine cellar',
    'bedroom',
    'library',
    'passage',
  ].map((s) => s.toLowerCase())
);

/** Short room pin — never the full currentLocation essay. */
export function shortRoomLabel(raw: string, fallback = 'Chamber'): string {
  const n = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (!n) return fallback;
  if (isAtmospherePlaceName(n)) {
    const phrase = n.match(ROOM_PHRASE);
    if (phrase?.[0] && !isAtmospherePlaceName(phrase[0])) {
      return phrase[0].replace(/\s+/g, ' ').trim().slice(0, MAX_ROOM_LABEL);
    }
    return fallback;
  }
  if (
    n.length <= MAX_ROOM_LABEL &&
    !/[—,]/.test(n) &&
    !/\boff the\b|\bsomewhere\b|\balone in\b/i.test(n)
  ) {
    return n;
  }
  const phrase = n.match(ROOM_PHRASE);
  if (phrase?.[0]) return phrase[0].replace(/\s+/g, ' ').trim().slice(0, MAX_ROOM_LABEL);
  if (/\bbuilding\b|\bruin|\bhusk\b|\bshell\b/i.test(n)) return 'Entry';
  return fallback;
}

/** Building title for the map header — truncated place, not a room essay. */
export function shortBuildingTitle(raw: string): string {
  const n = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (!n) return 'Interior';
  const essay =
    /\balone in\b|\bsomewhere\b|\bserious damage\b/i.test(n) ||
    (/\boff the\b/i.test(n) && /\b(?:roads?|building|ruin)/i.test(n)) ||
    n.length > 56;
  if (!essay && n.length <= MAX_BUILDING_TITLE) return n;
  if (!essay) {
    const compact = n.replace(/\s+under\s+/i, ' · ').replace(/\s+of\s+/i, ' · ');
    if (compact.length <= MAX_BUILDING_TITLE) return compact;
    return `${compact.slice(0, MAX_BUILDING_TITLE - 1).trimEnd()}…`;
  }
  const place = n.match(/\b(?:off|near|along|by|under)\s+the\s+([^,—.]+)/i);
  const placeBit = (place?.[1] ?? '').replace(/\s+/g, ' ').trim().slice(0, 22);
  let kind = 'Building';
  if (/\bcathedral\b/i.test(n)) kind = 'Cathedral';
  else if (/\bcircle\b/i.test(n)) kind = 'Circle';
  else if (/\bmanor\b|\bhall\b/i.test(n)) kind = 'Hall';
  else if (/\bruin|\bhusk\b|\bshell\b/i.test(n)) kind = 'Ruin';
  else if (/\bcourt\b/i.test(n)) kind = 'Court';
  else if (/\btemple\b|\bchapel\b/i.test(n)) kind = 'Temple';
  const damaged =
    /\b(?:damaged|half-collapsed|collapsed|burnt|charred|shabby|wall-shell|foundation|serious damage)\b/i.test(n);
  const title = damaged ? `Damaged ${kind.toLowerCase()}` : kind;
  const headed = title.charAt(0).toUpperCase() + title.slice(1);
  if (placeBit) return `${headed} · ${placeBit}`.slice(0, MAX_BUILDING_TITLE);
  return headed.slice(0, MAX_BUILDING_TITLE);
}

/** Visited = explored fill; unvisited = mapped fog; secret = locked passage. */
export type InteriorFillKind = 'visited' | 'unvisited' | 'secret';

export function interiorRoomFillKind(
  dungeon: ActiveDungeonState,
  node: MapNode
): InteriorFillKind {
  if (node.isSecret && !isInteriorSecretUnlocked(dungeon, node.id)) return 'secret';
  if (dungeon.visitedNodeIds.includes(node.id)) return 'visited';
  return 'unvisited';
}

function isAuthoredInterior(dungeon: ActiveDungeonState): boolean {
  return dungeon.nodes.some((n) => (n.tags ?? []).includes('authored'));
}

/** Tiny sheds stay one floor; ruined halls / mansions / cathedrals get 2–3. */
export type InteriorBuildingScale = 'shed' | 'ruin' | 'grand' | 'inside';

export function interiorBuildingScale(place: string): InteriorBuildingScale {
  const n = (place ?? '').replace(/\s+/g, ' ').trim();
  if (/\b(?:shed|shack|hut|hovel|booth|closet|lean-?to)\b/i.test(n)) return 'shed';
  if (insideTemplateFor(n)) return 'inside';
  if (
    /\b(?:cathedral|manor|mansion|palace|castle|keep|temple|guildhall|abbey|sanctum|circle)\b/i.test(n)
  ) {
    return 'grand';
  }
  return 'ruin';
}

/** RE-style floor tab label: B1 / 1F / 2F (original chrome — not licensed assets). */
export function interiorFloorLabel(z: number): string {
  if (z < 0) return `B${Math.abs(z)}`;
  return `${z + 1}F`;
}

/** Floor tab name: a ship's deck name when the plan has one, else B1 / 1F / 2F. */
export function interiorFloorName(dungeon: { nodes: MapNode[] } | null | undefined, z: number): string {
  const tag = dungeon?.nodes
    .find((n) => (n.zLevel ?? 0) === z && (n.tags ?? []).some((t) => t.startsWith('deck:')))
    ?.tags?.find((t) => t.startsWith('deck:'));
  return tag ? tag.slice(5) : interiorFloorLabel(z);
}

export function listInteriorZLevels(dungeon: ActiveDungeonState): number[] {
  const zs = new Set(dungeon.nodes.map((n) => n.zLevel ?? 0));
  return Array.from(zs).sort((a, b) => a - b);
}

export function nodesOnInteriorFloor(dungeon: ActiveDungeonState, z: number): MapNode[] {
  return dungeon.nodes.filter((n) => (n.zLevel ?? 0) === z);
}

export function roomHasVerticalLink(dungeon: ActiveDungeonState, node: MapNode): boolean {
  const z = node.zLevel ?? 0;
  return node.connections.some((id) => {
    const t = dungeon.nodes.find((n) => n.id === id);
    return !!t && (t.zLevel ?? 0) !== z;
  });
}

function needsAuthoredInteriorRebuild(dungeon: ActiveDungeonState, placeHint?: string): boolean {
  if (!isInteriorMap(dungeon)) return true;
  // A ship's deck plan stays a ship on every visit (the place name may carry no ship word).
  if (dungeon.nodes.some((n) => (n.tags ?? []).some((t) => t.startsWith('deck:')))) return false;
  if (!isAuthoredInterior(dungeon)) return true;
  const place = placeHint || dungeon.dungeonName || '';
  const scale = interiorBuildingScale(place);
  const openRooms = dungeon.nodes.filter((n) => !n.isSecret).length;
  const allowZ = allowedInteriorZ(place, dungeon.nodes.map((n) => n.name));
  if (dungeon.nodes.some((n) => !allowZ(n.zLevel ?? 0))) return true;
  if (dungeon.nodes.some((n) => /^stairs?$/i.test(n.name) && !roomHasVerticalLink(dungeon, n))) return true;
  const authored = dungeon.nodes.filter((n) => !(n.tags ?? []).includes('room'));
  if (!burialFitsPlace(place) && authored.some((n) => BURIAL_ROOM.test(n.name))) return true;
  if (isRooflessPlace(place)) {
    if (openRooms < 2) return true;
  } else if (scale === 'shed' || scale === 'inside') {
    if (openRooms < 2) return true;
    const templateFloors = new Set((insideTemplateFor(place)?.layout ?? []).map((r) => r.z).filter(allowZ)).size;
    if (listInteriorZLevels(dungeon).length < templateFloors) return true;
  } else {
    if (openRooms < 5) return true;
    // Legacy 20n single-floor graphs: rebuild when the building wants multi-z.
    const zs = listInteriorZLevels(dungeon);
    if (zs.length < 2 && (allowZ(-1) || allowZ(1))) return true;
  }
  // Legacy equal-stamp rooms (pre-20q): rebuild for varied footprints + door edges.
  if (!dungeon.nodes.every((n) => n.footprint && n.footprint.w > 0 && n.footprint.h > 0)) return true;
  if (!dungeon.nodes.some((n) => (n.tags ?? []).includes('varied-footprint'))) return true;
  // Pre-29z3 plans drew rooms as islands with doors across empty gaps.
  const harvestedAddOn = dungeon.nodes.some((n) => (n.tags ?? []).includes('room'));
  if (!harvestedAddOn && floorPlanIssues(dungeon, { building: true, minRooms: 1 }).length) return true;
  return false;
}

/** Adjacent room slots for rare harvest add-ons — not a city block grid. */
const INTERIOR_SLOTS: Array<{ x: number; y: number }> = [
  { x: 1, y: 1 },
  { x: 1, y: 0 },
  { x: 2, y: 1 },
  { x: 1, y: 2 },
  { x: 0, y: 1 },
  { x: 2, y: 0 },
  { x: 0, y: 2 },
  { x: 0, y: 0 },
  { x: 3, y: 1 },
  { x: 2, y: 2 },
];

function nextInteriorSlot(dungeon: ActiveDungeonState, z = 0): { x: number; y: number } {
  const used = new Set(
    dungeon.nodes
      .filter((n) => (n.zLevel ?? 0) === z)
      .map((n) => `${n.coordinates?.x ?? 0},${n.coordinates?.y ?? 0}`)
  );
  return INTERIOR_SLOTS.find((slot) => !used.has(`${slot.x},${slot.y}`)) ?? { x: 3, y: 2 };
}

export type InteriorRoomSpec = {
  id: string;
  label: string;
  /** Top-left in continuous layout units (varied footprints — not a uniform grid stamp). */
  x: number;
  y: number;
  /** -1 = B1, 0 = 1F, 1 = 2F */
  z: number;
  w: number;
  h: number;
  links: string[];
  /** Optional edge overrides (e.g. damaged gap). Defaults: door / stairs / secret. */
  edgeKinds?: Record<string, InteriorEdgeKind>;
  isSecret?: boolean;
  entry?: boolean;
};

/** Single-floor sheds / booths — not every dump needs a cellar. */
export const SHED_LAYOUTS: InteriorRoomSpec[][] = [
  [
    { id: 'entry', label: 'Entry', x: 0.15, y: 1.4, z: 0, w: 1.2, h: 0.95, links: ['main'], entry: true },
    { id: 'main', label: 'Main room', x: 0, y: 0, z: 0, w: 1.75, h: 1.3, links: ['entry', 'back'] },
    { id: 'back', label: 'Back room', x: 1.9, y: 0.25, z: 0, w: 1.05, h: 0.9, links: ['main'] },
  ],
  [
    { id: 'entry', label: 'Entry', x: 0, y: 1.35, z: 0, w: 1.05, h: 0.9, links: ['hall'], entry: true },
    { id: 'hall', label: 'Hall', x: 1.15, y: 1.15, z: 0, w: 0.55, h: 1.25, links: ['entry', 'side', 'store'] },
    { id: 'side', label: 'Side room', x: 1.0, y: 0, z: 0, w: 1.15, h: 1.05, links: ['hall'] },
    { id: 'store', label: 'Storeroom', x: 1.85, y: 1.25, z: 0, w: 1.0, h: 0.85, links: ['hall'] },
  ],
];

/**
 * Seeded multi-floor footprints (original layouts — not licensed mansion geometry).
 * Stairs link z-levels; secret cellars stay locked until revealed.
 * Room sizes vary (corridors thin, halls wide) — not equal stamp squares.
 * 
 * ARCHITECTURAL LOGIC (2026-08-30P):
 * - Ground floor (1F) is the reference footprint
 * - Basement (B1) has similar or slightly smaller footprint
 * - Upper floors (2F) have similar or slightly smaller footprint
 * - Room counts are balanced across floors (no 7-room ground + 2-room upper)
 */
export const RUIN_LAYOUTS: InteriorRoomSpec[][] = [
  [
    // 1F: 5 rooms (entry, corridor, hall, side, stairs)
    { id: 'entry', label: 'Entry', x: 1.05, y: 2.45, z: 0, w: 1.15, h: 0.95, links: ['corridor'], entry: true },
    {
      id: 'corridor',
      label: 'Corridor',
      x: 1.25,
      y: 1.2,
      z: 0,
      w: 0.55,
      h: 1.2,
      links: ['entry', 'hall', 'side'],
    },
    {
      id: 'hall',
      label: 'Ruined hall',
      x: 0.55,
      y: 0,
      z: 0,
      w: 1.85,
      h: 1.15,
      links: ['corridor', 'stairs'],
    },
    { id: 'side', label: 'Side room', x: 0, y: 1.25, z: 0, w: 1.1, h: 1.0, links: ['corridor', 'store'] },
    { id: 'store', label: 'Storeroom', x: 0, y: 2.4, z: 0, w: 0.95, h: 0.85, links: ['side'], edgeKinds: { side: 'damaged' } },
    { id: 'stairs', label: 'Stairs', x: 2.55, y: 0.05, z: 0, w: 0.7, h: 0.85, links: ['hall', 'cellar', 'landing'] },
    // B1: 4 rooms (undercroft, cellar, vault, storage) — similar footprint to 1F
    { id: 'undercroft', label: 'Undercroft', x: 0.55, y: 0, z: -1, w: 1.85, h: 1.15, links: ['cellar', 'storage'] },
    { id: 'cellar', label: 'Cellar', x: 1.05, y: 1.25, z: -1, w: 1.3, h: 1.1, links: ['stairs', 'undercroft', 'vault'] },
    { id: 'vault', label: 'Vault', x: 2.4, y: 1.3, z: -1, w: 1.05, h: 0.9, links: ['cellar'], isSecret: true },
    { id: 'storage', label: 'Storage', x: 0, y: 1.25, z: -1, w: 1.0, h: 1.0, links: ['undercroft'] },
    // 2F: 4 rooms (landing, chamber, loft, alcove) — similar footprint to 1F
    { id: 'landing', label: 'Upper landing', x: 1.05, y: 1.2, z: 1, w: 1.1, h: 0.95, links: ['stairs', 'chamber', 'loft'] },
    { id: 'chamber', label: 'Upper chamber', x: 0.55, y: 0, z: 1, w: 1.85, h: 1.05, links: ['landing'] },
    { id: 'loft', label: 'Loft', x: 2.3, y: 1.15, z: 1, w: 1.35, h: 1.05, links: ['landing', 'alcove'] },
    { id: 'alcove', label: 'Alcove', x: 2.3, y: 2.3, z: 1, w: 1.0, h: 0.85, links: ['loft'] },
  ],
  [
    // 1F: 6 rooms (entry, ante, hall, passage, east, stairs)
    { id: 'entry', label: 'Entry', x: 0, y: 1.2, z: 0, w: 1.1, h: 1.0, links: ['ante', 'yard'], entry: true },
    {
      id: 'ante',
      label: 'Antechamber',
      x: 1.25,
      y: 1.1,
      z: 0,
      w: 1.25,
      h: 1.15,
      links: ['entry', 'hall', 'passage'],
    },
    {
      id: 'hall',
      label: 'Ruined hall',
      x: 2.65,
      y: 0.85,
      z: 0,
      w: 1.7,
      h: 1.35,
      links: ['ante', 'east', 'stairs'],
    },
    {
      id: 'passage',
      label: 'Passage',
      x: 1.4,
      y: 2.4,
      z: 0,
      w: 0.55,
      h: 1.05,
      links: ['ante', 'store'],
    },
    { id: 'east', label: 'Side chamber', x: 4.5, y: 1.05, z: 0, w: 1.15, h: 1.0, links: ['hall'] },
    { id: 'store', label: 'Storeroom', x: 1.2, y: 3.55, z: 0, w: 1.05, h: 0.85, links: ['passage'] },
    { id: 'stairs', label: 'Stairs', x: 3.0, y: 0, z: 0, w: 0.7, h: 0.75, links: ['hall', 'crypt', 'upper'] },
    { id: 'yard', label: 'Collapsed wing', x: 0, y: 0, z: 0, w: 1.0, h: 1.05, links: ['entry'], isSecret: true, edgeKinds: { entry: 'damaged' } },
    // B1: 5 rooms (crypt, ossuary, tomb, vault, reliquary) — similar footprint to 1F
    { id: 'crypt', label: 'Crypt', x: 2.6, y: 0.8, z: -1, w: 1.4, h: 1.15, links: ['stairs', 'ossuary', 'tomb'] },
    { id: 'ossuary', label: 'Ossuary', x: 1.15, y: 1.0, z: -1, w: 1.2, h: 1.0, links: ['crypt', 'vault'] },
    { id: 'tomb', label: 'Tomb chamber', x: 4.2, y: 0.9, z: -1, w: 1.15, h: 1.05, links: ['crypt'] },
    { id: 'vault', label: 'Vault', x: 0, y: 1.1, z: -1, w: 1.0, h: 0.95, links: ['ossuary', 'reliquary'], isSecret: true },
    { id: 'reliquary', label: 'Reliquary', x: 0, y: 2.2, z: -1, w: 0.95, h: 0.85, links: ['vault'], isSecret: true },
    // 2F: 5 rooms (upper, gallery, study, library, balcony) — similar footprint to 1F
    { id: 'upper', label: 'Upper hall', x: 2.5, y: 0.8, z: 1, w: 1.55, h: 1.2, links: ['stairs', 'gallery', 'study'] },
    { id: 'gallery', label: 'Gallery', x: 4.2, y: 0.85, z: 1, w: 1.3, h: 1.15, links: ['upper'] },
    { id: 'study', label: 'Study', x: 1.15, y: 1.0, z: 1, w: 1.2, h: 1.0, links: ['upper', 'library'] },
    { id: 'library', label: 'Library', x: 0, y: 1.1, z: 1, w: 1.05, h: 0.95, links: ['study', 'balcony'] },
    { id: 'balcony', label: 'Balcony', x: 0, y: 2.2, z: 1, w: 0.95, h: 0.85, links: ['library'] },
  ],
  [
    // 1F: 6 rooms (entry, west, east, south, hall, stairs)
    {
      id: 'entry',
      label: 'First chamber',
      x: 1.0,
      y: 1.15,
      z: 0,
      w: 1.35,
      h: 1.2,
      links: ['west', 'east', 'south'],
      entry: true,
    },
    { id: 'west', label: 'Corridor', x: 0, y: 1.25, z: 0, w: 0.9, h: 0.55, links: ['entry', 'hall'] },
    { id: 'east', label: 'Side room', x: 2.5, y: 1.2, z: 0, w: 1.1, h: 1.0, links: ['entry', 'store'] },
    { id: 'south', label: 'Passage', x: 1.25, y: 2.5, z: 0, w: 0.55, h: 1.1, links: ['entry', 'stairs'] },
    { id: 'hall', label: 'Ruined hall', x: 0, y: 0, z: 0, w: 1.55, h: 1.15, links: ['west', 'chamber'] },
    { id: 'chamber', label: 'Chamber', x: 1.7, y: 0.05, z: 0, w: 1.15, h: 1.0, links: ['hall'] },
    { id: 'store', label: 'Storeroom', x: 3.75, y: 1.25, z: 0, w: 0.95, h: 0.85, links: ['east'] },
    { id: 'stairs', label: 'Stairs', x: 1.15, y: 3.7, z: 0, w: 0.75, h: 0.8, links: ['south', 'cellar', 'landing'] },
    // B1: 5 rooms (cellar, vault, root, storage, archive) — similar footprint to 1F
    { id: 'cellar', label: 'Cellar', x: 1.0, y: 1.1, z: -1, w: 1.35, h: 1.2, links: ['stairs', 'vault', 'root'] },
    { id: 'vault', label: 'Vault', x: 0, y: 1.2, z: -1, w: 0.9, h: 0.95, links: ['cellar', 'storage'], isSecret: true },
    { id: 'root', label: 'Root cellar', x: 2.5, y: 1.15, z: -1, w: 1.1, h: 1.0, links: ['cellar', 'archive'] },
    { id: 'storage', label: 'Storage', x: 0, y: 0, z: -1, w: 1.55, h: 1.05, links: ['vault'] },
    { id: 'archive', label: 'Archive', x: 3.75, y: 1.2, z: -1, w: 0.95, h: 0.9, links: ['root'] },
    // 2F: 5 rooms (landing, loft, bedroom, wardrobe, solar) — similar footprint to 1F
    { id: 'landing', label: 'Upper landing', x: 1.0, y: 1.1, z: 1, w: 1.35, h: 1.2, links: ['stairs', 'loft', 'bedroom'] },
    { id: 'loft', label: 'Loft', x: 0, y: 1.2, z: 1, w: 0.9, h: 0.95, links: ['landing', 'wardrobe'] },
    { id: 'bedroom', label: 'Bedroom', x: 2.5, y: 1.15, z: 1, w: 1.1, h: 1.0, links: ['landing', 'solar'] },
    { id: 'wardrobe', label: 'Wardrobe', x: 0, y: 0, z: 1, w: 1.55, h: 1.05, links: ['loft'] },
    { id: 'solar', label: 'Solar', x: 3.75, y: 1.2, z: 1, w: 0.95, h: 0.9, links: ['bedroom'] },
  ],
];

/** 
 * Larger footprints for cathedrals / manors / circles — still original geometry.
 * 
 * ARCHITECTURAL LOGIC (2026-08-30P):
 * - Ground floor (1F) is the reference footprint
 * - Basement (B1) has similar footprint (crypts/cellars span the foundation)
 * - Upper floors (2F) have similar footprint (galleries/chambers above)
 * - Room counts are balanced across floors
 */
export const GRAND_LAYOUTS: InteriorRoomSpec[][] = [
  [
    // 1F: 7 rooms (narthex, nave, aisle, vestry, choir, sanctum, stairs)
    { id: 'entry', label: 'Narthex', x: 1.1, y: 2.55, z: 0, w: 1.3, h: 0.95, links: ['nave'], entry: true },
    {
      id: 'nave',
      label: 'Nave',
      x: 0.7,
      y: 1.05,
      z: 0,
      w: 2.0,
      h: 1.4,
      links: ['entry', 'aisle', 'choir', 'stairs'],
    },
    { id: 'aisle', label: 'Aisle', x: 0, y: 1.15, z: 0, w: 0.6, h: 1.35, links: ['nave', 'vestry'] },
    { id: 'vestry', label: 'Vestry', x: 0, y: 0, z: 0, w: 1.05, h: 1.0, links: ['aisle'] },
    { id: 'choir', label: 'Choir', x: 1.1, y: 0, z: 0, w: 1.35, h: 0.95, links: ['nave', 'sanctum'] },
    { id: 'sanctum', label: 'Sanctum', x: 2.55, y: 0, z: 0, w: 1.15, h: 1.05, links: ['choir'] },
    { id: 'stairs', label: 'Stairs', x: 2.85, y: 1.2, z: 0, w: 0.7, h: 0.85, links: ['nave', 'crypt', 'gallery'] },
    // B1: 6 rooms (crypt, reliquary, ossuary, tomb, vault, catacomb) — full undercroft
    { id: 'crypt', label: 'Crypt', x: 2.6, y: 1.0, z: -1, w: 1.45, h: 1.2, links: ['stairs', 'reliquary', 'ossuary'] },
    { id: 'reliquary', label: 'Reliquary', x: 1.15, y: 1.1, z: -1, w: 1.2, h: 1.0, links: ['crypt', 'vault'], isSecret: true },
    { id: 'ossuary', label: 'Ossuary', x: 2.7, y: 0, z: -1, w: 1.1, h: 0.95, links: ['crypt', 'tomb'] },
    { id: 'tomb', label: 'Tomb chamber', x: 1.0, y: 0, z: -1, w: 1.4, h: 0.9, links: ['ossuary'] },
    { id: 'vault', label: 'Vault', x: 0, y: 1.2, z: -1, w: 1.05, h: 0.95, links: ['reliquary', 'catacomb'] },
    { id: 'catacomb', label: 'Catacomb', x: 0, y: 0, z: -1, w: 0.95, h: 1.05, links: ['vault'], isSecret: true },
    // 2F: 6 rooms (gallery, belfry, organ, balcony, scriptorium, bell chamber) — full upper level
    { id: 'gallery', label: 'Gallery', x: 2.7, y: 1.05, z: 1, w: 0.55, h: 1.35, links: ['stairs', 'belfry', 'organ'] },
    { id: 'belfry', label: 'Belfry', x: 3.4, y: 1.15, z: 1, w: 1.0, h: 1.0, links: ['gallery', 'bell'] },
    { id: 'organ', label: 'Organ loft', x: 1.65, y: 1.1, z: 1, w: 1.0, h: 1.05, links: ['gallery', 'balcony'] },
    { id: 'balcony', label: 'Balcony', x: 1.0, y: 1.0, z: 1, w: 0.6, h: 1.2, links: ['organ', 'scriptorium'] },
    { id: 'scriptorium', label: 'Scriptorium', x: 0, y: 0.9, z: 1, w: 0.95, h: 1.15, links: ['balcony'] },
    { id: 'bell', label: 'Bell chamber', x: 3.5, y: 0, z: 1, w: 0.9, h: 1.0, links: ['belfry'] },
  ],
  [
    // 1F: 6 rooms (entry, foyer, salon, dining, study, stairs)
    { id: 'entry', label: 'Entry', x: 1.15, y: 2.5, z: 0, w: 1.15, h: 0.9, links: ['foyer'], entry: true },
    {
      id: 'foyer',
      label: 'Foyer',
      x: 0.95,
      y: 1.2,
      z: 0,
      w: 1.5,
      h: 1.2,
      links: ['entry', 'salon', 'stairs', 'study'],
    },
    { id: 'salon', label: 'Salon', x: 0, y: 1.15, z: 0, w: 0.85, h: 1.25, links: ['foyer', 'dining'] },
    { id: 'dining', label: 'Dining hall', x: 0, y: 0, z: 0, w: 1.2, h: 1.05, links: ['salon'] },
    { id: 'study', label: 'Study', x: 2.6, y: 1.25, z: 0, w: 1.1, h: 1.0, links: ['foyer'] },
    { id: 'stairs', label: 'Stairs', x: 1.25, y: 0, z: 0, w: 0.7, h: 1.05, links: ['foyer', 'cellar', 'landing'] },
    // B1: 5 rooms (cellar, wine, root, vault, storage) — full foundation
    { id: 'cellar', label: 'Cellar', x: 1.15, y: 1.15, z: -1, w: 1.3, h: 1.1, links: ['stairs', 'wine', 'root'] },
    { id: 'wine', label: 'Wine cellar', x: 0, y: 1.2, z: -1, w: 1.05, h: 0.95, links: ['cellar', 'storage'] },
    { id: 'root', label: 'Root cellar', x: 2.6, y: 1.2, z: -1, w: 1.1, h: 1.0, links: ['cellar'] },
    { id: 'vault', label: 'Vault', x: 1.2, y: 0, z: -1, w: 1.2, h: 1.0, links: ['cellar'], isSecret: true },
    { id: 'storage', label: 'Storage', x: 0, y: 0, z: -1, w: 1.05, h: 1.05, links: ['wine'] },
    // 2F: 5 rooms (landing, bedroom, library, dressing, solar) — full upper floor
    { id: 'landing', label: 'Upper landing', x: 1.1, y: 1.15, z: 1, w: 1.2, h: 1.0, links: ['stairs', 'bedroom', 'library'] },
    { id: 'bedroom', label: 'Bedroom', x: 0, y: 1.2, z: 1, w: 1.0, h: 0.95, links: ['landing', 'dressing'] },
    { id: 'library', label: 'Library', x: 2.45, y: 1.15, z: 1, w: 1.35, h: 1.15, links: ['landing', 'solar'] },
    { id: 'dressing', label: 'Dressing room', x: 0, y: 0, z: 1, w: 1.0, h: 1.05, links: ['bedroom'] },
    { id: 'solar', label: 'Solar', x: 2.5, y: 0, z: 1, w: 1.3, h: 1.0, links: ['library'] },
  ],
];

/** A place with no roof left (foundation, outline, shell): nothing stands above the ground floor. */
const ROOFLESS_PLACE =
  /\b(?:foundations?|footings?|outline|roofless|no roof|no walls|open to the sky|wall-?shell|shell|husk|burnt[- ]out|rubble|gutted)\b/i;
/** Still standing but broken: whatever was upstairs is not there to walk on. */
const DAMAGED_PLACE =
  /\b(?:ruin|ruins|ruined|collapsed|half-collapsed|caved-in|fallen (?:roof|ceiling)|burnt|burned|charred|wrecked|derelict)\b/i;
/** Fire takes the floors with it: no basement unless the place names one. */
const BURNT_PLACE = /\b(?:burnt|burned|charred|scorched|fire-gutted)\b/i;
const BASEMENT_WORD = /\b(?:basements?|cellars?|undercrofts?|crypts?|catacombs?|stairs? down|trapdoor)\b/i;
/** Places that bury their dead or keep relics: the only ones whose plan may hold crypt rooms. */
const SACRED_PLACE =
  /\b(?:chapel|church|kirk|temple|abbey|priory|monastery|shrine|cathedral|chantry|sanctum|sanctuary|circle|keep|castle|tomb|crypt|mausoleum|graveyard|cemetery|necropolis|ossuary)\b/i;
const BURIAL_ROOM = /\b(?:crypt|ossuary|tomb|reliquary|catacomb)s?\b/i;

function burialFitsPlace(place: string): boolean {
  return SACRED_PLACE.test(place ?? '');
}

export function isRooflessPlace(place: string): boolean {
  return ROOFLESS_PLACE.test(place ?? '');
}

export function isDamagedPlace(place: string): boolean {
  return isRooflessPlace(place) || DAMAGED_PLACE.test(place ?? '');
}

/**
 * Floors a place can have: roofless ground keeps 1F only, plus a basement when the place names one;
 * a damaged building keeps 1F and anything below, never an upper floor.
 */
function allowedInteriorZ(place: string, rooms: string[] = []): (z: number) => boolean {
  if (isRooflessPlace(place) || BURNT_PLACE.test(place ?? '')) {
    const basement = BASEMENT_WORD.test([place, ...rooms].join(' '));
    return (z) => z === 0 || (z < 0 && basement);
  }
  if (DAMAGED_PLACE.test(place ?? '')) return (z) => z <= 0;
  return () => true;
}

/** Ruin-layout room names / gaps that only fit a damaged building. */
const RUIN_ROOM_WORD = /^(?:ruined|collapsed|fallen|broken)\s+/i;

/** Room labels and edges follow the place: a stair to a floor that is not there is broken; an intact building has no ruin rooms. */
function fitLayoutToPlace(specs: InteriorRoomSpec[], place: string): InteriorRoomSpec[] {
  const damaged = isDamagedPlace(place);
  const zOf = new Map(specs.map((r) => [r.id, r.z]));
  return specs.map((r) => {
    const climbs = r.links.some((l) => zOf.has(l) && zOf.get(l) !== r.z);
    let label = r.label;
    if (/\bstairs?\b|\bladder\b/i.test(label) && !climbs) label = damaged ? 'Broken stair' : 'Landing';
    else if (!damaged && RUIN_ROOM_WORD.test(label)) {
      const rest = label.replace(RUIN_ROOM_WORD, '');
      label = rest.charAt(0).toUpperCase() + rest.slice(1);
    }
    const edgeKinds = !damaged && r.edgeKinds
      ? Object.fromEntries(Object.entries(r.edgeKinds).map(([k, v]) => [k, v === 'damaged' ? 'door' : v]))
      : r.edgeKinds;
    return { ...r, label, edgeKinds: edgeKinds as InteriorRoomSpec['edgeKinds'] };
  });
}

/**
 * A non-secret room whose only door is a secret, or whose door was filtered off,
 * gets a door to the nearest room already reachable from the entry.
 */
export function connectOrphanRooms(
  rooms: Array<{ id: string; x: number; y: number; z: number; secret?: boolean; entry?: boolean }>,
  links: Array<[string, string]>,
): Array<[string, string]> {
  const open = rooms.filter((r) => !r.secret);
  if (open.length <= 1) return links;
  const adj = new Map<string, Set<string>>();
  for (const r of open) adj.set(r.id, new Set());
  const add = (a: string, b: string) => {
    if (!adj.has(a) || !adj.has(b) || a === b) return;
    adj.get(a)!.add(b);
    adj.get(b)!.add(a);
  };
  for (const [a, b] of links) add(a, b);
  const entry = open.find((r) => r.entry)?.id ?? open[0]!.id;
  const reach = () => {
    const seen = new Set<string>([entry]);
    const q = [entry];
    while (q.length) {
      const id = q.pop()!;
      for (const n of adj.get(id) ?? []) {
        if (!seen.has(n)) {
          seen.add(n);
          q.push(n);
        }
      }
    }
    return seen;
  };
  let seen = reach();
  const next = links.map((pair) => [pair[0], pair[1]] as [string, string]);
  let guard = open.length;
  while (open.some((r) => !seen.has(r.id)) && guard > 0) {
    guard -= 1;
    const room = open.find((r) => !seen.has(r.id))!;
    let best = open.find((r) => seen.has(r.id)) ?? open[0]!;
    let bestD = Number.POSITIVE_INFINITY;
    for (const other of open) {
      if (!seen.has(other.id)) continue;
      const d = (room.x - other.x) ** 2 + (room.y - other.y) ** 2 + (room.z - other.z) ** 2 * 64;
      if (d < bestD) {
        bestD = d;
        best = other;
      }
    }
    next.push([room.id, best.id]);
    add(room.id, best.id);
    seen = reach();
  }
  return next;
}

/** Vessel template for a place: the established vessel id (place record / scene), else a ship word in the name. */
function vesselFor(place: string, vesselId?: string) {
  const byId = vesselId ? placeTemplateById(vesselId) : undefined;
  return byId?.layout ? byId : vesselTemplateForName(place);
}

function pickInteriorLayout(seed: string, place: string, rooms: string[] = [], vesselId?: string): InteriorRoomSpec[] {
  const rng = createHashRng(seed || 'interior', place || 'place', 'floor-plan');
  // Aboard a boat / ship: its hull and decks, never a land building.
  const vessel = vesselFor(place, vesselId)?.layout;
  const scale = interiorBuildingScale(place);
  const classic = !vessel && scale === 'inside' ? insideTemplateFor(place)?.layout : undefined;
  const premadeFamily = !vessel && !classic && !isDamagedPlace(place) ? familyForPlace(place) : undefined;
  const premade = premadeFamily
    ? instantiateBlueprint(pickBlueprint({ seed: seed || 'interior', key: place || 'place', familyId: premadeFamily.id }))
    : undefined;
  const customBuilding =
    /\b(house|hall|office|shop|counting|custom|residence|apartment|townhouse)\b/i.test(place) &&
    !/\b(ruin|damaged|alone|somewhere|damage)\b/i.test(place);
  const custom =
    !vessel && !classic && !premade && !isDamagedPlace(place) && customBuilding
      ? generateFloorplanInterior(seed || 'interior', place || 'building')
      : undefined;
  const inside = vessel ?? classic ?? premade ?? custom;
  const layouts = inside
    ? [inside]
    : scale === 'shed' ? SHED_LAYOUTS : scale === 'grand' ? GRAND_LAYOUTS : RUIN_LAYOUTS;
  const secular = burialFitsPlace(place) ? layouts : layouts.filter((l) => !l.some((r) => BURIAL_ROOM.test(r.label)));
  const pool = secular.length ? secular : layouts;
  const idx = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
  const allowZ = allowedInteriorZ(place, rooms);
  const kept = pool[idx]!.filter((r) => allowZ(r.z));
  const ids = new Set(kept.map((r) => r.id));
  const specs = fitLayoutToPlace(
    kept.map((r) => ({
      ...r,
      links: r.links.filter((l) => ids.has(l)),
      edgeKinds: r.edgeKinds ? { ...r.edgeKinds } : undefined,
      z: r.z,
      w: r.w,
      h: r.h,
    })),
    place
  );
  const links = specs.flatMap((r) => r.links.map((l) => [r.id, l] as [string, string]));
  return alignedInteriorLayout(packFloorRooms(specs, links));
}

/**
 * One building, one footprint: every floor takes the entry floor's room boxes and each landing
 * sits in the box of the stair it climbs from (floorPlan alignFloorStack).
 */
function alignedInteriorLayout(specs: InteriorRoomSpec[]): InteriorRoomSpec[] {
  const pairs = new Map<string, [string, string]>();
  for (const r of specs) {
    for (const l of r.links) {
      const key = r.id < l ? `${r.id}|${l}` : `${l}|${r.id}`;
      if (!pairs.has(key)) pairs.set(key, r.id < l ? [r.id, l] : [l, r.id]);
    }
  }
  const { rooms, links } = alignFloorStack(specs, [...pairs.values()], (id, z, box) => ({
    id,
    label: 'Storeroom',
    ...box,
    z,
    links: [],
  }));
  const adj = new Map(rooms.map((r) => [r.id, new Set<string>()]));
  for (const [a, b] of links) {
    adj.get(a)?.add(b);
    adj.get(b)?.add(a);
  }
  return rooms.map((r) => {
    const l = [...(adj.get(r.id) ?? [])];
    const ek = r.edgeKinds ? Object.fromEntries(Object.entries(r.edgeKinds).filter(([k]) => l.includes(k))) : undefined;
    return { ...r, links: l, edgeKinds: ek && Object.keys(ek).length ? (ek as InteriorRoomSpec['edgeKinds']) : undefined };
  });
}

/** Resolve door vs damaged/secret/stairs for a graph edge. */
export function resolveInteriorEdgeKind(from: MapNode, to: MapNode): InteriorEdgeKind {
  const tagged = from.edgeKinds?.[to.id] ?? to.edgeKinds?.[from.id];
  if (tagged) return tagged;
  // Secret wins over stairs so sealed cellars don't read as ordinary stairwells.
  if (from.isSecret || to.isSecret) return 'secret';
  if ((from.zLevel ?? 0) !== (to.zLevel ?? 0)) return 'stairs';
  return 'door';
}

/** Player/GM wording for an edge — never default normal links to “crack”. */
export function interiorExitNoun(kind: InteriorEdgeKind): string {
  switch (kind) {
    case 'damaged':
      return 'broken gap';
    case 'secret':
      return 'sealed passage';
    case 'stairs':
      return 'stairs';
    default:
      return 'doorway';
  }
}

export type InteriorRoomBox = { x: number; y: number; w: number; h: number };

/** Anchor for a door / broken-wall mark between two room boxes (not a center-to-center crack line). */
export function interiorDoorAnchor(
  a: InteriorRoomBox,
  b: InteriorRoomBox
): { x: number; y: number; orient: 'h' | 'v' } {
  const acx = a.x + a.w / 2;
  const acy = a.y + a.h / 2;
  const bcx = b.x + b.w / 2;
  const bcy = b.y + b.h / 2;
  const dx = bcx - acx;
  const dy = bcy - acy;
  if (Math.abs(dx) >= Math.abs(dy)) {
    const fromRight = dx > 0;
    const wallA = fromRight ? a.x + a.w : a.x;
    const wallB = fromRight ? b.x : b.x + b.w;
    const x = (wallA + wallB) / 2;
    const y0 = Math.max(a.y, b.y);
    const y1 = Math.min(a.y + a.h, b.y + b.h);
    const y = y1 > y0 ? (y0 + y1) / 2 : (acy + bcy) / 2;
    return { x, y, orient: 'v' };
  }
  const fromBelow = dy > 0;
  const wallA = fromBelow ? a.y + a.h : a.y;
  const wallB = fromBelow ? b.y : b.y + b.h;
  const y = (wallA + wallB) / 2;
  const x0 = Math.max(a.x, b.x);
  const x1 = Math.min(a.x + a.w, b.x + b.w);
  const x = x1 > x0 ? (x0 + x1) / 2 : (acx + bcx) / 2;
  return { x, y, orient: 'h' };
}

/** True when authored rooms are not all the same stamp size. */
export function interiorFootprintsAreVaried(nodes: MapNode[]): boolean {
  const keys = new Set(
    nodes
      .map((n) => n.footprint)
      .filter((f): f is { w: number; h: number } => !!f && f.w > 0 && f.h > 0)
      .map((f) => `${f.w.toFixed(2)}x${f.h.toFixed(2)}`)
  );
  return keys.size >= 2;
}

/** Visible (non-secret or unlocked) exits from the current interior node. */
export function listInteriorExitsFromHere(dungeon: ActiveDungeonState): Array<{
  name: string;
  kind: InteriorEdgeKind;
  noun: string;
}> {
  const here = dungeon.nodes.find((n) => n.id === dungeon.currentNodeId);
  if (!here) return [];
  return here.connections
    .map((id) => dungeon.nodes.find((n) => n.id === id))
    .filter((n): n is MapNode => !!n)
    .filter((n) => !n.isSecret || isInteriorSecretUnlocked(dungeon, n.id) || dungeon.visitedNodeIds.includes(n.id))
    .map((n) => {
      const kind = resolveInteriorEdgeKind(here, n);
      return { name: n.name, kind, noun: interiorExitNoun(kind) };
    });
}

function exitFacingLabel(
  here: MapNode,
  dest: MapNode
): 'north' | 'south' | 'east' | 'west' | null {
  const a = here.coordinates;
  const b = dest.coordinates;
  if (!a || !b) return null;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) < 0.04 && Math.abs(dy) < 0.04) return null;
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'east' : 'west';
  return dy > 0 ? 'south' : 'north';
}

/** Camera-relative L/R that fights the floor-plan — never a pad label. */
export function isCameraRelativePad(choice: string): boolean {
  return /\b(to the left|to the right|on your left|on your right|camera-left|camera-right|go left|go right|turn left|turn right)\b/i.test(
    choice ?? ''
  );
}

/** Named or cardinal token from the graph. No coords → doorway/stairs, never left/right. */
export function formatGraphExitToken(
  here: MapNode,
  dest: MapNode | undefined,
  noun: string,
  kind: InteriorEdgeKind
): string {
  const facing = dest ? exitFacingLabel(here, dest) : null;
  if (facing) return `${facing} ${noun}`;
  if (kind === 'stairs') return 'stairs';
  return 'doorway';
}

function graphExitPadLabel(here: MapNode, dest: MapNode | undefined, e: {
  name: string;
  kind: InteriorEdgeKind;
  noun: string;
}): string {
  const token = formatGraphExitToken(here, dest, e.noun, e.kind);
  if (e.kind === 'stairs' && !/\bnorth|south|east|west\b/i.test(token)) {
    return `Take the stairs to ${e.name}`;
  }
  return `Go through the ${token} to ${e.name}`;
}

/**
 * D-137 — inside a dungeon, the doors near the player are the visible ways out of the current room.
 * Returns null when the player is not inside a dungeon room map, so other places keep their place exits.
 * Unrevealed secret rooms are left out by listInteriorExitsFromHere until they are found.
 */
export function dungeonRoomDoorRows(state: {
  activeDungeon?: ActiveDungeonState | null;
  places?: Array<{ name: string; aliases?: string[]; kind?: string }> | null;
  journey?: unknown;
}): Array<{ id: string; label: string }> | null {
  const dungeon = state.activeDungeon;
  if (!dungeon || state.journey) return null;
  const card = dungeon.blueprintId === 'dungeon-card';
  if (!card && !isInteriorMap(dungeon)) return null;
  // A dungeon state with no room list has no room doors to read.
  if (!Array.isArray(dungeon.nodes)) return null;
  if (!card) {
    const title = dungeonTitle(dungeon.dungeonName).toLowerCase();
    const record = (state.places ?? []).find(
      (p) => p.name.toLowerCase() === title || (p.aliases ?? []).some((a) => a.toLowerCase() === title),
    );
    if (record?.kind !== 'dungeon') return null;
  }
  return listInteriorExitsFromHere(dungeon)
    .filter((e) => e.name.trim() && !isAtmospherePlaceName(e.name))
    .map((e) => ({ id: e.name, label: e.name }));
}

/** Choice pads from the floor-plan graph — named door / facing, not camera-left. */
export function graphExitPads(dungeon: ActiveDungeonState): string[] {
  const here = dungeon.nodes.find((n) => n.id === dungeon.currentNodeId);
  if (!here) return [];
  return listInteriorExitsFromHere(dungeon)
    .filter((e) => e.name.trim() && !/hangs heavy|this chamber|atmosphere/i.test(e.name))
    .map((e) => {
      const dest = dungeon.nodes.find((n) => n.name === e.name);
      return { e, dest };
    })
    .filter(({ dest }) => dest && dest.id !== here.id)
    .map(({ e, dest }) => graphExitPadLabel(here, dest, e))
    .slice(0, 4);
}

/** Legal floor-plan pad or a typed “to {room}” that matches an exit from HERE. */
export function matchGraphExitPad(
  dungeon: ActiveDungeonState | null | undefined,
  raw: string
): { nodeId: string; name: string } | null {
  if (!dungeon) return null;
  const act = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (!act) return null;
  const here = dungeon.nodes.find((n) => n.id === dungeon.currentNodeId);
  if (!here) return null;
  for (const e of listInteriorExitsFromHere(dungeon)) {
    const dest = dungeon.nodes.find((n) => n.name === e.name);
    if (!dest || dest.id === here.id) continue;
    const label = graphExitPadLabel(here, dest, e).replace(/\s+/g, ' ').trim();
    if (label.toLowerCase() === act.toLowerCase()) {
      return { nodeId: dest.id, name: dest.name };
    }
    const destRe = e.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b(?:to|toward)\\s+${destRe}\\b`, 'i').test(act)) {
      return { nodeId: dest.id, name: dest.name };
    }
    const namedTo = act.match(/\b(?:to|toward)\s+([^.,!?]+)/i)?.[1]?.trim();
    if (namedTo) continue;
    const face = exitFacingLabel(here, dest);
    if (
      face
      && new RegExp(`\\b${face}\\s+doorway\\b`, 'i').test(act)
      && /\b(?:go through|walk toward|leaving|doorway|door)\b/i.test(act)
    ) {
      return { nodeId: dest.id, name: dest.name };
    }
  }
  return null;
}

/** HERE label: dungeon title once, then the room — never “Infirmary — Infirmary”. */
export function dungeonHereLabel(dungeonName: string | undefined, nodeName: string | undefined): string {
  const room = (nodeName ?? '').replace(/\s+/g, ' ').trim();
  const title = dungeonTitle(dungeonName);
  if (!room) return title;
  if (!title || title.toLowerCase() === room.toLowerCase()) return room;
  return `${title} — ${room}`;
}

/**
 * Commit a legal floor-plan exit onto the dungeon node + HERE before the writer.
 * Street-map hub pins are other places (commitTravel owns them) — never nest as "Here — Hub".
 */
export function applyGraphExitTravel<T extends {
  activeDungeon?: ActiveDungeonState | null;
  currentLocation?: string;
  activeEncounter?: unknown;
  character?: Pick<Character, 'level' | 'skills'>;
}>(state: T, raw: string): T {
  if (state.activeEncounter) return state;
  const dungeon = state.activeDungeon;
  if (!dungeon || isStreetMap(dungeon)) return state;
  const hit = matchGraphExitPad(dungeon, raw);
  if (!hit) return state;
  const updatedDungeon = moveToNode(dungeon, hit.nodeId, skillRanksOf(state.character));
  if (updatedDungeon.currentNodeId === dungeon.currentNodeId) return state;
  const node = updatedDungeon.nodes.find((n) => n.id === updatedDungeon.currentNodeId);
  const placeName = node ? dungeonHereLabel(updatedDungeon.dungeonName, node.name) : hit.name;
  const facts = (state as { sceneFacts?: { roomProps?: PlaceProp[] } }).sceneFacts;
  return {
    ...state,
    activeDungeon: updatedDungeon,
    currentLocation: placeName,
    ...(facts ? { sceneFacts: { ...facts, roomProps: [...(node?.roomProps ?? [])] } } : {}),
  };
}

/** Prompt authority: exits from the current room with door vs gap language. */
export function formatInteriorExitAuthority(dungeon: ActiveDungeonState): string {
  const here = dungeon.nodes.find((n) => n.id === dungeon.currentNodeId);
  const exits = listInteriorExitsFromHere(dungeon);
  if (exits.length === 0) return 'Exits from here: none mapped yet.';
  const listed = exits.map((e) => {
    const dest = dungeon.nodes.find((n) => n.name === e.name);
    const token = here ? formatGraphExitToken(here, dest, e.noun, e.kind) : e.noun;
    return `${token}→${e.name}`;
  });
  return (
    `Exits from here: ${listed.join(', ')}. ` +
    'Prefer door / doorway / corridor into mapped adjacent rooms. ' +
    'Named or cardinal exits only. If a room has no coordinates, say the doorway or destination — never camera-left/right. ' +
    'Use crack / gap / broken wall only for broken gap or sealed passage edges — never as the default first exit.'
  );
}

/**
 * Explore / look-around authority for multi-room interiors.
 * Graph wins over "one room with a crack" improvisation.
 */
export function formatInteriorExploreAuthority(dungeon: ActiveDungeonState): string {
  const here = dungeon.nodes.find((n) => n.id === dungeon.currentNodeId);
  if (!here) return '';
  const exits = listInteriorExitsFromHere(dungeon);
  const doorish = exits.filter((e) => e.kind === 'door' || e.kind === 'stairs');
  const adj = exits.map((e) => e.name).join(', ') || 'none mapped';
  const roomCount = dungeon.nodes.filter((n) => !n.isSecret || dungeon.visitedNodeIds.includes(n.id)).length;
  const exitAuth = formatInteriorExitAuthority(dungeon);
  return (
    `${exitAuth} ` +
    `EXPLORE AUTHORITY (BINDING): You are in "${here.name}" inside a mapped ${roomCount}-room floor plan. ` +
    `Answer look-around / "tell me about each room" / explore-more with (1) concrete contents of THIS room ` +
    `(light, smell, debris, props from scene facts) then (2) named adjacent rooms via their mapped links (${adj}). ` +
    (doorish.length > 0
      ? `Do NOT claim this is one open room, that no doors remain intact, that there are no hallways, or that only a wall-gap exists — doorways/corridors are on the map. `
      : '') +
    `Damaged gaps only when an exit is typed broken gap. Unvisited mapped rooms stay fogged — name them from the graph, do not invent a contradictory layout.`
  );
}

function buildEdgeKindsForSpec(
  spec: InteriorRoomSpec,
  layout: InteriorRoomSpec[]
): Record<string, InteriorEdgeKind> {
  const kinds: Record<string, InteriorEdgeKind> = { ...(spec.edgeKinds ?? {}) };
  for (const linkId of spec.links) {
    if (kinds[linkId]) continue;
    const target = layout.find((r) => r.id === linkId);
    if (!target) continue;
    if (spec.isSecret || target.isSecret) kinds[linkId] = 'secret';
    else if (spec.z !== target.z) kinds[linkId] = 'stairs';
    else kinds[linkId] = 'door';
  }
  // Mirror explicit damaged/secret overrides onto reverse when present on peer.
  for (const peer of layout) {
    if (!spec.links.includes(peer.id)) continue;
    const rev = peer.edgeKinds?.[spec.id];
    if (rev && !spec.edgeKinds?.[peer.id]) kinds[peer.id] = rev;
  }
  return kinds;
}

function applyHarvestedRoomNames(nodes: MapNode[], rooms: string[], building: string): MapNode[] {
  const extras = uniqueNames(
    rooms.map((r) => shortRoomLabel(r)).filter((r) => r.length > 0),
    (n) => usableInteriorRoom(n) || ROOM_PHRASE.test(n)
  );
  let next = nodes.map((n) => ({ ...n }));
  for (const label of extras) {
    if (next.some((n) => n.name.toLowerCase() === label.toLowerCase())) continue;
    const target =
      next.find(
        (n) =>
          !n.isSecret &&
          GENERIC_ROOM_LABELS.has(n.name.toLowerCase()) &&
          !(n.tags ?? []).includes('here') &&
          !(n.tags ?? []).includes('renamed')
      ) ??
      next.find((n) => !n.isSecret && GENERIC_ROOM_LABELS.has(n.name.toLowerCase()) && !(n.tags ?? []).includes('renamed'));
    if (target) {
      next = next.map((n) =>
        n.id === target.id
          ? {
              ...n,
              name: label,
              description: `${label}, inside ${building}.`,
              tags: Array.from(new Set([...(n.tags ?? []), 'renamed'])),
            }
          : n
      );
      continue;
    }
    // Unlock a secret room when story names it.
    const secret = next.find(
      (n) => n.isSecret && GENERIC_ROOM_LABELS.has(n.name.toLowerCase()) && !(n.tags ?? []).includes('renamed')
    );
    if (secret && label.toLowerCase().includes(secret.name.toLowerCase().slice(0, 4))) {
      next = unlockInteriorSecretOnNodes(next, secret.id).map((n) =>
        n.id === secret.id
          ? {
              ...n,
              name: label,
              description: `${label}, inside ${building}.`,
              tags: Array.from(new Set([...(n.tags ?? []), 'renamed', 'secret-unlocked'])),
            }
          : n
      );
    }
  }
  return next;
}

function unlockInteriorSecretOnNodes(nodes: MapNode[], secretId: string): MapNode[] {
  return nodes.map((n) => {
    let next = n;
    if (n.id === secretId) {
      next = {
        ...n,
        tags: Array.from(new Set([...(n.tags ?? []), 'secret-unlocked'])),
      };
    }
    const secrets = next.hidden?.secrets;
    if (!secrets?.length) return next;
    let changed = false;
    const updated = secrets.map((s) => {
      if (s.unlocksNodeId === secretId && !s.revealed) {
        changed = true;
        return { ...s, revealed: true };
      }
      return s;
    });
    if (!changed) return next;
    return {
      ...next,
      hidden: {
        traps: next.hidden?.traps ?? [],
        lootables: next.hidden?.lootables ?? [],
        secrets: updated,
        mobs: next.hidden?.mobs ?? [],
        looseItems: next.hidden?.looseItems,
      },
    };
  });
}

/** Mark a secret passage open (skill / story discovery). */
export function revealInteriorSecret(
  dungeon: ActiveDungeonState,
  secretNodeId: string
): ActiveDungeonState {
  if (!isInteriorMap(dungeon)) return dungeon;
  if (!dungeon.nodes.some((n) => n.id === secretNodeId && n.isSecret)) return dungeon;
  return {
    ...dungeon,
    nodes: unlockInteriorSecretOnNodes(dungeon.nodes, secretNodeId),
  };
}

/**
 * Code-authored indoor floor plan (full building outline).
 * Seeded multi-room graph — not hub-and-spoke harvest-only.
 */
export function buildInteriorFloorPlan(
  place: string,
  rooms: string[] = [],
  parentCoords?: Location3D,
  seed = 'interior',
  /** Established vessel template id (the scene put the player aboard), sticky per place. */
  vesselId?: string
): ActiveDungeonState {
  const rawHere = place.replace(/\s+/g, ' ').trim();
  const building = shortBuildingTitle(usableInteriorHere(rawHere) ? rawHere : 'Interior');
  const layout = pickInteriorLayout(seed, rawHere || building, rooms, vesselId);
  const entry = layout.find((r) => r.entry) ?? layout[0]!;

  const decks = vesselFor(rawHere, vesselId)?.decks;
  let nodes: MapNode[] = layout.map((spec) => {
    const tags = ['interior', 'authored', 'varied-footprint'];
    if (decks?.[spec.z]) tags.push(`deck:${decks[spec.z]}`);
    if (spec.entry) tags.push('here', 'entry');
    if (spec.isSecret) tags.push('secret');
    const edgeKinds = buildEdgeKindsForSpec(spec, layout);
    const hidden = spec.isSecret
      ? undefined
      : {
          traps: [] as NodeHidden['traps'],
          lootables: [] as NodeHidden['lootables'],
          secrets: layout
            .filter((s) => s.isSecret && spec.links.includes(s.id))
            .map((s) => ({
              id: `${spec.id}_to_${s.id}`,
              clue: 'A sealed passage — find the catch or force it with the right skill.',
              revealed: false,
              unlocksNodeId: s.id,
            })),
          mobs: [] as NodeHidden['mobs'],
        };
    return {
      id: spec.id,
      name: spec.label,
      description: spec.entry
        ? `You are here: ${spec.label}.`
        : `${spec.label}, inside ${building}.`,
      connections: [...spec.links],
      coordinates: { x: spec.x, y: spec.y },
      footprint: { w: spec.w, h: spec.h },
      edgeKinds,
      zLevel: spec.z,
      tags,
      isSecret: !!spec.isSecret,
      hidden,
    };
  });

  nodes = applyHarvestedRoomNames(nodes, rooms, building);

  return {
    blueprintId: INTERIOR_MAP_BLUEPRINT,
    dungeonName: building,
    tier: 4,
    dangerTier: undefined,
    parentCoordinates: parentCoords,
    currentZLevel: entry.z,
    currentNodeId: entry.id,
    visitedNodeIds: [entry.id],
    clearedNodeIds: [],
    nodes,
  };
}

export function presentInteriorMap(
  dungeon: ActiveDungeonState,
  fallbackPlace?: string,
  seed = 'interior'
): ActiveDungeonState {
  if (!isInteriorMap(dungeon)) return dungeon;
  const fallbackRaw = (fallbackPlace ?? '').replace(/\s+/g, ' ').trim();
  const titleSource = usableInteriorHere(dungeon.dungeonName)
    ? dungeon.dungeonName
    : usableInteriorHere(fallbackRaw)
      ? fallbackRaw
      : 'Interior';
  const title = shortBuildingTitle(titleSource);

  if (needsAuthoredInteriorRebuild(dungeon, fallbackRaw || title)) {
    const harvested = dungeon.nodes
      .filter((n) => !GENERIC_ROOM_LABELS.has(n.name.toLowerCase()))
      .map((n) => n.name);
    const rebuilt = buildInteriorFloorPlan(fallbackRaw || title, harvested, dungeon.parentCoordinates, seed);
    const keepCurrent = rebuilt.nodes.some((n) => n.id === dungeon.currentNodeId)
      ? dungeon.currentNodeId
      : rebuilt.currentNodeId;
    const keepNode = rebuilt.nodes.find((n) => n.id === keepCurrent);
    return {
      ...rebuilt,
      visitedNodeIds: Array.from(
        new Set([rebuilt.currentNodeId, ...dungeon.visitedNodeIds.filter((id) => rebuilt.nodes.some((n) => n.id === id))])
      ),
      currentNodeId: keepCurrent,
      currentZLevel: keepNode?.zLevel ?? rebuilt.currentZLevel,
    };
  }

  const keep: MapNode[] = [];
  for (const n of dungeon.nodes) {
    const isHere = n.id === dungeon.currentNodeId || (n.tags ?? []).includes('entry');
    const label = shortRoomLabel(n.name, isHere ? 'Entry' : 'Chamber');
    const junk = isHere ? !usableInteriorHere(n.name) && label === 'Chamber' && n.name.length > MAX_ROOM_LABEL : false;
    if (junk && !isHere) continue;
    const essay =
      n.name.length > MAX_ROOM_LABEL
      || isAtmospherePlaceName(n.name)
      || /\balone in\b|\boff the\b|\bsomewhere\b/i.test(n.name);
    keep.push({
      ...n,
      name: essay || (isHere && n.name === dungeon.dungeonName) ? label : shortRoomLabel(n.name, n.name),
      description: isHere ? `You are here: ${label}.` : n.description,
    });
  }
  if (keep.length === 0) {
    return buildInteriorFloorPlan(title, [], dungeon.parentCoordinates, seed);
  }
  const ids = new Set(keep.map((n) => n.id));
  const entryId = keep.find((n) => (n.tags ?? []).includes('entry'))?.id ?? keep[0]!.id;
  const currentId = ids.has(dungeon.currentNodeId) ? dungeon.currentNodeId : entryId;
  const currentKeep = keep.find((n) => n.id === currentId);
  return {
    ...dungeon,
    dungeonName: title,
    nodes: keep.map((n) => ({ ...n, connections: n.connections.filter((c) => ids.has(c)) })),
    visitedNodeIds: Array.from(
      new Set([...dungeon.visitedNodeIds.filter((id) => ids.has(id)), entryId])
    ),
    currentNodeId: currentId,
    currentZLevel: currentKeep?.zLevel ?? dungeon.currentZLevel,
  };
}

export function addRoomToInteriorMap(dungeon: ActiveDungeonState, room: string): ActiveDungeonState {
  dungeon = presentInteriorMap(dungeon);
  const name = shortRoomLabel(room.replace(/\s+/g, ' ').trim());
  if (!name || (!usableInteriorRoom(name) && !ROOM_PHRASE.test(name))) return dungeon;
  if (dungeon.nodes.some((n) => n.name.toLowerCase() === name.toLowerCase())) return dungeon;

  if (isAuthoredInterior(dungeon)) {
    const renamed = applyHarvestedRoomNames(dungeon.nodes, [name], dungeon.dungeonName);
    if (renamed.some((n, i) => n.name !== dungeon.nodes[i]?.name || n.tags?.join() !== dungeon.nodes[i]?.tags?.join())) {
      // Also unlock secrets when the harvested name matches a secret room label.
      let nodes = renamed;
      for (const n of nodes) {
        if (
          n.isSecret &&
          !isInteriorSecretUnlocked({ ...dungeon, nodes }, n.id) &&
          name.toLowerCase() === n.name.toLowerCase()
        ) {
          nodes = unlockInteriorSecretOnNodes(nodes, n.id);
        }
      }
      return { ...dungeon, nodes };
    }
  }

  if (dungeon.nodes.length >= 16) return dungeon;
  const id = `room_${dungeon.nodes.length}`;
  const here = dungeon.nodes.find((n) => n.id === dungeon.currentNodeId) ?? dungeon.nodes[0];
  const z = here?.zLevel ?? dungeon.currentZLevel ?? 0;
  const size = { w: 1.05, h: 0.95 };
  const slot = here
    ? attachBeside(planRoomOf(here), size, dungeon.nodes.map(planRoomOf))
    : { ...nextInteriorSlot(dungeon, z), ...size };
  const node: MapNode = {
    id,
    name,
    description: `${name}, inside ${dungeon.dungeonName}.`,
    connections: here ? [here.id] : [],
    coordinates: { x: slot.x, y: slot.y },
    zLevel: z,
    footprint: size,
    edgeKinds: here ? { [here.id]: 'door' } : undefined,
    tags: ['interior', 'room', 'varied-footprint'],
  };
  const nodes = dungeon.nodes.map((n) =>
    n.id === here?.id
      ? {
          ...n,
          connections: [...n.connections, id],
          edgeKinds: { ...(n.edgeKinds ?? {}), [id]: 'door' } as MapNode['edgeKinds'],
        }
      : n
  );
  return {
    ...dungeon,
    nodes: [...nodes, node],
    visitedNodeIds: dungeon.visitedNodeIds,
  };
}

function sameAreaMap(a: ActiveDungeonState | null | undefined, b: ActiveDungeonState | null | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  if (a.blueprintId !== b.blueprintId || a.dungeonName !== b.dungeonName || a.currentNodeId !== b.currentNodeId) {
    return false;
  }
  if (a.nodes.length !== b.nodes.length) return false;
  return a.nodes.every((n, i) => {
    const o = b.nodes[i];
    return (
      !!o &&
      n.id === o.id &&
      n.name === o.name &&
      !!n.isSecret === !!o.isSecret &&
      (n.zLevel ?? 0) === (o.zLevel ?? 0) &&
      (n.tags ?? []).join() === (o.tags ?? []).join()
    );
  });
}

/**
 * Street grid outdoors; full building outline indoors (RE-like fog of exploration).
 * Replaces a wrongly built local-area cathedral map on the next Map open.
 */
export function resolvePlayAreaMap(
  existing: ActiveDungeonState | null | undefined,
  place: string,
  landmarks: string[] = [],
  parentCoords?: Location3D,
  seed = 'interior',
  opts?: {
    visitedLandmarkNames?: string[];
    /** Outdoor camera lock — do not author Entry/Foyer without a travel commit. */
    allowInterior?: boolean;
    /** Caves / mines / crypts: the site's dungeon card drawn as a plan (built by the caller). */
    underground?: (place: string) => ActiveDungeonState;
    /** Established vessel template id for this place (vesselPlace.placeVessel). */
    vessel?: string;
  }
): ActiveDungeonState | null {
  if (isExplorableDungeon(existing ?? null)) return existing ?? null;
  const here = (place ?? '').replace(/\s+/g, ' ').trim();
  let next: ActiveDungeonState | null = null;
  if (opts?.allowInterior !== false && isUndergroundPlace(here)) {
    const drawn = existing && isInteriorMap(existing) && existing.nodes.some((n) => (n.tags ?? []).includes('underground'));
    if (drawn && (existing.siteName ?? existing.dungeonName) === here) return existing;
    return opts?.underground ? opts.underground(here) : (existing ?? null);
  }
  const street = existing && isStreetMap(existing) && !streetMapIsElsewhere(existing, here) ? existing : null;
  if (opts?.allowInterior === false) {
    if (street) {
      next = presentLocalAreaMap(street, here || street.dungeonName);
      for (const named of landmarks) next = addLandmarkToLocalMap(next, named);
    } else if (here || existing) {
      next = buildLocalAreaMap(
        here || existing?.dungeonName || 'Local streets',
        landmarks,
        parentCoords ?? existing?.parentCoordinates,
        { visitedLandmarkNames: opts?.visitedLandmarkNames }
      );
    }
    if (existing && sameAreaMap(next, existing)) return existing;
    return next;
  }
  if (isInteriorPlace(here) || opts?.vessel) {
    const rooms = landmarks.filter((n) => n.toLowerCase() !== here.toLowerCase());
    const shipMap = (d: ActiveDungeonState) => d.nodes.some((n) => (n.tags ?? []).some((t) => t.startsWith('deck:')));
    // Newly established as aboard a vessel: redraw an old land plan once as the ship.
    const staleLand = !!opts?.vessel && !!existing && isInteriorMap(existing) && !shipMap(existing);
    if (existing && isInteriorMap(existing) && !staleLand && !needsAuthoredInteriorRebuild(existing, here)) {
      next = presentInteriorMap(existing, here, seed);
      for (const room of rooms) next = addRoomToInteriorMap(next, room);
    } else {
      next = buildInteriorFloorPlan(here, rooms, parentCoords ?? existing?.parentCoordinates, seed, opts?.vessel);
      if (existing && isInteriorMap(existing)) {
        const keepVisited = existing.visitedNodeIds.filter((id) => next!.nodes.some((n) => n.id === id));
        const keepCurrent = next.nodes.some((n) => n.id === existing.currentNodeId)
          ? existing.currentNodeId
          : next.currentNodeId;
        const keepNode = next.nodes.find((n) => n.id === keepCurrent);
        next = {
          ...next,
          currentNodeId: keepCurrent,
          currentZLevel: keepNode?.zLevel ?? next.currentZLevel,
          visitedNodeIds: Array.from(new Set([next.currentNodeId, ...keepVisited])),
        };
      }
    }
  } else if (street) {
    next = presentLocalAreaMap(street, here || street.dungeonName);
    for (const named of landmarks) next = addLandmarkToLocalMap(next, named);
    // Fog hub pins until visited (keep here + prior non-hub visits + visited hubs).
    if (opts?.visitedLandmarkNames) {
      const visitedExtra = new Set(opts.visitedLandmarkNames.map((n) => n.trim().toLowerCase()));
      const hubKeys = new Set(landmarks.map((n) => n.trim().toLowerCase()).filter(Boolean));
      next = {
        ...next,
        visitedNodeIds: next.nodes
          .filter((n) => {
            if (n.id === next!.currentNodeId || (n.tags ?? []).includes('here')) return true;
            if (visitedExtra.has(n.name.toLowerCase())) return true;
            if (hubKeys.has(n.name.toLowerCase())) return false;
            return next!.visitedNodeIds.includes(n.id);
          })
          .map((n) => n.id),
      };
    }
  } else if (here || existing) {
    next = buildLocalAreaMap(
      here || existing?.dungeonName || 'Local streets',
      landmarks,
      parentCoords ?? existing?.parentCoordinates,
      { visitedLandmarkNames: opts?.visitedLandmarkNames }
    );
  }
  if (existing && sameAreaMap(next, existing)) return existing;
  return next;
}