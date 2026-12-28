# Repair history

Chronological ledger of SynapticGM soak repairs. Append one block per repair. Do not rewrite earlier outcomes.

Sources: `git log`, `/cursor/stores/bot/astra-universal-cleanup-review.md`, `/cursor/stores/bot/astra-full-pipeline-audit-pass50.md`.

## How to append

```
### Repair #N — YYYY-MM-DD — <short sha>
- Broke / returned:
- Fixed / deleted:
- Outcome:
```

## Ledger

### Soak repairs 1–11 — 2026-12-24 — `89bd0987` … `c923aa69`
- Broke / returned: early 50- and 100-turn soaks. Facts, speakers, travel, and quest ticks drifted. Checks then rejected real pages.
- Fixed / deleted: engine-owner fixes for quest gates, talk binding, packet truth, and sealed-page faults.
- Outcome: individual faults closed. The same families returned on the next soak.

### Soak repairs 12–19 — 2026-12-25 — `d3ab0f7d` … `52ae1485`
- Broke / returned: salvage, retry pages, leftover speech, stat receipts, and canned seal pages. A temporary DeepSeek v3.2 trial did not remove the families.
- Fixed / deleted: seal and salvage patches, name scrubbers, and receipt checks.
- Outcome: wording changed. Fallback narration and hidden retries remained.

### Soak repairs 20–27 — 2026-12-25 — `24f186b6` … `ab3caf4c`
- Broke / returned: competing finalisation, craft receipts leaking across turns, and talk settlement.
- Fixed / deleted: typed primary events, `SettledTurnRecord`, one structured page, and a six-rule writer contract.
- Outcome: real consolidation. Surrounding modules could still reinterpret the same turn. Pass 23's old craft receipt contaminated later turns.

### Soak repairs 28–33 — 2026-12-26 — `862239c4` … `6f434088`
- Broke / returned: knowledge-deficit receipts, listening stubs, presence stubs, and invented dialogue.
- Fixed / deleted: successive fallback wordings and talk-slot repairs.
- Outcome: replacement narration stayed. The engine still manufactured a page when acceptance failed.

### Repair #34 — 2026-12-26 — `39d13e11`
- Broke / returned: split action, conversation, and publication contracts.
- Fixed / deleted: one publication gate and one executed action plan.
- Outcome: later passes still rejected genuine replies.

### Repairs #35–#38 — 2026-12-26 — `207e7762` … `481fc530`
- Broke / returned: empty renders, silence rewrites, and vetoes of valid speech.
- Fixed / deleted: open-talk coverage, inventory readout, and several hard vetoes.
- Outcome: Repair #38 cut listening stubs and empty drafts. Recovery paths could still replace an accepted scene.

### Repairs #39–#43 — 2026-12-27 — `c2357877` … `97234373`
- Broke / returned: receipt replacements, listening stubs, craft-claim false positives, and lost speech. LitRPG T55 and Story RPG T64 recurred.
- Fixed / deleted: contradiction-only replace, craft-record checks, and settled-turn publication.
- Outcome: the checker was still recovering mechanics from English after settlement.

### Repair #44 — 2026-12-27 — `689a5ad4`
- Broke / returned: publication edited accepted prose and reconstructed facts from the page.
- Fixed / deleted: settle objects, work, and social outcomes before the writer. Publish a valid draft unchanged. One rewrite, then an emergency page.
- Outcome: Pass 45 wrote 299 of 300 pages. Publication improved. Front-half authority stayed split.

### Repairs #45–#47 — 2026-12-27 — `e58db722` … `a3257cc9`
- Broke / returned: dropped quotes, false craft denials, and speaker-voice slips.
- Fixed / deleted: spoken-line binding, clause-level craft denials, and rewrite reasons.
- Outcome: dialogue held better. Mechanical disagreements remained.

### Repair #48 — 2026-12-28 — `fa51289c`
- Broke / returned: item use, reward boxes, knockout travel, forge search, march exhaustion, and quest deeds.
- Fixed / deleted: carried-item resolution, box settlement, and deed credit.
- Outcome: healing, boxes, and knockout recovery held. Pass 49 still saw false quest credit.

### Repair #49 — 2026-12-28 — `ec8a2cae`
- Broke / returned: quest credit for the wrong act, title fragments as people, mis-aimed attacks, journeys ended by looking, and a repeated page.
- Fixed / deleted: step credit tied to its own act, title-piece cast blocks, aimed attacks, and travel-only journey legs.
- Outcome: Pass 50 finished 900 turns and still failed. Long rests parsed as loot. Iron and Funny were minted. Spire entry credited without the live move. A handover completed while blocked. Level-ups stayed off the page. LitRPG T112 reprinted T111.

### Repair #50 — 2026-12-28 — `31ad05af`
- Broke / returned: Pass 50 NO-GO on `ec8a2cae`. Several modules still decided what happened. `vignetteLock` minted people from prose. The take check beat rest. Quest credit did not require the settled deed. Publication could reprint the previous page. Level-ups and quest steps were not guaranteed on the page.
- Fixed / deleted: deleted `extractCastFromProse` and prose prop minting. Harvest no longer seats a person who was not already here. Save repair strips unverified cast and keeps generated people. Rest, named search, flee, and parley stay on the ordered-step plan. Enter credit requires movement. Handover transfers the carried load. Arrival on Floor 1 engages the Floor Warden. Post-prose parley settlement and prose quest haystack were removed. `bagIssue` no longer decides publication. An exact reprint is not published. Level-up, quest, and loot lines go on the engine readout.
- Outcome: prose no longer mints cast. Long rest stays rest. Spire entry needs the move, and Floor 1 arrival engages the Floor Warden. A carried handover transfers before credit. Level-ups and quest lines sit on the engine readout. An exact reprint is not published.
