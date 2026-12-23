import { useEffect, useRef } from 'react'
import { ReferenceMap } from './HomeScreen'
import type { Site } from './HomeScreen'
import type { Origin } from './OriginScreen'
import { DATASET } from '../services/route-state.mjs'
import { useRouteReview } from '../services/useRouteReview'
import { presentReview } from '../services/review-presentation.mjs'
import { useA33Overlay } from '../services/useA33Overlay'
import { A33Panel } from './A33Panel'
import places from '../data/places.json'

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
  const api = useRouteReview()
  const hazard = useA33Overlay()
  const details = api.result?.details
  const resultView = presentReview(api.result?.status ?? 'idle')
  const matching = places.sites.filter(item => item.id === site.id)
  const canonical = matching.length === 1 ? matching[0] : null
  const mapSite = places.dataset === DATASET && canonical &&
    canonical.name === site.name && canonical.address === site.address &&
    Array.isArray(site.xy) && site.xy.length === 2 &&
    canonical.xy.length === 2 && canonical.xy.every(Number.isFinite) &&
    canonical.xy.every((value, index) => value === site.xy[index]) &&
    canonical.xy[0] >= 0 && canonical.xy[0] <= 7170 &&
    canonical.xy[1] >= 0 && canonical.xy[1] <= 6657 ? canonical : null
  const contact = (value?: boolean | null) => value == null ? '未判定' : value ? '重なりあり' : '収録区域との重なりなし'
  const reasons = {
    station_trial_only: '駅構内と道路の接続は試験段階です。',
    road_conflict: '道路との接続に確認が必要です。',
    graph_gap: '道路データの接続に欠落があります。',
  }
  useEffect(() => {
    document.title = '施設の確認 | Safe Root 開発版'
    title.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [])
  return <div className="app-shell">
    <header className="sr-header">
      <button className="sr-back" onClick={() => { api.reset(); onHome() }}>← ホームへ戻る</button>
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
        <p>判定を照会するときの条件です。変更すると前の結果を消去します。</p>
        <div className="review-choices">
          <label>
            <input type="radio" name="disaster" value="flood"
              checked={disaster === 'flood'} onChange={() => { api.reset(); onDisaster('flood') }} />
            <span>洪水</span>
          </label>
          <label>
            <input type="radio" name="disaster" value="slide"
              checked={disaster === 'slide'} onChange={() => { api.reset(); onDisaster('slide') }} />
            <span>土砂災害</span>
          </label>
        </div>
      </fieldset>

      <section className="review-site" aria-labelledby="review-origin-title">
        <p className="review-kicker">検査用の出発地点</p>
        <h2 id="review-origin-title">{origin?.name ?? '未選択'}</h2>
        <p className="review-id">{origin?.id ?? '現在地は取得していません'}</p>
        <button className="origin-change origin-review-change" onClick={() => { api.reset(); onOrigin() }}>
          {origin ? '出発地点を変更' : '出発地点を選択'}
        </button>
      </section>
      <section className="review-site" aria-labelledby="review-site-title">
        <p className="review-kicker">選択した施設</p>
        <h2 id="review-site-title">{site.name}</h2>
        <p className="review-address">{site.address}</p>
        <p className="review-id">施設ID　{site.id}</p>
      </section>

      <section className="review-map-section" aria-labelledby="review-map-title">
        <div className="map-heading"><h2 id="review-map-title">選択した施設の参考地図</h2><span>表示用データ</span></div>
        <A33Panel state={hazard.state} visible={hazard.visible}
          onToggle={() => hazard.setVisible(!hazard.visible)} onRetry={hazard.retry} />
        {mapSite ? <ReferenceMap key={mapSite.id + ':' + mapSite.xy.join(',')} selected={mapSite}
          hazard={hazard.state === 'ready' && hazard.visible ? hazard.data : null} /> :
          <p className="review-map-error" role="alert">施設情報を照合できないため、地図を表示できません。</p>}
        <p className="map-note">施設の表示位置は概略です。実際の入口・現在地・経路は表示していません。</p>
        <p className="map-note hazard-source">出典　国土交通省「国土数値情報（土砂災害警戒区域データ A33-25）」を加工。取得データの同梱資料では2025年6月末時点。区域は随時変更されます。
          <a href="https://www.pref.kanagawa.jp/docs/jy2/dosyaho/terms.html" target="_blank" rel="noreferrer"> 神奈川県の情報を確認</a></p>
      </section>

      <section className="review-status" aria-labelledby="review-status-title">
        <h2 id="review-status-title">確認状況</h2>
        {api.optionsState === 'loading' && <p role="status">地点一覧とデータの版を照合しています。</p>}
        {api.optionsState === 'error' && <div className="api-error" role="alert">
          <p>地点一覧を確認できません。検査用サーバーと接続を確認してください。条件が整ったら再照合できます。</p>
          <button onClick={api.reload}>地点一覧を再照合</button>
        </div>}
        {api.optionsState === 'ready' && <p>地点一覧とデータの版を照合済みです。</p>}
        <button className="review-lookup" disabled={!origin || api.optionsState !== 'ready' || api.result?.status === 'pending'}
          onClick={() => { if (origin) api.run({origin_id: origin.id, site_id: site.id, event: disaster}) }}>
          {api.result?.status === 'pending' ? '照会中…' : api.result && !['idle', 'reset'].includes(api.result.status) ? 'この条件でもう一度照会' : 'この条件で判定を照会'}
        </button>
        {!origin && <p>照会するには出発地点を選択してください。</p>}
        <div className={`api-result api-result--${resultView.tone}`} aria-live="polite" aria-atomic="true">
          <p className="api-result-label">検査用の照会結果</p>
          <strong>{resultView.heading}</strong>
          <p>{resultView.message}</p>
          {details?.origin_contact && details?.destination_contact && <p>到着側も収録区域に重なります。</p>}
          {details?.reason && <p>{reasons[details.reason]}</p>}
          {api.result?.status === 'version_mismatch' &&
            <button className="result-reload" onClick={api.reload}>地点一覧を再照合</button>}
        </div>
        <dl>
          <div><dt>出発側</dt><dd>{contact(details?.origin_contact)}</dd></div>
          <div><dt>到着側</dt><dd>{contact(details?.destination_contact)}</dd></div>
          <div><dt>開設状況</dt><dd>不明</dd></div>
          <div><dt>経路案内</dt><dd>なし</dd></div>
        </dl>
        <p>「収録区域との重なりなし」でも、収録範囲外の危険や現在の道路状況は判断できません。</p>
        <p>施設への接続、実際の通行可否、施設の開設状況は確認していません。</p>
      </section>
      <div className="review-placeholder">
        <strong>経路・洪水浸水想定区域は準備中です</strong>
        <p>実際の浸水や通行可否は確認できません。</p>
      </div>
      <button className="review-nav" disabled>ナビ開始（未対応）</button>
      <button className="review-search" onClick={() => { api.reset(); onSearch() }}>別の施設を探す</button>
      <p className="review-source">検査データ {DATASET}<br />施設データ 2026年12月21日版<br />出典　国土地理院「指定緊急避難場所」</p>
    </main>
  </div>
}

