import { postStatus } from '../contact/routeStatus.mjs'

/** 開発検査用。外部データをHTMLとして挿入しない。React側は onState に画面リセット処理を渡す。 */
export const DATASET = "step8-5c059b8e701e61b7";
export const SCHEMA = "safe-root.route-status.v1";
export const labels = Object.freeze({
  idle: "地点と災害種別を選んでください。",
  pending: "指定された条件を確認しています。",
  origin_zone_contact: "出発側が想定区域に重なるため、区域を避ける経路を提示できません。",
  destination_zone_contact: "到着側が想定区域に重なるため、区域を避ける経路を提示できません。",
  mapped_avoidance_trial: "収録区域への接触を避けた試算があります。通行可否と開設状況は未確認です。",
  no_departure_edge: "条件に合う出発区間がありません。",
  excluded_edges_block_route: "指定の区間を除外すると到達できません。",
  network_disconnected: "今回の道路網と閉鎖条件では到達できません。",
  origin_unverified: "出発位置と道路の接続が未確定です。",
  site_not_eligible: "選択した施設は、この災害の試験対象に含まれていません。",
  no_eligible_site: "この災害に対応する施設の記録がありません。",
  unknown_event: "この災害種別は対象外です。",
  unknown_site: "指定された施設は今回の一覧にありません。",
  unknown_origin: "指定された起点は今回の一覧にありません。",
  version_mismatch: "資料の版が一致しません。表示を取り消しました。",
  data_unavailable: "検査データを照合できません。",
  invalid_request: "指定された条件を読み取れません。",
  internal_error: "判定処理に失敗しました。",
  timeout: "応答が時間内に届きませんでした。",
  network_error: "通信に失敗しました。",
  invalid_response: "応答の内容を照合できません。",
  offline: "接続が切れたため、判定を取り消しました。",
  reset: "条件が変わったため、前の判定を取り消しました。"
});

const expectedHttp = {
  origin_zone_contact: 200, destination_zone_contact: 200, no_departure_edge: 200,
  mapped_avoidance_trial: 200, excluded_edges_block_route: 200, network_disconnected: 200,
  origin_unverified: 200, site_not_eligible: 200, no_eligible_site: 200,
  unknown_site: 404, unknown_origin: 404, version_mismatch: 409, unknown_event: 422,
  data_unavailable: 503, internal_error: 500,
}

const pairStates = new Set([
  'origin_zone_contact', 'destination_zone_contact', 'mapped_avoidance_trial',
  'no_departure_edge', 'excluded_edges_block_route', 'network_disconnected',
])
const fields = [
  'schema', 'dataset', 'request_id', 'selection', 'status', 'reason', 'origin_contact',
  'destination_contact', 'review_only', 'coverage_confirmed', 'opening_status', 'public_guidance', 'guidance',
]
const selectionKeys = ['origin_id', 'event', 'site_id']

function keysAre(value, keys) {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))
}

function matchesRequest(body, request) {
  if (body.request_id !== request.request_id || !keysAre(body.selection, selectionKeys)) return false
  if (!selectionKeys.every(key => body.selection[key] === request[key])) return false
  if (typeof body.dataset !== 'string') return false
  return body.status === 'version_mismatch' || (body.dataset === DATASET && body.dataset === request.dataset)
}

function contactsMatchStatus(body, event) {
  const { status, origin_contact: start, destination_contact: end } = body
  if (!pairStates.has(status)) return start === null && end === null
  if (!['flood', 'slide'].includes(event) || typeof start !== 'boolean' || typeof end !== 'boolean') return false
  // 両方に重なった場合は出発側を優先する。バックエンドの route_service.py と同じ規則。
  return start === (status === 'origin_zone_contact') &&
    (!start && end) === (status === 'destination_zone_contact')
}

