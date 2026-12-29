/**
 * OPT-2 — engine situation and quest generator (tabletop + LitRPG/RPG adapters).
 *
 * Structure as typed data templates after Doran and Parberry 2011
 * ("A Prototype Quest Generator Based on a Structural Analysis of Quests from Four MMORPGs"):
 * motivation → strategy → atomic steps. Cite: Doran, J. and Parberry, I., 2011.
 *
 * Tabletop hooks: The Lazy GM's Resource Document (Michael E. Shea, CC BY 4.0).
 * Stat blocks, DCs and XP rewards: SRD 5.2.1 (Wizards of the Coast LLC, CC BY 4.0).
 * SRD 5.2.1 Typical Difficulty Classes: Very easy 5, Easy 10, Medium 15, Hard 20,
 * Very hard 25, Nearly impossible 30.
 * SRD 5.2.1: "When you take the Study action, you make an Intelligence check
 * to find out information."
 *
 * LitRPG/RPG (q42-OPT2m): troubles and turning points from Datasworn CC BY 4.0 oracle
 * objects only (filter source.license). Credit: Shawn Tomkin (Ironsworn), rsek (Datasworn),
 * XenotropicDev (TheOracle). LitRPG = system quests/bounties with XP + loot; Story RPG =
 * personal favours with standing stakes. Route thirds follow OPT-4 (skill/system | contact/standing).
 */
import type { DoranMotivation, GameState, NpcMemory, Quest, QuestObjective, QuestRoute } from './types';
import { evaluateMidVisitProposal, worldTechLevel } from './midVisitProposal';
import type { GameEvent } from './parser';
import { validateQuestStepRoutes } from './questRoutes';
import { DC_LADDER } from './rules/exploration';
import { DND_XP_BY_CR } from './xpRules';
import { SRD_MONSTERS } from './rules/srdMonsters';
import { DATASWORN_CREDIT, dataswornSituationOracleRows } from './dataswornCharacterSeeds';
import { replayPreFeature } from './replaySeam';
import { hubsForBibleId, matchHub } from './outdoorHubs';
import type { WriterQuestProposal, WriterQuestStrategy } from './writerContract';
import { QUEST_STRATEGIES } from './writerContract';
import { questBlueprint } from '../data/quests/questLibrary';

/** Open-quest floor (default 1). Not a turn timer — hub jobs ignore this. */
export const QUEST_FLOOR = 1;

export const LAZY_GM_LICENSE = 'CC BY 4.0';
export const LAZY_GM_SOURCE = {
  work: "The Lazy GM's Resource Document",
  author: 'Michael E. Shea',
  license: LAZY_GM_LICENSE,
} as const;

export type QuestStrategyId = WriterQuestStrategy;

export type LazyGmHookRow = {
  id: string;
  text: string;
  strategy: QuestStrategyId;
  srdFoeId: string;
  dcRung: keyof typeof DC_LADDER;
  rewardCr: string;
  source: { work: string; author: string; license: string };
};

const STRATEGY_FOR: Record<DoranMotivation, QuestStrategyId> = {
  Knowledge: 'investigate',
  Comfort: 'deliver',
  Reputation: 'protect',
  Serenity: 'recover',
  Protection: 'protect',
  Conquest: 'defeat',
  Wealth: 'recover',
  Ability: 'investigate',
  Equipment: 'recover',
};

const LAZY_GM_HOOKS: LazyGmHookRow[] = [
  {
    id: 'lgm-bandit-cache',
    text: 'Bandits hid a stolen cache near the road; recover it before they move it.',
    strategy: 'recover',
    srdFoeId: 'bandit',
    dcRung: 'medium',
    rewardCr: '1/8',
    source: { ...LAZY_GM_SOURCE },
  },
  {
    id: 'lgm-goblin-raid',
    text: 'Goblin raiders threaten a nearby farmstead; drive them off.',
    strategy: 'defeat',
    srdFoeId: 'goblin-warrior',
    dcRung: 'medium',
    rewardCr: '1/4',
    source: { ...LAZY_GM_SOURCE },
  },
  {
    id: 'lgm-cult-signs',
    text: 'Strange cult signs mark a cellar door; learn what the cultists plan.',
    strategy: 'investigate',
    srdFoeId: 'cultist',
    dcRung: 'hard',
    rewardCr: '1/8',
    source: { ...LAZY_GM_SOURCE },
  },
  {
    id: 'lgm-wolf-pack',
    text: 'A wolf pack circles the trail; clear the road for travelers.',
    strategy: 'defeat',
    srdFoeId: 'wolf',
    dcRung: 'medium',
    rewardCr: '1/4',
    source: { ...LAZY_GM_SOURCE },
  },
  {
    id: 'lgm-relic-run',
    text: 'Deliver a sealed relic to a keeper before rivals claim it.',
    strategy: 'deliver',
    srdFoeId: 'bandit',
    dcRung: 'easy',
    rewardCr: '1/8',
    source: { ...LAZY_GM_SOURCE },
  },
  {
    id: 'lgm-skeleton-crypt',
    text: 'Skeletons stir in a crypt; protect the burial ground.',
    strategy: 'protect',
    srdFoeId: 'skeleton',
    dcRung: 'medium',
    rewardCr: '1/4',
    source: { ...LAZY_GM_SOURCE },
  },
];

