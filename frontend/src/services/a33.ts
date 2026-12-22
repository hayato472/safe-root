import { DATASET } from './route-state.mjs'

export type A33Polygon = { zone: 1 | 2, rings: number[][][] }
export type A33Overlay = { bounds: number[], polygons: A33Polygon[] }
const BODY_SHA = 'c8bcaa75d0fa8affa6caa9ce29653ea4dc0c59da6c45f653b21a1372485ca79d'
const SOURCE_SHA = '0911c7b9e9ca5fc908241c07d95e1c1760d4e46ae979b81cf267e83c30c9f5d6'
const AREA_SHA = '108f3bf47c2de995a92ea2513f46339e0269fc1a60a6b685aaad8a70310ab388'
const keysAre = (v: unknown, keys: string[]): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v) &&
  Object.keys(v).length === keys.length && keys.every(key => Object.hasOwn(v, key))

// 外接矩形による保守的な候補数。0件なら表示範囲にその区域の図形はない。
export function countA33Candidates(boxes: readonly number[][], view: readonly number[]) {
  return boxes.filter(box => box[0] <= view[2] && box[2] >= view[0] &&
    box[1] <= view[3] && box[3] >= view[1]).length
}
export function viewLeavesA33Bounds(view: readonly number[], bounds: readonly number[]) {
  return view[0] < bounds[0] || view[1] < bounds[1] || view[2] > bounds[2] || view[3] > bounds[3]
}

export async function loadA33(signal: AbortSignal): Promise<A33Overlay> {
  const response = await fetch('/dev-data/a33', {
    signal, cache: 'no-store', redirect: 'error', mode: 'same-origin',
  })
  if (response.status !== 200 ||
      !/^application\/json(?:;|$)/i.test(response.headers.get('content-type') || '') ||
      !/\bno-store\b/i.test(response.headers.get('cache-control') || '')) throw new Error('HTTP')
  const declared = Number(response.headers.get('content-length') || 0)
  if (declared > 800000) throw new Error('size')
  const bytes = await response.arrayBuffer()
  if (bytes.byteLength > 800000) throw new Error('size')
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
    byte => byte.toString(16).padStart(2, '0')).join('')
  signal.throwIfAborted()
  if (digest !== BODY_SHA) throw new Error('digest')
  const data: unknown = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes))
  if (!keysAre(data, ['schema','dataset','source_sha256','area_sha256','source','metadata_as_of',
      'phenomenon','bounds','counts','polygons']) ||
      data.schema !== 'safe-root.a33-overlay.v1' || data.dataset !== DATASET ||
      data.source_sha256 !== SOURCE_SHA || data.area_sha256 !== AREA_SHA ||
      data.source !== 'A33-25_14Polygon' || data.metadata_as_of !== '2025-06-30' ||
      data.phenomenon !== 1 || !Array.isArray(data.bounds) || data.bounds.length !== 4 ||
      !data.bounds.every((n: unknown) => typeof n === 'number' && Number.isFinite(n)) ||
      Math.abs(data.bounds[0]) > 1e-6 || Math.abs(data.bounds[1]) > 1e-6 ||
      Math.abs(data.bounds[2] - (139.417 - 139.338) * 90750) > 1e-6 ||
      Math.abs(data.bounds[3] - (35.475 - 35.415) * 110955) > 1e-6 ||
      !keysAre(data.counts, ['warning','special']) ||
      data.counts.warning !== 215 || data.counts.special !== 175 ||
      !Array.isArray(data.polygons) || data.polygons.length !== 390) throw new Error('schema')
  const counts = { 1: 0, 2: 0 }
  const polygons: A33Polygon[] = []
  for (const polygon of data.polygons) {
    if (!keysAre(polygon, ['zone','rings']) || (polygon.zone !== 1 && polygon.zone !== 2) ||
        !Array.isArray(polygon.rings) || polygon.rings.length === 0) throw new Error('polygon')
    const rings: number[][][] = []
    for (const ring of polygon.rings) {
      if (!Array.isArray(ring) || ring.length < 4 || ring.length > 100000) throw new Error('ring')
      const points: number[][] = []
      for (const point of ring) {
        if (!Array.isArray(point) || point.length !== 2 ||
            !point.every((n: unknown) => typeof n === 'number' && Number.isFinite(n)) ||
            point[0] < -0.01 || point[0] > data.bounds[2] + 0.01 ||
            point[1] < -0.01 || point[1] > data.bounds[3] + 0.01) throw new Error('coordinate')
        points.push([point[0], point[1]])
      }
      if (points[0][0] !== points.at(-1)?.[0] || points[0][1] !== points.at(-1)?.[1]) throw new Error('ring')
      rings.push(points)
    }
    counts[polygon.zone]++
    polygons.push({zone: polygon.zone, rings})
  }
  if (counts[1] !== 215 || counts[2] !== 175) throw new Error('count')
  signal.throwIfAborted()
  return { bounds: [...data.bounds] as number[], polygons }
}
