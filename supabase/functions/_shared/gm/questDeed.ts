/**
 * What a quest step asks the player to do, read from the step's own leading verb, and whether a line does it.
 * A look, a question or an act on something else never stands in for the deed.
 */

type Deed = {
  /** The step's wording. */
  step: RegExp;
  /** The act that performs it. Null: no typed line does; only what the engine records (a won fight, an arrival). */
  act: RegExp | null;
  /** The act must be done to what the step names: its thing, or one of these words for it. */
  thing?: RegExp;
};

/** One bundle has many names: the step says package, the player says parcel. */
const LOAD = /\b(?:packages?|parcels?|bundles?|deliver(?:y|ies)|consignments?|goods|cargo|caches?|it|them)\b/i;
const FINDINGS = /\b(?:proof|evidence|findings?|learn(?:ed|t)|found|discovered|saw|seen)\b/i;
const HANDS_OVER = /\b(?:hand(?:s|ed|ing)?|giv(?:e|es|ing)|gave|deliver(?:s|ed|ing)?|return(?:s|ed|ing)?|bring(?:s|ing)?|brought|present(?:s|ed|ing)?|pass(?:es|ed|ing)?|drop(?:s|ped|ping)?|leav(?:e|es|ing))\b/i;
const HEARS = /\b(?:ask|talk|speak|tell|listen|hear)(?:s|ed|ing)?\b/i;

/** First match wins. A step no row knows is an ordinary find or meeting. */
const DEEDS: readonly Deed[] = [
  { step: /^enter\b/i, act: /\benter(?:s|ed|ing)?\b|\b(?:go|walk|step|head|climb|pass|march)(?:s|es|ed|ing)?\s+(?:back\s+)?(?:in|into|inside|through)\b/i },
  { step: /\b(?:defeat|kill|slay|warden|boss)\b/i, act: /\b(?:attack|fight|defeat|strike|kill|slay)(?:s|ed|ing)?\b/i },
  { step: /^(?:confront|face|challenge)\b/i, act: /\b(?:confront|challeng|fac|attack|fight|strik|defeat|kill|slay|stop)(?:e|s|es|ed|ing)?\b/i },
  { step: /\bsurvive\b/i, act: null },
  { step: /\b(?:exit|register)\b/i, act: /\b(?:exit|leave|register)(?:s|ed|ing)?\b/i },
  { step: /\b(?:switch|swap|goblet|distract)\b/i, act: /\b(?:switch|swap|distract|exchang|replac)(?:e|s|es|ed|ped|ing|ping)?\b/i },
  { step: /\bproof\b/i, act: new RegExp(`${HANDS_OVER.source}|\\bshow(?:s|ed|ing)?\\b`, 'i'), thing: FINDINGS },
  { step: /\bstudy the signs\b/i, act: /\b(?:study|studies|examin|search|inspect)(?:e|es|ed|ing)?\b/i, thing: /\b(?:signs?|fords?|tracks?|marks?|traces?|clues?)\b/i },
  { step: /\b(?:hear .+ concern|what was taken)\b/i, act: HEARS },
  { step: /^(?:take|collect|receive|accept|get|fetch|pick up)\b.+\bfrom\b/i, act: /\b(?:take|collect|receive|accept|get|fetch|pick(?:s|ed)?\s+up)(?:s|d|ing)?\b|\bask(?:s|ed|ing)?\b.+\bfor\b/i, thing: LOAD },
  { step: /^carry\b.+\bpast\b/i, act: null },
  { step: /^(?:hand|give|deliver|return)\b.+\b(?:to|at|over)\b/i, act: HANDS_OVER, thing: LOAD },
  { step: /^report\b/i, act: /\b(?:report|inform|explain|describ|tell|told|share|relay|recount)(?:e|s|es|d|ed|ing)?\b|\b(?:talk|speak)(?:s|ing)?\s+(?:to|with)\b|\blet\b.+\bknow\b/i },
];

const ASKS = /\b(?:ask|read|look)(?:s|ed|ing)?\b/i;
/** The question that follows an act is not the act, and does not undo it. */
const beforeAsking = (act: string) => act.replace(/\b(?:ask|read|look)\b.*$/i, '');

const deedOf = (description: string) => DEEDS.find((row) => row.step.test((description ?? '').trim()));

const SMALL = new Set(['with', 'from', 'that', 'this', 'them', 'they', 'there', 'their', 'where', 'what', 'when', 'over', 'into', 'past', 'back', 'about', 'before', 'after', 'your', 'have', 'some', 'here']);
const contentWords = (text: string) =>
  ((text ?? '').toLowerCase().match(/[a-z][a-z'’-]{3,}/g) ?? []).map((w) => w.replace(/['’]s$/, '').replace(/s$/, '')).filter((w) => !SMALL.has(w));

/** The two texts name something in common. */
export function sharesSubject(a: string, b: string): boolean {
  const words = new Set(contentWords(b));
  return contentWords(a).some((w) => words.has(w));
}

/** Combat, exit, delivery and other physical deeds do not tick on a look, a panel read, or an ask. */
export function questStepNeedsDeed(description: string): boolean {
  return !!deedOf(description);
}

export function isEnterStep(description: string): boolean {
  return /^enter\b/i.test((description ?? '').trim());
}

export function isCarryStep(description: string): boolean {
  return /^carry\b.+\bpast\b/i.test((description ?? '').trim());
}

/** The action that actually performs this deed, on the thing the step names. */
export function deedActionSatisfied(description: string, action: string): boolean {
  const step = (description ?? '').trim();
  const deed = deedOf(step);
  if (!deed?.act) return false;
  const act = action ?? '';
  const spoken = deed.act === HEARS || /^report\b/i.test(step) || /\bfrom\b/i.test(step);
  const doing = spoken ? act : beforeAsking(act);
  if (!deed.act.test(doing)) return false;
  if (deed.act === HEARS) return !/\blook(?:ed)? back\b/i.test(act);
  const object = step.replace(/^\S+\s+/, '');
  if (deed.thing) return deed.thing.test(act) || sharesSubject(object.replace(/\b(?:from|to|at)\b.*$/i, ''), act);
  if (isEnterStep(step)) return !ASKS.test(act) && (sharesSubject(object, act) || !/\b(?:enter|into|inside|through)\s+(?:the\s+|a\s+|an\s+)?\w/i.test(act));
  return true;
}

const LEAD_TOPIC = /\b(?:lead|job|work|task|quest|errand|trouble|problem|help|concern|matter|happened|wrong|more|it|this|that|taken|stolen|missing|proof)\b/i;

/** The line asks after something this step has nothing to do with ("about shelter", "where the gate leads"). */
export function asksAboutSomethingElse(action: string, about: readonly (string | null | undefined)[]): boolean {
  const topic = (action ?? '').match(/\b(?:about|regarding|concerning|whether|where|when|why|how|if)\s+(.+)$/i)?.[1] ?? '';
  if (!topic || LEAD_TOPIC.test(topic)) return false;
  return !about.some((text) => !!text && sharesSubject(topic, text));
}
