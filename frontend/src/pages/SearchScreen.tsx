import { useEffect, useRef, useState } from 'react'
import places from '../data/places.json'
import { filterSites, sanitizeHistory, STORAGE_KEY, TTL_MS } from '../search-logic.mjs'
import type { HistoryEntry } from '../search-logic.mjs'

type Site = typeof places.sites[number]
type Props = { onBack: () => void, onSelect: (site: Site) => void }
type HistoryState = { entries: HistoryEntry[], temporary: boolean }
let temporaryEntries: HistoryEntry[] | null = null

function saveHistory(entries: HistoryEntry[]): HistoryState {
  try {
    if (entries.length) localStorage.setItem(STORAGE_KEY, JSON.stringify(entries))
    else localStorage.removeItem(STORAGE_KEY)
    temporaryEntries = null
    return { entries, temporary: false }
  } catch {
    temporaryEntries = entries
    return { entries, temporary: true }
  }
}
function readHistory(): HistoryState {
  if (temporaryEntries !== null) {
    temporaryEntries = sanitizeHistory(temporaryEntries, places.sites)
    return { entries: temporaryEntries, temporary: true }
  }
  let raw: string | null
  try { raw = localStorage.getItem(STORAGE_KEY) }
  catch { return { entries: [], temporary: true } }
  if (raw === null) return { entries: [], temporary: false }
  let entries: HistoryEntry[]
  try { entries = sanitizeHistory(JSON.parse(raw), places.sites) }
  catch { entries = [] }
  return JSON.stringify(entries) === raw ? { entries, temporary: false } : saveHistory(entries)
}
function recordSite(id: string) {
  const entries = sanitizeHistory([{ id, at: Date.now() }, ...readHistory().entries], places.sites)
  saveHistory(entries)
}

export function SearchScreen({ onBack, onSelect }: Props) {
  const [query, setQuery] = useState('')
  const [recent, setRecent] = useState<HistoryState>({ entries: [], temporary: false })
  const [notice, setNotice] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const results = filterSites(places.sites, query)
  const selected = (site: Site) => { recordSite(site.id); onSelect(site) }

  useEffect(() => {
    document.title = '施設を探す | Safe Root 開発版'
    heading.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
    let timer: number | undefined
    function refresh() {
      clearTimeout(timer)
      const next = readHistory()
      setRecent(next)
      const oldest = next.entries.at(-1)
      if (oldest) timer = window.setTimeout(refresh, Math.max(1, oldest.at + TTL_MS - Date.now()))
    }
    function onStorage(e: StorageEvent) { if (e.key === STORAGE_KEY || e.key === null) refresh() }
    refresh()
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('storage', onStorage)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  function row(site: Site) {
    return <li key={site.id}><button className="sr-result" onClick={() => selected(site)}>
      <span className="sr-symbol" aria-hidden="true">⌂</span>
      <span className="sr-name"><strong>{site.name}</strong><small>{site.address}</small></span>
      <span aria-hidden="true">›</span>
    </button></li>
  }
  function reset() { setQuery(''); input.current?.focus() }
  function clear() {
    const next = saveHistory([])
    setRecent(next)
    setNotice(next.temporary ? '履歴を消去できませんでした。' : '施設の選択履歴を消去しました。')
    input.current?.focus()
  }
  return <div className="app-shell">
    <header className="sr-header"><button className="sr-back" onClick={onBack}>← ホームへ戻る</button>
      <span className="dev-badge">開発版</span></header>
    <p className="dev-warning"><strong>開発中のため、実際の避難案内には使えません。</strong></p>
    <main className="sr-main">
      <div className="sr-heading"><div><p>登録済みの13施設</p><h1 ref={heading} tabIndex={-1}>施設を探す</h1></div><span>画面 02 / 10</span></div>
      <label htmlFor="site-query" className="sr-label">施設名・住所・施設ID</label>
      <div className="sr-input-wrap">
        <span aria-hidden="true">⌕</span>
        <input id="site-query" type="search" ref={input} value={query} maxLength={100}
          autoComplete="off" placeholder="施設名・住所を入力"
          onChange={e => { setQuery(e.target.value); setNotice('') }} />
        {query && <button onClick={reset} aria-label="検索語を消去">×</button>}
      </div>
      <p className="sr-note">登録名簿の検索です。災害別の適否、開設状況、通行可否は未確認です。読み仮名検索は未対応です。</p>
      {recent.temporary && <p className="sr-note">端末に保存できないため、履歴はこのページ内だけで保持します。</p>}
      {!query.trim() && recent.entries.length > 0 && <section className="sr-recent" aria-labelledby="recent-title">
        <div className="sr-section-head"><h2 id="recent-title">最近選んだ施設 <small>24時間以内</small></h2>
          <button onClick={clear}>履歴を消去</button></div>
        <ul className="sr-list">{recent.entries.map(entry => places.sites.find(site => site.id === entry.id))
          .filter((site): site is Site => !!site).map(row)}</ul>
      </section>}
      <p className="sr-notice" role="status">{notice}</p>
      <section aria-labelledby="result-title">
        <div className="sr-section-head"><h2 id="result-title">{query.trim() ? '検索結果' : '登録施設'}</h2>
          <span>{results.length}件 / 全{places.sites.length}件</span></div>
        <p className="sr-note sr-list-note">表示順はおすすめ順ではありません。選択するとホームで施設情報を確認できます。</p>
        {results.length ? <ul className="sr-list">{results.map(row)}</ul> :
          <div className="sr-empty"><strong>一致する施設がありません</strong>
            <p>登録名や住所の一部で検索してください。0件でも対象地域外とは判断できません。</p>
            <button onClick={reset}>検索語をクリア</button></div>}
      </section>
    </main>
  </div>
}
