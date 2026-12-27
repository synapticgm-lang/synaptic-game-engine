/**
 * Brief 28 — one writer output contract and one validator.
 * Rendered for JSON-schema, tool-call, and plain models. No XML / angle-bracket tags
 * in any rendering: tags cannot leak because the contract has none (HISTORY H5/H6/H10).
 * Edge-safe: no zod (openingWriterNotes pulls this module onto the edge twin graph).
 */

export type WriterContractKind = 'opening_page' | 'token_prose';

export type WriterContractRef = {
  tok: string;
  id: string;
  klass?: string;
  /** Whether this row can own a spoken line. Left unset, the schema does not limit who speaks. */
  speaks?: boolean;
};

export type WriterValidateResult = {
  ok: boolean;
  issues: string[];
  /** Player-facing prose when the reply is usable. */
  prose?: string;
  /** Optional side-job proposals (token_prose). Fed to applyQuestAddProposals. */
  proposals?: WriterQuestProposal[];
};

/** Ordinal tech of a proposal. Higher than the world's tech is a clear break. */
export const TECH_LEVELS = [0, 1, 2, 3] as const;
export type TechLevel = (typeof TECH_LEVELS)[number];

export const QUEST_STRATEGIES = ['deliver', 'defeat', 'recover', 'investigate', 'protect'] as const;
export type WriterQuestStrategy = (typeof QUEST_STRATEGIES)[number];

/** Typed writer side-job. Never a main-quest push. */
export type WriterQuestProposal = {
  title: string;
  summary: string;
  techLevel: TechLevel;
  kind?: 'side';
  strategy?: WriterQuestStrategy;
  giver?: string;
  place?: string;
};

export const TOKEN_USES = [
  'speaker',
  'actor',
  'addressed',
  'corpse',
  'prop_used',
  'worn',
  'place',
] as const;

export const LINE_FNS = ['place', 'action', 'speech', 'react', 'hook'] as const;

/** Strict OpenRouter json_schema for the opening call (prose + options + journal title). */
export const OPENING_PAGE_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  properties: {
    prose: { type: 'string' },
    options: {
      type: 'array',
      items: {
        anyOf: [
          { type: 'string' },
          {
            type: 'object',
            additionalProperties: false,
            properties: {
              actionId: { type: 'string' },
              label: { type: 'string' },
            },
            required: ['actionId', 'label'],
          },
        ],
      },
    },
    journalTitle: { type: 'string' },
  },
  required: ['prose', 'options', 'journalTitle'],
};

/** Token-prose JSON schema for this turn's REF ENUM (or open string toks when empty). */
export function tokenProseJsonSchema(enumRefs: WriterContractRef[] = []): Record<string, unknown> {
  const toks = [...new Set(enumRefs.map((r) => r.tok).filter(Boolean))];
  const tokField = toks.length
    ? { type: 'string', enum: toks }
    : { type: 'string' };
  const speakerTok = toks.length
    ? { anyOf: [{ type: 'string', enum: toks }, { type: 'null' }] }
    : { type: ['string', 'null'] };

  const refItem = enumRefs.length
    ? {
        anyOf: enumRefs.map((r) => ({
          type: 'object',
          additionalProperties: false,
          properties: {
            tok: { type: 'string', const: r.tok },
            id: { type: 'string', const: r.id },
            use: { type: 'string', enum: [...TOKEN_USES] },
          },
          required: ['tok', 'id', 'use'],
        })),
      }
    : {
        type: 'object',
        additionalProperties: false,
        properties: {
          tok: { type: 'string' },
          id: { type: 'string' },
          use: { type: 'string', enum: [...TOKEN_USES] },
        },
        required: ['tok', 'id', 'use'],
      };

  const lineItem = (fns: readonly string[], speaker: Record<string, unknown>) => ({
    type: 'object',
    additionalProperties: false,
    properties: {
      fn: { type: 'string', enum: [...fns] },
      text: { type: 'string' },
      speaker_tok: speaker,
    },
    required: ['fn', 'text', 'speaker_tok'],
  });
  // A spoken line always names a live speaker. With nobody to speak, the turn has no speech lines.
  const speakers = enumRefs.filter((r) => r.speaks).map((r) => r.tok);
  const narration = lineItem(LINE_FNS.filter((fn) => fn !== 'speech'), speakerTok);
  const lineItems = !enumRefs.some((r) => r.speaks !== undefined)
    ? lineItem(LINE_FNS, speakerTok)
    : speakers.length
      ? { anyOf: [narration, lineItem(['speech'], { type: 'string', enum: speakers })] }
      : narration;

  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      refs: { type: 'array', items: refItem },
      lines: {
        type: 'array',
        items: lineItems,
      },
      proposals: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            title: { type: 'string' },
            summary: { type: 'string' },
            techLevel: { type: 'integer', enum: [...TECH_LEVELS] },
            kind: { type: 'string', const: 'side' },
            strategy: { type: 'string', enum: [...QUEST_STRATEGIES] },
            giver: { type: 'string' },
            place: { type: 'string' },
          },
          required: ['title', 'summary', 'techLevel'],
        },
      },
    },
    required: ['refs', 'lines'],
  };
}

