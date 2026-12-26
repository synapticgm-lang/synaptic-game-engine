# Playwright QA suite

Headless Chromium coverage for desktop `1280×800` and phone `390×844`.

```
npm run qa:e2e
```

`npm run test:e2e` runs the same suite. First-time setup:

```
npm install
npx playwright install chromium
```

The runner builds the app with stub Supabase env, serves `vite preview`, and intercepts `gm-turn` plus other hosted calls. Tests never call OpenRouter.

## What it covers

- Boot, Quick Start for LitRPG / Story RPG / Tabletop, inventory, merchant or salvage, quest journal, character sheet, settings/save, local save + reload + Continue (`e2e/smoke.spec.ts`)
- Mid-run Menu, World Map, Local Area Map, Interior Map, and Inventory opened more than once; UI inventory items/quantities/gold and map current-location / visited nodes compared with the live IndexedDB save (`e2e/qa-midrun.spec.ts`)
- Mode HUD bars, Quest Book, Codex drawer, tabletop sheet, and v2 theme switching (`e2e/qa-modes.spec.ts`)
- Manual LitRPG stat-point spend persistence (`e2e/qa-stats.spec.ts`)

Screenshots land in `qa-screenshots/` (gitignored) so maps and UI can be inspected after a run.

Run this on the combined release branch right before shipping.
