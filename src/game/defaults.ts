import type { Container, GameState, EngineMode, Item, Settings } from './types';
import { getDefaultArchetype, type CampaignArchetype } from './archetypes';
import { ACCESSIBILITY_DEFAULTS } from './accessibility';
import { formatCampaignStoryName } from '@/data/campaigns';
import { emptyWorldLedger } from './worldSim';
import { syncContainerOccupancy } from './inventory';
import { fitKitToPocket, pocketOnlyKit, rollSystemHousing } from './systemHousing';
import { lifelineFor } from './rules/death';
import { modeProfile } from './rules/modeProfile';
import { dndXpToNext } from './xpRules';
import { levelBar } from './rules/xpPace';

/** Bump this to retire every older local/cloud/Drive save after a playtest wipe. */
export const CURRENT_SAVE_VERSION = 2;

/** New Game pools. Save repair uses the same starting HP/MP when a sheet cannot derive them. */
export const STARTING_HP = 24;
export const STARTING_MP = 12;
export const STARTING_SP = 20;

export function isPlayableSave(state: GameState | null | undefined): state is GameState {
  return !!state
    && typeof state.saveId === 'string'
    && state.saveId.trim().length > 0
    && (state.version ?? 0) >= CURRENT_SAVE_VERSION;
}

/** Old leftover-pocket saves that still carry a body bag: same pocket rule the kit builders use. */
export function fitKitToHousing(state: GameState): GameState {
  if (!pocketOnlyKit(state.systemHousing)) return state;
  const inventory = Array.isArray(state.inventory) ? state.inventory : [];
  const containers = Array.isArray(state.containers) ? state.containers : [];
  const fitted = fitKitToPocket(inventory, containers);
  const same =
    fitted.containers.length === containers.length
    && fitted.inventory.length === inventory.length
    && fitted.inventory.every((i, n) => i === inventory[n])
    && fitted.containers.every((c, n) => c === containers[n]);
  if (same) return state;
  return syncContainerOccupancy({ ...state, ...fitted });
}

function starterKit(): { inventory: Item[]; containers: Container[] } {
  return {
    inventory: [
      {
        id: 'starter-weapon',
        name: 'Worn Iron Shortsword',
        rarity: 'Common',
        quantity: 1,
        equipped: true,
        slot: 'Main Hand',
        containerId: 'starter-satchel',
        provenance: 'On you when you arrived',
        description: 'A nicked iron blade. 1d6 slashing. Worn but serviceable.',
        itemType: 'weapon',
        modifiers: { STR: 1 },
      },
      {
        id: 'starter-armor',
        name: 'Patched Leather Tunic',
        rarity: 'Common',
        quantity: 1,
        equipped: true,
        slot: 'Body',
        containerId: 'starter-satchel',
        provenance: 'On you when you arrived',
        description: 'Scuffed leather. Better than a shirt.',
        itemType: 'armor',
        modifiers: { CON: 1 },
      },
      {
        id: 'starter-potion',
        name: 'Minor Healing Draught',
        rarity: 'Common',
        quantity: 3,
        containerId: 'starter-satchel',
        provenance: 'On you when you arrived',
        description: 'Restores 2d4+2 HP.',
      },
    ],
    containers: [
      { id: 'starter-satchel', name: 'Worn Satchel', capacity: 20, used: 3, modifier: 'none', itemIds: ['starter-weapon', 'starter-armor', 'starter-potion'], storageType: 'General', kind: 'physical', equipped: true, slot: 'Container' },
    ],
  };
}

