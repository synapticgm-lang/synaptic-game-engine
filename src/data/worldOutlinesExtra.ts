import type { WorldOutlineDef, WorldOutlineRegion, WorldOutlineSetting } from '@/data/worldOutlines';

/** Extra premade world outlines for Map System v2.
 * Same shape as WORLD_OUTLINES. Adds layout x/y (0-10 grid, for the tweak layer's flip/rotate) and outline tags (for the premise picker).
 * Existing 4 outlines keep their ids; they are merged into WORLD_OUTLINES with x/y. */
export type LaidOutRegion = WorldOutlineRegion & { x: number; y: number };
export type LaidOutOutline = Omit<WorldOutlineDef, 'setting'> & {
  tags: string[];
  regions: LaidOutRegion[];
  setting?: WorldOutlineSetting;
};

export const EXTRA_WORLD_OUTLINES: LaidOutOutline[] = [
 {
  "id": "river-valley-frontier",
  "name": "The River Valley Frontier",
  "description": "A slow river runs from settled farmland out to unclaimed hills. Each bend upstream is wilder than the last.",
  "modes": [
   "litrpg",
   "rpg",
   "dnd"
  ],
  "startingRegionId": "mill-ford",
  "tags": [
   "rural",
   "river",
   "frontier",
   "region",
   "town"
  ],
  "regions": [
   {
    "id": "mill-ford",
    "name": "Mill Ford",
    "blurb": "Market village where the road meets the river.",
    "x": 2,
    "y": 6,
    "tags": [
     "town",
     "river"
    ],
    "connections": [
     "low-fields",
     "river-road"
    ]
   },
   {
    "id": "low-fields",
    "name": "Low Fields",
    "blurb": "Hedged farms and orchards.",
    "x": 1,
    "y": 8,
    "tags": [
     "farm",
     "rural"
    ],
    "connections": [
     "mill-ford",
     "old-wood"
    ]
   },
   {
    "id": "river-road",
    "name": "River Road",
    "blurb": "Towpath, ferries and a toll bridge.",
    "x": 4,
    "y": 5,
    "tags": [
     "river",
     "road"
    ],
    "connections": [
     "mill-ford",
     "bend-town",
     "old-wood"
    ]
   },
   {
    "id": "old-wood",
    "name": "Old Wood",
    "blurb": "Deep forest with older paths under the new ones.",
    "x": 3,
    "y": 8,
    "tags": [
     "forest"
    ],
    "connections": [
     "low-fields",
     "river-road",
     "barrow-hills"
    ]
   },
   {
    "id": "bend-town",
    "name": "Bend Town",
    "blurb": "Last walled town before the frontier.",
    "x": 6,
    "y": 4,
    "tags": [
     "town",
     "trade"
    ],
    "connections": [
     "river-road",
     "high-moor",
     "frontier-camp"
    ]
   },
   {
    "id": "barrow-hills",
    "name": "Barrow Hills",
    "blurb": "Grass mounds and sealed tombs.",
    "x": 5,
    "y": 8,
    "tags": [
     "ruin",
     "hills"
    ],
    "connections": [
     "old-wood",
     "high-moor"
    ]
   },
   {
    "id": "high-moor",
    "name": "High Moor",
    "blurb": "Wind, heather and standing stones.",
    "x": 7,
    "y": 6,
    "tags": [
     "moor",
     "danger"
    ],
    "connections": [
     "bend-town",
     "barrow-hills"
    ]
   },
   {
    "id": "frontier-camp",
    "name": "Frontier Camp",
    "blurb": "Stockade camp at the headwaters.",
    "x": 8,
    "y": 2,
    "tags": [
     "frontier",
     "danger"
    ],
    "connections": [
     "bend-town"
    ]
   }
  ],
  "settlements": [
   {
    "id": "ford-village",
    "name": "Mill Ford",
    "regionId": "mill-ford",
    "kind": "village",
    "biome": "farm",
    "blurb": "Mill, inn and Thursday market.",
    "questTags": [
     "social",
     "trade",
     "farming"
    ]
   },
   {
    "id": "orchard-farms",
    "name": "Orchard Farms",
    "regionId": "low-fields",
    "kind": "village",
    "biome": "farm",
    "blurb": "Scattered farmsteads.",
    "questTags": [
     "farming",
     "social"
    ]
   },
   {
    "id": "toll-bridge",
    "name": "Toll Bridge",
    "regionId": "river-road",
    "kind": "landmark",
    "biome": "river",
    "blurb": "Stone bridge with a toll house.",
    "questTags": [
     "trade",
     "combat"
    ]
   },
   {
    "id": "woodcutter-hall",
    "name": "Woodcutter Hall",
    "regionId": "old-wood",
    "kind": "landmark",
    "biome": "forest",
    "blurb": "Lodge at the edge of the deep trees.",
    "questTags": [
     "combat",
     "ruin"
    ],
    "allowsDungeon": true
   },
   {
    "id": "bend-walls",
    "name": "Bend Town",
    "regionId": "bend-town",
    "kind": "town",
    "biome": "town",
    "blurb": "Walled river town and garrison.",
    "questTags": [
     "trade",
     "social",
     "combat"
    ]
   },
   {
    "id": "barrow-gate",
    "name": "Barrow Gate",
    "regionId": "barrow-hills",
    "kind": "ruin",
    "biome": "hills",
    "blurb": "Opened tomb mouth.",
    "questTags": [
     "dungeon",
     "combat",
     "ruin"
    ],
    "allowsDungeon": true
   },
   {
    "id": "stone-ring",
    "name": "Stone Ring",
    "regionId": "high-moor",
    "kind": "landmark",
    "biome": "moor",
    "blurb": "Standing stones on the moor.",
    "questTags": [
     "ruin",
     "social"
    ]
   },
   {
    "id": "headwater-stockade",
    "name": "Headwater Stockade",
    "regionId": "frontier-camp",
    "kind": "fort",
    "biome": "frontier",
    "blurb": "Log fort at the river source.",
    "questTags": [
     "combat",
     "trade"
    ],
    "allowsDungeon": true
   }
  ]
 },
 {
  "id": "walled-city-wards",
  "name": "The Walled City of Wards",
  "description": "One great walled city split into wards by old walls, canals and guild law. Each ward has its own rules and its own masters.",
  "modes": [
   "litrpg",
   "rpg",
   "dnd"
  ],
  "startingRegionId": "gate-ward",
  "tags": [
   "urban",
   "city",
   "wards",
   "heist",
   "intrigue",
   "single-city"
  ],
  "regions": [
   {
    "id": "gate-ward",
    "name": "Gate Ward",
    "blurb": "Main gate, inns and customs sheds.",
    "x": 5,
    "y": 9,
    "tags": [
     "urban",
     "trade"
    ],
    "connections": [
     "market-ward",
     "dock-ward",
     "low-ward"
    ]
   },
   {
    "id": "market-ward",
    "name": "Market Ward",
    "blurb": "Guild halls and the great market.",
    "x": 5,
    "y": 6,
    "tags": [
     "urban",
     "trade"
    ],
    "connections": [
     "gate-ward",
     "high-ward",
     "temple-ward",
     "dock-ward"
    ]
   },
   {
    "id": "dock-ward",
    "name": "Dock Ward",
    "blurb": "Canal docks and warehouses.",
    "x": 8,
    "y": 7,
    "tags": [
     "urban",
     "canal"
    ],
    "connections": [
     "gate-ward",
     "market-ward",
     "under-ward"
    ]
   },
   {
    "id": "low-ward",
    "name": "Low Ward",
    "blurb": "Crowded tenements and tanneries.",
    "x": 2,
    "y": 8,
    "tags": [
     "urban",
     "slum"
    ],
    "connections": [
     "gate-ward",
     "temple-ward",
     "under-ward"
    ]
   },
   {
    "id": "temple-ward",
    "name": "Temple Ward",
    "blurb": "Shrines, almshouses and the archive.",
    "x": 2,
    "y": 5,
    "tags": [
     "urban",
     "temple"
    ],
    "connections": [
     "market-ward",
     "low-ward",
     "high-ward"
    ]
   },
   {
    "id": "high-ward",
    "name": "High Ward",
    "blurb": "Mansions, the treasury and the council.",
    "x": 5,
    "y": 2,
    "tags": [
     "urban",
     "noble"
    ],
    "connections": [
     "market-ward",
     "temple-ward"
    ]
   },
   {
    "id": "under-ward",
    "name": "Under Ward",
    "blurb": "Old sewers and buried streets.",
    "x": 6,
    "y": 10,
    "tags": [
     "underground",
     "danger"
    ],
    "connections": [
     "dock-ward",
     "low-ward"
    ]
   }
  ],
  "settlements": [
   {
    "id": "gatehouse-inns",
    "name": "Gatehouse Row",
    "regionId": "gate-ward",
    "kind": "district",
    "biome": "urban",
    "blurb": "Inns and customs at the gate.",
    "questTags": [
     "social",
     "trade"
    ]
   },
   {
    "id": "great-market",
    "name": "Great Market",
    "regionId": "market-ward",
    "kind": "district",
    "biome": "trade",
    "blurb": "Guild halls round a vast square.",
    "questTags": [
     "trade",
     "social"
    ]
   },
   {
    "id": "canal-docks",
    "name": "Canal Docks",
    "regionId": "dock-ward",
    "kind": "shore",
    "biome": "canal",
    "blurb": "Barges and bonded warehouses.",
    "questTags": [
     "trade",
     "combat",
     "heist"
    ]
   },
   {
    "id": "tannery-row",
    "name": "Tannery Row",
    "regionId": "low-ward",
    "kind": "district",
    "biome": "slum",
    "blurb": "Tenements and gangs.",
    "questTags": [
     "social",
     "combat"
    ]
   },
   {
    "id": "archive-close",
    "name": "Archive Close",
    "regionId": "temple-ward",
    "kind": "district",
    "biome": "temple",
    "blurb": "Temple archive and almshouse.",
    "questTags": [
     "social",
     "ruin"
    ]
   },
   {
    "id": "treasury-hill",
    "name": "Treasury Hill",
    "regionId": "high-ward",
    "kind": "district",
    "biome": "noble",
    "blurb": "Council hall and treasury vaults.",
    "questTags": [
     "heist",
     "social"
    ],
    "allowsDungeon": true
   },
   {
    "id": "drowned-street",
    "name": "Drowned Street",
    "regionId": "under-ward",
    "kind": "ruin",
    "biome": "underground",
    "blurb": "Buried street under the docks.",
    "questTags": [
     "dungeon",
     "combat"
    ],
    "allowsDungeon": true
   }
  ]
 },
 {
  "id": "great-city-hinterland",
  "name": "The Great City and Hinterland",
  "description": "A holy capital rules the land around it: farms, a marsh, a forge town and old battlefields within a few days ride.",
  "modes": [
   "litrpg",
   "rpg",
   "dnd"
  ],
  "startingRegionId": "capital",
  "tags": [
   "city",
   "region",
   "capital",
   "temple",
   "farm"
  ],
  "regions": [
   {
    "id": "capital",
    "name": "The Capital",
    "blurb": "Cathedral city of spires and old walls.",
    "x": 5,
    "y": 5,
    "tags": [
     "city",
     "temple"
    ],
    "connections": [
     "crown-farms",
     "mire",
     "forge-hills",
     "north-road"
    ]
   },
   {
    "id": "crown-farms",
    "name": "Crown Farms",
    "blurb": "Granary country that feeds the city.",
    "x": 3,
    "y": 7,
    "tags": [
     "farm",
     "rural"
    ],
    "connections": [
     "capital",
     "mire"
    ]
   },
   {
    "id": "mire",
    "name": "The Mire",
    "blurb": "Reed marsh and glassy pools.",
    "x": 2,
    "y": 4,
    "tags": [
     "wetland",
     "danger"
    ],
    "connections": [
     "capital",
     "crown-farms"
    ]
   },
   {
    "id": "forge-hills",
    "name": "Forge Hills",
    "blurb": "Smelters and smoke over the eastern hills.",
    "x": 8,
    "y": 5,
    "tags": [
     "hills",
     "industry"
    ],
    "connections": [
     "capital",
     "scar-field"
    ]
   },
   {
    "id": "north-road",
    "name": "North Road",
    "blurb": "Pilgrim road to the border wall.",
    "x": 5,
    "y": 2,
    "tags": [
     "road"
    ],
    "connections": [
     "capital",
     "border-wall"
    ]
   },
   {
    "id": "border-wall",
    "name": "Border Wall",
    "blurb": "Old fortified wall at the edge of the realm.",
    "x": 5,
    "y": 0,
    "tags": [
     "fort",
     "frontier"
    ],
    "connections": [
     "north-road",
     "scar-field"
    ]
   },
   {
    "id": "scar-field",
    "name": "Scar Field",
    "blurb": "Old battlefield where the ground is wrong.",
    "x": 8,
    "y": 1,
    "tags": [
     "ruin",
     "hazard"
    ],
    "connections": [
     "forge-hills",
     "border-wall"
    ]
   }
  ],
  "settlements": [
   {
    "id": "cathedral-close",
    "name": "Cathedral Close",
    "regionId": "capital",
    "kind": "city",
    "biome": "temple",
    "blurb": "Cathedral, undercroft and court.",
    "questTags": [
     "social",
     "dungeon"
    ],
    "allowsDungeon": true
   },
   {
    "id": "harbor-quarter",
    "name": "Lower Quarter",
    "regionId": "capital",
    "kind": "district",
    "biome": "urban",
    "blurb": "Docks, debt and crowded lanes.",
    "questTags": [
     "trade",
     "social"
    ]
   },
   {
    "id": "granary-village",
    "name": "Granary Village",
    "regionId": "crown-farms",
    "kind": "village",
    "biome": "farm",
    "blurb": "Grain stores and farm folk.",
    "questTags": [
     "farming",
     "social"
    ]
   },
   {
    "id": "reed-pools",
    "name": "Reed Pools",
    "regionId": "mire",
    "kind": "landmark",
    "biome": "wetland",
    "blurb": "Glassy pools and stilt huts.",
    "questTags": [
     "combat",
     "ruin"
    ],
    "allowsDungeon": true
   },
   {
    "id": "cinder-town",
    "name": "Cinder Town",
    "regionId": "forge-hills",
    "kind": "town",
    "biome": "industry",
    "blurb": "Smelter town.",
    "questTags": [
     "trade",
     "combat"
    ]
   },
   {
    "id": "wall-fort",
    "name": "Wall Fort",
    "regionId": "border-wall",
    "kind": "fort",
    "biome": "frontier",
    "blurb": "Garrison on the old wall.",
    "questTags": [
     "combat"
    ]
   },
   {
    "id": "scar-camp",
    "name": "Scar Camp",
    "regionId": "scar-field",
    "kind": "ruin",
    "biome": "hazard",
    "blurb": "Scavenger camp on the battlefield.",
    "questTags": [
     "combat",
     "ruin"
    ],
    "allowsDungeon": true
   }
  ]
 },
 {
  "id": "academy-campus",
  "name": "The Academy and Its Town",
  "description": "A walled academy on a hill, its town below, and grounds that run out into a forbidden forest and lake.",
  "modes": [
   "litrpg",
   "rpg",
   "dnd"
  ],
  "startingRegionId": "great-hall",
  "tags": [
   "academy",
   "school",
   "campus",
   "town",
   "magic"
  ],
  "regions": [
   {
    "id": "great-hall",
    "name": "Great Hall",
    "blurb": "Dining hall, notice boards and the house ranking board.",
    "x": 5,
    "y": 5,
    "tags": [
     "campus"
    ],
    "connections": [
     "dorm-row",
     "library",
     "training-yard",
     "town-gate"
    ]
   },
   {
    "id": "dorm-row",
    "name": "Dorm Row",
    "blurb": "House towers and common rooms.",
    "x": 2,
    "y": 4,
    "tags": [
     "campus",
     "residential"
    ],
    "connections": [
     "great-hall",
     "library"
    ]
   },
   {
    "id": "library",
    "name": "Old Library",
    "blurb": "Stacks, reading rooms and locked wings.",
    "x": 4,
    "y": 2,
    "tags": [
     "campus",
     "archive"
    ],
    "connections": [
     "great-hall",
     "dorm-row",
     "undercroft"
    ]
   },
   {
    "id": "training-yard",
    "name": "Training Yard",
    "blurb": "Duel rings and exam arenas.",
    "x": 8,
    "y": 4,
    "tags": [
     "campus",
     "arena"
    ],
    "connections": [
     "great-hall",
     "forest-edge"
    ]
   },
   {
    "id": "town-gate",
    "name": "Gate Town",
    "blurb": "Shops, taverns and lodgings below the hill.",
    "x": 5,
    "y": 8,
    "tags": [
     "town",
     "trade"
    ],
    "connections": [
     "great-hall",
     "lake-shore"
    ]
   },
   {
    "id": "forest-edge",
    "name": "Forbidden Forest",
    "blurb": "Out of bounds after dark.",
    "x": 9,
    "y": 7,
    "tags": [
     "forest",
     "danger"
    ],
    "connections": [
     "training-yard",
     "lake-shore"
    ]
   },
   {
    "id": "lake-shore",
    "name": "Lake Shore",
    "blurb": "Boathouse and a drowned tower.",
    "x": 7,
    "y": 9,
    "tags": [
     "lake"
    ],
    "connections": [
     "town-gate",
     "forest-edge"
    ]
   },
   {
    "id": "undercroft",
    "name": "Under the Library",
    "blurb": "Sealed vaults below the stacks.",
    "x": 3,
    "y": 0,
    "tags": [
     "dungeon",
     "secret"
    ],
    "connections": [
     "library"
    ]
   }
  ],
  "settlements": [
   {
    "id": "hall-board",
    "name": "Great Hall",
    "regionId": "great-hall",
    "kind": "landmark",
    "biome": "campus",
    "blurb": "Ranking board and dining tables.",
    "questTags": [
     "social"
    ]
   },
   {
    "id": "house-towers",
    "name": "House Towers",
    "regionId": "dorm-row",
    "kind": "district",
    "biome": "residential",
    "blurb": "Dorms of the rival houses.",
    "questTags": [
     "social"
    ]
   },
   {
    "id": "stacks",
    "name": "Library Stacks",
    "regionId": "library",
    "kind": "landmark",
    "biome": "archive",
    "blurb": "Reading rooms and restricted wing.",
    "questTags": [
     "social",
     "ruin"
    ]
   },
   {
    "id": "exam-arena",
    "name": "Exam Arena",
    "regionId": "training-yard",
    "kind": "landmark",
    "biome": "arena",
    "blurb": "Where midterms are fought.",
    "questTags": [
     "combat"
    ]
   },
   {
    "id": "gate-town",
    "name": "Gate Town",
    "regionId": "town-gate",
    "kind": "town",
    "biome": "town",
    "blurb": "Shops and taverns for students.",
    "questTags": [
     "trade",
     "social"
    ]
   },
   {
    "id": "forest-path",
    "name": "Forest Path",
    "regionId": "forest-edge",
    "kind": "landmark",
    "biome": "forest",
    "blurb": "Trail into the forbidden trees.",
    "questTags": [
     "combat",
     "ruin"
    ],
    "allowsDungeon": true
   },
   {
    "id": "boathouse",
    "name": "Boathouse",
    "regionId": "lake-shore",
    "kind": "shore",
    "biome": "lake",
    "blurb": "Boats and the drowned tower.",
    "questTags": [
     "fishing",
     "dungeon"
    ],
    "allowsDungeon": true
   },
   {
    "id": "sealed-vault",
    "name": "Sealed Vault",
    "regionId": "undercroft",
    "kind": "ruin",
    "biome": "dungeon",
    "blurb": "Secret syllabus vaults.",
    "questTags": [
     "dungeon",
     "combat"
    ],
    "allowsDungeon": true
   }
  ]
 },
 {
  "id": "spire-city",
  "name": "The Spire and Its City",
  "description": "A single impossible tower stands over a city that lives off it. Climbers, guilds and buyers crowd its foot.",
  "modes": [
   "litrpg",
   "rpg",
   "dnd"
  ],
  "startingRegionId": "spire-plaza",
  "tags": [
   "tower",
   "vertical",
   "city",
   "dungeon",
   "climb"
  ],
  "regions": [
   {
    "id": "spire-plaza",
    "name": "Spire Plaza",
    "blurb": "Gate plaza at the tower foot.",
    "x": 5,
    "y": 6,
    "tags": [
     "urban",
     "tower"
    ],
    "connections": [
     "guild-row",
     "market-ring",
     "floor-gate"
    ]
   },
   {
    "id": "guild-row",
    "name": "Guild Row",
    "blurb": "Climber guilds and contract halls.",
    "x": 3,
    "y": 7,
    "tags": [
     "urban"
    ],
    "connections": [
     "spire-plaza",
     "slums"
    ]
   },
   {
    "id": "market-ring",
    "name": "Market Ring",
    "blurb": "Drop buyers and map sellers.",
    "x": 7,
    "y": 7,
    "tags": [
     "urban",
     "trade"
    ],
    "connections": [
     "spire-plaza",
     "noble-terrace"
    ]
   },
   {
    "id": "slums",
    "name": "Fallen Quarter",
    "blurb": "Where failed climbers end up.",
    "x": 2,
    "y": 9,
    "tags": [
     "slum"
    ],
    "connections": [
     "guild-row"
    ]
   },
   {
    "id": "noble-terrace",
    "name": "Patron Terrace",
    "blurb": "Sponsors who bankroll climbs.",
    "x": 8,
    "y": 9,
    "tags": [
     "noble"
    ],
    "connections": [
     "market-ring"
    ]
   },
   {
    "id": "floor-gate",
    "name": "Lower Floors",
    "blurb": "First sealed floors: tutorial biomes.",
    "x": 5,
    "y": 4,
    "tags": [
     "tower",
     "dungeon"
    ],
    "connections": [
     "spire-plaza",
     "mid-floors"
    ]
   },
   {
    "id": "mid-floors",
    "name": "Middle Floors",
    "blurb": "Warden floors, rare drops.",
    "x": 5,
    "y": 2,
    "tags": [
     "tower",
     "dungeon",
     "danger"
    ],
    "connections": [
     "floor-gate",
     "high-floors"
    ]
   },
   {
    "id": "high-floors",
    "name": "Upper Floors",
    "blurb": "Few return. Maps are guesses.",
    "x": 5,
    "y": 0,
    "tags": [
     "tower",
     "dungeon",
     "danger",
     "fog"
    ],
    "connections": [
     "mid-floors"
    ]
   }
  ],
  "settlements": [
   {
    "id": "spire-gate",
    "name": "Spire Gate",
    "regionId": "spire-plaza",
    "kind": "landmark",
    "biome": "tower",
    "blurb": "Registration desk at the door.",
    "questTags": [
     "social",
     "dungeon"
    ],
    "allowsDungeon": true
   },
   {
    "id": "guild-hall",
    "name": "Climbers Guild",
    "regionId": "guild-row",
    "kind": "district",
    "biome": "urban",
    "blurb": "Contracts and party boards.",
    "questTags": [
     "social",
     "trade"
    ]
   },
   {
    "id": "drop-market",
    "name": "Drop Market",
    "regionId": "market-ring",
    "kind": "district",
    "biome": "trade",
    "blurb": "Buyers for loot and maps.",
    "questTags": [
     "trade"
    ]
   },
   {
    "id": "fallen-quarter",
    "name": "Fallen Quarter",
    "regionId": "slums",
    "kind": "district",
    "biome": "slum",
    "blurb": "Cheap beds, desperate people.",
    "questTags": [
     "social",
     "combat"
    ]
   },
   {
    "id": "patron-house",
    "name": "Patron House",
    "regionId": "noble-terrace",
    "kind": "district",
    "biome": "noble",
    "blurb": "Sponsors and contracts.",
    "questTags": [
     "social"
    ]
   },
   {
    "id": "floor-one",
    "name": "Floor One",
    "regionId": "floor-gate",
    "kind": "ruin",
    "biome": "tower",
    "blurb": "First sealed biome.",
    "questTags": [
     "dungeon",
     "combat"
    ],
    "allowsDungeon": true
   },
   {
    "id": "warden-floor",
    "name": "Warden Floor",
    "regionId": "mid-floors",
    "kind": "ruin",
    "biome": "tower",
    "blurb": "A Floor Warden guards the stair.",
    "questTags": [
     "dungeon",
     "combat"
    ],
    "allowsDungeon": true
   },
   {
    "id": "high-stair",
    "name": "High Stair",
    "regionId": "high-floors",
    "kind": "ruin",
    "biome": "tower",
    "blurb": "Unmapped upper stair.",
    "questTags": [
     "dungeon",
     "combat"
    ],
    "allowsDungeon": true
   }
  ]
 },
 {
  "id": "cavern-network",
  "name": "The Deep Cavern Network",
  "description": "A hollow under the world: caves, fungus forests and buried rivers, with one way up to the surface.",
  "modes": [
   "litrpg",
   "rpg",
   "dnd"
  ],
  "startingRegionId": "core-chamber",
  "tags": [
   "underground",
   "cavern",
   "dungeon",
   "core",
   "dark"
  ],
  "regions": [
   {
    "id": "core-chamber",
    "name": "Core Chamber",
    "blurb": "A collapsed cave around a heart of crystal.",
    "x": 5,
    "y": 5,
    "tags": [
     "cave",
     "core"
    ],
    "connections": [
     "fungal-grove",
     "dripping-halls",
     "surface-shaft"
    ]
   },
   {
    "id": "fungal-grove",
    "name": "Fungal Grove",
    "blurb": "Glowing fungus and soft things that eat it.",
    "x": 2,
    "y": 5,
    "tags": [
     "cave",
     "forest"
    ],
    "connections": [
     "core-chamber",
     "black-lake"
    ]
   },
   {
    "id": "dripping-halls",
    "name": "Dripping Halls",
    "blurb": "Wet halls full of echoes.",
    "x": 8,
    "y": 5,
    "tags": [
     "cave"
    ],
    "connections": [
     "core-chamber",
     "rival-deep"
    ]
   },
   {
    "id": "surface-shaft",
    "name": "Surface Shaft",
    "blurb": "The way up, and the way in for adventurers.",
    "x": 5,
    "y": 2,
    "tags": [
     "cave",
     "road"
    ],
    "connections": [
     "core-chamber",
     "surface-town"
    ]
   },
   {
    "id": "surface-town",
    "name": "Surface Town",
    "blurb": "Mining town built on the dungeon trade.",
    "x": 5,
    "y": 0,
    "tags": [
     "town",
     "trade"
    ],
    "connections": [
     "surface-shaft"
    ]
   },
   {
    "id": "black-lake",
    "name": "Black Lake",
    "blurb": "A buried river pools in the dark.",
    "x": 1,
    "y": 8,
    "tags": [
     "cave",
     "water"
    ],
    "connections": [
     "fungal-grove",
     "rival-deep"
    ]
   },
   {
    "id": "rival-deep",
    "name": "The Rival Deep",
    "blurb": "Tunnels claimed by another core.",
    "x": 8,
    "y": 8,
    "tags": [
     "cave",
     "danger"
    ],
    "connections": [
     "dripping-halls",
     "black-lake"
    ]
   }
  ],
  "settlements": [
   {
    "id": "crystal-heart",
    "name": "Crystal Heart",
    "regionId": "core-chamber",
    "kind": "landmark",
    "biome": "cave",
    "blurb": "The core itself.",
    "questTags": [
     "dungeon"
    ]
   },
   {
    "id": "glow-grove",
    "name": "Glow Grove",
    "regionId": "fungal-grove",
    "kind": "landmark",
    "biome": "forest",
    "blurb": "Fungus forest.",
    "questTags": [
     "combat",
     "farming"
    ],
    "allowsDungeon": true
   },
   {
    "id": "echo-halls",
    "name": "Echo Halls",
    "regionId": "dripping-halls",
    "kind": "ruin",
    "biome": "cave",
    "blurb": "Halls good for traps.",
    "questTags": [
     "dungeon",
     "combat"
    ],
    "allowsDungeon": true
   },
   {
    "id": "shaft-camp",
    "name": "Shaft Camp",
    "regionId": "surface-shaft",
    "kind": "landmark",
    "biome": "cave",
    "blurb": "Adventurer camp at the cave mouth.",
    "questTags": [
     "combat",
     "social"
    ]
   },
   {
    "id": "mine-town",
    "name": "Mine Town",
    "regionId": "surface-town",
    "kind": "town",
    "biome": "town",
    "blurb": "Guild office and tavern.",
    "questTags": [
     "trade",
     "social"
    ]
   },
   {
    "id": "lake-shrine",
    "name": "Lake Shrine",
    "regionId": "black-lake",
    "kind": "ruin",
    "biome": "water",
    "blurb": "Drowned shrine.",
    "questTags": [
     "ruin",
     "fishing"
    ],
    "allowsDungeon": true
   },
   {
    "id": "rival-core",
    "name": "Rival Core",
    "regionId": "rival-deep",
    "kind": "ruin",
    "biome": "cave",
    "blurb": "Another core grows here.",
    "questTags": [
     "dungeon",
     "combat"
    ],
    "allowsDungeon": true
   }
  ]
 },
 {
  "id": "gothic-valley-keep",
  "name": "The Gothic Valley",
  "description": "A misted valley under a ruined keep. One village, one road out, and a forest that keeps people in.",
  "modes": [
   "litrpg",
   "rpg",
   "dnd"
  ],
  "startingRegionId": "village",
  "tags": [
   "gothic",
   "horror",
   "keep",
   "valley",
   "isolated",
   "mist"
  ],
  "regions": [
   {
    "id": "village",
    "name": "The Village",
    "blurb": "Shuttered houses, an inn and a chapel.",
    "x": 5,
    "y": 7,
    "tags": [
     "village"
    ],
    "connections": [
     "chapel-hill",
     "mill-stream",
     "keep-road"
    ]
   },
   {
    "id": "chapel-hill",
    "name": "Chapel Hill",
    "blurb": "Chapel and graveyard on the rise.",
    "x": 2,
    "y": 6,
    "tags": [
     "temple",
     "graveyard"
    ],
    "connections": [
     "village",
     "old-forest"
    ]
   },
   {
    "id": "mill-stream",
    "name": "Mill Stream",
    "blurb": "Water mill and fords.",
    "x": 8,
    "y": 7,
    "tags": [
     "river"
    ],
    "connections": [
     "village",
     "bog"
    ]
   },
   {
    "id": "keep-road",
    "name": "Keep Road",
    "blurb": "Switchbacks up to the keep.",
    "x": 5,
    "y": 4,
    "tags": [
     "road",
     "mountain"
    ],
    "connections": [
     "village",
     "the-keep"
    ]
   },
   {
    "id": "the-keep",
    "name": "The Keep",
    "blurb": "Ruined castle above the valley.",
    "x": 5,
    "y": 1,
    "tags": [
     "ruin",
     "keep",
     "danger"
    ],
    "connections": [
     "keep-road"
    ]
   },
   {
    "id": "old-forest",
    "name": "Old Forest",
    "blurb": "Dark trees with wrong shadows.",
    "x": 1,
    "y": 3,
    "tags": [
     "forest",
     "danger"
    ],
    "connections": [
     "chapel-hill",
     "bog"
    ]
   },
   {
    "id": "bog",
    "name": "The Bog",
    "blurb": "Mists, sinkholes and lights at night.",
    "x": 8,
    "y": 3,
    "tags": [
     "wetland",
     "danger"
    ],
    "connections": [
     "mill-stream",
     "old-forest"
    ]
   }
  ],
  "settlements": [
   {
    "id": "village-inn",
    "name": "Village Inn",
    "regionId": "village",
    "kind": "village",
    "biome": "village",
    "blurb": "The only warm room in the valley.",
    "questTags": [
     "social"
    ]
   },
   {
    "id": "graveyard",
    "name": "Chapel Graveyard",
    "regionId": "chapel-hill",
    "kind": "landmark",
    "biome": "graveyard",
    "blurb": "Graves that have been opened.",
    "questTags": [
     "combat",
     "ruin"
    ],
    "allowsDungeon": true
   },
   {
    "id": "water-mill",
    "name": "Water Mill",
    "regionId": "mill-stream",
    "kind": "landmark",
    "biome": "river",
    "blurb": "Mill and miller family.",
    "questTags": [
     "social",
     "farming"
    ]
   },
   {
    "id": "switchback-shrine",
    "name": "Wayside Shrine",
    "regionId": "keep-road",
    "kind": "landmark",
    "biome": "mountain",
    "blurb": "Last shrine before the keep.",
    "questTags": [
     "social"
    ]
   },
   {
    "id": "keep-gate",
    "name": "Keep Gate",
    "regionId": "the-keep",
    "kind": "ruin",
    "biome": "keep",
    "blurb": "Broken gate of the keep.",
    "questTags": [
     "dungeon",
     "combat"
    ],
    "allowsDungeon": true
   },
   {
    "id": "hunter-lodge",
    "name": "Hunter Lodge",
    "regionId": "old-forest",
    "kind": "landmark",
    "biome": "forest",
    "blurb": "Abandoned lodge.",
    "questTags": [
     "combat",
     "ruin"
    ],
    "allowsDungeon": true
   },
   {
    "id": "bog-lights",
    "name": "Bog Lights",
    "regionId": "bog",
    "kind": "ruin",
    "biome": "wetland",
    "blurb": "Sunken ruin in the bog.",
    "questTags": [
     "dungeon",
     "combat"
    ],
    "allowsDungeon": true
   }
  ]
 },
 {
  "id": "frozen-north",
  "name": "The Frozen North",
  "description": "A white coast and tundra under long nights. Every settlement is a day apart, and the cold kills more than monsters do.",
  "modes": [
   "litrpg",
   "rpg",
   "dnd"
  ],
  "startingRegionId": "ice-harbor",
  "tags": [
   "frozen",
   "snow",
   "survival",
   "horror",
   "coast",
   "isolated"
  ],
  "regions": [
   {
    "id": "ice-harbor",
    "name": "Ice Harbor",
    "blurb": "Frozen port with whalers and a longhall.",
    "x": 2,
    "y": 7,
    "tags": [
     "coast",
     "town"
    ],
    "connections": [
     "pine-shore",
     "tundra-road"
    ]
   },
   {
    "id": "pine-shore",
    "name": "Pine Shore",
    "blurb": "Dark pines along the shore.",
    "x": 1,
    "y": 4,
    "tags": [
     "forest",
     "coast"
    ],
    "connections": [
     "ice-harbor",
     "glacier"
    ]
   },
   {
    "id": "tundra-road",
    "name": "Tundra Road",
    "blurb": "Marker stones over open snow.",
    "x": 5,
    "y": 7,
    "tags": [
     "plains",
     "road"
    ],
    "connections": [
     "ice-harbor",
     "hot-springs",
     "research-camp"
    ]
   },
   {
    "id": "hot-springs",
    "name": "Hot Springs",
    "blurb": "Steam vents and the only warm water.",
    "x": 6,
    "y": 4,
    "tags": [
     "hazard"
    ],
    "connections": [
     "tundra-road",
     "glacier"
    ]
   },
   {
    "id": "glacier",
    "name": "The Glacier",
    "blurb": "Crevasses and things frozen inside.",
    "x": 3,
    "y": 1,
    "tags": [
     "ice",
     "dungeon",
     "danger"
    ],
    "connections": [
     "pine-shore",
     "hot-springs"
    ]
   },
   {
    "id": "research-camp",
    "name": "Far Camp",
    "blurb": "Isolated outpost; radio is silent.",
    "x": 9,
    "y": 8,
    "tags": [
     "outpost",
     "danger"
    ],
    "connections": [
     "tundra-road",
     "dark-sea"
    ]
   },
   {
    "id": "dark-sea",
    "name": "Dark Sea Ice",
    "blurb": "Pack ice that cracks at night.",
    "x": 9,
    "y": 4,
    "tags": [
     "sea",
     "danger",
     "fog"
    ],
    "connections": [
     "research-camp"
    ]
   }
  ],
  "settlements": [
   {
    "id": "longhall",
    "name": "Longhall",
    "regionId": "ice-harbor",
    "kind": "town",
    "biome": "coast",
    "blurb": "Harbor town and its longhall.",
    "questTags": [
     "social",
     "trade",
     "fishing"
    ]
   },
   {
    "id": "trapper-hut",
    "name": "Trapper Hut",
    "regionId": "pine-shore",
    "kind": "landmark",
    "biome": "forest",
    "blurb": "Trappers who know the paths.",
    "questTags": [
     "combat",
     "trade"
    ]
   },
   {
    "id": "waystone",
    "name": "Waystone Shelter",
    "regionId": "tundra-road",
    "kind": "landmark",
    "biome": "plains",
    "blurb": "Stone shelter on the road.",
    "questTags": [
     "combat"
    ]
   },
   {
    "id": "spring-bath",
    "name": "Spring Bathhouse",
    "regionId": "hot-springs",
    "kind": "village",
    "biome": "hazard",
    "blurb": "Warm village round the springs.",
    "questTags": [
     "social"
    ]
   },
   {
    "id": "ice-cave",
    "name": "Ice Cave",
    "regionId": "glacier",
    "kind": "ruin",
    "biome": "ice",
    "blurb": "Cave into the glacier.",
    "questTags": [
     "dungeon",
     "combat"
    ],
    "allowsDungeon": true
   },
   {
    "id": "far-camp",
    "name": "Far Camp",
    "regionId": "research-camp",
    "kind": "fort",
    "biome": "outpost",
    "blurb": "Silent outpost.",
    "questTags": [
     "dungeon",
     "combat",
     "ruin"
    ],
    "allowsDungeon": true
   },
   {
    "id": "wreck-floe",
    "name": "Wreck Floe",
    "regionId": "dark-sea",
    "kind": "ruin",
    "biome": "sea",
    "blurb": "Ship frozen in the ice.",
    "questTags": [
     "dungeon",
     "combat"
    ],
    "allowsDungeon": true
   }
  ]
 },
 {
  "id": "desert-frontier",
  "name": "The Dry Frontier",
  "description": "Mesas, a railhead town and scattered claims. Water decides who lives and who owns the land.",
  "modes": [
   "litrpg",
   "rpg",
   "dnd"
  ],
  "startingRegionId": "railhead",
  "tags": [
   "desert",
   "frontier",
   "western",
   "dry",
   "plains"
  ],
  "regions": [
   {
    "id": "railhead",
    "name": "Railhead Town",
    "blurb": "Saloon, assay office and rail depot.",
    "x": 5,
    "y": 6,
    "tags": [
     "town",
     "trade"
    ],
    "connections": [
     "wash-farms",
     "mesa-road",
     "creek"
    ]
   },
   {
    "id": "wash-farms",
    "name": "Dry Farms",
    "blurb": "Struggling homesteads.",
    "x": 2,
    "y": 7,
    "tags": [
     "farm"
    ],
    "connections": [
     "railhead",
     "creek"
    ]
   },
   {
    "id": "creek",
    "name": "Last Creek",
    "blurb": "The only reliable water.",
    "x": 3,
    "y": 4,
    "tags": [
     "river"
    ],
    "connections": [
     "railhead",
     "wash-farms",
     "canyon"
    ]
   },
   {
    "id": "mesa-road",
    "name": "Mesa Road",
    "blurb": "Stage road past red mesas.",
    "x": 8,
    "y": 5,
    "tags": [
     "road",
     "desert"
    ],
    "connections": [
     "railhead",
     "claim-hills",
     "salt-flats"
    ]
   },
   {
    "id": "claim-hills",
    "name": "Claim Hills",
    "blurb": "Mines and disputed claims.",
    "x": 8,
    "y": 2,
    "tags": [
     "mine",
     "hills"
    ],
    "connections": [
     "mesa-road",
     "canyon"
    ]
   },
   {
    "id": "canyon",
    "name": "Bone Canyon",
    "blurb": "Outlaw country.",
    "x": 5,
    "y": 1,
    "tags": [
     "canyon",
     "danger"
    ],
    "connections": [
     "creek",
     "claim-hills"
    ]
   },
   {
    "id": "salt-flats",
    "name": "Salt Flats",
    "blurb": "Open, blinding and empty.",
    "x": 10,
    "y": 7,
    "tags": [
     "desert",
     "danger"
    ],
    "connections": [
     "mesa-road"
    ]
   }
  ],
  "settlements": [
   {
    "id": "railhead-town",
    "name": "Railhead",
    "regionId": "railhead",
    "kind": "town",
    "biome": "town",
    "blurb": "Depot, saloon and sheriff.",
    "questTags": [
     "social",
     "trade",
     "combat"
    ]
   },
   {
    "id": "homestead",
    "name": "Homesteads",
    "regionId": "wash-farms",
    "kind": "village",
    "biome": "farm",
    "blurb": "Families on dry land.",
    "questTags": [
     "farming",
     "social"
    ]
   },
   {
    "id": "creek-dam",
    "name": "Creek Dam",
    "regionId": "creek",
    "kind": "landmark",
    "biome": "river",
    "blurb": "Who controls the dam controls the town.",
    "questTags": [
     "social",
     "combat"
    ]
   },
   {
    "id": "stage-stop",
    "name": "Stage Stop",
    "regionId": "mesa-road",
    "kind": "landmark",
    "biome": "desert",
    "blurb": "Coach waystation.",
    "questTags": [
     "trade",
     "combat"
    ]
   },
   {
    "id": "the-claim",
    "name": "The Claim",
    "regionId": "claim-hills",
    "kind": "ruin",
    "biome": "mine",
    "blurb": "Disputed mine.",
    "questTags": [
     "mining",
     "dungeon",
     "combat"
    ],
    "allowsDungeon": true
   },
   {
    "id": "outlaw-camp",
    "name": "Outlaw Camp",
    "regionId": "canyon",
    "kind": "fort",
    "biome": "canyon",
    "blurb": "Hideout in the canyon.",
    "questTags": [
     "combat"
    ],
    "allowsDungeon": true
   },
   {
    "id": "salt-shack",
    "name": "Salt Shack",
    "regionId": "salt-flats",
    "kind": "ruin",
    "biome": "desert",
    "blurb": "Abandoned salt works.",
    "questTags": [
     "ruin",
     "combat"
    ],
    "allowsDungeon": true
   }
  ]
 },
 {
  "id": "convoy-road",
  "name": "The Long Road",
  "description": "One long road across burned or open country, with stops strung along it like beads. You keep moving or you stop for good.",
  "modes": [
   "litrpg",
   "rpg",
   "dnd"
  ],
  "startingRegionId": "start-depot",
  "tags": [
   "road",
   "journey",
   "convoy",
   "wasteland",
   "caravan",
   "linear"
  ],
  "regions": [
   {
    "id": "start-depot",
    "name": "Start Depot",
    "blurb": "Where the convoy forms up.",
    "x": 0,
    "y": 5,
    "tags": [
     "town",
     "trade"
    ],
    "connections": [
     "scrub-mile"
    ]
   },
   {
    "id": "scrub-mile",
    "name": "Scrub Mile",
    "blurb": "Open scrub and old fences.",
    "x": 2,
    "y": 5,
    "tags": [
     "plains",
     "road"
    ],
    "connections": [
     "start-depot",
     "bridge-town",
     "ridge-cut"
    ]
   },
   {
    "id": "bridge-town",
    "name": "Bridge Town",
    "blurb": "A toll town on the only bridge.",
    "x": 4,
    "y": 6,
    "tags": [
     "town",
     "river"
    ],
    "connections": [
     "scrub-mile",
     "dead-city"
    ]
   },
   {
    "id": "ridge-cut",
    "name": "Ridge Cut",
    "blurb": "Short cut through raider hills.",
    "x": 4,
    "y": 3,
    "tags": [
     "hills",
     "danger"
    ],
    "connections": [
     "scrub-mile",
     "dead-city"
    ]
   },
   {
    "id": "dead-city",
    "name": "Dead City",
    "blurb": "Ruined city the road runs through.",
    "x": 6,
    "y": 5,
    "tags": [
     "ruin",
     "urban",
     "danger"
    ],
    "connections": [
     "bridge-town",
     "ridge-cut",
     "dust-sea"
    ]
   },
   {
    "id": "dust-sea",
    "name": "Dust Sea",
    "blurb": "Storms and buried wrecks.",
    "x": 8,
    "y": 5,
    "tags": [
     "desert",
     "danger"
    ],
    "connections": [
     "dead-city",
     "far-haven"
    ]
   },
   {
    "id": "far-haven",
    "name": "Far Haven",
    "blurb": "The destination, if it exists.",
    "x": 10,
    "y": 5,
    "tags": [
     "town",
     "fog"
    ],
    "connections": [
     "dust-sea"
    ]
   }
  ],
  "settlements": [
   {
    "id": "depot",
    "name": "Convoy Depot",
    "regionId": "start-depot",
    "kind": "town",
    "biome": "town",
    "blurb": "Fuel, trade and crews.",
    "questTags": [
     "trade",
     "social"
    ]
   },
   {
    "id": "fence-post",
    "name": "Fence Post Camp",
    "regionId": "scrub-mile",
    "kind": "landmark",
    "biome": "plains",
    "blurb": "Night camp spot.",
    "questTags": [
     "combat",
     "social"
    ]
   },
   {
    "id": "toll-bridge-town",
    "name": "Bridge Town",
    "regionId": "bridge-town",
    "kind": "town",
    "biome": "river",
    "blurb": "Toll keepers and a market.",
    "questTags": [
     "trade",
     "social",
     "combat"
    ]
   },
   {
    "id": "raider-pass",
    "name": "Raider Pass",
    "regionId": "ridge-cut",
    "kind": "fort",
    "biome": "hills",
    "blurb": "Raider lookout.",
    "questTags": [
     "combat"
    ],
    "allowsDungeon": true
   },
   {
    "id": "ruin-mall",
    "name": "Ruin Market",
    "regionId": "dead-city",
    "kind": "ruin",
    "biome": "urban",
    "blurb": "Scavenged market in the ruins.",
    "questTags": [
     "trade",
     "dungeon",
     "combat"
    ],
    "allowsDungeon": true
   },
   {
    "id": "wreck-field",
    "name": "Wreck Field",
    "regionId": "dust-sea",
    "kind": "ruin",
    "biome": "desert",
    "blurb": "Buried wrecks.",
    "questTags": [
     "dungeon",
     "ruin"
    ],
    "allowsDungeon": true
   },
   {
    "id": "haven-gate",
    "name": "Haven Gate",
    "regionId": "far-haven",
    "kind": "town",
    "biome": "town",
    "blurb": "The gate at the road end.",
    "questTags": [
     "social"
    ]
   }
  ]
 },
 {
  "id": "court-provinces",
  "name": "The Court and Provinces",
  "description": "A glittering capital court and the provinces whose loyalty it lives on. Roads carry rumours faster than soldiers.",
  "modes": [
   "litrpg",
   "rpg",
   "dnd"
  ],
  "startingRegionId": "palace",
  "tags": [
   "court",
   "capital",
   "intrigue",
   "romance",
   "noble",
   "region"
  ],
  "regions": [
   {
    "id": "palace",
    "name": "The Palace",
    "blurb": "Throne hall, gardens and private wings.",
    "x": 5,
    "y": 5,
    "tags": [
     "palace",
     "noble"
    ],
    "connections": [
     "court-city",
     "temple-quarter"
    ]
   },
   {
    "id": "court-city",
    "name": "Court City",
    "blurb": "Townhouses, theatres and the market.",
    "x": 5,
    "y": 8,
    "tags": [
     "city",
     "urban"
    ],
    "connections": [
     "palace",
     "east-march",
     "west-vale",
     "harbor-province"
    ]
   },
   {
    "id": "temple-quarter",
    "name": "Temple Quarter",
    "blurb": "The church that crowns kings.",
    "x": 2,
    "y": 4,
    "tags": [
     "temple"
    ],
    "connections": [
     "palace",
     "west-vale"
    ]
   },
   {
    "id": "east-march",
    "name": "East March",
    "blurb": "Border lords and an army.",
    "x": 9,
    "y": 7,
    "tags": [
     "frontier",
     "fort"
    ],
    "connections": [
     "court-city",
     "mountain-duchy"
    ]
   },
   {
    "id": "west-vale",
    "name": "West Vale",
    "blurb": "Rich wine country.",
    "x": 1,
    "y": 8,
    "tags": [
     "farm",
     "rural"
    ],
    "connections": [
     "court-city",
     "temple-quarter"
    ]
   },
   {
    "id": "harbor-province",
    "name": "Harbor Province",
    "blurb": "Merchant port with its own ambitions.",
    "x": 6,
    "y": 10,
    "tags": [
     "coast",
     "trade"
    ],
    "connections": [
     "court-city"
    ]
   },
   {
    "id": "mountain-duchy",
    "name": "Mountain Duchy",
    "blurb": "Proud, remote and armed.",
    "x": 9,
    "y": 3,
    "tags": [
     "mountain"
    ],
    "connections": [
     "east-march"
    ]
   }
  ],
  "settlements": [
   {
    "id": "throne-hall",
    "name": "Throne Hall",
    "regionId": "palace",
    "kind": "landmark",
    "biome": "palace",
    "blurb": "Where audiences are given.",
    "questTags": [
     "social"
    ]
   },
   {
    "id": "townhouses",
    "name": "Townhouse Row",
    "regionId": "court-city",
    "kind": "district",
    "biome": "urban",
    "blurb": "Noble townhouses.",
    "questTags": [
     "social"
    ]
   },
   {
    "id": "cathedral",
    "name": "Crown Cathedral",
    "regionId": "temple-quarter",
    "kind": "landmark",
    "biome": "temple",
    "blurb": "Coronation church.",
    "questTags": [
     "social",
     "ruin"
    ]
   },
   {
    "id": "march-fort",
    "name": "March Fort",
    "regionId": "east-march",
    "kind": "fort",
    "biome": "frontier",
    "blurb": "Border army camp.",
    "questTags": [
     "combat",
     "social"
    ]
   },
   {
    "id": "vale-manor",
    "name": "Vale Manor",
    "regionId": "west-vale",
    "kind": "village",
    "biome": "farm",
    "blurb": "Vineyard estate.",
    "questTags": [
     "social",
     "farming"
    ]
   },
   {
    "id": "merchant-port",
    "name": "Merchant Port",
    "regionId": "harbor-province",
    "kind": "city",
    "biome": "coast",
    "blurb": "Guild port.",
    "questTags": [
     "trade",
     "social"
    ]
   },
   {
    "id": "duchy-hold",
    "name": "Duchy Hold",
    "regionId": "mountain-duchy",
    "kind": "fort",
    "biome": "mountain",
    "blurb": "Mountain stronghold.",
    "questTags": [
     "combat",
     "social"
    ],
    "allowsDungeon": true
   }
  ]
 },
 {
  "id": "star-lanes",
  "name": "The Star Lanes",
  "description": "A handful of stations, moons and wrecks linked by jump lanes. Fuel and debt decide where you can go.",
  "modes": [
   "rpg",
   "litrpg"
  ],
  "startingRegionId": "home-station",
  "tags": [
   "space",
   "sci-fi",
   "ship",
   "lanes",
   "stations"
  ],
  "regions": [
   {
    "id": "home-station",
    "name": "Home Station",
    "blurb": "Docking ring, bars and a loan office.",
    "x": 5,
    "y": 5,
    "tags": [
     "station",
     "trade"
    ],
    "connections": [
     "mining-belt",
     "trade-moon",
     "patrol-gate"
    ]
   },
   {
    "id": "mining-belt",
    "name": "Mining Belt",
    "blurb": "Rock rigs and claim jumpers.",
    "x": 2,
    "y": 7,
    "tags": [
     "mine",
     "danger"
    ],
    "connections": [
     "home-station",
     "derelict"
    ]
   },
   {
    "id": "trade-moon",
    "name": "Trade Moon",
    "blurb": "Bazaar city under a dome.",
    "x": 8,
    "y": 6,
    "tags": [
     "city",
     "trade"
    ],
    "connections": [
     "home-station",
     "pirate-reach"
    ]
   },
   {
    "id": "patrol-gate",
    "name": "Patrol Gate",
    "blurb": "Customs gate run by the authority.",
    "x": 5,
    "y": 2,
    "tags": [
     "fort"
    ],
    "connections": [
     "home-station",
     "core-world"
    ]
   },
   {
    "id": "core-world",
    "name": "Core World",
    "blurb": "Rich world you are not welcome on.",
    "x": 5,
    "y": 0,
    "tags": [
     "city",
     "noble"
    ],
    "connections": [
     "patrol-gate"
    ]
   },
   {
    "id": "derelict",
    "name": "Derelict Field",
    "blurb": "Dead ships and salvage.",
    "x": 1,
    "y": 9,
    "tags": [
     "ruin",
     "danger"
    ],
    "connections": [
     "mining-belt"
    ]
   },
   {
    "id": "pirate-reach",
    "name": "Pirate Reach",
    "blurb": "Lawless lane end.",
    "x": 10,
    "y": 8,
    "tags": [
     "danger",
     "fog"
    ],
    "connections": [
     "trade-moon"
    ]
   }
  ],
  "settlements": [
   {
    "id": "dock-ring",
    "name": "Dock Ring",
    "regionId": "home-station",
    "kind": "district",
    "biome": "station",
    "blurb": "Berths and bars.",
    "questTags": [
     "social",
     "trade"
    ]
   },
   {
    "id": "rig-seven",
    "name": "Rig Seven",
    "regionId": "mining-belt",
    "kind": "landmark",
    "biome": "mine",
    "blurb": "Mining rig.",
    "questTags": [
     "mining",
     "combat"
    ],
    "allowsDungeon": true
   },
   {
    "id": "dome-bazaar",
    "name": "Dome Bazaar",
    "regionId": "trade-moon",
    "kind": "city",
    "biome": "trade",
    "blurb": "Domed market city.",
    "questTags": [
     "trade",
     "social"
    ]
   },
   {
    "id": "customs-gate",
    "name": "Customs Gate",
    "regionId": "patrol-gate",
    "kind": "fort",
    "biome": "fort",
    "blurb": "Inspection station.",
    "questTags": [
     "social",
     "combat"
    ]
   },
   {
    "id": "core-spaceport",
    "name": "Core Spaceport",
    "regionId": "core-world",
    "kind": "city",
    "biome": "noble",
    "blurb": "Rich port.",
    "questTags": [
     "social"
    ]
   },
   {
    "id": "hulk",
    "name": "Drifting Hulk",
    "regionId": "derelict",
    "kind": "ruin",
    "biome": "ruin",
    "blurb": "Dead cruiser.",
    "questTags": [
     "dungeon",
     "combat"
    ],
    "allowsDungeon": true
   },
   {
    "id": "reach-den",
    "name": "Reach Den",
    "regionId": "pirate-reach",
    "kind": "district",
    "biome": "danger",
    "blurb": "Pirate hangout.",
    "questTags": [
     "combat",
     "trade"
    ]
   }
  ]
 }
];
