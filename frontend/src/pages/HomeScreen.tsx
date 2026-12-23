import { useEffect, useRef } from 'react'
import runner from '../assets/runner.svg'
import { Icon } from '../components/Icon'
import { ReferenceMap } from '../components/ReferenceMap'
import { DevelopmentWarning } from '../components/ScreenHeader'
import { useNavigation } from '../context/NavigationContext'
import type { Site } from '../models/Site'
import styles from './HomeScreen.module.css'

export function HomeScreen() {
  const { site, origin, navigate } = useNavigation()
  const setSite = (item: Site | null) => navigate({ type: 'set-site', id: item?.id ?? null }, 'replace')
  const onSearch = () => navigate({ type: 'search' }, 'push')
  const onReview = () => navigate({ type: 'review' }, 'push')
  const onOrigin = () => navigate({ type: 'origin' }, 'push')
  const info = useRef<HTMLDialogElement>(null)
  useEffect(() => { document.title = 'ホーム | Safe Root 開発版' }, [])
  return <div className="app-shell">
    <header className={styles.header}>
      <div className={styles.brand} lang="en"><span>safe<br /><b>root</b></span><img src={runner} alt="" /></div>
      <span className="dev-badge">開発版</span>
      <button className={styles.about} onClick={() => info.current?.showModal()}>この画面について</button>
    </header>
    <DevelopmentWarning showIcon />
    <main>
      <div className={styles.intro}><div><p>海老名駅・厚木駅・本厚木駅周辺</p><h1>ホーム</h1></div><span>画面 01 / 10</span></div>
      <div className={styles.location}><Icon name="pin" /><div><small>検査用の出発地点</small>
        <strong>{origin?.name ?? '未選択'}</strong><small>{origin?.id ?? '現在地は未取得です'}</small></div>
        <button className="origin-change" onClick={onOrigin}>{origin ? '変更' : '選択'}</button></div>
      <div className={styles.chips} aria-label="地図に表示する情報">
        <span className={[styles.chip, styles.shelters].join(' ')}><Icon name="building" size={16} />避難施設</span>
        <span className={[styles.chip, styles.unavailable].join(' ')}>AED 未対応</span>
        <span className={[styles.chip, styles.unavailable].join(' ')}>ハザード 未表示</span>
      </div>
      <section aria-labelledby="map-title" className={styles.mapSection}>
        <div className="map-heading"><h2 id="map-title">周辺の参考地図</h2><span>表示用データ</span></div>
        <ReferenceMap onPick={setSite} />
        <p className="map-note">緑色のピンは登録施設です。災害ごとの適否と開設状況は未確認です。</p>
      </section>
      {site && <section className={styles.siteCard} aria-labelledby="site-name">
        <div className={styles.siteHeading}><span>選択した施設</span><button aria-label="施設情報を閉じる" onClick={() => setSite(null)}><Icon name="close" /></button></div>
        <h2 id="site-name">{site.name}</h2><p>{site.address}</p>
        <div className={styles.siteStatus}>開設状況 不明　｜　災害別の適否 未確認</div>
        <small>施設ID　{site.id}</small>
        <button className={styles.homeReview} onClick={onReview}>選択した施設を確認する <Icon name="arrow" /></button>
      </section>}
      <section className={styles.actions} aria-labelledby="actions-title">
        <h2 id="actions-title">避難先を探す</h2>
        <p>登録済み施設の検索と施設情報の確認ができます。経路の確認は開発中です。</p>
        <button className={styles.primary} disabled>現在地から避難先を探す <Icon name="arrow" /></button>
        <button className={[styles.search, styles.srEnabled].join(' ')} onClick={onSearch}><Icon name="search" /> キーワードで施設を検索 <Icon name="arrow" /></button>
      </section>
    </main>
    <nav className={styles.bottom} aria-label="メインメニュー">
      <span className={styles.active} aria-current="page">地図・ナビ</span><span>避難先一覧<br /><small>未対応</small></span>
      <span>データ管理<br /><small>未対応</small></span><span>設定<br /><small>未対応</small></span>
    </nav>
    <dialog className={styles.infoDialog} ref={info} aria-labelledby="dialog-title">
      <h2 id="dialog-title">この画面について</h2>
      <p>画面デザインを確認するための開発版です。施設の位置は表示用に丸めており、測距や避難誘導には使えません。</p>
      <p>現在地、ハザード区域、AED、経路、施設の開設状況は未取得です。地図表示は端末への保存と通信断での動作を保証しません。</p>
      <p>施設情報は2026年12月21日版。出典は国土地理院「指定緊急避難場所」とOpenStreetMapです。</p>
      <form method="dialog"><button className={styles.closeDialog}>閉じる</button></form>
    </dialog>
  </div>
}