/** Tabletop Lazy GM hook rows (each carries source + license). */
export const lazyGmHookRows: LazyGmHookRow[] = LAZY_GM_HOOKS;

type SideQuestSeed = {
  strategy: QuestStrategyId;
  place: string;
  giver: string;
  motivation: DoranMotivation;
  topic: string;
  questId: string;
  /** Brief 103 — Quest Library blueprint (title, provenance); strategy comes from its engineStrategy. */
  blueprintId?: string;
  /** Brief 103 — where the bound target sits (the middle step; a delivery's end). Defaults to `place`. */
  targetPlace?: string;
};

function hookForStrategy(strategy: QuestStrategyId): LazyGmHookRow {
  for (let i = 0; i < LAZY_GM_HOOKS.length; i++) {
    if (LAZY_GM_HOOKS[i]!.strategy === strategy) return LAZY_GM_HOOKS[i]!;
  }
  return LAZY_GM_HOOKS[0]!;
}

/**
 * Which generated steps are taken by talking with the giver: asking what was taken, hearing the concern,
 * and reporting back once the earlier steps are done. Taking a package, returning goods and bringing proof
 * are other actions.
 */
export function generatedStepAction(strategy: string, index: number): 'talk' | 'other' {
  if (strategy === 'recover' && index === 0) return 'talk';
  if (strategy === 'investigate' && index === 0) return 'talk';
  if ((strategy === 'defeat' || strategy === 'protect') && index === 2) return 'talk';
  return 'other';
}

/** A confront step names a creature. A place or a landmark is where the trouble is, not the foe. */
function creatureFoe(state: GameState, candidate: string): string {
  const key = (candidate ?? '').replace(/^(?:the|a|an)\s+/i, '').trim().toLowerCase();
  if (!key) return 'raider';
  const places = [
    ...(state.places ?? []).map((place) => place.name ?? ''),
    ...hubsForBibleId(state.campaignBibleId).map((hub) => hub.name),
    state.currentLocation ?? '',
  ].map((name) => name.replace(/^(?:the|a|an)\s+/i, '').trim().toLowerCase()).filter((name) => name.length >= 4);
  const props = (state.places ?? []).flatMap((place) => [...(place.props ?? []), ...(place.roomProps ?? [])].map((prop) => (
    typeof prop === 'string' ? prop : (prop.label ?? '')
  )));
  const landmark = places.some((name) => key === name || key.includes(name) || name.includes(key))
    || props.some((prop) => {
      const label = prop.replace(/^(?:the|a|an)\s+/i, '').trim().toLowerCase();
      return label.length >= 4 && (key === label || key.includes(label) || label.includes(key));
    })
    || /\b(?:doors?|chapel|gate|hall|inn|tower|bridge|road|mouth|terrace)\b/i.test(key);
  return landmark ? 'raider' : candidate.replace(/^(?:the|a|an)\s+/i, '').trim() || 'raider';
}

