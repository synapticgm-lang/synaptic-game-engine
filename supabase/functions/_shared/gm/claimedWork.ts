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

/** Denied, missing, conditional, or asked-for work is not asserted. The span comes off before any rule reads the sentence. */
const NOT_ASSERTED = [
  /\b(?:no|not|never|none|nothing|nobody|cannot|without|unable|nor|\w+n['’]t)\b[^.!?;—]{0,48}\b(?:forged?|crafted|finished|completed|made?|make|laid out|held out|showed|anvil|nails?|horseshoes?|blades?|knife|work|fire|heat|flame|fuel)\b/gi,
  /\b(?:when|until|once|if|unless|bring|show me|where)\b[^.!?;,—]*/gi,
];

const WORK_OR_SKILL = new RegExp(`\\b(?:${WORK}|work|forge|hands|skill|feel|touch|craft)\\b`, 'i');
const SPEAKS_OF_IT = /\b(?:you|your|it|this|that|these|those)\b/i;
/** The speaker says the work is not there. One such line answers the whole quote. */
const DENIES_WORK = /\b(?:no|not|never|nothing|without|\w+n['’]t)\b[^.!?;,—]{0,32}\b(?:work|forged?|made|make|anvil|fire|blades?|nails?|here)\b|\bempty\b/i;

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

function assertedText(sentence: string): string {
  return NOT_ASSERTED.reduce((text, span) => text.replace(span, ' '), sentence.replace(/\s+/g, ' '));
}

/**
 * The page may not treat unrecorded work as real.
 * Any turn: the player is said to have made or displayed smith work, or is praised for it.
 * A turn that presents unrecorded work: a spoken line about the player's work or skill accepts the premise unless it denies it.
 */
export function proseClaimsUngroundedWork(state: GameState, action: string, prose: string): boolean {
  if (craftRecordHoldsWork(state)) return false;
  const claim = resolveClaimedWork(state, action);
  const presented = claim.claimed && !claim.available;
  const pc = (state.character?.name ?? 'Jax').trim().split(/\s+/)[0]!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const player = `(?:${pc}|you|they|he|she|I)(?:['’](?:d|ve)| had| have)?`;
  const made = new RegExp(`\\b${player}\\s+(?:\\w+\\s+)?(?:(?:forged(?! ahead| on)|crafted|smithed)\\b|(?:made|finished|completed|shaped|hammered|worked)(?:\\s+(?!and\\b|then\\b|with\\b)[\\w'’-]+){0,4}\\s+${WORK}\\b)`, 'i');
  const displayed = /\b(?:laid|held|showed|handled|inspected|assessed|turned over)\b[^.!?]{0,48}\b(?:(?:finished|forged|crafted|forge|smith(?:ing)?) ?work|forged(?! ahead| on))\b|\blaid (?:out )?(?:the|his|her|their|your) work\b/i;
  return splitProseSentences(prose ?? '').some((sentence) => {
    const text = assertedText(sentence);
    if (UNPROMPTED_PRAISE.test(text) || made.test(text) || displayed.test(text)) return true;
    if (!presented) return false;
    return [...sentence.matchAll(/["“]([^"”]+)["”]/g)].some((row) => {
      const said = row[1] ?? '';
      return SPEAKS_OF_IT.test(said) && WORK_OR_SKILL.test(said) && !DENIES_WORK.test(said) && WORK_OR_SKILL.test(assertedText(said));
    });
  });
}
