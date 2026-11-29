/**
 * The opening card's offer, settled by the engine before the writer: accepting hands over the card's
 * items through the item-gain path with a receipt; refusing closes the offer. Either way it stops being open.
 *
 * Brief 14 — accept / refuse by action id (or exact label on the offered / instance chip list).
 * No phrase recogniser.
 */
import type { GameEvent } from './parser';
import type { GameState } from './types';
import { openingCastLabel, openingCastNames, openOpeningOffer, slotNamesOnePerson } from './openingEstablishment';
import { resolveActionIdFromState } from './completedEventPacket';
import { isBannedOpeningAttribution, openingOfferAttribution } from './openingCatalogGuard';
import { seat } from './presentAuthority';
import { openRouteView } from './questRoutes';
import { applyStructuralEvents } from './structuralEvents';
import { recordPersonSeen } from './timeline';

function norm(s: string): string {
  return (s ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * Resolve accept / refuse from the engine's own chip lists (offeredPad + instance.offerChips).
 * A click of `opening:accept` / `opening:refuse` wins; typed text must match a listed label exactly.
 */
export function resolveOpeningOfferKind(state: GameState, raw: string): 'accept' | 'refuse' | 'none' {
  const t = norm(raw);
  if (!t) return 'none';
  if (t === 'opening:accept') return 'accept';
  if (t === 'opening:refuse') return 'refuse';

  const actionId = resolveActionIdFromState(state, t);
  if (actionId === 'opening:accept') return 'accept';
  if (actionId === 'opening:refuse') return 'refuse';

  const low = t.toLowerCase();
  for (const c of state.openingEstablishment?.instance?.offerChips ?? []) {
    if (norm(c.label).toLowerCase() === low) {
      if (c.kind === 'accept' || c.kind === 'refuse') return c.kind;
    }
  }
  return 'none';
}

export function isOfferRefuseLine(raw: string, state?: GameState): boolean {
  if (!state) return false;
  return resolveOpeningOfferKind(state, raw) === 'refuse';
}

export function applyOpeningOfferChoice(
  state: GameState,
  playerInput: string
): { state: GameState; receipts: string[] } {
  let seated = state;
  const kind = resolveOpeningOfferKind(seated, playerInput);
  if (kind === 'refuse') {
    // A known person is seated. A group label stays attribution, not a person on the ledger.
    const who = openingCastNames(seated).find((n) => slotNamesOnePerson(n)) ?? '';
    if (who) seated = seat(recordPersonSeen(seated, who, 'made the offer'), who);
  }
  const route = openRouteView(seated, playerInput)?.routeByLabel;
  const eid = (route?.kind === 'person' ? route.entityId : '') ?? '';
  if (eid.toLowerCase().startsWith('npc:')) {
    const who = eid.slice(4).trim();
    if (who) seated = recordPersonSeen(seated, who, 'addressed');
  }
  const offer = openOpeningOffer(seated);
  const est = seated.openingEstablishment;
  if (!offer || !est) return { state: seated, receipts: [] };
  if (kind === 'refuse') {
    return {
      state: { ...seated, openingEstablishment: { ...est, offerTaken: 'refused' } },
      receipts: [`Offer refused: ${offer.refuse || `the ${offer.noun}`}`],
    };
  }
  if (kind === 'accept') {
    // items[] are already the carryable grants from typed data; benefits[] are non-carried.
    const items = offer.items ?? [];
    const benefits = [...(offer.benefits ?? [])];
    const events: GameEvent[] = items.map((name) => ({
      type: 'item-gain',
      name,
      qty: 1,
      lootSource: 'story',
    }));
    const granted = applyStructuralEvents(seated, events, { playerInput });
    // Minted opening person or faction — never a raw catalog group label ("A Pact loadout crew").
    // A compiled card group ("the field chirurgeons") may still attribute the receipt when it is not retired.
    const group = openingCastLabel(state);
    const who =
      openingOfferAttribution(granted.state)
      || openingCastNames(state)[0]
      || (group && !isBannedOpeningAttribution(granted.state, group) ? group : '');
    const from = who ? ` from ${who}` : '';
    return {
      state: {
        ...granted.state,
        openingEstablishment: {
          ...est,
          offerTaken: 'accepted',
          ...(benefits.length && est.card?.offer ? { card: { ...est.card, offer: { ...est.card.offer, benefits } } } : {}),
        },
      },
      receipts: [
        `Offer accepted: the ${offer.noun}${from}`,
        ...granted.notes.filter((n) => /^Loot granted:/.test(n)),
        ...(benefits.length ? [`Offer also grants (not carried): ${benefits.join(', ')}`] : []),
      ],
    };
  }
  return { state: seated, receipts: [] };
}
