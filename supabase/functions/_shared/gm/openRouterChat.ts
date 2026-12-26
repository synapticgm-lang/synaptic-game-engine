/**
 * OpenRouter / OpenAI-compat chat helpers.
 * DeepSeek V4 Flash often fills reasoning_* and leaves message.content empty —
 * that used to 502 gm-turn as "no content".
 */

import { OPENROUTER_DEEPSEEK_V41_FLASH } from './modelIds.ts';
import {
  currentTrainLogMeta,
  recordModelCall,
  type EngineFactsProvenance,
  type TrainLogEngineFacts,
  type TrainLogJob,
  type TrainLogRow,
} from './trainLog.ts';
import { WRITER_PLACE_KINDS } from './types.ts';

type ChatPart = { text?: unknown } | string;

/** Live Free hosted writer = OpenRouter DeepSeek V4.1 Flash 1214 (single source with modelIds). */
export const FREE_WRITER_OPENROUTER_MODEL = OPENROUTER_DEEPSEEK_V41_FLASH;

/**
 * Shared OpenRouter `provider` routing for every writer chat body — the ONE place the server decides hosts.
 *
 * Training-host preference (16 Nov 2026): try the hosts whose terms allow training John's own writer first —
 * DeepSeek's own provider, then Wafer — and fall back to OpenRouter's normal routing rather than fail the turn.
 * Slugs verified against GET /api/v1/providers and /api/v1/models/deepseek/deepseek-v4.1-flash-1214/endpoints.
 * A fallback-served turn still plays; its capture row is tagged from the SERVED host (trainingRights.ts).
 * data_collection 'deny' keeps hosts that store/train on prompts out. Fireworks stays ignored.
 */
export const PREFERRED_TRAINING_PROVIDER_ORDER = ['deepseek', 'wafer'] as const;

export function openRouterProviderRouting(extra?: {
  require_parameters?: boolean;
}): Record<string, unknown> {
  const routing: Record<string, unknown> = {
    order: [...PREFERRED_TRAINING_PROVIDER_ORDER],
    allow_fallbacks: true,
    data_collection: 'deny',
    ignore: ['Fireworks'],
  };
  if (extra?.require_parameters) routing.require_parameters = true;
  return routing;
}

/** True when OpenRouter's completion `provider` field names Fireworks (case-insensitive). */
export function isFireworksServedProvider(provider: string | null | undefined): boolean {
  return /fireworks/i.test(String(provider ?? '').trim());
}

/** Raw writer reply problems, logged per turn for training (never a reason to fail the turn). */
export type WriterRawIssue =
  | 'empty'
  | 'reasoning-only'
  | 'cut-off'
  | 'fireworks-served'
  /** Brief 55 — packet failed typed invariants; no writer call. */
  | 'packet-invariant';

/** Appended to the system prompt on the single re-ask after an empty / cut-off reply. */
export const NO_REASONING_HINT =
  'Reply with the story itself right away. Do not think out loud, plan, or write reasoning; no <think> blocks.';

/** Output allowance for the single re-ask (first ask uses the normal budget). */
export const WRITER_REASK_MAX_TOKENS = 8192;

const REASONING_TAGS = 'think|thinking|reasoning|reflection|thought|scratchpad';

/**
 * Any provider: drop thinking blocks from reply text. An opened block that never closes means the reply
 * was all reasoning (cut off mid-thought) — nothing after it is story. A lone closing tag means the
 * provider ate the opener; only the text after it is story.
 */
export function stripReasoningBlocks(text: string): string {
  let out = String(text ?? '');
  out = out.replace(new RegExp(`<(${REASONING_TAGS})\\b[^>]*>[\\s\\S]*?<\\/\\1\\s*>`, 'gi'), ' ');
  out = out.replace(/<\|begin_of_thought\|>[\s\S]*?<\|end_of_thought\|>/gi, ' ');
  const open = out.search(new RegExp(`<(?:${REASONING_TAGS})\\b[^>]*>|<\\|begin_of_thought\\|>`, 'i'));
  if (open >= 0) out = out.slice(0, open);
  const close = [...out.matchAll(new RegExp(`<\\/(?:${REASONING_TAGS})\\s*>|<\\|end_of_thought\\|>`, 'gi'))].pop();
  if (close?.index != null) out = out.slice(close.index + close[0].length);
  return out.trim();
}

