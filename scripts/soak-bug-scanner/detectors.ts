/**
 * Rule-based structural detectors. Broad contracts, not one-off wording lists.
 */
import type { Finding, LoadedLog, NormalizedTurn, RuntimeEvent, Severity } from './types';
import { sceneChoiceFloor } from './types';

const COVER_CHOICE = /\b(give it|refuse|ask what they want|what name)\b/i;
const SETUP_CHOICE = /\b(try again|quick start|let the system choose|confirm|cancel)\b/i;
const NAME_ASK = /\b(what name do you (give|enter)|the panel waits on a name|what name do you)\b/i;
const NAME_GIVE = /\b(my name is|i am|i'm|call me)\b/i;
const HEAL_OR_HARM = /\b(damage|hit|wound|heal|healed|potion|rest|bandage|bleed|hurt|strike|attack|fight|combat|recover|regen)\b/i;
const MANA_SPEND = /\b(mana|mp|spell|cast|channel)\b/i;
const STAMINA_SPEND = /\b(stamina|sp|exhaust|sprint|exert)\b/i;
const GOLD_MOVE = /\b(buy|bought|purchase|sell|sold|pay|paid|gold|coin|loot|reward|wage|price|shop|merchant)\b/i;
const XP_MOVE = /\b(xp|experience|level|quest|fight|combat|discover)\b/i;
const ITEM_GAIN = /\b(you (buy|bought|purchase|purchased|craft|crafted|pick(?:ed)? up|gain|gained|receive|received|loot|looted|take|took)|bought|purchased|crafted|added to (your )?(pack|inventory|bag))\b/i;
const ITEM_SPEND = /\b(you (sell|sold|drop|dropped|give|gave|use|used|consume|consumed)|sold|dropped)\b/i;
const QUEST_DONE_PROSE = /\b(quest (complete|completed|finished)|you have completed|completed the quest|quest failed|abandoned the quest)\b/i;
const INTERNAL_LEAK = /"refs"\s*:|"lines"\s*:|\bofferedPad\b|\bfactSheetHash\b|\bcompletedEventPacket\b|\bwriterRaw\b|\bengineMode\b|@t\d+\b|@@|<\/?system>/i;
const RAW_JSON_PAGE = /^\s*\{[\s\S]*"(refs|lines|prose|gmText)"\s*:/;
const FALLBACK_MARK = /\b(last[- ]resort|engine[- ]owned|fallback|stitched)\b/i;

function excerpt(text: string, n = 140): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, n);
}

function finding(
  turn: NormalizedTurn | { turn: number; mode: string },
  bugClass: Finding['bugClass'],
  severity: Severity,
  summary: string,
  excerptText: string,
  evidence: Record<string, unknown> = {},
): Finding {
  return {
    id: `${bugClass}:${turn.turn}:${summary.slice(0, 48)}`,
    turn: turn.turn,
    mode: turn.mode,
    bugClass,
    severity,
    summary,
    excerpt: excerpt(excerptText),
    evidence,
  };
}

function isOpeningCover(turn: NormalizedTurn): boolean {
  if (turn.turn > 2) return false;
  if (!turn.choices.length) return turn.turn <= 1;
  return turn.choices.length <= 3 && turn.choices.some((c) => COVER_CHOICE.test(c));
}

function isSetupPad(turn: NormalizedTurn): boolean {
  if (!turn.choices.length) return false;
  if (turn.choices.length === 1 && SETUP_CHOICE.test(turn.choices[0] ?? '')) return true;
  return turn.choices.every((c) => SETUP_CHOICE.test(c));
}

function haystack(turn: NormalizedTurn): string {
  return [turn.gmText, turn.playerInput, ...turn.systemLog, ...turn.receiptLines].join('\n');
}

function delta(after?: number, before?: number): number | undefined {
  if (after == null || before == null) return undefined;
  return after - before;
}

