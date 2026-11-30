# 55 — Every player action has its own outcome; a broken packet fails loudly, never "unchanged"

**Phase:** Root-cause follow-up to briefs 47 and 54 (second opinion, 30 Nov 2026)  
**Depends on:** 54 (`4df81845`, shipped in batch PR #98 `0cacf7a5`)  
**Who does it:** Cursor, in a fresh chat  
**Gate:** gm-turn deploy needs John's yes. John (30 Nov 12:35 UK) approved the design: a broken packet fails loudly in real games with a friendly retry line, and the real fault is logged.

Read `docs/cursor-tasks/00-README.md`, `docs/cursor-tasks/CODING.md`, `docs/cursor-tasks/HISTORY.md` and `docs/cursor-tasks/DUPLICATION.md` first. Their rules apply here and win over anything in this brief.

Method: follow CODING.md (house rules for Cursor, root cause first, test first, verify before "done", one source and no duplication). Check DUPLICATION.md for the copies this brief removes.

## Goal

A real player action can no longer end up as `unchanged` by accident. Each verb has its own outcome branch, checked by the type checker. A chip can't be built without target ids that exist in state. When the engine still produces a packet it can't honestly narrate, the turn stops before any writer call: the player sees one friendly retry line, and the real fault is logged.

## Background

- **Brief 47** put action ids on the packet. Its 5/5 tests passed, but #97 failed live: `resolveOutcome` fell through to `return 'unchanged'` for `chose` and `acted`, and `formatWriterFacingEvent` told the writer `Committed facts did not change this turn — say that honestly in new words`. The writer obeyed ("Nothing changed at Ortleholt Road. Vessa stayed silent.").
- **Batch #98** (30 Nov) shipped 54 and passed LitRPG live, but the RPG live game still failed honour and quality. Play log (fixture source, alongside the #97 tapes): `C:\Users\littl\synapticgm-work\scripts\ai-player-browser\runs\2026-11-30T12-43-39\play-log.md` (seed 746289527, salt-road-heist). Person-read FAIL, 3 turns: T1 Quick start is a no-op (“Vessa … said nothing at all”) with a missing noun (“turned the small wooden over”); T2 has “arms folded,.”; T3 Get bearings says “Nothing had moved. Nothing was missing.” Do not revert #98; these are the faults this brief and 56 target. The same run also ended early (opening journal treated as the main quest) — that engine bug is a must-fail-first fixture in brief 56, not work for this brief.
- **Brief 54** (`4df81845`) patched the two verbs we saw:
  - It added `'chose'` to `EventOutcome` and one `if (verb === 'chose') return 'chose'`.
  - It bound the place-bound open-step chip to `INTENT_LOOK_AROUND` plus `place:<id>`, falling back to the old `quest:open-step:act` when there is no place.
- **What 54 left in place:**
  - `verbFromActionId` still returns a loose `string`, with `'acted'` as its default (`completedEventPacket.ts` around lines 363–512).
  - `resolveOutcome` still ends in `return 'unchanged'` (around line 1144).
  - The "facts did not change" instruction is still in `formatWriterFacingEvent` (around line 1680).
  - So the next verb nobody listed fails the same way. A string-matched branch list grown one live failure at a time is exactly the pattern HISTORY H2 warns about.
- **The open-step fallback.** 54's chip still uses `quest:open-step:act` with no place when the objective has no `placeId`. That chip has no real target.

**Previous attempts:** HISTORY H2 (phrase or verb lists beside ids), H5 (fallback or canned text), H6 (hidden retries), H7 (the honest Try again on page 1), and briefs 47 and 54. The approach that must not be repeated is adding one more `if (verb === '...')` and trusting the default for the rest. This brief deletes the default. Your PR must say how this differs from 47 and 54.

## What to build

1. **One typed verb union.**
   - `verbFromActionId` returns a closed union type (for example `EngineVerb`), not `string`.
   - Unknown action kinds are not `'acted'`. They make the action invalid (see 3).
   - Keep the union in `completedEventPacket.ts`, next to `EventOutcome`. Don't add a second verb module.
2. **Exhaustive outcome.**
   - `resolveOutcome` becomes a `switch` on that union, with a `never` check and no `default` and no trailing `return 'unchanged'`.
   - Adding a verb without a branch must fail `npm run typecheck`.
   - `unchanged` survives only for a verb whose honest result is no change: an explicit wait. Even then, name it for what happened (`waited` already exists) rather than `unchanged`, if nothing else needs it.
3. **Chips need real targets.**
   - The chip / affordance builder in `sceneAffordances.ts` can't build a story chip unless its action id resolves through `verbFromActionId` to a real verb, and every target id it carries exists in the current state.
   - Delete 54's `quest:open-step:act` fallback. An open step with no place either carries the real target it refers to or isn't offered. The count stays exact through the existing single 4/4/3 function (brief 13), which picks from the remaining real chips. Don't add filler chips.
4. **Delete the "say nothing changed" instruction.** Remove the `Committed facts did not change this turn — say that honestly…` line from `formatWriterFacingEvent`, along with any other writer-facing text that tells the writer a real pick did nothing. Prove it's gone with `rg` (HISTORY rule 5).
5. **A broken packet fails loudly.**
   - Before the writer request is built (the `resolveTurn` writer-request stage), the packet is checked with typed checks, never prose matching:
     - the committed action id is present;
     - the verb is in the union;
     - every target id exists in state;
     - the outcome isn't a no-op for a real pick.
   - If a check fails:
     - Don't call the writer.
     - Don't paint any AI or canned page.
     - Show the existing retry UI with the message `Sorry, something backfired — try again`.
     - Log the fault as a typed writer issue `packet-invariant`, recording which check failed, the action id and the turn.
   - The retry message must be one exported constant next to the existing `STORYTELLER_RETRY_MESSAGE` in `openingWriterNotes.ts`, reusing the same retry surface. Don't create a second retry component.
   - Log through the existing writer-issue path (`WriterRawIssue` in `openRouterChat.ts`, and the issue logging `resolveTurn.ts` already does). Don't add a new table.
   - The check runs the same way in the runner, dev and production, with no environment switch and no silent fallback. It is not a retry: the player decides whether to try again.

## Duplication to remove

- `verbFromActionId`'s string default and `resolveOutcome`'s trailing `return 'unchanged'`.
- 54's `quest:open-step:act` fallback in `sceneAffordances.ts`.
- The "facts did not change" writer line.

Don't add a second outcome helper, a second packet, a second retry component, or a validator that duplicates checks the type system now makes.

## Files you may read

- src/game/completedEventPacket.ts (`EventOutcome`, `verbFromActionId`, `resolveOutcome`, `formatWriterFacingEvent`)
- src/game/sceneAffordances.ts (the chip / affordance builder and the open-step chip)
- src/game/resolveTurn.ts (only the writer-request stage and where it already handles writer issues and `STORYTELLER_RETRY_MESSAGE`)
- src/game/openingWriterNotes.ts (`STORYTELLER_RETRY_MESSAGE`)
- src/game/openRouterChat.ts (`WriterRawIssue` only)
- src/game/playtest54LivePacketNotUnchanged.test.ts and src/game/playtest47HonourPickedAction.test.ts (don't weaken them)
- the 4/4/3 function from brief 13 (search for it by symbol; don't change it)

Open nothing else. If you need another file, stop and name it and why.

## Files you may change

- src/game/completedEventPacket.ts
- src/game/sceneAffordances.ts
- src/game/resolveTurn.ts (writer-request stage only: the packet check and the retry and log hand-off)
- src/game/openingWriterNotes.ts (one new exported constant only)
- src/game/openRouterChat.ts (add `packet-invariant` to `WriterRawIssue` only)
- one new test file, `src/game/playtest55ExhaustiveOutcomes.test.ts`, plus edits to the two existing playtest files only if their expectations name the deleted `unchanged` line
- edge twins only via `npm run sync:gm-edge`

Nothing else, and no new files except those listed.

## Edge twins

`completedEventPacket.ts` and `openRouterChat.ts` have twins in `supabase/functions/_shared/gm/`. Run `npm run sync:gm-edge` and commit the regenerated twins. Never hand-edit a twin. The PR must then say "gm-turn deploy needed — John's yes required", and `npm run check:gm-turn` must pass.

## Acceptance criteria

Fail the packet, not the wording. No word lists or regex scrubs.

- **Typecheck proves exhaustiveness.** The PR shows (in the body, not committed) that deleting one `case` from `resolveOutcome` makes `npm run typecheck` fail on that file.
- **No real pick is `unchanged`.** The new test builds the live writer packet through `resolveTurn` (with the existing `callGm` test double, no paid call) for one chip of every verb the union holds, in all three modes. It asserts that `resolveOutcome` is never `unchanged` for a real pick and that the writer-facing text never tells the writer the pick did nothing.
- **Chips need real targets.** For every chip offered on the #97 LitRPG and RPG tapes (54's fixtures) and on the #98 RPG play log (`runs\2026-11-30T12-43-39\play-log.md`: Quick start, Pursue Vessa, Call on Vessa / Get bearings, travel), the action id resolves to a union verb and every target id exists in state. An open step with no place is not offered as `quest:open-step:act`.
- **A broken packet fails loudly.** A test builds a deliberately broken packet (for example a target id removed from state). The writer double records zero calls, the turn shows `Sorry, something backfired — try again` through the existing retry surface, and one `packet-invariant` issue is logged naming the failed check.
- `rg "did not change this turn"` over `src/` and `supabase/` returns nothing.
- Brief 47's and 54's tests still pass. Option counts stay exactly 4 LitRPG / 4 RPG / 3 tabletop on judged story turns.

## How to verify

- Sanity only, not proof: `npm run typecheck`, `npm run lint`, `npm run check:gm-edge` ("edge copies match"), `npm run check:gm-turn`, and `npx vitest run src/game/playtest55ExhaustiveOutcomes.test.ts src/game/playtest54LivePacketNotUnchanged.test.ts src/game/playtest47HonourPickedAction.test.ts`.
- Real check (Synapticgm or John, after review and the gm-turn deploy; Cursor doesn't run it): a person-read live game on www.synapticgm.com in all three modes.
  - Quick start, Get bearings and an Ask must each show a beat that does what was picked.
  - No bubble may say nothing happened after a real pick.
  - If `Sorry, something backfired — try again` appears, the live report must name the logged `packet-invariant` check for that turn.
  - Count 4/4/3.

## Forbidden

- Keeping any `default` or trailing return that turns an unknown verb or a real pick into `unchanged` or `acted`.
- Adding a regex or word list over prose or chip labels, a canned cover page, an AI-written apology page, a hidden retry, or a second retry component (H2, H5, H6, H7).
- Running any script, autoplay or live drive that calls a model, or putting an OpenRouter key in the repo.
- Never touch `C:\Users\littl\OneDrive\Documents\synapticgm\game\project`. Never print secrets. No Cursor cloud agents. No Fireworks or Gemini.

## Suggested model

Top model to plan (3–6 lines naming the union, the switch, the chip check and the retry hand-off). Auto to edit. Don't switch into plan mode or end after writing a plan; implement in this same session.

## Branch and PR

Work on the runner's local batch branch (`local/runner-batch`). One PR for this brief only. Every commit subject starts with `[55] `. Tick this brief's checklist box in `docs/cursor-tasks/00-README.md` in the same commits. Don't merge, don't deploy, don't `git push`, and don't run `gh` write commands from this Cursor session. The runner, not this session, ships the batch and may deploy gm-turn under John's standing yes.

Write the PR body you would have used to `C:\Users\littl\synapticgm-run-logs\55-pr-body.md`. It should cover:
- how this differs from 47 and 54
- duplication removed
- root cause
- files changed
- the typecheck-fails-on-a-missing-case proof
- sanity results
- what the live check should look at
- `gm-turn deploy needed`

Leave the tree clean. Your very last line must be exactly one of: `STATUS: DONE <commit sha(s)>` | `STATUS: SKIPPED <reason>` | `STATUS: STOP <reason>`.
