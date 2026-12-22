import { lazy, Suspense, useMemo, useState } from 'react'
import { live, usePreview } from '../../../safe-preview/hooks'
import { Icon, DisasterIcon } from '../Icons'
import { disasters, type Disaster, type Place } from '../model'

const SelectionMap = lazy(() => import('../SelectionMap').catch(() => ({
  default: () => <p>地図を読み込めませんでした。画面を再読み込みしてください。</p>,
})))

type Props = {
  origin: Place
  site: Place
  disaster: Disaster
  onSearch: () => void
  onEdit: () => void
  onHome: () => void
}

export default function ReviewPage({ origin, site, disaster, onSearch, onHome, onEdit }: Props) {
  const [requested, setRequested] = useState(false)
  const selection = useMemo(() => ({
    origin_id: origin.id, site_id: site.id, event: disaster,
  }), [origin.id, site.id, disaster])
  const { state, error, refresh } = usePreview(requested, selection)
  const status = error ?? state?.text ?? (requested ? '地点一覧を照合しています。' : '未照会')

  return (
    <>
      <div className="selection">
        <h2>選択した災害</h2>
        <span><DisasterIcon kind={disaster} />{disasters[disaster]}</span>
      </div>
      <dl className="locations">
        <div>
          <dt><Icon name="pin" size={21} />出発地点</dt>
          <dd>{origin.name}<small>{origin.id}</small></dd>
        </div>
        <div>
          <dt><Icon name="building" size={21} />対象施設</dt>
          <dd>{site.name}<small>{site.id}</small></dd>
        </div>
      </dl>
      <section className="location-map" aria-labelledby="map-title">
        <h2 id="map-title">出発地点と避難施設の参考地図</h2>
        <Suspense fallback={<p>地図を読み込んでいます。</p>}>
          <SelectionMap origin={origin} site={site} />
        </Suspense>
      </section>
      <section className="status" aria-labelledby="status-title">
        <h2 id="status-title">確認状況</h2>
        <dl>
          <div><dt>判定</dt><dd role="status">{status}</dd></div>
          <div><dt>開設状況</dt><dd>不明</dd></div>
          <div><dt>案内出力</dt><dd>なし</dd></div>
        </dl>
        {live ? (
          <button className="action" onClick={() => requested ? refresh() : setRequested(true)}>
            {requested ? '再照会する' : 'この条件で判定を照会'}
          </button>
        ) : <p>判定を照会するには、ローカルの検査用サーバーで開いてください。</p>}
      </section>
      <button className="action" onClick={onEdit}>架空の地図でルートを編集</button>
      <button className="action" onClick={onSearch}><Icon name="back" />施設を選び直す</button>
      <button className="link wide" onClick={onHome}>ホームに戻る</button>
    </>
  )
}
