import type { Disaster } from './Disaster'
import type { DATASET } from '../services/route-state.mjs'

/** 画面で選んだ条件と、照会ごとに発行するリクエスト。 */
export type Selection = Readonly<{
  origin_id: string;
  site_id: string;
  event: Disaster;
}>;
export type StatusRequest = Selection & Readonly<{dataset: typeof DATASET; request_id: string}>;
export type ResultCode =
  | "mapped_avoidance_trial" | "origin_zone_contact" | "destination_zone_contact"
  | "origin_unverified" | "site_not_eligible" | "no_eligible_site" | "unknown_origin"
  | "unknown_site" | "unknown_event" | "no_departure_edge" | "excluded_edges_block_route"
  | "network_disconnected" | "version_mismatch" | "data_unavailable" | "internal_error";
export type StatusCode = ResultCode | "idle" | "pending" | "network_error" | "timeout" |
  "invalid_request" | "invalid_response" | "offline" | "reset";

/** 受信内容を検査して残す値だけを定義する。経路や座標は受け取らない。 */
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
