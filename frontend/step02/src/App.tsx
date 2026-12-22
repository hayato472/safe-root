import { useEffect, useRef, useState } from 'react'
import HomePage from './pages/HomePage'
import SearchPage from './pages/SearchPage'
import ReviewPage from './pages/ReviewPage'
import RouteEditor from './pages/RouteEditor'
import NavigationPage from './pages/NavigationPage'
import { Icon } from './Icons'
import { initial, titles, origins, sites, restore, findPlace, type View } from './model'
import runner from './assets/runner.svg'
import './App.css'
import './step02.css'

// 入力した検索語や照会結果を履歴に含めない。アプリ内の履歴だけを移動する。
const marker = 'safe-root-02-' + performance.timeOrigin
function saveView(view: View, push: boolean) {
  const state = { marker, view }
  const url = location.pathname + location.search + (view.page === 'home' ? '' : '#' + view.page)
  if (push) history.pushState(state, '', url)
  else history.replaceState(state, '', url)
}

function App() {
  const [view, setView] = useState<View>(initial)
  const [query, setQuery] = useState('')
  const [stops, setStops] = useState<string[]>([])
  const about = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const title = titles[view.page]
  const origin = findPlace(origins, view.originId) ?? origins[0]!
  const site = findPlace(sites, view.siteId)

  useEffect(() => {
    function readPage() {
      const saved = history.state
      const next = saved?.marker === marker ? restore(saved.view) : initial
      if (next.page === 'home') setQuery('')
      if (next.page === 'home' || next.page === 'search') setStops([])
      about.current?.close()
      saveView(next, false)
      setView(next)
    }
    readPage()
    window.addEventListener('popstate', readPage)
    return () => window.removeEventListener('popstate', readPage)
  }, [])

  useEffect(() => {
    document.title = title + ' | Safe Root 開発版'
    heading.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [title])

  function change(next: View) {
    const valid = restore(next)
    if (valid.page === 'home' || valid.page === 'search') setStops([])
    saveView(valid, valid.page !== view.page)
    setView(valid)
  }

  return (
    <>
      <header className="topbar">
        <div className="wrap topbar-inner">
          <div className="brand" lang="en">
            <span>safe<br /><b>root</b></span>
            <img src={runner} width="34" height="38" alt="" />
          </div>
          <span className="dev-label">開発版</span>
          <button className="help" onClick={() => about.current?.showModal()}>
            <Icon name="info" size={18} />この画面について
          </button>
        </div>
      </header>

      <main className="wrap">
        <div className="hero">
          <p><Icon name="pin" size={17} />{view.page === 'edit' || view.page === 'navigation' ? '架空の地図で操作を体験' : '海老名駅・厚木駅・本厚木駅周辺'}</p>
          <h1 ref={heading} tabIndex={-1}>{title}</h1>
        </div>
        <p className="notice">
          <Icon name="warning" size={19} />
          <strong>開発中のため、実際の避難案内には使えません。</strong>
        </p>

        <div className="content">
          {view.page === 'home' && (
            <HomePage origin={origin} disaster={view.event}
              onOrigin={originId => change({ ...view, originId })}
              onEvent={event => change({ ...view, event })}
              onSearch={() => change({ ...view, page: 'search' })} />
          )}
          {view.page === 'search' && (
            <SearchPage origin={origin} disaster={view.event} query={query}
              onQuery={setQuery} onBack={() => history.back()}
              onSelect={siteId => change({ ...view, siteId, page: 'review' })} />
          )}
          {view.page === 'review' && site && (
            <ReviewPage key={JSON.stringify([origin.id, site.id, view.event])} origin={origin} disaster={view.event} site={site}
              onEdit={() => change({ ...view, page: 'edit' })}
              onSearch={() => history.back()} onHome={() => history.go(-2)} />
          )}
          {view.page === 'edit' && <RouteEditor stops={stops} onChange={setStops}
            onBack={() => history.back()} onNavigate={() => change({ ...view, page: 'navigation' })} />}
          {view.page === 'navigation' && <NavigationPage stops={stops} onBack={() => history.back()} />}
        </div>
      </main>

      <dialog ref={about} aria-labelledby="about-title">
        <h2 id="about-title">この画面について</h2>
        <p>出発地点と災害を選び、施設の検索を試すための開発版です。実際の避難には使えません。</p>
        <p>検査用サーバーでは、選択した条件で保存済みの判定を照会できます。</p>
        <p className="source">地点名の出典　© OpenStreetMap contributors、国土地理院「指定緊急避難場所」<br />Safe Root の検査用資料から5地点・5施設を抜粋</p>
        <form method="dialog"><button className="action">閉じる</button></form>
      </dialog>
    </>
  )
}

export default App
