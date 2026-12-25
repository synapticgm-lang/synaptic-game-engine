/**
 * Pass 21 — one owner per decision. System reads, spends, and refusals are typed
 * primary events; Story RPG craft uses a resolved product; the first-fight gate
 * keeps its exclusive chips; ledger refs paint once in one format.
 * Offline only — no OpenRouter calls.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from '../game/defaults';
import {
  buildCompletedEventPacket,
  formatWriterFacingEvent,
} from '../game/completedEventPacket';
import { clampSystemHousing } from '../game/systemHousing';
import { parsePlayerSteps, sheetContextFromState } from '../game/intentParser';
import { settleStatPoints, unspentStatPoints } from '../game/rules/abilityPoints';
import { applyStoryRpgTurn } from '../game/storyRpgProgress';
import { resolveStoryCraftTurn } from '../game/storyCraft';
import { prepareWriterInputWithTownsfolk } from '../game/townsfolk';
import { finalizeWriterPage } from '../game/writerTurn';
import {
  firstFightChoiceSet,
  openFirstFightGate,
  resolveFirstFightChoice,
} from '../game/rules/firstFightChoice';
import { finalSceneOptionChips } from '../game/finalOptions';
import { commitOfferedPad } from '../game/playTranscript';
import { applyTabletopSheet, resolveSheet } from '../game/tabletop/characterBuild';
import { DEFAULT_HOUSE_RULES } from '../game/rules/houseRules';
import {
  acceptTokenOrLedgerStory,
  paintTokensOrDrop,
} from '../game/tokenProse';
import { applyCharacterXpGain } from '../game/characterXp';
import type { ActiveEncounter, GameState } from '../game/types';

const T4 = 'I check my System panel for my level and unspent stat points.';
const T5 = 'I check my System panel for my level.';
const T21 = 'I put my unspent stat point into Strength.';
const T45 = 'take stock';
const T57 = 'I check my System panel for my level.';
const T64 = 'I put my unspent stat point into Strength.';
const T94 = 'Check Status';

function litrpgState(seed: string, turn: number): GameState {
  const base = createInitialState('Jax', 'litrpg', undefined, seed) as GameState;
  return {
    ...base,
    engineMode: 'litrpg',
    campaignBibleId: 'summoned-pact',
    currentLocation: 'Floor 2 Stair',
    turn,
    character: {
      ...base.character,
      name: 'Jax',
      level: 2,
      xp: 0,
      xpToNext: 187,
      mp: 12,
      maxMp: 12,
      classId: 'paladin',
      statAllocations: [],
      attributes: { STR: 14, DEX: 12, CON: 14, INT: 12, WIS: 10, CHA: 10 },
      hp: 31,
      maxHp: 31,
      namedSkills: [{ id: 'athletics', rank: 1, uses: 1, level: 1, xp: 0 }],
    },
    systemHousing: clampSystemHousing({
      housing: 'private_window',
      parts: { level: true, experience: true, health: true, power_pool: true, skills: true } as never,
    }),
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: {
      crowd: 'sparse',
      noise: 'quiet',
      present: ['Hale'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [{
      npcId: 'hale',
      npcName: 'Hale',
      disposition: 'neutral',
      facts: ['Hale watches the stair.'],
      lastSeenTurn: turn,
      location: 'Floor 2 Stair',
      met: true,
    }],
  } as GameState;
}

function rpgState(seed: string, turn: number): GameState {
  const base = createInitialState('Jax', 'rpg', undefined, seed) as GameState;
  return {
    ...base,
    engineMode: 'rpg',
    campaignBibleId: 'embercourt-oath',
    currentLocation: 'Ash Hall',
    turn,
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    places: [
      { id: 'ash-hall', name: 'Ash Hall', description: 'A cold hall with no forge.', kind: 'town' },
      { id: 'village-smithy', name: 'Village smithy', description: 'A working forge and anvil.', kind: 'town' },
    ],
    sceneFacts: {
      crowd: 'sparse',
      noise: 'quiet',
      present: ['Lisle'],
      props: [],
      lastBeat: '',
      updatedTurn: turn,
    },
    npcMemories: [{
      npcId: 'lisle',
      npcName: 'Lisle',
      disposition: 'neutral',
      facts: ['The Village smithy keeps the only forge.'],
      lastSeenTurn: turn,
      location: 'Ash Hall',
      met: true,
    }],
    inventory: [],
  } as GameState;
}

function tabletopGate(foe: ActiveEncounter): GameState {
  const s0 = createInitialState(undefined, 'dnd');
  const applied = applyTabletopSheet({
    ...s0,
    seed: 'p21-fight',
    engineMode: 'dnd',
    turn: 19,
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
  const ready = {
    ...applied,
    companions: [],
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    arcDirector: { ...(applied.arcDirector ?? {}), encounterClearedReceipts: [] },
    character: { ...applied.character, name: 'Jax', level: 1, hp: 10, maxHp: 10 },
    sceneFacts: { crowd: 'none', noise: 'quiet', present: [], props: [], lastBeat: '', updatedTurn: 19 },
    currentLocation: 'Greyhollow Inn',
  } as GameState;
  return openFirstFightGate(ready, foe);
}

const bandit: ActiveEncounter = {
  name: 'Bandit',
  level: 1,
  hp: 11,
  maxHp: 11,
  armorClass: 12,
  strength: 12,
  dexterity: 15,
  constitution: 12,
  xpReward: 50,
  goldReward: 0,
};

const giantRat: ActiveEncounter = {
  name: 'Giant Rat',
  level: 1,
  hp: 7,
  maxHp: 7,
  armorClass: 12,
  strength: 7,
  dexterity: 15,
  constitution: 11,
  xpReward: 25,
  goldReward: 0,
};

function primaryOf(packet: { primaryEvent?: { kind?: string } } | undefined): string {
  return packet?.primaryEvent?.kind ?? '';
}

describe('A — typed System reads, spends, and refusals own the primary event', () => {
  it('T4 compound System read is a typed readout, including the post-award XP snapshot', () => {
    const before = litrpgState('p21-t4', 4);
    const steps = parsePlayerSteps(T4, sheetContextFromState(before));
    expect(steps.steps.some((step) => step.action === 'system_read')).toBe(true);
    expect(steps.steps.some((step) => step.action === 'stat_spend')).toBe(false);

    const awarded = applyCharacterXpGain(before.character, 46, 'litrpg', before.systemHousing);
    expect(awarded.character.xp).toBe(46);
    const prepared = prepareWriterInputWithTownsfolk({ ...before, character: awarded.character }, T4, { xp: 46, xpGained: 46 });
    expect(primaryOf(prepared.packet)).toBe('system-read');
    expect(prepared.state.character.xp).toBe(46);
    const facing = prepared.writerFacing;
    expect(facing).toMatch(/SHEET:.*XP:\s*46\/187/);
    expect(facing).not.toMatch(/SHEET:.*XP:\s*0\/187/);
    expect(facing).toMatch(/Level:?\s*2/);
    expect(facing).toMatch(/HP:?\s*31\s*\/\s*31/);
    expect(facing).toMatch(/MP:?\s*12\s*\/\s*12/);
    expect(facing).toMatch(/STR\s*14/);
    expect(facing).toMatch(/Skills:/i);
    expect(facing).not.toMatch(/what changed since .+ last looked/i);
    expect(facing).not.toMatch(/only what changed/i);
    expect(facing).not.toMatch(/SPEAKER TOKEN/);
    expect((facing.match(/^ENGINE RESULT:/gm) ?? []).length).toBeLessThanOrEqual(1);
  });

  it('T5 System read keeps the same post-award XP the T4 snapshot already showed', () => {
    const afterT4 = {
      ...litrpgState('p21-t5', 5),
      character: {
        ...litrpgState('p21-t5', 5).character,
        xp: 46,
        xpToNext: 187,
      },
    } as GameState;
    const prepared = prepareWriterInputWithTownsfolk(afterT4, T5, { xp: 0 });
    expect(primaryOf(prepared.packet)).toBe('system-read');
    expect(prepared.writerFacing).toMatch(/SHEET:.*XP:\s*46\/187/);
    expect(prepared.writerFacing).not.toMatch(/what changed since .+ last looked/i);
  });

  it('T21 settled Strength spend is the primary event and travel stays background', () => {
    const before = {
      ...litrpgState('p21-t21', 21),
      circling: { movedTurn: 21, lastLocation: 'Floor 1 Antechamber', prevPlace: 'Floor 1 Antechamber' },
      previousLocationSheet: { name: 'Floor 1 Antechamber' },
    } as GameState;
    expect(unspentStatPoints(before)).toBeGreaterThan(0);
    const spent = settleStatPoints(before, T21);
    expect(spent.settled).toBe(true);
    expect(spent.state.character.attributes.STR).toBe(15);
    const steps = parsePlayerSteps(T21, sheetContextFromState(before));
    expect(steps.steps.some((step) => step.action === 'stat_spend')).toBe(true);

    const prepared = prepareWriterInputWithTownsfolk(spent.state, T21, {
      priorState: before,
      engineResult: 'The tent flap stirred and the room stayed as it was.',
    });
    expect(primaryOf(prepared.packet)).toBe('stat-spend');
    const facing = prepared.writerFacing;
    expect(facing).toMatch(/STR|Strength/i);
    expect(facing).toMatch(/15/);
    expect(facing).toMatch(/COMPLETED EVENT:[\s\S]*stat/i);
    expect(facing).not.toMatch(/tent flap stirred/i);
    expect(facing).not.toMatch(/This turn is active travel/);
    expect(facing).not.toMatch(/SPEAKER TOKEN/);
    expect(facing).not.toMatch(/Narrate one arrival/);
  });

  it('T45 take stock is a System read, not a bag inspect', () => {
    const state = litrpgState('p21-t45', 45);
    const steps = parsePlayerSteps(T45, sheetContextFromState(state));
    expect(steps.steps.some((step) => step.action === 'system_read')).toBe(true);
    const prepared = prepareWriterInputWithTownsfolk(state, T45);
    expect(primaryOf(prepared.packet)).toBe('system-read');
    expect(prepared.packet.ledgerRead).toBe(true);
    expect(prepared.writerFacing).toMatch(/SHEET:/);
    expect(prepared.writerFacing).toMatch(/XP:/);
    expect(prepared.writerFacing).toMatch(/Skills:/i);
    expect(prepared.writerFacing).not.toMatch(/HP \d+ \/ \d+; carried /i);
    expect(prepared.writerFacing).not.toMatch(/nothing carried/i);
  });

  it('T57 and T94 explicit System reads ask for current values, not change-only', () => {
    for (const [turn, line] of [[57, T57], [94, T94]] as const) {
      const state = litrpgState(`p21-t${turn}`, turn);
      const prepared = prepareWriterInputWithTownsfolk(state, line);
      expect(primaryOf(prepared.packet)).toBe('system-read');
      expect(prepared.writerFacing).toMatch(/SHEET:.*Level:/);
      expect(prepared.writerFacing).toMatch(/HP:/);
      expect(prepared.writerFacing).toMatch(/XP:/);
      expect(prepared.writerFacing).toMatch(/Stats:/);
      expect(prepared.writerFacing).toMatch(/Skills:/i);
      expect(prepared.writerFacing).not.toMatch(/what changed since .+ last looked/i);
      expect(prepared.writerFacing).not.toMatch(/Outcome: read the change below/);
    }
  });

  it('T64 zero-point refusal is the primary event, not a room-look beat', () => {
    const spentOut = {
      ...litrpgState('p21-t64', 64),
      character: {
        ...litrpgState('p21-t64', 64).character,
        statAllocations: [{ level: 2, bonus: { CON: 1 } }],
        attributes: { STR: 14, DEX: 12, CON: 15, INT: 12, WIS: 10, CHA: 10 },
      },
    } as GameState;
    const refused = settleStatPoints(spentOut, T64);
    expect(refused.settled).toBe(true);
    const steps = parsePlayerSteps(T64, sheetContextFromState(spentOut));
    expect(steps.steps.some((step) => step.action === 'stat_spend' || step.action === 'stat_refuse')).toBe(true);
    const prepared = prepareWriterInputWithTownsfolk(refused.state, T64, {
      priorState: spentOut,
      engineResult: 'Jax looked around the tent.',
    });
    expect(primaryOf(prepared.packet)).toBe('stat-refuse');
    expect(prepared.writerFacing).toMatch(/No unspent stat points remain/i);
    expect(prepared.writerFacing).not.toMatch(/looked around the tent/i);
    expect(prepared.writerFacing).not.toMatch(/SPEAKER TOKEN/);
  });
});

describe('B — Story RPG craft uses a resolved product, not raw-text regex', () => {
  it('questions and mentions do not craft, barter, or invent a horseshoe destination', () => {
    const hall = rpgState('p21-ask', 3);
    const ctx = sheetContextFromState(hall);
    const question = 'Ask Lisle whether the smith can forge a horseshoe.';
    const steps = parsePlayerSteps(question, ctx);
    expect(steps.steps.some((step) => step.action === 'craft')).toBe(false);
    expect(steps.steps.some((step) => step.action === 'deal' || step.deal)).toBe(false);
    expect(resolveStoryCraftTurn(hall, question)).toBeNull();
    const asked = applyStoryRpgTurn(hall, question);
    expect(asked.state.craftAttempt).toBeUndefined();
    expect(asked.receipts.join(' ')).not.toMatch(/forged|Craft:/i);
    expect(asked.receipts.join(' ')).not.toMatch(/trade failed|barter/i);

    const mention = applyStoryRpgTurn(hall, 'I mention the forge to Lisle.');
    expect(mention.state.craftAttempt).toBeUndefined();
    expect(resolveStoryCraftTurn(hall, 'What does the forge need?')).toBeNull();
    expect(resolveStoryCraftTurn(hall, 'Ask Lisle about repairing the hinge.')).toBeNull();

    const walk = parsePlayerSteps('I forge a horseshoe.', ctx);
    expect(walk.steps.some((step) => step.destination && /horseshoe/i.test(step.destination))).toBe(false);
  });

  it('a real forge uses the resolved product, current-place forge only, and commits atomically', () => {
    const hall = rpgState('p21-forge', 27);
    const hallCraft = resolveStoryCraftTurn(hall, 'I forge a horseshoe.');
    expect(hallCraft?.state.craftAttempt?.succeeded).toBe(false);
    expect(hallCraft?.fact ?? '').toMatch(/forge/i);
    const atHall = applyStoryRpgTurn(hall, 'I forge a horseshoe.');
    expect(atHall.state.craftAttempt?.succeeded).not.toBe(true);
    expect((atHall.state.inventory ?? []).some((item) => /horseshoe/i.test(item.name ?? ''))).toBe(false);

    const smithy = {
      ...hall,
      currentLocation: 'Village smithy',
      turn: 40,
      sceneFacts: { ...hall.sceneFacts!, props: ['forge', 'anvil'], updatedTurn: 40 },
    } as GameState;
    const steps = parsePlayerSteps('I forge a horseshoe.', sheetContextFromState(smithy));
    expect(steps.steps.some((step) => step.action === 'craft')).toBe(true);
    expect(steps.steps.find((step) => step.action === 'craft')?.target).toMatch(/horseshoe/i);

    const forged = applyStoryRpgTurn(smithy, 'I forge a horseshoe.');
    expect(forged.state.craftAttempt?.succeeded).toBe(true);
    expect(forged.state.craftAttempt?.itemName).toMatch(/^horseshoe$/i);
    expect((forged.state.inventory ?? []).some((item) => /^horseshoe$/i.test(item.name ?? ''))).toBe(true);
    expect(forged.state.character.namedSkills?.some((row) => row.id === 'blacksmithing' && (row.level ?? 0) > 0)).toBe(true);
    expect(forged.receipts.join(' ')).toMatch(/horseshoe/i);
    expect(forged.receipts.join(' ')).not.toMatch(/nd hammer|n iron/i);

    const blade = applyStoryRpgTurn(smithy, 'I forge an iron knife blade.');
    expect(blade.state.craftAttempt?.itemName ?? '').not.toMatch(/^n iron/i);
    expect(blade.state.craftAttempt?.itemName ?? '').toMatch(/iron knife blade/i);

    const full = {
      ...smithy,
      inventory: Array.from({ length: 40 }, (_, i) => ({
        id: `pack-${i}`,
        name: `Packed crate ${i}`,
        quantity: 1,
        rarity: 'Common',
      })),
    } as GameState;
    const blocked = applyStoryRpgTurn(full, 'I forge a horseshoe.');
    expect(blocked.state.craftAttempt?.succeeded).not.toBe(true);
    expect(blocked.state.character.namedSkills?.some((row) => row.id === 'blacksmithing')).not.toBe(true);
    expect((blocked.state.inventory ?? []).some((item) => /horseshoe/i.test(item.name ?? ''))).toBe(false);
  });

  it('repairs use the same current-place forge check and a held item', () => {
    const hall = {
      ...rpgState('p21-repair', 59),
      inventory: [{ id: 'blade', name: 'Dull blade', quantity: 1, rarity: 'Common' }],
    } as GameState;
    const away = applyStoryRpgTurn(hall, 'I repair the dull blade.');
    expect(away.state.craftAttempt?.succeeded).not.toBe(true);

    const smithy = {
      ...hall,
      currentLocation: 'Village smithy',
      sceneFacts: { ...hall.sceneFacts!, props: ['forge'], updatedTurn: 59 },
    } as GameState;
    const repaired = applyStoryRpgTurn(smithy, 'I repair the dull blade.');
    expect(repaired.state.craftAttempt?.succeeded).toBe(true);
    expect(repaired.state.craftAttempt?.itemName).toMatch(/blade/i);
  });

  it('asking where the smithy is names the real place and does not invent one', () => {
    const hall = rpgState('p21-route', 7);
    const prepared = prepareWriterInputWithTownsfolk(hall, 'Ask Lisle where the smithy is.');
    expect(prepared.packet.verb).toBe('spoke');
    expect(prepared.writerFacing).toMatch(/Village smithy/);
    expect(prepared.writerFacing).not.toMatch(/invented smithy|there is a forge here/i);
    const facing = formatWriterFacingEvent(buildCompletedEventPacket(hall, 'Ask Lisle where the smithy is.'));
    expect(facing).toMatch(/ADDRESSEE:\s*Lisle|Lisle/);
  });
});

describe('C — first-fight gate chips and observation outcomes', () => {
  it.each([
    ['talkable', bandit],
    ['mute', giantRat],
  ] as const)('the exclusive Back off / Talk / Fight set survives for a %s foe', (_label, foe) => {
    const gated = tabletopGate(foe);
    const set = firstFightChoiceSet(gated);
    expect(set.active).toBe(true);
    expect(set.options).toEqual(['Back off', `Talk to ${set.encounter?.name ?? foe.name}`, 'Fight']);
    expect(set.chips?.map((chip) => chip.actionId)).toEqual([
      'first-fight:back-off',
      'first-fight:talk',
      'first-fight:fight',
    ]);

    const chips = finalSceneOptionChips(gated, set.options);
    expect(chips.map((chip) => chip.label)).toEqual(set.options);
    expect(chips.map((chip) => chip.actionId)).toEqual(set.chips?.map((chip) => chip.actionId));

    const committed = commitOfferedPad(gated);
    expect(committed.offeredPad?.choices).toEqual(set.options);
    expect(committed.offeredPad?.chips?.map((chip) => chip.actionId)).toEqual(
      set.chips?.map((chip) => chip.actionId),
    );

    const facing = formatWriterFacingEvent(buildCompletedEventPacket(gated, 'Look around'));
    for (const label of set.options) expect(facing).toContain(label);

    const backed = resolveFirstFightChoice(gated, 'Back off');
    expect(backed.handled).toBe(true);
    expect(backed.state.activeEncounter).toBeNull();
    const talked = resolveFirstFightChoice(gated, `Talk to ${set.encounter?.name ?? foe.name}`);
    expect(talked.handled).toBe(true);
    expect(talked.state.activeEncounter).toBeNull();
    const fought = resolveFirstFightChoice(gated, 'Fight');
    expect(fought.handled).toBe(true);
    expect(fought.state.activeEncounter?.name).toBeTruthy();
  });

  it('an inspect page is not padded with the surroundings fallback', () => {
    const state = litrpgState('p21-inspect', 12);
    const sealed = finalizeWriterPage(state, 'The stair stayed quiet.', 'Inspect the surroundings');
    expect(sealed).not.toMatch(/surroundings stayed as it was/i);
    expect(sealed).not.toMatch(/immediate surroundings stayed as it was/i);
    expect(finalizeWriterPage(state, sealed, 'Inspect the surroundings')).toBe(sealed);
  });
});

describe('D — one ledger reference format and no post-writer speaker rewrite', () => {
  it('@{t5} is an invalid reference and is not painted into braces', () => {
    const painted = paintTokensOrDrop('Jax looked at @{t5}.', (tok) => (tok === 't5' ? 'Lisle' : undefined));
    expect(painted).not.toMatch(/@\{/);
    expect(painted).not.toMatch(/\{Lisle\}/);
    expect(painted).not.toMatch(/@\{Lisle\}/);

    const state = rpgState('p21-token', 2);
    const packet = buildCompletedEventPacket(state, 'Talk to Lisle', { typed: true });
    const raw = JSON.stringify({
      refs: [{ tok: 't1', id: 'here', use: 'place' }, { tok: 't5', id: 'lisle', use: 'speaker' }],
      lines: [
        { fn: 'place', text: 'Ash Hall stayed quiet.' },
        { fn: 'action', text: 'Jax looked at @{t5}.' },
        { fn: 'speech', speaker_tok: 't5', text: 'The Village smithy keeps the only forge.' },
        { fn: 'hook', text: 'Ash hung in the air.' },
      ],
    });
    const accepted = acceptTokenOrLedgerStory(raw, { ...state, completedEvent: packet }, packet);
    expect(accepted.prose).not.toMatch(/@\{/);
    expect(accepted.prose).not.toMatch(/\{Lisle\}/);
    const sealed = finalizeWriterPage(state, accepted.prose || 'Jax looked at @{t5}.', 'Talk to Lisle');
    expect(sealed).not.toMatch(/@\{/);
    expect(sealed).not.toMatch(/\{Lisle\}/);
  });

  it('a valid @t5 reference paints once to the ledger name', () => {
    const painted = paintTokensOrDrop('Jax looked at @t5.', (tok) => (tok === 't5' ? 'Lisle' : undefined));
    expect(painted).toBe('Jax looked at Lisle.');
    expect(paintTokensOrDrop(painted, (tok) => (tok === 't5' ? 'Lisle' : undefined))).toBe(painted);
  });

  it('finalizeWriterPage does not rewrite Bandit or the stranger after the page is painted', () => {
    const table = {
      ...createInitialState('Jax', 'dnd', undefined, 'p21-speaker'),
      engineMode: 'dnd',
      currentLocation: 'Greyhollow Inn',
      turn: 18,
      openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
      sceneFacts: {
        crowd: 'sparse',
        noise: 'quiet',
        present: ['Heleda Thatch'],
        props: [],
        lastBeat: '',
        lastAddressee: 'Heleda Thatch',
        updatedTurn: 18,
      },
      npcMemories: [{
        npcId: 'heleda',
        npcName: 'Heleda Thatch',
        disposition: 'neutral',
        facts: [],
        lastSeenTurn: 18,
        location: 'Greyhollow Inn',
        met: true,
      }],
    } as GameState;
    const prepared = prepareWriterInputWithTownsfolk(table, 'Talk to Heleda Thatch');
    expect(prepared.packet.target ?? prepared.packet.talkContext ?? '').toMatch(/Heleda Thatch/);
    const sealed = finalizeWriterPage(
      { ...table, completedEvent: prepared.packet },
      'Heleda Thatch said the road stays watched.',
      'Talk to Heleda Thatch',
    );
    expect(sealed).toMatch(/Heleda Thatch/);
    expect(finalizeWriterPage({ ...table, completedEvent: prepared.packet }, sealed, 'Talk to Heleda Thatch')).toBe(sealed);
  });
});
