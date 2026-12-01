# 62 — Opening Ask must bind a present person; bare "Ask what they want" must not fail loud

**Phase:** Root-cause follow-up to brief 61 walk STOP (1 Dec 2026)
**Depends on:** 61, now on `local/runner-batch` (post-travel chip-set; fixture `liveFail61RpgTravelChipSetStale.bank.ts` green). Brief 61's own fix is separate; do not reopen travel action ids here, and do not wait on a 61 self-review to start.
**Who does it:** Cursor, in a fresh chat
**Gate:** gm-turn deploy only if you change a file that has an edge twin. John (t2198u) already approved runner gm-turn deploys for this programme.

Read `docs/cursor-tasks/00-README.md`, `docs/cursor-tasks/CODING.md`, `docs/cursor-tasks/HISTORY.md` and `docs/cursor-tasks/DUPLICATION.md` first. Their rules apply here and win over anything in this brief.

Method: follow CODING.md (house rules for Cursor, root cause first, test first, verify before "done", one source and no duplication). Check DUPLICATION.md for the copies this brief removes.

**Root-cause review (John 30 Nov 17:19):** The fix must be at the source of the fault, not a patch. Name the root cause in one line; show the diff changes the source of the fault (not a downstream guard, special case for the fixture seed, try/catch, fallback, phrase list, regex scrub, or weakened invariant/test); confirm no duplicate source was added; and confirm no earlier failed fix from HISTORY.md is repeated. A patch-style fix is REVIEW: STOP / STATUS: STOP with the reason.

## Goal

Every Ask / want chip on the opening pad is a real engine chip: it has a union action id and a present-person target that exists in state. Picking **Ask what they want** on tabletop seed **56002** turn 1 builds an honest packet, does not trip `checkPacketInvariants`, and does not paint Try again. Brief 55's loud fail stays; it must not fire on a legal opening Ask. Brief 56's `packet-action` / `storyteller-retry-after-pick` walk check stays strict.

## Background

Brief 61 fixed RPG travel `chip-set-stale`. The named walk (`SGM_RANDOM_WALK_COUNT=1` `SGM_RANDOM_WALK_TURNS=3`) got past LitRPG 56000 and RPG 56001, then stopped on a **new** engine bug, recorded in `C:\Users\littl\synapticgm-run-logs\61-walk-findings.md`:

| mode | seed | turn | picked | invariant | detail |
|---|---|---|---|---|---|
| dnd | 56002 | 1 | Ask what they want | `packet-action` | `storyteller-retry-after-pick` (Try again / writer miss on catch path) |

The walk treats any Try again page after a pick (`isStorytellerRetryPage` or `pendingWriterRetry`) as `packet-action` / `storyteller-retry-after-pick`. That is the same surface brief 57 hit for bare Search; reproduction there was `missing-action-id`. Confirm which of the two Try again owners fires on this pick (packet-invariant before `callGm`, or empty book after) and fix the **source** that put a non-chip Ask on the pad — do not weaken the walk check, and do not paper over either owner with a seed special case.

Brief 57 wired Look / Search / Wait / Status on the opening pad through `coverSceneAffordanceChips` → `withOpeningPadChips`, so those labels get affordance action ids. It left the cover path still **prepending the bare string** `'Ask what they want'` in `openingEstablishment.ts` (around 2244 / 2248 via `liveCoverPads`). That label does not match any row from `collectSceneAffordances` (those use `Talk to ${name}`, `Ask ${name} about ${topic}`, `person:…:talk` / `:agenda`). `withOpeningPadChips` therefore keeps the string on `choices` and writes **no chip**. Picking it fails brief 55 the same way bare Search did before 57.

Brief 47 already requires Ask / Talk to address someone in the current CAST (no nameless Ask inventing a catalog priest). Brief 53 owns agenda topic wording. Neither brief deleted the opening bare Ask string. Do not re-add a phrase recogniser in `resolveTurn` or stamp `label:ask what they want` as a fake action id (HISTORY H2).

This is not "allow Try again on openings." Do not skip `checkPacketInvariants`, do not special-case seed 56002, and do not restore stitch / canned want prose (H5 / H6).

