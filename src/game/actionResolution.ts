import {
  isAskNearbyPerson,
  isSpeechOrProtest,
  primaryActionClause,
  type PlayerIntent,
} from './intentParser';
import { buildFactLockRetryBlock, type FactLockViolation } from './factLocks';
import { stripChoiceList } from './parser';
import { isOfferOnlyUnansweredBeat } from './offerOnlyAsk';
import { terminalFightOutcome } from './engineResult';

export { playerFacingLocation } from './locationName';
export { isOfferOnlyUnansweredBeat } from './offerOnlyAsk';

/** Every player action needs a concrete narrative resolution (retry GM or surgical fact-lock cut). */

const BRIDGE_MARKERS =
  /you follow through(?:\s+on that)?|the moment settles as you take in what changed|you press for clarity —|you commit to the action|the immediate result lands in|the result is local and visible|here at england/i;

const DEAD_STUB_MARKERS =
  /slow circuit of|main approach and watch for secondary gaps|opaque remains opaque|ordinary quiet|no fresh landmarks announce themselves|that is what you can act on next|not a blank circuit|you put the question plainly|anything the sheet and the last scene|rather than changing the subject|not a place you traveled to|not a list of what you are carrying|you do not recite your inventory|this is still a cracked city street|the situation has not become a different genre|the last beat holds|the people who were already here are still here|green crystals still split the concrete|the system panel still hangs|you stand still and take in what is around you|ordinary wreckage: torn material|the familiar street is breaking — cracks through walls|shelves (?:are )?(?:overturned|toppled)|broken glass (?:and debris|litter)|glass shards glitter|boots crunching on broken glass|the integration has only just begun/i;

const FOCUS_NOUN =
  /\b(car|van|truck|bus|vehicle|door|gate|alley|panel|tunic|clothes|shirt|jacket|coat|crate|body|corpse|shop|stall|store|market|mart|tesco|entrance|sword|knife|blade|dumpster|window|wreck)\b(?!-)/i;

function proseOnly(text: string): string {
  return stripChoiceList(text)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\[SYSTEM[^\]]*\]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isGenericBridgeNarrative(narrative: string): boolean {
  const prose = proseOnly(narrative);
  if (!prose) return true;
  if (DEAD_STUB_MARKERS.test(prose)) return true;
  if (BRIDGE_MARKERS.test(prose) && prose.length < 280) return true;
  if (BRIDGE_MARKERS.test(prose)) {
    const withoutBridge = prose
      .replace(/you follow through(?:\s+on that)?[^.?!]*[.?!]/gi, '')
      .replace(/the moment settles[^.?!]*[.?!]/gi, '')
      .replace(/you press for clarity —[^.?!]*[.?!]/gi, '')
      .replace(/you commit to the action[^.?!]*[.?!]?/gi, '')
      .replace(/the immediate result lands in[^.?!]*[.?!]/gi, '')
      .trim();
    if (withoutBridge.length < 40) return true;
  }
  return false;
}

const PHYSICAL_PLAY =
  /\b(?:attack|strike|hit|swing|charge|hunt|climb|travel|walk|push deeper|ready(?:\s+weapon)?|spend|allocate|assign|raise|put|rest|recover|drink|heal|repair|mend|sharpen|check myself|keep watch|explore|look for|look around|scout|search|inspect|haggle|barter|bargain|buy|sell|purchase|unspent|stat points?|system panel)\b/i;
const COMMERCIAL_PLAY =
  /\b(?:haggle|barter|bargain|buy|sell|purchase)\b/i;
const SPEECH_ACT =
  /\b(?:ask|tell|say|said|talk(?:\s+to)?|speak(?:\s+to)?|shout(?:ing)?|yell(?:ing)?|whisper(?:ing)?|call(?:ing)?\s+out|greet(?:ing)?)\b/i;

