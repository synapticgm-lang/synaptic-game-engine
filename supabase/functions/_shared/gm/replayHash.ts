/** Edge type stub — replay hash helpers stay on the client. */

export interface ReplayHashRecord {
  turn: number;
  hash: string;
  eventSeq: number;
}
