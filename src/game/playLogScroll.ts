/**
 * Play-log scroll after a new turn. The player reads the new prose from its top;
 * Status, Check System and the options sit below and must not pull the view down.
 */
export function scrollPlayLogToNewProse(logEl: HTMLElement | null): void {
  if (!logEl) return;
  const nodes = logEl.querySelectorAll('[data-sgm-new-prose]');
  const newest = nodes[nodes.length - 1] as HTMLElement | undefined;
  if (newest && typeof newest.scrollIntoView === 'function') {
    newest.scrollIntoView({ block: 'start', behavior: 'smooth' });
    return;
  }
  logEl.scrollTo({ top: 0, behavior: 'smooth' });
}
