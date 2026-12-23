import type { StatusCode } from './route-state.mjs'
export function presentReview(status: StatusCode): {heading: string; message: string; tone: string}
