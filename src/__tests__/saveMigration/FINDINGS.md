# Save-file compatibility findings

Recorded 23 December 2026 (UK time) against `main` `d1e81d68`. These are load-path faults found by the isolated suite in this folder. Core `src/game/` files were left unchanged so this work does not collide with parallel runner-batch edits.

Each skipped test in `saveMigration.test.ts` names the same finding.

## F1. Continue crashes when a cloud save has no narrative log

- **Owner:** `src/game/cloudSync.ts` `fetchLatestCloudSave` (lines 79–80) and `src/game/useGame.ts` `continueGame` (line 3238).
- **What happens:** Local IndexedDB load runs `saveFileProblem` (`src/game/db.ts` lines 35–37) and returns `null` when `log` is missing. Cloud fetch only checks `isPlayableSave`, which looks at `saveId` and `version`. Continue then reads `recovered.log.length` and throws `Cannot read properties of undefined (reading 'length')`.
- **Reproduce:** Build a playable LitRPG state, delete `log`, pass it through `fetchLatestCloudSave` / Continue. Local `loadGame` stays quiet; Continue throws.
- **Skipped test:** `cloud Continue with a missing log does not throw`.

## F2. A non-array inventory throws during local load

- **Owner:** `src/game/inventory.ts` `getItemsInContainer` line 94 and `syncContainerOccupancy` line 151; `src/game/db.ts` `loadGame` lines 39 and 51–53.
- **What happens:** `saveFileProblem` only checks `character` and `log`. If `inventory` is an object rather than an array, occupancy throws `TypeError: (state.inventory ?? []).map is not a function`. `loadGame` rejects. `continueGame` wraps the call in `try` / `finally` with no `catch` (`useGame.ts` lines 3182–3255), so Continue surfaces the throw.
- **Reproduce:** Take `fixtures/litrpg-early-turn.json`, set `"inventory": { "sword": {} }`, run the local load pipeline.
- **Skipped test:** `non-array inventory falls back instead of throwing`.

## F3. Repair leaves NaN and missing HP / MP in place

- **Owner:** `src/game/saveMigration.ts` `applySaveRepair` (from line 218). Character pools are not normalised.
- **What happens:** A save whose `character.hp` is `NaN` still has `NaN` after repair. A save with `hp` / `mp` deleted still has those fields `undefined`. Finite-stat checks on intact fixtures pass; corrupt pools are not healed.
- **Reproduce:** Load `fixtures/litrpg-early-turn.json`, set `character.hp` to `NaN` or delete `character.hp` and `character.mp`, run `applySaveRepair`.
- **Skipped tests:** `NaN HP is repaired to a finite pool`; `missing HP and MP are restored`.

## F4. Leftover-pocket kit fit is not idempotent on older LitRPG inventory

- **Owner:** `src/game/defaults.ts` `fitKitToHousing` lines 24–27; `src/game/systemHousing.ts` `fitKitToPocket` lines 163–166; called from `saveMigration.ts` lines 238–245.
- **What happens:** `fitKitToPocket` writes a new object for every unequipped item. `fitKitToHousing` then treats the kit as changed because it compares item references (`i === state.inventory[n]`). `fixtures/litrpg-legacy-inventory.json` loads with HP, quests and item ids intact, but a second `applySaveRepair` stays dirty with note `leftover pocket: body bag removed, satchel items stored in the pocket`. Local load writes IndexedDB whenever repair is dirty (`db.ts` lines 47–48), so Continue keeps rewriting that save.
- **Reproduce:** Load `fixtures/litrpg-legacy-inventory.json` twice through `applySaveRepair`.
- **Skipped test:** `litrpg-legacy-inventory.json save → reload → save is idempotent`.

## F5. Empty `saveId` still counts as playable

- **Owner:** `src/game/defaults.ts` `isPlayableSave` lines 16–17.
- **What happens:** `typeof state.saveId === 'string'` accepts `''`. Cloud upsert later refuses a blank id (`cloudSync.ts` lines 238–240), but the local playable gate does not.
- **Reproduce:** `isPlayableSave({ saveId: '', version: 2, character: { name: 'Jax' }, log: [] })`.
- **Skipped test:** `empty saveId is not playable`.

## Intact fixtures

Every committed fixture under `fixtures/` loads with no throw, finite HP/MP, kept inventory ids and quest ids, a stable `saveId`, and a 4 / 4 / 3 scene pad. Those checks stay green. The skipped tests above are the faults this suite will keep visible until the owning files are free to change.
