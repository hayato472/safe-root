import { Icon } from './Icon'
import type { Page } from '../models/Navigation'

export function BottomNav({ page, onPage, onSettings }: {
  page: Page
  onPage: (page: 'home' | 'search' | 'data') => void
  onSettings: () => void
}) {
  const tabs = [
    { page: 'home', label: '地図・ナビ', icon: 'map' },
    { page: 'search', label: '避難先一覧', icon: 'building' },
    { page: 'data', label: 'データ管理', icon: 'download' },
  ] as const
  const current = page === 'unavailable' ? 'search' : page
  return <nav className="bottom-nav" aria-label="メインメニュー">
    {tabs.map(tab =>
      <button key={tab.page} onClick={() => onPage(tab.page)} aria-current={current === tab.page ? 'page' : undefined}>
        <Icon name={tab.icon} size={21} />{tab.label}
      </button>)}
    <button onClick={onSettings}><Icon name="settings" size={21} />設定</button>
  </nav>
}
