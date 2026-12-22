import { useEffect, useState } from 'react'
import { HomeScreen } from './pages/HomeScreen'
import type { Site } from './pages/HomeScreen'
import { SearchScreen } from './pages/SearchScreen'
import './App.css'

export default function App() {
  const [page, setPage] = useState<'home' | 'search'>('home')
  const [site, setSite] = useState<Site | null>(null)

  useEffect(() => {
    // この画面を開き直した時はホームから開始する。
    history.replaceState({ ...history.state, safeRootPage: 'home' }, '', location.pathname + location.search)
    const change = (event: PopStateEvent) => setPage(event.state?.safeRootPage === 'search' ? 'search' : 'home')
    window.addEventListener('popstate', change)
    return () => window.removeEventListener('popstate', change)
  }, [])

  function openSearch() {
    history.pushState({ ...history.state, safeRootPage: 'search' }, '', '#search')
    setPage('search')
  }
  function home() {
    if (history.state?.safeRootPage === 'search') history.back()
    else setPage('home')
  }
  function select(selected: Site) {
    setSite(selected)
    home()
  }
  return page === 'search'
    ? <SearchScreen onBack={home} onSelect={select} />
    : <HomeScreen site={site} setSite={setSite} onSearch={openSearch} />
}
