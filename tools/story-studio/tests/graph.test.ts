import { describe, expect, it } from 'vitest';
import { chainWebGraph, crossRef, pyoaGraph, spineGraph } from '../graph';
import { loadStoryCatalog } from '../loader';
import { REPO_ROOT } from '../paths';

describe('story studio graph and cross-reference', () => {
  const catalog = loadStoryCatalog(REPO_ROOT);

  it('builds a campaign spine graph with nodes and edges', () => {
    const graph = spineGraph(catalog, 'summoned-pact');
    expect(graph.nodes.length).toBeGreaterThan(3);
    expect(graph.edges.length).toBeGreaterThan(3);
    expect(graph.nodes.some((node) => node.kind === 'npc')).toBe(true);
  });

  it('builds a quest chain web and a PYOA neighbourhood', () => {
    const web = chainWebGraph(catalog, catalog.chainWebs[0].id);
    expect(web.nodes.length).toBeGreaterThan(1);
    expect(web.edges.length).toBeGreaterThan(1);
    const book = pyoaGraph(catalog, 'thornferry-road');
    expect(book.nodes.length).toBeGreaterThan(1);
    expect(book.edges.length).toBeGreaterThan(1);
  });

  it('finds a named cast member and a hub in the cross-reference', () => {
    const npc = catalog.npcs.find((n) => n.bibleId === 'summoned-pact');
    expect(npc).toBeTruthy();
    const hits = crossRef(catalog, npc!.name);
    expect(hits.some((hit) => hit.id === npc!.id)).toBe(true);
    const hubHits = crossRef(catalog, 'Lowmarket');
    expect(hubHits.length).toBeGreaterThan(0);
  });
});
