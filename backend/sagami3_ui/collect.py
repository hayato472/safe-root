"""Safe Root の画面用追加資料。1件ずつ、市のページの現行リンクをたどる。"""
import csv
from datetime import datetime, timedelta, timezone
import hashlib
from html.parser import HTMLParser
import io
import json
import math
from pathlib import Path
import re
import time
import unicodedata
from urllib.parse import urljoin, urlsplit
from urllib.request import Request, urlopen, HTTPRedirectHandler, build_opener
from zipfile import ZipFile

JST=timezone(timedelta(hours=9))
Z=14
BBOX=[139.338,35.415,139.417,35.475]
A="https://www.city.atsugi.kanagawa.jp"
E="https://www.city.ebina.kanagawa.jp"
DEM="https://cyberjapandata.gsi.go.jp/xyz/dem/14/{x}/{y}.txt"
A_AED=A+"/soshiki/kyukyukyumeika/sinnpaisoseihoutoaed/53768.html"
E_AED=E+"/guide/kyukyu/1007244/1007314/aed/1002737.html"
DOCS={
    "aed/atsugi_city.pdf":(A_AED,"市公共施設AED"),
    "aed/atsugi_pref.pdf":(A_AED,"県施設AED"),
    "aed/atsugi_private.pdf":(A_AED,"市内事業所等AED"),
    "aed/ebina_public.pdf":(E_AED,"公共施設AED"),
    "aed/ebina_private.pdf":(E_AED,"一般事業所等AED"),
    "waypoints/atsugi.xlsx":(A+"/soshiki/hoikuka/1/3045.html","子育て施設一覧"),
    "waypoints/ebina.csv":(E+"/shisei/denshi/opendata/1017607.html","子育て施設一覧"),
}

def now():
    return datetime.now(JST).isoformat(timespec="seconds")

def pixel(lon,lat):
    scale=(1<<Z)*256
    px=math.floor((lon+180)/360*scale)
    py=math.floor((1-math.asinh(math.tan(math.radians(lat)))/math.pi)*scale/2)
    return px//256,py//256,px%256,py%256

def plan():
    w,s,e,n=BBOX
    x0,y0,*_=pixel(w,n)
    x1,y1,*_=pixel(e,s)
    jobs={f"dem/14/{x}/{y}.txt":(DEM.format(x=x,y=y),"")
          for x in range(x0,x1+1) for y in range(y0,y1+1)}
    return {**jobs,**DOCS}

def parse_tile(data):
    lines=data.decode("ascii").strip().splitlines()
    if len(lines)!=256:
        raise ValueError("標高タイルの行数が異なります")
    values=[]
    for line in lines:
        cells=line.split(",")
        if len(cells)!=256:
            raise ValueError("標高タイルの列数が異なります")
        row=[None if v.strip()=="e" else float(v) for v in cells]
        if any(v is not None and (not math.isfinite(v) or not -12000<=v<=10000) for v in row):
            raise ValueError("標高値を確認してください")
        values.append(row)
    return values

def validate(key,data):
    if key.endswith(".txt"):
        parse_tile(data)
    elif key.endswith(".pdf"):
        if not data.startswith(b"%PDF-") or b"%%EOF" not in data[-4096:]:
            raise ValueError("PDFの形式が異なります")
    elif key.endswith(".xlsx"):
        with ZipFile(io.BytesIO(data)) as z:
            if "xl/workbook.xml" not in z.namelist():
                raise ValueError("Excelファイルの形式が異なります")
    elif key.endswith(".csv"):
        for enc in ("utf-8-sig","cp932"):
            try:
                first,*rows=csv.reader(io.StringIO(data.decode(enc)))
                if rows and len(first)>2 and any("名称" in k or "施設名" in k for k in first):
                    return
            except (UnicodeError,ValueError,csv.Error):
                pass
        raise ValueError("子育て施設CSVのヘッダーを確認してください")

