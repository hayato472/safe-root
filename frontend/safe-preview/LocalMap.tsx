import {useEffect, useLayoutEffect, useRef, useState} from 'react'
import places from './places.json'
import cartography from './cartography.json'
import {I} from './Icons'

export type Site=typeof places.sites[number]
export type Origin=typeof places.origins[number]
type Props={origin:Origin,chosen:Site,small?:boolean,onSelect?:(s:Site)=>void,find?:()=>void}
const layers = Object.fromEntries(Object.entries(cartography).map(([k,d])=>[k,new Path2D(d)]))
const clamp=(n:number,l:number,r:number)=>Math.min(Math.max(n,l),r)

export function LocalMap({origin,chosen,onSelect,small=false,find}:Props) {
  const map=useRef<HTMLDivElement>(null)
  const canvas=useRef<HTMLCanvasElement>(null)
  const [[w,h],size]=useState([370,310])
  const [[dx,dy,z],position]=useState([0,0,1])
  const drag=useRef<number[]|null>(null)
  useLayoutEffect(()=>{
    const el=map.current!
    const resize=()=>size([el.clientWidth||370,el.clientHeight||310])
    const ro=new ResizeObserver(resize)
    resize();ro.observe(el);return ()=>ro.disconnect()
  },[])
  useEffect(()=>position([0,0,1]),[origin.id,chosen.id])
  const a=origin.xy,b=chosen.xy
  const top=small?18:65
  const free=h-top-25
  const base=Math.min((w-92)/Math.max(Math.abs(a[0]-b[0]),small?1450:3050),
    Math.max(70,free-48)/Math.max(Math.abs(a[1]-b[1]),small?720:1370))
  const scale=z*base
  const x=clamp((a[0]+b[0])/2+dx,0,7170)
  const y=clamp((a[1]+b[1])/2+dy,0,6657)
  const ox=w/2-x*scale,oy=top+free/2-y*scale
  const screen=([x,y]:number[])=>[ox+x*scale,oy+y*scale]
  useLayoutEffect(()=>{
    const el=canvas.current!
    const ratio=Math.min(devicePixelRatio||1,2)
    el.width=w*ratio;el.height=h*ratio
    const ctx=el.getContext('2d')!
    ctx.setTransform(ratio*scale,0,0,ratio*scale,ratio*ox,ratio*oy)
    ctx.fillStyle='#edf0e7'
    ctx.fillRect(0,0,7170,6657)
    ctx.lineCap='round';ctx.lineJoin='round'
    const paint=(name:string,color:string,width=0)=>{
      if(!width){ctx.fillStyle=color;ctx.fill(layers[name]);return}
      ctx.strokeStyle=color;ctx.lineWidth=width/scale;ctx.stroke(layers[name])
    }
    paint('park','#c3dfbe');paint('stream','#9ed4e7',1.3);paint('water','#a7d9ed')
    paint('walk','#fffefc',Math.min(3.6,0.93+scale*1.6))
    paint('main','#e2c88b',3.5);paint('main','#ffecb6',2.4)
    paint('rail','#90a1a7',1.55)
    ctx.setLineDash([3/scale,3/scale]);paint('rail','#fff',0.8)
  },[w,h,scale,ox,oy])
  const visible=([x,y]:number[])=>x>=14&&x<w-12&&y>top-4&&y<h-19
  const [sx,sy]=screen(a)
  const occupied=[[sx,sy]]
  const chosenFirst=small?[chosen]:[chosen,...places.sites.filter(s=>s.id!==chosen.id)]
  const pins=chosenFirst.map(p=>{
    const [left,top]=screen(p.xy)
    if(!visible([left,top]))return null
    const active=p.id===chosen.id
    if(!active&&occupied.some(([x,y])=>Math.hypot(x-left,y-top)<34))return null
    occupied.push([left,top])
    const mark=<span className={'teardrop '+(active?'selected':'')}><I n={active?'flag':'shelter'} s={active?17:15}/></span>
    return onSelect?<button className={'pin '+(active?'front':'')} key={p.id} style={{left,top}} aria-label={p.name+'を確認'} onClick={()=>onSelect(p)}>{mark}</button>:
      <span key={p.id} style={{left,top}} className="pin front">{mark}</span>
  })
  function zoom(m:number){position([dx,dy,clamp(z*m,0.65,5)])}
  return <div className={'map '+(small?'mini':'')} ref={map}>
    <canvas ref={canvas} aria-label="厚木市・海老名市の参考地図。出発地点は青い丸、選択施設は赤い旗" role="img"
      onPointerDown={e=>{if(!small){e.currentTarget.setPointerCapture(e.pointerId);drag.current=[e.clientX,e.clientY,dx,dy]}}}
      onLostPointerCapture={()=>{drag.current=null}}
      onPointerMove={e=>{if(!drag.current||!e.currentTarget.hasPointerCapture(e.pointerId))return
        const [a0,b0,u,v]=drag.current
        position([clamp(u+(a0-e.clientX)/scale,-3800,3800),clamp(v+(b0-e.clientY)/scale,-3800,3800),z])}}/>
    {places.stations.map(p=>{
      const [left,top]=screen(p.xy)
      return visible([left,top])&&left>28&&left<w-36?<span key={p.name} className="station" style={{left,top}}><I n="train" s={12}/>{p.name}</span>:null
    })}
    {pins}
    {visible([sx,sy])&&<span className="me" style={{left:sx,top:sy}}/>}
    {!small&&<>
      <button className="find" onClick={find}><I n="find"/> キーワードで場所を検索 <I n="right" s={16}/></button>
      <div className="zoom">
        <button aria-label="拡大" onClick={()=>zoom(1.35)}><I n="plus" s={18}/></button>
        <button aria-label="縮小" onClick={()=>zoom(1/1.35)}><I n="minus" s={18}/></button>
        <button aria-label="表示位置を戻す" onClick={()=>position([0,0,1])}><I n="location" s={18}/></button>
      </div>
    </>}
    <a className="osm" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
  </div>
}
