# Theme art provenance (UI-0)

Recorded 17 Dec 2026 for queue g job g15 / brief UI-0. No files were recompressed or renamed.

## Summary

- **Files under public/themes/:** 74 (66 JPEG bytes with .png names, 8 SVG).
- **On-disk size:** 18.54 MB (plan note ~18.5 MB; measured 18.54 MB).
- **Integration Blue:** CSS-only; no bitmaps under public/themes/integration-blue/.

## Origin (from repo evidence)

| Claim | Source in repo |
|---|---|
| Material theme panel / atmosphere / frame-filigree bitmaps | src/game/uiTheme.ts comment: "OpenRouter panel / frame / atmosphere PNGs" under public/themes/<themeKey>/ |
| Credits page lists theme packs as SynapticGM original | src/legal/credits.ts bundled-art row |
| Unconfirmed third-party archive map | docs/legal/credits-unconfirmed.md ("If any file … is actually a bought or third-party archive…") |
| Open licence gap called out | docs/orders/tt-coin-credits.md ("art in public/ … whose origin is not recorded") |

Where a per-file commission receipt, prompt log, or pack invoice is **not** in the repo, the table below says **unknown** for the detailed origin, while still noting the OpenRouter / SynapticGM claims above.

## Loader audit (boot vs equipped)

