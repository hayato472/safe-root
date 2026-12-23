"""静的HTML。地図、外部JS、経路の座標列は含めない。"""
from html import escape as h


def table(labels,rows):
    return '<div class="scroll"><table><thead><tr>'+''.join(f'<th>{h(x)}</th>'for x in labels)+'</tr></thead><tbody>'+''.join(
        '<tr>'+''.join(f'<td>{h(str(x))}</td>' for x in r)+'</tr>'for r in rows)+'</tbody></table></div>'


def render(dst,s,g,data):
    f=s["events"]["flood"]
    a=s["events"]["slide"]
    diag=s["flood_diagnostic"]
    def m(x):
        return "—" if x is None else f"{x/1000:,.3f}"
    html=['''<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Safe Root | 災害区域を避ける経路の検査</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f4f6f8;color:#172f43;font:15px/1.75 "Yu Gothic UI",Meiryo,sans-serif}
main{max-width:1080px;margin:auto;padding:25px 18px 65px}header{background:#112f45;color:white;padding:25px;border-radius:10px}
header b{color:#91e1d2;letter-spacing:1.6px;font-size:14px}h1{font-size:clamp(22px,4vw,32px);line-height:1.5;margin:5px 0}header p{margin:0;color:#e0edf6}
aside{background:#fff1d7;border-left:4px solid #c68330;padding:14px 18px;margin:16px 0}
h2{font-size:21px;line-height:1.45;margin:32px 0 10px}h3{font-size:17px}p{margin:8px 0}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));gap:14px}
article{border-radius:10px;background:white;padding:16px 20px;border:1px solid #d6e0e9}article strong{font-size:30px;display:block;line-height:1.4;margin:3px 0}
article p,small,footer{color:#4b6070;font-size:14px}.track{margin:14px 0 10px;border-radius:5px;height:8px;background:#e3ebf0}
.track div{height:100%;background:#227480;border-radius:5px}table{width:100%;border-collapse:collapse;background:white;font-size:14px}
th,td{text-align:right;border-bottom:1px solid #dfe6ed;padding:10px 12px;white-space:nowrap}th{background:#dce8ee}th:first-child,td:first-child{text-align:left}
tr:hover{background:#eff9f8}.scroll{overflow:auto}details{background:white;border:1px solid #d5dfe7;border-radius:8px;margin:8px 0;padding:10px 14px;break-inside:avoid}
summary{cursor:pointer;font-weight:bold}summary span{color:#536a7a;font-size:13px;font-weight:normal}footer{margin-top:26px}
a{color:#105e7a}@media print{body{background:white}main{padding:0}article{break-inside:avoid}th,td{font-size:10px;padding:4px}}
</style></head><body><main><header><b>SAFE ROOT　 /　 STEP 8　・　開発検査</b>
<h1>災害区域に触れる道路を除いた場合の比較</h1>
<p>海老名・厚木・本厚木周辺　｜　取得分 2026-12-20　｜　資料版 2026-12-21</p></header>
<aside>避難案内には使用できません。収録範囲、現在の通行可否、開設状況は未確認です。検査は仮想道路点から施設側の道路点までで、乗降位置・施設内部までの移動は含みません。</aside>
<h2>01　道路網に経路が残った組み合わせ</h2><div class="grid">''']
    for label,n,more in [("洪水",f["trial_candidates"],"全起点が想定区域内。通常の最短経路への自動切り替えは行いません。"),
                         ("土砂災害",a["trial_candidates"],"土砂災害の区域と重なる辺、点で触れる辺を両方向とも除外しました。"),
                         ("土砂災害＋構造物除外",a["without_structures_reachable"],"橋・トンネル・階層のタグが付いた構造物の辺も除いた、別の試験です。")]:
        html.append(f'<article><b>{label}</b><strong>{n} / 132</strong><div class="track"><div style="width:{100*n/132:.2f}%"></div></div><p>{more}</p></article>')
    html.append(f'''</div><small>11起点 × 各災害に対応する12施設。到達件数は災害時の安全性を示す数値ではありません。</small>
<h2>02　土砂災害で前回の重複を解消した組み合わせ</h2>
<p>従来は区域重複の長さの3倍を距離に加えて比較していました。今回は当該区域への接触を先に除き、残った道路の中で距離を最小化しました。</p>''')
    html.append(table(["起点","対象の施設","前回 m","前回の重複 m","今回 m","増加 m"],
       [[q["name"],q["target"],m(q["before_mm"]),m(q["before_overlap_mm"]),m(q["after_mm"]),m(q["extra_mm"])] for q in s["changed_cases"]]))
    html.append(f'''<p>今回の土砂災害の試算で、構造物を含むものは{a["with_structures"]}件、階段を含むものは{a["with_steps"]}件です。件数は重複します。</p>
<h2>03　洪水で案内を出さない理由</h2>
<p>乗降位置と仮想起点の両方が11件とも想定区域内でした。洪水の対象12施設のうち、施設側道路点が区域に重なるものは{f["site_road_contacts"]}件です。施設の指定や建物の利用可否と、平面上の位置判定は別です。</p>
<p>接続点・施設代表点が区域外の2施設に限り、区域から一度出た後に再び入らない条件を分析しました。出発側に重複が残った結果は{diag["single_exit_with_overlap"]}件、条件を満たす経路なしは{diag["no_single_exit"]}件でした。どちらも案内候補は生成しません。</p>
<p>境界の通過が一度と確認できる退出辺は{diag["exits"]:,}本で、曖昧な{diag["excluded_ambiguous"]}本を除外しました。退出の検査は1本の道路上での出入りも対象です。</p>
<h2>04　起点ごとの土砂災害の試験</h2>
<p>起点名を選ぶと施設ごとの距離が開きます。中間閉鎖は各経路の距離の半分にある1区間を個別に閉じた場合です。構造物除外とは別々に試験しました。「—」はその条件で到達できなかったことを表します。</p>''')
    sites={x["id"]:x["name"] for x in g["sites"]}
    origins={x["id"]:x for x in g["trial_origins"]}
    for row in data["trials"]:
        if row["event"]!="slide":
            continue
        o=origins[row["id"]]
        title=o["name"]+("　"+o["ref"]+"番" if o["ref"].isdigit() else "")
        num=sum(x['without_structures_mm'] is not None for x in row['rows'])
        html.append(f'<details><summary>{h(title)}　<span>{h(o["id"])}　｜　構造物除外後 {num} / 12</span></summary>')
        rows=[]
        for x in row["rows"]:
            y=x["candidate"] or {}
            rows.append([sites[x["id"]],m(y.get("length_mm")),y.get("steps","—"),y.get("structures","—"),
                         m(x["without_structures_mm"]),m((x["closure"] or {}).get("after_mm"))])
        html.append(table(["施設名","接触除外 m","階段辺","構造物辺","構造物除外 m","中間閉鎖 m"],rows)+'</details>')
    html.append(f'''<footer>道路網と数値の照合は{s["pairs_checked"]}通り。中間閉鎖後に経路あり {a["rerouted"]} / {a["closure_tests"]}。<br>
「その他の河川」の想定最大規模の原本{s["flood20_control"]["source_features"]:,}件のうち、取得範囲と交差するものは0件でした。0件はリスクなしを意味しません。<br>
出典　<a href="https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-A31b-2025.html">国土数値情報 A31b</a> ／ <a href="https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-A33-2025.html">A33</a> ／ <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors（ODbL）</a> ／ 国土地理院・神奈川県・厚木市・海老名市</footer></main></body></html>''')
    (dst/"report.html").write_text("\n".join(html),encoding="utf-8")
