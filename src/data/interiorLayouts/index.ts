/** Premade interior blueprint library: 42 families, 129 validated floor plans. */
export interface InteriorRoomSpec {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  links: string[];
  edgeKinds?: Record<string, 'door' | 'damaged' | 'secret' | 'stairs'>;
  isSecret?: boolean;
  entry?: boolean;
}

import fam_academy_hall from './academy-hall.json';
import fam_arcology_floor from './arcology-floor.json';
import fam_bunker from './bunker.json';
import fam_castle_hall from './castle-hall.json';
import fam_cave_dwelling from './cave-dwelling.json';
import fam_colony_dome from './colony-dome.json';
import fam_dragon_lair from './dragon-lair.json';
import fam_dwarven_hall from './dwarven-hall.json';
import fam_elven_treehall from './elven-treehall.json';
import fam_farmhouse from './farmhouse.json';
import fam_future_hab_pod from './future-hab-pod.json';
import fam_guildhall from './guildhall.json';
import fam_hospital from './hospital.json';
import fam_ice_outpost from './ice-outpost.json';
import fam_inn_tavern from './inn-tavern.json';
import fam_large_ship from './large-ship.json';
import fam_longhouse from './longhouse.json';
import fam_manor from './manor.json';
import fam_mine from './mine.json';
import fam_modern_flat from './modern-flat.json';
import fam_monastery from './monastery.json';
import fam_necromancer_crypt from './necromancer-crypt.json';
import fam_office_floor from './office-floor.json';
import fam_orbital_habitat from './orbital-habitat.json';
import fam_palace_court from './palace-court.json';
import fam_peasant_cottage from './peasant-cottage.json';
import fam_prison from './prison.json';
import fam_sewer from './sewer.json';
import fam_shop_with_living_above from './shop-with-living-above.json';
import fam_sky_island_manor from './sky-island-manor.json';
import fam_station_starship from './station-starship.json';
import fam_suburban_house from './suburban-house.json';
import fam_temple from './temple.json';
import fam_tent_camp from './tent-camp.json';
import fam_tower_keep from './tower-keep.json';
import fam_townhouse from './townhouse.json';
import fam_train from './train.json';
import fam_treehouse from './treehouse.json';
import fam_underwater_habitat from './underwater-habitat.json';
import fam_warehouse from './warehouse.json';
import fam_wizard_academy from './wizard-academy.json';
import fam_wizard_tower from './wizard-tower.json';

export type InteriorLayoutFamilyId =
  | 'academy-hall'
  | 'arcology-floor'
  | 'bunker'
  | 'castle-hall'
  | 'cave-dwelling'
  | 'colony-dome'
  | 'dragon-lair'
  | 'dwarven-hall'
  | 'elven-treehall'
  | 'farmhouse'
  | 'future-hab-pod'
  | 'guildhall'
  | 'hospital'
  | 'ice-outpost'
  | 'inn-tavern'
  | 'large-ship'
  | 'longhouse'
  | 'manor'
  | 'mine'
  | 'modern-flat'
  | 'monastery'
  | 'necromancer-crypt'
  | 'office-floor'
  | 'orbital-habitat'
  | 'palace-court'
  | 'peasant-cottage'
  | 'prison'
  | 'sewer'
  | 'shop-with-living-above'
  | 'sky-island-manor'
  | 'station-starship'
  | 'suburban-house'
  | 'temple'
  | 'tent-camp'
  | 'tower-keep'
  | 'townhouse'
  | 'train'
  | 'treehouse'
  | 'underwater-habitat'
  | 'warehouse'
  | 'wizard-academy'
  | 'wizard-tower';

export interface InteriorLayoutFamily {
  id: string;
  variants: InteriorRoomSpec[][];
}

