# Playwright smoke suite

Headless Chromium coverage for desktop `1280×800` and phone `390×844`.

```
npm run test:e2e
```

The runner builds the app with stub Supabase env, serves `vite preview`, and intercepts `gm-turn` plus other hosted calls. Tests never call OpenRouter.

Covered flows: boot, Quick Start for LitRPG / Story RPG / Tabletop, inventory, merchant or salvage, quest journal, character sheet, settings/save, local save + reload + Continue.
