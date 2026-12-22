export type SearchSite = { id: string, name: string, address: string }
export type HistoryEntry = { id: string, at: number }
export const TTL_MS: number
export const MAX_RECENT: number
export const STORAGE_KEY: string
export function normalize(text: string): string
export function filterSites<T extends SearchSite>(sites: readonly T[], query: string): T[]
export function sanitizeHistory(raw: unknown, sites: readonly SearchSite[], now?: number): HistoryEntry[]