- **Boot:** no code path preloads every theme bitmap. Vite serves public/ on demand.
- **When a material theme is equipped / previewed:** pplyUiThemeToDocument sets CSS url(...) for panel, atmosphere and frame-filigree (uiTheme.ts). The browser fetches those three paths for the **active** theme only.
- **Shop / locker chips:** MainMenu.tsx calls 	hemePanelTextureUrl for the theme chip being rendered (panel only for that row), so browsing the shop can load more panels, not the full 22×3 set at once.
- **SVG grain fallbacks** at public/themes/*.svg (canvas-banner, dusk-thread, moss-grain, scale-enamel, soot-grid) and undead SVG companions are separate from the OpenRouter JPEG-as-PNG set; origin for those SVGs is also **unknown** beyond the Credits "SynapticGM original" claim.

## File table

| Path | Pixels (W×H) | Bytes | On-disk format | Origin | Licence note |
|---|---:|---:|---|---|---|
| public\themes\angelic-radiance\atmosphere.png | 1024×1024 | 264795 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\angelic-radiance\frame-filigree.png | 1024×1024 | 218928 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\angelic-radiance\panel.png | 1024×1024 | 206029 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\bone-reliquary\atmosphere.png | 1024×1024 | 184524 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\bone-reliquary\frame-filigree.png | 1024×1024 | 261541 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\bone-reliquary\panel.png | 1024×1024 | 326899 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\canvas-banner.svg | 32×32 | 481 | svg | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\cyborg-chassis\atmosphere.png | 1024×1024 | 130380 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\cyborg-chassis\frame-filigree.png | 1024×1024 | 127583 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\cyborg-chassis\panel.png | 1024×1024 | 285595 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\dark-elf-umbrance\atmosphere.png | 1024×1024 | 94229 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\dark-elf-umbrance\frame-filigree.png | 1024×1024 | 245917 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\dark-elf-umbrance\panel.png | 1024×1024 | 487049 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\dragon-hoard\atmosphere.png | 1024×1024 | 315291 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\dragon-hoard\frame-filigree.png | 1024×1024 | 302052 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\dragon-hoard\panel.png | 1024×1024 | 294469 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\dusk-thread.svg | 56×56 | 487 | svg | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\dwarf-forgehall\atmosphere.png | 1024×1024 | 196823 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\dwarf-forgehall\frame-filigree.png | 1024×1024 | 261516 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\dwarf-forgehall\panel.png | 1024×1024 | 395954 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\ember-depths\atmosphere.png | 1024×1024 | 209778 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\ember-depths\frame-filigree.png | 1024×1024 | 197150 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\ember-depths\panel.png | 1024×1024 | 299127 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\fae-glamour\atmosphere.png | 1024×1024 | 171463 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\fae-glamour\frame-filigree.png | 1024×1024 | 373380 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\fae-glamour\panel.png | 1024×1024 | 154003 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\glass-spire\atmosphere.png | 1024×1024 | 348863 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\glass-spire\frame-filigree.png | 1024×1024 | 190192 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\glass-spire\panel.png | 1024×1024 | 357897 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\goblin-scrapheap\atmosphere.png | 1024×1024 | 311886 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\goblin-scrapheap\frame-filigree.png | 1024×1024 | 160429 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\goblin-scrapheap\panel.png | 1024×1024 | 578255 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\high-elf-spire\atmosphere.png | 1024×1024 | 225544 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\high-elf-spire\frame-filigree.png | 1024×1024 | 255775 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\high-elf-spire\panel.png | 1024×1024 | 261135 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\infernal-pact\atmosphere.png | 1024×1024 | 183721 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\infernal-pact\frame-filigree.png | 1024×1024 | 247323 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\infernal-pact\panel.png | 1024×1024 | 449232 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\merfolk-abyss\atmosphere.png | 1024×1024 | 200357 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\merfolk-abyss\frame-filigree.png | 1024×1024 | 285026 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\merfolk-abyss\panel.png | 1024×1024 | 201952 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\moss-grain.svg | 64×64 | 653 | svg | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\neon-protocol\atmosphere.png | 1024×1024 | 148540 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\neon-protocol\frame-filigree.png | 1024×1024 | 276398 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\neon-protocol\panel.png | 1024×1024 | 311731 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\noir-crimson\atmosphere.png | 1024×1024 | 196437 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\noir-crimson\frame-filigree.png | 1024×1024 | 187210 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\noir-crimson\panel.png | 1024×1024 | 439321 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\orc-warcamp\atmosphere.png | 1024×1024 | 382175 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\orc-warcamp\frame-filigree.png | 1024×1024 | 370588 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\orc-warcamp\panel.png | 1024×1024 | 688047 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\parchment-ledger\atmosphere.png | 1024×1024 | 312489 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\parchment-ledger\frame-filigree.png | 1024×1024 | 334833 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\parchment-ledger\panel.png | 1024×1024 | 472812 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\phoenix-ashrise\atmosphere.png | 1024×1024 | 110518 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\phoenix-ashrise\frame-filigree.png | 1024×1024 | 221615 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\phoenix-ashrise\panel.png | 1024×1024 | 458209 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\phosphor-terminal\atmosphere.png | 1024×1024 | 180665 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\phosphor-terminal\frame-filigree.png | 1024×1024 | 234662 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\phosphor-terminal\panel.png | 1024×1024 | 847234 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\scale-enamel.svg | 40×28 | 532 | svg | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\soot-grid.svg | 48×48 | 401 | svg | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\undead-ossuary\atmosphere.png | 1024×1024 | 333309 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\undead-ossuary\atmosphere.svg | 512×512 | 1278 | svg | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\undead-ossuary\frame-filigree.png | 1024×1024 | 190513 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\undead-ossuary\frame-knuckle.svg | 64×64 | 1021 | svg | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\undead-ossuary\panel-ash.png | 1024×1024 | 535154 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\undead-ossuary\panel-ash.svg | 128×128 | 1792 | svg | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\vampire-nocturne\atmosphere.png | 1024×1024 | 201867 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\vampire-nocturne\frame-filigree.png | 1024×1024 | 308388 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\vampire-nocturne\panel.png | 1024×1024 | 289537 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\wood-elf-grove\atmosphere.png | 1024×1024 | 376911 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\wood-elf-grove\frame-filigree.png | 1024×1024 | 376057 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |
| public\themes\wood-elf-grove\panel.png | 1024×1024 | 385427 | JPEG (extension .png) | unknown (repo claims OpenRouter-generated SynapticGM material for theme folder PNGs; no per-file receipt in tree) | unknown — Credits currently say Original; confirm before redistributing |

## Left for John

- Confirm whether every JPEG-as-PNG row is OpenRouter SynapticGM output (and keep or amend the Credits Original line).
- Optional later: rename extensions to .jpg or recompress to WebP (UI-0 deliberately did **not** recompress).

## UI-8 test image batch (queue j job j15, D-152), 21 Dec 2026

These 15 test images were made for John to inspect. They are stored outside the repo, in `C:\Users\littl\synapticgm-run-logs\ui8-test-images-2026-12\`, with `index.md` and `index.json` listing theme, file, prompt, model and cost. They have not been copied into `public/themes/` or applied to the game. The full UI-8 rollout waits for John's approval.

- Origin: generated through OpenRouter's `images/generations` endpoint with the model `black-forest-labs/flux.2-klein-4b`, by `C:\Users\littl\synapticgm-run-logs\j15-generate-ui8-images.mjs`, adapted from `scripts/generate-theme-textures.mjs`.
- Prompts: the kid-safe prefix and the existing theme prompts from `scripts/generate-theme-textures.mjs` for Cyborg Chassis, Parchment Ledger, Dwarf Forgehall and Angelic Radiance. Integration Blue, which that script skips, used new prompts based on its catalog description ("cold registrar panels — cyan on slate") and the UI plan's plain-line notched-corner look. The Angelic Radiance background prompt asked for the light surface variant named in the UI plan.
- Cost: OpenRouter reported 0.014 USD per image, 0.210 USD for 15 images.
- Licence: generated output from that model through OpenRouter. No third-party kit pixels were used. Terms of the model's output licence were not checked in this job.

| Theme | Files | Pixels | On-disk format |
|---|---|---|---|
| Integration Blue | integration-blue/panel.png, integration-blue/frame-filigree.png, integration-blue/atmosphere.png | 1024x1024 | panel and atmosphere PNG; frame JPEG with .png name |
| Cyborg Chassis | cyborg-chassis/panel.png, cyborg-chassis/frame-filigree.png, cyborg-chassis/atmosphere.png | 1024x1024 | panel JPEG with .png name; frame and atmosphere PNG |
| Parchment Ledger | parchment-ledger/panel.png, parchment-ledger/frame-filigree.png, parchment-ledger/atmosphere.png | 1024x1024 | PNG |
| Dwarf Forgehall | dwarf-forgehall/panel.png, dwarf-forgehall/frame-filigree.png, dwarf-forgehall/atmosphere.png | 1024x1024 | PNG |
| Angelic Radiance | angelic-radiance/panel.png, angelic-radiance/frame-filigree.png, angelic-radiance/atmosphere.png | 1024x1024 | PNG |
