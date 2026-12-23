export const TTL_MS = 24 * 60 * 60 * 1000
export const MAX_RECENT = 8
export const STORAGE_KEY = 'safe-root:site-history:step8-5c059b8e701e61b7'

// 読み仮名フィールドには既知の誤りがあるため使用しない。
export function normalize(text) {
  return text.normalize('NFKC').toLowerCase()
    .replace(/[ァ-ヶ]/gu, c => String.fromCharCode(c.charCodeAt(0) - 96))
    .replace(/[‐‑‒–—―−]/gu, '-')
}
export function filterSites(sites, query) {
  const words = normalize(query).trim().split(/\s+/u).filter(Boolean)
  return sites.filter(site => {
    const values = [site.name, site.address, site.id].map(normalize)
    return words.every(word => values.some(value => value.includes(word)))
  })
}
export function sanitizeHistory(raw, sites, now = Date.now()) {
  if (!Array.isArray(raw)) return []
  const ids = new Set(sites.map(site => site.id))
  const unique = new Map()
  for (const item of raw) {
    if (!item || typeof item.id !== 'string' || !ids.has(item.id) ||
        !Number.isSafeInteger(item.at) || item.at > now || now - item.at >= TTL_MS) continue
    unique.set(item.id, Math.max(unique.get(item.id) ?? 0, item.at))
  }
  return [...unique].map(([id, at]) => ({ id, at }))
    .sort((a, b) => b.at - a.at).slice(0, MAX_RECENT)
}

export function filterOrigins(origins, query) {
  const words = normalize(query).trim().split(/\s+/u).filter(Boolean)
  return origins.filter(item =>
    words.every(word => [item.name, item.id].some(field => normalize(field).includes(word))))
}
