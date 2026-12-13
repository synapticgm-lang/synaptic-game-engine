# SynapticGM Cursor task pack

Written 27 November 2026 (Europe/London) by Synapticgm from the living plan, "SynapticGM plan to get the game running" (Grok Bot Page f581bcfa). Main was `9ab6b311` when this pack was written. Line numbers in the briefs come from the 16 Nov patch audit and may have moved, so find code by its name, not its line number.

## Read CODING.md, HISTORY.md and DUPLICATION.md first (John, 27 Nov)

At the start of **every** brief, every Cursor chat reads these three files before the brief:
- **`CODING.md`**: how to code here. It has John's **House rules for Cursor** (tidy coding, token efficiency and loops, approval gates, money and secrets, the never-touch path, wording), then root cause first, test first, verify before "done", and the one-source rule. Every brief has a `Method: follow CODING.md` line.
- **`HISTORY.md`**: every earlier attempt at each recurring problem and why it came back. Only move forward.
- **`DUPLICATION.md`**: every known duplicate (logic, data, rules, facts, counts), its single source, and the brief that removes it.

From HISTORY.md:
- In the plan (the 3–6 lines before editing), name the ledger entries the brief touches.
- **The PR body must have a "How this differs from earlier attempts" section.** Name each matching ledger entry and say in one or two lines why this change won't repeat it.
- **Never reintroduce removed code.** That includes proseWarden or any final-prose "warden", stitch banks, fallback prose, hidden retries or re-asks, option cooldowns, streak caps, filler pools and phrase recognisers, under any name. If the fix seems to need one of them back, stop and report.
- **Two strikes:** if the brief's problem matches a ledger entry whose approach has already failed twice, and your plan is the same approach, stop and report. Don't retry it.
- **No loops:** one fix attempt per failing check. If the same check fails again, stop. Never run an autoplay, gate or watch loop to "keep fixing until green".

## How to use this pack

1. **One fresh Cursor chat per brief.** Never carry on with a second brief in the same chat.
2. In the new chat, @-mention this README, CODING.md, HISTORY.md, DUPLICATION.md and the brief, for example `@docs/cursor-tasks/00-README.md @docs/cursor-tasks/CODING.md @docs/cursor-tasks/HISTORY.md @docs/cursor-tasks/DUPLICATION.md @docs/cursor-tasks/01-hooks-as-data-schema.md`, and say "Do this brief."
3. **Model:**
   - Use **Auto** (or a cheaper model) for routine edits, searches, renames, deletions and test rewrites.
   - Use the **top model** only to plan a change (the first message of a brief marked "Top model to plan"), or when the same error comes back after a fix. Then switch back to Auto.
4. **Read and change only the files the brief names.** `.cursorignore` on main keeps build output, `node_modules`, assets, large data and logs out of context. Respect it, and don't @-mention ignored folders.
5. Before you edit, Cursor states its plan in 3–6 lines: the goal, the exact files, and how it will check the work.
6. Finish with **one PR for this brief**, named as the brief says. **Never merge and never deploy.** Synapticgm reviews and merges one PR at a time. A gm-turn deploy needs John's yes.
7. Tick the box in the checklist below in the same PR (`[ ]` → `[x]` means the PR is open, not merged). Synapticgm marks it merged.

### Stop and report (don't push on) when:
- the problem matches a HISTORY.md entry whose approach has failed twice, and your plan is that approach again;
- your fix would bring back something HISTORY.md says was removed;
- the brief needs a file it doesn't list (name the file and the reason);
- the same error comes back after one fix (switch to the top model once; if it comes back again, stop);
- the only way to pass looks like a word list, phrase regex, name list, special case, timer or canned text;
- the change would add a second copy of logic, data, rules or facts, or a hand-written edge twin (see DUPLICATION.md);
- a secret, API key, OpenRouter call, payment, live game or deploy seems needed;
- the change would touch PYOA prose, or would grow past roughly 600 changed lines (propose a split instead);
- a brief's background turns out to be wrong about the code (report what you found).

## Global rules (every brief inherits these, and they win over the brief)

**House rules.** John's house rules for Cursor are in `CODING.md` ("House rules for Cursor"), and they apply to every brief alongside the rules below.