export function createInitialState(
  storyName?: string,
  engineMode: EngineMode = 'litrpg',
  archetype?: CampaignArchetype,
  openerSeed?: string,
): GameState {
  const now = Date.now();
  const defaultStory = formatCampaignStoryName('New Campaign', new Date(now));
  const seed = openerSeed?.trim() || Math.random().toString(36).slice(2, 10);
  const systemHousing = engineMode === 'litrpg' ? rollSystemHousing(seed) : undefined;
  const base = starterKit();
  const kit = pocketOnlyKit(systemHousing) ? fitKitToPocket(base.inventory, base.containers) : base;
  return syncContainerOccupancy({
    version: CURRENT_SAVE_VERSION,
    saveId: crypto.randomUUID(),
    storyName: storyName || defaultStory,
    storyStartedAt: now,
    engineMode,
    campaignArchetype: archetype ?? getDefaultArchetype(engineMode),
    lastUpdated: now,
    ledgerRevision: 0,
    character: {
      name: 'Unknown Survivor',
      level: 1,
      xp: 0,
      xpToNext: modeProfile(engineMode).xpBar === 'srd' ? dndXpToNext(1) : levelBar(engineMode, 1),
      hp: STARTING_HP,
      maxHp: STARTING_HP,
      mp: STARTING_MP,
      maxMp: STARTING_MP,
      sp: STARTING_SP,
      maxSp: STARTING_SP,
      attributes: { STR: 14, DEX: 12, CON: 14, INT: 12, WIS: 10, CHA: 10 },
      conditions: [],
      bio: 'Someone already living in this world when the story begins.',
      // Do not assume a human body or generic adventurer clothing. Character creation or a
      // later <visual-update> supplies the canonical physical description; image prompts
      // safely fall back to bio/name while it is empty.
      appearance: '',
      ...(lifelineFor(engineMode) ? { lifeline: lifelineFor(engineMode) } : {}),
    },
    inventory: kit.inventory,
    containers: kit.containers,
    materials: [],
    companions: [],
    quests: [],
    droppedQuests: [],
    shrines: [],
    bestiary: [],
    relationships: [],
    log: [
      {
        id: 'intro-1',
        turn: 0,
        role: 'system',
        content: 'New journey initialized. Configure your character in Settings, or begin play.',
        timestamp: Date.now(),
      },
    ],
    rolls: [],
    turn: 0,
    seed,
    ...(systemHousing ? { systemHousing } : {}),
    pendingImagePrompt: null,
    lorebook: [],
    timeline: [],
    campaignBibleId: null,
    campaignBibleSnapshot: null,
    campaignPremise: null,
    storyStartTextTurnsRemaining: 0,
    npcMemories: [],
    locationSheet: null,
    previousLocationSheet: null,
    lootPity: { byTier: {} },
    tutorialProgress: {
      completed: {},
      firstChestUncommonBiasPending: true,
      fullStatusUnlocked: false,
      stickyFailScheduled: false,
    },
    places: [],
    campaignMemory: {
      campaignSummary: null,
      personalitySummary: null,
      turnSummaries: [],
      pins: [],
      consequences: [],
      lastCampaignSummaryTurn: 0,
      lastTurnSummaryTurn: 0,
    },
    statusReveal: 'minimal',
    pendingTurn: null,
    stateTxLog: [],
    campaignContract: null,
    campaignDivergences: [],
    hookArc: undefined,
    recentBeatFingerprints: [],
    gold: 0,
    properties: [],
    worldLedger: emptyWorldLedger(),
    gmStrictness: 'standard',
    statDisplayMode: 'inline',
    turnFrameTheme: { icon: '🎲', accentColor: 'cyan-400', frameStyle: 'minimal-holo' },
    currentCoordinates: { q: 0, r: 0, tier: 2, z: 0 },
    activeEncounter: null,
  });
}

export function createDefaultSettings(): Settings {
  return {
    ...ACCESSIBILITY_DEFAULTS,
    ttsEnabled: false,
    ttsVoiceURI: '',
    sttEnabled: false,
    diceAnimation: 'normal',
    showRollHints: true,
    contentMode: 'adult',
    kidModeLocked: false,
    contentPin: null,
    maturityTier: 'pg13',
    sexualContent: false,
    substanceUse: true,
    darkThemes: 'implied',
    byokModeEnabled: false,
    byokDisclaimerAccepted: false,
    confirmContentRewrites: true,
    geminiApiKey: '',
    openrouterApiKey: '',
    fluxApiKey: '',
    aiProvider: 'openrouter',
    customModelId: '',
    baseUrl: '',
    imageProvider: 'flux',
    imageBaseUrl: '',
    imageApiKey: '',
    imageEndpointType: 'openai',
    imageModel: '',
    subscriptionTier: 'free',
    videoProvider: 'none',
    videoBaseUrl: '',
    videoApiKey: '',
    videoModel: '',
    postLoginBehavior: 'MAIN_MENU',
    visualMode: 'classic',
    classicMemorableImages: false,
    comicLayout: 'paged',
    comicReadingDirection: 'ltr',
    bgMode: 'static',
    bgOpacity: 40,
    artStylePreset: 'classic-book',
    colorVariant: 'default',
    uiThemeId: 'theme.integration-blue',
    fontPackId: 'font.cold-registrar',
    diceCosmeticId: 'dice.system-holo',
    voicePackId: 'voice.cold-registrar',
    turnFrameCosmeticId: 'frame.glitch-static',
    systemWindowCosmeticId: '',
    panelFrequency: 'balanced',
    halftoneOverlay: true,
    sfxPopups: true,
    speechBubbles: true,
    panelBorderIntensity: 'bold',
    gmStrictness: 'standard',
    statDisplayMode: 'inline',
    statVerbosity: 'core',
    statFrequency: 'every-5-turns',
    perspective: 'hybrid',
    perspectiveDefaultRev: 1,
    gmVoiceProfileId: 'cold-system',
    violenceLevel: 'mild',
    cursingLevel: 'mild',
    readingLevel: 'plain',
    romanceSubplots: false,
    haremContent: false,
    statScreensEnabled: true,
    dndMode: false,
    mapTriggerMode: 'tactical',
    fogRevealThreshold: 'adjacent',
    combatFrequency: 50,
    combatResolveMode: 'full',
    socialRoleplay: 50,
    worldBuilding: 50,
    strictEncumbrance: false,
    requireTurnConfirm: false,
    secretDeathSaves: false,
    cleaveMechanics: false,
    flankingAdvantage: false,
    ttRulesVersion: 'srd-5.2.1',
    ttStatMethod: 'choose',
    ttStartingLevel: 1,
    ttProgression: 'xp',
    ttDiceVisibility: 'open',
    ttEncounterDifficulty: 'normal',
    ttSoloScaling: false,
    ttSidekick: 'none',
    ttDeathRule: 'srd',
    ttRestVariant: 'standard',
    ttCritRule: 'double-dice',
    ttHeroicInspiration: true,
    ttTravelPace: 'normal',
    preferFullResponse: false,
    fastSetupChips: false,
    showPlayerLines: false,
  };
}