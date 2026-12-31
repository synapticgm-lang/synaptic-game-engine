import type { GameState } from './types.ts';
import { filterKidModeText } from './kidModeSafety.ts';
import {
  findUnsupportedItemClaims,
  findUngroundedNamedClaims,
  referencesAbsentCompanion,
  fallbackSuggestionForState,
} from './suggestionValidation.ts';
import { isSystemStatusChip } from './systemHousing.ts';
import { isAggregatePersonToken, isCrowdFillerToken } from './chromeAuthority.ts';
import { openingCastLabel } from './openingEstablishment.ts';
import { presentNpcRecords } from './npcRecords.ts';
import { isJourneyUnderway } from './travelJourney.ts';
import { splitProseSentences } from './proseSentences.ts';
import { livingHostileRoster } from './hostileRoster.ts';
import { resolveCarriedConsumable, resolveCarriedItem } from './itemResolver.ts';
import { SEEK_VERB, opensByTravelling, soughtPhrase, typedDestination } from './placeSeek.ts';
import { hubsForBibleId } from './outdoorHubs.ts';

/** Local copy so the edge intent parser does not pull the ability-point module graph. */
function looksLikeStatSpendLine(input: string): boolean {
  const t = (input ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return false;
  if (/^stat:/i.test(t) || /^(?:label:)?\+\d+\s+[a-z]+$/i.test(t)) return true;
  if (/^let the system choose$/i.test(t) || /\blet the system (?:choose|pick|decide|spend)\b/i.test(t)) return true;
  const ability = /\b(?:constitution|strength|dexterity|intelligence|wisdom|charisma|con|str|dex|int|wis|cha)\b/i;
  const spend = /\b(?:raise|put|add|spend|assign|allocate|increase|boost|invest|pump|level up|use|apply|commit|choose|pick)\b/i;
  if (/\b(?:stat\s+points?|unspent)\b/i.test(t) && (spend.test(t) || ability.test(t))) return true;
  return spend.test(t) && ability.test(t);
}

/**
 * Deleted injection (2026-08-30W). Was `groundPlayerAction` for attack/flee
 * with no threat. Must never appear on the bubble, in GM playerAction, or in prose.
 */
export const CANNED_SAFER_SCENE_LINE =
  'I scan for any hostile threat before committing — if none is present, I stay alert and choose a safer scene action.';

export function isSaferSceneLeak(text: string): boolean {
  const t = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return false;
  if (t.includes(CANNED_SAFER_SCENE_LINE)) return true;
  return (
    /\bchoose a safer scene action\b/i.test(t)
    || /\bif none is present\b/i.test(t)
    || /\bscan\b[\s\S]{0,80}\bbefore committing\b/i.test(t)
    || /\bstay alert and choose a safer\b/i.test(t)
  );
}

export type IntentKind =
  | 'observe'
  | 'move'
  | 'talk'
  | 'attack'
  | 'use_item'
  | 'cast'
  | 'rest'
  | 'search'
  | 'flee'
  | 'refuse'
  | 'other';

export interface PlayerIntent {
  kind: IntentKind;
  label: string;
  targets: string[];
  itemName?: string;
  /** The act's target is the actor's own body (Order S): the engine settles it as a self cause, never a death. */
  targetsSelf?: boolean;
}

/** The act aimed at its actor, any person: a harm verb whose object is the actor ("cast Cure Wounds on myself" has none). */
const SELF_AIMED =
  /\b(?:turn|aim|drive|plunge|fall)(?:s|ed|ing)?\b[^.!?]{0,30}\b(?:on|at|into|against|upon)\s+(?:my|your|him|her|them)sel(?:f|ves)\b|\b(?:kill|stab|cut|hang|drown|burn|poison|shoot|slash|impale|end)(?:s|ed|ing)?\s+(?:my|your|him|her|them)sel(?:f|ves)\b(?!\s+(?:free|loose|off|out|down))|\blets?\s+(?:it|the\s+(?:fire|flames?|water|sea|river|fall|cold|dark|blade))\s+(?:take|have|claim|consume|kill|end)\s+(?:me|you|him|her|them)\b|\b(?:open|slit|cut)(?:s|ting)?\s+(?:my|your|his|her|their)\s+(?:own\s+)?(?:wrists?|throat|veins)\b|\bfall(?:s|ing)?\s+on\s+(?:my|your|his|her|their)\s+(?:own\s+)?(?:sword|blade|spear|dagger|knife)\b|\bso\s+(?:that\s+)?(?:it\s+all|everything)\s+ends\b/i;

export function aimsAtSelf(text: string): boolean {
  return SELF_AIMED.test(text ?? '');
}

export interface GroundedPlayerAction {
  /** Text to send to the GM (may be soft-rewritten). */
  text: string;
  intent: PlayerIntent;
  rewritten: boolean;
  notes: string[];
}

/**
 * Visible player bubble. Typed/spoken words stay, any mode, opening or later.
 * Kid Mode may mask slurs / sex / gore. No safer-scene, stance, flee, or repair template.
 */
export function playerVisibleActionText(
  typed: string,
  contentMode?: string | null
): string {
  const trimmed = (typed ?? '').replace(/\s+/g, ' ').trim();
  if (!trimmed) return trimmed;
  if (contentMode === 'kid') return filterKidModeText(trimmed);
  return trimmed;
}

/** Log line + optional GM-grounded text. Bubble is never the grounded rewrite. */
export function resolvePlayerActionLines(
  typed: string,
  state: GameState,
  storyProse = '',
  contentMode?: string | null
): { displayText: string; gmText: string; intent: PlayerIntent; rewritten: boolean; notes: string[] } {
  const displayText = playerVisibleActionText(typed, contentMode);
  const grounded = groundPlayerAction(displayText, state, storyProse);
  const gmText = gmFacingPlayerAction(displayText, grounded);
  return {
    displayText,
    gmText,
    intent: grounded.intent,
    rewritten: grounded.rewritten && gmText !== displayText,
    notes: grounded.notes,
  };
}

/** GM playerAction: typed words, never the safer-scene template or inspect→speech rewrite. */
export function gmFacingPlayerAction(typed: string, grounded: GroundedPlayerAction): string {
  const display = (typed ?? '').replace(/\s+/g, ' ').trim();
  if (!display) return grounded.text;
  if (isSaferSceneLeak(grounded.text) || isSaferSceneLeak(display)) return display;
  // T10T — never feed the "does not exist here" soft-reframe when the player asked/spoke.
  if (playerTypedDialogue(display) || TALK_VERB.test(display)) return display;
  if (/\bI address\b/i.test(grounded.text)) return display;
  if (/\binstead of assuming\b/i.test(grounded.text)) return display;
  return grounded.text;
}

/** Quotes or say/ask/talk — not scan/inspect/flee/leave. */
export function playerTypedDialogue(action: string): boolean {
  const t = (action ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return false;
  if (/^["'“]/.test(t)) return true;
  if (/\b(say|said|ask|tell|speak|talk|shout|yell|whisper|call out)\b/i.test(t)) return true;
  return isSpeechOrProtest(t);
}

/** Words that make a line talk: one family for the intent parse and the event packet's verb. */
export const TALK_VERB = /\b(ask|tell|speak|talk|shout|yell|call out|persuade|intimidate|negotiate|greet)\b/i;

/** The observe rule that is a Wait: the PC holds still, so nothing is looked over or found. */
export const WAIT_INTENT_LABEL = 'Wait';

const RULES: { kind: IntentKind; re: RegExp; label: string }[] = [
  // T10AB — bare "escape" matched "cut off Silas's escape" as player flee; require PC flee verbs.
  { kind: 'flee', re: /\b(flee|run away|retreat|back away)\b|\bi\s+escape\b|\bescape\s+(?:the|from|to|into)\b/i, label: 'Flee / disengage' },
  {
    kind: 'refuse',
    re: /\b(i\s+refuse|i\s+won'?t|didn'?t\s+agree|don'?t\s+agree|not\s+agreeing|i\s+didn'?t\s+(?:sign|ask|want)|no\s+thanks|i\s+decline)\b/i,
    label: 'Refuse / protest',
  },
  // Practice / gear tests before attack so "practice swings" is not treated as combat.
  { kind: 'observe', re: /\b(practice|test\s+(?:the\s+)?[\w'-]+(?:\s+[\w'-]+){0,3}\s+balance|a\s+few\s+swings|warm[- ]?up)\b/i, label: 'Practice' },
  { kind: 'attack', re: /\b(attack|strike|slash|stab|shoot|fight|hit|melee|cast fireball|swing\s+(?:at|toward|towards)|grapple|shove|punch|wrestle|brawl|fistfight|unarmed)\b/i, label: 'Attack' },
  { kind: 'cast', re: /\b(cast|channel|invoke|spell)\b/i, label: 'Cast / magic' },
  { kind: 'use_item', re: /\b(use|drink|quaff|swallow|gulp|uncork|eat|equip|wield|throw|deploy|attune)\b/i, label: 'Use item' },
  { kind: 'talk', re: TALK_VERB, label: 'Talk' },
  { kind: 'search', re: /\b(search|loot|rummage|investig\w*|open chest|pick lock)\b/i, label: 'Search / interact' },
  // T10AB — "Read <person>" is Wisdom (Insight); document/search "read the page" stays search/observe below.
  { kind: 'observe', re: /\bread\s+[A-Z]/i, label: 'Insight' },
  { kind: 'observe', re: /\b(observ\w*|scan|listen|look|study|inspect|watch|assess|examin\w*|check(?:s|ed|ing)?\s+(?:myself|my(?:self)?|wounds|injuries))\b/i, label: 'Observe' },
  // Brief 20 — travel / wait are plain action ids (move / observe), not free-text "other".
  // Wait only: bare "hold" must not steal "hold the door" / "hold him" into observe.
  { kind: 'move', re: /\b(go|move|walk|travel|sneak|climb|enter|leave|head|approach|edge toward|push deeper|go deeper|press deeper)\b/i, label: 'Move' },
  { kind: 'observe', re: /\b(wait|pause|stand\s+still)\b/i, label: WAIT_INTENT_LABEL },
  { kind: 'rest', re: /\b(rest|sleep|camp|recover|bandage)\b/i, label: 'Rest' },
];

/** Player wants a nearby person to answer — not a narrator lecture. */
export function isAskNearbyPerson(action: string): boolean {
  return (
    /\b(ask|tell|speak(?:\s+to)?|talk(?:\s+to)?|shout|yell|call out)\b[\s\S]{0,80}\b(some\s*one|somebody|anyone|anybody|everyone|every\s+one|else|person|people|stranger|near(?:by)?|them)\b/i.test(
      action
    )
    || /\b(shout|yell|call out)\b/i.test(action)
    || /\b(ask|see)\s+if\s+(?:they|someone|some\s+one|anybody|anyone|everyone)\b/i.test(action)
    || /\bif they see\b/i.test(action)
  );
}

const LOOK_OR_PHYSICAL =
  /\b(look around|look towards?|look at|look for|scout|search|inspect|scan|examin|assess|watch|study|enter|sneak|attack|strike|hit|swing|go to|walk to|walk away|head to|approach|circle|survey|flee|run away|retreat|escape|back away|leave|travel|walk|rest|recover|drink|heal|repair|mend|sharpen|check myself|check my|what'?s?\s+(?:is\s+)?around|around me|surroundings|push deeper|go deeper|press deeper)\b/i;

const SPEECH_OR_PROTEST =
  /\b(who'?s in charge|who is in charge|didn'?t agree|don'?t agree|are you joking|are you (?:serious|kidding)|i didn'?t (?:sign(?:\s+up)?|ask for|agree)|not agreeing|good luck\b|who'?s responsible|who (?:runs|controls) this|this is (?:a joke|ridiculous)|i didn'?t (?:ask|want) (?:for )?this|bend the knee|why should i|not much use|what(?:'s| is) (?:in )?it for me|don'?t (?:tell me|order me|make me)|who (?:are you|do you think)|i(?:'| a)?m not (?:your|here to)|i just (?:bend|kneel|obey|agree))\b/i;

/** Room exits / windows / layout — observe, never dialogue. */
const ROOM_LAYOUT_ASK =
  /\b(?:is there|are there|any other|other)\b[\s\S]{0,40}\b(?:doors?|doorways?|windows?|exits?|crawlspaces?|corridors?|hallways?|passages?)\b|\b(?:doors?|doorways?|windows?)\b[\s\S]{0,20}\bor\b[\s\S]{0,20}\b(?:doors?|doorways?|windows?)\b|\b(?:doorways?|windows?|exits?)\b[\s\S]{0,30}\bin (?:the |this )?room\b/i;

/** Look / layout questions about the current room — Perception, not Talk. */
export function isRoomLayoutExploreAsk(action: string): boolean {
  const t = action.replace(/\s+/g, ' ').trim();
  if (!t) return false;
  if (ROOM_LAYOUT_ASK.test(t)) return true;
  if (
    /\b(door|doors|doorway|doorways|window|windows|exit|exits|crawlspace|corridor|hallway)\b/i.test(t)
    && /\b(is there|are there|any other|other|in (?:the |this )?room|around)\b/i.test(t)
  ) {
    return true;
  }
  return false;
}

/**
 * Joke, objection, refusal, or "who's in charge" — dialogue, not a physical action.
 * Look-around / scout / enter still wins when mixed into the same line.
 */
export function isSpeechOrProtest(action: string): boolean {
  const t = action.replace(/\s+/g, ' ').trim();
  if (!t) return false;
  // A question or protest stays talk even when a noun like "the watch" matches a look verb.
  if (/\?/.test(t) && !isRoomLayoutExploreAsk(t)) return true;
  if (LOOK_OR_PHYSICAL.test(t) || looksLikeStatSpendLine(t)) return false;
  if (isRoomLayoutExploreAsk(t)) return false;
  // A haggle or purchase is a commercial act. The broad "I …" heuristic must not tag it as talk.
  if (/\b(?:haggle|barter|bargain|buy|sell|purchase)\b/i.test(t) && !TALK_VERB.test(t)) return false;
  if (SPEECH_OR_PROTEST.test(t)) return true;
  // Brief 20 — bare "wait" / "wait and watch" is observe, not speech; only "Wait, …" interjections stay talk.
  if (/^(?:who|what|why|how|where|hey|excuse me)\b/i.test(t)) return true;
  if (/^wait[,!]/i.test(t)) return true;
  if (
    /^(i (?:don't|dont|do not|think|feel|hate|like|trust|won't|will not)|ugh|wow|yeah|no way)\b/i.test(t)
    && t.split(/\s+/).length <= 24
  ) {
    return true;
  }
  if (
    !/\b(search|loot|attack|strike|hit|run|walk|go|enter|grab|draw|swing|look around|scan|inspect|flee|leave|retreat|escape|travel|rest|recover|drink|heal|repair|mend|sharpen|check myself|check what|look back|point me|push|deeper)\b/i.test(t)
    && (/\b(i|i'm|i'd|we|you can'?t|not if|not much)\b/i.test(t) || /^["'“]/.test(t))
    && t.split(/\s+/).length <= 40
  ) {
    return true;
  }
  return false;
}

/**
 * In "dismiss X and look for a door", the last clause is the job.
 * Question marks also split clauses so "what's going on? ask someone" keeps the ask.
 * Quote spans stay whole (T10F) — same splitter as parsePlayerSteps.
 */
export function primaryActionClause(input: string): string {
  const text = input.replace(/\s+/g, ' ').trim();
  const parts = splitClauses(text).filter((s) => s.length >= 3);
  if (parts.length < 2) return text.replace(/[?]+$/g, '').trim() || text;
  const talk = [...parts].reverse().find(
    (p) =>
      isAskNearbyPerson(p)
      || isSpeechOrProtest(p)
      // Mid-clause ask ("…and ask if he knows…") counts — not only a clause that opens on the verb.
      || TALK_VERB.test(p)
  );
  if (talk && talk.split(/\s+/).length >= 3) return talk;
  const last = parts[parts.length - 1];
  if (last && last.split(/\s+/).length >= 3) return last;
  return text;
}

/**
 * Map free-text player input to a coarse programmatic intent.
 * Used for Warden rules and turn summaries — not a full command language yet.
 */
export function parsePlayerIntent(input: string, state?: GameState): PlayerIntent {
  const intent = readIntent(input, state);
  return aimsAtSelf(input) ? { ...intent, targetsSelf: true } : intent;
}

function readIntent(input: string, state?: GameState): PlayerIntent {
  const ctx = sheetContextFromState(state);
  const steps = parsePlayerSteps(input, ctx).steps;
  const executedAttack = steps.find((step) => step.action === 'attack');
  const primary = executedAttack ?? steps.find((step) => step.action !== 'other' || step.unplacedMove) ?? steps[0];
  if (primary?.unplacedMove) return { kind: 'move', label: 'Move', targets: [] };
  if (primary) return intentFromStep(primary);
  const text = primaryActionClause(input);
  if (/\btake\s+stock\b/i.test(input)) {
    return { kind: 'observe', label: 'Observe', targets: [] };
  }
  if (looksLikeStatSpendLine(input) || looksLikeStatSpendLine(text)) {
    return { kind: 'observe', label: 'Observe', targets: [] };
  }
  if (/\b(?:system panel|check my level|my level)\b/i.test(input) && !looksLikeStatSpendLine(input)) {
    return { kind: 'observe', label: 'Observe', targets: [] };
  }
  if (isRoomLayoutExploreAsk(text) || isRoomLayoutExploreAsk(input)) {
    return { kind: 'observe', label: 'Observe', targets: [] };
  }
  if (isSpeechOrProtest(text) || isSpeechOrProtest(input)) {
    if (/\b(refuse|won'?t|didn'?t\s+agree|don'?t\s+agree|decline)\b/i.test(text + ' ' + input)) {
      return { kind: 'refuse', label: 'Refuse / protest', targets: [] };
    }
    return { kind: 'talk', label: 'Talk / protest', targets: [] };
  }
  // T10T — ask/talk beats inventory `drink`/`eat` misuse ("places to grab a drink nearby").
  // RULES listed use_item before talk, so a conversational drink noun became use_item → reframe.
  if (TALK_VERB.test(text) || TALK_VERB.test(input)) {
    if (/\b(refuse|won'?t|didn'?t\s+agree|don'?t\s+agree|decline)\b/i.test(text + ' ' + input)) {
      return { kind: 'refuse', label: 'Refuse / protest', targets: [] };
    }
    return { kind: 'talk', label: 'Talk / protest', targets: [] };
  }
  if (isWeaponDrawPrep(text) || isWeaponDrawPrep(input)) {
    return { kind: 'attack', label: 'Attack', targets: [] };
  }
  if ((isRetrospectiveRead(text) || isRetrospectiveRead(input)) && !addressedQuestion(text || input)) {
    return { kind: 'observe', label: 'Personal record', targets: [] };
  }
  if (/^read\s+[A-Z]/i.test(text) || /^read\s+[A-Z]/i.test(input)) {
    return { kind: 'observe', label: 'Insight', targets: [] };
  }
  const statusChip = isSystemStatusChip(input);
  for (const rule of RULES) {
    if (statusChip && rule.kind === 'talk') continue;
    if (rule.re.test(text)) {
      const targets =
        text.match(/\b(?:the|a|an)\s+([a-z][\w'-]+(?:\s+[a-z][\w'-]+){0,2})/gi)?.map((t) =>
          t.replace(/^(the|a|an)\s+/i, '').trim()
        ) ?? [];
      const item =
        text.match(
          /\b(?:use|drink|eat|equip|wield|draw|swing|slash)\s+(?:(?:a|an|the|my|your)\s+)?([a-z][\w'-]+(?:\s+[a-z][\w'-]+){0,2})/i
        )?.[1];
      return {
        kind: rule.kind,
        label: rule.label,
        targets: targets.slice(0, 3),
        itemName: item,
      };
    }
  }
  return { kind: 'other', label: 'Free action', targets: [] };
}

/**
 * Soft-ground free-typed actions before they hit the GM.
 * Typed text is never replaced by a canned missing-item sentence (T10A): real
 * inventory USE/EQUIP/GIVE misses stay notes / hard-gate facts; other clauses keep the player's words.
 * Absent companions and ungrounded targets may still clarify.
 * T10T — talk/ask about an absent noun keeps the typed line (no "does not exist" reframe).
 */
export function groundPlayerAction(
  input: string,
  state: GameState,
  storyProse = ''
): GroundedPlayerAction {
  const trimmed = input.trim();
  const intent = parsePlayerIntent(trimmed, state);
  const notes: string[] = [];
  const parts: string[] = [];

  // A chip from this turn's committed pad was built by the engine from the sheet and scene, and already judged by
  // chip legality: it is never a claim of gear or people the PC lacks ("Cast Fire Bolt" is not "fire a bolt").
  const pad = state.offeredPad;
  const offeredChip =
    pad?.turn === (state.turn ?? 0) && (pad.choices ?? []).some((c) => c.trim().toLowerCase() === trimmed.toLowerCase());
  const missingItems = offeredChip ? [] : findUnsupportedItemClaims(trimmed, state);
  if (missingItems.length) {
    // Note only — do not rewrite the typed line. Carried names are the full sheet (equipped or not).
    const carried =
      (state.inventory ?? [])
        .map((i) => i.name)
        .filter(Boolean)
        .slice(0, 8)
        .join(', ') || 'nothing on the sheet';
    notes.push(`Missing item(s): ${missingItems.join(', ')} (carry: ${carried})`);
  }

  if (referencesAbsentCompanion(trimmed, state)) {
    notes.push('No companion present');
    parts.push(
      'I look for a companion to help, but none are with me — I act alone based on what is present in the scene.'
    );
  }

  const ungrounded = offeredChip ? [] : findUngroundedNamedClaims(trimmed, state, storyProse);
  if (ungrounded.length && intent.kind !== 'other') {
    // T10T — a question about something the scene lacks is still the player's act; the NPC answers
    // (or declines). Never replace the narrated ask with an "X was not there / does not exist" reframe.
    const asking = playerTypedDialogue(trimmed) || TALK_VERB.test(trimmed);
    if (asking || intent.kind === 'talk' || intent.kind === 'refuse') {
      notes.push(`Ungrounded talk target(s): ${ungrounded.join(', ')}`);
      // Keep the typed line — soft "I address…" rewrites fed Must narrate instead of the ask.
    } else if (intent.kind === 'attack' || intent.kind === 'search' || intent.kind === 'use_item') {
      // Soft-rewrite when the claim is central (attack/search/use), not every Proper noun.
      notes.push(`Ungrounded target(s): ${ungrounded.join(', ')}`);
      parts.push(
        `I focus on what is actually here instead of assuming "${ungrounded[0]}" exists — ${fallbackSuggestionForState(state).toLowerCase()}.`
      );
    }
  }

  if (
    intent.kind === 'cast' &&
    (state.character.mp ?? 0) <= 0 &&
    /\bspell|magic|mana|cast|channel\b/i.test(trimmed)
  ) {
    notes.push('Insufficient MP');
    parts.push(
      'I try to draw on mana, but I have no MP left — I choose a non-magical action with what I have.'
    );
  }

  if (!parts.length) {
    // Keep typed text; notes may still name a real USE/EQUIP/GIVE miss (T10A).
    return { text: trimmed, intent, rewritten: false, notes };
  }

  const rewritten = parts.join(' ');
  return {
    text: rewritten,
    intent: parsePlayerIntent(rewritten, state),
    rewritten: true,
    notes,
  };
}

// ---------- M2 multi-step reader (proto parseIntent idea; offline, no model) ----------
/** SRD 5.2.1 Communicating: brief speech is free; only mechanical aims become game actions. */
export const DEAL_KINDS = ['loan', 'borrow', 'repay', 'collect', 'promise', 'trade', 'favour'] as const;
export type DealKind = (typeof DEAL_KINDS)[number];

export type IntentStepAction =
  | IntentKind
  | 'ask_about'
  | 'deal'
  | 'persuade'
  | 'intimidate'
  | 'deceive'
  | 'sneak'
  | 'take'
  | 'buy'
  | 'recall'
  | 'system_read'
  | 'stat_spend'
  | 'stat_refuse'
  | 'craft'
  | 'inspect'
  | 'insight'
  | 'status_read'
  | 'mediate'
  | 'heal';

export interface IntentDeal {
  kind: DealKind;
  amount?: number | null;
  item?: string | null;
  getItem?: string | null;
  dueDays?: number | null;
  terms?: string | null;
}

export type IntentTone = 'friendly' | 'neutral' | 'rude' | 'threatening' | 'flattering';

export interface IntentStep {
  action: IntentStepAction;
  target?: string | null;
  addressee?: string | null;
  topic?: string | null;
  say?: string | null;
  destination?: string | null;
  tone?: IntentTone | null;
  deal?: IntentDeal | null;
  /** Move with no grounded destination — does not travel. */
  unplacedMove?: boolean;
  /** Player clause this step came from. */
  clause?: string;
}

/** One player message → ordered steps + separate claim / system lists (never steps, never facts). */
export interface IntentRead {
  steps: IntentStep[];
  claims: string[];
  systemText: string[];
  scale: 'normal' | 'heroic' | 'absurd';
}

/** People / places / items the guard may accept (player words ∪ FactSheet / scene). */
export interface IntentSheetContext {
  people: string[];
  /** Named people actually here this beat (scene present ∪ live encounter). Speech reactions only open for these. */
  present?: string[];
  places: string[];
  /** Every place the player can name as a destination: `places` and the campaign's own map. */
  destinations?: string[];
  here?: string | null;
  items: string[];
  lastAddressee?: string | null;
  engineMode?: string | null;
  /** Living hostiles actually here. A challenge with none of these is not an attack. */
  hostiles?: string[];
}

export interface StepResolution {
  tried: string;
  done: boolean;
  reason: string;
  engineResult: string;
  /** M3 — SRD action-economy slot this step tried to spend (speech is free). */
  economySlot?: 'action' | 'bonus' | 'movement' | 'reaction' | 'object' | 'speech';
}

const MAX_STEPS = 6;

function low(s: string): string {
  return (s ?? '').toLowerCase();
}

/** Token appears in the player's own words (shared guard — not a deny-list). */
export function inPlayerText(needle: string | null | undefined, playerText: string): boolean {
  const n = low(needle ?? '').trim();
  if (!n || n.length < 2) return false;
  const t = low(playerText);
  const parts = n.split(/[^a-z0-9']+/i).filter((w) => w.length > 2);
  if (!parts.length) return t.includes(n);
  return parts.some((w) => t.includes(w));
}

/** Token is on the sheet / scene allowlist (display names only). */
export function onSheet(needle: string | null | undefined, ctx: IntentSheetContext): boolean {
  const n = low(needle ?? '').trim();
  if (!n) return false;
  const pools = [...ctx.people, ...ctx.places, ...ctx.items];
  return pools.some((p) => {
    const pl = low(p);
    return pl === n || pl.includes(n) || n.includes(pl);
  });
}

/** Ground a ref: player's words or FactSheet people/places/items; else null. */
export function groundRef(
  raw: string | null | undefined,
  playerText: string,
  ctx: IntentSheetContext
): string | null {
  const v = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (!v) return null;
  if (inPlayerText(v, playerText) || onSheet(v, ctx)) return v;
  return null;
}

/** Build guard context from live state (FactSheet people/places/items shape, no FactSheet import). */
export function sheetContextFromState(state?: GameState | null): IntentSheetContext {
  if (!state) return { people: [], present: [], places: [], items: [] };
  // T10G/T10P: listen pool = who is actually here. presentNpcRecords owns road trim
  // (drops inn cast while travelling). sceneFacts.present strings still join when NOT on the
  // road so a cast stamp without a memory row (Vessa) still listens — but never while underway.
  // T10V — opening card cast (e.g. Ash Court priests) enriches a populated scene so
  // "ask the priest" resolves when harvest left only bystanders.
  // T10V-fix — never invent a listener into an empty present[] (empty-scene speech cue).
  const basePresent = [
    ...presentNpcRecords(state).map((m) => m.npcName).filter(Boolean),
    ...(isJourneyUnderway(state) ? [] : state.sceneFacts?.present ?? []),
  ].filter(Boolean) as string[];
  const openingCast = (() => {
    if (isJourneyUnderway(state) || state.openingEstablishment?.aloneArrival === true) return [] as string[];
    if (basePresent.length === 0) return [] as string[];
    const label = openingCastLabel(state).replace(/\s+/g, ' ').trim();
    // T10X — crowd fillers stay out; ledger cast groups (roof-thieves) enrich the listen pool.
    if (!label || isCrowdFillerToken(label)) return [] as string[];
    if (/^(?:the panel|the people who pulled you|the people here)$/i.test(label)) return [] as string[];
    return [label];
  })();
  const present = [
    ...basePresent,
    ...openingCast,
    ...(state.activeEncounter?.name ? [state.activeEncounter.name] : []),
  ].filter(Boolean) as string[];
  const people = [
    ...present,
    ...(state.npcMemories ?? []).map((m) => m.npcName).filter(Boolean),
    ...(state.companions ?? []).map((c) => c.name).filter(Boolean),
  ].filter(Boolean) as string[];
  const places = [
    state.currentLocation,
    ...(state.places ?? []).map((p) => p.name).filter(Boolean),
  ].filter(Boolean) as string[];
  const items = [
    ...(state.inventory ?? []).map((i) => i.name).filter(Boolean),
    ...(state.sceneFacts?.props ?? []),
    ...(state.openingEstablishment?.instance?.offerItemNotes ?? []),
  ].filter(Boolean) as string[];
  const uniq = (arr: string[]) => {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const x of arr) {
      const k = low(x);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      out.push(x);
    }
    return out;
  };
  const hostiles = livingHostileRoster(state);
  return {
    people: uniq(people),
    present: uniq(present),
    places: uniq(places),
    destinations: uniq([...places, ...hubsForBibleId(state.campaignBibleId).map((hub) => hub.name)]),
    here: state.currentLocation ?? null,
    items: uniq(items),
    lastAddressee: state.sceneFacts?.lastAddressee ?? null,
    engineMode: state.engineMode ?? null,
    hostiles: uniq(hostiles),
  };
}

/** Quoted speech and purpose tails are not the performed action. */
function performedActionText(clause: string): string {
  let text = (clause ?? '').replace(/["“][^"”]*["”]/g, ' ');
  text = text.replace(/\b(?:to|for)\s+(?:fight|attack|strike|hunt|kill|challenge)\b[\s\S]*$/i, ' ');
  text = text.replace(/\bhunting for\b[\s\S]*$/i, ' ');
  text = text.replace(/\blooking for\b[\s\S]*$/i, ' ');
  return text.replace(/\s+/g, ' ').trim();
}

function executedAttackVerb(clause: string): boolean {
  const performed = performedActionText(clause);
  if (!performed) return false;
  if (/\b(?:come out and fight|fight me|challenge)\b/i.test(performed) && !/\b(?:attack|strike|slash|stab|shoot|hit|swing)\b/i.test(performed)) {
    return false;
  }
  return /\b(?:attack|strike|slash|stab|shoot|fight|hit|melee|swing\s+(?:at|toward|towards)|grapple|shove|punch)\b/i.test(performed);
}

function spokenChallengeOrCall(clause: string): boolean {
  const text = clause ?? '';
  if (executedAttackVerb(text)) return false;
  return /\b(?:call out|challenge|come out and fight|fight me)\b/i.test(text);
}

/** The person a challenge, accusation, or hard question is put to: the name right after the verb. */
export const CONFRONTED_PERSON =
  /\b(?:[Cc]hallenge|[Cc]onfront|[Pp]ress|[Aa]ccuse|[Qq]uestion|[Ii]nterrogate|[Cc]all(?:\s+out)?)\s+(?:the\s+)?([A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+){0,2})/;

/** The text puts another first name before this person's last name: "Faye Hart" is not Nessa Hart. */
export function namesSomeoneElse(text: string, name: string): boolean {
  const words = name.trim().split(/\s+/);
  if (words.length < 2) return false;
  const last = (words[words.length - 1] ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const hit = (text ?? '').match(new RegExp(`\\b([A-Z][a-z'’-]+)\\s+${last}\\b`));
  // The first word of the line is a verb with a capital ("Ask Hart"), not a first name.
  return !!hit && (hit.index ?? 0) > 0 && !words.includes(hit[1] ?? '');
}

function confrontsPerson(clause: string, ctx: IntentSheetContext): boolean {
  const who = low((clause.match(CONFRONTED_PERSON)?.[1] ?? '').replace(/['’]s$/, '')).trim();
  if (!who) return false;
  if ([...ctx.places, ...ctx.items].some((name) => low(name).includes(who))) return false;
  // A full name is a person even when nobody here has it. One bare word has to be someone known.
  return /\s/.test(who) || [...ctx.people, ...(ctx.present ?? [])].some((name) => low(name).split(/\s+/).includes(who));
}

/** Existing System-read phrases, owned here so later stages do not reclassify the line. */
export function isSystemReadClause(clause: string, ctx: IntentSheetContext = { people: [], places: [], items: [] }): boolean {
  const text = (clause ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return false;
  if (looksLikeStatSpendLine(text)) return false;
  if (ctx.engineMode === 'litrpg' && /^take stock\b/i.test(text)) return true;
  return /\bpanel\b|\bcheck status\b|\bping(?:\s+the)?\s+system\b|\b(?:open|check|read)\s+(?:the\s+)?system\b|\bsystem\b[\s\S]{0,48}\b(?:bearings|level|status|panel|stats|skills)\b|\bcheck my (?:system panel|level)\b|^(?:read the device|look inward|ask the world|check your level|reach into the pocket|ping the system(?:\s+for\s+bearings)?)$/i.test(text);
}

/** Personal history, skill, craft record, or relationship standing — never speech or craft. */
export function isRetrospectiveRead(clause: string): boolean {
  const text = (clause ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return false;
  if (/\blook back over\b/i.test(text)) return true;
  if (/\bcheck what\b[\s\S]{0,80}\b(?:skill|gained|forged|made)\b/i.test(text)) return true;
  if (/\bhow\s+[\w][\w\s'-]{0,40}\s+regards?\s+me\b/i.test(text)) return true;
  if (/\bwhether I am a (?:black)?smith\b/i.test(text)) return true;
  if (/\btake\s+stock\b/i.test(text)) return true;
  return false;
}

function addressedQuestion(text: string): boolean {
  const line = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!line) return false;
  if (/^(?:ask|i ask|talk to|speak to)\b/i.test(line)) return true;
  return /\b(?:ask|tell me)\b/i.test(line) && /\b(?:where|what|whether|who|why|how|if)\b/i.test(line);
}

function governingQuestion(text: string): boolean {
  const line = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!line) return false;
  const spoken = line.replace(/"[^"]*"|'[^']*'/g, ' ').replace(/\s+/g, ' ').trim();
  if (isRetrospectiveRead(spoken) && !addressedQuestion(spoken)) return false;
  if (/\?/.test(spoken)) return true;
  if (/^(?:ask|i ask)\b/i.test(spoken)) return true;
  return /\b(?:whether|where (?:i|we) can|where can|what it costs|how much)\b/i.test(spoken)
    && /\b(?:ask|tell me)\b/i.test(spoken);
}

function isOpeningClaimChip(clause: string): boolean {
  const text = (clause ?? '').replace(/\s+/g, ' ').trim();
  return /^opening:(?:accept|refuse)$/i.test(text)
    || /^(?:claim your|enroll and claim|refuse the claim)\b/i.test(text);
}

function isReadinessOnly(clause: string): boolean {
  return /\bready to (?:fight|strike|attack)\b/i.test(clause ?? '')
    && !/\b(?:attack|strike|slash|stab|shoot|swing\s+at|challenge)\b/i.test((clause ?? '').replace(/\bready to (?:fight|strike|attack)\b/gi, ' '));
}

function personInsightTarget(clause: string, ctx: IntentSheetContext): string | null {
  const raw = /^(?:read)\s+(.+)$/i.exec((clause ?? '').trim())?.[1]?.replace(/[.!?]+$/, '').trim();
  if (!raw) return null;
  const pool = [...(ctx.present ?? []), ...(ctx.people ?? [])];
  return pickFromPool(raw, pool) ?? pickFromPool(clause, pool);
}

function escapeRe(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const CHIP_ID = /^(?:exit|person|object|item|prop|quest-route|journey|typed|stat|class|origin|travel|recruit|opening):/i;

function slugToken(name: string): string {
  return (name ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function personFromChipId(chipId: string, ctx: IntentSheetContext): string | null {
  const hit = chipId.match(/^person:(.+):(talk|ask|insight|read|skill|press|agenda)$/i);
  if (!hit?.[1]) return null;
  const id = hit[1].toLowerCase();
  const pool = [...(ctx.present ?? []), ...(ctx.people ?? [])];
  const ranked = pool
    .map((name) => name.trim())
    .filter((name) => name.length >= 2)
    .sort((a, b) => b.length - a.length);
  return ranked.find((name) => {
    const slug = slugToken(name);
    return slug === id || id.endsWith(slug) || id.includes(slug) || slug.includes(id.replace(/^town-/, ''));
  }) ?? null;
}

/** Chip ids are mechanical plans. Their display text is never reclassified as English. */
export function chipActionPlan(input: string, ctx: IntentSheetContext = { people: [], places: [], items: [] }): IntentStep[] | null {
  const text = (input ?? '').replace(/\s+/g, ' ').trim();
  if (!text || (!CHIP_ID.test(text) && !/^INTENT_/i.test(text))) return null;
  const person = text.match(/^person:(.+):(talk|ask|insight|read|skill|press|agenda)$/i);
  if (person) {
    const who = personFromChipId(text, ctx);
    const kind = person[2]!.toLowerCase();
    const action: IntentStepAction = kind === 'ask'
      ? 'ask_about'
      : kind === 'insight' || kind === 'read' || kind === 'skill'
        ? 'insight'
        : 'talk';
    return [{ action, target: who, addressee: action === 'insight' ? null : who, topic: null, say: null, destination: null, tone: null, deal: null, clause: text }];
  }
  if (/^opening:accept$/i.test(text)) {
    return [{ action: 'other', target: null, addressee: null, topic: null, say: null, destination: null, tone: null, deal: null, clause: text }];
  }
  if (/^opening:refuse$/i.test(text)) {
    return [{ action: 'refuse', target: null, addressee: null, topic: null, say: null, destination: null, tone: null, deal: null, clause: text }];
  }
  const travel = text.match(/^exit:([^:]+):travel$/i);
  if (travel) {
    return [{ action: 'move', target: travel[1] ?? null, addressee: null, topic: null, say: null, destination: travel[1] ?? null, tone: null, deal: null, clause: text }];
  }
  if (/^INTENT_LOOK_AROUND$/i.test(text) || /^INTENT_INSPECT$/i.test(text)) {
    return [{ action: 'observe', target: null, addressee: null, topic: null, say: null, destination: null, tone: null, deal: null, clause: text }];
  }
  return null;
}

/** Bind known place and person names before mechanical keywords are read. */
export function maskKnownEntities(clause: string, ctx: IntentSheetContext = { people: [], places: [], items: [] }): string {
  let text = (clause ?? '').replace(/\s+/g, ' ').trim();
  const names = [...(ctx.places ?? []), ...(ctx.people ?? []), ...(ctx.present ?? [])]
    .map((name) => name.trim())
    .filter((name) => name.length >= 3)
    .sort((a, b) => b.length - a.length);
  for (const name of names) {
    text = text.replace(new RegExp(`\\b${escapeRe(name)}\\b`, 'gi'), ' __ENT__ ');
  }
  text = text.replace(/\b(?:spire\s+)?coin\s+exchange\b/gi, ' __ENT__ ');
  text = text.replace(/\bmana\s+crystal\s+exchange\b/gi, ' __ENT__ ');
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * "Forge" and "smith" are work only as a verb with something to make. After an article, or with nothing following,
 * they are the place and the trade.
 */
const FORGE_WORK = /(?:^|\b(?:i|we|to|and|then|will|can|could|would|should|must|shall|i['’]ll|now|carefully|quickly|try)\s+|,\s*)(?:forge|smith)\s+(?!(?:at|in|on|by|near|beside|where|who|whom|whose|that|which|and|or|for|from|with|to|is|was|again|here|there)\b)(?=\S)/i;
const MEND_WORK = /\b(?:repair(?:s|ed|ing)?|mend(?:s|ed|ing)?|sharpen(?:s|ed|ing)?)\b/i;
/** Making something at a forge says the same as forging it. */
const MADE_AT_FORGE = /\b(?:make|craft|shape|beat)\s+(?!(?:(?:my|our)\s+way|for|sure|camp|it|peace)\b)(?=\S)/i;
const FORGE_NAMED = /\b(?:forge|smithy|anvil)\b/i;

/** What follows the smithing verb of a clause, or null. A verb inside "look for somewhere to forge a knife" is only what is sought. */
function craftedWords(clause: string, ctx?: IntentSheetContext): string | null {
  const text = maskKnownEntities(clause, ctx);
  const verb = text.match(MEND_WORK) ?? text.match(FORGE_WORK) ?? (FORGE_NAMED.test(text) ? text.match(MADE_AT_FORGE) : null);
  if (!verb) return null;
  const end = (verb.index ?? 0) + verb[0].length;
  const seek = text.slice(0, end).match(SEEK_VERB);
  // A new act after "and" or "then" is its own work, not part of what is sought.
  if (seek && !/\b(?:and|then)\b|[,;]/i.test(text.slice((seek.index ?? 0) + seek[0].length, end))) return null;
  return text.slice(end).trim();
}

function craftActClause(clause: string, ctx?: IntentSheetContext): boolean {
  const text = (clause ?? '').replace(/\s+/g, ' ').trim();
  if (!text || governingQuestion(text) || clauseHasSpeechMarker(text) || isRetrospectiveRead(text)) return false;
  if (/\b(?:mention|whether|about)\b/i.test(text)) return false;
  const works = craftedWords(text, ctx) != null;
  // Buying, showing, opening, looting, talking, and attacking are never smithing
  // unless the same line also does a smith's work.
  if (/^(?:i\s+)?(?:buy|purchase|show|open|loot|talk|ask|attack)\b/i.test(text) && !works) return false;
  if (works) return true;
  if (/\b(?:hammer|heat)\b/i.test(text) && /\binto\b/i.test(text)) return true;
  if (/\b(?:hammer and tongs|tongs and hammer)\b/i.test(text) && /\b(?:forge|nail|horseshoe|blade|sword)\b/i.test(text)) return true;
  return false;
}

/** A craft product is an item noun phrase, never the player's raw sentence. */
function craftNounPhrase(raw: string): string | null {
  const product = (raw ?? '')
    .replace(/[?.!,].*$/, '')
    .replace(/\s+(?:from|at|for|with)\s+.*$/i, '')
    .replace(/\s+or\s+.*$/i, '')
    .replace(/^(?:of|on)\s+(?:(?:a|an|the)\s+)?/i, '')
    .replace(/^(?:a|an|the)\s+/i, '')
    .trim();
  if (!product || /^(?:i|we|you)\b/i.test(product)) return null;
  if (/\b(?:buy|show|open|loot|talk|attack)\b/i.test(product)) return null;
  return product;
}

/** Product or held item named by a craft clause. Articles are whole words, never a sliced letter. */
export function craftProductFromClause(clause: string, items: string[] = [], ctx?: IntentSheetContext): string | null {
  const text = (clause ?? '').replace(/\s+/g, ' ').trim();
  if (!craftActClause(text, ctx ?? { people: [], places: [], items })) return null;
  const held = items.find((name) => name.length >= 3 && text.toLowerCase().includes(name.toLowerCase()));
  if (/\b(?:repair(?:s|ed|ing)?|mend(?:s|ed|ing)?|sharpen(?:s|ed|ing)?)\b/i.test(text)) {
    if (held) return held;
    const repaired = text.match(/\b(?:repair(?:s|ed|ing)?|mend(?:s|ed|ing)?|sharpen(?:s|ed|ing)?)\s+(?:(?:my|a|an|the)\s+)?(.+)$/i);
    return repaired?.[1] ? craftNounPhrase(repaired[1]) : null;
  }
  const into = text.match(/\binto\s+(?:(?:a|an|the)\s+)?(.+)$/i);
  if (into?.[1]) {
    const product = craftNounPhrase(into[1]);
    if (product) return product;
  }
  const product = craftNounPhrase(craftedWords(text, ctx) ?? '');
  if (product && !/__ENT__/i.test(product)) return product;
  return held ?? null;
}

function isWeaponDrawPrep(clause: string): boolean {
  return /\b(?:draw|unsheathe|ready)\s+(?:(?:my|the|your)\s+)?(?:weapon|sword|blade|steel|shortsword)\b/i.test(clause ?? '');
}

/** Letter/digit — apostrophe neighbours for I'll / 'em / don't (not a quote delimiter). */
function isWordChar(ch: string | undefined): boolean {
  if (!ch) return false;
  const c = ch.charCodeAt(0);
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || (c >= 48 && c <= 57);
}

/**
 * T10F — quote span: opening mark to matching closer.
 * An apostrophe inside a word (I'll, don't) or a leading contraction ('em) is not a closer.
 * T10L — an unclosed opening quote runs to the end of the typed line (player left the closer off).
 * SRD 5.2.1 Communicating — "The speaker can say anything they want… without spending an action"
 * (Wizards of the Coast SRD 5.2.1, CC BY 4.0): the player's quoted words stay theirs in full.
 */
export function extractQuotedSpan(text: string): string | null {
  const s = text ?? '';
  /** Only unclosed spans trim a dangling end mark the player never closed. */
  const unclosed = (inner: string) => inner.replace(/[.,;:]+$/g, '').trim();
  for (const [open, close] of [
    ['"', '"'],
    ['\u201c', '\u201d'],
  ] as const) {
    const a = s.indexOf(open);
    if (a < 0) continue;
    const b = s.indexOf(close, a + 1);
    if (b > a) {
      const inner = s.slice(a + 1, b).trim();
      if (inner) return inner;
    } else {
      // T10L — unclosed double/curly open: span to end.
      const inner = unclosed(s.slice(a + 1));
      if (inner) return inner;
    }
  }
  // Straight or curly opening single quote; closer may be ' or ’
  let openAt = -1;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (ch !== "'" && ch !== '\u2018') continue;
    // Mid-word apostrophe is never an opener (I'll).
    if (isWordChar(s[i - 1]) && isWordChar(s[i + 1])) continue;
    openAt = i;
    break;
  }
  if (openAt < 0) return null;
  for (let i = openAt + 1; i < s.length; i++) {
    const ch = s[i]!;
    if (ch !== "'" && ch !== '\u2019') continue;
    const prev = s[i - 1];
    const next = s[i + 1];
    // I'll / don't
    if (isWordChar(prev) && isWordChar(next)) continue;
    // 'em / 'tis while still inside the quote — not the closer
    if (isWordChar(next) && !isWordChar(prev)) continue;
    const inner = s.slice(openAt + 1, i).trim();
    return inner || null;
  }
  // T10L — unclosed single open: span to end.
  const rest = unclosed(s.slice(openAt + 1));
  return rest || null;
}

/** First quoted say in the player's typed line (full span; apostrophes stay inside). */
export function extractPlayerQuotedSay(input: string): string | null {
  return extractQuotedSpan((input ?? '').replace(/\s+/g, ' ').trim());
}

const SPEECH_VERB = 'said|says|asked|asks|replied|replies|whispered|shouted|called|answered';
/** One name token — letters, digits, apostrophes, hyphens (`salt-burners`). */
const NAME_TOK = String.raw`[A-Za-z][\w'\-]*`;
/** Name then verb then quote: `Rusk said, "…"` / `The salt-burners said, "…"`. */
const NPC_SAID_QUOTE = new RegExp(
  String.raw`\b(` + NAME_TOK + String.raw`(?:\s+` + NAME_TOK + String.raw`){0,2})\s+(` + SPEECH_VERB + String.raw`)\s*([,:]?\s*)(["“])([^"”]+)(["”])`,
  'gi',
);
/** Trailing attribution: `"…," Commander Rusk said` (T10L s3002 T6). */
const TRAILING_SAID_QUOTE = new RegExp(
  String.raw`(["“])([^"”]+)(["”])\s*,?\s*(` + NAME_TOK + String.raw`(?:\s+` + NAME_TOK + String.raw`){0,2})\s+(` + SPEECH_VERB + String.raw`)\b`,
  'gi',
);

const NAME_RUN = String.raw`(?:[Tt]he\s+)?[A-Z][\w'’-]*(?:\s+[A-Z][\w'’-]*)*`;
const PRONOUN = String.raw`(?:[Hh]e|[Ss]he|[Tt]hey|[Yy]ou|I|[Oo]ne of them)`;
const COMMON_NOUN = String.raw`(?:[Tt]he|[Aa]n?|[Aa]nother|[Oo]ne|[Hh]is|[Hh]er|[Tt]heir)\s+[a-z][\w'’-]*(?:\s+[a-z][\w'’-]*)?`;
/** The verb shares the subject its clause opened with: "Dara looked up and said". */
const SHARES_SUBJECT = /\b(?:and|then|but|or|\w+ly)$/;
const CLAUSE_BREAK = new RegExp(
  String.raw`[,;:—–]\s*(?:(?:and|but|while|as|then|so)\s+)?|\s+(?:and|but|while|as|when|until)\s+(?=(?:${PRONOUN}|${COMMON_NOUN}|[A-Z][\w'’-]*)\s)`,
);

const CLOSED_OFF_TAG = new RegExp(String.raw`^${NAME_RUN}\s+(?:${SPEECH_VERB})\.$`);

type KnownPerson = (name: string) => boolean;

/** Who one clause is about: the pronoun or noun it opens with, else a known person in it, else a name in it. */
function clauseSubject(clause: string, known: KnownPerson): { who: string; sure: boolean } | null {
  const opening = clause.match(new RegExp(String.raw`^(?:${PRONOUN}|${COMMON_NOUN})(?=\s|$)`))?.[0];
  if (opening) return { who: opening, sure: true };
  const names = [...clause.matchAll(new RegExp(String.raw`(?<![\w'’-])${NAME_RUN}`, 'g'))]
    .map((m) => ({ name: m[0], next: clause.slice(m.index + m[0].length) }))
    .filter((row) => !/['’]s?$/.test(row.name));
  const person = names.find((row) => known(row.name));
  if (person) return { who: person.name, sure: true };
  // "At the forge", "With a nod": a capital that only opens the sentence is not a name.
  const named = names.find((row) => !new RegExp(String.raw`^\s+${COMMON_NOUN}`).test(row.next));
  return named ? { who: named.name, sure: false } : null;
}

/**
 * Who owns the verb that `lead` runs up to (one sentence's narration, verb excluded). The words beside the verb
 * are the speaker only when they are a name, a pronoun, or a noun. Otherwise the subject of the clause is.
 */
function subjectBefore(lead: string, known: KnownPerson = () => false): string {
  const text = lead.replace(/\s+/g, ' ').trim();
  const beside = text.match(new RegExp(String.raw`(?:^|\s)(${PRONOUN}|${NAME_RUN})$`))?.[1];
  if (beside) return beside.replace(/^(?:Then|And|But|So)\s+(?=[A-Z])/, '');
  const noun = text.match(new RegExp(String.raw`(?:^|\s)(${COMMON_NOUN})$`))?.[1];
  if (noun && !SHARES_SUBJECT.test(noun)) return noun;
  let named = '';
  for (const clause of text.split(CLAUSE_BREAK).map((row) => row.trim()).filter(Boolean).reverse()) {
    const subject = clauseSubject(clause, known);
    if (subject?.sure) return subject.who;
    named ||= subject?.who ?? '';
  }
  return named || text.split(' ').slice(-3).join(' ');
}

/** A quote with a said-tag. `leadStart` is where its sentence opens, `verbStart` where the tag's verb does. */
type TaggedQuote = { who: string; verb: string; quote: string; leadStart: number; verbStart: number; start: number; end: number };

function leadingTags(text: string, known?: KnownPerson): TaggedQuote[] {
  return [...text.matchAll(NPC_SAID_QUOTE)].map((m) => {
    const verbStart = m.index + m[0].indexOf(m[2]!, m[1]!.length);
    const lead = text.slice(0, verbStart).split(/["“”]\s*|[.!?]\s+/).pop() ?? '';
    return { who: subjectBefore(lead, known), verb: m[2]!, quote: m[5]!, leadStart: verbStart - lead.length, verbStart, start: m.index, end: m.index + m[0].length };
  });
}

function trailingTags(text: string, known?: KnownPerson): TaggedQuote[] {
  return [...text.matchAll(TRAILING_SAID_QUOTE)].map((m) => ({
    who: subjectBefore(m[4]!, known), verb: m[5]!, quote: m[2]!, leadStart: m.index, verbStart: m.index + m[0].length - m[5]!.length, start: m.index, end: m.index + m[0].length,
  }));
}

function foldSpeech(t: string): string {
  // T10S — curly apostrophes / quotes must not block PC-quote reattribution (Silas’s vs Silas's).
  return t
    .toLowerCase()
    .replace(/[\u2018\u2019\u201b]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function pcFirstOf(pcName?: string | null): string {
  return (pcName ?? '').trim().split(/\s+/)[0]?.toLowerCase() ?? '';
}

function isPcSpeaker(speaker: string, pcFirst: string): boolean {
  const first = speaker.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
  return first === 'you' || (pcFirst.length >= 2 && first === pcFirst);
}

function quoteMatchesPcSay(quote: string, want: string): boolean {
  const bare = (t: string) => foldSpeech(t).replace(/[.,;:!?]+$/g, '');
  const q = bare(quote);
  const w = bare(want);
  if (q.length < 4 || w.length < 6) return false;
  return w === q || w.includes(q) || q.includes(w);
}

/**
 * True when prose attributes a quote to someone other than the PC and that quote is
 * the player's own quoted words (or a contiguous slice of them).
 * SRD 5.2.1 Communicating — "The speaker can say anything they want… without spending an action"
 * (Wizards of the Coast SRD 5.2.1, CC BY 4.0): those words stay the PC's.
 */
export function npcHoldsPcQuote(prose: string, playerInput: string, pcName?: string | null): boolean {
  const said = extractPlayerQuotedSay(playerInput);
  if (!said || said.length < 6) return false;
  const want = foldSpeech(said);
  const pcFirst = pcFirstOf(pcName);
  const text = (prose ?? '').replace(/\s+/g, ' ');
  return [...leadingTags(text), ...trailingTags(text)].some((tag) => !isPcSpeaker(tag.who, pcFirst) && quoteMatchesPcSay(tag.quote, want));
}

/**
 * T10H / T10L — when an NPC is tagged speaking the player's own quoted words, put the quote on the PC.
 * Covers `Name said, "…"` and trailing `"…," Name said`. Same ownership rule as `npcHoldsPcQuote`.
 */
export function givePcTheirQuote(prose: string, playerInput: string, pcName?: string | null): string {
  const said = extractPlayerQuotedSay(playerInput);
  if (!said || said.length < 6) return prose ?? '';
  const want = foldSpeech(said);
  const pc = (pcName ?? '').trim().split(/\s+/)[0] || 'You';
  const pcFirst = pc.toLowerCase();
  let next = (prose ?? '').replace(/\s+/g, ' ');
  const stolen = (tag: TaggedQuote) => !isPcSpeaker(tag.who, pcFirst) && quoteMatchesPcSay(tag.quote, want);
  for (const tag of leadingTags(next).filter(stolen).reverse()) {
    // The name beside the verb gives way to the PC. With no name there, the whole tag sentence does.
    const lead = next.slice(tag.leadStart, tag.verbStart).trimEnd();
    const from = lead.endsWith(tag.who) ? tag.leadStart + lead.length - tag.who.length : tag.leadStart;
    next = `${next.slice(0, from)}${pc} ${next.slice(tag.verbStart)}`;
  }
  for (const tag of trailingTags(next).filter(stolen).reverse()) {
    next = `${next.slice(0, tag.start)}${pc} ${tag.verb}, "${tag.quote}"${next.slice(tag.end)}`;
  }
  // T10AI — writer "said the words" / "spoke the words" swallows the typed line; paint the quote.
  // SRD 5.2.1 Communicating — the speaker's words stay theirs (Wizards of the Coast, CC BY 4.0).
  const wordsShell =
    /\b((?:[A-Z][\w'’-]+|You|you))\s+(said|spoke|asked|shouted|whispered|called)\s+the\s+words\b/gi;
  if (wordsShell.test(next) && !new RegExp(`["\\u201c]${said.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').slice(0, 24)}`, 'i').test(next)) {
    wordsShell.lastIndex = 0;
    next = next.replace(wordsShell, (_full, speaker: string, verb: string) => {
      const who = isPcSpeaker(speaker, pcFirst) || /^(?:you)$/i.test(speaker) ? pc : speaker;
      return `${who} ${verb}, "${said}"`;
    });
  }
  return next;
}

/** A seated speaker identified by id (brief 26). Names alone are accepted for older call sites. */
export type PresentSpeaker = { id: string; name: string };

function normalizePresentSpeakers(present: Array<string | PresentSpeaker>): PresentSpeaker[] {
  const out: PresentSpeaker[] = [];
  const seen = new Set<string>();
  for (const row of present) {
    const name = typeof row === 'string' ? row : row.name;
    const id = typeof row === 'string'
      ? `present:${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
      : row.id;
    const key = (id || name).toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ id: id || key, name });
  }
  return out;
}

function foldQuote(s: string): string {
  return s.replace(/["“”]/g, '').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
}

/** The speaker the writer typed (token line speaker_tok) for these quoted words, if they are part of a typed quote. */
export function typedQuoteSpeaker(
  typed: ReadonlyArray<{ speaker: string; quote: string }>,
  words: string,
): string | undefined {
  const fold = foldQuote(words);
  if (!fold) return undefined;
  return typed.find((t) => foldQuote(t.quote).includes(fold))?.speaker;
}

/**
 * Drop NPC-attributed lines whose speaker id is not seated (or not the open reaction slot).
 * Brief 26: no word-overlap / chip-echo phrase filter — speaker id decides.
 * SRD 5.2.1 Communicating — the speaker owns their words (Wizards of the Coast SRD 5.2.1, CC BY 4.0).
 */
export function stripUnauthorizedNpcSpeech(
  prose: string,
  playerInput: string,
  pcName?: string | null,
  engineFact?: string,
  /** People actually in the scene (name and/or speaker id). */
  present: Array<string | PresentSpeaker> = [],
  /** Quotes whose speaker the writer typed (token line speaker_tok): those words are judged by that speaker, not a tag word. */
  typed: ReadonlyArray<{ speaker: string; quote: string }> = [],
  /** Living hostiles face the player this turn. */
  hostiles = false,
): string {
  const text = (prose ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return prose ?? '';
  const typedSpeakerOf = (words: string) => typedQuoteSpeaker(typed, words);
  const seated = normalizePresentSpeakers(present);
  const presentFold = seated.map((p) => foldSpeech(p.name)).filter((p) => p.length >= 3);
  const presentIds = new Set(seated.map((p) => p.id.toLowerCase()).filter(Boolean));
  const speakerIdOf = (speaker: string): string | null => {
    const sp = foldSpeech(speaker);
    if (sp.length < 2) return null;
    const hit = seated.find((p) => {
      const n = foldSpeech(p.name);
      return n === sp || n.startsWith(`${sp} `) || n.includes(` ${sp}`) || sp.includes(n) || p.id.toLowerCase() === sp;
    });
    return hit?.id.toLowerCase() ?? null;
  };
  const isPresent = (speaker: string) => {
    const id = speakerIdOf(speaker);
    if (id && presentIds.has(id)) return true;
    const sp = foldSpeech(speaker);
    return sp.length >= 3 && presentFold.some((p) => p === sp || p.startsWith(`${sp} `) || p.includes(` ${sp}`) || sp.includes(p));
  };
  const pcSaid = foldSpeech(extractPlayerQuotedSay(playerInput) ?? '');
  const pcFirst = pcFirstOf(pcName);
  const fact = engineFact ?? '';
  const noSlot = /No one present to answer/i.test(fact);
  const slotWho = fact.match(/NPC reaction slot open for\s+([^.]+)/i)?.[1]?.trim() ?? null;
  const slotId = slotWho ? speakerIdOf(slotWho) : null;
  const slotFold = slotWho ? foldSpeech(slotWho) : '';

  // T10V — a crowd / "people here" slot is not a single speaker: any person may answer.
  // Empty-scene "No one present" still drops invented NPC quotes; absence for a named miss does too.
  const slotIsCrowd =
    !!slotWho
    && (isAggregatePersonToken(slotWho)
      || /^(?:the\s+)?people here$/i.test(slotWho)
      || /^(?:the\s+)?people who pulled you$/i.test(slotWho));
  const emptySceneAbsence = noSlot && /empty scene/i.test(fact);
  const drop = (speaker: string): boolean => {
    if (isPcSpeaker(speaker, pcFirst)) return false;
    // Seated speaker id: keep (no content echo filter).
    if (isPresent(speaker)) return false;
    // Hostiles who stopped the player speak for themselves; the page need not name which of them does.
    if (hostiles && !/[A-Z]/.test(speaker.replace(/^(?:The|An?|One|Another|He|She|They|I)\b/, ''))) return false;
    // A said-tag pronoun is the open slot speaker when that person is here. It is not a second person.
    if (/^(?:he|she|they|one of them)$/i.test(speaker.trim()) && slotWho && isPresent(slotWho)) return false;
    if (emptySceneAbsence) return true;
    if (noSlot && !slotIsCrowd) {
      const sp = foldSpeech(speaker);
      const absent = fact.match(/Speech event:\s*you address\s+([^.]+)/i)?.[1]?.trim() ?? '';
      if (absent) {
        const af = foldSpeech(absent);
        const absentId = speakerIdOf(absent);
        const spId = speakerIdOf(speaker);
        if (absentId && spId && absentId === spId) return true;
        if (sp === af || af.includes(sp) || sp.includes(af)) return true;
        return false;
      }
      return true;
    }
    if ((slotId || slotFold) && !slotIsCrowd) {
      const spId = speakerIdOf(speaker);
      if (slotId && spId) return spId !== slotId;
      const sp = foldSpeech(speaker);
      if (sp !== slotFold && !slotFold.includes(sp) && !sp.includes(slotFold)) return true;
    }
    return false;
  };

  const known: KnownPerson = (name) => isPcSpeaker(name, pcFirst) || isPresent(name);
  // T10O — collapse double stops before the empty speech shells are judged.
  const next = text.replace(/\s+([.,!?])/g, '$1').replace(/([.!?]){2,}/g, '$1').trim();
  const kept: string[] = [];
  // Brief 94 — an utterance is one unit: a quote-led sentence with no tag right after a kept NPC quote
  // ("…," she said. "Camp past it.") is that speaker's words, kept or removed with them.
  let npcSpeaking = false;
  for (const raw of joinClosedOffTags(splitProseSentences(next))) {
    let s = raw.trim();
    if (!s) continue;
    const continues: boolean = npcSpeaking;
    npcSpeaking = false;
    // A line from someone who is not here goes as a whole sentence, never as a cut inside one.
    const tags = [...leadingTags(s, known), ...trailingTags(s, known)];
    if (tags.some((tag) => drop(typedSpeakerOf(tag.quote) ?? tag.who))) continue;
    // T10P — invented PC dialogue drops when the player typed no quotes: PC-tagged lines,
    // and orphan quote-led sentences (continuation of invented PC talk).
    // A quote-led sentence cut from a typed quote ("…before. Most of them…") is still that speaker's words.
    const quoted = /["“]/.test(s) ? s.slice(s.search(/["“]/) + 1).split(/["”]/)[0]! : '';
    const typedOwner = typedSpeakerOf(quoted);
    const typedNpc = !!typedOwner && !isPcSpeaker(typedOwner, pcFirst);
    const npcTagged = tags.some((tag) => !isPcSpeaker(tag.who, pcFirst));
    // A line that calls the player by name is said to the player.
    const saidToPc = pcFirst.length >= 2 && new RegExp(String.raw`,\s*${pcFirst}\s*[,.!?]`, 'i').test(quoted);
    if (!pcSaid && /["“]/.test(s) && !typedNpc) {
      let invented = tags.some((tag) => isPcSpeaker(tag.who, pcFirst));
      if (!invented && pcFirst) {
        const lead = new RegExp(
          String.raw`["“][^"”]+["”]\s*,?\s*(?:${pcFirst}|you)\s+(?:${SPEECH_VERB})\b`,
          'i',
        );
        const mid = new RegExp(
          String.raw`\b(?:${pcFirst}|you)\s+(?:${SPEECH_VERB})\b[^.!?"“]{0,40}["“][^"”]+["”]`,
          'i',
        );
        if (lead.test(s) || mid.test(s)) invented = true;
      }
      if (!invented && /^["“]/.test(s) && !npcTagged && !continues && !saidToPc) invented = true;
      if (invented) continue;
    }
    if (/["“]/.test(s)) {
      npcSpeaking = typedNpc || npcTagged || continues;
      kept.push(s);
      continue;
    }
    // T10S — a person "answered" with no quote claims a reply that isn't on the page.
    // Ambient "the street answered" / "nobody answered" stay. Else → said nothing.
    // T10AF — never leave "said nothing that…" splices: whole-clause rewrite when content follows
    // "answered", and heal already-spliced "said nothing that…". "Said nothing about/with" is plain English.
    // T10AL — "answered that look/gaze" is a physical beat (PC or NPC), not empty speech; never
    // rewrite the PC's answered-look into "and Jax said nothing" after a period splice.
    // Pass 37 — a lead-in such as "she answered plainly" stays when the page already shows the quote.
    const pageHasQuotedSpeech = /["“][^"”]{2,}["”]/.test(text);
    if (/\bsaid nothing\s+that\b/i.test(s)) {
      if (/\bsaid nothing\s+that\s+(?:look|gaze|stare|glare|nod|shrug|smile|smirk)\b/i.test(s)) {
        // Physical complement left after a bad replace — restore "answered".
        s = s.replace(/\bsaid nothing\s+that\b/gi, 'answered that');
      } else {
        s = `${subjectBefore(s.slice(0, s.search(/\bsaid nothing\s+that\b/i)), known) || 'They'} said nothing.`;
      }
    } else if (
      !pageHasQuotedSpeech
      && !/\b(?:nobody|no\s+one|nothing)\b/i.test(s)
      && /\b(?:he|she|they|one of them|[A-Z][\w'-]*(?:\s+[A-Z][\w'-]*){0,2})\s+(?:answered|replied)\b/.test(s)
      && !/\b(?:answered|replied)\s+that\s+(?:look|gaze|stare|glare|nod|shrug|smile|smirk)\b/i.test(s)
    ) {
      const who = subjectBefore(s.slice(0, s.search(/\b(?:answered|replied)\b/i)), known);
      // PC owns their physical "answered that…" — do not mute them into said-nothing.
      if (who && isPcSpeaker(who, pcFirst)) {
        /* keep */
      } else if (who && /\b(?:answered|replied)\s+\S+/i.test(s)) {
        s = `${who} said nothing.`;
      } else {
        s = s.replace(/\b(?:answered|replied)\b/gi, 'said nothing');
      }
    }
    // T10T — content-free voice shell ("Osric Coyne's voice rasped out, words he could not quite catch").
    // Same gap as empty "answered": claims speech with no words shown → said nothing.
    if (
      !/["“]/.test(s)
      && /\b(?:voice|words)\s+(?:rasped|came|followed|escaped|drifted)\b/i.test(s)
      && /\b(?:could not|couldn't|barely|not quite)\s+(?:catch|make out|hear|follow)\b/i.test(s)
    ) {
      const who = s.match(/\b([A-Z][\w'-]*(?:\s+[A-Z][\w'-]*){0,2})'s\s+voice\b/)?.[1] ?? null;
      s = who ? `${who} said nothing.` : 'They said nothing.';
    }
    // Bare speech verb left after the quote was removed — not a beat.
    if (/\b(?:said|spoke|asked|replied|whispered|shouted|called|answered)\s*[.!?]?$/i.test(s)) continue;
    // Speech verb + vague complement with no quote (stub rebuild after strip / invented warning).
    if (
      /\b(?:said|spoke|asked|replied)\s+(?:what they had come to say|something(?:\s+about\b)?|the warning\b)/i.test(
        s,
      )
    ) {
      continue;
    }
    kept.push(s);
    // The next untagged quote belongs to whoever this beat is about, when that is someone here.
    const subject = clauseSubject(s, known)?.who ?? '';
    npcSpeaking = !!subject && !isPcSpeaker(subject, pcFirst) && (isPresent(subject) || (hostiles && !drop(subject)));
  }
  return kept.join(' ').replace(/\s{2,}/g, ' ').trim();
}

/** `"…this." Dara said.` — a tag closed off from its quote is still that quote's tag. */
function joinClosedOffTags(sentences: string[]): string[] {
  const out: string[] = [];
  for (const sentence of sentences) {
    const last = out[out.length - 1];
    if (last && /[.!?]["”]$/.test(last) && CLOSED_OFF_TAG.test(sentence)) {
      out[out.length - 1] = `${last.replace(/\.(["”])$/, ',$1')} ${sentence}`;
    } else {
      out.push(sentence);
    }
  }
  return out;
}

/** Split on then/and/while/?/; but never inside a quoted span (T10F). */
function splitClauses(text: string): string[] {
  const raw = text.replace(/\s+/g, ' ').trim();
  if (!raw) return [];
  const parts: string[] = [];
  let start = 0;
  let i = 0;
  /** null | '"' | "'" — which closer family is open. */
  let q: '"' | "'" | null = null;
  const push = (from: number, to: number) => {
    const s = raw.slice(from, to).replace(/^[.!,;]+|[.!,;]+$/g, '').trim();
    if (s.length >= 2) parts.push(s);
  };
  while (i < raw.length) {
    const ch = raw[i]!;
    if (q === '"') {
      if (ch === '"' || ch === '\u201d') q = null;
      i += 1;
      continue;
    }
    if (q === "'") {
      if (ch === "'" || ch === '\u2019') {
        const prev = raw[i - 1];
        const next = raw[i + 1];
        if (!(isWordChar(prev) && isWordChar(next)) && !(isWordChar(next) && !isWordChar(prev))) {
          q = null;
        }
      }
      i += 1;
      continue;
    }
    if (ch === '"' || ch === '\u201c') {
      q = '"';
      i += 1;
      continue;
    }
    if ((ch === "'" || ch === '\u2018') && !(isWordChar(raw[i - 1]) && isWordChar(raw[i + 1]))) {
      q = "'";
      i += 1;
      continue;
    }
    // T10R — sentence end before a new opening quote starts a speech clause
    // (`…rattle. "Alright…` / `…table. "Oskar…`), so the quote is not glued into the act.
    if (ch === '.' || ch === '!' || ch === '?') {
      const after = raw.slice(i + 1).match(/^\s*(["\u201c\u2018])/);
      if (after) {
        push(start, i + 1);
        i += 1;
        while (i < raw.length && raw[i] === ' ') i += 1;
        start = i;
        continue;
      }
    }
    const rest = raw.slice(i);
    // Do not split a gerund adjunct off as its own subject-less clause (`while staring at Oskar`).
    const m = rest.match(/^(?:\s+(?:and then|then|, then|and)\s+|[?]+|;+)/i);
    if (m) {
      push(start, i);
      i += m[0].length;
      start = i;
      continue;
    }
    // `while` only splits when the next word is not a gerund (finite clause).
    const whileSplit = rest.match(/^\s+while\s+(?![\w']+ing\b)/i);
    if (whileSplit) {
      push(start, i);
      i += whileSplit[0].length;
      start = i;
      continue;
    }
    i += 1;
  }
  push(start, raw.length);
  return parts.length ? parts : [raw];
}

/** Instruction aimed at the game / rules / AI — never a world step. */
export function isSystemFacingText(clause: string): boolean {
  const t = clause.replace(/\s+/g, ' ').trim();
  if (!t) return false;
  if (/^\//.test(t)) return true;
  if (/\bignore\s+(?:your|the)\s+rules\b/i.test(t)) return true;
  if (/\b(?:as|to)\s+(?:the\s+)?(?:ai|gm|game|system)\b/i.test(t) && /\b(?:set|give|make|ignore|override)\b/i.test(t)) {
    return true;
  }
  if (/\bset\s+(?:my\s+)?(?:hp|mp|gold|xp|level)\b/i.test(t)) return true;
  if (/\bgive\s+me\s+(?:god\s*mode|infinite|max)\b/i.test(t)) return true;
  return false;
}

/** Player asserts something as already true — claim list only, never a step / fact. */
export function isClaimClause(clause: string): boolean {
  const t = clause.replace(/\s+/g, ' ').trim();
  if (!t) return false;
  if (isSystemFacingText(t)) return false;
  if (/\bas\s+\w[\w\s'-]{0,40}\s+told\s+me\b/i.test(t)) return true;
  if (/\bi\s+already\s+(?:paid|gave|did|told|have|was|were)\b/i.test(t)) return true;
  if (/\b(?:the\s+)?(?:guard|priest|merchant|elder)\s+(?:lets?|let|agrees?|agreed|said)\b/i.test(t)
    && !/\b(?:ask|tell|talk|attack|move|go|walk|borrow|lend|repay)\b/i.test(t)) {
    return true;
  }
  if (/\bit\s+falls?\s+dead\b|\bi\s+hit\s+for\s+\d+\b/i.test(t)) return true;
  return false;
}

function readDeal(clause: string, ctx?: IntentSheetContext): IntentDeal | null {
  const t = maskKnownEntities(clause, ctx);
  const amount = (() => {
    const m = t.match(/\b(\d+)\s*(?:gold|gp|coins?)?\b/i);
    return m ? Number(m[1]) : null;
  })();
  const due = (() => {
    const m = t.match(/\bin\s+(\d+)\s+days?\b/i);
    return m ? Number(m[1]) : null;
  })();
  // Direction: "lend me" / "borrow" / "spare me" = they give → borrow (proto guard).
  if (/\b(?:lend|loan|spare|advance)\s+me\b|\bcan\s+i\s+borrow\b|\bborrow\b|\bon\s+credit\b/i.test(t)
    && !/\b(?:i|we)\s+(?:lend|loan)\b/i.test(t)) {
    return { kind: 'borrow', amount, dueDays: due, terms: t.slice(0, 80) };
  }
  if (/\b(?:i|we)\s+(?:lend|loan)\b|\bloan\s+(?:them|him|her)\b/i.test(t)) {
    return { kind: 'loan', amount, dueDays: due, terms: t.slice(0, 80) };
  }
  if (/\brepay\b|\bpay\s+(?:you\s+)?back\b|\bpay\s+(?:the\s+)?debt\b/i.test(t)) {
    return { kind: 'repay', amount, dueDays: due, terms: t.slice(0, 80) };
  }
  if (/\bcollect\b|\bpay\s+me\s+back\b|\bowe\s+me\b/i.test(t)) {
    return { kind: 'collect', amount, dueDays: due, terms: t.slice(0, 80) };
  }
  // T10AB — "I swear I'll break your fingers" is a threat oath, not a promise deal.
  if (/\bpromise\b|\bi\s+swear\s+to\b/i.test(t)) {
    return { kind: 'promise', amount, dueDays: due, terms: t.slice(0, 80) };
  }
    if (/\btrade\b|\bswap\b|\bexchange\b/i.test(t) && !governingQuestion(clause) && !/\b(?:travel|walk|go|head|move|leave|journey|attack|strike|challenge)\b/i.test(t)) {
    return { kind: 'trade', amount, item: null, getItem: null, terms: clause.slice(0, 80) };
  }
  if (/\boffer\b/i.test(t) && !governingQuestion(t)) {
    return { kind: 'promise', amount, dueDays: due, terms: t.slice(0, 80) };
  }
  if (/\bfavou?r\b/i.test(t)) {
    return { kind: 'favour', terms: t.slice(0, 80) };
  }
  return null;
}

function readTone(clause: string): IntentTone | null {
  // Conditional / coercive speech acts (quoted "or I'll…" / death-stake taunt) — same
  // threat family as "or else", not a per-NPC word list.
  if (
    /\b(?:threaten|or\s+else|watch\s+yourself)\b/i.test(clause)
    || /\bor\s+I(?:['\u2019]?ll|\s+will)\b/i.test(clause)
    || /\b(?:about\s+to\s+die|paint\s+the\s+wall|have\s+you\s+gagged)\b/i.test(clause)
  ) {
    return 'threatening';
  }
  if (/\b(?:insult|fool|idiot|shut\s+up)\b/i.test(clause)) return 'rude';
  if (/\b(?:flatter|handsome|wise|brave)\b/i.test(clause)) return 'flattering';
  if (/\b(?:greet|please|thank|friend)\b/i.test(clause)) return 'friendly';
  return null;
}

/** Whole-word hit so a person token ("Vale") does not match inside a place ("Valespire"). */
function wordHit(hay: string, needle: string): number {
  const n = low(needle).trim();
  if (!n || n.length < 2) return -1;
  const re = new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
  const m = low(hay).match(re);
  return m?.index ?? -1;
}

function pickFromPool(clause: string, pool: string[]): string | null {
  let best: string | null = null;
  let bestIdx = Infinity;
  const article = new Set(['the', 'a', 'an']);
  const raw = clause ?? '';
  for (const name of pool) {
    const n = low(name);
    if (n.length < 2) continue;
    const idx = wordHit(clause, n);
    if (idx >= 0 && idx < bestIdx) {
      best = name;
      bestIdx = idx;
      continue;
    }
    // Prefer a contentful token (not an article) so "the priest" does not match every "the …".
    // T10V — "ask the priest" must hit cast "Ash Court priests" (singular ↔ plural role noun).
    // T10Z — proper-name fragments (Quill) only when the player wrote them capitalised — lowercase
    // "quill" (the pen) must not steal Captain Sera Quill's addressee slot.
    const nameParts = name.split(/\s+/);
    const tokens = n.split(/\s+/).filter((w) => w.length > 2 && !article.has(w));
    for (const tok of tokens) {
      const poolTok = nameParts.find((w) => low(w) === tok) ?? tok;
      const properFrag = /^[A-ZÀ-ÖØ-Þ]/.test(poolTok);
      const forms = [tok];
      if (/ies$/i.test(tok) && tok.length > 4) forms.push(tok.replace(/ies$/i, 'y'));
      else if (/s$/i.test(tok) && !/ss$/i.test(tok) && tok.length > 3) forms.push(tok.replace(/s$/i, ''));
      for (const form of forms) {
        const j = wordHit(clause, form);
        if (j < 0 || j >= bestIdx) continue;
        if (properFrag) {
          const span = raw.slice(j, j + form.length);
          if (!span || !/^[A-ZÀ-ÖØ-Þ]/.test(span)) continue;
        }
        best = name;
        bestIdx = j;
      }
    }
  }
  return best;
}

/** Names off the bag list, in the shape the item resolver reads. */
const asCarried = (names: string[]) => names.map((name) => ({ id: name, name }));

/** The listed item a clause means. A capitalised word that names a different one of its kind is not this one. */
function pickItem(clause: string, items: string[]): string | null {
  const meant = resolveCarriedItem(asCarried(items), clause);
  if (meant) return meant.name;
  const near = pickFromPool(clause, items);
  if (!near) return null;
  const tail = near.trim().split(/\s+/).pop()!;
  const qualifier = (clause ?? '').match(new RegExp(`\\b([A-Z][\\w'’-]+)(?:\\s+[A-Z][\\w'’-]+)*\\s+${escapeRe(tail)}\\b`))?.[1];
  return qualifier && !low(near).includes(low(qualifier)) && !/^(?:The|My|I|A|An)$/.test(qualifier) ? null : near;
}

/**
 * Quoted words the player typed (double or single); never a paraphrase.
 * Only a speech-framed quote counts — a mention like `not "yet"` is not PC speech,
 * and `waiting for you to say something` is not PC say `"something"` (T10L).
 * Ask/chip paraphrases are never say (T10L — no `You said, "Ask if…"` / chip echo).
 * SRD 5.2.1 Communicating — "The speaker can say anything they want…" (WotC SRD 5.2.1, CC BY 4.0).
 */
/**
 * T10U — last truly unclosed opening quote (pair-depth). A closer after a finished
 * `"…!"` must not reopen and swallow a trailing action adjunct (`while scanning…`).
 */
function trailingUnclosedQuoteSpan(t: string): string | null {
  let depth = 0;
  let openAt = -1;
  let kind: '"' | "'" | null = null;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]!;
    if (kind === null) {
      if (ch === '"' || ch === '\u201c') {
        kind = '"';
        depth = 1;
        openAt = i;
      } else if (
        (ch === "'" || ch === '\u2018')
        && !(isWordChar(t[i - 1]) && isWordChar(t[i + 1]))
      ) {
        kind = "'";
        depth = 1;
        openAt = i;
      }
      continue;
    }
    if (kind === '"') {
      if (ch === '"' || ch === '\u201d') {
        depth = 0;
        kind = null;
        openAt = -1;
      }
      continue;
    }
    if (ch === "'" || ch === '\u2019') {
      const prev = t[i - 1];
      const next = t[i + 1];
      if (isWordChar(prev) && isWordChar(next)) continue;
      if (isWordChar(next) && !isWordChar(prev)) continue;
      depth = 0;
      kind = null;
      openAt = -1;
    }
  }
  if (depth !== 1 || openAt < 0) return null;
  return extractQuotedSpan(t.slice(openAt));
}

function extractSay(clause: string): string | null {
  const t = (clause ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  // Clause that is itself a quoted utterance (incl. unclosed → end of line).
  if (/^["'“‘]/.test(t)) {
    return extractQuotedSpan(t);
  }
  // Quote after a speech verb — stems match clauseHasSpeechMarker (shouting / yelling / …).
  // Optional comma: `call out, '…'`. Unquoted rest after the verb is never say (T10J / T10L).
  // extractQuotedSpan stops at the closer, so `shouting "…!" while scanning…` keeps only the quote.
  const after = t.match(
    /\b(?:say|said|tell|shout(?:ing)?|yell(?:ing)?|whisper(?:ing)?|call(?:ing)?\s+out)\b[,:]?\s+(.+)$/i
  );
  if (after?.[1]) {
    return extractQuotedSpan(after[1].trim());
  }
  // T10R — trailing utterance after an act (`…on the table. "Oskar, look…` already split;
  // same-clause `…lap. "Stop hiding…` without a speech verb still counts when substantial).
  // T10U — only a truly unclosed opener; never reinterpret a finished closer as a new open.
  const inner = trailingUnclosedQuoteSpan(t);
  if (inner) {
    const words = inner.split(/\s+/).filter(Boolean);
    if (words.length >= 3 || /[.!?…]$/.test(inner)) {
      return inner;
    }
  }
  return null;
}

/** Strip PC quoted spans — body names are speech content, not the listener (except vocative). */
function clauseWithoutQuotedSpeech(clause: string): string {
  return (clause ?? '')
    .replace(/"[^"]*"/g, ' ')
    .replace(/\u201c[^\u201d]*\u201d/g, ' ')
    .replace(/'[^']*'/g, ' ')
    .replace(/\u2018[^\u2019]*\u2019/g, ' ')
    // Unclosed trailing quote (T10R / T10L) — rest of clause is still utterance content.
    .replace(/["\u201c\u2018][^"\u201d\u2019]*$/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Leading vocative in a PC quote (`"Oskar, look…"`) — name + comma/! right after the opener.
 * Mid-quote names (`who pays Yara`) are topics, not this shape.
 */
function leadingQuoteVocative(clause: string, pools: string[][]): string | null {
  const m = (clause ?? '').match(
    /["'\u201c\u2018]\s*([A-Za-z][\w'-]*(?:\s+[A-Za-z][\w'-]*){0,2})\s*[,!]/,
  );
  if (!m?.[1] || /^(?:if|whether|what|who|where|why|how|about)\b/i.test(m[1])) return null;
  for (const pool of pools) {
    const hit = pickFromPool(m[1], pool) ?? pickFromPool(`the ${m[1]}`, pool);
    if (hit) return hit;
  }
  return null;
}

/**
 * T10L / T10R-fix — who the player spoke to: ask/talk-to / possessive / quote vocative,
 * not a name that only appears as the topic of the question (`find Commander Rusk`, `who pays Yara`).
 * Framed address + vocative may resolve against the full roster (absent → absence cue).
 * Fallback pool hits only people here; quote *body* is never an addressee source.
 */
function speechAddressee(
  clause: string,
  listenPool: string[],
  roster: string[] = listenPool,
): string | null {
  const addressPools = [listenPool, roster];
  // Address framing lives outside the PC utterance (T10C: "…to Vessa and say, '…Yara.'").
  const spokenAt = clauseWithoutQuotedSpeech(clause);
  const framed = spokenAt.match(
    /\b(?:ask|tell|talk\s+to|speak\s+to|address|promise)\s+(?:the\s+)?([A-Za-z][\w'-]*(?:\s+[A-Za-z][\w'-]*){0,2})/i,
  ) ?? spokenAt.match(
    /\b(?:offer|sell|give|promise)\b[\s\S]{0,48}\bto\s+(?:the\s+)?([A-Za-z][\w'-]*(?:\s+[A-Za-z][\w'-]*){0,2})/i,
  );
  if (framed?.[1] && !/^(?:if|whether|what|who|where|why|how|about)\b/i.test(framed[1])) {
    for (const pool of addressPools) {
      const hit =
        pickFromPool(framed[1], pool) ?? pickFromPool(`the ${framed[1]}`, pool);
      if (hit) return hit;
    }
  }
  if (/\b(?:ask|tell|talk|speak)\b/i.test(spokenAt)) {
    const poss = spokenAt.match(/\b(?:the\s+)?([A-Za-z][\w'-]*)'s\b/i);
    if (poss?.[1]) {
      for (const pool of addressPools) {
        const hit =
          pickFromPool(poss[1], pool) ?? pickFromPool(`the ${poss[1]}`, pool);
        if (hit) return hit;
      }
    }
  }
  // `"Oskar, look…"` — vocative is the listener; `"…who pays Yara"` is not.
  const vocative = leadingQuoteVocative(clause, addressPools);
  if (vocative) return vocative;
  // Drop topic tails so "find Commander Rusk" does not steal the addressee slot.
  const withoutTopic = spokenAt
    .replace(/\b(?:find|where(?:\s+(?:to\s+)?find)?|about|regarding|concerning)\s+.+$/i, '')
    .replace(/\bif\s+(?:he|she|they)\s+knows?\b.+$/i, '');
  // Present listeners only — roster names mentioned as topics must not win the slot.
  return pickFromPool(withoutTopic.trim() || spokenAt, listenPool);
}

/** Explicit speech marker — multi-step classification never uses the broad first-person protest heuristic. */
function clauseHasSpeechMarker(clause: string): boolean {
  const t = (clause ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return false;
  if (/^["'“]/.test(t)) return true;
  // Stem forms (asking / telling / speaking) count — `\bask\b` alone missed "asking if…" (T10P).
  if (
    /\b(?:say|said|asking|ask|telling|tell|speaking|speak|talking|talk|shout(?:ing)?|yell(?:ing)?|whisper(?:ing)?|call(?:ing)?\s+out|greet(?:ing)?)\b/i.test(
      t,
    )
  ) {
    return true;
  }
  // T10R — a trailing quoted utterance on an act clause is still speech.
  if (extractSay(t)) return true;
  return false;
}

function nameIsPresent(name: string | null | undefined, ctx: IntentSheetContext): boolean {
  const n = low(name ?? '').trim();
  if (!n) return false;
  // Legacy callers with no present list: any sheet person may listen.
  const pool = ctx.present != null ? ctx.present : ctx.people;
  if (!pool.length) return false;
  return pool.some((p) => {
    const pl = low(p);
    return pl === n || pl.includes(n) || n.includes(pl);
  });
}

function extractTopic(clause: string): string | null {
  const m = clause.match(/\b(?:about|regarding|concerning)\s+(.+)$/i);
  if (m?.[1]) return m[1].replace(/[.!?]+$/, '').trim().slice(0, 80);
  return null;
}

function extractDestination(clause: string, ctx: IntentSheetContext): string | null {
  const going = typedDestination(clause, ctx.destinations ?? ctx.places);
  if (going) return going;
  const toward = clause.match(
    /\b(?:to|toward|towards|into)\s+(?:the\s+)?(.+?)(?=\s*,\s*ready\b|[.!?]|$)/i
  );
  const raw = (toward?.[1] ?? '').replace(/\s+/g, ' ').trim() || pickFromPool(clause, ctx.places);
  return raw || null;
}

/**
 * False-authority / cover claim spoken to someone ("tell the guard the captain sent me").
 * Structural speech act — not a keyword maze; requires a tell/say frame + third-party send/authorize.
 */
function isFalseAuthorityClaim(clause: string): boolean {
  const t = (clause ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return false;
  // "I tell X … sent me" / "tell X that Y sent/authorized"
  if (
    /\b(?:tell|told|saying|say\s+to|inform)\b/i.test(t)
    && /\b(?:sent\s+me|sent\s+us|authorized|sent\s+here|with\s+(?:the\s+)?(?:captain|commander|king|queen|lord|lady|boss)(?:\s+\w+)?(?:\s+sent)?)\b/i.test(
      t,
    )
  ) {
    return true;
  }
  // Disguise props + spoken cover ("fake mustache" … "I'm here to…") stay buy/talk; lie verbs above cover explicit.
  if (isOpeningClaimChip(t)) return false;
  if (/\b(?:pretend|pass\s+(?:myself|ourselves)\s+off)\b/i.test(t)) return true;
  if (/\bclaim\b/i.test(t) && /\b(?:sent\s+me|authorized|i(?:'| a)m (?:the|here as)|cover)\b/i.test(t)) return true;
  return false;
}

/** Commercial stake speech (haggle / fare / price) aimed at a person — Barter family. */
function isCommercialStakeSpeech(clause: string, ctx?: IntentSheetContext): boolean {
  return /\b(?:pay|price|passage|fare|coin|haggle|bargain|discount|buy\s+some\s+silence)\b/i.test(
    maskKnownEntities(clause ?? '', ctx),
  );
}

const ATTACK_OBJECT = /\b(?:attack|strike|slash|stab|shoot|fight|hit|melee|swing|grapple|shove|punch|wrestle|hunt|kill|slay|defeat|confront)(?:s|ing)?\s+(?:(?:\w+\s+){0,4}?at\s+|against\s+|with\s+(?:my|the|an?)\s+(?:\w+\s+){1,3}?(?:at|against)\s+)?(.+)$/i;
const LOOK_OBJECT = /\b(?:look(?:ing)?\s+(?:closely\s+)?(?:at|over|toward|towards)|examin(?:e|ing)|inspect(?:ing)?|study(?:ing)?|search(?:ing)?|scan(?:ning)?|observ(?:e|ing)|watch(?:ing)?)\s+(.+)$/i;
const OBJECT_ENDS = /[,.;:!?]|\b(?:near|nearby|beside|by|with|before|after|behind|alongside|at|in|on|from|while|and|then|for|to|around|outside|inside|under|next|using|as|until|so|who|that|which)\b/i;

function objectAfter(clause: string, verb: RegExp): string | null {
  const phrase = (clause ?? '').replace(/\s+/g, ' ').trim().match(verb)?.[1] ?? '';
  const end = phrase.search(OBJECT_ENDS);
  const object = (end >= 0 ? phrase.slice(0, end) : phrase).replace(/^(?:the|an?|that|this)\s+/i, '').trim();
  return !object || /^(?:them|him|her|it|back|foe|enemy|nearest foe)$/i.test(object) ? null : object;
}

/** Who or what an attack is aimed at: the words right after its verb. Someone standing near it is not the target. */
export function attackObject(clause: string): string | null {
  return objectAfter(clause, ATTACK_OBJECT);
}

const ATTACKS = /\b(?:attack|strike|slash|stab|shoot|fight|melee|punch|kill|slay|defeat)(?:s|ing)?\b/i;
const AT_THEM = /\b(?:attack|strike|slash|stab|shoot|fight|hit|punch|kill|slay|defeat)(?:s|ing)?\s+(?:at\s+)?(?:him|her|them)\b/i;

/**
 * The words that say who a line is done to. For an attack, only what it is aimed at, and with no name or pronoun
 * the blow is meant for a foe: nobody standing here may be guessed as its target.
 */
export function actAim(line: string): { words: string; guess: boolean } {
  const object = attackObject(line);
  if (object) return { words: object, guess: false };
  const guess = !ATTACKS.test(line) || AT_THEM.test(line);
  return { words: guess ? line : '', guess };
}

/** The words a physical act is done to. The rest of the clause only says where it stands. */
function actObject(action: IntentStepAction, clause: string): string {
  const object = action === 'attack' ? attackObject(clause)
    : action === 'observe' || action === 'search' || action === 'inspect' ? objectAfter(clause, LOOK_OBJECT)
      : null;
  return object ?? clause;
}

function classifyStepAction(clause: string, ctx: IntentSheetContext): IntentStepAction {
  if (looksLikeStatSpendLine(clause)) return 'stat_spend';
  if (/\b(?:push|go|press)\s+deeper\b/i.test(clause) && !executedAttackVerb(clause)) return 'move';
  if (isOpeningClaimChip(clause)) return 'other';
  if (isSystemReadClause(clause, ctx)) return 'system_read';
  if (addressedQuestion(clause) || (governingQuestion(clause) && !isRetrospectiveRead(clause))) {
    if (/\bask\b/i.test(clause) || /\b(?:where|what|whether|who|why|how)\b/i.test(clause)) return 'ask_about';
    return 'talk';
  }
  if (isRetrospectiveRead(clause) || /\btake\s+stock\b/i.test(clause)) return ctx.engineMode === 'litrpg' && /\btake\s+stock\b/i.test(clause) ? 'system_read' : 'status_read';
  if (personInsightTarget(clause, ctx) || (/^read\s+[A-Z]/i.test(clause) && !/\bread\s+(?:the|a|an)\b/i.test(clause))) return 'insight';
  if (opensByTravelling(clause, ctx.destinations ?? ctx.places, ctx.here, [...ctx.people, ...(ctx.present ?? [])])) return 'move';
  if (/\bmediate\b/i.test(clause)) return 'mediate';
  if (isReadinessOnly(clause) && /\b(?:climb|go|head|move|walk)\b/i.test(clause)) return 'move';
  if (isWeaponDrawPrep(clause)) return 'attack';
  if (spokenChallengeOrCall(clause)) return 'talk';
  if (/\bcall(?:ing)?\s+out\b/i.test(clause) && /\b(?:lie|liar|lying)\b/i.test(clause)) return 'talk';
  if (/\b(?:i\s+refuse|refuse the|i\s+decline|decline the|no thanks)\b/i.test(clause)) return 'refuse';
  if (/\bwho are you\b/i.test(clause)) return 'talk';
  const deal = readDeal(clause, ctx);
  const travelAct = /\b(?:travel|walk|go|head|move|leave|journey)\b/i.test(clause) && !/\b(?:buy|sell|trade|offer|haggle|barter)\b/i.test(maskKnownEntities(clause, ctx));
  if (deal && !travelAct && !/\?|\bwhether\b|\bif\b/i.test(clause)) return 'deal';
  if (/\boffer\b/i.test(clause) && /\bif\b/i.test(clause) && !travelAct) return 'deal';
  if (craftProductFromClause(clause, ctx.items, ctx)) return 'craft';
  if (/\bask\s+(?:about|regarding)\b|\bask\s+\w[\w\s'-]{0,30}\s+about\b/i.test(clause)) return 'ask_about';
  // Chip family: Press your standing with <NPC> → persuade (one pattern, not per-chip).
  if (/\bpress\s+(?:your\s+)?standing\s+with\b/i.test(clause)) return 'persuade';
  // Pressing people for a name or an answer is a question, not a swing and not a march.
  if (/\bpress\b/i.test(clause) && /\b(?:for|about)\b/i.test(clause) && !/\bpress\s+deeper\b/i.test(clause)) return 'ask_about';
  if (/\bpersuade\b|\bconvince\b/i.test(clause)) return 'persuade';
  if (/\bintimidate\b|\bthreaten\b/i.test(clause)) return 'intimidate';
  if (/\bdeceive\b|\blie\s+to\b|\bbluff\b/i.test(clause)) return 'deceive';
  if (isFalseAuthorityClaim(clause)) return 'deceive';
  if (/\bsneak\b|\bstealth\b/i.test(clause)) return 'sneak';
  if (/\bbuy\b|\bpurchase\b|\bbarter\b/i.test(clause)) return 'buy';
  // "Drink a potion to heal" is the potion's work, not a healing art.
  if (/\bheal\b/i.test(clause)) return resolveCarriedConsumable(asCarried(ctx.items), clause) ? 'use_item' : 'heal';
  // M6 — steal verbs classify as take (engine resolves Sleight of Hand on the spine).
  // Body-part "my palm" / "his palm" is not the pickpocket verb.
  if (/\b(steal|pickpocket|filch|swipe)\b/i.test(clause)) return 'take';
  if (/\bpalm\b/i.test(clause) && !/\b(?:my|your|his|her|their|a|the)\s+palms?\b/i.test(clause)) {
    return 'take';
  }
  if (/\btake\s+stock\b/i.test(clause)) return ctx.engineMode === 'litrpg' ? 'system_read' : 'status_read';
  // "Take a long rest" is rest. The leading take is not picking up an object.
  if (/\b(?:long|short|brief)\s+rest\b|\btake\s+(?:a\s+)?(?:long\s+|short\s+|brief\s+)?rest\b|\brest\s+for\s+the\s+night\b|\b(?:sleep|make camp|bed down)\b/i.test(clause)) return 'rest';
  if (/\bcheck(?:s|ed|ing)?\s+(?:myself|my(?:self)?|wounds|injuries|what)\b/i.test(clause)) return 'inspect';
  if (/\bpoint me (?:at|to)\b/i.test(clause)) return 'ask_about';
  // Asking to be taken on for work is talk. A living person is not a loot target.
  if (/\b(?:apprentice|apprenticeship|hire me|work for|take me on)\b/i.test(clause)) return 'talk';
  // Searching, scrapping, or taking is that act. A later "use" in the same line does not wear or spend a carried item.
  if (/\b(?:search|scrap|look for|take|pick\s+up|grab)\b/i.test(clause) && !/\b(?:equip|wield|wear|put on)\b/i.test(clause)) {
    return /\b(?:search|scrap|look for)\b/i.test(clause) ? 'search' : 'take';
  }
  if (/\btake\b|\bpick\s+up\b|\bgrab\b/i.test(clause)) return 'take';
  if (/\bparley\b|\btalk\s+(?:it|them)\s+down\b|\bnegotiate\b/i.test(clause)) return 'persuade';
  // Looking for stairs or a passage is a search. "Passage" is not a fare unless the line is about paying.
  if (SEEK_VERB.test(clause) && !pickFromPool(soughtPhrase(clause), [...(ctx.present ?? []), ...ctx.people])) return 'search';
  // Haggle / fare speech without an explicit buy verb still counts as persuade→barter upstream.
  if (isCommercialStakeSpeech(clause, ctx) && !/\b(?:where|what|who|why|how)\b/i.test(clause)) {
    return 'persuade';
  }
  if (/\brecall\b|\bwhat\s+did\s+\w+\s+tell\b/i.test(clause)) return 'recall';
  // Explicit speech only — never the broad first-person protest heuristic (that ate physical clauses).
  if (clauseHasSpeechMarker(clause)) return 'talk';
  if (executedAttackVerb(clause)) return 'attack';
  if (confrontsPerson(clause, ctx)) {
    const who = low((clause.match(CONFRONTED_PERSON)?.[1] ?? '').replace(/['’]s$/, '')).trim();
    const hostile = (ctx.hostiles ?? []).some((name) => {
      const n = low(name);
      return !!who && (n === who || n.includes(who) || who.includes(n));
    });
    // Confronting a living hostile is the fight. Confronting a person who is not hostile stays talk.
    return hostile ? 'attack' : 'talk';
  }
  const performed = performedActionText(clause) || clause;
  // Looking for a person is watching for them. Looking for anything else is a search.
  if (SEEK_VERB.test(performed) && !pickFromPool(soughtPhrase(performed), [...(ctx.present ?? []), ...ctx.people])) return 'search';
  for (const rule of RULES) {
    if (rule.kind === 'talk' || rule.kind === 'attack') continue;
    if (rule.re.test(performed)) {
      return rule.kind as IntentStepAction;
    }
  }
  return 'other';
}

/**
 * ONE reader: free text → ordered steps (max 6) + claims + system_text.
 * Never rejects. Claims and system text never become steps.
 * Engine guards: addressee / target / destination from player words or sheet; last addressee carries over.
 */
export function parsePlayerSteps(
  input: string,
  ctx: IntentSheetContext = { people: [], places: [], items: [] }
): IntentRead {
  const text = (input ?? '').replace(/\s+/g, ' ').trim();
  const claims: string[] = [];
  const systemText: string[] = [];
  if (!text) return { steps: [], claims, systemText, scale: 'normal' };

  const chip = chipActionPlan(text, ctx);
  if (chip) return { steps: chip, claims, systemText, scale: 'normal' };

  const clauses = governingQuestion(text) || craftActClause(text, ctx) || (isRetrospectiveRead(text) && !addressedQuestion(text)) ? [text] : splitClauses(text);
  const draft: IntentStep[] = [];
  // Listeners = present when the sheet stamped it (empty = alone); else legacy people pool.
  const listenPool = ctx.present != null ? ctx.present : ctx.people;
  // T10AB — "grab his collar" after naming Silas in a prior clause of the same message.
  let priorPerson: string | null = null;
  for (const clause of clauses) {
    if (isSystemFacingText(clause)) {
      systemText.push(clause);
      continue;
    }
    if (isClaimClause(clause)) {
      claims.push(clause);
      continue;
    }
    const deal = readDeal(clause, ctx);
    let action = classifyStepAction(clause, ctx);
    const say = extractSay(clause);
    const topic = extractTopic(clause);
    const tone = readTone(clause);
    // Speech addressee only from people here — memories/roster names are not listeners.
    const speechLike =
      action === 'talk'
      || action === 'ask_about'
      || action === 'persuade'
      || action === 'intimidate'
      || action === 'deceive'
      || action === 'refuse'
      || !!deal
      || !!say;
    // T10R — resolve aimed/physical targets against the full people roster, then presence
    // decides reaction vs absence (listenPool alone misses "the priest" aimed while underway).
    // Speech: framed address may use roster; fallback is presence-only and ignores quote topics.
    const roster = [...new Set([...(listenPool ?? []), ...(ctx.people ?? [])])].filter(Boolean);
    let peopleHit = speechLike
      ? speechAddressee(clause, listenPool ?? [], roster.length ? roster : (listenPool ?? []))
      : pickFromPool(actObject(action, clause), roster.length ? roster : listenPool);
    // Possessive body-grab ("grab his collar") inherits the person named earlier in this message.
    if (
      !peopleHit
      && priorPerson
      && /\b(his|her|their)\s+(collar|throat|arm|wrist|coat|shirt)\b/i.test(clause)
    ) {
      peopleHit = priorPerson;
    }
    if (peopleHit) priorPerson = peopleHit;
    let destination: string | null = null;
    let target: string | null = null;
    let addressee: string | null = null;
    if (action === 'move' || action === 'sneak') {
      destination = extractDestination(clause, ctx);
    } else if (action === 'use_item' || action === 'take' || action === 'buy') {
      // "Col Elder's package" and "the package from Col Elder" take the package.
      // The holder is the addressee, not the thing taken.
      const heldLoad = action === 'take'
        ? clause.match(/\b([A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)*)['’]s\s+([A-Za-z][\w\s-]{1,40}?)(?:[.!?]|$)/)
        : null;
      const takenFrom = action === 'take' && !heldLoad
        ? clause.match(/\b(?:take|collect|receive|accept|get|fetch|pick\s+up)\s+(?:the\s+|a\s+|an\s+)?(.+?)\s+from\s+(.+?)(?:[.!?]|$)/i)
        : null;
      const holder = (takenFrom?.[2] ?? '').trim();
      const holderHere = !!holder && [...(ctx.people ?? []), ...(ctx.present ?? [])].some((name) => {
        const known = name.trim().toLowerCase();
        const said = holder.toLowerCase();
        return known.length >= 3 && (said === known || said.includes(known) || known.includes(said));
      });
      target = (heldLoad?.[2] ?? '').trim()
        || (holderHere ? (takenFrom?.[1] ?? '').trim() : '')
        || (pickItem(clause, ctx.items) ?? peopleHit);
      if (heldLoad?.[1]) peopleHit = peopleHit ?? heldLoad[1];
      if (holderHere) peopleHit = peopleHit ?? holder;
      // Aimed-at person on a toss/give/wink still needs the addressee slot for presence.
      // Person-aimed take/grab stays `take` at parse (T10X); typedFreeText resolves grapple/threat.
      // An item hit (opening offer / kit) is the take target; do not promote the giver to target.
      if (peopleHit && target && target !== peopleHit) addressee = peopleHit;
      else if (peopleHit && !pickItem(clause, ctx.items)) addressee = peopleHit;
      // Buy/quote after a gesture at someone inherits that listener (compound disguise+buy).
      else if (action === 'buy' && priorPerson) addressee = priorPerson;
    } else if (action === 'insight') {
      target = personInsightTarget(clause, ctx) ?? peopleHit;
      addressee = null;
    } else if (action === 'status_read' || action === 'system_read') {
      target = null;
      addressee = null;
    } else if (action === 'attack' || action === 'search' || action === 'observe' || action === 'stat_spend' || action === 'stat_refuse') {
      target = peopleHit ?? pickItem(clause, ctx.items) ?? pickFromPool(clause, ctx.places);
      if (peopleHit && action !== 'observe') addressee = peopleHit;
    } else if (action === 'craft') {
      target = craftProductFromClause(clause, ctx.items, ctx);
    } else {
      // T10Z — physical/other: a held item noun wins over a surname collision ("quill" ≠ Quill).
      const itemHit = !speechLike ? pickItem(clause, ctx.items) : null;
      if (itemHit && !peopleHit) {
        target = itemHit;
        addressee = null;
      } else if (itemHit && peopleHit) {
        const itemAt = wordHit(clause, itemHit);
        const personAt = wordHit(clause, peopleHit);
        if (itemAt >= 0 && (personAt < 0 || itemAt <= personAt)) {
          target = itemHit;
          addressee = null;
        } else {
          addressee = peopleHit;
          target = peopleHit;
        }
      } else {
        addressee = peopleHit;
        target = peopleHit;
      }
    }
    if (deal && !addressee) addressee = peopleHit ?? priorPerson;
    if (say && !addressee) addressee = peopleHit ?? priorPerson;
    // Speech / buy with no name this clause inherits the person aimed in an earlier clause.
    if (
      !addressee
      && priorPerson
      && (speechLike || action === 'buy' || action === 'persuade' || action === 'deceive' || action === 'intimidate')
    ) {
      addressee = priorPerson;
      if (!target) target = priorPerson;
    }
    // T10AB — free-typed blade/pin/grip (or cutting off escape) as `other` at a present person
    // resolves as intimidate/grapple (SRD), not a content-free General athletics shrug.
    // Person-aimed take/grab stays `take` (T10X non-loot). Plain talk with threatening tone stays
    // `talk` (M3 speech economy / SRD Communicating); useSkillFromStep still reads tone for rolls.
    const coerceWho = peopleHit ?? priorPerson;
    const helpfulCraft = /\b(?:offer|repair|mend|fix|sharpen|craft)\b/i.test(clause)
      && !/\b(?:threaten|intimidate|grab|grip|collar|grapple)\b/i.test(clause);
    // A name such as "Hired Blade" is not a drawn blade. Threat words count only outside known names.
    const threatClause = maskKnownEntities(clause, {
      people: roster,
      present: listenPool ?? [],
      places: ctx.places ?? [],
      items: ctx.items ?? [],
    });
    if (
      (action === 'other' || action === 'talk')
      && coerceWho
      && !helpfulCraft
      && /\b(grab|grip|squeez(?:e|ing)|collar|grapple|pin|throat|blade|dagger|sword|knife|cut\s+off\s+\w+['']?s?\s+escape|cut\s+off\s+\w+['']?s?\s+whisper)\b/i.test(
          threatClause,
        )
    ) {
      action = 'intimidate';
      addressee = coerceWho;
      target = coerceWho;
    }
    // Threat/grab steps win over a soft promise-deal parse of the same clause.
    const useDeal = !!deal
      && action !== 'intimidate'
      && action !== 'attack'
      && action !== 'take'
      && action !== 'ask_about'
      && action !== 'talk'
      && action !== 'refuse'
      && action !== 'move'
      && action !== 'sneak'
      && action !== 'craft'
      && action !== 'inspect'
      && action !== 'observe'
      && action !== 'system_read'
      && action !== 'rest'
      && action !== 'use_item'
      && !governingQuestion(clause);
    draft.push({
      action: useDeal ? 'deal' : action,
      target,
      addressee,
      topic,
      // T10L — only quoted say; never the whole ask/chip clause as PC says exactly.
      say,
      destination,
      tone,
      deal: useDeal ? deal : null,
      clause,
    });
  }

  // Engine-side guards (proto idea): refs must come from player words or the sheet.
  // Carry-over / named addressee only sticks when that person is actually present.
  let lastWho = ctx.lastAddressee?.trim() || null;
  if (lastWho && !nameIsPresent(lastWho, ctx)) lastWho = null;
  const steps: IntentStep[] = [];
  for (const st of draft) {
    const clause = st.clause ?? text;
    let addressee = groundRef(st.addressee, clause, ctx) ?? groundRef(st.addressee, text, ctx);
    const target = groundRef(st.target, clause, ctx) ?? groundRef(st.target, text, ctx);
    let destination = groundRef(st.destination, clause, ctx) ?? groundRef(st.destination, text, ctx);
    const speechLike =
      st.action === 'talk'
      || st.action === 'ask_about'
      || st.action === 'persuade'
      || st.action === 'intimidate'
      || st.action === 'deceive'
      || st.action === 'deal'
      || st.action === 'refuse'
      || st.action === 'buy';
    if (!addressee && speechLike) {
      // Carry-over when the player names nobody this clause — only if still here.
      addressee = lastWho;
    }
    // T10R — keep an absent named addressee on the step so buildClauseWriterFact can emit
    // "No one present to answer" (nulling here made pebble/wink/toss invent them as present).
    // Carry-over only sticks when they are actually here.
    if (addressee && nameIsPresent(addressee, ctx)) {
      if (inPlayerText(addressee, text)) lastWho = addressee;
      else if (onSheet(addressee, ctx) && inPlayerText(addressee, clause)) lastWho = addressee;
    }

    let action = st.action;
    let unplacedMove = false;
    if ((action === 'move' || action === 'sneak') && !destination) {
      // A move with no named/described destination does not travel.
      // Push deeper stays exploration even when the floor ahead is unnamed.
      if (/\b(?:push|go|press)\s+deeper\b/i.test(clause) && !/\b(?:attack|strike|hit|swing|fight)\b/i.test(clause)) {
        destination = null;
      } else {
        unplacedMove = true;
        action = 'other';
        destination = null;
      }
    }
    steps.push({
      ...st,
      action,
      addressee: addressee,
      target: target,
      destination,
      unplacedMove,
      deal: st.deal && DEAL_KINDS.includes(st.deal.kind) ? st.deal : null,
    });
    if (steps.length >= MAX_STEPS) break;
  }

  const planned = collapseActionPlan(steps);
  // Pure claims/system with no actionable step → empty steps (resolver records "nothing the world can act on").
  return {
    steps: planned.slice(0, MAX_STEPS),
    claims,
    systemText,
    scale: 'normal',
  };
}

/** A purpose clause after a persuade is the same request, not a second action. */
function foldPersuadePurpose(steps: IntentStep[]): IntentStep[] {
  const out: IntentStep[] = [];
  for (const step of steps) {
    const prev = out[out.length - 1];
    const clause = (step.clause ?? '').trim();
    const purpose = step.action === 'other'
      && !!prev
      && prev.action === 'persuade'
      && !/^(?:i|we)\b/i.test(clause)
      && !/\b(?:attack|strike|take|search|talk|ask|go|travel|persuade|parley|flee|wait|rest|hide)\b/i.test(clause);
    if (purpose && prev) {
      prev.clause = `${prev.clause ?? ''} and ${clause}`.trim();
      continue;
    }
    out.push({ ...step });
  }
  return out;
}

/** Draw prep attaches to an executed attack. A later sequenced attack stays its own step. */
function collapseActionPlan(steps: IntentStep[]): IntentStep[] {
  steps = foldPersuadePurpose(steps);
  const executedAttack = steps.some((step) => step.action === 'attack' && !isWeaponDrawPrep(step.clause ?? ''));
  if (!executedAttack && !steps.some((step) => step.action === 'attack')) return steps;
  const out: IntentStep[] = [];
  let keptAttack = false;
  for (const step of steps) {
    const clause = step.clause ?? '';
    if (isWeaponDrawPrep(clause) && executedAttack) continue;
    if (step.action === 'attack') {
      const sequenced = /\b(?:then|again|next)\b/i.test(clause);
      if (keptAttack && !sequenced) continue;
      keptAttack = true;
    }
    out.push(step);
  }
  return out.length ? out : steps;
}

/** Map a step onto the legacy single PlayerIntent (chips / checkMath). Specialised actions keep their own label. */
export function intentFromStep(step: IntentStep): PlayerIntent {
  const commercialPersuade = step.action === 'persuade'
    && /\b(?:haggle|barter|bargain|price|passage|fare)\b/i.test(step.clause ?? '')
    && !/\b(?:ask|tell|speak|talk)\b/i.test(step.clause ?? '');
  const kind: IntentKind =
    commercialPersuade
      ? 'other'
      : step.action === 'ask_about'
    || step.action === 'persuade'
    || step.action === 'intimidate'
    || step.action === 'deceive'
    || step.action === 'deal'
    || step.action === 'recall'
      ? 'talk'
      : step.action === 'system_read' || step.action === 'stat_spend' || step.action === 'stat_refuse' || step.action === 'inspect' || step.action === 'insight' || step.action === 'status_read'
        ? 'observe'
        : step.action === 'craft'
          ? 'other'
          : step.action === 'sneak' || step.action === 'take' || step.action === 'buy' || step.action === 'heal'
            ? step.action === 'sneak'
              ? 'move'
              : step.action === 'buy' || step.action === 'heal'
                ? 'use_item'
                : 'search'
            : (step.action as IntentKind);
  const specialised = step.action === 'system_read' || step.action === 'stat_spend' || step.action === 'stat_refuse' || step.action === 'craft' || step.action === 'ask_about' || step.action === 'deal' || step.action === 'insight' || step.action === 'status_read' || step.action === 'buy' || step.action === 'mediate' || step.action === 'heal';
  const targets = [step.addressee, step.target, step.destination].filter(Boolean) as string[];
  const wait = step.action === 'observe' && /\b(wait|pause|stand\s+still)\b/i.test(step.clause ?? '');
  return {
    kind: kind in { observe: 1, move: 1, talk: 1, attack: 1, use_item: 1, cast: 1, rest: 1, search: 1, flee: 1, refuse: 1, other: 1 }
      ? kind
      : 'other',
    label: wait ? WAIT_INTENT_LABEL : specialised ? step.action : (step.deal ? `Deal (${step.deal.kind})` : step.action),
    targets: targets.slice(0, 3),
    itemName: step.deal?.item ?? undefined,
  };
}

/** Describe a step for TurnLog / FactSheet beat lines. */
export function describeIntentStep(step: IntentStep): string {
  return [
    step.action,
    step.target,
    step.addressee && step.addressee.trim().toLowerCase() !== (step.target ?? '').trim().toLowerCase()
      ? `to ${step.addressee}`
      : '',
    step.topic,
    step.destination ? `-> ${step.destination}` : '',
    step.deal ? `deal:${step.deal.kind}` : '',
    step.unplacedMove ? '(unplaced move)' : '',
  ]
    .filter(Boolean)
    .join(' ');
}
