/**
 * Claimed objects and work are resolved against inventory and the craft record
 * before the writer runs. A player's premise is not a world fact.
 */
import { itemKinds, resolveCarriedItem } from './itemResolver.ts';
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

/** The settled record line for a claim the ledger does not hold. Emergency prose words it as a scene. */
export const MISSING_WORK_FACT = 'No crafted work is on the record. Nothing was shown, inspected, or sold.';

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

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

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
  const meant = named ? resolveCarriedItem(held, named) : null;
  if (meant) return { status: 'available', itemId: meant.id, name: meant.name };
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
    reason: MISSING_WORK_FACT,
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

const CRAFT_PRODUCT = /\b((?:iron|steel|metal)\s+)?(kni(?:fe|ves)|nails?|horseshoes?|hinges?|blades?)\b/i;
/** Words that turn a claim into a denial when they come before it or inside it. */
const DENIED_BEFORE =
  /\b(?:no(?!\s+(?:one|longer|doubt|sound|word)\b)|not|never|none|nothing|neither|nor|cannot|hardly|instead of|empty hands|empty-handed|bare hands|without\s+(?:(?:a|an|any|the)\s+)?(?:[\w-]+\s+)?(?:forge|fire|work|piece|iron|steel|coal|anvil|hammer|kni(?:fe|ves)|nails?|horseshoes?|hinges?|blades?))\b|n['’]t\b/i;
/** After the claim only its own verb can deny it: "the blade was never made", not "held the blade, not smiling". */
const DENIED_AFTER = /\b(?:was|were|is|are|had|did|could|would)\s+(?:not|never|nowhere)\b|n['’]t\b|\b(?:nowhere|missing|absent)\b/i;
/** Asking for, offering, trying, or claiming a thing narrates the attempt. It does not say the thing exists. */
const ATTEMPTED = /\b(?:asked|wanted|claimed|(?:offered|tried|trying|meant|meaning|hoped|hoping|looked|looking|a way|how) (?:to|for)|(?:he|she|they) said (?:he|she|they)|would|could|should|might)\b(?!.*\b(?:and|then) (?:sold|handed|laid|showed|hammered|forged|crafted|made)\b)/i;
const PRAISES_WORK = /\b(?:pass it on|fine work|clean work|good work|decent job|hours in that|hinge is seated|strike is clean|clean shape|vouch for that steel)\b/i;
/** Praise of the smith implies work was seen, unless the same speech says there was none. */
const PRAISES_SMITH = /\b(?:hands for it|feel for iron|come off a forge|steady hands?|hot metal|swing of the hammer|temper a blade|got the touch|(?:saw|watched|seen)\s+you\s+(?:hammer|forge|make|work|temper|quench)\w*)\b/i;
const SAYS_NO_WORK = /\b(?:nothing|no\s+(?:\w+\s+)?(?:work|forge|fire|piece|kni(?:fe|ves)|nails?|horseshoes?|hinges?|blades?))\b|(?:\b(?:not|never)|n['’]t)\s+(?:\w+\s+){0,2}(?:made|make|forged?|shown?|lit|brought)\b/i;
/** The sentence itself says no work, material, or fire was there. */
const DENIES_CRAFT = /\b(?:no|without|never an?|not an?)\s+(?:(?!one\b|doubt\b|word\b|sound\b)[\w-]+\s+){0,2}(?:work|forge|smithy|anvil|bellows|fire|coal|iron|steel|metal|piece|kni(?:fe|ves)|nails?|horseshoes?|hinges?|blades?)\b|\bnothing\s+(?:(?:was|were|had been|got)\s+(?:made|forged|shaped|finished|sold|shown)|came\s+of|to\s+(?:show|sell|inspect|look|see|judge|give|trade|mend|repair))\b|\b(?:made|forged|finished|showed|sold)\s+nothing\b|(?:\b(?:not|never)|n['’]t)\s+(?:\w+\s+){0,2}(?:made|make|forged?|shown?|lit|shaped|finished)\b/i;
/** Praise lands on the player. What the craft needs in general is advice, not a claim that work was seen. */
const ABOUT_PLAYER = /\byou(?:rs?|['’](?:ve|re|d))?\b/i;
const GENERAL_NEED = /\b(?:needs?|takes?|wants?|must|should|could|would|have to|you['’]ll)\b/i;
const CONDITIONAL = /\b(?:when|until|once|if|unless|bring|show me)\b/i;
const HANDLED_PRODUCT = /\b(?:turned|held(?!\s+out\s+(?:a|one|his|her|their)\s+(?:hand|palm))|showed|handled|laid|sold|hammered|forged|crafted|worked|made|offered)\b[\s\S]{0,40}?\b((?:iron|steel|metal|rough|simple|small|finished)\s+){0,2}(kni(?:fe|ves)|nails?|horseshoes?|hinges?|blades?)\b/i;
const FINISHED_WORK = /\b(?:laid(?:\s+\w+){0,3}\s+out\s+(?:the\s+)?(?:finished\s+)?(?:forge\s+)?work|finished forge work|finished work|what they had forged|forged steel|forged piece|work you showed)\b/i;
const WORK_DONE = /\b(?:laid|held(?!\s+out\s+(?:a|one|his|her|their)\s+(?:hand|palm))|showed|handled|inspected|assessed|displayed|turned(?:\s+\w+){0,6}\s+over|sold|bought|forged|crafted|made|repaired|finished|shone|judged)\b/i;
const MATERIAL = /\b(iron|steel|coal|metal)\b/i;
const REPAIR_DONE = /\b(?:after|since|with)\s+the repair\b|\bthe repair\s+(?:was\s+)?(?:held|took|finished|done|complete|good|clean|sound|worked)\b/i;

/** One statement at a time, so a denial in one half of a sentence never hides a claim in the other. */
function statementsOf(text: string): string[] {
  return text
    .split(/\s*[;—–]\s*|,?\s+(?:but|yet)\s+|,\s+(?:and|so|while|then)\s+|\s+and\s+(?=(?:did|could|would|was|were|had|said|he|she|they|it|I|you)\b|[A-Z][a-z])|(?<=[.!?])\s+/)
    .map((row) => row.trim())
    .filter(Boolean);
}

/** The last word in a sentence stands: a claim that a later part of it denies was never made. */
function claimsLeftStanding(sentence: string): string[] {
  const rows = statementsOf(sentence);
  const denied = rows.map((row) => DENIES_CRAFT.test(row)).lastIndexOf(true);
  return rows.slice(denied + 1);
}

/** `about` is the thing claimed. A claim runs from its verb to that thing, so a denial or an attempt between them counts. */
function affirms(statement: string, claim: RegExpMatchArray | null, narrated: boolean, about = ''): boolean {
  if (!claim) return false;
  const start = claim.index ?? 0;
  const verbEnd = start + claim[0].length;
  const lower = statement.toLowerCase();
  const thing = about && !lower.slice(0, verbEnd).includes(about) ? lower.indexOf(about, verbEnd) : -1;
  const end = thing < 0 ? verbEnd : thing + about.length;
  if (DENIED_BEFORE.test(statement.slice(0, end))) return false;
  if (!narrated) return true;
  return !DENIED_AFTER.test(statement.slice(end)) && !ATTEMPTED.test(statement.slice(0, end));
}

/**
 * Reject a draft that treats a missing object or a failed craft as real.
 * Denials, conditionals, and carried gear still pass. This check never edits the page.
 */
function carriesProduct(state: GameState, product: string): boolean {
  const want = product.toLowerCase().replace(/knives/g, 'knife');
  const held = heldItems(state);
  if (held.some((item) => namesMatch(item.name, want))) return true;
  // A carried sword may be called a blade. A knife is a different object.
  if (/\bblades?\b/.test(want)) return !/\bknife\b/.test(want) && held.some((item) => itemKinds(item).has('sword'));
  return /\bshields?\b/.test(want) && held.some((item) => itemKinds(item).has('shield'));
}

/** The raw material the action works on, when nothing carried is made of it. */
export function uncarriedMaterial(state: GameState, action: string): string {
  const material = (action ?? '').match(MATERIAL)?.[1]?.toLowerCase() ?? '';
  return material && !carriesProduct(state, material) ? material : '';
}

const IN_HAND = 'turned|held|raised|lifted|picked|hefted|gripped|balanced|weighed|carried|clutched|tilted|flipped|set|heated|hammered|worked|shaped|bent|beat';
const IN_HAND_STILL = 'turning|holding|raising|lifting|picking|hefting|gripping|balancing|weighing|carrying|clutching|tilting|flipping|setting|heating|hammering|working|shaping|bending|beating';
const RAW_OR_MADE = 'iron|steel|coal|metal|kni(?:fe|ves)|nails?|horseshoes?|hinges?|blades?|shields?';

/**
 * The player with a thing in hand that they do not carry: the raw material, or the finished piece.
 * A missing forge does not excuse it; only having none of it does.
 */
function handledUncarried(state: GameState, sentence: string): string | null {
  const pc = escaped((state.character?.name ?? '').trim().split(/\s+/)[0] ?? '');
  if (!pc) return null;
  const handled = sentence.match(new RegExp(
    `\\b${pc}\\s+(?:(?:(?!not\\b|never\\b)[a-z]+\\s+){0,2}?(?:${IN_HAND})|[^A-Z.;]*?(?:,|\\b(?:stood|sat|knelt|waited))\\s+(?:still\\s+)?(?:${IN_HAND_STILL}))\\s+(?:up\\s+|out\\s+)?(?:the|a|an|some|his|her|their)\\s+(?:(?!no\\b)[a-z]+\\s+){0,2}?(${RAW_OR_MADE})(?=[.,;:!?]|$|\\s+(?:over|up|down|in|into|on|onto|against|under|to|with|and|but|out|from|at|by|until|while|as)\\b)`,
  ));
  const thing = handled?.[1] ?? '';
  return !!thing && !carriesProduct(state, thing)
    && !/\bin (?:his|her|their) (?:mind|head|thoughts)\b/i.test(sentence)
    && !new RegExp(`\\b(?:no|without|any)\\s+(?:[\\w-]+\\s+){0,2}${thing}\\b`, 'i').test(sentence) ? thing : null;
}

/** The missing object, or the work never done, that a draft treats as real, by the name the draft gives it. */
export function contradictedObject(state: GameState, action: string, prose: string): string | null {
  const object = resolveObjectClaim(state, action);
  const work = workEventOf(state);
  const missingName = object.status === 'missing' ? object.name : work?.outcome === 'blocked' ? work.itemName : '';
  const noun = missingName.toLowerCase().replace(/knives/g, 'knife');
  const head = noun.split(/\s+/).pop() ?? noun;
  const crafted = state.craftAttempt?.succeeded === true && state.craftAttempt.source === 'craft';
  const craftedHeld = crafted && heldItems(state).some((item) => namesMatch(item.name, state.craftAttempt?.itemName ?? ''));
  // Handling what the player really carries, or empty hands, says nothing about the missing thing.
  const realThings = heldItems(state).map((item) => item.name).filter((name) => !missingName || !namesMatch(name, missingName)).map(escaped);
  const handledForReal = new RegExp(`\\b(?:turned|held|showed|handled|laid)\\s+(?:(?:out|up|over|down)\\s+)?(?:(?:the|a|an|his|her|their)\\s+)?(?:${['(?:empty|bare) hands', ...realThings].join('|')})\\b(?:\\s+(?:over|out|up|down))?`, 'gi');
  const material = !crafted && (!!missingName || !!uncarriedMaterial(state, action));
  const claimedInNarration = (row: string): string | null => {
    const statement = row.replace(handledForReal, 'had');
    const handled = statement.match(HANDLED_PRODUCT);
    const product = handled?.[0].match(CRAFT_PRODUCT)?.[0] ?? '';
    if (product && !/\bhinges of\b/i.test(statement) && !/\bblade of (?:his|her|their) knife\b/i.test(statement) && !carriesProduct(state, product) && affirms(statement, handled, true)) return product;
    if (!craftedHeld && affirms(statement, statement.match(FINISHED_WORK), true)) return missingName || 'finished work';
    if (!missingName) return null;
    const lower = statement.toLowerCase();
    const namesIt = lower.includes(head) || /\b(?:forge work|displayed work|finished work)\b/i.test(statement);
    return (namesIt && affirms(statement, statement.match(WORK_DONE), true, head)) || affirms(statement, statement.match(REPAIR_DONE), true) ? missingName : null;
  };
  for (const sentence of splitProseSentences(prose ?? '')) {
    if (CONDITIONAL.test(sentence)) continue;
    const narrated = sentence.replace(/["“][^"”]*["”]/g, ' ');
    const inHand = material ? handledUncarried(state, narrated) : null;
    if (inHand) return inHand;
    const claimed = claimsLeftStanding(narrated).map(claimedInNarration).find(Boolean);
    if (claimed) return claimed;
    if (crafted && object.status !== 'missing') continue;
    const praised = [...sentence.matchAll(/["“]([^"”]+)["”]/g)].some((row) => {
      const said = row[1] ?? '';
      const deniesWork = SAYS_NO_WORK.test(said);
      return statementsOf(said).some((statement) =>
        affirms(statement, statement.match(PRAISES_WORK), false)
        || (!deniesWork && ABOUT_PLAYER.test(statement) && !GENERAL_NEED.test(statement) && affirms(statement, statement.match(PRAISES_SMITH), false)));
    });
    if (praised) return missingName || 'finished work';
  }
  return null;
}

export function draftContradictsSettledObjects(state: GameState, action: string, prose: string): boolean {
  return contradictedObject(state, action, prose) !== null;
}

/** The rewrite reason for a draft that treats a missing thing as real. It names the thing, so the writer knows what to take out. */
export function missingObjectIssue(state: GameState, action: string, prose: string): string | null {
  const name = contradictedObject(state, action, prose);
  if (!name) return null;
  const who = (state.character?.name ?? '').trim() || 'The player';
  return `The draft treats "${name}" as real. ${who} does not have "${name}", and none was made or repaired. Take it out of the scene.`;
}

const STOWED_IN = String.raw`\s+(?:(?:in|into|inside|under|beneath|to)\s+(?:his|her|their|the)\s+(?:[a-z]+\s+)?(?:pack|bag|satchel|coat|cloak|jacket|pocket|pouch|belt|sleeve|shirt|tunic)|out\s+of\s+sight)`;
const NOT_HAPPENING = /\b(?:not|never|no|nothing|without|almost|nearly|tried to|failed to|could|would|should|might|if|unless|until|as if|as though)\b|n['’]t\b/i;

/**
 * The page moves a thing in or out of the player's bag, and the ledger did not: "tucked the goblet into their coat",
 * "picked up a jerkin", "the jerkin was gone", or a carried thing in someone else's hands.
 */
export function bagIssue(state: GameState, prose: string, gained: readonly string[]): string | null {
  const who = (state.character?.name ?? '').trim();
  const first = who.split(/\s+/)[0] ?? '';
  if (!first) return null;
  const pc = escaped(first);
  const held = heldItems(state).map((item) => item.name);
  const holds = (thing: string) => held.find((name) => namesMatch(name, thing) || name.toLowerCase().split(/\s+/).pop() === thing.toLowerCase().split(/\s+/).pop());
  const got = (thing: string) => gained.some((name) => namesMatch(name, thing));
  const thingWords = String.raw`((?:[a-z][\w'’-]*\s+){0,2}?[a-z][\w'’-]*)`;
  const stowed = new RegExp(`\\b${pc}\\b[^.;!?]*?\\b(?:tucked|slipped|stuffed|stowed|packed|put|pushed|shoved|slid)\\s+(?:the|an?)\\s+${thingWords}${STOWED_IN}`, 'i');
  const pickedUp = new RegExp(`\\b${pc}\\b[^.;!?]*?\\b(?:picked\\s+up|pocketed|scooped\\s+up|took\\s+up)\\s+an?\\s+${thingWords}(?=[.,;!?]|\\s+(?:and|from|off|that|which|by|at|in|on|out)\\b|$)`, 'i');
  for (const sentence of splitProseSentences(prose ?? '')) {
    const told = sentence.replace(/["“][^"”]*["”]/g, ' ');
    if (NOT_HAPPENING.test(told)) continue;
    const stow = told.match(stowed)?.[1];
    if (stow && !holds(stow) && !got(stow)) return `The draft puts "${stow}" in ${who}'s keeping. The bag did not change this turn. Leave it where it is.`;
    const pick = told.match(pickedUp)?.[1];
    if (pick && holds(pick) && !got(pick)) return `The draft gives ${who} another "${pick}". The bag did not change this turn.`;
    for (const name of held) {
      const thing = escaped(name);
      const gone = new RegExp(`\\b(?:the|${pc}['’]s|his|her|their)\\s+${thing}\\b\\s+(?:was|were|had)\\s+(?:gone|missing|vanished|disappeared|been\\s+(?:taken|stolen|lost))\\b`, 'i');
      const elsewhere = new RegExp(`\\b(?!${pc}\\b)[A-Z][\\w'’-]+\\s+(?:[a-z]+\\s+)?(?:turned|turning|held|holding|pocketed|weighed|weighing)\\s+(?:over\\s+)?${pc}['’]s\\s+${thing}\\b`);
      if (gone.test(told) || elsewhere.test(told)) return `${who} still carries the ${name}. The draft puts it somewhere else.`;
    }
  }
  return null;
}

/**
 * Kept for older callers. Publication no longer uses this as an editing authority.
 * A page is flagged only when it contradicts a settled missing object or failed craft.
 */
export function proseClaimsUngroundedWork(state: GameState, action: string, prose: string): boolean {
  return draftContradictsSettledObjects(state, action, prose);
}
