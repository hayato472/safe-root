import type { Envelope, StatusCode, ScreenState, Selection, StatusRequest, ValidatedStatus } from '../models/RouteReview'

export const DATASET: "step8-5c059b8e701e61b7";
export const SCHEMA: "safe-root.route-status.v1";
export const labels: Readonly<Record<StatusCode,string>>;
export function validateResponse(envelope: Envelope, request: StatusRequest): ValidatedStatus | null;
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
