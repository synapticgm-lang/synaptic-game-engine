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

const PRAISE =
  /\b(?:clean work|fine work|clean shape|steady hands?|swing (?:of )?the hammer|swing a hammer|hot metal|temper(?:'s| is| a blade)?|hinge is seated|joins hold|praise[sd]?)\b/i;

const HANDLE =
  /\b(?:handl(?:ed|es)|held out|held the forged|laid (?:the |out )?work|finished (?:forge )?work|work you showed|what (?:I|they|you) (?:made|forged)|forged)\b/i;

const CRAFT_DONE =
  /\b(?:forged|crafted|finished|completed)\b|\b(?:made|makes)\s+(?:a|an|the|one|this)\b/i;

const NEGATED_CRAFT =
  /\b(?:no|not|never|none|nothing|nobody|cannot|can't|unable|without|isn't|wasn't|aren't|weren't|don't|doesn't|didn't|nor)\b[^.!?]{0,48}\b(?:forged|crafted|finished|completed|made|laid out|held out|showed|forge|anvil|nail|horseshoe|blade|knife|work|fire|heat|flame|fuel)\b/i;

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

function craftSentences(prose: string): string[] {
  return (prose ?? '').replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+/).map((row) => row.trim()).filter(Boolean);
}

/** A sentence that refuses the craft, or says the means are missing, is not a success claim. */
export function sentenceDeniesCraft(sentence: string): boolean {
  const text = (sentence ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return false;
  if (NEGATED_CRAFT.test(text)) return true;
  if (/\b(?:need|needs|needed|require[sd]?)\b[\s\S]{0,48}\b(?:fire|heat|flame|fuel)\b/i.test(text)) return true;
  if (/\b(?:no|none|without)\b[\s\S]{0,36}\b(?:fire|heat|flame|fuel)\b/i.test(text)) return true;
  if (/\b(?:fire|heat|flame)\b[\s\S]{0,28}\b(?:none|nowhere|missing|absent)\b/i.test(text)) return true;
  if (/\bthere's none\b|\bthere is none\b|\bstayed cold\b/i.test(text)) return true;
  return false;
}

/** Affirmative claim that craft succeeded or that unrecorded work was made, shown, or finished. */
export function sentenceAffirmsCraftSuccess(sentence: string): boolean {
  const text = (sentence ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return false;
  const stripped = text
    .replace(NEGATED_CRAFT, ' ')
    .replace(/\b(?:need|needs|needed|require[sd]?)\b[\s\S]{0,48}\b(?:fire|heat|flame|fuel)\b/gi, ' ')
    .replace(/\b(?:no|none|without)\b[\s\S]{0,36}\b(?:fire|heat|flame|fuel)\b/gi, ' ');
  return CRAFT_DONE.test(stripped) || PRAISE.test(stripped);
}

/** Handling or praise of work that the craft record does not hold. Denials and non-claims stay clear. */
export function proseClaimsUngroundedWork(state: GameState, action: string, prose: string): boolean {
  if (craftRecordHoldsWork(state)) return false;
  const text = (prose ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return false;
  const claim = resolveClaimedWork(state, action);
  const sentences = craftSentences(text);
  const praises = sentences.some((sentence) => !sentenceDeniesCraft(sentence) && PRAISE.test(sentence));
  const handles = sentences.some((sentence) => sentenceAffirmsCraftSuccess(sentence) || (!sentenceDeniesCraft(sentence) && HANDLE.test(sentence)));
  if (praises || handles) return true;
  if (!claim.claimed || claim.available) return false;
  return sentences.some((sentence) => !sentenceDeniesCraft(sentence) && /\b(?:inspect(?:ed|s)?|assess(?:ed|es)?)\b/i.test(sentence));
}