/** JSON Schema rendering of the one contract. */
export function writerJsonSchema(
  kind: WriterContractKind,
  enumRefs: WriterContractRef[] = []
): Record<string, unknown> {
  return kind === 'opening_page' ? OPENING_PAGE_JSON_SCHEMA : tokenProseJsonSchema(enumRefs);
}

/** Tool-call rendering of the same contract (OpenAI/OpenRouter tools shape). */
export function writerToolCall(
  kind: WriterContractKind,
  enumRefs: WriterContractRef[] = []
): {
  type: 'function';
  function: { name: string; description: string; parameters: Record<string, unknown> };
} {
  const name = kind === 'opening_page' ? 'opening_page' : 'token_prose';
  return {
    type: 'function',
    function: {
      name,
      description:
        kind === 'opening_page'
          ? 'Return the opening page as prose, options, and journalTitle. Plain prose only — no XML or markup tags.'
          : 'Return this beat as refs and lines. Line text is plain prose only — no XML or markup tags.',
      parameters: writerJsonSchema(kind, enumRefs),
    },
  };
}

/**
 * Plain-model instructions for the same contract. No XML, map tags, or state tags —
 * the engine owns those commits; the writer returns structured fields only.
 */
export function writerPlainInstructions(kind: WriterContractKind): string {
  if (kind === 'opening_page') {
    return [
      '【 WRITER OUTPUT CONTRACT 】',
      'Reply with one JSON object only: { "prose": string, "options": [{ "actionId", "label" }] | string[], "journalTitle": string }.',
      'prose is the player-facing first page: plain narrative sentences only.',
      'Never emit XML, HTML, angle-bracket markup, markdown fences, or map/state tags (system, item-gain, dungeon-load, hex-move, map-floor-change, panel, or similar).',
      'Never put schema keys or JSON inside the prose string.',
    ].join('\n');
  }
  return [
    '【 WRITER OUTPUT CONTRACT 】',
    'Reply with one JSON object only: { "refs": [{ "tok", "id", "use" }], "lines": [{ "fn", "text", "speaker_tok" }], "proposals": [{ "title", "summary", "techLevel", "strategy?" }] }.',
    'use is one of: speaker | actor | addressed | corpse | prop_used | worn | place.',
    'fn is one of: place | action | speech | react | hook. speaker_tok is a ref tok or null.',
    'Each lines[].text is plain narrative only.',
    'Keep every line in past tense. A speech line is the spoken words only; speaker_tok owns attribution. Never put a said-tag inside quotation marks. Never glue a place name onto a person name.',
    'speaker_tok must be a PERSON token. PLACE and ITEM tokens never speak and never act as the subject. On a talk turn the primary speech speaker_tok is the addressed NPC.',
    'proposals is optional. Each row is a side job (never the main quest). techLevel is 0–3 (world ordinal). strategy is deliver | defeat | recover | investigate | protect.',
    'Never emit XML, HTML, angle-bracket markup, markdown fences, or map/state tags (system, item-gain, dungeon-load, hex-move, map-floor-change, panel, or similar).',
    'Travel, map moves, kit, HP, and quest commits are engine action ids — not writer tags.',
  ].join('\n');
}

