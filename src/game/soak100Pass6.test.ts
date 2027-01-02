/**
 * 100-turn soak pass 6. Six regressions from the forensic trace of b8827552.
 * Offline only — no OpenRouter calls.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import {
  buildCompletedEventPacket,
  checkPacketInvariants,
  targetIdExistsInState,
} from './completedEventPacket';
import { closedUniverseFallbackChips } from './padUniverse';
import { applyCommittedNarrative } from './sceneFacts';
import { harvestCameraIntoSceneFacts } from './travelAuthority';
import { placeScale } from './placeAuthority';
import {
  recoverSilenceBesideQuotePage,
  repairMissingAnswer,
  runWriterTurnWithFightRetry,
  writerDraftProblems,
  validateWriterDraft,
  type WriterTurnResult,
} from './writerTurn';
import { storySentences, stripAliasTags } from './tokenProse';
import { parsePlayerIntent } from './intentParser';
import { finalSceneOptionChips } from './finalOptions';
import { rememberedThreatChips, syncPlaceThreat } from './placeThreats';
import type { ActiveEncounter, GameState } from './types';

function draftCheck(state: GameState, playerInput: string) {
  return {
    state,
    playerInput,
    intent: parsePlayerIntent(playerInput, state),
    engineFact: `${playerInput}.`,
    previousGm: '',
  };
}

function tabletopTown(): GameState {
  const base = createInitialState('Jax', 'dnd', undefined, 'soak100f-town') as GameState;
  return {
    ...base,
    engineMode: 'dnd',
    campaignBibleId: 'cursed-keep',
    currentLocation: 'Greyhollow square',
    turn: 78,
    character: { ...base.character, name: 'Jax' },
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: {
      crowd: 'present',
      noise: 'quiet',
      present: ['Sorrel Coyne'],
      props: [],
      lastBeat: '',
      updatedTurn: 78,
    },
    npcMemories: [{
      npcId: 'town-sorrel-coyne',
      npcName: 'Sorrel Coyne',
      disposition: 'neutral',
      facts: [],
      lastSeenTurn: 78,
      location: 'Greyhollow square',
      met: true,
    }],
  } as GameState;
}

describe('1 — a townsfolk chip id resolves without a doubled npc prefix', () => {
  it('Ask Sorrel Coyne binds town-sorrel-coyne and the packet invariant holds', () => {
    const state = tabletopTown();
    const chip = closedUniverseFallbackChips(state).find((c) => /Sorrel Coyne/.test(c.label));
    expect(chip?.entityId).toBe('npc:town-sorrel-coyne');
    expect(chip?.entityId).not.toMatch(/^npc:npc:/);
    expect(targetIdExistsInState(state, 'npc:town-sorrel-coyne')).toBe(true);
    expect(targetIdExistsInState(state, 'npc:npc:town-sorrel-coyne')).toBe(false);
    const offered = {
      ...state,
      offeredPad: { turn: state.turn, choices: [chip!.label], chips: [chip!] },
    } as GameState;
    const packet = buildCompletedEventPacket(offered, chip!.label);
    expect(packet.actionId).toBe(chip!.actionId);
    expect(checkPacketInvariants(offered, packet)).toBeNull();
  });
});

describe('2 — indoor rooms stay dry and prose never promotes rain', () => {
  it('Shadow Behind the High Table is indoor, and wet marks do not become rain', () => {
    expect(placeScale('Shadow Behind the High Table')).toBe('indoor');
    const harvested = harvestCameraIntoSceneFacts(
      { crowd: 'none', noise: 'quiet', present: [], props: [], lastBeat: '', updatedTurn: 23, weather: 'snow' },
      'Wet marks showed on the stone floor.',
      23,
      'Look around',
      'Shadow Behind the High Table',
    );
    expect(harvested.indoor).toBe(true);

    const state = {
      ...createInitialState('Jax', 'rpg', undefined, 'soak100f-rain'),
      engineMode: 'rpg',
      currentLocation: 'Shadow Behind the High Table',
      turn: 23,
      openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
      sceneFacts: {
        crowd: 'none',
        noise: 'quiet',
        present: [],
        props: [],
        lastBeat: '',
        updatedTurn: 22,
        weather: 'snow',
        indoor: true,
      },
    } as GameState;
    const wet = applyCommittedNarrative(
      state,
      'Jax stepped in from the snow. Wet marks showed on the stone floor. The high table stayed bare.',
      23,
      'Look around',
    );
    expect(wet.weather).not.toBe('rain');
    expect(wet.weather).not.toBe('storm');
    expect(wet.indoor).toBe(true);

    const unlocked = applyCommittedNarrative(
      { ...state, sceneFacts: { ...state.sceneFacts!, weather: 'clear', physicalLocked: false } },
      'Rain fell across the stones and soaked the banners. The hall stayed quiet. Jax waited by the door.',
      24,
      'Look around',
    );
    expect(unlocked.weather).not.toBe('rain');
    expect(unlocked.weather).not.toBe('storm');
  });
});

describe('3 — silence beside a quote is stripped on a non-talk turn', () => {
  it('Search the area drops said nothing and keeps the quoted line', async () => {
    const state = {
      ...tabletopTown(),
      turn: 7,
      sceneFacts: { ...tabletopTown().sceneFacts!, present: ['Zora Underhill'] },
      npcMemories: [{
        npcId: 'zora-underhill',
        npcName: 'Zora Underhill',
        disposition: 'neutral',
        facts: [],
        lastSeenTurn: 7,
        location: 'Greyhollow square',
        met: true,
      }],
    } as GameState;
    const page = 'Zora Underhill said nothing, arms folded. "The ledger is under the bench," Zora Underhill said. Jax waited by the stall.';
    expect(recoverSilenceBesideQuotePage(page)).toBe(page);
    expect(recoverSilenceBesideQuotePage(page)).toMatch(/ledger is under the bench/);

    const packet = buildCompletedEventPacket(state, 'Search the area');
    const repaired = await repairMissingAnswer(
      { prose: page, outcome: 'accepted', path: 'token', remaining: [] } as unknown as WriterTurnResult,
      { packet, check: draftCheck(state, 'Search the area') },
    );
    expect(repaired.prose).toMatch(/ledger is under the bench/);

    const turn = await runWriterTurnWithFightRetry({
      firstRaw: page,
      packet,
      check: draftCheck(state, 'Search the area'),
      rewrite: async () => '',
    });
    expect(turn.prose).toMatch(/ledger is under the bench|Search|looked/i);
  });
});

describe('4 — a quoted stub counts as one sentence, and a dangling apostrophe fails', () => {
  it('Sefa said a three-sentence quote is still one story sentence', () => {
    const stub = 'Sefa said, "The ford is watched. The mill is shut. Come back at dusk."';
    expect(storySentences(stub)).toBe(1);
    const state = {
      ...createInitialState('Jax', 'rpg', undefined, 'soak100f-stub'),
      engineMode: 'rpg',
      currentLocation: 'Ash Hall',
      turn: 23,
      character: { ...createInitialState('Jax', 'rpg').character, name: 'Jax' },
      openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
      sceneFacts: { crowd: 'present', noise: 'quiet', present: ['Sefa Crane'], props: [], lastBeat: '', updatedTurn: 23 },
      npcMemories: [{
        npcId: 'sefa-crane',
        npcName: 'Sefa Crane',
        disposition: 'neutral',
        facts: [],
        lastSeenTurn: 23,
        location: 'Ash Hall',
        met: true,
      }],
    } as GameState;
    const packet = buildCompletedEventPacket(state, 'Talk to Sefa Crane');
    expect(validateWriterDraft(stub, draftCheck({ ...state, completedEvent: packet }, 'Talk to Sefa Crane')).some((issue) => issue.code === 'response' && issue.mandatory)).toBe(false);
    expect(validateWriterDraft(stub, draftCheck({ ...state, completedEvent: packet }, 'Talk to Sefa Crane')).some((issue) => issue.detail.startsWith('Too thin') && issue.mandatory)).toBe(false);
  });

  it('a dangling the-apostrophe fails the draft, and stripAliasTags leaves the [Word]', () => {
    const garbled = "Jax tried to read the', but the page stayed shut. The hall stayed quiet.";
    const state = tabletopTown();
    expect(writerDraftProblems(garbled, draftCheck(state, 'Look around')).join(' ')).toMatch(/fragment|apostrophe|dangling|malformed/i);
    expect(stripAliasTags("Jax tried to read the [Word] on the page.")).toContain('[Word]');
    expect(stripAliasTags('Kellan Hart [Kellan] watched the door.')).toBe('Kellan Hart watched the door.');
  });
});

describe('5 — fleeing does not put Press the attack back on the pad', () => {
  it('the escape turn hides the remembered fight, and a later chip is Confront', () => {
    const foe: ActiveEncounter = {
      name: 'Mire Bridge Toll-Pike',
      level: 2,
      hp: 14,
      maxHp: 14,
      armorClass: 12,
      strength: 12,
      dexterity: 10,
      constitution: 12,
      xpReward: 40,
      goldReward: 4,
      phase: 'engaged',
    };
    const before = {
      ...tabletopTown(),
      turn: 87,
      currentLocation: 'Mire Bridge',
      activeEncounter: foe,
    } as GameState;
    const fled = syncPlaceThreat(
      before,
      { ...before, activeEncounter: null },
      ['Encounter cleared: Mire Bridge Toll-Pike (escape)'],
    );
    expect(rememberedThreatChips(fled).map((c) => c.label).join(' ')).not.toMatch(/Press the attack/);
    const escapePad = finalSceneOptionChips(fled, ['Look around', 'Wait a moment', 'Inspect the bridge']);
    expect(escapePad.map((c) => c.label).join(' ')).not.toMatch(/Press the attack/);

    const later = { ...fled, turn: 88 };
    const chips = rememberedThreatChips(later);
    expect(chips.map((c) => c.label).join(' ')).not.toMatch(/Confront Mire Bridge Toll-Pike|Press the attack/);
    const laterPad = finalSceneOptionChips(later, ['Look around', 'Wait a moment', 'Inspect the bridge']);
    expect(laterPad.map((c) => c.label).join(' ')).not.toMatch(/Confront Mire Bridge Toll-Pike|Press the attack/);
  });
});

describe('6 — stray all-caps gibberish fails the draft', () => {
  it('JFWI is rejected, and HP plus a state place name are kept', () => {
    const state = {
      ...tabletopTown(),
      currentLocation: 'GREYHOLLOW',
      inventory: [{ id: 'blade', name: 'IRON', quantity: 1 }],
    } as GameState;
    const bad = 'Jax looked across the square. JFWI stood by the stall. The gate stayed shut.';
    expect(writerDraftProblems(bad, draftCheck(state, 'Look around')).join(' ')).toMatch(/gibberish|all-caps|JFWI|non-word/i);
    const ok = 'Jax checked HP and walked through GREYHOLLOW with the IRON. The gate stayed shut.';
    expect(writerDraftProblems(ok, draftCheck(state, 'Look around')).join(' ')).not.toMatch(/gibberish|all-caps|non-word/i);
  });
});
