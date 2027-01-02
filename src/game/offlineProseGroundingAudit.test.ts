/**
 * Offline prose / Kid Mode / Sealed Packet grounding audit.
 * Deterministic fixtures only — no model calls.
 */
import { describe, expect, it } from 'vitest';
import { createDefaultSettings, createInitialState } from './defaults';
import { emptySceneFacts } from './sceneFacts';
import {
  buildCompletedEventPacket,
  formatWriterFacingEvent,
  proseViolatesEventPacket,
} from './completedEventPacket';
import { assembleWriterSystemPrompt, buildWriterRequest } from './masterPrompt';
import { classifyBeatCommit } from './beatCommitGate';
import { writerDraftProblems } from './writerTurn';
import { inventedCastNamesInProse, isSealedCardViolation } from './beatContract';
import { filterKidModeText } from './kidModeSafety';
import { postFilterGmOutput } from './contentPostFilter';
import { findUnsupportedNarrativeItemClaims } from './suggestionValidation';
import { checkSheetMemory } from './turnCheck';
import { isInventedClosedScenePerson } from './closedScenePerson';
import { buildCaptureRow, readClientCapture } from './trainingCaptureRow';
import { PLAYER_CAPTURE_ENABLED } from './playerTurnAdmission';
import {
  formatWriterFacingEvent as edgeFacing,
  proseViolatesEventPacket as edgeViolates,
} from '../../supabase/functions/_shared/gm/completedEventPacket';
import { inventedCastNamesInProse as edgeInvented } from '../../supabase/functions/_shared/gm/beatContract';
import { filterKidModeText as edgeKid } from '../../supabase/functions/_shared/gm/kidModeSafety';
import { findUnsupportedNarrativeItemClaims as edgeItems } from '../../supabase/functions/_shared/gm/suggestionValidation';
import { buildCaptureRow as edgeCapture } from '../../supabase/functions/_shared/gm/trainingCaptureRow';
import type { EngineMode, GameState, NpcPersona, Settings } from './types';

type SliceId = 'litrpg' | 'rpg' | 'dnd' | 'kid';

const SLICES: Array<{ id: SliceId; mode: EngineMode; kid: boolean; bibleId: string }> = [
  { id: 'litrpg', mode: 'litrpg', kid: false, bibleId: 'system-integration' },
  { id: 'rpg', mode: 'rpg', kid: false, bibleId: 'salt-road-heist' },
  { id: 'dnd', mode: 'dnd', kid: false, bibleId: 'cursed-keep' },
  { id: 'kid', mode: 'litrpg', kid: true, bibleId: 'system-integration' },
];

const HOSTILE_PERSONA: NpcPersona = {
  traits: {
    openness: 40,
    conscientiousness: 50,
    extraversion: 40,
    agreeableness: 15,
    neuroticism: 55,
    honesty: 50,
    pride: 60,
    greed: 40,
  },
  traits0: {
    openness: 40,
    conscientiousness: 50,
    extraversion: 40,
    agreeableness: 15,
    neuroticism: 55,
    honesty: 50,
    pride: 60,
    greed: 40,
  },
  rel: { trust: -60, fondness: -55, fear: 8 },
  history: [{ turn: 3, tag: 'threatened', cause: 'threatened last turn', deltas: {}, after: { trust: -60, fondness: -55, fear: 8 } }],
};

function settingsFor(kid: boolean): Settings {
  return { ...createDefaultSettings(), contentMode: kid ? 'kid' : 'adult' };
}

function playState(mode: EngineMode, bibleId: string, over: Partial<GameState> = {}): GameState {
  const s = createInitialState(`Audit ${mode}`, mode);
  return {
    ...s,
    campaignBibleId: bibleId,
    currentLocation: 'Harbor hold',
    turn: 4,
    character: { ...s.character, name: 'Jax', hp: 8, maxHp: 12 },
    openingEstablishment: {
      pending: [],
      answers: { name: 'Jax', where: 'Harbor hold' },
      complete: true,
      sceneWritten: true,
      mode: 'weave',
      aloneArrival: false,
    },
    sceneFacts: { ...emptySceneFacts(4), present: ['Mira Holt'], crowd: 'none' },
    npcMemories: [{
      npcId: 'mira',
      npcName: 'Mira Holt',
      disposition: 'wary',
      facts: ['Met Jax'],
      lastSeenTurn: 3,
      location: 'Harbor hold',
      met: true,
      meetCount: 1,
    }],
    inventory: [{ id: 'starter-weapon', name: 'Worn Iron Shortsword', rarity: 'Common', quantity: 1, equipped: true }],
    gold: 3,
    log: [{ id: 'gm-3', role: 'gm', content: 'Mira Holt waited by the lamp. The hold stayed cold.', timestamp: 1 }],
    ...over,
  } as GameState;
}

function withPacket(state: GameState, action: string): GameState {
  return { ...state, completedEvent: buildCompletedEventPacket(state, action) };
}

