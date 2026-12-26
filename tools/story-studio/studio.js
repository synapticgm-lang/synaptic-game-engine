const state = {
  catalog: null,
  graph: null,
  selected: null,
  walk: null,
};

async function api(path, options) {
  const res = await fetch(path, options);
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

function $(id) {
  return document.getElementById(id);
}

function setView(name) {
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.view === name);
  });
  document.querySelectorAll('.view').forEach((view) => {
    view.classList.toggle('active', view.id === `view-${name}`);
  });
}

function fillSelect(select, rows, valueKey, labelKey) {
  select.innerHTML = '';
  for (const row of rows) {
    const option = document.createElement('option');
    option.value = row[valueKey];
    option.textContent = row[labelKey];
    select.appendChild(option);
  }
}

function renderOverview() {
  const grid = $('countGrid');
  grid.innerHTML = '';
  for (const [key, value] of Object.entries(state.catalog.counts)) {
    const card = document.createElement('div');
    card.className = 'count-card';
    card.innerHTML = `<strong>${value}</strong>${key}`;
    grid.appendChild(card);
  }
  const list = $('campaignList');
  list.innerHTML = '';
  for (const campaign of state.catalog.campaigns) {
    const item = document.createElement('li');
    item.textContent = `${campaign.title} (${campaign.id}, ${campaign.engineMode})`;
    list.appendChild(item);
  }
}

function graphTargets() {
  const kind = $('graphKind').value;
  if (kind === 'web') return state.catalog.chainWebs.map((w) => ({ id: w.id, title: `${w.id} ${w.title}` }));
  if (kind === 'pyoa') return state.catalog.pyoaBooks.map((b) => ({ id: b.id, title: `${b.title} (${b.nodeCount} pages)` }));
  return state.catalog.campaigns.map((c) => ({ id: c.id, title: c.title }));
}

function layout(graph) {
  const nodes = graph.nodes.map((node, index) => ({
    ...node,
    x: 40 + (index % 4) * 220,
    y: 40 + Math.floor(index / 4) * 90,
  }));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  return { nodes, byId };
}

function drawGraph(graph) {
  state.graph = graph;
  const svg = $('graphSvg');
  svg.innerHTML = '';
  const laid = layout(graph);
  for (const edge of graph.edges) {
    const from = laid.byId.get(edge.from);
    const to = laid.byId.get(edge.to);
    if (!from || !to) continue;
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', String(from.x + 90));
    line.setAttribute('y1', String(from.y + 24));
    line.setAttribute('x2', String(to.x + 90));
    line.setAttribute('y2', String(to.y + 24));
    line.setAttribute('class', 'edge');
    svg.appendChild(line);
  }
  laid.nodes.forEach((node, index) => {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('class', 'node');
    g.setAttribute('tabindex', '0');
    g.dataset.id = node.id;
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    rect.setAttribute('x', String(node.x));
    rect.setAttribute('y', String(node.y));
    rect.setAttribute('width', '180');
    rect.setAttribute('height', '48');
    rect.setAttribute('rx', '6');
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', String(node.x + 8));
    text.setAttribute('y', String(node.y + 28));
    text.textContent = node.label.slice(0, 24);
    g.appendChild(rect);
    g.appendChild(text);
    g.addEventListener('click', () => inspectNode(node));
    g.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        inspectNode(node);
      }
    });
    svg.appendChild(g);
    if (index === 0) inspectNode(node);
  });
}

function inspectNode(node) {
  state.selected = node;
  const box = $('graphInspector');
  const connections = (state.graph?.edges || [])
    .filter((edge) => edge.from === node.id || edge.to === node.id)
    .map((edge) => `${edge.from} —${edge.label}→ ${edge.to}`);
  box.innerHTML = `<h3>${node.label}</h3>
    <p><strong>Kind:</strong> ${node.kind}</p>
    <pre>${JSON.stringify(node.detail, null, 2)}</pre>
    <h4>Connections</h4>
    <ul>${connections.map((row) => `<li>${row}</li>`).join('') || '<li>None</li>'}</ul>`;
}

async function drawCurrentGraph() {
  const kind = $('graphKind').value;
  const id = $('graphTarget').value;
  const graph = await api(`/api/graph?kind=${encodeURIComponent(kind)}&id=${encodeURIComponent(id)}`);
  drawGraph(graph);
}

async function runSearch(query) {
  const { hits } = await api(`/api/search?q=${encodeURIComponent(query)}`);
  const list = $('searchHits');
  list.innerHTML = '';
  if (!hits.length) {
    list.innerHTML = '<li>No matches.</li>';
    return;
  }
  for (const hit of hits) {
    const item = document.createElement('li');
    item.textContent = `${hit.title} · ${hit.kind} · ${hit.where}${hit.bibleId ? ` · ${hit.bibleId}` : ''}`;
    list.appendChild(item);
  }
}

async function startWalk() {
  const bookId = $('walkBook').value;
  const book = state.catalog.pyoaBooks.find((b) => b.id === bookId);
  if (!book) return;
  await showWalkNode(bookId, book.startId);
}

