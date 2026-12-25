/**
 * Pass 20 — settled spend/refusal stays the writer event, System reads carry the
 * full sheet, Story RPG forge work resolves, and Talk/Read stay distinct.
 * Offline only — no OpenRouter calls.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from '../game/defaults';
import {
  buildCompletedEventPacket,
  formatWriterFacingEvent,
} from '../game/completedEventPacket';
import { clampSystemHousing } from '../game/systemHousing';
import { parsePlayerIntent } from '../game/intentParser';
import { settleStatPoints, unspentStatPoints } from '../game/rules/abilityPoints';
import { applyStoryRpgTurn } from '../game/storyRpgProgress';
import { stanceEventFromAction } from '../game/npcStance';
import { prepareWriterInputWithTownsfolk } from '../game/townsfolk';
import { addressedCastName } from '../game/talkEnvelope';
import { finalizeWriterPage } from '../game/writerTurn';
import { settleSkillUse } from '../game/rules/skillGrowth';
import type { GameState } from '../game/types';

function baseState(mode: 'litrpg' | 'rpg' | 'dnd', seed: string): GameState {
  const base = createInitialState('Jax', mode, undefined, seed) as GameState;
  return {
    ...base,
    engineMode: mode,
    campaignBibleId: mode === 'dnd' ? 'cursed-keep' : mode === 'rpg' ? 'embercourt-oath' : 'summoned-pact',
    currentLocation: mode === 'dnd' ? 'Greyhollow Inn' : mode === 'rpg' ? 'Ash Hall' : 'Floor 2 Stair',
    turn: 21,
    character: {
      ...base.character,
      name: 'Jax',
      level: 2,
      xp: 40,
      xpToNext: 120,
      mp: 12,
      maxMp: 12,
      classId: mode === 'litrpg' ? 'paladin' : base.character.classId,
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
      present: ['Lisle', 'Kellan Hart'],
      props: ['anvil', 'forge'],
      lastBeat: '',
      updatedTurn: 21,
    },
    npcMemories: [
      {
        npcId: 'lisle',
        npcName: 'Lisle',
        disposition: 'neutral',
        facts: ['The hall forge stays cold until dusk.'],
        lastSeenTurn: 21,
        location: mode === 'rpg' ? 'Ash Hall' : 'Floor 2 Stair',
        met: true,
      },
      {
        npcId: 'kellan',
        npcName: 'Kellan Hart',
        disposition: 'neutral',
        facts: ['The ash door stays barred after dusk.'],
        lastSeenTurn: 21,
        location: mode === 'rpg' ? 'Ash Hall' : 'Floor 2 Stair',
        met: true,
      },
    ],
  } as GameState;
}

function forgedStateSkills(state: GameState) {
  return state.character.namedSkills ?? [];
}

const SPEND = 'I put my unspent stat point into Strength.';
const REFUSE = 'I put my unspent stat point into Strength.';
const READOUT = 'I check my System panel for my level.';

describe('1 — settled stat spend and full System readout reach the writer', () => {
  it('a settled Strength spend is the primary writer event, not an ambient tent beat', () => {
    const before = baseState('litrpg', 'p20-spend');
    expect(unspentStatPoints(before)).toBeGreaterThan(0);
    const spent = settleStatPoints(before, SPEND);
    expect(spent.settled).toBe(true);
    expect(spent.state.character.attributes.STR).toBe(15);
    const ambient = 'The tent flap stirred and the room stayed as it was.';
    const packet = formatWriterFacingEvent(
      buildCompletedEventPacket(spent.state, SPEND, { engineResult: ambient, priorState: before }),
    );
    expect(packet).toMatch(/STR|Strength/i);
    expect(packet).toMatch(/15/);
    expect(packet).toMatch(/0 unspent stat points remain/i);
    expect(packet).not.toMatch(/tent flap stirred/i);
  });

  it('a zero-point refusal is the primary writer event, not a room-look beat', () => {
    const spentOut = {
      ...baseState('litrpg', 'p20-refuse'),
      turn: 64,
      character: {
        ...baseState('litrpg', 'p20-refuse').character,
        statAllocations: [{ level: 2, bonus: { CON: 1 } }],
        attributes: { STR: 14, DEX: 12, CON: 15, INT: 12, WIS: 10, CHA: 10 },
      },
    } as GameState;
    const refused = settleStatPoints(spentOut, REFUSE);
    expect(refused.settled).toBe(true);
    expect(refused.fact).toMatch(/No unspent stat points remain/i);
    const packet = formatWriterFacingEvent(
      buildCompletedEventPacket(refused.state, REFUSE, { engineResult: 'Jax looked around the tent.', priorState: spentOut }),
    );
    expect(packet).toMatch(/No unspent stat points remain/i);
    expect(packet).not.toMatch(/looked around the tent/i);
  });

  it('an explicit System read supplies level, HP, MP, XP, stats, and skills', () => {
    const state = baseState('litrpg', 'p20-readout');
    const packet = formatWriterFacingEvent(buildCompletedEventPacket(state, READOUT));
    expect(packet).toMatch(/Level:?\s*2/i);
    expect(packet).toMatch(/HP:?\s*31\s*\/\s*31/i);
    expect(packet).toMatch(/MP:?\s*12\s*\/\s*12/i);
    expect(packet).toMatch(/XP:?\s*40\s*\/\s*120/i);
    expect(packet).toMatch(/STR\s*14/);
    expect(packet).toMatch(/Skills:/i);
    expect(packet).not.toMatch(/only the change is given, never the sheet/i);
    const sealed = finalizeWriterPage(state, 'The stair stayed quiet.', READOUT);
    expect(sealed).not.toMatch(/^Level 2\. HP 31 \/ 31\.$/);
    expect(finalizeWriterPage(state, sealed, READOUT)).toBe(sealed);
  });
});

describe('2 — Story RPG forge work, real help, and direct questions', () => {
  it('a forge or repair at the smithy attempts the craft and can advance smithing', () => {
    const hall = {
      ...baseState('rpg', 'p20-forge'),
      currentLocation: 'Ash Hall smithy',
      character: {
        ...baseState('rpg', 'p20-forge').character,
        profession: 'Blacksmithing',
        professionLevel: 1,
      },
    } as GameState;
    const story = applyStoryRpgTurn(hall, 'I forge a horseshoe at the anvil.');
    const skill = settleSkillUse(story.state, 'I forge a horseshoe at the anvil.', { success: true, d20: 18 });
    const forged = skill.state.craftAttempt ?? story.state.craftAttempt;
    expect(forged?.source).toBe('craft');
    expect([...story.receipts, ...skill.receipts].join(' ')).toMatch(/horseshoe|forge|repair|smith/i);
    expect([...story.receipts, ...skill.receipts].join(' ')).not.toMatch(/empty hands|nothing came of it/i);
    const named = forgedStateSkills(story.state);
    expect(named.some((row) => /smith/i.test(row.id) && (row.level ?? row.xp ?? 0) > 0) || forged?.succeeded === true).toBe(true);

    const repairState = { ...hall, inventory: [{ id: 'blade', name: 'Dull blade', quantity: 1 } as never] };
    const repairedStory = applyStoryRpgTurn(repairState, 'I repair the dull blade at the forge.');
    const repairedSkill = settleSkillUse(repairedStory.state, 'I repair the dull blade at the forge.', { success: true, d20: 18 });
    const repaired = repairedSkill.state.craftAttempt ?? repairedStory.state.craftAttempt;
    expect(repaired?.source).toBe('craft');
    expect([...repairedStory.receipts, ...repairedSkill.receipts].join(' ')).not.toMatch(/empty hands|nothing came of it/i);
  });

  it('an offer or a failed trade is not narrated as help', () => {
    const state = {
      ...baseState('rpg', 'p20-help'),
      npcMemories: (baseState('rpg', 'p20-help').npcMemories ?? []).map((row) => (
        row.npcName === 'Lisle' ? { ...row, disposition: 'unknown' as const } : row
      )),
    } as GameState;
    const offered = applyStoryRpgTurn(state, 'I offer to help Lisle repair the hinge.');
    expect(offered.receipts.join(' ')).not.toMatch(/after you helped|You helped/i);
    expect(stanceEventFromAction(state, 'I offer to help Lisle repair the hinge.')).toBeNull();

    const failed = applyStoryRpgTurn(state, 'I try to trade Lisle a dull blade for bread.');
    expect(failed.receipts.join(' ')).not.toMatch(/after you helped|You helped/i);
    expect(stanceEventFromAction(state, 'I try to trade Lisle a dull blade for bread.', { engineResult: 'The trade failed.' })).toBeNull();
  });

  it('a targeted Ask passes the addressed NPC and the question to the writer', () => {
    const state = baseState('rpg', 'p20-ask');
    const prepared = prepareWriterInputWithTownsfolk(state, 'Ask Lisle what the forge needs before dusk.');
    const facing = prepared.writerFacing;
    expect(prepared.packet.verb).toBe('spoke');
    expect(prepared.packet.talkContext ?? facing).toMatch(/ADDRESSEE:\s*Lisle/);
    expect(prepared.packet.talkContext ?? facing).toMatch(/what the forge needs before dusk/i);
    expect(facing).toMatch(/Lisle/);
    expect(facing).not.toMatch(/silent glance|looked away without answering/i);
  });
});

describe('3 — Tabletop Read, place slots, Talk classification, and named speakers', () => {
  it('a Read page is not stamped with the canned observation line', () => {
    const table = {
      ...baseState('dnd', 'p20-read'),
      currentLocation: 'Greyhollow Inn',
      lastCheckResult: { label: 'Insight', d20s: [16], kept: 16, advState: 'normal', mods: [], total: 16, dc: 10, outcome: 'success' },
      sceneFacts: {
        crowd: 'sparse',
        noise: 'quiet',
        present: ['Baroness Mirelle'],
        props: ['a river ford turning green'],
        lastBeat: '',
        updatedTurn: 14,
      },
      npcMemories: [{
        npcId: 'mirelle',
        npcName: 'Baroness Mirelle',
        disposition: 'neutral',
        facts: ['She keeps the toll ledger in a green book.'],
        lastSeenTurn: 14,
        location: 'Greyhollow Inn',
        met: true,
      }],
    } as GameState;
    const packet = formatWriterFacingEvent(buildCompletedEventPacket(table, 'Read Baroness Mirelle'));
    expect(packet).toMatch(/green book|toll ledger/i);
    const sealed = finalizeWriterPage(table, 'The inn stayed quiet.', 'Read Baroness Mirelle');
    expect(sealed).not.toMatch(/caught one clear observation/i);
    expect(sealed).not.toMatch(/caught nothing new/i);
    expect(finalizeWriterPage(table, sealed, 'Read Baroness Mirelle')).toBe(sealed);
  });

  it('a place description is never the speaker or the person told', () => {
    const table = {
      ...baseState('dnd', 'p20-place'),
      sceneFacts: {
        crowd: 'sparse',
        noise: 'quiet',
        present: ['Baroness Mirelle', 'a river ford turning green'],
        props: [],
        lastBeat: '',
        updatedTurn: 14,
      },
      npcMemories: [{
        npcId: 'mirelle',
        npcName: 'Baroness Mirelle',
        disposition: 'neutral',
        facts: [],
        lastSeenTurn: 14,
        location: 'Greyhollow Inn',
        met: true,
      }],
    } as GameState;
    expect(addressedCastName(table, 'Talk to Baroness Mirelle')).toBe('Baroness Mirelle');
    const packet = buildCompletedEventPacket(table, 'Talk to Baroness Mirelle', { typed: true });
    expect(packet.target ?? '').not.toMatch(/river ford/i);
    expect(packet.target).toBe('Baroness Mirelle');
    const facing = formatWriterFacingEvent(packet);
    expect(facing).not.toMatch(/told a river ford/i);
  });

  it('a Talk turn stays talk, and take stock, a job question, and an empty-station deal stay on the packet', () => {
    const table = {
      ...baseState('dnd', 'p20-talk'),
      sceneFacts: {
        crowd: 'sparse',
        noise: 'quiet',
        present: ['Heleda Thatch'],
        props: [],
        lastBeat: '',
        updatedTurn: 36,
      },
      npcMemories: [{
        npcId: 'heleda',
        npcName: 'Heleda Thatch',
        disposition: 'neutral',
        facts: ['She watches the toll-pike from the door.'],
        lastSeenTurn: 36,
        location: 'Greyhollow Inn',
        met: true,
      }],
      inventory: [{ id: 'rope', name: 'Rope', quantity: 1 } as never],
    } as GameState;
    expect(parsePlayerIntent('Talk to Heleda Thatch', table).kind).toBe('talk');
    const talk = buildCompletedEventPacket(table, 'Talk to Heleda Thatch', { typed: true });
    expect(talk.verb).toBe('spoke');
    expect(talk.verb).not.toBe('read');
    const facing = formatWriterFacingEvent(talk);
    expect(facing).not.toMatch(/^READ:/m);

    const stock = formatWriterFacingEvent(buildCompletedEventPacket(table, 'Take stock'));
    expect(stock).toMatch(/HP/i);
    expect(stock).toMatch(/Rope/i);

    const job = prepareWriterInputWithTownsfolk(table, 'Ask Heleda Thatch about the toll-pike job.');
    expect(job.packet.verb).toBe('spoke');
    expect(job.packet.talkContext ?? job.writerFacing).toMatch(/ADDRESSEE:\s*Heleda Thatch/);
    expect(job.packet.talkContext ?? job.writerFacing).toMatch(/toll-pike/i);

    const deal = formatWriterFacingEvent(buildCompletedEventPacket(
      { ...table, sceneFacts: { ...table.sceneFacts!, present: [] }, npcMemories: [] },
      'I deal at the empty station.',
      { engineResult: 'The station is empty. No deal was made.' },
    ));
    expect(deal).toMatch(/empty station|No deal was made/i);
  });

  it('a known NPC keeps their name instead of Bandit or the stranger', () => {
    const table = {
      ...baseState('dnd', 'p20-name'),
      sceneFacts: {
        crowd: 'sparse',
        noise: 'quiet',
        present: ['Heleda Thatch'],
        props: [],
        lastBeat: '',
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
    expect(prepared.packet.talkContext ?? prepared.writerFacing).toMatch(/ADDRESSEE:\s*Heleda Thatch/);
    expect(prepared.packet.talkContext ?? '').not.toMatch(/ADDRESSEE:\s*(?:Bandit|the stranger)/i);
    const sealed = finalizeWriterPage(
      { ...table, completedEvent: prepared.packet, sceneFacts: { ...table.sceneFacts!, lastAddressee: 'Heleda Thatch' } },
      'Heleda Thatch said the road stays watched.',
      'Talk to Heleda Thatch',
    );
    expect(sealed).toMatch(/Heleda Thatch/);
    expect(finalizeWriterPage(
      { ...table, completedEvent: prepared.packet, sceneFacts: { ...table.sceneFacts!, lastAddressee: 'Heleda Thatch' } },
      sealed,
      'Talk to Heleda Thatch',
    )).toBe(sealed);
  });
});
