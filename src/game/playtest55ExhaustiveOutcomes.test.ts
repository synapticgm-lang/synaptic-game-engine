/**
 * Brief 55 — exhaustive EngineVerb outcomes, real chip targets, loud packet failure.
 * Sanity only; person-read live game is acceptance.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildCompletedEventPacket,
  checkPacketInvariants,
  formatWriterFacingEvent,
  resolveOutcome,
  storyChipTargetsAreReal,
  targetIdExistsInState,
  verbFromActionId,
  type EngineVerb,
} from './completedEventPacket';
import { createInitialState } from './defaults';
import { drainWriterRawIssues } from './gmProxy';
import { derivedJournalQuest } from './liveOpening';
import { attachOpeningInstance, type OpeningHookSnapshot } from './openingInstance';
import { PACKET_INVARIANT_RETRY_MESSAGE } from './openingWriterNotes';
import { createHeadlessTurnHost, resolveTurn } from './resolveTurn';
import { ORIGIN_QUICK_START_CHIP } from './rules/rpgOrigin';
import { collectSceneAffordances } from './sceneAffordances';
import { emptySceneFacts } from './sceneFacts';
import { stepOriginCreation } from './storyRpgProgress';
import type { GameState, Settings } from './types';

beforeEach(() => {
  const mem: Record<string, string> = {};
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => (k in mem ? mem[k]! : null),
    setItem: (k: string, v: string) => {
      mem[k] = String(v);
    },
    removeItem: (k: string) => {
      delete mem[k];
    },
    clear: () => {
      for (const k of Object.keys(mem)) delete mem[k];
    },
    key: () => null,
    length: 0,
  });
});

const ENGINE_VERBS: readonly EngineVerb[] = [
  'chose',
  'spoke',
  'traveled',
  'inspected',
  'used',
  'read',
  'attacked',
  'fled',
  'parleyed',
  'left',
  'waited',
  'looted',
] as const;

/** Action id that maps to each union verb (one chip shape per verb). */
const VERB_ACTION: Record<EngineVerb, string> = {
  chose: 'origin:quick-start',
  spoke: 'person:npc:Vessa:agenda',
  traveled: 'exit:Salt Road Waystation:travel',
  inspected: 'INTENT_LOOK_AROUND',
  used: 'item:health-tonic:use',
  read: 'sign:road-rumour',
  attacked: 'INTENT_ATTACK',
  fled: 'INTENT_FLEE',
  parleyed: 'INTENT_PARLEY',
  left: 'INTENT_LEAVE',
  waited: 'INTENT_WAIT',
  looted: 'INTENT_LOOT',
};

const rpgHook: OpeningHookSnapshot = {
  place: { id: 'live-varleyholt', kind: 'road' },
  cast: [{ id: 'live-cast-vessa', role: 'fixer', pronouns: 'she/her', durability: 'durable' }],
  offer: { items: [] },
  rite: { steps: [{ id: 'live-rite-name', label: 'Give a name' }] },
  beatOrder: ['arrive'],
  location: 'Varleyholt Road',
  whoHere: 'Vessa waiting at the corner',
  openingOffer: '',
  pressingNeed: 'Vessa wants a cutter and a name.',
  page1: 'Varleyholt Road smells of wet gravel. Vessa waits.',
};

const loftHook: OpeningHookSnapshot = {
  place: { id: 'live-cottershaw', kind: 'loft' },
  cast: [{ id: 'live-cast-joss', role: 'handler', pronouns: 'he/him', durability: 'durable' }],
  offer: { items: [{ id: 'live-kit', label: 'hay-loft kit', carryable: true }] },
  rite: { steps: [{ id: 'live-rite-name', label: 'Give a name' }] },
  beatOrder: ['arrive', 'offer'],
  location: 'Cottershaw Loft',
  whoHere: 'Joss waiting with a hay-loft kit',
  openingOffer: 'Joss offers a hay-loft kit, or you keep your own kit.',
  pressingNeed: 'Joss wants a name on the register.',
  page1: 'Cottershaw Loft rafters ran off into dark. Joss cleared the hatch.',
};