**Previous attempts:** HISTORY H2 (phrase lists to recognise Ask clicks), H5 / H6 (canned or hidden retry), H7 (a special opening pad beside the live path), H18 (tests on helpers while the live pad still ships labels). Briefs 47, 53, 55 and 57 put person targets and action ids on scene / opening Look-Search chips and made a broken packet fail loud; they did not stop the opening cover path from offering bare Ask. Your PR must say how this differs from 47, 53, 55 and 57: one opening Ask source that is already a person affordance chip, not a second Ask builder or a regex over the label.

## What to build

1. **One chip source for opening Ask / want.** The opening cover pad must not inject the bare string `"Ask what they want"`. When CAST is present and a want / talk ask is legal, put the existing person affordance chip on the pad (`Talk to ${name}` / `Ask ${name} about ${topic}` / `person:…:talk` or `:agenda` from `collectSceneAffordances` — same owner brief 47 / 53 already use). When nobody is present to ask, do not offer an Ask label. Extend `openingEstablishment.ts` (`liveCoverPads` / the cover finish path / `withOpeningPadChips`); do not add a new pad module or a second Ask action-id builder.
2. **`offeredPad.chips` is populated** for every Ask on that opening pad, each with a union action id and a real person target. `storyChipTargetsAreReal` must pass. Nameless Ask without a chip must not remain pickable.
3. **Must-fail-first fixture.** Drive tabletop (dnd) seed **56002**, turn 1, **Ask what they want** (or the same Ask chip the walk picks on that seed after creation Quick start) the same way the walk starts a game (`buildNewGameState` / `stampOpening` / tabletop creation settle / `resolveTurnHeadless`, existing writer double, no paid call). On this branch before the fix the fixture must fail the same way the walk does: Try again after that pick (`packet-action` / `storyteller-retry-after-pick`, and/or `missing-action-id` / empty book). After the fix it must pass: the packet has a real spoke / talk action id and person target, `checkPacketInvariants` is null, there is no Try again page. Put the fixture under `src/__tests__/replayBank/`. Reuse walk helpers if they are already exported; do not add a second harness, and do not special-case the seed inside `openingEstablishment.ts` or the walk.
4. After the fix, `npx vitest run --config vitest.replayBank.config.ts src/__tests__/replayBank/randomWalk.bank.ts` must get past DnD seed 56002 turn 1 that Ask pick (named check: `SGM_RANDOM_WALK_COUNT=1` `SGM_RANDOM_WALK_TURNS=3`, then the default walk once). If the walk then fails on a *different* invariant, seed or turn, do not expand this brief and do not weaken the invariant. Record it in `C:\Users\littl\synapticgm-run-logs\62-walk-findings.md` and end `STATUS: STOP walk found further engine bugs (see 62-walk-findings.md)`.
5. Briefs 47 / 53 / 55 / 57 related tests still pass. Option counts stay exactly 3 on judged tabletop story turns. Tick this brief's checklist box in `00-README.md`.

## Duplication to remove

The bare opening Ask string beside the person-affordance Ask / Talk chips. One affordance source owns those chips. Do not keep a second nameless Ask list on the cover path, and do not add a `label:ask…` fallback stamp.

## Files you may read

- `src/game/openingEstablishment.ts` (`liveCoverPads`, cover finish path around 2244–2248, `coverSceneAffordanceChips`, `withOpeningPadChips`)
- `src/game/sceneAffordances.ts` (person `Talk to` / agenda Ask chips, `person:…:talk` / `:agenda`)
- `src/game/completedEventPacket.ts` (`checkPacketInvariants`, `storyChipTargetsAreReal`, `verbFromActionId`) — the checks stay
- `src/game/resolveTurn.ts` (brief 55 loud-fail block and brief 06 Try again only, to see which owner fires)
- `src/game/padUniverse.ts` / `src/game/choicePipeline.ts` only to see named Ask patterns — do not grow phrase matching
- `src/__tests__/replayBank/randomWalk.bank.ts` and `randomWalkInvariants.ts` — do not weaken
- `C:\Users\littl\synapticgm-run-logs\61-walk-findings.md`
- `docs/cursor-tasks/HISTORY.md` (H2, H7, H18)
- `docs/cursor-tasks/57-p11-opening-chips-need-action-ids.md` (prior leftover; Ask was not in that scope)

Open nothing else. If you need another file, stop and name it and why.

## Files you may change

