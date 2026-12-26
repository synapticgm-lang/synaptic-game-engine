import type {
  CrossRefHit,
  StoryCatalog,
  StoryGraph,
} from './types';

export function spineGraph(catalog: StoryCatalog, bibleId: string): StoryGraph {
  const campaign = catalog.campaigns.find((c) => c.id === bibleId);
  const spines = catalog.spines.filter((s) => s.bibleId === bibleId);
  const beats = catalog.openingBeats.filter((b) => b.bibleId === bibleId);
  const quests = catalog.quests.filter((q) => q.bibleId === bibleId);
  const nodes: StoryGraph['nodes'] = [];
  const edges: StoryGraph['edges'] = [];

  if (campaign) {
    nodes.push({
      id: `campaign:${campaign.id}`,
      label: campaign.title,
      kind: 'spine',
      detail: { ...campaign },
    });
  }

  for (const beat of beats) {
    nodes.push({
      id: `beat:${beat.id}`,
      label: beat.location || beat.id,
      kind: 'beat',
      detail: { ...beat },
    });
    if (campaign) edges.push({ from: `campaign:${campaign.id}`, to: `beat:${beat.id}`, label: 'opens' });
    for (const npcId of [...beat.castNpcIds, ...beat.catalogNpcIds]) {
      edges.push({ from: `beat:${beat.id}`, to: `npc:${npcId}`, label: 'cast' });
    }
  }

  for (const spine of spines) {
    nodes.push({
      id: `spine:${spine.id}`,
      label: spine.title,
      kind: 'spine',
      detail: { ...spine },
    });
    if (campaign) edges.push({ from: `campaign:${campaign.id}`, to: `spine:${spine.id}`, label: 'spine' });
    spine.beats.forEach((text, index) => {
      const beatId = `spine-beat:${spine.id}:${index + 1}`;
      nodes.push({
        id: beatId,
        label: `Beat ${index + 1}`,
        kind: 'beat',
        detail: { spineId: spine.id, text, mapPin: spine.mapPin },
      });
      edges.push({
        from: index === 0 ? `spine:${spine.id}` : `spine-beat:${spine.id}:${index}`,
        to: beatId,
        label: 'then',
      });
    });
  }

  for (const quest of quests) {
    nodes.push({
      id: `quest:${quest.id}`,
      label: quest.title,
      kind: 'quest',
      detail: { ...quest },
    });
    if (campaign) edges.push({ from: `campaign:${campaign.id}`, to: `quest:${quest.id}`, label: 'quest' });
  }

  for (const npc of catalog.npcs.filter((n) => n.bibleId === bibleId)) {
    nodes.push({
      id: `npc:${npc.id}`,
      label: npc.name,
      kind: 'npc',
      detail: { ...npc },
    });
  }

  return {
    id: bibleId,
    title: campaign?.title ?? bibleId,
    nodes,
    edges,
  };
}

export function chainWebGraph(catalog: StoryCatalog, webId: string): StoryGraph {
  const web = catalog.chainWebs.find((w) => w.id === webId);
  if (!web) return { id: webId, title: webId, nodes: [], edges: [] };
  const ids = new Set<string>([web.hub, ...web.edges.flatMap((e) => [e.from, e.to])]);
  const nodes = [...ids].map((id) => {
    const bp = catalog.blueprints.find((b) => b.id === id);
    return {
      id: `blueprint:${id}`,
      label: bp ? `${bp.id} ${bp.title}` : id,
      kind: 'blueprint' as const,
      detail: bp ? { ...bp } : { id },
    };
  });
  const edges = web.edges.map((edge) => ({
    from: `blueprint:${edge.from}`,
    to: `blueprint:${edge.to}`,
    label: edge.on,
  }));
  return { id: web.id, title: web.title, nodes, edges };
}

