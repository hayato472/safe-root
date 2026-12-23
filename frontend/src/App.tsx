import { useState } from 'react'
import './App.css'
import { BottomNav } from './components/BottomNav'
import { SettingsDialog } from './components/SettingsDialog'
import { useNavigation } from './context/NavigationContext'
import { HomeScreen } from './pages/HomeScreen'
import { SearchScreen } from './pages/SearchScreen'
import { ReviewScreen } from './pages/ReviewScreen'
import { OriginScreen } from './pages/OriginScreen'
import { UnavailableScreen } from './pages/UnavailableScreen'
import { RouteEditorScreen } from './pages/RouteEditorScreen'
import { GuidanceScreen } from './pages/GuidanceScreen'
import { DetourScreen } from './pages/DetourScreen'
import { ArrivalScreen } from './pages/ArrivalScreen'
import { DataManagementScreen } from './pages/DataManagementScreen'
import { readContact } from './repositories/preferences'

export default function App() {
  const { view, site, origin, historyEpoch, navigate, setSearchQuery } = useNavigation()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [number, setNumber] = useState(readContact)

  function screen() {
    switch (view.page) {
      case 'search': return <SearchScreen />
      case 'origin': return <OriginScreen />
      case 'review':
        // 条件や履歴が変わるたびに、古い照会結果と地図の状態を破棄する。
        return site ? <ReviewScreen site={site}
          key={`${site.id}|${origin?.id ?? ''}|${view.disaster}|${historyEpoch}`} /> : <HomeScreen />
      case 'unavailable': return <UnavailableScreen />
      case 'editor': return <RouteEditorScreen />
      case 'guidance': return <GuidanceScreen />
      case 'detour': return <DetourScreen />
      case 'arrival': return <ArrivalScreen number={number} onSettings={() => setSettingsOpen(true)} />
      case 'data': return <DataManagementScreen />
      case 'home': return <HomeScreen />
    }
  }

  return <div className="app-shell">
    {screen()}
    {!['origin', 'guidance', 'detour', 'arrival'].includes(view.page) &&
      <BottomNav page={view.page} onPage={page => {
        if (page === view.page) return
        if (page === 'search') setSearchQuery('')
        navigate({ type: page }, 'push')
      }} onSettings={() => setSettingsOpen(true)} />}
    {settingsOpen && <SettingsDialog number={number} onSave={setNumber} onClose={() => setSettingsOpen(false)} />}
  </div>
}
