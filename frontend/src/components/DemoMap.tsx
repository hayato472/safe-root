import { useLayoutEffect, useRef } from 'react'
import type { WaypointId } from '../models/Navigation'
import { demoRoute, finish, start, stops } from '../services/demoRoute'
import './DemoMap.css'

type Point = readonly [number, number]

export function DemoMap({ waypoints, detoured, step = 0, compare = false }: {
  waypoints: readonly WaypointId[]
  detoured: boolean
  step?: number
  compare?: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    ctx.setTransform(2, 0, 0, 2, 0, 0)
    ctx.fillStyle = '#ecf0eb'
    ctx.fillRect(0, 0, 400, 280)
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'

    function trace(points: readonly Point[], color: string, width: number) {
      if (!ctx || !points.length) return
      ctx.beginPath()
      points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y))
      ctx.strokeStyle = color
      ctx.lineWidth = width
      ctx.stroke()
    }

    ctx.fillStyle = '#d7e9d2'
    ctx.fillRect(20, 40, 110, 53)
    ctx.fillRect(257, 162, 70, 60)
    ctx.fillRect(121, 184, 54, 32)
    trace([[-15, 125], [38, 135], [87, 114], [136, 105], [200, 111], [254, 76], [296, 10], [317, -16]], '#c4e5f3', 21)
    for (let x = -95; x < 400; x += 43) trace([[x, 0], [x + 108, 280]], '#fff', 5)
    for (let y = -30; y < 330; y += 39) trace([[0, y + 27], [400, y - 31]], '#fff', 5)
    const mainRoad: Point[] = [[0, 246], [131, 207], [222, 184], [306, 134], [400, 92]]
    trace(mainRoad, '#d8d0b7', 13)
    trace(mainRoad, '#fff5d9', 10)

    const route = demoRoute(waypoints, detoured)
    if (compare) {
      const current = demoRoute(waypoints, false)
      trace(current.points, '#fff', 10)
      ctx.setLineDash([5, 5])
      trace(current.points, '#ab453e', 6)
      ctx.setLineDash([])
    }
    trace(route.points, '#fff', 11)
    trace(route.points, '#00875a', 7)
    trace(route.caution, '#d9710e', 7)

    function marker([x, y]: Point, color: string, label: string, textColor = '#fff') {
      if (!ctx) return
      ctx.beginPath()
      ctx.arc(x, y, 11, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.fillStyle = textColor
      ctx.font = 'bold 12px system-ui'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(label, x, y + 1)
    }
    const position = step === 0 ? start : step > waypoints.length ? finish : stops[waypoints[step - 1]].point
    waypoints.forEach((id, index) => marker(stops[id].point, '#ffd54d', String(index + 1), '#5b4100'))
    marker(finish, '#c43238', '⚑')
    if (position !== finish) marker(position, '#1269c6', '↑')
  }, [compare, detoured, step, waypoints])

  return <figure className="demo-map">
    <div className="demo-map-art">
      <canvas ref={canvas} width={800} height={560} role="img"
        aria-label={compare ? '現在ルートと迂回ルートを重ねたデモ地図' : '出発地点・経由地・目的地を示すデモ地図'} />
      <span>デモ地図</span>
    </div>
    <figcaption>
      <span><i className="demo-green" />{compare ? '迂回ルート' : 'デモ経路'}</span>
      {compare && <span><i className="demo-red" />現在ルート</span>}
      {!compare && !detoured && <span><i className="demo-orange" />注意区間</span>}
      {waypoints.length > 0 && <span><i className="demo-yellow" />経由地</span>}
    </figcaption>
  </figure>
}
