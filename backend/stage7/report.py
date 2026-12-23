"""オフラインで読める検査記録。背景タイルや外部JSを要求しない。"""
from html import escape as esc
import shapely as sh


def render(tmp,m,summary,result,records,visited,xy,g,tags,streets,seg,deck,states):
    def figure(r):
        center=sh.Point(*m.METRIC.transform(*r["point"]))
        gap=r["status"]=="graph_gap"
        scale=3 if gap else 9
        def pos(p):
            return (200+(p[0]-center.x)*scale,115-(p[1]-center.y)*scale)
        def line(a,b,color,width,dash=""):
            x,y=pos(a)
            u,v=pos(b)
            return f'<line x1="{x:.1f}" y1="{y:.1f}" x2="{u:.1f}" y2="{v:.1f}" stroke="{color}" stroke-width="{width}" {dash}/>'
        svg=['<svg viewBox="0 0 400 230" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="乗降点近くの道路網の模式図"><rect width="400" height="230" fill="#f1f5f4"/>']
        above=[]
        for j in sorted(streets.query(center,predicate="dwithin",distance=245/scale)):
            a,b=seg[j]
            walking=any(x.get("highway") in ("footway","pedestrian","path","steps") for x in tags[a,b])
            selected=[g["nodes"][a],g["nodes"][b]]==r.get("parent_osm") or (gap and a in visited and b in visited)
            if selected:
                above.append(line(xy[a],xy[b],"#087569",5))
            else:
                svg.append(line(xy[a],xy[b],"#80ada6" if walking else "#9aaab8",2 if walking else 4))
        svg.extend(above)
        for osm in r.get("crossings",[]):
            a,b=[g["nodes"].index(i) for i in osm["osm"]]
            svg.append(line(xy[a],xy[b],"#ae4153",5))
        if "projected" in r:
            p=m.METRIC.transform(*r["projected"])
            svg.append(line(center.coords[0],p,"#943a00",2,'stroke-dasharray="4 3"'))
            x,y=pos(p)
            svg.append(f'<rect x="{x-5:.1f}" y="{y-5:.1f}" width="10" height="10" fill="#fff" stroke="#087569" stroke-width="3"/>')
        svg.append('<circle cx="200" cy="115" r="7" fill="#1757ae" stroke="white" stroke-width="2"/>')
        dist=20 if gap else 5
        svg.append(f'<rect x="8" y="192" width="90" height="32" fill="white"/><path d="M16 214h{dist*scale}" stroke="#162e40" stroke-width="2"/><text x="16" y="208" font-size="13">{dist} m</text><text x="360" y="22" fill="#143549" font-size="14">北 ↑</text></svg>')
        return "".join(svg)

    def table(cols,data):
        return '<div class="scroll"><table><thead><tr>'+''.join("<th>"+esc(h)+"</th>" for h in cols)+'</tr></thead><tbody>'+''.join(
            '<tr>'+''.join("<td>"+esc(str(c))+"</td>" for c in row)+'</tr>' for row in data)+'</tbody></table></div>'
    html=['''<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Safe Root｜STEP 7　道路接続の試験結果</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f4f6f7;color:#1b3445;font:15px/1.7 "Yu Gothic UI",Meiryo,sans-serif}
main{max-width:1080px;margin:auto;padding:24px 20px 60px}header{background:#102f45;color:white;padding:26px 24px;border-radius:12px}
header b{letter-spacing:.09em;color:#97e6d4}header p{margin:5px 0;color:#e0edf2}h1{margin:4px 0;line-height:1.45;font-size:clamp(23px,3.5vw,33px)}
h2{margin:28px 0 12px;font-size:21px}p{margin:9px 0}a{color:#085972}nav{display:flex;flex-wrap:wrap;gap:22px;padding:14px 0}
strong{color:#0c5c54}aside{border-left:4px solid #cd7c26;padding:12px 16px;background:#fff3da;border-radius:3px}
.scroll{overflow:auto}table{width:100%;border-collapse:collapse;background:white;font-size:14px}td,th{padding:9px 11px;text-align:right;border-bottom:1px solid #dae3e6;white-space:nowrap}
td:first-child,th:first-child{text-align:left}th{background:#dce8ed}tr:hover{background:#eefaf7}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,390px),1fr));gap:14px;margin-top:12px}
article{background:white;border:1px solid #dce3e6;border-radius:10px;overflow:hidden;break-inside:avoid}article div{padding:12px 16px}
h3{font-size:17px;margin:0}small,footer{color:#4c6575}svg{display:block;width:100%}summary{cursor:pointer;padding:10px;font-weight:bold;background:white}
footer{font-size:13px;margin-top:22px}code{font-size:13px}@media print{body{background:white}main{padding:0}.grid{grid-template-columns:1fr 1fr}td,th{font-size:10px;padding:4px}nav{display:none}}
</style><main><header><b>SAFE ROOT　 /　 STEP 7　・　開発検証用</b><h1>乗降点の接続と経路の比較</h1>
<p>対象データ 2026-12-20　／　資料版 2026-12-21　／　開設・現地の通行状況は不明</p></header>
<nav><a href="#events">災害別の比較</a><a href="#pending">接続を見送った地点</a><a href="#trial">仮想起点</a><a href="#deck">海老名駅</a></nav>
<aside>避難案内には使用できません。試験は歩行区間上の仮想点から施設側の道路点までです。乗降位置から仮想点、施設側の道路点から施設内部までの移動は含みません。</aside>''']
    html.append(f'<h2 id="events">01　災害別の比較</h2><p>仮想起点 <strong>{summary["trial_origins"]}件</strong>　分割対象 <strong>{summary["split_segments"]}区間</strong>　既存の駅経路 <strong>{result["regressions"]}件</strong> で距離・調整後コストの一致を確認しました。</p>')
    html.append(table(["災害","試算数","通常到達","調整後も重複あり","接触辺を除外して到達","除外時に出発不能な起点"],
        [[name,s["tests"],s["reachable"],s["adjusted_positive_overlap"],s["zero_test_reachable"],s["zero_test_blocked_at_origin"]]
         for name,s in zip(["洪水","土砂災害"],summary["events"].values())]))
    html.append('''<p>通常の試算では道路長に区域重複長の3倍を加えて比較します。別の試験では、該当区域との重複または点接触がある区間を両方向・並行辺ごと除きました。区域外の安全性は判定していません。</p>
<p>洪水データは flood10 が4,685件、flood20 は0件です。収録範囲は未確定です。土砂災害データは390件です。</p>
<h2 id="pending">02　接続を見送った地点</h2>
<p>青丸は乗降位置、緑の太線は検査した歩行区間または孤立した歩行路、赤線は検査線に触れた車道等の中心線です。破線は位置関係を示し、歩行経路ではありません。図は道路網の抜粋です。</p><div class="grid">''')
    for r in records:
        if r["status"] not in ("road_conflict","graph_gap"):
            continue
        if r["status"]=="graph_gap":
            body="9候補は同じ12点の中にあり、外部への辺がありません。一般道側出入口と歩行経路の曲がり角を確認するまで接続を見送ります。"
        else:
            names="、".join(esc(t["name"]) for t in r["crossings"])
            body=f'投影先まで約{r["distance_m"]:.1f} m。検査線が{names}に接触します。乗降側の歩道を別の区間として特定する必要があります。'
        html.append(f'<article>{figure(r)}<div><h3>{esc(r["name"])}</h3><small>{esc(r["id"])}　{r["point"][1]:.7f}, {r["point"][0]:.7f}</small><p>{body}</p></div></article>')
    html.append('</div>')
    trials={(z["id"],z["event"]):z for z in result["trials"]}
    items=[]
    for row in records:
        if row["status"]!="split_trial":
            continue
        f=trials[row["id"],"flood"]
        s=trials[row["id"],"slide"]
        values=[z["adjusted_overlap_m"] for z in f["rows"] if z["reachable"]]
        items.append([row["name"]+(" "+row["ref"]+"番" if row["ref"].isdigit() else ""),row["id"],
                      f'{row["distance_m"]:.2f}',f["zero_test_reachable"],s["zero_test_reachable"],
                      f"{min(values):,.1f}" if values else "—"])
    html.append('<h2 id="trial">03　歩道上に置いた仮想起点</h2><p>洪水・土砂の件数は、該当区域に触れる道路を除外した後の到達施設数です。右端は調整後の洪水の試算結果のうち、重複長が最小だった値です。</p>')
    html.append(table(["名称","OSM ID","投影距離 m","洪水","土砂","洪水の重複長 m"],items))
    html.append('<h2 id="deck">04　海老名駅の独立試験</h2><p>各欄は洪水／土砂の順です。構造物の例外は試験時だけ有効です。19件の確認メモを自動的な経路許可には使っていません。</p>')
    vals={(z["id"],z["event"]):z for z in result["station"]}
    items=[]
    for o in deck["origins"]:
        key=o["id"]
        def cell(k):
            return "／".join(str(vals[key,e][k]["reachable"]) for e in ("flood","slide")) if k in vals.get((key,"flood"),{}) else "—"
        items.append([key+" "+o["name"],states[key],*[cell(k) for k in ["baseline","omit_all","local_only","local_no_steps","entry_test"]]])
    html.append(table(["駅起点","記録","通常","全構造物除外","歩行橋のみ残す","さらに階段除外","入口も残す"],items))
    html.append('''<p>「入口も残す」は周辺の歩行橋候補に改札前の1区間だけを追加した独立条件です。階段の除外は段差やバリアフリーの検査を含みません。</p>
<footer>道路図 © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors（ODbL）</a> ／ 国土地理院・国土交通省・神奈川県・厚木市・海老名市のデータを使用。表示は静的な試算結果です。</footer></main></html>''')
    (tmp/"report.html").write_text("\n".join(html),encoding="utf-8")
