"""ローカル専用のHTMLを生成。WebタイルやODPTのデータは使わない。"""
import json
from pathlib import Path
import geopandas as gpd
import shapely as sh


def read(p):
    return json.loads(p.read_text(encoding="utf-8-sig"))


def draw(fc):
    return json.loads(sh.to_geojson(sh.set_precision(fc,1e-6)))


def build(project,folder,base,out,roads,cfg,*,route_review=None,destination=None):
    library=project/"frontend/node_modules/leaflet"
    if not (library/"dist/leaflet.js").exists():
        print("地図のみ省略。frontend で npm ci 後、map を実行できます")
        return False
    data=dict(core=cfg["core"], outer=cfg["outer"],batch=folder.name)
    if route_review is not None:
        data["route_review"]=route_review
    for name in ["emergency_sites","shelters"]:
        data[name]=read(out/(name+".geojson"))["features"]
    data["admin"]=read(folder/"boundary.geojson")
    data["water"]=[]
    data["rail"]=[]
    data["stations"]=[]
    data["bus"]=[]
    data["flood"]=[]
    data["slide"]=[]
    outer=sh.box(*cfg["outer"])
    bus=out/"osm_bus_review.geojson"
    if bus.is_file():
        data["bus"]=read(bus)["features"]
    for f in read(base)["features"]:
        p=f["properties"]
        if not f.get("geometry"):
            continue
        if p.get("railway")=="station" and p.get("name") in cfg["stations"] and f["geometry"]["type"]=="Point":
            data["stations"].append([p["name"],f["geometry"]["coordinates"]])
            continue
        dest="water" if (p.get("natural")=="water" or p.get("waterway")) else (
            "rail" if p.get("railway")=="rail" else None)
        if dest:
            geom=sh.geometry.shape(f["geometry"])
            if not geom.is_valid:
                geom=sh.make_valid(geom)
            part=geom.intersection(outer)
            if not part.is_empty:
                data[dest].append(draw(part))
    for name,field,key in [("flood10","A31b_201","flood"),("flood20","A31b_201","flood"),
                           ("landslide","A33_002","slide")]:
        for f in read(folder/(name+".geojson"))["features"]:
            data[key].append([int(f["properties"][field]),f["geometry"]])
    # OSMの逆向きの辺を表示用だけまとめる。配布・分析用のジオメトリは変更しない。
    xy=roads.to_crs(4326)
    unique=~xy.geometry.normalize().duplicated()
    xy=xy.loc[unique]
    for key,sub in [("roads",xy),("flagged",xy.loc[xy.overlap_review])]:
        geom=sh.multilinestrings(sub.geometry.to_numpy()) if len(sub) else sh.MultiLineString([])
        data[key]=draw(geom)
    html=Path(__file__).with_name("map_template.html").read_text(encoding="utf-8")
    css=(library/"dist/leaflet.css").read_text(encoding="utf-8")
    js=(library/"dist/leaflet.js").read_text(encoding="utf-8").split("//# sourceMappingURL=")[0]
    license_text=(library/"LICENSE").read_text(encoding="utf-8")
    # JSONをインラインで埋め込む際に、タグと解釈される文字をエスケープ。
    payload=json.dumps(data,ensure_ascii=False,allow_nan=False,separators=(",",":")).replace("<",r"\u003c")
    html=html.replace("/*LEAFLET_CSS*/",css).replace("/*LEAFLET_JS*/","/*"+license_text+"*/\n"+js)
    html=html.replace("/*BUNDLE*/",payload)
    (destination or out/"review.html").write_text(html,encoding="utf-8")
    return True
