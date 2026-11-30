import type { GameState, LoreCard, Settings } from './types';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { RateLimitError, withRetry } from './aiServiceShared';
import { logger } from './logger';
import { resolveWriterModel, getTierDefinition } from './subscriptionTiers';
import { resolveHostedImageModel } from './hostedImageModel';
import { effectiveWriterTier, isTestLabEnabled } from './testLab';
import {
  BYOK_TEXT_KEY_REQUIRED,
  canConfigurePlayerAiKeys,
  isByokTierWithoutHostedKeys,
  resolveClientTextApiKey,
} from './distributionChannel';
import { forceFreeModel } from './opsKillSwitches';
import { GM_PROXY_TIMEOUT_DEFAULT_MS } from './errorRepairWarden';
import {
  hasHanScript,
  sumWriterUsage,
  type TurnWriterUsage,
  type WriterRawIssue,
} from './openRouterChat';
import { assertNoLiveAiTurnForUmbra } from './umbraOffline';
import type { GmCheckPayload, GmRepairPayload } from './gmSideRequests';
import { currentGmCaptureContext, newCaptureCallId, noteGmWriterCall } from './gmCaptureContext';
import { BUILD_STAMP } from './runManifest';
import { GENERATED_GIT_SHA } from './buildInfo.generated';
import { parseGmTurnResponse } from './schemas';
import { tokenBeatSchemaFor } from './tokenBeatSchema';
import { isUnwrittenLiveOpening, OPENING_PAGE_JSON_SCHEMA } from './openingWriterNotes';
import { buildWriterRequest, type WriterRequest } from './masterPrompt';

/** Phase 0 — gm-turn accepts only these; it never returns call logs (no trainLog request). */
export type GmProxyMode = 'turn' | 'repair' | 'check';

/** Production should set VITE_REQUIRE_GM_PROXY=true so model calls go through gm-turn (brief 17: client sends a typed writer request). */
export function isGmProxyRequired(): boolean {
  return import.meta.env.VITE_REQUIRE_GM_PROXY === 'true';
}

/** Explicit opt-in to ship/use client-side prompt assembly (local DIY / emergency only). */
export function isClientGmAllowed(): boolean {
  return import.meta.env.VITE_ALLOW_CLIENT_GM === 'true' || import.meta.env.DEV;
}

export function isGmProxyAvailable(): boolean {
  return isSupabaseConfigured && !!import.meta.env.VITE_SUPABASE_URL;
}

function gmProxyUrl(): string {
  const base = (import.meta.env.VITE_SUPABASE_URL as string).replace(/\/$/, '');
  return `${base}/functions/v1/gm-turn`;
}

/** Hostname for debug exports — no secrets. */
export function gmProxyHost(): string | null {
  if (!isGmProxyAvailable()) return null;
  try {
    return new URL(gmProxyUrl()).hostname;
  } catch {
    return null;
  }
}

export function hostedBackendDiagnostics(): {
  gmProxyConfigured: boolean;
  gmProxyRequired: boolean;
  gmProxyHost: string | null;
  gmTurnPath: string;
} {
  return {
    gmProxyConfigured: isGmProxyAvailable(),
    gmProxyRequired: isGmProxyRequired(),
    gmProxyHost: gmProxyHost(),
    gmTurnPath: '/functions/v1/gm-turn',
  };
}

/** Raw writer-reply problems seen since the last drain (one turn); logged with thumbs for training. */
const writerRawIssues: WriterRawIssue[] = [];

export function noteWriterRawIssue(issue: unknown): void {
  if (
    issue === 'empty' ||
    issue === 'reasoning-only' ||
    issue === 'cut-off' ||
    issue === 'fireworks-served' ||
    issue === 'packet-invariant'
  ) {
    writerRawIssues.push(issue);
  }
}

export function drainWriterRawIssues(): WriterRawIssue[] {
  return writerRawIssues.splice(0, writerRawIssues.length);
}

/** 28w — token use of every gm-turn reply since the last drain (one turn, re-asks included). */
const writerUsageCalls: Array<Partial<TurnWriterUsage> & { costUsd?: number | null }> = [];

/** Lap 14 — `costUsd` is the provider-billed cost (OpenRouter `usage.cost`); absent when not reported. */
export type TurnWriterUsageWithCost = TurnWriterUsage & { costUsd?: number };

