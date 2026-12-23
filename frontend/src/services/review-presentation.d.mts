import type { StatusCode } from '../models/RouteReview'
export function presentReview(status: StatusCode): {heading: string; message: string; tone: string}
