/**
 * Turn a raw soak / walk / debug row into a NormalizedTurn.
 * Missing optional fields stay empty; detectors skip what they cannot see.
 */
import type {
  EngineModeId,
  NormalizedTurn,
  QuestSnap,
  ResourceSnap,
} from './types';

type Rec = Record<string, unknown>;

export function asRecord(value: unknown): Rec | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Rec) : null;
}

export function asString(value: unknown): string {
  return value == null ? '' : String(value);
}

export function asNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return undefined;
}

export function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (typeof item === 'string') return item.trim();
      const rec = asRecord(item);
      if (!rec) return null;
      return asString(rec.label ?? rec.name ?? rec.text ?? rec.choice).trim();
    })
    .filter((item): item is string => item != null);
}

export function detectMode(row: Rec, fallback: EngineModeId = ''): EngineModeId {
  const raw = asString(
    row.engineMode ?? row.mode ?? row.engine ?? asRecord(row.meta)?.engineMode ?? asRecord(row.character)?.engineMode,
  ).toLowerCase();
  if (raw.includes('table') || raw === 'dnd') return 'dnd';
  if (raw.includes('pyoa') || raw.includes('adventure')) return 'pyoa';
  if (raw === 'rpg' || raw.includes('story')) return 'rpg';
  if (raw.includes('lit')) return 'litrpg';
  return fallback || raw;
}

function inventoryNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (typeof item === 'string') return item.trim();
      const rec = asRecord(item);
      if (!rec) return '';
      const name = asString(rec.name ?? rec.label ?? rec.id).trim();
      const qty = asNumber(rec.quantity);
      return qty && qty !== 1 ? `${name} x${qty}` : name;
    })
    .filter(Boolean)
    .sort();
}

function questSnaps(value: unknown): QuestSnap[] {
  if (!Array.isArray(value)) {
    if (Array.isArray((value as Rec | undefined)?.questTitles)) {
      return ((value as Rec).questTitles as unknown[]).map((t) => ({ name: asString(t), status: 'active' }));
    }
    return [];
  }
  return value
    .map((item) => {
      if (typeof item === 'string') return { name: item, status: 'active' };
      const rec = asRecord(item);
      if (!rec) return null;
      const name = asString(rec.name ?? rec.title ?? rec.id).trim();
      if (!name) return null;
      return { id: asString(rec.id) || undefined, name, status: asString(rec.status || 'active') };
    })
    .filter((q): q is QuestSnap => Boolean(q));
}

function attributesOf(value: unknown): Record<string, number> | undefined {
  const rec = asRecord(value);
  if (!rec) return undefined;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(rec)) {
    const n = asNumber(v);
    if (n != null) out[k] = n;
  }
  return Object.keys(out).length ? out : undefined;
}

export function resourcesFrom(row: Rec, slice?: Rec | null): ResourceSnap {
  const character = asRecord(row.character) ?? asRecord(slice?.character) ?? {};
  const src = { ...character, ...(slice ?? {}), ...row };
  const attrs = attributesOf(src.attributes ?? character.attributes);
  const allocations = Array.isArray(src.statAllocations)
    ? (src.statAllocations as unknown[])
        .map((item) => asRecord(item))
        .filter((item): item is Rec => Boolean(item))
        .map((item) => ({
          level: asNumber(item.level),
          bonus: attributesOf(item.bonus),
        }))
    : undefined;
  return {
    hp: asNumber(src.hp ?? character.hp),
    maxHp: asNumber(src.maxHp ?? character.maxHp),
    mp: asNumber(src.mp ?? src.mana ?? character.mp),
    maxMp: asNumber(src.maxMp ?? character.maxMp),
    sp: asNumber(src.sp ?? src.stamina ?? character.sp),
    maxSp: asNumber(src.maxSp ?? character.maxSp),
    xp: asNumber(src.xp ?? src.characterXp ?? character.xp),
    gold: asNumber(src.gold ?? row.gold),
    level: asNumber(src.level ?? character.level),
    attributes: attrs,
    statAllocations: allocations,
  };
}

