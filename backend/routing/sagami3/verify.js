"use strict";
// node verify.js [path/to/graph.json]  標準入力や通信に依存しない回帰テスト
const fs = require("node:fs");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const {RouteEngine} = require("./engine.js");

function fixtures(){
  // 直接路、重複の短い迂回路、さらに低コストだがランクの上がる迂回路
  const g={schema:1,review_only:true,nodes:[10,11,12,13],
    edges:[[0,1,0,100,100,100,2,0],[0,1,1,101,101,101,2,0],
      [0,2,0,75,10,10,3,2],[0,3,0,110,0,0,0,1],
      [1,0,0,100,0,0,0,0],[2,1,0,75,0,0,0,0],[3,1,0,110,0,0,0,0]],
    stations:[{id:"s",node:0,checked:false}],
    sites:[{id:"t",node:1,events:["flood","slide"],checked:true}]};
  const e=new RouteEngine(g);
  const q={station:"s",event:"flood"};
  for(const event of ["flood","slide"]){
    const a=e.query({...q,event});
    assert.deepEqual(a.shortest.edges,[0]);
    assert.deepEqual(a.adjusted.edges,[3,6]);
    assert.equal(a.guardApplied,true);
    assert.deepEqual(e.query({...q,event,omit:true}).adjusted.edges,[0]);
  }
  assert.deepEqual(e.query({...q,weight:0}).adjusted.edges,[0]);
  assert.equal(e.query({...q,checkedOnly:true}).status,"no_origin");
  assert.equal(e.query({...q,closed:[4]}).shortest.length,150);
  assert.equal(e.query({...q,closed:[0,2,3]}).status,"unreachable");
  assert.equal(e.query({...q,site:"x"}).status,"ineligible");
  assert.throws(()=>e.query({...q,closed:[-1]}));
  assert.throws(()=>e.query({...q,event:"invalid"}));
  g.stations[0].checked=true;
  assert.equal(e.query({...q,checkedOnly:true}).provisional,false);
  g.sites.push({id:"t2",node:0,events:["flood"]});
  assert.equal(e.query(q).shortest.length,0);
  assert.equal(e.query({...q,site:"t",closed:[0,2,3]}).status,"unreachable");
  g.sites[0].events=[];
  assert.equal(e.query({...q,event:"slide"}).status,"no_candidates");
  g.stations[0].node=1;
  g.sites[1].node=2;
  assert.equal(e.query({...q,closed:[0]}).status,"unreachable");
  // Worker 内で使用するメッセージの入出力を確認
  const replies=[],self={postMessage:m=>replies.push(m)};
  vm.runInNewContext(fs.readFileSync(require.resolve("./engine.js"),"utf8"),{self,performance});
  self.onmessage({data:{type:"init",graph:g}});
  self.onmessage({data:{id:7,query:q}});
  self.onmessage({data:{id:8,query:{...q,event:"test"}}});
  assert.deepEqual(replies.map(m=>m.type),["ready","result","error"]);
  assert.equal(replies[1].id,7);
}

function verifyGraph(g){
  const engine=new RouteEngine(g),rows=[],samples=[],distances=[];
  const destinations=new Map(g.sites.map(s=>[s.id,s]));
  assert.equal(destinations.size,g.sites.length);
  for(const st of g.stations)for(const event of ["flood","slide"]){
    const q={station:st.id,event};
    const a=engine.query(q);
    const row={station:st.id,event,status:a.status,candidates:a.choices.length,reachable:0,
      reduced:0,guarded:0,closure_test:"skipped"};
    rows.push(row);
    if(st.node==null){ assert.equal(a.status,"no_origin"); continue; }
    assert.equal(a.choices.length,g.sites.filter(t=>t.node!=null&&t.events.includes(event)).length);
    distances.push({station:st.id,event,values:Object.fromEntries(a.choices.map(x=>[x.id,x.mm]))});
    function check(result,choice,closed=-1){
      const end=destinations.get(choice.id);
      assert.equal(result.site,end.id);
      assert.equal(result.shortest.length,choice.mm);
      for(const [p,w] of [[result.shortest,0],[result.adjusted,3]]){
        let u=st.node,d=0,h=0,peak=0,special=0;
        for(const i of p.edges){
          const edge=g.edges[i];
          assert.equal(edge[0],u);
          if(closed!==-1)assert.notEqual(engine.pairs[i],engine.pairs[closed]);
          d+=edge[3];h+=edge[event==="flood"?4:5];
          peak=Math.max(peak,edge[6]);special+=Number(!!(edge[7]&2));
          u=edge[1];
        }
        assert.equal(u,end.node);assert.equal(p.length,d);assert.equal(p.overlap,h);
        assert.equal(p.cost,d+w*h);assert.equal(p.maxRank,peak);assert.equal(p.special,special);
      }
      const b=result.shortest,c=result.adjusted;
      assert(c.length>=b.length && c.overlap<=b.overlap && c.cost<=b.length+3*b.overlap);
      assert(event==="flood"?c.maxRank<=b.maxRank:b.special>0||!c.special);
    }
    for(const choice of a.choices){
      const t=engine.query({...q,site:choice.id});
      if(choice.mm==null){assert.equal(t.status,"unreachable");continue;}
      check(t,choice);
      row.reachable++;
      if(t.guardApplied)row.guarded++;
      if(t.adjusted.overlap<t.shortest.overlap)row.reduced++;
      if(destinations.get(choice.id).name==="勝瀬文化センター"&&event==="flood"&&st.id==="OH32"){
        const stats=({length,overlap,maxRank})=>({distance_m:length/1000,overlap_m:overlap/1000,max_rank:maxRank});
        samples.push({station:st.name,site:destinations.get(choice.id).name,event,
                      shortest:stats(t.shortest),adjusted:stats(t.adjusted)});
      }
    }
    if(a.adjusted?.edges.length){
      const closed=a.adjusted.edges[Math.floor(a.adjusted.edges.length/2)];
      const t=engine.query({...q,site:a.site,closed:[closed]});
      if(t.status==="ok")check(t,t.choices.find(c=>c.id===a.site),closed);
      else assert.equal(t.status,"unreachable");
      row.closure_test=t.status;
    }
  }
  return {rows,samples,distances};
}

fixtures();
console.log(JSON.stringify({fixtures:"passed",...(process.argv[2]?verifyGraph(JSON.parse(fs.readFileSync(process.argv[2],"utf8"))):{})}));
