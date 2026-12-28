/**
 * The foe a quest step names. A Defeat or Confront step whose foe has a body to fight opens that fight when the
 * player goes after it at the step's own place. The same engine fight then settles it, and only its recorded
 * victory takes the step.
 */
import type { ActiveEncounter, GameState, Quest, QuestObjective } from './types.ts';
import { placeIdForStep } from './questRoutes.ts';
import { hubsForBibleId, matchHub, type OutdoorHub } from './outdoorHubs.ts';
import { SRD_MONSTERS } from './rules/srdMonsters.ts';
import { crToXp } from './xpRules.ts';

const FIGHT_STEP = /^(defeat|kill|slay|confront|face|challenge)\s+(?:the\s+|an?\s+)?(.+?)[.!?]*$/i;
/** The line goes after someone: it fights them, faces them, or seeks them out. */
const GOES_AFTER = /\b(?:attack|fight|defeat|strike|kill|slay|confront|challenge|face|hunt|seek|find|look\s+for|search\s+for|track)(?:s|ing)?\b/i;
const ASKS_FIRST = /\b(?:ask|tell|talk|speak|read|about|whether)\b/i;

const plain = (text: string) => (text ?? '').toLowerCase().replace(/^(?:the|an?)\s+/, '').replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();

function foeOf(description: string): { verb: string; name: string } | null {
  const hit = (description ?? '').trim().match(FIGHT_STEP);
  return hit?.[2] ? { verb: hit[1]!.toLowerCase(), name: hit[2].trim() } : null;
}

function srdRow(name: string) {
  return SRD_MONSTERS.find((row) => plain(row.name) === plain(name));
}

/** The step's foe is a creature of the bestiary, so facing it is a fight and not a conversation. */
export function isSrdFoe(description: string): boolean {
  const foe = foeOf(description);
  return !!foe && !!srdRow(foe.name);
}

/** The hubs this foe is met at: one whose own text names it, else the hubs the quest is linked to. */
function foeHubs(state: GameState, quest: Quest, foe: string): OutdoorHub[] {
  const hubs = hubsForBibleId(state.campaignBibleId);
  const naming = hubs.filter((hub) => plain(`${hub.name} ${hub.blurb}`).includes(plain(foe)));
  return naming.length ? naming : hubs.filter((hub) => hub.linkedQuestIds?.includes(quest.id));
}

/** Where the foe stands, and whether the player is there. */
function foeGround(state: GameState, quest: Quest, step: QuestObjective, foe: string): { here: boolean; name: string } {
  const here = state.currentLocation ?? '';
  const hubs = hubsForBibleId(state.campaignBibleId);
  const hereHub = matchHub(hubs, here);
  const own = step.target?.place ?? placeIdForStep(step);
  const at = foeHubs(state, quest, foe);
  if (at.length && !(own && srdRow(foe))) return { here: !!hereHub && at.some((hub) => hub.id === hereHub.id), name: at[0]!.name };
  // Nothing says where it stands: the player who goes after it has found it here.
  if (!own) return { here: true, name: here };
  return { here: plain(here).includes(plain(matchHub(hubs, own)?.name ?? own)), name: own };
}

function questFoeEncounter(state: GameState, name: string): ActiveEncounter {
  const row = state.engineMode === 'dnd' ? srdRow(name) : undefined;
  if (row) {
    return {
      name: row.name,
      level: 1,
      hp: row.hp,
      maxHp: row.hp,
      armorClass: row.ac,
      strength: row.scores.STR,
      dexterity: row.scores.DEX,
      constitution: row.scores.CON,
      xpReward: crToXp(row.cr),
      goldReward: 0,
      cr: row.cr,
      source: 'quest-foe',
    };
  }
  const level = Math.max(1, state.character?.level ?? 1) + 1;
  const maxHp = Math.round((10 + level * 4) * 1.5);
  return {
    name,
    level,
    hp: maxHp,
    maxHp,
    armorClass: 11 + Math.min(5, Math.ceil(level / 2)),
    strength: 11 + level,
    dexterity: 10,
    constitution: 11 + level,
    xpReward: Math.round((20 + level * 5) * 1.5),
    goldReward: 0,
    source: 'quest-foe',
    levelSource: 'table',
    elite: true,
  };
}

/** The open fight step this line goes after. A Survive step before it is lived through by the same fight. */
function openFoeStep(state: GameState, input: string): { quest: Quest; step: QuestObjective; foe: string } | null {
  const said = ` ${plain(input)} `;
  for (const quest of state.quests ?? []) {
    if (quest.status !== 'active') continue;
    const step = (quest.objectives ?? []).find((o) => !o.completed && !o.optional && !/\bsurvive\b/i.test(o.description ?? ''));
    const foe = step ? foeOf(step.description) : null;
    if (!step || !foe || !said.includes(` ${plain(foe.name)} `)) continue;
    const fightable = state.engineMode === 'dnd' ? !!srdRow(foe.name) : state.engineMode === 'litrpg' && /^(?:defeat|kill|slay)$/.test(foe.verb);
    if (fightable) return { quest, step, foe: foe.name };
  }
  return null;
}

/** The open quest foe this line goes after, and the ground it stands on. */
function foeGoneAfter(state: GameState, input: string): { foe: string; here: boolean; place: string } | null {
  if (!state.openingEstablishment?.complete || state.activeEncounter || state.sceneFacts?.pendingEncounter) return null;
  if (!GOES_AFTER.test(input ?? '') || ASKS_FIRST.test(input)) return null;
  const open = openFoeStep(state, input);
  if (!open) return null;
  const ground = foeGround(state, open.quest, open.step, open.foe);
  return { foe: open.foe, here: ground.here, place: ground.name };
}

/** What the player learns when the quest foe they go after stands somewhere else. */
export function questFoeElsewhere(state: GameState, input: string): string | null {
  const open = foeGoneAfter(state, input);
  return open && !open.here ? `The ${open.foe} is not here. It holds ${open.place}.` : null;
}

/** Open the quest foe's fight when the player goes after it where it stands. */
export function startQuestFoeFromInput(state: GameState, input: string): { state: GameState; receipts: string[]; fightInput?: string; fact?: string } | null {
  const open = foeGoneAfter(state, input);
  if (!open?.here) return null;
  return { state: { ...state, activeEncounter: questFoeEncounter(state, open.foe) }, receipts: [], fightInput: `Attack ${open.foe}` };
}

/** Arriving where the open fight step's foe stands makes that foe present. The fight starts from that presence. */
export function engageQuestFoeHere(state: GameState): { state: GameState; fact: string } | null {
  if (!state.openingEstablishment?.complete || state.activeEncounter || state.sceneFacts?.pendingEncounter) return null;
  for (const quest of state.quests ?? []) {
    if (quest.status !== 'active') continue;
    const open = (quest.objectives ?? []).filter((o) => !o.completed && !o.optional);
    const step = open.find((o) => foeOf(o.description)) ?? null;
    const current = open[0];
    const foe = step ? foeOf(step.description) : null;
    if (!step || !foe || !current) continue;
    if (current !== step && !/\bsurvive\b/i.test(current.description ?? '')) continue;
    const fightable = state.engineMode === 'dnd' ? !!srdRow(foe.name) : state.engineMode === 'litrpg' && /^(?:defeat|kill|slay)$/.test(foe.verb);
    if (!fightable) continue;
    const ground = foeGround(state, quest, step, foe.name);
    if (!ground.here) continue;
    return {
      state: { ...state, activeEncounter: questFoeEncounter(state, foe.name) },
      fact: `The ${foe.name} is here.`,
    };
  }
  return null;
}
