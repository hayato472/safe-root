// setup-step02.cjs  |  Safe Root フロントエンド STEP 02
// 実行場所は frontend。既存の src・設定・バックエンドには書き込まない。
'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const root = process.cwd()
const out = path.join(root, 'step02')
const local = file => path.join(root, 'node_modules', file)
const tsc = local('typescript/bin/tsc')
const vite = local('vite/bin/vite.js')

function requireStep(ok, message) {
  if (!ok) throw new Error(message)
}

const files = {
  'src/App.tsx': String.raw`import { useEffect, useRef, useState } from 'react'
import HomePage from './pages/HomePage'
import SearchPage from './pages/SearchPage'
import ReviewPage from './pages/ReviewPage'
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
          <p><Icon name="pin" size={17} />海老名駅・厚木駅・本厚木駅周辺</p>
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
            <ReviewPage origin={origin} disaster={view.event} site={site}
              onSearch={() => history.back()} onHome={() => history.go(-2)} />
          )}
        </div>
      </main>

      <dialog ref={about} aria-labelledby="about-title">
        <h2 id="about-title">この画面について</h2>
        <p>出発地点と災害を選び、施設の検索を試すための開発版です。実際の避難には使えません。</p>
        <p>一部の施設には画面用の仮IDを付けています。現在地の取得、施設の推薦、経路の検索は行いません。</p>
        <p className="source">地点名の出典　© OpenStreetMap contributors、国土地理院「指定緊急避難場所」<br />Safe Root の検査用資料から5地点・5施設を抜粋</p>
        <form method="dialog"><button className="action">閉じる</button></form>
      </dialog>
    </>
  )
}

export default App
`,

  'src/App.css': String.raw`/* ヘッダーと画面の幅 */
.wrap {
  width: min(100% - 48px, 820px);
  margin-inline: auto;
}

.topbar { background: white; border-bottom: 1px solid var(--line); }
.topbar-inner, .brand, .help, .hero p, .notice, .section-heading,
.locations dt, .action, .selection, .selection span {
  display: flex;
  align-items: center;
}
.topbar-inner { min-height: 70px; gap: 16px; }
.brand {
  gap: 4px;
  font: 800 24px/.8 Arial, sans-serif;
  letter-spacing: -.045em;
  color: #122d54;
}
.brand b { color: #00844c; }
.dev-label {
  font-size: .78rem;
  font-weight: 700;
  border-radius: 5px;
  padding: 2px 9px;
  color: #405866;
  background: #edf2f4;
}
.help {
  margin-left: auto;
  color: #385563;
  gap: 7px;
  min-height: 44px;
  font-size: .89rem;
  font-weight: 600;
}
.help:hover { text-decoration: underline; }

/* 上部の風景はイラスト。現在地や経路の地図は表示しない。 */
main.wrap {
  background: white;
  margin-block: 28px 42px;
  border-radius: 22px;
  border: 1px solid var(--line);
  box-shadow: 0 5px 22px #22404308;
}
.hero {
  border-radius: 21px 21px 0 0;
  min-height: 158px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: flex-start;
  padding: 20px 36px;
  background: #e8f7f4 url('./assets/sagami-view.svg') right bottom / auto 100% no-repeat;
}
.hero p { color: #28585b; gap: 5px; font-size: .87rem; font-weight: 600; }
h1 {
  font-size: 2rem;
  letter-spacing: .03em;
  margin-top: 6px;
  line-height: 1.4;
}
h1:focus { outline: none; }
.notice {
  padding: 11px 36px;
  gap: 9px;
  color: #794309;
  background: #fff4dd;
  font-size: .9rem;
}
.notice svg { color: #a4600e; }
.content { padding: 27px 36px 32px; }
h2, legend { font-size: 1.12rem; line-height: 1.5; }

/* 災害の選択には標準のラジオボタンを使用する。 */
fieldset { border: 0; min-inline-size: 0; }
.choices {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  margin-top: 12px;
}
.choice {
  position: relative;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 17px 20px;
  min-height: 82px;
  cursor: pointer;
  font-weight: 700;
  font-size: 1.13rem;
  border: 1px solid #bbcbce;
  border-radius: 13px;
}
.choice input { position: absolute; opacity: 0; height: 1px; width: 1px; }
.choice:has(:focus-visible) { outline: 3px solid var(--focus); outline-offset: 3px; }
.choice:hover { border-color: var(--green); }
.choice:has(:checked) {
  color: var(--green-dark);
  background: #eaf8f1;
  border-color: var(--green);
  box-shadow: inset 0 0 0 1px var(--green);
}
.tick {
  margin-left: auto;
  flex: 0 0 22px;
  height: 22px;
  border: 1.5px solid #a2b5bc;
  border-radius: 50%;
  display: grid;
  place-items: center;
}
.choice:has(:checked) .tick { color: white; background: var(--green); border-color: var(--green); }
.tick svg { stroke-width: 3; }

/* 地点と確認状況 */
.places, .status { margin-top: 25px; }
.selection { justify-content: space-between; flex-wrap: wrap; gap: 6px; }
.locations { margin-top: 11px; border: 1px solid var(--line); border-radius: 13px; padding: 0 20px; }
.locations > div {
  display: grid;
  grid-template-columns: 142px minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  padding: 17px 0;
}
.locations > div + div { border-top: 1px solid var(--line); }
dt { color: var(--muted); font-size: .92rem; font-weight: 500; }
.locations dt { gap: 12px; }
.locations svg { color: #247563; }
dd { font-size: 1.04rem; font-weight: 650; overflow-wrap: anywhere; }
.selection span { font-size: 1.1rem; font-weight: 700; gap: 10px; }
.selection svg { width: 35px; height: 35px; }
.status dl {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin-top: 10px;
  padding: 13px 0;
  background: #f2f6f7;
  border-radius: 13px;
  text-align: center;
}
.status dl div + div { border-left: 1px solid var(--line); }
.status p, .source { font-size: .88rem; margin-top: 10px; color: var(--muted); }
.action {
  justify-content: center;
  color: white;
  background: var(--green);
  font-weight: 700;
  gap: 12px;
  min-height: 56px;
  padding: 12px 20px;
  border-radius: 12px;
  width: 100%;
  margin-top: 26px;
  font-size: 1.08rem;
}
.action:hover { background: var(--green-dark); }
dialog { width: min(90%, 440px); color: inherit; border: none; border-radius: 17px; padding: 26px; }
dialog p { margin-top: 15px; }
dialog::backdrop { background: #08223882; }

@media (max-width: 800px) {
  .hero { background-size: 64% auto; min-height: 135px; }
}
@media (max-width: 640px) {
  .wrap { width: 100%; }
  body { background: white; }
  .topbar-inner { padding-inline: 18px; gap: 10px; min-height: 62px; }
  .brand { font-size: 20px; }
  .brand img { width: 28px; height: 34px; }
  .help { font-size: .8rem; gap: 5px; }
  .dev-label { font-size: .74rem; padding-inline: 6px; }
  main.wrap { margin: 0; border: 0; border-radius: 0; box-shadow: none; }
  .hero {
    min-height: 148px;
    border-radius: 0;
    justify-content: flex-start;
    padding: 17px 19px 63px;
    background-size: min(84%, 382px) auto;
  }
  .hero p { font-size: .8rem; }
  h1 { margin-top: 4px; font-size: 1.55rem; }
  .notice { padding: 10px 17px; font-size: .8rem; gap: 7px; }
  .content { padding: 22px 18px calc(28px + env(safe-area-inset-bottom)); }
  h2, legend { font-size: 1.02rem; }
  .choices { gap: 10px; margin-top: 10px; }
  .choice {
    font-size: 1rem;
    padding: 11px 5px 9px;
    flex-direction: column;
    justify-content: center;
    text-align: center;
    gap: 4px;
  }
  .tick { position: absolute; top: 10px; right: 10px; width: 19px; height: 19px; }
  .tick svg { width: 15px; }
  .places, .status { margin-top: 21px; }
  dt { font-size: .81rem; }
  .locations { padding-inline: 15px; margin-top: 10px; }
  .locations > div { display: block; padding: 13px 0; }
  .locations dt { gap: 8px; }
  .locations svg { width: 19px; height: 19px; }
  dd { font-size: 1rem; line-height: 1.55; margin-top: 4px; }
  .action { margin-top: 21px; min-height: 54px; font-size: 1.02rem; }
}
@media (max-width: 360px) {
  .topbar-inner { padding-inline: 12px; gap: 7px; }
  .content { padding-inline: 14px; }
  .help { font-size: .75rem; }
  .notice { padding-inline: 12px; }
}
@media (forced-colors: active) {
  .choice:has(:checked), .choice:has(:checked) .tick { border: 2px solid Highlight; }
}
`,

  'src/index.css': String.raw`/* 全画面共通の色と基本設定 */
:root {
  font-family: "Hiragino Sans", "Yu Gothic UI", "Meiryo", system-ui, sans-serif;
  color: #132f3f;
  background: #f3f7f7;
  --green: #007c4b;
  --green-dark: #005e3a;
  --muted: #506772;
  --line: #d6e1e3;
  --focus: #075eac;
  line-height: 1.6;
  font-synthesis: none;
  -webkit-text-size-adjust: 100%;
}

* { box-sizing: border-box; }
body, h1, h2, p, fieldset, legend, dl, dd { margin: 0; padding: 0; }
button, input { font: inherit; color: inherit; }
button { cursor: pointer; background: transparent; border: 0; padding: 0; }
button, label { touch-action: manipulation; }
:focus-visible { outline: 3px solid var(--focus); outline-offset: 4px; }
button:active { transform: translateY(1px); }
img, svg { display: block; }
svg { flex-shrink: 0; }
h1, h2, legend, strong { font-weight: 700; }
`,

  'index.html': String.raw`<!doctype html>
<html lang="ja">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#ffffff" />
    <meta name="robots" content="noindex,nofollow" />
    <link rel="icon" type="image/svg+xml" href="/src/assets/runner.svg" />
    <title>出発条件を選ぶ | Safe Root 開発版</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`,

  'src/assets/runner.svg': String.raw`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 44" fill="#00844c">
  <circle cx="26" cy="6" r="4.7"/>
  <path fill="none" stroke="#00844c" stroke-width="4.7" stroke-linejoin="round" stroke-linecap="round" d="M5 19l6-7 11 1 6 8 9-2M21 14l-6 12 10 3 5 12M15 26l-4 7H3"/>
  <path d="M17 12q3-3 7 1l-5 15-7-2z"/>
</svg>
`,

  'src/assets/sagami-view.svg': String.raw`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 650 190" fill="none">
  <defs>
    <linearGradient id="fade"><stop stop-color="#e8f7f4"/><stop offset="1" stop-color="#e8f7f4" stop-opacity="0"/></linearGradient>
    <linearGradient id="water" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#78cbcf"/><stop offset="1" stop-color="#a8e1e1"/></linearGradient>
    <g id="tree">
      <path d="M-11-16C-10-43 6-46 11-19Q17-2 0-3Q-14-3-11-16" fill="currentColor"/>
      <path d="M0 0v-23M0-13l6-6M0-9l-6-6" stroke="#255f5d" stroke-width="1.8" stroke-linecap="round"/>
    </g>
    <g id="tower">
      <path fill="#f6fff9" d="M0 0v-49h26V0"/>
      <path fill="#9dcdce" d="M26-49h10V0H26z"/>
      <path d="M4-43h18M4-35h18M4-27h18M4-19h18M4-11h18" stroke="#7cb1b8" stroke-width="4" stroke-dasharray="4 3"/>
    </g>
    <g id="pier">
      <path d="M0 0h25v5l-6 4-1 22H7L6 9 0 5Z" fill="#77a8ac"/>
      <path d="M7 9h7v22H7Z" fill="#b9d7d2"/>
    </g>
    <g id="car">
      <rect x="0" y="0" width="89" height="23" rx="3" fill="#fffdf4" stroke="#436674"/>
      <rect x="7" y="-3" width="27" height="3" rx="1.5" fill="#81a1a1"/>
      <path stroke="#245467" stroke-width="8" stroke-dasharray="6 2 12 2 12 2" d="M5 9h79"/>
      <path stroke="#058e93" stroke-width="3.7" d="M.5 17h88"/>
      <path stroke="#80a4a7" d="M3 22V3h10v19m26 0V3h10v19m26 0V3h10v19"/>
      <path stroke="#284f5d" stroke-width="3" d="M6 24h14m50 0h14"/>
    </g>
  </defs>
  <circle cx="475" cy="48" r="30" fill="#ffcf69"/>
  <path fill="#fff" d="M509 54q6-10 19-8c-3-16 28-26 37-7q18-3 24 10 8-2 19 5ZM163 65q5-9 19-8c7-19 34-15 39-4q19-3 27 12ZM310 32q7-7 12-6c5-13 26-13 32 0q11 0 15 6Z"/>
  <path d="M54 111L194 79l21 4L304 50q8-4 15 0l63 31 70-20 33 10 68-10 90 7 32 54H45" fill="#b9e4dc"/>
  <path d="M50 117 245 99l55-28 36 9 62-29q9-5 17 0l80 35 66-14 91-44v102Z" fill="#90d1c3"/>
  <path d="m218 108 52-13 27 2 33-10 19 4 70-25 45 18 65-6 64-23 57 15v59H218" fill="#67b9a6"/>
  <g fill="#a4cfc9">
    <path d="M95 124V92h30v9h33V85h23v19h52V76h16v9h21v11h10v28Zm324-6V91h20V78h19v21h30V82h28v7h28V73h21v48Z"/>
  </g>
  <use xlink:href="#tower" transform="translate(200 118) scale(.9)"/>
  <use xlink:href="#tower" transform="translate(241 118) scale(.95 .75)"/>
  <use xlink:href="#tower" transform="translate(530 114) scale(.93 1.13)"/>
  <use xlink:href="#tower" transform="translate(566 114) scale(.87 .95)"/>
  <path d="M80 142q130-43 281-25t325-14v52H70" fill="#499e84"/>
  <path d="M0 139h650v51H0Z" fill="url(#water)"/>
  <path d="M324 176h80m10-13h71m-155-13h34m-145 10h56m225 21h40M130 177h93" stroke="#dffbf6" stroke-width="2.8" stroke-linecap="round"/>
  <path d="M140 120h505v10H140Z" fill="#39697b"/>
  <path stroke="#b3d3cf" stroke-width="3" d="M144 123h498"/>
  <use xlink:href="#pier" x="204" y="130"/><use xlink:href="#pier" x="307" y="130"/><use xlink:href="#pier" x="410" y="130"/><use xlink:href="#pier" x="513" y="130"/>
  <g transform="translate(259 94)">
    <path d="M2 19H272" stroke="#304858" stroke-width="6"/>
    <use xlink:href="#car"/><use xlink:href="#car" x="91"/><use xlink:href="#car" x="182"/>
    <path d="M262 0h6q9 1 11 17l-2 6h-15" fill="#fffdf4" stroke="#436674"/>
    <path d="M265 3h8l5 10h-13" fill="#245467"/>
    <path stroke="#058e93" stroke-width="3.7" d="M261 17h17"/>
    <path stroke="#436674" stroke-width="1.6" d="M149 0l-8-6 11-5m-7 0h14"/>
  </g>
  <path fill="#8ccf91" d="M0 111q176-26 280 47l64 7-59 5 11 20H0ZM650 104q-100 47-166 47l-29 5 118 7-38 27h115Z"/>
  <use xlink:href="#tree" transform="translate(220 140) scale(1.6)" color="#64b776"/>
  <use xlink:href="#tree" transform="translate(256 151) scale(.85 1.1)" color="#368d71"/>
  <use xlink:href="#tree" transform="translate(598 141) scale(1.35 2.25)" color="#388f69"/>
  <use xlink:href="#tree" transform="translate(565 146) scale(1.25 1.45)" color="#63bd79"/>
  <use xlink:href="#tree" transform="translate(635 146) scale(2.2 1.8)" color="#8ec959"/>
  <path d="M0 132q76-13 126 0t80 19q43 2 83 39H0M650 125q-17-4-34 16c-13-6-24 2-35 9-20-4-32 0-48 13l-68 8-62 19h247" fill="#4daf79"/>
  <path fill="#238367" d="M129 190q12-39 58-20 17-20 43-3 21-4 32 23ZM526 190q4-19 35-17 14-13 40-11 8-22 49-13v41Z"/>
  <rect width="242" height="190" fill="url(#fade)"/>
</svg>
`,

  'src/model.ts': String.raw`// 表示用の検査例。施設の並び順は推薦順位を表さない。
export type Place = { id: string, name: string }
export const origins: Place[] = [
  { id: 'node/4834457807', name: 'あつぎ大通り（2番）' },
  { id: 'node/6110515800', name: 'あつぎ大通り（3番）' },
  { id: 'node/4525850319', name: '旭町一丁目' },
  { id: 'node/4525850320', name: '旭町一丁目' },
  { id: 'OH32-C', name: '海老名駅 小田急改札前' },
]

// sample: はこの画面だけの仮ID。いずれのIDもAPIに送信しない。
export const sites: Place[] = [
  { id: 'emergency:E1421500001201', name: 'えびな市民活動センター（ビナレッジ）' },
  { id: 'emergency:E1421500033201', name: '中新田コミュニティセンター' },
  { id: 'emergency:E1421200008201', name: '厚木南公民館' },
  { id: 'sample:atsugi-minami', name: '厚木南児童館' },
  { id: 'sample:himawari', name: 'ひまわり児童館' },
]
export const disasters = { flood: '洪水', slide: '土砂災害' } as const
export type Disaster = keyof typeof disasters
export const titles = { home: '出発条件を選ぶ', search: '施設を探す', review: '選択内容の確認' }
export type Screen = keyof typeof titles
export type View = { page: Screen, event: Disaster, originId: string, siteId: string | null }
export const initial: View = {
  page: 'home', event: 'flood', originId: 'node/4834457807', siteId: null,
}

export function findPlace(list: Place[], id: string | null) {
  return list.find(item => item.id === id)
}

export function originLabel(item: Place) {
  const duplicate = origins.some(other => other.name === item.name && other.id !== item.id)
  return duplicate ? item.name + ' ｜ ' + item.id : item.name
}

function normalize(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/\s+/gu, '')
    .replace(/[ァ-ヶ]/gu, ch => String.fromCharCode(ch.charCodeAt(0) - 96))
}

export function searchSites(query: string, missing: boolean) {
  if (missing) return { kind: 'missing', items: [] }
  const key = normalize(query)
  const items = sites.filter(item =>
    normalize(item.name).includes(key) || normalize(item.id).includes(key))
  return { kind: items.length ? 'found' : 'empty', items }
}

// ブラウザ履歴からは検査済みの4項目だけを復元する。
export function restore(raw: unknown): View {
  if (raw === null || typeof raw !== 'object') return initial
  const { page, event, originId, siteId } = raw as Partial<View>
  if (event !== 'flood' && event !== 'slide') return initial
  if (typeof originId !== 'string' || !findPlace(origins, originId)) return initial
  if (page === 'home' || page === 'search') return { page, event, originId, siteId: null }
  if (page === 'review' && typeof siteId === 'string' && findPlace(sites, siteId))
    return { page, event, originId, siteId }
  return initial
}
`,

  'src/Icons.tsx': String.raw`import type { Disaster } from './model'

const paths = {
  info: 'M12 11v6m0-10v.2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
  pin: 'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  warning: 'M10.4 4a1.8 1.8 0 0 1 3.2 0l8.3 14.4A1.8 1.8 0 0 1 20.3 21H3.7a1.8 1.8 0 0 1-1.6-2.6ZM12 9v5m0 3v.1',
  building: 'M2 21h20M5 21V4h10v17m0-12h5v12M9 21v-4h2v4M8 8h.4m3.2 0h.4m-4 4h.4m3.2 0h.4',
  next: 'M4 12h16m-7-7 7 7-7 7',
  back: 'M20 12H4m7-7-7 7 7 7',
  check: 'm5 12 5 5L20 7',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',
}

export function Icon({ name, size = 20 }: { name: keyof typeof paths, size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  )
}

export function DisasterIcon({ kind }: { kind: Disaster }) {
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

`,

  'src/pages/HomePage.tsx': String.raw`import { Icon, DisasterIcon } from '../Icons'
import { disasters, origins, originLabel, type Disaster, type Place } from '../model'

type Props = {
  origin: Place
  disaster: Disaster
  onOrigin: (id: string) => void
  onEvent: (event: Disaster) => void
  onSearch: () => void
}

export default function HomePage({ origin, disaster, onOrigin, onEvent, onSearch }: Props) {
  return (
    <>
      <fieldset>
        <legend>災害の種類を選択</legend>
        <div className="choices">
          {(['flood', 'slide'] as const).map(kind => (
            <label key={kind} className="choice">
              <input type="radio" name="disaster" value={kind}
                checked={disaster === kind} onChange={() => onEvent(kind)} />
              <DisasterIcon kind={kind} />
              <span>{disasters[kind]}</span>
              <span className="tick" aria-hidden="true">
                {disaster === kind && <Icon name="check" size={17} />}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="places">
        <label className="field-title" htmlFor="origin"><Icon name="pin" />出発地点</label>
        <select id="origin" value={origin.id} onChange={e => onOrigin(e.currentTarget.value)}
          aria-describedby="origin-id">
          {origins.map(item => <option key={item.id} value={item.id}>{originLabel(item)}</option>)}
        </select>
        <p id="origin-id" className="hint">地点ID　{origin.id}</p>
      </div>
      <button className="action" onClick={onSearch}>
        <Icon name="search" />施設を探す
      </button>
      <p className="hint center">練習用の5地点・5施設から選べます。</p>
    </>
  )
}
`,

  'src/pages/SearchPage.tsx': String.raw`import { useRef, useState } from 'react'
import { Icon } from '../Icons'
import { disasters, searchSites, sites, type Disaster, type Place } from '../model'

type Props = {
  origin: Place
  disaster: Disaster
  query: string
  onQuery: (text: string) => void
  onSelect: (id: string) => void
  onBack: () => void
}

export default function SearchPage({ origin, disaster, query, onQuery, onSelect, onBack }: Props) {
  const [missing, setMissing] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const result = searchSites(query, missing)
  function clear() {
    onQuery('')
    input.current?.focus()
  }

  return (
    <>
      <button className="link" onClick={onBack}><Icon name="back" />出発条件に戻る</button>
      <div className="summary">
        <b>{disasters[disaster]}</b>
        <div>{origin.name}<small>{origin.id}</small></div>
      </div>
      <label className="field-title" htmlFor="query">施設名・施設IDで検索</label>
      <div className="searchbox">
        <Icon name="search" />
        <input type="search" id="query" autoComplete="off" placeholder="例　児童館、ビナレッジ"
          ref={input} value={query} disabled={missing} maxLength={100}
          onChange={e => onQuery(e.currentTarget.value)} />
        {query && !missing && <button onClick={clear}>消去</button>}
      </div>

      <div role="status" aria-live="polite" aria-atomic="true" className="count">
        {result.kind === 'missing' ? 'この地域のデータは未保存です（表示例）'
          : result.kind === 'empty' ? '検索結果は0件です'
          : '検索結果　' + result.items.length + '件 / 全' + sites.length + '件'}
      </div>
      {result.kind === 'found' ? (
        <ul className="results">
          {result.items.map(site => (
            <li key={site.id}>
              <button onClick={() => onSelect(site.id)}>
                <Icon name="building" size={23} />
                <span>{site.name}<small>{site.id}</small></span>
                <Icon name="next" size={18} />
              </button>
            </li>
          ))}
        </ul>
      ) : result.kind === 'empty' ? (
        <div className="empty">
          <p>検査用の5施設に一致するものがありません。施設名の一部でも検索できます。</p>
          <button className="link" onClick={clear}>全施設を表示</button>
        </div>
      ) : (
        <div className="empty">
          <p>この状態では施設を検索できません。データ保存前の画面を再現しています。</p>
          <button className="link" onClick={() => setMissing(false)}>検索に戻る</button>
        </div>
      )}
      <p className="hint">掲載順はおすすめ順ではありません。sample: で始まるIDは画面テスト専用です。</p>
      <label className="example">
        <input type="checkbox" checked={missing} onChange={e => setMissing(e.currentTarget.checked)} />
        地域データが未保存の場合を試す
      </label>
    </>
  )
}
`,

  'src/pages/ReviewPage.tsx': String.raw`import { Icon, DisasterIcon } from '../Icons'
import { disasters, type Disaster, type Place } from '../model'

type Props = {
  origin: Place
  site: Place
  disaster: Disaster
  onSearch: () => void
  onHome: () => void
}

export default function ReviewPage({ origin, site, disaster, onSearch, onHome }: Props) {
  return (
    <>
      <div className="selection">
        <h2>選択した災害</h2>
        <span><DisasterIcon kind={disaster} />{disasters[disaster]}</span>
      </div>
      <dl className="locations">
        <div>
          <dt><Icon name="pin" size={21} />出発地点</dt>
          <dd>{origin.name}<small>{origin.id}</small></dd>
        </div>
        <div>
          <dt><Icon name="building" size={21} />対象施設</dt>
          <dd>{site.name}<small>{site.id.startsWith('sample:') ? '仮ID　' : ''}{site.id}</small></dd>
        </div>
      </dl>
      <section className="status" aria-labelledby="status-title">
        <h2 id="status-title">確認状況</h2>
        <dl>
          <div><dt>判定</dt><dd>未照会</dd></div>
          <div><dt>開設状況</dt><dd>不明</dd></div>
          <div><dt>案内出力</dt><dd>なし</dd></div>
        </dl>
        <p>判定APIには未接続です。災害ごとの施設の適否や現在の開設状況、通行可否は確認していません。</p>
      </section>
      <button className="action" onClick={onSearch}><Icon name="back" />施設を選び直す</button>
      <button className="link wide" onClick={onHome}>ホームに戻る</button>
    </>
  )
}
`,

  'src/step02.css': String.raw`/* STEP 01 の配色と余白を引き継ぐ */
.topbar-inner { flex-wrap: wrap; }
.content, .hint, .count, .hero h1, .hero p, .notice, .help { overflow-wrap: anywhere; }
.hint, small { display: block; font-size: .86rem; color: var(--muted); font-weight: 500; }
.hint { margin-top: 10px; }
small { margin-top: 3px; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.center { text-align: center; }
.field-title, .summary, .link, .example, .searchbox, .results button {
  display: flex;
  align-items: center;
  gap: 10px;
}
.field-title { font-size: 1.05rem; font-weight: 700; margin-bottom: 9px; }
.field-title svg, .results svg { color: var(--green-dark); }
select, .searchbox {
  background: white;
  border: 1px solid #819da4;
  border-radius: 12px;
  min-height: 54px;
  padding: 0 14px;
  color: inherit;
  width: 100%;
  font: inherit;
}
select { text-overflow: ellipsis; }
.link, .searchbox button {
  color: var(--green-dark);
  font-weight: 700;
  min-height: 46px;
  font-size: .96rem;
}
.link:hover, .searchbox button:hover { text-decoration: underline; }
.wide { margin-top: 8px; width: 100%; justify-content: center; }
.summary {
  background: #edf7f4;
  border-radius: 12px;
  padding: 13px 16px;
  margin: 7px 0 22px;
  flex-wrap: wrap;
}
.summary b {
  color: #075942;
  background: white;
  border: 1px solid #b6dacf;
  border-radius: 7px;
  padding: 3px 9px;
  font-size: .9rem;
}
.summary div { font-weight: 650; min-width: 0; }
.searchbox { color: var(--muted); }
.searchbox input {
  flex: 1;
  width: 0;
  min-width: 0;
  border: 0;
  color: #132f3f;
  background: transparent;
  padding: 12px 0;
}
.searchbox input::placeholder { color: #5f727c; }
.searchbox input::-webkit-search-cancel-button { display: none; }
.searchbox:focus-within { outline: 3px solid var(--focus); outline-offset: 2px; }
.searchbox input:focus { outline: none; }
.searchbox:has(input:disabled) { background: #f0f4f5; }
.count { color: var(--muted); font-weight: 650; font-size: .93rem; margin: 20px 0 10px; }
.results { list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: 13px; }
.results li + li { border-top: 1px solid var(--line); }
.results button {
  width: 100%;
  text-align: left;
  font-weight: 650;
  padding: 15px 16px;
  min-height: 70px;
  gap: 14px;
  border-radius: 12px;
}
.results button:hover { background: #edf8f2; }
.results span { flex: 1; min-width: 0; }
.empty { border: 1px dashed #87a3a9; border-radius: 12px; padding: 14px 17px 7px; }
.example { margin-top: 14px; padding-block: 12px; min-height: 48px; cursor: pointer; font-size: .91rem; }
.example input { flex-shrink: 0; margin: 0; width: 19px; height: 19px; accent-color: var(--green-dark); }
@media (max-width: 640px) {
  .results button { gap: 9px; padding: 13px 12px; }
  .searchbox, select { padding-inline: 10px; }
  .summary { padding: 12px; }
  .summary div { font-size: .93rem; }
  .topbar-inner { padding-block: 8px; }
  .content:has(.results, .empty) { padding-top: 7px; }
}
@media (max-width: 23rem) {
  .hero { background-size: auto 68px; }
  .choices .choice { padding-inline: 2px; }
  .tick { right: 6px; }
}
@media (max-width: 18rem) {
  .choices, .status dl { grid-template-columns: 1fr; }
  .status dl div + div { border: 0; margin-top: 8px; }
  .help { margin: 0; }
}
`,

  'src/main.tsx': String.raw`import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
`,

  'tsconfig.json': String.raw`{
  "compilerOptions": {
    "target": "ES2022",
    "lib": [
      "ES2022",
      "DOM",
      "DOM.Iterable"
    ],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "types": [
      "vite/client"
    ],
    "jsx": "react-jsx",
    "strict": true,
    "skipLibCheck": true,
    "verbatimModuleSyntax": true,
    "noEmit": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true
  },
  "include": [
    "src"
  ]
}
`,

  'vite.config.mjs': String.raw`import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({ plugins: [react()] })
`,

  'test.mjs': String.raw`// Node.js 24。画面からも使用する TypeScript のロジックを検査。
import {
  origins, sites, findPlace, originLabel, searchSites, restore, initial,
} from './src/model.ts'

let count = 0
function check(ok, label) {
  if (!ok) throw new Error('NG ' + label)
  count++
}

check(new Set(origins.map(o => o.id)).size === 5, '出発地点ID')
check(new Set(sites.map(s => s.id)).size === 5, '施設ID')
check(searchSites('児童館', false).items.map(s => s.name).join('/') ===
  '厚木南児童館/ひまわり児童館', '児童館2件')
check(searchSites('  厚木　南 児童館', false).items.length === 1, '空白')
check(searchSites('ﾋﾞﾅﾚｯｼﾞ', false).items[0]?.id === sites[0].id, '半角カナ')
check(searchSites('びなれっじ', false).items[0]?.id === sites[0].id, 'ひらがな')
check(searchSites('Ｅ１４２１５００００１２０１', false).items[0]?.id === sites[0].id, '全角の英数字')
check(searchSites('e1421200008201', false).items[0]?.name === '厚木南公民館', '施設ID検索')
check(searchSites('　 ', false).items.length === 5, '全件')
check(searchSites('ZZZ', false).kind === 'empty', '検索0件')
check(searchSites('ZZZ', true).kind === 'missing', '未保存')
check(searchSites('児童館', true).items.length === 0, '未保存時に一覧なし')
check(searchSites('児童館', false).items.length === 2, '未保存の例から復帰')
const pair = origins.filter(o => o.name === '旭町一丁目')
check(pair.length === 2 && originLabel(pair[0]) !== originLabel(pair[1]), '同名の表示')
check(findPlace(origins, 'node/4525850320') === pair[1], '同名のID')
const review = { page: 'review', event: 'slide', originId: pair[1].id, siteId: sites[3].id }
check(restore(review).siteId === sites[3].id, '施設反映')
check(restore({ ...review, page: 'search' }).event === 'slide', '災害の引き継ぎ')
check(restore({ ...review, page: 'home' }).originId === pair[1].id, '出発地点の引き継ぎ')
check(restore({ ...review, page: 'search' }).siteId === null, '選び直しで施設を解除')
check(restore({ ...review, originId: 'unknown' }) === initial, '範囲外の起点')
check(restore({ ...review, siteId: null }) === initial, '施設なしの確認')
check(restore({ ...review, siteId: 'other' }) === initial, '範囲外の施設')
check(restore({ ...review, event: 'other' }) === initial, '未知の災害')
check(!('result' in restore({ ...review, result: 'old' })), '判定結果を復元しない')
check(restore(null) === initial && restore({}) === initial, '履歴の初期化')
console.log('STEP 02 OK  ' + count + ' tests')
`,

  'package.json': String.raw`{
  "name": "safe-root-step02",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "node test.mjs",
    "build": "tsc --noEmit && vite build",
    "dev": "vite --host 127.0.0.1"
  }
}
`,

  '.gitignore': String.raw`node_modules/
dist/
`,
}

