import { useEffect, useRef, useState } from 'react'
import places from '../data/places.json'
import { normalize } from '../search-logic.mjs'
export type Origin = typeof places.origins[number]
type Props = { selected: Origin | null, onBack: () => void, onSelect: (origin: Origin) => void }

export function OriginScreen({ selected, onBack, onSelect }: Props) {
  const [query, setQuery] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const words = normalize(query).trim().split(/\s+/u).filter(Boolean)
  const results = places.origins.filter(item =>
    words.every(word => [item.name, item.id].some(field => normalize(field).includes(word))))
  useEffect(() => {
    document.title = '出発地点を選択 | Safe Root 開発版'
    heading.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [])
  return <div className="app-shell">
    <header className="sr-header"><button className="sr-back" onClick={onBack}>← 戻る</button>
      <span className="dev-badge">開発版</span></header>
    <p className="dev-warning"><strong>開発中のため、実際の避難案内には使えません。</strong></p>
    <main className="sr-main">
      <div className="sr-heading"><div><p>STEP 9 の検査用地点</p>
        <h1 ref={heading} tabIndex={-1}>出発地点を選択</h1></div></div>
      <p className="sr-note">現在地は取得していません。道路との接続が未確認の地点も含みます。同名の地点はIDで区別してください。</p>
      <label htmlFor="origin-query" className="sr-label">地点名・地点ID</label>
      <div className="sr-input-wrap"><span aria-hidden="true">⌕</span>
        <input id="origin-query" type="search" value={query} maxLength={100} autoComplete="off"
          placeholder="地点名・地点IDで検索" onChange={e => setQuery(e.target.value)} />
        {query && <button onClick={() => setQuery('')} aria-label="検索語を消去">×</button>}
      </div>
      <section className="origin-results" aria-labelledby="origin-results-title">
        <div className="sr-section-head"><h2 id="origin-results-title">{query.trim() ? '検索結果' : '登録地点'}</h2>
          <span role="status">{results.length}件 / 全{places.origins.length}件</span></div>
        {results.length ? <ul className="sr-list">{results.map(item =>
          <li key={item.id}><button className="sr-result" onClick={() => onSelect(item)}>
            <span className="sr-symbol" aria-hidden="true">{item.id.startsWith('OH') ? '駅' : '停'}</span>
            <span className="sr-name"><strong>{item.name}</strong><small>{item.id}</small></span>
            {selected?.id === item.id && <span className="origin-active">選択中</span>}
            <span aria-hidden="true">›</span>
          </button></li>)}</ul> :
          <div className="sr-empty"><strong>一致する地点がありません</strong>
            <p>登録名やIDの一部で検索してください。</p><button onClick={() => setQuery('')}>検索語をクリア</button></div>}
      </section>
    </main>
  </div>
}
