# 63 — The live opening pad must be the pad the player sees (every shown chip has an action id)

**Phase:** Root-cause follow-up to batch #100 live FAIL (1 Dec 2026)
**Depends on:** #100 on main (`6e5c70b9`: briefs 41, 57, 58, 59, 60; gm-turn 427). Brief 61 is **not** on main: its REVIEW STOP at 08:29 UK on 1 Dec found a catch-path pad rebound that papers over an undefined `result.rolls` throw. Those commits are kept only at the local tag `failed-61` (`0443ff92`). Do not revive that approach. Brief 62 is the walk/`stampOpening` form of the same class; this brief is the live path and supersedes 62's fix (see below).
**Who does it:** Cursor, in a fresh chat
**Gate:** gm-turn deploy is not expected (the files below are client-only; the edge `openingEstablishment.ts` is a hand stub). If you change a file with an edge twin, run `npm run sync:gm-edge`, commit the twins and say so in the PR body. John (t2198u) already approved runner gm-turn deploys for this programme.

Read `docs/cursor-tasks/00-README.md`, `docs/cursor-tasks/CODING.md`, `docs/cursor-tasks/HISTORY.md` and `docs/cursor-tasks/DUPLICATION.md` first. Their rules apply here and win over anything in this brief.

Method: follow CODING.md (house rules for Cursor, root cause first, test first, verify before "done", one source and no duplication). Check DUPLICATION.md for the copies this brief removes.

**Root-cause review (John 30 Nov 17:19):** The fix must be at the source of the fault, not a patch. Name the root cause in one line; show the diff changes the source of the fault (not a downstream guard, special case for a fixture seed, try/catch, fallback, phrase list, regex scrub, or weakened invariant/test); confirm no duplicate source was added; and confirm no earlier failed fix from HISTORY.md is repeated. A patch-style fix is REVIEW: STOP / STATUS: STOP with the reason.

## Root cause (one line)

The live opening's shown pad is not its committed pad: `applySuccessfulLiveOpening` stamps `offeredPad.turn` before `paintLiveOpeningPage` increments `turn`, so `storedTurnPad` rejects the stored pad and a second pad builder (`compileOfferedChoices` → `coverContinuePads`) shows labels that have no chips.

## Goal

On www.synapticgm.com, every chip the ActionBar shows on the opening page and the first scene page has a union action id in `offeredPad.chips` with real targets, so picking it builds an honest packet and never trips brief 55's loud fail. **Try again** re-sends the pending act. Brief 55's `checkPacketInvariants` and brief 56's walk stay exactly as strict as they are. Scene pads stay exactly 4 / 4 / 3 (LitRPG / RPG / tabletop); origin and setup stay their own step and are not counted as scene pads.

## Live evidence (batch #100, 1 Dec 2026)

Read from the live-check Chrome's game debug log (`tactical-litrpg-session-debug-log` / `…-last-session-debug-log`) and the IndexedDB save. Reply times were 167–169 ms: the fault is client-side, before `callGm`; gm-turn 427 was not called.

| mode | run | pick | logged fault |
|---|---|---|---|
| tabletop | `runs\2026-12-01T08-56-14` | T1 Search the area (pad shown: Search the area / Ask what they want / Look around) | `packet-invariant` `missing-action-id` (actionId null) |
| LitRPG | `runs\2026-12-01T08-46-08` | T1 Search the area (pad shown: Search the area / Accept the offer / Keep your own kit / Check your level) | same as tabletop (log overwritten by later runs; no-model repro gives `missing-action-id` for every shown chip) |
| RPG | `runs\2026-12-01T08-51-07` | T2 (first scene after origin) Search the area | `packet-invariant` `unknown-verb` actionId `label:search the area` |
| all | — | every **Try again** after that | `packet-invariant` `unknown-verb` actionId `story:try-again`; save ends with `pendingWriterRetry.act = "story:try-again"` |

The tabletop save shows the mismatch directly: the opening GM entry's `offeredChoices` were the writer-bound pads ("Ask Faye Thatch…", "Press Quin Cinder…", "Look around Gildmoor Gate — …"), but the ActionBar showed the cover pad "Search the area | Ask what they want | Look around".

**Same fault on #99.** A no-model repro (`buildNewGameState` → `paintLiveOpeningPage` with `mockLiveOpeningStructuredReply` → `resolveOfferedChoices` → `checkPacketInvariants`; script at `C:\Users\littl\synapticgm-run-logs\63-diag-repro-opening-pad.mts`) gives `stateTurn 1, padTurn 0` and `missing-action-id` for every shown LitRPG and tabletop opening chip (and RPG "Quick start") on both `6e5c70b9` and `9ac161f2`. This is not a #100 regression and no #100 commit is to be reverted; brief 55 (in #99) made an existing gap fail loudly, as designed.

## Where the fault is (checked on 6e5c70b9)

