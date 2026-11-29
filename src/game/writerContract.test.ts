import { describe, expect, it } from 'vitest';
import { TOKEN_USES as WIRE_TOKEN_USES, LINE_FNS as WIRE_LINE_FNS } from './tokenBeatSchema';
import {
  LINE_FNS,
  OPENING_PAGE_JSON_SCHEMA,
  proseBreaksWriterContract,
  TOKEN_USES,
  tokenProseJsonSchema,
  validateWriterOutput,
  writerJsonSchema,
  writerPlainInstructions,
  writerToolCall,
} from './writerContract';

describe('writerContract (brief 28)', () => {
  it('keeps TOKEN_USES / LINE_FNS as one source shared with the wire schema', () => {
    expect(WIRE_TOKEN_USES).toEqual(TOKEN_USES);
    expect(WIRE_LINE_FNS).toEqual(LINE_FNS);
  });

  it('exposes one JSON schema per kind with no XML in plain or tool renderings', () => {
    expect(writerJsonSchema('opening_page')).toBe(OPENING_PAGE_JSON_SCHEMA);
    expect(writerJsonSchema('opening_page').required).toEqual(['prose', 'options', 'journalTitle']);

    const token = writerJsonSchema('token_prose', [{ tok: 't1', id: 'npc:mira' }]);
    expect(token.required).toEqual(['refs', 'lines']);
    expect(JSON.stringify(token)).not.toMatch(/<[a-z]/i);

    const plainOpen = writerPlainInstructions('opening_page');
    const plainTok = writerPlainInstructions('token_prose');
    expect(plainOpen).toMatch(/WRITER OUTPUT CONTRACT/);
    expect(plainTok).toMatch(/WRITER OUTPUT CONTRACT/);
    expect(plainOpen + plainTok).not.toMatch(/<(?:system|item-gain|dungeon-load|hex-move|map-floor-change|panel)\b/i);
    expect(plainOpen).toMatch(/Never emit XML/);

    const tool = writerToolCall('token_prose', [{ tok: 't1', id: 'npc:mira' }]);
    expect(tool.type).toBe('function');
    expect(tool.function.name).toBe('token_prose');
    expect(tool.function.parameters).toEqual(token);
    expect(tool.function.description).not.toMatch(/</);
  });

  it('token schema locks declared ref toks when enum refs are supplied', () => {
    const schema = tokenProseJsonSchema([
      { tok: 't1', id: 'npc:mira' },
      { tok: 't2', id: 'place:inn' },
    ]) as {
      properties: {
        lines: { items: { properties: { speaker_tok: { anyOf: Array<{ enum?: string[] }> } } } };
      };
    };
    const speaker = schema.properties.lines.items.properties.speaker_tok;
    expect(speaker.anyOf[0].enum).toEqual(['t1', 't2']);
  });

  it('validator accepts clean opening JSON and rejects tag / schema leaks without stripping', () => {
    const good = validateWriterOutput(
      JSON.stringify({
        prose: 'The ash trail is already named. Mira waits by the crate.',
        options: [{ actionId: 'opening:accept', label: 'Walk with Mira' }],
        journalTitle: 'Ash Trail',
      }),
      'opening_page'
    );
    expect(good.ok).toBe(true);
    expect(good.prose).toContain('ash trail');

    const tagged = validateWriterOutput(
      JSON.stringify({
        prose: 'Welcome. <system>Registered.</system>',
        options: ['Look around'],
        journalTitle: 'Arrival',
      }),
      'opening_page'
    );
    expect(tagged.ok).toBe(false);
    expect(tagged.issues).toContain('prose-contract-break');
    // No strip: the raw prose is not rewritten into [ SYSTEM ].
    expect(tagged.prose).toBeUndefined();

    expect(proseBreaksWriterContract('Mira says the options: walk or stay.')).toBe(false);
    expect(proseBreaksWriterContract('options: ["Walk with Mira"]')).toBe(true);
    expect(proseBreaksWriterContract('The loft sits by the <ward stones.')).toBe(true);
    expect(proseBreaksWriterContract('A sign says 3 < 5 and the count is honest.')).toBe(false);
  });

  it('validator accepts clean token JSON and rejects line text that carries tags', () => {
    const good = validateWriterOutput(
      JSON.stringify({
        refs: [{ tok: 't1', id: 'npc:mira', use: 'speaker' }],
        lines: [{ fn: 'speech', text: 'Mira nods once.', speaker_tok: 't1' }],
        proposals: [
          { title: 'Fetch the key', summary: 'Bring the cellar key back.', techLevel: 0, strategy: 'recover' },
        ],
      }),
      'token_prose'
    );
    expect(good.ok).toBe(true);
    expect(good.prose).toContain('Mira nods');
    expect(good.proposals).toEqual([
      { title: 'Fetch the key', summary: 'Bring the cellar key back.', techLevel: 0, kind: 'side', strategy: 'recover' },
    ]);

    const tokenSchema = writerJsonSchema('token_prose') as { properties: { proposals?: unknown } };
    expect(tokenSchema.properties.proposals).toBeTruthy();

    const bad = validateWriterOutput(
      JSON.stringify({
        refs: [],
        lines: [{ fn: 'action', text: 'You gain a shard. <item-gain name="Shard" />', speaker_tok: null }],
      }),
      'token_prose'
    );
    expect(bad.ok).toBe(false);
    expect(bad.issues).toContain('prose-contract-break');
  });
});
