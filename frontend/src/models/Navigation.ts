import type { Disaster } from './Disaster'

export type Page = 'home' | 'search' | 'review' | 'origin'

/** 履歴に残せるのは画面と条件のみ。判定結果は含めない。 */
export interface View {
  page: Page
  siteId: string | null
  originId: string | null
  disaster: Disaster
  returnPage: 'home' | 'review'
}

export type Action =
  | { type: 'search' | 'origin' | 'home' | 'review' }
  | { type: 'choose-origin' | 'choose-site', id: string }
  | { type: 'set-site', id: string | null }
  | { type: 'disaster', value: Disaster }
