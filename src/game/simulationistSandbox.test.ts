import { describe, expect, it } from 'vitest';
import { createInitialState, createDefaultSettings } from './defaults';
import { emptyWorldLedger } from './worldSim';
import { repairSaveSchema } from './saveMigration';
import { CURRENT_SAVE_REPAIR_REVISION } from './dungeonMobLedger';
import { assembleEnginePads, inventsPresenceOnEmptyScene } from './choicePipeline';
import { applyPathDensity, classifyPath } from './stanceDensity';
import { formatFluidProseRailsForPrompt } from './fluidProseRails';
import { buildMasterPrompt } from './masterPrompt';
import type { GameState } from './types';

function baseState(overrides: Partial<GameState> = {}): GameState {
  return {
    ...createInitialState('Sim', 'litrpg'),
    saveRepairRevision: 0,
    ...overrides,
  };
}

describe('Simulationist Sandbox', () => {
  it('emptyWorldLedger includes factionStandings: []', () => {
    const ledger = emptyWorldLedger();
    expect(ledger.factionStandings).toEqual([]);
  });

  it('repairSaveSchema hydrates powerScaling to balanced', () => {
    const base = createInitialState('Sim', 'litrpg');
    const { state, dirty } = repairSaveSchema({
      ...base,
      powerScaling: undefined,
      saveRepairRevision: 0,
      worldLedger: {
        clock: { day: 0, week: 0 },
        caravans: [],
        deals: [],
        holdings: [],
        hostiles: [],
        actors: [],
        pendingHiddenEvents: [],
      },
    });
    expect(dirty).toBe(true);
    expect(state.powerScaling).toBe('balanced');
    expect(state.worldLedger?.factionStandings).toEqual([]);
    expect(state.saveRepairRevision).toBe(CURRENT_SAVE_REPAIR_REVISION);
  });

  it('padChoices alone still blocks invent-crowd diplomatic pads', () => {
    const state = baseState({
      openingEstablishment: {
        pending: [],
        answers: {},
        complete: true,
        sceneWritten: true,
        aloneArrival: true,
      },
      sceneFacts: {
        crowd: 'none',
        noise: 'quiet',
        props: [],
        present: [],
        lastBeat: 'empty ruin',
        updatedTurn: 1,
      },
      companions: [],
    });
    const story = 'Dust hangs in the broken light. Nothing moves.';
    const padded = assembleEnginePads(['Search the rubble'], state, story);
    expect(padded.length).toBeGreaterThanOrEqual(3);
    for (const c of padded) {
      expect(inventsPresenceOnEmptyScene(c, state, story)).toBe(false);
      expect(c).not.toMatch(/crowd|bystander|call out to|people who saw|ask the locals/i);
    }
    const paths = new Set(padded.map(classifyPath));
    expect(paths.has('direct') || paths.has('solitary')).toBe(true);
  });

  it('stance path buckets when not alone cover Direct / Diplomatic / Solitary', () => {
    const state = baseState({
      openingEstablishment: {
        pending: [],
        answers: {},
        complete: true,
        sceneWritten: true,
        aloneArrival: false,
      },
      companions: [
        {
          id: 'c1',
          name: 'Rook',
          type: 'party',
          role: 'scout',
          hp: 10,
          maxHp: 10,
          maintenanceCost: '',
          assignment: '',
          notes: '',
        },
      ],
      npcMemories: [
        {
          npcId: 'n1',
          npcName: 'Mira',
          disposition: 'neutral',
          facts: [],
          lastSeenTurn: 1,
        },
      ],
      turn: 2,
      sceneFacts: {
        crowd: 'present',
        noise: 'voices',
        props: [],
        present: ['Mira'],
        lastBeat: 'market stall',
        updatedTurn: 2,
      },
    });
    const padded = applyPathDensity(['Look around'], state, 'Mira watches from the stall.');
    const paths = new Set(padded.map(classifyPath));
    expect(paths.has('direct')).toBe(true);
    expect(paths.has('diplomatic')).toBe(true);
    expect(paths.has('solitary')).toBe(true);
    expect(padded.some((c) => /Rook|Mira|Ask what/i.test(c))).toBe(true);
  });
});

describe('Engine Mode DNA', () => {
  it('fluid prose diction differs per engineMode', () => {
    expect(formatFluidProseRailsForPrompt('litrpg')).toMatch(/impartial physics/i);
    expect(formatFluidProseRailsForPrompt('dnd')).toMatch(/fail forward/i);
    expect(formatFluidProseRailsForPrompt('rpg')).toMatch(/moral leverage/i);
    expect(formatFluidProseRailsForPrompt('pyoa')).toMatch(/gamebook narrator/i);
  });

  it('buildMasterPrompt injects mode DNA for each engine (no CHOICE_TIER rules)', () => {
    const settings = createDefaultSettings();
    for (const mode of ['litrpg', 'dnd', 'rpg', 'pyoa'] as const) {
      const prompt = buildMasterPrompt(createInitialState('DNA', mode), settings, []);
      expect(prompt).toMatch(/ENGINE MODE DNA/);
      expect(prompt).toMatch(/OPTIONS BY LEGAL ACTION ID/);
      expect(prompt).not.toMatch(/4-TIER CHOICE PIPELINE/);
    }
    expect(buildMasterPrompt(createInitialState('A', 'litrpg'), settings, [])).toMatch(/Impartial physics/);
    expect(buildMasterPrompt(createInitialState('B', 'dnd'), settings, [])).toMatch(/Fail forward/);
    expect(buildMasterPrompt(createInitialState('C', 'rpg'), settings, [])).toMatch(/Moral leverage/);
    expect(buildMasterPrompt(createInitialState('D', 'pyoa'), settings, [])).toMatch(/Inventory gating/);
  });
});
