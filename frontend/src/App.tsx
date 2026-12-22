import { useEffect, useRef, useState } from 'react'
import runner from './assets/runner.svg'
import './App.css'

// STEP 01 では検査用データから1組だけを使う。GPSやAPIには接続しない。
const origin = { id: 'node/4834457807', name: 'あつぎ大通り（2番）' }
const site = { id: 'emergency:E1421500001201', name: 'えびな市民活動センター（ビナレッジ）' }
const disasters = { flood: '洪水', slide: '土砂災害' } as const
type Disaster = keyof typeof disasters

const paths = {
  info: 'M12 11v6m0-10v.2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
  pin: 'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  warning: 'M10.4 4a1.8 1.8 0 0 1 3.2 0l8.3 14.4A1.8 1.8 0 0 1 20.3 21H3.7a1.8 1.8 0 0 1-1.6-2.6ZM12 9v5m0 3v.1',
  bus: 'M5 18V6Q5 3 12 3t7 3v12H5Zm0-7h14M5 6h14M8 14.5h1m6 0h1M7 18v3m10-3v3',
  building: 'M2 21h20M5 21V4h10v17m0-12h5v12M9 21v-4h2v4M8 8h.4m3.2 0h.4m-4 4h.4m3.2 0h.4',
  next: 'M4 12h16m-7-7 7 7-7 7',
  back: 'M20 12H4m7-7-7 7 7 7',
  check: 'm5 12 5 5L20 7',
  lock: 'M5 10h14v11H5Zm3 0V7a4 4 0 1 1 8 0v3m-4 5v2',
}

function Icon({ name, size = 20 }: { name: keyof typeof paths, size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  )
}

function DisasterIcon({ kind }: { kind: Disaster }) {
  return (
    <svg width="42" height="42" viewBox="0 0 48 48" fill="none" aria-hidden="true"
      strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
      {kind === 'flood' ? (
        <g stroke="#146fa7">
          <path d="M13 29V17l11-9 11 9v12" fill="#e1f3ff" />
          <path d="M8 21 24 7l16 14M21 25v-5h6v5" />
          <path d="M4 29q5-5 10 0t10 0 10 0 10 0M4 37q5-5 10 0t10 0 10 0 10 0" />
        </g>
      ) : (
        <g stroke="#9b531b">
          <path fill="#ffdfb2" d="M5 8h12l6 16 11 9 9 7H5Z" />
          <path d="m27 9 6-2 4 6-4 5-6-3ZM37 23l4-2 3 5-4 3-4-3Z" fill="#ffcf8a" />
          <path d="M11 18l4 10 9 7" />
        </g>
      )}
    </svg>
  )
}

// ホームと確認画面で同じ地点情報を使う。
function Places() {
  return (
    <section aria-labelledby="places-title" className="places">
      <div className="section-heading">
        <h2 id="places-title">確認する地点</h2>
        <span><Icon name="lock" size={15} />固定のサンプル</span>
      </div>
      <dl className="locations">
        <div>
          <dt><Icon name="bus" size={22} />出発地点</dt>
          <dd>{origin.name}</dd>
        </div>
        <div>
          <dt><Icon name="building" size={22} />対象施設</dt>
          <dd>{site.name}</dd>
        </div>
      </dl>
    </section>
  )
}

function App() {
  // ブラウザの「戻る」「進む」にも対応する。位置情報や判定は保存しない。
  const [disaster, setDisaster] = useState<Disaster>(
    () => history.state?.safeRootEvent === 'slide' ? 'slide' : 'flood',
  )
  const [review, setReview] = useState(() => history.state?.safeRootPage === 'review')
  const about = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const title = review ? '選択内容の確認' : '避難先の確認'

  useEffect(() => {
    function onHistoryChange() {
      setReview(history.state?.safeRootPage === 'review')
      setDisaster(history.state?.safeRootEvent === 'slide' ? 'slide' : 'flood')
    }
    window.addEventListener('popstate', onHistoryChange)
    return () => window.removeEventListener('popstate', onHistoryChange)
  }, [])

  useEffect(() => {
    document.title = title + ' | Safe Root 開発版'
    heading.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [title])

  function openReview() {
    history.replaceState({ safeRootPage: 'home', safeRootEvent: disaster }, '')
    history.pushState({ safeRootPage: 'review', safeRootEvent: disaster }, '', '#review')
    setReview(true)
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
          <p><Icon name="pin" size={17} />海老名駅・厚木駅・本厚木駅周辺</p>
          <h1 ref={heading} tabIndex={-1}>{title}</h1>
        </div>
        <p className="notice">
          <Icon name="warning" size={19} />
          <strong>開発中のため、実際の避難案内には使えません。</strong>
        </p>

        <div className="content">
          {review ? (
            <div className="selection">
              <h2>選択した災害</h2>
              <span><DisasterIcon kind={disaster} />{disasters[disaster]}</span>
            </div>
          ) : (
            <fieldset>
              <legend>災害の種類を選択</legend>
              <div className="choices">
                {(['flood', 'slide'] as const).map(kind => (
                  <label key={kind} className="choice">
                    <input type="radio" name="disaster" value={kind}
                      checked={disaster === kind} onChange={() => setDisaster(kind)} />
                    <DisasterIcon kind={kind} />
                    <span>{disasters[kind]}</span>
                    <span className="tick" aria-hidden="true">
                      {disaster === kind && <Icon name="check" size={17} />}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          <Places />

          {review && (
            <section className="status" aria-labelledby="status-title">
              <h2 id="status-title">確認状況</h2>
              <dl>
                <div><dt>判定</dt><dd>未照会</dd></div>
                <div><dt>開設状況</dt><dd>不明</dd></div>
                <div><dt>案内出力</dt><dd>なし</dd></div>
              </dl>
              <p>判定 API には未接続です。実際の通行可否や施設の開設状況は確認していません。</p>
            </section>
          )}

          {review ? (
            <button className="action" onClick={() => history.back()}>
              <Icon name="back" />ホームに戻る
            </button>
          ) : (
            <button className="action" onClick={openReview}>
              選択内容を確認<Icon name="next" />
            </button>
          )}
        </div>
      </main>

      <dialog ref={about} aria-labelledby="about-title">
        <h2 id="about-title">この画面について</h2>
        <p>災害の種類を切り替え、選択内容を確認するための開発版です。実際の避難には使えません。</p>
        <p>出発地点と施設は操作例です。現在地の取得、施設の推薦、経路の検索は行いません。</p>
        <p className="source">地点名の出典　© OpenStreetMap contributors、国土地理院「指定緊急避難場所」<br />2026年12月21日版の検査用データを使用</p>
        <form method="dialog"><button className="action">閉じる</button></form>
      </dialog>
    </>
  )
}

export default App