/** A gm-turn reply without a usage block is unknown usage: the turn's sums become null. */
export function noteWriterUsage(usage: unknown): void {
  const u = usage && typeof usage === 'object' ? (usage as Record<string, unknown>) : {};
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  writerUsageCalls.push({
    tokensIn: num(u.tokensIn),
    tokensOut: num(u.tokensOut),
    tokensCached: num(u.tokensCached),
    modelCalls: num(u.modelCalls),
    modelId: typeof u.modelId === 'string' ? u.modelId : null,
    servedProvider: typeof u.servedProvider === 'string' ? u.servedProvider : null,
    servedModel: typeof u.servedModel === 'string' ? u.servedModel : null,
    costUsd: num(u.costUsd),
  });
}

/** Cost is summed only when every call of the turn reported one (a partial sum would under-count). */
export function drainWriterUsage(): TurnWriterUsageWithCost | null {
  const calls = writerUsageCalls.splice(0, writerUsageCalls.length);
  const sum = sumWriterUsage(calls);
  if (!sum) return null;
  const costs = calls.map((c) => c.costUsd);
  if (!costs.every((c): c is number => typeof c === 'number')) return sum;
  return { ...sum, costUsd: costs.reduce((a, b) => a + b, 0) };
}

function pickClientApiKey(settings: Settings): string | undefined {
  if (!canConfigurePlayerAiKeys(settings)) return undefined;
  const key = resolveClientTextApiKey(settings);
  return key || undefined;
}

