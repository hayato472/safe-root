import type { MapPoint } from './MapPoint'

/** 登録施設。開設状況や災害別の適否は、この名簿から判断できない。 */
export interface Site {
  readonly id: string
  readonly name: string
  readonly address: string
  readonly xy: MapPoint
  /** 元資料の標高（m）。建物の高さとは異なる。 */
  readonly height: number | null
}
