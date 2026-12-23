// 履歴には公開済みの地点 ID と選択条件だけを保存し、照会結果は保存しない。
export const initialView = Object.freeze({ page: 'home', siteId: null, originId: null, disaster: 'flood', returnPage: 'home' })

export function readView(value, siteIds, originIds) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ...initialView }
  const { page, siteId, originId, disaster, returnPage } = value
  if (!['home', 'search', 'review', 'origin'].includes(page) ||
      !(siteId === null || (typeof siteId === 'string' && siteIds.has(siteId))) ||
      !(originId === null || (typeof originId === 'string' && originIds.has(originId))) ||
      !['flood', 'slide'].includes(disaster) || !['home', 'review'].includes(returnPage) ||
      (page === 'review' && siteId === null) || (returnPage === 'review' && siteId === null)) {
    return { ...initialView }
  }
  return { page, siteId, originId, disaster, returnPage }
}

export function changeView(view, action) {
  switch (action.type) {
    case 'search': return { ...view, page: 'search', returnPage: 'home' }
    case 'origin': return { ...view, page: 'origin', returnPage: view.page === 'review' ? 'review' : 'home' }
    case 'choose-origin': return { ...view, page: view.returnPage, originId: action.id, returnPage: 'home' }
    case 'choose-site': return { ...view, page: 'review', siteId: action.id, returnPage: 'home' }
    case 'set-site': return { ...view, siteId: action.id, returnPage: 'home' }
    case 'disaster': return { ...view, disaster: action.value }
    case 'home': return { ...view, page: 'home', returnPage: 'home' }
    case 'review': return view.siteId ? { ...view, page: 'review', returnPage: 'home' } : view
    default: return view
  }
}
