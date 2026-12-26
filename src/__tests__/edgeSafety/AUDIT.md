# gm-turn edge parity, boot-safety and upsert audit

Read-only report for the suite in `src/__tests__/edgeSafety/`. No generated twin under `supabase/functions/_shared/gm/` was edited. No deploy was run.

Checked on 23 December 2026 (UK time) against this branch.

## What was run

| Command | Result |
|---|---|
| `npm run check:gm-edge` | Exit 0. Printed `edge copies match`. Six reachable hand-stub notes (`travelJourney`, `settlementQuestCards`, `openingEstablishment`, `placeNames`, `skillGates`, `litrpgSystemWindow`). No `differs`, `missing` or `orphan` lines. |
| `npm run check:gm-turn` | Exit 0. Printed `gm-turn entry: no missing identifiers`. This gate only fails on diagnostics in `supabase/functions/gm-turn/index.ts`. |
| `npx vitest run src/__tests__/edgeSafety/` | 14 tests, 0 failures. |
| `deno check --no-lock supabase/functions/gm-turn/index.ts` | Exit 1. 49 errors in imported shared modules. None of those diagnostics sit in `gm-turn/index.ts`, so `check:gm-turn` stays green. |
| `npm run test:gate` | Exit 1. Vitest: 4691 tests, 4543 passed, 139 listed failures. Typecheck TS count 646 (ceiling 660). No unexpected failures from this suite. Gate failed because 5 listed hard fails were treated as now passing (drop candidates in `openingRite` / `playtestOpen9PaceProse`). Those files were not edited here. Alone, two of the five still fail, so the list was left unchanged. |

`_shared/gm/` currently holds 146 files, of which 16 are hand-authored edge stubs (header marked as an edge stub). Generated copies are compared by `check:gm-edge`; stubs are the edge source of truth and are not byte-matched to `src/`.

## Twin parity

`check:gm-edge` is the owner of twin drift. The new tests spawn that script and also walk `_shared/gm/` to confirm every non-stub file still maps to a `src/` twin (`src/game/…`, or the alias sources `campaignBibleTypes.ts`, `filterLogic.ts`, `worldOutlines.ts`, and `data/*.json`). Hand stubs and `README.md` are skipped, matching the generator.

Do not hand-edit `_shared/gm/`. If a twin drifts, change `src/` and run `npm run sync:gm-edge`.

## Boot-safety and import hygiene

Static scan of `supabase/functions/gm-turn/` and `supabase/functions/_shared/`:

- No Node-only imports (`fs`, `path`, `node:…`, and the other listed builtins).
- No unguarded `process` at module top level.
- No `window` / `document` / `localStorage` access executed at module top level. `accessibility.ts` uses `window` and `document` only inside functions (call-time). That is safe for Deno boot; a full `deno check` still complains because the edge lib has no DOM.
- Relative runtime imports use `.ts`. JSON imports use `with { type: 'json' }`. Runtime relative paths resolve on disk.
- No `sk-or-v1-…` keys, Google `AIza…` keys, `NEXT_PUBLIC_` prefixes, or hardcoded provider / service-role assignments in edge TypeScript. README placeholders were left unread by the secret scan.

Existing guard `src/game/edgeBootImports.test.ts` still covers missing named exports (the 2026-09 travelJourney `BOOT_ERROR` class). This suite does not replace that test.

## Latent risks (not boot failures today)

1. **Type-query gaps.** Deno erases `import('…').Type` at runtime, so these do not cause `BOOT_ERROR`. A full `deno check` of gm-turn still fails:
   - `campaignBibleTypes.ts` still has `import('@/game/types')` (the generator rewrites `from '@/…'`, not this type-query form).
   - `types.ts` type-queries client-only modules that are not copied to the edge: `arcDirector`, `campaignContract`, `craftBookCompiler`, `craftKeepers`, `gmVoiceProfile`, `replayHash`, `runManifest`, `sealedManifest`.
2. **Full-graph `deno check` is red (49 errors)** in shared modules (`sceneFacts`, `socialSkills`, `worldMapAuthority`, `accessibility`, missing type-query targets, and others). `check:gm-turn` deliberately ignores those. A future missing export in `index.ts` is still caught.
3. **Sixteen hand stubs** remain (DUPLICATION.md D4). They are a second implementation. A stub that lacks an export a newly synced module imports is still a `BOOT_ERROR` risk; `edgeBootImports.test.ts` is the guard.
4. **Live capture and PYOA.** Other-player capture defaults off: client `PLAYER_CAPTURE_ENABLED` is `false`; edge `PLAYER_CAPTURE_ENABLED` unset means founders / staff / test only; `profiles.training_capture_opt_in` defaults to `false`; anonymous callers are never captured. Training **admission** rejects PYOA (`trainingImportDecision`, reason `PYOA is not a training mode`). Live `gm-turn` capture does **not** skip `engineMode === 'pyoa'` at insert. A founder / staff / test PYOA call can still write a `gm_turn_captures` row. Admission later refuses that row for training. Brief 36 asked that PYOA never be captured; that insert-time skip is not in the current edge code.
5. **`game_sessions` uniqueness** depends on the unique index `game_sessions_save_id_key`. The migration file is in the repo; the migration comment says the live index is applied separately. The client upsert uses `{ onConflict: 'save_id' }`. Without the live unique index, Postgres cannot enforce that conflict target.

## Upsert and capture checks

- `src/game/cloudSync.ts` upserts `game_sessions` with `{ onConflict: 'save_id' }` and does not insert into that table.
- Migration `024_game_sessions_save_id_unique.sql` declares the unique index on `save_id`.
- Capture defaults and the PYOA admission reject are asserted in `upsertSafety.test.ts`.

## Pre-deploy checklist for gm-turn

Do not deploy from this PR. A gm-turn deploy needs John's yes.

1. `npm run check:gm-edge` prints `edge copies match`.
2. `npm run check:gm-turn` prints `gm-turn entry: no missing identifiers`.
3. `npx vitest run src/__tests__/edgeSafety/ src/game/edgeBootImports.test.ts` is green.
4. Twins changed only through `npm run sync:gm-edge`, never by hand.
5. No secret values in the function tree; provider keys stay in Supabase secrets.
6. After a deploy John has approved: confirm the function boots (no 503 `BOOT_ERROR`). OPTIONS / a refused empty POST is enough to prove boot; this suite does not call the live function.
7. If `game_sessions` duplicates return, confirm the live unique index on `save_id` exists before changing client upsert code.

## Out of scope

This suite does not play a live game, does not spend OpenRouter credit, and does not judge prose. Live prose still needs a person to read the turns.
