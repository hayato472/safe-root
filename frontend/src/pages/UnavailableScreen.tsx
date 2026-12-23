import { Icon } from '../components/Icon'
import { ScreenHeader } from '../components/ScreenHeader'
import { useNavigation } from '../context/NavigationContext'
import { useScreenTitle } from '../hooks/useScreenTitle'
import { referenceArea, unavailableArea } from '../services/referenceArea'
import styles from './UnavailableScreen.module.css'

export function UnavailableScreen() {
  const { navigate, setSearchQuery } = useNavigation()
  const title = useScreenTitle('未ダウンロードエリア')

  function returnToSearch() {
    setSearchQuery('')
    history.back()
  }

  return <>
    <ScreenHeader title="エリアの検索" onBack={returnToSearch} />
    <main className={styles.backdrop}>
      <section className={styles.card}>
        <div className={styles.icon}><Icon name="download" size={30} /></div>
        <h1 ref={title} tabIndex={-1}>このエリアのデータは未ダウンロードです</h1>
        <p>{unavailableArea}は、この開発版の施設検索に収録されていません。</p>
        <div className={styles.coverage}><strong>検索できるエリア</strong><span>{referenceArea}</span></div>
        <div className="action-stack">
          <button className="action-primary" onClick={() => navigate({ type: 'data' }, 'push')}>
            データ管理画面を確認する <Icon name="arrow" />
          </button>
          <button className="action-secondary" onClick={returnToSearch}>収録済みエリアの検索に戻る</button>
        </div>
      </section>
    </main>
  </>
}
