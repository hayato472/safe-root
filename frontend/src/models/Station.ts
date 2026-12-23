import type { MapPoint } from './MapPoint'

/** 背景地図の駅名ラベル。出発地点の ID は持たない。 */
export interface Station {
  readonly name: string
  readonly xy: MapPoint
}