function baseSettings(mode: 'litrpg' | 'rpg' | 'dnd'): Settings {
  return {
    subscriptionTier: 'free',
    aiProvider: 'openrouter',
    contentMode: 'adult',
    perspective: 'second',
    engineMode: mode,
  } as unknown as Settings;
}

function rpgScene(): GameState {
  let state = createInitialState('Salt Road Heist', 'rpg') as GameState;
  state.campaignBibleId = 'salt-road-heist';
  state.seed = '55-rpg';
  state = attachOpeningInstance(state, rpgHook, rpgHook.page1);
  const place = state.openingEstablishment!.instance!.placeName;
  state = {
    ...state,
    currentLocation: place,
    turn: 1,
    openingEstablishment: {
      ...state.openingEstablishment!,
      complete: true,
      pending: [],
      sceneWritten: true,
      sceneProse: rpgHook.page1,
      answers: { name: 'Maud Fairweather', where: place },
    },
    character: {
      ...state.character,
      name: 'Maud Fairweather',
      origin: 'quick-start' as unknown as typeof state.character.origin,
    },
    sceneFacts: { ...emptySceneFacts(1), present: ['Vessa'] },
    npcMemories: [
      {
        npcId: 'npc:Vessa',
        npcName: 'Vessa',
        disposition: 'neutral',
        facts: [],
        introSpoken: true,
        relationshipStatus: 'stranger',
        lastSeenTurn: 1,
      },
    ],
    places: [{ id: 'sr-hub-waystation', name: 'Salt Road Waystation' } as GameState['places'] extends (infer P)[] | undefined ? P : never],
    inventory: [
      {
        id: 'health-tonic',
        name: 'Health Tonic',
        quantity: 1,
        itemType: 'consumable',
        rarity: 'Common',
      },
    ],
    quests: [],
  };
  return { ...state, quests: [derivedJournalQuest(state)] };
}

function litrpgLoft(): GameState {
  let state = createInitialState(undefined, 'litrpg') as GameState;
  state.campaignBibleId = 'summoned-pact';
  state.seed = '55-litrpg';
  state = attachOpeningInstance(state, loftHook, loftHook.page1);
  const place = state.openingEstablishment!.instance!.placeName;
  state = {
    ...state,
    currentLocation: place,
    turn: 5,
    openingEstablishment: {
      ...state.openingEstablishment!,
      complete: true,
      pending: [],
      sceneWritten: true,
      sceneProse: loftHook.page1,
      answers: { name: 'Avery Walsh', where: place },
    },
    character: { ...state.character, name: 'Avery Walsh' },
    sceneFacts: { ...emptySceneFacts(5), present: ['Joss'] },
    quests: [],
  };
  return { ...state, quests: [derivedJournalQuest(state)] };
}

function withChip(
  state: GameState,
  actionId: string,
  label: string,
  entityId?: string,
): GameState {
  return {
    ...state,
    offeredPad: {
      turn: state.turn ?? 1,
      choices: [label],
      chips: [
        {
          actionId,
          label,
          kind: 'affordance',
          entityId,
          slotCategory: 'scene',
        },
      ],
    },
  };
}