function generateSideQuest(state: GameState, seed: SideQuestSeed): {
  state: GameState;
  quest: Quest | null;
  notes: string[];
} {
  const notes: string[] = [];
  const mode = state.engineMode === 'litrpg' ? 'litrpg' : state.engineMode === 'rpg' ? 'rpg' : 'dnd';
  const { strategy, place, giver, motivation, topic, questId } = seed;
  const turn = state.turn ?? 0;
  let deliverDest = place;
  if (topic && (topic === place)) {
    deliverDest = topic;
  } else if (topic) {
    const places = state.places ?? [];
    for (let i = 0; i < places.length; i++) {
      const n = (places[i]!.name ?? '').trim();
      if (n && (n === topic || n.toLowerCase() === topic.toLowerCase())) {
        deliverDest = n;
        break;
      }
    }
  }
  const target = strategy === 'deliver' ? seed.targetPlace ?? deliverDest : place;
  const away = strategy === 'deliver' ? place : seed.targetPlace ?? place;
  const blueprint = seed.blueprintId ? questBlueprint(seed.blueprintId) : undefined;

  let hookText = '';
  let foe = 'foe';
  let provenance = '';
  let name = `${giver}'s charge`;
  let rewards: Quest['rewards'];

  if (mode === 'dnd') {
    const hook = hookForStrategy(strategy);
    for (let i = 0; i < SRD_MONSTERS.length; i++) {
      if (SRD_MONSTERS[i]!.id === hook.srdFoeId) {
        foe = SRD_MONSTERS[i]!.name;
        break;
      }
    }
    const dc = DC_LADDER[hook.dcRung];
    const xp = DND_XP_BY_CR[hook.rewardCr] ?? 25;
    hookText = hook.text;
    rewards = { xp, gold: Math.max(1, Math.floor(xp / 10)) };
    provenance = `OPT-2 generated; strategy ${strategy}; ${hook.source.work} (${hook.source.license}); SRD DC ${dc}; SRD foe ${hook.srdFoeId}; CR ${hook.rewardCr}`;
  } else {
    const sit = dataswornSituationOracleRows();
    const troubles: typeof sit = [];
    const turningPts: typeof sit = [];
    for (let i = 0; i < sit.length; i++) {
      if (sit[i]!.table === 'trouble') troubles.push(sit[i]!);
      else if (sit[i]!.table === 'turningPoint') turningPts.push(sit[i]!);
    }
    if (!troubles.length || !turningPts.length) {
      notes.push('quest floor deferred: no Datasworn CC BY situation rows');
      return { state, quest: null, notes };
    }
    const stratIndex = Math.max(0, QUEST_STRATEGIES.indexOf(strategy));
    const trouble = troubles[stratIndex % troubles.length]!;
    const turning = turningPts[stratIndex % turningPts.length]!;
    hookText = `${trouble.text}; turning point: ${turning.text}`;
    // Datasworn trouble titles are LitRPG bounty names. Story RPG steps use the place, not that title.
    foe = mode === 'litrpg' ? trouble.text : creatureFoe(state, away || place || 'the road');
    if (mode === 'litrpg') {
      name = `System bounty: ${trouble.text}`;
      const xp = 40;
      rewards = {
        xp,
        items: [`System cache: ${turning.text}`],
        gold: Math.max(5, Math.floor(xp / 8)),
      };
      provenance = `OPT-2m LitRPG system bounty; strategy ${strategy}; Datasworn (${DATASWORN_CREDIT}); trouble "${trouble.text}"; turning point "${turning.text}"`;
    } else {
      name = `${giver}'s favour`;
      const faction =
        (state.worldLedger?.factionStandings?.[0]?.name ?? '').trim() ||
        `${giver}'s circle`;
      rewards = {
        standingStake: {
          faction,
          delta: 1,
          note: `Favour for ${giver}: ${trouble.text}`,
        },
      };
      provenance = `OPT-2m RPG personal favour; strategy ${strategy}; Datasworn (${DATASWORN_CREDIT}); trouble "${trouble.text}"; turning point "${turning.text}"; standing stake → ${faction}`;
    }
  }
  if (blueprint) {
    name = blueprint.title;
    hookText = blueprint.title;
    provenance = `${provenance}; Quest Library ${blueprint.id}`;
  }

  const routeSets: QuestRoute[][] = [];
  const objectLabels =
    strategy === 'deliver'
      ? (['the sealed package', 'the road signs', 'the delivery mark'] as const)
      : strategy === 'defeat' || strategy === 'protect'
        ? (['the threat signs', `the ${foe}`, 'the report'] as const)
        : strategy === 'recover'
          ? (['the missing goods', 'the cache trail', 'the recovered goods'] as const)
          : (['the rumor', 'the signs', 'the proof'] as const);
  const placeForStep = [place, away, strategy === 'deliver' ? target : place];
  for (let s = 0; s < 3; s++) {
    const pid = `${questId}-s${s + 1}`;
    const placeFor = placeForStep[s]!;
    const third: QuestRoute =
      mode === 'litrpg'
        ? { id: `${pid}-system`, kind: 'system', label: `Analyze ${objectLabels[s]}`, entityId: `system:${pid}` }
        : mode === 'rpg'
          ? s % 2 === 0
            ? {
                id: `${pid}-standing`,
                kind: 'standing',
                label: `Press your standing with ${giver}`,
                entityId: `standing:${giver}`,
              }
            : {
                id: `${pid}-contact`,
                kind: 'contact',
                label: `Call on ${giver} for the approach`,
                entityId: `contact:${giver}`,
              }
          : { id: `${pid}-study`, kind: 'study', label: `Study ${objectLabels[s]}`, entityId: `study:${pid}` };
    routeSets.push([
      { id: `${pid}-person`, kind: 'person', label: `Ask ${giver} about the lead`, entityId: `npc:${giver}` },
      {
        id: `${pid}-place`,
        kind: 'place',
        label: `Search ${placeFor} for signs`,
        entityId: `place:${placeFor}`,
        placeId: placeFor,
      },
      third,
    ]);
  }

  const concern = topic || 'their charge';
  const stepText =
    strategy === 'deliver'
      ? [`Take the package from ${giver}`, `Carry it safely past ${foe} country`, `Hand it over at ${target}`]
      : strategy === 'defeat' || strategy === 'protect'
        ? [`Learn where the ${foe} threatens ${place}`, `Confront the ${foe}`, `Report back to ${giver}`]
        : strategy === 'recover'
          ? [`Ask ${giver} what was taken`, `Track the cache past the ${foe}`, `Return the goods to ${giver}`]
          : [`Hear ${giver}'s concern (${concern})`, `Study the signs at ${away}`, `Bring proof to ${giver}`];

  const objectives: QuestObjective[] = [];
  for (let s = 0; s < 3; s++) {
    objectives.push({
      id: `${questId}-obj-${s + 1}`,
      description: stepText[s]!,
      completed: false,
      placeId: placeForStep[s]!,
      people: s === 1 && (strategy === 'defeat' || strategy === 'protect' || strategy === 'recover') ? undefined : [giver],
      routes: routeSets[s],
      stepAction: generatedStepAction(strategy, s),
    });
  }

  const quest: Quest = {
    id: questId,
    name,
    description: `${hookText} (for ${giver}: ${motivation} → ${topic || place})`,
    status: 'active',
    type: 'side',
    giver,
    location: place,
    leadsTo: place,
    revealed: true,
    revealedTurn: turn,
    activatedTurn: turn,
    minTurnsBeforeComplete: 1,
    objectives,
    rewards,
    provenance,
    ...(blueprint ? { blueprintId: blueprint.id } : {}),
    whatNext: objectives[0]?.description,
  };

  const errs = validateQuestStepRoutes(quest, mode);
  if (errs.length) {
    notes.push(`quest floor rejected by G1: ${errs[0]}`);
    return { state, quest: null, notes };
  }

  notes.push(`quest generated: ${quest.id}`);
  return { state: commitGeneratedQuest(state, quest), quest, notes };
}

