/** 実際の統合層の応答を入力に、照会モジュールの受信処理を検査する。ネットワークは使わない。 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { loadOptions } from './ui/options.mjs'
import { createStatusController } from './ui/route-state.mjs'

const {options, packets} = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const response = (body, status=200, cache='no-store') => new Response(JSON.stringify(body),
  {status, headers:{'content-type':'application/json','cache-control':cache}})
const client = new AbortController()
globalThis.fetch = async (url, init) => {
  assert.equal(url, '/api/dev/route-options')
  assert.equal(init.cache, 'no-store')
  return response(options)
}
const table = await loadOptions(client.signal)
assert.deepEqual(table.origins,options.origins)
assert.deepEqual(table.sites,options.sites)
const rename = {...options.origins,'node/4834457807':'X'}
for (const faulty of [{origins:rename},{sites:{}},{events:['slide']},{dataset:'old'},
                      {guidance:{}},{public_guidance:true},{review_only:false},
                      {coverage_confirmed:true},{opening_status:'open'},{extra:true}]) {
  globalThis.fetch = async () => response({...options,...faulty})
  await assert.rejects(loadOptions(client.signal))
}
globalThis.fetch = async () => response(options,200,'max-age=1')
await assert.rejects(loadOptions(client.signal))

let active, latest, shown, cleared = 0
const ids = new Set()
const controller = createStatusController({
  clearRoute: () => { latest = null; cleared++ },
  onState: value => {
    assert.equal(value.guidance,null)
    assert.equal(value.public_guidance,false)
    if (value.status === 'pending') assert.equal(latest,null)
    latest = value
  }
})
globalThis.fetch = async (url, init) => {
  assert.equal(url, '/api/dev/route-status')
  assert.equal(init.method,'POST')
  assert.equal(init.cache,'no-store')
  assert.equal(init.redirect,'error')
  const q = JSON.parse(init.body)
  assert(!ids.has(q.request_id))
  ids.add(q.request_id)
  assert.deepEqual({...q,request_id:active.request.request_id},active.request)
  // 要求ごとに作り直される ID だけを置換。他の項目には統合層の実応答を用いる。
  return response({...active.body,request_id:q.request_id},active.http)
}
for (const packet of packets) {
  active = packet
  await controller.run(packet.body.selection)
  shown = latest.details
  assert.equal(latest.status,packet.body.status)
  for (const key of ['origin_contact','destination_contact','reason']) {
    assert.equal(shown[key],packet.body[key])
  }
}
assert.equal(ids.size,494)
assert.equal(cleared,494)
globalThis.fetch = async () => {throw new Error('disconnected')}
await controller.run(active.body.selection)
assert.equal(latest.status,'network_error')
assert.equal(latest.details,null)
controller.reset('offline')
assert.equal(latest.status,'offline')
assert.equal(latest.details,null)
controller.dispose()
console.log('STEP 9 JS OK　地点名・ID・全494応答・異常な一覧・通信失敗')
