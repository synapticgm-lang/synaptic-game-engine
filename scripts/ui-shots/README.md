# UI screenshot tooling

`npm run ui:shots` writes a **manifest CSV** of the 23 themes × 2 widths × capture slots the plan names (prose, options, modal, HUD, 4 button states).

## Screenshot comparison (D-149)

`compare.mjs` compares two PNG screenshots with `pixelmatch` and writes a diff PNG of the changed pixels:

```
node scripts/ui-shots/compare.mjs <baseline.png> <candidate.png> [diff.png] [--threshold=0.1] [--max-diff=0]
```

It prints the differing pixel count and exits with 1 when that count is above `--max-diff`.
`compareScreenshots(baseline, candidate, { diffPath, threshold })` is the same comparison for tests.

## Built-app network and font check (D-148)

`network-check.mjs` serves `dist/` with `vite preview`, opens it in the installed Chrome or Edge through `puppeteer-core`, records every request, and checks `document.fonts.check` for each theme's faces:

```
npm run build
node scripts/ui-shots/network-check.mjs
```

It fails if any request goes to `fonts.googleapis.com` or `fonts.gstatic.com`, or if a declared face is not loaded. Results go to `scripts/ui-shots/out/network-check.json`.
