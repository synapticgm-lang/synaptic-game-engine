/**
 * Read-only Story & Blueprint Loader + Validator.
 * Scans authored campaigns, spines, cast, opening beats, quest blueprints and chains.
 * Never writes authored story files.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { QUEST_LIBRARY, validateQuestLibrary } from '../../src/data/quests/questLibrary';
import { findBannedMarks } from './bannedMarks';
import { catalogCounts, loadStoryCatalog, parseWorldSlot, slotRole } from './loader';
import { REPO_ROOT } from './paths';
import type {
  CatalogPyoaBook,
  StoryCatalog,
  StudioIssue,
  ValidationReport,
} from './types';

export { loadStoryCatalog, catalogCounts } from './loader';
export type { StoryCatalog, StudioIssue, ValidationReport } from './types';

const SKIP_GIVER_ROLES = new Set([
  'none',
  'any',
  'any-from-chain',
  'found-by-player',
  'carried-over',
  'notice-board',
  'chain-hub',
]);

function issue(
  severity: StudioIssue['severity'],
  rule: StudioIssue['rule'],
  message: string,
  ids: string[],
  source?: string,
): StudioIssue {
  return { severity, rule, message, ids, source };
}

function pushDuplicateIds(
  issues: StudioIssue[],
  rows: Array<{ id: string }>,
  label: string,
  source: string,
): void {
  const seen = new Map<string, number>();
  for (const row of rows) {
    if (!row.id) {
      issues.push(issue('error', 'broken-ref', `${label} is missing an id.`, [], source));
      continue;
    }
    seen.set(row.id, (seen.get(row.id) ?? 0) + 1);
  }
  for (const [id, n] of seen) {
    if (n > 1) {
      issues.push(issue('error', 'duplicate-id', `Duplicate ${label} id "${id}" appears ${n} times.`, [id], source));
    }
  }
}

function npcNeedles(npc: StoryCatalog['npcs'][number]): string[] {
  return [npc.id, npc.name, ...npc.aliases].map((v) => v.trim().toLowerCase()).filter(Boolean);
}

function haystackForBible(catalog: StoryCatalog, bibleId: string): string {
  const parts: string[] = [];
  for (const beat of catalog.openingBeats.filter((b) => b.bibleId === bibleId)) {
    parts.push(beat.page1, beat.location, ...beat.beats, ...beat.castNpcIds, ...beat.catalogNpcIds);
  }
  for (const quest of catalog.quests.filter((q) => q.bibleId === bibleId)) {
    parts.push(quest.title, quest.description, quest.rewards, ...quest.objectives, ...quest.people, ...quest.places);
  }
  for (const spine of catalog.spines.filter((s) => s.bibleId === bibleId)) {
    parts.push(spine.title, spine.whoWantsWhat, spine.firstObjective, spine.mapPin, ...spine.beats);
  }
  for (const hub of catalog.hubs.filter((h) => h.bibleId === bibleId)) {
    parts.push(hub.name, hub.blurb);
  }
  const campaign = catalog.campaigns.find((c) => c.id === bibleId);
  if (campaign) parts.push(campaign.title, campaign.startingLocation);
  return parts.join('\n').toLowerCase();
}

function detectCycles(nodes: string[], edges: Array<{ from: string; to: string }>): string[][] {
  const adj = new Map<string, string[]>();
  for (const id of nodes) adj.set(id, []);
  for (const edge of edges) {
    if (!adj.has(edge.from) || !adj.has(edge.to)) continue;
    adj.get(edge.from)!.push(edge.to);
  }

  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const cycles: string[][] = [];
  let next = 0;

  const strong = (v: string) => {
    index.set(v, next);
    low.set(v, next);
    next += 1;
    stack.push(v);
    onStack.add(v);
    for (const w of adj.get(v) ?? []) {
      if (!index.has(w)) {
        strong(w);
        low.set(v, Math.min(low.get(v)!, low.get(w)!));
      } else if (onStack.has(w)) {
        low.set(v, Math.min(low.get(v)!, index.get(w)!));
      }
    }
    if (low.get(v) === index.get(v)) {
      const comp: string[] = [];
      let w = '';
      do {
        w = stack.pop()!;
        onStack.delete(w);
        comp.push(w);
      } while (w !== v);
      const selfLoop = (adj.get(v) ?? []).includes(v);
      if (comp.length > 1 || selfLoop) cycles.push(comp.sort());
    }
  };

  for (const id of nodes) {
    if (!index.has(id)) strong(id);
  }
  return cycles;
}

function reachablePyoa(book: CatalogPyoaBook): Set<string> {
  const byId = new Map(book.nodes.map((n) => [n.id, n]));
  const seen = new Set<string>();
  const queue = [book.startId];
  while (queue.length) {
    const id = queue.shift()!;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const node = byId.get(id);
    if (!node) continue;
    for (const exit of node.exits) queue.push(exit.to);
  }
  return seen;
}

function scanBannedMarks(catalog: StoryCatalog, issues: StudioIssue[]): void {
  const blobs: Array<{ source: string; id: string; text: string }> = [];
  for (const campaign of catalog.campaigns) {
    blobs.push({ source: 'campaign', id: campaign.id, text: `${campaign.title}\n${campaign.startingLocation}` });
  }
  for (const npc of catalog.npcs) {
    blobs.push({
      source: 'cast',
      id: npc.id,
      text: `${npc.name}\n${npc.role}\n${npc.description}\n${npc.hooks.join('\n')}\n${npc.aliases.join('\n')}`,
    });
  }
  for (const quest of catalog.quests) {
    blobs.push({
      source: 'quest',
      id: quest.id,
      text: `${quest.title}\n${quest.description}\n${quest.objectives.join('\n')}\n${quest.rewards}`,
    });
  }
  for (const beat of catalog.openingBeats) {
    blobs.push({ source: 'opening-beat', id: beat.id, text: `${beat.location}\n${beat.page1}\n${beat.beats.join('\n')}` });
  }
  for (const spine of catalog.spines) {
    blobs.push({
      source: 'spine',
      id: spine.id,
      text: `${spine.title}\n${spine.whoWantsWhat}\n${spine.firstObjective}\n${spine.refuseOrWalkAway}\n${spine.beats.join('\n')}`,
    });
  }
  for (const bp of catalog.blueprints) {
    blobs.push({ source: 'blueprint', id: bp.id, text: `${bp.title}\n${bp.hookConcept}` });
  }
  for (const book of catalog.pyoaBooks) {
    for (const node of book.nodes) {
      blobs.push({ source: book.source, id: node.id, text: `${node.title}\n${node.stake}\n${node.page}` });
    }
  }

  for (const file of catalog.scannedFiles) {
    try {
      const text = readFileSync(join(catalog.repoRoot, file), 'utf8');
      blobs.push({ source: file, id: file, text });
    } catch {
      issues.push(issue('warning', 'broken-ref', `Could not read scanned file ${file}.`, [file], file));
    }
  }

  const seen = new Set<string>();
  for (const blob of blobs) {
    if (!findBannedMarks(blob.text).length) continue;
    const key = `${blob.source}:${blob.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    issues.push(
      issue(
        'error',
        'banned-trademark',
        `Authored text in ${blob.source} (${blob.id}) contains a banned tabletop trademark.`,
        [blob.id],
        blob.source,
      ),
    );
  }
}

function giverRoleKnown(role: string, pools: Record<string, string[]>): boolean {
  const cleaned = role.replace(/\(.*\)/, '').trim().toLowerCase();
  if (!cleaned || SKIP_GIVER_ROLES.has(cleaned)) return true;
  if (cleaned in pools) return true;
  const parts = cleaned.split(/-or-|\+|\/|,/).map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1) return parts.every((part) => SKIP_GIVER_ROLES.has(part) || part in pools);
  return false;
}

/** Validate a loaded catalogue. Pure aside from reading scanned files for trademark text. */
export function validateStoryCatalog(catalog: StoryCatalog): StudioIssue[] {
  const issues: StudioIssue[] = [];
  const bibleIds = new Set(catalog.campaigns.map((c) => c.id));
  const npcIds = new Set(catalog.npcs.map((n) => n.id));
  const questIds = new Set(catalog.quests.map((q) => q.id));
  const spineIds = new Set(catalog.spines.map((s) => s.id));
  const blueprintIds = new Set(catalog.blueprints.map((b) => b.id));
  const twistIds = new Set(catalog.twists.map((t) => t.id));
  const hubIds = new Set(catalog.hubs.map((h) => h.id));
  const outlineIds = new Set(
    catalog.places.filter((p) => p.source.startsWith('world-outline:')).map((p) => p.source.slice('world-outline:'.length)),
  );

  pushDuplicateIds(issues, catalog.campaigns, 'campaign', 'campaigns');
  pushDuplicateIds(issues, catalog.npcs, 'NPC', 'cast');
  pushDuplicateIds(issues, catalog.quests, 'quest', 'starter-quests');
  pushDuplicateIds(issues, catalog.openingBeats, 'opening beat', 'opening-hooks');
  pushDuplicateIds(issues, catalog.spines, 'spine', 'main-spines');
  pushDuplicateIds(issues, catalog.blueprints, 'blueprint', 'quest-library');
  pushDuplicateIds(issues, catalog.hubs, 'hub', 'outdoor-hubs');
  pushDuplicateIds(issues, catalog.beatTemplates, 'beat template', 'beat-registry');
  pushDuplicateIds(issues, catalog.encounters, 'encounter', 'encounters');
  for (const book of catalog.pyoaBooks) {
    pushDuplicateIds(issues, book.nodes, `PYOA node in ${book.id}`, book.source);
  }

  for (const spine of catalog.spines) {
    if (!bibleIds.has(spine.bibleId)) {
      issues.push(issue('error', 'broken-ref', `Spine "${spine.id}" names unknown campaign "${spine.bibleId}".`, [spine.id, spine.bibleId], 'main-spines'));
    }
    if (!spine.beats.length) {
      issues.push(issue('warning', 'unreachable-beat', `Spine "${spine.id}" has no authored beats.`, [spine.id], 'main-spines'));
    }
  }

  for (const campaign of catalog.campaigns) {
    if (campaign.worldOutlineId && !outlineIds.has(campaign.worldOutlineId)) {
      issues.push(
        issue(
          'error',
          'broken-ref',
          `Campaign "${campaign.id}" pins unknown world outline "${campaign.worldOutlineId}".`,
          [campaign.id, campaign.worldOutlineId],
          'campaigns',
        ),
      );
    }
  }

  for (const beat of catalog.openingBeats) {
    if (!bibleIds.has(beat.bibleId)) {
      issues.push(issue('error', 'broken-ref', `Opening beat "${beat.id}" names unknown campaign "${beat.bibleId}".`, [beat.id], 'opening-hooks'));
    }
    for (const npcId of [...beat.castNpcIds, ...beat.catalogNpcIds]) {
      if (!npcIds.has(npcId)) {
        issues.push(
          issue(
            'error',
            'broken-ref',
            `Opening beat "${beat.id}" refers to missing cast id "${npcId}".`,
            [beat.id, npcId],
            'opening-hooks',
          ),
        );
      }
    }
  }

  for (const hub of catalog.hubs) {
    for (const questId of hub.linkedQuestIds) {
      if (!questIds.has(questId) && !spineIds.has(questId) && !blueprintIds.has(questId)) {
        issues.push(
          issue(
            'error',
            'broken-ref',
            `Hub "${hub.id}" links missing quest "${questId}".`,
            [hub.id, questId],
            'outdoor-hubs',
          ),
        );
      }
    }
  }

  for (const encounter of catalog.encounters) {
    if (encounter.hubId && !hubIds.has(encounter.hubId)) {
      issues.push(
        issue(
          'error',
          'broken-ref',
          `Encounter "${encounter.id}" names missing hub "${encounter.hubId}".`,
          [encounter.id, encounter.hubId],
          'encounters',
        ),
      );
    }
  }

  for (const npc of catalog.npcs) {
    const hay = haystackForBible(catalog, npc.bibleId);
    const mentioned = npcNeedles(npc).some((needle) => needle.length >= 3 && hay.includes(needle));
    const onOpening = catalog.openingBeats.some(
      (beat) => beat.bibleId === npc.bibleId && (beat.castNpcIds.includes(npc.id) || beat.catalogNpcIds.includes(npc.id)),
    );
    if (!mentioned && !onOpening) {
      issues.push(
        issue(
          'warning',
          'orphan-npc',
          `Cast member "${npc.name}" (${npc.id}) is not named in ${npc.bibleId} openings, quests, spines or hubs.`,
          [npc.id],
          'cast',
        ),
      );
    }
  }

  for (const quest of catalog.quests) {
    const bibleNpcs = catalog.npcs.filter((n) => n.bibleId === quest.bibleId);
    for (const person of quest.people) {
      const needle = person.trim().toLowerCase();
      if (!needle || needle === 'handler' || needle === 'system') continue;
      const hit = bibleNpcs.some((npc) => npcNeedles(npc).includes(needle) || npc.role.toLowerCase() === needle);
      if (!hit) {
        issues.push(
          issue(
            'warning',
            'missing-giver',
            `Quest "${quest.id}" names person "${person}" who is not on the ${quest.bibleId} cast list.`,
            [quest.id, person],
            'starter-quests',
          ),
        );
      }
    }
  }

  for (const bp of catalog.blueprints) {
    for (const twist of bp.twistIds) {
      if (!twistIds.has(twist)) {
        issues.push(issue('error', 'broken-ref', `Blueprint "${bp.id}" names missing twist "${twist}".`, [bp.id, twist], 'quest-library'));
      }
    }
    for (const slot of bp.giverSlots) {
      const role = slotRole(slot);
      if (role && !giverRoleKnown(role, catalog.npcRolePools)) {
        issues.push(
          issue(
            'warning',
            'missing-giver',
            `Blueprint "${bp.id}" giver slot "${slot}" has no matching npcRolePools entry.`,
            [bp.id, role],
            'quest-library',
          ),
        );
      }
    }
    if (bp.handInSlots.length === 0 && bp.giverSlots.length === 0) {
      issues.push(
        issue(
          'info',
          'missing-hand-in',
          `Blueprint "${bp.id}" has neither a giver slot nor a hand-in/target slot.`,
          [bp.id],
          'quest-library',
        ),
      );
    }
    for (const slot of bp.handInSlots) {
      if (!parseWorldSlot(slot)) {
        issues.push(issue('error', 'missing-hand-in', `Blueprint "${bp.id}" has an unreadable hand-in slot "${slot}".`, [bp.id], 'quest-library'));
      }
    }
    for (const field of ['onSuccessUnlocks', 'onFailureUnlocks', 'onCompromiseUnlocks'] as const) {
      for (const link of bp.chain[field]) {
        if (!blueprintIds.has(link)) {
          issues.push(
            issue('error', 'broken-ref', `Blueprint "${bp.id}" ${field} points at missing id "${link}".`, [bp.id, link], 'quest-library'),
          );
        }
      }
    }
  }

  const chainEdges: Array<{ from: string; to: string }> = [];
  for (const bp of catalog.blueprints) {
    for (const link of [...bp.chain.onSuccessUnlocks, ...bp.chain.onFailureUnlocks, ...bp.chain.onCompromiseUnlocks]) {
      chainEdges.push({ from: bp.id, to: link });
    }
  }
  const cycles = detectCycles(catalog.blueprints.map((b) => b.id), chainEdges);
  for (const cycle of cycles) {
    issues.push(
      issue(
        'warning',
        'quest-cycle',
        `Quest chain cycle among ${cycle.length} blueprints: ${cycle.slice(0, 8).join(', ')}${cycle.length > 8 ? '…' : ''}.`,
        cycle,
        'quest-library',
      ),
    );
  }

  const unlockRoots = new Set(catalog.blueprints.map((b) => b.id));
  for (const edge of chainEdges) unlockRoots.delete(edge.to);
  const reached = new Set<string>();
  const queue = [...unlockRoots];
  const outgoing = new Map<string, string[]>();
  for (const edge of chainEdges) {
    const list = outgoing.get(edge.from) ?? [];
    list.push(edge.to);
    outgoing.set(edge.from, list);
  }
  while (queue.length) {
    const id = queue.shift()!;
    if (reached.has(id)) continue;
    reached.add(id);
    for (const next of outgoing.get(id) ?? []) queue.push(next);
  }
  for (const bp of catalog.blueprints) {
    const hasOutgoing = (outgoing.get(bp.id) ?? []).length > 0;
    const isTarget = chainEdges.some((e) => e.to === bp.id);
    if (!hasOutgoing && !isTarget && bp.pool !== 'core' && bp.pool !== 'conversation') {
      issues.push(
        issue(
          'info',
          'unreachable-beat',
          `Blueprint "${bp.id}" is not linked into any quest chain.`,
          [bp.id],
          'quest-library',
        ),
      );
    }
  }

  for (const web of catalog.chainWebs) {
    if (web.hub && !blueprintIds.has(web.hub)) {
      issues.push(issue('error', 'broken-ref', `Chain web "${web.id}" names missing hub blueprint "${web.hub}".`, [web.id, web.hub], 'quest-library'));
    }
    for (const edge of web.edges) {
      if (!blueprintIds.has(edge.from) || !blueprintIds.has(edge.to)) {
        issues.push(
          issue(
            'error',
            'broken-ref',
            `Chain web "${web.id}" has a dangling edge ${edge.from} → ${edge.to}.`,
            [web.id, edge.from, edge.to],
            'quest-library',
          ),
        );
      }
    }
  }

  for (const book of catalog.pyoaBooks) {
    const ids = new Set(book.nodes.map((n) => n.id));
    if (book.startId && !ids.has(book.startId)) {
      issues.push(issue('error', 'broken-ref', `PYOA book "${book.id}" start "${book.startId}" is missing.`, [book.id, book.startId], book.source));
    }
    for (const node of book.nodes) {
      for (const exit of node.exits) {
        if (exit.to && !ids.has(exit.to)) {
          issues.push(
            issue(
              'error',
              'broken-ref',
              `PYOA book "${book.id}" node "${node.id}" exits to missing node "${exit.to}".`,
              [book.id, node.id, exit.to],
              book.source,
            ),
          );
        }
      }
    }
    const seen = reachablePyoa(book);
    for (const node of book.nodes) {
      if (!seen.has(node.id)) {
        issues.push(
          issue(
            'warning',
            'unreachable-beat',
            `PYOA book "${book.id}" node "${node.id}" cannot be reached from "${book.startId}".`,
            [book.id, node.id],
            book.source,
          ),
        );
      }
    }
  }

  for (const line of validateQuestLibrary(QUEST_LIBRARY)) {
    issues.push(issue('error', 'library', line, [], 'quest-library'));
  }

  scanBannedMarks(catalog, issues);
  return issues;
}

export function buildValidationReport(catalog: StoryCatalog, issues = validateStoryCatalog(catalog)): ValidationReport {
  return {
    generatedAt: new Date().toISOString(),
    catalogCounts: catalogCounts(catalog),
    errorCount: issues.filter((i) => i.severity === 'error').length,
    warningCount: issues.filter((i) => i.severity === 'warning').length,
    infoCount: issues.filter((i) => i.severity === 'info').length,
    issues,
  };
}

export function validateRepo(repoRoot = REPO_ROOT): { catalog: StoryCatalog; report: ValidationReport } {
  const catalog = loadStoryCatalog(repoRoot);
  return { catalog, report: buildValidationReport(catalog) };
}

/** Test helper: run cycle detection on a tiny synthetic chain. */
export function findQuestCyclesForTest(
  nodes: string[],
  edges: Array<{ from: string; to: string }>,
): string[][] {
  return detectCycles(nodes, edges);
}
