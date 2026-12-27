/**
 * Claimed work is an attempted premise. Inspection needs an identified object
 * whose provenance is on the craft or inventory record.
 */
import { splitProseSentences } from './proseSentences.ts';
import type { GameState } from './types.ts';

export type ClaimedWork = {
  claimed: boolean;
  available: boolean;
  objectName: string;
  reason: string;
};

const CLAIM =
  /\b(?:inspect|assess|examine|praise|show(?:ed|ing)?)\b[\s\S]{0,48}\b(?:(?:finished |forge |crafted )?work|what I (?:made|forged)|forged)\b|\b(?:finished (?:forge )?work|forge work|what I (?:made|forged)|laid out the (?:finished )?work)\b/i;

/** The things a smith makes. Every craft rule reads this one list. */
const WORK =
  '(?:(?:finished|forged|crafted|forge|smith(?:ing)?|metal) ?work|workmanship|handiwork|nails?|horseshoes?|hinges?|blades?|kni(?:fe|ves)|steel)';

/** A smith's product named by its metal. Plain "blade" or "knife" can be the player's own gear. */
const PRODUCT = '(?:iron|steel|metal)\\s+(?:[\\w-]+\\s+)?(?:nails?|horseshoes?|hinges?|blades?|kni(?:fe|ves))';
const HANDLED = '\\b(?:laid|held|showed|handled|inspected|assessed|turned over)\\b';

/** Denied, missing, conditional, or asked-for work is not asserted. The span comes off before any rule reads the sentence. */
const NOT_ASSERTED = [
  /\b(?:no|not|never|none|nothing|nobody|cannot|without|unable|nor|\w+n['’]t)\b[^.!?;—]{0,48}\b(?:forged?|crafted|finished|completed|made?|make|laid out|held out|showed|anvil|nails?|horseshoes?|blades?|knife|work|fire|heat|flame|fuel)\b/gi,
  /\b(?:when|until|once|if|unless|bring|show me|where|asked|wanted|hoped|tried)\b[^.!?;,—]*/gi,
];

const WORK_OR_SKILL = new RegExp(`\\b(?:${WORK}|work|forge|iron|hands|skill|feel|touch|craft)\\b`, 'i');
const SPEAKS_OF_IT = /\b(?:you|your|it|this|that|these|those)\b/i;
/** The speaker says the work is not there. One such line answers the whole quote. */
const DENIES_WORK = /\b(?:no|not|never|nothing|without|\w+n['’]t)\b[^.!?;,—]{0,32}\b(?:work|forged?|made|make|anvil|fire|iron|blades?|nails?|here)\b|\b(?:empty|bare)\b/i;
/** The speaker does something with the thing shown: "I'd pass it on". Refusing, waiting, or a figure of speech does not count. */
const TAKES_IT_UP = /\bI\b(?:(?!\b(?:not|never|no|nothing|\w+n['’]t|say|said|heard|when|until|once|if|unless)\b)[^.!?;,—]){0,40}\b(?:it|this|these|those)\b(?![^.!?]*\b(?:when|until|once|if|unless)\b)/i;
/** Narration that puts the presented thing in the scene: "the displayed work", "turning it in her hands". */
const PUT_IN_SCENE = /(?<!\bto )\b(?:the|that|this|your|their|\w+['’]s)\s+(?:\w+\s+)?work\b|\b(?:it|this|these|them)\b[^.!?,]{0,16}\bin (?:his|her|their|both|your) hands?\b/i;

const UNPROMPTED_PRAISE =
  /\b(?:clean work|fine work|clean shape|steady hands?|swing (?:of )?the hammer|swing a hammer|hot metal|hinge is seated|joins hold|got the touch|decent job|hammer it|vouch for that steel|serviceable blade|clean nail)\b/i;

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

/** A metal product on the page that the player does not carry. The player's own weapon may be "the iron blade". */
function carries(state: GameState, product: string): boolean {
  const noun = product.match(/kni(?:fe|ves)|nail|horseshoe|hinge/i)?.[0].toLowerCase().replace('knives', 'knife');
  return (state.inventory ?? []).some((item) => (noun ? item.name.toLowerCase().includes(noun) : item.itemType === 'weapon'));
}

function assertedText(sentence: string): string {
  return NOT_ASSERTED.reduce((text, span) => text.replace(span, ' '), sentence.replace(/\s+/g, ' '));
}

/**
 * The page may not treat unrecorded work as real.
 * Any turn: the player is said to have made or displayed smith work, or is praised for it.
 * A turn that presents unrecorded work, or fails to make it: the page accepts the premise when narration puts the thing
 * in the scene, or a spoken line judges it or the player's skill without denying it.
 */
export function proseClaimsUngroundedWork(state: GameState, action: string, prose: string): boolean {
  if (craftRecordHoldsWork(state)) return false;
  const claim = resolveClaimedWork(state, action);
  const presented = (claim.claimed && !claim.available) || state.completedEvent?.settledTurn?.craft?.succeeded === false;
  const pc = (state.character?.name ?? 'Jax').trim().split(/\s+/)[0]!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const player = `(?:${pc}|you|they|he|she|I)(?:['’](?:d|ve)| had| have)?`;
  const made = new RegExp(`\\b${player}\\s+(?:\\w+\\s+)?(?:(?:forged(?! ahead| on)|crafted|smithed)\\b|(?:made|finished|completed|shaped|hammered|worked)(?:\\s+(?!and\\b|then\\b|with\\b)[\\w'’-]+){0,4}\\s+${WORK}\\b)`, 'i');
  const displayed = new RegExp(`${HANDLED}[^.!?]{0,48}\\b(?:(?:finished|forged|crafted|forge|smith(?:ing)?) ?work|forged(?! ahead| on))\\b|\\blaid (?:out )?(?:the|his|her|their|your) work\\b`, 'i');
  const product = new RegExp(`(?:${HANDLED}(?:\\s+[\\w'’-]+){0,3}\\s+|\\bturned\\b(?=[^.!?]*${PRODUCT}\\s+over\\b)[^.!?]*?)(${PRODUCT})\\b`, 'i');
  return splitProseSentences(prose ?? '').some((sentence) => {
    const text = assertedText(sentence);
    if (UNPROMPTED_PRAISE.test(text) || made.test(text) || displayed.test(text)) return true;
    const handled = text.match(product)?.[1];
    if (handled && !carries(state, handled)) return true;
    if (!presented) return false;
    const narrated = text.replace(/["“][^"”]*["”]/g, ' ');
    if (PUT_IN_SCENE.test(narrated) && !DENIES_WORK.test(narrated)) return true;
    return [...sentence.matchAll(/["“]([^"”]+)["”]/g)].some((row) => {
      const said = row[1] ?? '';
      if (DENIES_WORK.test(said)) return false;
      return TAKES_IT_UP.test(said) || (SPEAKS_OF_IT.test(said) && WORK_OR_SKILL.test(assertedText(said)));
    });
  });
}
