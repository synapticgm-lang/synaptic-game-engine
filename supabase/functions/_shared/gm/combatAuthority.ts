/**
 * Auto-fight + last-kill authority — ledger owns the corpse and the body type.
 * John 6d8e0b1f: Pact-Hunter narrated as a beast; T11 denied the kill.
 */

import type { ActiveEncounter, GameState, SceneFacts } from './types.ts';
import { tickEncounterTerminal } from './encounterTerminalFsm.ts';
import { applyPresenceFacts, emptyPresenceFacts, seat, unseat } from './presentAuthority.ts';
import { pushCombatStateTx } from './stateTx.ts';
import { isJourneyUnderway, isRoadLabel, UNDERWAY_HERE } from './travelJourney.ts';
import { placeScale } from './placeAuthority.ts';
import { isEncounterRoleLabel, proseEncounterLabel } from './proseItemName.ts';

function sceneFactsBase(state: GameState): SceneFacts {
  return state.sceneFacts ?? emptyPresenceFacts(state.turn);
}

/** Live fight only when a foe is on-screen or this turn committed a spawn preface. */
export function canAttachLiveFight(
  state: GameState,
  enemyName: string,
  draftProse?: string,
  prefaceCommittedThisTurn = false
): boolean {
  if (foeVisibleInScene(state, enemyName, draftProse)) return true;
  if (prefaceCommittedThisTurn) return true;
  return false;
}

export type LastKill = {
  name: string;
  outcome: 'victory' | 'defeat' | 'escape';
  turn: number;
  remains: boolean;
  /** s82 Root B — the body was searched; the fight already paid its drop. */
  looted?: boolean;
  /** The place the body lies. A later road does not inherit it. */
  place?: string;
};

const BEAST_NAME =
  /\b(wraith|shade|remnant|beast|wolf|hatchling|spider|serpent|hound|critter|void-touched)\b/i;
const HUMANOID_NAME =
  /\b(hunter|skirmisher|bandit|raider|scout|cutpurse|cutthroat|blade|warden|guard|soldier|official|registrar|handler|assassin|stalker)\b/i;

export function isHumanoidEnemyName(name: string | undefined): boolean {
  const n = (name ?? '').trim();
  if (!n) return false;
  if (BEAST_NAME.test(n) && !HUMANOID_NAME.test(n)) return false;
  return HUMANOID_NAME.test(n);
}

export function enemyBodyAuthorityLine(enemyName: string): string {
  if (isHumanoidEnemyName(enemyName)) {
    return `BODY AUTHORITY: ${enemyName} is a humanoid hunter/fighter (armed person). Narrate hands, blade or fists, boots — never fur, claws, muzzle, or "the beast".`;
  }
  return `BODY AUTHORITY: Keep ${enemyName}'s body type consistent with the name. Do not invent a second creature type.`;
}

export function scrubBeastifiedHumanoid(text: string, enemyName?: string): string {
  if (!text || !enemyName || !isHumanoidEnemyName(enemyName)) return text;
  let next = text;
  next = next.replace(/\ba blur of fur and teeth\b/gi, 'a rush of steel and weight');
  next = next.replace(/\bfur and teeth\b/gi, 'steel and weight');
  next = next.replace(/\bits claws raking\b/gi, 'a blade raking');
  next = next.replace(/\bclaws raking\b/gi, 'a strike raking');
  next = next.replace(/\bsilenced the beast forever\b/gi, `dropped ${enemyName}`);
  next = next.replace(/\bsilenced the beast\b/gi, `dropped ${enemyName}`);
  next = next.replace(/\bthe beast forever\b/gi, enemyName);
  next = next.replace(/\bthe beast\b/gi, enemyName);
  next = next.replace(/\ba savage swipe\b/gi, 'a hard cut');
  return next;
}