1. `src/game/liveOpening.ts` `applySuccessfulLiveOpening` (~683) sets `offeredPad: { turn: state.turn ?? 0, choices, chips }`.
2. `src/game/resolveTurn.ts` `paintLiveOpeningPage` (~4356–4390) commits `turn = (state.turn ?? 0) + 1` and does not restamp or recommit the pad.
3. `src/game/playTranscript.ts` `storedTurnPad` (99–101) requires `pad.turn === state.turn`, so `resolveOfferedChoices` (used by `ActionBar.tsx`) falls through to `compileOfferedChoices` → `coverContinuePads` (`openingEstablishment.ts`, which also prepends bare `"Ask what they want"`). Those labels are never written to `offeredPad.chips`.
4. `ActionBar.tsx` sends `chip?.actionId || label`; `resolveActionIdFromState` reads only `offeredPad.chips`, so the shown label resolves to null → `missing-action-id`.
5. Tabletop cover hand-off `resolveTurn.ts` ~981–985 sets `offeredPad: { turn, choices: coverChoices }` with no chips (same class).
6. RPG first scene: the place has a "Get your bearings" quest step, so the Search affordance is not offered; `finalOptions.ts` always-legal fill (`'Look around', 'Wait', 'Search the area', …` ~147) adds the bare label and `commitOfferedPad` (`playTranscript.ts` ~284 and ~319) stamps `'label:' + …`, which is not a union verb → `unknown-verb`.
7. Try again: `buildFailedStorytellerPage` gives the chip `actionId: 'story:try-again'` (`liveOpening.ts` ~612). `resolveTurn.ts` ~1165 calls `isStorytellerRetryChip(input)`, which compares the text to `STORYTELLER_RETRY_CHIP = 'Try again'` (`openingWriterNotes.ts:17`). The ActionBar sends the action id, so the retry is treated as a new act → `unknown-verb` → another Try again page, forever.

**Why 57 and the walk missed it:** brief 57 added `withOpeningPadChips` only inside `stampOpening` (`fateAutoplay.ts`), which is the only caller. `randomWalk.bank.ts` and `liveFail57OpeningSearch.bank.ts` both start from `stampOpening`; neither goes through `paintLiveOpeningPage` or the ActionBar pad (`resolveOfferedChoices`). That is HISTORY H18 (tests on helpers while the live pad ships labels) and H7 (a special opening pad beside the live path).

## What to build

