/** 判定だけを照会する。HTTP の成功・失敗にかかわらず本文の検証は呼び出し元が行う。 */
export async function postStatus(request, signal) {
  const response = await fetch('/api/dev/route-status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    redirect: 'error',
    mode: 'same-origin',
    body: JSON.stringify(request),
    signal,
  })
  const contentType = response.headers.get('content-type') || ''
  const cacheControl = response.headers.get('cache-control') || ''
  if (!/^application\/json(?:;|$)/i.test(contentType) || !/\bno-store\b/i.test(cacheControl)) return null

  try {
    return { http: response.status, body: await response.json() }
  } catch {
    return null
  }
}