export function scrubDeniedKill(text: string, lastKill?: LastKill | null): string {
  if (!text || !lastKill?.remains || lastKill.outcome !== 'victory') return text;
  const name = lastKill.name;
  let next = text;
  next = next.replace(
    /you note no ["“”]?kill["“”]? to loot[^.!?]{0,100}[.!?]/gi,
    `The body of ${name} is still on the floor — loot is legal.`
  );
  next = next.replace(
    /there(?:'s| is) no ["“”]?kill["“”]? to loot[^.!?]{0,100}[.!?]/gi,
    `${name} is down here. The remains are still in this room.`
  );
  next = next.replace(
    /no ["“”]?kill["“”]? to loot[^.!?]{0,80}[.!?]/gi,
    `${name} is still here to loot.`
  );
  return next;
}

export function formatLastKillSnapshotLine(lastKill?: LastKill | null): string | null {
  if (!lastKill?.name) return null;
  if (lastKill.outcome === 'victory' && lastKill.remains) {
    return `Last kill: ${lastKill.name} (this room, T${lastKill.turn}) — remains on the floor. Do not deny the kill. Loot/search the body is legal.`;
  }
  return `Last kill: ${lastKill.name} (${lastKill.outcome}, T${lastKill.turn}).`;
}

/**
 * Talk/Ask/Offer/Listen pads that name lastKill as if they were still living.
 * Loot/body inspect stay legal. 08d — also catches Offer + possessive mash
 * ("Offer Hunter Skirmisher's", "Ask … Skirmisher's what they want").
 */
export function isLastKillTalkPad(label: string, lastKill?: LastKill | null): boolean {
  if (!lastKill?.name || lastKill.outcome !== 'victory') return false;
  if (/\b(loot|search the (?:body|corpse)|inspect (?:the )?(?:body|corpse)|search remains)\b/i.test(label)) {
    return false;
  }
  // Social / insight verbs — living talk or Read/Analyze on a corpse is illegal (T10AP).
  if (
    !/\b(talk(?:\s+to)?|ask|speak|listen|press(?:\s+for)?|offer|bargain|negotiate|greet|approach|converse|chat|reply|read|analyze|follow\s+up)\b/i.test(
      label
    )
  ) {
    // Still cull bare "Hunter Skirmisher's …" social mash without a verb
    if (!matchesLastKillName(label, lastKill)) return false;
    if (!/\b(what they want|what (?:he|she|they) want|about|with)\b/i.test(label)) return false;
  }
  return matchesLastKillName(label, lastKill);
}

/** True when `token` is the lastKill foe (full name, role token, or possessive mash). */
export function matchesLastKillName(token: string, lastKill?: LastKill | null): boolean {
  const needle = (lastKill?.name ?? '').trim().toLowerCase();
  let t = (token ?? '')
    .trim()
    .toLowerCase()
    .replace(/^(?:the|a|an)\s+/, '')
    .replace(/['’]s\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!needle || !t) return false;
  const needleBare = needle.replace(/['’]s\b/g, '').replace(/^(?:the|a|an)\s+/, '');
  if (t === needleBare || t.includes(needleBare)) return true;
  // A token inside the name counts only as whole name words ("Skirmisher" in "Pact-Hunter Skirmisher"), never "the" or "he".
  if (t.length >= 4 && new RegExp(`(?:^|[\\s-])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:e?s)?(?:$|[\\s-])`).test(needleBare)) return true;
  const parts = needleBare.split(/\s+/).filter(Boolean);
  const last = parts[parts.length - 1] ?? '';
  if (last.length >= 5 && (t === last || t.endsWith(` ${last}`) || t.includes(last))) return true;
  // "Hunter Skirmisher" ↔ "Pact-Hunter Skirmisher"; "rat" ↔ "Giant Rat" — whole name words only, never "a" or "I".
  if (parts.length >= 2) {
    const tail = parts.slice(-2).join(' ');
    const wholeWords = t.length >= 3 && new RegExp(`(?:^|[\\s-])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[\\s-])`).test(tail);
    if (tail.length >= 8 && (t === tail || t.includes(tail) || wholeWords)) return true;
  }
  return false;
}

/**
 * The text with the dead foe's own name words blanked, for a steel-word test: "the Ashknife Cell-Blade lay on the
 * floor" names the body, and the "Blade" in its name is no blade drawn.
 */
export function withoutLastKillName(text: string, lastKill?: LastKill | null): string {
  const words = (lastKill?.name ?? '').split(/\s+/).filter((w) => w.length >= 4).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return words.length ? (text ?? '').replace(new RegExp(`(?<![\\w-])(?:${words.join('|')})(?![\\w-])`, 'gi'), ' ') : (text ?? '');
}

const DEAD_FOE_CORPSE_OK =
  /\b(?:fallen(?!\s+(?:blade|sword|knife|weapon|axe|spear))|corpse|body|(?:the\s+)?remains\b(?!\s+fixed)|dissolv|crumpl(?:ed|ing)?|dead|ichor|loot|downed|defeated|already\s+down|lashed|lies where)\b/i;
const DEAD_FOE_COMBAT_REENGAGE =
  /\b(?:remains? fixed|still (?:here|fixed|watching)|turns? (?:on|toward) you|commits? toward you|lunges?|strikes?|attacks?|swings? again|stirs?|twitch(?:es|ing)?|blade (?:stops? )?mid-arc|handspan from your throat|blade bites|cold line against)\b/i;
/** Innkeeper / greeter rez — 02k LitRPG T38–T40 Void-Touched Scavenger. */
const DEAD_FOE_LIVING_REZ =
  /\b(?:looks? up|nods?(?:\s+in\s+greeting)?|waves?|greets?|smiles?|asks?|answers?|responds?|speaks? to you|talks?(?:\s+to)?|talking|sits?|sitting|sipping|polishing|mug of ale|good to see|stout man|bushy beard|takes? a seat|common (?:table|room)|wiping a (?:clay )?cup)\b/i;

const FRESH_KILL_CONNECT =
  /\b(?:the\s+)?(?:rock|stone|blow|strike)\s+connects?\b|\blands?\s+hard\b|\bconnects?,?\s+and\s+\w+\s+lands?\s+hard\b/i;

function lastKillMentionRe(name: string): RegExp {
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b(?:the\\s+)?${esc}\\b`, 'i');
}

/** Full lastKill name or last token ≥5 (`Pact-Hunter Skirmisher` → `the skirmisher`). */
export function sentenceMentionsLastKill(sent: string, lastKill?: LastKill | null): boolean {
  if (!lastKill?.name || !sent) return false;
  if (lastKillMentionRe(lastKill.name).test(sent)) return true;
  const last = lastKill.name.trim().split(/\s+/).pop() ?? '';
  if (last.length >= 5) {
    const esc = last.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b(?:the\\s+)?${esc}\\b`, 'i').test(sent)) return true;
  }
  return sent.split(/[^\w'-]+/).some((t) => matchesLastKillName(t, lastKill));
}

export function isDeadFoeCorpseOk(sent: string): boolean {
  return DEAD_FOE_CORPSE_OK.test(sent);
}

export function shouldRewriteDeadFoeSentence(sent: string, lastKill?: LastKill | null): boolean {
  if (!lastKill?.name || !sent) return false;
  if (!sentenceMentionsLastKill(sent, lastKill)) return false;
  if (isDeadFoeCorpseOk(sent)) return false;
  return DEAD_FOE_LIVING_REZ.test(sent) || DEAD_FOE_COMBAT_REENGAGE.test(sent);
}

/** Lock C — dead foe used as a living greeter / combatant after victory. */
export function isDeadFoeReopenedAsLiving(
  text: string,
  lastKill?: LastKill | null,
  liveEncounter?: boolean
): boolean {
  if (!text || !lastKill?.name || liveEncounter) return false;
  if (lastKill.outcome !== 'victory') return false;
  return text.split(/(?<=[.!?])\s+/).some((sent) => shouldRewriteDeadFoeSentence(sent, lastKill));
}

/** Lock C — same kill beat replayed after lastKill already committed. */
export function isClosedKillRecycle(
  text: string,
  lastKill?: LastKill | null,
  liveEncounter?: boolean
): boolean {
  if (!text || !lastKill?.name || liveEncounter) return false;
  if (lastKill.outcome !== 'victory') return false;
  return FRESH_KILL_CONNECT.test(text);
}

export function attachLastKill(state: GameState, kill: LastKill): GameState {
  let next = state;
  for (const p of [...(state.sceneFacts?.present ?? [])]) {
    if (matchesLastKillName(p, kill)) next = unseat(next, p, 'engine');
  }
  return applyPresenceFacts(next, {
    lastKill: { ...kill, place: kill.place ?? state.currentLocation },
    tension: kill.outcome === 'victory' ? 'tense' : next.sceneFacts?.tension,
  });
}

export function lastGmMentionsEnemy(state: GameState, enemyName: string): boolean {
  const last = [...(state.log ?? [])].reverse().find((e) => e.role === 'gm')?.content ?? '';
  return last.toLowerCase().includes(enemyName.toLowerCase());
}

export function proseMentionsEnemy(prose: string, enemyName: string): boolean {
  const name = (enemyName ?? '').trim();
  if (!name || !prose) return false;
  return prose.toLowerCase().includes(name.toLowerCase());
}

/** Foe is on-screen: present[], last GM beat, or this draft already names them. */
export function foeVisibleInScene(
  state: GameState,
  enemyName: string,
  draftProse?: string
): boolean {
  const name = (enemyName ?? '').trim();
  if (!name) return false;
  const needle = name.toLowerCase();
  const present = state.sceneFacts?.present ?? [];
  if (present.some((p) => String(p).toLowerCase().includes(needle))) return true;
  if (lastGmMentionsEnemy(state, name)) return true;
  if (draftProse && proseMentionsEnemy(draftProse, name)) return true;
  return false;
}

/**
 * T10RC7 / T10RC8 — book/writer subject for a foe label.
 * Role/catalog compounds (Consul Household Blade, Stonevein Ambush) are common nouns via
 * proseEncounterLabel — never a character who "said" lines. Short humanoid person names
 * (Blade, Guard, …) stay as the ledger name.
 */
function spawnSubject(enemyName: string): string {
  const raw = (enemyName ?? '').trim() || 'A threat';
  if (isEncounterRoleLabel(raw) || !isHumanoidEnemyName(raw)) return proseEncounterLabel(raw).label;
  return raw;
}

/** `scale` is the committed place's indoor/outdoor (placeScale); a room and a doorway only when indoor. */
export function autoFightSpawnPreface(
  enemyName: string,
  location?: string,
  road?: string,
  scale: 'indoor' | 'outdoor' | null = 'indoor'
): string {
  const raw = (enemyName ?? '').trim() || 'A threat';
  const name = spawnSubject(raw);
  const loc = (location ?? '').trim();
  const ground =
    (road ?? '').trim().toLowerCase()
    || (isRoadLabel(loc) ? (loc.toLowerCase() === UNDERWAY_HERE.toLowerCase() ? 'road' : loc.toLowerCase()) : '');
  if (ground) {
    return isHumanoidEnemyName(raw)
      ? `${name} steps out onto the ${ground} ahead and commits toward you.`
      : `${name} lurch onto the ${ground} ahead with a scrape of wrong motion.`;
  }
  const where = loc ? ` into ${loc}` : '';
  // Batch G — diegetic only (no "no prior cast" / "telegraph first" director chrome).
  const edge = scale === 'indoor' ? ' from the edge of the room' : scale === 'outdoor' ? ' from the edge of the open ground' : '';
  if (isHumanoidEnemyName(raw)) {
    return `${name} pushes${where || ' in'}${edge} and commits toward you.`;
  }
  return scale === 'indoor'
    ? `${name} force the doorway${where} with a scrape of wrong motion.`
    : `${name} lurch${where || ' in'}${edge} with a scrape of wrong motion.`;
}

const TIER_WORD: Record<string, string> = { trash: '', elite: 'strong ', boss: 'deadly ' };

/**
 * The one engine sign for a foe that is building but not here yet: who, what kind, and where it is
 * closing, from the foe record and this place.
 */
export function pendingFoeSign(
  foe: (Pick<ActiveEncounter, 'name'> & { threatTier?: string | number }) | null | undefined,
  state: GameState
): string | null {
  const name = (foe?.name ?? '').trim();
  if (!name) return null;
  // T10RC7 / T10RC8 — role/catalog + non-person labels reach the writer as common nouns.
  const role = isEncounterRoleLabel(name) || !isHumanoidEnemyName(name);
  const shown = role
    ? `${proseEncounterLabel(name).label} (not a character name — common noun)`
    : name;
  const kind = `${TIER_WORD[String(foe?.threatTier ?? '')] ?? ''}${role ? 'creature' : 'person'}`;
  const ground = isJourneyUnderway(state) ? (state.journey?.ground ?? '').trim().toLowerCase() : '';
  const place = (state.currentLocation ?? '').trim();
  const where = ground
    ? ` on the ${ground.replace(/^the\s+/, '')}`
    : place && !isRoadLabel(place) ? ` near ${place}` : '';
  return `${shown}, a ${kind}, is closing${where} and is not in sight yet.`;
}

/** Batch X — combat spawn engine lines belong in STATUS, not GM story body. */
export function scrubCombatSpawnLog(text: string): string {
  if (!text) return text;
  return text
    .replace(
      /\b(?:[A-Z][\w'-]*\s+)*[A-Za-z][\w'-]+\s+pushes(?:\s+(?:into|in)\s+[^.]+?)?(?:\s+from the edge of the (?:room|open ground))?\s+and commits toward you\.?\s*/g,
      ''
    )
    .replace(
      /\b(?:[A-Z][\w'-]*\s+)*[A-Za-z][\w'-]+\s+(?:forces the doorway|lurches(?:\s+(?:into|in)\b[^.]*?)?\s+with a scrape of wrong motion)[^.]*\.?\s*/g,
      ''
    )
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function hasCombatSpawnLogInBody(text: string): boolean {
  if (!text?.trim()) return false;
  return (
    /\bpushes(?:\s+(?:into|in)\s+[^.]+?)?(?:\s+from the edge of the (?:room|open ground))?\s+and commits toward you\b/i.test(text)
    || /\bforces the doorway\b/i.test(text)
    || /\blurches(?:\s+(?:into|in)\b[^.]*?)?\s+with a scrape of wrong motion\b/i.test(text)
  );
}

/**
 * Batch F — after drought preface, strip unsupported spawn geometry
 * ("breaks from debris", rubble eruptions, wall-phase invent).
 */
export function scrubDroughtSpawnInvent(
  prose: string,
  enemyName?: string
): { prose: string; scrubbed: boolean } {
  let next = prose ?? '';
  let scrubbed = false;
  const replaceWith = 'comes through the doorway';
  const patterns: RegExp[] = [
    /\b(?:breaks?|bursts?|erupts?|claws?(?:\s+(?:its|their)\s+way)?|tears?|rises?|emerges?|lurches?|crawls?|pours?|surges?|explodes?)\s+(?:free\s+)?(?:from|out of|through|up from)\s+(?:the\s+)?(?:debris|rubble|wreckage|ash(?:\s+pile)?|ruin|floorboards?)\b/gi,
    /\b(?:steps?|climbs?|scrambles?)\s+(?:out\s+)?from\s+(?:behind|under|inside)\s+(?:a\s+)?(?:pile of\s+)?(?:debris|rubble|wreckage)\b/gi,
    /\b(?:appears?|materializes?|spawns?)\s+(?:from\s+)?(?:nowhere|thin air|the (?:shadows?|debris|rubble))\b/gi,
    /\b(?:through the (?:solid )?(?:wall|floor|ceiling)|out of the (?:stone|concrete) itself)\b/gi,
  ];
  for (const re of patterns) {
    if (re.test(next)) {
      scrubbed = true;
      next = next.replace(re, replaceWith);
    }
  }
  // "NAME breaks from the debris" leftover glue
  const name = (enemyName ?? '').trim();
  if (name) {
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const named = new RegExp(
      `${esc}\\s+(?:breaks?|bursts?|erupts?|emerges?)\\s+(?:free\\s+)?from\\s+(?:the\\s+)?(?:debris|rubble)`,
      'gi'
    );
    if (named.test(next)) {
      scrubbed = true;
      next = next.replace(named, `${name} ${replaceWith}`);
    }
  }
  if (scrubbed) {
    next = next.replace(/\s{2,}/g, ' ').replace(/\s+([,.])/g, '$1').trim();
  }
  return { prose: next, scrubbed };
}

/** Mark drought/arc spawn so the next combat beat must show the foe before fight prose. */
export function markPendingSpawnPreface(state: GameState, enemyName: string): GameState {
  const name = (enemyName ?? '').trim();
  if (!name) return state;
  const base: SceneFacts = state.sceneFacts ?? {
    crowd: 'unknown',
    noise: 'unknown',
    present: [],
    props: [],
    lastBeat: '',
    updatedTurn: state.turn,
  };
  return {
    ...state,
    sceneFacts: {
      ...base,
      pendingSpawnPreface: name,
    },
  };
}

/**
 * After the writer: paint the spawn line for a foe the engine already made live (the arcDirector arrival
 * clock owns arrival). A parked foe stays parked whatever the prose says.
 */
export function ensureEncounterSpawnPreface(
  state: GameState,
  prose: string
): { prose: string; state: GameState; prepended: boolean; spawnReceipt?: string; receipts: string[] } {
  let nextProse = scrubCombatSpawnLog(prose ?? '');
  const name = state.activeEncounter?.name?.trim() || '';
  const shown = !!name && foeVisibleInScene(state, name, nextProse);
  if (!name || (shown && !state.sceneFacts?.pendingSpawnPreface)) {
    return { prose: nextProse, state, prepended: false, receipts: [] };
  }

  let spawnReceipt: string | undefined;
  // Never leave bare "already on you" combat without a setup line.
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const bareAlready =
    !!name
    && new RegExp(`${esc}\\s+is already on you`, 'i').test(nextProse)
    && !/\b(doorway|pushes|forces|commits|edge of the room|scrape)\b/i.test(nextProse);
  if (name && (!proseMentionsEnemy(nextProse, name) || bareAlready)) {
    spawnReceipt = autoFightSpawnPreface(
      name,
      state.currentLocation,
      isJourneyUnderway(state) ? state.journey?.ground : undefined,
      placeScale(state)
    );
    if (bareAlready) {
      nextProse = nextProse.replace(new RegExp(`${esc}\\s+is already on you\\.?`, 'gi'), '').trim();
    }
  }

  // Batch F — drought/arc attach must not invent debris-break / wall-phase geometry.
  {
    const invent = scrubDroughtSpawnInvent(nextProse, name);
    if (invent.scrubbed) {
      nextProse = invent.prose;
    }
  }

  let nextState: GameState = name ? seat(state, name) : state;
  nextState = applyPresenceFacts(nextState, {
    pendingSpawnPreface: undefined,
    pendingEncounter: undefined,
    tension: 'combat',
  });

  const receipts: string[] = [];
  if (spawnReceipt) receipts.push(spawnReceipt);

  return {
    prose: scrubCombatSpawnLog(nextProse),
    state: nextState,
    prepended: !!spawnReceipt,
    spawnReceipt,
    receipts,
  };
}

/**
 * Write encounterCleared receipts + lastKill. Does not apply FSM XP
 * (simulateCombat already paid the auto-fight purse).
 */
export function commitAutoFightLedger(
  state: GameState,
  result: { victory: boolean; finalPlayerHp: number }
): GameState {
  const enc: ActiveEncounter | null | undefined = state.activeEncounter;
  if (!enc) return state;
  const tick = tickEncounterTerminal(state, '[Auto-Fight]', {
    enemyDead: result.victory,
    playerDead: !result.victory && result.finalPlayerHp <= 0,
  });
  let next = tick.state;
  if (result.victory) {
    next = attachLastKill(next, {
      name: enc.name,
      outcome: 'victory',
      turn: next.turn,
      remains: true,
    });
  }
  return next;
}

/**
 * Ledger + body-type template for the Auto Fight button.
 * No second novelist — lastKill / FSM stay on the code path.
 */
export function narrateAutoFightTemplate(
  enemyName: string,
  result: { victory: boolean; rounds?: number }
): string {
  const name = (enemyName || 'the foe').trim();
  const humanoid = isHumanoidEnemyName(name);
  const body = humanoid
    ? `${name} is a person — steel, weight, boots. Not an animal.`
    : `${name} keeps the body type the name already has.`;
  if (result.victory) {
    return `You close with ${name}. ${body} The exchange is short. ${name} drops. The body stays on the floor — loot is legal.`;
  }
  return `You close with ${name}. ${body} The exchange goes badly. You go down.`;
}

export function lastKillFromAutoFightLog(state: GameState): LastKill | null {
  const log = state.log ?? [];
  for (let i = log.length - 1; i >= 0; i--) {
    const entry = log[i];
    if (entry?.role !== 'gm') continue;
    const victory = (entry.systemLog ?? []).some((l) => /Auto-Resolve Combat:\s*VICTORY/i.test(l));
    if (!victory) continue;
    const engage = [...log]
      .reverse()
      .find((e) => e.role === 'player' && /\[Auto-Fight\]\s+Engaging\s+/i.test(e.content ?? ''));
    const name =
      engage?.content?.match(/\[Auto-Fight\]\s+Engaging\s+(.+?)\.{0,3}\s*$/i)?.[1]?.trim()
      || (entry.systemLog ?? []).find((l) => /Encounter cleared:/i.test(l))?.replace(/^.*Encounter cleared:\s*/i, '').split('(')[0]?.trim()
      || 'foe';
    return { name, outcome: 'victory', turn: entry.turn, remains: true };
  }
  return null;
}
