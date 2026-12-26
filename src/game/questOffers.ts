/**
 * Brief 103 — Quest Library offers: most people never offer work unprompted (D-104), a giver sometimes does
 * (D-103), and anyone with a role pool may raise a problem on the first Talk of a visit (D-106). An offer is one
 * "Offer to help" chip in the exact pad (D-105); its quest is built and validated when offered, and only the click
 * puts it in the journal (D-117). A chain follow-on (brief 104, questChain.ts) waits on its giver and is offered
 * here on their next visit. Seeded, replay-stable.
 *
 * Slots bind by structure, never by words: the giver slot is the person; a slot with no placement or `@here`
 * is HERE's record; `@nearby-place` is one of HERE's recorded open exits. Any other placement cannot bind,
 * so that blueprint is never offered (a talk cue stays flavour).
 */
import {
  QUEST_LIBRARY,
  libraryMode,
  parseWorldSlot,
  questBlueprint,
  rolePool,
  type QuestBlueprint,
} from '../data/quests/questLibrary';
import { QUEST_OFFER_CLASSES, type NpcOfferClass } from '../data/quests/questOfferClasses';
import { isPersonTalkActionId, resolveOfferedChipFromState } from './completedEventPacket';
import { currentVisitKey } from './npcMemory';
import { presentNpcRecords, resolveNpcRecord } from './npcRecords';
import { resolvePlace, isPlaceOpenForExit } from './places';
import { commitGeneratedQuest, generateLibraryQuest, isOpenQuest } from './questGenerator';
import { canAcceptSideQuest, knownQuestRecords, SIDE_QUEST_CAP_MESSAGE } from './sideQuestCap';
import { hasOpenAsk, isGiverName } from './questGiver';
import { replayPreFeature } from './replaySeam';
import { createHashRng, type Rng } from './seededRng';
import { questListHidden } from './systemHousing';
import type { GameState, NpcMemory, PlaceRecord, Quest, QuestChainRecord, QuestCue } from './types';

/** D-103 — the pack gives these only as sentences; this is their one numeric source. */
export const AMBIENT_OFFER_MODIFIERS = {
  offeredThisScene: -0.15,
  perOpenSideQuestAboveAllowance: -0.1,
  personOfferedThisVisit: -0.2,
  friendlyOrBetter: 0.1,
} as const;
const OPEN_SIDE_QUEST_ALLOWANCE = 3;
const UNPROMPTED_OFFERS_PER_VISIT = 1;
const CUED_OFFERS_PER_SCENE = 2;
/** D-106 — one roll per person per visit, on the first Talk with them. */
export const TALK_CUE_CHANCE = 0.2;

export const QUEST_OFFER_KIND = 'quest-offer';
const OFFER_PREFIX = `${QUEST_OFFER_KIND}:`;
const FRIENDLY = new Set<NpcMemory['disposition']>(['friendly', 'allied', 'romanced']);
const CONVERSATION_POOL = 'conversation';

type OfferMechanics = { ambientOfferChance: Record<NpcOfferClass, number> };

export function ambientOfferBase(cls: NpcOfferClass): number {
  return (QUEST_LIBRARY.offerMechanics as OfferMechanics).ambientOfferChance[cls] ?? 0;
}

