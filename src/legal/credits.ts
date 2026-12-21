/**
 * Player-visible Credits / Attribution. Only things the live game actually uses.
 * Do not invent credits. Do not name licensed tabletop brands we do not use.
 */

import { GAME_ICONS_CREDITS, GAME_ICON_GLYPHS } from '@/components/icons/SgmIcon';

export const CREDITS_PATH = '/credits';

/** game-icons.net glyphs (CC BY 3.0), one row per author, with the credit line the licence asks for. */
const GAME_ICON_CREDIT_ROWS: CreditRow[] = GAME_ICONS_CREDITS.map((line) => {
  const author = line.replace(/^Icons made by /, '').replace(/\. Available on .*$/, '');
  const glyphs = Object.values(GAME_ICON_GLYPHS)
    .filter((g) => g.author === author)
    .map((g) => g.icon);
  return {
    work: `game-icons.net icons by ${author}`,
    source: `${author}, game-icons.net (${glyphs.join(', ')})`,
    license: 'CC BY 3.0',
    usedFor: 'RPG glyphs in the quest journal, the codex, the character profile and loot labels',
    url: 'https://game-icons.net',
    notice: line,
  };
});
export const CREDITS_LAST_UPDATED = '28 November 2026';

/** The attribution CC BY 4.0 requires for SRD 5.2.1, word for word. */
export const SRD_5_2_1_NOTICE =
  'This work includes material from the System Reference Document 5.2.1 (SRD 5.2.1) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.';

export type CreditRow = {
  work: string;
  source: string;
  license: string;
  usedFor: string;
  url?: string;
  /** A licence notice shown word for word under the row. */
  notice?: string;
};

export type CreditSection = {
  id: string;
  title: string;
  intro?: string;
  rows: CreditRow[];
};