/** Stop reasons that mean the reply ran out of output allowance. */
export function isCutOffFinish(reason: unknown): boolean {
  return /^(?:length|max_tokens|MAX_TOKENS)$/.test(String(reason ?? ''));
}

/**
 * 28w — provider-reported token use for one model call. `tokensIn` is the whole prompt (cached included),
 * `tokensCached` the cached part of it. A field the provider did not report is null — never estimated.
 */
export type WriterUsage = {
  tokensIn: number | null;
  tokensOut: number | null;
  tokensCached: number | null;
};

/** 28w — token use summed over every model call of one turn (re-asks included). */
export type TurnWriterUsage = WriterUsage & {
  modelCalls: number | null;
  modelId: string | null;
  /** OpenRouter completion `provider` (e.g. DeepSeek); null when not reported. */
  servedProvider?: string | null;
  /** OpenRouter completion `model`; null when not reported (falls back to request modelId). */
  servedModel?: string | null;
};

export type ChatCompletionRead = {
  /** Story text (reasoning stripped; n-candidate packs joined as `{candidates}` JSON). */
  text: string;
  issue: WriterRawIssue | null;
  /** 28w — absent / null when the provider sent no usage block. */
  usage?: WriterUsage | null;
  /** The model id the provider says served the reply (`model` on the response); absent when it sent none. */
  servedModel?: string;
  /** OpenRouter `provider` field on the completion (who actually served); absent when not sent. */
  servedProvider?: string;
  /** OpenRouter generation id (`id` on the completion); absent when not sent. */
  generationId?: string;
  /** `finish_reason` of the first choice as the provider sent it; absent when not sent. */
  finishReason?: string;
};

/**
 * Drop story text when OpenRouter reports Fireworks served the turn (hard writer error).
 * Usage / served* fields stay so the harness can see which provider answered.
 */
export function rejectFireworksServed(read: ChatCompletionRead): ChatCompletionRead {
  if (!isFireworksServedProvider(read.servedProvider)) return read;
  return { ...read, text: '', issue: 'fireworks-served' };
}

