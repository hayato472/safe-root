import type { MapPoint } from './MapPoint'

/** 検査用の出発地点。同名の停留所があるので選択には id を使う。 */
export interface Origin {
  readonly id: string
  readonly name: string
  readonly xy: MapPoint
}