/** Puts a quest the generator built into the journal (a library offer commits the quest it built at offer time). */
export function commitGeneratedQuest(state: GameState, quest: Quest): GameState {
  return {
    ...state,
    quests: (state.quests ?? []).some((q) => q.id === quest.id) ? (state.quests ?? []) : [...(state.quests ?? []), quest],
    questGen: { lastTurn: state.turn ?? 0, unboundLog: state.questGen?.unboundLog ?? [] },
  };
}

/** Brief 103 — a Quest Library blueprint built for one giver at bound places; the step shape is its engineStrategy's. */
export function generateLibraryQuest(
  state: GameState,
  seed: { blueprintId: string; giver: string; place: string; targetPlace: string; questId: string; motivation?: DoranMotivation },
): { state: GameState; quest: Quest | null; notes: string[] } {
  const blueprint = questBlueprint(seed.blueprintId);
  if (!blueprint || !QUEST_STRATEGIES.includes(blueprint.engineStrategy as QuestStrategyId)) {
    return { state, quest: null, notes: [`library quest skipped: no strategy for ${seed.blueprintId}`] };
  }
  return generateSideQuest(state, {
    strategy: blueprint.engineStrategy as QuestStrategyId,
    place: seed.place,
    targetPlace: seed.targetPlace,
    giver: seed.giver,
    motivation: seed.motivation ?? 'Knowledge',
    topic: '',
    questId: seed.questId,
    blueprintId: blueprint.id,
  });
}

