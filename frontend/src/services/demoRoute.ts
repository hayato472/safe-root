import type { WaypointId } from '../models/Navigation'

type Point = readonly [number, number]

export const start: Point = [58, 232]
export const finish: Point = [346, 55]
export const stops: Record<WaypointId, { name: string, point: Point }> = {
  park: { name: 'ひだまり公園', point: [127, 191] },
  crossing: { name: '中央交差点', point: [205, 155] },
  plaza: { name: 'さくら広場', point: [278, 104] },
}

function appendLeg(points: Point[], from: Point, to: Point) {
  const middle = Math.round((from[0] + to[0]) / 2)
  points.push([middle, from[1]], [middle, to[1]], to)
}

export function demoRoute(waypoints: readonly WaypointId[], detoured: boolean, step = 0) {
  const targets = [...waypoints.map(id => stops[id].point), finish]
  const points = [start]
  let meters = 0
  let remaining = 0
  let caution: Point[] = []
  targets.forEach((target, index) => {
    const from = points[points.length - 1]
    const leg = [from]
    if (index === targets.length - 1) {
      if (detoured) {
        leg.push([from[0], 144], [368, 144], [368, target[1]], target)
      } else {
        appendLeg(leg, from, target)
        caution = leg.slice(1, 3)
      }
    } else {
      appendLeg(leg, from, target)
    }
    const length = leg.slice(1).reduce((sum, [x, y], i) =>
      sum + Math.abs(x - leg[i][0]) + Math.abs(y - leg[i][1]), 0) * 2
    meters += length
    if (index >= step) remaining += length
    points.push(...leg.slice(1))
  })
  const cautionMeters = caution.length ? Math.abs(caution[0][1] - caution[1][1]) * 2 : 0
  return { points, caution, cautionMeters, meters, remaining, minutes: Math.max(1, Math.ceil(meters / 70)) }
}