def dump(p,obj):
    temp=p.with_suffix(p.suffix+".tmp")
    temp.write_text(json.dumps(obj,ensure_ascii=False,indent=2,allow_nan=False),encoding="utf-8")
    temp.replace(p)

def norm(s):
    return re.sub(r"\s+","",unicodedata.normalize("NFKC",s))

class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links=[]
        self.href=None
    def handle_starttag(self,tag,attrs):
        if tag=="a":
            self.href=dict(attrs).get("href")
            self.text=[]
    def handle_data(self,data):
        if self.href:
            self.text.append(data)
    def handle_endtag(self,tag):
        if tag=="a" and self.href:
            self.links.append(("".join(self.text),self.href))
            self.href=None

def allowed(url):
    p=urlsplit(url)
    if p.scheme!="https" or p.netloc not in {urlsplit(site).netloc for site in (A,E,DEM)}:
        raise ValueError("取得先が提供元と異なるため保留")

class OfficialRedirect(HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        allowed(newurl)
        return super().redirect_request(req,fp,code,msg,headers,newurl)

def get(url):
    allowed(url)
    time.sleep(1)
    req=Request(url,headers={"User-Agent":"SafeRoot-University-Prototype/0.1 (local review)"})
    with build_opener(OfficialRedirect()).open(req,timeout=18) as resp:
        data=resp.read(12_000_001)
        if len(data)>12_000_000:
            raise ValueError("12MBを超えたため保留")
        return data

def find_url(page,html,keyword,key):
    parser=Links()
    try:
        parser.feed(html.decode("utf-8-sig"))
    except UnicodeDecodeError:
        parser=Links()
        parser.feed(html.decode("cp932"))
    matches={urljoin(page,href) for text,href in parser.links if norm(keyword) in norm(text)
             and urlsplit(href).path.lower().endswith(Path(key).suffix)}
    if len(matches)!=1:
        raise ValueError("該当リンクが一意に決まりません。ページを確認してください")
    url=matches.pop()
    allowed(url)
    if urlsplit(url).netloc!=urlsplit(page).netloc:
        raise ValueError("別ドメインのため保留")
    return url

def fetch(folder,request=get):
    folder.mkdir(exist_ok=True,parents=True)
    pages={}
    report={}
    ledger=folder/"inventory.json"
    prior=json.loads(ledger.read_text(encoding="utf-8")) if ledger.exists() else {}
    failures=0
    for key,(page,label) in plan().items():
        file=folder/key
        meta={"source":page,"label":label}
        try:
            if file.exists():
                data=file.read_bytes()
                validate(key,data)
                old=prior.get(key,{})
                if old.get("sha256") and old["sha256"]!=hashlib.sha256(data).hexdigest():
                    raise ValueError("保存後に内容変更あり。別の取得日を指定してください")
                meta.update({k:v for k,v in old.items() if k in ("url","fetched_jst")})
            else:
                if key.endswith(".txt") and failures>=3:
                    raise ValueError("標高取得が3回連続失敗したため保留")
                if label:
                    if page not in pages:
                        pages[page]=request(page)
                    url=find_url(page,pages[page],label,key)
                else:
                    url=page
                meta["url"]=url
                data=request(url)
                validate(key,data)
                file.parent.mkdir(exist_ok=True,parents=True)
                with file.open("xb") as f:
                    f.write(data)
                meta["fetched_jst"]=now()
            meta.update(status="checked_file",sha256=hashlib.sha256(data).hexdigest(),bytes=len(data))
            if key.endswith(".txt"):
                failures=0
        except Exception as ex:
            if key.endswith(".txt"):
                failures+=1
            meta.update(status="review",issue=str(ex)[:300])
            if prior.get(key,{}).get("sha256"):
                meta["sha256"]=prior[key]["sha256"]
        print(key,meta["status"],meta.get("issue",""),flush=True)
        report[key]=meta
        dump(ledger,{**prior,**report})
    return sum(row["status"]!="checked_file" for row in report.values())