export function detectChoiceBar(turns: NormalizedTurn[]): Finding[] {
  const out: Finding[] = [];
  for (const turn of turns) {
    if (!turn.choices.length) continue;
    if (isOpeningCover(turn) || isSetupPad(turn)) continue;
    const floor = sceneChoiceFloor(turn.mode);
    const empty = turn.choices.filter((c) => !c.trim());
    const seen = new Map<string, number>();
    for (const c of turn.choices) {
      const key = c.replace(/\s+/g, ' ').trim().toLowerCase();
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
    const dupes = [...seen.entries()].filter(([, n]) => n > 1).map(([k]) => k);
    if (turn.choices.length < floor) {
      out.push(finding(
        turn,
        'choice-bar',
        'high',
        `Choice count ${turn.choices.length} is below the ${floor}-choice contract`,
        turn.choices.join(' | ') || turn.gmText,
        { count: turn.choices.length, floor, choices: turn.choices },
      ));
    }
    if (dupes.length) {
      out.push(finding(
        turn,
        'choice-bar',
        'medium',
        `Duplicate choices on the pad: ${dupes.join(', ')}`,
        turn.choices.join(' | '),
        { dupes },
      ));
    }
    if (empty.length) {
      out.push(finding(
        turn,
        'choice-bar',
        'high',
        'Empty choice label on the pad',
        turn.choices.join(' | '),
        { emptyCount: empty.length },
      ));
    }
  }
  return out;
}

export function detectStatBar(turns: NormalizedTurn[]): Finding[] {
  const out: Finding[] = [];
  for (const turn of turns) {
    const r = turn.resources;
    const prev = turn.prevResources;
    const text = haystack(turn);
    const negatives: string[] = [];
    for (const key of ['hp', 'mp', 'sp', 'xp', 'gold'] as const) {
      const v = r[key];
      if (v != null && v < 0) negatives.push(`${key}=${v}`);
    }
    if (negatives.length) {
      out.push(finding(turn, 'stat-bar', 'high', `Negative resource: ${negatives.join(', ')}`, turn.gmText, { negatives, resources: r }));
    }

    const hpDelta = delta(r.hp, prev.hp);
    if (hpDelta != null && hpDelta !== 0) {
      const maxHp = r.maxHp ?? prev.maxHp ?? 20;
      const unexplained = Math.abs(hpDelta) > Math.max(8, Math.round(maxHp * 0.35)) && !HEAL_OR_HARM.test(text);
      if (unexplained) {
        out.push(finding(
          turn,
          'stat-bar',
          'medium',
          `HP jumped by ${hpDelta} without a combat, heal, or rest signal`,
          turn.gmText,
          { before: prev.hp, after: r.hp, hpDelta },
        ));
      }
    }

    const mpDelta = delta(r.mp, prev.mp);
    if (mpDelta != null && Math.abs(mpDelta) > 8 && !MANA_SPEND.test(text) && !HEAL_OR_HARM.test(text)) {
      out.push(finding(turn, 'stat-bar', 'medium', `Mana jumped by ${mpDelta} with no cast or rest signal`, turn.gmText, { before: prev.mp, after: r.mp }));
    }

    const spDelta = delta(r.sp, prev.sp);
    if (spDelta != null && Math.abs(spDelta) > 8 && !STAMINA_SPEND.test(text) && !HEAL_OR_HARM.test(text)) {
      out.push(finding(turn, 'stat-bar', 'medium', `Stamina jumped by ${spDelta} with no exertion or rest signal`, turn.gmText, { before: prev.sp, after: r.sp }));
    }

    const goldDelta = delta(r.gold, prev.gold);
    if (goldDelta != null && goldDelta !== 0 && Math.abs(goldDelta) >= 5 && !GOLD_MOVE.test(text)) {
      out.push(finding(turn, 'stat-bar', 'medium', `Gold changed by ${goldDelta} with no commerce or loot signal`, turn.gmText, { before: prev.gold, after: r.gold }));
    }

    const xpDelta = delta(r.xp, prev.xp);
    if (xpDelta != null && xpDelta < 0) {
      out.push(finding(turn, 'stat-bar', 'high', `XP dropped by ${Math.abs(xpDelta)}`, turn.gmText, { before: prev.xp, after: r.xp }));
    } else if (xpDelta != null && xpDelta > 250 && !XP_MOVE.test(text) && turn.raw.xpGained == null) {
      out.push(finding(turn, 'stat-bar', 'low', `XP jumped by ${xpDelta} with no award signal`, turn.gmText, { before: prev.xp, after: r.xp }));
    }

    if (prev.attributes && r.attributes) {
      for (const [key, before] of Object.entries(prev.attributes)) {
        const after = r.attributes[key];
        if (after != null && after < before) {
          out.push(finding(
            turn,
            'stat-bar',
            'high',
            `Stat ${key} reverted from ${before} to ${after}`,
            turn.gmText,
            { key, before, after },
          ));
        }
      }
    }

    const prevAlloc = prev.statAllocations?.length ?? 0;
    const nextAlloc = r.statAllocations?.length ?? 0;
    if (prevAlloc > 0 && nextAlloc < prevAlloc) {
      out.push(finding(
        turn,
        'stat-bar',
        'high',
        `Manual stat-point spends reverted (${prevAlloc} → ${nextAlloc})`,
        turn.gmText,
        { prevAlloc, nextAlloc },
      ));
    }
  }
  return out;
}

export function detectInventory(turns: NormalizedTurn[]): Finding[] {
  const out: Finding[] = [];
  for (const turn of turns) {
    const text = haystack(turn);
    const invChanged = turn.inventory.join('|') !== turn.prevInventory.join('|') && (turn.inventory.length > 0 || turn.prevInventory.length > 0);
    const goldDelta = delta(turn.resources.gold, turn.prevResources.gold);
    const goldChanged = goldDelta != null && goldDelta !== 0;
    const claimsGain = ITEM_GAIN.test(text);
    const claimsSpend = ITEM_SPEND.test(text) || (GOLD_MOVE.test(text) && /\b(buy|bought|purchase|sell|sold|pay|paid)\b/i.test(text));

    if ((claimsGain || claimsSpend) && !invChanged && !goldChanged && (turn.inventory.length > 0 || turn.prevInventory.length > 0 || turn.resources.gold != null)) {
      out.push(finding(
        turn,
        'inventory',
        'high',
        'Prose claims a purchase, craft, or item change, but inventory and gold stayed the same',
        turn.gmText,
        { inventory: turn.inventory, gold: turn.resources.gold },
      ));
    }

    if ((invChanged || goldChanged) && !claimsGain && !claimsSpend && !GOLD_MOVE.test(text) && !ITEM_GAIN.test(turn.playerInput) && /\b(buy|shop|merchant|craft|loot)\b/i.test(turn.playerInput)) {
      out.push(finding(
        turn,
        'inventory',
        'medium',
        'Inventory or gold changed after a commerce action, but the page never receipts the change',
        turn.gmText,
        { prevInventory: turn.prevInventory, inventory: turn.inventory, goldDelta },
      ));
    }

    if (goldChanged && goldDelta != null && goldDelta < 0 && !invChanged && /\b(buy|bought|purchase)\b/i.test(text) && turn.inventory.length + turn.prevInventory.length > 0) {
      out.push(finding(
        turn,
        'inventory',
        'high',
        'Gold dropped for a purchase, but inventory did not gain the item',
        turn.gmText,
        { goldDelta, inventory: turn.inventory },
      ));
    }
  }
  return out;
}

function activeNames(quests: NormalizedTurn['quests']): Set<string> {
  return new Set(quests.filter((q) => q.status === 'active' || q.status === 'revealed' || !q.status).map((q) => q.name.toLowerCase()));
}

function closedNames(quests: NormalizedTurn['quests']): Set<string> {
  return new Set(quests.filter((q) => q.status === 'completed' || q.status === 'failed' || q.status === 'dropped').map((q) => q.name.toLowerCase()));
}

export function detectQuests(turns: NormalizedTurn[]): Finding[] {
  const out: Finding[] = [];
  for (const turn of turns) {
    if (!turn.prevQuests.length && !turn.quests.length) continue;
    const prevActive = activeNames(turn.prevQuests);
    const nowActive = activeNames(turn.quests);
    const nowClosed = closedNames(turn.quests);
    const nowAll = new Set(turn.quests.map((q) => q.name.toLowerCase()));

    for (const name of prevActive) {
      if (nowActive.has(name) || nowClosed.has(name)) continue;
      if (!nowAll.has(name)) {
        out.push(finding(
          turn,
          'quest-book',
          'high',
          `Active quest "${name}" disappeared without completion, failure, or drop`,
          turn.gmText,
          { quest: name, prevQuests: turn.prevQuests, quests: turn.quests },
        ));
      }
    }

    if (QUEST_DONE_PROSE.test(turn.gmText)) {
      const stillActive = [...nowActive].filter((n) => turn.gmText.toLowerCase().includes(n) || prevActive.has(n));
      const closedThisTurn = [...nowClosed].some((n) => !closedNames(turn.prevQuests).has(n));
      if (stillActive.length && !closedThisTurn) {
        out.push(finding(
          turn,
          'quest-book',
          'high',
          'Prose claims a quest finished, but the quest book still lists it as active',
          turn.gmText,
          { stillActive },
        ));
      }
    }
  }
  return out;
}

function quotedLines(text: string): string[] {
  return [...text.matchAll(/"([^"]{12,})"/g)].map((m) => m[1]!.replace(/\s+/g, ' ').trim().toLowerCase());
}

function isFallbackTurn(turn: NormalizedTurn): boolean {
  return (
    turn.writerOutcome === 'fallback' ||
    turn.tokenPath === 'last-resort' ||
    turn.renderFallbackUsed === true ||
    turn.stitchedLine === true ||
    FALLBACK_MARK.test(turn.gmText) ||
    FALLBACK_MARK.test(turn.failKind ?? '')
  );
}

export function detectConversation(turns: NormalizedTurn[]): Finding[] {
  const out: Finding[] = [];
  let fallbacks = 0;
  for (let i = 0; i < turns.length; i++) {
    const turn = turns[i]!;
    const prev = i > 0 ? turns[i - 1] : undefined;
    const prose = turn.gmText.trim();

    if (!prose) {
      out.push(finding(turn, 'conversation', 'high', 'Empty GM page', turn.playerInput, { playerInput: turn.playerInput }));
    } else if (prose.length < 24 && turn.turn > 0) {
      out.push(finding(turn, 'conversation', 'medium', 'Truncated or telegram GM page', prose, { length: prose.length }));
    } else if (/[^.!?]"?\s*$/.test(prose) && prose.length > 40 && /\b(the|a|to|and|of)$/i.test(prose)) {
      out.push(finding(turn, 'conversation', 'medium', 'GM page looks cut off mid-sentence', prose, {}));
    }

    if (RAW_JSON_PAGE.test(prose) || INTERNAL_LEAK.test(prose)) {
      out.push(finding(turn, 'conversation', 'high', 'Raw JSON or internal field leaked onto the page', prose, {}));
    }

    if (isFallbackTurn(turn)) fallbacks += 1;

    if (prev) {
      const a = prev.gmText.replace(/\s+/g, ' ').trim().toLowerCase();
      const b = prose.replace(/\s+/g, ' ').trim().toLowerCase();
      if (a && b && a === b) {
        out.push(finding(turn, 'conversation', 'high', 'GM page repeated the previous turn verbatim', prose, { prevTurn: prev.turn }));
      }
      const prevQuotes = new Set(quotedLines(prev.gmText));
      for (const q of quotedLines(prose)) {
        if (prevQuotes.has(q)) {
          out.push(finding(turn, 'conversation', 'medium', 'NPC spoken line repeated across consecutive turns', q, { line: q }));
          break;
        }
      }
    }

    const retries = (turn.writerCalls ?? 0) >= 3 || (turn.transportRetries ?? 0) >= 2 || turn.writerOutcome === 'retry';
    if (retries) {
      out.push(finding(
        turn,
        'conversation',
        'medium',
        'Multi-call retry hotspot on this turn',
        turn.gmText,
        { writerCalls: turn.writerCalls, transportRetries: turn.transportRetries, writerOutcome: turn.writerOutcome },
      ));
    }
  }

  if (turns.length >= 4 && fallbacks / turns.length >= 0.3) {
    const sample = turns.find(isFallbackTurn) ?? turns[0]!;
    out.push(finding(
      sample,
      'conversation',
      'high',
      `Engine-owned / last-resort fallback spike: ${fallbacks} of ${turns.length} turns`,
      sample.gmText,
      { fallbacks, turnCount: turns.length },
    ));
  } else if (fallbacks >= 3) {
    const sample = turns.find(isFallbackTurn) ?? turns[0]!;
    out.push(finding(
      sample,
      'conversation',
      'medium',
      `Last-resort fallback used on ${fallbacks} turns`,
      sample.gmText,
      { fallbacks },
    ));
  }
  return out;
}

function runtimeHit(event: RuntimeEvent): string | null {
  const blob = `${event.type} ${event.message} ${JSON.stringify(event.raw.data ?? {})}`.toLowerCase();
  if (event.status != null && event.status !== 200 && event.status !== 0) return `Non-200 call (${event.status})`;
  if (/\b(timeout|timed out|etimedout)\b/.test(blob)) return 'Timeout';
  if (/\b(abort|aborted|aborterror)\b/.test(blob)) return 'Abort';
  if (event.type.toUpperCase() === 'ERROR' || event.type.toUpperCase() === 'CRITICAL') return event.message || 'Uncaught error';
  if (/\b(uncaught|unhandled|failed to fetch|network error)\b/.test(blob)) return 'Transport or uncaught error';
  return null;
}

export function detectRuntime(log: LoadedLog): Finding[] {
  const out: Finding[] = [];
  for (const turn of log.turns) {
    if (turn.error) {
      out.push(finding(turn, 'runtime', 'high', `Turn error: ${turn.error}`, turn.error, { failKind: turn.failKind }));
    }
    if (turn.failKind && /timeout|abort|transport|network/i.test(turn.failKind)) {
      out.push(finding(turn, 'runtime', 'high', `Turn failed (${turn.failKind})`, turn.error || turn.gmText, { failKind: turn.failKind }));
    }
    if (turn.httpStatus != null && turn.httpStatus !== 200) {
      out.push(finding(turn, 'runtime', 'high', `Non-200 status ${turn.httpStatus}`, turn.error || turn.gmText, { httpStatus: turn.httpStatus }));
    }
    if (turn.raw.dnsFailure === true || turn.raw.waitTimedOut === true || turn.raw.noReply === true) {
      out.push(finding(turn, 'runtime', 'high', 'Turn recorded a timeout, DNS failure, or missing reply', turn.gmText, {
        dnsFailure: turn.raw.dnsFailure,
        waitTimedOut: turn.raw.waitTimedOut,
        noReply: turn.raw.noReply,
      }));
    }
  }
  for (const event of log.events) {
    const hit = runtimeHit(event);
    if (!hit) continue;
    out.push({
      id: `runtime:${event.turn ?? 0}:${hit}`,
      turn: event.turn ?? 0,
      mode: log.mode,
      bugClass: 'runtime',
      severity: 'high',
      summary: hit,
      excerpt: excerpt(event.message || event.type),
      evidence: { type: event.type, status: event.status },
    });
  }
  return out;
}

/** Class B — opening contract: name-ask reprint and travel chips on a cover pad. */
export function detectOpening(turns: NormalizedTurn[]): Finding[] {
  const out: Finding[] = [];
  let nameLocked = false;
  for (const turn of turns) {
    if (NAME_GIVE.test(turn.playerInput) || /^[A-Z][a-z]{1,20}$/.test(turn.playerInput.trim())) {
      nameLocked = true;
    }
    if (nameLocked && NAME_ASK.test(turn.gmText) && turn.turn > 1) {
      out.push(finding(
        turn,
        'opening-contract',
        'high',
        'Opening name-ask reprinted after the player already locked a name',
        turn.gmText,
        { playerInput: turn.playerInput },
      ));
    }
    if (isOpeningCover(turn) && turn.choices.some((c) => /\btravel\b/i.test(c))) {
      out.push(finding(
        turn,
        'opening-contract',
        'medium',
        'Opening cover pad offered a travel chip',
        turn.choices.join(' | '),
        { choices: turn.choices },
      ));
    }
  }
  return out;
}

export function runDetectors(log: LoadedLog): Finding[] {
  const turns = log.turns;
  return [
    ...detectChoiceBar(turns),
    ...detectStatBar(turns),
    ...detectInventory(turns),
    ...detectQuests(turns),
    ...detectConversation(turns),
    ...detectRuntime(log),
    ...detectOpening(turns),
  ];
}
