/**
 * Brief 14 — clicks and typed lines resolve by action / item ids, not phrase lists.
 */
import { describe, expect, it } from 'vitest';
import { createInitialState } from './defaults';
import { attachOpeningInstance, type OpeningHookSnapshot } from './openingInstance';
import { applySuccessfulLiveOpening } from './liveOpening';
import { applyOpeningOfferChoice, resolveOpeningOfferKind } from './openingOffer';
import {
  buildCompletedEventPacket,
  resolveActionIdFromState,
  resolveItemIdFromState,
  verbFromActionId,
} from './completedEventPacket';
import { resolveTypedFreeText } from './typedFreeText';
import type { GameState } from './types';

const CINDER_HOOK: OpeningHookSnapshot = {
  location: 'the ash-heat of Cinderwake Trail',
  whoHere: 'Brother Oren and tracker Kessa Cinder, already mid-pursuit',
  openingOffer:
    "Brother Oren's waterskin and a scarf, or Kessa's brand-iron, or neither — both are offers, not your gear.",
  pressingNeed: 'The Pellane scouts want an answer.',
  howYouGotHere: 'You woke in a scorched circle on the trail.',
  faction: 'the Pellane scouts',
  place: { id: 'test-cinder-trail', kind: 'ash trail' },
  cast: [
    { id: 'test-cast-oren', role: 'priest', pronouns: 'he/him', durability: 'durable' },
    { id: 'test-cast-kessa', role: 'tracker', pronouns: 'she/her', durability: 'durable' },
  ],
  offer: {
    items: [
      { id: 'test-offer-waterskin', label: 'waterskin', carryable: true },
      { id: 'test-offer-scarf', label: 'scarf', carryable: true },
      { id: 'test-offer-brand-iron', label: 'brand-iron', carryable: true },
    ],
  },
  rite: { steps: [{ id: 'test-rite-name', label: 'Give a name' }] },
  beatOrder: ['arrive', 'offer'],
};

const CINDER_PROSE =
  'Heat came off the ash in slow waves. Wenna Coyne offered water and a scarf. Lisle Merrow offered a brand-iron. Or keep the Earth clothes.';

function pinCast(state: GameState, place: string, landmark: string, cast: Array<{ name: string; role: string }>, bibleId: string): GameState {
  const inst = state.openingEstablishment!.instance!;
  const est = state.openingEstablishment!;
  return {
    ...state,
    campaignBibleId: bibleId,
    currentLocation: place,
    openingEstablishment: {
      ...est,
      instance: {
        ...inst,
        placeName: place,
        nearbyLandmark: landmark,
        cast: cast.map((c) => ({ ...c, gender: undefined })),
      },
      card: est.card
        ? {
            ...est.card,
            place,
            cast: cast.map((c) => c.name).join(' and '),
            castNames: cast.map((c) => c.name),
          }
        : est.card,
      pickedHook: [
        `Where you are: ${place}`,
        `Who is here: ${cast.map((c) => c.name).join(' and ')}`,
        `Opening offer: Walk with ${cast[0]!.name} and take a field kit (a field kit). Or refuse and keep your own kit.`,
        'If you refuse: Keep your own kit.',
      ].join('\n'),
    },
  };
}

function cinderState(): GameState {
  const base = attachOpeningInstance(
    { ...createInitialState('The Summoned Pact', 'litrpg'), seed: 'brief14-cinder', campaignBibleId: 'summoned-pact' },
    CINDER_HOOK,
    CINDER_HOOK.openingOffer,
  );
  return pinCast(
    base,
    'Nairnvale Trail',
    'Pellane War Camp',
    [
      { name: 'Wenna Coyne', role: 'priest' },
      { name: 'Lisle Merrow', role: 'tracker' },
    ],
    'summoned-pact',
  );
}

function openedOffer(): GameState {
  return applySuccessfulLiveOpening(cinderState(), CINDER_PROSE, {
    pads: [
      { actionId: 'opening:accept', label: 'Walk with Wenna for water' },
      { actionId: 'opening:refuse', label: 'Keep your own kit' },
    ],
    journalTitle: 'The Prints on Nairnvale Trail',
  });
}

describe('brief 14 clicks and typed text resolve to ids', () => {
  it('a click of opening:accept resolves by action id, not phrase', () => {
    const opened = openedOffer();
    expect(resolveOpeningOfferKind(opened, 'opening:accept')).toBe('accept');
    expect(resolveActionIdFromState(opened, 'opening:accept')).toBe('opening:accept');

    const taken = applyOpeningOfferChoice(opened, 'opening:accept');
    expect(taken.receipts.join('\n')).toMatch(/Offer accepted/i);
    expect(taken.state.openingEstablishment?.offerTaken).toBe('accepted');
  });

  it('typed text that matches an offered chip label maps to that chip action id', () => {
    const opened = openedOffer();
    expect(resolveActionIdFromState(opened, 'Keep your own kit')).toBe('opening:refuse');
    expect(resolveOpeningOfferKind(opened, 'Keep your own kit')).toBe('refuse');
    expect(resolveOpeningOfferKind(opened, 'I refuse the offer')).toBe('none');
    expect(resolveOpeningOfferKind(opened, 'Take the kit')).toBe('none');

    const refused = applyOpeningOfferChoice(opened, 'Keep your own kit');
    expect(refused.state.openingEstablishment?.offerTaken).toBe('refused');
  });

  it('ordinary typed lines that are not on the offered list do not become accept/refuse', () => {
    const opened = openedOffer();
    expect(resolveOpeningOfferKind(opened, 'Take a closer look at Wenna')).toBe('none');
    expect(resolveOpeningOfferKind(opened, 'Follow the prints toward Wenna')).toBe('none');
    expect(applyOpeningOfferChoice(opened, 'Take a closer look at Wenna').receipts).toEqual([]);
  });

  it('packet verb comes from the resolved action id', () => {
    const opened = openedOffer();
    const packet = buildCompletedEventPacket(opened, 'opening:accept');
    expect(packet.actionId).toBe('opening:accept');
    expect(packet.verb).toBe(verbFromActionId('opening:accept'));
    expect(packet.verb).toBe('spoke');
  });

  it('typed use spends a consumable by inventory item id, not a word list', () => {
    const base = createInitialState('The Summoned Pact', 'litrpg');
    const withFlask: GameState = {
      ...base,
      // Hurt: at full health the flask is saved, not spent.
      character: { ...base.character, hp: 1 },
      inventory: [
        {
          id: 'flask-1',
          name: 'Healing Flask',
          rarity: 'Common',
          quantity: 1,
          itemType: 'consumable',
        },
      ],
    };
    expect(resolveItemIdFromState(withFlask, 'Drink the Healing Flask')).toBe('flask-1');
    expect(resolveItemIdFromState(withFlask, 'Drink the mystery draught')).toBeNull();

    const result = resolveTypedFreeText(withFlask, 'Drink the Healing Flask');
    const left = result.state?.inventory?.find((i) => i.id === 'flask-1');
    expect(left).toBeUndefined();
  });

  it('offerPadKinds are derived from chip action ids', () => {
    const opened = openedOffer();
    const kinds = opened.openingEstablishment?.offerPadKinds ?? [];
    expect(kinds).toEqual(
      expect.arrayContaining([
        { label: 'Walk with Wenna for water', kind: 'accept' },
        { label: 'Keep your own kit', kind: 'refuse' },
      ]),
    );
  });
});
