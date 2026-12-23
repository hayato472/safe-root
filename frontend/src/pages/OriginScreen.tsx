import { useEffect, useRef, useState } from 'react'
import { ScreenHeader } from '../components/ScreenHeader'
import { useNavigation } from '../context/NavigationContext'
import { places } from '../data/places'
import type { Origin } from '../models/Origin'
import { filterOrigins } from '../services/placeSearch.mjs'
import { nearbyReferenceSite } from '../services/referenceArea'
import '../styles/PlaceSearch.css'
import styles from './OriginScreen.module.css'

export function OriginScreen() {
  const { origin: selected, navigate, view } = useNavigation()
  const nearby = view.returnPage === 'nearby'
  function onSelect(item: Origin) {
    const candidate = nearby ? nearbyReferenceSite(places.sites, item) : null
    if (candidate) navigate({ type: 'choose-nearby', originId: item.id, siteId: candidate.id }, 'replace')
    else navigate({ type: 'choose-origin', id: item.id }, 'replace')
  }
  const [query, setQuery] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const results = filterOrigins(places.origins, query)

  useEffect(() => {
    document.title = '出発地点を選択 | Safe Root 開発版'
    heading.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [])
  return <>
    <ScreenHeader onBack={() => history.back()} />
    <main className="sr-main">
      <div className="sr-heading"><div><p>海老名・厚木の登録地点</p>
        <h1 ref={heading} tabIndex={-1}>出発地点を選択</h1></div></div>
      <p className="sr-note">{nearby ? '出発地点を選ぶと、参考地図上で近い登録施設を確認できます。' :
        '登録地点から選択してください。同名の地点は地点IDで区別できます。'}</p>
      <label htmlFor="origin-query" className="sr-label">地点名・地点ID</label>
      <div className="sr-input-wrap"><span aria-hidden="true">⌕</span>
        <input id="origin-query" type="search" value={query} maxLength={100} autoComplete="off"
          placeholder="地点名・地点IDで検索" onChange={e => setQuery(e.target.value)} />
        {query && <button onClick={() => setQuery('')} aria-label="検索語を消去">×</button>}
      </div>
      <section className={styles.originResults} aria-labelledby="origin-results-title">
        <div className="sr-section-head"><h2 id="origin-results-title">{query.trim() ? '検索結果' : '登録地点'}</h2>
          <span role="status">{results.length}件 / 全{places.origins.length}件</span></div>
        {results.length ? <ul className="sr-list">{results.map(item =>
          <li key={item.id}><button className="sr-result" onClick={() => onSelect(item)}>
            <span className="sr-symbol" aria-hidden="true">{item.id.startsWith('OH') ? '駅' : '停'}</span>
            <span className="sr-name"><strong>{item.name}</strong><small>{item.id}</small></span>
            {selected?.id === item.id && <span className={styles.originActive}>選択中</span>}
            <span aria-hidden="true">›</span>
          </button></li>)}</ul> :
          <div className="sr-empty"><strong>一致する地点がありません</strong>
            <p>登録名やIDの一部で検索してください。</p><button onClick={() => setQuery('')}>検索語をクリア</button></div>}
      </section>
    </main>
  </>
}
