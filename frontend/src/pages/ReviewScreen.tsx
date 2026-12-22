import { useEffect, useRef } from 'react'
import type { Site } from './HomeScreen'
import type { Origin } from './OriginScreen'

export type Disaster = 'flood' | 'slide'
type Props = {
  site: Site
  origin: Origin | null
  onOrigin: () => void
  disaster: Disaster
  onDisaster: (value: Disaster) => void
  onSearch: () => void
  onHome: () => void
}

export function ReviewScreen({ site, origin, onOrigin, disaster, onDisaster, onSearch, onHome }: Props) {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    document.title = '施設の確認 | Safe Root 開発版'
    title.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [])
  return <div className="app-shell">
    <header className="sr-header">
      <button className="sr-back" onClick={onHome}>← ホームへ戻る</button>
      <span className="dev-badge">開発版</span>
    </header>
    <p className="dev-warning"><strong>開発中のため、実際の避難案内には使えません。</strong></p>
    <main className="review-main">
      <div className="review-heading">
        <div><p>選択内容を確認</p><h1 ref={title} tabIndex={-1}>避難施設の確認</h1></div>
        <span>画面 04 / 10</span>
      </div>

      <fieldset className="review-disasters">
        <legend>災害の種類</legend>
        <p>判定を照会するときの条件です。現在はAPI未接続です。</p>
        <div className="review-choices">
          <label>
            <input type="radio" name="disaster" value="flood"
              checked={disaster === 'flood'} onChange={() => onDisaster('flood')} />
            <span>洪水</span>
          </label>
          <label>
            <input type="radio" name="disaster" value="slide"
              checked={disaster === 'slide'} onChange={() => onDisaster('slide')} />
            <span>土砂災害</span>
          </label>
        </div>
      </fieldset>

      <section className="review-site" aria-labelledby="review-origin-title">
        <p className="review-kicker">検査用の出発地点</p>
        <h2 id="review-origin-title">{origin?.name ?? '未選択'}</h2>
        <p className="review-id">{origin?.id ?? '現在地は取得していません'}</p>
        <button className="origin-change origin-review-change" onClick={onOrigin}>
          {origin ? '出発地点を変更' : '出発地点を選択'}
        </button>
      </section>
      <section className="review-site" aria-labelledby="review-site-title">
        <p className="review-kicker">選択した施設</p>
        <h2 id="review-site-title">{site.name}</h2>
        <p className="review-address">{site.address}</p>
        <p className="review-id">施設ID　{site.id}</p>
      </section>

      <section className="review-status" aria-labelledby="review-status-title">
        <h2 id="review-status-title">確認状況</h2>
        <dl>
          <div><dt>災害別の適否</dt><dd>未照会</dd></div>
          <div><dt>開設状況</dt><dd>不明</dd></div>
          <div><dt>経路案内</dt><dd>なし</dd></div>
        </dl>
        <p>施設への接続、実際の通行可否、施設の開設状況は確認していません。</p>
      </section>
      <div className="review-placeholder">
        <strong>経路・ハザードの地図は準備中です</strong>
        <p>この画面は、対象区域や実際の危険を判定したものではありません。</p>
      </div>
      <button className="review-nav" disabled>ナビ開始（未対応）</button>
      <button className="review-search" onClick={onSearch}>別の施設を探す</button>
      <p className="review-source">施設データ 2026年12月21日版<br />出典　国土地理院「指定緊急避難場所」</p>
    </main>
  </div>
}
