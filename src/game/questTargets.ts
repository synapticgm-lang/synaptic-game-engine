/**
 * tt-build-questtargets — a quest's targets are put in the world when the quest is made.
 * - Each step's item or person is placed where the step is taken. A step inside a place ("inside", "the great
 *   hall") goes into a room of that place's dungeon card, built then, or the card already stored there, so
 *   quests that share a dungeon share its rooms.
 * - A step ticks only when the engine records the player finding or meeting its target at its spot: the step's
 *   own action, a search there, naming it, or talking to the person. A chip or an arrival alone ticks nothing.
 * - The dungeon card lives on its place record: leaving parks it there (rooms cleared, loot taken, targets
 *   found), going back reopens it, and a card is never auto-closed.
 * - q31-L1 / RC-2: the action class comes from `parsePlayerIntent` (and the step's verb/object chip), not
 *   local verb word lists. K, G-m57 and QV reuse `actionMatchesObjective`.
 */
import type { GameState, Quest, QuestObjective, QuestTarget } from './types';
import { ensureDungeonCard, isDungeonCard } from './dungeonCard';
import { createHashRng } from './seededRng';
import { stepChip } from './choiceRanking';
import { peopleHere } from './chipLegality';
import { isGiverName } from './questGiver';
import { hubsForBibleId, matchHub } from './outdoorHubs';
import { parsePlayerIntent, WAIT_INTENT_LABEL, type IntentKind } from './intentParser';
import { resolveCarriedItem } from './itemResolver';
import { generatedStepAction } from './questGenerator';
import { questBlueprint } from '../data/quests/questLibrary';
import { QUEST_STRATEGIES } from './writerContract';
import { clauseToThirdPerson } from './writerCueLines';
import { asksAboutSomethingElse, deedActionSatisfied, isCarryStep, isEnterStep, questStepNeedsDeed, sharesSubject } from './questDeed';
import { soughtPhrase } from './placeSeek';
import { isSrdFoe } from './questFoe';
import { addItem } from './inventory';

const HANDS_OVER = /^(?:hand|give|deliver|return)\b.+\b(?:to|at|over)\b/i;
const TAKES_FROM = /^(?:take|collect|receive|accept|get|fetch|pick up)\b.+\bfrom\b/i;

export { questStepNeedsDeed };

/**
 * The action a step is taken by, when the step has one recorded.
 * Generated steps carry `stepAction`. Older generated saves are read from the strategy in the
 * quest id, or from the library blueprint's strategy, and the step's index.
 */
function stepActionOf(quest: Quest, step: QuestObjective, idx: number): 'talk' | 'other' | null {
  if (step.stepAction) return step.stepAction;
  const id = quest.id ?? '';
  const fromId = id.startsWith('gen-hub-') ? QUEST_STRATEGIES.find((s) => id.endsWith(`-${s}`)) : undefined;
  const fromBlueprint = quest.blueprintId ? questBlueprint(quest.blueprintId)?.engineStrategy : undefined;
  const strategy = fromId ?? (fromBlueprint && (QUEST_STRATEGIES as readonly string[]).includes(fromBlueprint) ? fromBlueprint : undefined);
  if (strategy) return generatedStepAction(strategy, idx);
  return null;
}

function isTalkAction(action: string): boolean {
  const id = action.trim();
  if (id.startsWith('person:') && id.endsWith(':talk')) return true;
  return MEET_KINDS.has(parsePlayerIntent(action).kind);
}

const chipKey = (s: string) => (s ?? '').replace(/\s+/g, ' ').replace(/[.!?]+$/, '').trim().toLowerCase();
const bare = (s: string) => chipKey(s).replace(/^(?:the|a|an)\s+/, '');
const words = (s: string) => ` ${chipKey(s).replace(/[^a-z0-9' ]+/g, ' ')} `;

/** Intent classes that find or inspect a placed thing (search / look / examine / investigate). */
const FIND_KINDS: ReadonlySet<IntentKind> = new Set(['search', 'observe']);