function usageCount(raw: unknown): number | null {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? Number(raw) : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

function addCounts(...parts: Array<number | null>): number | null {
  const known = parts.filter((p): p is number => p != null);
  return known.length ? known.reduce((a, b) => a + b, 0) : null;
}

/**
 * 28w — read the usage block of any provider reply: OpenAI-compatible (OpenRouter / DeepSeek),
 * Google `usageMetadata`, Anthropic `usage`. Returns null when there is no usage block at all.
 */
export function readChatUsage(data: unknown): WriterUsage | null {
  if (!data || typeof data !== 'object') return null;
  const rec = data as Record<string, unknown>;
  const google = rec.usageMetadata as Record<string, unknown> | undefined;
  if (google && typeof google === 'object') {
    const out = usageCount(google.candidatesTokenCount);
    const thoughts = usageCount(google.thoughtsTokenCount);
    return {
      tokensIn: usageCount(google.promptTokenCount),
      tokensOut: out == null && thoughts == null ? null : addCounts(out, thoughts),
      tokensCached: usageCount(google.cachedContentTokenCount),
    };
  }
  const u = rec.usage as Record<string, unknown> | undefined;
  if (!u || typeof u !== 'object') return null;
  if ('input_tokens' in u || 'output_tokens' in u) {
    // Anthropic input_tokens excludes cache reads/writes; tokensIn is the whole prompt.
    const read = usageCount(u.cache_read_input_tokens);
    const write = usageCount(u.cache_creation_input_tokens);
    const input = usageCount(u.input_tokens);
    return {
      tokensIn: input == null ? null : addCounts(input, read, write),
      tokensOut: usageCount(u.output_tokens),
      tokensCached: read,
    };
  }
  const details = u.prompt_tokens_details as Record<string, unknown> | undefined;
  return {
    tokensIn: usageCount(u.prompt_tokens),
    tokensOut: usageCount(u.completion_tokens),
    tokensCached: usageCount(details?.cached_tokens) ?? usageCount(u.prompt_cache_hit_tokens),
  };
}

/**
 * 28w — sum per-call usage for one turn. A token field is null if any call left it unreported (a partial sum
 * would under-count); `modelCalls` is null if any call's usage is unknown. No calls → null.
 */
export function sumWriterUsage(
  calls: ReadonlyArray<(Partial<TurnWriterUsage> & { modelCalls?: number | null }) | null | undefined>
): TurnWriterUsage | null {
  if (!calls.length) return null;
  const field = (k: 'tokensIn' | 'tokensOut' | 'tokensCached' | 'modelCalls'): number | null => {
    let total = 0;
    for (const c of calls) {
      const v = c?.[k];
      if (typeof v !== 'number' || !Number.isFinite(v)) return null;
      total += v;
    }
    return total;
  };
  const modelId = [...calls].reverse().find((c) => typeof c?.modelId === 'string' && c.modelId)?.modelId ?? null;
  const servedProvider =
    [...calls].reverse().find((c) => typeof c?.servedProvider === 'string' && c.servedProvider)?.servedProvider ??
    null;
  const servedModel =
    [...calls].reverse().find((c) => typeof c?.servedModel === 'string' && c.servedModel)?.servedModel ?? null;
  return {
    tokensIn: field('tokensIn'),
    tokensOut: field('tokensOut'),
    tokensCached: field('tokensCached'),
    modelCalls: field('modelCalls'),
    modelId,
    ...(servedProvider ? { servedProvider } : {}),
    ...(servedModel ? { servedModel } : {}),
  };
}

/** Read an OpenAI-compatible completion: story text only, plus what went wrong with the raw reply. */
export function readChatCompletion(data: unknown): ChatCompletionRead {
  const choices = (data && typeof data === 'object' ? (data as { choices?: unknown[] }).choices : undefined) ?? [];
  const first = (choices[0] ?? {}) as {
    finish_reason?: unknown;
    message?: { content?: unknown; reasoning?: unknown; reasoning_content?: unknown };
    text?: unknown;
  };
  const text = packGmCandidateTexts(extractChatCompletionTexts(data));
  const rawContent = flattenChatContent(first.message?.content) || flattenChatContent(first.text);
  const hadReasoning =
    !!flattenChatContent(first.message?.reasoning)
    || !!flattenChatContent(first.message?.reasoning_content)
    || new RegExp(`<(?:${REASONING_TAGS})\\b`, 'i').test(rawContent);
  let issue: WriterRawIssue | null = null;
  if (!text) issue = hadReasoning ? 'reasoning-only' : 'empty';
  else if (isCutOffFinish(first.finish_reason)) issue = 'cut-off';
  const usage = readChatUsage(data);
  const rec = data && typeof data === 'object' ? (data as { model?: unknown; provider?: unknown; id?: unknown }) : null;
  const served = rec?.model;
  const servedProvider = rec?.provider;
  const generationId = rec?.id;
  return {
    text,
    issue,
    ...(usage ? { usage } : {}),
    ...(typeof served === 'string' && served.trim() ? { servedModel: served.trim() } : {}),
    ...(typeof servedProvider === 'string' && servedProvider.trim()
      ? { servedProvider: servedProvider.trim() }
      : {}),
    ...(typeof generationId === 'string' && generationId.trim() ? { generationId: generationId.trim() } : {}),
    ...(typeof first.finish_reason === 'string' && first.finish_reason ? { finishReason: first.finish_reason } : {}),
  };
}

/**
 * Non-Latin script the Free writer must not commit.
 * 02f: CJK Unified Ideographs (Han).
 * 02o: Hangul + Thai — RPG s42 T10 committed Hangul+log dump because 02f only matched Han.
 */
export function hasHanScript(text: string): boolean {
  return /[\u4e00-\u9fff\uac00-\ud7af\u0e00-\u0e7f]/.test(text ?? '');
}

function extractOneChoice(choice: unknown): string {
  if (!choice || typeof choice !== 'object') return '';
  const rec = choice as {
    text?: unknown;
    message?: {
      content?: unknown;
      reasoning?: unknown;
      reasoning_content?: unknown;
    };
  };
  const msg = rec.message ?? {};
  // Reasoning fields are the model thinking, never the story.
  const candidates: unknown[] = [msg.content, rec.text];
  for (const raw of candidates) {
    const text = stripReasoningBlocks(flattenChatContent(raw));
    if (text) return hasHanScript(text) ? '' : text;
  }
  return '';
}

export function extractChatCompletionText(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const choice = (data as { choices?: unknown[] }).choices?.[0];
  return extractOneChoice(choice);
}

/** 14a — n:2 candidates. Empty / Han rows dropped. */
export function extractChatCompletionTexts(data: unknown): string[] {
  if (!data || typeof data !== 'object') return [];
  const choices = (data as { choices?: unknown[] }).choices;
  if (!Array.isArray(choices) || !choices.length) {
    const one = extractChatCompletionText(data);
    return one ? [one] : [];
  }
  return choices.map(extractOneChoice).filter((t) => t.trim());
}

export function packGmCandidateTexts(texts: string[]): string {
  const clean = texts.map((t) => t.trim()).filter(Boolean);
  if (clean.length <= 1) return clean[0] ?? '';
  return JSON.stringify({ candidates: clean });
}

function flattenChatContent(raw: unknown): string {
  if (typeof raw === 'string') return raw.trim();
  if (!Array.isArray(raw)) return '';
  const joined = (raw as ChatPart[])
    .map((part) => {
      if (typeof part === 'string') return part;
      if (part && typeof part === 'object' && typeof part.text === 'string') return part.text;
      return '';
    })
    .join('')
    .trim();
  return joined;
}

export function openRouterChatHeaders(apiKey: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
    'HTTP-Referer': 'https://synapticgm.app',
    'X-Title': 'SynapticGM',
  };
}

