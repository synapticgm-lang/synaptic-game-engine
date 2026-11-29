/**
 * Next click on the New Game modal after the bible card is picked.
 * Completes the wizard as a player would (no bypass).
 *
 * Brief 32 added Character Setup as its own step ("2 · Character / Origin").
 * Quick start fills the fields and starts the game. Begin Journey starts with
 * the current answers. Earlier steps use Continue. Never click the hub's
 * Continue Journey — callers must pass modal innerText only.
 */
export function nextNewGameWizardClick(modalText) {
  const t = String(modalText || '');
  if (!t.trim()) return null;
  const onCharacterSetup = /Character\s*\/\s*Origin|Character Setup/i.test(t);
  if (onCharacterSetup && /\bQuick start\b/i.test(t)) return 'Quick start';
  if (/\bSomeone new this time\b/i.test(t)) return 'Someone new this time';
  if (/\bBegin Journey\b/i.test(t)) return 'Begin Journey';
  // A line that is exactly Continue (wizard next), not Continue Journey on the hub.
  const hasWizardContinue = t.split(/\r?\n/).some((line) => line.replace(/\s+/g, ' ').trim() === 'Continue');
  if (hasWizardContinue) return 'Continue';
  return null;
}
