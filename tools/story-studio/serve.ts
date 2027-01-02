/**
 * Local Story Studio viewer. npm run story:studio
 * Serves the UI and a read-only JSON API. Draft export never writes src/.
 */

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { chainWebGraph, crossRef, pyoaGraph, spineGraph } from './graph';
import { isForbiddenWritePath, STUDIO_ROOT } from './paths';
import { exportDraft } from './serializer';
import type { DraftRecord } from './types';
import { validateRepo } from './validator';

const PORT = Number(process.env.STORY_STUDIO_PORT || 4177);
const HOST = '127.0.0.1';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const loaded = validateRepo();

function send(res: ServerResponse, status: number, body: string, type = 'application/json; charset=utf-8'): void {
  res.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function safeStatic(urlPath: string): string | null {
  const clean = decodeURIComponent(urlPath.split('?')[0] || '/');
  const relative = clean === '/' ? 'index.html' : clean.replace(/^\/+/, '');
  const resolved = normalize(join(STUDIO_ROOT, relative));
  if (!resolved.startsWith(STUDIO_ROOT)) return null;
  if (isForbiddenWritePath(resolved)) return null;
  return resolved;
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);

    if (url.pathname === '/api/catalog') {
      send(res, 200, JSON.stringify({
        counts: loaded.report.catalogCounts,
        campaigns: loaded.catalog.campaigns,
        chainWebs: loaded.catalog.chainWebs.map((w) => ({ id: w.id, title: w.title, hub: w.hub })),
        pyoaBooks: loaded.catalog.pyoaBooks.map((b) => ({
          id: b.id,
          title: b.title,
          startId: b.startId,
          nodeCount: b.nodes.length,
        })),
        npcs: loaded.catalog.npcs,
        hubs: loaded.catalog.hubs,
        places: loaded.catalog.places,
      }));
      return;
    }

    if (url.pathname === '/api/validate') {
      send(res, 200, JSON.stringify(loaded.report));
      return;
    }

    if (url.pathname === '/api/graph') {
      const kind = url.searchParams.get('kind') || 'campaign';
      const id = url.searchParams.get('id') || loaded.catalog.campaigns[0]?.id || '';
      const focus = url.searchParams.get('focus') || undefined;
      if (kind === 'web') send(res, 200, JSON.stringify(chainWebGraph(loaded.catalog, id)));
      else if (kind === 'pyoa') send(res, 200, JSON.stringify(pyoaGraph(loaded.catalog, id, focus)));
      else send(res, 200, JSON.stringify(spineGraph(loaded.catalog, id)));
      return;
    }

    if (url.pathname === '/api/search') {
      send(res, 200, JSON.stringify({ hits: crossRef(loaded.catalog, url.searchParams.get('q') || '') }));
      return;
    }

    if (url.pathname === '/api/pyoa-node') {
      const book = loaded.catalog.pyoaBooks.find((b) => b.id === url.searchParams.get('book'));
      const node = book?.nodes.find((n) => n.id === url.searchParams.get('id'));
      if (!book || !node) {
        send(res, 404, JSON.stringify({ error: 'Unknown book or node.' }));
        return;
      }
      send(res, 200, JSON.stringify({ book: { id: book.id, title: book.title, startId: book.startId }, node }));
      return;
    }

    if (url.pathname === '/api/draft/export' && req.method === 'POST') {
      const raw = await readBody(req);
      const record = JSON.parse(raw) as DraftRecord;
      send(res, 200, JSON.stringify(exportDraft(record, loaded.catalog)));
      return;
    }

    if (req.method !== 'GET') {
      send(res, 405, JSON.stringify({ error: 'Method not allowed.' }));
      return;
    }

    const file = safeStatic(url.pathname);
    if (!file || !existsSync(file)) {
      send(res, 404, 'Not found', 'text/plain; charset=utf-8');
      return;
    }
    const type = MIME[extname(file)] || 'application/octet-stream';
    send(res, 200, readFileSync(file, 'utf8'), type);
  } catch (error) {
    send(res, 500, JSON.stringify({ error: error instanceof Error ? error.message : 'Studio error' }));
  }
});

server.listen(PORT, HOST, () => {
  process.stdout.write(`Story Studio is ready at http://${HOST}:${PORT}/\n`);
  process.stdout.write('Read-only: authored files under src/ and content/ are never written.\n');
});
