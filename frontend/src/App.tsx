import { useEffect, useState } from 'react'
import { HomeScreen } from './pages/HomeScreen'
import type { Site } from './pages/HomeScreen'
import { SearchScreen } from './pages/SearchScreen'
import { ReviewScreen } from './pages/ReviewScreen'
import type { Disaster } from './pages/ReviewScreen'
import { OriginScreen } from './pages/OriginScreen'
import type { Origin } from './pages/OriginScreen'
import './App.css'

export default function App() {
  const [page, setPage] = useState<'home' | 'search' | 'review' | 'origin'>('home')
  const [site, setSite] = useState<Site | null>(null)
  const [disaster, setDisaster] = useState<Disaster>('flood')
  const [origin, setOrigin] = useState<Origin | null>(null)

  useEffect(() => {
    // この画面を開き直した時はホームから開始する。
    history.replaceState({ ...history.state, safeRootPage: 'home' }, '', location.pathname + location.search)
    const change = (event: PopStateEvent) => {
      const value = event.state?.safeRootPage
      setPage(value === 'search' || value === 'review' || value === 'origin' ? value : 'home')
    }
    window.addEventListener('popstate', change)
    return () => window.removeEventListener('popstate', change)
  }, [])

  function openSearch() {
    history.pushState({ ...history.state, safeRootPage: 'search' }, '', '#search')
    setPage('search')
  }
  function openOrigin() {
    history.pushState({ ...history.state, safeRootPage: 'origin' }, '', '#origin')
    setPage('origin')
  }
  function home() {
    if (history.state?.safeRootPage === 'search') history.back()
    else {
      history.pushState({ ...history.state, safeRootPage: 'home' }, '', location.pathname + location.search)
      setPage('home')
    }
  }
  function select(selected: Site) {
    setSite(selected)
    history.pushState({ ...history.state, safeRootPage: 'review' }, '', '#review')
    setPage('review')
  }
  function review() {
    if (!site) return
    history.pushState({ ...history.state, safeRootPage: 'review' }, '', '#review')
    setPage('review')
  }
  if (page === 'search') return <SearchScreen onBack={home} onSelect={select} />
  if (page === 'origin') return <OriginScreen selected={origin} onBack={() => history.back()}
    onSelect={item => { setOrigin(item); history.back() }} />
  if (page === 'review' && site) return <ReviewScreen key={site.id + '|' + (origin?.id ?? '') + '|' + disaster} site={site} disaster={disaster}
    origin={origin} onOrigin={openOrigin} onDisaster={setDisaster} onSearch={openSearch} onHome={home} />
  return <HomeScreen site={site} setSite={setSite} onSearch={openSearch} onReview={review}
    origin={origin} onOrigin={openOrigin} />
}
