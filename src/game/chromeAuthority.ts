/**
 * Site-wide: UI chrome and opening cover slots are not people.
 * Blue panel / System / Place / Registration / Eye Level never enter present[],
 * choice talk-pads, image presence, or GM roster — opening + later, all modes.
 */

const COVER_SLOT_EXACT =
  /^(place|name|look|kit|wear|where|origin|appearance|designation|folk|species)$/i;

/** Stall goods and plural objects that prose sometimes capitalizes as if they were people. */
const STALL_GOODS = new Set([
  'purses', 'coins', 'stalls', 'goods', 'wares', 'boots', 'cloaks', 'lanterns', 'barrels',
  'crates', 'sacks', 'bags', 'pouches', 'swords', 'knives', 'shields', 'tools', 'nails', 'hinges',
]);
const NOT_A_PLURAL_NOUN = /^(?:this|thus|plus|yes|his|its|always|perhaps)$/i;

/**
 * A common noun, stall good, or plural object is not a person name.
 * Authored cast names stay names even when they end in -s.
 */
export function isCommonNounPersonName(name: string, authoredNames: readonly string[] = []): boolean {
  const t = (name ?? '').replace(/^(?:the|a|an)\s+/i, '').replace(/\s+/g, ' ').trim();
  if (!t || /\s/.test(t)) return false;
  const low = t.toLowerCase();
  const authored = authoredNames.some((n) => (n ?? '').trim().toLowerCase() === low || (n ?? '').toLowerCase().split(/\s+/).includes(low));
  if (STALL_GOODS.has(low)) return !authored;
  if (authored) return false;
  return /^[A-Z][a-z]+s$/.test(t) && !/ss$/i.test(t) && !NOT_A_PLURAL_NOUN.test(t);
}

const UI_CHROME_EXACT =
  /^(blue panel|system panel|blue screen|panel|system|status|quest|bag|registration|registration incomplete|status window|system ping|system wallpaper|eye level|your palm|official|speaker)$/i;

const CHROME_HEAD =
  '(?:the\\s+)?(?:blue\\s+system\\s+panel|blue\\s+panel|system\\s+panel|blue\\s+screen|panel|system|official|speaker|registration)';

/** Prop / UI noun that may hum or hang — never a dialogue subject. */
const CHROME_NOUN =
  '(?:the\\s+)?(?:blue\\s+system\\s+panel|system\\s+panel|blue\\s+panel|blue\\s+screen|panel|system|registration)';

const SPEECH_VERB =
  '(?:states?|says?|said|asks?|asked|replies?|replied|whisper(?:s|ed)?|murmur(?:s|ed)?|tells?|told|speaks?|spoke|declares?|announces?|intones?)';

const SLOT_NAME =
  '(?:Place|Name|Look|Kit|Wear|Where|Origin|Appearance|Designation|Registration|System|Status|Eye\\s+Level|Your\\s+Palm)';

const BODY_CUE =
  /\b(?:his|her|their)\s+(?:posture|voice|bearing|gaze|face|hands?|shoulders?)|\b(?:he|she|they)\s+(?:remain|remains|stands?|says?|asks?|watches?|turns?|gestures?|speaks?)|\b(?:remain|remains|stands?)\s+(?:at|in|by|near)\b/i;