export const CREDIT_SECTIONS: CreditSection[] = [
  {
    id: 'fonts',
    title: 'Fonts',
    intro:
      'Bundled with the game from the Fontsource packages for UI, story text, and theme packs. SIL Open Font License (OFL), except Special Elite (Apache License 2.0). The licence text for each bundled font is in /fonts/licenses/. System fonts such as Georgia are used only as fallbacks.',
    rows: [
      {
        work: 'Inter',
        source: 'Rasmus Andersson',
        license: 'SIL OFL 1.1',
        usedFor: 'Default UI typeface',
        url: 'https://fonts.google.com/specimen/Inter',
      },
      {
        work: 'Cinzel',
        source: 'Natanael Gama',
        license: 'SIL OFL 1.1',
        usedFor: 'Default story / serif headings',
        url: 'https://fonts.google.com/specimen/Cinzel',
      },
      {
        work: 'Cinzel Decorative',
        source: 'Natanael Gama',
        license: 'SIL OFL 1.1',
        usedFor: 'Ornamental theme headings',
        url: 'https://fonts.google.com/specimen/Cinzel+Decorative',
      },
      {
        work: 'Cormorant Garamond',
        source: 'Christian Thalmann',
        license: 'SIL OFL 1.1',
        usedFor: 'Theme story type and comic captions',
        url: 'https://fonts.google.com/specimen/Cormorant+Garamond',
      },
      {
        work: 'Crimson Pro',
        source: 'Jacques Le Bailly',
        license: 'SIL OFL 1.1',
        usedFor: 'Theme story type',
        url: 'https://fonts.google.com/specimen/Crimson+Pro',
      },
      {
        work: 'Grenze Gotisch',
        source: 'Omnibus-Type',
        license: 'SIL OFL 1.1',
        usedFor: 'Gothic theme type',
        url: 'https://fonts.google.com/specimen/Grenze+Gotisch',
      },
      {
        work: 'Libre Baskerville',
        source: 'Impallari Type',
        license: 'SIL OFL 1.1',
        usedFor: 'Theme story type',
        url: 'https://fonts.google.com/specimen/Libre+Baskerville',
      },
      {
        work: 'MedievalSharp',
        source: 'Wojciech Kalinowski',
        license: 'SIL OFL 1.1',
        usedFor: 'Carved / mountain theme type',
        url: 'https://fonts.google.com/specimen/MedievalSharp',
      },
      {
        work: 'Orbitron',
        source: 'Matt McInerney',
        license: 'SIL OFL 1.1',
        usedFor: 'HUD / sci-fi theme type',
        url: 'https://fonts.google.com/specimen/Orbitron',
      },
      {
        work: 'Bangers',
        source: 'Vernon Adams',
        license: 'SIL OFL 1.1',
        usedFor: 'Comic speech bubbles',
        url: 'https://fonts.google.com/specimen/Bangers',
      },
      {
        work: 'Special Elite',
        source: 'Astigmatic',
        license: 'Apache License 2.0',
        usedFor: 'Typewriter / crypt theme type',
        url: 'https://fonts.google.com/specimen/Special+Elite',
      },
      {
        work: 'Spectral',
        source: 'Production Type',
        license: 'SIL OFL 1.1',
        usedFor: 'Theme story type',
        url: 'https://fonts.google.com/specimen/Spectral',
      },
    ],
  },
  {
    id: 'icons',
    title: 'Icons',
    rows: [
      {
        work: 'Lucide (lucide-react)',
        source: 'Lucide Contributors (portions: Cole Bemis / Feather)',
        license: 'ISC',
        usedFor: 'Buttons, HUD, settings, and menus',
        url: 'https://lucide.dev',
        notice:
          'ISC License. Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2022.',
      },
      ...GAME_ICON_CREDIT_ROWS,
      {
        work: 'Inventory glyphs',
        source: 'SynapticGM (original drawings)',
        license: 'Original; bundled with the game',
        usedFor: 'Item icons, armor/weapon glyphs, and the paper-doll silhouette',
      },
    ],
  },
  {
    id: 'bundled-art',
    title: 'Bundled art and textures',
    intro:
      'Theme and map textures shipped under public/. Original SynapticGM work. Items whose licence is not confirmed are listed for John in docs/legal/credits-unconfirmed.md, not guessed here.',
    rows: [
      {
        work: 'Theme material packs',
        source: 'SynapticGM',
        license: 'Original',
        usedFor:
          'Panel, frame-filigree and atmosphere textures for race and shop theme kits (public/themes/*).',
      },
      {
        work: 'Adventure map textures',
        source: 'SynapticGM',
        license: 'Original',
        usedFor: 'Local map parchment and terrain grain (public/maps/).',
      },
      {
        work: 'Theme SVG grain fallbacks',
        source: 'SynapticGM',
        license: 'Original',
        usedFor: 'Vector grain under public/themes/ when a bitmap is not used.',
      },
    ],
  },
  {
    id: 'audio',
    title: 'Audio',
    intro: 'We do not ship a third-party sound library. Dice skins are original drawings.',
    rows: [
      {
        work: 'Web Speech API',
        source: 'Your browser / device',
        license: 'Platform feature',
        usedFor: 'Optional GM narration (text-to-speech). Voices belong to the OS or browser, not SynapticGM.',
        url: 'https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API',
      },
    ],
  },
  {
    id: 'libraries',
    title: 'Libraries',
    intro:
      'Every runtime dependency from package.json dependencies, plus the staff AI-player harness. Build tooling (Vite, Vitest, ESLint, TypeScript, Tailwind, and the rest of devDependencies) is omitted. Grant texts come from each package LICENSE file where present; open items are in docs/legal/credits-unconfirmed.md.',
    rows: [
      {
        work: 'React',
        source: 'Meta (Facebook, Inc. and its affiliates) and contributors',
        license: 'MIT',
        usedFor: 'The app interface',
        url: 'https://react.dev',
        notice: 'React, Copyright (c) Facebook, Inc. and its affiliates. Licensed under the MIT License.',
      },
      {
        work: 'react-dom',
        source: 'Meta (Facebook, Inc. and its affiliates) and contributors',
        license: 'MIT',
        usedFor: 'DOM renderer for the React UI',
        url: 'https://react.dev',
        notice: 'react-dom, Copyright (c) Facebook, Inc. and its affiliates. Licensed under the MIT License.',
      },
      {
        work: 'jsPDF',
        source: 'James Hall, yWorks GmbH and contributors',
        license: 'MIT',
        usedFor: 'Optional session PDF export',
        url: 'https://github.com/parallax/jsPDF',
        notice:
          'jsPDF, Copyright (c) 2010-2025 James Hall, https://github.com/MrRio/jsPDF; (c) 2015-2025 yWorks GmbH, https://www.yworks.com/. Licensed under the MIT License.',
      },
      {
        work: 'Supabase JS (@supabase/supabase-js)',
        source: 'Supabase',
        license: 'MIT',
        usedFor: 'Optional cloud saves and account session',
        url: 'https://supabase.com',
        notice: 'Supabase JS, Copyright (c) 2020 Supabase. Licensed under the MIT License.',
      },
      {
        work: 'Transformers.js (@xenova/transformers)',
        source: 'Xenova and contributors',
        license: 'Apache-2.0',
        usedFor: 'In-browser story memory (matching earlier scenes to the current one)',
        url: 'https://github.com/xenova/transformers.js',
        notice:
          'Transformers.js (@xenova/transformers), Copyright Xenova. Licensed under the Apache License, Version 2.0 (https://www.apache.org/licenses/LICENSE-2.0).',
      },
      {
        work: 'Fuse.js',
        source: 'Kirollos Risk and contributors',
        license: 'Apache-2.0',
        usedFor: 'Matching names the player types to the people, items and places in the game',
        url: 'https://github.com/krisk/Fuse',
        notice: 'Fuse.js, Copyright 2017 Kirollos Risk. Licensed under the Apache License, Version 2.0 (https://www.apache.org/licenses/LICENSE-2.0).',
      },
      {
        work: 'Puppeteer (puppeteer-core)',
        source: 'Chrome DevTools team (Google) and contributors',
        license: 'Apache-2.0',
        usedFor: 'Our automated AI-player test harness (staff testing only; not part of play)',
        url: 'https://github.com/puppeteer/puppeteer',
        notice: 'Puppeteer, Copyright Google Inc. Licensed under the Apache License, Version 2.0 (https://www.apache.org/licenses/LICENSE-2.0).',
      },
      {
        work: 'Zod',
        source: 'Colin McDonnell and contributors',
        license: 'MIT',
        usedFor:
          'Checking data at the edges (writer replies, save files, the skills library) and the structured-output schema that limits the story writer to the people, items and places on the ledger',
        url: 'https://github.com/colinhacks/zod',
        notice: 'Zod, Copyright (c) 2025 Colin McDonnell. Licensed under the MIT License.',
      },
      {
        work: 'Google Identity (@react-oauth/google)',
        source: '@react-oauth/google',
        license: 'MIT (package.json; full grant text unconfirmed — see docs/legal/credits-unconfirmed.md)',
        usedFor: 'Optional Sign in with Google',
        url: 'https://github.com/MomenSherif/react-oauth',
      },
    ],
  },
  {
    id: 'apis',
    title: 'Hosted AI',
    intro: 'Named in Settings when you use hosted AI. We do not list secret keys or unused providers.',
    rows: [
      {
        work: 'Gemini',
        source: 'Google',
        license: 'Paid / hosted API',
        usedFor: 'Story writing on hosted tiers',
        url: 'https://ai.google.dev',
      },
      {
        work: 'DeepSeek',
        source: 'DeepSeek',
        license: 'MIT (DeepSeek V4.1 Flash weights)',
        usedFor: 'Story writing on hosted Free (via OpenRouter)',
        url: 'https://www.deepseek.com',
      },
      {
        work: 'OpenRouter',
        source: 'OpenRouter',
        license: 'Paid / hosted API',
        usedFor: 'Free DeepSeek writer, Mid/High story writers, Free Llama failover, and images',
        url: 'https://openrouter.ai',
      },
      {
        work: 'Flux',
        source: 'Black Forest Labs',
        license: 'Paid / hosted API',
        usedFor: 'Scene and comic images (via OpenRouter, or direct when enabled)',
        url: 'https://blackforestlabs.ai',
      },
    ],
  },
  {
    id: 'rules',
    title: 'Rules',
    rows: [
      {
        work: 'System Reference Document 5.2.1 (SRD 5.2.1)',
        source: 'Wizards of the Coast LLC',
        license: 'CC BY 4.0',
        usedFor:
          'Tabletop rules as written: ability scores, checks, combat, conditions, death saves, species, classes, spells, monsters, equipment and shop prices, coins, travel, and experience.',
        url: 'https://www.dndbeyond.com/srd',
        notice: SRD_5_2_1_NOTICE,
      },
      {
        work: '5e-database (2024 SRD 5.2.1 data)',
        source: '5e-bits contributors (Adrian Padua, Christopher Ward and others)',
        license: 'MIT (the database); its SRD 5.2.1 content is CC BY 4.0',
        usedFor:
          'The bundled rules data: monster stat blocks, spell levels, class lists and Concentration, and magic item rarity and attunement.',
        url: 'https://github.com/5e-bits/5e-database',
        notice: `5e-database, Copyright (c) 2018-2020 Adrian Padua, Christopher Ward. Licensed under the MIT License. ${SRD_5_2_1_NOTICE}`,
      },
      {
        work: 'Datasworn oracles (character role/goal/descriptor; settlement trouble; turning point)',
        source: 'Shawn Tomkin (Ironsworn), rsek (Datasworn), XenotropicDev (TheOracle)',
        license: 'MIT (Datasworn code/schema); CC BY 4.0 (oracle text)',
        usedFor:
          'NPC agenda seeds and OPT-2 LitRPG/RPG situation seeds (troubles, turning points). Flavour seeds only in tabletop. Only CC BY 4.0 oracle objects are imported; never NC text.',
        url: 'https://github.com/rsek/datasworn',
        notice:
          'Oracle text from Datasworn / Ironsworn. Credit: Shawn Tomkin (Ironsworn), rsek (Datasworn), XenotropicDev (TheOracle). MIT code, CC BY 4.0 oracle text. https://github.com/rsek/datasworn ; https://tomkinpress.com/pages/licensing',
      },
      {
        work: "The Lazy GM's Resource Document",
        source: 'Michael E. Shea',
        license: 'CC BY 4.0',
        usedFor:
          'Tabletop adventure-hook seed rows for the OPT-2 quest generator. Stat blocks, DCs and XP rewards stay SRD 5.2.1 only.',
        url: 'https://www.slyflourish.com/',
        notice:
          "Adventure hooks from The Lazy GM's Resource Document by Michael E. Shea, licensed under CC BY 4.0. https://creativecommons.org/licenses/by/4.0/",
      },
      {
        work: 'SynapticGM coin tables',
        source: 'SynapticGM',
        license: 'Original',
        usedFor:
          'Tabletop individual and hoard coin tables scaled by challenge rating. Our own tables, set against SRD 5.2.1 prices; not copied from any published treasure table.',
      },
      {
        work: 'SynapticGM LitRPG and story RPG presentation',
        source: 'SynapticGM',
        license: 'Original',
        usedFor: 'System panels, receipts, standing, and story-RPG framing laid over the shared rules engine.',
      },
      {
        work: 'Engine-first FactSheet (merge M1)',
        source: 'SynapticGM (internal prototype)',
        license: 'Original',
        usedFor:
          'Idea only: one typed per-turn fact sheet the writer narrates. Ported into live owners; not a copy of the prototype module.',
      },
      {
        work: 'Engine NPC personality (merge M5)',
        source: 'SynapticGM (internal prototype persona.mjs)',
        license: 'Original',
        usedFor:
          'Idea only: trait scores, relationship, scene mood, tagged history, stance manner, and social DC shift. Ported into live owners; not a copy of the prototype module.',
      },
      {
        work: 'Multi-step intent reader (merge M2)',
        source: 'SynapticGM (internal prototype)',
        license: 'Original',
        usedFor:
          'Idea only: one free-text message → ordered steps + claims/system lists; engine guards refs from player words or the fact sheet. Ported into intentParser; not a copy of the prototype module. Date 27 October 2026.',
      },
      {
        work: 'Engine-first turn spine (merge M3)',
        source: 'SynapticGM (internal prototype engine.mjs resolveTurn)',
        license: 'Original',
        usedFor:
          'Idea only: one engine-owned turn order (read steps → resolve with SRD 5.2.1 action economy → commit → FactSheet → TurnLog → writer); fight chips capped at 4 legal picks. Ported into turnSpine / actionEconomy / combatChips; not a copy of the prototype module. Date 27 October 2026.',
      },
      {
        work: 'Clause check vs FactSheet (merge M4)',
        source: 'SynapticGM (internal prototype engine.mjs CHECK_SYS / factCheck)',
        license: 'Original',
        usedFor:
          'Idea only: after the writer, classify each clause as colour or fact against the FactSheet; unsupported serious facts get one targeted sentence repair; player claims are never facts. Ported into clauseCheck; not a copy of the prototype module. Date 27 October 2026.',
      },
      {
        work: 'Steal, parley, fight cap, mid-visit proposals (merge M6)',
        source: 'SynapticGM (internal prototype engine.mjs)',
        license: 'Original',
        usedFor:
          'Idea only: Dexterity (Sleight of Hand) vs Passive Perception; social Influence with leverage and persona DC shift; fight chips ≤4 with Flee as Disengage+move; mid-visit add-never-contradict quest proposals. Ported into stealParley / midVisitProposal / combatChips / choiceEdge; not a copy of the prototype module. Date 27 October 2026.',
        },
        {
        work: 'Companions as full persona NPCs (merge M7)',
        source: 'SynapticGM (internal; reuses merge M5 persona)',
        license: 'Original',
        usedFor:
          'Idea only: travelling together is consent, not a second entity kind; per-companion agenda/persona, travel consent, own-acts on FactSheet/TurnLog, approval feeds nudgePersona. Date 27 October 2026.',
      },
      {
        work: 'Custom tabletop rules (player paste)',
        source: 'The player',
        license: 'Player-supplied',
        usedFor:
          'Optional house rules you paste or attach for one campaign. SynapticGM does not provide that document; it is yours. Kid Mode still filters GM output.',
      },
    ],
  },
  {
    id: 'stories',
    title: 'Stories & folklore',
    intro:
      'Campaign bibles, NPCs, and places are original SynapticGM writing. Genre patterns and public-domain folklore are used honestly; we do not copy named novels or other companies’ settings.',
    rows: [
      {
        work: 'Campaign bibles & GM stories',
        source: 'SynapticGM',
        license: 'Original',
        usedFor: 'Premade adventures, openings, and Guide Book text',
      },
      {
        work: 'Vampire, ghost, and undead tropes',
        source: 'Public-domain folklore',
        license: 'Public domain tropes',
        usedFor:
          'Stories such as Cursed Keep and gothic night-court tales. Inspired by traditional folklore (blood-drinking dead, haunted houses), not a specific copyrighted novel or game.',
      },
      {
        work: 'Locked-room / country-house mystery',
        source: 'Public-domain mystery genre',
        license: 'Genre pattern',
        usedFor: 'Original estate-murder stories. Structure only — original names and plot.',
      },
      {
        work: 'LitRPG “System” framing',
        source: 'SynapticGM (genre pattern)',
        license: 'Original setting text',
        usedFor: 'In-world registrar / System panels. Common genre pattern; not any named novel.',
      },
    ],
  },
];