function pickPatron(state: GameState): NpcMemory | null {
  let patron: NpcMemory | null = null;
  const mems = state.npcMemories ?? [];
  for (let i = 0; i < mems.length; i++) {
    const m = mems[i]!;
    if (!m.goal?.motivation || !(m.npcName ?? '').trim()) continue;
    if (m.roleHint === 'quest-patron' || m.need) {
      patron = m;
      break;
    }
    if (!patron) patron = m;
  }
  return patron;
}

function existingSideStrategies(state: GameState, place: string): Set<QuestStrategyId> {
  const have = new Set<QuestStrategyId>();
  const loc = place.trim().toLowerCase();
  for (const q of state.quests ?? []) {
    if (q.type === 'main' || q.status === 'failed') continue;
    const here = (q.location ?? '').trim().toLowerCase() === loc;
    const id = q.id ?? '';
    if (!here && !id.startsWith('gen-hub-')) continue;
    for (const s of QUEST_STRATEGIES) {
      if (id.startsWith('gen-hub-') && id.endsWith(`-${s}`)) have.add(s);
    }
  }
  return have;
}

/**
 * At a mapped hub, offer several side jobs of different strategies. Never type main.
 * Not gated on empty journals or turn count.
 */
export function offerHubSideJobs(state: GameState): {
  state: GameState;
  quests: Quest[];
  notes: string[];
} {
  const notes: string[] = [];
  const added: Quest[] = [];
  if (state.engineMode === 'pyoa') return { state, quests: added, notes };
  if (replayPreFeature()) return { state, quests: added, notes };
  const hub = matchHub(hubsForBibleId(state.campaignBibleId), state.currentLocation);
  if (!hub) return { state, quests: added, notes };

  const place = hub.name;
  const patron = pickPatron(state);
  const giver = (patron?.npcName ?? hub.name).trim();
  const topic = (patron?.goal?.target ?? '').trim();
  const motivation = patron?.goal?.motivation ?? 'Knowledge';
  let next = state;
  const have = existingSideStrategies(next, place);
  for (const strategy of QUEST_STRATEGIES) {
    if (have.has(strategy)) continue;
    const questId = `gen-hub-${hub.id}-${strategy}`;
    if ((next.quests ?? []).some((q) => q.id === questId)) {
      have.add(strategy);
      continue;
    }
    const built = generateSideQuest(next, {
      strategy,
      place,
      giver,
      motivation,
      topic,
      questId,
    });
    notes.push(...built.notes);
    if (!built.quest) continue;
    next = built.state;
    added.push(built.quest);
    have.add(strategy);
  }
  return { state: next, quests: added, notes };
}

/** An open quest is active and in the player's journal (a hidden quest is not open). */
export function isOpenQuest(q: Quest): boolean {
  return q.status === 'active' && q.revealed !== false;
}

/**
 * Patron fill when the journal has no open quest yet (non-hub). No turn spacing.
 * Hubs use offerHubSideJobs instead (several side jobs, main never pushed).
 */
export function ensureQuestFloor(state: GameState): {
  state: GameState;
  quest: Quest | null;
  notes: string[];
} {
  const notes: string[] = [];
  if (state.engineMode === 'pyoa') return { state, quest: null, notes };
  if (replayPreFeature()) return { state, quest: null, notes };

  const hubOut = offerHubSideJobs(state);
  notes.push(...hubOut.notes);
  const live = hubOut.state;
  if (hubOut.quests.length) {
    return { state: live, quest: hubOut.quests[0] ?? null, notes };
  }

  const open = (live.quests ?? []).filter(isOpenQuest).length;
  if (open >= QUEST_FLOOR) return { state: live, quest: null, notes };

  const patron = pickPatron(live);
  if (!patron) {
    notes.push('quest floor deferred: no patron with goal');
    return { state: live, quest: null, notes };
  }

  const motivation = patron.goal!.motivation;
  const strategy = STRATEGY_FOR[motivation] ?? 'investigate';
  const place =
    (live.currentLocation ?? '').trim() || (patron.location ?? '').trim() || 'the local road';
  const giver = (patron.npcName ?? 'patron').trim();
  const topic = (patron.goal?.target ?? '').trim();
  const hook = hookForStrategy(strategy);
  const questId =
    live.engineMode === 'dnd' || !live.engineMode
      ? `gen-${hook.id}`
      : `gen-ds-${strategy}`;
  const built = generateSideQuest(live, {
    strategy,
    place,
    giver,
    motivation,
    topic,
    questId,
  });
  return { state: built.state, quest: built.quest, notes: [...notes, ...built.notes] };
}

