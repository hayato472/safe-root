import { DemoMap } from '../components/DemoMap'
import { Icon } from '../components/Icon'
import { ScreenHeader } from '../components/ScreenHeader'
import { useNavigation } from '../context/NavigationContext'
import { useScreenTitle } from '../hooks/useScreenTitle'
import { demoRoute } from '../services/demoRoute'
import styles from './DetourScreen.module.css'

export function DetourScreen() {
  const { view: { waypoints, step }, navigate } = useNavigation()
  const title = useScreenTitle('迂回ルート比較')
  const current = demoRoute(waypoints, false, step)
  const alternate = demoRoute(waypoints, true, step)
  const proceed = (applyDetour: boolean) => navigate({ type: 'continue', applyDetour }, 'replace')

  return <>
    <ScreenHeader onBack={() => proceed(false)} />
    <main className="flow-main">
      <h1 ref={title} tabIndex={-1}>迂回ルート比較</h1>
      <DemoMap waypoints={waypoints} detoured step={step} compare />
      <div className={styles.comparison}>
        <section className={styles.alternate}><h2>迂回ルート</h2>
          <strong className="route-metrics">{alternate.remaining} m ／ 約{Math.ceil(alternate.remaining / 70)}分</strong>
          <p>デモの注意区間を回避</p>
        </section>
        <section className={styles.current}><h2>現在のルート</h2>
          <strong className="route-metrics">{current.remaining} m ／ 約{Math.ceil(current.remaining / 70)}分</strong>
          <p>デモの注意区間あり</p>
        </section>
      </div>
      <div className="action-stack">
        <button className="action-primary" onClick={() => proceed(true)}>この迂回ルートにする <Icon name="arrow" /></button>
        <button className="action-secondary" onClick={() => proceed(false)}>現在のルートのまま続ける</button>
      </div>
    </main>
  </>
}