/** Combat, travel, rest, spend, hunt, and explore stay physical even if a tagger says talk. */
export function isPhysicalPlayLine(playerAction: string): boolean {
  const line = (playerAction ?? '').replace(/\s+/g, ' ').trim();
  if (!line) return false;
  if (isAskNearbyPerson(line) || SPEECH_ACT.test(line) || /["\u201c]/.test(line)) return false;
  return PHYSICAL_PLAY.test(line);
}

/** The player spoke to someone: an ask of a nearby person, a talk intent, or an explicit speech act. */
export function isTalkTurn(playerAction: string, intent: PlayerIntent): boolean {
  if (isAskNearbyPerson(playerAction)) return true;
  // 28g — "Wait" / "Ready yourself and watch" are not speech even when the parser tags them as talk.
  const quietAction = /^(?:wait|hold|rest|pause|stay|ready|watch|keep watch)\b/i.test(primaryActionClause(playerAction).trim());
  if (quietAction) return false;
  // Pass 14 — a climb, charge, hunt, rest, or stat spend is never Talk just because intent said talk.
  if (isPhysicalPlayLine(playerAction)) return false;
  // Pass 15 — a barter or purchase is a commercial act, not a Talk completeness turn.
  const commercial = (playerAction ?? '').replace(/\s+/g, ' ').trim();
  if (COMMERCIAL_PLAY.test(commercial) && !SPEECH_ACT.test(commercial) && !/["\u201c]/.test(commercial)) return false;
  if (intent.kind === 'talk') return true;
  // T10V — explicit speech only. The broad isSpeechOrProtest "I …" heuristic treated physical
  // acts (flick / lean / toss) as talk and dumped a motive quote ("she'd said") onto the page.
  const line = (playerAction ?? '').replace(/\s+/g, ' ').trim();
  if (/["\u201c]/.test(line)) return true;
  if (SPEECH_ACT.test(line)) {
    return true;
  }
  return false;
}

/**
 * 28g — why the narrative fails to resolve the player's action, or null when it resolves it.
 * When the engine already resolved the action (fight / flee / parley / rest), the check is that the
 * prose states the engine result — not which verbs it used. Deleted (too strict, guessed from wording):
 * the attack-verb list, the Earth-only "finding cue" vocabulary and the action-word overlap rule.
 */
export function unresolvedActionReason(
  playerAction: string,
  narrative: string,
  intent: PlayerIntent,
  previousNarrative = '',
  engineFact = ''
): string | null {
  const job = primaryActionClause(playerAction);
  const prose = proseOnly(narrative);
  // 28l — a valid short line resolves the action; only a fragment is too short.
  if (!prose || prose.length < 30 || prose.split(/\s+/).filter(Boolean).length < 5) return 'too short';
  if (/^(?:what do you do(?:\s+next)?|what will you do)\s*[?:.]?\s*$/i.test(prose)) return 'question only';
  if (isGenericBridgeNarrative(narrative)) return 'bridge or stub text';
  // 28l — settled flee / parley / rest must be in prose. RC-R1 — terminal fight-close is the combat log, not prose.
  if (ENGINE_OUTCOME_FACT.test(engineFact)) {
    const fightClose = terminalFightOutcome(engineFact);
    if (!(fightClose && fightClose.outcome !== 'escaped')) {
      return proseStatesEngineFact(prose, engineFact) ? null : 'engine result not stated';
    }
  }
  if (/bring the System panel in close/i.test(prose) && !isPanelOnlyAction(playerAction)) return 'panel stub';
  if (isRecycledLookAround(playerAction, intent, prose, previousNarrative)) return 'recycled look-around';
  if (asksIfEveryoneGotGear(playerAction) && !proseAnswersEveryoneGear(prose)) return 'gear question unanswered';
  if (isCreatureWithoutRoom(playerAction, prose)) return 'creature before room';
  if (isHealQuestion(playerAction) && !proseAnswersHeal(prose)) return 'heal question unanswered';
  if (isPlayerQuestion(playerAction) && !gmBeatAnswersPlayerAsk(playerAction, narrative)) return 'question unanswered';

  if (isAskNearbyPerson(playerAction)) {
    return proseResolvesTalk(prose) ? null : 'asked person, no reply';
  }

  if (isTalkTurn(playerAction, intent)) {
    if (!proseResolvesSpeech(prose)) return 'speech, no reply';
    if (isRecycledTalkBeat(prose, previousNarrative)) return 'recycled talk';
    // Atmosphere / premise keywords alone must not count as answering dialogue.
    return null;
  }

  const worldAsk = isWorldSituationQuestion(playerAction);
  if (worldAsk && proseTracksPremise(prose) && prose.length >= 80) return null;
  if (isGearOriginQuestion(playerAction) && proseExplainsGear(prose)) return null;

  const focus = job.match(FOCUS_NOUN)?.[1];
  if (focus && !worldAsk && !isGearOriginQuestion(playerAction) && !new RegExp(`\\b${focus}s?\\b`, 'i').test(prose)) {
    return `named target missing (${focus})`;
  }

  return null;
}

/** True when the narrative fails to resolve the player's stated action (see unresolvedActionReason). */
export function isUnresolvedActionNarrative(
  playerAction: string,
  narrative: string,
  intent: PlayerIntent,
  previousNarrative = '',
  engineFact = ''
): boolean {
  return unresolvedActionReason(playerAction, narrative, intent, previousNarrative, engineFact) !== null;
}

const ENGINE_OUTCOME_FACT = /(?:^|\s)(?:Fight|Flee check|Parley check|Rest)\b/;
const ENGINE_FACT_SKIP = /^(?:Fight|Flee|Parley|Rest|Check|Encounter|Loot|Gold|Gained|Victory|Defeat|Round|Rounds)$/i;
const ENGINE_OUTCOME_WORDS =
  /\b(?:went down|goes down|go down|fell|falls|fallen|dead|dies|died|killed|slain|beaten|beat|won|wins|victory|defeat(?:ed)?|lost|loses|driven back|knocked|broke away|break away|got clear|escaped?|escaping|fled|flees?|stood down|stands? down|terms|yield(?:s|ed)?|surrender(?:s|ed)?|rest(?:s|ed|ing)?|recover(?:s|ed)?|breath|heal(?:s|ed)?|wound(?:s|ed)?|bleed(?:s|ing)?|blood)\b/i;

/** 28g — the prose states the engine's resolved result: it names the enemy, or says how it ended. */
export function proseStatesEngineFact(prose: string, engineFact: string): boolean {
  const text = prose.toLowerCase();
  const names = (engineFact.match(/\b[A-Z][a-z]{3,}\b/g) ?? []).filter((w) => !ENGINE_FACT_SKIP.test(w));
  if (names.some((w) => text.includes(w.toLowerCase()))) return true;
  return ENGINE_OUTCOME_WORDS.test(prose);
}

/** Extra user-message block when the beat resolved but was too short for a paid turn. */
export function buildThinStoryExpandBlock(playerAction: string, wordCount: number): string {
  const action = playerAction.replace(/\s+/g, ' ').trim().slice(0, 220);
  return `=== VALUE EXPAND (BINDING — SAME TURN, NO EXTRA CHARGE) ===
Your prior reply resolved the action but was too thin for a spent turn (~${wordCount} words).
Player action: "${action}"
REQUIRED:
1. Keep the same facts, map geometry, alone/crowd truth, and outcome — do not invent new doors, people, or loot.
2. Rewrite as a complete beat that adds one new concrete DELTA (fact, tactic, cost, exit, or honest empty) — do not pad smell/light essays to hit a word count. The delta must be visible vs the prior thin reply.
3. Include: answer/impact first, one concrete sensory anchor if it serves the delta, consequence, and a playable handoff.
4. Vocabulary may be free and literary inside SCENE STATE — no telegram one-liners.
5. Then 3–4 numbered choices grounded in what you just described.
===========================================================`;
}

/** Extra user-message block for a single automatic regeneration. */
export function buildResolutionRetryBlock(playerAction: string, intent: PlayerIntent): string {
  const action = playerAction.replace(/\s+/g, ' ').trim().slice(0, 220);
  return `=== RESOLUTION RETRY (BINDING — ALL ENGINE MODES) ===
Your prior reply did NOT resolve the player action (empty, System-only, bridge-only, missing the named target, or a generic street-circuit stub).
Player action: "${action}"
Intent: ${intent.label} (${intent.kind})
REQUIRED:
1. Write at least 3 full sentences of NEW story prose that resolve THIS action — the named object, person, or question — with concrete sensory results. Do not reuse prior sentences.
2. If they search/inspect a specific thing (a car, alley, panel, body): go to THAT thing and say what is in/on it. Do NOT replace it with a general circuit of the street.
3. If they look around / ask what is around them: write a unique sensory beat of the LAST scene (street, wrecks, people, power dying). Do NOT list inventory. Do NOT mention "the sheet". Do NOT paste a crystal/panel collage. On an empty first scout (alone ruin, nothing found yet): sensory-only — do NOT claim "secrets" or discoveries before anything was found.
4. If they enter, scout an entrance, sneak, or move forward: describe the space in front of them (aisle, door, shelves, light, smell) BEFORE any creature acts. Never open on "the nearest creature". Never open with "the ruin gives up its secrets" on an empty first look.
5. If they practice/test gear: describe feel, balance, sound — not a quest redirect. Use ONLY equipped/inventory gear.
6. If they protest, joke, refuse, or ask who is in charge: that is DIALOGUE. Answer in System/registrar or narrator voice. Do NOT narrate a physical follow-through, knife-grip, or step forward.
7. If they ask a person in the scene: they MUST speak and that person MUST answer. Do not replace the conversation with a Guide Book lecture that "everyone heard it." Never call anyone "someone nearby" as a name or dialogue tag.
8. If they only ask what is going on / what the screen is: answer in-world from the last scene (blue panel, street, Integration). Never write engine notes ("not a place you traveled to", "not a list of what you are carrying", "the sheet", "This is still [location]").
9. Do NOT reply with "you follow through", "you commit to the action", "the result lands in [category]", "main approach", "ordinary wreckage", "green crystals still split the concrete", or "the System panel still hangs".
10. Story first, then <system-log>. Never emit XP Gained: 0. Never reply with a system-log and no story. Never emit Action Resolved / CODE ENFORCED / bare XP:0/300 lines.
11. Do NOT echo the location label as a sentence. Do NOT invent loot or named enemies without tags.
12. If they asked a clarifying question (terms, worth, what happens if): ANSWER it with concrete terms. Do not stall with "awaits your response", soft-reset the ask, or paste a prior paragraph.
13. Do NOT spend the turn on "you could inquire", "inquire about X", or "ask the elder to elaborate" instead of answering. Those are player buttons, not the story. The typed question must get an in-world answer this beat.
Then give 3–4 choices grounded in what you just described — not objects you never narrated.
===========================================================`;
}

export function isPlayerQuestion(action: string): boolean {
  const t = action.replace(/\s+/g, ' ').trim();
  if (/\?/.test(t)) return true;
  return /\b(what|how|why|where|who|when|can i|could i|would you|tell me|explain|details|if i (?:agree|refuse|don'?t)|what (?:do|does|happens|if)|how (?:might|do|can)|prove)\b/i.test(
    t
  );
}

function hasQuotedAnswer(prose: string): boolean {
  return /["“][^"”]{12,}["”]/.test(prose);
}

/** Last player line was a question: this beat must answer it in-world. */
export function gmBeatAnswersPlayerAsk(playerAction: string, narrative: string): boolean {
  if (!isPlayerQuestion(playerAction) && !/\bpoint me (?:at|to)\b/i.test(playerAction)) return true;
  const prose = proseOnly(narrative);
  if (isOfferOnlyUnansweredBeat(prose)) return false;
  if (!hasQuotedAnswer(prose) && !/\bsaid,\s*["“]/i.test(prose)) return false;
  if (proseAnswersPlayerAsk(playerAction, prose)) return true;
  const tokens = askKeywordTokens(playerAction);
  const hits = tokens.filter((t) => prose.toLowerCase().includes(t)).length;
  return hasQuotedAnswer(prose) && hits >= Math.min(2, Math.max(1, tokens.length));
}

function askKeywordTokens(action: string): string[] {
  return (action.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter(
    (t) =>
      !/^(with|from|that|this|have|into|your|their|about|would|could|should|please|more|some|what|when|where|which|think|make|give|tell|does|dont|nakes|might|before|after|than|them|they|will|just|only|also|been|were|very|into)$/.test(
        t
      )
  );
}

/** Concrete answer cues for open questions — not atmosphere-only. */
function proseAnswersPlayerAsk(action: string, prose: string): boolean {
  if (!proseResolvesSpeech(prose) && !proseResolvesTalk(prose)) return false;
  const tokens = askKeywordTokens(action);
  const hay = prose.toLowerCase();
  if (tokens.length === 0) return true;
  const hits = tokens.filter((t) => hay.includes(t)).length;
  if (hits >= Math.min(2, tokens.length)) return true;
  // Stake / bargain answers
  if (
    /\b(if you (?:agree|refuse)|should you (?:agree|refuse)|in return|sanctuary|protection|resources|pact|oath|terms)\b/i.test(
      prose
    )
  ) {
    return true;
  }
  // Worth / prove answers
  if (
    /\b(prove|worth|cleanse|ward|task|demonstrate|resolve|action|sacrifice)\b/i.test(prose)
    && /\b(prove|worth|how|worthy)\b/i.test(action)
  ) {
    return true;
  }
  // Stall / recycle patterns never count
  if (/\bawaits?\s+(?:your|a)\s+response\b|\bawaiting\s+(?:your|a)\s+decision\b/i.test(prose)) {
    return false;
  }
  return hits >= 1 && prose.length >= 160 && proseResolvesTalk(prose);
}

function isRecycledTalkBeat(prose: string, previous: string): boolean {
  const prior = proseOnly(previous).toLowerCase();
  if (prior.length < 80) return false;
  const sentences = prose
    .toLowerCase()
    .split(/[.!?]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 28);
  if (sentences.length === 0) return true;
  const recycled = sentences.filter((s) => prior.includes(s.slice(0, 42))).length;
  return recycled >= Math.ceil(sentences.length * 0.55);
}

/** Named thing the player is trying to search, inspect, or move to. */
export function actionFocusPhrase(action: string): string | null {
  const targeted = action.match(
    /\b(?:the|a|an|nearest|nearby|this|that|closest)\s+((?:[a-z][\w'-]*\s+){0,3}(?:car|van|truck|bus|vehicle|door|gate|alley|panel|crate|body|corpse|shop|stall|window|dumpster|wreck|tunic|sword|knife|blade))\b/i
  );
  if (targeted) return targeted[0].replace(/\s+/g, ' ').trim();
  const bare = action.match(FOCUS_NOUN);
  return bare ? bare[0] : null;
}

function isPanelOnlyAction(action: string): boolean {
  const full = action.replace(/\s+/g, ' ').trim();
  const job = primaryActionClause(full);
  // Dismiss / look-for / explore always wins. Never open the panel for a compound line.
  if (/\b(dismiss|close|put away|hide|ignore|wave (?:off|away)|look for|look around|explor|open door)\b/i.test(full)) {
    return false;
  }
  if (/\b(door|alley|car|street|wreck|around me|near me)\b/i.test(job)) return false;
  return (
    /^(?:check|read|open|study|inspect)\b.{0,40}\b(system\s*pann?el|status\s+panel|character\s+sheet|system\s+menu)\b/i.test(job)
    || /^(?:check|read|open|study|inspect)\s+(?:the\s+)?(?:system\s*)?pann?el\b/i.test(job)
  );
}

function asksIfEveryoneGotGear(action: string): boolean {
  return /\b(did we all|everyone get|everybody get|we all get|all get (?:a |the )?(?:knife|weapon|gear)|did (?:they|everyone|people) (?:get|also get))\b/i.test(
    action
  );
}

function proseAnswersEveryoneGear(prose: string): boolean {
  return /\b(everyone|everybody|all of (?:you|them|us)|only you|just you|not everyone|others (?:have|got|hold|weren'?t)|allotment|issued to (?:every|all)|each (?:person|citizen|human)|nobody else|no one else)\b/i.test(
    prose
  );
}

function isCreatureWithoutRoom(action: string, prose: string): boolean {
  const entering =
    /\b(enter|inside|forward|stealth|sneak|scout(?:ing)?(?:\s+the)?\s+entrance|move forward|go in|step in)\b/i.test(
      action
    );
  if (!entering) return false;
  const creatureRe =
    /\b(creature|enemy|verminkin|scavenger|mob|monster|nearest creature|beady eyes|screech)\b/i;
  const creatureIdx = prose.search(creatureRe);
  if (creatureIdx < 0) return false;
  const roomRe =
    /\b(aisle|shelf|shelves|counter|till|checkout|fridge|fluorescent|trolley|cart|interior|inside|doorway|threshold|linoleum|tiles|stock|freezer|energy drink|shop floor|store|tesco|entrance|door|room|corridor|hallway)\b/i;
  const roomIdx = prose.search(roomRe);
  return roomIdx < 0 || roomIdx > creatureIdx;
}

function isRecycledLookAround(
  action: string,
  intent: PlayerIntent,
  prose: string,
  previous: string
): boolean {
  if (!isGeneralLookAround(action, intent)) return false;
  const prior = proseOnly(previous).toLowerCase();
  if (prior.length < 80) return false;
  const sentences = prose
    .toLowerCase()
    .split(/[.!?]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 28);
  if (sentences.length === 0) return true;
  const recycled = sentences.filter((s) => prior.includes(s.slice(0, 42))).length;
  return recycled >= Math.ceil(sentences.length * 0.6);
}

function isGeneralLookAround(action: string, intent: PlayerIntent): boolean {
  if (actionFocusPhrase(action) && /\b(search|inspect|check|loot|rummage|open)\b/i.test(action)
    && !/\b(around|standing|surround)\b/i.test(action)) {
    return false;
  }
  return (
    /\b(what'?s?\s+(?:is\s+|it\s+)?around|around me|where i(?:'?m| am) standing|stand still|surroundings|scan (?:the )?(?:area|room|street)|look around|examine the immediate|what is near)\b/i.test(action)
    || ((intent.kind === 'observe' || intent.kind === 'search') && !actionFocusPhrase(action)
      && /\b(scout|circle|survey|recon|look|examin|inspect)\b/i.test(action))
  );
}

export function isWorldSituationQuestion(action: string): boolean {
  return /\b(what'?s?\s+(?:the\s+hell\s+)?going\s+on|what\s+the\s+(?:hell|fuck)\s+is\s+going|what\s+happened|why\s+is\s+(?:this|the\s+world|everything)|explain\s+(?:this|what)|what\s+is\s+(?:the\s+)?(?:system|integration)|what do you want from me|registration complete)\b/i.test(
    action
  );
}

function proseResolvesTalk(prose: string): boolean {
  return /\b(says?|said|asks?|asked|replies|replied|nods?|shakes?\s+(?:their|his|her)\s+head|stranger|"[^"]{3,}"|they\s+(?:see|saw|have|got))\b/i.test(
    prose
  );
}

/** System/narrator answer to protest, refusal, or "who's in charge" — not a physical stub. */
function proseResolvesSpeech(prose: string): boolean {
  return (
    proseResolvesTalk(prose)
    || /\b(in charge|didn'?t (?:ask|agree|sign)|not a joke|nobody (?:asked|agreed)|allotment|registrar|welcome to the system|every (?:human|mind)|registered)\b/i.test(
      prose
    )
    || /\[[^\]]*(?:SYSTEM|AUDITOR)[^\]]*\]/i.test(prose)
  );
}

export function isHealQuestion(action: string): boolean {
  return /\b(heal|healing|recover(?:y| hp)?|restore hp|how do i (?:heal|get hp)|hp recovery|health vial|drink)\b/i.test(
    action
  );
}

function proseAnswersHeal(prose: string): boolean {
  if (/hp recovery options:\s*$/i.test(prose.trim())) return false;
  return /\b(vial|potion|rest|bandage|restore \d+|heal \d+|hp \+|drink|safe zone|healer)\b/i.test(prose)
    && !/hp recovery options:\s*$/i.test(prose);
}

function isGearOriginQuestion(action: string): boolean {
  return /\b(why\s+(?:do|did)\s+i\s+have|where\s+did\s+(?:this|the|my)\s+\w+\s+come|whose\s+\w+\s+is\s+this|suddenly\s+have)\b/i.test(
    action
  );
}

function proseTracksPremise(prose: string): boolean {
  return /\b(integration|registered|system|crystal|street|city|people|scream|panel|earth|sky|mana)\b/i.test(prose);
}

function proseExplainsGear(prose: string): boolean {
  return /\b(materializ|registration|system-issue|system\s+put|did\s+not\s+walk\s+around|not\s+something\s+you\s+carried|in\s+your\s+hand)\b/i.test(
    prose
  );
}

export function buildResolutionUserPayload(params: {
  mandateBlock: string;
  playerAction: string;
  deterministicBlock: string;
  retry: boolean;
  intent: PlayerIntent;
  factLocks?: FactLockViolation[];
  /** Extra binding block (e.g. missed IntentContract obligations). */
  extraRetryBlock?: string;
}): string {
  const retry = params.retry ? `${buildResolutionRetryBlock(params.playerAction, params.intent)}\n\n` : '';
  const locks = params.factLocks?.length ? `${buildFactLockRetryBlock(params.factLocks)}\n\n` : '';
  const extra = params.extraRetryBlock?.trim() ? `${params.extraRetryBlock.trim()}\n\n` : '';
  return `${params.mandateBlock}\n\n${retry}${extra}${locks}${params.playerAction}\n\n${params.deterministicBlock}`;
}
