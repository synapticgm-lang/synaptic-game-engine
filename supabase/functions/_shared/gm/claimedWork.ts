/**
 * Claimed work is an attempted premise. Inspection needs an identified object
 * whose provenance is on the craft or inventory record.
 */
import type { GameState } from './types.ts';

export type ClaimedWork = {
  claimed: boolean;
  available: boolean;
  objectName: string;
  reason: string;
};

const CLAIM =
  /\b(?:inspect|assess|examine|praise|show(?:ed|ing)?)\b[\s\S]{0,48}\b(?:(?:finished |forge |crafted )?work|what I (?:made|forged)|forged)\b|\b(?:finished (?:forge )?work|forge work|what I (?:made|forged)|laid out the (?:finished )?work)\b/i;

function craftedName(state: GameState): string {
  const attempt = state.craftAttempt;
  if (attempt?.succeeded && attempt.source === 'craft') return (attempt.itemName ?? '').trim();
  if (state.completedEvent?.playerCrafted) return (attempt?.itemName ?? 'crafted work').trim();
  return '';
}

function heldCrafted(state: GameState, name: string): boolean {
  if (!name) return false;
  const want = name.toLowerCase();
  return (state.inventory ?? []).some((item) => (item.name ?? '').toLowerCase().includes(want) && (item.quantity ?? 1) > 0);
}

/** Resolve a claimed inspection or assessment against the craft record. */
export function resolveClaimedWork(state: GameState, action: string): ClaimedWork {
  const text = (action ?? '').replace(/\s+/g, ' ').trim();
  if (!text || !CLAIM.test(text)) {
    return { claimed: false, available: false, objectName: '', reason: '' };
  }
  const objectName = craftedName(state);
  if (objectName && (heldCrafted(state, objectName) || state.craftAttempt?.succeeded)) {
    return { claimed: true, available: true, objectName, reason: `${objectName} is on the craft record.` };
  }
  return {
    claimed: true,
    available: false,
    objectName: '',
    reason: 'No crafted work is on the record to inspect.',
  };
}

function craftRecordHoldsWork(state: GameState): boolean {
  const name = craftedName(state);
  return !!name && (heldCrafted(state, name) || !!state.craftAttempt?.succeeded || !!state.completedEvent?.playerCrafted);
}

/** Handling or praise of work that the craft record does not hold. */
export function proseClaimsUngroundedWork(state: GameState, action: string, prose: string): boolean {
  if (craftRecordHoldsWork(state)) return false;
  const text = (prose ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return false;
  const claim = resolveClaimedWork(state, action);
  const praises = /\b(?:clean work|fine work|clean shape|steady hands?|swing (?:of )?the hammer|swing a hammer|hot metal|temper(?:'s| is| a blade)?|hinge is seated|joins hold|praise[sd]?)\b/i.test(text);
  const claimed = text.split(/(?<=[.!?])\s+/).filter((sentence) => !/\b(?:no|not|never|cannot|can't|without)\b[^.!?]{0,48}\b(?:forge|forged|nail|horseshoe|anvil)\b|\b(?:was not|wasn't) forged\b/i.test(sentence)).join(' ');
  const handles = /\b(?:handl(?:ed|es)|held out|held the forged|laid (?:the |out )?work|finished (?:forge )?work|work you showed|what (?:I|they|you) (?:made|forged)|forged)\b/i.test(claimed);
  if (praises || handles) return true;
  if (!claim.claimed || claim.available) return false;
  return /\b(?:inspect(?:ed|s)?|assess(?:ed|es)?)\b/i.test(text);
}
