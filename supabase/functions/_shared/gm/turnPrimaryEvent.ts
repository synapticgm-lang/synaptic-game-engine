/**
 * The settled turn record is the sole authority for packet, manifest, fact sheet,
 * talk envelope, and page composition. Later stages read this record; they do not
 * re-parse the player line or invent a competing event.
 */
import type { GameState } from './types.ts';
import { parsePlayerSteps, sheetContextFromState, type IntentStep } from './intentParser.ts';
import { firstFightChoiceSet } from './rules/firstFightGate.ts';
import { roomHasForge } from './storyCraft.ts';

export type PrimaryTurnEventKind =
  | 'system-read'
  | 'stat-spend'
  | 'stat-refuse'
  | 'craft'
  | 'other';

export type SettledTurnKind =
  | PrimaryTurnEventKind
  | 'talk'
  | 'ask'
  | 'offer'
  | 'observe'
  | 'flee'
  | 'attack'
  | 'travel'
  | 'rest'
  | 'heal'
  | 'use-item';

export type SettledOutcome = 'success' | 'failure' | 'refusal';

export interface SettledSheet {
  name: string;
  level: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  xp: number;
  xpToNext: number;
  xpRemaining: number;
  attributes: Record<string, number>;
  unspent: number;
  skills: string[];
  title?: string;
  location: string;
  kills: string[];
}

export interface SettledProgression {
  xpGained: number;
  level: number;
  xp: number;
  xpToNext: number;
  leveled: boolean;
  unspent: number;
  skills: string[];
  notes: string[];
}

export interface SettledCraft {
  product: string;
  succeeded: boolean;
  reason: string;
  facility: 'forge' | 'missing-forge' | 'missing-item' | 'no-room';
}

export interface SettledSpeech {
  addressee: string | null;
  missingRecipients: boolean;
  question: boolean;
  offer: boolean;
}

export interface SettledTurnRecord {
  kind: SettledTurnKind;
  actionId: string;
  actor: string;
  targets: string[];
  attempted: string;
  outcome: SettledOutcome;
  reason?: string;
  fact?: string;
  required: string[];
  pageSlots: string[];
  verb: string;
  eventOutcome: string;
  sheet?: SettledSheet;
  craft?: SettledCraft;
  speech?: SettledSpeech;
  progression?: SettledProgression;
  secondary?: { travel?: string; encounter?: string };
}

export interface PrimaryTurnEvent {
  kind: PrimaryTurnEventKind;
  fact?: string;
}

export interface SealTurnExtras {
  priorState?: GameState;
  engineResult?: string;
  actionId?: string;
  xpGained?: number;
  progressionNotes?: string[];
}

const ATTR_KEYS = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'] as const;

export function primaryEventOwnsNarration(kind: PrimaryTurnEventKind | SettledTurnKind | undefined): boolean {
  return kind === 'system-read' || kind === 'stat-spend' || kind === 'stat-refuse' || kind === 'craft';
}

/** Non-talk settled kinds own the packet verb and action id so a competing talk parse cannot rewrite them. */
export function settledTurnOwnsPacket(kind: SettledTurnKind | undefined): boolean {
  return !!kind && kind !== 'other';
}

export function settledTurnOwnsPage(record: SettledTurnRecord | undefined): boolean {
  if (!record) return false;
  return primaryEventOwnsNarration(record.kind) || !!record.progression?.leveled || record.pageSlots.length > 0;
}

export function settledTurnRetiresOutcomeRewrite(record: SettledTurnRecord | undefined): boolean {
  if (!record) return false;
  return primaryEventOwnsNarration(record.kind) || !!record.progression?.leveled;
}

function spentStatPoints(state: GameState): number {
  return (state.character?.statAllocations ?? []).reduce(
    (n, row) => n + Object.values(row.bonus ?? {}).reduce((sum, v) => sum + (typeof v === 'number' ? v : 0), 0),
    0,
  );
}

function unspentPointsWaiting(state: GameState): number {
  const level = state.character?.level ?? 1;
  const earned = Math.max(0, level - 1);
  return Math.max(0, earned - spentStatPoints(state));
}

