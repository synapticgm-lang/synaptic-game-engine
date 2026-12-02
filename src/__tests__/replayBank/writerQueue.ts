/**
 * Writer text the mocked `callGm` hands back for the turn being replayed, and the packets the
 * engine handed the writer that turn. LINE_FNS is the live contract constant (brief 66); keep other
 * imports out of the vi.mock factory path (dynamic import inside mockAiService).
 *
 * Brief 56 — when `text` is empty, build a minimal valid token-prose reply from the packet's own
 * REF ENUM rows so the random walk never needs a recorded tape or a second mock host.
 *
 * Brief 75 — HERE is the REF ENUM id `here` (not kind); each body carries packet facts so two
 * packets never share one line; callGmRepair takes GmRepairPayload and returns one plain sentence.
 * Opt-in real writer: SGM_WALK_REAL_WRITER=1 delegates to the live aiService seam.
 */
import { LINE_FNS } from '../../game/writerContract';
import type { GmRepairPayload } from '../../game/gmSideRequests';

export const writerQueue: {
  text: string;
  payloads: string[];
  recordedPacket?: string;
  /** Counts any attempt to hit OpenRouter (must stay 0 under the double). */
  openRouterCalls: number;
} = { text: '', payloads: [], openRouterCalls: 0 };

export function resetWriterQueue(): void {
  writerQueue.text = '';
  writerQueue.payloads = [];
  writerQueue.recordedPacket = undefined;
  writerQueue.openRouterCalls = 0;
}

function walkRealWriterOn(): boolean {
  return (typeof process !== 'undefined' && process.env?.SGM_WALK_REAL_WRITER === '1') || false;
}

function refRows(packet: string): Map<string, { id: string; kind: string; display: string }> {
  const out = new Map<string, { id: string; kind: string; display: string }>();
  for (const m of packet.matchAll(/^t(\d+)\s+(\S+)\s+(\S+)\s+"([^"]*)"/gm)) {
    out.set(m[1]!, { id: m[2]!, kind: m[3]!, display: m[4]! });
  }
  return out;
}

/**
 * Recorded writer JSON names entities by the recorded packet's @tN rows; the replayed packet may number them
 * differently, so each recorded token is moved to the replayed row with the same id. Main may re-id a thing
 * (a card prop the player now owns is no longer `prop:`), so a missing id falls back to the one row with the
 * same display.
 */
function remapTokens(text: string, recordedPacket: string | undefined, payload: string): string {
  if (!recordedPacket || !text) return text;
  const recorded = refRows(recordedPacket);
  const rows = [...refRows(payload)];
  const now = new Map(rows.map(([n, r]) => [r.id, n]));
  if (!recorded.size || !now.size) return text;
  const byDisplay = (display: string) => {
    const hits = rows.filter(([, r]) => r.display.toLowerCase() === display.toLowerCase());
    return hits.length === 1 ? hits[0]![0] : undefined;
  };
  return text.replace(/(@t|"(?:speaker_)?tok"\s*:\s*"t)(\d+)\b/g, (whole, lead: string, n: string) => {
    const row = recorded.get(n);
    const moved = row ? (now.get(row.id) ?? byDisplay(row.display)) : undefined;
    return moved ? `${lead}${moved}` : whole;
  });
}

/** Packet facts that make one reply unique to that packet (no counters, no random). */
function packetStamp(payload: string): string {
  const action = payload.match(/^ACTION ID:\s*(.+)$/m)?.[1]?.trim() ?? '';
  const outcome = payload.match(/^Outcome:\s*(.+)$/m)?.[1]?.trim() ?? '';
  const targets = payload.match(/^TARGET IDS:\s*(.+)$/m)?.[1]?.trim() ?? '';
  return [action, outcome, targets].filter(Boolean).join(' | ');
}

/**
 * Minimal writer-contract token-prose JSON from the packet REF ENUM only (briefs 56 / 66 / 75).
 * fn values come from live LINE_FNS; refs are the packet's own tN rows — never TARGET IDS / Location text.
 * HERE is the row whose id is `here` (klass is place); the kind column is never "here".
 */
export function minimalTokenProseFromPacket(payload: string): string {
  const rows = [...refRows(payload)];
  const placeFn = LINE_FNS[0]!;
  const refs = rows.slice(0, 6).map(([n, row]) => ({
    tok: `t${n}`,
    id: row.id,
    use: row.id.startsWith('npc:') || row.id.startsWith('person:') ? 'present' : 'place',
    display: row.display,
  }));
  // Brief 75 — id column carries here; kind/klass is "place".
  const hereRow =
    rows.find(([, r]) => r.id.toLowerCase() === 'here')
    ?? rows.find(([, r]) => r.id.startsWith('place:'))
    ?? rows[0];
  const hereTok = hereRow ? `t${hereRow[0]}` : undefined;
  const stamp = packetStamp(payload);
  const lines = hereTok
    ? [{ fn: placeFn, text: stamp ? `The beat landed at @${hereTok} (${stamp}).` : `The beat landed at @${hereTok}.` }]
    : [{ fn: placeFn, text: stamp ? `The beat landed (${stamp}).` : 'The beat landed.' }];
  return JSON.stringify({ refs, lines });
}

/**
 * Use in every replay case file:
 *   vi.mock('../../game/aiService', async (orig) =>
 *     (await import('./writerQueue')).mockAiService(await orig()));
 *
 * Brief 65 — return shape comes from live `processGmCompletion` only (D21).
 * Brief 75 — SGM_WALK_REAL_WRITER=1 delegates to the live callGm / callGmRepair seam.
 * Dynamic import inside the factory so this file stays import-free at load time for LINE_FNS only.
 */
export function mockAiService(actual: unknown) {
  const act = actual as {
    callGm: (...args: unknown[]) => Promise<unknown>;
    callGmRepair: (...args: unknown[]) => Promise<unknown>;
  };
  return {
    ...(actual as Record<string, unknown>),
    callGm: async (state: unknown, payload: string, ...rest: unknown[]) => {
      if (walkRealWriterOn()) {
        writerQueue.payloads.push(String(payload ?? ''));
        return act.callGm(state, payload, ...rest);
      }
      writerQueue.payloads.push(String(payload ?? ''));
      const body = writerQueue.text
        ? remapTokens(writerQueue.text, writerQueue.recordedPacket, String(payload ?? ''))
        : minimalTokenProseFromPacket(String(payload ?? ''));
      const engineMode =
        state && typeof state === 'object' && 'engineMode' in state
          ? (state as { engineMode: 'litrpg' | 'dnd' | 'rpg' | 'pyoa' }).engineMode
          : 'litrpg';
      const { processGmCompletion } = await import('../../game/aiServiceShared');
      return processGmCompletion(body, engineMode);
    },
    callGmRepair: async (state: unknown, request: GmRepairPayload, ...rest: unknown[]) => {
      if (walkRealWriterOn()) {
        const { renderRepairRequest } = await import('../../game/gmSideRequests');
        writerQueue.payloads.push(renderRepairRequest(request));
        return act.callGmRepair(state, request, ...rest);
      }
      const { renderRepairRequest } = await import('../../game/gmSideRequests');
      writerQueue.payloads.push(renderRepairRequest(request));
      // Live repair mode returns one plain sentence (never token JSON).
      return 'The repaired sentence stands.';
    },
  };
}