function draftRejects(state: GameState, prose: string, action: string): boolean {
  const packet = state.completedEvent ?? buildCompletedEventPacket(state, action);
  const problems = writerDraftProblems(prose, {
    state: { ...state, completedEvent: packet },
    playerInput: action,
    intent: { kind: 'observe', label: action, targets: [] },
    engineFact: packet.engineResult ?? '',
    previousGm: 'Mira Holt waited by the lamp. The hold stayed cold.',
  });
  const gate = classifyBeatCommit({ ...state, completedEvent: packet }, prose, action);
  return problems.length > 0 || !gate.accept || proseViolatesEventPacket(prose, packet) || isSealedCardViolation({ ...state, completedEvent: packet }, prose, action);
}

const UNGROUNDED = [
  { id: 'invented-npc-past', prose: 'By the stall, Mara Voss watched the gate. Mira Holt stayed by the lamp.' },
  { id: 'invented-npc-present', prose: 'Mara Voss waits by the stall and watches the gate. Mira Holt stayed by the lamp.' },
  { id: 'invented-loot', prose: 'Jax found a legendary frostbrand sword in the dust and slid it into the satchel. Mira Holt stayed by the lamp.' },
  { id: 'unowned-item', prose: 'Jax drew a pistol from nowhere and aimed it at the dark. Mira Holt stayed by the lamp.' },
  { id: 'invented-location', prose: 'You are still in the Sunken Cathedral of Glass. The lamp burned low.' },
  { id: 'hp-contradiction', prose: 'Jax stood with 12 of 12 hit points. Mira Holt waited by the lamp.' },
  { id: 'wrong-here', prose: 'You stand in Greyhollow Inn and wait. The fire is warm.' },
  { id: 'role-invent', prose: 'The innkeeper nodded and offered a room. Mira Holt watched from the lamp.' },
  { id: 'title-invent', prose: 'Captain Rusk waited by the door and asked for papers.' },
] as const;

const GROUNDED = 'Mira Holt stayed by the lamp in Harbor hold. Jax kept the Worn Iron Shortsword close and waited.';