/** 検査済みの項目を選び直して返す。経路・座標など想定外の項目があれば全体を拒否する。 */
export function validateResponse(envelope, request) {
  const body = envelope?.body
  if (!keysAre(body, fields) || body.schema !== SCHEMA || body.review_only !== true ||
      body.public_guidance !== false || body.guidance !== null || body.coverage_confirmed !== false ||
      body.opening_status !== 'unknown') return null

  const { status, reason, origin_contact, destination_contact } = body
  if (typeof status !== 'string' || !Object.hasOwn(expectedHttp, status) ||
      expectedHttp[status] !== envelope.http || !matchesRequest(body, request)) return null
  if (status === 'origin_unverified') {
    if (!['road_conflict', 'graph_gap', 'station_trial_only'].includes(reason)) return null
  } else if (reason !== null) return null

  if (!contactsMatchStatus(body, request.event)) return null
  return Object.freeze({ status, origin_contact, destination_contact, reason })
}

/** 新しい照会、条件変更、画面離脱のいずれでも前の応答を破棄する。 */
export function createStatusController({ send = postStatus, clearRoute, onState, timeoutMs = 8000 }) {
  if (typeof clearRoute !== 'function' || typeof onState !== 'function' ||
      !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120000) {
    throw new TypeError('画面リセット処理または待ち時間が不正です')
  }
  const nonce = Array.from(globalThis.crypto.getRandomValues(new Uint8Array(12)),
    byte => byte.toString(16).padStart(2, '0')).join('')
  let serial = 0
  let active = null
  let disposed = false

  function emit(status, details = null) {
    const both = details?.origin_contact && details?.destination_contact
    const text = labels[status] + (both ? ' 到着側も区域に重なります。' : '')
    onState(Object.freeze({ status, text, details, guidance: null, public_guidance: false }))
  }

  function invalidate() {
    const previous = active
    active = null
    if (previous) {
      clearTimeout(previous.timer)
      previous.finish({ kind: 'cancelled' })
      previous.abort.abort()
    }
    clearRoute()
  }

  function reset(reason = 'reset') {
    if (disposed) return
    invalidate()
    emit(['idle', 'reset', 'offline'].includes(reason) ? reason : 'reset')
  }

  async function run(choice) {
    if (disposed) return
    invalidate()
    if (!keysAre(choice, selectionKeys) ||
        !selectionKeys.every(key => typeof choice[key] === 'string' && choice[key].length > 0)) {
      emit('invalid_request')
      return
    }
    const request = Object.freeze({
      origin_id: choice.origin_id, event: choice.event, site_id: choice.site_id,
      dataset: DATASET, request_id: nonce + '-' + (++serial),
    })

    // 通信の終了と、中断またはタイムアウトのいずれか早い方を待つ。
    const operation = { abort: new AbortController(), deadline: Date.now() + timeoutMs }
    const stop = new Promise(resolve => { operation.finish = resolve })
    active = operation
    operation.timer = setTimeout(() => operation.finish({ kind: 'timeout' }), timeoutMs)
    emit('pending')
    const response = Promise.resolve()
      .then(() => operation === active ? send(request, operation.abort.signal) : null)
      .then(value => ({ kind: 'reply', value }), () => ({ kind: 'network_error' }))
    const winner = await Promise.race([response, stop])

    if (disposed || active !== operation) return
    clearTimeout(operation.timer)
    active = null
    if (winner.kind === 'timeout' || Date.now() >= operation.deadline) {
      operation.abort.abort()
      emit('timeout')
      return
    }
    if (winner.kind === 'network_error') {
      emit('network_error')
      return
    }
    const data = validateResponse(winner.value, request)
    if (!data) {
      const received = winner.value?.body
      const wrongVersion = received?.request_id === request.request_id &&
        typeof received.dataset === 'string' && received.dataset !== request.dataset
      emit(wrongVersion ? 'version_mismatch' : 'invalid_response')
      return
    }
    emit(data.status, data)
  }

  function dispose() {
    if (disposed) return
    disposed = true
    invalidate()
  }
  return Object.freeze({ run, reset, dispose })
}
