import { useEffect, useRef, useState } from 'react'
import runner from '../assets/runner.svg'
import { A33Panel } from '../components/A33Panel'
import { Icon } from '../components/Icon'
import { ReferenceMap } from '../components/ReferenceMap'
import { DevelopmentWarning } from '../components/ScreenHeader'
import { useNavigation } from '../context/NavigationContext'
import { places } from '../data/places'
import { useA33Overlay } from '../hooks/useA33Overlay'
import type { Site } from '../models/Site'
import { nearbyReferenceSite, referenceArea } from '../services/referenceArea'
import styles from './HomeScreen.module.css'

export function HomeScreen() {
  const { site, origin, navigate, setSearchQuery } = useNavigation()
  const [showSites, setShowSites] = useState(true)
  const [showHazard, setShowHazard] = useState(false)
  const hazard = useA33Overlay()
  const info = useRef<HTMLDialogElement>(null)

  const setSite = (item: Site | null) => navigate({ type: 'set-site', id: item?.id ?? null }, 'replace')
  function search() {
    setSearchQuery('')
    navigate({ type: 'search' }, 'push')
  }
  function nearby() {
    if (!origin) {
      navigate({ type: 'nearby' }, 'push')
      return
    }
    const candidate = nearbyReferenceSite(places.sites, origin)
    if (candidate) navigate({ type: 'choose-site', id: candidate.id }, 'push')
  }

  useEffect(() => { document.title = 'ホーム | Safe Root 開発版'; window.scrollTo(0, 0) }, [])

  return <>
    <header className={styles.header}>
      <div className={styles.brand} lang="en" aria-label="Safe Root"><span>safe<br /><b>root</b></span><img src={runner} alt="" /></div>
      <div className={styles.region}><Icon name="pin" size={17} /><span><strong>{referenceArea}</strong><small>参考地図・施設名簿</small></span></div>
      <button className={styles.about} aria-label="この画面について" onClick={() => info.current?.showModal()}>
        <Icon name="info" size={21} />
      </button>
    </header>
    <DevelopmentWarning showIcon />
    <main className={styles.main}>
      <div className={styles.location}>
        <span className={styles.locationIcon}><Icon name="pin" /></span>
        <div><h1>出発地点</h1><strong>{origin?.name ?? '出発地点が未選択です'}</strong></div>
        <button className="origin-change" onClick={() => navigate({ type: 'origin' }, 'push')}>{origin ? '変更' : '選択'}</button>
      </div>
      <div className={styles.chips} aria-label="地図に表示する情報">
        <button className={styles.shelters} aria-pressed={showSites} onClick={() => {
          setShowSites(!showSites)
          if (showSites && site) setSite(null)
        }}><Icon name="building" size={16} />避難施設</button>
        <span className={styles.aed}><Icon name="heart" size={16} />AED 未収録</span>
        <button className={styles.hazard} aria-pressed={showHazard} onClick={() => setShowHazard(!showHazard)}>
          <Icon name="warning" size={16} />土砂災害区域
        </button>
      </div>
      <section aria-label="周辺の参考地図" className={styles.mapSection}>
        <ReferenceMap onPick={setSite} showSites={showSites} origin={origin ?? undefined}
          hazard={showHazard && hazard.state === 'ready' && hazard.visible ? hazard.data : null} />
        {showHazard && <A33Panel state={hazard.state} visible={hazard.visible}
          onToggle={() => hazard.setVisible(!hazard.visible)} onRetry={hazard.retry} />}
        <p className="map-note">緑のピンは登録施設です。開設状況と災害別の適否は未確認です。</p>
      </section>
      {site && <section className={styles.siteCard} aria-labelledby="site-name">
        <div className={styles.siteHeading}><span>選択した施設</span><button aria-label="施設情報を閉じる" onClick={() => setSite(null)}><Icon name="close" /></button></div>
        <h2 id="site-name">{site.name}</h2><p>{site.address}</p>
        <button className="action-secondary" onClick={() => navigate({ type: 'review' }, 'push')}>
          選択した施設を確認する <Icon name="arrow" />
        </button>
      </section>}
      <section className={styles.actions} aria-labelledby="actions-title">
        <h2 id="actions-title">避難先を探す</h2>
        <button className="action-primary" onClick={nearby}>出発地点の周辺から施設を探す <Icon name="arrow" /></button>
        <button className="action-secondary" onClick={search}><Icon name="search" />キーワードで施設を検索 <Icon name="arrow" /></button>
      </section>
    </main>
    <dialog className="settings-dialog" ref={info} aria-labelledby="about-title">
      <h2 id="about-title">この画面について</h2>
      <form method="dialog">
        <p>施設の位置は表示用に丸めています。出発地点からの候補は、参考地図上の位置を比較して表示します。</p>
        <p>施設情報は2026年12月21日版です。出典は国土地理院「指定緊急避難場所」と OpenStreetMap です。</p>
        <button className="action-primary">閉じる</button>
      </form>
    </dialog>
  </>
}