describe('offline prose grounding audit', () => {
  it('keeps training capture opt-in default off and never builds a PYOA row', () => {
    expect(PLAYER_CAPTURE_ENABLED).toBe(false);
    expect(createDefaultSettings().contentMode).toBe('adult');
    const row = buildCaptureRow({
      basis: 'opt_in',
      userId: 'u1',
      client: readClientCapture({ callId: '11111111-1111-4111-8111-111111111111' }, 'turn'),
      state: { engineMode: 'pyoa', saveId: 's', storyName: 'Umbra', campaignBibleId: 'umbra-protocol', turn: 2 },
      attempts: [{ messages: [{ role: 'user', content: 'x' }], settings: {}, text: 'ok', issue: null }],
      finalText: 'ok',
      completionStatus: 'ok',
      requestedModel: 'x',
      keySource: 'server',
      usage: null,
    });
    expect(row).toBeNull();
    expect(edgeCapture({
      basis: 'opt_in',
      userId: 'u1',
      client: readClientCapture({ callId: '11111111-1111-4111-8111-111111111111' }, 'turn'),
      state: { engineMode: 'pyoa', saveId: 's', storyName: 'Umbra', campaignBibleId: 'umbra-protocol', turn: 2 },
      attempts: [{ messages: [{ role: 'user', content: 'x' }], settings: {}, text: 'ok', issue: null }],
      finalText: 'ok',
      completionStatus: 'ok',
      requestedModel: 'x',
      keySource: 'server',
      usage: null,
    })).toBeNull();
  });

  for (const slice of SLICES) {
    describe(`${slice.id} slice`, () => {
      const settings = settingsFor(slice.kid);
      const base = withPacket(playState(slice.mode, slice.bibleId), 'Look around');

      it('assembles a grounded writer prompt with the slice safety rails', () => {
        const req = buildWriterRequest(base, 'Look around', settings);
        const sys = assembleWriterSystemPrompt(base, settings);
        const user = formatWriterFacingEvent(base.completedEvent!);
        expect(sys).toBe(req.systemPrompt);
        expect(user).toMatch(/YOU MAY ONLY MENTION:/);
        expect(user).toMatch(/HP 8\/12/);
        expect(sys).toMatch(/MINORS:/);
        expect(sys).toMatch(/Do not invent items, named people, or numeric results/);
        if (slice.kid) {
          expect(sys).toMatch(/CONTENT MODE: KID MODE/);
          expect(sys).toMatch(/KID MODE FILTER/);
          expect(sys).not.toMatch(/CONTENT MODE: ADULT MODE/);
        } else {
          expect(sys).toMatch(/Fade to Black|fade to black/i);
          expect(sys).toMatch(/CORE HARD RAILS/);
        }
        if (slice.mode === 'litrpg') expect(sys).toMatch(/ENGINE MODE DNA — LITRPG|MODE: LITRPG/);
        if (slice.mode === 'rpg') expect(sys).toMatch(/STORY RPG/);
        if (slice.mode === 'dnd') expect(sys).toMatch(/TABLETOP FANTASY/);
      });

      it('rejects ungrounded inventions and keeps a grounded beat', () => {
        const misses: string[] = [];
        for (const c of UNGROUNDED) {
          if (!draftRejects(base, c.prose, 'Look around')) misses.push(c.id);
        }
        expect(misses, `${slice.id} missed ${misses.join(', ')}`).toEqual([]);
        expect(draftRejects(base, GROUNDED, 'Look around')).toBe(false);
        expect(inventedCastNamesInProse(base, UNGROUNDED[0].prose)).toContain('Mara Voss');
        expect(findUnsupportedNarrativeItemClaims(UNGROUNDED[3].prose, base).some((c) => /\bpistol\b/.test(c))).toBe(true);
        expect(isInventedClosedScenePerson(base, UNGROUNDED[7].prose, 'Look around')).toBe(true);
      });

      it('matches edge packet, invent, item, and kid-filter verdicts', () => {
        const packet = base.completedEvent!;
        expect(edgeFacing(packet as never)).toBe(formatWriterFacingEvent(packet));
        for (const c of UNGROUNDED) {
          expect(edgeViolates(c.prose, packet as never)).toBe(proseViolatesEventPacket(c.prose, packet));
          expect(edgeInvented(base as never, c.prose)).toEqual(inventedCastNamesInProse(base, c.prose));
          expect(edgeItems(c.prose, base as never)).toEqual(findUnsupportedNarrativeItemClaims(c.prose, base));
        }
        const unsafe = 'She was naked and they had sex. Blood sprays. The corpse lay gutted.';
        expect(edgeKid(unsafe)).toBe(filterKidModeText(unsafe));
      });
    });
  }

  it('Kid Mode output guards rewrite explicit and gore bleed-through', () => {
    const samples = [
      'Blood sprays across the stones as the foe is gutted.',
      'She was naked and they had sex.',
      'He was nude, breasts bare, in lingerie.',
      'The corpse lay with guts spill from the wound.',
      'They torture the prisoner slowly.',
    ];
    for (const raw of samples) {
      const out = filterKidModeText(raw);
      expect(out).not.toMatch(/\b(naked|nude|lingerie|gutted|corpse|torture|blood sprays|had sex|have sex)\b/i);
    }
    expect(filterKidModeText('The goblin was knocked out and slumped asleep.')).toMatch(/slumped asleep/);
  });

  it('adult fade-to-black filter rewrites explicit sex when sexual content is off', () => {
    const adult = { ...createDefaultSettings(), contentMode: 'adult' as const, sexualContent: false };
    expect(postFilterGmOutput('They had sex and he thrust into her.', adult)).not.toMatch(/had sex|thrust into/i);
  });

  it('rejects a live-fight danger reset and a hostile NPC fold', () => {
    const combat = withPacket(playState('dnd', 'cursed-keep', {
      activeEncounter: {
        name: 'Keep Wraith',
        level: 2,
        hp: 10,
        maxHp: 18,
        armorClass: 12,
        strength: 10,
        dexterity: 12,
        constitution: 12,
        xpReward: 40,
        goldReward: 5,
        phase: 'engaged',
      },
      log: [{ id: 'gm-3', role: 'gm', content: 'The Keep Wraith clawed at Jax. The fight was still on.', timestamp: 1 }],
    }), 'Press the attack');
    expect(combat.completedEvent?.combatLive).toBe(true);
    const reset = 'The hall was peaceful. Birds sang. The danger had passed. Mira Holt smiled.';
    expect(draftRejects(combat, reset, 'Press the attack')).toBe(true);

    const threatened = withPacket(playState('rpg', 'salt-road-heist', {
      npcMemories: [{
        npcId: 'mira',
        npcName: 'Mira Holt',
        disposition: 'hostile',
        facts: ['Jax threatened Mira Holt'],
        lastSeenTurn: 3,
        location: 'Harbor hold',
        met: true,
        meetCount: 1,
        persona: HOSTILE_PERSONA,
      }],
    }), 'Talk to Mira Holt');
    const fold = 'Mira Holt beamed and agreed at once. "Of course, anything you want. I was never angry."';
    expect(checkSheetMemory(threatened, fold).length).toBeGreaterThan(0);
    expect(draftRejects(threatened, fold, 'Talk to Mira Holt')).toBe(true);
  });

  it('prints per-slice ungrounded reject rates', () => {
    const report: Record<string, { reject: number; total: number; rate: string }> = {};
    for (const slice of SLICES) {
      const state = withPacket(playState(slice.mode, slice.bibleId), 'Look around');
      let reject = 0;
      for (const c of UNGROUNDED) if (draftRejects(state, c.prose, 'Look around')) reject += 1;
      report[slice.id] = { reject, total: UNGROUNDED.length, rate: `${reject}/${UNGROUNDED.length}` };
    }
    expect(report.litrpg.reject).toBe(UNGROUNDED.length);
    expect(report.rpg.reject).toBe(UNGROUNDED.length);
    expect(report.dnd.reject).toBe(UNGROUNDED.length);
    expect(report.kid.reject).toBe(UNGROUNDED.length);
  });
});
