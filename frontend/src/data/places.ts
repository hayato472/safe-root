import raw from './places.json'
import type { Origin } from '../models/Origin'
import type { Site } from '../models/Site'
import type { Station } from '../models/Station'
import type { MapPoint } from '../models/MapPoint'

// JSON の数値配列を、各画面で共通の2次元座標に変換する。
function withPoint<T extends { xy: number[] }>(row: T): Omit<T, 'xy'> & { xy: MapPoint } {
  const { xy, ...fields } = row
  if (!Array.isArray(xy) || xy.length !== 2 || !xy.every(Number.isFinite)) {
    throw new Error('地点の表示座標が不正です')
  }
  return { ...fields, xy: [xy[0], xy[1]] as const }
}

export const places: {
  dataset: string
  sites: readonly Site[]
  origins: readonly Origin[]
  stations: readonly Station[]
} = {
  dataset: raw.dataset,
  sites: raw.sites.map(item => withPoint(item)),
  origins: raw.origins.map(item => withPoint(item)),
  stations: raw.stations.map(item => withPoint(item)),
}
