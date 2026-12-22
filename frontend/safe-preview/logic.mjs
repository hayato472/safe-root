export const TTL = 24*60*60*1000
// 検索語・座標・判定結果は保存しない。ID と選択した時刻だけを最長 24 時間表示する。
export function recent(input, valid, now=Date.now()) {
  if(!Array.isArray(input)) return []
  const used = new Set()
  const records = []
  for(const x of input) {
    if(!x || !valid.includes(x.id) || !Number.isSafeInteger(x.at) ||
       x.at>now || now-x.at>=TTL || used.has(x.id)) continue
    used.add(x.id)
    records.push({id:x.id,at:x.at})
  }
  return records.slice(0,8)
}
export const normalize = text => text.normalize('NFKC').toLowerCase().replace(/[\s・ー―\-－]/gu,'')
export function search(records, text) {
  const q = normalize(text)
  return records.filter(p=>[p.name,p.address||'',p.id].some(s=>normalize(s).includes(q)))
}
// ⑤〜⑦ 専用。実地の地図データは参照できない。グリッドを歩幅とは無関係な「マス」で数える。
const pins = {start:[1,6], A:[3,4], B:[6,5], C:[3,2], goal:[9,1]}
export function draft(stops, detour) {
  if(!Array.isArray(stops)||stops.length!==new Set(stops).size||stops.some(s=>!['A','B','C'].includes(s))) throw new Error('架空地点以外は選択できません')
  const path=[pins.start]
  for (const k of [...stops,'goal']) {
    const [x,y]=path.at(-1),[a,b]=pins[k]
    if(k==='goal') {
      path.push([x,3],[7,3])
      if(detour) path.push([7,4],[8,4],[8,3])
      path.push([a,3])
    } else path.push([a,y])
    path.push([a,b])
  }
  const size=path.slice(1).reduce((n,[x,y],i)=>n+Math.abs(x-path[i][0])+Math.abs(y-path[i][1]),0)
  return {path,size,flags:stops.map(k=>pins[k])}
}
