# SynapticGM fix history: do not repeat this

Written 27 November 2026 (Europe/London) by Synapticgm for John's rule: the project only moves forward. **Every Cursor chat reads this file before the brief.**

## Lessons that are now rules

1. **A fix is only done when a person has read the prose in a live game** and counted the options (exactly 4 for LitRPG and RPG, exactly 3 for tabletop). Green tests, replay-bank scores, gate counts, fact-check pass rates and long autoplay runs that finish without errors have all been counted as proof before, and every time the prose was still broken when John played (H4).
2. **Delete the wrong layer; don't add a guard on top of it.** Most repeats came from adding a new filter, cap, sanitiser, validator or "warden" over output that a lower layer had already got wrong. The old layer then came back or fought the new one (H1, H5, H9, H10).
3. **No English word lists, phrase regexes, name lists or seed-specific special cases.** Each one fixed the case in front of it and broke the next game (H2, H7, H8).
4. **No hidden retries, re-asks, fallback prose or stitched text.** They were removed at least three times and came back each time (H5, H6).
5. **A removal must stay removed.** The PR proves it with an `rg` search that returns nothing, and later briefs must not re-add it under a new name. For example, proseWarden was retired on 27 Oct, then "Warden v2" was added on 31 Oct (H10).
6. **Fix the turn once, not three times.** The turn logic lives in `useGame`, `fateAutoplay` and `liveDrive`, with edge twins under `supabase/functions/_shared/gm/`. Fixes made in one copy went missing in the others (H11).
7. **One brief, one PR, one review, one merge.** The October merge waves had 26 merge reverts in four days (17–20 Oct). Autonomous fix loops (the 2–3 Nov FOURSLOT watch, gate-fix retries) burnt Cursor credit and left the prose unchanged (H12).
8. **If a problem matches a ledger entry that has already failed twice, stop and report.** Don't try the same approach a third time.
9. **Tests that pin one seed's symptom are not evidence.** `src/game/` holds 549 test files, and 276 of them are named `playtest*`. Many pin one seed's old output.
10. **Duplication is a repeat factory (John, 27 Nov).** Every recurring problem above had several owners: the count (H1), fact views (H9), wardens (H10), the turn and the twins (H11). One source per thing, generated copies only where a runtime forces it. See `DUPLICATION.md` and `CODING.md`.

## How this ledger was built (and its limits)

- **Sources:**
  - all 49 PRs on synapticgm-lang/synaptic-game-engine (titles and bodies);
  - the 1,978 commit subjects on `main` (8 Aug to 24 Nov 2026);
  - Synapticgm's memory and journal entries;
  - the "John's SynapticGM requests audit", "turn pipeline fine-tuning review" and "FOURSLOT6 turn audit" Pages, and the 8 Nov completion plan.
- **Commit counts are keyword matches on subjects**, so they're approximate and only show how much churn each theme had. They don't count distinct attempts.
- **Limits:**
  - I read commit subjects, not diffs, for most of the history before November.
  - Old chat transcripts weren't searchable from this run, so John's own words are taken from memory, not the chats.
  - The 27 Nov plan Page was not re-read line by line.
- Where the evidence is thin, the entry says so.

## Ledger

### H1. Option count (4 / 4 / 3)
- **Churn:** about 170 option, chip, pad or slot commits (Aug 13, Sep 31, Oct 102, Nov 25).
- **Attempts:**
  - 27–29 Sep (27c "payload-only chips… pad targets", 29z3 "chips follow the scene"): verified by T10 laps.
  - 17 Oct OPT-1 to OPT-6 and G-H2 (build z7): option groups shipped live, verified by laps and fixtures.
  - 27 Oct M6 "fight options cap 4".
  - 2 Nov XP-D1 OPEN3–9: filler caps, filler streak caps, "filler Search/Read starve".
  - 2–3 Nov FOURSLOT 1–6 (ff45961f to 43d83c8d): "engine-built four-slot chips for every non-origin scene", then "always assemble four slots", then "fill short pads", "cap filler streak", "family streak <=2", gateFix9 and gateFix10. Verified by an autonomous T50 gate whose baseline already had 113–118 failing tests and about 551 type errors. The FOURSLOT T50 ended MISS: one tabletop game was DEFEAT and never had 4 chips, and FOURSLOT2 stopped on a travel loop.
  - 10 Nov PR #28 (option audit script).
  - 11 Nov PR #31 (options fell through to "classic filler" when the opening retry failed).
  - 13 Nov PR #37 ("4 pads" while the offer is open).
  - 14 Nov PR #43 (question-only pads capped at 4).
- **Why it came back:**
  - The count is still set in at least five places (see brief 13).
  - FOURSLOT added a sixth layer on top instead of deleting the others.
  - Every short pad was "fixed" with filler, streak caps or starving rules, which are themselves counters (H3), and filler chips were sometimes dead (invented targets, absent people).
  - The proof was a script and a gate, never a person counting and reading.
  - 30 Nov 2026, brief 59 walk: RPG seed 56001 turn 1 `origin:acolyte` failed `option-count` `got 5 want 4`. The origin row is five chips by design (four SRD backgrounds plus Quick start). After `settleOrigin`, `isSetupOption` / `setupOptionLabels` no longer listed that chip, so the walk's stale-pad check judged the setup row as a scene pad. Brief 60 fixes the one setup predicate so a settled setup chip stays setup; do not cap `originPad` to 4 and do not add another count layer.
  - 5 Dec 2026, brief 88: after brief 66 moved `commitOfferedPad` onto typed `finalSceneOptionChips`, `closedUniverseFallbackChips` collapsed `Inspect the immediate surroundings` into duplicate `Look around` (leaving post-Search RPG at 3 chips), `collectSceneAffordances` / `padUniverse` gated always-legal scene verbs on `currentLocation`, sheet exit edge ids (`ex-low`) dropped at `storyChipTargetsAreReal`, and `finalSceneOptionChips` lacked moving-way-out / `talk<=1` slot guarantees; fixed inside `padUniverse.ts`, `sceneAffordances.ts`, and `finalOptions.ts` (all 11 R-class regressions cleared).
  - 5 Dec 2026, **D-90b**: pinned PYOA spine exits are reserved through the n-chip rank cut in the single count owner (`finalSceneOptionChips` in `finalOptions.ts`). A present-person Ask must not cut a legal spine exit. Guard: `q79SpinePad` (brief 90b). Do not add a second count layer (H1).
  - 5 Dec 2026, brief 90b: reserved pinned PYOA spine exits through the n-chip rank cut in `finalSceneOptionChips` (D-90b). Guard: `q79SpinePad` — a present-person Ask must not cut a legal spine exit. Also fixed `test-gate` `reRunAlone` to spawn without a shell so Windows does not split `-t` titles.
  - 12 Dec 2026, brief 97 (**D-97**): a present person's Talk (`person:<id>:talk`, typed `isPresentPersonTalk`) is no longer the slot wilds Hunt takes in `rankChoices` (`choiceRanking.ts`) nor the slot the way-out guarantee replaces in `finalSceneOptionChips` (`finalOptions.ts`) while another non-pinned slot can give way. The dropping step on LitRPG Lowmarket was the way-out guarantee (last non-pinned = Talk). Count stays 4, Hunt/Gather/way-out kept, no second count layer. Guard: `q79TalkTarget` (must-fail-first off the known-failing list, plus 4-chip / way-out / Hunt-keeps-Talk / no-person guards).

