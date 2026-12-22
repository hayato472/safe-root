import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {draft,search,TTL,recent} from './logic.mjs'
import {DATASET} from './route-state.mjs'
const {origins,sites,dataset}=JSON.parse(readFileSync(new URL('./places.json',import.meta.url),'utf8'))
assert.equal(dataset,DATASET)
for(const [table,n] of [[origins,19],[sites,13]]){
  assert.equal(table.length,n)
  assert.equal(new Set(table.map(x=>x.id)).size,n)
  assert(table.every(x=>x.xy.length===2&&x.xy.every(Number.isFinite)))
}
assert.equal(search(origins,'旭町一丁目').length,2)
assert.equal(search(origins,'ＯＨ３２－Ｃ')[0].id,'OH32-C')
assert.equal(search(sites,'厚木南児童館')[0].id,'emergency:E1421200009201')
assert.equal(search(sites,'厚木市旭町２').length,1)
assert.equal(search(sites,'未登録').length,0)
const id=sites[0].id, now=2*TTL
assert.deepEqual(recent([{id,at:TTL},{id,at:now+1},{id:'unknown',at:now}], [id],now),[])
assert.deepEqual(recent([{id,at:TTL+1,phone:'not-retained'},{id,at:TTL+1}],[id],now),[{id,at:TTL+1}])
assert.deepEqual(recent(null,[id],now),[])
assert.equal(recent(sites.map(s=>({id:s.id,at:now})),sites.map(s=>s.id),now).length,8)
assert.throws(()=>draft([id],false));assert.throws(()=>draft(['A','A'],true))
assert.notDeepEqual(draft(['A','B'],false).path,draft(['B','A'],false).path)
for(const via of [[],['A'],['A','B'],['A','C','B']]){
  const normal=draft(via,false),alt=draft(via,true)
  assert.equal(alt.size,normal.size+2)
  assert.equal(alt.flags.length,via.length)
}
for(const file of ['main.tsx','Simulation.tsx','hooks.ts','LocalMap.tsx']){
  const text=readFileSync(new URL('./'+file,import.meta.url),'utf8')
  assert(!/tel:|sms:|navigator\.geolocation|navigator\.clipboard|dangerouslySetInnerHTML|\.serviceWorker\.register/.test(text))
}
console.log('UI OK  19 origins / 13 sites / history / selection / simulation')