const STRUCTURED_KEY = 'prose|options|choices|journalTitle|journal_title|story|title|text|narration|scene|refs|lines|proposals';

function looksLikeQuotedJsonKeyColon(text: string): boolean {
  const quotedKey = new RegExp(`["\u201C\u201D](?:${STRUCTURED_KEY})["\u201C\u201D]\\s*:`, 'i');
  const typographicOrSingleKey = new RegExp(
    `[\u2018\u2019'](?:${STRUCTURED_KEY})[\u2018\u2019']\\s*:`,
    'i'
  );
  return quotedKey.test(text) || typographicOrSingleKey.test(text);
}

function schemaKeyThenJsonValue(text: string): boolean {
  return new RegExp(
    `\\b(?:${STRUCTURED_KEY})\\b\\s*["'\u201C\u201D\u2018\u2019]?\\s*:\\s*[\\[\\{]`,
    'i'
  ).test(text);
}

function schemaKeyThenCommaQuoteKey(text: string): boolean {
  return new RegExp(
    `\\b(?:${STRUCTURED_KEY})\\b\\s*["'\u201C\u201D\u2018\u2019]?\\s*:\\s*["\u201C\u201D\u2018\u2019'].*?["\u201C\u201D\u2018\u2019']\\s*,\\s*["\u201C\u201D\u2018\u2019'][A-Za-z]`,
    'i'
  ).test(text);
}

function bareSchemaKeyQuotedValueLine(text: string): boolean {
  const re = new RegExp(
    `^(?:${STRUCTURED_KEY})\\s*:\\s*["\u201C\u201D\u2018\u2019'].*["\u201C\u201D\u2018\u2019']\\s*$`,
    'i'
  );
  return text.split(/\n/).some((line) => re.test(line.trim()));
}

/**
 * True when player-facing prose breaks the contract (tags, structured JSON, or a REF token not in the
 * contract's one-sigil `@tN` form leaked into the book).
 * Does not rewrite or strip — reject only (no leak-strip; HISTORY H10).
 */
