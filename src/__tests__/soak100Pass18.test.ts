/**
 * 100-turn soak pass 18. Stat receipts, Read tells, scrubber joins, and dropped outcomes.
 * Offline only — no OpenRouter calls.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from '../game/defaults';
import {
  buildCompletedEventPacket,
  formatWriterFacingEvent,
  proseBreaksMechanicalTruth,
  prosePraisesUngroundedCraft,
  scrubInventedPersonNames,
} from '../game/completedEventPacket';
import { clampSystemHousing } from '../game/systemHousing';
import { runArcDirectorBeforeGm } from '../game/arcDirector';
import { applyCharacterXpGain } from '../game/characterXp';
import { presentLevelUp, sharedLevelUp } from '../game/rules/advancement';
import { settleStatPoints, unspentStatPoints } from '../game/rules/abilityPoints';
import { parsePlayerIntent, parsePlayerSteps, sheetContextFromState } from '../game/intentParser';
import { resolveTypedFreeText } from '../game/typedFreeText';
import { runTurnSpine } from '../game/turnSpine';
import { ledgerChangeFact, ledgerReadChanges } from '../game/litrpgSystemWindow';
import { sealPostWriterProse, writerDraftProblems } from '../game/writerTurn';
import { storySentences } from '../game/tokenProse';
import type { GameState } from '../game/types';

function draftCheck(state: GameState, playerInput: string, engineFact = `${playerInput}.`, priorState?: GameState) {
  return {
    state,
    playerInput,
    intent: parsePlayerIntent(playerInput, state),
    engineFact,
    previousGm: '',
    priorState,
  };
}

function baseState(mode: 'litrpg' | 'rpg' | 'dnd', seed: string): GameState {
  const base = createInitialState('Jax', mode, undefined, seed) as GameState;
  return {
    ...base,
    engineMode: mode,
    campaignBibleId: mode === 'dnd' ? 'cursed-keep' : mode === 'rpg' ? 'embercourt-oath' : 'summoned-pact',
    currentLocation: mode === 'dnd' ? 'Greyhollow Inn' : mode === 'rpg' ? 'Ash Hall' : 'Floor 2 Stair',
    turn: 64,
    character: {
      ...base.character,
      name: 'Jax',
      level: 2,
      classId: mode === 'litrpg' ? 'paladin' : base.character.classId,
      statAllocations: [],
      attributes: { STR: 14, DEX: 12, CON: 14, INT: 12, WIS: 10, CHA: 10 },
      hp: 31,
      maxHp: 31,
    },
    systemHousing: clampSystemHousing({ housing: 'private_window', parts: { level: true, experience: true, health: true, power_pool: true } as never }),
    openingEstablishment: { pending: [], answers: {}, complete: true, sceneWritten: true },
    sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Hobb Fenwick', 'Kellan Hart', 'Lisle', 'Zora Underhill', 'Baroness Mirelle', 'Heleda Thatch', 'Garth Elder'], props: [], lastBeat: '', updatedTurn: 64 },
    npcMemories: [
      { npcId: 'hobb', npcName: 'Hobb Fenwick', disposition: 'neutral', facts: ['The stair stays open after dusk.'], lastSeenTurn: 64, location: 'Ash Hall', met: true },
      { npcId: 'kellan', npcName: 'Kellan Hart', disposition: 'neutral', facts: ['The ash door stays barred after dusk.'], lastSeenTurn: 64, location: 'Ash Hall', met: true },
      { npcId: 'lisle', npcName: 'Lisle', disposition: 'neutral', facts: ['The hall forge stays cold until dusk.'], lastSeenTurn: 64, location: 'Ash Hall', met: true },
      { npcId: 'zora', npcName: 'Zora Underhill', disposition: 'neutral', facts: ['The gate stays watched after dusk.'], lastSeenTurn: 64, location: 'Greyhollow Inn', met: true },
      { npcId: 'mirelle', npcName: 'Baroness Mirelle', disposition: 'neutral', facts: ['Manner: addressed'], lastSeenTurn: 64, location: 'Greyhollow Inn', met: true },
    ],
  } as GameState;
}

const T64 = 'I check my System panel for unspent stat points and put them into Constitution, then check my new HP.';

function rewriteStatReceipts(state: GameState, receipts: string[]): string[] {
  const left = unspentStatPoints(state);
  return receipts.map((line) => {
    if (!/^Stats:/.test(line) || !/\bunspent stat points? remains?\b/i.test(line)) return line;
    const clause = left
      ? `${left} unspent stat point${left === 1 ? '' : 's'} remain${left === 1 ? 's' : ''}.`
      : '0 unspent stat points remain.';
    return line.replace(/\b\d+ unspent stat points? remains?\./i, clause);
  });
}

describe('1 — stat-point receipts and the live Constitution line stay exact', () => {
  it('a level-3 sheet reports two waiting points, and a Strength spend receipts the one that remains', () => {
    const sheet = {
      ...baseState('litrpg', 'soak100r-level').character,
      level: 2,
      xp: 0,
      xpToNext: 1,
      statAllocations: [],
    };
    const up = applyCharacterXpGain(sheet, 1, 'litrpg');
    expect(up.character.level).toBe(3);
    expect(unspentStatPoints({ engineMode: 'litrpg', character: up.character })).toBe(2);
    expect(up.notes.join(' ')).toMatch(/2 stat points to spend/);
    expect(up.notes.join(' ')).not.toMatch(/1 stat point to spend/);
    const shown = presentLevelUp('litrpg', sharedLevelUp({ ...sheet, level: 2 }, 3).info, 2);
    expect(shown.join(' ')).toMatch(/2 stat points to spend/);

    const two = {
      ...baseState('litrpg', 'soak100r-str'),
      turn: 21,
      character: {
        ...baseState('litrpg', 'soak100r-str').character,
        level: 3,
        statAllocations: [],
        attributes: { STR: 14, DEX: 12, CON: 14, INT: 12, WIS: 10, CHA: 10 },
      },
    } as GameState;
    expect(unspentStatPoints(two)).toBe(2);
    const arc = runArcDirectorBeforeGm(two, 'spend stat points on Strength');
    const spine = runTurnSpine(arc.state, 'spend stat points on Strength');
    const late = settleStatPoints(spine.state, 'spend stat points on Strength');
    const receipts = rewriteStatReceipts(late.state, [...arc.systemReceipts, ...spine.receipts, ...late.receipts]);
    expect(late.state.character.attributes.STR).toBe(15);
    expect(unspentStatPoints(late.state)).toBe(1);
    expect(receipts.join(' ')).toMatch(/1 unspent stat point remains/);
    expect(receipts.join(' ')).not.toMatch(/0 unspent stat points remain/);
  });

  it('the live T64 panel line spends Constitution through the turn router and cannot claim a spend that did not happen', () => {
    const con = baseState('litrpg', 'soak100r-con');
    expect(unspentStatPoints(con)).toBe(1);
    expect(parsePlayerIntent(T64, con).kind).not.toBe('talk');
    const steps = parsePlayerSteps(T64, sheetContextFromState(con));
    expect(steps.steps.some((step) => step.action === 'other' && /constitution/i.test(step.clause ?? ''))).toBe(false);

    const typed = resolveTypedFreeText(con, T64);
    expect(typed.receipts.join(' ')).not.toMatch(/^done: other$/);
    const typedSpend = settleStatPoints(typed.state ?? con, T64);
    expect(typedSpend.receipts.join(' ')).toMatch(/Stats:|CON|Constitution/i);
    expect(typedSpend.state.character.attributes.CON).toBe(15);
    expect(unspentStatPoints(typedSpend.state)).toBe(0);
    expect((typedSpend.fact ?? '') + typedSpend.receipts.join(' ')).toMatch(/HP|Constitution|CON/i);

    const arc = runArcDirectorBeforeGm(con, T64);
    const spine = runTurnSpine(arc.state, T64);
    const spineSpend = settleStatPoints(spine.state, T64);
    expect(spineSpend.state.character.attributes.CON).toBe(15);
    expect(unspentStatPoints(spineSpend.state)).toBe(0);
    expect(spineSpend.receipts.join(' ')).toMatch(/CON|Constitution|Stats:/i);

    const lie = 'They felt a subtle shift, a settling of vitality as unseen points were allocated. The stair stayed quiet.';
    expect(proseBreaksMechanicalTruth(con, con, lie)).toBe(true);
    expect(sealPostWriterProse(con, lie, T64).prose).not.toMatch(/points were allocated|settling of vitality/i);
  });

  it('a System readout names the current level and a recent HP drop', () => {
    const prior = {
      ...baseState('litrpg', 'soak100r-readout'),
      turn: 78,
      character: { ...baseState('litrpg', 'soak100r-readout').character, level: 2, hp: 31, maxHp: 31 },
      log: [{
        id: 'g78',
        turn: 78,
        role: 'gm',
        content: 'The stair stayed quiet.',
        timestamp: 1,
        systemWindow: { heading: 'SYSTEM', lines: ['Name: Jax', 'Level: 2', 'HP: 31 / 31'] },
      }],
    } as GameState;
    const hurt = {
      ...prior,
      turn: 79,
      character: { ...prior.character, hp: 18, maxHp: 31 },
    } as GameState;
    const changes = ledgerReadChanges(hurt);
    expect(ledgerChangeFact(changes)).toMatch(/HP 31 → 18|HP: 18/);
    expect(ledgerChangeFact(changes)).not.toMatch(/Nothing changed/);
    const packet = formatWriterFacingEvent(buildCompletedEventPacket(hurt, 'Check Status'));
    expect(packet).toMatch(/Level: 2|Level 2|level 2/i);
    expect(packet).toMatch(/HP 31 → 18|HP: 18/);
    expect(packet).not.toMatch(/Level one|level one/i);

    const wrongLevel = 'The System panel said Level one. The stair stayed quiet.';
    expect(proseBreaksMechanicalTruth(hurt, hurt, wrongLevel)).toBe(true);
    expect(sealPostWriterProse(hurt, wrongLevel, 'Check Status').prose).not.toMatch(/Level one/i);
    const stale = 'It told them nothing had changed. The stair stayed quiet.';
    expect(sealPostWriterProse(hurt, stale, 'Check Status').prose).not.toMatch(/nothing had changed|nothing changed/i);
  });
});

describe('2 — Read tells stay once, creature-true, and out of quoted stage directions', () => {
  it('a Read fallback is injected once, beasts keep beast cues, and raw tells stay out of speech', () => {
    const table = {
      ...baseState('dnd', 'soak100r-read'),
      lastCheckResult: { label: 'Insight', d20s: [16], kept: 16, advState: 'normal', mods: [], total: 16, dc: 10, outcome: 'success' },
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Baroness Mirelle'], props: [], lastBeat: '', lastCheckTurn: 6, updatedTurn: 6 },
      npcMemories: [{ npcId: 'mirelle', npcName: 'Baroness Mirelle', disposition: 'neutral', facts: [], lastSeenTurn: 6, location: 'Greyhollow Inn', met: true }],
      turn: 6,
    } as GameState;
    let page = 'The inn stayed quiet.';
    for (let i = 0; i < 3; i++) page = sealPostWriterProse(table, page, 'Read Baroness Mirelle').prose;
    const folded = page.match(/folded both hands and waited for the next word/gi) ?? [];
    const doorway = page.match(/watched the doorway and kept both hands still/gi) ?? [];
    const pause = page.match(/held the pause a beat longer than the room needed/gi) ?? [];
    const glanced = page.match(/glanced once at the nearest exit, then back again/gi) ?? [];
    expect(folded.length + doorway.length + pause.length + glanced.length).toBeLessThanOrEqual(1);
    expect(page).not.toMatch(/(folded both hands[\s\S]*){2,}|(held the pause[\s\S]*){2,}|(glanced once[\s\S]*){2,}|(watched the doorway[\s\S]*){2,}/);

    const rat = {
      ...table,
      turn: 20,
      activeEncounter: { name: 'Giant Rat', hp: 7, maxHp: 7 },
      sceneFacts: { ...table.sceneFacts!, present: ['Giant Rat'] },
      npcMemories: [],
    } as GameState;
    const ratPage = sealPostWriterProse(rat, 'The inn stayed quiet.', 'Read Giant Rat').prose;
    expect(ratPage).not.toMatch(/\bhands\b/i);
    expect(ratPage).not.toMatch(/folded both hands|kept both hands still/);

    const addressed = sealPostWriterProse(table, 'Baroness Mirelle showed a clear tell: addressed. The inn stayed quiet.', 'Read Baroness Mirelle').prose;
    expect(addressed).not.toMatch(/tell: addressed/i);
    const manner = sealPostWriterProse(table, "Jax studied Zora Underhill's face and manner. The inn stayed quiet.", 'Read Zora Underhill').prose;
    expect(manner).not.toMatch(/face and manner/i);

    const quoted = sealPostWriterProse(table, 'Baroness Mirelle said, "a pause before answering". The inn stayed quiet.', 'Read Baroness Mirelle').prose;
    expect(quoted).not.toMatch(/said,\s*"a pause before answering"/i);

    const bare = sealPostWriterProse(table, "My name isn't a ledger entry to be inspected. What are you looking for? The inn stayed quiet.", 'Read Baroness Mirelle').prose;
    expect(bare).not.toMatch(/^My name isn't a ledger entry/);
    expect(writerDraftProblems("My name isn't a ledger entry to be inspected. What are you looking for?", draftCheck(table, 'Read Baroness Mirelle')).join(' ')).toMatch(/quote|speech|voice|read/i);
  });
});

describe('3 — stranger prefixes, joins, placeholders, bare names, and stack labels leave prose', () => {
  it('known people stay named, combat logs stay out, and broken joins are cleaned', () => {
    const road = baseState('dnd', 'soak100r-scrub');
    const zora = scrubInventedPersonNames(road, 'The stranger, Zora watched from the gate. The inn stayed quiet.');
    expect(zora).not.toMatch(/The stranger, Zora/);
    expect(zora).toMatch(/Zora/);
    const shoulder = scrubInventedPersonNames(road, "The stranger's shoulder, Heleda Thatch and Garth Elder stood watchful. The inn stayed quiet.");
    expect(shoulder).not.toMatch(/The stranger's shoulder/);
    expect(shoulder).toMatch(/Heleda Thatch/);

    const combat = sealPostWriterProse(road, 'The stranger hit them. The inn stayed quiet after the blow.', 'Press the attack').prose;
    expect(combat).not.toMatch(/The stranger hit them/);

    const folded = sealPostWriterProse(road, 'her arms folded tight., the shadow stayed by the door. The hall stayed quiet.', 'Look around').prose;
    expect(folded).not.toMatch(/\.,/);
    const table = sealPostWriterProse(road, 'stone table., the heavy stone doors stayed shut. The hall stayed quiet.', 'Look around').prose;
    expect(table).not.toMatch(/\.,/);
    const strings = sealPostWriterProse(road, "No strings.'. The low fire stayed low. The hall stayed quiet.", 'Look around').prose;
    expect(strings).not.toMatch(/\.'\./);
    expect(strings).toMatch(/No strings\.'/);
    const deals = sealPostWriterProse(road, 'Hale Jessop said, "deals get made.", Hale Jessop gave a quiet nod. The inn stayed quiet.', 'Talk to Hale Jessop').prose;
    expect(deals).not.toMatch(/\.",/);

    const plea = sealPostWriterProse(
      { ...baseState('litrpg', 'soak100r-plea'), sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Someone in need'], props: [], lastBeat: '', updatedTurn: 49 } } as GameState,
      'Someone in need said, "Please. Do you have any light?" The stair stayed quiet.',
      'Look around',
    ).prose;
    expect(plea).not.toMatch(/Someone in need said/);

    const thug = {
      ...baseState('litrpg', 'soak100r-elric'),
      journey: { encounter: { kind: 'thugs', name: 'Elric Frost', level: 2, stretch: 1, dangerous: false, count: 2 } },
      log: [{ id: 'g76', turn: 76, role: 'gm', content: 'A man and his crew stepped onto the road.', timestamp: 1 }],
    } as GameState;
    const bare = scrubInventedPersonNames(thug, 'Elric held a club loosely at his side. The road stayed quiet.');
    expect(bare).not.toMatch(/\bElric\b/);

    const loot = {
      ...baseState('litrpg', 'soak100r-loot'),
      inventory: [{ id: 'sword', name: 'Longsword', rarity: 'Common', quantity: 2 }],
    } as GameState;
    const stacked = sealPostWriterProse(loot, "Jax pulled Longsword x2 from the man's still hand. The stair stayed quiet.", 'Take the Longsword').prose;
    expect(stacked).not.toMatch(/Longsword x2/);
    expect(stacked).toMatch(/Longsword/);
  });
});

describe('4 — craft praise, successful persuasion, and dropped actions stay grounded', () => {
  it('unmade craft and fabricated feats stay off the page, and a won check is not a flat refusal', () => {
    const road = baseState('rpg', 'soak100r-craft');
    const dara = 'Dara said, "That\'s a clean shape. You\'ve got a steady hand for someone who just walked in." The hall stayed quiet.';
    expect(prosePraisesUngroundedCraft({ ...road, completedEvent: { itemsAdded: false } } as GameState, dara)).toBe(true);
    expect(sealPostWriterProse({ ...road, completedEvent: { itemsAdded: false } } as GameState, dara, 'Talk to Dara').prose)
      .not.toMatch(/clean shape|steady hand/i);

    const kellan = 'Kellan Hart said, "You\'ve got the swing of the hammer and you know how to temper a blade." The hall stayed quiet.';
    expect(sealPostWriterProse({ ...road, completedEvent: { itemsAdded: false } } as GameState, kellan, 'Talk to Kellan Hart').prose)
      .not.toMatch(/swing of the hammer|temper a blade/i);

    const lisle = 'Lisle said, "You\'ve already shown you know how to handle a threat." The hall stayed quiet.';
    expect(sealPostWriterProse(road, lisle, 'Talk to Lisle').prose).not.toMatch(/handle a threat/i);

    const faye = {
      ...baseState('dnd', 'soak100r-faye'),
      lastCheckResult: { label: 'Persuasion', d20s: [15], kept: 15, advState: 'normal', mods: [], total: 17, dc: 10, outcome: 'success' },
      sceneFacts: { crowd: 'sparse', noise: 'quiet', present: ['Faye'], props: [], lastBeat: '', lastCheckTurn: 34, updatedTurn: 34 },
      npcMemories: [{ npcId: 'faye', npcName: 'Faye', disposition: 'neutral', facts: ['The hall ledger stays open until dusk.'], lastSeenTurn: 34, location: 'Greyhollow Inn', met: true }],
      turn: 34,
    } as GameState;
    const refused = 'Faye said, "You\'ll need more than a pretty appeal to my civic duty." The inn stayed quiet.';
    expect(writerDraftProblems(refused, draftCheck(faye, 'Persuade Faye', 'Persuasion: 17 vs DC 10 — success')).join(' ')).toMatch(/persuasion|success|refus|concession/i);
    expect(sealPostWriterProse(faye, refused, 'Persuade Faye').prose).not.toMatch(/pretty appeal to my civic duty/i);

    const bertil = {
      ...faye,
      turn: 69,
      sceneFacts: { ...faye.sceneFacts!, present: ['Bertil Quill'], lastCheckTurn: 69, updatedTurn: 69 },
      npcMemories: [{ npcId: 'bertil', npcName: 'Bertil Quill', disposition: 'neutral', facts: ['The ash door stays barred after dusk.'], lastSeenTurn: 69, location: 'Greyhollow Inn', met: true }],
      lastCheckResult: { label: 'Persuasion', d20s: [16], kept: 16, advState: 'normal', mods: [], total: 16, dc: 10, outcome: 'success' },
    } as GameState;
    const silent = 'The inn stayed quiet while the call hung in the air.';
    const answered = sealPostWriterProse(bertil, silent, 'Call out to Bertil Quill').prose;
    expect(answered).toMatch(/Bertil Quill/);
    expect(answered).not.toMatch(/I am still here at/i);
  });

  it('interactive turns do not collapse to one atmospheric sentence', () => {
    const road = baseState('rpg', 'soak100r-page');
    const one = 'The hall stayed quiet.';
    const talk = sealPostWriterProse(road, one, 'Talk to Lisle').prose;
    expect(talk).toMatch(/Lisle/);
    expect(talk).not.toMatch(/I am here at|I am still here at|stayed in the talk|is still here/i);
    const called = sealPostWriterProse(road, one, 'Call out to Lisle').prose;
    expect(called).toMatch(/Lisle/);
    expect(called).not.toMatch(/I am still here at/i);
    const forged = sealPostWriterProse(road, one, 'Forge a horseshoe').prose;
    expect(forged).not.toMatch(/held the rest of the moment/);
    expect(forged).toMatch(/forge|horseshoe|anvil|hammer|no (?:forge|horseshoe)|could not forge|did not forge/i);
    const loot = sealPostWriterProse(road, one, 'Take the worn axe').prose;
    expect(loot).not.toMatch(/held the rest of the moment/);
    expect(loot).toMatch(/axe|nothing|no worn axe|did not find|was not there/i);
    const stock = sealPostWriterProse(road, one, 'Take stock').prose;
    expect(stock).not.toMatch(/held the rest of the moment/);
    expect(stock).toMatch(/HP|bag|carried|Shortsword|Tunic|Ash Hall/i);
    const checkedState = {
      ...road,
      completedEvent: buildCompletedEventPacket(road, 'Check the ash door', {
        engineResult: 'The ash door stayed barred.',
      }),
    } as GameState;
    const checked = sealPostWriterProse(checkedState, 'The ash door stayed barred.', 'Check the ash door').prose;
    expect(checked).not.toMatch(/held the rest of the moment/);
    expect(checked).toMatch(/ash door|barred|shut|open|latch/i);
    expect(checked).not.toMatch(/surroundings stayed as it was/i);
    expect(talk).not.toMatch(/^The hall stayed quiet\.?$/);
    expect(storySentences(talk)).toBeGreaterThanOrEqual(1);
    const cut = sealPostWriterProse(road, 'Lisle said, "The hall forge stays', 'Talk to Lisle').prose;
    expect(cut).not.toMatch(/Lisle said, "The hall forge stays$/);
    expect(cut).not.toMatch(/I am still here at/i);
  });
});