export async function invokeGmProxy(params: {
  mode: GmProxyMode;
  state: GameState;
  playerInput: string;
  /** Phase 0 — repair / check send typed data; gm-turn builds the prompt (never caller text). */
  repair?: GmRepairPayload;
  check?: GmCheckPayload;
  /** Brief 17 — turn mode: typed writer request; never the full save. */
  writerRequest?: WriterRequest;
  settings: Settings;
  activeLoreCards?: LoreCard[];
  onRetry?: (attempt: number, delayMs: number) => void;
  signal?: AbortSignal;
  /** Per-call budget; early / first-post-open turns pass a longer value (Class A). */
  timeoutMs?: number;
}): Promise<string> {
  assertNoLiveAiTurnForUmbra(params.state, 'invokeGmProxy');
  if (!isGmProxyAvailable()) {
    throw new Error('GM proxy unavailable — configure VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY.');
  }

  const run = async (attempt = 0): Promise<string> => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      apikey: import.meta.env.VITE_SUPABASE_ANON_KEY as string,
    };
    const session = supabase ? (await supabase.auth.getSession()).data.session : null;
    if (session?.access_token) {
      headers.Authorization = `Bearer ${session.access_token}`;
    } else {
      headers.Authorization = `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`;
    }

    const tier = forceFreeModel()
      ? 'free'
      : effectiveWriterTier(params.settings.subscriptionTier);
    // 28l — one writer model per turn; retries never switch model.
    const modelId = forceFreeModel()
      ? getTierDefinition('free').writerOpenRouterId
      : resolveWriterModel({
          aiProvider: 'openrouter',
          customModelId: isTestLabEnabled() ? null : params.settings.customModelId,
          tier,
        });

    // Training-capture ids + the player's original input (data only; gm-turn decides consent and rights).
    const liveCtx = currentGmCaptureContext();
    // A context from another turn (or another game) never links to this call.
    const captureCtx = liveCtx && (liveCtx.turnNo == null || liveCtx.turnNo === params.state.turn) ? liveCtx : null;
    const callId = newCaptureCallId();
    const callKind = params.mode === 'turn' ? (captureCtx?.writerCallId ? 'rewrite' : 'writer') : params.mode;
    const capture = {
      callId,
      callKind,
      rootTurnId: captureCtx?.rootTurnId ?? null,
      parentCallId: callKind === 'writer' ? null : captureCtx?.writerCallId ?? null,
      turnNo: captureCtx?.turnNo ?? params.state.turn ?? null,
      input: captureCtx?.input ?? null,
      resolvedAction: captureCtx?.resolvedAction ?? null,
      buildStamp: BUILD_STAMP,
      gitSha: GENERATED_GIT_SHA,
    };
    const settingsBody = {
      contentMode: params.settings.contentMode,
      mapTriggerMode: params.settings.mapTriggerMode,
      aiProvider: 'openrouter',
      customModelId: modelId,
      subscriptionTier: tier,
      // Phase 0 — no baseUrl: gm-turn always calls OpenRouter itself.
      diceAnimation: params.settings.diceAnimation,
      panelFrequency: params.settings.panelFrequency,
      statVerbosity: params.settings.statVerbosity,
      statFrequency: params.settings.statFrequency,
      dndMode: params.settings.dndMode,
      perspective: params.settings.perspective,
    };
    const clientApiKey = pickClientApiKey(params.settings) || undefined;
    // Brief 17 — turn: typed writer request only (no full save / loreCards on the wire).
    // Repair/check: slim character state for POV + typed payloads (Phase 0).
    const openingPage = isUnwrittenLiveOpening(params.state);
    const tokenSchema = openingPage ? OPENING_PAGE_JSON_SCHEMA : tokenBeatSchemaFor(params.state);
    const writerRequest =
      params.mode === 'turn'
        ? (params.writerRequest
          ?? buildWriterRequest(
            params.state,
            params.playerInput,
            params.settings,
            params.activeLoreCards ?? [],
            tokenSchema
          ))
        : undefined;
    if (writerRequest && !writerRequest.tokenSchema) {
      writerRequest.tokenSchema = tokenSchema;
    }
    const body =
      params.mode === 'turn'
        ? {
            mode: params.mode,
            capture,
            playerInput: params.playerInput,
            writerRequest,
            settings: settingsBody,
            clientApiKey,
          }
        : {
            mode: params.mode,
            capture,
            playerInput: params.playerInput,
            ...(params.mode === 'repair' && params.repair ? { repair: params.repair } : {}),
            ...(params.mode === 'check' && params.check ? { check: params.check } : {}),
            // Character only — enough for sentenceRepairSystemPrompt; never the full save.
            state: { character: params.state.character ?? null },
            settings: settingsBody,
            clientApiKey,
          };

    if (isByokTierWithoutHostedKeys(params.settings) && !body.clientApiKey) {
      throw new Error(BYOK_TEXT_KEY_REQUIRED);
    }

    logger.info('ai-proxy', `gm-turn ${params.mode}`, {
      turn: params.state.turn,
      provider: 'openrouter',
      model: modelId,
      attempt,
      hasClientKey: !!body.clientApiKey,
    });

    const timeoutMs = Math.max(5_000, params.timeoutMs ?? GM_PROXY_TIMEOUT_DEFAULT_MS);
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const onExternalAbort = () => controller.abort();
    if (params.signal) {
      if (params.signal.aborted) controller.abort();
      else params.signal.addEventListener('abort', onExternalAbort);
    }
    let res: Response;
    try {
      res = await fetch(gmProxyUrl(), {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (err) {
      const externalAborted = !!params.signal?.aborted;
      if (externalAborted) {
        throw err instanceof Error ? err : new Error(String(err));
      }
      if (timedOut || controller.signal.aborted) {
        throw new Error('The System is still compiling. Try again, or cancel and keep the last scene.');
      }
      const errMsg = err instanceof Error ? err.message : String(err);
      if (/Failed to fetch|NetworkError|Load failed/i.test(errMsg)) {
        logger.error('ai-proxy', 'GM proxy network failure', {
          host: gmProxyHost(),
          path: '/functions/v1/gm-turn',
        });
        if (attempt === 0) return run(1);
      }
      throw err;
    } finally {
      clearTimeout(timer);
      params.signal?.removeEventListener('abort', onExternalAbort);
    }

    if (res.status === 429) {
      const retryAfterSec = Number(res.headers.get('Retry-After') ?? 0);
      throw new RateLimitError('Rate limit exceeded (429).', retryAfterSec > 0 ? retryAfterSec * 1000 : 60000);
    }

    const payload = parseGmTurnResponse(await res.json().catch(() => ({})));
    noteWriterRawIssue(payload?.rawIssue);
    if (res.ok || payload?.rawIssue) noteWriterUsage(payload?.usage);
    if (!res.ok) {
      // gm-turn already re-asked the same model once; the caller's plain-prose last resort takes over.
      if (payload?.rawIssue) {
        logger.warn('ai-proxy', 'Writer reply empty after the edge re-ask', { rawIssue: payload.rawIssue });
        return '';
      }
      throw new Error(payload.error ?? `GM proxy error ${res.status}`);
    }

    // Never accept prompt/diagnostics fields even if a buggy deploy returns them.
    if (payload?.systemPrompt || payload?.prompt || payload?.diagnostics) {
      logger.warn('ai-proxy', 'Scrubbed unexpected internal fields from GM proxy response');
    }

    const text = payload.text ?? '';
    // P0-4 Batch 02f: Han in committed story is an empty reply.
    if (!text || hasHanScript(text)) {
      noteWriterRawIssue('empty');
      return '';
    }
    if (params.mode === 'turn') noteGmWriterCall(callId);
    return text;
  };

  return withRetry(() => run(0), params.onRetry);
}

function imageProxyUrl(): string {
  const base = (import.meta.env.VITE_SUPABASE_URL as string).replace(/\/$/, '');
  return `${base}/functions/v1/generate-image`;
}

/**
 * Hosted memorable art via edge proxy (server OpenRouter key).
 * Uses the same URL + JWT pattern as gm-turn (anon key for guests, session JWT when signed in).
 */
export async function invokeImageProxy(params: {
  prompt: string;
  model?: string;
  clientApiKey?: string;
  signal?: AbortSignal;
}): Promise<string> {
  if (!isGmProxyAvailable()) {
    logger.warn('ai-image', 'generate-image proxy unavailable — VITE_SUPABASE_URL / anon key missing');
    throw new Error('Hosted image service is unavailable.');
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    apikey: import.meta.env.VITE_SUPABASE_ANON_KEY as string,
  };
  const session = supabase ? (await supabase.auth.getSession()).data.session : null;
  if (session?.access_token) {
    headers.Authorization = `Bearer ${session.access_token}`;
  } else {
    headers.Authorization = `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`;
  }

  const model = resolveHostedImageModel(params.model);
  const url = imageProxyUrl();
  logger.info('ai-image', 'generate-image proxy request', {
    url,
    model,
    hasSession: !!session?.access_token,
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45_000);
  const onExternalAbort = () => controller.abort();
  if (params.signal) {
    if (params.signal.aborted) controller.abort();
    else params.signal.addEventListener('abort', onExternalAbort);
  }

  const post = (authorization: string) =>
    fetch(url, {
      method: 'POST',
      headers: { ...headers, Authorization: authorization },
      body: JSON.stringify({
        prompt: params.prompt,
        model,
        clientApiKey: params.clientApiKey,
      }),
      signal: controller.signal,
    });

  try {
    const anonBearer = `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`;
    let res: Response;
    try {
      res = await post(headers.Authorization);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn('ai-image', 'generate-image fetch failed', { error: msg });
      throw new Error(/failed to fetch|networkerror|load failed/i.test(msg)
        ? 'Hosted image service is unavailable.'
        : msg);
    }
    // Stale session JWT can 401 while the anon key still matches gm-turn. Retry once; do not drop JWT by default.
    if (res.status === 401 && session?.access_token) {
      logger.warn('ai-image', 'generate-image 401 with session JWT — retrying with anon key');
      try {
        res = await post(anonBearer);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new Error(/failed to fetch|networkerror|load failed/i.test(msg)
          ? 'Hosted image service is unavailable.'
          : msg);
      }
    }
    const payload = await res.json().catch(() => ({}));
    logger.info('ai-image', 'generate-image proxy response', {
      status: res.status,
      hasUrl: typeof payload?.url === 'string',
    });
    if (!res.ok) {
      if (res.status === 401) throw new Error('Image proxy error 401');
      if (res.status === 404) throw new Error('Image proxy error 404');
      const msg = typeof payload?.error === 'string' ? payload.error : `Image proxy error ${res.status}`;
      throw new Error(msg);
    }
    const imageUrl = typeof payload?.url === 'string' ? payload.url : '';
    if (!imageUrl) {
      throw new Error('Hosted image service is unavailable.');
    }
    return imageUrl;
  } finally {
    clearTimeout(timer);
    if (params.signal) params.signal.removeEventListener('abort', onExternalAbort);
  }
}
