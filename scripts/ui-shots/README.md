# UI-1 screenshot harness (scaffold)

`npm run ui:shots` writes a **manifest CSV** of the 23 themes × 2 widths × capture slots the plan names (prose, options, modal, HUD, 4 button states). It does **not** capture pixels yet.

## Why no live captures in this job

Brief UI-1 asked for `pixelmatch` (and optionally `@axe-core/puppeteer`) as **new** dependencies. Queue g / Self-solve: a new dependency needs John's yes. This scaffold ships without those packages so the gate stays dependency-clean.

## After John says yes to `pixelmatch`

1. Add `pixelmatch` (and a capture runner such as Playwright/Puppeteer if chosen) under `devDependencies`.
2. Implement `capture.mjs` to fill `scripts/ui-shots/out/` with PNGs + contact sheet + diff against `baselines/`.
3. Keep the CSV schema in `manifest.mjs` so later briefs shrink the contrast allowlist against the same theme ids.