function choicesFrom(row: Rec): string[] {
  const offered = asStringArray(row.offeredChoices);
  if (offered.length) return offered;
  const choices = asStringArray(row.choices);
  if (choices.length) return choices;
  const chipsSeen = asStringArray(row.chipsSeen);
  if (chipsSeen.length) return chipsSeen;
  const chips = asStringArray(row.chips);
  if (chips.length) return chips;
  const options = asStringArray(row.options);
  if (options.length) return options;
  const turnLog = asRecord(row.turnLog);
  const fromLog = asStringArray(turnLog?.chipsOffered);
  if (fromLog.length) return fromLog;
  const pad = asRecord(row.offeredPad);
  return asStringArray(pad?.choices ?? pad?.chips);
}

function gmTextFrom(row: Rec): string {
  return asString(row.gmText ?? row.gmStory ?? row.story ?? row.finalProse ?? row.content ?? row.text);
}

function playerFrom(row: Rec): string {
  return asString(row.playerInput ?? row.playerAction ?? row.input ?? row.fatePick ?? row.pick);
}

export function normalizeTurnRow(
  raw: unknown,
  index: number,
  fallbackMode: EngineModeId,
  prev?: NormalizedTurn,
): NormalizedTurn | null {
  const row = asRecord(raw);
  if (!row) return null;
  const turnLog = asRecord(row.turnLog);
  const before = asRecord(turnLog?.stateBefore) ?? asRecord(row.stateBefore);
  const after = asRecord(turnLog?.stateAfter) ?? asRecord(row.stateAfter);
  const turn = asNumber(row.turn ?? turnLog?.turn) ?? index + 1;
  const mode = detectMode(row, fallbackMode);
  const resources = resourcesFrom({ ...row, ...(after ?? {}) }, after);
  const prevResources = prev?.resources ?? resourcesFrom({ ...(before ?? {}) }, before);
  const inventory = inventoryNames(row.inventory ?? after?.inventory);
  const prevInventory = prev?.inventory.length ? prev.inventory : inventoryNames(row.prevInventory ?? before?.inventory);
  const quests = questSnaps(row.quests ?? after?.quests ?? after?.questTitles ?? row.openQuests);
  const prevQuests = prev?.quests.length
    ? prev.quests
    : questSnaps(row.prevQuests ?? before?.quests ?? before?.questTitles);

  return {
    turn,
    mode,
    playerInput: playerFrom({ ...row, ...(turnLog ?? {}) }),
    gmText: gmTextFrom({ ...row, ...(turnLog ?? {}) }),
    choices: choicesFrom(row),
    resources,
    prevResources,
    inventory,
    prevInventory,
    quests,
    prevQuests,
    writerOutcome: asString(row.writerOutcome) || undefined,
    responsePath: asString(row.responsePath) || undefined,
    tokenPath: asString(row.tokenPath) || undefined,
    writerCalls: asNumber(row.writerCalls),
    transportRetries: asNumber(row.transportRetries),
    renderFallbackUsed: row.renderFallbackUsed === true,
    stitchedLine: row.stitchedLine === true,
    error: asString(row.error) || undefined,
    failKind: asString(row.failKind) || undefined,
    httpStatus: asNumber(row.httpStatus ?? row.status ?? row.statusCode),
    systemLog: asStringArray(row.systemLog ?? row.receiptLines),
    receiptLines: asStringArray(row.receiptLines ?? row.arcStatusReceipts),
    raw: row,
  };
}

export function fillConsecutiveState(turns: NormalizedTurn[]): NormalizedTurn[] {
  return turns.map((turn, i) => {
    if (i === 0) return turn;
    const prev = turns[i - 1]!;
    return {
      ...turn,
      prevResources: hasAnyResource(turn.prevResources) ? turn.prevResources : prev.resources,
      prevInventory: turn.prevInventory.length ? turn.prevInventory : prev.inventory,
      prevQuests: turn.prevQuests.length ? turn.prevQuests : prev.quests,
      mode: turn.mode || prev.mode,
    };
  });
}

function hasAnyResource(snap: ResourceSnap): boolean {
  return [snap.hp, snap.mp, snap.sp, snap.xp, snap.gold, snap.level].some((n) => n != null);
}
