import { useEffect, useRef, useState } from 'react'
import { Icon } from '../components/Icon'
import { ScreenHeader } from '../components/ScreenHeader'
import { useNavigation } from '../context/NavigationContext'
import { places } from '../data/places'
import type { Site } from '../models/Site'
import type { HistoryState } from '../models/SearchHistory'
import { readHistory, saveHistory, recordSite } from '../repositories/searchHistory'
import { filterSites, STORAGE_KEY, TTL_MS } from '../services/placeSearch.mjs'
import { isUnavailableQuery, referenceArea, unavailableArea } from '../services/referenceArea'
import '../styles/PlaceSearch.css'
import styles from './SearchScreen.module.css'

export function SearchScreen() {
  const { navigate, searchQuery: query, setSearchQuery: setQuery } = useNavigation()
  const [recent, setRecent] = useState<HistoryState>({ entries: [], temporary: false })
  const [notice, setNotice] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const results = filterSites(places.sites, query)
  const unavailable = !results.length && isUnavailableQuery(query)
  const selected = (site: Site) => { recordSite(site.id); navigate({ type: 'choose-site', id: site.id }, 'push') }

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
      <span className="sr-symbol" aria-hidden="true"><Icon name="building" size={21} /></span>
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
  return <>
    <ScreenHeader onBack={() => history.back()} />
    <main className="sr-main">
      <div className="sr-heading"><div><p>{referenceArea}</p><h1 ref={heading} tabIndex={-1}>施設を探す</h1></div></div>
      <label htmlFor="site-query" className="sr-label">施設名・住所・施設ID</label>
      <form className="sr-input-wrap" onSubmit={event => {
        event.preventDefault()
        if (unavailable) navigate({ type: 'unavailable' }, 'push')
      }}>
        <Icon name="search" size={21} />
        <input id="site-query" type="search" ref={input} value={query} maxLength={100}
          autoComplete="off" placeholder="施設名・住所を入力"
          onChange={e => { setQuery(e.target.value); setNotice('') }} />
        {query && <button type="button" onClick={reset} aria-label="検索語を消去">×</button>}
      </form>
      <p className="sr-note">登録名簿から検索します。開設状況・通行可否は未確認です。</p>
      {recent.temporary && <p className="sr-note">端末に保存できないため、履歴はこのタブを閉じると消去されます。</p>}
      {unavailable && <div className={styles.unavailable}>
        <Icon name="download" /><div><strong>{unavailableArea}は未収録です</strong>
          <button onClick={() => navigate({ type: 'unavailable' }, 'push')}>データの状況を確認する <Icon name="arrow" size={15} /></button></div>
      </div>}
      {!query.trim() && recent.entries.length > 0 && <section className={styles.srRecent} aria-labelledby="recent-title">
        <div className="sr-section-head"><h2 id="recent-title">最近選んだ施設 <small>24時間以内</small></h2>
          <button onClick={clear}>履歴を消去</button></div>
        <ul className="sr-list">{recent.entries.map(entry => places.sites.find(site => site.id === entry.id))
          .filter((site): site is Site => !!site).map(row)}</ul>
      </section>}
      <p className={styles.srNotice} role="status">{notice}</p>
      {!unavailable && <section aria-labelledby="result-title">
        <div className="sr-section-head"><h2 id="result-title">{query.trim() ? '検索結果' : '登録施設'}</h2>
          <span>{results.length}件 / 全{places.sites.length}件</span></div>
        {results.length ? <ul className="sr-list">{results.map(row)}</ul> :
          <div className="sr-empty"><strong>一致する施設がありません</strong>
            <p>登録名や住所の一部で検索してください。0件でも対象地域外とは判断できません。</p>
            <button onClick={reset}>検索語をクリア</button></div>}
      </section>}
    </main>
  </>
}
