import { useMemo, useState } from 'react'
import { Sketch } from '../../../safe-preview/Simulation'
import { buildWalk, lastSharedStep } from '../navigation'
import { Icon } from '../Icons'

export default function NavigationPage({ stops, onBack }: { stops: string[], onBack: () => void }) {
  const original = useMemo(() => buildWalk(stops), [stops])
  const alternate = useMemo(() => buildWalk(stops, true), [stops])
  const [step, setStep] = useState(0)
  const [detour, setDetour] = useState(false)
  const [comparing, setComparing] = useState(false)
  const [closure, setClosure] = useState(false)
  const walk = detour ? alternate : original
  const canSwitch = step <= lastSharedStep(original.cells, alternate.cells)
  const last = walk.cells.length - 1
  const passed = walk.arrivals.filter(at => at <= step).length
  const next = stops[passed]
  const reached = stops[walk.arrivals.indexOf(step)]
  const nextLabel = next ? '経由地 ' + next : '目的地'

  function resume(useDetour: boolean) {
    setDetour(useDetour)
    setClosure(true)
    setComparing(false)
  }

  return <section className="route-editor">
    <figure>
      <div className="route-sketch">
        <Sketch stops={stops} detour={detour} current={walk.cells[step]} compare={comparing}
          closure={comparing || closure} />
      </div>
      <figcaption>
        {comparing ? '緑は元のルート、紫は迂回ルート、赤い × は仮の通行止めです。'
          : (detour ? '迂回ルート' : '元のルート') + ' · 青い輪は模型上の現在位置です。'}
        <br />{['出発', ...stops, '目的地'].join(' → ')}
      </figcaption>
    </figure>
    {comparing ? <div className="nav-compare">
      <h2>通行止めを想定したルート比較</h2>
      <p>どちらも同じ経由地を通ります。元のルートは仮の通行止め区間を通る設定です。</p>
      <dl>
        <div><dt>元のルート</dt><dd>残り {original.cells.length - 1 - step} マス</dd></div>
        <div><dt>迂回ルート</dt><dd>残り {alternate.cells.length - 1 - step} マス</dd></div>
      </dl>
      <button className="action" onClick={() => resume(true)}>迂回ルートで続ける</button>
      <button className="link wide" onClick={() => resume(false)}>元のルートで続ける</button>
    </div> : <>
    <div className="nav-progress" role="status" aria-atomic="true">
      <h2>{step === last ? '目的地に到着しました' : '次は' + nextLabel}</h2>
      {reached && <p>経由地 {reached} に到着しました。</p>}
      <p>残り {last - step} / {last} マス　経由地 {passed} / {stops.length} か所通過</p>
    </div>
    {step === last
      ? <button className="action" onClick={() => setStep(0)}>出発からもう一度試す</button>
      : <button className="action" onClick={() => setStep(n => Math.min(n + 1, last))}>1マス進む</button>}
    {canSwitch
      ? <button className="link wide" onClick={() => setComparing(true)}>通行止めを想定してルートを比較</button>
      : step < last && <p className="hint">分岐点を通過したため、ルートの切り替えは終了しました。</p>}
    </>}
    <button className="link" onClick={onBack}><Icon name="back" />経由地の編集に戻る</button>
  </section>
}
