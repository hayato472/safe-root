import { LocalMap } from '../../safe-preview/LocalMap'
import catalog from '../../safe-preview/places.json'
import type { Place } from './model'

export default function SelectionMap({ origin, site }: { origin: Place, site: Place }) {
  const start = catalog.origins.find(point => point.id === origin.id)
  const destination = catalog.sites.find(point => point.id === site.id)
  if (!start || !destination) return <p>選択した地点の地図データを確認できません。</p>

  return (
    <figure className="selection-map">
      <LocalMap origin={start} chosen={destination} small />
      <figcaption>
        <span><b className="start-symbol" aria-hidden="true">●</b> 出発地点　{origin.name}</span>
        <span><b className="site-symbol" aria-hidden="true">⚑</b> 避難施設　{site.name}</span>
      </figcaption>
    </figure>
  )
}