function run(...args) {
  const p = spawnSync(process.execPath, args, { cwd: out, stdio: 'inherit' })
  if (p.error) throw p.error
  if (p.status !== 0) process.exit(p.status ?? 1)
}

function main() {
  requireStep(Number(process.versions.node.split('.')[0]) >= 24,
    'この確認スクリプトは前回と同じ Node.js 24 以降で実行してください。')
  requireStep(path.basename(root).toLowerCase() === 'frontend' &&
    fs.existsSync(path.join(root, 'package.json')) &&
    fs.existsSync(path.join(root, 'src/main.tsx')),
    'Safe Root の frontend フォルダで実行してください。')
  requireStep(!fs.existsSync(out),
    'step02 が既にあります。既存ファイルを保護するため停止しました。再起動は npm.cmd --prefix .\\step02 run dev です。')
  for (const file of [tsc, vite, local('@vitejs/plugin-react/package.json'),
    local('react/package.json'), local('react-dom/package.json'),
    local('@types/react/package.json'), local('@types/react-dom/package.json')]) {
    requireStep(fs.existsSync(file), '既存の開発環境を確認してください。見つからないファイル　' + file)
  }
  // 同名フォルダが途中で作成された場合も停止。ファイルは新規作成だけを許す。
  fs.mkdirSync(out)
  for (const dir of ['src', 'src/assets', 'src/pages']) {
    fs.mkdirSync(path.join(out, dir))
  }
  for (const [relative, source] of Object.entries(files)) {
    fs.writeFileSync(path.join(out, relative), source, { flag: 'wx', encoding: 'utf8' })
  }
  console.log('作成しました　' + out)
  run('test.mjs')
  run(tsc, '--noEmit', '-p', 'tsconfig.json')
  run(vite, 'build')
  console.log('STEP 02 BUILD OK')
  console.log('表示された Local の URL を開いてください。終了は Ctrl+C です。')
  run(vite, '--host', '127.0.0.1')
}

try {
  main()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}