import { Sketch } from '../../../safe-preview/Simulation'
import { draft } from '../../../safe-preview/logic.mjs'
import { Icon } from '../Icons'

const candidates = ['A', 'B', 'C']
const positions = draft(candidates, false).flags

type Props = {
  stops: string[]
  onChange: (stops: string[]) => void
  onBack: () => void
  onNavigate: () => void
}

export default function RouteEditor({ stops, onChange, onBack, onNavigate }: Props) {
  function toggle(id: string) {
    onChange(stops.includes(id) ? stops.filter(stop => stop !== id) : [...stops, id])
  }
  function move(index: number, offset: number) {
    const next = [...stops]
    const target = index + offset
    ;[next[index], next[target]] = [next[target], next[index]]
    onChange(next)
  }
  const order = ['出発', ...stops, '目的地'].join(' → ')

  return <section className="route-editor">
    <p>地図の A・B・C を押して経由地を追加します。選択した地点をもう一度押すと削除できます。</p>
    <figure>
      <div className="route-sketch">
        <Sketch stops={stops} detour={false} />
        {candidates.map((id, index) => {
          const [x, y] = positions[index]
          return <button key={id} className="route-pin" aria-label={'経由地 ' + id}
            aria-pressed={stops.includes(id)} onClick={() => toggle(id)}
            style={{ left: (x / 10 * 100) + '%', top: (y / 7 * 100) + '%' }}>
            {id}
          </button>
        })}
      </div>
      <figcaption role="status">{order}（模型上で {draft(stops, false).size} マス）</figcaption>
    </figure>
    <h2>経由地の順番</h2>
    {stops.length === 0 ? <p className="hint">経由地はまだありません。</p> :
      <ol className="waypoints">
        {stops.map((id, index) => <li key={id}>
          <span>{index + 1}. 経由地 {id}</span>
          <button disabled={index === 0} aria-label={id + 'を上に移動'} onClick={() => move(index, -1)}>上へ</button>
          <button disabled={index === stops.length - 1} aria-label={id + 'を下に移動'} onClick={() => move(index, 1)}>下へ</button>
          <button aria-label={id + 'を削除'} onClick={() => toggle(id)}>削除</button>
        </li>)}
      </ol>}
    <button className="action" onClick={onNavigate}>このルートでナビを試す</button>
    <button className="link" onClick={onBack}><Icon name="back" />選択内容の確認に戻る</button>
  </section>
}
