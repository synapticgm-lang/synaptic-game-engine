import { textHasBannedMark } from './bannedMarks';
import type { DraftBeat, DraftQuest, DraftRecord, StoryCatalog, StudioIssue } from './types';

function issue(message: string, ids: string[]): StudioIssue {
  return { severity: 'error', rule: 'draft', message, ids };
}

export function validateDraft(record: DraftRecord, catalog: StoryCatalog): StudioIssue[] {
  const issues: StudioIssue[] = [];
  const bibleIds = new Set(catalog.campaigns.map((c) => c.id));
  const npcIds = new Set(catalog.npcs.map((n) => n.id));

  if (record.kind === 'beat') {
    const draft = record.draft;
    if (!draft.id.trim()) issues.push(issue('Draft beat needs an id.', []));
    if (!draft.title.trim()) issues.push(issue('Draft beat needs a title.', [draft.id]));
    if (!bibleIds.has(draft.bibleId)) issues.push(issue(`Draft beat names unknown campaign "${draft.bibleId}".`, [draft.id]));
    if (!draft.page1.trim()) issues.push(issue('Draft beat needs page-one text.', [draft.id]));
    for (const npcId of draft.castNpcIds) {
      if (!npcIds.has(npcId)) issues.push(issue(`Draft beat cast id "${npcId}" is not on the catalogue.`, [draft.id, npcId]));
    }
    const blob = `${draft.title}\n${draft.location}\n${draft.page1}\n${draft.beats.join('\n')}`;
    if (textHasBannedMark(blob)) issues.push(issue('Draft beat contains a banned tabletop trademark.', [draft.id]));
  } else {
    const draft = record.draft;
    if (!draft.id.trim()) issues.push(issue('Draft quest needs an id.', []));
    if (!draft.title.trim()) issues.push(issue('Draft quest needs a title.', [draft.id]));
    if (!bibleIds.has(draft.bibleId)) issues.push(issue(`Draft quest names unknown campaign "${draft.bibleId}".`, [draft.id]));
    if (!draft.objectives.length) issues.push(issue('Draft quest needs at least one objective.', [draft.id]));
    if (draft.giver) {
      const bibleNpcs = catalog.npcs.filter((n) => n.bibleId === draft.bibleId);
      const needle = draft.giver.trim().toLowerCase();
      const hit = bibleNpcs.some(
        (npc) =>
          npc.id.toLowerCase() === needle
          || npc.name.toLowerCase() === needle
          || npc.aliases.some((alias) => alias.toLowerCase() === needle),
      );
      if (!hit) issues.push(issue(`Draft quest giver "${draft.giver}" is not on the ${draft.bibleId} cast list.`, [draft.id]));
    }
    const blob = `${draft.title}\n${draft.description}\n${draft.objectives.join('\n')}\n${draft.rewards}\n${draft.giver ?? ''}\n${draft.handIn ?? ''}`;
    if (textHasBannedMark(blob)) issues.push(issue('Draft quest contains a banned tabletop trademark.', [draft.id]));
  }
  return issues;
}

function tsString(value: string): string {
  return JSON.stringify(value);
}

export function serialiseDraftJson(record: DraftRecord): string {
  return `${JSON.stringify(record, null, 2)}\n`;
}

export function serialiseDraftTypescript(record: DraftRecord): string {
  if (record.kind === 'beat') {
    const d: DraftBeat = record.draft;
    return [
      'export const draftOpeningBeat = {',
      `  id: ${tsString(d.id)},`,
      `  title: ${tsString(d.title)},`,
      `  bibleId: ${tsString(d.bibleId)},`,
      `  location: ${tsString(d.location)},`,
      `  page1: ${tsString(d.page1)},`,
      `  beats: ${JSON.stringify(d.beats)},`,
      `  castNpcIds: ${JSON.stringify(d.castNpcIds)},`,
      '} as const;',
      '',
    ].join('\n');
  }
  const d: DraftQuest = record.draft;
  return [
    'export const draftStarterQuest = {',
    `  id: ${tsString(d.id)},`,
    `  title: ${tsString(d.title)},`,
    `  bibleId: ${tsString(d.bibleId)},`,
    `  description: ${tsString(d.description)},`,
    `  objectives: ${JSON.stringify(d.objectives)},`,
    `  rewards: ${tsString(d.rewards)},`,
    d.giver ? `  giver: ${tsString(d.giver)},` : '',
    d.handIn ? `  handIn: ${tsString(d.handIn)},` : '',
    '} as const;',
    '',
  ].filter((line) => line !== '').join('\n');
}

export function exportDraft(record: DraftRecord, catalog: StoryCatalog): {
  ok: boolean;
  issues: StudioIssue[];
  json: string;
  typescript: string;
} {
  const issues = validateDraft(record, catalog);
  return {
    ok: issues.length === 0,
    issues,
    json: serialiseDraftJson(record),
    typescript: serialiseDraftTypescript(record),
  };
}
