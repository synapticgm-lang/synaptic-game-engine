import type { GameState, Settings, LoreCard } from './types';
import { logger } from './logger';
import {
  type GmResult,
  processGmCompletion,
} from './aiServiceShared';
import {
  invokeGmProxy,
  isClientGmAllowed,
  isGmProxyAvailable,
  isGmProxyRequired,
} from './gmProxy';
import type { WriterRequest } from './masterPrompt';
import { gmProxyTimeoutMsForState } from './errorRepairWarden';
import { effectiveWriterTier } from './testLab';
import { logApiLatency } from '../services/telemetryService';
import { getAutoplayWriterOverride } from './autoplayWriter';
import { listCraftKeepers } from './craftKeepers';
import { buildOpeningGmPlayerInput, compactTrafficGist } from './openingPointerCard';
import { hasHanScript } from './openRouterChat';
import { assertNoLiveAiTurnForUmbra } from './umbraOffline';
import { renderCheckRequest, renderRepairRequest, type GmCheckPayload, type GmRepairPayload } from './gmSideRequests';

export type { GmResult } from './aiServiceShared';
export { RateLimitError, withRetry } from './aiServiceShared';

/** P0-4 — Han in a successful beat is empty-GM so useGame / Fate retry + failover. */
function rejectHanGmResult(result: GmResult): GmResult {
  if (hasHanScript(result.text ?? '')) {
    throw new Error('GM proxy returned empty content.');
  }
  return result;
}

/**
 * Resolve narrative generation.
 * Prefer the Supabase `gm-turn` edge proxy (brief 17: client sends a typed writer request).
 * Direct assembly is DEV / explicit VITE_ALLOW_CLIENT_GM only (tree-shaken from prod otherwise).
 * Fate autoplay `--writer flash-lite` forces client direct so edge Free clamp cannot rewrite the model.
 */
