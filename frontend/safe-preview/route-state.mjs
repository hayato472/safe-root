/** 開発検査用。外部データをHTMLとして挿入しない。React側は onState に画面リセット処理を渡す。 */
export const DATASET="step8-5c059b8e701e61b7";
export const SCHEMA="safe-root.route-status.v1";
export const labels=Object.freeze({
  idle:"地点と災害種別を選んでください。",
  pending:"指定された条件を確認しています。",
  origin_zone_contact:"出発側が想定区域に重なるため、区域を避ける経路を提示できません。",
  destination_zone_contact:"到着側が想定区域に重なるため、区域を避ける経路を提示できません。",
  mapped_avoidance_trial:"収録区域への接触を避けた試算があります。通行可否と開設状況は未確認です。",
  no_departure_edge:"条件に合う出発区間がありません。",
  excluded_edges_block_route:"指定の区間を除外すると到達できません。",
  network_disconnected:"今回の道路網と閉鎖条件では到達できません。",
  origin_unverified:"出発位置と道路の接続が未確定です。",
  site_not_eligible:"選択した施設は、この災害の試験対象に含まれていません。",
  no_eligible_site:"この災害に対応する施設の記録がありません。",
  unknown_event:"この災害種別は対象外です。",
  unknown_site:"指定された施設は今回の一覧にありません。",
  unknown_origin:"指定された起点は今回の一覧にありません。",
  version_mismatch:"資料の版が一致しません。表示を取り消しました。",
  data_unavailable:"検査データを照合できません。",
  invalid_request:"指定された条件を読み取れません。",
  internal_error:"判定処理に失敗しました。",
  timeout:"応答が時間内に届きませんでした。",
  network_error:"通信に失敗しました。",
  invalid_response:"応答の内容を照合できません。",
  offline:"接続が切れたため、判定を取り消しました。",
  reset:"条件が変わったため、前の判定を取り消しました。"
});

const expectedHttp={
  origin_zone_contact:200,destination_zone_contact:200,no_departure_edge:200,
  mapped_avoidance_trial:200,excluded_edges_block_route:200,network_disconnected:200,
  origin_unverified:200,site_not_eligible:200,no_eligible_site:200,
  unknown_site:404,unknown_origin:404,version_mismatch:409,unknown_event:422,
  data_unavailable:503,internal_error:500
};
const pairStates=new Set(["origin_zone_contact","destination_zone_contact","mapped_avoidance_trial",
  "no_departure_edge","excluded_edges_block_route","network_disconnected"]);
const fields=["schema","dataset","request_id","selection","status","reason","origin_contact",
  "destination_contact","review_only","coverage_confirmed","opening_status","public_guidance","guidance"];
const keysAre=(obj,list)=>!!obj&&typeof obj==="object"&&!Array.isArray(obj)&&
  Object.keys(obj).length===list.length&&list.every(k=>Object.hasOwn(obj,k));
const selectionKeys=["origin_id","event","site_id"];

export function validateResponse(envelope, request){
  const b=envelope?.body;
  if(!keysAre(b,fields)||b.schema!==SCHEMA||b.review_only!==true||b.public_guidance!==false||
     b.guidance!==null||b.coverage_confirmed!==false||b.opening_status!=="unknown"||
     typeof b.status!=="string"||!Object.hasOwn(expectedHttp,b.status)||expectedHttp[b.status]!==envelope.http||
     b.request_id!==request.request_id||!keysAre(b.selection,selectionKeys)||
     !selectionKeys.every(k=>b.selection[k]===request[k]))return null;
  if(b.status!=="version_mismatch" && (b.dataset!==DATASET||b.dataset!==request.dataset))return null;
  if(typeof b.dataset!=="string")return null;
  if(b.status==="origin_unverified"){
    if(!["road_conflict","graph_gap","station_trial_only"].includes(b.reason))return null;
  }else if(b.reason!==null)return null;
  const a=b.origin_contact, z=b.destination_contact;
  if(pairStates.has(b.status)){
    if(!["flood","slide"].includes(request.event)||typeof a!=="boolean"||typeof z!=="boolean"||
       (a!==(b.status==="origin_zone_contact"))||((!a&&z)!==(b.status==="destination_zone_contact")))return null;
  }else if(a!==null||z!==null)return null;
  // 画面への受け渡しも許可した値に限定。未知の応答から地図データを読み込まない。
  return Object.freeze({status:b.status,origin_contact:a,destination_contact:z,reason:b.reason});
}

