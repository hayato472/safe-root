import type { Action, View, WaypointId } from '../models/Navigation'

export const waypointIds: readonly WaypointId[]
export const initialView: Readonly<View>
export function readView(value: unknown, siteIds: Set<string>, originIds: Set<string>): View
export function changeView(view: View, action: Action): View
