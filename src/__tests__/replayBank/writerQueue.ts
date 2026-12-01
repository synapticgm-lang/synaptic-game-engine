/**
 * Writer text the mocked `callGm` hands back for the turn being replayed, and the packets the
 * engine handed the writer that turn. No imports on purpose (vi.mock factory loads this first).
 *
 * Brief 56 — when `text` is empty, build a minimal valid token-prose reply from the packet's own
 * ids so the random walk never needs a recorded tape or a second mock host.
 */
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

function refRows(packet: string): Map<string, { id: string; display: string }> {
  const out = new Map<string, { id: string; display: string }>();
  for (const m of packet.matchAll(/^t(\d+)\s+(\S+)\s+\S+\s+"([^"]*)"/gm)) out.set(m[1]!, { id: m[2]!, display: m[3]! });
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

/** Pull typed ids from a writer-facing packet (TARGET IDS / ACTION ID / FOUND IDS). */
function packetIds(payload: string): { id: string; display: string }[] {
  const out: { id: string; display: string }[] = [];
  const seen = new Set<string>();
  const push = (id: string) => {
    const clean = (id ?? '').trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    const display = clean.includes(':') ? clean.slice(clean.lastIndexOf(':') + 1) : clean;
    out.push({ id: clean, display: display || clean });
  };
  const targetLine = payload.match(/^TARGET IDS:\s*(.+)$/m)?.[1] ?? '';
  for (const part of targetLine.split(/,\s*/)) push(part);
  const foundLine = payload.match(/^FOUND IDS:\s*(.+)$/m)?.[1] ?? '';
  if (foundLine && !/^nothing\b/i.test(foundLine)) {
    for (const part of foundLine.split(/,\s*/)) push(part.replace(/\s+—.*$/, '').trim());
  }
  const actionId = payload.match(/^ACTION ID:\s*(\S+)/m)?.[1];
  if (actionId) push(actionId);
  const here = payload.match(/^Location:\s*(.+)\.?$/m)?.[1]?.replace(/\.$/, '').trim();
  if (here) push(here.startsWith('place:') ? here : `place:${here}`);
  return out;
}

/**
 * Minimal valid token-prose JSON built only from packet ids (brief 56 random walk).
 * Never invents a catalog name outside those ids.
 */
export function minimalTokenProseFromPacket(payload: string): string {
  const ids = packetIds(payload);
  const refs = ids.slice(0, 6).map((row, i) => ({
    tok: `t${i + 1}`,
    id: row.id,
    use: row.id.startsWith('npc:') || row.id.startsWith('person:') ? 'present' : 'place',
    display: row.display,
  }));
  const first = refs[0]?.tok;
  const lines = first
    ? [{ fn: 'narration', text: `The beat landed at @${first}.` }]
    : [{ fn: 'narration', text: 'The beat landed.' }];
  return JSON.stringify({ refs, lines });
}

/**
 * Use in every replay case file:
 *   vi.mock('../../game/aiService', async (orig) =>
 *     (await import('./writerQueue')).mockAiService(await orig()));
 *
 * Brief 65 — return shape comes from live `processGmCompletion` only (D21).
 * Dynamic import inside the factory so this file stays import-free at load time.
 */
export function mockAiService(actual: unknown) {
  return {
    ...(actual as Record<string, unknown>),
    callGm: async (state: unknown, payload: string) => {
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
    callGmRepair: async (_state: unknown, request: string) => {
      writerQueue.payloads.push(String(request ?? ''));
      return writerQueue.text || minimalTokenProseFromPacket(String(request ?? ''));
    },
  };
}
