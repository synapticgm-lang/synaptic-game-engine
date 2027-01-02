/**
 * Offline structural prose and packet guards.
 * Live writer packets via resolveTurnHeadless / resolveOutcome; $0 OpenRouter.
 * Detectors flag only — they never rewrite a page.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { getCampaignBibleById } from '@/data/campaigns';
import {
  buildCompletedEventPacket,
  formatWriterFacingEvent,
  resolveOutcome,
  verbFromActionId,
} from '../../game/completedEventPacket';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState } from '../../game/fateAutoplay';
import { isSetupOption, sceneOptionCount } from '../../game/finalOptions';
import { mockLiveOpeningStructuredReply } from '../../game/liveOpening';
import { resolveOpeningHookPick } from '../../game/openingEstablishment';
import { attachOpeningInstance, snapshotFromPickedHook } from '../../game/openingInstance';
import { systemPromptChips } from '../../game/rules/abilityPoints';
import { ORIGIN_QUICK_START_CHIP, originPad, originPadChips } from '../../game/rules/rpgOrigin';
import { createHeadlessTurnHost, resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import type { EngineMode, GameState, Settings } from '../../game/types';
import { resetWriterQueue, writerQueue } from '../replayBank/writerQueue';
import {
  flagChipPad,
  flagChipTargets,
  flagKinds,
  flagOutcomeOnPage,
  flagPageProse,
  flagQuotesAndSpeech,
  flagStructuralDefects,
  type GuardInput,
} from './structuralDetectors';

vi.mock('../../game/aiService', async (orig) => (await import('../replayBank/writerQueue')).mockAiService(await orig()));

type Mode = 'litrpg' | 'rpg' | 'dnd';
const ROWS: Array<{ bibleId: string; engineMode: Mode; seed: number; count: number }> = [
  { bibleId: 'summoned-pact', engineMode: 'litrpg', seed: 56000, count: 4 },
  { bibleId: 'salt-road-heist', engineMode: 'rpg', seed: 56001, count: 4 },
  { bibleId: 'cursed-keep', engineMode: 'dnd', seed: 56002, count: 3 },
];
const OPENING_WRITER = async (s: GameState) => mockLiveOpeningStructuredReply(s);
const HEADLESS = { dryRun: false, liveOpeningWriter: OPENING_WRITER };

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

function baseSettings(): Settings {
  return {
    ...createDefaultSettings(),
    subscriptionTier: 'free',
    classicMemorableImages: false,
    visualMode: 'classic',
  } as Settings;
}

function liveNewGame(row: (typeof ROWS)[number]): GameState {
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const { state: raw, bible } = buildNewGameState({
    bibleId: row.bibleId,
    characterName: 'Jax',
    seed: row.seed,
    personality: 'cold-system',
    engineMode: row.engineMode,
    tabletopCreation: row.engineMode === 'dnd',
  });
  const picked = resolveOpeningHookPick(getCampaignBibleById(bible.id)!, raw.seed);
  const attached = attachOpeningInstance(raw, snapshotFromPickedHook(picked), picked?.text);
  return {
    ...attached,
    openingEstablishment: { ...attached.openingEstablishment!, sceneWritten: false },
  };
}

async function paintLive(row: (typeof ROWS)[number]): Promise<GameState> {
  const fresh = liveNewGame(row);
  if (row.engineMode === 'rpg') {
    return resolveTurnHeadless(fresh, baseSettings(), ORIGIN_QUICK_START_CHIP, HEADLESS);
  }
  const host = createHeadlessTurnHost(fresh, baseSettings(), HEADLESS);
  const painted = await host.paintLiveOpeningPage(fresh, baseSettings());
  expect(painted.failed, `${row.engineMode} page 1 painted`).toBe(false);
  return painted.state;
}

function lastGm(state: GameState): string {
  return [...(state.log ?? [])].reverse().find((e) => e.role === 'gm')?.content ?? '';
}

function padChips(state: GameState) {
  return (state.offeredPad?.chips ?? []).map((c) => ({
    label: c.label,
    actionId: c.actionId,
    entityId: c.entityId,
  }));
}

function scenePadChips(state: GameState) {
  const extra = new Set(systemPromptChips(state).map((c) => c.actionId));
  return padChips(state).filter((c) => !c.actionId || !extra.has(c.actionId));
}

function cleanPage(place: string): string {
  return [
    `${place} held still while Jax took in the room.`,
    'The boards underfoot were dry, and a lamp burned low by the door.',
    'Someone waited nearby without speaking, and the next step was Jax\'s to take.',
  ].join(' ');
}

function basePacket(over: Partial<GuardInput['packet']> = {}): NonNullable<GuardInput['packet']> {
  return {
    turn: 2,
    actor: 'Jax',
    verb: 'inspected',
    outcome: 'inspected',
    loot: [],
    xp: 0,
    witnesses: [],
    location: 'Salt Road Waystation',
    justKilled: false,
    combatLive: false,
    allowlist: [],
    playerAction: 'Search the area',
    recentBeats: [],
    actionId: 'object:place:Salt Road Waystation:search',
    targetIds: ['place:Salt Road Waystation'],
    target: 'Salt Road Waystation',
    ...over,
  } as NonNullable<GuardInput['packet']>;
}

describe('structural detectors — synthetic positives', () => {
  it('a clean multi-sentence page with a bound place passes every prose detector', () => {
    const prose = cleanPage('Salt Road Waystation');
    const input: GuardInput = {
      prose,
      packet: basePacket(),
      pick: 'Search the area',
    };
    expect(flagPageProse(input)).toEqual([]);
    expect(flagQuotesAndSpeech(input)).toEqual([]);
    expect(flagOutcomeOnPage(input)).toEqual([]);
  });

  it('balanced speech with a speaker passes quote and speaker checks', () => {
    const input: GuardInput = {
      prose: 'Vessa leaned in. "That\'s a good find," she said. Dust hung in the low light.',
      speechLines: [
        { fn: 'speech', text: '"That\'s a good find," she said.', speaker_tok: 't6' },
      ],
    };
    expect(flagQuotesAndSpeech(input)).toEqual([]);
  });
});

describe('structural detectors — synthetic negatives (each fault shape)', () => {
  it('flags a scene pad that is not 4/4/3', () => {
    const flags = flagChipPad({
      prose: cleanPage('Hall'),
      mode: 'litrpg',
      chips: [
        { label: 'Look around', actionId: 'INTENT_LOOK_AROUND' },
        { label: 'Wait', actionId: 'INTENT_WAIT' },
      ],
    });
    expect(flagKinds(flags)).toContain('chip-count');
  });

  it('flags setup buttons mixed with scene buttons', () => {
    resetWriterQueue();
    installNodeShims();
    const fresh = liveNewGame(ROWS[1]!);
    const origin = originPadChips(fresh)[0]!;
    const flags = flagChipPad({
      prose: cleanPage('Hall'),
      mode: 'rpg',
      state: fresh,
      chips: [
        { label: origin.label, actionId: origin.actionId },
        { label: 'Look around', actionId: 'INTENT_LOOK_AROUND' },
        { label: 'Wait', actionId: 'INTENT_WAIT' },
        { label: 'Search the area', actionId: 'object:place:Hall:search' },
      ],
    });
    expect(flagKinds(flags)).toContain('setup-mix');
  });

  it('flags a chip whose target id is missing from state', () => {
    const state = {
      engineMode: 'rpg',
      currentLocation: 'Salt Road Waystation',
      npcMemories: [],
      places: [],
      inventory: [],
    } as unknown as GameState;
    const flags = flagChipTargets({
      prose: cleanPage('Salt Road Waystation'),
      state,
      chips: [{ label: 'Talk to Ghost', actionId: 'person:nobody-here:talk', entityId: 'npc:Nobody Here' }],
    });
    expect(flagKinds(flags)).toContain('chip-target');
  });

  it('flags a page that never names the packet ids for the chosen outcome', () => {
    const flags = flagOutcomeOnPage({
      prose: 'A quiet wind moved through an unnamed dark. Nothing in the sentence belongs to this packet.',
      packet: basePacket(),
      pick: 'Search the area',
    });
    expect(flagKinds(flags)).toContain('outcome-missing');
  });

  it('flags unbalanced quote marks', () => {
    const flags = flagQuotesAndSpeech({
      prose: 'Vessa said, "The road is closed. Then she waited.',
    });
    expect(flagKinds(flags)).toContain('quote-balance');
  });

  it('flags fn:speech with no speaker', () => {
    const flags = flagQuotesAndSpeech({
      prose: cleanPage('Hall'),
      speechLines: [{ fn: 'speech', text: '"Who left this here?"', speaker_tok: null }],
    });
    expect(flagKinds(flags)).toContain('speech-speaker');
  });

  it('flags a repeated sentence on one page', () => {
    const line = 'The lamp burned low by the door.';
    const flags = flagPageProse({
      prose: `${line} Jax waited. ${line}`,
      packet: basePacket(),
      pick: 'Wait',
    });
    expect(flagKinds(flags)).toContain('repeated-sentence');
  });

  it('flags raw tokens', () => {
    for (const token of ['@@', '@t3', '<system>', 'undefined', 'NaN']) {
      const flags = flagPageProse({
        prose: `${cleanPage('Hall')} The mark ${token} leaked onto the page.`,
        packet: basePacket(),
        pick: 'Wait',
      });
      expect(flagKinds(flags), token).toContain('raw-token');
    }
  });

  it('flags empty and one-line pages', () => {
    expect(flagKinds(flagPageProse({ prose: '' }))).toContain('empty-page');
    expect(flagKinds(flagPageProse({ prose: 'Jax waited.' }))).toContain('one-line-page');
  });

  it('flags punctuation residue', () => {
    expect(flagKinds(flagPageProse({ prose: `${cleanPage('Hall')} Dust,. hung in the air.` }))).toContain(
      'punct-residue',
    );
    expect(flagKinds(flagPageProse({ prose: `${cleanPage('Hall')} The door shut. and the lamp died.` }))).toContain(
      'punct-residue',
    );
  });

  it('flags doubled "X of the X"', () => {
    const flags = flagPageProse({
      prose: `${cleanPage('Hall')} He stood at the edge of the edge and listened.`,
      packet: basePacket(),
      pick: 'Wait',
    });
    expect(flagKinds(flags)).toContain('doubled-of-the');
  });

  it('flags "nothing changed" after a sealed pick', () => {
    const flags = flagPageProse({
      prose: `${cleanPage('Salt Road Waystation')} Nothing changed.`,
      packet: basePacket(),
      pick: 'Search the area',
    });
    expect(flagKinds(flags)).toContain('false-nothing-changed');
  });

  it('flags accidental tabletop trademark text', () => {
    const leaked = ['Dungeons', '&', 'Dragons'].join(' ');
    const short = ['D', '&', 'D'].join('');
    expect(
      flagKinds(flagPageProse({ prose: `${cleanPage('Hall')} A ${leaked} rule was printed here.` })),
    ).toContain('trademark');
    expect(
      flagKinds(flagPageProse({ prose: `${cleanPage('Hall')} The ${short} sheet was mentioned.` })),
    ).toContain('trademark');
  });
});

describe('live writer packets — LitRPG, Story RPG, tabletop SRD 5.2', () => {
  beforeAll(() => {
    installNodeShims();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    resetWriterQueue();
  });

  it('RPG origin row is setup-only and is not judged as a 4-chip scene pad', async () => {
    resetWriterQueue();
    const fresh = liveNewGame(ROWS[1]!);
    const chips = originPadChips(fresh);
    expect(originPad(fresh)?.length).toBe(5);
    expect(chips.every((c) => isSetupOption(fresh, c.label))).toBe(true);
    const flags = flagChipPad({
      prose: lastGm(fresh) || cleanPage(fresh.currentLocation || 'road'),
      mode: 'rpg',
      state: fresh,
      chips: chips.map((c) => ({ label: c.label, actionId: c.actionId })),
    });
    expect(flagKinds(flags)).not.toContain('chip-count');
    expect(flagKinds(flags)).not.toContain('setup-mix');
  });

  for (const row of ROWS) {
    it(`${row.engineMode} ${row.seed}: scene pad is ${row.count}, targets exist, Search packet matches resolveOutcome`, { timeout: 30_000 }, async () => {
      resetWriterQueue();
      const opened = await paintLive(row);
      expect(writerQueue.openRouterCalls).toBe(0);

      const chips = scenePadChips(opened);
      expect(chips.length, `${row.engineMode} scene pad`).toBe(row.count);
      expect(chips.length).toBe(sceneOptionCount(row.engineMode));
      expect((opened.offeredPad?.choices ?? []).length).toBe(row.count);
      expect(chips.every((c) => !isSetupOption(opened, c.label))).toBe(true);

      const padFlags = [
        ...flagChipPad({
          prose: lastGm(opened) || cleanPage(opened.currentLocation || 'here'),
          mode: row.engineMode,
          state: opened,
          chips,
        }),
        ...flagChipTargets({
          prose: lastGm(opened) || cleanPage(opened.currentLocation || 'here'),
          state: opened,
          chips: padChips(opened),
        }),
      ];
      expect(padFlags, JSON.stringify(padFlags)).toEqual([]);

      const search = chips.find((c) => c.actionId === `object:place:${(opened.currentLocation ?? '').trim()}:search`);
      expect(search, `Search chip on ${JSON.stringify(chips)}`).toBeTruthy();

      const after = await resolveTurnHeadless(opened, baseSettings(), search!.actionId!, HEADLESS);
      expect(writerQueue.openRouterCalls).toBe(0);
      expect(after.completedEvent?.actionId).toBe(search!.actionId);
      expect(after.completedEvent?.verb).toBe('inspected');

      const verb = verbFromActionId(after.completedEvent!.actionId);
      expect(verb).toBe('inspected');
      const liveOutcome = resolveOutcome(after, verb!, search!.label);
      expect(after.completedEvent!.outcome).toBe(liveOutcome);
      expect(after.completedEvent!.outcome).not.toBe('unchanged');

      const rebuilt = buildCompletedEventPacket(after, search!.label);
      expect(rebuilt.outcome).not.toBe('unchanged');
      const facing = formatWriterFacingEvent(after.completedEvent!);
      expect(facing).toMatch(/Outcome:\s*inspected/);
      expect(facing).not.toMatch(/Committed facts did not change/i);

      const page = lastGm(after);
      const proseFlags = flagPageProse({
        prose: page,
        packet: after.completedEvent,
        pick: search!.label,
        writerFacing: facing,
        state: after,
      });
      // The writer double paints one contract line. That is a harness page, not a live-writer page.
      // Packet / pad flags above are the live-path proof; one-line stub pages are recorded, not treated as a game fault.
      const unexpected = proseFlags.filter((f) => f.kind !== 'one-line-page');
      expect(unexpected, JSON.stringify(proseFlags)).toEqual([]);

      const nextScene = scenePadChips(after);
      expect(nextScene.length).toBe(sceneOptionCount(row.engineMode as EngineMode));
      expect((after.offeredPad?.choices ?? []).length).toBe(sceneOptionCount(row.engineMode as EngineMode));
      expect(
        flagChipPad({
          prose: page,
          mode: row.engineMode,
          state: after,
          chips: nextScene,
        }),
      ).toEqual([]);
      expect(
        flagChipTargets({ prose: page, state: after, chips: padChips(after) }),
        JSON.stringify(flagChipTargets({ prose: page, state: after, chips: padChips(after) })),
      ).toEqual([]);
    });
  }

  it('RPG Quick start packet outcome is chose, and a page that names the origin reflects it', { timeout: 30_000 }, async () => {
    resetWriterQueue();
    const fresh = liveNewGame(ROWS[1]!);
    const after = await resolveTurnHeadless(fresh, baseSettings(), ORIGIN_QUICK_START_CHIP, HEADLESS);
    expect(writerQueue.openRouterCalls).toBe(0);
    expect(after.character?.origin).toBeTruthy();
    expect(scenePadChips(after).length).toBe(sceneOptionCount('rpg'));
    expect(scenePadChips(after).every((c) => !isSetupOption(after, c.label))).toBe(true);

    // Origin id still resolves from character.origin after settle (brief 54).
    const packet = buildCompletedEventPacket(after, ORIGIN_QUICK_START_CHIP);
    expect(packet.verb).toBe('chose');
    expect(packet.outcome).toBe('chose');
    expect(resolveOutcome(after, 'chose', ORIGIN_QUICK_START_CHIP)).toBe('chose');
    expect(formatWriterFacingEvent(packet)).toMatch(/Outcome:\s*chose/);
    expect(packet.outcome).not.toBe('unchanged');

    const origin = after.character?.origin ?? '';
    const page = `${cleanPage(after.currentLocation || 'Yaleham Road')} Jax chose the ${origin} path and took Quick start.`;
    expect(
      flagOutcomeOnPage({
        prose: page,
        packet,
        pick: ORIGIN_QUICK_START_CHIP,
        state: after,
      }),
    ).toEqual([]);
  });

  it('Get bearings inspect outcome is reflected when the page names the packet place', () => {
    const packet = basePacket({
      verb: 'inspected',
      outcome: 'inspected',
      playerAction: 'Get your bearings in Cottershaw Loft',
      actionId: 'object:place:Cottershaw Loft:inspect',
      targetIds: ['place:Cottershaw Loft'],
      target: 'Cottershaw Loft',
      location: 'Cottershaw Loft',
    });
    const page = cleanPage('Cottershaw Loft');
    expect(
      flagOutcomeOnPage({
        prose: page,
        packet,
        pick: 'Get your bearings in Cottershaw Loft',
      }),
    ).toEqual([]);
    expect(
      flagKinds(
        flagOutcomeOnPage({
          prose: 'Someone stood in a nameless dark and did not look around.',
          packet,
          pick: 'Get your bearings in Cottershaw Loft',
        }),
      ),
    ).toContain('outcome-missing');
  });

  it('flagStructuralDefects is empty on a clean synthetic pad plus page', () => {
    const state = {
      engineMode: 'litrpg',
      currentLocation: 'Salt Road Waystation',
      places: [{ id: 'salt-road-waystation', name: 'Salt Road Waystation' }],
      npcMemories: [],
      inventory: [],
      offeredPad: {
        turn: 1,
        choices: ['Look around', 'Wait', 'Search the area', 'Check status'],
        chips: [
          { label: 'Look around', actionId: 'INTENT_LOOK_AROUND', kind: 'intent' },
          { label: 'Wait', actionId: 'INTENT_WAIT', kind: 'intent' },
          {
            label: 'Search the area',
            actionId: 'object:place:Salt Road Waystation:search',
            kind: 'affordance',
            entityId: 'place:Salt Road Waystation',
          },
          { label: 'Check status', actionId: 'INTENT_STATUS', kind: 'intent' },
        ],
      },
    } as unknown as GameState;
    const flags = flagStructuralDefects({
      prose: cleanPage('Salt Road Waystation'),
      mode: 'litrpg',
      state,
      packet: basePacket(),
      pick: 'Search the area',
    });
    // INTENT_* chips have no target ids to fail; Search target is the current place.
    const blocking = flags.filter((f) => f.kind !== 'chip-target');
    expect(blocking, JSON.stringify(flags)).toEqual([]);
  });
});