export function pyoaGraph(catalog: StoryCatalog, bookId: string, focusId?: string, radius = 2): StoryGraph {
  const book = catalog.pyoaBooks.find((b) => b.id === bookId);
  if (!book) return { id: bookId, title: bookId, nodes: [], edges: [] };
  const byId = new Map(book.nodes.map((n) => [n.id, n]));
  const start = focusId && byId.has(focusId) ? focusId : book.startId;
  const keep = new Set<string>();
  const queue: Array<{ id: string; depth: number }> = [{ id: start, depth: 0 }];
  while (queue.length) {
    const { id, depth } = queue.shift()!;
    if (!id || keep.has(id) || depth > radius) continue;
    keep.add(id);
    const node = byId.get(id);
    if (!node) continue;
    for (const exit of node.exits) queue.push({ id: exit.to, depth: depth + 1 });
  }
  // Always keep the start node so a walk can reset.
  keep.add(book.startId);

  const nodes = [...keep].map((id) => {
    const node = byId.get(id);
    return {
      id: `pyoa:${id}`,
      label: node?.title || id,
      kind: 'pyoa' as const,
      detail: node ? { ...node, bookId: book.id } : { id },
    };
  });
  const edges: StoryGraph['edges'] = [];
  for (const id of keep) {
    const node = byId.get(id);
    if (!node) continue;
    for (const exit of node.exits) {
      if (!keep.has(exit.to) && byId.has(exit.to)) {
        nodes.push({
          id: `pyoa:${exit.to}`,
          label: byId.get(exit.to)?.title || exit.to,
          kind: 'pyoa',
          detail: { ...(byId.get(exit.to) as object), bookId: book.id, fringe: true },
        });
        keep.add(exit.to);
      }
      if (keep.has(exit.to)) {
        edges.push({ from: `pyoa:${id}`, to: `pyoa:${exit.to}`, label: exit.label });
      }
    }
  }
  return { id: book.id, title: book.title, nodes, edges };
}

export function crossRef(catalog: StoryCatalog, query: string): CrossRefHit[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const hits: CrossRefHit[] = [];
  const match = (value: string) => value.toLowerCase().includes(needle);

  for (const npc of catalog.npcs) {
    if (match(npc.id) || match(npc.name) || npc.aliases.some(match) || match(npc.role)) {
      hits.push({ kind: 'cast', id: npc.id, title: npc.name, bibleId: npc.bibleId, where: 'cast list' });
    }
  }
  for (const beat of catalog.openingBeats) {
    const blob = `${beat.id} ${beat.location} ${beat.page1} ${beat.beats.join(' ')} ${beat.castNpcIds.join(' ')}`;
    if (match(blob)) {
      hits.push({ kind: 'opening', id: beat.id, title: beat.location || beat.id, bibleId: beat.bibleId, where: 'opening beat' });
    }
  }
  for (const quest of catalog.quests) {
    const blob = `${quest.id} ${quest.title} ${quest.description} ${quest.people.join(' ')} ${quest.places.join(' ')}`;
    if (match(blob)) {
      hits.push({ kind: 'quest', id: quest.id, title: quest.title, bibleId: quest.bibleId, where: 'starter quest' });
    }
  }
  for (const spine of catalog.spines) {
    const blob = `${spine.id} ${spine.title} ${spine.whoWantsWhat} ${spine.mapPin} ${spine.beats.join(' ')}`;
    if (match(blob)) {
      hits.push({ kind: 'spine', id: spine.id, title: spine.title, bibleId: spine.bibleId, where: 'main spine' });
    }
  }
  for (const hub of catalog.hubs) {
    if (match(`${hub.id} ${hub.name} ${hub.blurb}`)) {
      hits.push({ kind: 'hub', id: hub.id, title: hub.name, bibleId: hub.bibleId, where: 'outdoor hub' });
    }
  }
  for (const place of catalog.places) {
    if (match(`${place.id} ${place.name}`)) {
      hits.push({ kind: 'place', id: place.id, title: place.name, bibleId: place.bibleId, where: place.source });
    }
  }
  for (const book of catalog.pyoaBooks) {
    for (const node of book.nodes) {
      if (match(`${node.id} ${node.title} ${node.stake} ${node.place ?? ''} ${node.page.slice(0, 400)}`)) {
        hits.push({ kind: 'pyoa', id: node.id, title: node.title, bibleId: book.id, where: book.title });
      }
    }
  }
  return hits.slice(0, 200);
}
