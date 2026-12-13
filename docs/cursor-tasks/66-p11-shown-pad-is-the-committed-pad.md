# 66 — The pad the player sees is the pad committed at that turn (typed chips, one owner, exact 4/4/3)

**Phase:** Root-cause follow-up to brief 65 real-path findings (1 Dec 2026)  
**Depends on:** 65 (`af7eb2f1`: the writer double returns `processGmCompletion` output) on `local/runner-batch`. It replaces the patch parts of `aec4c116` [63]; do not revert that commit wholesale, and do not revert #98, #99 or #100.  
**Supersedes:** brief 64 stays superseded (the 56001 T3 `chip-set-stale` was the harness). Do not implement 64.  
**Who does it:** Cursor, in a fresh chat  
**Gate:** gm-turn deploy if `openingEstablishment.ts` or `openingWriterNotes.ts` changes (they have edge twins). John (t2198u) already approved runner gm-turn deploys for this programme. **The branch must not ship until 66 is REVIEW: OK and 63's patch parts below are gone or replaced.**

Read `docs/cursor-tasks/00-README.md`, `docs/cursor-tasks/CODING.md`, `docs/cursor-tasks/HISTORY.md` and `docs/cursor-tasks/DUPLICATION.md` first. Their rules apply here and win over anything in this brief.

Method: follow CODING.md (house rules for Cursor, root cause first, test first, verify before "done", one source and no duplication). Check DUPLICATION.md (D21 and the H1 count rows) for the copies this brief removes.

**Root-cause review (John 30 Nov 17:19):** The fix must be at the source of the fault, not a patch. Name the root cause in one line; show the diff changes the source of the fault (not a downstream guard, special case for the fixture seed, try/catch, fallback, phrase list, regex scrub, or weakened invariant/test); confirm no duplicate source was added; and confirm no earlier failed fix from HISTORY.md is repeated. A patch-style fix is REVIEW: STOP / STATUS: STOP with the reason.

## Root cause (Synapticgm diagnosis, 1 Dec ~10:30 UK, on `af7eb2f1`, no model calls)

There are three faults. Fix them in this order.

1. **Harness (test only): the writer double's reply breaks the writer contract.** `minimalTokenProseFromPacket` (`src/__tests__/replayBank/writerQueue.ts` ~80–93) writes `fn: 'narration'`, which is not in `LINE_FNS` (`src/game/writerContract.ts:49`: place, action, speech, react, hook). Its `refs` are built from `TARGET IDS` / `Location:` text (for example `origin: acolyte`, `object:place:the`, `place:Keep Gate`) instead of the packet's REF ENUM rows. So `acceptTokenOrLedgerStory` (`tokenProse.ts` ~1459) drops every line (`unknown-id`), `renderWriterDraft` (`writerTurn.ts` ~117) returns `''`, `resolveTurn.ts` ~3040 takes the honest writer-miss branch, and `buildFailedStorytellerPage` (`liveOpening.ts:595`) paints Try again. **That is brief 65's "first real finding" (LitRPG 56000 T1 Search `storyteller-retry-after-pick`): a harness artefact, not the live fault.**
   - Proof: with a contract-valid reply built from the packet's REF ENUM (`refRows`, one `place` line on the `here` row), liveFail57, 60, 62 and 63 all go **green**, and the named walk moves to LitRPG 56000 **turn 2**.
