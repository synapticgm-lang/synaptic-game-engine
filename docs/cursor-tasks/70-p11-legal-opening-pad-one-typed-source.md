# 70 — The opening pad has one typed source of legal ids (Search included), is stamped at the committed turn, and Try again re-sends the real click

**Phase:** Root-cause follow-up to the batch #100 live FAIL (all modes, 1 Dec 2026) and the 1 Dec Opus 5.5 diagnosis (`C:\Users\littl\synapticgm-run-logs\` / box `/workspace/synapticgm-or-2026-12-01/response.md`, spot-checked by Synapticgm against origin/main and HEAD; the corrections are in this brief)  
**Depends on:** `local/runner-batch` HEAD `503a6f99` (has 65, the contract-valid writer double `2338ef2e`, and 66's `cf3036f6` padTurn stamp and `3d8377b0` verbatim stored-pad display). It does **not** build on 63's restamp, 66's journey code, 67 or 69.  
**Supersedes:** nothing. Do not implement 64. Do not revive 61.  
**Who does it:** Cursor, in a fresh chat  
**Gate:** gm-turn deploy needed if this lands (`completedEventPacket.ts` and `openingEstablishment.ts` have edge twins). John (t2198u) already approved runner gm-turn deploys for this programme; a Cursor chat never deploys. **The branch must not ship until 70 is REVIEW: OK, 63's patch parts are gone or replaced, and 66's journey regex helpers are gone (briefs 67/69 own that, not this brief).**

Read `docs/cursor-tasks/00-README.md`, `docs/cursor-tasks/CODING.md`, `docs/cursor-tasks/HISTORY.md` and `docs/cursor-tasks/DUPLICATION.md` first. Their rules apply here and win over anything in this brief.

Method: follow CODING.md (house rules for Cursor, root cause first, test first, verify before "done", one source and no duplication). Check DUPLICATION.md (D21, and the new D22 row this brief owns) for the copies this brief removes.

**Root-cause review (John 30 Nov 17:19):** The fix must be at the source of the fault, not a patch. Name the root cause in one line; show the diff changes the source of the fault (not a downstream guard, special case for the fixture seed, try/catch, fallback, phrase list, regex scrub, or weakened invariant/test); confirm no duplicate source was added; and confirm no earlier failed fix from HISTORY.md is repeated. A patch-style fix is REVIEW: STOP / STATUS: STOP with the reason.

## Root cause (one line)

The live opening pad is built by **`legalOpeningOptions` → `bindOpeningOptions`**, and that typed list has **no Search**, uses ids (`scene:look` / `scene:wait` on main) that the packet does not know as verbs, is stamped one turn early on main, and the Try again page forgets the pad the click was made on. Every earlier fix touched a *different* opening-pad builder (`withOpeningPadChips`, the post-paint restamp) or the stamp only.

## Evidence (Synapticgm, 1 Dec ~17:50 UK; origin/main `6e5c70b9` unless marked HEAD `503a6f99`)

Live (batch #100): Search the area then "Sorry, something backfired — try again" and a Try again loop in LitRPG, RPG and tabletop. Logged client faults: tabletop `packet-invariant missing-action-id`; RPG `unknown-verb actionId label:search the area`; every Try again `unknown-verb story:try-again`. Before `callGm` (replyMs 55–169); gm-turn 427 is not involved.

1. **Two builders of the opening pad (H7).**
   - **Live:** `paintLiveOpeningPage` (`resolveTurn.ts:4336`) → `applySuccessfulLiveOpening` (`liveOpening.ts:657`) → `bindOpeningOptions` (`liveOpening.ts:342`) → `legalOpeningOptions` (`liveOpening.ts:315–336`).
   - **Walk / tests:** `stampOpening` (`fateAutoplay.ts:796–833`) → `withOpeningPadChips` (`openingEstablishment.ts:2694` on HEAD), which binds labels to `collectSceneAffordances` rows. **Brief 57 put Search's id here.** On origin/main, `git grep withOpeningPadChips origin/main -- src/game/resolveTurn.ts src/game/useGame.ts src/game/liveOpening.ts` finds no caller; the walk caller is `fateAutoplay.ts:833`. That is why 57's tests and the walk were green and live stayed red (H18 again).
   - **HEAD, do not change:** `resolveTurn.ts:984` still calls `withOpeningPadChips` for **cover** chips after the sheet closes (`// Brief 63 — same owner as opening pads`). That call was added by `aec4c116` [63] and kept by `cf3036f6` [66]. It is not the page-1 live opening builder. Leave it alone. Reverting it is part of not shipping 63, not this brief.
2. **`legalOpeningOptions` has no Search.** It emits `opening:<kind>` offer chips, `person:name:<given>:talk` cast talk, and (main) `scene:look` / `scene:wait` (HEAD: `INTENT_LOOK_AROUND` / `INTENT_WAIT`, from 63 `aec4c116`). The real Search id exists once: `sceneAffordances.ts:817–830`, `object:place:${place}:search`. `bindOpeningOptions` slices to `openingChoiceCount` (`liveOpening.ts:372–373`), so with few legal ids the stored pad is **short**. On main that was hidden because the stored pad was rejected (item 3) and the label-only refill topped it up; the refill's always-legal list (`finalOptions.ts:147`, `'Search the area'`) is where the live Search label came from, with no id.
3. **Stamp turn (main).** `applySuccessfulLiveOpening` stamps `offeredPad.turn = state.turn ?? 0` (`liveOpening.ts:677/683`); `paintLiveOpeningPage` commits `turn + 1` (`resolveTurn.ts:4357`); `storedTurnPad` needs `pad.turn === state.turn` (`playTranscript.ts:101`). The stored pad is thrown away. HEAD already passes `padTurn` (`resolveTurn.ts:4361–4362`), **but** the GM log entry's options are still built from `withOfferedChoices(gmBase, { ...applied, … })` with the old turn (`resolveTurn.ts:4377–4381` on HEAD), so the log's `offeredChoices` come from a different list than the bar.
4. **`verbFromActionId` has no `scene` kind** (`completedEventPacket.ts:395–485`): `scene:look` / `scene:wait` return null. `INTENT_LOOK_AROUND`, `INTENT_WAIT` and `object:…:search` already map (`:462–476`, `:412–415`). If 63's INTENT lines are ever dropped, the main ids come back as `unknown-verb`.
5. **Try again by text, and it resends a broken act.** `isStorytellerRetryChip` compares to the text "Try again" on main (`liveOpening.ts:648–650`); the failed page's chip id is `story:try-again`, kind `story-retry` (`liveOpening.ts:607–616`); ActionBar sends the id (`ActionBar.tsx:167–168`). HEAD matches the id (`liveOpening.ts:649–655`). The call at `resolveTurn.ts:1169` passes `input`, so on HEAD the id match **does** fire there. The callers at `:1569` and `:1605` pass `contentSanitized`, which is the **label** (`playerVisibleActionText(clickChip?.label ?? …)` at `:1399`), so the id match is dead at those two sites. Firing at 1169 is not enough: it still does not restore the pad. And `pendingAct: sanitizedInput` (`resolveTurn.ts:2226`) resends `input = act` (`:1177`) against the *retry* pad, because `buildFailedStorytellerPage` overwrites `offeredPad` (`liveOpening.ts:607–615`). The act is looked up by `clickChip` (`resolveTurn.ts:1394–1398`) and finds nothing, so a Search id is resent as free text and fails `missing-action-id` again. Recognising the chip is not enough; the pad must come back too.
6. **ActionBar is fine.** `ActionBar.tsx:167–168` finds the chip by label in `offeredPad.chips` and sends `chip?.actionId || action`. When the stored pad is shown verbatim the label always has its chip. No ActionBar change.

**RPG `label:search the area`: the mint site is not proven.** `label:` + lowercase label is written at `playTranscript.ts:284` (`commitOfferedPad`) and `playerOptions.ts:74/130`. The RPG-only path that commits a pad before paint is the origin pick: `resolveTurn.ts:1039` (`commitOfferedTurn(withReceipts)`), then `withPlayer` with `offeredPad: null` and `paintLiveOpeningPage` (`:1048–1056`). This is a candidate, not a finding. See "What to build" item 6.

## Previous attempts

- H1 (count owners and fill layers), H2 (phrase recognition), H5/H6 (fallbacks, hidden retries), H7 (opening second pad), H18 (tests green, live red).
- **57** (`withOpeningPadChips`, test-path only; live pad untouched), **61** (catch-path rebound, STOP), **62** (cover Ask), **63** `aec4c116` (post-paint `restampLiveOpeningPad`, regexes; NOT REVIEW OK, must not ship), **64** (wrong owner, superseded), **65** (writer double shape), **66** (stamp at padTurn, typed pad owner, Try again by id; NOT accepted as a whole because of the journey regex helpers), **67 / 69** (journey chips; NOT REVIEW OK).

**How 70 differs.** 57 changed the walk's builder and 63 added a second builder after paint. 66 fixed the stamp but never gave the live builder a Search, never mapped its ids, and never repaired the Try again resend. 70 changes only the **live** builder's one typed list, the verb owner, the log-options turn and the retry state. The stamp turn is the one idea shared with 66 (it was not what review rejected); it is rebuilt here in the same `paintLiveOpeningPage` call, not cherry-picked. 63's restamp is **not** restored. Nothing here parses a label.

**Two-strikes check (done by Synapticgm):** stamp-only has not failed twice (63 was rejected for the restamp and regexes, 66 for the journey regex). This is not a third restamp, phrase or second-pad attempt. If during the work you find you are rebuilding a pad after paint, matching a label or phrase, or adding a fill list, STOP.

## Goal

A fresh LitRPG, RPG and tabletop game, started through the real live paint path, shows an opening pad of exactly 4 / 4 / 3 chips. Every chip has a typed action id with a real verb. The player's Search click sends `object:place:<place>:search`, builds an honest packet and gets a real beat. If a real fault ever fails the loud page, Try again re-sends **that same id against that same pad** and fails loud again if it is still broken.

## What to build (in this order; one commit per item, each under ~600 lines)

1. **Must-fail-first test (first commit, red).** New `src/__tests__/replayBank/liveFail70LegalOpeningPad.bank.ts`. Start each of LitRPG 56000, RPG 56001 and tabletop/dnd 56002 from the real path: `buildNewGameState` → the headless host (`createHeadlessTurnHost` / `resolveTurnHeadless`, which routes to `paintLiveOpeningPage` through `HeadlessTurnOpts.liveOpeningWriter`, `resolveTurn.ts:4322`) with the contract-valid writer double. Take the harness pattern from `liveFail63LiveOpeningPad.bank.ts` (read only; do not copy its restamp assertions). Never `stampOpening`-only (H18). Assert, after paint:
   - `offeredPad.turn === state.turn`;
   - exactly 4 / 4 / 3 shown chips, and the shown labels equal `offeredPad.choices` and the GM log entry's `offeredChoices` (what `resolveOfferedChoices` returns is the stored pad);
   - every chip has an `actionId`, none starts `label:`, and `verbFromActionId(actionId)` is non-null;
   - a Search chip exists with id `object:place:${state.currentLocation}:search` (read the place from the committed state, do not hard-code a name);
   - drift check: every id from `legalOpeningActionIds({ offerChips, cast })` (`openingWriterNotes.ts:49`, the writer's prompt list) is in `legalOpeningOptions(state)`'s ids.
   Then click what ActionBar would send: `offeredPad.chips.find(c => c.label === label)?.actionId || label` for the Search label, through `resolveTurnHeadless`. Assert: no `packet-invariant` WARN, the body is not `PACKET_INVARIANT_RETRY_MESSAGE`, the packet verb is `inspected`, the turn advances.
   Retry cases (same file): (a) force a real `packet-invariant` on a Search click without weakening the invariant (for example by picking a chip whose id the test removed from the stored pad only inside the test double); assert the failed page has exactly one chip, kind `story-retry`, and that the retry restores the earlier pad; (b) click Try again by the id ActionBar would send; assert the packet's `actionId` is the **Search id, not `story:try-again`**, and that a still-broken act fails loud again with the fault logged. A unit assertion: `verbFromActionId` is non-null for both id spellings, `scene:look` / `scene:wait` and `INTENT_LOOK_AROUND` / `INTENT_WAIT`.
   Run it first and record the red result and the reason per assertion. It must fail on HEAD. Record also which assertion corresponds to which **main** fault (stale stamp, no Search, `scene:*` unmapped, label-only Try again). Synapticgm will run the same file against a throwaway worktree of `6e5c70b9` at review; do not create one yourself.
2. **One typed list: Search from the affordance source.** `legalOpeningOptions` (`liveOpening.ts`) gains the Search row from `collectSceneAffordances` — the same row `coverSceneAffordanceChips` already selects (`openingEstablishment.ts:2616`, `/:search$/` on a `place:` entity). Do not write that predicate twice: export one small helper from `openingEstablishment.ts` that `coverSceneAffordanceChips` and `legalOpeningOptions` both call (call-time use only; the module comment at `openingEstablishment.ts:2596–2599` explains the `graphChoices` cycle). Not a label list, not the `finalOptions.ts:147` fill, not a refill. `bindOpeningOptions` keeps its own slice to `openingChoiceCount` and stays the only count. **Do not add Look / Wait rows from the affordance source and do not change the Look / Wait ids in either `legalOpeningOptions` or `legalOpeningActionIds`: on HEAD they are 63's `INTENT_*` lines, on a 63-free base they are `scene:*`. Reverting 63 is a separate ship decision.**
   Two checks to make before you code, and put the answers in the PR. Synapticgm already verified the place source on HEAD: the Search row in `collectSceneAffordances` uses `const place = (state.currentLocation ?? '').trim()` (`sceneAffordances.ts:779`) and is omitted when `placeSearchHere` is set (`:485`, `:544`, `:817`). `applySuccessfulLiveOpening` sets `currentLocation` from `openingInstanceOf(state)?.placeName` only in its return (`liveOpening.ts:686`), **after** `bindOpeningOptions(state)` has already run (`:667`). So a call of `collectSceneAffordances(state)` inside `legalOpeningOptions(state)` at bind time reads the **pre-opening** location. (i) Build the legal Search row against the same place that commit will write (`openingInstanceOf(state)?.placeName` / the committed `currentLocation`), by fixing that order at the source. Do not hard-code the id and do not add a second Search constructor. (ii) If the Search row is still omitted at bind time (`placeSearchHere`, `isSearchTargetEmpty`, seed facts written only after apply at `resolveTurn.ts:4384`, or any other filter), find that filter and fix the order at the source. Do not add the id by hand. Do not copy the Look / Wait takes from `coverSceneAffordanceChips` (`openingEstablishment.ts:2634` and `:2636`); those are 63's `INTENT_*` ids with exact labels `'look around'` / `'wait'`, which are not the live opening Look / Wait labels.
   **If any seeded opening still has fewer legal options than `openingChoiceCount`** (for example an alone opening with no cast and no offer), do not fill the gap: record the seed, mode and which typed source should have offered the slot, and end `STATUS: STOP`.
3. **Verb owner: `scene` kind.** In `verbFromActionId` (`completedEventPacket.ts`), kind `scene`: tail `look` → `inspected`, `wait` → `waited`. One branch beside the `INTENT_*` ones. No new id set, no `label:` branch, no catch-all. This closes the `unknown-verb` gap on a 63-free base and costs two lines.
4. **Stamp and log options at one turn.** In `paintLiveOpeningPage` compute the committed `turn` once (HEAD already does) and pass it to `applySuccessfulLiveOpening` as `padTurn` **and** into the state handed to `withOfferedChoices` (`resolveTurn.ts:4377–4381`) so the log's options are read from the stored pad. No post-paint rebuild. `rg restampLiveOpeningPad` must stay empty.
5. **Try again by chip kind, and it restores the pad.**
   - **Recognise:** replace the text/id comparison in `isStorytellerRetryChip` with a typed lookup: the click id matches a chip on `state.offeredPad` whose `kind` is `story-retry` or `opening-retry` (the kinds the failed page already writes, `liveOpening.ts:576/613`; one owner, no second list of ids). The three call sites (`resolveTurn.ts:1169`, `:1569`, `:1605`) must use the click as sent, not `contentSanitized`. Resolve it once near the top of `sendAction`, before `input` is reassigned, and reuse the boolean. No regex, no text match, no fallback to the label.
   - **Restore:** extend `pendingWriterRetry` (`types.ts:1163`) with the pad the act was made on (`pad?: GameState['offeredPad']`). `buildFailedStorytellerPage`'s story-miss branch stores `state.offeredPad` (the state at turn start, `resolveTurn.ts:2225`). The retry branch (`:1169–1178`) puts that pad back before `input = act`, so `clickChip` (`:1394`) finds the original chip and `sanitizedInput` is the Search id. A save with no `pad` behaves as today (typed act text); add no fallback for it.
   - **Loud, not hidden:** if the resent act is still broken, brief 55's loud page appears again with the fault logged. No canned text, no second hidden retry, no weakened invariant (H5, H6).
6. **RPG `label:` mint (record, then act only on a proof).** In the RPG test, dump `offeredPad.chips` and the last GM log entry's `offeredChips` straight after the origin pick and paint. If any chip on the shown pad has an id starting `label:`, find which function wrote it and STOP with its name unless it is inside the files you may change. If none does, say so in the PR: with item 2 the click sends the typed id, so the `label:` id is not reached on the opening pad. Do not invent a mint site and do not edit `commitOfferedPad`, `playerOptions.ts` or `choicePipeline.ts` here.
7. **Walk and fixtures.** Then `liveFail57`, `60`, `62`, `63`; the named walk `SGM_RANDOM_WALK_COUNT=1 SGM_RANDOM_WALK_TURNS=3` (LitRPG 56000, RPG 56001, dnd 56002); then the default walk once. Record the real first finding. A **new** finding goes in `C:\Users\littl\synapticgm-run-logs\70-walk-findings.md` and ends `STATUS: STOP walk found further engine bugs (see 70-walk-findings.md)`. Do not expand this brief. A green walk is never acceptance; the person-read live game is. (`liveFail63` may be red or need updating only if it asserts 63's restamp behaviour; say which assertion and why, and do not weaken the shown-equals-committed check.)
8. **Record the second builder (no change).** In the PR, state whether `withOpeningPadChips` / `stampOpening` is still a second opening-pad builder after this brief and what it would take to point `stampOpening` at the live builder. Do not do that move here.

## Files you may read

- `src/game/liveOpening.ts`, `src/game/resolveTurn.ts` (`paintLiveOpeningPage`, the retry block ~1165–1178, the two call sites ~1569 and ~1605, the failed-page build ~2225, `clickChip` ~1394–1409), `src/game/completedEventPacket.ts` (`verbFromActionId`, `checkPacketInvariants`), `src/game/openingEstablishment.ts` (`coverSceneAffordanceChips`, `withOpeningPadChips`), `src/game/openingWriterNotes.ts`, `src/game/openingRequest.ts` (read only: the writer's prompt list), `src/game/sceneAffordances.ts`, `src/game/playTranscript.ts` (`resolveOfferedChoices`, `storedTurnPad`; read only), `src/components/qol/ActionBar.tsx` (read only)
- `src/__tests__/replayBank/writerQueue.ts`, `randomWalk.bank.ts`, `randomWalkInvariants.ts` (read; do not weaken), `liveFail57…`, `liveFail60…`, `liveFail62…`, `liveFail63LiveOpeningPad.bank.ts`
- `C:\Users\littl\synapticgm-run-logs\65-walk-findings.md`, `66-pr-body.md` if present
- `docs/cursor-tasks/HISTORY.md` (H1, H2, H5, H6, H7, H18), `57-*.md`, `63-*.md`, `66-*.md`

Open nothing else. If you need another file, stop and name it and why. Search by symbol with ripgrep; do not open whole large files.

## Files you may change

- `src/game/liveOpening.ts` (`legalOpeningOptions`; `applySuccessfulLiveOpening` only if the place/commit-order fix in item 2 needs it; `isStorytellerRetryChip`; `buildFailedStorytellerPage` story-miss branch stores the pad)
- `src/game/openingEstablishment.ts` (export the one Search-row helper; `coverSceneAffordanceChips` calls it. Nothing else)
- `src/game/completedEventPacket.ts` (`verbFromActionId`, kind `scene`)
- `src/game/resolveTurn.ts`: `paintLiveOpeningPage` (the turn passed to `withOfferedChoices`) and the retry recognition / restore at the three sites above. Nothing else in this file: no `?.` guards, no catch-path change.
- `src/game/types.ts` (`pendingWriterRetry.pad`)
- `supabase/functions/_shared/gm/completedEventPacket.ts` and `…/openingEstablishment.ts`, **generated only** with `npm run sync:gm-edge`
- `src/__tests__/replayBank/liveFail70LegalOpeningPad.bank.ts` (new) and, only if an assertion truly encodes 63's restamp, `liveFail63LiveOpeningPad.bank.ts`
- `docs/cursor-tasks/00-README.md` (tick this brief)

Do **not** change: `finalOptions.ts`, `playTranscript.ts`, `playerOptions.ts`, `choicePipeline.ts`, `openingWriterNotes.ts` (including the Look / Wait ids and the writer's prompt list), `travelJourney.ts` and anything journey or Deal-with, `fateAutoplay.ts`, `ActionBar.tsx`, `randomWalkInvariants.ts`.

Run `npm run sync:gm-edge`, commit the twins, then `npm run check:gm-edge` and `npm run check:gm-turn`. Never hand-edit a twin.

## Acceptance criteria

- The new test is red on HEAD for the right reasons (recorded), green after items 2–5, and its assertions map to the four main faults.
- A fresh game in each mode, through `paintLiveOpeningPage`, has `offeredPad.turn === state.turn`, shown labels = stored labels = the GM log's `offeredChoices`, exactly 4 / 4 / 3, every chip typed with a non-null verb, no `label:` ids, a Search chip `object:place:<committed place>:search`.
- Clicking Search sends that id (ActionBar rule) and the packet verb is `inspected`; no `packet-invariant`.
- `legalOpeningOptions` is the one list the opening bind reads; the Search predicate exists once; `rg "restampLiveOpeningPad"` returns nothing; `rg` shows no new `label:` stamp, regex or label-matching helper.
- Try again is recognised by chip kind (no text or regex), restores the pad it was made on, and resends the original action id; a still-broken act fails loud again and logs the fault.
- liveFail57, 60, 62, 63 (as amended) green; named walk and default walk run once and the real first finding is recorded.
- `npm run typecheck`, `npm run lint`, `npm run check:gm-edge`, `npm run check:gm-turn` exit 0 (names of any pre-existing failures listed).
- No weakened invariant; no `.skip` / `.fails`; no phrase list, regex, seed special case, catch-path change, second pad builder or fill list.

## How to verify

- Red first: `npx vitest run --config vitest.replayBank.config.ts src/__tests__/replayBank/liveFail70LegalOpeningPad.bank.ts`; record before and after each item.
- The four existing liveFail files, the same way.
- Named walk: `SGM_RANDOM_WALK_COUNT=1 SGM_RANDOM_WALK_TURNS=3 npx vitest run --config vitest.replayBank.config.ts src/__tests__/replayBank/randomWalk.bank.ts`, then the default walk once. No loops.
- `npm run check:gm-edge` printing "edge copies match", plus `npm run check:gm-turn`.
- Real check (Synapticgm or John, after REVIEW: OK; Cursor never runs it): a person-read live 4/4/3 game in LitRPG, RPG and tabletop on www.synapticgm.com or the PR preview. The first pad has the right count; Search works first time and gets a real beat; nothing paints "something backfired"; and, on a forced fault only, Try again re-sends the real click.

## Forbidden

- A second pad build or restamp after paint; any catch-path pad rebound (failed-61); restoring 63's `restampLiveOpeningPad`.
- Phrase lists, regexes, name or label matching, `label:` ids, a new always-legal label list, or a fill/refill to reach the count (H1, H2).
- A fallback or hidden retry for a broken act; canned text; weakening `missing-action-id`, `unknown-verb`, `packet-action`, `chip-set-stale`, `option-count` or any walk invariant; skipping or `.fails`-marking a test (H5, H6).
- Touching journey code, Deal-with, `travelJourney.ts`, `journeyVerb.ts` (67/69's ground), or `finalOptions.ts` / `playTranscript.ts` (66's ground). Do not implement 64. Do not retry 57, 63, 66, 67 or 69.
- Adding a second id set for Look / Wait; changing 63's `INTENT_*` lines (reverting 63 is Synapticgm's ship decision, not this brief's).
- Running any script, autoplay or live drive that calls a model; putting an OpenRouter key in the repo; any live game run.
- Never touch `C:\Users\littl\OneDrive\Documents\synapticgm\game\project`. Never use OneDrive. Never print secrets. No Cursor cloud agents. No Fireworks, Gemini or Vercel AI Gateway.

## Shipping

`local/runner-batch` must not ship until 70 is REVIEW: OK, **63's patch parts are gone or replaced, and 66's journey regex helpers are gone**. 70 relies on 66's `3d8377b0` display of the stored pad verbatim (`playTranscript.ts:141–143` on HEAD) and `cf3036f6`'s `padTurn`; how to assemble a shippable branch from those without 63 and 66's journey parts is a separate Synapticgm decision, not this brief. This brief does not change the runner script.

## Suggested model

Top model to plan (3–6 lines: the live builder `legalOpeningOptions`, the Search helper shared with the cover source, the `scene` verb branch, the turn passed to `withOfferedChoices`, the retry kind check and pad restore, and the red-first order). Auto to edit. Don't switch into plan mode or end after writing a plan; implement in this same session.

## Branch and PR

Work on `local/runner-batch`. One PR for this brief only. Every commit subject starts with `[70] `. Tick this brief's checklist box in `docs/cursor-tasks/00-README.md` in the same commits. Don't merge, don't deploy, don't `git push`, and don't run `gh` write commands from this Cursor session.

Write the PR body to `C:\Users\littl\synapticgm-run-logs\70-pr-body.md`. It should cover: the root-cause line; "How this differs from earlier attempts" (57, 61, 63, 65, 66, 67, 69); "Duplication removed" (the second Search predicate, the label-only Search source for the opening); the answers to the two checks in item 2; the item 6 `label:` result; the item 8 note on `withOpeningPadChips`; the red-then-green table per assertion; "Structural decisions"; and whether a gm-turn deploy is needed (yes if a twin changed).

Leave the tree clean. Your very last line must be exactly one of: `STATUS: DONE <commit sha(s)>` | `STATUS: SKIPPED <reason>` | `STATUS: STOP <reason>`.
