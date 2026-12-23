import type { MapPoint } from './MapPoint'

/** 1 は警戒区域、2 は特別警戒区域。各輪郭は始点と終点が一致する。 */
export type A33Polygon = { zone: 1 | 2, rings: MapPoint[][] }
export type A33Overlay = {
  bounds: readonly [left: number, top: number, right: number, bottom: number]
  polygons: A33Polygon[]
}
