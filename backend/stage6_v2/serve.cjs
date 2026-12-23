"use strict";
// 位置情報テスト用。フォルダ・API・記録用画面は公開しない。
const fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const file=process.argv[2];
if(!file || path.basename(file)!=="origins.html")throw Error("生成済みの origins.html を指定してください");
const html=fs.readFileSync(file);
const server=http.createServer((req,res)=>{
  if(req.headers.host!=="127.0.0.1:8766"||req.url!=="/"||req.method!=="GET"){
    res.writeHead(404);res.end();return;
  }
  res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store",
    "X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"no-referrer",
    "Permissions-Policy":"geolocation=(self)","Content-Security-Policy":"frame-ancestors 'none'; base-uri 'none'; form-action 'none'"});
  res.end(html);
});
server.on("error",err=>{console.error("起動失敗",err.code);process.exitCode=1;});
server.listen(8766,"127.0.0.1",()=>console.log("このPC限定 http://127.0.0.1:8766/　終了は Ctrl+C。再生成後は再起動してください。"));