async function showWalkNode(bookId, nodeId) {
  const payload = await api(`/api/pyoa-node?book=${encodeURIComponent(bookId)}&id=${encodeURIComponent(nodeId)}`);
  state.walk = payload;
  const page = $('walkPage');
  const exits = payload.node.exits
    .map((exit) => `<button type="button" data-to="${exit.to}">${exit.label}</button>`)
    .join(' ');
  page.innerHTML = `<h3>${payload.node.title}</h3>
    <p class="muted">${payload.node.stake || ''}</p>
    <p>${(payload.node.page || '').replace(/</g, '&lt;')}</p>
    <div class="toolbar">${exits || '<em>No exits — this page ends the walk.</em>'}</div>`;
  page.querySelectorAll('button[data-to]').forEach((button) => {
    button.addEventListener('click', () => showWalkNode(bookId, button.dataset.to));
  });
}

async function exportDraft(event) {
  event.preventDefault();
  const kind = $('draftKind').value;
  const lines = $('draftLines').value.split('\n').map((line) => line.trim()).filter(Boolean);
  const extra = $('draftExtra').value.trim();
  const cast = $('draftCast').value.split(',').map((part) => part.trim()).filter(Boolean);
  const record = kind === 'beat'
    ? {
        kind: 'beat',
        draft: {
          id: $('draftId').value.trim(),
          title: $('draftTitleField').value.trim(),
          bibleId: $('draftBible').value,
          location: extra,
          page1: $('draftBody').value.trim(),
          beats: lines,
          castNpcIds: cast,
        },
      }
    : {
        kind: 'quest',
        draft: {
          id: $('draftId').value.trim(),
          title: $('draftTitleField').value.trim(),
          bibleId: $('draftBible').value,
          description: $('draftBody').value.trim(),
          objectives: lines,
          rewards: '',
          giver: extra,
          handIn: cast[0] || '',
        },
      };
  const result = await api('/api/draft/export', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(record),
  });
  $('draftOut').textContent = [
    result.ok ? 'Draft is valid. Copy a snippet below. Nothing was written to src/.' : 'Draft has problems:',
    ...(result.issues || []).map((issue) => `- ${issue.message}`),
    '',
    'JSON',
    result.json,
    'TypeScript',
    result.typescript,
  ].join('\n');
}

async function renderReport() {
  const report = await api('/api/validate');
  $('reportSummary').textContent = `${report.errorCount} errors, ${report.warningCount} warnings, ${report.infoCount} notes.`;
  const list = $('reportList');
  list.innerHTML = '';
  for (const issue of report.issues.slice(0, 300)) {
    const item = document.createElement('li');
    item.className = `issue-${issue.severity}`;
    item.textContent = `${issue.severity}: ${issue.rule} — ${issue.message}`;
    list.appendChild(item);
  }
}

function bindKeys() {
  document.addEventListener('keydown', (event) => {
    if (event.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName) && event.key !== 'Escape') return;
    if (event.key === '/') {
      event.preventDefault();
      setView('cast');
      $('searchBox').focus();
    }
    if (event.key === 'Escape') $('graphInspector').blur();
    if (event.key >= '1' && event.key <= '6') {
      const views = ['overview', 'graph', 'cast', 'walk', 'draft', 'report'];
      setView(views[Number(event.key) - 1]);
    }
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      const nodes = [...document.querySelectorAll('#graphSvg .node')];
      const index = nodes.findIndex((node) => node.dataset.id === state.selected?.id);
      const next = event.key === 'ArrowRight' ? nodes[index + 1] : nodes[index - 1];
      if (next) next.focus();
    }
  });
}

async function boot() {
  state.catalog = await api('/api/catalog');
  renderOverview();
  fillSelect($('graphTarget'), graphTargets(), 'id', 'title');
  fillSelect($('walkBook'), state.catalog.pyoaBooks, 'id', 'title');
  fillSelect($('draftBible'), state.catalog.campaigns, 'id', 'title');
  $('graphKind').addEventListener('change', () => fillSelect($('graphTarget'), graphTargets(), 'id', 'title'));
  $('graphForm').addEventListener('submit', (event) => {
    event.preventDefault();
    drawCurrentGraph();
  });
  $('searchForm').addEventListener('submit', (event) => {
    event.preventDefault();
    runSearch($('searchBox').value);
  });
  $('walkForm').addEventListener('submit', (event) => {
    event.preventDefault();
    startWalk();
  });
  $('draftForm').addEventListener('submit', exportDraft);
  $('themeToggle').addEventListener('change', (event) => {
    document.body.classList.toggle('dark', event.target.checked);
  });
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => setView(tab.dataset.view));
  });
  bindKeys();
  await drawCurrentGraph();
  await renderReport();
}

boot().catch((error) => {
  document.body.insertAdjacentHTML('beforeend', `<p class="issue-error">${error.message}</p>`);
});
