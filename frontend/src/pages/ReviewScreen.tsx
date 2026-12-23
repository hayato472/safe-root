import { useEffect, useRef } from 'react'
import { A33Panel } from '../components/A33Panel'
import { Icon } from '../components/Icon'
import { ReferenceMap } from '../components/ReferenceMap'
import { ScreenHeader } from '../components/ScreenHeader'
import { useNavigation } from '../context/NavigationContext'
import { useA33Overlay } from '../hooks/useA33Overlay'
import { useRouteReview } from '../hooks/useRouteReview'
import type { Disaster } from '../models/Disaster'
import type { Site } from '../models/Site'
import { DATASET } from '../services/route-state.mjs'
import { presentReview } from '../services/review-presentation.mjs'
import { verifyMapSite } from '../services/verifyMapSite'
import styles from './ReviewScreen.module.css'

export function ReviewScreen({ site }: { site: Site }) {
  const { view: { disaster }, origin, navigate, setSearchQuery } = useNavigation()
  const onOrigin = () => navigate({ type: 'origin' }, 'push')
  const onHome = () => navigate({ type: 'home' }, 'push')
  const onSearch = () => { setSearchQuery(''); navigate({ type: 'search' }, 'push') }
  const onDisaster = (value: Disaster) => navigate({ type: 'disaster', value }, 'replace')

  const title = useRef<HTMLHeadingElement>(null)
  const api = useRouteReview()
  const hazard = useA33Overlay()
  const details = api.result?.details
  const resultView = presentReview(api.result?.status ?? 'idle')
  const mapSite = verifyMapSite(site)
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
  return <>
    <ScreenHeader title="ルート採用・確認" label="ホームへ戻る" onBack={() => { api.reset(); onHome() }} />
    <main className={styles.reviewMain}>
      <h1 ref={title} tabIndex={-1}>避難施設の確認</h1>

      <section className={styles.reviewMapSection} aria-labelledby="review-map-title">
        <div className="map-heading"><h2 id="review-map-title">周辺の参考地図</h2><span>表示用データ</span></div>
        {mapSite ? <ReferenceMap key={mapSite.id + ':' + mapSite.xy.join(',')} selected={mapSite} origin={origin ?? undefined}
          hazard={hazard.state === 'ready' && hazard.visible ? hazard.data : null} /> :
          <p className="review-map-error" role="alert">施設情報を照合できないため、地図を表示できません。</p>}
        <p className="map-note">施設と登録した出発地点の表示位置は概略です。</p>
      </section>
      <section className={styles.reviewSite} aria-labelledby="review-site-title">
        <p className={styles.reviewKicker}>選択した施設</p>
        <h2 id="review-site-title">{site.name}</h2>
        <p className={styles.reviewAddress}>{site.address}</p>
        <p className={styles.reviewId}>施設ID　{site.id} · 開設状況不明</p>
      </section>
      <section className={styles.reviewActions} aria-labelledby="demo-route-title">
        <h2 id="demo-route-title">ルート操作を試す</h2>
        <p className="flow-note">経路編集・ナビ・迂回は架空の地図で確認できます。</p>
        <button className="action-primary" onClick={() => { api.reset(); navigate({ type: 'editor' }, 'push') }}>
          経路を編集してデモナビへ <Icon name="arrow" />
        </button>
        <button className="action-secondary" onClick={() => { api.reset(); onSearch() }}>別の施設を探す</button>
      </section>

      <fieldset className={styles.reviewDisasters}>
        <legend>災害の種類</legend>
        <p>判定を照会するときの条件です。変更すると前の結果を消去します。</p>
        <div className={styles.reviewChoices}>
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

      <section className={styles.reviewSite} aria-labelledby="review-origin-title">
        <p className={styles.reviewKicker}>検査用の出発地点</p>
        <h2 id="review-origin-title">{origin?.name ?? '未選択'}</h2>
        <p className={styles.reviewId}>{origin?.id ?? '現在地は取得していません'}</p>
        <button className={['origin-change', styles.originReviewChange].join(' ')} onClick={() => { api.reset(); onOrigin() }}>
          {origin ? '出発地点を変更' : '出発地点を選択'}
        </button>
      </section>
      <section className={styles.reviewMapSection} aria-label="土砂災害区域の表示設定">
        <A33Panel state={hazard.state} visible={hazard.visible}
          onToggle={() => hazard.setVisible(!hazard.visible)} onRetry={hazard.retry} />
        <p className={['map-note', styles.hazardSource].join(' ')}>出典　国土交通省「国土数値情報（土砂災害警戒区域データ A33-25）」を加工。取得データの同梱資料では2025年6月末時点。区域は随時変更されます。
          <a href="https://www.pref.kanagawa.jp/docs/jy2/dosyaho/terms.html" target="_blank" rel="noreferrer"> 神奈川県の情報を確認</a></p>
      </section>

      <section className={styles.reviewStatus} aria-labelledby="review-status-title">
        <h2 id="review-status-title">確認状況</h2>
        {api.optionsState === 'loading' && <p role="status">地点一覧とデータの版を照合しています。</p>}
        {api.optionsState === 'error' && <div className={styles.apiError} role="alert">
          <p>地点一覧を確認できません。検査用サーバーと接続を確認してください。条件が整ったら再照合できます。</p>
          <button onClick={api.reload}>地点一覧を再照合</button>
        </div>}
        {api.optionsState === 'ready' && <p>地点一覧とデータの版を照合済みです。</p>}
        <button className={styles.reviewLookup} disabled={!origin || api.optionsState !== 'ready' || api.result?.status === 'pending'}
          onClick={() => { if (origin) api.run({origin_id: origin.id, site_id: site.id, event: disaster}) }}>
          {api.result?.status === 'pending' ? '照会中…' : api.result && !['idle', 'reset'].includes(api.result.status) ? 'この条件でもう一度照会' : 'この条件で判定を照会'}
        </button>
        {!origin && <p>照会するには出発地点を選択してください。</p>}
        <div className={[styles.apiResult, resultView.tone === 'error' ? styles.apiResultError :
          resultView.tone === 'caution' ? styles.apiResultCaution : ''].join(' ')} aria-live="polite" aria-atomic="true">
          <p className={styles.apiResultLabel}>検査用の照会結果</p>
          <strong>{resultView.heading}</strong>
          <p>{resultView.message}</p>
          {details?.origin_contact && details?.destination_contact && <p>到着側も収録区域に重なります。</p>}
          {details?.reason && <p>{reasons[details.reason]}</p>}
          {api.result?.status === 'version_mismatch' &&
            <button className={styles.resultReload} onClick={api.reload}>地点一覧を再照合</button>}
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
      <div className={styles.reviewPlaceholder}>
        <strong>経路・洪水浸水想定区域は準備中です</strong>
        <p>実際の浸水や通行可否は確認できません。</p>
      </div>
      <p className={styles.reviewSource}>検査データ {DATASET}<br />施設データ 2026年12月21日版<br />出典　国土地理院「指定緊急避難場所」</p>
    </main>
  </>
}
