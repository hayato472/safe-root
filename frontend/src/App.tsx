import './App.css'
import { useNavigation } from './context/NavigationContext'
import { HomeScreen } from './pages/HomeScreen'
import { SearchScreen } from './pages/SearchScreen'
import { ReviewScreen } from './pages/ReviewScreen'
import { OriginScreen } from './pages/OriginScreen'

export default function App() {
  const { view, site, origin, historyEpoch } = useNavigation()

  switch (view.page) {
    case 'search':
      return <SearchScreen />
    case 'origin':
      return <OriginScreen />
    case 'review':
      // 条件や履歴が変わるたび、古い応答・通信・地図の状態をまとめて破棄する。
      if (!site) return <HomeScreen />
      return <ReviewScreen site={site}
        key={`${site.id}|${origin?.id ?? ''}|${view.disaster}|${historyEpoch}`} />
    case 'home':
      return <HomeScreen />
  }
}
