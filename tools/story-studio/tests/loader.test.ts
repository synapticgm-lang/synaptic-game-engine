import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { catalogCounts, loadStoryCatalog } from '../loader';
import { REPO_ROOT } from '../paths';

function hashTree(root: string): string {
  const hash = createHash('sha256');
  const walk = (dir: string) => {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name);
      const stat = statSync(path);
      if (stat.isDirectory()) walk(path);
      else hash.update(path).update(readFileSync(path));
    }
  };
  walk(root);
  return hash.digest('hex');
}

describe('story studio loader', () => {
  it('loads real campaigns, spines, cast, quests and books without writing src/', () => {
    const before = hashTree(join(REPO_ROOT, 'src/data'));
    const catalog = loadStoryCatalog(REPO_ROOT);
    const after = hashTree(join(REPO_ROOT, 'src/data'));
    expect(after).toBe(before);

    const counts = catalogCounts(catalog);
    expect(counts.campaigns).toBeGreaterThan(20);
    expect(counts.npcs).toBeGreaterThan(20);
    expect(counts.spines).toBeGreaterThan(20);
    expect(counts.blueprints).toBe(412);
    expect(counts.chainWebs).toBe(25);
    expect(counts.pyoaBooks).toBeGreaterThanOrEqual(6);
    expect(counts.openingBeats).toBeGreaterThan(20);
    expect(catalog.campaigns.some((c) => c.id === 'summoned-pact')).toBe(true);
    expect(catalog.npcs.some((n) => n.id === 'sp-npc-1')).toBe(true);
    expect(catalog.spines.some((s) => s.id === 'ck-spine-midnight-well')).toBe(true);
    expect(catalog.pyoaBooks.some((b) => b.id === 'thornferry-road' && b.nodes.length >= 8)).toBe(true);
    expect(catalog.pyoaBooks.some((b) => b.id === 'umbra-protocol' && b.nodes.length > 100)).toBe(true);
    expect(catalog.scannedFiles).toContain('src/data/quests/questLibrary.json');
  });
});
