export type View = { page: 'home' | 'search' | 'review' | 'origin'; siteId: string | null; originId: string | null; disaster: 'flood' | 'slide'; returnPage: 'home' | 'review' }
export type Action = { type: 'search' | 'origin' | 'home' | 'review' } | { type: 'choose-origin'; id: string } | { type: 'choose-site'; id: string } | { type: 'set-site'; id: string | null } | { type: 'disaster'; value: 'flood' | 'slide' }
export const initialView: Readonly<View>
export function readView(value: unknown, siteIds: Set<string>, originIds: Set<string>): View
export function changeView(view: View, action: Action): View
