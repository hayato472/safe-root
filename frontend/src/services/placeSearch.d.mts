import type { HistoryEntry } from '../models/SearchHistory'
import type { Origin } from '../models/Origin'
import type { Site } from '../models/Site'

type SearchSite = Pick<Site, 'name' | 'address' | 'id'>
export const TTL_MS: number
export const MAX_RECENT: number
export const STORAGE_KEY: string
export function normalize(text: string): string
export function filterSites<T extends SearchSite>(sites: readonly T[], query: string): T[]
export function sanitizeHistory(raw: unknown, sites: readonly SearchSite[], now?: number): HistoryEntry[]
export function filterOrigins(origins: readonly Origin[], query: string): Origin[]
