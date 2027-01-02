/**
 * Opt-in local publication trace. Off unless a callback is set or
 * SGM_PUBLICATION_TRACE=1. Never records credentials.
 */

export type PublicationSource =
  | 'writer-first-draft'
  | 'writer-rewrite'
  | 'writer-repair'
  | 'engine-owned'
  | 'death-page'
  | 'authored-book'
  | 'mud-receipt'
  | 'unpublished';

export type PublicationTraceEvent = {
  run?: string;
  mode?: string;
  turn?: number;
  attempt?: number;
  stage: string;
  playerInput?: string;
  actionId?: string;
  intent?: unknown;
  steps?: unknown;
  settled?: unknown;
  rawDraft?: string;
  renderedDraft?: string;
  issues?: unknown;
  rewriteRequest?: string;
  rewriteDraft?: string;
  repairRequest?: unknown;
  repairDraft?: string;
  proseBefore?: string;
  proseAfter?: string;
  replacementStage?: string;
  replacementReason?: string;
  publicationSource?: PublicationSource;
  publishedProse?: string;
};

type TraceSink = (event: PublicationTraceEvent) => void;

let sink: TraceSink | null = null;
let seq = 0;

function envOn(): boolean {
  return typeof process !== 'undefined' && process.env?.SGM_PUBLICATION_TRACE === '1';
}

function scrub(value: unknown): unknown {
  if (typeof value === 'string') {
    return value.replace(/(?:api[_-]?key|authorization|bearer)\s*[:=]\s*\S+/gi, '[redacted]');
  }
  if (Array.isArray(value)) return value.map(scrub);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, row] of Object.entries(value as Record<string, unknown>)) {
      if (/api[_-]?key|authorization|credential|secret|token/i.test(key)) continue;
      out[key] = scrub(row);
    }
    return out;
  }
  return value;
}

export function setPublicationTraceSink(next: TraceSink | null): void {
  sink = next;
}

export function publicationTraceEnabled(): boolean {
  return !!sink || envOn();
}

export function recordPublicationTrace(event: PublicationTraceEvent): void {
  if (!publicationTraceEnabled()) return;
  const row = {
    seq: ++seq,
    at: Date.now(),
    run: event.run ?? (typeof process !== 'undefined' ? process.env?.SGM_PUBLICATION_RUN : undefined),
    ...event,
  };
  const clean = scrub(row) as PublicationTraceEvent & { seq: number; at: number };
  if (sink) {
    sink(clean);
    return;
  }
  if (envOn()) {
    try {
      process.stderr.write(`${JSON.stringify(clean)}\n`);
    } catch {
      /* trace must never break a turn */
    }
  }
}