describe('brief 55 exhaustive outcomes fail loud', () => {
  it('verbFromActionId returns the closed union; unknown kinds are null (not acted)', () => {
    for (const verb of ENGINE_VERBS) {
      expect(verbFromActionId(VERB_ACTION[verb])).toBe(verb);
    }
    expect(verbFromActionId('quest:open-step:act')).toBeNull();
    expect(verbFromActionId('label:dance a jig')).toBeNull();
    expect(verbFromActionId('')).toBeNull();
    expect(verbFromActionId(null)).toBeNull();
  });

  it('resolveOutcome is never unchanged for every EngineVerb in all three modes (via resolveTurn)', async () => {
    const { enableAutoplayTestLab } = await import('./testLab');
    enableAutoplayTestLab('free');
    for (const mode of ['litrpg', 'rpg', 'dnd'] as const) {
      let state = createInitialState(undefined, mode) as GameState;
      state = {
        ...state,
        currentLocation: 'Test Place',
        turn: 1,
        openingEstablishment: {
          ...(state.openingEstablishment ?? {
            complete: true,
            pending: [],
            answers: {},
          }),
          complete: true,
          pending: [],
          sceneWritten: true,
          sceneProse: 'Test Place is quiet.',
          answers: { name: 'Tester', where: 'Test Place' },
        },
        character: {
          ...state.character,
          name: 'Tester',
          origin: 'quick-start' as unknown as typeof state.character.origin,
        },
        sceneFacts: { ...emptySceneFacts(1), present: ['Vessa'] },
        npcMemories: [
          {
            npcId: 'npc:Vessa',
            npcName: 'Vessa',
            disposition: 'neutral',
            facts: [],
            introSpoken: true,
            relationshipStatus: 'stranger',
            lastSeenTurn: 1,
          },
        ],
        places: [{ id: 'hub-a', name: 'Salt Road Waystation' } as GameState['places'] extends (infer P)[] | undefined ? P : never],
        inventory: [
          {
            id: 'health-tonic',
            name: 'Health Tonic',
            quantity: 1,
            itemType: 'consumable',
            rarity: 'Common',
          },
        ],
        quests: [
          {
            id: 'q1',
            title: 'Rumour',
            status: 'active',
            objectives: [
              {
                id: 'o1',
                description: 'Read signs',
                completed: false,
                routes: [{ id: 'r-sign', label: 'Read the signs', entityId: 'sign:road-rumour' }],
              },
            ],
          },
        ] as unknown as GameState['quests'],
      };
      for (const verb of ENGINE_VERBS) {
        const actionId = VERB_ACTION[verb];
        const entityId =
          verb === 'spoke'
            ? 'npc:Vessa'
            : verb === 'traveled'
              ? 'Salt Road Waystation'
              : verb === 'inspected'
                ? 'place:Test Place'
                : verb === 'used'
                  ? 'health-tonic'
                  : verb === 'read'
                    ? 'sign:road-rumour'
                    : verb === 'chose'
                      ? actionId
                      : undefined;
        const labeled = withChip(state, actionId, `do ${verb}`, entityId);
        const packet = buildCompletedEventPacket(labeled, actionId);
        expect(packet.verb).toBe(verb);
        expect(String(packet.outcome)).not.toBe('unchanged');
        expect(String(resolveOutcome(labeled, verb, actionId))).not.toBe('unchanged');
        expect(checkPacketInvariants(labeled, packet)).toBeNull();
        const facing = formatWriterFacingEvent(packet);
        expect(facing).not.toMatch(/Committed facts did not change/i);
        expect(facing).not.toMatch(/say that honestly in new words/i);

        // Live path (H18): resolveTurn must keep the same packet honesty — bare dest/item targets included.
        const settings = baseSettings(mode);
        const host = createHeadlessTurnHost(labeled, settings, { dryRun: true });
        await resolveTurn(host, actionId);
        const after = host.stateRef.current ?? labeled;
        const lastGm = [...(after.log ?? [])].reverse().find((e) => e.role === 'gm');
        expect(lastGm?.content).not.toBe(PACKET_INVARIANT_RETRY_MESSAGE);
        const livePacket = after.completedEvent ?? buildCompletedEventPacket(after, actionId);
        expect(String(livePacket.outcome)).not.toBe('unchanged');
        expect(formatWriterFacingEvent(livePacket)).not.toMatch(/Committed facts did not change/i);
      }
    }
  });

  it('#97 / #98 chips resolve to a union verb with real targets; no quest:open-step:act', () => {
    const rpg = rpgScene();
    const step = stepOriginCreation(
      { ...rpg, character: { ...rpg.character, origin: undefined } },
      ORIGIN_QUICK_START_CHIP,
    );
    expect(step).not.toBeNull();
    const afterOrigin = step!.state;
    const originId = `origin:${afterOrigin.character.origin}`;
    expect(verbFromActionId(originId)).toBe('chose');
    expect(storyChipTargetsAreReal(afterOrigin, originId, originId)).toBe(true);

    const loft = litrpgLoft();
    const place = loft.currentLocation ?? '';
    const bearings = `Get your bearings in ${place}`;
    const aff = collectSceneAffordances(loft).find((a) => a.label === bearings);
    expect(aff).toBeTruthy();
    expect(aff!.actionId).toBe('INTENT_LOOK_AROUND');
    expect(aff!.actionId).not.toBe('quest:open-step:act');
    expect(aff!.entityId).not.toBe('quest:open-step');
    expect(verbFromActionId(aff!.actionId)).toBe('inspected');
    expect(storyChipTargetsAreReal(loft, aff!.actionId, aff!.entityId)).toBe(true);

    expect(
      collectSceneAffordances(loft).some((a) => a.actionId === 'quest:open-step:act'),
    ).toBe(false);

    const travelId = 'exit:Salt Road Waystation:travel';
    expect(verbFromActionId(travelId)).toBe('traveled');
    expect(targetIdExistsInState(rpg, 'place:Salt Road Waystation')).toBe(true);
    expect(storyChipTargetsAreReal(rpg, travelId, 'Salt Road Waystation')).toBe(true);
    // Live exit chips carry a bare dest entityId — packet invariant must not reject them.
    const travelLabeled = withChip(rpg, travelId, 'Travel toward Salt Road Waystation', 'Salt Road Waystation');
    const travelPacket = buildCompletedEventPacket(travelLabeled, travelId);
    expect(travelPacket.targetIds?.some((id) => id === 'Salt Road Waystation' || id.startsWith('place:'))).toBe(true);
    expect(checkPacketInvariants(travelLabeled, travelPacket)).toBeNull();

    const talkId = 'person:npc:Vessa:agenda';
    expect(verbFromActionId(talkId)).toBe('spoke');
    expect(storyChipTargetsAreReal(rpg, talkId, 'npc:Vessa')).toBe(true);
  });

  it('broken packet: zero writer calls, backfire retry line, packet-invariant logged', async () => {
    drainWriterRawIssues();
    const rpg = rpgScene();
    // Look chip bound to a place id that is not in state — hard gate allows look; packet fails.
    const actionId = 'INTENT_LOOK_AROUND';
    const label = 'Get your bearings in Nowhere-That-Exists';
    const entityId = 'place:Nowhere-That-Exists';
    const state = withChip(rpg, actionId, label, entityId);
    expect(state.openingEstablishment?.sceneWritten).toBe(true);
    expect(state.openingEstablishment?.complete).toBe(true);
    const broken = buildCompletedEventPacket(state, actionId);
    expect(broken.targetIds).toContain(entityId);
    expect(targetIdExistsInState(state, entityId)).toBe(false);
    expect(checkPacketInvariants(state, broken)?.check).toBe('missing-target');

    let gmCalls = 0;
    const settings = baseSettings('rpg');
    const { enableAutoplayTestLab } = await import('./testLab');
    enableAutoplayTestLab('free');
    const host = createHeadlessTurnHost(state, settings, { dryRun: true });
    const inner = host.callGmOverride!;
    host.callGmOverride = async (...args) => {
      gmCalls += 1;
      return inner(...args);
    };
    await resolveTurn(host, actionId);

    expect(gmCalls).toBe(0);
    const after = host.stateRef.current ?? state;
    const lastGm = [...(after.log ?? [])].reverse().find((e) => e.role === 'gm');
    expect(lastGm?.content).toBe(PACKET_INVARIANT_RETRY_MESSAGE);
    expect(after.pendingWriterRetry?.act).toBe(actionId);
    expect(drainWriterRawIssues()).toContain('packet-invariant');
  });
});
