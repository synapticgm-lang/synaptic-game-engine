/** Combat, exit, and physical deeds do not tick on a look, a panel read, or an ask. */
export function questStepNeedsDeed(description: string): boolean {
  return /^enter\b|\b(?:defeat|kill|slay|warden|boss|exit|register|switch|swap|goblet|distract|proof|survive|study the signs|hear .+ concern|what was taken)\b/i.test(description ?? '');
}

/** The action that actually performs this deed. Ask, look, and Read do not. */
export function deedActionSatisfied(description: string, action: string): boolean {
  const step = description ?? '';
  const act = action ?? '';
  if (/^enter\b/i.test(step)) return /\benter\b|\b(?:go|walk|step|head|climb|pass)\s+(?:in|into|inside|through)\b/i.test(act) && !/\b(?:ask|read|look)\b/i.test(act);
  if (/\b(?:defeat|kill|slay|warden|boss)\b/i.test(step)) return /\b(?:attack|fight|defeat|strike|kill|slay)\b/i.test(act);
  if (/\b(?:exit|register)\b/i.test(step)) return /\b(?:exit|leave|register|travel|go to|walk to)\b/i.test(act);
  if (/\b(?:switch|swap|goblet|distract)\b/i.test(step)) return /\b(?:switch|swap|distract|goblet)\b/i.test(act);
  if (/\bproof\b/i.test(step)) {
    // Handing it over is the deed, even when a question follows. Asking about it is not.
    const done = act.replace(/\b(?:ask|read|look)\b.*$/i, '');
    return /\b(?:bring|deliver|hand|show|proof)\b/i.test(done) || (/\b(?:give|present)\b/i.test(done) && /\b(?:proof|evidence|learned|found)\b/i.test(act));
  }
  if (/\bsurvive\b/i.test(step)) return /\b(?:survive|endure|fight|attack)\b/i.test(act);
  if (/\bstudy the signs\b/i.test(step)) return /\b(?:study|examine|search)\b/i.test(act) && /\b(?:sign|ford|track)/i.test(act);
  if (/\b(?:hear .+ concern|what was taken)\b/i.test(step)) return /\b(?:ask|talk|speak|tell)\b/i.test(act) && !/\blook(?:ed)? back\b/i.test(act);
  return false;
}
