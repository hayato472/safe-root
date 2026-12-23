import { DemoMap } from '../components/DemoMap'
import { HoldButton } from '../components/HoldButton'
import { Icon } from '../components/Icon'
import { DevelopmentWarning } from '../components/ScreenHeader'
import { useNavigation } from '../context/NavigationContext'
import { useScreenTitle } from '../hooks/useScreenTitle'
import { demoRoute, stops } from '../services/demoRoute'
import styles from './GuidanceScreen.module.css'

export function GuidanceScreen() {
  const { view: { waypoints, detoured, step }, navigate } = useNavigation()
  const title = useScreenTitle('避難ナビ中（デモ）')
  const next = waypoints[step]
  const route = demoRoute(waypoints, detoured, step)
  return <>
    <header className="sr-header guidance-header"><strong>地図・ナビ</strong><span className="dev-badge">デモ</span></header>
    <DevelopmentWarning showIcon />
    <main className="flow-main">
      <section className={styles.direction}>
        <Icon name="up" size={36} />
        <div><h1 ref={title} tabIndex={-1}>{next ? stops[next].name + 'へ' : 'デモ避難所へ'}</h1>
          <p>残り {route.remaining} m · 約 {Math.max(1, Math.ceil(route.remaining / 70))}分</p></div>
      </section>
      {!detoured && <div className="flow-banner caution"><Icon name="warning" />
        <p><strong>この先に注意区間があります</strong><br />デモの通行止めを報告して迂回を比較できます。</p></div>}
      <DemoMap waypoints={waypoints} detoured={detoured} step={step} />
      <section className={styles.controls} aria-label="デモナビの操作">
        <button className="action-primary" onClick={() => navigate({ type: 'advance' }, 'replace')}>
          {next ? '次の経由地へ進む' : '到着画面へ進む'}<Icon name="arrow" />
        </button>
        {!detoured && <button className="action-danger" onClick={() => navigate({ type: 'detour' }, 'replace')}>
          <Icon name="warning" />この先通行止め（迂回する）
        </button>}
        <HoldButton onHold={() => navigate({ type: 'home' }, 'replace')} />
      </section>
      <p className="flow-note">ボタンでデモを進めます。GPS は使用していません。</p>
    </main>
  </>
}
