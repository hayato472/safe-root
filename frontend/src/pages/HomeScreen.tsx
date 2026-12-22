import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import runner from '../assets/runner.svg'
import places from '../data/places.json'
import cartography from '../data/cartography.json'
import type { Origin } from './OriginScreen'
import type { A33Overlay } from '../services/a33'
import { countA33Candidates, viewLeavesA33Bounds } from '../services/a33'

export type Site = typeof places.sites[number]
const paths = typeof Path2D === 'undefined' ? null :
  Object.fromEntries(Object.entries(cartography).map(([name, value]) => [name, new Path2D(value)]))
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))
const icons = {
  pin: 'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  building: 'M2 21h20M5 21V4h10v17m0-12h5v12M9 21v-4h2v4M8 8h.4m3.2 0h.4m-4 4h.4m3.2 0h.4',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
  warning: 'M10.4 4a1.8 1.8 0 0 1 3.2 0l8.3 14.4A1.8 1.8 0 0 1 20.3 21H3.7a1.8 1.8 0 0 1-1.6-2.6ZM12 9v5m0 3v.1',
  close: 'm6 6 12 12m0-12L6 18',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
}
function Icon({ name, size = 18 }: { name: keyof typeof icons, size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[name]} /></svg>
}

// ホームは全施設、確認画面は指定された1施設だけを表示する。
export function ReferenceMap({ onPick, selected, hazard }: {
  onPick?: (site: Site) => void, selected?: Site, hazard?: A33Overlay | null
}) {
  const outer = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ x: number, y: number, cx: number, cy: number } | null>(null)
  const [[w, h], size] = useState([390, 340])
  const [mapFailed, setMapFailed] = useState(false)
  const [view, setView] = useState(() => ({ x: selected?.xy[0] ?? 3670, y: selected?.xy[1] ?? 3460, z: 1 }))
  const shapes = useMemo(() => {
    if (!hazard || typeof Path2D === 'undefined') return null
    try {
      return hazard.polygons.map(polygon => {
        const path = new Path2D()
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
        for (const ring of polygon.rings) {
          ring.forEach(([x, y], index) => {
            if (index === 0) path.moveTo(x, y)
            else path.lineTo(x, y)
            minX = Math.min(minX, x); minY = Math.min(minY, y)
            maxX = Math.max(maxX, x); maxY = Math.max(maxY, y)
          })
          path.closePath()
        }
        return { zone: polygon.zone, path, bounds: [minX, minY, maxX, maxY] }
      }).sort((a, b) => a.zone - b.zone)
    } catch { return null }
  }, [hazard])
  useLayoutEffect(() => {
    const el = outer.current
    if (!el) return
    const resize = () => size([el.clientWidth, el.clientHeight])
    resize()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', resize)
      return () => window.removeEventListener('resize', resize)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const scale = Math.min(w / 4700, h / 4100) * view.z
  const ox = w / 2 - view.x * scale, oy = h / 2 - view.y * scale
  const screen = ([x, y]: number[]) => ({ left: ox + x * scale, top: oy + y * scale })
  useLayoutEffect(() => {
    const el = canvas.current
    if (!el || w < 1 || h < 1) return
    const ctx = el.getContext('2d')
    if (!ctx) { setMapFailed(true); return }
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    el.width = w * ratio; el.height = h * ratio
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.fillStyle = '#edf2eb'; ctx.fillRect(0, 0, w, h)
    ctx.setTransform(ratio * scale, 0, 0, ratio * scale, ratio * ox, ratio * oy)
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'
    const paint = (name: string, color: string, width = 0) => {
      const path = paths?.[name]
      if (!path) return
      if (width) { ctx.strokeStyle = color; ctx.lineWidth = width / scale; ctx.stroke(path) }
      else { ctx.fillStyle = color; ctx.fill(path) }
    }
    paint('park', '#d4e8ce'); paint('water', '#b9dfe9'); paint('stream', '#a9d7e7', 1.4)
    paint('walk', '#fffefa', 1.5); paint('main', '#decf9f', 3); paint('main', '#fff1c3', 1.5)
    paint('rail', '#84999f', 1.3)
    if (hazard && shapes) {
      // 範囲外はデータ未確認として網掛け。色なしを安全と誤認しない。
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.fillStyle = 'rgba(65,80,82,.20)'
      ctx.beginPath()
      ctx.rect(0, 0, w, h)
      ctx.rect(ox, oy, hazard.bounds[2] * scale, hazard.bounds[3] * scale)
      ctx.fill('evenodd')
      ctx.strokeStyle = '#526a71'
      ctx.lineWidth = 1.5
      ctx.setLineDash([6, 4])
      ctx.strokeRect(ox, oy, hazard.bounds[2] * scale, hazard.bounds[3] * scale)
      ctx.setLineDash([])
      const layer = document.createElement('canvas')
      layer.width = w * ratio; layer.height = h * ratio
      const lc = layer.getContext('2d')
      if (!lc) {
        const failure = window.setTimeout(() => setMapFailed(true), 0)
        return () => window.clearTimeout(failure)
      }
      lc.setTransform(ratio * scale, 0, 0, ratio * scale, ratio * ox, ratio * oy)
      for (const shape of shapes) {
        lc.fillStyle = shape.zone === 1 ? '#e4aa00' : '#c73a33'
        lc.fill(shape.path, 'evenodd')
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.globalAlpha = .48
      ctx.drawImage(layer, 0, 0)
      ctx.globalAlpha = 1
    }
  }, [w, h, scale, ox, oy, hazard, shapes])
  function zoom(factor: number) { setView(v => ({ ...v, z: clamp(v.z * factor, .8, 3.4) })) }
  if (!paths || mapFailed || (hazard && !shapes)) return <p className="review-map-error" role="alert">このブラウザでは参考地図または区域を描画できません。</p>
  const viewBounds = [-ox / scale, -oy / scale, (w - ox) / scale, (h - oy) / scale]
  const candidates = shapes && countA33Candidates(shapes.map(shape => shape.bounds), viewBounds)
  const outside = hazard && viewLeavesA33Bounds(viewBounds, hazard.bounds)
  return <><div className="map" ref={outer}>
    <canvas ref={canvas} role="img" aria-label={selected ? selected.name + '周辺の参考地図' : '厚木市・海老名市の参考地図'}
      onPointerDown={event => {
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { x: event.clientX, y: event.clientY, cx: view.x, cy: view.y }
      }}
      onPointerMove={event => {
        const p = drag.current
        if (!p || !event.currentTarget.hasPointerCapture(event.pointerId)) return
        setView(v => ({ ...v, x: clamp(p.cx + (p.x - event.clientX) / scale, 0, 7170),
          y: clamp(p.cy + (p.y - event.clientY) / scale, 0, 6657) }))
      }}
      onLostPointerCapture={() => { drag.current = null }} />
    {places.stations.map(station => {
      const p = screen(station.xy)
      return p.left > 25 && p.left < w - 55 && p.top > 15 && p.top < h - 30
        ? <span className="station" key={station.name} style={p}>{station.name}</span> : null
    })}
    {(selected ? [selected] : places.sites).map(site => {
      const p = screen(site.xy)
      return p.left > 14 && p.left < w - 14 && p.top > 18 && p.top < h - 24
        ? selected
          ? <span className="map-pin map-pin-selected" role="img" key={site.id} style={p}
              aria-label={'選択した施設 ' + site.name}><Icon name="building" size={18} /></span>
          : <button className="map-pin" key={site.id} style={p}
              aria-label={site.name + 'の情報'} onClick={() => onPick?.(site)}><Icon name="building" size={16} /></button> : null
    })}
    <div className="map-controls">
      <button aria-label="地図を拡大" onClick={() => zoom(1.3)}>＋</button>
      <button aria-label="地図を縮小" onClick={() => zoom(1 / 1.3)}>−</button>
      <button aria-label={selected ? '選択施設を中心に戻す' : '地図の表示位置を戻す'}
        onClick={() => setView({ x: selected?.xy[0] ?? 3670, y: selected?.xy[1] ?? 3460, z: 1 })}>⌖</button>
    </div>
    <a className="attribution" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
  </div>
    {hazard && <div className="hazard-extent" role="status">
      <p>{outside ? '画面にデータ対象枠の外側が含まれます（灰色の範囲）。' : '現在の画面はデータ対象枠の内側です。'}</p>
      <p>{candidates === 0
        ? 'この表示範囲に、収録された区域の図形はありません。'
        : `表示範囲と外接矩形が重なる区域の候補は${candidates}件です（実際に画面内に見える件数とは異なります）。`}</p>
      <p>対象枠の内側でも未収録の区域があります。区域がないことは安全を意味しません。</p>
    </div>}
  </>
}

export function HomeScreen({ site, setSite, onSearch, onReview, origin, onOrigin }: {
  site: Site | null, setSite: (site: Site | null) => void, onSearch: () => void, onReview: () => void,
  origin: Origin | null, onOrigin: () => void
}) {
  const info = useRef<HTMLDialogElement>(null)
  useEffect(() => { document.title = 'ホーム | Safe Root 開発版' }, [])
  return <div className="app-shell">
    <header className="header">
      <div className="brand" lang="en"><span>safe<br /><b>root</b></span><img src={runner} alt="" /></div>
      <span className="dev-badge">開発版</span>
      <button className="about" onClick={() => info.current?.showModal()}>この画面について</button>
    </header>
    <p className="dev-warning"><Icon name="warning" /><strong>開発中のため、実際の避難案内には使えません。</strong></p>
    <main>
      <div className="intro"><div><p>海老名駅・厚木駅・本厚木駅周辺</p><h1>ホーム</h1></div><span>画面 01 / 10</span></div>
      <div className="location"><Icon name="pin" /><div><small>検査用の出発地点</small>
        <strong>{origin?.name ?? '未選択'}</strong><small>{origin?.id ?? '現在地は未取得です'}</small></div>
        <button className="origin-change" onClick={onOrigin}>{origin ? '変更' : '選択'}</button></div>
      <div className="chips" aria-label="地図に表示する情報">
        <span className="chip shelters"><Icon name="building" size={16} />避難施設</span>
        <span className="chip unavailable">AED 未対応</span>
        <span className="chip unavailable">ハザード 未表示</span>
      </div>
      <section aria-labelledby="map-title" className="map-section">
        <div className="map-heading"><h2 id="map-title">周辺の参考地図</h2><span>表示用データ</span></div>
        <ReferenceMap onPick={setSite} />
        <p className="map-note">緑色のピンは登録施設です。災害ごとの適否と開設状況は未確認です。</p>
      </section>
      {site && <section className="site-card" aria-labelledby="site-name">
        <div className="site-heading"><span>選択した施設</span><button aria-label="施設情報を閉じる" onClick={() => setSite(null)}><Icon name="close" /></button></div>
        <h2 id="site-name">{site.name}</h2><p>{site.address}</p>
        <div className="site-status">開設状況 不明　｜　災害別の適否 未確認</div>
        <small>施設ID　{site.id}</small>
        <button className="home-review" onClick={onReview}>選択した施設を確認する <Icon name="arrow" /></button>
      </section>}
      <section className="actions" aria-labelledby="actions-title">
        <h2 id="actions-title">避難先を探す</h2>
        <p>登録済み施設の検索と施設情報の確認ができます。経路の確認は開発中です。</p>
        <button className="primary" disabled>現在地から避難先を探す <Icon name="arrow" /></button>
        <button className="search sr-enabled" onClick={onSearch}><Icon name="search" /> キーワードで施設を検索 <Icon name="arrow" /></button>
      </section>
    </main>
    <nav className="bottom" aria-label="メインメニュー">
      <span className="active" aria-current="page">地図・ナビ</span><span>避難先一覧<br /><small>未対応</small></span>
      <span>データ管理<br /><small>未対応</small></span><span>設定<br /><small>未対応</small></span>
    </nav>
    <dialog ref={info} aria-labelledby="dialog-title">
      <h2 id="dialog-title">この画面について</h2>
      <p>画面デザインを確認するための開発版です。施設の位置は表示用に丸めており、測距や避難誘導には使えません。</p>
      <p>現在地、ハザード区域、AED、経路、施設の開設状況は未取得です。地図表示は端末への保存と通信断での動作を保証しません。</p>
      <p>施設情報は2026年12月21日版。出典は国土地理院「指定緊急避難場所」とOpenStreetMapです。</p>
      <form method="dialog"><button className="close-dialog">閉じる</button></form>
    </dialog>
  </div>
}
