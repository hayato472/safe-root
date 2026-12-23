import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { changeView, initialView, readView } from '../src/services/navigation.mjs'
import { filterSites, filterOrigins, sanitizeHistory, TTL_MS } from '../src/services/placeSearch.mjs'
import { DATASET, SCHEMA, createStatusController, validateResponse } from '../src/services/route-state.mjs'
import { presentReview } from '../src/services/review-presentation.mjs'
import { postStatus } from '../src/contact/routeStatus.mjs'

const places = JSON.parse(readFileSync(new URL('../src/data/places.json', import.meta.url), 'utf8'))
const site = places.sites[0]
const origin = places.origins[0]
const choice = { origin_id: origin.id, site_id: site.id, event: 'slide' }

test('検索・施設確認・出発地点の遷移。壊れた履歴はホームに戻す', () => {
  const search = changeView(initialView, { type: 'search' })
  const review = changeView(search, { type: 'choose-site', id: site.id })
  const picker = changeView(review, { type: 'origin' })
  const back = changeView(picker, { type: 'choose-origin', id: origin.id })
  assert.deepEqual([search.page, review.page, picker.page, back.page], ['search', 'review', 'origin', 'review'])
  const sites = new Set([site.id])
  const origins = new Set([origin.id])
  assert.deepEqual(readView({ ...back, result: 'old' }, sites, origins), back)
  assert.deepEqual(readView({ ...back, siteId: 'unknown' }, sites, origins), initialView)
  assert.equal(changeView(changeView(initialView, { type: 'origin' }),
    { type: 'choose-origin', id: origin.id }).page, 'home')
})

test('未収録エリアからデータ管理へ進み、出発地点から候補を開ける', () => {
  const search = changeView(initialView, { type: 'search' })
  const unavailable = changeView(search, { type: 'unavailable' })
  assert.equal(unavailable.page, 'unavailable')
  assert.equal(changeView(unavailable, { type: 'data' }).page, 'data')
  assert.equal(changeView(initialView, { type: 'unavailable' }).page, 'home')

  const picker = changeView(initialView, { type: 'nearby' })
  const review = changeView(picker, { type: 'choose-nearby', originId: origin.id, siteId: site.id })
  assert.equal(review.page, 'review')
  assert.equal(review.siteId, site.id)
  assert.equal(review.originId, origin.id)
})

test('編集からナビへ進み、迂回の選択と経由地を維持して到着する', () => {
  const review = changeView(initialView, { type: 'choose-site', id: site.id })
  const editor = changeView(review, { type: 'editor' })
  const draft = changeView(editor, { type: 'waypoints', ids: ['park', 'plaza'] })
  const guidance = changeView(draft, { type: 'start' })
  const atPark = changeView(guidance, { type: 'advance' })
  const detour = changeView(atPark, { type: 'detour' })
  assert.equal(detour.page, 'detour')
  assert.deepEqual(changeView(detour, { type: 'continue', applyDetour: false }), atPark)
  const rerouted = changeView(detour, { type: 'continue', applyDetour: true })
  assert.equal(rerouted.page, 'guidance')
  assert.equal(rerouted.step, 1)
  assert.equal(rerouted.detoured, true)
  assert.deepEqual(rerouted.waypoints, ['park', 'plaza'])

  const next = changeView(rerouted, { type: 'advance' })
  const arrival = changeView(next, { type: 'advance' })
  assert.equal(arrival.page, 'arrival')
  assert.deepEqual(changeView(arrival, { type: 'home' }).waypoints, [])
  assert.deepEqual(readView(arrival, new Set([site.id]), new Set([origin.id])), arrival)
  assert.deepEqual(readView({ ...guidance, waypoints: ['park', 'park'] }, new Set([site.id]), new Set()), initialView)
})

test('施設と同名の出発地点をIDで区別し、重複と24時間経過した履歴を除く', () => {
  assert.equal(places.dataset, DATASET)
  assert.equal(places.sites.length, 13)
  assert.equal(places.origins.length, 19)
  assert.deepEqual(filterSites(places.sites, site.id), [site])
  assert.deepEqual(filterOrigins(places.origins, origin.id), [origin])
  assert.equal(filterOrigins(places.origins, '旭町一丁目').length, 2)
  const now = TTL_MS + 1
  const entries = [now, now - 1, 1].map(at => ({ id: site.id, at }))
  assert.deepEqual(sanitizeHistory(entries, places.sites, now), [entries[0]])
  assert.deepEqual(sanitizeHistory([entries[2]], places.sites, now), [])
})

test('通信先・送信条件を確認し、経路を含む応答や別の照会結果を拒否する', async () => {
  const q = { ...choice, request_id: 'test', dataset: DATASET }
  const body = {
    schema: SCHEMA, dataset: DATASET, request_id: 'test', selection: choice,
    status: 'mapped_avoidance_trial', reason: null, origin_contact: false, destination_contact: false,
    review_only: true, coverage_confirmed: false, opening_status: 'unknown', public_guidance: false, guidance: null,
  }
  const before = globalThis.fetch
  try {
    globalThis.fetch = async (url, init) => {
      assert.equal(url, '/api/dev/route-status')
      assert.equal(init.method, 'POST')
      assert.equal(init.cache, 'no-store')
      assert.deepEqual(JSON.parse(init.body), q)
      return Response.json(body, { headers: { 'Cache-Control': 'no-store' } })
    }
    const reply = await postStatus(q, new AbortController().signal)
    assert.equal(validateResponse(reply, q).status, body.status)
    for (const extra of [{ geometry: [] }, { public_guidance: true }, { request_id: 'old' }]) {
      assert.equal(validateResponse({ http: 200, body: { ...body, ...extra } }, q), null)
    }
    assert.ok(presentReview(body.status).heading)
  } finally {
    globalThis.fetch = before
  }
})

test('照会中に条件を変更したら遅い応答を再表示しない', async () => {
  const states = []
  let finish
  const controller = createStatusController({
    clearRoute() {},
    onState: state => states.push(state.status),
    send: () => new Promise(resolve => { finish = resolve }),
  })
  const pending = controller.run(choice)
  await Promise.resolve()
  controller.reset()
  finish(null)
  await pending
  assert.deepEqual(states, ['pending', 'reset'])
  controller.dispose()
})