export function normalizeChromeToken(raw: string): string {
  return (raw ?? '')
    .replace(/^(the|a|an)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isCoverSlotLabel(token: string): boolean {
  return COVER_SLOT_EXACT.test(normalizeChromeToken(token));
}

export function isUiChromeNoun(token: string): boolean {
  const t = (token ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return false;
  return UI_CHROME_EXACT.test(t) || UI_CHROME_EXACT.test(normalizeChromeToken(t));
}

const SYSTEM_WINDOW_EXACT =
  /^(?:blue\s+system\s+panel|blue\s+panel|system\s+panel|system\s+window|status\s+window|blue\s+screen|blue\s+window|panel)$/i;

/** The LitRPG System window: shown to the PC alone, never a thing in the room. */
export function isSystemWindowLabel(token: string): boolean {
  return SYSTEM_WINDOW_EXACT.test(normalizeChromeToken(token));
}

/** True when a present[] / roster / pin token is chrome or a cover-slot dummy name. */
export function isChromePersonToken(token: string): boolean {
  const t = (token ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return false;
  return isCoverSlotLabel(t) || isUiChromeNoun(t);
}

/**
 * Polity / faction / hub / settlement names are places — never person slots.
 * "Pellane" in present[] → "the Pellane" contagion (critic Batch B).
 */
const POLITY_FACTION_PLACE_EXACT =
  /^(pellane|pellane crown|ash court|the ash court|valespire|lowmarket|west wall|the weighing cup|weighing cup|contract hall|cathedral close|cinderflow|cinderflow road|harbor quay|pellane war camp|war camp|kitchen saint|kitchen saint alley|palace approach|circle|sevenfold circle|the sevenfold circle|scattered scale|the scattered scale|pactborn|calamity mark|highmark|nowhere|thornferry|thornferry road|the thornferry road)$/i;

const POLITY_FACTION_PLACE_HEAD =
  /^(?:the\s+)?(?:pellane(?:\s+crown)?|ash\s+court|valespire|lowmarket|weighing\s+cup|contract\s+hall|cathedral\s+close|cinderflow(?:\s+road)?|harbor\s+quay|war\s+camp|kitchen\s+saint(?:\s+alley)?|palace\s+approach|scattered\s+scale|sevenfold\s+circle|thornferry(?:\s+road)?)\b/i;

/**
 * Choice-pad / pronoun tokens that must never become present[] person slots.
 * Transcript T22: "They" / "One" / "Press" harvested from pad text ("Press for leverage").
 * Batch T: Ascend/Draw/Intervene/Peer/Give + spatial deixis (Ahead/Behind/…).
 * Batch 02f P0-3: Added "They" (pronoun harvest) and "Child" (generic descriptor).
 */
const CHOICE_PAD_PERSON_EXACT =
  /^(they|them|their|theirs|one|ones|press|wait|ready|scout|inspect|check|ask|talk|leave|open|hold|attempt|continue|fate|options?|leverage|attack|flee|parley|status|travel|engage|examine|observe|approach|remain|ignore|demand|listen|walk|run|duck|slip|scan|search|unroll|unfold|show|call|try|keep|find|push|dash|meet|state|provide|inquire|step|turn|maintain|focus|move|glance|ascend|draw|intervene|peer|give|ahead|behind|beside|nearby|above|below|left|right|forward|back|around|here|there|child|easy|fine|don|traveler|cup|now|somewhere|nowhere|told|thanks|most|that|alright|weighed|buried|something|well|go|what|trader|clerk)$/i;

/**
 * Unresolved deixis / occupancy nouns — never person slots, pads, or stitch subjects.
 * Batch T tape: "the Ahead", "figure 1 priests", "silhouette of figure 1".
 */
const UNRESOLVED_DEIXIS_EXACT =
  /^(ahead|behind|beside|nearby|above|below|left|right|forward|back|around|across|here|there|north|south|east|west)$/i;

export function isUnresolvedDeixisToken(token: string): boolean {
  const t = normalizeChromeToken(token);
  if (!t) return false;
  if (UNRESOLVED_DEIXIS_EXACT.test(t)) return true;
  if (/^figure\s+\d+$/i.test(t)) return true;
  return false;
}

export function isPolityFactionOrPlaceToken(token: string): boolean {
  const t = normalizeChromeToken(token);
  if (!t) return false;
  // Batch W — "Lowmarket Fence" / "Wall Sergeant" are people, not place slots.
  // Ash Court priests stay a faction, not a named person.
  if (/^(?:the\s+)?ash\s+court\b/i.test(t)) return true;
  if (/\b(?:fence|sergeant|guard|merchant|vendor|handler|warden|contact|hand|owner|chirurgeon|registrar|skirmisher|thug|priest)\b/i.test(t)) {
    return false;
  }
  if (POLITY_FACTION_PLACE_EXACT.test(t)) return true;
  if (POLITY_FACTION_PLACE_HEAD.test(t)) return true;
  // Bare polity adjective used as a name slot ("Pellane" alone)
  if (/^(pellane|valespire|lowmarket|ash)$/i.test(t)) return true;
  return false;
}

/**
 * Role / workplace adjectives harvested as person names ("Field" from field chirurgeon).
 * Never a present[] person slot.
 */
const ROLE_ADJECTIVE_EXACT =
  /^(field|ward|gate|street|harbor|kitchen|palace|circle|court|market|road|ash|salt|void|pact|system|blue|official)$/i;

export function isRoleAdjectivePersonSlot(token: string): boolean {
  const t = normalizeChromeToken(token);
  if (!t) return false;
  if (t.includes(' ')) return false;
  return ROLE_ADJECTIVE_EXACT.test(t);
}

/**
 * Batch W — role / contact labels are not person slots or prose substitution tokens.
 * Tape: "stall contact" promoted into cast → "leans stall contact" / "the stall contact decree".
 * Batch 02f P0-3: Extended to catch "They" pronoun and "Child" generic descriptor.
 */
const ROLE_CONTACT_LABEL =
  /^(?:the\s+)?(?:stall[- ]?contact|stall[- ]?hand|fence|handler|contact|vendor|merchant|trader|clerk|sergeant|warden|guard|official|chirurgeon|registrar|skirmisher|thug|priest|stall owner|they|child)$/i;

export function isRoleContactLabel(token: string): boolean {
  const t = (token ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return false;
  if (ROLE_CONTACT_LABEL.test(t)) return true;
  if (/\bstall contact\b/i.test(t)) return true;
  if (/\bstall[- ]hand\b/i.test(t)) return true;
  return false;
}

/** Hub + role compounds ("Lowmarket Fence") are valid NPC names when used as people. */
const HUB_ROLE_SUFFIX =
  /^(?:fence|sergeant|guard|merchant|vendor|handler|warden|contact|skirmisher|thug|priest|registrar|chirurgeon|hand|owner)$/i;

export function isHubRoleCompoundToken(token: string): boolean {
  const t = (token ?? '').replace(/\s+/g, ' ').trim();
  if (!t || !/\s/.test(t)) return false;
  const parts = t.split(/\s+/);
  const last = parts[parts.length - 1] ?? '';
  if (!HUB_ROLE_SUFFIX.test(last)) return false;
  return parts.length >= 2 && /^[A-Z]/.test(parts[0] ?? '');
}

/** Location+role promoted into verb/preposition/object slots (Batch X mad-lib). */
export function detectHubRoleMadlib(text: string): boolean {
  if (!text?.trim()) return false;
  const hubRole = '(?:Lowmarket\\s+Fence|Wall\\s+Sergeant|Pact-Hunter(?:\\s+Skirmisher)?)';
  return (
    new RegExp(
      `\\b(?:lunged?|leaned|steps?|walks?|runs?|heads?|turned|swung|struck|swiped|pull|draw|grab|raise|swing|wield|as you)\\s+(?:the\\s+)?${hubRole}\\b`,
      'i'
    ).test(text)
    || new RegExp(
      `\\b(?:to|toward|towards|into|at|on|from|near|your)\\s+(?:the\\s+)?${hubRole}\\b`,
      'i'
    ).test(text)
    || /\ba\s+Lowmarket\s+Fence,\s*(?:greyish|tarnished|cracked)/i.test(text)
    || /\b(?:sky|overcast\s+sky|bruised,\s+overcast\s+sky)\s+Scattered\s+Scale\b/i.test(text)
    || /\bthe\s+Lowmarket\s+Fence\s+(?:clad|staggered)\b/i.test(text)
    || /\bscrap\.\s*"\s*$/i.test(text.trim())
  );
}

/** True when a harvested "name" is a choice-pad verb/pronoun, not a person. */
export function isChoicePadPersonToken(token: string): boolean {
  const t = normalizeChromeToken(token);
  if (!t) return false;
  if (isUnresolvedDeixisToken(t)) return true;
  // 08d — pad-fragment harvest ("Saying Your", "Your Name")
  if (/^(?:saying(?:\s+your)?|your(?:\s+name)?|yours)$/i.test(t)) return true;
  if (t.includes(' ')) return false;
  return CHOICE_PAD_PERSON_EXACT.test(t);
}

/**
 * Batch V — dialogue attribution verbs / past-participles must never become present[] names.
 * Tape: GM wrote `"…" Rasped, their voice` → vignette Title-Case harvest promoted "Rasped"
 * into cast → SNAPSHOT / rewriteInvalidReferences / codedSceneMove injected it as direction,
 * monster, and cast ("Rasped and They").
 * Batch 02f P0-3: Extended to catch "Child" (when used as dialogue-like token in harvest).
 */
const DIALOGUE_VERB_PERSON_EXACT =
  /^(rasped|rasp|whispered|whisper|growled|growl|murmured|murmur|hissed|hiss|snarled|snarl|barked|bark|croaked|croak|grunted|grunt|snapped|snap|muttered|mutter|chuckled|chuckle|laughed|laugh|sighed|sigh|gasped|gasp|coughed|cough|sneered|sneer|spat|spits?|drawled|drawl|intoned|intone|boomed|boom|cried|cry|shouted|shout|yelled|yell|called|call|replied|reply|answered|answer|asked|ask|said|says?|stated|state|declared|declare|announced|announce|demanded|demand|insisted|insist|warned|warn|promised|promise|offered|offer|nodded|nod|smiled|smile|frowned|frown|gestured|gesture|shrugged|shrug|leaned|lean|lunged|lunge|charged|charge|pressed|press|waited|wait|watched|watch|scouted|scout|traveled|travel|attacked|attack|fled|flee|parleyed|parley|engaged|engage|maintained|maintain|intervened|intervene|ascended|ascend|drew|draw|gave|give|peered|peer|child)$/i;

export function isDialogueVerbPersonToken(token: string): boolean {
  const t = normalizeChromeToken(token);
  if (!t) return false;
  if (t.includes(' ')) return false;
  return DIALOGUE_VERB_PERSON_EXACT.test(t);
}

/**
 * 02y — UI / pronoun / planner fragments are never people.
 * Shape, not a Gemini quote list: trailing speaker labels, contractions,
 * bare pronouns, discourse particles, evaluative status chips.
 */
const BARE_PRONOUN_NAME =
  /^(i|me|my|mine|you|your|yours|he|him|his|she|her|hers|we|us|our|ours|they|them|their|theirs|it|its)$/i;

const DISCOURSE_PARTICLE_NAME =
  /^(no|yes|ok|okay|exactly|sure|right|smart|alright)$/i;

/**
 * Empty-room / absence subjects — same shape as completedEventPacket "not a thing to paint"
 * (`no|nobody|no one|…`). Never a present[] seat, CAST row, or Talk/Ask chip target.
 * Narrower than isNonPersonNameToken (which also denies role nouns like clerk that still seat).
 */
const EMPTY_ROOM_PERSON_SLOT =
  /^(?:no|nobody|no[\s-]?one|nothing|none|alone|only|empty)\b/i;

/** True when the token is an empty-room subject, not a person who can take a chip. */
export function isEmptyRoomPersonSlot(token: string): boolean {
  const bare = normalizeChromeToken(token);
  return !bare || EMPTY_ROOM_PERSON_SLOT.test(bare);
}

const PLANNER_CONTRACTION =
  /\b(?:i['’]m|i['’]ll|i['’]d|i['’]ve|we['’]re|we['’]ll|you['’]re|you['’]ll|don['’]t|can['’]t|won['’]t)\b/i;

export function isPlannerUiPersonToken(token: string): boolean {
  const raw = (token ?? '').trim();
  if (!raw) return false;
  if (/:$/.test(raw)) return true;
  const t = raw.replace(/:+$/, '').replace(/\s+/g, ' ').trim();
  if (!t) return true;
  if (PLANNER_CONTRACTION.test(t)) return true;
  if (isEmptyRoomPersonSlot(t)) return true;
  const bare = t.replace(/^(the|a|an)\s+/i, '');
  if (!/\s/.test(bare) && BARE_PRONOUN_NAME.test(bare)) return true;
  if (!/\s/.test(bare) && DISCOURSE_PARTICLE_NAME.test(bare)) return true;
  const parts = t.split(/\s+/);
  // T10U — sentence-initial discourse adverb + Name ("Then Jax", "Next Merrit") is narration
  // glue, never a person slot. Cast/bible names never start with these particles.
  if (
    parts.length >= 2
    && /^(so|well|then|now|if|when|next|after|before|later|suddenly|meanwhile|finally|however|still|yet|also|just|once|soon|again)$/i.test(
      parts[0] ?? '',
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Closed class of English function words. A sentence-start capital ("Neither side gave ground")
 * is never a person, a seat, or a Read / Talk / Ask chip.
 */
const FUNCTION_WORD_PERSON = new Set([
  'neither', 'either', 'both', 'none', 'nothing', 'nobody', 'someone', 'somebody', 'everyone', 'everybody',
  'anyone', 'anybody', 'something', 'everything', 'anything', 'here', 'there', 'then', 'still', 'even',
  'only', 'just', 'first', 'second', 'third', 'last', 'next', 'other', 'another', 'others', 'several',
  'many', 'few', 'most', 'some', 'such', 'what', 'which', 'who', 'whom', 'whose', 'whoever', 'whatever',
  'however', 'never', 'always', 'often', 'sometimes', 'perhaps', 'maybe', 'almost', 'already', 'yet',
  'again', 'once', 'twice', 'later', 'soon', 'before', 'after', 'while', 'until', 'since', 'though',
  'although', 'unless', 'whether', 'instead', 'meanwhile', 'otherwise', 'therefore', 'inside', 'outside',
  'behind', 'beyond', 'above', 'below', 'between', 'beside', 'around', 'across', 'through', 'toward',
  'towards', 'without', 'within', 'against', 'along', 'among', 'under', 'over',
  'i', 'me', 'my', 'mine', 'you', 'your', 'yours', 'he', 'him', 'his', 'she', 'her', 'hers',
  'we', 'us', 'our', 'ours', 'they', 'them', 'their', 'theirs', 'it', 'its',
  'this', 'that', 'these', 'those', 'a', 'an', 'the', 'and', 'or', 'but', 'nor', 'so', 'if',
  'because', 'as', 'of', 'to', 'for', 'from', 'by', 'with', 'at', 'in', 'on', 'into', 'onto',
  'about', 'than', 'too', 'very', 'not', 'no', 'yes', 'aye', 'nay',
]);

/** True when the bare token is a function word, pronoun, determiner, quantifier, or closed-class adverb. */
export function isFunctionWordPersonToken(token: string): boolean {
  const bare = normalizeChromeToken(token);
  if (!bare || /\s/.test(bare)) return false;
  return FUNCTION_WORD_PERSON.has(bare.toLowerCase());
}

/**
 * A function word or common noun must never seat or mint a Read / Talk / Ask chip.
 * Role nouns such as "the clerk" still seat; the closed function-word class does not.
 */
export function isBlockedPersonChipName(name: string, authoredNames: readonly string[] = []): boolean {
  return isFunctionWordPersonToken(name) || isCommonNounPersonName(name, authoredNames);
}

/** Any token that must never occupy a person slot (chrome / pad / deixis / dialogue verb). */
export function isNonPersonNameToken(token: string): boolean {
  return (
    isFunctionWordPersonToken(token)
    || isChromePersonToken(token)
    || isChoicePadPersonToken(token)
    || isUnresolvedDeixisToken(token)
    || isDialogueVerbPersonToken(token)
    || isPolityFactionOrPlaceToken(token)
    || isRoleAdjectivePersonSlot(token)
    || isFactionOrOrgToken(token)
    || isRoleContactLabel(token)
    || isPlannerUiPersonToken(token)
  );
}

/** Faction / polity nouns locked as non-loot, non-person-slot entities. */
export function isFactionOrOrgToken(token: string): boolean {
  const t = normalizeChromeToken(token);
  if (!t) return false;
  return /^(?:the\s+)?scattered\s+scale$/i.test(t) || /^(?:pactborn|calamity\s+mark|ash\s+court|pellane\s+crown)$/i.test(t);
}

export function filterChromeFromPresent(present: string[] | undefined): string[] {
  return (present ?? []).filter(
    (p) =>
      typeof p === 'string' &&
      p.trim() &&
      !isNonPersonNameToken(p)
  );
}

/** Named people only — no chrome, aggregates, polity/place, pad tokens, or occupancy figures. */
export function realPresentPeople(present: string[] | undefined): string[] {
  return filterChromeFromPresent(present).filter((p) => {
    const t = p.trim();
    if (isAggregatePersonToken(t) || /^(cracked street)$/i.test(t)) {
      return false;
    }
    if (isUnresolvedDeixisToken(t)) return false;
    if (isPolityFactionOrPlaceToken(t)) return false;
    if (isRoleAdjectivePersonSlot(t)) return false;
    if (isChoicePadPersonToken(t)) return false;
    if (isFactionOrOrgToken(t)) return false;
    if (isHubRoleCompoundToken(t)) return false;
    return t.length >= 2;
  });
}

/**
 * True crowd-filler nouns (bystanders / crowd / people…). Never a speaker, never loot, never a
 * reaction lead — occupancy chrome only. Distinct from ledger cast groups ("the roof-thieves").
 * T10X — do not conflate fillers with present group labels.
 */
export function isCrowdFillerToken(token: string): boolean {
  const t = (token ?? '').trim();
  if (!t) return false;
  // Plural occupancy chrome only. Singular "the handler" is a role speaker (opening cast /
  // chromeSpeechAnchor) — handlers? would wrongly clear the opener-cast listener.
  const bare = t.replace(/^(?:the|a|an)\s+/i, '').trim();
  // LitRPG opening aggregate — never a seated speaker / present[] person (FOURSLOT2 Talk-absent).
  if (/^people who pulled you$/i.test(bare) || /^people here$/i.test(bare)) return true;
  if (/^(bystanders|handlers|onlookers|watchers|crowd|people|voices)$/i.test(bare)) return true;
  if (/\b(?:bystanders|handlers|onlookers|watchers|crowd|people|voices)\b/i.test(t)) return true;
  return false;
}

/**
 * OPEN7B — occupancy that can open an NPC reaction slot (not crowd-filler chrome).
 * When empty, Talk/Ask "the people here" resolves to "not present to answer" and must not be offered.
 */
export function speakablePresentPeople(present: string[] | undefined): string[] {
  return (present ?? [])
    .map((n) => (n ?? '').replace(/\s+/g, ' ').trim())
    .filter((n) => n.length >= 2 && !isCrowdFillerToken(n));
}

/** Talk / Ask / Answer / Follow-up chips aimed only at crowd occupancy ("the people here" / pulled-you). */
export function isCrowdOnlyTalkPad(label: string): boolean {
  const t = (label ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return false;
  if (/^(?:talk to|answer|ask|follow up with)\s+the people here\b/i.test(t)) return true;
  if (/^(?:talk to|answer|ask|follow up with)\s+the people who pulled you\b/i.test(t)) return true;
  if (/^ask the people here\b/i.test(t)) return true;
  if (/^ask the people who pulled you\b/i.test(t)) return true;
  if (/^follow up with the people here\b/i.test(t)) return true;
  if (/^follow up with the people who pulled you\b/i.test(t)) return true;
  return false;
}

/** Crowd nouns — not a named speaker slot (never rewrite these to "blue panel"). */
export function isAggregatePersonToken(token: string): boolean {
  const t = (token ?? '').trim();
  if (!t) return false;
  // Exact short crowd nouns, or a label that embeds one ("the festival crowd").
  if (isCrowdFillerToken(t)) return true;
  // T10L — plural hyphenated group label ("the salt-burners"), not a singular named person.
  // T10X — when that label is already on the present/cast ledger it may still answer (see speechAddressCue).
  const bare = t.replace(/^(?:the|a|an)\s+/i, '').trim();
  if (/^[a-z][\w-]*s$/i.test(bare) && /-/.test(bare) && !/\s/.test(bare)) return true;
  return false;
}

/**
 * Who may take a dialogue tag when chrome was the fake speaker.
 * Named people only — never handlers/aggregates, never the panel.
 * If the beat already has handlers, use the role "the handler" (singular).
 */
export function chromeSpeechAnchor(presentPeople: string[] = [], prose = ''): string | null {
  const named = realPresentPeople(presentPeople);
  if (named[0]) return named[0];
  const role = presentPeople.find(
    (p) => typeof p === 'string' && isRoleContactLabel(p) && !isChromePersonToken(p) && !isAggregatePersonToken(p)
  );
  if (role) return role.trim();
  if (/\bhandlers?\b/i.test(prose)) return 'the handler';
  return null;
}

/** Talk/ask/call-out pads aimed at a cover slot or UI chrome. Inspect/scan the panel stays. */
export function isChromeTalkChoice(choice: string): boolean {
  const t = (choice ?? '').trim();
  if (!t) return false;
  return /\b(?:talk(?:\s+to)?|ask|call(?:\s+out)?(?:\s+to)?|approach|greet|address|speak(?:\s+to)?|tell)\s+(?:the\s+)?(?:blue\s+panel|system\s+panel|panel|place|name|look|kit|registration|system|official|eye\s+level|your\s+palm)\b/i.test(
    t
  );
}

export function formatCoverChromeBindingLine(): string {
  return 'COVER CHROME (BINDING): The name/look cover panel may hum or hang as a prop — it is not a character. It must never speak (says/states/asks/their voice) or want/need. Slot labels (Place, Name, Look, Registration) are not NPC names. LitRPG System text is STATUS, not a person in the doorway. Handlers is a crowd noun, not a name.';
}

function tidyChromeClauses(text: string): string {
  return text
    .replace(/\s+,/g, ',')
    .replace(/,(?:\s*,)+/g, ',')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.,;:])/g, '$1')
    .replace(/,\s+\./g, '.')
    .replace(/\.\s*\./g, '.')
    .replace(/^,+\s*/, '')
    .replace(/\s+\./g, '.')
    .trim();
}

/**
 * Strip dialogue tags and want/need from UI chrome.
 * "blue panel states, their voice…" → named person / "the handler" / unattributed quotes.
 * "the blue panel has need" → "there is a need".
 * Hum / glow / hang of the panel stays.
 */
export function rewriteChromeSpeakerTags(text: string, presentPeople: string[] = []): string {
  if (!text || !/\b(?:panel|system|registration)\b/i.test(text)) return text;
  const anchor = chromeSpeechAnchor(presentPeople, text);
  let next = text;

  const voiceAside = `(?:\\s*,\\s*(?:their|his|her)\\s+voice\\b[^."]{0,160})?`;
  const speechTag = new RegExp(
    `\\b${CHROME_NOUN}\\s+${SPEECH_VERB}\\b${voiceAside},?`,
    'gi'
  );
  next = next.replace(speechTag, () => (anchor ? `${anchor} says` : ''));

  next = next.replace(
    new RegExp(`,\\s*(?:says|said|asks|asked|states)\\s+${CHROME_NOUN}\\b`, 'gi'),
    anchor ? `, says ${anchor}` : ','
  );

  next = next.replace(
    new RegExp(`\\b${CHROME_NOUN}\\s+has\\s+need\\b`, 'gi'),
    'there is a need'
  );
  // Cover ask ("the panel wants a name") is UI copy, not a speaker. Keep it.
  next = next.replace(
    new RegExp(
      `\\b${CHROME_NOUN}\\s+(?:wants|needs)\\s+(?!a\\s+name|your\\s+name|a\\s+designation)`,
      'gi'
    ),
    'the work requires '
  );

  return tidyChromeClauses(next);
}

/**
 * Rewrite the chrome-as-person class:
 *   "the blue panel, Place, remains at the threshold, his posture tense."
 *   "The official, Place, remains at the threshold, his posture tense."
 * Pattern: [ui chrome], [slot name], + posture/voice/he/she — or chrome/slot + body pronouns.
 * Prefer a real present person; otherwise drop the clause.
 */
export function rewriteChromePersonClauses(text: string, presentPeople: string[] = []): string {
  if (!text) return text;
  const anchor = chromeSpeechAnchor(presentPeople, text);
  let next = text;

  const commaClause = new RegExp(
    `${CHROME_HEAD}\\s*,\\s*${SLOT_NAME}\\s*,\\s*([^.]{0,200}?)(?=[.!]|$)`,
    'gi'
  );
  next = next.replace(commaClause, (full, rest: string) => {
    if (!BODY_CUE.test(full) && !BODY_CUE.test(rest)) return full;
    if (anchor) {
      const cleaned = String(rest)
        .replace(/\b(?:his|her|their)\s+posture\s+\w+/gi, '')
        .replace(/^[\s,]+/, '')
        .trim();
      return cleaned ? `${anchor} ${cleaned}` : `${anchor} stays here`;
    }
    return '';
  });

  const chromeBody = new RegExp(
    `${CHROME_HEAD}\\s+(?:remain|remains|stands?|watches?|turns?|says?|asks?)\\b[^.]{0,160}?\\b(?:his|her|their)\\s+(?:posture|voice|bearing|gaze)\\b[^.]{0,80}?(?=[.!]|$)`,
    'gi'
  );
  next = next.replace(chromeBody, () => (anchor ? `${anchor} stays here` : ''));

  const slotBody = new RegExp(
    `\\b${SLOT_NAME}\\s+(?:remain|remains|stands?|watches?|turns?|says?|asks?)\\b[^.]{0,160}?\\b(?:his|her|their)\\s+(?:posture|voice|bearing|gaze)\\b[^.]{0,80}?(?=[.!]|$)`,
    'gi'
  );
  next = next.replace(slotBody, () => (anchor ? `${anchor} stays here` : ''));

  // Door confusion: "you push the blue panel" when hinges/threshold are in the beat.
  if (/\b(?:door|hinge|threshold|splinter)/i.test(next)) {
    next = next.replace(/\bpush(?:es|ed|ing)?\s+(?:the\s+)?(?:blue\s+)?panel\b/gi, 'push the door');
  }

  // Official-placeholder → panel left a chrome crowd: "the blue panel men"
  next = next.replace(/\bthe\s+(?:blue\s+)?panel\s+men\b/gi, 'the people');

  // 02l — chrome-as-prop / chrome-as-actor (panel charges, steps, shatters).
  const chromeAgency = new RegExp(
    `\\b${CHROME_NOUN}\\s+(?:doesn(?:'t|’t)|does not)\\s+charge\\b[^.]{0,80}|\\b${CHROME_NOUN}\\s+(?:charges?|steps?|walks?|nods?|looks?\\s+up|smashes?|shatters?|takes?\\s+(?:one\\s+|a\\s+)?(?:deliberate\\s+)?step)\\b[^.]{0,80}`,
    'gi'
  );
  next = next.replace(chromeAgency, () => (anchor ? `${anchor} stays still` : 'nothing moves'));
  if (/\b(?:shatter|glass|power outage)\b/i.test(next)) {
    next = next.replace(
      /\bpush(?:es|ed|ing)?\s+against\s+(?:the\s+)?(?:blue\s+)?panel\b/gi,
      'look at the panel'
    );
  }

  next = rewriteChromeSpeakerTags(next, presentPeople);

  return tidyChromeClauses(next);
}
