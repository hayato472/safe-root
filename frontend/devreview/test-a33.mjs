// 検査用の実データは一時ファイルから読み、出力や配布物には含めない。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
const { loadA33 } = await import(pathToFileURL(resolve('src/contact/landslide.ts')).href)
const { countA33Candidates, viewLeavesA33Bounds } = await import(pathToFileURL(resolve('src/services/mapBounds.ts')).href)
const bytes = readFileSync(process.argv[2])
const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
const response = (body, status = 200, h = headers) => new Response(body, { status, headers: h })
let requests = 0
globalThis.fetch = async (url, init) => {
  requests++
  assert.equal(url, '/dev-data/a33')
  assert.equal(init.cache, 'no-store')
  assert.equal(init.mode, 'same-origin')
  assert.equal(init.redirect, 'error')
  return response(bytes)
}
const data = await loadA33(new AbortController().signal)
assert.equal(requests, 1)
assert.equal(data.polygons.length, 390)
assert.equal(data.polygons.filter(p => p.zone === 1).length, 215)
assert.equal(data.polygons.filter(p => p.zone === 2).length, 175)
assert.equal(countA33Candidates([[0,0,5,5],[10,10,20,20]],[6,6,9,9]), 0)
assert.equal(countA33Candidates([[0,0,5,5],[10,10,20,20]],[5,5,10,10]), 2)
assert.equal(viewLeavesA33Bounds([0,0,10,10],[0,0,10,10]), false)
assert.equal(viewLeavesA33Bounds([-1,0,10,10],[0,0,10,10]), true)
const mutated = Buffer.from(bytes); mutated[mutated.length - 2] ^= 1
for (const fn of [
  () => response(mutated),
  () => response(bytes, 503),
  () => response(bytes, 200, {'Content-Type':'application/json','Cache-Control':'max-age=30'}),
  () => response(bytes, 200, {'Content-Type':'text/html','Cache-Control':'no-store'}),
  () => response(Buffer.alloc(800001), 200),
]) {
  globalThis.fetch = async () => fn()
  await assert.rejects(loadA33(new AbortController().signal))
}
const aborted = new AbortController(); aborted.abort()
globalThis.fetch = async () => response(bytes)
await assert.rejects(loadA33(aborted.signal))
console.log('PASS 受信検証・区域区分・範囲候補・破損・失敗・中断')
