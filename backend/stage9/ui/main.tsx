import { StrictMode, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { DATASET, createStatusController, type ScreenState, type Selection } from './route-state.mjs'
import { loadOptions, type Options } from './options.mjs'

const home = 'node/4834457807'
const center = 'emergency:E1421500001201'
const trials: [string, Selection][] = [
  ['洪水・両端が重なる', {origin_id: home, site_id: center, event: 'flood'}],
  ['土砂・試算あり', {origin_id: home, site_id: center, event: 'slide'}],
  ['駅・接続保留', {origin_id: 'OH32-C', site_id: center, event: 'flood'}],
  ['洪水・対象外施設', {origin_id: home, site_id: 'emergency:E1421200009201', event: 'flood'}]
]
const reasons = {
  station_trial_only: '駅構内と道路の接続は試験段階です。',
  road_conflict: '道路との接続に確認が必要です。',
  graph_gap: '道路データの接続に欠落があります。'
}
const contact = (x?: boolean | null) => x == null ? '未判定' : x ? '重なりあり' : '収録区域との重なりなし'
const ordered = (table: Options['origins']) =>
  Object.entries(table).sort((a,b) => a[1].localeCompare(b[1], 'ja') || a[0].localeCompare(b[0]))
const unavailable = () => !navigator.onLine || Boolean(navigator.serviceWorker?.controller)

export function ReviewPanel() {
  const [options, setOptions] = useState<Options | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [choice, setChoice] = useState<Selection>(trials[0][1])
  const [state, show] = useState<ScreenState | null>(null)
  const api = useRef<ReturnType<typeof createStatusController> | null>(null)
  useEffect(() => {
    let active = true
    const loading = new AbortController()
    const timer = setTimeout(() => loading.abort(), 8000)
    const control = createStatusController({clearRoute: () => { if (active) show(null) },
      onState: value => { if (active) show(value) }})
    api.current = control
    control.reset('idle')
    const offline = () => control.reset('offline')
    const reset = () => control.reset()
    const hidden = () => { if (document.hidden) reset() }
    const restored = (event: PageTransitionEvent) => { if (event.persisted) reset() }
    window.addEventListener('offline', offline)
    window.addEventListener('pagehide', reset)
    window.addEventListener('pageshow', restored)
    document.addEventListener('visibilitychange', hidden)
    navigator.serviceWorker?.addEventListener('controllerchange', offline)
    if (unavailable()) setLoadError(true)
    else loadOptions(loading.signal)
      .then(result => { if (active) setOptions(result) })
      .catch(() => { if (active) setLoadError(true) })
      .finally(() => clearTimeout(timer))
    return () => {
      active = false
      clearTimeout(timer)
      loading.abort()
      window.removeEventListener('offline', offline)
      window.removeEventListener('pagehide', reset)
      window.removeEventListener('pageshow', restored)
      document.removeEventListener('visibilitychange', hidden)
      navigator.serviceWorker?.removeEventListener('controllerchange', offline)
      control.dispose()
      api.current = null
    }
  }, [])

  function change(next: Selection) {
    api.current?.reset()
    setChoice(next)
  }
  function submit(next: Selection) {
    if (!options || document.hidden || unavailable()) {
      api.current?.reset('offline')
      return
    }
    setChoice(next)
    void api.current?.run(next)
  }
  const details = state?.details
  const key = state?.status ?? 'idle'
  return <main>
    <header><strong><span aria-hidden="true">SR</span> Safe Root</strong><small>STEP 09　/　接続テスト</small></header>
    <h1>経路の判定を確認</h1>
    <p className="caution"><b>開発検査専用</b>　避難案内には使えません。実際の浸水、通行可否、施設の開設状況は確認していません。</p>
    {!options ? <p role="status">{loadError ?
      '地点一覧を確認できません。サーバーと接続を確認し、Service Worker のない検査用ポートで再読み込みしてください。'
      : '地点一覧とデータの版を照合しています。'}</p> : <>
      <div className="columns">
        <section className="inputs">
          <h2>照会条件</h2>
          <fieldset><legend>災害の種類</legend>
            {(['flood','slide'] as const).map(k =>
              <button type="button" key={k} aria-pressed={choice.event === k}
                onClick={() => change({...choice, event:k})}>{k === 'flood'?'洪水':'土砂災害'}</button>)}
          </fieldset>
          <label>出発地点
            <select value={choice.origin_id} onChange={e => change({...choice,origin_id:e.target.value})}>
              {ordered(options.origins).map(([id,name]) => <option key={id} value={id}>{name} ｜ {id}</option>)}
            </select>
          </label>
          <code>{choice.origin_id}</code>
          <label>対象施設
            <select value={choice.site_id} onChange={e => change({...choice,site_id:e.target.value})}>
              {ordered(options.sites).map(([id,name]) => <option key={id} value={id}>{name} ｜ {id}</option>)}
            </select>
          </label>
          <code>{choice.site_id}</code>
          <button type="button" className="send" onClick={() => submit(choice)}>この条件で判定を照会</button>
        </section>
        <section className="result" aria-live="polite" aria-atomic="true">
          <h2>API の判定</h2>
          <code className="key">{key}</code>
          <p>{state?.text}</p>
          {details?.reason && <p>{reasons[details.reason]} <code>{details.reason}</code></p>}
          <dl>
            <div><dt>出発側</dt><dd>{contact(details?.origin_contact)}</dd></div>
            <div><dt>到着側</dt><dd>{contact(details?.destination_contact)}</dd></div>
            <div><dt>開設状況</dt><dd>不明</dd></div>
            <div><dt>案内出力</dt><dd>なし</dd></div>
          </dl>
          <small>「重なりなし」でも、収録範囲外の危険や現在の道路状況は判断できません。</small>
        </section>
      </div>
      <section className="examples">
        <h2>代表例をすぐに照会</h2>
        <div>{trials.map(([title,s]) =>
          <button key={title} type="button" onClick={() => submit(s)}>{title}</button>)}</div>
      </section>
    </>}
    <footer>検査データ　<code>{DATASET}</code>　／　開発用 API</footer>
  </main>
}
createRoot(document.getElementById('root')!).render(<StrictMode><ReviewPanel /></StrictMode>)
