import type { Envelope, StatusRequest } from '../models/RouteReview'

export function postStatus(q: StatusRequest,signal: AbortSignal): Promise<Envelope>;
