import type { Origin } from '../models/Origin'
import type { Site } from '../models/Site'
import { normalize } from './placeSearch.mjs'

export const referenceArea = '海老名・厚木エリア'
export const unavailableArea = '横浜市エリア'

export function isUnavailableQuery(query: string) {
  return /横浜|よこはま|yokohama/u.test(normalize(query))
}

export function nearbyReferenceSite(sites: readonly Site[], origin: Origin) {
  const [x, y] = origin.xy
  return sites.reduce<{ site: Site | null, distance: number }>((best, site) => {
    const distance = (site.xy[0] - x) ** 2 + (site.xy[1] - y) ** 2
    return distance < best.distance ? { site, distance } : best
  }, { site: null, distance: Infinity }).site
}