- `src/game/openingEstablishment.ts`
- `src/game/sceneAffordances.ts` only if the opening Ask must reuse an existing person-chip helper already owned there (no second Ask builder, no new phrase list)
- a must-fail-first fixture under `src/__tests__/replayBank/` (for example `liveFail62DndOpeningAsk.bank.ts`)
- `docs/cursor-tasks/00-README.md` (tick this brief)

If a changed `src/game/` file has an edge twin, run `npm run sync:gm-edge` and commit the twins. Never hand-edit a twin.

Nothing else. Do not change the walk's `packet-action` / `storyteller-retry-after-pick` check, do not reopen brief 61's travel pad ids, do not edit Search found-id stamping (59), and do not weaken `checkPacketInvariants`.

## Edge twins

`openingEstablishment.ts` / `sceneAffordances.ts` may have twins under `supabase/functions/_shared/gm/`. If you change a source that has a twin, `npm run sync:gm-edge` and `npm run check:gm-edge`. If gm-turn imports the changed module, `npm run check:gm-turn`. Say in the PR body whether a gm-turn deploy is needed.

## Acceptance criteria

- The seed-56002 turn 1 Ask fixture fails on this branch before the fix and passes after.
- After that Ask, Try again does not paint; the packet has a real person action id and target; `checkPacketInvariants` is null.
- The named walk gets past that turn. A later, different walk failure is recorded, not swallowed.
- No bare pickable `"Ask what they want"` without a chip; no `label:` stamp; no phrase / word list; no seed-56002 special case; no weakened invariant.
- Tabletop scene option count stays exactly 3. Checklist box ticked.

## How to verify

- `npx vitest run --config vitest.replayBank.config.ts src/__tests__/replayBank/liveFail62DndOpeningAsk.bank.ts` (or the path you added): red before, green after.
- Named walk: `SGM_RANDOM_WALK_COUNT=1` `SGM_RANDOM_WALK_TURNS=3` `npx vitest run --config vitest.replayBank.config.ts src/__tests__/replayBank/randomWalk.bank.ts`, then the default walk once.
- Targeted 47 / 55 / 57 Ask or opening-chip tests that already exist.
- `npm run check:gm-edge` (and `check:gm-turn` if gm-turn changed).
- Real check (Synapticgm or John, after review; Cursor doesn't run it): a person-read live tabletop game on www.synapticgm.com. After Character Setup, the opening Ask (if offered) must name a present person, get a real beat, and never paint Try again from a missing action id. Count exactly 3 options on judged story turns.

## Forbidden

- Weakening or skipping the walk's `packet-action` / `storyteller-retry-after-pick` check, or `checkPacketInvariants` / the brief 55 loud fail (including an opening-only exemption).
- A regex or word list over "Ask what they want", or stamping `label:ask…` as a fake action id (H2).
- A second Ask chip builder, canned want prose, or a hidden retry (H5, H6, H7).
- A special case for seed 56002, a try/catch, or a downstream guard in the walk only.
- Fixing brief 61, 60, 59, 58, or 57 leftovers outside opening Ask in this brief.
- Running any script, autoplay or live drive that calls a model, or putting an OpenRouter key in the repo.
- Never touch `C:\Users\littl\OneDrive\Documents\synapticgm\game\project`. Never print secrets. No Cursor cloud agents. No Fireworks or Gemini.

## Suggested model

Top model to plan (3–6 lines naming the bare Ask string on the cover path, why `withOpeningPadChips` leaves it without a chip, which person affordance replaces it, and the seed-56002 fixture). Auto to edit. Don't switch into plan mode or end after writing a plan; implement in this same session.

## Branch and PR

Work on the runner's local batch branch (`local/runner-batch`). One PR for this brief only. Every commit subject starts with `[62] `. Tick this brief's checklist box in `docs/cursor-tasks/00-README.md` in the same commits. Don't merge, don't deploy, don't `git push`, and don't run `gh` write commands from this Cursor session. The runner, not this session, ships the remaining batch (57–61 already committed or briefed, then 62) and may deploy gm-turn under John's standing yes.

Write the PR body to `C:\Users\littl\synapticgm-run-logs\62-pr-body.md`. It should cover how this differs from 47, 53, 55 and 57; the before and after fixture runs; walk results; and whether gm-turn deploy is needed.

Leave the tree clean. Your very last line must be exactly one of: `STATUS: DONE <commit sha(s)>` | `STATUS: SKIPPED <reason>` | `STATUS: STOP <reason>`.
