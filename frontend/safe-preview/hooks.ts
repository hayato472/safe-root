import {useState,useEffect,useRef} from 'react'
import places from './places.json'
import {recent,TTL,type RecordRow} from './logic.mjs'
import {loadOptions} from './options.mjs'
import {createStatusController,DATASET,type ScreenState,type Selection} from './route-state.mjs'

export const live = document.documentElement.dataset.mode==='api'
const key='safe-root/preview/history/1'
const valid=places.sites.map(s=>s.id)
function readHistory(): RecordRow[] {
  try {return recent(JSON.parse(localStorage.getItem(key)||'[]'),valid)} catch{return []}
}
export function useHistory(){
  const [history,set]=useState(readHistory)
  const [memory,temporary]=useState(false)
  useEffect(()=>{
    try{
      if(history.length) localStorage.setItem(key,JSON.stringify(history))
      else localStorage.removeItem(key)
    }catch{temporary(true)}
    if(!history.length)return
    const delay=Math.max(1,Math.min(...history.map(t=>t.at+TTL-Date.now()))+1)
    const id=setTimeout(()=>set(r=>recent(r,valid)),delay)
    return ()=>clearTimeout(id)
  },[history])
  useEffect(()=>{
    function refresh(){if(!document.hidden)set(r=>recent(r,valid))}
    function sync(e:StorageEvent){if(e.key===key||e.key===null)set(readHistory())}
    window.addEventListener('storage',sync)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{window.removeEventListener('storage',sync);document.removeEventListener('visibilitychange',refresh)}
  },[])
  return {history:recent(history,valid),memory,add:(id:string)=>set(r=>recent([{id,at:Date.now()},...r],valid)),clear:()=>set([])}
}

export function usePreview(enabled:boolean,selection:Selection) {
  const [attempt,retry]=useState(0)
  const [receipt,save]=useState<{token:string,state:ScreenState}|null>(null)
  const [error,fail]=useState<string|null>(null)
  const token=JSON.stringify([selection.origin_id,selection.site_id,selection.event,attempt])
  const ctrl=useRef<ReturnType<typeof createStatusController>|null>(null)
  function clear(){ctrl.current?.reset();save(null);fail(null)}
  useEffect(()=>{
    if(!enabled||!live){save(null);fail(null);return}
    let active=true
    const io=new AbortController()
    const control=createStatusController({
      clearRoute:()=>{if(active)save(null)},
      onState:state=>{if(active)save({token,state})}
    })
    ctrl.current=control
    function reset(){
      io.abort()
      control.reset()
      fail(null)
    }
    function offline(){io.abort();control.reset('offline');fail(null)}
    function hidden(){if(document.hidden)reset()}
    function restored(e:PageTransitionEvent){if(e.persisted)reset()}
    document.addEventListener('visibilitychange',hidden)
    window.addEventListener('pagehide',reset)
    window.addEventListener('pageshow',restored)
    window.addEventListener('offline',offline)
    navigator.serviceWorker?.addEventListener('controllerchange',reset)
    const limit=setTimeout(()=>{if(!io.signal.aborted){io.abort();fail('接続が時間切れになりました。')}},8000)
    async function request(){
      save(null);fail(null)
      if(document.hidden){reset();return}
      if(!navigator.onLine){offline();return}
      if(navigator.serviceWorker?.controller){fail('検査用の新しいポートで起動してください。');return}
      try{
        const options=await loadOptions(io.signal)
        if(!active||io.signal.aborted)return
        if(places.dataset!==DATASET||!places.sites.every(x=>options.sites[x.id]===x.name)||
           !places.origins.every(x=>options.origins[x.id]===x.name))throw new Error('data')
        clearTimeout(limit)
        await control.run(selection)
      }catch{
        if(active&&!io.signal.aborted){clearTimeout(limit);fail('API または地点情報を確認できません。')}
      }
    }
    void request()
    return ()=>{
      active=false;clearTimeout(limit);io.abort();control.dispose();ctrl.current=null
      document.removeEventListener('visibilitychange',hidden)
      window.removeEventListener('pagehide',reset);window.removeEventListener('pageshow',restored)
      window.removeEventListener('offline',offline)
      navigator.serviceWorker?.removeEventListener('controllerchange',reset)
    }
  },[enabled,token,selection])
  return {state:enabled&&receipt?.token===token?receipt.state:null,error,refresh:()=>{clear();retry(i=>i+1)},clear}
}
