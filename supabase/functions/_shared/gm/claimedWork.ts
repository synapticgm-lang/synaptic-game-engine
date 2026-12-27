/**
 * Claimed objects and work are resolved against inventory and the craft record
 * before the writer runs. A player's premise is not a world fact.
 */
import { splitProseSentences } from './proseSentences.ts';
import type { GameState } from './types.ts';

export type ObjectResolution =
  | { status: 'available'; itemId: string; name: string }
  | { status: 'missing'; name: string }
  | { status: 'ambiguous'; name: string }
  | { status: 'none' };

export type ClaimedWork = {
  claimed: boolean;
  available: boolean;
  objectName: string;
  reason: string;
};

export type WorkEvent = {
  activity: 'craft' | 'repair' | 'labour';
  outcome: 'blocked' | 'performed' | 'completed';
  itemName: string;
  witnessedBy: string[];
};

const ITEM_ACT =
  /\b(?:sell|sold|trade|offer|show(?:ed|ing)?|inspect|assess|examine|present|hand(?:ed)?|give|repair|mend|sharpen)\b/i;

const PRODUCT =
  /\b((?:iron|steel|metal)\s+(?:[\w-]+\s+)?(?:nails?|horseshoes?|hinges?|blades?|kni(?:fe|ves))|kni(?:fe|ves)|nails?|horseshoes?|hinges?|blades?)\b/i;

const CLAIM =
  /\b(?:inspect|assess|examine|praise|show(?:ed|ing)?)\b[\s\S]{0,48}\b(?:(?:finished |forge |crafted )?work|what I (?:made|forged)|forged)\b|\b(?:finished (?:forge )?work|forge work|what I (?:made|forged)|laid out the (?:finished )?work)\b/i;

function heldItems(state: GameState): { id: string; name: string }[] {
  return (state.inventory ?? [])
    .filter((item) => (item.quantity ?? 1) > 0 && (item.name ?? '').trim())
    .map((item) => ({ id: item.id ?? item.name, name: item.name.trim() }));
}

function namesMatch(held: string, want: string): boolean {
  const a = held.toLowerCase();
  const b = want.toLowerCase().replace(/knives/g, 'knife');
  if (!b) return false;
  return a === b || a.includes(b) || b.includes(a);
}

/** Resolve a named object against what the player actually carries. */
export function resolveObjectClaim(state: GameState, action: string): ObjectResolution {
  const text = (action ?? '').replace(/\s+/g, ' ').trim();
  if (!text || !ITEM_ACT.test(text)) return { status: 'none' };
  const named = text.match(PRODUCT)?.[1]?.trim()
    || text.match(/\b(?:the|a|an|my)\s+((?:[\w-]+\s+){0,3}(?:shield|sword|axe|bow|staff|dagger|blade|knife|item|piece|work))\b/i)?.[1]?.trim()
    || '';
  const held = heldItems(state);
  const inventoryHit = held.filter((item) => named && namesMatch(item.name, named));
  if (inventoryHit.length === 1) return { status: 'available', itemId: inventoryHit[0]!.id, name: inventoryHit[0]!.name };
  if (inventoryHit.length > 1) return { status: 'ambiguous', name: named };
  if (named && !/\bwork\b/i.test(named)) return { status: 'missing', name: named };
  if (CLAIM.test(text)) {
    const crafted = craftedName(state);
    const stillHeld = crafted && held.some((item) => namesMatch(item.name, crafted));
    if (stillHeld) {
      const row = held.find((item) => namesMatch(item.name, crafted))!;
      return { status: 'available', itemId: row.id, name: row.name };
    }
    return { status: 'missing', name: crafted || 'the claimed work' };
  }
  return { status: 'none' };
}

function craftedName(state: GameState): string {
  const attempt = state.craftAttempt;
  if (attempt?.succeeded && attempt.source === 'craft') return (attempt.itemName ?? '').trim();
  return '';
}

/** Resolve a claimed inspection, sale, or presentation against inventory and the craft record. */
export function resolveClaimedWork(state: GameState, action: string): ClaimedWork {
  const object = resolveObjectClaim(state, action);
  if (object.status === 'none') return { claimed: false, available: false, objectName: '', reason: '' };
  if (object.status === 'available') {
    return { claimed: true, available: true, objectName: object.name, reason: `${object.name} is carried.` };
  }
  const name = object.name || 'the claimed work';
  return {
    claimed: true,
    available: false,
    objectName: name,
    reason: 'No crafted work is on the record. Nothing was shown, inspected, or sold.',
  };
}

/** Performed work is separate from a finished product. A failed forge is not labour unless the record says so. */
export function workEventOf(state: GameState): WorkEvent | undefined {
  const attempt = state.craftAttempt;
  if (!attempt || attempt.turn !== (state.turn ?? 0) || attempt.source !== 'craft') return undefined;
  const itemName = (attempt.itemName ?? 'the piece').trim() || 'the piece';
  const witnessedBy = (state.sceneFacts?.present ?? []).map((name) => name.trim()).filter(Boolean);
  if (attempt.succeeded) return { activity: 'craft', outcome: 'completed', itemName, witnessedBy };
  return { activity: 'craft', outcome: 'blocked', itemName, witnessedBy };
}