function acceptSideProposal(
  state: GameState,
  title: string,
  summary: string,
  extra: { techLevel?: WriterQuestProposal['techLevel']; giver?: string; place?: string },
): { ok: boolean; state: GameState; note: string } {
  if (state.engineMode === 'pyoa') {
    return { ok: false, state, note: 'unbound quest' };
  }
  const decision = evaluateMidVisitProposal(state, {
    kind: 'side',
    title,
    summary,
    techLevel: extra.techLevel ?? worldTechLevel(state),
    giver: extra.giver,
    place: extra.place,
  });
  if (decision.ok) {
    return { ok: true, state: decision.state, note: `mid-visit accepted: ${decision.quest?.id ?? title}` };
  }
  return { ok: false, state, note: decision.detail };
}

/** Player STATUS never shows generator reject internals. */
export function playerFacingQuestNotes(notes: string[]): string[] {
  return notes.filter((n) => !/^techLevel\b/i.test(n) && !/^Voice:/i.test(n) && n !== 'XP. Nice.');
}

/**
 * Writer proposals (contract field) and leftover quest-add events feed the same accept path.
 * Side jobs only — never binds or creates a main quest.
 */
export function applyQuestAddProposals(
  events: GameEvent[],
  state: GameState,
  proposals: WriterQuestProposal[] = [],
): { events: GameEvent[]; notes: string[]; state: GameState } {
  const notes: string[] = [];
  const out: GameEvent[] = [];
  const generated: Quest[] = [];
  const quests = state.quests ?? [];
  for (let i = 0; i < quests.length; i++) {
    const q = quests[i]!;
    if (typeof q.id === 'string' && q.id.startsWith('gen-')) generated.push(q);
  }

  const unboundLog = (state.questGen?.unboundLog ?? []).slice();

  for (const p of proposals) {
    const title = p.title.trim().toLowerCase();
    let bound: Quest | null = null;
    for (let g = 0; g < generated.length; g++) {
      const q = generated[g]!;
      if (q.type === 'main') continue;
      if (title && (q.name ?? '').trim().toLowerCase() === title) {
        bound = q;
        break;
      }
    }
    if (bound) {
      notes.push(`quest-add bound: ${bound.id}`);
      continue;
    }
    const accepted = acceptSideProposal(state, p.title, p.summary, {
      techLevel: p.techLevel,
      giver: p.giver,
      place: p.place,
    });
    state = accepted.state;
    notes.push(accepted.note);
    if (!accepted.ok) unboundLog.push(`turn ${state.turn ?? 0}: ${p.title}`);
  }

  for (let i = 0; i < events.length; i++) {
    const e = events[i]!;
    if (e.type !== 'quest-add') {
      out.push(e);
      continue;
    }
    const blob = `${e.id ?? ''} ${e.name ?? ''} ${e.description ?? ''}`.toLowerCase();
    let bound: Quest | null = null;
    for (let g = 0; g < generated.length; g++) {
      const q = generated[g]!;
      if (q.type === 'main') continue;
      const giver = (q.giver ?? '').trim().toLowerCase();
      if (e.id && e.id === q.id) {
        bound = q;
        break;
      }
      if (giver && blob.includes(giver)) {
        bound = q;
        break;
      }
    }
    if (!bound) {
      const title = (e.name ?? '').trim();
      if (title) {
        const accepted = acceptSideProposal(state, title, e.description ?? '', {});
        state = accepted.state;
        notes.push(accepted.note);
        if (!accepted.ok) unboundLog.push(`turn ${state.turn ?? 0}: ${title}`);
      } else {
        notes.push('unbound quest');
        unboundLog.push(`turn ${state.turn ?? 0}: ${e.id ?? '?'}`);
      }
      continue;
    }
    out.push({
      ...e,
      id: bound.id,
      name: e.name || bound.name,
      description: e.description || bound.description,
      questType: e.questType ?? bound.type,
    });
    notes.push(`quest-add bound: ${bound.id}`);
  }

  return {
    events: out,
    notes,
    state: {
      ...state,
      questGen: {
        lastTurn: state.questGen?.lastTurn ?? -1,
        unboundLog,
      },
    },
  };
}