function skillLines(state: GameState): string[] {
  const named = (state.character?.namedSkills ?? [])
    .filter((row) => (row.rank ?? row.level ?? 0) > 0)
    .map((row) => `${row.id} rank ${row.rank ?? row.level ?? 0}`);
  const ranks = state.character?.skills ?? {};
  const fromMap = Object.entries(ranks)
    .filter(([, rank]) => (rank ?? 0) > 0)
    .map(([id, rank]) => `${id} rank ${rank}`);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of [...named, ...fromMap]) {
    const key = line.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(line);
  }
  return out;
}

function titleOf(state: GameState): string | undefined {
  const worn = state.character?.activeTitle?.trim();
  if (worn) return worn;
  const keys = state.sandboxAwardKeys ?? [];
  if (keys.includes('title:blooded')) return 'Blooded';
  return undefined;
}

export function sheetFromState(state: GameState): SettledSheet {
  const c = state.character;
  const attrs = c?.attributes ?? {};
  const xp = c?.xp ?? 0;
  const xpToNext = c?.xpToNext ?? 0;
  const kills = state.sceneFacts?.lastKill?.name ? [state.sceneFacts.lastKill.name] : [];
  return {
    name: (c?.name ?? 'Jax').trim() || 'Jax',
    level: c?.level ?? 1,
    hp: c?.hp ?? 0,
    maxHp: c?.maxHp ?? 0,
    mp: c?.mp ?? 0,
    maxMp: c?.maxMp ?? 0,
    xp,
    xpToNext,
    xpRemaining: Math.max(0, xpToNext - xp),
    attributes: Object.fromEntries(ATTR_KEYS.map((key) => [key, attrs[key] ?? 0])),
    unspent: unspentPointsWaiting(state),
    skills: skillLines(state),
    title: titleOf(state),
    location: (state.currentLocation ?? '').trim(),
    kills,
  };
}

export function formatSheetSlots(sheet: SettledSheet, actor: string): string[] {
  const attrs = ATTR_KEYS.map((key) => `${key} ${sheet.attributes[key] ?? 0}`).join(', ');
  const skills = sheet.skills.length ? sheet.skills.join(', ') : 'no ranked skills';
  const slots = [
    `${actor} read the System.`,
    `Level ${sheet.level}.`,
    `HP ${sheet.hp}/${sheet.maxHp}.`,
    `MP ${sheet.mp}/${sheet.maxMp}.`,
    `XP ${sheet.xp}/${sheet.xpToNext}.`,
    `${sheet.xpRemaining} XP remains.`,
    `${attrs}.`,
    `${sheet.unspent} unspent stat point${sheet.unspent === 1 ? '' : 's'}.`,
    `Skills: ${skills}.`,
  ];
  if (sheet.title) slots.push(`Title: ${sheet.title}.`);
  if (sheet.location) slots.push(`Location: ${sheet.location}.`);
  if (sheet.kills.length) slots.push(`Recorded kills: ${sheet.kills.join(', ')}.`);
  slots.push(`Wounds: HP ${sheet.hp}/${sheet.maxHp}.`);
  return slots;
}

