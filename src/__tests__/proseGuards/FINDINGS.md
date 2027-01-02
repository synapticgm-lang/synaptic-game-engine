# Offline prose and packet guard findings

Recorded 23 Dec 2026 (UK time). Flag-only. No OpenRouter calls. These notes are a baseline for the new suite in this folder, not a person-read live-game pass (HISTORY H4).

## `npm run prose:check`

Command finished with exit 0 and printed:

```
prose:check: no turns.jsonl run resolved; skipping factCheck
skipped detectors: factCheck-no-turns-jsonl, live-checks-dir-missing
prose:check done (flag-only)
```

What that means on this machine:

- No `scripts/ai-player-browser/runs/*/turns.jsonl` tape was present, so `factCheck.mjs` did not score a recorded run.
- The default live-check folder in `scripts/prose-check.mjs` is a Windows path (`C:\Users\littl\synapticgm-live-checks`) and is missing here, so recorded live-check markdown was not scanned.
- Existing `scripts/prose-check.mjs` structural flags stay on tapes and live-check markdown. The new detectors in `structuralDetectors.ts` run from `proseGuards.test.ts` against live headless packets and synthetic fault shapes.

No real tape flags were available to copy into this file.

## Live headless packets (writer double, `$0.00`)

Seeds: LitRPG summoned-pact 56000, Story RPG salt-road-heist 56001, tabletop SRD 5.2 cursed-keep 56002. Path: live New Game paint / RPG Quick start, then Search, through `resolveTurnHeadless`. `writerQueue.openRouterCalls` stayed 0.

Observed, not treated as a gate fail for this isolated suite:

1. **Writer double pages are one contract line.** After Search the committed GM page is the stub form `The beat of turn N landed at <place>.` The prose detectors flag that as `one-line-page`. Packet and pad checks still run. A person-read live writer page is the acceptance gate.
2. **Tabletop pad chips can outnumber the scene count.** After Search on cursed-keep 56002, `offeredPad.choices` and `resolveOfferedChoices` stayed at 3, while `offeredPad.chips` also carried two recruit hire rows (D-100). The 4/4/3 detector counts scene chips after dropping `systemPromptChips` extras.
3. **RPG origin row is five setup chips by design.** Origin: Acolyte / Criminal / Sage / Soldier plus Quick start. That row is not judged as a 4-chip scene pad (HISTORY H1, brief 60).
4. **Origin pad chips can be empty while choices are filled.** On a stamped RPG opening, `offeredPad.choices` listed the five origin labels and `offeredPad.chips` was `[]`. `originPadChips` still minted the typed `origin:*` ids. `resolveActionIdFromState(..., Quick start)` was null and `buildCompletedEventPacket` before the pick returned an empty verb / `blocked`. After `resolveTurnHeadless` settled Quick start, `character.origin` was set, the next pad was four scene chips, and `buildCompletedEventPacket` resolved `chose`. This suite does not edit `src/game/` to close that pre-pick gap.
5. **RPG Quick start + opening paint does not leave `completedEvent` on the save.** The origin turn still writes the GM page and the first scene pad. The chose outcome is checked by rebuilding the packet after settle.

## What this suite does not claim

Green detectors do not prove the live prose is good. CODING.md and HISTORY H4 still require a person to read a live game and count 4 / 4 / 3 options.