export function openRouterChatBody(
  model: string,
  systemPrompt: string,
  prompt: string,
  maxTokens: number,
  opts?: { tokenProse?: boolean; n?: number; schema?: Record<string, unknown>; schemaName?: string; attachNewPlaces?: boolean }
) {
  const body: Record<string, unknown> = {
    model,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: prompt },
    ],
    temperature: 0.9,
    max_tokens: maxTokens,
    // Keep completion tokens in content — thinking-only replies 502'd hosted Free.
    // 28l — DeepSeek writes the beat without a thinking pass (thinking cost 11–30 s per call).
    reasoning: /deepseek/i.test(model) ? { enabled: false } : { effort: 'low', exclude: true },
    provider: openRouterProviderRouting(),
  };
  if (opts?.tokenProse) {
    // Only providers that honour the schema; one that ignores it would hand back free text as if it were checked.
    // Every parameter sent must then be supported, and reasoning-only models (gpt-5-mini) take no temperature.
    body.provider = openRouterProviderRouting({ require_parameters: true });
    delete body.temperature;
    const baseSchema = opts.schema ?? {
      type: 'object',
      additionalProperties: false,
      properties: {
        refs: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              tok: { type: 'string' },
              id: { type: 'string' },
              use: {
                type: 'string',
                enum: ['speaker', 'actor', 'addressed', 'corpse', 'prop_used', 'worn', 'place'],
              },
            },
            required: ['tok', 'id', 'use'],
          },
        },
        lines: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              fn: { type: 'string', enum: ['place', 'action', 'speech', 'react', 'hook'] },
              text: { type: 'string' },
              speaker_tok: { type: ['string', 'null'] },
            },
            required: ['fn', 'text', 'speaker_tok'],
          },
        },
      },
      required: ['refs', 'lines'],
    };
    body.response_format = {
      type: 'json_schema',
      json_schema: {
        name: opts.schemaName ?? 'token_prose',
        strict: true,
        // Strict mode: every property is required (a missing speaker is null), so the schema is the turn's own.
        // q50-MAP2 — optional structured newPlaces (never mined from prose). Opening pages skip that bag.
        schema: opts.attachNewPlaces === false ? baseSchema : withWriterNewPlaces(baseSchema),
      },
    };
    if (opts.n && opts.n > 1) body.n = opts.n;
  }
  return body;
}

