import './A33Panel.css'

type Props = {
  state: 'loading' | 'ready' | 'error'
  visible: boolean
  onToggle: () => void
  onRetry: () => void
}

export function A33Panel({ state, visible, onToggle, onRetry }: Props) {
  return <div className="hazard-panel">
    <h3>急傾斜地の崩壊による区域（A33）</h3>
    {state === 'loading' && <p role="status">区域データと版を確認しています。</p>}
    {state === 'error' && <div role="alert">
      <p>区域データを表示できません。地図に色がなくても安全とは判断できません。</p>
      <button className="hazard-retry" onClick={onRetry}>区域データを再読み込み</button>
    </div>}
    {state === 'ready' && <div>
      <p>検査用の区域データ390件を読み込みました。</p>
      <button className="hazard-toggle" aria-pressed={visible} onClick={onToggle}>
        {visible ? '区域を非表示にする' : '区域を表示する'}
      </button>
      {!visible && <p className="hazard-hidden">区域は非表示です。色がなくても安全とは判断できません。</p>}
      {visible && <ul className="hazard-legend" aria-label="区域の凡例">
        <li><span className="swatch warning-zone" aria-hidden="true" />土砂災害警戒区域</li>
        <li><span className="swatch special-zone" aria-hidden="true" />土砂災害特別警戒区域</li>
        <li><span className="swatch outside-zone" aria-hidden="true" />データ対象枠の外</li>
        <li><span className="swatch facility-zone" aria-hidden="true" />選択した施設</li>
      </ul>}
    </div>}
    <p>表示は急傾斜地の崩壊のみです。土石流・地すべり、洪水や実際の災害状況は表示しません。</p>
    <p>区域は概略で、対象枠の内側も全区域を網羅していません。区域がなくても安全とは限りません。</p>
    <p>APIの判定は道路の接続点も使うため、施設マーカーと区域の位置だけでは判定できません。</p>
  </div>
}
