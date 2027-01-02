/**
 * Pass 27 — Astra 6-rule writer prompt and 5 engine invariants.
 * Offline writer double only — no OpenRouter calls.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings, createInitialState } from '../game/defaults';
import { clampSystemHousing } from '../game/systemHousing';
import { parsePlayerSteps, sheetContextFromState } from '../game/intentParser';
import { buildCompletedEventPacket } from '../game/completedEventPacket';
import { sealSettledTurn, composeSettledPage, composedPageHasRequiredParts } from '../game/turnPrimaryEvent';
import { resolveTurnHeadless } from '../game/resolveTurn';
import { enableAutoplayTestLab } from '../game/testLab';
import { setActiveSubscriptionTier } from '../game/subscriptionTiers';
import { pinDice } from '../game/seededRng';
import { mulberry32 } from '../game/fatePick';
import { applyTabletopSheet, resolveSheet } from '../game/tabletop/characterBuild';
import { DEFAULT_HOUSE_RULES } from '../game/rules/houseRules';
import { engineOwnedWriterPage } from '../game/talkEnvelope';
import { assembleWriterSystemPrompt } from '../game/masterPrompt';
import { finalizeWriterPage } from '../game/writerTurn';
import type { GameState, Settings } from '../game/types';

vi.mock('../game/aiService', async (orig) => (await import('./replayBank/writerQueue')).mockAiService(await orig()));

const TRY_AGAIN = /The storyteller didn't answer|Try again/i;
const CANNED = /answered from what they knew|I can speak to|The answer stayed with the question/i;
const DOES_NOT_KNOW = /\b[A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)? does not know\./;
const BARE_SPOKE = /\bJax spoke to [A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)?\./;
const INTERNAL_ID = /\breading_people\b|\binformant\b|Manner:\s*Cowardly/i;

const STORY_T3 = 'Ask Lisle Moss where the blacksmith is and where the forge is.';
const STORY_T23 = 'I barter to buy iron from Rhea Fenwick.';
const STORY_T49 = 'I take stock of what I carry, what I have made, and what I still need.';
const STORY_T94 = 'I check what smithing skill I have gained, what I have forged, and how Lisle Moss regards me now.';
const LIT_T4 = 'I check my System panel for my level and unspent stat points.';
const LIT_T33 = 'I drink the Minor Healing Draught.';
const LIT_T52 = 'I attack the nearest thug.';
const LIT_T58 = 'I climb toward the next floor of the Spire, ready to fight the Floor Warden.';
const TABLE_T99 = 'I look back over the road: who I met, what I promised, and how Hale Jessop regards me now.';
const TABLE_T23 = 'I flee from the bandits.';

function installNodeShims(): void {
  const g = globalThis as unknown as { localStorage?: Storage; window?: { localStorage: Storage } };
  if (g.localStorage) return;
  const store = new Map<string, string>();
  const ls = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  } as Storage;
  g.localStorage = ls;
  if (!g.window) g.window = { localStorage: ls };
}

function settings(): Settings {
  return createDefaultSettings();
}

function lastGm(state: GameState): string {
  const rows = (state.log ?? []).filter((row) => row.role === 'gm');
  return String(rows[rows.length - 1]?.content ?? '');
}

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function litrpgRoad(seed: string, turn: number, over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', 'litrpg', undefined, seed) as GameState;
  return {
    ...base,
    engineMode: 'litrpg',
    campaignBibleId: 'ascending-spire',
    currentLocation: 'On the road between places',
    turn,
    worldHour: 8,
    gold: 0,
    character: {
      ...base.character,
      name: 'Jax',
      level: 2,
      xp: 46,
      xpToNext: 187,
      hp: 18,
      maxHp: 31,
      mp: 12,
      maxMp: 12,
      skills: { reading_people: 1, athletics: 1 },
    },
    systemHousing: clampSystemHousing({
      housing: 'private_window',
      parts: { level: true, experience: true, health: true, power_pool: true, skills: true } as never,
    }),
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    inventory: [
      { id: 'starter-weapon', name: 'Worn Iron Shortsword', quantity: 1, rarity: 'Common', itemType: 'weapon', equipped: true },
      { id: 'draught', name: 'Minor Healing Draught', quantity: 3, rarity: 'Common', itemType: 'consumable' },
    ],
    places: [
      { id: 'as-hub-gate', name: 'Spire Gate Plaza', description: 'Permits and intel buyers.', kind: 'town' },
      { id: 'as-hub-coin', name: 'Spire Coin Exchange', description: 'Drop buyers under the tower.', kind: 'town' },
    ],
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: [], props: [], lastBeat: '', updatedTurn: turn },
    ...over,
  } as GameState;
}

function rpgHall(seed: string, turn: number, over: Partial<GameState> = {}): GameState {
  const base = createInitialState('Jax', 'rpg', undefined, seed) as GameState;
  return {
    ...base,
    engineMode: 'rpg',
    campaignBibleId: 'embercourt-oath',
    currentLocation: 'Ash Hall',
    turn,
    gold: 0,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    places: [
      { id: 'ash-hall', name: 'Ash Hall', description: 'A cold hall with no forge.', kind: 'town' },
      { id: 'village-smithy', name: 'Village smithy', description: 'A working forge and anvil.', kind: 'town' },
    ],
    sceneFacts: {
      crowd: 'sparse',
      noise: 'quiet',
      present: ['Lisle Moss', 'Rhea Fenwick', 'Kellan Hart', 'Nessa', 'Nessa Tew'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [
      { npcId: 'lisle-moss', npcName: 'Lisle Moss', disposition: 'neutral', facts: ['The forge is at the Village smithy.', 'Lisle Moss taught Jax the first hammer strokes.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'rhea-fenwick', npcName: 'Rhea Fenwick', disposition: 'neutral', facts: ['Iron costs 4 coin. Coal costs 2 coin.'], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'kellan-hart', npcName: 'Kellan Hart', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'nessa', npcName: 'Nessa', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Ash Hall', met: true },
      { npcId: 'nessa-tew', npcName: 'Nessa Tew', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Ash Hall', met: true },
    ],
    inventory: [{ id: 'axe', name: 'Hand Axe', quantity: 1, rarity: 'Common' }],
    ...over,
  } as GameState;
}

function tabletopReady(seed: string, turn: number, over: Partial<GameState> = {}): GameState {
  const s0 = createInitialState(undefined, 'dnd');
  const applied = applyTabletopSheet({
    ...s0,
    seed,
    engineMode: 'dnd',
    turn,
    houseRules: { ...DEFAULT_HOUSE_RULES, choiceCountLimit: 3 },
  }, resolveSheet({
    classId: 'rogue',
    speciesId: 'halfling',
    backgroundId: 'criminal',
    method: 'point-buy',
    baseScores: { STR: 8, DEX: 15, CON: 14, INT: 10, WIS: 12, CHA: 10 },
    kitId: 'A',
    source: 'build',
  }));
  return {
    ...applied,
    companions: [],
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    firstFightGateDone: true,
    gold: 0,
    character: { ...applied.character, name: 'Jax', level: 1, hp: 10, maxHp: 10 },
    sceneFacts: {
      crowd: 'sparse',
      noise: 'quiet',
      present: ['Zora Underhill', 'Baroness Mirelle', 'Bertil Quill', 'Hale Jessop', 'Garth Elder'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [
      { npcId: 'zora-underhill', npcName: 'Zora Underhill', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true, roleHint: 'informant' },
      { npcId: 'baroness-mirelle', npcName: 'Baroness Mirelle', disposition: 'neutral', facts: ['Manner: Cowardly'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true, roleHint: 'informant' },
      { npcId: 'bertil-quill', npcName: 'Bertil Quill', disposition: 'neutral', facts: ['Bertil remembers the mill fire.'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'hale-jessop', npcName: 'Hale Jessop', disposition: 'neutral', facts: ['Hale watches the ford at dusk.'], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
      { npcId: 'garth-elder', npcName: 'Garth Elder', disposition: 'neutral', facts: [], lastSeenTurn: turn, location: 'Greyhollow Inn', met: true },
    ],
    currentLocation: 'Greyhollow Inn',
    ...over,
  } as GameState;
}

describe('Pass 27 Suite A — condensed 6-rule writer prompt', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it.each(['litrpg', 'rpg', 'dnd'] as const)('%s live prompt is the 6 rules plus three config sections', (mode) => {
    const state = mode === 'litrpg' ? litrpgRoad('p27-prompt', 1) : mode === 'rpg' ? rpgHall('p27-prompt', 1) : tabletopReady('p27-prompt', 1);
    const prompt = assembleWriterSystemPrompt(state, settings(), []);
    expect(prompt).toContain('You are the storyteller for a role-playing game.');
    expect(prompt).toContain('1. Tell the truth.');
    expect(prompt).toContain('2. Respect the people in the scene.');
    expect(prompt).toContain('3. Deliver the point of the turn.');
    expect(prompt).toContain('4. Keep the world alive and consistent.');
    expect(prompt).toContain('5. Write one good story beat.');
    expect(prompt).toContain('6. Return only the requested story.');
    expect(prompt).toContain('Leave the next decision to the player.');
    expect(prompt).not.toMatch(/STOP and wait/i);
    expect(prompt).not.toMatch(/Present options or open the floor/i);
    expect(prompt).not.toMatch(/OPTIONS BY LEGAL ACTION ID/);
    expect(prompt).not.toMatch(/death save|spell slot/i);
    expect(prompt).not.toMatch(/hard rails still apply/i);
    expect(prompt).toMatch(/MINORS/);
    expect(prompt).toMatch(/CONSENT/);
    expect(prompt).toMatch(/never minors/i);
    const words = wordCount(prompt);
    expect(words).toBeGreaterThanOrEqual(450);
    expect(words).toBeLessThanOrEqual(650);
    if (mode === 'litrpg') {
      expect(prompt).toMatch(/LitRPG/i);
      expect(prompt).not.toMatch(/STORY RPG|TABLETOP/i);
    }
    if (mode === 'rpg') {
      expect(prompt).toMatch(/Story RPG/i);
      expect(prompt).not.toMatch(/TABLETOP|LitRPG/i);
    }
    if (mode === 'dnd') {
      expect(prompt).toMatch(/Tabletop/i);
      expect(prompt).not.toMatch(/LitRPG|STORY RPG/i);
    }
  });
});

describe('Pass 27 Suite B — no receipt leaks and no bare stubs', () => {
  beforeAll(() => {
    installNodeShims();
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
  });

  it('a settled answer is never preceded by "X does not know."', () => {
    const state = rpgHall('p27-know', 3);
    const packet = buildCompletedEventPacket(state, STORY_T3, { typed: true });
    const sealed = { ...state, completedEvent: packet };
    const answered = 'Lisle Moss said, "The forge is at the Village smithy."';
    const page = finalizeWriterPage(sealed, `Lisle Moss does not know. ${answered}`, STORY_T3);
    expect(page).not.toMatch(DOES_NOT_KNOW);
    expect(page).toMatch(/forge|smithy/i);
    expect(page).not.toMatch(BARE_SPOKE);
  });

  it('writer-off fallback is punctuated attributed prose, never a spoke stub', () => {
    const state = rpgHall('p27-fallback', 3);
    const packet = buildCompletedEventPacket(state, STORY_T3, { typed: true });
    const page = engineOwnedWriterPage(state, packet);
    expect(page).toMatch(/Lisle Moss/i);
    expect(page).toMatch(/[.!?]"?$/);
    expect(page).not.toMatch(BARE_SPOKE);
    expect(page).not.toMatch(DOES_NOT_KNOW);
    expect(page).not.toMatch(CANNED);
    expect(page).not.toMatch(/stayed as it was/i);
  });

  it.each([
    ['talk', () => rpgHall('p27-off-talk', 3), STORY_T3],
    ['buy', () => rpgHall('p27-off-buy', 23), STORY_T23],
    ['status', () => rpgHall('p27-off-status', 49), STORY_T49],
    ['system', () => litrpgRoad('p27-off-sys', 4), LIT_T4],
    ['potion', () => litrpgRoad('p27-off-pot', 33), LIT_T33],
    ['record', () => tabletopReady('p27-off-rec', 99), TABLE_T99],
  ] as const)('writer-off %s fallback delivers the settled result', (_label, start, line) => {
    const state = start();
    const packet = buildCompletedEventPacket(state, line, { typed: true });
    const page = engineOwnedWriterPage(state, packet);
    const sealed = { ...state, completedEvent: packet };
    expect(page.trim().length).toBeGreaterThan(12);
    expect(page).toMatch(/[.!?]"?$/);
    expect(page).not.toMatch(BARE_SPOKE);
    expect(page).not.toMatch(DOES_NOT_KNOW);
    expect(page).not.toMatch(CANNED);
    expect(page).not.toMatch(TRY_AGAIN);
    expect(composedPageHasRequiredParts(sealed, composeSettledPage(sealed, page))).toBe(true);
  });
});

describe('Pass 27 Suite C — mechanical settlement', () => {
  beforeAll(() => {
    installNodeShims();
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
  });

  it('Story RPG T23 with 0 gold does not claim a completed purchase', () => {
    const hall = rpgHall('p27-t23', 23, { gold: 0 });
    const sealed = sealSettledTurn(hall, STORY_T23);
    expect(sealed.kind).toBe('buy');
    expect(sealed.outcome).not.toBe('success');
    expect(sealed.fact ?? '').not.toMatch(/bought iron/i);
    expect(sealed.fact ?? '').toMatch(/iron/i);
    expect(sealed.fact ?? '').toMatch(/4 coin|price|gold/i);
  });

  it('LitRPG T52 present thugs are not erased as no hostile', () => {
    const start = litrpgRoad('p27-t52', 52, {
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Street Thug', 'Alley Thug'], props: [], lastBeat: '', updatedTurn: 52 },
      npcMemories: [
        { npcId: 'street-thug', npcName: 'Street Thug', disposition: 'hostile', facts: [], lastSeenTurn: 52, location: 'On the road between places', met: true },
        { npcId: 'alley-thug', npcName: 'Alley Thug', disposition: 'hostile', facts: [], lastSeenTurn: 52, location: 'On the road between places', met: true },
      ],
    });
    const sealed = sealSettledTurn(start, LIT_T52);
    expect(sealed.kind).toBe('attack');
    expect(sealed.fact ?? '').not.toMatch(/No hostile is here/i);
    expect(sealed.targets.join(' ')).toMatch(/Thug/i);
  });

  it('LitRPG T58 ascent stays a climb, not the road journey', () => {
    const start = litrpgRoad('p27-t58', 58, {
      journey: {
        from: 'Floor 1 Antechamber',
        to: 'Spire Gate Plaza',
        ground: 'the road',
        terrain: 'road',
        legsDone: 0,
        legsTotal: 2,
        hoursPerLeg: 1,
        startedTurn: 50,
      },
    } as unknown as Partial<GameState>);
    const steps = parsePlayerSteps(LIT_T58, sheetContextFromState(start)).steps;
    expect(steps.find((step) => step.action === 'move')?.destination ?? '').toMatch(/next floor/i);
    const sealed = sealSettledTurn(start, LIT_T58);
    expect(sealed.targets.join(' ')).toMatch(/next floor/i);
    expect(sealed.fact ?? '').not.toMatch(/Spire Gate Plaza/i);
  });

  it('LitRPG T4 System check settles one panel readout', () => {
    const start = litrpgRoad('p27-t4', 4);
    const sealed = sealSettledTurn(start, LIT_T4);
    expect(sealed.kind).toBe('system-read');
    const page = engineOwnedWriterPage(start, buildCompletedEventPacket(start, LIT_T4, { typed: true }));
    expect(page).toMatch(/Level 2/);
    expect(page).toMatch(/HP 18\/31/);
    expect((page.match(/HP 18\/31/g) ?? []).length).toBe(1);
    expect((page.match(/Level 2/g) ?? []).length).toBe(1);
    expect(page).not.toMatch(INTERNAL_ID);
  });

  it('LitRPG T33 potion use reports the draught and HP, not a stuck bag', () => {
    const before = litrpgRoad('p27-t33', 33);
    const after = {
      ...before,
      character: { ...before.character, hp: 24, maxHp: 31 },
      inventory: [
        { id: 'starter-weapon', name: 'Worn Iron Shortsword', quantity: 1, rarity: 'Common', itemType: 'weapon', equipped: true },
        { id: 'draught', name: 'Minor Healing Draught', quantity: 2, rarity: 'Common', itemType: 'consumable' },
      ],
    } as GameState;
    const sealed = sealSettledTurn(after, LIT_T33, { priorState: before });
    expect(sealed.kind).toBe('use-item');
    expect(sealed.fact ?? '').toMatch(/Draught/i);
    expect(sealed.fact ?? '').toMatch(/HP 24\/31/);
    expect(sealed.fact ?? '').not.toMatch(/stuck|bag/i);
  });

  it('level-up readout is one block and never prints reading_people', () => {
    const start = litrpgRoad('p27-level', 12, {
      character: {
        ...litrpgRoad('p27-level', 12).character,
        level: 2,
        skills: { reading_people: 1 },
      },
    });
    const packet = buildCompletedEventPacket(start, LIT_T4, { typed: true });
    const page = engineOwnedWriterPage(start, packet);
    expect(page).not.toMatch(/Now level 2\.\s*Level 2\./);
    expect(page).not.toMatch(/reading_people/);
    expect((page.match(/HP 18\/31/g) ?? []).length).toBeLessThanOrEqual(1);
  });

  it('Story RPG T49 and T94 report forge, teacher, and smithing instead of repeated HP', () => {
    const hall = rpgHall('p27-record', 49, {
      craftBook: { recipes: [], forged: ['iron nail'] },
    } as unknown as Partial<GameState>);
    for (const line of [STORY_T49, STORY_T94]) {
      const sealed = sealSettledTurn(hall, line);
      expect(['status-read', 'system-read']).toContain(sealed.kind);
      expect(sealed.fact ?? '').toMatch(/forge|smith|Lisle|nail|made/i);
      expect((sealed.fact ?? '').match(/HP /g) ?? []).toHaveLength(0);
    }
  });

  it('Tabletop T99 reports people met and Hale, and never leaks informant or Manner', () => {
    const start = tabletopReady('p27-tt99', 99);
    const sealed = sealSettledTurn(start, TABLE_T99);
    expect(sealed.kind).toBe('status-read');
    expect(sealed.fact ?? '').toMatch(/Hale Jessop/i);
    expect(sealed.fact ?? '').not.toMatch(INTERNAL_ID);
    const page = engineOwnedWriterPage(start, buildCompletedEventPacket(start, TABLE_T99, { typed: true }));
    expect(page).not.toMatch(INTERNAL_ID);
    expect(page).not.toMatch(/Baroness Mirelle informant/i);
    expect(page).toMatch(/[.!?]"?$/);
  });

  it('Tabletop T23 flee stays a flee, not a fight victory', () => {
    const start = tabletopReady('p27-flee', 23, {
      activeEncounter: { name: 'Bandit', hp: 8, maxHp: 8 },
      sceneFacts: {
        crowd: 'sparse',
        noise: 'quiet',
        present: ['Bandit', 'Hale Jessop'],
        props: [],
        lastBeat: '',
        updatedTurn: 23,
      },
    } as unknown as Partial<GameState>);
    const sealed = sealSettledTurn(start, TABLE_T23);
    expect(sealed.kind).toBe('flee');
    expect(sealed.fact ?? '').not.toMatch(/victory|defeated|killed/i);
  });
});

describe('Pass 27 Suite D — headless writer-off pages', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('Story RPG T3 headless page has no receipt stub and no Try again', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(27003));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const next = await resolveTurnHeadless(rpgHall('p27-head-t3', 3), settings(), STORY_T3, { dryRun: false, typed: true });
    const page = lastGm(next);
    expect(page).not.toMatch(TRY_AGAIN);
    expect(page).not.toMatch(CANNED);
    expect(page).not.toMatch(DOES_NOT_KNOW);
    expect(page).not.toMatch(/\bJax spoke to Lisle Moss\.\s*$/);
    expect(page).toMatch(/Lisle Moss/i);
  });
});
