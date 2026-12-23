export async function postStatus(q,signal){
  const res=await fetch("/api/dev/route-status",{
    method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",
    redirect:"error",body:JSON.stringify(q),signal
  });
  if(!/^application\/json(?:;|$)/i.test(res.headers.get("content-type")||"")||
     !/\bno-store\b/i.test(res.headers.get("cache-control")||""))return null;
  try{return {http:res.status,body:await res.json()}}catch{return null}
}
