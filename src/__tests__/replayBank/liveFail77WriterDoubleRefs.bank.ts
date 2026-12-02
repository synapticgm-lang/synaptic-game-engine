/**
 * Brief 77 fault E — the walk's writer double binds refs its reply never names.
 * Default walk, LitRPG 56000 T27 Wait at Lowmarket (no move): `minimalTokenProseFromPacket` declared the
 * first six REF ENUM rows (every place as `use:"place"`) while its one line names only HERE, so factGate
 * faulted `place:cathedral-close` ("move while the beat says no move"), the repair could not fix a sentence
 * that never named it, and the turn ended on Try again (`storyteller-retry-after-pick`).
 * A writer binds the rows its lines name; the packet's own shape shows only the HERE ref.
 */
import { describe, expect, it } from 'vitest';
import { TOKEN_USES } from '../../game/writerContract';
import { minimalTokenProseFromPacket } from './writerQueue';

const T27_REF_ENUM = [
  'ACTION ID: INTENT_WAIT',
  'Outcome: waited.',
  'TARGET IDS: place:Lowmarket',
  'REF ENUM (id must be one of these; names in lines.text only as @tN — code paints the display):',
  't1  place:cathedral-close  place  "Cathedral Close"',
  't2  place:west-wall  place  "West Wall"',
  't3  place:the-weighing-cup  place  "The Weighing Cup"',
  't4  place:cathedral-undercroft  place  "Cathedral Undercroft"',
  't5  here  place  "Lowmarket"',
  't6  kit:the-clothes-you-had-on-when-the-light-to  kit  "clothes"',
].join('\n');

describe('brief 77 fault E — writer double refs', () => {
  it('must-fail-first: every ref the double binds is named in its lines with a contract use', () => {
    const reply = JSON.parse(minimalTokenProseFromPacket(T27_REF_ENUM)) as {
      refs: { tok: string; id: string; use: string }[];
      lines: { text: string }[];
    };
    const named = reply.lines.map((l) => l.text).join(' ');
    expect(reply.refs.map((r) => r.id)).toContain('here');
    for (const ref of reply.refs) {
      expect(named, `${ref.tok} ${ref.id}`).toContain(`@${ref.tok}`);
      expect(TOKEN_USES as readonly string[]).toContain(ref.use);
    }
  });
});
