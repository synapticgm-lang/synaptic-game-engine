/** Edge type stub — campaign contract freeze stays on the client. */

export interface CampaignContract {
  bibleId: string | null;
  storyName: string;
  engineMode: string;
  premise: string | null;
  characterName: string;
  startingLocation: string;
  kitRail: string[];
  starterQuestIds: string[];
  pickedHookId?: string | null;
  frozenTurn: number;
  frozenAt: number;
}

export interface CampaignDivergence {
  id: string;
  turn: number;
  field: string;
  expected: string;
  observed: string;
  note: string;
  createdAt: number;
}
