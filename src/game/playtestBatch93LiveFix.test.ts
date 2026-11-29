/**
 * Batch 93 live games (29 Nov 2026): token ids, hub keys, duplicate Talk,
 * offer-take vs grapple, tabletop panel pad, uncommitted search loot.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { applyFactGate } from './factGate';
import { enumerateLegalEdges } from './graphChoices';
import { parsePlayerSteps, sheetContextFromState } from './intentParser';
import { deriveOpeningJournal } from './liveOpening';
import { peopleHere } from './scenePresence';
import { collectSceneAffordances } from './sceneAffordances';
import { tabletopStepChip } from './tabletopQuestProgress';
import { paintTokensOrDrop, renderTokenBeat, type TokenBeat } from './tokenProse';
import { commitTravel } from './travelJourney';
import { resolveTypedFreeText } from './typedFreeText';
import type { GameState, NpcMemory } from './types';
import type { LedgerRef, TokenUseRef } from './completedEventPacket';

function mem(name: string, id: string, location: string): NpcMemory {
  return {
    npcId: id,
    npcName: name,
    disposition: 'neutral',
    facts: [],
    lastSeenTurn: 1,
    location,
  };
}

function litrpgHall(): GameState {
  const s = createInitialState(undefined, 'litrpg') as GameState;
  return {
    ...s,
    engineMode: 'litrpg',
    campaignBibleId: 'summoned-pact',
    currentLocation: 'Birchmoor Hall',
    turn: 2,
    openingEstablishment: {
      complete: false,
      pending: [],
      answers: {},
      sceneWritten: true,
      instance: {
        placeName: 'Birchmoor Hall',
        placeKind: 'hall',
        cast: [{ name: 'Brin Holt', role: 'clerk', gender: 'male' }],
        situation: '',
        offerChips: [
          {
            kind: 'accept',
            label: "Take Brin's contractor's chit, short blade",
            note: 'Brin Holt offers contractor\'s chit, short blade',
          },
          { kind: 'refuse', label: 'Keep your own kit', note: 'Refuse.' },
        ],
        offerItemNotes: ["contractor's chit", 'short blade'],
        beatOrder: ['arrive', 'offer'],
        alone: false,
        retiredNames: [],
      },
    },
    sceneFacts: {
      crowd: 'present',
      noise: 'quiet',
      present: ['Brin Holt'],
      props: ["contractor's chit", 'short blade'],
      lastBeat: '',
      updatedTurn: 2,
    },
    npcMemories: [mem('Brin Holt', 'cast:brin-holt', 'Birchmoor Hall')],
  };
}

describe('batch 93 live: book tokens stay behind the page', () => {
  it('paints Brin Holt |1| / Brin |2| as display names with no |1| or |2|', () => {
    const draft =
      "Brin Holt |1|'s eyes stayed on the chit on the desk, and Brin |2| said nothing.";
    const display = (tok: string) => (tok === 't1' || tok === 't2' ? 'Brin Holt' : undefined);
    const painted = paintTokensOrDrop(draft, display);
    expect(painted).not.toMatch(/\|1\||\|2\|/);
    expect(painted).toMatch(/Brin Holt/);
    expect(painted).toMatch(/eyes stayed on the chit/);

    const beat: TokenBeat = {
      refs: [{ tok: 't1', id: 'cast:brin-holt', use: 'speaker' }],
      lines: [{ fn: 'place', text: draft }],
    };
    const refs: LedgerRef[] = [
      { tok: 't1', id: 'cast:brin-holt', display: 'Brin Holt', klass: 'person' },
    ];
    const prose = renderTokenBeat(beat, refs);
    expect(prose).not.toMatch(/\|1\||\|2\|/);
    expect(prose).toMatch(/Brin Holt/);
  });
});

describe('batch 93 live: hub keys become display names', () => {
  it('exit:ck-hub-inn:travel sets HERE and receipts to Greyhollow Inn', () => {
    const s = createInitialState(undefined, 'dnd') as GameState;
    const from = {
      ...s,
      campaignBibleId: 'cursed-keep',
      engineMode: 'dnd' as const,
      currentLocation: 'Ruddstead Gate',
      turn: 3,
      activeEncounter: null,
      journey: null,
      openingEstablishment: { complete: true, pending: [], answers: {}, sceneWritten: true },
    };
    const out = commitTravel(from, 'exit:ck-hub-inn:travel');
    expect(out.handled).toBe(true);
    const here = out.state.currentLocation ?? '';
    const dest = out.state.journey?.to ?? here;
    expect(here).not.toMatch(/ck-hub-inn/i);
    expect(dest).not.toMatch(/ck-hub-inn/i);
    expect(`${here} ${dest} ${out.receipt ?? ''}`).toMatch(/Greyhollow Inn/);
    expect(`${here} ${dest} ${out.receipt ?? ''}`).not.toMatch(/ck-hub-/i);
  });

  it('exit:sr-hub-waystation:travel sets HERE/receipts to Salt Road Waystation', () => {
    const s = createInitialState(undefined, 'rpg') as GameState;
    const from = {
      ...s,
      campaignBibleId: 'salt-road-heist',
      engineMode: 'rpg' as const,
      currentLocation: 'Corvenhaven Place',
      turn: 5,
      activeEncounter: null,
      journey: null,
      openingEstablishment: { complete: true, pending: [], answers: {}, sceneWritten: true },
    };
    const out = commitTravel(from, 'exit:sr-hub-waystation:travel');
    expect(out.handled).toBe(true);
    const blob = `${out.state.currentLocation ?? ''} ${out.state.journey?.to ?? ''} ${out.receipt ?? ''}`;
    expect(blob).not.toMatch(/sr-hub-waystation/i);
    expect(blob).toMatch(/Salt Road Waystation/);
  });
});

describe('batch 93 live: one person, one Talk chip', () => {
  it('does not offer Talk to Underhill and Talk to Lisle Underhill together', () => {
    const s = createInitialState(undefined, 'rpg') as GameState;
    const state: GameState = {
      ...s,
      engineMode: 'rpg',
      campaignBibleId: 'salt-road-heist',
      currentLocation: 'Corvenhaven Place',
      turn: 3,
      openingEstablishment: { complete: true, pending: [], answers: {}, sceneWritten: true },
      sceneFacts: {
        crowd: 'present',
        noise: 'quiet',
        present: ['Underhill', 'Lisle Underhill'],
        props: [],
        lastBeat: '',
        updatedTurn: 3,
      },
      npcMemories: [
        mem('Lisle Underhill', 'cast:lisle-underhill', 'Corvenhaven Place'),
        mem('Underhill', 'present:underhill', 'Corvenhaven Place'),
      ],
    };
    const seated = peopleHere(state);
    const talkLabels = [
      ...enumerateLegalEdges(state).filter((e) => e.type === 'talk').map((e) => e.label),
      ...collectSceneAffordances(state)
        .filter((c) => /^Talk to /i.test(c.label))
        .map((c) => c.label),
    ];
    const underhillTalk = talkLabels.filter((l) => /underhill/i.test(l));
    expect(seated.filter((n) => /underhill/i.test(n)).length).toBe(1);
    expect(new Set(underhillTalk).size).toBeLessThanOrEqual(1);
    expect(talkLabels.some((l) => /^Talk to Lisle Underhill$/i.test(l))).toBe(true);
    expect(talkLabels.some((l) => /^Talk to Underhill$/i.test(l))).toBe(false);
  });
});

describe('batch 93 live: opening offer take is inventory, not a grapple', () => {
  it("Take Brin's contractor's chit, short blade stays take of the offer", () => {
    const state = litrpgHall();
    const line = "Take Brin's contractor's chit, short blade";
    const read = parsePlayerSteps(line, sheetContextFromState(state));
    const take = read.steps.find((st) => st.action === 'take');
    expect(take).toBeTruthy();
    expect(take?.target?.toLowerCase()).toMatch(/chit|blade/);
    const out = resolveTypedFreeText(state, line);
    const blob = `${out.engineResult} ${(out.facts ?? []).join(' ')}`;
    expect(blob).not.toMatch(/Grapple|grappled|Athletics \(grapple\)/i);
    expect(blob).toMatch(/chit|blade|offer|took|take/i);
  });
});

describe('batch 93 live: tabletop must not offer the System panel pad', () => {
  it('dnd scene row does not include Read what the panel shows', () => {
    const s = createInitialState(undefined, 'dnd') as GameState;
    const state: GameState = {
      ...s,
      engineMode: 'dnd',
      campaignBibleId: 'cursed-keep',
      currentLocation: 'Ruddstead Gate',
      turn: 3,
      openingEstablishment: {
        complete: true,
        pending: [],
        answers: {},
        sceneWritten: true,
        instance: {
          placeName: 'Ruddstead Gate',
          placeKind: 'gate',
          cast: [{ name: 'Sefa Fenwick', role: 'scout', gender: 'female' }],
          situation: '',
          offerChips: [],
          beatOrder: ['arrive', 'panel'],
          alone: false,
          retiredNames: [],
        },
      },
    };
    const journal = deriveOpeningJournal(state);
    expect(journal.objectives.join(' ')).not.toMatch(/Read what the panel shows/i);
    const withQuest: GameState = {
      ...state,
      quests: [
        {
          id: 'opening-live-journal',
          name: 'Sefa at Ruddstead Gate',
          description: 'Place: Ruddstead Gate.',
          status: 'active',
          type: 'main',
          revealed: true,
          location: 'Ruddstead Gate',
          objectives: journal.objectives.map((d, i) => ({
            id: `opening-obj-${i + 1}`,
            description: d,
            completed: false,
          })),
        },
      ],
    };
    expect(tabletopStepChip(withQuest) ?? '').not.toMatch(/Read what the panel shows/i);
    const pads = collectSceneAffordances(withQuest).map((c) => c.label);
    expect(pads.some((l) => /Read what the panel shows/i.test(l))).toBe(false);
  });
});

describe('batch 93 live: search does not invent uncommitted loot', () => {
  it('drops a longsword from ruins when kit:longsword is not committed', async () => {
    const refEnum: LedgerRef[] = [
      { tok: 't1', id: 'here', display: 'Corvenhaven Place', klass: 'place' },
      { tok: 't2', id: 'present:lisle-underhill', display: 'Lisle Underhill', klass: 'person' },
    ];
    const refs: TokenUseRef[] = [
      { tok: 't1', id: 'here', use: 'place' },
      { tok: 't2', id: 'present:lisle-underhill', use: 'addressed' },
      { tok: 't3', id: 'kit:longsword', use: 'prop_used' },
    ];
    const out = await applyFactGate({
      prose:
        "Neither one of them spoke for a moment as the newcomer's fingers closed around the longsword they had pulled from the ruins of Corvenhaven Place. Underhill let their gaze travel from the newcomer to the bare floor.",
      sheet: {
        turn: 2,
        place: { name: 'Corvenhaven Place', exits: ['waystation'], features: ['grate'] },
        present: [{ name: 'Lisle Underhill' }],
        openLedger: [],
        gear: { worn: [], carrying: [], inHand: 'nothing' },
        beat: {
          verb: 'search',
          outcome: 'searched',
          engineResult: 'You searched the counting-house yard.',
          steps: [{ outcome: 'searched', detail: 'Search the area at the grate.' }],
        },
        player: { typed: 'Search the area', claimsNotTrue: [] },
        quests: [],
        recent: [],
        settingsSlot: null,
      },
      refs,
      refEnum,
      pcName: 'the newcomer',
    });
    expect(out.prose).not.toMatch(/longsword/i);
    expect(out.spans.some((s) => s.verdict === 'new/wrong')).toBe(true);
  });
});