function presentNames(state: GameState): string[] {
  const names = [
    ...(state.sceneFacts?.present ?? []),
    ...(state.npcMemories ?? [])
      .filter((row) => !row.location || row.location === state.currentLocation)
      .map((row) => row.npcName),
    state.activeEncounter?.name,
    state.journey?.encounter?.name,
    ...(state.companions ?? []).map((row) => row.name),
  ];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of names) {
    const name = (raw ?? '').trim();
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

function namedAddressee(state: GameState, action: string, step: IntentStep | undefined): string | null {
  const fromStep = (step?.addressee ?? '').trim();
  if (fromStep) return fromStep;
  const label = action.match(/^(?:talk to|ask)\s+(.+?)(?:\s+(?:about|whether|where|what|who|why|how|if)\b.*)?$/i);
  if (label?.[1]) {
    const candidate = label[1].replace(/[?.!,].*$/, '').trim();
    if (nameHere(state, candidate)) return candidate;
  }
  const chip = action.match(/^person:([^:]+):(talk|ask)$/i);
  if (chip?.[1]) {
    const id = chip[1].toLowerCase();
    const mem = (state.npcMemories ?? []).find((row) => (row.npcId ?? '').toLowerCase() === id || (row.npcId ?? '').toLowerCase().endsWith(id));
    if (mem?.npcName) return mem.npcName;
    return chip[1].replace(/-/g, ' ');
  }
  return (step?.target ?? '').trim() || null;
}

function nameHere(state: GameState, name: string | null | undefined): boolean {
  const want = (name ?? '').trim().toLowerCase();
  if (!want) return false;
  return presentNames(state).some((row) => row.toLowerCase() === want || row.toLowerCase().includes(want) || want.includes(row.toLowerCase()));
}

function governingSteps(state: GameState, action: string): IntentStep[] {
  return parsePlayerSteps(action, sheetContextFromState(state)).steps;
}

function specialisedActionId(state: GameState, action: string, steps: IntentStep[], fallback: string | undefined): string {
  const fight = firstFightChoiceSet(state);
  const chip = fight.chips.find((row) => row.label.toLowerCase() === action.trim().toLowerCase());
  if (chip?.actionId) return chip.actionId;
  if (fallback && !fallback.startsWith('typed:')) return fallback;
  const step = steps[0];
  if (!step) return fallback || 'typed:other';
  if (step.action === 'system_read' || step.action === 'stat_spend' || step.action === 'stat_refuse' || step.action === 'craft') {
    return `typed:${step.action}`;
  }
  if (step.action === 'ask_about' || step.action === 'talk' || step.action === 'deal') return `typed:${step.action === 'deal' ? 'deal' : 'talk'}`;
  if (step.action === 'flee') return 'typed:flee';
  if (step.action === 'attack') return 'typed:attack';
  if (step.action === 'observe' || step.action === 'inspect') return `typed:${step.action === 'inspect' ? 'inspect' : 'observe'}`;
  if (step.action === 'rest' || step.action === 'use_item' || step.action === 'move' || step.action === 'persuade') {
    return `typed:${step.action}`;
  }
  return fallback && !/^typed:talk$/.test(fallback) ? fallback : `typed:${step.action}`;
}

function skillSlot(line: string): string {
  const match = (line ?? '').trim().match(/^([A-Za-z][\w'-]*)\s+rank\s+(\d+)/i);
  if (!match) return (line ?? '').replace(/\.$/, '').trim();
  const raw = match[1] ?? '';
  const label = raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
  return `${label} rank ${match[2]}`;
}

function formatLevelSlots(progression: SettledProgression, sheet: SettledSheet): string[] {
  const skills = progression.skills
    .filter((line) => /athletics/i.test(line))
    .map((line) => `${skillSlot(line)}.`);
  return [
    `System: Level up. Now level ${progression.level}.`,
    `Level ${progression.level}.`,
    `XP ${progression.xp}/${progression.xpToNext}.`,
    `HP ${sheet.hp}/${sheet.maxHp}.`,
    `${progression.unspent} unspent stat point${progression.unspent === 1 ? '' : 's'}.`,
    ...skills,
  ].filter(Boolean);
}

function dispositionOf(state: GameState, name: string): string {
  const want = name.trim().toLowerCase();
  const mem = (state.npcMemories ?? []).find((row) => (row.npcName ?? '').trim().toLowerCase() === want);
  return (mem?.disposition ?? mem?.attitude ?? 'neutral').toString();
}

function isCompanionName(state: GameState, name: string): boolean {
  const want = name.trim().toLowerCase();
  return (state.companions ?? []).some((row) => (row.name ?? '').trim().toLowerCase() === want);
}

function isHostileName(state: GameState, name: string): boolean {
  const want = name.trim().toLowerCase();
  if (!want) return false;
  const encounter = (state.activeEncounter?.name ?? '').trim().toLowerCase();
  if (encounter && (encounter === want || encounter.includes(want) || want.includes(encounter))) return true;
  return dispositionOf(state, name) === 'hostile';
}

function hostileNames(state: GameState): string[] {
  const names: string[] = [];
  const encounter = (state.activeEncounter?.name ?? '').trim();
  if (encounter && (state.activeEncounter?.hp ?? 1) > 0) names.push(encounter);
  for (const name of presentNames(state)) {
    if (isHostileName(state, name) && !names.some((row) => row.toLowerCase() === name.toLowerCase())) names.push(name);
  }
  return names;
}

function namedAttackTarget(action: string): string | null {
  const match = (action ?? '').match(/\b(?:attack|strike|hit|swing(?:\s+at)?|fight)\s+(?:the\s+)?(.+)$/i);
  const raw = (match?.[1] ?? '').replace(/[.!?]+$/, '').trim();
  if (!raw || /^(?:nearest foe|them|him|her|it|foe|enemy)$/i.test(raw)) return null;
  return raw;
}

function persuasionFailed(state: GameState, action: string): boolean {
  const check = state.lastCheckResult;
  if (!check || check.outcome !== 'failure') return false;
  const label = `${check.label ?? ''} ${check.spec?.skill ?? ''}`;
  return /persuasion|social|influence/i.test(label) || /\b(?:persuade|convince)\b/i.test(action);
}

function craftReceipt(state: GameState): SettledCraft | undefined {
  const attempt = state.craftAttempt;
  if (!attempt) return undefined;
  const product = (attempt.itemName ?? 'the piece').trim() || 'the piece';
  if (attempt.succeeded) {
    return { product, succeeded: true, reason: `${product} was forged.`, facility: 'forge' };
  }
  if (!roomHasForge(state)) {
    return {
      product,
      succeeded: false,
      reason: `No ${product} was forged. There is no forge here.`,
      facility: 'missing-forge',
    };
  }
  const held = (state.inventory ?? []).some((item) => (item.name ?? '').toLowerCase().includes(product.toLowerCase()));
  if (!held && /\b(?:repair|mend|sharpen)\b/i.test(product)) {
    return {
      product,
      succeeded: false,
      reason: `The repair did not happen. Nothing held could be repaired.`,
      facility: 'missing-item',
    };
  }
  return {
    product,
    succeeded: false,
    reason: `No ${product} was forged. The bag had no room.`,
    facility: 'no-room',
  };
}

function spendFact(prior: GameState | undefined, state: GameState): { kind: 'stat-spend' | 'stat-refuse'; fact: string } | null {
  const before = prior?.character?.attributes;
  const after = state.character?.attributes;
  if (prior && before && after && spentStatPoints(state) > spentStatPoints(prior)) {
    const bits = ATTR_KEYS
      .filter((key) => (after[key] ?? 0) > (before[key] ?? 0))
      .map((key) => `+${(after[key] ?? 0) - (before[key] ?? 0)} ${key} (${before[key]} → ${after[key]})`);
    if (!bits.length) return null;
    const left = unspentPointsWaiting(state);
    const tail = left > 0
      ? ` ${left} unspent stat point${left === 1 ? '' : 's'} remain${left === 1 ? 's' : ''}.`
      : ' 0 unspent stat points remain.';
    const actor = (state.character?.name ?? 'Jax').trim() || 'Jax';
    return { kind: 'stat-spend', fact: `${actor} put free stat points into ${bits.join(', ')}.${tail}` };
  }
  return null;
}

function progressionOf(state: GameState, extras?: SealTurnExtras): SettledProgression | undefined {
  const prior = extras?.priorState;
  const level = state.character?.level ?? 1;
  const before = prior?.character?.level ?? level;
  const gained = extras?.xpGained ?? Math.max(0, (state.character?.xp ?? 0) - (prior?.character?.xp ?? state.character?.xp ?? 0));
  const leveled = level > before;
  if (!leveled && !(extras?.xpGained) && !(extras?.progressionNotes?.length)) return undefined;
  return {
    xpGained: extras?.xpGained ?? gained,
    level,
    xp: state.character?.xp ?? 0,
    xpToNext: state.character?.xpToNext ?? 0,
    leveled,
    unspent: unspentPointsWaiting(state),
    skills: skillLines(state),
    notes: extras?.progressionNotes ?? [],
  };
}

/** Seal the turn from resolver receipts and the already-parsed steps. */
export function sealSettledTurn(state: GameState, action: string, extras?: SealTurnExtras): SettledTurnRecord {
  const steps = governingSteps(state, action);
  const actor = (state.character?.name ?? 'Jax').trim() || 'Jax';
  const sheet = sheetFromState(state);
  const progression = progressionOf(state, extras);
  const actionId = specialisedActionId(state, action, steps, extras?.actionId);
  const spendSteps = steps.some((step) => step.action === 'stat_spend' || step.action === 'stat_refuse');
  const readSteps = steps.some((step) => step.action === 'system_read');
  const craftSteps = state.engineMode !== 'litrpg' && steps.some((step) => step.action === 'craft');
  const speechStep = steps.find((step) =>
    step.action === 'talk' || step.action === 'ask_about' || step.action === 'deal' || step.action === 'persuade',
  );
  const offer = steps.some((step) => step.action === 'deal' || /\boffer\b/i.test(step.clause ?? action));
  const flee = steps.some((step) => step.action === 'flee') || /^(?:try to )?flee\b/i.test(action);
  const attack = steps.some((step) => step.action === 'attack');
  const travel = steps.some((step) => step.action === 'move');
  const restStep = steps.some((step) => step.action === 'rest');
  const useItem = steps.some((step) => step.action === 'use_item');
  const heal = !useItem && /\bheal\b/i.test(action);
  const observe = steps.some((step) => step.action === 'inspect')
    || /^read\b/i.test(action)
    || /\bcheck(?:s|ed|ing)?\s+(?:myself|my(?:self)?|wounds|injuries)\b/i.test(action);

  const base = {
    actor,
    attempted: action,
    actionId,
    progression,
    secondary: {
      travel: state.currentLocation && extras?.priorState?.currentLocation && state.currentLocation !== extras.priorState.currentLocation
        ? `${extras.priorState.currentLocation} → ${state.currentLocation}`
        : undefined,
      encounter: state.activeEncounter?.name,
    },
  };

  if (state.engineMode === 'litrpg' && spendSteps) {
    const spent = spendFact(extras?.priorState, state);
    const refused = !spent && unspentPointsWaiting(state) <= 0;
    const kind = spent?.kind ?? (refused ? 'stat-refuse' : 'stat-spend');
    const fact = spent?.fact ?? (refused ? 'No unspent stat points remain.' : extras?.engineResult);
    const slots = [
      ...(kind === 'stat-refuse'
        ? [`${actor} tried to spend a stat point.`, 'No unspent stat points remain.']
        : [fact ?? `${actor} spent a stat point.`]),
      ...formatSheetSlots(sheet, actor),
    ];
    return {
      ...base,
      kind,
      targets: [],
      outcome: kind === 'stat-refuse' ? 'refusal' : 'success',
      reason: fact,
      fact,
      required: slots,
      pageSlots: slots,
      verb: kind === 'stat-refuse' ? 'refused' : 'spent',
      eventOutcome: kind === 'stat-refuse' ? 'blocked' : 'used',
      sheet,
    };
  }

  if (readSteps && state.engineMode === 'litrpg') {
    const slots = formatSheetSlots(sheet, actor);
    return {
      ...base,
      kind: 'system-read',
      targets: [],
      outcome: 'success',
      fact: slots.join(' '),
      required: slots,
      pageSlots: slots,
      verb: 'read',
      eventOutcome: 'inspected',
      sheet,
    };
  }

  if (craftSteps) {
    const receipt = state.craftAttempt?.source === 'craft' && state.craftAttempt.turn === (state.turn ?? 0)
      ? craftReceipt(state)
      : undefined;
    const craft = receipt ?? {
      product: (steps.find((step) => step.action === 'craft')?.target ?? 'the piece').trim() || 'the piece',
      succeeded: false,
      reason: 'The craft did not succeed.',
      facility: 'missing-forge' as const,
    };
    const slots = craft.succeeded
      ? [`${craft.product} was forged.`]
      : [`No ${craft.product} was forged.`, craft.reason];
    return {
      ...base,
      kind: 'craft',
      targets: [craft.product],
      outcome: craft.succeeded ? 'success' : 'failure',
      reason: craft.reason,
      fact: craft.reason,
      required: slots,
      pageSlots: slots,
      verb: craft.succeeded ? 'forged' : 'failed',
      eventOutcome: craft.succeeded ? 'used' : 'blocked',
      craft,
    };
  }

  if (useItem || restStep || heal) {
    const kind: SettledTurnKind = useItem ? 'use-item' : heal ? 'heal' : 'rest';
    const fact = kind === 'rest'
      ? `${actor} rested.`
      : kind === 'heal'
        ? `${actor} used a healing item.`
        : `${actor} used an item.`;
    return {
      ...base,
      kind,
      targets: [],
      outcome: 'success',
      fact,
      required: [fact],
      pageSlots: [],
      verb: 'used',
      eventOutcome: 'used',
    };
  }

  if (observe && !speechStep) {
    const fact = `${actor} looked.`;
    return {
      ...base,
      kind: 'observe',
      targets: [],
      outcome: 'success',
      fact,
      required: [],
      pageSlots: [],
      verb: 'inspected',
      eventOutcome: 'inspected',
    };
  }

  if (offer || speechStep) {
    const named = namedAddressee(state, action, speechStep);
    const wantsVillagers = /\bvillagers?\b/i.test(action);
    const wantsHerbalist = /\bherbalist\b/i.test(action);
    const villagersHere = presentNames(state).some((name) => /\bvillagers?\b/i.test(name));
    const herbalistHere = presentNames(state).some((name) => /\bherbalist\b/i.test(name));
    const here = named ? nameHere(state, named) : presentNames(state).length > 0;
    const missing = offer
      ? ((wantsVillagers && !villagersHere) || (wantsHerbalist && !herbalistHere) || (!wantsVillagers && !wantsHerbalist && !here))
      : !here;
    const kind: SettledTurnKind = offer ? 'offer' : speechStep?.action === 'ask_about' || /\b(?:ask|where|whether|what)\b/i.test(action) ? 'ask' : 'talk';
    const addressee = missing ? null : (named ?? (presentNames(state).length === 1 ? presentNames(state)[0] : null));
    const offerTerms = [
      wantsVillagers ? 'villagers' : '',
      wantsHerbalist ? 'herbalist' : '',
    ].filter(Boolean).join(' and ');
    const factSlots = missing
      ? [
          `${actor} made the offer${offerTerms ? ` to the ${offerTerms}` : ''}.`,
          'No villagers are here. Nobody is present to receive the offer.',
        ]
      : kind === 'ask'
        ? [`${actor} asked ${addressee ?? 'the person here'}.`]
        : kind === 'offer'
          ? [`${actor} made the offer${offerTerms ? ` to the ${offerTerms}` : ''}.`]
          : [`${actor} spoke to ${addressee ?? 'the person here'}.`];
    // Talk and ask stay on the packet. Page slots are the factual receipt the writer cannot own:
    // a missing audience, or an offer whose terms the player named.
    const slots = missing || kind === 'offer' ? factSlots : [];
    const refused = !missing && persuasionFailed(state, action);
    return {
      ...base,
      kind,
      targets: addressee ? [addressee] : named ? [named] : [],
      outcome: missing ? 'failure' : refused ? 'refusal' : 'success',
      reason: missing ? 'No recipients are present.' : refused ? 'The persuasion was refused.' : undefined,
      fact: refused ? `${addressee ?? 'The person here'} refused.` : factSlots.join(' '),
      required: factSlots,
      pageSlots: slots,
      verb: refused ? 'refused' : 'spoke',
      eventOutcome: 'spoke',
      speech: {
        addressee: missing ? null : (named ?? (presentNames(state).length === 1 ? presentNames(state)[0] : null)),
        missingRecipients: missing,
        question: kind === 'ask',
        offer,
      },
    };
  }

  if (flee) {
    return {
      ...base,
      kind: 'flee',
      targets: state.activeEncounter?.name ? [state.activeEncounter.name] : [],
      outcome: 'failure',
      verb: 'fled',
      eventOutcome: 'blocked',
      required: [],
      pageSlots: [],
    };
  }

  if (attack) {
    const named = namedAttackTarget(action);
    const namedHere = named && nameHere(state, named) ? presentNames(state).find((row) => row.toLowerCase() === named.toLowerCase() || row.toLowerCase().includes(named.toLowerCase()) || named.toLowerCase().includes(row.toLowerCase())) ?? named : named;
    const friendlyNamed = !!namedHere && !isHostileName(state, namedHere) && (isCompanionName(state, namedHere) || nameHere(state, namedHere));
    const hostiles = hostileNames(state);
    const killThisTurn = state.sceneFacts?.lastKill?.turn === (state.turn ?? 0)
      && state.sceneFacts?.lastKill?.outcome === 'victory';
    if (friendlyNamed && namedHere) {
      const fact = `${namedHere} is a companion, not a hostile. The swing does not land.`;
      return {
        ...base,
        kind: 'attack',
        targets: [namedHere],
        outcome: 'refusal',
        reason: fact,
        fact,
        required: [fact],
        pageSlots: [fact],
        verb: 'attacked',
        eventOutcome: 'blocked',
      };
    }
    if (!hostiles.length && !killThisTurn) {
      const fact = 'No hostile is here. The attack does not land.';
      return {
        ...base,
        kind: 'attack',
        targets: [],
        outcome: 'failure',
        reason: fact,
        fact,
        required: [fact],
        pageSlots: [fact],
        verb: 'attacked',
        eventOutcome: 'missed',
      };
    }
    return {
      ...base,
      kind: 'attack',
      targets: [hostiles[0]!],
      outcome: 'success',
      verb: 'attacked',
      eventOutcome: 'hit',
      required: [],
      pageSlots: [],
    };
  }

  const levelSlots = progression?.leveled ? formatLevelSlots(progression, sheet) : [];

  return {
    ...base,
    kind: travel ? 'travel' : 'other',
    targets: [],
    outcome: 'success',
    verb: travel ? 'traveled' : 'used',
    eventOutcome: travel ? 'arrived' : 'resolved',
    required: levelSlots,
    pageSlots: levelSlots,
    fact: levelSlots.join(' ') || undefined,
  };
}

/** Projection kept so older packet readers still see the primary kind. */
export function choosePrimaryTurnEvent(
  state: GameState,
  action: string,
  extras?: SealTurnExtras,
): PrimaryTurnEvent {
  const sealed = sealSettledTurn(state, action, extras);
  if (sealed.kind === 'system-read' || sealed.kind === 'stat-spend' || sealed.kind === 'stat-refuse' || sealed.kind === 'craft') {
    return { kind: sealed.kind, fact: sealed.fact };
  }
  return { kind: 'other', fact: sealed.fact };
}

export function isTypedSystemRead(state: GameState, action: string): boolean {
  return governingSteps(state, action).some((step) => step.action === 'system_read')
    && !governingSteps(state, action).some((step) => step.action === 'stat_spend' || step.action === 'stat_refuse');
}

/** Compose code-owned factual slots into the page. Idempotent. */
export function composeSettledPage(state: GameState, prose: string): string {
  const record = state.completedEvent?.settledTurn;
  if (!record?.pageSlots.length) return (prose ?? '').replace(/\s+/g, ' ').trim();
  const text = (prose ?? '').replace(/\s+/g, ' ').trim();
  const missing = record.pageSlots.filter((slot) => slot && !slotAlreadyOnPage(text, slot, record));
  if (!missing.length) return text;
  // Only the slots the page does not already carry. A compound spend already shows the sheet once.
  return `${missing.join(' ')} ${text}`.replace(/\s+/g, ' ').trim();
}

function slotAlreadyOnPage(text: string, slot: string, record: SettledTurnRecord): boolean {
  if (text.includes(slot) || text.includes(slot.replace(/\.$/, ''))) return true;
  const addressee = record.speech?.addressee?.trim();
  if (addressee && (record.kind === 'talk' || record.kind === 'ask' || record.kind === 'offer') && text.toLowerCase().includes(addressee.toLowerCase())) {
    return true;
  }
  return false;
}