**One source, no duplication (John, 27 Nov)**
- Never add a second copy of logic, data, rules, facts, constants, prompt text or a validator, under any name. Find the single source in `DUPLICATION.md` and extend it.
- If a copy is truly unavoidable (the Deno edge runtime can't import `src/`), it must be generated from the source by a script, with a check that fails on drift. No hand copies. The PR must justify it.
- Every PR has a **"Duplication removed"** section listing each copy it deleted (file:symbol), or "none" with a reason. A PR that adds a copy fails review.
- When a brief touches a file listed in `DUPLICATION.md`, it deletes the copies listed for that brief.

**Fix the root cause**
- Root-cause fixes only. Name the failing layer (screen, network, AI output, database, or the code that owns the wrong fact) before changing anything.
- Phrase- or case-specific patterns fail review. That covers a new regex over English words, a word, name or verb list, a check for one NPC, quest or campaign, fixed player-facing text, a turn threshold, or a hidden retry. Removing these is always welcome.
- Tests that pin a broken rule get deleted, not kept green.
- Follow the existing structure and naming. Leave no `_v2`, `_new`, `_old` or copy files. Delete dead code, debug logs and temp files you created. Keep one source of truth for config and data. Make small commits that say what changed and why.

**Game rules**
- Every game start is live AI prose. No fixed opening pages and no fallback text.
- Quests adapt to the story, and names and places change between games.
- LitRPG and RPG get exactly 4 options and tabletop gets exactly 3. One function owns the count.
- Origin and setup are their own step before turn 1. Setup buttons never mix with scene buttons.
- No safety timers, backstops, turn thresholds, streak caps, or cooldowns that remove an option. Repeated options stay on screen and are only ranked lower (John, 27 Nov). There is no 5-turn cooldown.
- Free text always works, including speech in fights.
- Tabletop follows SRD 5.2 as written, with no house rules John hasn't approved.
- Never use the phrase "Dungeons & Dragons" (or a D&D mark) in the product.
- No pixel art. CC0 assets are fine.
- Kobold Press / OGL 1.0a content stays out (John, 27 Nov). The game uses the free CC-BY, CC0 and ORC library already collected.

**Models, money and secrets**
- No Fireworks. No Gemini.
- Use OpenRouter only when John says so. Cursor never runs a script, autoplay, live-drive or test that calls a paid model.
- Never print, echo, log or commit a secret. Use env vars only, and don't rotate the OpenRouter key.
- Spend nothing. John is on a tight budget.
- No Cursor cloud agents.

**Data and training**
- Training capture is opt-in and defaults to OFF for other players. Strip credentials, personal information and provider reasoning.
- Leave PYOA prose untouched without John's go. PYOA is excluded from training.
- Never touch `C:\Users\littl\OneDrive\Documents\synapticgm\game\project`. If that's the folder open in Cursor, only make the brief's edits on its branch, and never move, delete, clean (`git clean`, `reset --hard`) or back up that folder. Backups go to Google Drive, never OneDrive.
- Bought assets (for example the GameDev Market UI kits) need the no-extraction line in the terms (brief 11), and are never exposed as a download.

**Proof**
- Offline tests, unit builds and scripts are a sanity check only. They never prove a fix.
- The real check is a short live game on www.synapticgm.com (or the PR's Vercel preview, if one exists), focused on prose and read by a person. Synapticgm or John runs it after review. It costs about a penny per 20 turns.
- The paid 40-turn run in all 3 modes happens once, after phases 1–4 (and R9) are merged, and only with John's yes (brief 38).
- **Acceptance needs a person-read live game.** A person (Synapticgm or John) plays it and reads the prose of every turn checked, and counts the options on every turn: exactly 4 in LitRPG and RPG, exactly 3 in tabletop. Tests, replay banks, gate counts, fact-check pass rates and autoplay runs never count as acceptance on their own (HISTORY.md H4). A brief is not ticked as merged until that read is written up.
- Never claim more than was checked.

**Edge twins**
- Many `src/game/` files have generated copies under `supabase/functions/_shared/gm/` (157 files on `9ab6b311`, 16 of them hand-written stubs that brief 39 removes). Never hand-edit those copies, and never add a new hand stub. Run `npm run sync:gm-edge` and check with `npm run check:gm-edge`. A PR that changes `supabase/functions/` needs a gm-turn deploy, and that needs John's yes.

**Sanity commands** (allowed, but not proof): `npm run typecheck`, `npm run lint`, `npx vitest run <files>`, `npm run check:gm-edge`.

## Naming
- Branch: `cursor/<NN>-<slug>`, taken from the latest `main`.
- PR title: `[NN] <brief title>`.
- PR body: a "How this differs from earlier attempts" section (HISTORY.md entries), a "Duplication removed" section (DUPLICATION.md), "Structural decisions" if any (Synapticgm copies them into the project FACTS.md on the box, so don't create a FACTS.md in the repo), evidence pasted from fresh sanity runs (CODING.md section 3), the root cause and failing layer, the files changed, what was deleted, the sanity results, what the live check should look at, and "gm-turn deploy needed" when `supabase/functions/` changed.

## Order and checklist

Work top to bottom, and only start a brief once its dependencies are merged. The de-dup briefs 39–46 (27 Nov) are placed in order below, so the list is not in number order. The R9 briefs (15–17) are their own phase alongside phase 3 (John, 27 Nov). Interface quick repairs (34–35) and gear swap (24) can slot in any time they don't share files with an open brief. Gated briefs wait for John's yes.

- [ ] **01** [Hook cards as typed data: cast, place, offer, rite, beat order](01-hooks-as-data-schema.md) — Phase 1 (opening slices, part A)
- [x] **02** [Offers and rites read from data; delete the offer and rite parsers](02-offers-and-rites-as-data.md) — Phase 1 (opening slices, part B: concrete offer chips)
- [x] **03** [Per-game names and pronouns from cast data; delete the renamer and name guards](03-cast-names-pronouns-as-data.md) — Phase 1 (opening slices, part C: per-game names)
- [x] **04** [Opening scene quests come from the hook's beats, not text](04-scene-quests-from-hook-data.md) — Phase 1 (opening slices, part D: scene quests)
- [x] **05** [Page 1 gets its own writer request; honest Try again, no hidden retry](05-page1-own-request.md) — Phase 2 (opening slices: live AI page 1) — *gated: John's yes*
- [x] **06** [Delete canned fallback prose; speech rendered once as a typed beat](06-remove-canned-opening-text.md) — Phase 2 (no canned text) — *gated: John's yes* — *slices 1–2 open*
- [x] **07** [Campaign-name mojibake: fix the encoding at the source and stop storing the date in the save name](07-campaign-name-mojibake.md) — Small fix (Interface Q1)
- [x] **08** ['Rogue,.' display bug: find the real cause, then fix it there](08-rogue-comma-display.md) — Small fix (diagnose first) — *superseded: root cause found and fixed in PR #72 (fe232a0a, 28 Nov 2026): proseWarden.ts scrubInternalRefIds blanked bare tN tokens mid-sentence (map,.); guard proseWordHoles.test.ts; re-checked 13 Dec 2026: no 'Rogue,.' in code or run logs*
- [x] **09** [Credits page lists every source, including Transformers.js](09-credits-page-complete.md) — Side track (credits)
- [ ] **10** [Close draft PR #27 without merging](10-close-draft-pr-27.md) — Housekeeping (GitHub step, not Cursor) — *not Cursor*
- [ ] **11** [Terms: no-extraction line for bought assets](11-terms-no-extraction-line.md) — Legal copy (small) — *gated: John's yes*
- [x] **12** [Options carry a legal engine action id; the writer words them](12-p3-options-on-action-ids.md) — Phase 3, part A — *gated: John's yes*
- [x] **13** [One final function returns exactly 4 / 4 / 3 options](13-p3-one-433-function.md) — Phase 3, part B — *gated: John's yes*
- [x] **14** [Clicks and typed text resolve to action and item ids, not phrases](14-p3-clicks-and-typed-text-to-ids.md) — Phase 3, part C — *gated: John's yes*
- [x] **15** [Extract one resolveTurn with typed stages; live play calls it](15-r9-resolveturn-live.md) — R9 (own phase, alongside Phase 3), part A
- [x] **16** [Autoplay and live-drive call the same resolveTurn](16-r9-autoplay-livedrive-share-turn.md) — R9, part B
- [x] **17** [Client sends gm-turn a small typed writer request, not the whole save](17-r9-small-writer-request.md) — R9, part C — *gated: John's yes*
- [ ] **39** [Edge twins: generated only, no hand stubs, drift fails the build](39-dedup-edge-twins-generated-only.md) — De-dup (after R9 part C) — *gated: John's yes*
- [x] **47** [The written beat honours the action and target that were just committed](47-p11-honour-the-picked-action.md) — LONG40 root-cause, part A (after 39; John 29 Nov: write these seven instead of reverting #96)
- [x] **48** [Next options come from the scene after the committed action, not a stale pad](48-p11-loops-from-stale-scene-state.md) — LONG40 root-cause, part B (after 47)
- [x] **49** [A new GM bubble is a new beat, not the last paragraph again](49-p11-no-repeated-paragraphs.md) — LONG40 root-cause, part C (after 47 and 48)
- [x] **50** [Story text is whole sentences; item and name slots are filled or dropped](50-p11-no-stitched-pads-or-empty-slots.md) — LONG40 root-cause, part D (after 47)
- [x] **51** [Search commits what was found (or that nothing was); the writer may only bind those ids](51-p11-search-commits-found-ids.md) — LONG40 root-cause, part E (after 47)
- [x] **52** [XP awards stay on the system log; do not inject "You gain N XP." into the story](52-p11-xp-stays-on-the-system-log.md) — LONG40 root-cause, part F
- [x] **53** [Ask chips use a player-facing topic from the agenda, not a raw want sentence](53-p11-ask-chips-use-a-player-facing-topic.md) — LONG40 root-cause, part G
- [x] **54** [The live writer packet must not call a committed pick "unchanged"](54-p11-live-packet-must-not-say-unchanged.md) — Follow-up to 47 after batch #97 live FAIL
- [x] **55** [Every player action has its own outcome; a broken packet fails loudly, never "unchanged"](55-p11-exhaustive-outcomes-fail-loud.md) — Root-cause follow-up to 47 and 54 (after 54) — *gm-turn deploy: John's yes*
- [x] **56** [Random-walk engine tests: hundreds of seeded games, no model calls, invariants every turn](56-p11-random-walk-engine-invariants.md) — Root-cause testing (after 55)
- [x] **57** [Opening scene chips must carry action ids; a real Search must not fail loud](57-p11-opening-chips-need-action-ids.md) — Follow-up to 56 walk STOP (Search seed 56000)
- [x] **58** [Completing the opening journal must not end the main quest](58-p11-opening-journal-is-not-main-end.md) — Follow-up to 56 / live #98 early end
- [x] **59** [Search may only stamp found ids that exist in state after the commit](59-p11-search-found-ids-must-exist-in-state.md) — Follow-up to 57 walk STOP (seed 56000 kit:jerkin)
- [x] **60** [After settling an RPG origin, option-count must not judge the origin row as a scene pad](60-p11-origin-row-is-not-scene-option-count.md) — Follow-up to 59 walk STOP (RPG seed 56001 origin:acolyte got 5 want 4)
- [ ] **61** [After travel that changes place, the next chip-set must not be the previous turn's](61-p11-chip-set-after-travel-must-change.md) — Follow-up to 60 walk STOP (RPG seed 56001 exit:sr-hub-caravan:travel chip-set-stale) — *failed: REVIEW STOP 1 Dec; tag `failed-61`; superseded by 64*
- [x] **62** [Opening Ask must bind a present person; bare Ask what they want must not fail loud](62-p11-opening-ask-needs-person-action-id.md) — Follow-up to 61 walk STOP (DnD seed 56002 Ask what they want packet-action / storyteller-retry-after-pick)
- [ ] **63** [The live opening pad must be the pad the player sees (every shown chip has an action id)](63-p11-live-opening-pad-is-the-shown-pad.md) — Follow-up to batch #100 live FAIL (opening/first-scene Search missing-action-id / label:, Try again loop) — *`aec4c116` is NOT REVIEW OK; must not ship (second pad rebuild `restampLiveOpeningPad`, H2 phrase regexes; its fixture green came from the catch path). Not reverted; re-review after 65.*
- [ ] **64** [After place-changing travel, the next pad must use committed HERE (not the previous place's Search)](64-p11-post-travel-chips-use-committed-here.md) — Follow-up to 62/63 walk STOP (RPG seed 56001 exit:sr-hub-caravan:travel chip-set-stale; previous-place Search; do not revive failed-61) — *superseded by 65 for the 56001 T3 chip-set-stale (that was the incomplete writer double); do not implement as the travel fix*
- [x] **65** [The replay-bank writer double must return the live GmResult (one source: `processGmCompletion`)](65-p11-replay-writer-double-returns-live-gmresult.md) — Root-cause correction to the 57–64 walk/fixtures (double omits `rolls`/`imagePrompt`; every headless turn ran the catch path) — *test code only; no gm-turn deploy*
- [ ] **66** [The pad the player sees is the pad committed at that turn (typed chips, one owner, exact 4/4/3)](66-p11-shown-pad-is-the-committed-pad.md) — Follow-up to 65 real-path findings (double reply broke the writer contract; opening pad stamped before the turn commit; display re-fills the committed pad by label). Replaces 63's patch parts — *gm-turn deploy if a twin changes; branch must not ship until 66 is REVIEW OK* — *unticked 1 Dec: session ended STATUS: STOP (walk); 20e1d950 ticked it anyway. Review: `travelJourney.ts` `journeyActionIdForLabel` (~717) / `normalizeJourneyActionInput` (~2316) bind journey labels to ids by regex (H2). Replaced by 67.*
- [ ] **67** [Journey pads are typed chips where each pad is made (no label→id regex)](67-p11-journey-pads-typed-at-source.md) — Follow-up to 66 review (H2 journey regex; meeting chips read as `traveled`) — *gm-turn deploy if a twin changes; branch must not ship until 67 is REVIEW OK* — *unticked 1 Dec 15:05 UK: 67 landed `943b7e36` and ticked itself; review NOT OK. Commit still turns the typed id back into the label and recognises the click by phrase; liveFail67 finds Talk by `/^talk\b/i` and only asserts id-commit equals label-commit; edge stub does not export `journeyVerbForActionId` (deno TS2305; `check:gm-turn` false-pass). Replaced by 69.*
- [x] **68** [The walk's chip-set-stale check compares the pad the pick was made on with the pad after it](68-p11-walk-stale-check-same-pick.md) — Follow-up to 66 walk STOP (LitRPG 56000 T2 `journey:turn-back` round-trip misfire; the walk compared against the pad from two picks back) — *test code only; land before running 67*
- [ ] **69** [Offered journey chips commit from the typed record](69-p11-offered-journey-chips-commit-from-typed-record.md) — Follow-up to 67 review (offered click still recognised from the label; liveFail67 cannot fail; edge stub missing `journeyVerbForActionId`) — *gm-turn deploy needed if this lands; do not deploy or push; branch must not ship until 69 is REVIEW OK; [63] still must not ship* — *unticked 1 Dec 17:55 UK: 69 landed `503a6f99` and ticked itself; review NOT OK. `MEETING_FIGHT_APPROACH` includes `deal`, so offered Deal with the animal opens a fight; designed Deal-with at wildlife `at === 0` still slips. Fixture plants the encounter and expects fight opened. Do not retry 69.*
- [ ] **70** [The opening pad has one typed source of legal ids (Search included), is stamped at the committed turn, and Try again re-sends the real click](70-p11-legal-opening-pad-one-typed-source.md) — Follow-up to the batch #100 live FAIL and the 1 Dec Opus 5.5 diagnosis (the live builder `legalOpeningOptions` has no Search; `scene:*` ids have no verb on main; log options still read the old turn; Try again forgets the pad it was made on; 57 only fixed the walk's builder) — *gm-turn deploy needed if this lands (`completedEventPacket.ts`, `openingEstablishment.ts` twins); do not deploy or push; branch must not ship until 70 is REVIEW OK, [63] is gone, and 66's journey regex helpers are gone* — *unticked 1 Dec 19:30 UK: 70 landed and ticked itself, then ended STATUS: STOP. LitRPG 56000 alone opening had only Search / Look / Wait (3) against openingChoiceCount 4. Not filled. Not REVIEW OK. Do not tick 70 on the STOP.*
- [ ] **71** [The live opening legal list takes the existing LitRPG System status row (no fill)](71-p11-legal-opening-pad-takes-system-status.md) — Follow-up to 70 STOP (alone LitRPG opening short by one; collectSceneAffordances already emits INTENT_STATUS and the live list does not take it) — *do not deploy or push; branch must not ship until 71 is REVIEW OK; [63] still must not ship; 70 remains NOT REVIEW OK*

- [x] **18** [Delete count-based forced events](18-p4-remove-turn-timers.md) — Phase 4, part A
- [x] **19** [Repeated options stay on screen, ranked lower; remove the 5-turn cooldown and streak caps](19-p4-repeats-ranked-lower-no-cooldown.md) — Phase 4, part B (John's 27 Nov decision)
- [x] **41** [Mode rules live in the mode profile, not in inline mode checks](41-dedup-mode-profile-one-source.md) — De-dup (after Phase 4)
- [x] **20** [Look, wait, rest, refuse and plain travel never roll](20-p4-no-dice-on-plain-actions.md) — Phase 4, part C
- [x] **21** [Tabletop: build or import the character before page 1](21-p5-tabletop-character-first.md) — Phase 5, part A
- [x] **22** [Keep the whole pasted sheet; features, spells and XP to SRD 5.2 as written](22-p5-full-sheet-srd-xp-spells.md) — Phase 5, part B
- [x] **23** [Tabletop target choice in fights](23-p5-target-choice.md) — Phase 5, part C
- [x] **24** [One character window with equip and unequip in all three modes](24-p5-one-character-window-gear.md) — Phase 5, part D (can start any time)
- [x] **25** [Fact checker compares what the writer bound with what the engine committed](25-p6-fact-check-by-ids.md) — Phase 6, part A — *gated: John's yes*
- [x] **26** [Speech and quotes carry speaker and quote ids](26-p6-speech-and-quote-ids.md) — Phase 6, part B — *gated: John's yes*
- [ ] **40** [One writer packet built once per turn from committed state](40-dedup-one-writer-packet.md) — De-dup (after Phase 6) — *gated: John's yes*
- [ ] **42** [One people store keyed by NPC id](42-dedup-one-people-store.md) — De-dup (after brief 40) — *gated: John's yes*
- [ ] **43** [One place store keyed by place id](43-dedup-one-place-store.md) — De-dup (before brief 31) — *gated: John's yes*
- [ ] **27** [Paid balances, purchases and the free earn path on the server](27-p7-server-balances.md) — Phase 7 — *gated: John's yes*
- [x] **28** [One writer output contract and one validator](28-p8-one-output-contract.md) — Phase 8, part A — *gated: John's yes*
- [ ] **44** [Delete leftover prose guards and dead validators](44-dedup-delete-leftover-guards.md) — De-dup (after Phase 8 part A) — *gated: John's yes*
- [ ] **45** [One system-prompt builder and one writer call path](45-dedup-one-prompt-one-writer-path.md) — De-dup (after Phase 8 part A) — *gated: John's yes*
- [ ] **29** [Model profiles, a per-save language setting, and a 30-scenario conformance set](29-p8-model-profiles-language.md) — Phase 8, part B — *gated: John's yes*
- [x] **30** [Writer quest proposals reach the game; hubs offer several side jobs](30-p9-typed-proposals-hub-jobs.md) — Phase 9, part A — *gated: John's yes*
- [ ] **31** [Places carry a kind and role; map template by kind; shops, recruiting and dungeons reachable](31-p9-places-by-kind-reach.md) — Phase 9, part B
- [x] **32** [One Character Setup page before turn 1 in every mode](32-p10-character-setup-page.md) — Phase 10, part A
- [x] **33** [Remove setup-in-chat: stitched hall talk and name harvesting](33-p10-remove-chat-setup.md) — Phase 10, part B
- [x] **34** [Shared modal hook, tab strips that fit, staff chrome behind the staff check](34-ui-shared-modal-and-tabs.md) — Interface quick repairs (any time; avoid files in active briefs)
- [x] **35** [One toast stack, Themes Save bar, one currency formatter, honest merchant header](35-ui-toasts-themes-currency.md) — Interface quick repairs
- [x] **46** [One script per job; archive docs that restate replaced systems](46-dedup-dev-scripts-and-stale-docs.md) — De-dup housekeeping (any time; avoid files in active briefs)
- [ ] **36** [Player opt-in screen for training capture, default OFF](36-player-opt-in-screen.md) — Before other players (training) — *gated: John's yes*
- [ ] **37** [Phase 0 leftovers: server Gemini fallback, database metering, IP headers](37-phase0-leftovers.md) — Phase 0 leftovers — *gated: John's yes*
- [ ] **38** [Paid 40-turn live AI-prose run in all three modes](38-paid-40x3-prose-run.md) — Leftover: verification (not Cursor) — *not Cursor* — *gated: John's yes*


LONG40 root-cause briefs **47–53** were written 29 Nov 2026 after John's "write the seven root-cause briefs first instead" (do not revert PR #96). They sit after brief 39 in this checklist. They are numbered 47–53 because **40–46** are the existing de-dup briefs (most of those stay gated). Brief **54** is the 30 Nov follow-up after batch #97 (47–50) live FAIL: 47's tests passed but the live packet still marked Quick start and Get bearings `unchanged`. John approved the restart (11:32 UK, 30 Nov) and batch PR #98 (briefs 51–54) merged as `0cacf7a5`. Do not revert #97. Briefs **55–56** (30 Nov, John 12:35 UK, after a second opinion) replace one-verb-at-a-time packet patches: 55 makes outcomes exhaustive (no catch-all `unchanged`), requires real chip targets, and makes a broken packet fail loudly (no writer call; the player sees "Sorry, something backfired — try again" and the fault is logged). 56 adds no-model random-walk engine tests and the rule that every live failure becomes a fixture that fails before its fix. 56 STATUS: STOP on 30 Nov: the walk is committed (`fb945fc7`, `0b8348cc`) and found two engine bugs, recorded in `C:\Users\littl\synapticgm-run-logs\56-walk-findings.md`. Brief **57** fixes the first: LitRPG seed 56000 turn 1 "Search the area" built a packet with no action id because the opening cover pad is bare labels, and 55's loud fail fired. Brief **58** fixes the second: the #98 RPG early end, where completing `opening-live-journal` opened Main Quest Complete. Do not weaken 56's invariants to make the walk pass. PR #99 (`9ac161f2`, 30 Nov 16:07 UK) already merged 55, 56 and the 57–58 docs to main; the 57 implementation was not in that PR. 57 then landed locally (`32c635af`, `67ffa624`) and the walk got past missing-action-id but stopped on `search-found` / `id-not-in-state:kit:jerkin` (`C:\Users\littl\synapticgm-run-logs\57-walk-findings.md`). Brief **59** fixes that: Search may only stamp found ids that exist in state after the commit (same id on the inventory / loose-item record, or honest found-nothing). 59 landed locally (`1782bd3f`) and the named walk got past seed 56000 Search, then stopped on RPG seed 56001 turn 1 `origin:acolyte` / `option-count` `got 5 want 4` (`C:\Users\littl\synapticgm-run-logs\59-walk-findings.md`). Brief **60** fixes that: after an origin is settled, `isSetupOption` must still treat the origin row as setup, and the first scene pad must be exactly 4 (do not cap `originPad`, do not weaken the walk). 60 landed locally (`eb9fb40c`, `47433c2b`) and the named walk got past seed 56001 origin, then stopped on RPG seed 56001 turn 3 `exit:sr-hub-caravan:travel` / `chip-set-stale` (same Look / Wait / Search / travel action ids after a place-changing travel; `C:\Users\littl\synapticgm-run-logs\60-walk-findings.md`). Brief **61** fixes that: after travel that changes place, the next pad's chip action ids must differ from the previous turn's (fix at affordance / pad-commit / travel-HERE; do not weaken `chip-set-stale`, do not re-add cooldowns). 61 did not land: its self-review was REVIEW: STOP at 08:29 UK on 1 Dec (catch-path pad rebound papering over an undefined `result.rolls` throw, not a source fix); the commits are kept only at local tag `failed-61` (`0443ff92`) and the branch was reset. Brief **62** (docs `52ff20db`, from the walk on DnD seed 56002 turn 1 **Ask what they want**) is the walk / `stampOpening` form of the opening-chip class. Batch PR **#100** merged 41, 57, 58, 59 and 60 to main as `6e5c70b9` (1 Dec 08:44 UK) and gm-turn was deployed 426 ? 427. The live 4/4/3 then FAILED in all three modes: the opening (LitRPG, tabletop) and first-scene (RPG) Search chip had no union action id on the live paint path, 55 failed loud, and Try again looped on `story:try-again`. Same fault on #99 source; not a #100 regression. Brief **63** fixes it at the live source (the shown opening pad must be the committed pad, every shown chip has an action id, Try again by action id; it folds in 62's Ask on the live path). After 62/63, the named walk still STOPs on RPG seed 56001 turn 3 `chip-set-stale` with previous-place Search (`C:\Users\littl\synapticgm-run-logs\62-walk-findings.md`). Brief **64** owns that leftover at the happy-path HERE → pad source; do not revive `failed-61` catch-path pad rebound; do not weaken `chip-set-stale`. Do not revert #98, #99 or #100. **Correction (1 Dec ~10:15 UK, brief 65):** the 56001 turn 3 `chip-set-stale` was not a travel bug. The replay-bank writer double (`writerQueue.ts` `mockAiService(...).callGm`) returns `{ text, systemLog }` with no `rolls`/`imagePrompt`, so `resolveTurn.ts` throws at `result.rolls.map` (~2610) and the catch (`keepGmReplyAfterClientError`, ~4247) skips `commitOfferedTurn` on every headless turn. Brief **65** makes the double return `processGmCompletion` output and records the real-path results; it supersedes 64 for that finding (64 is kept, not implemented). With a full GmResult the walk fails LitRPG 56000 T1 Search (`packet-action` / `storyteller-retry-after-pick`) and `liveFail57` / `liveFail63` go red, so the greens for 57–63 were catch-path greens (H18). **`aec4c116` [63] is NOT REVIEW OK and must not ship**; `491c80d0` [62] and P01 `9f71ad8e` have no REVIEW: OK either. Ship-Batch pushes the whole branch, so any ship now would send [63] and [62] out with [46] and P01. Not reverted. **Update (1 Dec ~10:35 UK, brief 66):** 65's "first real finding" (LitRPG 56000 T1 Search Try again) was still the harness: `minimalTokenProseFromPacket` writes `fn: 'narration'` and refs not from the REF ENUM, so every reply is a writer miss. With a contract-valid reply, liveFail57/60/62/63 go green and the walk reaches LitRPG 56000 T2 (`Wait` shown without a chip: display re-runs `finalSceneOptions` over a 3-chip committed pad). The opening only works because of 63's `restampLiveOpeningPad` (liveFail63 3/3 red without it). Brief **66** owns one typed pad owner, the opening stamped at the committed turn, and Try again by action id. **The branch must not ship until 66 is REVIEW: OK and 63's patch parts are gone or replaced.** 64 stays superseded. **Update (1 Dec ~10:50 UK, brief 67):** 66 landed (`2338ef2e`, `cf3036f6`, `3d8377b0`, `20e1d950`; restamp deleted; typed pad owner), but its session ended STATUS: STOP and it added an H2 regex bind for journey pads, so 66 is unticked. The walk STOP at LitRPG 56000 T2 `journey:turn-back` `chip-set-stale` is a walk-wiring misfire, not a HERE fault: T1 travel changed the pad correctly, T2 Turn back returned to the starting place, and `snap` compares the after-pad with the pad from two picks back (`prevChipIds`). That needs a separate test-only brief 68. Brief 67 is the journey typed-chip fix. **The branch must not ship until 67 is REVIEW: OK.** **Order (1 Dec ~10:56 UK):** brief **68** (test only: `chip-set-stale` compares the pad the pick was made on with the pad after it, including turn 1; the two-picks-back compare goes) lands **before** 67 is run. Until then 67's named walk is still expected to STOP at the T2 turn-back misfire.

### Not briefed yet
- Phase 11 (nightly real-site playthrough) and Phase 12 (comic mode). Their cost is unknown and they need John's go.
- Interface larger redesigns R1 and R3–R7 (one Modal/Tabs system, Settings split, quieter in-game layout, one Map window, title-menu saves, mobile bar). These get briefed after 34–35.
- Later ideas 13–18 and the backlog on the plan Page.
- John-only items: the Play trader declaration (by 1 Feb 2027), the product name and logo, the legal-page placeholders, the key rotation, the second-person question, the 4/4/3 exceptions list, single versus several saves, a System store or NPC merchant, and guest play.

## Decisions

Behaviour choices are recorded once here, with a stable ID. Briefs cite the ID. Cursor never invents a ledger entry. A dated line names who decided and when.

### D-90a — Present people are addressable (5 Dec 2026)

Present people are addressable whether or not they have been met. `resolveAskTalkChip` accepts any present record, aligned with the affordance builder. There is no met-gate. Decided 5 Dec 2026 by Synapticgm as common sense; John was told the same day. Owner: `choicePipeline.ts` (`resolveAskTalkChip`) together with `sceneAffordances.ts`. Guard: a present unmet person chip (Stillroot Innkeep Mara in `verdantBlightLoop`) must resolve, not be flagged dead or unbound (brief 90, attempt 2).

### D-90b — Pinned PYOA spine exits stay through the rank cut (5 Dec 2026)

Pinned PYOA spine exits are reserved through the n-chip rank cut, in the single count owner (`finalSceneOptionChips` in `finalOptions.ts`). Do not add a second count layer. Decided 5 Dec 2026 by Synapticgm as common sense; John was told the same day. Guard: `q79SpinePad` (brief 90b) — a present-person Ask must not cut a legal spine exit such as Thornferry “Hear the coin offer”.

### D-93a - A failed road-meeting Talk keeps the meeting open (12 Dec 2026)

When Talk fails in a non-round (Story RPG) road meeting, the meeting stays open and Talk is marked spent on the `RoadEncounter` (a new field), so the player cannot re-roll Talk every turn. The next pad offers Face / Pay / Turn back. `simulateCombat` does not run on the failed-Talk turn, so no corpses, loot or `lastKill` appear on that page. A failed Talk costs nothing extra. A failed Flee is unchanged. This supersedes the q74-GATE / SUMMARY-29y rule that a refused parley forces the fight in non-round modes (round-mode tabletop is unchanged). Decided 12 Dec 2026 by John; common-sense defaults (no extra cost, Flee unchanged) by Synapticgm. Owner: `engineFight.ts` (`resolveEngineFight`, failed-parley branch) with the pad rule in `travelJourney.ts` (`encounterPadDefs`). Guard: brief 93b red (RPG 56001 salt-road-heist road thugs, Talk fails, no corpse ref, pad offers Face / Pay / Turn back and not Talk). Pins re-approved under this decision: `s83RootAMeetingChips` "a parley failure starts the fight" and replay `m7lap7` (`forcedBy: 'parley'`).

### D-93b - After a refused road-meeting Talk, "Talk to <leader>" stays as free dialogue (12 Dec 2026)

D-93a spends the parley chip only. The count owner may still fill the freed slot with the leader's ordinary "Talk to <leader>" chip (from `scenePresence.ts` `roadMeetingPeople`). That chip is plain dialogue: it makes no parley roll, cannot settle or close the meeting, and does not re-open the fight. So the pad after a refused Talk is Face / Pay / Turn back plus the ordinary Talk-to-leader chip (4 in RPG and LitRPG), and no new fourth meeting chip is added. Decided 12 Dec 2026 by Synapticgm as common sense (smallest change; it follows D-93a literally; ranking stays with brief 97); John was told the same day. Owner: `travelJourney.ts` `encounterPadDefs` (Talk approach dropped when talk is refused). Guard: brief 93b red (refused Talk pad keeps Face / Pay / Turn back, no parley chip, Talk-to-leader is dialogue only).

### D-94b - A sentence repair is bound to the turn's REF ENUM and replaces only its own slot (12 Dec 2026)

The one targeted sentence repair (H5/H6, brief 75) no longer comes back as unchecked plain prose. Its request carries the turn's REF ENUM (HERE and present ids) and its reply uses the same tagged token contract as Call 1 lines, so the same id gate that checks Call 1 decides HERE and present people. A reply that fails that gate, or cannot be bound, is dropped: the rejected sentence stays cut, with no second retry and no canned text. A kept repair replaces exactly the rejected sentence in its own slot, found with the shared quote-aware splitter, and is never placed inside another sentence's quoted speech. This supersedes brief 75's "one plain sentence" repair reply. Decided 12 Dec 2026 by Synapticgm (option (a) of the brief 94 question: code owns the page, no prompt-only fix); John said go ahead the same day. Owner: `writerTurn.ts` (`repairRejectedSentences`) with `gmSideRequests.ts` (`renderSentenceRepair`); edge twins by `sync:gm-edge`. Guard: brief 94b reds (tabletop 56002 T5 inn page; tabletop 56002 T15 Sorrel Dale speech splice).

### D-94d - Bare speech paints once with quote marks and a said-tag (12 Dec 2026)

A spoken line that reaches the painter with a bound speaker but none of the writer's own quote marks or said-tag (a `bare` line: the speaker came from the beat's sole `use: "speaker"` ref or a typed `speaker_tok`, or its written form was cleared because it failed the line checks) paints once as `<Speaker> said, "<words>"`, with the speaker's REF ENUM display painted the same way as any token. A line that carries the writer's own marks still paints exactly as written. A line whose speaker cannot be bound is not painted as speech. This narrows Brief 06's "code does not add quote marks or said-tags" to lines that already have them; no canned words are added, only marks and the tag for words the writer typed. Decided 12 Dec 2026 by Synapticgm (option (a) of the brief 94c residual: code owns the page); John said "Fix it" the same day (t2335u). Owner: `tokenProse.ts` (`renderTokenBeat`, the one painter, used by Call 1 and the repair path); edge twin by `sync:gm-edge`. Guard: brief 94d red (tabletop 56002 T14 repaired Sorrel Dale speech).


### D-95 - Look around surveys the current HERE and never moves the player (12 Dec 2026)

Look around (`INTENT_LOOK_AROUND`, packet verb `inspected`) is a survey of the place the player is already in. It never changes HERE, a journey leg or a here-spot. The page may describe what is in or around the current HERE, including a door, window or opening seen from where the player stands, but it must not show the player stepping through, entering, leaving or arriving anywhere while the packet HERE is unchanged. The check is the committed action id / packet verb and the packet's own place rows and movement fact (HERE unchanged before and after), never a word list of doors or rooms, never a prose scrub and never a writer-prompt-only instruction. A Look around line that the code can show, by ids, re-places the player is dropped through the existing one repair (D-94b), with no canned text. If the recorded body gives no id-based signal, stop and report rather than add a word list. Decided 12 Dec 2026 by Synapticgm as common sense from the 5 Dec play review Medium #8 (RPG 56001 T9); John approved the briefs the same day (t2337u). Owner: the live writer path that accepts the Look around page (`writerTurn.ts` `renderWriterDraft` / token line gate), bound to the packet from `completedEventPacket.ts`. Guard: brief 95 red (RPG 56001 T9 recorded body).

### D-97 - A present person's Talk chip is not traded away for wilds Hunt or Gather (12 Dec 2026)

A legal Talk chip for a present person (D-90a: addressable whether met or not) is a real scene action, not filler and not idle loiter. On a LitRPG (or Story RPG) wilds pad, Hunt and Gather may still take a filler or idle-loiter slot, or be added, but must not replace a present person's Talk chip, and the way-out guarantee in the single count owner must not replace that Talk chip with a moving way-out while another non-pinned slot can give way. Hunt, Gather and the way-out guarantee otherwise stay as they are (OPEN5/OPEN6/OPEN9, H1 counts 4/4/3, H3 repeats ranked lower, never removed). No second count layer. Decided 12 Dec 2026 by Synapticgm as common sense from D-90a and the listed `q79TalkTarget` must-fail-first; John approved the briefs the same day (t2337u). Owner: `choiceRanking.ts` wilds Hunt/Gather placement with `finalOptions.ts` `finalSceneOptionChips` way-out guarantee. Guard: `q79TalkTarget` must-fail-first (LitRPG Lowmarket, Hobb Barrow present).

### D-99 - Every System-row chip carries a typed action id, and the packet invariant stays strict (13 Dec 2026)

The LitRPG System row chips that are not scene chips (free stat points "+1 STR" ... "+1 CHA" and "Let the System choose", and any other row with the same shape, such as reward boxes) must reach the committed offered pad as typed chips with an action id, the same way the class offer does (`class:<id>`, `classOfferChips`). A click on one resolves to that id, the packet's verb comes from `verbFromActionId` (a typed kind, never a phrase scan), the settle step reads the typed id, and the Brief 55 packet invariant (`missing-action-id`, `unknown-verb`) stays exactly as strict as it is: it is not relaxed, skipped or given a label fallback. Fault: live 13 Dec 2026 (www.synapticgm.com, gm-turn v428), LitRPG turn 2 level-up stat pick showed "Sorry, something backfired - try again" on every pick and Try again looped, in 3 of 3 runs. Decided 13 Dec 2026 by Synapticgm as common sense; John said "Live live. Investigate the root of the issue and repair it" (t2346u). Owner: the one stat-chip source in `rules/abilityPoints.ts` (typed chips from `statChip` / `statPointPad`), the committed-pad owner that already carries class chips (`finalOptions.ts` / `playTranscript.ts` commitOfferedPad), and `completedEventPacket.ts` `verbFromActionId` for the new typed kind. Guard: Brief 99 red, driven through the live resolveTurn path (H18), never the arcDirector helper alone.

### D-100 - Every action reaches the packet with a typed id: special-row clicks carry chip ids, and only the free-typing box mints a typed-line id (13 Dec 2026)

Two paths still send an action with no packet action id, so the Brief 55 invariant fails `missing-action-id` and the player sees "Sorry, something backfired - try again" with a looping Try again. (A) Special ActionBar rows whose chips are labels only and never on `offeredPad.chips`: party recruit ("Ask <Name> to join you", `companions.ts recruitPad`), romance ("Tell <Name> how you feel", `storyRpgProgress.ts romancePad`), the RPG ending chip (`rpgEndingChip`), loose-item pick-up (`LooseItemsBar`), and any other row the trace finds with the same shape. Each becomes a typed chip at its one source (for example `recruit:<name>`, `romance:<name>`, `ending:rpg`, `pickup:<item id>`) carried on the committed pad beside the scene chips by the same path D-99 uses (`systemPromptChips` / `commitOfferedPad`), never counted in 4/4/3; the row sends the chip id; the settle step reads the id; `verbFromActionId` maps recruit and romance to spoke, ending to chose, pickup to looted. (B) Free text typed in the play box: README rule "Free text always works" and brief 14 ("typed text maps to ids using the engine's own lists") stand. A typed line that matches a committed chip (id or label) keeps that chip's id. Otherwise, and only when the input came from the free-typing box (an explicit typed source passed from CenterPanel through sendAction and resolveTurn, kept on Try again), the packet gets one id `typed:<IntentKind>` minted in one place from the engine's existing `parsePlayerIntent` result (no new word list). `verbFromActionId` maps it by an exhaustive switch over `IntentKind` to an existing EngineVerb: talk, refuse -> spoke; observe, search -> inspected; attack -> attacked; flee -> fled; rest -> waited; use_item, cast, other -> used; move -> traveled (the travel extras decide arrived / set out / blocked). A click is never given a typed-line id, so a future label-only button still fails loudly. The invariant itself is unchanged: not relaxed, skipped or given a label fallback. Decided 13 Dec 2026 by Synapticgm as common sense under John's go-ahead to finish Section 1 (t2358u), following the Brief 99 residuals. Owner: chip sources above, `playTranscript.ts commitOfferedPad`, `completedEventPacket.ts` (`verbFromActionId`, typed-line id), the typed-source plumbing in `CenterPanel.tsx` / `useGame.ts` / `resolveTurn.ts`. Guard: Brief 100 red on the live resolveTurn path (H18).

D-100 clarifications (13 Dec 2026, Synapticgm, after the Brief 100 plan stop): loose-item pick-up chips come from `looseItems.ts` (`pickup:<item id>`, beside `pickUpLooseItem`) and the early pick-up settle reads that id; the typed source is saved on `pendingWriterRetry` (`types.ts`, set by resolveTurn after the failure page is built) so Try again keeps it across reloads; romance chips ride the committed pad whatever the setting, while the row and the settle still check it; a repair-banner pick of the player's own clarified typed line keeps the typed source, and repair options that are chips send their chip id.
