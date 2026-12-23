export const waypointIds = Object.freeze(['park', 'crossing', 'plaza'])

const pages = ['home', 'search', 'review', 'origin', 'unavailable', 'editor', 'guidance', 'detour', 'arrival', 'data']
const sitePages = ['review', 'editor', 'guidance', 'detour', 'arrival']
const initialRoute = Object.freeze({ waypoints: Object.freeze([]), detoured: false, step: 0 })

export const initialView = Object.freeze({
  page: 'home', siteId: null, originId: null, disaster: 'flood', returnPage: 'home', ...initialRoute,
})

export function readView(value, siteIds, originIds) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ...initialView }
  const { page, siteId, originId, disaster, returnPage } = value
  const { waypoints = [], detoured = false, step = 0 } = value
  if (!pages.includes(page) ||
      !(siteId === null || (typeof siteId === 'string' && siteIds.has(siteId))) ||
      !(originId === null || (typeof originId === 'string' && originIds.has(originId))) ||
      !['flood', 'slide'].includes(disaster) || !['home', 'review', 'nearby'].includes(returnPage) ||
      (returnPage === 'nearby' && page !== 'origin') ||
      ((sitePages.includes(page) || returnPage === 'review') && siteId === null) ||
      !Array.isArray(waypoints) || waypoints.length > waypointIds.length ||
      !waypoints.every(id => waypointIds.includes(id)) || new Set(waypoints).size !== waypoints.length ||
      typeof detoured !== 'boolean' || !Number.isInteger(step) || step < 0 || step > waypoints.length + 1) {
    return { ...initialView }
  }
  return { page, siteId, originId, disaster, returnPage, waypoints: [...waypoints], detoured, step }
}

export function changeView(view, action) {
  switch (action.type) {
    case 'search': return { ...view, page: 'search', returnPage: 'home' }
    case 'unavailable': return view.page === 'search' ? { ...view, page: 'unavailable' } : view
    case 'data': return { ...view, page: 'data', returnPage: 'home' }
    case 'origin': return { ...view, page: 'origin', returnPage: view.page === 'review' ? 'review' : 'home' }
    case 'nearby': return { ...view, page: 'origin', returnPage: 'nearby' }
    case 'choose-origin': return { ...view, page: view.returnPage === 'review' ? 'review' : 'home', originId: action.id, returnPage: 'home' }
    case 'choose-nearby': return view.returnPage === 'nearby' ?
      { ...view, ...initialRoute, page: 'review', originId: action.originId, siteId: action.siteId, returnPage: 'home' } : view
    case 'choose-site': return { ...view, ...initialRoute, page: 'review', siteId: action.id, returnPage: 'home' }
    case 'set-site': return { ...view, siteId: action.id, returnPage: 'home' }
    case 'disaster': return { ...view, disaster: action.value }
    case 'home': return { ...view, ...initialRoute, page: 'home', returnPage: 'home' }
    case 'review': return view.siteId ? { ...view, page: 'review', returnPage: 'home' } : view
    case 'editor': return view.page === 'review' ? { ...view, ...initialRoute, page: 'editor' } : view
    case 'waypoints': return view.page === 'editor' ? { ...view, waypoints: action.ids } : view
    case 'start': return view.page === 'editor' ? { ...view, page: 'guidance', step: 0 } : view
    case 'detour': return view.page === 'guidance' && !view.detoured ? { ...view, page: 'detour' } : view
    case 'continue': return view.page === 'detour' ? { ...view, page: 'guidance', detoured: action.applyDetour } : view
    case 'advance': {
      if (view.page !== 'guidance') return view
      const step = view.step + 1
      return { ...view, step, page: step > view.waypoints.length ? 'arrival' : 'guidance' }
    }
    default: return view
  }
}
