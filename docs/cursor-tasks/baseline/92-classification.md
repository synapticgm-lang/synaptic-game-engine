# Brief 92 — class-L classification

Base: `local/runner-batch` @ `5be6b654`. Classification only; gate classes and entry count unchanged (157 = L 143 / R 0 / P 4 / F 9 / B 1).

## Counts by kind

| kind | meaning | count |
|------|---------|------:|
| a | real product bug | 133 |
| b | stale pin of retired rule | 8 |
| c | harness / env / listing | 2 |
| d | flake | 0 |
| **L total** | | **143** |

Every L entry has `kind` + `owner` in `known-failing.json`. Optional `kindNote` where uncertain. R/P/F/B untouched.

Evidence: titles + `reason` (“also fails on main 6e5c70b9”, clue only); HISTORY greps H1–H16, D-90a/D-90b, H3/H5 retire language; spot runs of `ChoiceCompiler cooldowns` (expects retired Cooldown notes), OPEN3 dead Search (expects filler removal), ttC1a no-regex, accessibility real-buttons.

## (a) groups → proposed 1–3-fault briefs

Prefer shared root cause over 133 novels.

### A1 — pad/ranking / sceneAffordances (propose `93-pad-affordances`)
Owners: `pad/ranking / sceneAffordances`, `pad/ranking / LitRPG RPG affordances`, `sceneAffordances.ts`, `pad/ranking / free-input repeat cuts` (non-H3 sister), `pad/ranking / Pick an approach`, `pad/ranking / quest route OPT-4`, `pad/ranking / stall offer`, `pad/ranking / actionId`, `pad/ranking / alone start`, `pad/ranking / named Talk chip`, `pad/ranking / one chip list`, `pad/ranking / out-of-range Ask`, `pad/ranking / unanswered Ask`, `pad/ranking / live option guard`, `pad/ranking / follow-up threads`, `pad/ranking / world-moving pad`, `pad/ranking / dialogue treadmill`, `pad/ranking / unbound social`, `pad/ranking / empty-pad stall`, `pad/ranking / loiter`, `pad/ranking / loiter interrupt`, `pad/ranking / circling demotion`, `pad/ranking / same-action demotion`, `pad/ranking / scene-key Pursue`.
- Members (truncated titles): ttC1a C1-1/C1-5/OPT1-1 (+ regex pin), ttOpt1m×4, ttC1b OPT1-7, ttG1a, ttOpt4m, ttT1b, playtest12Options, playtest29z9j, s83, s79, T10AN, unansweredAsk, engine40LiveGuard×2, engine40Fix, 31r, 31s, Trainloop5, T10Z, 02a loiter, 29c, 28o, T10WARDEN2 demotion, playtest48 Pursue.

### A2 — travel / stall / exhaustion (propose `93-travel-stall`)
Owners: `travel /*`, stall Walk on / Make camp.
- Members: travelMoveAndTurnBack×3, travelOutcomeFromEngine×3, travelCastPresence, ttTravel, ttBuildCamps, ttMap2, transitStuckLoop, T10AG×3, T10RPGLOOP×2.

### A3 — combat / foe clock / road fight (propose `93-combat-foe`)
Owners: `combat /*`.
- Members: foeArrivalClock×6, roadFightOutcome×2, s85 parked foe, ttFix1 drought spawn, 31v purgatory, 29b Free T12 encounterCooldown (not the streak pin).

### A4 — writer prompt / packet / leaf (propose `93-writer-packet`)
Owners: `writer prompt /*`, clauseHold, fact leaf, turn fact leaf, talk envelope, natural prose, writer-always, last-resort retirement, stitch gate/ban, silent engine, commit/essay/strip, ENGINE RESULT slot, record vs warden chrome, Talk/Ask answers, sealPostWriterProse.
- Members: clauseHold×4, factLeafConsistency, turnFactLeaf×3, 02z formatter, 08a Fate/packet×2, 08b stitch gate, 08d silent, 12f×2, 12g×2, 13b writer-always, 18b last-resort, 28l×2, 31j/m/q/t, legends×2, OPEN8×5, T10AA×2, T10AK, s77RootD, writerInstructionContentSlot.

### A5 — opening / rite / card pads (propose `93-opening-rite`)
Owners: `opening /*`, rite pads/chips/pace, card compile/cast, turn-fail covers.
- Members: openingRite×7, openingCardCompile×2, openingReviewFixes×2, pr43×3, s77RootB, Open9 pace, 29h×2.

### A6 — state/packet / records / shops (propose `93-state-records`)
Owners: `state/packet /*`.
- Members: factSheet, heirlooms, roomProps×3, shopStock, ttOpt6, ttCloudSave×2, seed94 panel, s77RootC/F, T10AM listener×2, 27d npc records.

### A7 — chrome / a11y (propose `93-hud-a11y`)
- Members: accessibility.acc1d real buttons → `Hud.tsx` (tabs lack `role="tab"`).

### A8 — residual stitch content still on main (propose with A4 or later H5 delete)
- Members: playtest10c loiter stitch×4 (`openingStitch / loiter`; kindNote: may flip to **b**/H5 when stitch is deleted).

**Uncertainty called in JSON `kindNote`:** ttC1a/ttOpt1m regex-literal pins (possible slash false-positive); 10c stitch; ttC1b OPT1-4 classified **b**.

## (b) stale pins (retired rule)

Cite: **H3** — John 27 Nov / brief 19: repeats stay, ranked lower; never re-add cooldown, streak cap, or starve. OPEN3 filler starve listed under H1 history of counters.

| truncated title | owner |
|-----------------|-------|
| 28a ChoiceCompiler cooldowns | H3 |
| 29b hard streak interrupt | H3 |
| OPEN2 Minor Health Vial Use chip | H3 |
| OPEN2 inventory-chip spam ends | H3 |
| OPEN3 dead Search not re-offered | H3 |
| OPEN3/OPEN4 same filler label ≤2 | H3 |
| OPEN3 50-turn filler stream cap | H3 |
| ttC1b OPT1-4 optional repeat loses (best call) | H3 |

## (c) harness / env / listing

| truncated title | owner |
|-----------------|-------|
| `playtestOpen6RootCause.test.ts` (file-only id) | known-failing listing |
| ttFix2 harness applies live end-of-run | autoplay harness |

## (d) flake

None. No L entry looked timing/race-flaky from title/reason; class **F** already covers known flakes.

## Not classified with confidence

None left unlabelled. Best-call notes: ttC1b OPT1-4 → **b**/H3; regex pins → **a**/`sceneAffordances.ts`; 10c → **a** with possible future **b**/H5.
