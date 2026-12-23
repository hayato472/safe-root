import { useEffect, useState } from 'react'
import { Icon } from '../components/Icon'
import { ScreenHeader } from '../components/ScreenHeader'
import { useNavigation } from '../context/NavigationContext'
import { places } from '../data/places'
import { useScreenTitle } from '../hooks/useScreenTitle'
import { readReservation, writeReservation } from '../repositories/preferences'
import { referenceArea, unavailableArea } from '../services/referenceArea'
import styles from './DataManagementScreen.module.css'

export function DataManagementScreen() {
  const { navigate, setSearchQuery } = useNavigation()
  const title = useScreenTitle('データ管理（ダウンロード）')
  const [reserved, setReserved] = useState(readReservation)
  const [notice, setNotice] = useState('')
  const [online, setOnline] = useState(() => navigator.onLine)

  useEffect(() => {
    const syncConnection = () => setOnline(navigator.onLine)
    const syncReservation = () => setReserved(readReservation())
    window.addEventListener('online', syncConnection)
    window.addEventListener('offline', syncConnection)
    window.addEventListener('storage', syncReservation)
    return () => {
      window.removeEventListener('online', syncConnection)
      window.removeEventListener('offline', syncConnection)
      window.removeEventListener('storage', syncReservation)
    }
  }, [])

  function changeReservation(value: boolean) {
    if (!writeReservation(value)) {
      setNotice('このブラウザでは予約状態を保存できません。')
      return
    }
    setReserved(value)
    setNotice(value ? 'デモ予約を保存しました。' : 'デモ予約を取り消しました。')
  }

  return <>
    <ScreenHeader title="データ管理（ダウンロード）" onBack={() => history.back()} />
    <main className="flow-main">
      <div className={styles.heading}>
        <h1 ref={title} tabIndex={-1}>データ管理</h1>
        <span className={online ? styles.online : styles.offline}>{online ? 'オンライン' : 'オフライン'}</span>
      </div>
      <div className="flow-banner caution"><Icon name="warning" />
        <p>この開発版では海老名・厚木の参考地図と施設名簿を収録しています。</p></div>
      <section className="flow-card" aria-labelledby="available-area">
        <h2 id="available-area">収録済みエリア</h2>
        <div className={styles.area}>
          <div><strong>{referenceArea}</strong><p>参考地図・登録施設 {places.sites.length}件</p></div>
          <span className={styles.online}><Icon name="check" size={14} />収録済み</span>
        </div>
        <button className="action-secondary" onClick={() => {
          setSearchQuery('')
          navigate({ type: 'search' }, 'push')
        }}>収録済み施設を探す</button>
      </section>
      <section className="flow-card" aria-labelledby="missing-area">
        <h2 id="missing-area">未ダウンロードのエリア</h2>
        <div className={styles.area}>
          <div><strong>{unavailableArea}</strong><p>この開発版ではデータ未配信</p></div>
          <span className={reserved ? styles.online : styles.offline}>{reserved ? '予約済み' : '未収録'}</span>
        </div>
        <p className="flow-note">予約・取消の操作を確認できます。自動ダウンロードは配信機能の実装後に利用できます。</p>
        {reserved ? <>
          <div className="flow-banner success"><Icon name="check" /><strong>デモ予約済み</strong></div>
          <button className="action-secondary" onClick={() => changeReservation(false)}>予約を取り消す</button>
        </> : <button className="action-warning" onClick={() => changeReservation(true)}>
          <Icon name="download" />通信復帰時の自動ダウンロードを予約（デモ）
        </button>}
      </section>
      {notice && <p className="flow-note" role="status">{notice}</p>}
    </main>
  </>
}
