import {StrictMode,useEffect,useMemo,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {LocalMap,type Site,type Origin} from './LocalMap'
import {Logo,I,type Glyph} from './Icons'
import {Simulation} from './Simulation'
import {search} from './logic.mjs'
import {live,usePreview,useHistory} from './hooks'
import places from './places.json'
import type {Selection} from './route-state.mjs'
import './style.css'

const screens:[Glyph,string,string,string][]=[
  ['home','ホーム','地図と出発地点','地図のピンか検索欄から施設を選びます。青い丸は選択した出発地点です。'],
  ['find','検索・履歴','端末内の検索','名称・住所・IDで絞り込みます。起点の変更と施設の選択を分けています。'],
  ['warning','未保存エリア','対象外の案内','保存されていない地域を選んだ場合の案内と、検索に戻る操作を確認します。'],
  ['pin','ルート確認','施設と判定','災害を切り替えて、前の判定が残らないことを確認します。案内用の経路は出力しません。'],
  ['edit','経路の編集','経由地を選択','経由地を追加すると図が変わります。矢印で順番の変更、×で削除ができます。'],
  ['walk','通常ナビ','ナビの表示例','通行止めから比較画面へ。終了ボタンを1.2秒押し続けるとホームに戻ります。'],
  ['route','迂回の比較','二つのルート','仮の通行止めを避ける例です。選択を確定するか、元の選択を保って戻ります。'],
  ['flag','到着・安否連絡','連絡画面の例','発信やSMSの操作後の表示を確認できます。電話番号は取り扱いません。'],
  ['layers','データ管理','地域データ','この版の対象範囲と未保存の地域を確認し、予約操作を試せます。'],
  ['clock','予約済み','予約の取り消し','予約状態はこのページ内だけに保持します。通信が復帰しても実際の取得は行いません。']
]
const ids=['01','02','03','04','05','06','07','08','09','10']
const reasons={road_conflict:'乗降位置と歩道の間に道路があります。',graph_gap:'歩行経路の接続に欠落があります。',station_trial_only:'この駅の接続は試験段階です。'}
const info=(v?:boolean|null)=>v==null?'未判定':v?'重なりあり':'収録区域との重なりなし'
const rowLabel=(o:Origin)=>o.name+' ｜ '+o.id

function App(){
  const [page,setPage]=useState(1)
  const [menu,setMenu]=useState(false)
  const [origin,chooseOrigin]=useState(places.origins[0])
  const [site,chooseSite]=useState(places.sites[0])
  const [disaster,chooseDisaster]=useState<Selection['event']>('flood')
  const [query,type]=useState('')
  const [mode,filter]=useState<'site'|'origin'>('site')
  const [reservation,reserve]=useState(false)
  const [stops,setStops]=useState<string[]>([])
  const [detour,setDetour]=useState(false)
  const [seen,see]=useState([1])
  const [credits,showCredits]=useState(false)
  const heading=useRef<HTMLDivElement>(null)
  const hist=useHistory()
  const selection=useMemo(()=>({origin_id:origin.id,site_id:site.id,event:disaster}),[origin.id,site.id,disaster])
  const {state,error,clear,refresh}=usePreview(page===4,selection)
  const t=screens[page-1]
  const simulation=page>=5
  function go(n:number){
    if(n===page){setMenu(false);return}
    clear()
    if(n===9||n===10)reserve(n===10)
    if(n<5 || n>8){setDetour(false);setStops([])}
    if(n===2){type('');filter('site')}
    see(prev=>prev.includes(n)?prev:[...prev,n])
    setPage(n);setMenu(false)
  }
  useEffect(()=>{
    if(heading.current){heading.current.scrollTop=0;heading.current.focus({preventScroll:true})}
    document.title='Safe Root ｜ '+screens[page-1][1]
  },[page])
  useEffect(()=>{
    function close(e:KeyboardEvent){if(e.key==='Escape'){setMenu(false);showCredits(false)}}
    window.addEventListener('keydown',close);return ()=>window.removeEventListener('keydown',close)
  },[])
  function choose(s:Site){
    hist.add(s.id);chooseSite(s);go(4)
  }
  function pick(o:Origin){chooseOrigin(o);go(1)}
  const back=[1,1,2,1,4,5,6,6,1,1][page-1]
  const home=page===1
  const nav=<nav aria-label="仕様書の全画面">
    <div className="split navhead"><b>画面一覧</b><span>{seen.length} / 10 表示済み</span></div>
    <div className="track"><i style={{width:seen.length*10+'%'}}/></div>
    {screens.map(([glyph,name],i)=><div key={name}>
      {[0,4,8].includes(i)&&<h4>{i===0?'場所を探す':i===4?'ナビを試す':'地域データ'}</h4>}
      <button aria-current={page===i+1?'page':undefined} onClick={()=>go(i+1)}>
        <small>{ids[i]}</small><I n={glyph} s={17}/>{name}
        {page===i+1?<I n="right" s={15}/>:seen.includes(i+1)?<I n="check" s={14}/>:null}
      </button>
    </div>)}
    <button className="source" onClick={()=>{setMenu(false);showCredits(true)}}>データと出典<I n="info" s={16}/></button>
  </nav>
  const events=<div className="segment" role="group" aria-label="災害の種類">
    {(['flood','slide'] as const).map(k=><button key={k} aria-pressed={disaster===k} onClick={()=>{if(disaster!==k){clear();chooseDisaster(k)}}}>
      <I n={k} s={18}/>{k==='flood'?'洪水':'土砂災害'}</button>)}
  </div>
  const showOrigin=<label className="origin"><I n={origin.id.startsWith('OH')?'train':'bus'} s={19}/>
    <span><small>出発地点 ｜ {origin.id}</small><b>{origin.name}</b></span><I n="down" s={17}/>
    <select aria-label="出発地点" value={origin.id} onChange={e=>{
      const next=places.origins.find(o=>o.id===e.target.value)
      if(next&&next.id!==origin.id){clear();chooseOrigin(next)}
    }}>{places.origins.map(o=><option key={o.id} value={o.id}>{rowLabel(o)}</option>)}</select>
  </label>
  function facility(s:Site,history=false){
    return <button key={s.id} className="row" onClick={()=>choose(s)}>
      <span className="tile"><I n={history?'clock':'shelter'} s={18}/></span>
      <span><b>{s.name}</b><small>{s.address.replace('神奈川県','')}</small></span><I n="right" s={16}/>
    </button>
  }
  const results=search(mode==='site'?places.sites:places.origins,query)
  const detail=state?.details
  const currentStatus=error||state?.text||(live?'入力条件とデータの版を確認中です。':'単体プレビューでは照会を行いません。API 接続版で確認できます。')
  const headingText=live?error?'照会できません':state?.status==='mapped_avoidance_trial'?'区域回避の試算あり':
      state?.status==='origin_zone_contact'?'出発側が想定区域内・境界上':
      state?.status==='origin_unverified'?'出発地点の接続を保留中':
      state?.status==='site_not_eligible'?'今回の試験対象外':detail?'判定の確認':'判定状況':'API 未接続'
  const main=<div className="phone">
    <div className="stripe"><span className="led"/>開発用 · 実際の避難には使えません</div>
    <header className="phonehead">
      <button className="icon mobileMenu" onClick={()=>setMenu(true)} aria-label="画面一覧を開く"><I n="menu"/></button>
      {home?<Logo/>:<button className="icon" aria-label="前の画面へ" onClick={()=>go(back)}><I n="back"/></button>}
      {!home&&<b>{t[1]}</b>}
      {home?<button className="miniBtn" onClick={()=>go(reservation?10:9)}><I n="layers" s={16}/>データ管理</button>:<button className="icon" aria-label="ホームに戻る" onClick={()=>go(1)}><I n="home" s={19}/></button>}
    </header>
    <div className="scroller" ref={heading} tabIndex={-1} aria-label={t[1]}>
      {home&&<div className="home">
        <LocalMap origin={origin} chosen={site} onSelect={choose} find={()=>go(2)}/>
        <section className="sheet stack">
          <div className="legend"><i className="blueDot"/>出発地点<i className="greenDot"/>緊急避難場所<i className="redDot"/>選択中</div>
          {events}{showOrigin}
          <button className="target" onClick={()=>go(2)}><I n="flag" s={17}/><span>{site.name}</span><I n="right" s={15}/></button>
          <button className="primary" onClick={()=>choose(site)}>選択した避難先を確認 <I n="arrow"/></button>
          <small className="caption">位置情報は取得しません。AED の設置位置は未確認です。</small>
        </section>
      </div>}
      {page===2&&<section className="pad stack">
        <label className="input"><I n="find"/><input type="search" placeholder="施設名・住所・地点IDを入力" aria-label="地点検索" value={query} onChange={e=>type(e.target.value)}/></label>
        <div className="segment">
          <button aria-pressed={mode==='site'} onClick={()=>filter('site')}>避難先 13</button>
          <button aria-pressed={mode==='origin'} onClick={()=>filter('origin')}>出発地点 19</button>
        </div>
        {mode==='site'&&!query&&<>
          <div className="split"><h3>最近の選択 · 24時間</h3><button className="textBtn" disabled={!hist.history.length} onClick={hist.clear}>履歴を消去</button></div>
          {hist.history.length?<div>{hist.history.map(x=>facility(places.sites.find(s=>s.id===x.id)!,true))}</div>:<p className="dim">施設の選択履歴はありません。</p>}
          {hist.memory&&<small>この環境では履歴はページを閉じるまで有効です。</small>}
        </>}
        <button className="outside" onClick={()=>go(3)}><I n="warning" s={17}/>未保存エリアの例を見る <I n="right" s={15}/></button>
        <div><h3>{mode==='site'?'指定緊急避難場所':'出発地点'} · {results.length}件</h3>
          {!results.length&&<p className="dim">対象データに一致する地点がありません。</p>}
          {results.map(o=>('address' in o)?facility(o as Site):<button className="row" key={o.id} onClick={()=>pick(o)}>
            <span className="tile"><I n={o.id.startsWith('OH')?'train':'bus'} s={17}/></span>
            <span><b>{o.name}</b><small>{o.id}</small></span><I n="right" s={16}/></button>)}
        </div>
      </section>}
      {page===3&&<div className="pad stack">
        <div className="center"><span className="orb amber"><I n="warning" s={34}/></span><h2>地域データがありません</h2><p>未保存エリアの表示例</p></div>
        <p className="dim">この版に収録しているのは厚木駅・本厚木駅・海老名駅周辺の一部です。収録範囲外の施設や経路は確認できません。</p>
        <button className="primary" onClick={()=>go(reservation?10:9)}>データ管理を確認する <I n="arrow"/></button>
        <button className="ghost" onClick={()=>go(2)}>保存済みエリアの検索に戻る</button>
      </div>}
      {page===4&&<>
        <LocalMap small origin={origin} chosen={site}/>
        <section className="stack pad">
          <div><small className="category">指定緊急避難場所　·　開設状況は不明</small><h2>{site.name}</h2><small>{site.address}</small></div>
          <div className="smallfacts"><span>参考標高 {site.height.toFixed(1)} m</span><span>混雑・設備は未確認</span></div>
          {events}{showOrigin}
          <div className="decision" role="status">
            <div className="split"><h3>{headingText}</h3>{live&&<button onClick={refresh} className="textBtn">再照会</button>}</div>
            <p>{currentStatus} {detail?.reason&&reasons[detail.reason]}</p>
            {live&&<><div className="contacts">出発側　{info(detail?.origin_contact)}<br/>到着側　{info(detail?.destination_contact)}</div><code>{state?.status}</code></>}
          </div>
          <button className="primary" onClick={()=>go(2)}>別の避難先を検討する<I n="find"/></button>
          <button className="ghost" onClick={()=>go(5)}>架空の地図で経路編集を試す<I n="right"/></button>
          <small>実際のルート採用・誘導はできません。編集画面にこの地点情報は引き継ぎません。</small>
        </section>
      </>}
      {page>=5&&page<=8&&<Simulation key={page} {...{page,go,stops,setStops,detour,setDetour}}/>}
      {page>=9&&<div className="pad stack">
        <div className="box stack">
          <small className="category">同梱データ　2026.12.21 版</small><h2>相模川周辺の3駅</h2>
          <p className="dim">厚木駅・本厚木駅・海老名駅周辺の参考地図と施設情報</p>
          <div className="smallfacts"><span>出発地点 19件</span><span>避難先 13件</span></div>
          <button className="ghost" onClick={()=>go(2)}>収録エリアを検索<I n="find" s={17}/></button>
        </div>
        <div className="box stack"><h3>エリア追加の操作例</h3>
          <p className={'notice '+(reservation?'confirmed':'')}><I n={reservation?'clock':'download'}/>{reservation?'予約済み · 通信復帰待ちの表示例':'未保存エリア · 予約前'}</p>
          <p className="dim">画面上での予約と取消のみを試せます。自動取得や端末への追加保存は行いません。</p>
          <button className={reservation?'ghost':'primary'} onClick={()=>go(reservation?9:10)}>{reservation?'予約を取り消す':'自動ダウンロード予約を試す'}</button>
        </div>
        <button className="textBtn" onClick={()=>showCredits(true)}>データの出典と利用上の注意</button>
      </div>}
    </div>
    <div className="mobileFoot"><button onClick={()=>setMenu(true)}><I n="menu" s={16}/>画面一覧　{ids[page-1]} / 10</button><b>{simulation?'操作デモ':live?'API 接続版':'単体プレビュー'}</b></div>
  </div>
  return <div className="layout">
    <aside className="left"><Logo/><div className="label">画面プレビュー</div>{nav}</aside>
    <main>{main}</main>
    <aside className="right">
      <div className="tag"><i/>{live?'STEP 9　API 接続版':'単体プレビュー'}</div>
      <div className="guide"><span>SCREEN　{ids[page-1]} / 10</span><h1>{t[2]}</h1><p>{t[3]}</p></div>
      <div className="progress">
        <h3>開発状況</h3>
        <div><I n="check" s={16}/><span>地点・地図の表示<small>19起点 ／ 13施設</small></span></div>
        <div><I n={live?'layers':'info'} s={16}/><span>判定の照会<small>{live?'④ で STEP 9 に照会':'単体版では通信しません'}</small></span></div>
        <div className="pending"><I n="clock" s={16}/><span>ナビ・安否連絡・予約<small>⑤〜⑩ は操作デモ</small></span></div>
      </div>
      <div className="pager">
        <button aria-label="前の番号" disabled={page===1} onClick={()=>go(page-1)}><I n="back" s={17}/></button>
        <button disabled={page===10} onClick={()=>go(page+1)}>次の画面 <I n="arrow" s={17}/></button>
      </div>
      <small>表示済みの数は閲覧の記録です。機能の完成率は表していません。</small>
    </aside>
    {(menu||credits)&&<div className="shade" onClick={()=>{setMenu(false);showCredits(false)}}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={credits?'出典':'画面一覧'} onClick={e=>e.stopPropagation()}>
        <button className="icon close" aria-label="閉じる" autoFocus onClick={()=>{setMenu(false);showCredits(false)}}><I n="cross"/></button>
        {credits?<div className="stack notes">
          <h2>データと出典</h2>
          <p>開発・検査用です。地点・道路は2026年12月20日取得分をもとにしています。実際の避難や移動の判断には使えません。</p>
          <p>地図・乗降地点 <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>（ODbL 1.0）を加工。地図は一部を省略しています。バス停は事業者との照合前です。</p>
          <p>施設 <a href="https://www.gsi.go.jp/bousaichiri/hinanbasho.html" target="_blank" rel="noreferrer">国土地理院 指定緊急避難場所データ</a> を加工。標高は国土地理院の標高データを加工した参考値です。</p>
          <p>API の区域判定には国土交通省 国土数値情報 A31b・A33 を加工して利用しています。現在の災害状況を表すものではありません。</p>
          <p>履歴は選んだ施設IDと時刻のみです。24時間後は表示対象外になり、動作中または次回起動時に整理されます。検索画面から消去できます。</p>
        </div>:nav}
      </div>
    </div>}
  </div>
}
createRoot(document.getElementById('root')!).render(<StrictMode><App/></StrictMode>)
