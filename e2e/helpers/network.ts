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

function turnWriterText(): string {
  return JSON.stringify({
    refs: [],
    lines: [
      { fn: 'place', text: 'The road holds still under a pale sky, named and ordinary.', speaker_tok: '' },
      { fn: 'action', text: 'You take stock of the kit on your belt and the path ahead.', speaker_tok: '' },
      { fn: 'react', text: 'Nobody new steps out, and the next choice is still yours.', speaker_tok: '' },
      { fn: 'hook', text: 'The job that brought you here has not finished with you.', speaker_tok: '' },
    ],
  });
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
      const opening = isOpeningRequest(req.postData());
      await json(route, {
        text: opening ? openingWriterText() : turnWriterText(),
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
