import { useRef, useState } from 'react'
import { Icon } from '../Icons'
import { disasters, searchSites, sites, type Disaster, type Place } from '../model'

type Props = {
  origin: Place
  disaster: Disaster
  query: string
  onQuery: (text: string) => void
  onSelect: (id: string) => void
  onBack: () => void
}

export default function SearchPage({ origin, disaster, query, onQuery, onSelect, onBack }: Props) {
  const [missing, setMissing] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const result = searchSites(query, missing)
  function clear() {
    onQuery('')
    input.current?.focus()
  }

  return (
    <>
      <button className="link" onClick={onBack}><Icon name="back" />出発条件に戻る</button>
      <div className="summary">
        <b>{disasters[disaster]}</b>
        <div>{origin.name}<small>{origin.id}</small></div>
      </div>
      <label className="field-title" htmlFor="query">施設名・施設IDで検索</label>
      <div className="searchbox">
        <Icon name="search" />
        <input type="search" id="query" autoComplete="off" placeholder="例　児童館、ビナレッジ"
          ref={input} value={query} disabled={missing} maxLength={100}
          onChange={e => onQuery(e.currentTarget.value)} />
        {query && !missing && <button onClick={clear}>消去</button>}
      </div>

      <div role="status" aria-live="polite" aria-atomic="true" className="count">
        {result.kind === 'missing' ? 'この地域のデータは未保存です（表示例）'
          : result.kind === 'empty' ? '検索結果は0件です'
          : '検索結果　' + result.items.length + '件 / 全' + sites.length + '件'}
      </div>
      {result.kind === 'found' ? (
        <ul className="results">
          {result.items.map(site => (
            <li key={site.id}>
              <button onClick={() => onSelect(site.id)}>
                <Icon name="building" size={23} />
                <span>{site.name}<small>{site.id}</small></span>
                <Icon name="next" size={18} />
              </button>
            </li>
          ))}
        </ul>
      ) : result.kind === 'empty' ? (
        <div className="empty">
          <p>検査用の5施設に一致するものがありません。施設名の一部でも検索できます。</p>
          <button className="link" onClick={clear}>全施設を表示</button>
        </div>
      ) : (
        <div className="empty">
          <p>この状態では施設を検索できません。データ保存前の画面を再現しています。</p>
          <button className="link" onClick={() => setMissing(false)}>検索に戻る</button>
        </div>
      )}
      <p className="hint">掲載順はおすすめ順ではありません。</p>
      <label className="example">
        <input type="checkbox" checked={missing} onChange={e => setMissing(e.currentTarget.checked)} />
        地域データが未保存の場合を試す
      </label>
    </>
  )
}
