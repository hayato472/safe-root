// 表示用の検査例。施設の並び順は推薦順位を表さない。
export type Place = { id: string, name: string }
export const origins: Place[] = [
  { id: 'node/4834457807', name: 'あつぎ大通り（2番）' },
  { id: 'node/6110515800', name: 'あつぎ大通り（3番）' },
  { id: 'node/4525850319', name: '旭町一丁目' },
  { id: 'node/4525850320', name: '旭町一丁目' },
  { id: 'OH32-C', name: '海老名駅 小田急改札前' },
]

export const sites: Place[] = [
  { id: 'emergency:E1421500001201', name: 'えびな市民活動センター（ビナレッジ）' },
  { id: 'emergency:E1421500033201', name: '中新田コミュニティセンター' },
  { id: 'emergency:E1421200008201', name: '厚木南公民館' },
  { id: 'emergency:E1421200009201', name: '厚木南児童館' },
  { id: 'emergency:E1421200115201', name: 'ひまわり児童館' },
]
export const disasters = { flood: '洪水', slide: '土砂災害' } as const
export type Disaster = keyof typeof disasters
export const titles = { home: '出発条件を選ぶ', search: '施設を探す', review: '選択内容の確認', edit: 'ルートと経由地の編集', navigation: '避難ナビのシミュレーション' }
export type Screen = keyof typeof titles
export type View = { page: Screen, event: Disaster, originId: string, siteId: string | null }
export const initial: View = {
  page: 'home', event: 'flood', originId: 'node/4834457807', siteId: null,
}

export function findPlace(list: Place[], id: string | null) {
  return list.find(item => item.id === id)
}

export function originLabel(item: Place) {
  const duplicate = origins.some(other => other.name === item.name && other.id !== item.id)
  return duplicate ? item.name + ' ｜ ' + item.id : item.name
}

function normalize(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/\s+/gu, '')
    .replace(/[ァ-ヶ]/gu, ch => String.fromCharCode(ch.charCodeAt(0) - 96))
}

export function searchSites(query: string, missing: boolean) {
  if (missing) return { kind: 'missing', items: [] }
  const key = normalize(query)
  const items = sites.filter(item =>
    normalize(item.name).includes(key) || normalize(item.id).includes(key))
  return { kind: items.length ? 'found' : 'empty', items }
}

// ブラウザ履歴からは検査済みの4項目だけを復元する。
export function restore(raw: unknown): View {
  if (raw === null || typeof raw !== 'object') return initial
  const { page, event, originId, siteId } = raw as Partial<View>
  if (event !== 'flood' && event !== 'slide') return initial
  if (typeof originId !== 'string' || !findPlace(origins, originId)) return initial
  if (page === 'home' || page === 'search') return { page, event, originId, siteId: null }
  if ((page === 'review' || page === 'edit' || page === 'navigation') && typeof siteId === 'string' && findPlace(sites, siteId))
    return { page, event, originId, siteId }
  return initial
}