2. **Opening pad stamped at the wrong turn (the live #100 fault).** `applySuccessfulLiveOpening` (`liveOpening.ts` ~658–689) stamps `offeredPad.turn = state.turn` *before* `paintLiveOpeningPage` (`resolveTurn.ts` ~4344) commits `turn + 1`. `storedTurnPad` then rejects the pad, and the display falls back to `compileOfferedChoices` + `finalSceneOptions` labels with no chips. Live #100 showed this as `missing-action-id` / `unknown-verb label:search the area` and a Try again loop on the label.
   - Brief 63 patched it **after** paint with `restampLiveOpeningPad` (`resolveTurn.ts` ~4406/4415): a second rebuild through `finalSceneOptions`, a double bind with fallbacks, phrase regexes, and dropping unbound labels.
   - Proof: with the valid double and that restamp switched off, `liveFail63` goes **3 of 3 red** (`offeredPad.turn` 0, want 1). So the restamp is the only thing making the opening work. It is the H7 second pad build, and it must be replaced at the source.
3. **The shown scene pad is re-filled by label after commit (the next real engine finding).**
   - `finalSceneOptions` (`finalOptions.ts:105`) returns **labels only** (`string[]`). Action ids are then re-bound by label in several places:
     - `commitOfferedPad` (`playTranscript.ts:222`, with the 63 regexes `^look around` / `^wait` and "drop unbound");
     - `playerOptions.ts` ~123–135 (falls back to `label:`);
     - `restampLiveOpeningPad`.
   - At display, `resolveOfferedChoices` runs `finalSceneOptions(state, storedTurnPad(state) ?? …)` again (`playTranscript.ts` ~141–142). That **refills a committed pad** with label-only fill.
   - Walk evidence (valid double, LitRPG 56000 T2):
     - The committed pad was 3 chips: Travel toward Cathedral Close / Reach into the pocket / Look around (litrpg wants 4).
     - The shown pad added a bare **Wait** with no chip. The pick failed `packet-invariant missing-action-id` turn 2, then Try again, and the walk reported `packet-action / storyteller-retry-after-pick` at turn 2.
   - Shown pad ≠ committed pad. This is the same class as the opening fault (H1, H7, H18).

Evidence logs: `C:\Users\littl\synapticgm-run-logs\diag66-a…e-*.txt` (a: af7eb2f1 writer miss; b: token `unknown-id`; c: valid double, fixtures green, walk T2; d: T2 pad dump; e: valid double without the restamp, liveFail63 3/3 red).

**Previous attempts:**
- H1 (count owners and fill layers);
- H2 (phrase recognition);
- H5/H6 (fallbacks and hidden retries);
- H7 (opening second pad);
- H18 (tests green, live red);
- failed-61 (catch-path pad rebound);
- 63 (`restampLiveOpeningPad`, regexes, dropping unbound labels);
- 64 (wrong owner);
- 65 (fixed the GmResult shape but not the reply contract).

The PR must say how this differs from each of these.

## Goal

- One owner builds the scene pad as **typed chips** (`{ label, actionId, kind, slotCategory? }`) from their sources: affordance rows, engine chips, opening bind, and journey. The count is applied to those chips (exactly 4 LitRPG/RPG, 3 tabletop).
- The committed `offeredPad` at the committed turn is exactly what the player sees. Display reads the stored chips and never refills or re-binds by label.
- Try again appears only for a real broken packet (brief 55) or a real empty writer reply (brief 06), and its chip is matched by action id.

## What to build

1. **Double first (test only, must-fail-first for the harness).** Make `minimalTokenProseFromPacket` emit a writer-contract reply: `fn` values only from `LINE_FNS` (import or read the live constant; do not copy the list), and `refs` only from the packet's REF ENUM rows (the existing `refRows`, which already parses `tN id kind "display"`). No new phrase lists. Then re-run the four liveFail files and the named walk and record the results. The expected result is all four green on `af7eb2f1` with the restamp in place, and the walk at LitRPG 56000 T2 Wait.
2. **Opening pad at the committed turn, once.** `paintLiveOpeningPage` commits the turn. `applySuccessfulLiveOpening` must stamp `offeredPad` at **that** turn. Pass the committed turn in, or apply after the increment; choose one, and the PR says which. The pad is the `bindOpeningOptions` chips, carried through unchanged. **Delete `restampLiveOpeningPad`**, with no replacement rebuild after paint. Must-fail-first: switch the restamp off first, show `liveFail63` red (3/3), then make it green through the source fix.
3. **One typed pad owner.** `finalSceneOptions` (or the one function that replaces it in `finalOptions.ts`) takes and returns typed chips. Every fill source it already uses supplies its id at the source:
   - `allocateAffordanceSlots` / `collectSceneAffordances` rows already carry `actionId`;
   - `journeyPads` and `closedUniverseFallbacks` must hand back typed chips from their owners, not bare labels.

   `commitOfferedPad` stores the owner's output as is. `resolveOfferedChoices` returns the stored pad when `storedTurnPad` matches, **without** running the count again. `playerOptions.ts` consumes the typed chips; remove its `label:` fallback. A label without a source id is not offered. If that leaves the pad short, the fault is in the source that should have offered the slot: record it and STOP. Do not fill the gap.
4. **Exact 4/4/3** stays enforced by the one owner and `sceneOptionCount`. Setup pads (origin, class, inn-book) keep their own counts (brief 60).
5. **Try again by action id.** Keep `story:try-again` (story miss) and `opening:try-again` (opening miss). `isStorytellerRetryChip` matches the typed ids, and the bare-label comparison goes once every Try again chip the player can press carries one of those ids. If a path still sends the label, name it and fix that sender. Do not keep the label match as a fallback.
6. **Walk and fixtures.** After 1–5: liveFail57, 60, 62 and 63 green; the named walk past LitRPG 56000 T2; then the default walk once. A later, different walk failure goes in `C:\Users\littl\synapticgm-run-logs\66-walk-findings.md` and ends `STATUS: STOP walk found further engine bugs (see 66-walk-findings.md)`. Do not expand this brief.

## What of `aec4c116` [63] to keep and what to replace

- **Keep:**
  - the typed `story:try-again` check in `isStorytellerRetryChip`;
  - `INTENT_LOOK_AROUND` / `INTENT_WAIT` in `legalOpeningOptions` (and the edge twin) instead of `scene:look` / `scene:wait`;
  - cover Ask from the present-person affordance (`coverAskPads`), not a bare "Ask what they want";
  - the tabletop cover hand-off through the one opening bind.
- **Replace or remove:**
  - `restampLiveOpeningPad` and its `normalize` / double-bind / final-fallback (delete; item 2);
  - the `/^look around\b/`, `/^wait\b/` regexes and the cast-name substring bind in `withOpeningPadChips` (`openingEstablishment.ts`);
  - the same regexes and `/^(walk on|travel on|press on)$/` in `commitOfferedPad`;
  - "drop unbound labels" in `commitOfferedPad` (the label never reaches the pad under item 3, so nothing is dropped after the fact);
  - `label:` ids stamped on Travel toward / Turn back / Leave (`travelMove`): those chips carry their `exit:…` id from the affordance or journey source;
  - the label-set filter (`look around`, `wait`, `search the area`, `inspect…`) in the `finalOptions.ts` always-legal fill.

## Files you may read

- `src/__tests__/replayBank/writerQueue.ts`, `randomWalk.bank.ts`, `randomWalkInvariants.ts` (read; do not weaken), `liveFail57OpeningSearch.bank.ts`, `liveFail60RpgOriginOptionCount.bank.ts`, `liveFail62DndOpeningAsk.bank.ts`, `liveFail63LiveOpeningPad.bank.ts`
- `src/game/writerContract.ts` (`LINE_FNS`), `src/game/tokenProse.ts` (`acceptTokenOrLedgerStory`), `src/game/writerTurn.ts` (`renderWriterDraft`): read only
- `src/game/liveOpening.ts`, `src/game/resolveTurn.ts` (`paintLiveOpeningPage`, `restampLiveOpeningPad`, the writer-miss branch ~3040; read the rest only)
- `src/game/finalOptions.ts`, `src/game/playTranscript.ts`, `src/game/playerOptions.ts`, `src/game/openingEstablishment.ts`, `src/game/openingWriterNotes.ts`
- `src/game/sceneAffordances.ts`, `src/game/padUniverse.ts` (`closedUniverseFallbacks`), the journey pad owner (`journeyPads`)
- `C:\Users\littl\synapticgm-run-logs\65-walk-findings.md`, `diag66-*.txt`
- `docs/cursor-tasks/HISTORY.md` (H1, H2, H5, H6, H7, H18), `61-*.md`, `63-*.md`, `64-*.md`, `65-*.md`

Open nothing else. If you need another file, stop and name it and why.

## Files you may change

- `src/__tests__/replayBank/writerQueue.ts` (item 1 only)
- `src/game/liveOpening.ts` (`applySuccessfulLiveOpening` stamp turn; `isStorytellerRetryChip`)
- `src/game/resolveTurn.ts`: `paintLiveOpeningPage` only (delete `restampLiveOpeningPad`; pass the committed turn). Nothing else in this file: no `?.` guards, no catch-path change.
- `src/game/finalOptions.ts` (typed pad owner; remove the label-set fill)
- `src/game/playTranscript.ts` (`commitOfferedPad`, `resolveOfferedChoices`: store and show the owner's chips; remove regexes, the drop, and `label:` travel ids)
- `src/game/playerOptions.ts` (consume typed chips; remove the `label:` fallback)
- `src/game/openingEstablishment.ts` (remove 63's regexes and name-substring bind from `withOpeningPadChips`; keep `coverAskPads`)
- `src/game/padUniverse.ts` and the journey pad owner, only so they hand back typed chips from their own source (no second list)
- a fixture under `src/__tests__/replayBank/` only if an existing liveFail file cannot express the T2 shown-equals-committed check (for example `liveFail66ShownPadIsCommitted.bank.ts`)
- `docs/cursor-tasks/00-README.md` (tick this brief)

If a changed `src/game/` file has an edge twin (`openingEstablishment.ts`, `openingWriterNotes.ts`), run `npm run sync:gm-edge`, commit the twins, and run `npm run check:gm-edge` and `npm run check:gm-turn`. Never hand-edit a twin. Keep each commit under ~600 changed lines; if item 3 is bigger, split it into ordered commits. If it still won't fit, STOP and propose the split.

## Acceptance criteria

- The double's reply passes the writer contract (`LINE_FNS`, REF ENUM refs). There is no `'narration'` fn and no invented ids.
- `restampLiveOpeningPad` is gone (`rg restampLiveOpeningPad` returns nothing), and `liveFail63` is red with it switched off, then green through the source fix.
- `finalSceneOptions` (or its single replacement) works on typed chips. No label→id re-binding remains in `commitOfferedPad`, `playerOptions` or display (show the `rg` for `label:` stamps and the 63 regexes).
- On every turn of the walk, shown chips equal committed chips. Every shown chip has an action id. The count is exactly 4/4/3 on scene pads.
- Try again appears only after a real `packet-invariant` or a real empty writer reply, and is matched by `story:try-again` / `opening:try-again`.
- liveFail57, 60, 62 and 63 are green. The named walk is past LitRPG 56000 T2. The default walk is run once, and a later finding is recorded, not swallowed.
- No weakened invariant; no `.skip`/`.fails`; no phrase list, regex, seed special case, catch-path change or second pad builder.

## How to verify

- `npx vitest run --config vitest.replayBank.config.ts` on the four liveFail files: record before and after each item.
- Named walk: `SGM_RANDOM_WALK_COUNT=1 SGM_RANDOM_WALK_TURNS=3 npx vitest run --config vitest.replayBank.config.ts src/__tests__/replayBank/randomWalk.bank.ts`, then the default walk once.
- `npm run check:gm-edge`, plus `npm run check:gm-turn` if a twin changed.
- Real check (Synapticgm or John, after REVIEW: OK; Cursor doesn't run it): a person-read live 4/4/3 game in LitRPG, RPG and tabletop on www.synapticgm.com. Every opening and scene chip works first time, Search does not fail loud, Try again shows only on a real miss and re-sends the act, and the count is 4/4/3 every turn.

## Forbidden

- A second pad build or restamp after paint; any catch-path pad rebound (failed-61).
- Phrase lists, regexes or name-substring matching to bind labels to ids (H2); `label:` ids on scene or travel chips.
- Refilling a committed pad at display; filler or FOURSLOT layers (H1); dropping a shown label after the fact.
- Weakening `missing-action-id`, `packet-action`, `chip-set-stale`, `option-count` or any walk invariant; skipping or `.fails`-marking a test.
- `result.rolls?.` or other guards in `resolveTurn.ts`; implementing brief 64.
- Running any script, autoplay or live drive that calls a model, or putting an OpenRouter key in the repo.
- Never touch `C:\Users\littl\OneDrive\Documents\synapticgm\game\project`. Never use OneDrive. Never print secrets. No Cursor cloud agents. No Fireworks or Gemini.

## Shipping

`local/runner-batch` must not ship until 66 is REVIEW: OK and 63's patch parts above are gone or replaced. Ship-Batch pushes the whole branch ([46], [63], [62], P01, [65] and 66 together). This brief does not change the runner script.

## Suggested model

Top model to plan (3–6 lines: the three faults in order, the typed pad owner, deleting the restamp, the keep/replace list from 63, and the must-fail-first order). Auto to edit. Don't switch into plan mode or end after writing a plan; implement in this same session.

## Branch and PR

Work on `local/runner-batch`. One PR for this brief only. Every commit subject starts with `[66] `. Tick this brief's checklist box in `docs/cursor-tasks/00-README.md` in the same commits. Don't merge, don't deploy, don't `git push`, and don't run `gh` write commands from this Cursor session.

Write the PR body to `C:\Users\littl\synapticgm-run-logs\66-pr-body.md`. It should cover the root cause lines, "How this differs from earlier attempts", "Duplication removed" (label→id re-binding sites, the restamp, the display refill), the before/after table per item, and whether a gm-turn deploy is needed.

Leave the tree clean. Your very last line must be exactly one of: `STATUS: DONE <commit sha(s)>` | `STATUS: SKIPPED <reason>` | `STATUS: STOP <reason>`.
