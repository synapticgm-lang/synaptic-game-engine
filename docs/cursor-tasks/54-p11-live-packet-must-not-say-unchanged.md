# 54 — The live writer packet must not call a committed pick "unchanged"

**Phase:** Follow-up to brief 47 after batch #97 live FAIL (30 Nov 2026)  
**Depends on:** 47 (on main, PR #97, `692533fa`, gm-turn v425)  
**Who does it:** Cursor, in a fresh chat  
**Gate:** gm-turn deploy needs John's yes.

Read `docs/cursor-tasks/00-README.md`, `docs/cursor-tasks/CODING.md`, `docs/cursor-tasks/HISTORY.md` and `docs/cursor-tasks/DUPLICATION.md` first. Their rules apply here and win over anything in this brief.

Method: follow CODING.md (house rules for Cursor, root cause first, test first, verify before "done", one source and no duplication). Check DUPLICATION.md for the copies this brief removes.

## Goal

The writer packet for a committed pick describes that pick honestly — the same action id, verb, target ids and outcome the engine just committed — so the hosted writer is not told "facts did not change" when the player chose an origin or asked to take their bearings. Brief 47's packet now carries action ids; that is not enough if `resolveOutcome` then marks the event `unchanged`.

## Background

Batch #97 (briefs 47–50, merged `692533fa`, gm-turn v425) live-checked on 29 Nov 23:47–00:02 UK. Option counts were exact 4/4/3. Tabletop PASS. LitRPG and RPG FAIL. Brief 47's tests (`playtest47HonourPickedAction`, 5/5) passed locally; the honour fix does not hold live.

Live tapes (read these; build the test from them, not from a made-up Ask chip):

- `C:\Users\littl\synapticgm-live-checks\LIVE-batch97-litrpg-20261129-2350.md`
- `C:\Users\littl\synapticgm-live-checks\LIVE-batch97-rpg-20261129-2354.md`
- Run folders: `scripts/ai-player-browser/runs/2026-11-29T23-47-59` (LitRPG) and `2026-11-29T23-53-04` (RPG)

**RPG T1 — Quick start.** The book already had the Ortleholt Road opening and the origin pad. The player picked Quick start. In 6.7s a new bubble painted: `Osbert Wainwright stood still. Nothing changed at Ortleholt Road. Vessa stayed silent.` That is not a committed origin result, and it is not an honest Try again. #96 RPG T1 on the same pad reprinted the opening and wait-timed-out (~90s, no new bubble). Brief 47 (`8ce900c2`) stopped the silent return and fell through to the writer once page 1 was already written. The new bubble is the fall-through; the prose is a no-op.

**LitRPG T5 — Get your bearings in Cottershaw Loft.** GM: `Avery Walsh said what they had to say, and the words landed in the room and stopped there. Joss let the silence sit…` — a talk/silence beat, not a look at the loft. T6 repeated the same label and was nearer a look (model variance on a useless verb). T2 Keep your own kit and T4 Choose Bard were closer to the pick; the T5 miss is enough to fail brief 47's person-read test.

**Why the live path differs from the tested path**

The five brief-47 tests never call `resolveTurn`, never call `commitOfferedTurn`, never build `formatWriterFacingEvent` for outcome, and never use Get bearings or a live #97 packet. They only check that a hand-stamped pad yields an action id (Ask, rumour `sign:`, origin after `stepOriginCreation`, entityId kept). That is why 5/5 can pass and live still fail.

The live client path (brief 17) builds a typed writer request and hosted gm-turn sends it. The lie is already in that packet:

1. **Origin / Quick start → `outcome: 'unchanged'`.** `stepOriginCreation` does commit an origin. `resolveTurn` stamps `origin:<id>` and falls through to the writer (`8ce900c2`, around lines 999–1071). `commitOfferedTurn` then nulls `offeredPad` (`playTranscript.ts` around line 359), but `resolveActionIdFromState` still maps the label `Quick start` to `origin:<id>` when `character.origin` is set (lines 459–462). `verbFromActionId` correctly returns `chose` (line 370). Then `resolveOutcome` (lines 1088–1139) has no branch for `chose` (or for a generic `acted`) and **returns `'unchanged'`**. `EventOutcome` (lines 101–122) has no `chose`. `formatWriterFacingEvent` (lines 1673–1676) then tells the writer: `Committed facts did not change this turn — say that honestly in new words; do not paste the previous beat.` The #97 RPG T1 stall is that instruction written as prose. The origin *was* committed; the packet is what is wrong.

2. **Get your bearings is not a look in the packet.** The live T5 chip comes from the place-bound opening objective (`placeBoundOpenStepChip` in `sceneAffordances.ts`, used around lines 572–578). The pad hard-codes `actionId: 'quest:open-step:act'` and `entityId: 'quest:open-step'`. Brief 48 already stores `placeId` on that objective. `verbFromActionId` treats kind `quest` (not `quest-route`) as unknown and returns `acted` (lines 441–442). `resolveOutcome` then returns `unchanged` again. `extractTargetIds` does not turn `quest:open-step:act` into the place id. The writer is told that Avery `acted`, outcome unchanged, with Joss still in the CAST as a witness — a talk/silence beat is a predictable miss. Do not fix this with a word list over "bearings" / "look around". Bind the existing open-step chip to the step's place id (and a look/inspect verb already in `verbFromActionId`, e.g. the `INTENT_LOOK_AROUND` / `inspected` family), then let `resolveOutcome` follow that verb.

The hosted edge copy of `completedEventPacket.ts` was synced in #97; this is not an unsynced-twin bug for the packet. (`tokenProse.ts` on the edge is still a SpokenLine stub, and `factGate.ts` has no edge copy — relevant only if you find the opening miss or the T2/T4 stubs share this packet path. See below.)

### LitRPG opening writer-miss (check; do not grow this brief unless it is the same path)

#97 LitRPG opened on exactly `The storyteller didn't answer — Try again`, then T1 Try again recovered the Cottershaw Loft opening. #96 LitRPG and the morning baseline opened on a real first page (Caldervale Watchtower / Ruddwick Wagon) with no miss. That is worse than baseline on this tape.

A cheap diff of `232a4f03..692533fa` does **not** pin one 47–50 commit as the cause of that miss. Brief 47's `resolveTurn` change is the RPG origin fall-through; it does not change the LitRPG `paintLiveOpeningPage` call sites. Brief 49's reprint reject (`isAlreadyShownStoryReprint`) is an exact body match on the already-shown log id — it would not empty a new opening. Brief 50 tightened client `tokenProse` / `factGate`; those could empty a draft, but that is a hypothesis, not a pin. If you can show the live opening packet was marked `unchanged` or emptied by the same acceptance path, fix that here and name the commit. If you cannot, say so in the PR and stop. Do not add a retry, a fallback page, or a second opening writer.

### Out of scope (do not expand this brief)

- Mid-clause stubs on LitRPG T2 (`kept their own two hands Joss did not shout`, `by the door,.`) and T4 (`air. stayed there`) are brief 50's leftover: 50's tests did not use these live sentences. Only touch that tidy if you prove it is this packet/outcome bug.
- `You gain 150 XP.` in the T2 book is brief 52 (not in #97). Leave it.
- Briefs 51–53 are still open; do not implement them here.
- Do not revert PR #97.

**Previous attempts:** HISTORY H2 (phrase recognisers and verb lists beside action ids — briefs 12, 14, 47 already moved clicks onto ids; do not bring a label matcher back), H5 (do not add a canned-stall filter, last-resort filler, or regex over "Nothing changed" / "stayed silent"), H6 (no hidden retry on writer-miss), H7 (openings: honest Try again is already the miss page; do not stitch a canned opening), H10 (brief 49's already-shown id stays; do not add an overlap warden). The failed approach to repeat is "tell the model the action id and trust it" while `outcome` still says unchanged, plus tests that never build the live packet.

## Duplication to remove

None expected. Extend the existing packet (`resolveOutcome`, `verbFromActionId`, `extractTargetIds`) and, if needed, the existing open-step chip in `sceneAffordances.ts`. Do not add a second writer packet, a second outcome helper, or a prose scrub.

## Files you may read

- The three live reports and two run folders named in Background (including `turns.jsonl`)
- src/game/completedEventPacket.ts
- src/game/sceneAffordances.ts (`placeBoundOpenStepChip` and the open-step chip it feeds)
- src/game/resolveTurn.ts (only the origin / Quick start fall-through and the stage that builds the writer request)
- src/game/playTranscript.ts (`commitOfferedTurn` only)
- src/game/playtest47HonourPickedAction.test.ts (what 47 already pins — do not weaken it)
- src/game/rules/rpgOrigin.ts and src/game/storyRpgProgress.ts (how Quick start commits an origin)
- src/game/liveOpening.ts (how the bearings objective gets its `placeId` — brief 48)

Open nothing else. If you need another file, stop and name it and why.

## Files you may change

- src/game/completedEventPacket.ts (you may export the existing `resolveOutcome` so the test can call it; do not add a second outcome helper)
- src/game/sceneAffordances.ts (only the open-step chip's action id / entityId so the packet can name the place; no new pad builder)
- targeted tests for those files (one new test file built from the #97 live packets is expected)
- edge twins only via `npm run sync:gm-edge`

Nothing else, and no new files except those listed. If you need another file only to hang a test host off the existing `callGm` override so `resolveTurn` can run without a paid call, stop and name it and why before changing it.

## Edge twins

`completedEventPacket.ts` has a twin in `supabase/functions/_shared/gm/`. If you change the `src/game/` file, run `npm run sync:gm-edge` and commit the regenerated twin with it. Never hand-edit a twin. `sceneAffordances.ts` has no twin. The PR must then say "gm-turn deploy needed — John's yes required".

## Acceptance criteria

The sanity test must build the real live writer packet and call `resolveOutcome` (export the existing function if it is not already exported) for both failing verbs. There is no `verify:packet` or `verify-sealed-packet` script in this repo; do not invent one or treat a missing script as the test. Fail the packet, not the wording: assert ids, verb, outcome and the writer-facing instruction. No word lists or regex scrubs.

- **Quick start / origin (`chose`).** From the #97 RPG T1 live action (salt-road-heist, opening already on the book, pick Quick start, after `stepOriginCreation` and `commitOfferedTurn`): call `resolveOutcome` on verb `chose` and assert it is not `unchanged`. Also build the same writer packet `resolveTurn` sends (`buildCompletedEventPacket` / `buildWriterRequest`). The packet must carry `actionId` `origin:<committed origin>`, verb `chose`, an outcome that is not `unchanged`, and `formatWriterFacingEvent` must not contain the line `Committed facts did not change this turn`. If `resolveTurn` can be driven through the origin fall-through with a test double for the GM (no paid OpenRouter call), do that as well so `commitOfferedTurn` clearing `offeredPad` is on the path. Do not mock `resolveOutcome`.
- **Get bearings (quest open-step).** From the #97 LitRPG T5 live action (here Cottershaw Loft, pick `Get your bearings in Cottershaw Loft`, chip produced the way the live pad is — `placeBoundOpenStepChip` / `engineChips`, not a hand-invented Ask id): call `resolveOutcome` on the verb that chip now resolves to, and build the live writer packet the same way. It must be a look/inspect verb already in `verbFromActionId`, with target ids that include the place, outcome not `unchanged`, and the writer-facing text must not instruct a no-op. It must not treat the pick as talk (`spoke`) or as `quest:open-step:act` with no place.
- Brief 47's existing 5 tests still pass. Exact option counts stay 4 LitRPG / 4 RPG / 3 tabletop on judged story turns.
- No new word list, phrase regex, overlap warden, cooldown, retry, or canned fallback prose.

## How to verify

- Sanity only, not proof: `npm run typecheck`, `npm run lint`, and the targeted tests (`npx vitest run <changed test files>` including the new #97-packet test and `src/game/playtest47HonourPickedAction.test.ts`).
- `npm run check:gm-edge` must print "edge copies match". If gm-turn code changed, `npm run check:gm-turn` must pass.
- Real check (Synapticgm or John, after review; Cursor does not run it): a person-read live game on www.synapticgm.com in all three modes after the deploy. RPG must pick Quick start on the origin pad once page 1 is already written: the next bubble must be a committed origin/setup result or an honest Try again, not a "nothing changed / stayed silent" stall. LitRPG must pick Get your bearings in the present place: the beat must be a look at that place, not a talk/silence with the CAST. List every beat whose prose ignores the pick. Do not claim 50 or 52 are fixed.

## Forbidden

- Do not revert PR #97 or briefs 47–50 as a bundle. If one later line is at fault, name it; do not revert the honour work.
- Do not add a regex or word list over prose or chip labels (no "Nothing changed", "stayed silent", "bearings", "look around" filters).
- Do not add an overlap warden, cooldown, hidden retry, or last-resort filler (H3, H5, H6, H10).
- Do not put an OpenRouter key in the repo or run a paid live/40-turn game from this Cursor session.
- Never touch `C:\Users\littl\OneDrive\Documents\synapticgm\game\project`. Never print secrets. No Cursor cloud agents. No Fireworks or Gemini.

## Suggested model

Top to plan (3–6 lines naming the ledger entries and the packet fields you will change). Auto to edit. Do not switch into plan mode or end after writing a plan; implement in this same session.

## Branch and PR

Work on the runner's local batch branch (`local/runner-batch`). One PR for this brief only. Every commit subject starts with `[54] `. Tick this brief's checklist box in `docs/cursor-tasks/00-README.md` in the same commits. Do not merge, do not deploy, do not `git push`, and do not run `gh` write commands from this Cursor session. The runner, not this session, ships the batch and may deploy gm-turn under John's standing yes (including t2198u for this batch). Write the PR body you would have used to `C:\Users\littl\synapticgm-run-logs\54-pr-body.md` (how this differs from brief 47, duplication removed, root cause, files changed and why any extra file, sanity results, what the live check should look at, `gm-turn deploy needed` if the packet twin or gm-turn changed). Leave the tree clean. Your very last line must be exactly one of: `STATUS: DONE <commit sha(s)>` | `STATUS: SKIPPED <reason>` | `STATUS: STOP <reason>`.
