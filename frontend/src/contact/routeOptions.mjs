import { DATASET } from '../services/route-state.mjs'

// STEP 8.5 の正規の ID と名称の組。辞書の並び順だけが変わっても照合する。
const fingerprint = '7b9e50fe928af66f893a81aa279ff33b5c4873842804428a500893a981caced0'
const fields = ['schema','dataset','origins','sites','events','review_only',
  'public_guidance','coverage_confirmed','opening_status','guidance']
function sorted(record, count) {
  if (!record || typeof record !== 'object' || Array.isArray(record) ||
      Object.keys(record).length !== count ||
      Object.values(record).some(v => typeof v !== 'string')) throw new Error('invalid options')
  return Object.fromEntries(Object.keys(record).sort().map(k => [k, record[k]]))
}
export async function loadOptions(signal) {
  const response = await fetch('/api/dev/route-options', {
    signal, cache:'no-store', redirect:'error', mode:'same-origin'
  })
  if (response.status !== 200 ||
      !/^application\/json(?:;|$)/i.test(response.headers.get('content-type') || '') ||
      !/\bno-store\b/i.test(response.headers.get('cache-control') || '')) throw new Error('HTTP')
  const b = await response.json()
  if (!b || Object.keys(b).length !== fields.length || !fields.every(k => Object.hasOwn(b,k)) ||
      b.schema !== 'safe-root.route-options.v1' || b.dataset !== DATASET ||
      b.review_only !== true || b.public_guidance !== false || b.guidance !== null ||
      b.coverage_confirmed !== false || b.opening_status !== 'unknown' ||
      JSON.stringify(b.events) !== '["flood","slide"]') throw new Error('contract')
  const record = {origins: sorted(b.origins,19), sites: sorted(b.sites,13)}
  const bytes = new TextEncoder().encode(JSON.stringify(record))
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  if (Array.from(hash, n => n.toString(16).padStart(2,'0')).join('') !== fingerprint)
    throw new Error('labels')
  signal.throwIfAborted()
  return record
}
