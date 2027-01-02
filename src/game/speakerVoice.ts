/**
 * Whose voice a spoken line is in. A person here speaks as themselves, to the player: they do not call
 * themselves by name, hand the player their own trade, or say the player's words as their own.
 */
import { escRe } from './engineFactPatterns';
import { splitProseSentences } from './proseSentences';

/** What a stranger is called. An innkeep says "traveler" to the player, and so does a traveler. */
const CALLS_ANYONE = /^(?:travell?er|stranger|friend|adventurer|wanderer|newcomer|visitor|folk|companion|passer-?by)$/;
const NAMES_SELF = /\b(?:I['’]?m|I am|my name|name['’]?s|call(?:ed|s)? me|it['’]?s me|this is|known as)\b/i;
const ASKS_NAME = /\b(?:who (?:are|is) (?:you|he|she|they)|names?|introduce)\b/i;
const FIRST_PERSON = new Set(['i', 'me', 'my', 'mine', 'we', 'us', 'our']);
const SMALL_WORDS = new Set('the and but for not you your are was were have has had will would can could what who how that this with from about into when where there here she they him her them his its did does done'.split(' '));
/** The words shared from here on make up a statement of its own, not a stock phrase. */
const ECHO_WORDS = 5;

const wordsOf = (text: string): string[] => (text ?? '').toLowerCase().replace(/[‘’]/g, "'")
  .replace(/\bi'm\b/g, 'i am').replace(/'ll\b/g, ' will').replace(/'ve\b/g, ' have').replace(/'re\b/g, ' are').replace(/n't\b/g, ' not')
  .match(/[\p{L}\p{N}]+/gu) ?? [];

/** Calls the listener by the speaker's own name or trade, or says that trade is the listener's. */
function talksToSelf(sentence: string, own: readonly string[], action: string): boolean {
  if (NAMES_SELF.test(sentence) || ASKS_NAME.test(action)) return false;
  const asks = /\?["'”’]?$/.test(sentence);
  return own.some((label) => {
    const w = escRe(label);
    // "I, Nessa Tew, swear it" is the speaker standing beside their own name.
    const called = sentence.match(new RegExp(`(?<!\\b(?:I|me|myself)),\\s*${w}\\s*(?:([,;:])|[.!?]|$)`, 'i'));
    // Between two commas it may be one of a list, unless the sentence is said to somebody.
    if (called) return !called[1] || asks || /\byou/i.test(sentence);
    if (asks && new RegExp(`^${w},\\s+(?!and\\b)`, 'i').test(sentence)) return true;
    return !asks && !wordsOf(action).includes(label) && !/\b(?:too|also|as well|like me|same as)\b/i.test(sentence)
      && new RegExp(`\\b(?:yours is|you are|you['’]re)\\s+(?:an?|the)\\s+${w}\\b`, 'i').test(sentence);
  });
}

/** Says a run of the player's own words as "I", or as "my offer". Asking them back, or answering to them, is a reply. */
function saysPlayersWords(sentences: readonly string[], action: string): boolean {
  const acted = ` ${wordsOf(action).join(' ')} `;
  const claims = sentences.some((s) => /\bmy (?:last |only |best |final )?(?:offer|terms|price|bargain|deal)\b/i.test(s));
  return sentences.some((sentence) => {
    if (sentence.includes('?')) return false;
    const said = wordsOf(sentence);
    return said.some((_w, at) => {
      let end = at;
      while (end < said.length && acted.includes(` ${said.slice(at, end + 1).join(' ')} `)) end += 1;
      const run = said.slice(at, end);
      return run.length >= ECHO_WORDS
        && run.filter((w) => w.length > 2 && !SMALL_WORDS.has(w)).length >= 2
        && (claims || run.some((w) => FIRST_PERSON.has(w)));
    });
  });
}

/** `labels` are the speaker's own name and trade. `action` is what the player said or did this turn. */
export function speaksAsPlayer(words: string, labels: readonly string[], action: string): boolean {
  const own = labels.filter((label) => label.length >= 3 && !CALLS_ANYONE.test(label));
  const sentences = splitProseSentences(words);
  return sentences.some((sentence) => talksToSelf(sentence, own, action)) || saysPlayersWords(sentences, action);
}
