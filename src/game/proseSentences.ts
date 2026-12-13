/**
 * Sentences of story prose. A stop inside an open quote does not end the sentence, nor does a stop
 * followed by a lowercase dialogue tag ("What now?" they asked). Closing quotes stay with their sentence.
 * When straight quotes do not pair up, quote state is ignored rather than swallowing the rest of the beat.
 * Single-quoted speech ('We want a trade. Old bronze chest…') is one unit too; a mark between two letters
 * (Jax's, don't) is an apostrophe, and single quotes count only when their opens and closes pair up.
 */
const SINGLE_MARK = /['\u2018\u2019]/;
const opensSingle = (src: string, i: number) =>
  src[i] !== '\u2019' && (i === 0 || /[\s(\[\u2014\u2013"\u201c]/.test(src[i - 1]!)) && /[^\s'\u2018\u2019]/.test(src[i + 1] ?? ' ');
const closesSingle = (src: string, i: number) =>
  src[i] !== '\u2018' && i > 0 && /\S/.test(src[i - 1]!) && !/[A-Za-z0-9]/.test(src[i + 1] ?? ' ');
export function splitProseSentences(text: string): string[] {
  const src = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!src) return [];
  const straight = (src.match(/"/g) ?? []).length;
  const trackQuotes = straight % 2 === 0;
  let opens = 0;
  let closes = 0;
  for (let k = 0; k < src.length; k++) {
    if (!SINGLE_MARK.test(src[k]!)) continue;
    if (opensSingle(src, k)) opens += 1;
    else if (closesSingle(src, k)) closes += 1;
  }
  const trackSingle = opens > 0 && opens === closes;
  let inSingle = false;
  const single = (k: number) => {
    if (!trackSingle || !SINGLE_MARK.test(src[k]!)) return;
    if (!inSingle && opensSingle(src, k)) inSingle = true;
    else if (inSingle && closesSingle(src, k)) inSingle = false;
  };
  const out: string[] = [];
  let start = 0;
  let inQuote = false;
  let i = 0;
  while (i < src.length) {
    const ch = src[i]!;
    if (trackQuotes && ch === '"') inQuote = !inQuote;
    else if (trackQuotes && ch === '\u201c') inQuote = true;
    else if (trackQuotes && ch === '\u201d') inQuote = false;
    else single(i);
    if (!/[.!?\u2026]/.test(ch)) {
      i += 1;
      continue;
    }
    let j = i + 1;
    while (j < src.length && /[.!?\u2026]/.test(src[j]!)) j += 1;
    while (j < src.length && /["'\u201d\u2019)\]]/.test(src[j]!)) {
      if (trackQuotes && src[j] === '"') inQuote = !inQuote;
      if (src[j] === '\u201d') inQuote = false;
      single(j);
      j += 1;
    }
    const next = src.slice(j).match(/^\s*(\S)/)?.[1];
    const ends = j >= src.length || (src[j] === ' ' && !inQuote && !inSingle && !!next && !/[a-z]/.test(next));
    if (ends) {
      const s = src.slice(start, j).trim();
      if (s) out.push(s);
      start = j;
    }
    i = j;
  }
  const tail = src.slice(start).trim();
  if (tail) out.push(tail);
  return out;
}
