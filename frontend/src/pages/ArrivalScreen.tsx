import { useState } from 'react'
import { DemoMap } from '../components/DemoMap'
import { Icon } from '../components/Icon'
import { DevelopmentWarning } from '../components/ScreenHeader'
import { useNavigation } from '../context/NavigationContext'
import { useScreenTitle } from '../hooks/useScreenTitle'
import styles from './ArrivalScreen.module.css'

export function ArrivalScreen({ number, onSettings }: { number: string, onSettings: () => void }) {
  const { view: { waypoints, detoured, step }, navigate } = useNavigation()
  const title = useScreenTitle('デモ到着')
  const [notice, setNotice] = useState('')
  const [showSms, setShowSms] = useState(false)
  const template = '無事です。落ち着いたら、改めて連絡します。'

  async function copyNumber() {
    try {
      await navigator.clipboard.writeText(number)
      setNotice('番号をコピーしました。')
    } catch {
      setNotice('コピーできませんでした。表示された番号を選択してください。')
    }
  }

  return <>
    <header className="sr-header guidance-header"><strong>ナビ完了</strong><span className="dev-badge">デモ</span></header>
    <DevelopmentWarning showIcon />
    <main className="flow-main">
      <section className={styles.arrived}>
        <Icon name="check" size={27} />
        <div><h1 ref={title} tabIndex={-1}>デモ避難所に到着しました</h1><p>ナビの操作確認が完了しました。</p></div>
      </section>
      <DemoMap waypoints={waypoints} detoured={detoured} step={step} />
      <section className="flow-card action-stack" aria-labelledby="message-title">
        <h2 id="message-title">安否連絡</h2>
        <div className={styles.phone}>
          <a href="tel:171" className="action-warning"><Icon name="phone" />災害用伝言ダイヤル 171 に発信</a>
          <p>171 に発信し、ガイダンスに従って録音は 1、再生は 2 を選びます。<a href="https://www.ntt-east.co.jp/saigai/voice171s/rec.html" target="_blank" rel="noreferrer">NTT東日本の利用案内</a></p>
        </div>
        <div className={styles.number}>
          <span>{number || '電話番号は未登録です'}</span>
          {number ? <button onClick={copyNumber}>番号をコピー</button> : <button onClick={onSettings}>番号を設定</button>}
        </div>
        {notice && <p role="status" className="flow-note">{notice}</p>}
        <button className="action-blue" aria-expanded={showSms} onClick={() => setShowSms(!showSms)}>
          <Icon name="message" />SMS定型文を確認する
        </button>
        {showSms && <div className={styles.sms}>
          <p>{template}</p><p className="flow-note">内容を確認し、メッセージアプリから送信してください。</p>
          <a className="action-blue" href={`sms:${number}?body=${encodeURIComponent(template)}`}>メッセージアプリで開く</a>
        </div>}
      </section>
      <section className="flow-card"><h2>避難所の設備</h2><p className="flow-note">開設状況・設備情報は未確認です。</p></section>
      <button className="action-secondary" onClick={() => navigate({ type: 'home' }, 'replace')}>
        ナビを終了してホームへ戻る
      </button>
    </main>
  </>
}