### H2. Option quality and recognising clicks by phrase
- **Attempts:**
  - 15 Oct q31-RC3: "engine chips recognised by their builder and resolved action, not their label".
  - 17 Oct q37-C1b: "actionId repeat suppression".
  - 29 Sep 29z3: chips follow the scene.
  - 11 Nov PR #34: re-added phrase recognition for offer chips (`isAcceptOfferLine`, verbs "walk with / take / join / follow…").
  - 13 Nov PR #38 / #39: accept chip dropped because a noun wasn't repeated in the prose.
- **Why it came back:** an action id was added beside the label matching, but the phrase recognisers were never deleted. New features (opening offers) then went back to phrase matching because it was quicker. Briefs 12 and 14 must build on the existing `actionId`, not create a second id, and must delete the recognisers.
  - 5 Dec 2026, **D-90a**: present people are addressable whether or not they have been met. `resolveAskTalkChip` accepts any present record, aligned with the affordance builder; no met-gate. Guard: unmet Innkeep Mara Ask in `verdantBlightLoop` (brief 90 attempt 2).
  - 5 Dec 2026, brief 90 attempt 2: implemented D-90a — dropped the `isMetNpc` filter in `resolveAskTalkChip`, so a present unmet person's typed chip binds instead of `'drop'` (`verdantBlightLoop` Stillroot Mara green). Kept the attempt-1 WIP: person affordances carry `npc:<Name>` while action ids keep the record key. q79 must-fail-first stays listed: Talk is cut from the LitRPG 4-slot pad by wilds Hunt/Gather ranking plus the way-out guarantee, a different owner.

### H3. Repeated options and the cooldown
- **Attempts:**
  - 17 Oct John asked for a cooldown.
  - G-OCD failed twice and was reverted.
  - G-OCD2: 5-turn cooldown "applied once to the final pad", shipped as build z8.
  - G-OCD3: merged five times over 17–18 Oct.
  - 30 Oct T10RC7fix2: agenda cooldown.
  - 2 Nov OPEN7: death-farm cooldown.
  - FOURSLOT: streak caps.
- **Why it came back:** the cooldown removed legal options, so pads went short and needed filler (H1), which then repeated.
- **John's decision (27 Nov):** repeats stay on screen and are ranked lower. Brief 19 removes the cooldown. Never re-add a cooldown, streak cap or starve rule.
- **5 Dec 2026, brief 87:** deleted craft-starve inspect/wait and talk-starve P pins; rewrote timeline SAID pin to live quoteId scene-block form (H10); kept encounter hard-filter, PYOA branch-lock, NPC tactic drop, and mid-fight travel-lock P pins as live (not H3 cooldowns).
- **12 Dec 2026, brief 98:** deleted six stale H3 pins and settled the two hygiene items, list entries removed; kept two OPEN2 cases that assert live HP gating and ranking.

