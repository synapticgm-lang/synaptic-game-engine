/**
 * The Token Prose wire contract (zod): one schema for what the writer may send.
 * - `readWireBeat` reads any reply (strict or not) into refs + lines.
 * - `tokenBeatJsonSchema` is the per-turn strict `json_schema` for OpenRouter structured outputs: a declared
 *   ref or speaker can only be a REF ENUM token (built by `compileRefEnum`, the rows of `compileNounAllowlist`).
 * Client only: the edge gets the generated JSON, never zod.
 */
import { z } from 'zod';
import { compileRefEnum, liveSpeakersOf, type CompletedEventPacket, type LedgerRef, type TokenUse, type TokenUseRef } from './completedEventPacket';
import type { GameState } from './types';
import {
  LINE_FNS as WRITER_LINE_FNS,
  TOKEN_USES as WRITER_TOKEN_USES,
  writerJsonSchema,
} from './writerContract';

/** The turn's REF ENUM: the committed packet's rows, or compiled from the ledger when no packet holds them. */
export function refEnumOf(state: GameState, packet?: CompletedEventPacket): LedgerRef[] {
  if (packet?.refEnum?.length) return packet.refEnum;
  const settled = packet?.settledTurn;
  const hallTalk = settled
    ? settled.kind === 'talk' || settled.kind === 'ask' || settled.kind === 'offer'
    : packet?.verb === 'spoke' || packet?.outcome === 'spoke';
  return compileRefEnum(state, [], { hallTalk });
}

/** Required factual slots for a contract-owned turn. The writer does not own these lines. */
export function settledPageSlots(packet?: CompletedEventPacket): string[] {
  return packet?.settledTurn?.pageSlots ?? [];
}

/** One source: writerContract (brief 28). Re-exported for wire readers. */
export const TOKEN_USES = WRITER_TOKEN_USES satisfies readonly TokenUse[];
export const LINE_FNS = WRITER_LINE_FNS;
export type WireLineFn = (typeof LINE_FNS)[number];

/** Writers with no schema shorten the enum ("prop", "location"); one unknown word must not throw away the whole beat. */
const USE_ALIAS: Record<string, TokenUse> = {
  prop: 'prop_used',
  item: 'prop_used',
  object: 'prop_used',
  thing: 'prop_used',
  kit: 'worn',
  gear: 'worn',
  equipped: 'worn',
  location: 'place',
  setting: 'place',
  person: 'actor',
  npc: 'actor',
  character: 'actor',
  subject: 'actor',
  talker: 'speaker',
  voice: 'speaker',
  people: 'actor',
  target: 'addressed',
  listener: 'addressed',
  body: 'corpse',
};

const text = z.unknown().optional().transform((v) => (v == null ? '' : String(v)).trim());
const tok = text.transform((s) => s.replace(/^@/, '').trim());
const use = text.transform((s) => {
  const u = s.toLowerCase().replace(/[\s-]+/g, '_');
  return (TOKEN_USES as readonly string[]).includes(u) ? (u as TokenUse) : (USE_ALIAS[u] ?? 'actor');
});

const WireRef = z.object({ tok, id: text, use });
const WireLine = z.object({ fn: text.pipe(z.enum(LINE_FNS)), text: text.pipe(z.string().min(1)), speaker_tok: tok });
const WireBeat = z.object({
  candidates: z.unknown().optional().refine((v) => !Array.isArray(v)),
  refs: z.array(z.unknown()),
  lines: z.array(z.unknown()),
});

export type WireLine = z.infer<typeof WireLine>;

/**
 * Refs and lines of a parsed reply. A row that is not a ref or line is dropped; a ref with no token makes the
 * whole reply unreadable. The same ref declared twice (a strict writer repeats rows) is one ref.
 */
/** Complete JSON only: no brace hunting, no dropped-bracket repair, no trailing protocol garbage. */
export function decodeCompleteWireBeat(raw: string): { refs: TokenUseRef[]; lines: WireLine[] } | null {
  const text = (raw ?? '').trim();
  if (!text) return null;
  const fenced = text.match(/^```(?:json)?\s*([\s\S]*?)```$/i);
  const body = (fenced?.[1] ?? text).trim();
  if (!body.startsWith('{') || !body.endsWith('}')) return null;
  try {
    return readWireBeat(JSON.parse(body));
  } catch {
    return null;
  }
}

export function readWireBeat(json: unknown): { refs: TokenUseRef[]; lines: WireLine[] } | null {
  const beat = WireBeat.safeParse(json);
  if (!beat.success) return null;
  const refs: TokenUseRef[] = [];
  for (const row of beat.data.refs) {
    const ref = WireRef.safeParse(row);
    if (!ref.success) continue;
    if (!ref.data.tok) return null;
    if (ref.data.id.includes('<')) continue;
    if (!refs.some((r) => r.tok === ref.data.tok && r.id === ref.data.id && r.use === ref.data.use)) refs.push(ref.data);
  }
  const lines = beat.data.lines.flatMap((row) => {
    const line = WireLine.safeParse(row);
    return line.success ? [line.data] : [];
  });
  return { refs, lines };
}

/** The strict `json_schema.schema` for this turn — one contract (brief 28 / writerContract). */
export function tokenBeatJsonSchema(enumRefs: LedgerRef[], speakers?: LedgerRef[]): Record<string, unknown> {
  return writerJsonSchema(
    'token_prose',
    enumRefs.map((r) => ({ tok: r.tok, id: r.id, ...(speakers ? { speaks: speakers.includes(r) } : {}) }))
  );
}

/** The strict schema for the turn `state` is about to write. */
export function tokenBeatSchemaFor(state: GameState): Record<string, unknown> {
  const enumRefs = refEnumOf(state, state.completedEvent);
  return tokenBeatJsonSchema(enumRefs, liveSpeakersOf(state, enumRefs));
}
