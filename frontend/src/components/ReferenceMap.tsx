import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { places } from '../data/places'
import cartography from '../data/cartography.json'
import type { Site } from '../models/Site'
import type { Origin } from '../models/Origin'
import type { A33Overlay } from '../models/A33Overlay'
import { countA33Candidates, viewLeavesA33Bounds } from '../services/mapBounds'
import { Icon } from './Icon'
import './ReferenceMap.css'

const paths = typeof Path2D === 'undefined' ? null :
  Object.fromEntries(Object.entries(cartography).map(([name, value]) => [name, new Path2D(value)]))
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

// ホームは全施設、確認画面は指定された1施設だけを表示する。
export function ReferenceMap({ onPick, selected, hazard, origin, showSites = true }: {
  onPick?: (site: Site) => void, selected?: Site, hazard?: A33Overlay | null, origin?: Origin, showSites?: boolean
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
  const screen = ([x, y]: readonly number[]) => ({ left: ox + x * scale, top: oy + y * scale })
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
    {showSites && (selected ? [selected] : places.sites).map(site => {
      const p = screen(site.xy)
      return p.left > 14 && p.left < w - 14 && p.top > 18 && p.top < h - 24
        ? selected
          ? <span className="map-pin map-pin-selected" role="img" key={site.id} style={p}
              aria-label={'選択した施設 ' + site.name}><Icon name="flag" size={18} /></span>
          : <button className="map-pin" key={site.id} style={p}
              aria-label={site.name + 'の情報'} onClick={() => onPick?.(site)}><Icon name="building" size={16} /></button> : null
    })}
    {origin && <span className="map-origin" role="img" style={screen(origin.xy)}
      aria-label={'出発地点 ' + origin.name}><Icon name="up" size={15} /></span>}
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