const norm = (s: string | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

/** The role-pool key for a person: their role hint, else their sheet job, matched exactly; `system` is not a person. */
export function npcPoolRole(person: NpcMemory): string | null {
  for (const raw of [person.roleHint, person.sheet?.job]) {
    const key = norm(raw);
    if (key && key !== 'system' && Object.prototype.hasOwnProperty.call(QUEST_LIBRARY.npcRolePools, key)) return key;
  }
  return null;
}

export function npcOfferClass(person: NpcMemory): NpcOfferClass {
  const role = npcPoolRole(person);
  return (role && QUEST_OFFER_CLASSES[role]) || 'none';
}

const isOffer = (c: QuestCue | undefined): boolean => c?.state === 'offered' || c?.state === 'accepted';
const waitingFollowOn = (c: QuestCue | undefined): boolean => c?.source === 'chain' && c.state === 'offered' && !c.visit;

function visitCues(state: GameState, visit: string): QuestCue[] {
  const out: QuestCue[] = [];
  for (const m of state.npcMemories ?? []) if (m.cue && m.cue.visit === visit) out.push(m.cue);
  return out;
}

function openSideQuests(state: GameState): number {
  return (state.quests ?? []).filter((q) => q.type === 'side' && isOpenQuest(q)).length;
}

export function ambientOfferChance(state: GameState, person: NpcMemory): number {
  const base = ambientOfferBase(npcOfferClass(person));
  if (base <= 0) return 0;
  const visit = currentVisitKey(state);
  let chance = base;
  if (visitCues(state, visit).some(isOffer)) chance += AMBIENT_OFFER_MODIFIERS.offeredThisScene;
  const over = openSideQuests(state) - OPEN_SIDE_QUEST_ALLOWANCE;
  if (over > 0) chance += AMBIENT_OFFER_MODIFIERS.perOpenSideQuestAboveAllowance * over;
  if (person.cue?.visit === visit && isOffer(person.cue)) chance += AMBIENT_OFFER_MODIFIERS.personOfferedThisVisit;
  if (FRIENDLY.has(person.disposition)) chance += AMBIENT_OFFER_MODIFIERS.friendlyOrBetter;
  return Math.max(0, Math.min(1, chance));
}

function personBlocked(state: GameState, person: NpcMemory): boolean {
  return (
    person.disposition === 'hostile'
    || !!person.shouldExit
    || !!person.exitReason
    || !!state.activeEncounter
    || !!state.roundCombat
  );
}

function lastOfferArchetype(state: GameState): string | null {
  let last: QuestCue | null = null;
  for (const m of state.npcMemories ?? []) {
    if (isOffer(m.cue) && (!last || m.cue!.turn > last.turn)) last = m.cue!;
  }
  return last ? questBlueprint(last.blueprintId)?.archetype ?? null : null;
}

/** Mode, repeat policy and "not the same archetype as the last offer". */
export function offerable(state: GameState, bp: QuestBlueprint, giver: string, lastArchetype: string | null): boolean {
  if (bp.archetype === lastArchetype) return false;
  const built = knownQuestRecords(state).filter((q) => q.blueprintId === bp.id);
  if (bp.repeatPolicy === 'once') return built.length === 0;
  if (bp.repeatPolicy === 'giver') return !built.some((q) => isGiverName(giver, q.giver ?? ''));
  return true;
}

export function inMode(state: GameState, bp: QuestBlueprint): boolean {
  const mode = libraryMode(state.engineMode);
  return !!mode && bp.modes.includes(mode);
}

function seededOrder<T>(items: T[], rng: Rng, key: (item: T) => number[]): T[] {
  return items
    .map((item) => ({ item, k: [...key(item), rng()] }))
    .sort((a, b) => {
      for (let i = 0; i < a.k.length; i++) if (a.k[i] !== b.k[i]) return a.k[i]! - b.k[i]!;
      return 0;
    })
    .map((row) => row.item);
}

type Binding = { place: string; targetPlace: string };

function placementOf(nearness: string | undefined): 'here' | 'nearby' | null {
  if (!nearness) return 'here';
  const head = nearness.split('(')[0]!.trim();
  if (head === 'here') return 'here';
  if (head === 'nearby-place') return 'nearby';
  return null;
}

function nearbyPlace(state: GameState, here: PlaceRecord, rng: Rng): string | null {
  const names = new Set<string>();
  for (const exit of here.exits ?? []) {
    const rec = resolvePlace(state.places, exit);
    if (rec && rec.name !== here.name && isPlaceOpenForExit(state, rec.name)) names.add(rec.name);
  }
  const open = [...names].sort();
  return open.length ? open[Math.floor(rng() * open.length)]! : null;
}

function bindBlueprint(state: GameState, bp: QuestBlueprint, rng: Rng): Binding | null {
  const here = resolvePlace(state.places, state.currentLocation ?? '');
  if (!here) return null;
  let nearby: string | null = null;
  for (const raw of bp.worldSlots) {
    const slot = parseWorldSlot(raw);
    if (!slot) return null;
    if (slot.key === 'giver') continue;
    const at = placementOf(slot.nearness);
    if (!at) return null;
    if (at === 'nearby') {
      nearby ??= nearbyPlace(state, here, rng);
      if (!nearby) return null;
    }
  }
  return { place: here.name, targetPlace: nearby ?? here.name };
}

function libraryQuestId(bpId: string, npcId: string, turn: number): string {
  return `gen-lib-${bpId.toLowerCase()}-${npcId.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-t${turn}`;
}

function buildFor(state: GameState, person: NpcMemory, bp: QuestBlueprint, binding: Binding, turn: number) {
  return generateLibraryQuest(state, {
    blueprintId: bp.id,
    giver: person.npcName,
    place: binding.place,
    targetPlace: binding.targetPlace,
    questId: libraryQuestId(bp.id, person.npcId, turn),
    motivation: person.goal?.motivation,
  });
}

/**
 * The first candidate that binds and builds a valid quest, with that quest (D-117: built once, here). A fresh
 * offer starts its own chain; a follow-on is the next step of the chain it follows (brief 104).
 */
function firstBound(
  state: GameState,
  person: NpcMemory,
  candidates: QuestBlueprint[],
  visit: string,
  chain?: QuestChainRecord,
): { bp: QuestBlueprint; quest: Quest } | null {
  for (const bp of candidates) {
    const binding = bindBlueprint(state, bp, createHashRng(state.seed, person.npcId, visit, bp.id, 'bind'));
    const built = binding ? buildFor(state, person, bp, binding, state.turn ?? 0).quest : null;
    if (built) return { bp, quest: { ...built, chain: chain ?? { id: built.id, step: 1 } } };
  }
  return null;
}

/** Whether this blueprint binds and builds a valid quest where this person is (a chain checks its follow-on with this). */
export function bindsWhereGiverIs(state: GameState, person: NpcMemory, bp: QuestBlueprint): boolean {
  const at = person.location && resolvePlace(state.places, person.location) ? { ...state, currentLocation: person.location } : state;
  return !!firstBound(at, person, [bp], currentVisitKey(at));
}

function withCue(state: GameState, npcId: string, patch: (m: NpcMemory) => NpcMemory): GameState {
  return { ...state, npcMemories: (state.npcMemories ?? []).map((m) => (m.npcId === npcId ? patch(m) : m)) };
}

function pendingOffer(state: GameState, visit: string): boolean {
  return visitCues(state, visit).some((c) => c.state === 'offered');
}

const tagRows = new Map(QUEST_LIBRARY.problemTags.map((row) => [row.tag, row]));

function talkCandidates(role: string, raised: string[]): QuestBlueprint[] {
  const seen = new Set<string>();
  const out: QuestBlueprint[] = [];
  const conversation = QUEST_LIBRARY.blueprints.filter((bp) => bp.pool === CONVERSATION_POOL && bp.npcRoles?.includes(role));
  for (const bp of [...rolePool(role), ...conversation]) {
    if (seen.has(bp.id) || !bp.problemTags?.some((t) => !raised.includes(t) && tagRows.has(t))) continue;
    seen.add(bp.id);
    out.push(bp);
  }
  return out;
}

/** The blueprint's most specific tag (fewest blueprints carry it) that this person has not raised yet. */
function freshTag(bp: QuestBlueprint, raised: string[]): { tag: string; spread: number } {
  let best = { tag: '', spread: Number.POSITIVE_INFINITY };
  for (const tag of bp.problemTags ?? []) {
    const spread = tagRows.get(tag)?.blueprintIds.length;
    if (spread !== undefined && !raised.includes(tag) && spread < best.spread) best = { tag, spread };
  }
  return best;
}

type CueLines = { state: GameState; cues: string[] };

function rollTalkCue(state: GameState, person: NpcMemory, visit: string): CueLines {
  if (person.offerRolls?.talk === visit) return { state, cues: [] };
  let next = withCue(state, person.npcId, (m) => ({ ...m, offerRolls: { ...m.offerRolls, talk: visit } }));
  const role = npcPoolRole(person);
  const raised = person.offerRolls?.raised ?? [];
  const holdsOffer = (person.cue?.visit === visit && isOffer(person.cue)) || waitingFollowOn(person.cue);
  const reachable = role && !holdsOffer && !personBlocked(state, person) ? talkCandidates(role, raised).filter((bp) => inMode(state, bp)) : [];
  if (!reachable.length) return { state: next, cues: [] };
  const rng = createHashRng(state.seed, person.npcId, visit, 'talk');
  if (rng() >= TALK_CUE_CHANCE) return { state: next, cues: [] };
  const ranked = seededOrder(reachable, rng, (bp) => [freshTag(bp, raised).spread, bp.npcRoles?.includes(role!) ? 0 : 1]);
  const tag = freshTag(ranked[0]!, raised).tag;
  const cued = visitCues(state, visit).filter((c) => c.source === 'talk' && isOffer(c)).length;
  const lastArchetype = lastOfferArchetype(state);
  const offer = pendingOffer(state, visit) || cued >= CUED_OFFERS_PER_SCENE
    ? null
    : firstBound(
        state,
        person,
        ranked.filter((bp) => bp.problemTags?.includes(tag) && offerable(state, bp, person.npcName, lastArchetype)),
        visit,
      );
  const cue: QuestCue = {
    source: 'talk',
    blueprintId: offer?.bp.id ?? ranked[0]!.id,
    tag,
    turn: state.turn ?? 0,
    visit,
    state: offer ? 'offered' : 'flavour',
    ...(offer ? { quest: offer.quest } : {}),
  };
  next = withCue(next, person.npcId, (m) => ({ ...m, cue, offerRolls: { ...m.offerRolls, raised: [...raised, tag] } }));
  return { state: next, cues: [`${person.npcName} raised a problem: ${cueMatter(cue, ranked[0]!)}`] };
}

function rollAmbientOffers(state: GameState, visit: string): CueLines {
  let next = state;
  const cues: string[] = [];
  const mode = libraryMode(state.engineMode);
  for (const seen of presentNpcRecords(state)) {
    const person = (next.npcMemories ?? []).find((m) => m.npcId === seen.npcId);
    if (!person || person.offerRolls?.ambient === visit) continue;
    next = withCue(next, person.npcId, (m) => ({ ...m, offerRolls: { ...m.offerRolls, ambient: visit } }));
    const unprompted = visitCues(next, visit).filter((c) => c.source === 'ambient' && isOffer(c)).length;
    if (!mode || unprompted >= UNPROMPTED_OFFERS_PER_VISIT || pendingOffer(next, visit)) continue;
    if (personBlocked(next, person) || hasOpenAsk(next, person.npcName) || waitingFollowOn(person.cue)) continue;
    const chance = ambientOfferChance(next, person);
    const rng = createHashRng(state.seed, person.npcId, visit, 'offer');
    if (chance <= 0 || rng() >= chance) continue;
    const role = npcPoolRole(person)!;
    const lastArchetype = lastOfferArchetype(next);
    const pool = rolePool(role).filter((bp) => inMode(next, bp) && offerable(next, bp, person.npcName, lastArchetype));
    const offer = firstBound(next, person, seededOrder(pool, rng, (bp) => [bp.npcRoles?.includes(role) ? 0 : 1]), visit);
    if (!offer) continue;
    const cue: QuestCue = {
      source: 'ambient',
      blueprintId: offer.bp.id,
      turn: state.turn ?? 0,
      visit,
      state: 'offered',
      quest: offer.quest,
    };
    next = withCue(next, person.npcId, (m) => ({ ...m, cue }));
    cues.push(`${person.npcName} has work to offer: ${cueMatter(cue, offer.bp)}`);
  }
  return { state: next, cues };
}

/**
 * A follow-on waiting on its giver (brief 104) is offered on the first turn they are present: built at HERE now,
 * as the next step of the chain, with the "follows" fact for the writer.
 */
function surfaceFollowOns(state: GameState, visit: string): CueLines {
  let next = state;
  const cues: string[] = [];
  for (const seen of presentNpcRecords(state)) {
    const person = (next.npcMemories ?? []).find((m) => m.npcId === seen.npcId);
    const cue = person?.cue;
    const bp = cue ? questBlueprint(cue.blueprintId) : undefined;
    if (!person || !bp || cue?.source !== 'chain' || cue.state !== 'offered' || cue.visit || !cue.follows) continue;
    if (personBlocked(next, person) || pendingOffer(next, visit)) continue;
    const earlier = (next.quests ?? []).find((q) => q.id === cue.follows!.questId);
    const chain = { id: earlier?.chain?.id ?? cue.follows.questId, step: (earlier?.chain?.step ?? 1) + 1 };
    const offer = firstBound(next, person, [bp], visit, chain);
    if (!offer) continue;
    next = withCue(next, person.npcId, (m) => ({ ...m, cue: { ...cue, visit, turn: next.turn ?? 0, quest: offer.quest } }));
    const ended = cue.follows.outcome === 'success' ? 'succeeded' : 'failed';
    cues.push(`${person.npcName} has more work to offer: ${bp.hookConcept} (follows: ${cue.follows.name}, which ${ended})`);
  }
  return { state: next, cues };
}

/** Offers and cues left from an earlier visit go quiet; the chip only lives in the visit that raised it. */
function quietEarlierVisits(state: GameState, visit: string): GameState {
  const stale = (m: NpcMemory) =>
    m.cue && !!m.cue.visit && m.cue.visit !== visit && (m.cue.state === 'offered' || m.cue.state === 'flavour');
  if (!(state.npcMemories ?? []).some(stale)) return state;
  return {
    ...state,
    npcMemories: (state.npcMemories ?? []).map((m) => (stale(m) ? { ...m, cue: { ...m.cue!, state: 'quiet' as const, quest: undefined } } : m)),
  };
}

function parseOfferId(actionId: string): { npcId: string; blueprintId: string } | null {
  if (!actionId.startsWith(OFFER_PREFIX)) return null;
  const rest = actionId.slice(OFFER_PREFIX.length);
  const cut = rest.lastIndexOf(':');
  if (cut <= 0) return null;
  return { npcId: rest.slice(0, cut), blueprintId: rest.slice(cut + 1) };
}

/** What the cue is about: the raised problem for a talk cue, the blueprint's hook for unprompted work. */
function cueMatter(cue: Pick<QuestCue, 'tag'>, bp: QuestBlueprint): string {
  return (cue.tag && tagRows.get(cue.tag)?.problem) || bp.hookConcept;
}

function acceptOffer(state: GameState, actionId: string, visit: string): { state: GameState; receipts: string[]; cues: string[] } {
  const id = parseOfferId(actionId);
  const person = id ? (state.npcMemories ?? []).find((m) => m.npcId === id.npcId) : undefined;
  const cue = person?.cue;
  const bp = id ? questBlueprint(id.blueprintId) : undefined;
  if (!person || !cue?.quest || !bp || cue.state !== 'offered' || cue.visit !== visit || cue.blueprintId !== bp.id) {
    return { state, receipts: [], cues: [] };
  }
  const turn = state.turn ?? 0;
  const quest: Quest = { ...cue.quest, revealedTurn: turn, activatedTurn: turn };
  if (!canAcceptSideQuest(state, quest)) {
    return {
      state,
      receipts: [SIDE_QUEST_CAP_MESSAGE],
      cues: [`${person.npcName} still has this work to offer: ${cueMatter(cue, bp)}`],
    };
  }
  const taken: QuestCue = { ...cue, state: 'accepted', questId: quest.id };
  delete taken.quest;
  const next = withCue(commitGeneratedQuest(state, quest), person.npcId, (m) => ({ ...m, cue: taken }));
  return {
    state: next,
    receipts: questListHidden(state.systemHousing) ? [] : [`Quest: ${quest.name} (for ${person.npcName})`],
    cues: [`${person.npcName} took your offer of help with: ${cueMatter(cue, bp)}`],
  };
}

/** The pending offer's chip for this visit (D-105: the pad owner gives it a slot; it never adds one). */
export function questOfferChips(state: GameState): Array<{
  label: string;
  actionId: string;
  kind: typeof QUEST_OFFER_KIND;
  slotCategory: 'act';
  entityId: string;
}> {
  const visit = currentVisitKey(state);
  const out: ReturnType<typeof questOfferChips> = [];
  for (const m of presentNpcRecords(state)) {
    const cue = (state.npcMemories ?? []).find((r) => r.npcId === m.npcId)?.cue;
    if (cue?.state !== 'offered' || cue.visit !== visit || !cue.quest) continue;
    out.push({
      label: `Offer to help ${m.npcName}`,
      actionId: `${OFFER_PREFIX}${m.npcId}:${cue.blueprintId}`,
      kind: QUEST_OFFER_KIND,
      slotCategory: 'act' as const,
      entityId: `npc:${m.npcName}`,
    });
  }
  return out;
}

/**
 * One turn of brief 103: accept a clicked offer, quiet earlier visits, offer any follow-on whose giver is here
 * (brief 104), the first-Talk cue for the person spoken to, then the ambient roll for everyone present who has not rolled this visit. `cues` are the writer's
 * QUEST CUE lines; `receipts` are engine results.
 */
export function applyQuestOfferTurn(
  state: GameState,
  input: string,
): { state: GameState; receipts: string[]; cues: string[] } {
  if (!libraryMode(state.engineMode) || replayPreFeature()) return { state, receipts: [], cues: [] };
  const visit = currentVisitKey(state);
  const chip = resolveOfferedChipFromState(state, input);
  const actionId = chip?.actionId ?? '';
  let next = state;
  const receipts: string[] = [];
  const cues: string[] = [];
  if (actionId.startsWith(OFFER_PREFIX)) {
    const accepted = acceptOffer(next, actionId, visit);
    next = accepted.state;
    receipts.push(...accepted.receipts);
    cues.push(...accepted.cues);
  }
  next = quietEarlierVisits(next, visit);
  const followOns = surfaceFollowOns(next, visit);
  next = followOns.state;
  cues.push(...followOns.cues);
  const spokenTo = isPersonTalkActionId(actionId) && chip?.entityId?.startsWith('npc:')
    ? resolveNpcRecord(next, chip.entityId.slice(4))
    : undefined;
  if (spokenTo) {
    const talk = rollTalkCue(next, spokenTo, visit);
    next = talk.state;
    cues.push(...talk.cues);
  }
  const ambient = rollAmbientOffers(next, visit);
  return { state: ambient.state, receipts, cues: [...cues, ...ambient.cues] };
}
