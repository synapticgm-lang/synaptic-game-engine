# SynapticGM Story Studio

Local developer tool for inspecting authored campaigns, spines, cast, quest blueprints and beats.

It is **read-only** on `src/` and `content/`. Drafts export JSON or TypeScript snippets to copy elsewhere. The studio never overwrites authored story files.

## Commands

```bash
npm run story:validate
npm run story:studio
npm run story:studio:test
```

- `story:validate` prints a plain-English Markdown report. Add `-- --json tools/story-studio/out/validation.json` to also write JSON.
- `story:studio` serves the viewer at `http://127.0.0.1:4177/`.
- No model calls. No network spend.

## Views

1. Overview of catalogue counts
2. Clickable graph of campaign spines, quest chain webs and PYOA books
3. Cast and location cross-reference
4. Test-walk of authored PYOA pages
5. Draft sandbox (browser only)
6. Validation report

UK English UI. Keyboard: `1`–`6` views, `/` search, arrows to move graph focus.
