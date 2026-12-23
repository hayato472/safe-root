import { places } from '../data/places'
import type { Site } from '../models/Site'
import { DATASET } from './route-state.mjs'

/** 確認画面に載せる前に施設名、住所、座標とデータ版を名簿と照合する。 */
export function verifyMapSite(site: Site): Site | null {
  const matching = places.sites.filter(item => item.id === site.id)
  const canonical = matching.length === 1 ? matching[0] : null
  return places.dataset === DATASET && canonical &&
    canonical.name === site.name && canonical.address === site.address &&
    Array.isArray(site.xy) && site.xy.length === 2 &&
    canonical.xy.length === 2 && canonical.xy.every(Number.isFinite) &&
    canonical.xy.every((value, index) => value === site.xy[index]) &&
    canonical.xy[0] >= 0 && canonical.xy[0] <= 7170 &&
    canonical.xy[1] >= 0 && canonical.xy[1] <= 6657 ? canonical : null
}