1. **One owner for the opening pad, committed at the committed turn.** After `paintLiveOpeningPage`, `offeredPad.turn === state.turn`, and the pad the ActionBar shows is exactly the committed pad: one builder, with a chip (union action id + real targets) for every shown label. Prefer making the live paint commit through the existing owner (`withOpeningPadChips` / the existing commit path) rather than adding a second pad module. Delete, do not keep beside it, whichever duplicate opening pad path loses.
2. **No unchipped label is ever shown.** `resolveOfferedChoices` / ActionBar must never show a label that is not in `offeredPad.chips`. Do this at the source that builds the pad, not with a display-side filter that hides the bad label.
3. **Opening Ask (folds brief 62's Ask into the live path).** The cover path must not inject the bare string `"Ask what they want"`. When CAST is present and an Ask is legal, the pad carries the existing present-person affordance chip (`Talk to ${name}` / `Ask ${name} about ${topic}`, `person:…:talk` / `:agenda` from `collectSceneAffordances`). When nobody is present, no Ask label. No `label:ask…` stamp, no phrase recogniser.
4. **Tabletop cover hand-off** (`resolveTurn.ts` ~981–985) commits chips for its cover choices through the same owner, not choices-only.
5. **RPG first-scene always-legal fill (named item).** Search / Wait / Look on the first scene must be union action ids from the affordance source. `commitOfferedPad` / `finalOptions` must not stamp `label:` for a label the pad shows. If the place already has an open-step Search route, the shown Search chip carries that route's id or the place Search affordance id — one source, not two Search chips. Explain in the PR body which `label:` stamps you removed and why the remaining ones (if any) can never reach a shown pad.
6. **Try again by action id.** Extend `isStorytellerRetryChip` to recognise the retry chip by its action id `story:try-again` with one typed check (the chip id, not a list of phrases), so `resolveTurn.ts` ~1165 re-sends `pendingWriterRetry.act`. A re-sent act that is still broken must still fail loud (do not skip `checkPacketInvariants`, no hidden retry).
7. **Must-fail-first fixture:** `src/__tests__/replayBank/liveFail63LiveOpeningPad.bank.ts`.
   - Per mode (LitRPG `summoned-pact`, RPG `salt-road-heist`, tabletop `cursed-keep`): `buildNewGameState` → settle covers/creation the way live does → `paintLiveOpeningPage` with the existing writer double (`mockLiveOpeningStructuredReply` / existing `writerQueue` mock) → `resolveOfferedChoices`.
   - Assert `offeredPad.turn === state.turn` and every shown label is in `offeredPad.chips` with a union verb; then for every shown label run `resolveTurnHeadless` and assert `checkPacketInvariants` is null and no Try again page.
   - Include: tabletop opening Ask; RPG origin pick then first-scene Search the area; a forced packet failure followed by **Try again** (asserts the pending act is re-sent, not `story:try-again`).
   - Must be red on `6e5c70b9` for the same reasons as the live logs above; zero model calls (`writerQueue.openRouterCalls === 0`). Do **not** start from `stampOpening` only.
8. **Walk.** Run the named walk (`SGM_RANDOM_WALK_COUNT=1` `SGM_RANDOM_WALK_TURNS=3`) then the default walk once: `npx vitest run --config vitest.replayBank.config.ts src/__tests__/replayBank/randomWalk.bank.ts`. DnD seed 56002 turn 1 Ask must pass. If the walk then fails on a *different* invariant, seed or turn, do not expand this brief and do not weaken the invariant: record it in `C:\Users\littl\synapticgm-run-logs\63-walk-findings.md` and end `STATUS: STOP walk found further engine bugs (see 63-walk-findings.md)`.
9. Briefs 47 / 53 / 55 / 56 / 57 / 59 / 60 fixtures still pass. `npm run check:gm-edge` and `npm run check:gm-turn` pass.
10. Tick this brief's checklist box in `00-README.md`, and add one dated outcome line under HISTORY H18 (and H7 if the opening path changed).

## Relation to briefs 61 and 62

- **61:** not on main; REVIEW STOP 08:29 UK 1 Dec; commits at local tag `failed-61` (`0443ff92`). Do not repeat its catch-path pad rebound or any pad rebuild inside a catch block.
- **62:** same class (opening labels without chips), found by the walk on `stampOpening`. Do **not** implement 62's walk-only `withOpeningPadChips` change as this fix. After 63, 62's Ask case must pass on the live paint path; if it does, 62 can be closed as covered by 63 (Synapticgm decides).

## Do not

- Weaken or skip `checkPacketInvariants` (55) or any walk invariant (56); special-case a seed; add a phrase list, regex or `label:` fallback (H2); add a hidden or canned retry (H5 / H6); add a second opening pad builder beside the live one (H7); prove the fix with helper-only tests (H18).
- Cap or reshape the origin / setup row (H1). Scene pads exactly 4 / 4 / 3.

**Previous attempts:** HISTORY H2, H5 / H6, H7, H18; briefs 47, 53, 55, 57, 61 (failed-61), 62. Your PR must say how this differs from 57 (stampOpening-only) and failed-61 (catch-path rebound).

## Duplication to remove

The second opening pad: `compileOfferedChoices` → `coverContinuePads` producing shown labels beside the committed `bindOpeningOptions` / `withOpeningPadChips` pad. One owner for the opening pad. The bare `"Ask what they want"` cover string. `label:` stamps that reach a shown pad.

## Files you may read

- `src/game/resolveTurn.ts`, `src/game/liveOpening.ts`, `src/game/openingEstablishment.ts`, `src/game/playTranscript.ts`, `src/game/finalOptions.ts`, `src/game/sceneAffordances.ts`, `src/game/choicePipeline.ts`, `src/game/completedEventPacket.ts` (checks stay), `src/game/openingWriterNotes.ts`, `src/game/fateAutoplay.ts` (`stampOpening`), `src/components/qol/ActionBar.tsx`
- `src/__tests__/replayBank/liveFail57OpeningSearch.bank.ts`, `randomWalk.bank.ts`, `randomWalkInvariants.ts`, `writerQueue.ts`
- `C:\Users\littl\synapticgm-live-checks\LIVE-batch100-*.md`, `C:\Users\littl\synapticgm-run-logs\63-diag-repro-opening-pad.mts`, `61-walk-findings.md`
- `docs/cursor-tasks/57-…md`, `62-…md`, `HISTORY.md` (H2, H5, H6, H7, H18)

Open nothing else. If you need another file, stop and name it and why.

## Files you may change

- `src/game/resolveTurn.ts` (`paintLiveOpeningPage`, retry check ~1165, tabletop cover hand-off ~981–985)
- `src/game/liveOpening.ts` (`applySuccessfulLiveOpening`, `isStorytellerRetryChip`)
- `src/game/openingEstablishment.ts` (`coverContinuePads`, `withOpeningPadChips`, cover finish path)
- `src/game/playTranscript.ts` (`commitOfferedPad` `label:` stamps, and `storedTurnPad` / `resolveOfferedChoices` only if needed — explain in the PR body)
- `src/game/finalOptions.ts` only if the always-legal fill must change there
- `src/__tests__/replayBank/liveFail63LiveOpeningPad.bank.ts`
- `docs/cursor-tasks/00-README.md`, `docs/cursor-tasks/HISTORY.md`

If a changed `src/game/` file has an edge twin, run `npm run sync:gm-edge` and commit the twins. Never hand-edit a twin.

## Done means

Fixture red before, green after; named + default walk as above; checks pass; checklist ticked; HISTORY line added. Not "done" until the runner's live 4/4/3 game on www.synapticgm.com shows opening and first-scene chips that play (no "Sorry, something backfired" on a legal pick) — a person reads it.
