import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { places } from '../data/places'
import type { Action, View } from '../models/Navigation'
import type { Origin } from '../models/Origin'
import type { Site } from '../models/Site'
import { changeView, initialView, readView } from '../services/navigation.mjs'

interface Navigation {
  view: View
  site: Site | null
  origin: Origin | null
  historyEpoch: number
  navigate: (action: Action, mode: 'push' | 'replace') => void
}

const NavigationContext = createContext<Navigation | null>(null)

export function useNavigation() {
  const navigation = useContext(NavigationContext)
  if (!navigation) throw new Error('NavigationProvider が必要です')
  return navigation
}

const siteIds = new Set(places.sites.map(item => item.id))
const originIds = new Set(places.origins.map(item => item.id))
const hashFor = (page: View['page']) => page === 'home' ? '' : `#${page}`

export function NavigationProvider({ children }: { children: ReactNode }) {
  const [view, setView] = useState<View>(() => ({ ...initialView }))
  // 履歴を移動したら、同じ条件の画面でも以前の照会結果を復元しない。
  const [historyEpoch, setHistoryEpoch] = useState(0)
  const site = places.sites.find(item => item.id === view.siteId) ?? null
  const origin = places.origins.find(item => item.id === view.originId) ?? null

  useEffect(() => {
    history.replaceState({ ...history.state, safeRoot: { ...initialView } }, '', location.pathname + location.search)
    const onPop = (event: PopStateEvent) => {
      setView(readView(event.state?.safeRoot, siteIds, originIds))
      setHistoryEpoch(value => value + 1)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  function navigate(action: Action, mode: 'push' | 'replace') {
    const next = readView(changeView(view, action), siteIds, originIds)
    const url = location.pathname + location.search + hashFor(next.page)
    const state = { ...history.state, safeRoot: next }
    if (mode === 'push') history.pushState(state, '', url)
    else history.replaceState(state, '', url)
    setView(next)
  }

  return <NavigationContext.Provider value={{ view, site, origin, historyEpoch, navigate }}>
    {children}
  </NavigationContext.Provider>
}
