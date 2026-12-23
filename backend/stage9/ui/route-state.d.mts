/** STEP 8.5 の検査用。将来の経路表示とは独立して扱う。 */
export const DATASET: "step8-5c059b8e701e61b7";
export const SCHEMA: "safe-root.route-status.v1";
export type Selection = Readonly<{
  origin_id: string;
  site_id: string;
  event: "flood" | "slide";
}>;
export type StatusRequest = Selection & Readonly<{dataset: typeof DATASET; request_id: string}>;
export type ResultCode =
  | "mapped_avoidance_trial" | "origin_zone_contact" | "destination_zone_contact"
  | "origin_unverified" | "site_not_eligible" | "no_eligible_site" | "unknown_origin"
  | "unknown_site" | "unknown_event" | "no_departure_edge" | "excluded_edges_block_route"
  | "network_disconnected" | "version_mismatch" | "data_unavailable" | "internal_error";
export type StatusCode = ResultCode | "idle" | "pending" | "network_error" | "timeout" |
  "invalid_request" | "invalid_response" | "offline" | "reset";
export const labels: Readonly<Record<StatusCode,string>>;
export type ValidatedStatus = Readonly<{
  status: ResultCode;
  origin_contact: boolean | null;
  destination_contact: boolean | null;
  reason: "road_conflict" | "graph_gap" | "station_trial_only" | null;
}>;
export type ScreenState = Readonly<{
  status: StatusCode;
  text: string;
  details: ValidatedStatus | null;
  guidance: null;
  public_guidance: false;
}>;
export type Envelope = {http: number; body: unknown} | null;
export function validateResponse(envelope: Envelope, request: StatusRequest): ValidatedStatus | null;
export function postStatus(q: StatusRequest,signal: AbortSignal): Promise<Envelope>;
export function createStatusController(options:{
  send?: (request: StatusRequest,signal: AbortSignal)=>Promise<Envelope>;
  clearRoute: ()=>void;
  onState: (value: ScreenState)=>void;
  timeoutMs?: number;
}): Readonly<{
  run(choice: Selection):Promise<void>;
  reset(reason?:"idle"|"reset"|"offline"):void;
  dispose():void;
}>;
