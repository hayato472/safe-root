import { useEffect, useState } from 'react'
import { HomeScreen } from './pages/HomeScreen'
import { SearchScreen } from './pages/SearchScreen'
import { ReviewScreen } from './pages/ReviewScreen'
import { OriginScreen } from './pages/OriginScreen'
import places from './data/places.json'
import { changeView, initialView, readView } from './history-model.mjs'
import type { Action, View } from './history-model.mjs'
import './App.css'

const siteIds = new Set(places.sites.map(item => item.id))
const originIds = new Set(places.origins.map(item => item.id))
const hashFor = (page: View['page']) => page === 'home' ? '' : `#${page}`

export default function App() {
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

  if (view.page === 'search') return <SearchScreen onBack={() => history.back()}
    onSelect={item => navigate({ type: 'choose-site', id: item.id }, 'push')} />
  if (view.page === 'origin') return <OriginScreen selected={origin} onBack={() => history.back()}
    onSelect={item => navigate({ type: 'choose-origin', id: item.id }, 'replace')} />
  if (view.page === 'review' && site) return <ReviewScreen
    key={`${site.id}|${origin?.id ?? ''}|${view.disaster}|${historyEpoch}`}
    site={site} disaster={view.disaster} origin={origin}
    onOrigin={() => navigate({ type: 'origin' }, 'push')}
    onDisaster={value => navigate({ type: 'disaster', value }, 'replace')}
    onSearch={() => navigate({ type: 'search' }, 'push')}
    onHome={() => navigate({ type: 'home' }, 'push')} />
  return <HomeScreen site={site} setSite={item => navigate({ type: 'set-site', id: item?.id ?? null }, 'replace')}
    onSearch={() => navigate({ type: 'search' }, 'push')}
    onReview={() => navigate({ type: 'review' }, 'push')}
    origin={origin} onOrigin={() => navigate({ type: 'origin' }, 'push')} />
}
