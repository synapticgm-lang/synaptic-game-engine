/**
 * Queue j job j8 — D-140, D-142, brief 109 light slice: tabletop light at HERE follows bright, dim and darkness.
 * A lit street or other lit map is never treated as an unlit dungeon. Dim light gives Disadvantage on
 * sight-based Perception; darkness leaves sight-only checks blind unless Darkvision or a light source.
 * Live path: resolveTurnHeadless on tabletop games; the Perception check is the typed line "Loot the area".
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { sceneLight } from '../../game/rules/exploration';
import { withHouseRules } from '../../game/rules/houseRules';
import { beginTabletopCreation, stepTabletopCreation } from '../../game/tabletop/creationFlow';
import { advanceClock } from '../../game/travelJourney';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import type { EngineMode, GameState, Settings } from '../../game/types';
import { resetWriterQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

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
    get length() { return store.size; },
  } as Storage;
  g.localStorage = ls;
  if (!g.window) g.window = { localStorage: ls };
}

const settings = (): Settings =>
  ({ ...createDefaultSettings(), subscriptionTier: 'free', classicMemorableImages: false, visualMode: 'classic' }) as Settings;

function newGame(seed: number, engineMode: EngineMode, bibleId: string): GameState {
  resetWriterQueue();
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  return stampOpening(buildNewGameState({ bibleId, characterName: 'Jax', seed, personality: 'cold-system', engineMode }).state);
}

function withSheet(s: GameState, pick = 'Human Fighter (Soldier)'): GameState {
  return ['Ready-made: ' + pick, 'Begin play'].reduce(stepTabletopCreation, beginTabletopCreation(withHouseRules(s, settings())));
}

/** The same character with no light in the pack. */
const noLight = (s: GameState): GameState => ({
  ...s,
  inventory: (s.inventory ?? []).filter((i) => !/\bpack\b|torch|lamp|lantern|candle/i.test(i.name)),
});

const chips = (s: GameState) => s.offeredPad?.chips ?? [];

async function pick(state: GameState, actionId: string): Promise<GameState> {
  const chip = chips(state).find((c) => c.actionId === actionId);
  if (!chip) throw new Error(`fixture setup: no ${actionId} on pad ${JSON.stringify(chips(state).map((c) => `${c.label} [${c.actionId}]`))}`);
  return resolveTurnHeadless(state, settings(), chip.label, { dryRun: false });
}

async function perceive(state: GameState): Promise<GameState> {
  return resolveTurnHeadless(state, settings(), 'Loot the area', { dryRun: false, typed: true });
}

function streetAtKeepGate(): GameState {
  return noLight(withSheet(newGame(56002, 'dnd', 'cursed-keep')));
}

async function undercroft(): Promise<GameState> {
  let state = withSheet(newGame(56000, 'dnd', 'summoned-pact'));
  state = await pick(state, 'exit:sp-hub-cathedral-close:travel');
  state = await pick(state, 'journey:onward');
  state = await resolveTurnHeadless(state, settings(), 'Go down into the Cathedral Undercroft', { dryRun: false, typed: true });
  state = await pick(state, 'journey:onward');
  return noLight(state);
}

afterEach(() => vi.restoreAllMocks());

describe('j8 — tabletop light follows bright, dim and darkness (D-140, D-142)', () => {
  beforeAll(() => installNodeShims());

  it('must-fail-first: a lit street with a street map is bright, and sight-based Perception rolls normally', async () => {
    const street = streetAtKeepGate();
    expect(street.currentLocation).toBe('Keep Gate');
    expect(street.activeDungeon?.blueprintId).toBe('local-area');
    const after = await perceive(street);
    expect(sceneLight(after)).toMatchObject({ ambient: 'bright', seen: 'bright', lit: null });
    expect(after.lastCheckResult?.spec?.skill).toBe('perception');
    expect(after.lastCheckResult?.advState).toBe('normal');
    expect(after.lastCheckResult?.d20s).toHaveLength(1);
  }, 120_000);

  it('must-fail-first: a dim place at twilight on a street map gives Disadvantage on sight-based Perception', async () => {
    const dim = advanceClock(streetAtKeepGate(), 10).state;
    expect(dim.sceneFacts?.timeOfDay).toBe('dusk');
    expect(dim.activeDungeon?.blueprintId).toBe('local-area');
    const after = await perceive(dim);
    expect(sceneLight(after)).toMatchObject({ ambient: 'dim', seen: 'dim' });
    expect(after.lastCheckResult?.spec?.skill).toBe('perception');
    expect(after.lastCheckResult?.advState).toBe('disadvantage');
    expect(after.lastCheckResult?.d20s).toHaveLength(2);
  }, 120_000);

  it('an unlit dungeon is darkness: sight-based Perception cannot see without light, and Darkvision sees it as dim', async () => {
    const inside = await undercroft();
    expect(inside.currentLocation).toBe('Cathedral Undercroft');
    const after = await perceive(inside);
    expect(sceneLight(after)).toMatchObject({ ambient: 'dark', why: 'in an unlit dungeon', seen: 'dark', lit: null });
    const status = (after.log ?? []).filter((e) => e.role === 'gm').slice(-1).flatMap((e) => e.systemLog ?? []);
    expect(status.join('\n'), JSON.stringify({ loc: after.currentLocation, check: after.lastCheckResult, light: sceneLight(after), status })).toContain("darkness in an unlit dungeon, you can't see");

    const dwarfState: GameState = { ...inside, character: { ...inside.character, srd: { ...inside.character.srd!, speciesId: 'dwarf' } } };
    const dwarf = await perceive(dwarfState);
    expect(sceneLight(dwarf)).toMatchObject({ ambient: 'dark', seen: 'dim' });
    expect(dwarf.lastCheckResult?.advState).toBe('disadvantage');
  }, 180_000);

  it('a lit interior floor plan that is not a dungeon is a lit room', async () => {
    const room = noLight(withSheet(newGame(56000, 'dnd', 'summoned-pact')));
    expect(room.activeDungeon?.blueprintId).toBe('interior-plan');
    const after = await perceive(room);
    expect(sceneLight(after).ambient).toBe('bright');
    expect(after.lastCheckResult?.advState).toBe('normal');
  }, 120_000);
});