### H4. Prose quality was never judged by a person reading it
- **Attempts:**
  - 27 Sep: plan "push live after it passes T10s".
  - 30 Sep: John and Synapticgm found the tester "only catches broken play, not whether a turn is good".
  - 4 Oct seed 69: 50 turns, no errors, but 8 turns repeat earlier prose, Orel Vane introduces himself again, and turn 45 writes the player's line.
  - 11 Oct laps 6–12: replay bank 152/225 → 201/266, "no regressions", scored only by the fact checker. The prose review was deferred.
  - 17 Oct: 500-turn mega games.
  - 3 Nov: FOURSLOT T50.
  - 10 Nov: engine-only 40-turn run (PR #27).
  - 22 Nov PYOA scan: "exhaustion != qualitative pass".
- **Why it came back:** every round measured something a script could count, the counts went up, and John found nonsense when he played. A person reading the prose was never the acceptance gate.

### H5. Fallback, canned and stitched text
- **Attempts:**
  - 28 Sep 28g: "near-zero fallbacks".
  - 29 Sep 29u: "stitch removal".
  - 16 Oct q31-RCN3: "blocking drafts get one rewrite, else engine-fact fallback".
  - 28 Oct T10P, T10R and T10AH: fallback narration fixes.
  - 7 Nov: "Name the live foe in fallback prose".
  - 11 Nov PR #29: page 1 no longer uses authored text, and the UI shows Try again instead.
- **Why it came back:** removals were partial, and fallback paths were kept "just in case" and then patched to read better.
- **Still on main:** `openingStitch.ts`, `STITCH_BANKS`, `cardPageParagraph`, `BANNED_FALLBACK_STUB`, and about 19 tests that pin canned text (briefs 06 and 33).

### H6. Hidden retries and silent re-asks
- **Attempts:**
  - 28 Sep 28l: "one same-model re-ask on empty/cut-off".
  - 16 Oct q31-RCN3: one rewrite.
  - 28 Oct: a broken gm-turn deploy retried failed writer calls, which cost money (OpenRouter balance note).
  - 11 Nov PR #31: every live opening draft needed the automatic retry.
  - 11 Nov PR #33: loosened the validators so fewer drafts were rejected.
- **Why it came back:** a retry hides why the first draft failed (packet framing, a validator false positive), so the root cause was never fixed. John's 11 Oct rule allows one targeted repair that names only the flagged error and is logged. A blind retry is not allowed.
- **12 Dec 2026, brief 94 fault A (STOP, not fixed):** tabletop 56002 T5 printed "Jax stood at the crossroads…" inside Greyhollow Inn. The one sentence repair went into the right slot (the flagged "The innkeeper nodded from behind the bar."). The repair packet (`gmSideRequests.ts` `renderSentenceRepair`) carries no HERE or present ids, and the apply step (`writerTurn.ts` `repairRejectedSentences`) checks a plain-prose reply only with `sentenceGateProblems` / `plainLineFactProblem`, which have no id for "the crossroads". An id check needs the repair reply bound to the REF ENUM (a repair-contract choice for John); a placement word list is not allowed (H9). No guard test yet.
- **12 Dec 2026, brief 94b fault A (D-94b):** the sentence repair's payload now carries the turn's REF ENUM rows (`gmSideRequests.ts` `renderSentenceRepair`), and `writerTurn.ts` `repairRejectedSentences` keeps a reply only as one token line per flagged sentence that passes the Call 1 line gate (`renderWriterDraft` path `json`) and binds no HERE / place line ("a repair re-places nobody"); anything else is dropped and logged, no retry. The recorded plain "crossroads" reply and its HERE-bound token form are dropped. Open residual: the same sentence as a token line with no ref passes every id rule; only a place-noun list would see "crossroads" (H9), so it is not guarded. The fact-gate and clauseCheck repairs keep their plain replies. Guard: `repairContract94b.test.ts`.
- **12 Dec 2026, brief 94c (D-94b):** valid token repairs never reached the page (DeepSeek walk at 491157db: tabletop T13 / T14, RPG T8). Owner `writerTurn.ts` `repairTokenLines` parsed first `{` to last `}` as one object and wanted exactly one line per item, so a reply of one object per sentence, or two lines for one dropped line, was thrown away. It now reads every top-level object (`tokenProse.ts` `extractJsonObjects`) and maps by one rule (N objects for N items, or one object with N lines); any other shape is dropped as ambiguous. Every line still passes the Call 1 gate and the HERE rule. Dropped lines sharing one anchor now land in their own order, and `renderSentenceRepair` asks for one object per sentence. RPG T5 stays dropped by the way-out gate. Open: a repaired bare speech line paints without quote marks or tag (the Call 1 paint, Brief 06). Guard: `repairReplyShape94c.test.ts`.
- **12 Dec 2026, brief 94d (D-94d):** a spoken line that reached `renderTokenBeat` with a bound speaker and no written marks painted as bare words. Owner `tokenProse.ts` `renderTokenBeat`: a bare line, or one whose written form was cleared, now paints once as `<Speaker> said, "<words>"`, with the speaker from the REF ENUM row. A line that already carries the writer's marks, including single quotes, still paints as written. Guard: `repairReplyShape94c.test.ts`.

### H7. Openings (page 1 and the opening offer)
- **Churn:** about 246 opening, origin or rite commits since August, for example:
  - 17 Aug: free opening;
  - 20 Aug: Summoned Pact openings vary from beat cards;
  - 11 Sep: cast speaks hall answers so the card paragraph isn't reprinted;
  - 7 Oct: opening card compile.
- **The November run** was 16 PRs in four days, each fixing the last:
  - #29: live AI openings, all four slices;
  - #30: rite, names, chrome;
  - #31: tags, genders, titles, retries;
  - #32: offer accept used catalog names and treated the offer as the main quest;
  - #33: validators false-rejecting good prose;
  - #34: offer chips by phrase;
  - #35: Yalekirk, "rite backstop";
  - #37: opening cast;
  - #38: accept chip disappears;
  - #39: offer labels;
  - #40: accept granted chip notes as loot;
  - #41: carryable items;
  - #42: offer residuals;
  - #43: answered covers;
  - #44: rite kit too early, ungendered PC;
  - #45: name bank.
- **Verification:** unit tests plus short live checks of one or two games.
- **Why it came back:** hook cards are English sentences that code parses with about 20 word lists and regexes, then renames by search-and-replace. Each live game hit a new sentence shape. PR #35 also added a "rite backstop", which breaks the no-backstop rule.
- **What's different now:** the hooks become typed data (briefs 01–04), so parsers are deleted rather than patched.
- **Note:** the "four opening slices" were already claimed as built in #29. Briefs 01–06 rebuild their foundations, not the features from scratch.
- **1 Dec 2026, brief 61 walk:** after 57 bound Look/Search/Wait, the opening cover path still prepended bare `"Ask what they want"` with no person chip. Brief 62 owns that leftover; do not re-add phrase recognition (H2).
- **5 Dec 2026, brief 91:** auto-named cathedral page 1 lost hall-talk Ask because `resolveAskTalkChip` stamped bare `npcId` on engine Talk chips, undoing brief-90 `npc:<Name>`; `liveChips` ghost-dropped Talk before the count owner. `idOf` now matches the affordance target. Guard: `playtest10iCathedralNameWhy` (pin re-approved to `Talk to High Chanter Orel Vane`). q79 TalkTarget stays listed — Hunt/Gather ranking + way-out (`choiceRanking` / `finalOptions`), not this owner.

### H8. Names, catalog leaks and pronouns
- **Attempts:**
  - 20 Sep brief: "one strict name check, do not add more sanitizers".
  - 4 Oct: Orel Vane introduced again.
  - 6 Oct seed 71: a name-shortening step swapped Cinderflow ford for Cinderflow Road.
  - #30: `extractTitleNames`, Walk → Brack.
  - #31: genders.
  - #35: catalog priests Orel Vane and Sera Quill on page 1.
  - #44: ungendered PC.
  - #45: per-race name bank. Kept, because it's real data.
- **Why it came back:** names are minted by replacing words in card text and checked with stop-word and title lists, so every new word shape slips through or gets mangled. Brief 03 replaces this with cast ids.
- **29 Nov 2026 batch #93 live (after d96e83e2):** LitRPG T4 printed `Brin Holt |1|` / `Brin |2|`. Brief 26 stamped speaker/quote ids on the turn record; the book renderer painted `@tN` but not ordinal `|N|` slots, and the 13c path only painted `@tN`. RPG T3–T5 offered Talk to Underhill and Talk to Lisle Underhill — occupancy keyed exact lowercase, so one person became two seats. Fix: paint/drop `|N|` in `tokenProse` (same owner as `@tN`); merge occupancy with existing `mentionsName` / last-token surname, not a name list.
- **15 Dec 2026, brief 109:** real-prose set-pick walks offered Talk / Ask / Read for people not in the scene (RPG 56001 Consul Caravan Camp: Captain Torin while Orin Hart spoke; tabletop 56002 Greyhollow Inn: The Entity Below, then Father Aldous, Greta the Hunter). Owner: `presentAuthority.ts` `samePerson`, used by `seat` (via `harvestNarrativePeople`) to match records to the seated names. It matched any record whose first word was a raw substring of the other name ("orin" in "Captain Torin", "essa" in "Nessa Ashford", "the" in "Oskar the Woodcutter" and "father"), so seating one person also seated the other and stamped HERE on its record, and the chips follow the record's location. Now the shorter name's words must all be whole words of the longer ("Torin" / "Captain Torin" still match). No word list. Guard: `peopleHere109.bank.ts` (live path, all three modes).

### H9. The fact checker and fact gate
- **Churn:** about 200 commits.
- **Attempts:**
  - 1 Oct 29z9e: one writer-words guard replaced four flags.
  - 27 Oct M4: clause check replaced proseWarden.
  - 9 Nov: unified fact gate spec (#8) and hybrid gate (#10).
  - 10 Nov #22: code verdicts decide every span.
  - 9 Nov #14 / #17: room props and legends filed via checker tags.
- **Verification:** offline span counts on stored tapes, the replay bank and tests.
- **Why it came back:** each consolidation still judges sentences with English word sets (`PLACED_VERBS`, the `sells|offers` regex). Doubt deletes good lines ("She opened the shutters slowly" is cut), and new guards grow back around it. Brief 25 compares ids, not words.
- **29 Nov 2026 batch #93 live:** RPG T2 Search at the counting-house grate narrated a longsword pulled from ruins. Bound `kit:longsword` with `prop_used` was not on the committed enum; the id gate must cut that span (no longsword word list). Test pins the live bound-id shape.
- **5 Dec 2026, brief 86:** offline green floor only — `npm run test:gate` (vitest + typecheck vs shrink-only `known-failing.json`) and `npm run prose:check` (wraps `factCheck.mjs` + structural flags on tapes/live-check markdown). Not a person-read proof (H4); never a live scrub.
- **12 Dec 2026, brief 93 fault B:** RPG 56001 (5 Dec walk) T2 Search handed over the Longsword (`kit:longsword carried`), and from T3 the REF ENUM held only `kit:road-clothes`, so T11 called Jax unarmed. The sword was still in `state.inventory`; the ref builder in `completedEventPacket.ts` listed an unequipped item only on a turn whose engine result named it. Every bag item is now a `carried` row on every turn, under the same tabletop use rule as worn kit (no prompt edit, no prose scrub). Guard: `talkOutcomeAndKit93.test.ts` (live path, writer packet).
- **5 Dec 2026, brief 87b:** `factCheck` / `prose:check` row + live-markdown aliases (`gmStory`/`playerAction`/`place`/`chips`; Saturday `## litrpg|rpg|dnd turn N` + `Picked:`/`Chips:`) so offline scoring is non-zero on browser JSONL and Saturday walks — still offline tapes only (H4).

### H10. Prose repeats, echoes, re-introductions and speech
- **Attempts:**
  - 4 Oct seed 69: repeat owners.
  - 6 Oct seed 73: speech saved under the wrong speaker, and "met before" became "you came back".
  - 27 Oct: proseWarden retired.
  - 30 Oct T10RC7: player act marked as already shown.
  - 31 Oct T10ECHO: stopped handing the player's act wording to the writer.
  - 31 Oct T10WARDEN2: "Warden v2 final-prose guard for repeats, quote stubs, fight absence". This re-added a removed layer four days later.
  - 2 Nov OPEN7B: strip act-echo openings.
  - 7 Nov: drop repeated writer-leaf lines.
  - 10 Nov #23: quote recall by 8 turns plus first four words.
  - 13 Nov #37: 85% word-overlap echo filter.
- **Still on main (checked 27 Nov, `9ab6b311`):** `proseWarden.ts` (1,470 lines) was "retired" on 27 Oct but still exists. `useGame.ts`, `fateAutoplay.ts` and `readabilityGate.ts` still import `scrubFalseArrivalWhenHere` / `scrubEntityMadLibs` from it. Brief 44 deletes it.
- **Why it came back:** the writer packet doesn't carry speaker ids, quote ids or what has already been said, so post-filters guessed by word overlap.
- **Open question for brief 12:** T10ECHO blanked the player's typed words from the packet, which may be why replies don't answer what the player said. Report what you find. Don't silently undo it.
- **29 Nov 2026 batch #93 live:** `|1|`/`|2|` leaked because they were treated as page text, not the same token slots as `@tN`. Do not add a final-prose regex warden (this entry). The renderer expands or drops the slot.
- **12 Dec 2026, brief 94 fault B:** a complete speech line arrived cut (tabletop 56002 T1 `Five of them."`, RPG 56001 T10 starting mid-quote, 5 Dec walk). `stripUnauthorizedNpcSpeech` (`intentParser.ts`) split the page with a naive `(?<=[.!?])\s+` regex inside open quotes, and its T10P orphan rule dropped an untagged continuation of a kept NPC quote as invented PC talk. It now uses the shared `splitProseSentences`, and a quote-led sentence directly after a kept NPC quote is that speaker's words, so an utterance is kept or removed whole. Guard: `repairApplyAndSpeech94.test.ts` (live path, recorded bodies).
- **12 Dec 2026, brief 94b fault B (D-94b):** tabletop 56002 T15 put the answer repair's `"I don't want any trouble…," Edda Coyne said.` inside Sorrel Dale's single-quoted utterance. `landAnswer` lands after the first `splitProseSentences` unit, and the splitter did not treat single quotes as a unit. It now does (`proseSentences.ts`; a mark between letters is an apostrophe, and single quotes count only when opens and closes pair), and `replaceDraftSentence` replaces only whole splitter units. Open, owners named: the `'.` residue (`tokenProse.ts` `readSpeechLine`), `hasQuote` seeing only double quotes (so the answer repair fired), and the answer repair still plain. Guard: `repairContract94b.test.ts`.

### H11. Three copies of the turn, plus edge twins
- **Evidence:**
  - `maxTurns: 6` is in three files.
  - The runner had a double fight resolve (PR #27/#28 leftover).
  - 27 Oct build: gm-turn BOOT_ERROR because the edge copy of `stateTx.ts` was old, and it was rolled back.
  - Twin files (recounted 27 Nov on `9ab6b311`): 157 files and ~49k lines in `supabase/functions/_shared/gm/`. 123 match `src/` apart from import paths, 12 carry other generator rewrites, and **16 are hand-written stubs** (second implementations the generator skips). `check:gm-edge` passes, but nothing enforces it: there is no CI workflow, and `prepush` runs only `codemap`.
  - The turn: 248 of the 360 symbols `fateAutoplay.ts` imports are also imported by `useGame.ts`. The runner re-wires the turn rather than copy-pasting it, which is why copy-detection tools miss it.
- **Why it came back:** fixes were made in the copy the failing test used. Briefs 15–17 own the turn copies, and brief 39 owns the hand stubs and the build check. Never hand-edit twins. Full list: `DUPLICATION.md`.

### H12. Merge waves, reverts and autonomous loops
- **Evidence:**
  - 17–20 Oct: 26 `Revert "w4…/w5…-merge"` commits, some reverting a re-apply of a revert (G-TAGS reverted five times).
  - 2–3 Nov: the FOURSLOT watch relaunched gate runs and gate-fix attempts by itself.
  - October had 1,023 commits.
- **Why it came back:** too much merged at once without review, and a loop that retries until a gate passes. That burnt credit and left the prose unchanged.
- **Rule:** one brief, one PR, no loops, stop after one repeat of the same error.

### H13. Travel, places and exits
- **Churn:** about 133 travel or exit commits.
- **Examples:**
  - 29 Sep 29u: journey owner.
  - 6 Oct: "On the road between places" stored as a location.
  - 3 Nov FOURSLOT 2–4: travel bounce and treadmill loops.
  - 9 Nov #12 / #18: real exits.
  - 29 Nov 2026 batch #91 live tabletop (main 534c75be, gm-turn 421): ActionBar passed typed action ids into `commitTravel`. `exit:Greyhollow Inn:travel` matched `isLeaveSceneAction` via `\bexit\b` (the id path segment, not a leave-the-scene verb), so mid-trip travel ran `turnBackAlong` and returned to Eskholt Room. `label:walk on` never matched `WALK_ON` (`^walk on`), so the leg did not advance and the writer produced a stop-and-listen beat. Baseline 07-34-48 Walk on reached Greyhollow Inn. Option counts were 3; LitRPG and RPG passed.
- **Pattern:** place kind and exits inferred from names. Brief 31 makes kind a field. Travel, walk-on and turn-back clicks must be resolved from typed action ids (`exit:Dest:travel`, `label:walk on`, `journey:onward`), not from English read out of the id string.
- **Rule:** in `commitTravel`, parse those ids; never treat a travel action id as leave-scene. In `engineChipActionKey`, match `toward`/`towards` before `to` so "Travel toward X" is not "ward x".
- **29 Nov 2026 batch #93 live (PR #92 follow-on):** `exit:ck-hub-inn:travel` / `exit:sr-hub-waystation:travel` now reach `commitTravel` correctly, but Dest was the hub key. Book printed `stood ck-hub-inn` / `reached sr-hub-waystation`. Resolve Dest through existing `matchHub` (hub.id → hub.name) / `resolvePlace` when setting `currentLocation` and receipts. Do not invent a second name map. Typed action ids may keep the hub key.
- **30 Nov 2026, brief 60 walk:** RPG seed 56001 turn 3 `exit:sr-hub-caravan:travel` → `chip-set-stale` (identical Look / Wait / Search / travel action ids after place change). Brief 61 owns the post-travel pad action-id set; do not weaken the walk invariant.
- **5 Dec 2026, brief 89:** three causes, one owner. (1) `label:walk on` (the `engineChips` fallback id) matched no offered journey chip; `offeredJourneyChipByActionId` now also accepts `label:` + an offered journey chip's own label, so it is an id lookup and adds no phrase regex (H2). (2) `journeyPadChips` put Travel on and the travel job ahead of Turn back; with equal scores the 3-slot tabletop cut dropped Turn back (q79 / TRAINLOOP2 Millstone). The order is now way on, meeting, Turn back, extras, and the count stays 3 (H1). (3) Play review Medium #7: an arriving `journey:onward` packet said "no account of the walk", and the spine re-read the finished journey id as a step, so the writer narrated a stop-and-look. Now a journey move id is settled by `commitTravel` on the last leg too, and the arrival line says Jax walked the last stretch in (`liveFail89WalkOnArrival.bank.ts`). Tabletop 56002 T5 (inside the inn and at the crossroads) is the one-sentence repair (H5/H6), so it is left for brief 94.
- **12 Dec 2026, brief 93 fault A (STOP, not fixed):** RPG 56001 T11 "Talk your way past the thugs" printed a finished five-round fight with loot and `corpse:the-thugs`. Owner: `engineFight.ts` `resolveEngineFight`. A failed meeting parley ("forces the fight") falls through to the non-round `simulateCombat` on the same turn. That is the recorded q74-GATE / 29y design, pinned by `s83RootAMeetingChips` "a parley failure starts the fight". Changing it needs John's decision on what a refused Talk leaves (meeting stays with Talk spent, which needs a `RoadEncounter` field read by `encounterPadDefs`, or a live fight, which Story RPG has no pad for) and whether flee follows. No red landed (it would turn the gate red).
- **12 Dec 2026, brief 93b (fixed under D-93a / D-93b):** owner `engineFight.ts` `resolveEngineFight`: a failed road-meeting Talk outside round combat returns early via `travelJourney.ts` `refuseRoadTalk` (sets `RoadEncounter.talkRefused`), no `simulateCombat`; `encounterPadDefs` drops the Talk approach when refused, so the pad is Face / Pay / Turn back plus the leader's ordinary "Talk to <leader>" dialogue chip. Failed flee and round mode unchanged. Guard: `parleyRefusal93b.test.ts`; pin `s83RootAMeetingChips` re-approved.

### H14. Timers and forced events (evidence thin)
- **Examples:**
  - 7 Oct seed 76: a "4 turns remaining" timer leaked into the story.
  - Fights every 8/12/15/20 turns, class after 3 turns, and a hub exit by turn 50 are still in the code (audit P1–P3).
- **No earlier attempt to remove them was found.** Brief 18 is the first.

### H15. Tabletop setup and SRD (evidence thin)
- **Examples:**
  - 19 Oct AIPSETUP: tabletop creation became a chips-only setup step. One of the reverted merges was `g-aipsetup`.
  - The pasted sheet keeps only 6 picks.
  - Tabletop XP is unfinished.
- **Pattern:** setup was mixed into the story loop. Briefs 21, 22, 32 and 33 move it first.
- **29 Nov 2026 batch #95 live (d8a0c919, gm-turn 424):** the live driver reported 0 turns, opening never painted (`story=0 chips=0 menu=true modal=true`) in all three modes. A real player was not blocked: the New Game modal showed `2 · Character / Origin` with Quick start, name chips, and Begin Journey enabled. The driver clicked Continue on the previous wizard step and then waited for page 1, never completing Character Setup. Fix is in the live driver (`nextNewGameWizardClick`): complete that step as a player would (Quick start, then the game starts). No game-code revert.

### H16. Quests (evidence thin)
- **Examples:**
  - 29 Sep: quest versus prose contradiction on turn 1.
  - 7 Oct seed 76: "no live quest every turn" and a false XP line.
  - 9 Nov #20: mid-visit quests.
  - Side quests on a fixed 8-turn rotation are still in the code.
- **Pattern:** quests derived from text and turn counts. Briefs 04 and 30 change this.

### H17. Edge entry called a helper brief 17 had deleted
- **Evidence:** 28 Nov 2026 live batch of briefs 12-18 (PR #89). `d3240570` ([17] gm-turn uses writerRequest) deleted `function isOpeningPageSchema` from `supabase/functions/gm-turn/index.ts` but left three call sites in `callOpenRouter`. Every turn threw `ReferenceError`, the edge returned 502, and the client showed Try again or an empty GM page. `check:gm-edge` stayed green (twins still matched). A Deno check of the entry file reports `TS2304 Cannot find name` for any missing identifier in `gm-turn/index.ts`.
- **Why it came back:** the helper was dropped with the prompt-rebuild twins; nothing typechecked the edge entry for undefined names.
- **Rule:** restore the missing definition at its owner (no retry or fallback). Gate: `npm run check:gm-turn` — Deno check of `gm-turn/index.ts`; any diagnostic in that file fails, not a list of names. Client-only `src/game/openingRite.ts` must not be type-queried from edge `types.ts`.

### H18. Tests pass, the live game fails (packet outcome)
- **Attempts:**
  - 29 Nov brief 47: action ids on the packet; 5/5 unit tests green; #97 live FAIL because `resolveOutcome` fell through to `unchanged` for `chose` / `acted` and the packet told the writer "facts did not change".
  - 30 Nov brief 54 (`4df81845`): one `chose` branch and a place-bound bearings chip, built from the live tapes. The string verb default and the trailing `return 'unchanged'` stayed.
- **Why it came back:** tests exercised helpers, not the live writer path, and every unlisted verb still fell into a catch-all default. Each fix added one more branch.
- **Rule:** no catch-all outcome for a real pick (brief 55: typed verb union, exhaustive switch, chips need real targets, a broken packet fails loudly with a logged `packet-invariant` fault and no writer call). Every live failure becomes a fixture that fails before its fix, and a no-model random walk checks unrecorded paths (brief 56). Neither replaces the person-read live game.
- **30 Nov 2026, brief 56 walk:** the loud fail worked as designed. LitRPG seed 56000 turn 1 "Search the area" had no action id because `openingEstablishment.ts` still offers cover labels (`coverLookPads`) beside the typed Search chip in `sceneAffordances.ts`. Do not weaken the invariant; fix the pad (brief 57). The same brief recorded the #98 opening journal (`opening-live-journal`, type main) being treated as the story main end; `finishedStoryQuest` already excluded the opening rite, not the journal (brief 58).
- **30 Nov 2026, brief 57 walk:** the opening Search chip now has an action id, but seed 56000 turn 1 then failed `search-found` / `id-not-in-state:kit:jerkin`. `searchOutsideDungeon` adds `rollLoot` items to inventory under their own ids, then stamps `kitFoundId(name)` (`kit:jerkin`) on `searchFound` — a second id `targetIdExistsInState` does not see (it has no `kit:` inventory branch). Same split in `openSeededLootable`. Do not weaken the invariant or add a name list; make the stamped id the committed item id (brief 59). This is the same class as H9 / #93 `kit:longsword` not on the committed enum, and brief 51's found-ids stamp without a matching state record.
- **30 Nov 2026, brief 60 walk:** RPG seed 56001 turn 3 `exit:sr-hub-caravan:travel` failed `chip-set-stale` (same Look / Wait / Search / travel action-id set after a place-changing travel; Salt Road Waystation → Consul Caravan Camp). Look / Wait use fixed `INTENT_*` action ids; Search and travel exits must reflect committed HERE or the whole set stays identical. Brief 48 closed bearings / Pursue following; it did not close this walk case. Do not weaken `chip-set-stale` or re-add cooldowns (H3); fix the post-travel pad action ids at the affordance / pad-commit source (brief 61).
- **1 Dec 2026, brief 61 walk:** DnD seed 56002 turn 1 **Ask what they want** failed `packet-action` / `storyteller-retry-after-pick` (Try again after the pick). Brief 57 bound Look / Search / Wait opening labels to affordance chips but left the cover path prepending bare `"Ask what they want"`, which `withOpeningPadChips` cannot bind to `person:…:talk` / `:agenda`. Do not weaken the walk or stamp `label:ask…`; make opening Ask a present-person affordance chip (brief 62). Same class as H7 / H18 and the 57 Search leftover.
- **1 Dec 2026, batch #100 live FAIL (all modes):** opening / first-scene **Search the area** failed loud live (`missing-action-id` LitRPG/tabletop; RPG `unknown-verb label:search the area`), and every Try again logged `unknown-verb story:try-again`. 57 only bound chips in `stampOpening` (walk/test path); the live `paintLiveOpeningPage` stamps `offeredPad.turn` before incrementing `turn`, so `storedTurnPad` rejects it and `coverContinuePads` shows unchipped labels. Same on #99 source. Tests and walk never started from the live paint path (this entry, again). Brief 63 fixes the live source; do not revive failed-61's catch-path pad rebound.
- **1 Dec 2026, brief 63 (STOP on further walk bug):** live paint now restamps `offeredPad` at the committed turn through `withOpeningPadChips` / bindOpeningOptions chips; cover Ask is a present-person affordance only; `story:try-again` re-sends the pending act; fixture `liveFail63LiveOpeningPad.bank.ts` green on the live paint path. Named walk then failed RPG seed 56001 turn 3 `chip-set-stale` after travel (same class as brief 61 / failed-61 — not weakened here). See `63-walk-findings.md`.
- **1 Dec 2026, brief 62 walk (Ask fixed; travel leftover):** named walk after 62 STOPped on RPG seed 56001 turn 3 `exit:sr-hub-caravan:travel` / `chip-set-stale` — Look/Wait/travel + previous-place Search (`object:place:Salt Road Waystation:search`) after place-changing travel (`C:\Users\littl\synapticgm-run-logs\62-walk-findings.md`). Same surface as 61 / 63 leftover. Brief **64** owns the happy-path HERE → pad source; do not revive `failed-61` catch-path pad rebound; do not weaken `chip-set-stale`.
- **1 Dec 2026, Synapticgm diagnosis (brief 65):** the 61/62/63/64 `chip-set-stale` after RPG 56001 T3 travel was the test harness, not the engine. The replay-bank writer double (`writerQueue.ts` `mockAiService(...).callGm`, from brief 56) returns `{ text, systemLog }` without `GmResult.rolls` / `imagePrompt`; `resolveTurn.ts` ~2610 `result.rolls.map` throws and the catch (~4247 `keepGmReplyAfterClientError`) skips `commitOfferedTurn`. Live `callGm` always returns `processGmCompletion` output. With a full GmResult the named walk fails LitRPG 56000 T1 Search `packet-action` / `storyteller-retry-after-pick`, `liveFail57` fails and `liveFail63` is 2/3 red, so the greens for 57–63 were measured on the catch path (this entry, again, inside the harness). failed-61 papered the same throw; 64 named the wrong owner. Brief 65: the double builds its reply through `processGmCompletion` (one source), no `?.` guard in resolveTurn, no weakened invariant; the first real finding is the next brief. `aec4c116` [63] is NOT REVIEW OK (second pad rebuild `restampLiveOpeningPad` H7, phrase regexes H2) and must not ship; not reverted.
- **5 Dec 2026, brief 96b (guard timeout):** `dryRunPadCommit96` failed the full suite on the default 5s `testTimeout` (body 5565ms under load, 1.9-2.4s alone). Explicit 15s timeout on that test; not listed as F. No product change.
- **5 Dec 2026, brief 96 (dryRun stub):** the headless `createHeadlessTurnHost` dryRun `callGmOverride` still returned `{ text, systemLog }` only — same incomplete-`GmResult` class as brief 65, different owner. Missing `rolls` threw before `commitOfferedTurn`; Travel left a stale pad. Stub now builds contract-valid token prose from the payload REF ENUM (`LINE_FNS`) through `processGmCompletion` (one source). No `?.` on `result.rolls`, no second commit helper, no chip-set-stale weaken. Guard: `dryRunPadCommit96.test.ts`; free walk: `scripts/stub-walk.ts`.
- **1 Dec 2026, brief 65 result and diagnosis (brief 66):** after 65, LitRPG 56000 T1 Search still ended on Try again, but on the writer-miss branch (`resolveTurn.ts` ~3040): the double's `minimalTokenProseFromPacket` writes `fn: 'narration'` (not in `writerContract.ts` `LINE_FNS`) and refs from TARGET IDS / Location text, not the REF ENUM, so `acceptTokenOrLedgerStory` drops every line (`unknown-id`). A harness fault again. With a contract-valid reply, liveFail57/60/62/63 go green and the walk reaches LitRPG 56000 T2: the committed pad is 3 chips, display re-runs `finalSceneOptions` (labels only) and adds a bare `Wait`, and the pick fails `missing-action-id`. The opening works only because of 63's `restampLiveOpeningPad` (switched off: liveFail63 3/3 red, `offeredPad.turn` 0 want 1), the H7 second pad build. Source: `applySuccessfulLiveOpening` stamps the pre-increment turn; the count owner returns labels and ids are re-bound by label in `commitOfferedPad`, `playerOptions` and the restamp. Brief 66: typed chips from one owner, stamp at the committed turn, no display refill, Try again by action id; keep 63's typed `story:try-again`, `INTENT_*` and cover Ask; remove the restamp, regexes, unbound drop and travel `label:` ids.
- **1 Dec 2026, brief 66 result and review (brief 67):** 66 fixed the opening at the source (padTurn stamp, `restampLiveOpeningPad` deleted) and made one typed pad owner (`finalSceneOptionChips`); liveFail57/60/62/63 are green. But it typed journey pads after the fact: `journeyActionIdForLabel` (`travelJourney.ts` ~717) maps labels to ids by regex, including a verb list `face|deal with|talk|skirt|approach|slip|give|help` that becomes `journey:meeting:<label>`, and `normalizeJourneyActionInput` (~2316) maps ids back to labels. That is H2 again under a new name, and `verbFromActionId` reads every `journey:*` id as `traveled` (H18). The session ended STATUS: STOP but `20e1d950` ticked 66; unticked. The walk STOP at LitRPG 56000 T2 `journey:turn-back` `chip-set-stale` is a walk-wiring misfire (a round trip back to the starting place compared against `prevChipIds` from two picks back), not a HERE fault (`diag67-walk-turnback.txt`). Do not weaken the check; fix the pairing in a test-only brief (68). Brief 67: typed journey chips at each builder, id lookup, verb from the typed approach.
- **1 Dec 2026, walk pairing (brief 68):** `randomWalk.bank.ts` kept `prevChipIds = beforeChipIds` (~288) and checked both the after-pad and the before-pad against it, so `chip-set-stale` compared against the pad from two picks back. A round trip (T1 travel, T2 Turn back) fired, while a travel on turn 1 with an unchanged pad was never checked (`prev` null). `staleSnap` was pick T−1's same-pick check gated on pick T's `stateChanged`. Brief 68 (test only): one compare per pick, the before-pad vs the after-pad when `stateChanged`, including turn 1; same rule and id. This is not a weakening: the 61/64 case (state changed, same action-id set) is exactly the same-pick compare. Road ids `exit:<display name>:travel` and `object:place:On the road between places:search` are recorded for H13, not fixed.
- **1 Dec 2026, Opus diagnosis and brief 70:** the live opening Search / backfired / Try again fault has two opening-pad builders. The live one is `legalOpeningOptions` → `bindOpeningOptions` (`liveOpening.ts:315–374`, via `paintLiveOpeningPage`); the walk's is `stampOpening` → `withOpeningPadChips` (`fateAutoplay.ts:833`, `openingEstablishment.ts`). On HEAD, `resolveTurn.ts:984` also calls it for cover chips (from 63; not this brief). Brief 57 gave Search its id only in the walk's builder, so 57's tests and the walk were green while live stayed red (H18 again). The live list has no Search, and its `scene:look` / `scene:wait` ids have no verb on main (`verbFromActionId` has no `scene` kind; 63 swapped in `INTENT_*`). On main the pad was also stamped at the pre-paint turn, so the label-only refill (`finalOptions.ts:147`) showed an unchipped Search. 66's stamp leaves the log options on the old turn (`withOfferedChoices`). Search's affordance uses `state.currentLocation` (`sceneAffordances.ts:779`), which apply sets only after bind (`liveOpening.ts:667` then `:686`). Try again is recognised by text on main; HEAD's id match fires at `resolveTurn.ts:1169` but is dead at the two `contentSanitized` call sites, and `pendingAct` is resent against the Try again pad. Brief 70: Search joins the live builder's one typed list from the affordance source at the committed place (no label list), `verbFromActionId` gets a `scene` kind, the committed turn is passed to the log options, Try again is matched by chip kind and restores the pad the act was made on. Not a restamp (63), not the journey regex (66), not a stamp-only change. RPG `label:search the area` mint site not proven.
- **1 Dec 2026, brief 70 STOP and brief 71:** 70 ended STATUS: STOP at 18:14 UK. LitRPG summoned-pact seed 56000 alone opening at Selkham Foundation had 3 legal typed options (Search, INTENT_LOOK_AROUND, INTENT_WAIT) against openingChoiceCount 4. It did not fill. The existing LitRPG System status row (sceneAffordances.ts:798-811, INTENT_STATUS, verb already inspected) is taken by coverSceneAffordanceChips and not by legalOpeningOptions. Brief 71 takes that row through one shared predicate, the same way 70 took Search. Not a fill, not a second pad, not a label list. Writer prompt list still has neither Search nor INTENT_STATUS (D22, recorded, not this brief).
- **5 Dec 2026, brief 63x excision:** no `aec4c116` [63] lines are left in `src/`. The Look/Wait union ids have one source in `openingWriterNotes` (brief 70). Cover Ask, cover-continue and `withOpeningPadChips` sit under the brief 62 / 57 owners with no behaviour change. `liveFail63LiveOpeningPad.bank.ts` is deleted because `liveFail70LegalOpeningPad` (all three modes: committed-turn stamp, typed chips, Search lands, Try again by kind) and `liveFail62DndOpeningAsk` (person-only Ask) cover it on the live paint path.
- **13 Dec 2026, brief 99 (D-99):** live LitRPG turn-2 level-up stat pick showed "something backfired" with a Try again loop: the System row chips (`+1 STR` ... `Let the System choose`, and reward boxes) were label-only, so the click had no packet action id (`missing-action-id`). Owner: `rules/abilityPoints.ts` `statPointChips` / `systemPromptChips` and `rules/achievements.ts` `rewardBoxChips` (typed `stat:<KEY>` / `stat:system` / `box:<tier>`), carried on the committed pad by `playTranscript.ts` `commitOfferedPad` (not counted; 4/4/3 unchanged), with `verbFromActionId` kinds `stat` -> chose and `box` -> used. The invariant was not relaxed. Guard: `liveFail99LitrpgLevelUpPick` through `resolveTurnHeadless`. Lesson (H18 again): stat spends were only tested through the arcDirector helper, never the live packet invariant.
- **13 Dec 2026, brief 100 (D-100):** the recruit, romance, RPG ending and floor pick-up rows sent label-only clicks, and every typed line that was not a chip label had no id, so both failed `missing-action-id` ("something backfired", Try again looped). Owners: typed chip sources `rules/companions.ts` `recruitChips` (`recruit:<Name>`), `storyRpgProgress.ts` `romanceChips` / `rpgEndingChips` (`romance:<Name>`, `ending:rpg`), `looseItems.ts` `pickupChips` (`pickup:<item id>`), collected by the one D-99 collector `systemPromptChips` onto the committed pad (not counted; 4/4/3 unchanged), with each settle reading its id. Typed box: `completedEventPacket.ts` `typedLineActionId` mints `typed:<IntentKind>` from `parsePlayerIntent` only when the line matches no chip and came from the typing box (flag from `CenterPanel` through `sendAction` / `resolveTurn`, saved on `pendingWriterRetry.typed` for Try again); `verbFromActionId` maps it by an exhaustive switch. Clicks never get a typed id; the invariant was not relaxed. Guard: `liveFail100SpecialRowsTypedText` through `resolveTurnHeadless` (H18).

## Brief to ledger map

| Brief | Ledger entries |
|---|---|
| 01–04 | H7, H8, H16 |
| 05 | H7, H6, H4 |
| 06 | H5, H10 |
| 07, 08, 09, 11, 20, 24, 27, 34, 35, 36, 37 | none found |
| 10 | H4 |
| 12 | H1, H2, H10 |
| 13 | H1, H3 |
| 14 | H2 |
| 15–16 | H11 |
| 17 | H11, H17 |
| 18 | H14 |
| 19 | H3, H1 |
| 21–23 | H15 |
| 25 | H9, H10 |
| 26 | H10 |
| 28 | H5, H6, H10 |
| 29 | H6 |
| 30 | H16 |
| 31 | H13 |
| 32–33 | H15, H5, H7 |
| 38 | H4, H12 |
| 39 | H11 |
| 40 | H9, H10 |
| 41 | H1 |
| 42 | H8, H10 |
| 43 | H13 |
| 44 | H5, H6, H10 |
| 45 | H6 |
| 46 | none found |

"None found" means none found in the sources above, not that it has never been tried.
| 47 | H2, H10, H13 |
| 48 | H3, H13 |
| 49 | H10 |
| 50 | H5, H8, H10 |
| 51 | H9 |
| 52 | H5 |
| 53 | H8 |
| 54 | H2, H5 |
| 55 | H2, H5, H6, H7, H18 |
| 56 | H4, H12, H18 |
| 57 | H2, H7, H18 |
| 58 | H16, H18 |
| 59 | H9, H18 |
| 60 | H1, H18 |
| 61 | H3, H13, H18 |
| 62 | H2, H7, H18 |
| 63 | H2, H5, H6, H7, H18 |
| 64 | H3, H13, H18 |
| 65 | H5, H6, H18 |
| 66 | H1, H2, H5, H6, H7, H18 |
| 67 | H2, H13, H18 |
| 68 | H3, H13, H18 |
| 69 | H2, H13, H18 |
| 70 | H1, H2, H5, H6, H7, H18 |
| 71 | H1, H7, H18 |
