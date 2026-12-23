import {useRef,useState,useEffect} from 'react'
import {I} from './Icons'
import {draft} from './logic.mjs'

export function Sketch({stops,detour,compare=false,current,closure=compare}:{stops:string[],detour:boolean,compare?:boolean,current?:number[],closure?:boolean}) {
  const points=(alt:boolean)=>draft(stops,alt).path.map(([x,y])=>x*32+','+y*30).join(' ')
  const route=(alt:boolean)=><polyline points={points(alt)} fill="none" stroke={alt?'#5c57b1':'#007768'} strokeWidth={6} strokeLinejoin="round" strokeLinecap="round"/>
  return <svg className="sketch" viewBox="0 0 320 210" role="img" aria-label="実際の地域と無関係な架空の経路図">
    <defs><pattern id="block" width="32" height="30" patternUnits="userSpaceOnUse">
      <rect x="3" y="3" width="26" height="24" rx="3" fill="#e7edeb"/>
    </pattern></defs>
    <rect width="320" height="210" fill="url(#block)"/>
    <text x="12" y="21" fontSize="12" fontWeight="bold" fill="#45576e">架空の地図</text>
    {compare&&route(false)}{route(compare||detour)}
    {closure&&<g stroke="#bf3e37" strokeWidth="5"><path d="M233 83l14 14m0-14-14 14"/></g>}
    <circle cx="32" cy="180" r="8" fill="#246bcc" stroke="white" strokeWidth="3"/>
    {draft(stops,detour).flags.map(([x,y],i)=><g key={i} transform={'translate('+x*32+' '+y*30+')'}>
      <circle r="12" stroke="#fff" strokeWidth="2" fill="#ffcd47"/><text y="4" textAnchor="middle" fontWeight="bold" fontSize="12">{stops[i]}</text>
    </g>)}
    <path d="M288 30V6h20l-6 7 6 7h-20" fill="#d34a43" stroke="#d34a43" strokeWidth="2"/>
    {current && <g transform={'translate('+current[0]*32+' '+current[1]*30+')'} fill="none">
      <circle r="14" stroke="white" strokeWidth="5" />
      <circle r="14" stroke="#164c99" strokeWidth="3" />
    </g>}
  </svg>
}

function Hold({end}:{end:()=>void}){
  const t=useRef<number|undefined>(undefined)
  const [pressed,set]=useState(false)
  function cancel(){clearTimeout(t.current);t.current=undefined;set(false)}
  function start(){
    if(t.current!==undefined)return
    set(true)
    t.current=window.setTimeout(()=>{cancel();end()},1200)
  }
  useEffect(()=>{
    window.addEventListener('blur',cancel);document.addEventListener('visibilitychange',cancel)
    return ()=>{clearTimeout(t.current);window.removeEventListener('blur',cancel);document.removeEventListener('visibilitychange',cancel)}
  },[])
  return <button className={'ghost hold '+(pressed?'holding':'')}
    onPointerDown={e=>{if(e.isPrimary&&e.button===0)start()}} onPointerUp={cancel} onPointerLeave={cancel}
    onPointerCancel={cancel} onBlur={cancel} onContextMenu={e=>e.preventDefault()}
    onKeyDown={e=>{if([' ','Enter'].includes(e.key)){e.preventDefault();if(!e.repeat)start()}}}
    onKeyUp={cancel}>ナビ終了（1.2秒長押し）</button>
}

type Props={page:number,go:(n:number)=>void,stops:string[],setStops:(s:string[])=>void,detour:boolean,setDetour:(x:boolean)=>void}
export function Simulation({page,go,stops,setStops,detour,setDetour}:Props){
  const [note,say]=useState('')
  function shift(i:number,j:number){
    const s=[...stops]
    s.splice(j,0,...s.splice(i,1))
    setStops(s)
  }
  const size=(d:boolean)=>draft(stops,d).size
  return <div className="stack pad">
    <p className="notice"><I n="info"/>画面操作の見本です。実在の地点・GPS・通行情報は使用しません。</p>
    {page!==8&&<Sketch stops={stops} detour={detour} compare={page===7}/>}
    {page===5&&<>
      <div className="split"><h2>経由地の編集</h2><small>模型上で {size(false)} マス</small></div>
      <div className="stops">
        <div><i className="blueDot"/>出発地点</div>
        {stops.map((k,i)=><div key={k}><i className="yellowDot"/>経由地 {k}
          <button className="icon push" disabled={i===0} aria-label={k+'を上に移動'} onClick={()=>shift(i,i-1)}><I n="up"/></button>
          <button className="icon" disabled={i===stops.length-1} aria-label={k+'を下に移動'} onClick={()=>shift(i,i+1)}><I n="down"/></button>
          <button className="icon" aria-label={k+'を削除'} onClick={()=>setStops(stops.filter(s=>s!==k))}><I n="cross"/></button>
        </div>)}
        <div><I n="flag" s={16}/>目的地</div>
      </div>
      <button className="ghost" disabled={stops.length>=3} onClick={()=>setStops([...stops,['A','B','C'].find(k=>!stops.includes(k))!])}><I n="plus"/>経由地を追加（{stops.length}/3）</button>
      <small>実距離・時間・危険度は算出していません。</small>
      <button className="primary" onClick={()=>{setDetour(false);go(6)}}>この順番でナビ画面を試す<I n="arrow"/></button>
    </>}
    {page===6&&<>
      <h2>{detour?'迂回ルート':'通常ルート'}の表示例</h2>
      <p className="dim">模型上で {size(detour)} マス ・ 経由地 {stops.length} か所</p>
      <button className="warnBtn" onClick={()=>go(7)}><I n="warning"/>通行止めを想定して迂回する</button>
      <button className="primary" onClick={()=>go(8)}>到着画面を試す <I n="flag"/></button>
      <Hold end={()=>go(1)}/>
    </>}
    {page===7&&<>
      <h2>迂回ルートを比較</h2>
      <div className="compare"><div>通常ルート<b>{size(false)} マス</b></div><div>迂回ルート<b>{size(true)} マス</b></div></div>
      <p className="dim">赤い × は仮の通行止めです。紫の線はその区間を避ける例です。</p>
      <button className="primary" onClick={()=>{setDetour(true);go(6)}}>この迂回ルートにする <I n="arrow"/></button>
      <button className="ghost" onClick={()=>go(6)}>現在のルートのまま続ける</button>
    </>}
    {page===8&&<>
      <div className="center"><span className="orb"><I n="flag" s={31}/></span><h2>目的地に到着したとき</h2><p className="dim">到着判定は行っていません。</p></div>
      <div className="box stack">
        <h3>安否連絡の操作例</h3>
        <button className="ghost" onClick={()=>say('171 の発信確認画面の見本です。電話は発信しません。')}><I n="phone"/>災害用伝言ダイヤル 171</button>
        <button className="ghost" onClick={()=>say('登録番号はありません。クリップボードは変更していません。')}>登録番号をコピーする操作を確認</button>
        <button className="ghost" onClick={()=>say('文面例「いまの状況をお知らせします。場所と状況を入力してください。」送信・予約は行いません。')}>SMS の定型文を見る</button>
        <p role="status" className="dim">{note||'実際の発信・コピー・送信は行いません。'}</p>
      </div>
      <button className="primary" onClick={()=>go(1)}>終了してホームへ戻る <I n="home"/></button>
    </>}
  </div>
}
