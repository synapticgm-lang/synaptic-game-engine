# 107b — Townsfolk fix plus replay fixtures follow the new pad (option b)

**Phase:** Engine clean-up, follow-up to Brief 107, which stopped on two strikes while rewriting replay fixtures with typed text. **107b is a new, narrower approach (option b), decided by Synapticgm on 14 Dec 2026 under John's standing rule that test-handling calls are settled without him.** Not a third typed-text try.
**Depends on:** 107 attempt (summary `C:\Users\littl\synapticgm-run-logs\107-summary.md`, plan `107-plan.md`, patch `107-attempt.patch`).
**Who does it:** Cursor, one fresh chat, Plan then Implement. **Model:** claude-opus-5-5-high. **Time cap:** 90 minutes.

Read the README ("Runner protocol", D-108), `CODING.md`, `HISTORY.md`, `DUPLICATION.md` (skim). Base `local/runner-batch` at `72eb4dbc`.

## Already applied (do not re-apply, do not revert)
- The engine fix from `107-attempt.patch` is already in the working tree: `src/game/townsfolk.ts` line ~81 uses `isExplorableDungeon(state.activeDungeon)` instead of `state.activeDungeon`, plus the import. Only an explorable dungeon blocks townsfolk; street maps and interior plans do not (D-108).
- The new fixture `src/__tests__/replayBank/townsfolk107.bank.ts` from the same patch is present and passes 3/3.
- The typed-text rewrites inside `107-attempt.patch` were NOT applied and must not be used.

## Fault left by 107
With the fix, 8 replay-bank tests (outside the gate) fail in fixture setup. All replay LitRPG 56000 through Cathedral Close and pick "Wait" (or "Look around" in 79) there; the new townsperson's Talk chip now takes that slot:
1. `liveFail79ClassSideEffect.bank.ts` (Look around; the tutorial must end before the status pick)
2. `liveFail80RoadStatusPick.bank.ts`
3. `liveFail80TokenArticle.bank.ts`
4. `liveFail81CleanRejoin.bank.ts` (LitRPG 56017 T9 case, `LIT_56000_PICKS`)
5. `liveFail81PlaceFullName.bank.ts`
6. and 7. `liveFail83SignReadTarget.bank.ts` (two cases, via `LITRPG_56000_82.t4`)
8. `liveFail83WaitIsWait.bank.ts` (via `LITRPG_56000_82.t4`)

Replay bank with the fix: 43 failed / 79 passed (107 run); before the fix 37 / 85 (the difference is these 8 plus the 2 new reds turning green).

## Goal
- Keep the engine fix exactly as applied.
- **Tests 1–5** (their subject is not Wait): at the Cathedral Close step, pick an option that is actually on the new pad, **by its action id** (for example `object:place:Cathedral Close:search` or `INTENT_STATUS` if offered), instead of the missing Wait / Look around. Keep every assertion unchanged. For 79, the replacement must still leave the tutorial ended before the status pick; if no offered option does that, say so in the plan.
- **Tests 6–8** (83 N4 sign-read at T4 and 83 N3 Wait is Wait): these are about the T4 step. Move them to a step or place that genuinely offers Wait (for example a later Cathedral Close or Contract Hall turn where Wait is on the pad, or the road is not allowed if it changes what is checked), keeping the recorded T4 bodies, packets and repairs and every assertion unchanged in meaning. If the recorded T4 body is tied to Cathedral Close, the new step must still be at Cathedral Close with Wait offered. If no such step exists without changing what the test checks, stop and report.
- **No typed text** (`typed: true` or label text not on the pad). **No pre-recording places in `townsfolkPlaces`** or any copy of the townsfolk list (Brief 43 removes that list). No engine change beyond the applied fix.
- The shared helper `rpg56001Walk83v.ts` may be changed only by adding a new exported variant; do not change `LITRPG_56000_82` entries other tests use. Prefer local changes in the failing files.

## Files you may change
`src/game/townsfolk.ts` (already changed; leave as is), `src/__tests__/replayBank/townsfolk107.bank.ts`, and the 7 replay files above, plus `rpg56001Walk83v.ts` only as allowed above. Nothing else.

## Checks and commit
Plan first (`C:\Users\littl\synapticgm-run-logs\107b-plan.md`): for each of the 8, the old pick, the new pick by action id (or new step), and why the assertions still check the same thing. Then implement.
Checks in order: `typecheck`, `eslint` on edited files, `check:gm-edge`, `prose:check`, `test:gate`, `npm run replay-bank` (compare with 43 failed / 79 passed: the 8 must pass and nothing else may newly fail), stub walk litrpg 56000, rpg 56001, dnd 56002 (4 / 4 / 3).
Up to 3 edit-and-run cycles on this approach; if the same fault fails twice after a fix, `STATUS: STOP strikes`.
One local commit: `[107] Townsfolk: only an explorable dungeon blocks seeding (D-108); replay fixtures follow the new pad (107b)`. No push.
Summary `C:\Users\littl\synapticgm-run-logs\107b-summary.md`: result, commit, old -> new picks per fixture, gate counts, replay-bank counts, stub walk. Last line of the summary and of the reply exactly `STATUS: DONE <path>` or `STATUS: STOP <reason>`.
