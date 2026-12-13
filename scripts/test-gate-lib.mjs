/**
 * Pure helpers for npm run test:gate.
 * List entries: { id, class: 'L'|'R'|'P'|'F'|'B', reason }.
 * Hard classes L/R/P/B must keep failing until dropped from the list.
 * Class F = flake (CLI re-runs once before evaluate).
 */

export const FAKE_FAIL_ID = '__sgm_gate_fake_fail__';
export const TS_ERROR_CEILING = 660;

export function normalizeTestId(id) {
  return String(id ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 85-list titles are often truncated; match equal or either side as prefix. */
export function idsMatch(a, b) {
  const x = normalizeTestId(a);
  const y = normalizeTestId(b);
  if (!x || !y) return false;
  return x === y || x.startsWith(y) || y.startsWith(x);
}

export function loadKnownFailing(raw) {
  const list = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (!Array.isArray(list)) throw new Error('known-failing.json must be an array');
  return list.map((e) => ({
    id: String(e.id ?? ''),
    class: String(e.class ?? ''),
    reason: String(e.reason ?? ''),
  }));
}

export function findListed(failedId, listed) {
  return listed.find((e) => idsMatch(e.id, failedId)) ?? null;
}

export function countTsErrors(typecheckText) {
  const text = String(typecheckText ?? '');
  const re = /error TS\d+/g;
  let n = 0;
  while (re.exec(text)) n += 1;
  return n;
}

/**
 * @param {{ failedIds: string[], listed: ReturnType<typeof loadKnownFailing>, typecheckErrorCount: number, fakeFail?: boolean }} args
 */
export function evaluateGate({ failedIds, listed, typecheckErrorCount, fakeFail = false }) {
  const failed = [...(failedIds ?? [])];
  if (fakeFail) failed.push(FAKE_FAIL_ID);

  const unexpectedFails = [];
  for (const id of failed) {
    if (id === FAKE_FAIL_ID) {
      unexpectedFails.push(id);
      continue;
    }
    if (!findListed(id, listed)) unexpectedFails.push(id);
  }

  const dropCandidates = [];
  for (const entry of listed) {
    if (entry.class === 'F') continue; // flakes may pass; do not force-fail to drop
    const stillFailing = failed.some((id) => idsMatch(id, entry.id));
    if (!stillFailing) dropCandidates.push(entry);
  }

  const reasons = [];
  if (unexpectedFails.length) {
    reasons.push(`${unexpectedFails.length} unexpected failing test(s)`);
  }
  if (dropCandidates.length) {
    reasons.push(`${dropCandidates.length} listed hard fail(s) now passing — drop from known-failing.json`);
  }
  if (typecheckErrorCount > TS_ERROR_CEILING) {
    reasons.push(`typecheck error TS count ${typecheckErrorCount} > ${TS_ERROR_CEILING}`);
  }
  if (fakeFail) reasons.push('SGM_GATE_FAKE_FAIL set');

  return {
    ok: reasons.length === 0,
    reasons,
    unexpectedFails,
    dropCandidates,
    flakeCandidates: listed.filter((e) => e.class === 'F'),
    typecheckErrorCount,
  };
}
