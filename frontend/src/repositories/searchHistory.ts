import { places } from '../data/places'
import type { HistoryEntry, HistoryState } from '../models/SearchHistory'
import { sanitizeHistory, STORAGE_KEY } from '../services/placeSearch.mjs'

// ブラウザの保存が使えない場合はこのタブのメモリにだけ残す。
let temporaryEntries: HistoryEntry[] | null = null

export function saveHistory(entries: HistoryEntry[]): HistoryState {
  try {
    if (entries.length) localStorage.setItem(STORAGE_KEY, JSON.stringify(entries))
    else localStorage.removeItem(STORAGE_KEY)
    temporaryEntries = null
    return { entries, temporary: false }
  } catch {
    temporaryEntries = entries
    return { entries, temporary: true }
  }
}

export function readHistory(): HistoryState {
  if (temporaryEntries !== null) {
    temporaryEntries = sanitizeHistory(temporaryEntries, places.sites)
    return { entries: temporaryEntries, temporary: true }
  }
  let raw: string | null
  try { raw = localStorage.getItem(STORAGE_KEY) }
  catch { return { entries: [], temporary: true } }
  if (raw === null) return { entries: [], temporary: false }
  let entries: HistoryEntry[]
  try { entries = sanitizeHistory(JSON.parse(raw), places.sites) }
  catch { entries = [] }
  return JSON.stringify(entries) === raw ? { entries, temporary: false } : saveHistory(entries)
}

export function recordSite(id: string) {
  const entries = sanitizeHistory([{ id, at: Date.now() }, ...readHistory().entries], places.sites)
  saveHistory(entries)
}
