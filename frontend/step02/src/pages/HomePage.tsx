import { Icon, DisasterIcon } from '../Icons'
import { disasters, origins, originLabel, type Disaster, type Place } from '../model'

type Props = {
  origin: Place
  disaster: Disaster
  onOrigin: (id: string) => void
  onEvent: (event: Disaster) => void
  onSearch: () => void
}

export default function HomePage({ origin, disaster, onOrigin, onEvent, onSearch }: Props) {
  return (
    <>
      <fieldset>
        <legend>災害の種類を選択</legend>
        <div className="choices">
          {(['flood', 'slide'] as const).map(kind => (
            <label key={kind} className="choice">
              <input type="radio" name="disaster" value={kind}
                checked={disaster === kind} onChange={() => onEvent(kind)} />
              <DisasterIcon kind={kind} />
              <span>{disasters[kind]}</span>
              <span className="tick" aria-hidden="true">
                {disaster === kind && <Icon name="check" size={17} />}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="places">
        <label className="field-title" htmlFor="origin"><Icon name="pin" />出発地点</label>
        <select id="origin" value={origin.id} onChange={e => onOrigin(e.currentTarget.value)}
          aria-describedby="origin-id">
          {origins.map(item => <option key={item.id} value={item.id}>{originLabel(item)}</option>)}
        </select>
        <p id="origin-id" className="hint">地点ID　{origin.id}</p>
      </div>
      <button className="action" onClick={onSearch}>
        <Icon name="search" />施設を探す
      </button>
      <p className="hint center">練習用の5地点・5施設から選べます。</p>
    </>
  )
}
