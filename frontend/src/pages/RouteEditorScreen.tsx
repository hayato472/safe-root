import { useState } from 'react'
import { DemoMap } from '../components/DemoMap'
import { Icon } from '../components/Icon'
import { ScreenHeader } from '../components/ScreenHeader'
import { useNavigation } from '../context/NavigationContext'
import { useScreenTitle } from '../hooks/useScreenTitle'
import type { WaypointId } from '../models/Navigation'
import { demoRoute, stops } from '../services/demoRoute'
import { waypointIds } from '../services/navigation.mjs'
import styles from './RouteEditorScreen.module.css'

export function RouteEditorScreen() {
  const { view: { waypoints }, navigate } = useNavigation()
  const [adding, setAdding] = useState(false)
  const title = useScreenTitle('ルート・経由地の編集')
  const route = demoRoute(waypoints, false)
  const available = waypointIds.filter(id => !waypoints.includes(id))
  const update = (ids: WaypointId[]) => navigate({ type: 'waypoints', ids }, 'replace')

  function move(index: number, shift: number) {
    const next = [...waypoints]
    const other = index + shift
    if (other < 0 || other >= next.length) return
    const item = next[index]
    next[index] = next[other]
    next[other] = item
    update(next)
  }

  return <>
    <ScreenHeader onBack={() => history.back()} />
    <main className="flow-main">
      <h1 ref={title} tabIndex={-1}>ルート・経由地の編集</h1>
      <p className="flow-note">架空の地図上で、立ち寄る地点と順番を確認できます。</p>
      <section className={styles.editor} aria-label="経由地の順番">
        <div className={styles.anchor}><Icon name="pin" /> デモ出発地点</div>
        {waypoints.length > 0 && <ol className={styles.stops}>
          {waypoints.map((id, index) => <li key={id}>
            <span className={styles.flag}>{index + 1}</span>
            <strong>{stops[id].name}</strong>
            <button onClick={() => move(index, -1)} disabled={index === 0}
              aria-label={stops[id].name + 'を上へ移動'}>↑</button>
            <button onClick={() => move(index, 1)} disabled={index === waypoints.length - 1}
              aria-label={stops[id].name + 'を下へ移動'}>↓</button>
            <button onClick={() => update(waypoints.filter(item => item !== id))}
              aria-label={stops[id].name + 'を削除'}><Icon name="close" /></button>
          </li>)}
        </ol>}
        <div className={styles.destination}><Icon name="flag" /> デモ避難所</div>
        {available.length > 0 && <button className="action-secondary" aria-expanded={adding}
          onClick={() => setAdding(!adding)}>＋ 経由地を追加</button>}
        {adding && available.length > 0 && <div className={styles.options} aria-label="追加できる経由地">
          {available.map(id => <button key={id} onClick={() => {
            update([...waypoints, id])
            setAdding(false)
          }}>{stops[id].name}</button>)}
        </div>}
      </section>
      <DemoMap waypoints={waypoints} detoured={false} />
      <section className="flow-card" aria-label="デモ経路の試算">
        <strong className="route-metrics">{route.meters} m ／ 徒歩 約{route.minutes}分</strong>
        <div className={styles.risk} role="img" aria-label={`デモ経路の注意区間 ${route.cautionMeters} m`}>
          <span style={{ width: `${100 * route.cautionMeters / route.meters}%` }} />
        </div>
        <p className="flow-note">デモの試算 · 注意区間あり</p>
      </section>
      <button className="action-primary" onClick={() => navigate({ type: 'start' }, 'replace')}>
        この順番・ルートでデモナビを開始 <Icon name="arrow" />
      </button>
    </main>
  </>
}