export function proseBreaksWriterContract(prose: string): boolean {
  const text = prose ?? '';
  if (!text.trim()) return false;
  if (/<\/?[A-Za-z]/.test(text)) return true;
  // `@@t2@@` is not the contract's token: the painter would read the inner `@t2` and print the outer marks.
  if (/@@|@t\d+@/.test(text)) return true;
  for (const line of text.split(/\n/)) {
    const trimmed = line.replace(/^\s+/, '');
    // Diegetic LitRPG registrar line the UI already paints; not a writer tag.
    if (/^\[\s*SYSTEM\s*\]\s*$/.test(trimmed)) continue;
    if (/^[{}\[\]]/.test(trimmed)) return true;
  }
  if (looksLikeQuotedJsonKeyColon(text)) return true;
  if (schemaKeyThenJsonValue(text) || schemaKeyThenCommaQuoteKey(text) || bareSchemaKeyQuotedValueLine(text)) {
    return true;
  }
  for (const line of text.split(/\n/)) {
    const compact = line.trim().replace(/\s+/g, '');
    if (compact.length < 3) continue;
    const punct = (compact.match(/[{}\[\]",:\u201C\u201D\u2018\u2019']/g) ?? []).length;
    if (punct >= 3 && punct / compact.length >= 0.5) return true;
  }
  return false;
}

function tryParseObject(raw: string): Record<string, unknown> | null {
  const text = (raw ?? '').trim();
  if (!text) return null;
  const start = text.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let end = -1;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  if (end < 0) return null;
  try {
    const v = JSON.parse(text.slice(start, end + 1));
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function asTechLevel(v: unknown): TechLevel | null {
  if (typeof v === 'number' && (TECH_LEVELS as readonly number[]).includes(v)) return v as TechLevel;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) {
    const n = Number(v);
    if ((TECH_LEVELS as readonly number[]).includes(n)) return n as TechLevel;
  }
  return null;
}

/** Read the contract's proposals field. Bad rows are dropped; the beat still stands. */
export function parseWriterProposals(raw: unknown): WriterQuestProposal[] {
  if (!Array.isArray(raw)) return [];
  const out: WriterQuestProposal[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    const rec = row as Record<string, unknown>;
    const title = typeof rec.title === 'string' ? rec.title.trim() : '';
    const summary = typeof rec.summary === 'string' ? rec.summary.trim() : '';
    const techLevel = asTechLevel(rec.techLevel);
    if (!title || !summary || techLevel == null) continue;
    if (rec.kind != null && rec.kind !== 'side') continue;
    const strategy =
      typeof rec.strategy === 'string' && (QUEST_STRATEGIES as readonly string[]).includes(rec.strategy)
        ? (rec.strategy as WriterQuestStrategy)
        : undefined;
    const giver = typeof rec.giver === 'string' ? rec.giver.trim() : '';
    const place = typeof rec.place === 'string' ? rec.place.trim() : '';
    out.push({
      title,
      summary,
      techLevel,
      kind: 'side',
      ...(strategy ? { strategy } : {}),
      ...(giver ? { giver } : {}),
      ...(place ? { place } : {}),
    });
  }
  return out;
}

/**
 * One validator for writer replies. Accepts JSON (schema / tool-call) or plain prose.
 * Never strips tags — a contract break fails the reply.
 */
export function validateWriterOutput(
  raw: string,
  kind: WriterContractKind
): WriterValidateResult {
  const issues: string[] = [];
  const text = (raw ?? '').trim();
  if (!text) return { ok: false, issues: ['empty'] };

  const obj = tryParseObject(text);
  if (obj) {
    if (kind === 'opening_page') {
      const prose = typeof obj.prose === 'string' ? obj.prose : '';
      if (!prose.trim()) issues.push('missing-prose');
      if (!('options' in obj)) issues.push('missing-options');
      if (typeof obj.journalTitle !== 'string') issues.push('missing-journalTitle');
      if (proseBreaksWriterContract(prose)) issues.push('prose-contract-break');
      return issues.length
        ? { ok: false, issues }
        : { ok: true, issues: [], prose };
    }
    const lines = Array.isArray(obj.lines) ? obj.lines : null;
    if (!Array.isArray(obj.refs)) issues.push('missing-refs');
    if (!lines) issues.push('missing-lines');
    const refRows = Array.isArray(obj.refs) ? obj.refs : [];
    const klassOf = (tok: string) => {
      const row = refRows.find((r) => r && typeof r === 'object' && String((r as { tok?: unknown }).tok ?? '').replace(/^@/, '') === tok.replace(/^@/, ''));
      const id = String((row as { id?: unknown } | undefined)?.id ?? '');
      if (/^(?:place:|here$)/.test(id) || id === 'here') return 'place';
      if (/^(?:kit:|prop:|window:)/.test(id)) return 'item';
      return 'person';
    };
    for (const row of lines ?? []) {
      if (!row || typeof row !== 'object') continue;
      const fn = String((row as { fn?: unknown }).fn ?? '');
      const speaker = String((row as { speaker_tok?: unknown }).speaker_tok ?? '').trim();
      if (fn === 'speech' && speaker && speaker !== 'null' && klassOf(speaker) !== 'person') {
        issues.push('speaker-role');
      }
    }
    const parts: string[] = [];
    for (const row of lines ?? []) {
      if (!row || typeof row !== 'object') continue;
      const lineText = String((row as { text?: unknown }).text ?? '').trim();
      if (!lineText) continue;
      if (proseBreaksWriterContract(lineText)) issues.push('prose-contract-break');
      parts.push(lineText);
    }
    if (!parts.length && !issues.includes('missing-lines')) issues.push('empty-lines');
    const proposals = parseWriterProposals(obj.proposals);
    return issues.length
      ? { ok: false, issues }
      : { ok: true, issues: [], prose: parts.join(' '), ...(proposals.length ? { proposals } : {}) };
  }

  // Plain-model path: whole reply is the page (still no tags).
  if (proseBreaksWriterContract(text)) {
    return { ok: false, issues: ['prose-contract-break'] };
  }
  return { ok: true, issues: [], prose: text };
}