/** Intent classes that meet a person. */
const MEET_KINDS: ReadonlySet<IntentKind> = new Set(['talk']);

/** The player stands at a known place (a hub by any of its names, or a room inside it). */
export function atPlace(state: GameState, place: string): boolean {
  const hubs = hubsForBibleId(state.campaignBibleId);
  const name = (s: string) => bare(matchHub(hubs, s)?.name ?? s);
  const here = name(state.currentLocation ?? '');
  const p = name(place);
  return !!here && !!p && (here === p || here.includes(p));
}

/**
 * Place a step's target. One inside a place goes into a room of its dungeon card: the room its anchor names
 * ("hall"), else a seeded room past the entry, so walking in never finds it.
 */
/** Rooms you can walk to from the entry. A secret with no door is not one of them. */
function reachableRoomIds(card: NonNullable<GameState['activeDungeon']>): Set<string> {
  const entry = card.nodes.find((n) => (n.tags ?? []).includes('entry'))?.id
    ?? card.nodes.find((n) => n.id === 'r0')?.id
    ?? card.currentNodeId;
  const seen = new Set<string>([entry]);
  const queue = [entry];
  while (queue.length) {
    const id = queue.shift()!;
    for (const next of card.nodes.find((n) => n.id === id)?.connections ?? []) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen;
}

export function placeQuestTarget(
  state: GameState,
  quest: Quest,
  step: QuestObjective,
  target: QuestTarget
): { state: GameState; target: QuestTarget } {
  if (!step.room || !target.place) return { state, target };
  const { state: next, card } = ensureDungeonCard(state, target.place);
  const open = reachableRoomIds(card);
  const rooms = card.nodes.filter(
    (n) => open.has(n.id) && n.id !== card.currentNodeId && !(n.tags ?? []).some((t) => t === 'entry' || t === 'stair')
  );
  const named = step.room === 'inside' ? [] : rooms.filter((n) => words(n.name ?? '').includes(` ${step.room!.toLowerCase()} `));
  const pool = named.length ? named : rooms;
  const rng = createHashRng(`${state.seed ?? state.saveId ?? 'quest'}:${quest.id}:${step.id}`, 'quest-target');
  const room = pool[Math.floor(rng() * pool.length)];
  return { state: next, target: room ? { ...target, place: card.siteName ?? card.dungeonName, nodeId: room.id } : target };
}

/**
 * Where the player stands against a target: at it (true), outside the door of the place whose room holds it
 * ('door', the step's chip is the way in), or away (false). A person must be here to be met.
 */
export function targetSpot(state: GameState, step: QuestObjective): boolean | 'door' {
  const t = step.target;
  if (!t || t.foundTurn != null) return false;
  if (t.nodeId || step.room) {
    const d = state.activeDungeon;
    if (isDungeonCard(d) && (d.siteName ?? d.dungeonName) === t.place) return d.currentNodeId === t.nodeId;
    return !!t.place && atPlace(state, t.place) && 'door';
  }
  if (t.place && !atPlace(state, t.place)) return false;
  const here = peopleHere(state);
  const withPeople = t.kind === 'person' ? [t.name] : step.people ?? [];
  return !withPeople.length || withPeople.some((p) => here.some((n) => isGiverName(n, p)));
}

/**
 * Shared objective matcher (K, G-m57, QV): the player's action finds or meets this step's target.
 * Drive from the structured verb/object chip, `parsePlayerIntent` class, and named object — not verb word lists.
 * Callers still require `targetSpot` (the engine place/person record) before a tick.
 */
export function actionMatchesObjective(step: QuestObjective, action: string): boolean {
  const t = step.target;
  if (!t || !(action ?? '').trim()) return false;
  const intent = parsePlayerIntent(action);
  const said = words(action);
  const objectBare = bare(step.object ?? t.name);
  // Intent targets are extracted FROM the action — never treat "target word appears in the action"
  // as naming the step object (T10I: Ask … about the lead matched mud via target "lead").
  const named =
    (!!objectBare && said.includes(words(objectBare)))
    || intent.targets.some((x) => {
      const b = bare(x);
      if (!b || !objectBare) return false;
      if (b === objectBare) return true;
      const tw = words(b);
      const ow = words(objectBare);
      return ow.includes(tw) || tw.includes(ow);
    })
    || (t.kind === 'person'
      && words(t.name)
        .trim()
        .split(' ')
        .some((w) => w.length >= 4 && said.includes(` ${w} `)));
  const about = [step.description, step.object, t.name];
  if (MEET_KINDS.has(intent.kind) && asksAboutSomethingElse(action, about)) return false;
  if (questStepNeedsDeed(step.description)) {
    return deedActionSatisfied(step.description, action) && (t.kind !== 'person' || named || !namesAPerson(action));
  }
  const ownVerb = (step.description ?? '').trim().split(/\s+/)[0] ?? '';
  const doesStep = ownVerb.length >= 3 && said.includes(words(ownVerb));
  if (t.kind === 'person') return named && (MEET_KINDS.has(intent.kind) || doesStep);
  // Item / find: naming the object, or a find/inspect class action at the spot (spot is the caller's gate).
  // Talk never completes a find step by itself (person routes use applyQuestRouteOutcome), except a step that is learnt.
  if (MEET_KINDS.has(intent.kind)) return LEARNS.test(step.description ?? '') && named;
  const genericSearch = /^search(?: the area)?$/i.test((action ?? '').trim());
  if (genericSearch) return false;
  if (/^(?:look inward|read the system(?: trail)?)$/i.test((action ?? '').trim())) return false;
  if (!doesStep && OTHER_WORK.has(intent.label) || (!doesStep && intent.kind === 'attack')) return false;
  const sought = soughtPhrase(action);
  const elsewhere = !!sought && !about.some((text) => !!text && sharesSubject(sought, text));
  return named || (FIND_KINDS.has(intent.kind) && intent.label !== WAIT_INTENT_LABEL && !elsewhere);
}

const LEARNS = /^(?:learn|find out|discover)\b/i;
/** Work of its own. Naming the step's thing while doing it is not taking the step. */
const OTHER_WORK: ReadonlySet<string> = new Set(['craft', 'buy', 'heal', 'rest', 'stat_spend', 'insight', 'system_read', 'status_read']);
const namesAPerson = (action: string) => /\b(?:to|with|tell|inform|ask|give|hand|show|bring)\s+(?:the\s+)?[A-Z][\w'’-]+/.test(action);

/** A step that names a floor is taken on that floor. */
function onNamedFloor(state: GameState, step: QuestObjective): boolean {
  const floor = (step.description ?? '').match(/\bfloor \d+\b/i)?.[0].toLowerCase();
  return !floor || words(state.currentLocation ?? '').includes(` ${floor} `);
}

/** A step a won fight takes, in whatever words the player fought it. */
function wonThisTurn(state: GameState, step: QuestObjective): boolean {
  const kill = state.sceneFacts?.lastKill;
  if (kill?.outcome !== 'victory' || kill.turn !== (state.turn ?? 0)) return false;
  return /\bsurvive\b/i.test(step.description ?? '') || (defeatStageOpen(state, step.description) && defeatRecorded(state, step));
}

/** A step a won fight takes: beating a foe, or facing one that has a body to fight. */
function defeatStageOpen(state: GameState, description: string): boolean {
  const text = description ?? '';
  return /\b(?:defeat|kill|slay|warden|boss)\b/i.test(text)
    || (state.engineMode === 'dnd' && /^(?:confront|face|challenge)\b/i.test(text) && isSrdFoe(text));
}

/** A load is carried past its danger once the player stands where it goes. */
function carriedThere(state: GameState, steps: QuestObjective[], idx: number): boolean {
  if (!isCarryStep(steps[idx]?.description ?? '')) return false;
  const goes = steps[idx + 1]?.target?.place;
  return !!goes && atPlace(state, goes);
}

/** A Defeat stage ticks only when the engine recorded that foe's live-combat victory. A miss with no enemy does not. */
const QUEST_LOAD = /\b(?:packages?|parcels?|bundles?|medallions?|proof|invitation)\b/i;

/** The carried load a handover moves. "It" means the one quest load in the bag. */
function carriedQuestLoad(state: GameState, action: string, step: QuestObjective) {
  const named = resolveCarriedItem(state.inventory, action) ?? resolveCarriedItem(state.inventory, step.description ?? '');
  if (named) return named;
  if (!/\b(?:hand|give|deliver|return)\b/i.test(action)) return null;
  const loads = (state.inventory ?? []).filter((item) => (item.quantity ?? 1) > 0 && QUEST_LOAD.test(item.name ?? ''));
  return loads.length === 1 ? loads[0]! : null;
}

/** The load a take-from step hands the player, named by the step. */
function receiveQuestLoad(state: GameState, step: QuestObjective): GameState {
  const named = (step.description ?? '').replace(/^(?:take|collect|receive|accept|get|fetch|pick up)\s+(?:the\s+)?/i, '').replace(/\s+from\b.*$/i, '').trim();
  const name = named || 'package';
  const held = (state.inventory ?? []).some((item) => (item.name ?? '').toLowerCase().includes(name.toLowerCase()) || name.toLowerCase().includes((item.name ?? '').toLowerCase()));
  if (held) return state;
  const added = addItem(state, {
    id: `quest-load-${(step.id ?? name).toLowerCase().replace(/\s+/g, '-')}`,
    name: name.replace(/^\w/, (ch) => ch.toUpperCase()),
    rarity: 'Common',
    quantity: 1,
    description: 'Quest load.',
  });
  return added.ok ? added.state : state;
}

/** A successful handover moves the carried load out of the bag. Credit waits on that transfer. */
function transferQuestLoad(state: GameState, action: string, step: QuestObjective): GameState | null {
  const item = carriedQuestLoad(state, action, step);
  // A quest load the bag never held can still be handed over. A carried load must leave the bag.
  if (!item) return state;
  const recipient = (step.target?.kind === 'person' ? step.target.name : step.people?.[0] ?? '').trim().toLowerCase();
  const here = peopleHere(state).map((name) => name.toLowerCase());
  const met = !recipient || here.some((name) => name === recipient || name.includes(recipient) || recipient.includes(name));
  // A handover needs the receiver here and the player at the step. Standing near the door is not enough.
  if (!met || targetSpot(state, step) !== true) return null;
  const inventory = (state.inventory ?? []).flatMap((row) => {
    if (row.id !== item.id && row.name !== item.name) return [row];
    const left = (row.quantity ?? 1) - 1;
    return left > 0 ? [{ ...row, quantity: left }] : [];
  });
  return { ...state, inventory };
}

function defeatRecorded(state: GameState, step: QuestObjective): boolean {
  const kill = state.sceneFacts?.lastKill;
  if (!kill?.name || kill.outcome !== 'victory') return false;
  const named = `${step.description ?? ''} ${step.target?.name ?? ''} ${step.object ?? ''}`.toLowerCase();
  const foe = kill.name.trim().toLowerCase();
  if (!foe) return false;
  if (named.includes(foe)) return true;
  return foe.split(/\s+/).some((word) => word.length >= 4 && named.includes(word));
}

/** The engine's find / meet this turn: every active quest's open step whose target the player takes at its spot. */
export function findQuestTargets(
  state: GameState,
  playerInput: string,
  actFailed = false,
  hereBefore?: string,
): { state: GameState; receipts: string[]; facts: string[]; cues: string[] } {
  const action = (playerInput ?? '').replace(/\s+/g, ' ').trim();
  const receipts: string[] = [];
  const facts: string[] = [];
  const cues: string[] = [];
  const actor = (state.character?.name ?? '').trim() || 'The player';
  if (!action) return { state, receipts, facts, cues };
  // A failed or blocked act cannot advance a quest stage. What the engine recorded (a fight won, a load brought in) still counts.
  const failed = actFailed || state.lastCheckResult?.outcome === 'failure' || state.lastCheckResult?.outcome === 'fail';
  // Going in is done from the place just left: the player walked through its gate, and HERE is now the far side.
  const leftBehind = hereBefore && hereBefore !== state.currentLocation ? { ...state, currentLocation: hereBefore } : null;
  const arrivedIn = (o: QuestObjective) =>
    isEnterStep(o.description) && !state.journey && !!hereBefore && hereBefore !== state.currentLocation && !/\broad\b/i.test(state.currentLocation ?? '');
  const atSpot = (o: QuestObjective) =>
    arrivedIn(o) || targetSpot(state, o) === true || (!!leftBehind && isEnterStep(o.description) && targetSpot(leftBehind, o) === true);
  let working = state;
  const quests = (state.quests ?? []).map((q) => {
    if (q.status !== 'active') return q;
    let hit = false;
    const steps = q.objectives ?? [];
    // D-143: a step completes only on the action that matches it, and only when it is the quest's current step.
    let current = steps.findIndex((o) => !o.completed && !o.optional);
    const talk = isTalkAction(action);
    const objectives = steps.map((o, idx) => {
      const carried = !o.completed && idx === current && carriedThere(working, steps, idx);
      if (o.completed || !o.target) return o;
      const won = wonThisTurn(working, o);
      // The recorded fight is its own proof of where it was won.
      if (!carried && !won && !atSpot(o)) return o;
      if (!carried && !won && !arrivedIn(o) && (failed || !actionMatchesObjective(o, action))) return o;
      // Entering counts only on arrival. Setting out, or standing on the road, is not being inside.
      if (isEnterStep(o.description) && !arrivedIn(o)) return o;
      // With no place to tie it down, a deed counts only in its turn, and on the floor it names.
      if ((won || !o.target.place) && o.target.kind !== 'person' && ((idx !== current && !o.optional) || !onNamedFloor(state, o))) return o;
      if (defeatStageOpen(working, o.description) && !defeatRecorded(working, o)) return o;
      if (stepActionOf(q, o, idx) !== null && idx !== current && !o.optional) return o;
      if (talk && o.target?.kind === 'person' && stepActionOf(q, o, idx) === 'other') return o;
      if (HANDS_OVER.test((o.description ?? '').trim())) {
        const moved = transferQuestLoad(working, action, o);
        if (!moved) return o;
        working = moved;
      }
      // Taking the load from the person who holds it puts it in the bag. Credit without the item is not the hand-over.
      if (TAKES_FROM.test((o.description ?? '').trim())) {
        working = receiveQuestLoad(working, o);
      }
      hit = true;
      // One won fight can take the step it survived and the foe it beat. Any other act takes one step.
      if ((won || carried) && idx === current) current = steps.findIndex((next, i) => i > idx && !next.completed && !next.optional);
      receipts.push(`Quest stage: ${q.name} — ${stepChip(o) ?? o.description}`);
      const d = o.description.trim();
      const deed = `${d.charAt(0).toLowerCase()}${d.slice(1)}`;
      const fact = `You ${deed}`;
      const cue = clauseToThirdPerson(deed, actor);
      // Two quests can close on the same deed. The page says that deed once.
      if (!facts.includes(fact)) facts.push(fact);
      if (!cues.includes(cue)) cues.push(cue);
      return { ...o, completed: true, target: { ...o.target!, foundTurn: working.turn ?? 0 } };
    });
    if (!hit) return q;
    const done = objectives.every((o) => o.completed || o.optional);
    return { ...q, objectives, ...(done ? { status: 'completed' as const } : {}) };
  });
  return receipts.length ? { state: { ...working, quests }, receipts, facts, cues } : { state: working, receipts, facts, cues };
}