const HANDLED = /\b(?:laid|held|showed|handled|inspected|assessed|displayed|turned(?:\s+\w+){0,6}\s+over|sold|bought)\b/i;
const CRAFT_PRODUCT = /\b((?:iron|steel|metal)\s+)?(kni(?:fe|ves)|nails?|horseshoes?|hinges?|blades?)\b/i;
const DENIES = /\b(?:nothing|no work|no forge|not forged|cannot judge|can't judge|can’t judge|empty hands|bare hands|nothing held|nothing here|not lit)\b/i;
const PRAISE = /\b(?:judge|judgement|judgment|pass it on|fine work|clean work|good work|decent job|honest|hours in that|hands for it|feel for iron|come off a forge|steady hands?|hot metal|hinge is seated|strike is clean|clean shape|swing of the hammer|temper a blade|got the touch|hammer it|vouch for that steel)\b/i;
const CONDITIONAL = /\b(?:when|until|once|if|unless|bring|show me)\b/i;

/**
 * Reject a draft that treats a missing object or a failed craft as real.
 * Denials, conditionals, and carried gear still pass. This check never edits the page.
 */
function carriesProduct(state: GameState, product: string): boolean {
  const want = product.toLowerCase().replace(/knives/g, 'knife');
  if (heldItems(state).some((item) => namesMatch(item.name, want))) return true;
  // The starting weapon may be called a blade. A knife is a different object.
  return /\bblade\b/.test(want) && !/\bknife\b/.test(want)
    && heldItems(state).some((item) => item.name.toLowerCase().includes('sword'));
}

export function draftContradictsSettledObjects(state: GameState, action: string, prose: string): boolean {
  const object = resolveObjectClaim(state, action);
  const work = workEventOf(state);
  const missingName = object.status === 'missing' ? object.name : work?.outcome === 'blocked' ? work.itemName : '';
  const noun = missingName.toLowerCase().replace(/knives/g, 'knife');
  const head = noun.split(/\s+/).pop() ?? noun;
  return splitProseSentences(prose ?? '').some((sentence) => {
    if (DENIES.test(sentence) || CONDITIONAL.test(sentence)) return false;
    const narrated = sentence.replace(/["“][^"”]*["”]/g, ' ');
    const handledProduct = narrated.match(/\b(?:turned|held|showed|handled|laid|sold|hammered|forged|crafted|worked|made|offered)\b[\s\S]{0,40}\b((?:iron|steel|metal|rough|simple|small|finished)\s+){0,2}(kni(?:fe|ves)|nails?|horseshoes?|hinges?|blades?)\b/i)?.[0] ?? '';
    const productNoun = handledProduct.match(CRAFT_PRODUCT)?.[0] ?? '';
    if (productNoun && !/\bhinges of\b/i.test(narrated) && !/\bblade of (?:his|her|their) knife\b/i.test(narrated) && !carriesProduct(state, productNoun)) return true;
    const craftedHeld = state.craftAttempt?.succeeded === true && state.craftAttempt.source === 'craft'
      && heldItems(state).some((item) => namesMatch(item.name, state.craftAttempt?.itemName ?? ''));
    if (!craftedHeld && /\b(?:laid(?:\s+\w+){0,3}\s+out\s+(?:the\s+)?(?:finished\s+)?(?:forge\s+)?work|finished forge work|finished work|what they had forged|forged steel|forged piece|work you showed)\b/i.test(narrated)) return true;
    if (missingName) {
      const namesIt = narrated.toLowerCase().includes(head) || narrated.toLowerCase().includes(noun) || /\b(?:forge work|displayed work|finished work)\b/i.test(narrated);
      if (namesIt && (HANDLED.test(narrated) || /\b(?:forged|crafted|made|repaired|finished|shone|judged)\b/i.test(narrated))) return true;
      if (/\bthe repair\b/i.test(narrated)) return true;
    }
    const made = state.craftAttempt?.succeeded === true && state.craftAttempt.source === 'craft';
    if (made && object.status !== 'missing') return false;
    return [...sentence.matchAll(/["“]([^"”]+)["”]/g)].some((row) => {
      const said = row[1] ?? '';
      if (DENIES.test(said) || CONDITIONAL.test(said)) return false;
      return PRAISE.test(said);
    });
  });
}

/**
 * Kept for older callers. Publication no longer uses this as an editing authority.
 * A page is flagged only when it contradicts a settled missing object or failed craft.
 */
export function proseClaimsUngroundedWork(state: GameState, action: string, prose: string): boolean {
  return draftContradictsSettledObjects(state, action, prose);
}