export async function callGm(
  state: GameState,
  playerInput: string,
  settings: Settings,
  activeLoreCards: LoreCard[] = [],
  onRetry?: (attempt: number, delayMs: number) => void,
  signal?: AbortSignal,
  timeoutMs?: number,
  /** Brief 17 — resolveTurn writerRequest stage; proxy builds one when omitted. */
  writerRequest?: WriterRequest
): Promise<GmResult> {
  assertNoLiveAiTurnForUmbra(state, 'callGm');

  if (!state.craftKeepers?.length) {
    const ring = listCraftKeepers();
    if (ring.length) state = { ...state, craftKeepers: ring };
  }
  const autoplayWriter = getAutoplayWriterOverride();
  if (autoplayWriter) {
    if (!(import.meta.env.DEV || import.meta.env.VITE_ALLOW_CLIENT_GM === 'true')) {
      throw new Error(
        'Autoplay writer override requires DEV or VITE_ALLOW_CLIENT_GM=true (Node fate-autoplay is fine).'
      );
    }
    const patched: Settings = {
      ...settings,
      aiProvider: 'openrouter',
      customModelId: autoplayWriter.model,
      baseUrl: autoplayWriter.baseUrl,
      openrouterApiKey: autoplayWriter.apiKey,
    };
    const direct = await import('./aiService.direct');
    return rejectHanGmResult(
      await direct.callGmDirect(state, playerInput, patched, activeLoreCards, onRetry)
    );
  }

  const preferProxy = isGmProxyRequired() || isGmProxyAvailable();

  if (preferProxy && isGmProxyAvailable()) {
    try {
      const text = await invokeGmProxy({
        mode: 'turn',
        state,
        playerInput,
        writerRequest,
        settings,
        activeLoreCards,
        onRetry,
        signal,
        timeoutMs,
      });
      return rejectHanGmResult(processGmCompletion(text, state.engineMode));
    } catch (err) {
      if (isGmProxyRequired() || !isClientGmAllowed()) {
        logger.error('ai-proxy', 'GM proxy failed and client GM path is disabled', {
          message: err instanceof Error ? err.message : String(err),
        });
        throw err;
      }
      logger.warn('ai-proxy', 'GM proxy failed — falling back to client GM (dev/allowlist)', {
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Build-time constants so Vite can drop aiService.direct + systemPrompt from prod bundles.
  if (import.meta.env.DEV || import.meta.env.VITE_ALLOW_CLIENT_GM === 'true') {
    const direct = await import('./aiService.direct');
    return rejectHanGmResult(
      await direct.callGmDirect(state, playerInput, settings, activeLoreCards, onRetry)
    );
  }

  throw new Error(
    'GM proxy required. Deploy supabase function gm-turn and set VITE_SUPABASE_URL / VITE_REQUIRE_GM_PROXY=true.'
  );
}

/**
 * Lap 13 — one sentence repair: the request alone, no story packet and no JSON schema
 * (gm-turn `repair` mode, or the same system prompt on the direct path).
 */
export async function callGmRepair(
  state: GameState,
  request: GmRepairPayload,
  settings: Settings,
  signal?: AbortSignal,
  timeoutMs?: number
): Promise<string> {
  assertNoLiveAiTurnForUmbra(state, 'callGmRepair');
  const autoplayWriter = getAutoplayWriterOverride();
  const direct = async (s: Settings) => (await import('./aiService.direct')).callRepairDirect(state, renderRepairRequest(request), s);
  if (autoplayWriter) {
    return direct({
      ...settings,
      aiProvider: 'openrouter',
      customModelId: autoplayWriter.model,
      baseUrl: autoplayWriter.baseUrl,
      openrouterApiKey: autoplayWriter.apiKey,
    });
  }
  if (isGmProxyAvailable()) {
    try {
      return await invokeGmProxy({ mode: 'repair', state, playerInput: '', repair: request, settings, signal, timeoutMs });
    } catch (err) {
      if (isGmProxyRequired() || !isClientGmAllowed()) throw err;
    }
  }
  if (import.meta.env.DEV || import.meta.env.VITE_ALLOW_CLIENT_GM === 'true') return direct(settings);
  throw new Error('GM proxy required for a sentence repair.');
}

/**
 * M4 — clause check model call (FactSheet audit). Same plumbing as writer/repair; tests stub
 * ClauseCheckChat and never hit this. Returns raw model text (JSON claims).
 */
export async function callGmCheck(
  state: GameState,
  request: GmCheckPayload,
  settings: Settings,
  signal?: AbortSignal,
  timeoutMs?: number
): Promise<string> {
  assertNoLiveAiTurnForUmbra(state, 'callGmCheck');
  const autoplayWriter = getAutoplayWriterOverride();
  const direct = async (s: Settings) => (await import('./aiService.direct')).callCheckDirect(state, renderCheckRequest(request), s);
  if (autoplayWriter) {
    return direct({
      ...settings,
      aiProvider: 'openrouter',
      customModelId: autoplayWriter.model,
      baseUrl: autoplayWriter.baseUrl,
      openrouterApiKey: autoplayWriter.apiKey,
    });
  }
  if (isGmProxyAvailable()) {
    try {
      return await invokeGmProxy({ mode: 'check', state, playerInput: '', check: request, settings, signal, timeoutMs });
    } catch (err) {
      if (isGmProxyRequired() || !isClientGmAllowed()) throw err;
    }
  }
  if (import.meta.env.DEV || import.meta.env.VITE_ALLOW_CLIENT_GM === 'true') return direct(settings);
  throw new Error('GM proxy required for a clause check.');
}

/** Opening page / cover-continue — real `callGm` args (never a phantom 5th callback). */
export async function callOpeningGm(
  state: GameState,
  playerInput: string,
  settings: Settings,
  signal?: AbortSignal,
): Promise<string> {
  const timeoutMs = gmProxyTimeoutMsForState(state, {
    writerTier: effectiveWriterTier(settings.subscriptionTier ?? 'free'),
  });
  const started = Date.now();
  // New Game / first-page continue used to send '' — gm-turn 400'd "playerInput is required".
  const typed = (playerInput ?? '').trim();
  const openingInput = (typed && typed !== '(opening)'
    ? typed
    : buildOpeningGmPlayerInput(state, typed)) || '(opening)';
  try {
    const result = await callGm(state, openingInput, settings, [], undefined, signal, timeoutMs);
    const text = (result.text ?? '').trim();
    logApiLatency({
      label: 'callOpeningGm',
      latencyMs: Date.now() - started,
      provider: settings.aiProvider,
      engineMode: state.engineMode,
      playerInput: openingInput,
      aiResponse: text || undefined,
      failed: !text,
      extra: { saveId: state.saveId, turn: state.turn, snapshotGist: compactTrafficGist(state) },
    });
    return text;
  } catch (err) {
    logApiLatency({
      label: 'callOpeningGm',
      latencyMs: Date.now() - started,
      provider: settings.aiProvider,
      engineMode: state.engineMode,
      playerInput: openingInput,
      failed: true,
      stack: err instanceof Error ? err.stack : undefined,
      extra: {
        saveId: state.saveId,
        error: err instanceof Error ? err.message : String(err),
        snapshotGist: compactTrafficGist(state),
      },
    });
    throw err;
  }
}