const RAW: Record<string, InteriorRoomSpec[][]> = {
  'academy-hall': ((fam_academy_hall as unknown as Record<string, InteriorRoomSpec[][]>)['academy-hall']!),
  'arcology-floor': ((fam_arcology_floor as unknown as Record<string, InteriorRoomSpec[][]>)['arcology-floor']!),
  'bunker': ((fam_bunker as unknown as Record<string, InteriorRoomSpec[][]>)['bunker']!),
  'castle-hall': ((fam_castle_hall as unknown as Record<string, InteriorRoomSpec[][]>)['castle-hall']!),
  'cave-dwelling': ((fam_cave_dwelling as unknown as Record<string, InteriorRoomSpec[][]>)['cave-dwelling']!),
  'colony-dome': ((fam_colony_dome as unknown as Record<string, InteriorRoomSpec[][]>)['colony-dome']!),
  'dragon-lair': ((fam_dragon_lair as unknown as Record<string, InteriorRoomSpec[][]>)['dragon-lair']!),
  'dwarven-hall': ((fam_dwarven_hall as unknown as Record<string, InteriorRoomSpec[][]>)['dwarven-hall']!),
  'elven-treehall': ((fam_elven_treehall as unknown as Record<string, InteriorRoomSpec[][]>)['elven-treehall']!),
  'farmhouse': ((fam_farmhouse as unknown as Record<string, InteriorRoomSpec[][]>)['farmhouse']!),
  'future-hab-pod': ((fam_future_hab_pod as unknown as Record<string, InteriorRoomSpec[][]>)['future-hab-pod']!),
  'guildhall': ((fam_guildhall as unknown as Record<string, InteriorRoomSpec[][]>)['guildhall']!),
  'hospital': ((fam_hospital as unknown as Record<string, InteriorRoomSpec[][]>)['hospital']!),
  'ice-outpost': ((fam_ice_outpost as unknown as Record<string, InteriorRoomSpec[][]>)['ice-outpost']!),
  'inn-tavern': ((fam_inn_tavern as unknown as Record<string, InteriorRoomSpec[][]>)['inn-tavern']!),
  'large-ship': ((fam_large_ship as unknown as Record<string, InteriorRoomSpec[][]>)['large-ship']!),
  'longhouse': ((fam_longhouse as unknown as Record<string, InteriorRoomSpec[][]>)['longhouse']!),
  'manor': ((fam_manor as unknown as Record<string, InteriorRoomSpec[][]>)['manor']!),
  'mine': ((fam_mine as unknown as Record<string, InteriorRoomSpec[][]>)['mine']!),
  'modern-flat': ((fam_modern_flat as unknown as Record<string, InteriorRoomSpec[][]>)['modern-flat']!),
  'monastery': ((fam_monastery as unknown as Record<string, InteriorRoomSpec[][]>)['monastery']!),
  'necromancer-crypt': ((fam_necromancer_crypt as unknown as Record<string, InteriorRoomSpec[][]>)['necromancer-crypt']!),
  'office-floor': ((fam_office_floor as unknown as Record<string, InteriorRoomSpec[][]>)['office-floor']!),
  'orbital-habitat': ((fam_orbital_habitat as unknown as Record<string, InteriorRoomSpec[][]>)['orbital-habitat']!),
  'palace-court': ((fam_palace_court as unknown as Record<string, InteriorRoomSpec[][]>)['palace-court']!),
  'peasant-cottage': ((fam_peasant_cottage as unknown as Record<string, InteriorRoomSpec[][]>)['peasant-cottage']!),
  'prison': ((fam_prison as unknown as Record<string, InteriorRoomSpec[][]>)['prison']!),
  'sewer': ((fam_sewer as unknown as Record<string, InteriorRoomSpec[][]>)['sewer']!),
  'shop-with-living-above': ((fam_shop_with_living_above as unknown as Record<string, InteriorRoomSpec[][]>)['shop-with-living-above']!),
  'sky-island-manor': ((fam_sky_island_manor as unknown as Record<string, InteriorRoomSpec[][]>)['sky-island-manor']!),
  'station-starship': ((fam_station_starship as unknown as Record<string, InteriorRoomSpec[][]>)['station-starship']!),
  'suburban-house': ((fam_suburban_house as unknown as Record<string, InteriorRoomSpec[][]>)['suburban-house']!),
  'temple': ((fam_temple as unknown as Record<string, InteriorRoomSpec[][]>)['temple']!),
  'tent-camp': ((fam_tent_camp as unknown as Record<string, InteriorRoomSpec[][]>)['tent-camp']!),
  'tower-keep': ((fam_tower_keep as unknown as Record<string, InteriorRoomSpec[][]>)['tower-keep']!),
  'townhouse': ((fam_townhouse as unknown as Record<string, InteriorRoomSpec[][]>)['townhouse']!),
  'train': ((fam_train as unknown as Record<string, InteriorRoomSpec[][]>)['train']!),
  'treehouse': ((fam_treehouse as unknown as Record<string, InteriorRoomSpec[][]>)['treehouse']!),
  'underwater-habitat': ((fam_underwater_habitat as unknown as Record<string, InteriorRoomSpec[][]>)['underwater-habitat']!),
  'warehouse': ((fam_warehouse as unknown as Record<string, InteriorRoomSpec[][]>)['warehouse']!),
  'wizard-academy': ((fam_wizard_academy as unknown as Record<string, InteriorRoomSpec[][]>)['wizard-academy']!),
  'wizard-tower': ((fam_wizard_tower as unknown as Record<string, InteriorRoomSpec[][]>)['wizard-tower']!),
};

export const INTERIOR_LAYOUT_FAMILIES: InteriorLayoutFamily[] = Object.entries(RAW).map(([id, variants]) => ({ id, variants }));
export const INTERIOR_LAYOUT_FAMILY_IDS = INTERIOR_LAYOUT_FAMILIES.map((f) => f.id);
export function interiorLayoutFamily(id: string): InteriorLayoutFamily | undefined {
  return INTERIOR_LAYOUT_FAMILIES.find((f) => f.id === id);
}
export function allInteriorLayouts(): Array<{ familyId: string; variant: number; rooms: InteriorRoomSpec[] }> {
  return INTERIOR_LAYOUT_FAMILIES.flatMap((f) => f.variants.map((rooms, variant) => ({ familyId: f.id, variant, rooms })));
}
export default RAW;
