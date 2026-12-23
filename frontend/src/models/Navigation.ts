import type { Disaster } from './Disaster'

export type Page = 'home' | 'search' | 'review' | 'origin' | 'unavailable' |
  'editor' | 'guidance' | 'detour' | 'arrival' | 'data'

export type WaypointId = 'park' | 'crossing' | 'plaza'

/** 履歴に残す情報は画面と選択条件のみ。 */
export interface View {
  page: Page
  siteId: string | null
  originId: string | null
  disaster: Disaster
  returnPage: 'home' | 'review' | 'nearby'
  waypoints: readonly WaypointId[]
  detoured: boolean
  step: number
}

export type Action =
  | { type: 'search' | 'origin' | 'nearby' | 'home' | 'review' | 'unavailable' | 'editor' | 'start' | 'detour' | 'advance' | 'data' }
  | { type: 'choose-origin' | 'choose-site', id: string }
  | { type: 'choose-nearby', originId: string, siteId: string }
  | { type: 'set-site', id: string | null }
  | { type: 'disaster', value: Disaster }
  | { type: 'waypoints', ids: WaypointId[] }
  | { type: 'continue', applyDetour: boolean }
