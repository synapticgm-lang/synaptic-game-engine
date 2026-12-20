/**
 * XP-D1 OPEN — thin writer-facing Opening Rite facts.
 * Kept free of characterXp / advancement so gm-edge can sync without pulling class rules.
 */
import {
  authoredOpeningRite,
  fallbackOpeningRite,
  type OpeningRiteEntry,
} from './openingRiteTable.ts';
import type { GameState } from './types.ts';

/** Persist on the save — one rite per save; never pays twice. Lives here so edge types.ts can import it. */
export interface OpeningRiteState {
  id: string;
  done: boolean;
  /** Player turns counted while the rite was open (1-based after each apply). */
  turn: number;
  forced?: boolean;
  /** Scenario / quest title for System chrome. */
  title?: string;
  /** XP paid when completed (for System window). */
  xpPaid?: number;
  /** Turn number on the save when completed. */
  completedAtTurn?: number;
  /**
   * D-139: the accept and refuse labels of this rite as the pad shows them, written by
   * ensureOpeningRite so the opening legal list (edge twin) can offer the same chips.
   * null means the accept has no label once the name is set.
   */
  acceptLabel?: string | null;
  refuseLabel?: string | null;
}

export function riteEntryForState(
  state: Pick<GameState, 'campaignBibleId' | 'engineMode' | 'storyName' | 'openingEstablishment'>
): OpeningRiteEntry | null {
  if (state.engineMode !== 'litrpg') return null;
  const id = state.campaignBibleId?.trim();
  if (!id) return null;
  const base =
    authoredOpeningRite(id)
    ?? fallbackOpeningRite({
      id,
      title: state.storyName?.trim() || id,
      engineMode: 'litrpg',
      keyNPCs: [],
    });
  if (!base) return null;
  const inst = state.openingEstablishment?.instance;
  if (!inst) return base;
  const accept = inst.offerChips.find((c) => c.kind === 'accept');
  const refuse = inst.offerChips.find((c) => c.kind === 'refuse');
  const lead = inst.cast[0]?.name;
  const offerBit = inst.offerSummary || accept?.note;
  // Keep the authored rite title (e.g. "Opening Rite: The Pact"). Never retitle
  // the rite to the offer chip ("Opening: Take the kit") — that is not the main quest.
  return {
    ...base,
    giver: lead ?? inst.factionName ?? 'the registrar',
    // No offer on this card: the rite's own wording, never a kit offer the page does not make.
    offerSentence: offerBit ? `Will you take this: ${offerBit}?` : accept ? `Will you: ${accept.label}?` : base.offerSentence,
    acceptChip: accept?.label ?? base.acceptChip,
    refuseChip: refuse?.label ?? base.refuseChip,
  };
}

export function openingRiteIsOpen(state: Pick<GameState, 'engineMode' | 'openingRite'>): boolean {
  return state.engineMode === 'litrpg' && !!state.openingRite && !state.openingRite.done;
}

/** A writer-only view: pending allotments must not leak through gear, refs, or scene items. */
export function stateForRiteWriter(state: GameState): GameState {
  if (state.engineMode !== 'litrpg' || state.openingRite?.done) return state;
  return { ...state, inventory: (state.inventory ?? []).filter((i) => !i.grantedByOpeningRite) };
}

/**
 * D-139: the player is in the starting area while HERE is the place the opening started in
 * (or a deck or room of it) and no journey is under way. Same place test as the opening offer chips.
 */
export function inOpeningStartingArea(
  state: Pick<GameState, 'currentLocation' | 'openingEstablishment' | 'activeDungeon' | 'journey'>,
): boolean {
  if (state.journey && state.journey.legsDone < state.journey.legsTotal) return false;
  const key = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  const head = (s: string | undefined) => key((s ?? '').split(/\s+[—–]\s+/)[0]);
  const place = head(state.openingEstablishment?.instance?.placeName || state.openingEstablishment?.card?.place);
  if (!place) return true;
  if (head(state.currentLocation) === place) return true;
  const d = state.activeDungeon;
  return !!(d && [d.dungeonName, d.siteName].some((n) => head(n) === place));
}

/**
 * D-139: typed accept / refuse chips of the open rite for the opening legal list, while the rite is
 * undecided and the player is in the starting area. A card with its own offer owns its accept and refuse.
 */
export function openingRiteOpeningChips(
  state: GameState,
): { label: string; actionId: 'opening:accept' | 'opening:refuse' }[] {
  if (!openingRiteIsOpen(state) || !inOpeningStartingArea(state)) return [];
  const oe = state.openingEstablishment;
  if (oe?.instance?.offerChips?.length || oe?.card?.offer) return [];
  const rite = state.openingRite!;
  const out: { label: string; actionId: 'opening:accept' | 'opening:refuse' }[] = [];
  if (rite.acceptLabel) out.push({ label: rite.acceptLabel, actionId: 'opening:accept' });
  if (rite.refuseLabel && rite.refuseLabel !== rite.acceptLabel) {
    out.push({ label: rite.refuseLabel, actionId: 'opening:refuse' });
  }
  return out;
}

/** Writer fact: pending offer the opening prose must end on, only in the starting area (D-139). */
export function openingRiteWriterOffer(state: GameState): string | null {
  if (!openingRiteIsOpen(state)) return null;
  if (!inOpeningStartingArea(state)) return null;
  const entry = riteEntryForState(state);
  if (!entry) return null;
  const pending = (state.inventory ?? []).filter((i) => i.grantedByOpeningRite).map((i) => i.name);
  return `OPENING RITE (end this beat on the pending offer, spoken or System): ${entry.offerSentence} The rite is pending; the player is not registered yet. Do not narrate acceptance or completion before the player decides.${pending.length ? ` Pending allotment, issued only when the rite completes (not held, worn, or usable yet): ${pending.join('; ')}.` : ''}`;
}

/** Writer fact after a refuse while the System still completes the rite. */
export function openingRiteRefuseWriterFact(state: GameState): string | null {
  if (state.engineMode !== 'litrpg') return null;
  if (!state.openingRite?.forced) return null;
  return 'OPENING RITE: the player refused; the System/summoner persists with no punishment and registers them anyway.';
}
