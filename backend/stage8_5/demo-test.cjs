"use strict";
// 生成されたHTMLの実際のハンドラーを簡易DOMでテスト。ブラウザの描画検査は含まない。
const vm=require("node:vm"),assert=require("node:assert/strict"),fs=require("node:fs");
const html=fs.readFileSync(process.argv[2],"utf8");
assert(!html.includes("@@FIXTURES@@")&&!html.includes("@@CONTROLLER@@"));
const nodes={};
function element(){
  return {textContent:"",value:"",dataset:{},children:[],
    add(el){this.children.push(el)},replaceChildren(...els){this.children=els}};
}
for(const [,id] of html.matchAll(/\bid="(\w+)"/g))nodes[id]=element();
nodes.data.textContent=html.split('type="application/json" id="data">')[1].split("</script>")[0];
const wire={};
const listen=(k,f)=>wire[k]=f;
const document={getElementById:id=>nodes[id],createElement:element,addEventListener:listen,hidden:false};
const ctx=vm.createContext({AbortController,crypto:globalThis.crypto,setTimeout,clearTimeout,document,
  window:{addEventListener:listen},Option:function(label,value){this.label=label;this.value=value}});
for(const [,src] of html.matchAll(/<script>([\s\S]+?)<\/script>/g))vm.runInContext(src,ctx);
const state=()=>nodes.code.textContent;
const wait=ms=>new Promise(done=>setTimeout(done,ms));
async function main(){
  assert.equal(nodes.origin.children.length,19);assert.equal(nodes.site.children.length,13);
  assert.equal(state(),"idle");
  nodes.trial.onclick();await wait(175);assert.equal(state(),"mapped_avoidance_trial");
  assert.equal(JSON.parse(nodes.json.textContent).guidance,null);
  nodes.event.onchange();assert.equal(state(),"reset");assert.equal(nodes.json.textContent,"応答なし");
  nodes.race.onclick();await wait(1200);
  assert.equal(state(),"origin_zone_contact");assert.equal(JSON.parse(nodes.json.textContent).selection.event,"flood");
  assert(nodes.log.children.some(x=>x.textContent.includes("旧応答を破棄")));
  for(const [k,expected] of [["held","origin_unverified"],["unsuited","site_not_eligible"],
                            ["failure","network_error"],["wrong","version_mismatch"]]){
    nodes[k].onclick();assert.equal(state(),"pending");await wait(175);assert.equal(state(),expected);
  }
  nodes.timeout.onclick();await wait(2650);
  assert.equal(state(),"timeout");assert.equal(nodes.json.textContent,"応答なし");
  nodes.both.onclick();document.hidden=true;wire.visibilitychange();await wait(160);
  assert.equal(state(),"reset");assert.equal(nodes.json.textContent,"応答なし");
  wire.pageshow({persisted:true});assert.equal(state(),"reset");
  console.log("HTMLロジック OK　遅延・消去・版不一致・時間切れ・非表示と復帰");
}
main().catch(e=>{console.error(e);process.exitCode=1});