/**
 * q71-TRAINLOG — chat-body recorder. Every completed model call emits one row through trainLog
 * (never a per-call-site patch). `job` is a required compile-time parameter so a new call site
 * cannot omit the tag (pass currentTrainLogJob() when inside withTrainLogJob).
 */
export function recordCompletedChatCall(args: {
  system?: string | null;
  user?: string | null;
  messages?: Array<{ role: string; content: string }> | null;
  assistant: string;
  /** Required — writer | repair | rewrite | interpret | chip_gapfill | judge | check (or untagged only in tests). */
  job: TrainLogJob;
  teacher_model?: string | null;
  provider?: string | null;
  tokens_in?: number | null;
  tokens_out?: number | null;
  tokens_cached?: number | null;
  cost?: number | null;
  latency_ms?: number | null;
  finish_reason?: string | null;
  truncated?: boolean | null;
  engine_facts?: TrainLogEngineFacts | null;
  engine_facts_provenance?: EngineFactsProvenance | null;
}): TrainLogRow | null {
  try {
    const meta = currentTrainLogMeta();
    return recordModelCall({
      job: args.job,
      system: args.system,
      user: args.user,
      messages: args.messages,
      assistant: args.assistant,
      teacher_model: args.teacher_model,
      provider: args.provider,
      tokens_in: args.tokens_in,
      tokens_out: args.tokens_out,
      tokens_cached: args.tokens_cached,
      cost: args.cost,
      latency_ms: args.latency_ms,
      finish_reason: args.finish_reason,
      truncated: args.truncated,
      engine_facts: args.engine_facts ?? meta?.engine_facts ?? null,
      engine_facts_provenance: args.engine_facts_provenance ?? meta?.engine_facts_provenance ?? null,
      parent_id: meta?.parent_id,
      draft: meta?.draft,
      flagged_error: meta?.flagged_error,
      correct_fact: meta?.correct_fact,
      repaired_reply: meta?.repaired_reply,
      repair_pass: meta?.repair_pass,
    });
  } catch {
    return null;
  }
}

/** q50-MAP2 — attach newPlaces in place (same object ref) so callers keep identity. */
function withWriterNewPlaces(schema: Record<string, unknown>): Record<string, unknown> {
  const props = schema.properties;
  if (!props || typeof props !== 'object' || Array.isArray(props)) return schema;
  const bag = props as Record<string, unknown>;
  if (bag.newPlaces) return schema;
  bag.newPlaces = {
    type: 'array',
    items: {
      type: 'object',
      additionalProperties: false,
      properties: {
        name: { type: 'string' },
        kind: { type: 'string', enum: [...WRITER_PLACE_KINDS] },
        exitsTo: { type: 'array', items: { type: 'string' } },
      },
      required: ['name', 'kind', 'exitsTo'],
    },
  };
  if (Array.isArray(schema.required) && !schema.required.includes('newPlaces')) {
    schema.required.push('newPlaces');
  }
  return schema;
}
