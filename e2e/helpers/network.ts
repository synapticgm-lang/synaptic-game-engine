import type { Page, Route } from '@playwright/test';
import { E2E_SUPABASE_URL, E2E_USER, fakeSession } from './session';

const OPENING_PROSE =
  'The yard is already under you, named and ordinary, not a blur. A watch-captain is already in motion and has not looked away. Whatever pulled you here has not finished with you. The offer is plain: keep the gate tonight, or walk on with your own kit. You have not yet decided which way to move.';

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    headers: {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': '*',
    },
    body: JSON.stringify(body),
  });
}

function openingWriterText(): string {
  return JSON.stringify({
    prose: OPENING_PROSE,
    options: [],
    journalTitle: 'Hold the yard',
  });
}

function turnWriterText(turnNo: number): string {
  return JSON.stringify({
    refs: [],
    lines: [
      { fn: 'action', text: `The kit stays close at hand while beat ${turnNo} settles in the same named place.`, speaker_tok: '' },
      { fn: 'react', text: `The room answers beat ${turnNo} with the same quiet pressure and no new arrival.`, speaker_tok: '' },
      { fn: 'hook', text: `A small ordinary detail of beat ${turnNo} is still in front of them.`, speaker_tok: '' },
    ],
  });
}

function repairWriterText(postData: string | null, turnNo: number): string {
  try {
    const body = JSON.parse(postData ?? '{}') as {
      repair?: {
        kind?: string;
        flagged?: Array<{ sentence?: string }>;
        here?: string[];
      };
    };
    const repair = body.repair;
    if (repair?.kind === 'answer') {
      const speaker = (repair.here ?? []).find((name) => name.trim()) ?? 'The keeper';
      return `"The same named place is still in front of us on beat ${turnNo}," ${speaker} said.`;
    }
    const flagged = repair?.flagged ?? [];
    const count = Math.max(1, flagged.length);
    const objects = Array.from({ length: count }, (_, i) => ({
      refs: [],
      lines: [
        {
          fn: 'react',
          text: `The named place holds the same quiet pressure on repair ${turnNo}.${i + 1}.`,
        },
      ],
    }));
    if (objects.length === 1) return JSON.stringify(objects[0]);
    return objects.map((row) => JSON.stringify(row)).join('\n');
  } catch {
    return JSON.stringify({
      refs: [],
      lines: [{ fn: 'react', text: `The named place holds the same quiet pressure on repair ${turnNo}.` }],
    });
  }
}

function checkWriterText(postData: string | null): string {
  try {
    const body = JSON.parse(postData ?? '{}') as { check?: { lines?: Array<{ n?: number }> } };
    const lines = body.check?.lines ?? [];
    if (lines.length > 0) {
      return JSON.stringify(lines.map((line, i) => ({ n: line.n ?? i + 1, verdict: 'keep' })));
    }
  } catch {
    /* fall through */
  }
  return JSON.stringify([{ n: 1, verdict: 'keep' }]);
}

function parseGmBody(postData: string | null): {
  mode?: string;
  playerInput?: string;
  capture?: { turnNo?: number | null; resolvedAction?: string | null };
} {
  if (!postData) return {};
  try {
    return JSON.parse(postData) as {
      mode?: string;
      playerInput?: string;
      capture?: { turnNo?: number | null; resolvedAction?: string | null };
    };
  } catch {
    return {};
  }
}

function isOpeningRequest(postData: string | null): boolean {
  if (!postData) return true;
  try {
    const body = JSON.parse(postData) as {
      playerInput?: string;
      writerRequest?: { tokenSchema?: { properties?: { prose?: unknown } } };
    };
    const input = (body.playerInput ?? '').trim().toLowerCase();
    if (input === '(opening)' || input.includes('(opening)')) return true;
    if (body.writerRequest?.tokenSchema?.properties?.prose) return true;
  } catch {
    /* fall through */
  }
  return /"playerInput"\s*:\s*"\(opening\)"/.test(postData);
}

/** Stub hosted writer + Supabase so Playwright never spends on OpenRouter. */
export async function installNetworkStubs(page: Page): Promise<void> {
  let turnSerial = 0;
  await page.route('**/*', async (route) => {
    const req = route.request();
    const url = req.url();
    const method = req.method();

    if (url.includes('openrouter.ai') || url.includes('api.openai.com') || url.includes('generativelanguage.googleapis.com')) {
      await json(route, { error: 'E2E blocked paid writer host' }, 599);
      return;
    }

    if (!url.startsWith(E2E_SUPABASE_URL)) {
      await route.continue();
      return;
    }

    if (method === 'OPTIONS') {
      await route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': '*',
          'access-control-allow-methods': '*',
        },
      });
      return;
    }

    if (url.includes('/auth/v1/user')) {
      await json(route, E2E_USER);
      return;
    }

    if (url.includes('/auth/v1/token') || url.includes('/auth/v1/session')) {
      await json(route, fakeSession());
      return;
    }

    if (url.includes('/auth/v1/')) {
      await json(route, fakeSession());
      return;
    }

    if (url.includes('/functions/v1/gm-turn')) {
      const postData = req.postData();
      const body = parseGmBody(postData);
      if (body.mode === 'check') {
        await json(route, {
          text: checkWriterText(postData),
          usage: { tokensIn: 0, tokensOut: 0, modelCalls: 0, costUsd: 0 },
        });
        return;
      }
      if (body.mode === 'repair') {
        const turnNo = body.capture?.turnNo ?? turnSerial;
        await json(route, {
          text: repairWriterText(postData, turnNo || turnSerial || 1),
          usage: { tokensIn: 0, tokensOut: 0, modelCalls: 0, costUsd: 0 },
        });
        return;
      }
      const opening = isOpeningRequest(postData);
      if (!opening) turnSerial += 1;
      const turnNo = body.capture?.turnNo ?? turnSerial;
      await json(route, {
        text: opening ? openingWriterText() : turnWriterText(turnNo || turnSerial),
        usage: { tokensIn: 0, tokensOut: 0, modelCalls: 0, costUsd: 0 },
      });
      return;
    }

    if (url.includes('/functions/v1/')) {
      await json(route, { ok: true, skipped: true });
      return;
    }

    if (url.includes('/rest/v1/')) {
      if (method === 'GET' || method === 'HEAD') {
        await json(route, []);
        return;
      }
      await json(route, []);
      return;
    }

    await json(route, {});
  });
}