export async function postStatus(q,signal){
  const res=await fetch("/api/dev/route-status",{
    method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",
    redirect:"error",body:JSON.stringify(q),signal
  });
  if(!/^application\/json(?:;|$)/i.test(res.headers.get("content-type")||"")||
     !/\bno-store\b/i.test(res.headers.get("cache-control")||""))return null;
  try{return {http:res.status,body:await res.json()}}catch{return null}
}

export function createStatusController({send=postStatus,clearRoute,onState,timeoutMs=8000}){
  if(typeof clearRoute!=="function"||typeof onState!=="function"||!Number.isSafeInteger(timeoutMs)||
     timeoutMs<1||timeoutMs>120000)throw new TypeError("画面リセット処理または待ち時間が不正です");
  const nonce=Array.from(globalThis.crypto.getRandomValues(new Uint8Array(12)),
       x=>x.toString(16).padStart(2,"0")).join("");
  let serial=0, active=null, disposed=false;
  const emit=(status,details=null)=>{
    const text=labels[status]+(details?.origin_contact&&details?.destination_contact?" 到着側も区域に重なります。":"");
    onState(Object.freeze({status,text,details,guidance:null,public_guidance:false}));
  };
  function invalidate(){
    const prev=active;
    active=null;
    if(prev){
      clearTimeout(prev.timer);
      prev.finish({kind:"cancelled"});
      prev.abort.abort();
    }
    clearRoute();
  }
  function reset(why="reset"){
    if(disposed)return;
    invalidate();
    emit(["idle","reset","offline"].includes(why)?why:"reset");
  }
  async function run(choice){
    if(disposed)return;
    invalidate();
    if(!keysAre(choice,selectionKeys)||!selectionKeys.every(k=>typeof choice[k]==="string"&&choice[k].length>0)){
      emit("invalid_request");return;
    }
    const request=Object.freeze({origin_id:choice.origin_id,event:choice.event,site_id:choice.site_id,
                          dataset:DATASET,request_id:nonce+"-"+(++serial)});
    const op={abort:new AbortController(),deadline:Date.now()+timeoutMs};
    const stop=new Promise(resolve=>{op.finish=resolve});
    active=op;
    op.timer=setTimeout(()=>op.finish({kind:"timeout"}),timeoutMs);
    emit("pending");
    const response=Promise.resolve().then(()=>op===active?send(request,op.abort.signal):null)
      .then(value=>({kind:"reply",value}),()=>({kind:"network_error"}));
    const winner=await Promise.race([response,stop]);
    if(disposed||active!==op)return;
    clearTimeout(op.timer);active=null;
    if(winner.kind==="timeout"||Date.now()>=op.deadline){
      op.abort.abort();emit("timeout");return;
    }
    if(winner.kind==="network_error"){emit("network_error");return}
    const data=validateResponse(winner.value,request);
    if(!data){
      const received=winner.value?.body;
      const wrongVersion=received?.request_id===request.request_id &&
            typeof received.dataset==="string" && received.dataset!==request.dataset;
      emit(wrongVersion?"version_mismatch":"invalid_response");return;
    }
    emit(data.status,data);
  }
  function dispose(){
    if(disposed)return;
    disposed=true;
    invalidate();
  }
  return Object.freeze({run,reset,dispose});
}
