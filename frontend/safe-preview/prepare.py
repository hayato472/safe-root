"""対象版のローカルデータから表示専用の軽量地図、地点名、施設情報を抽出。"""
import hashlib
import json
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
ROOT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else HERE.parents[1]
D = ROOT/'data/processed/sagami3/2026-12-20'
E = '2026-12-21'


def read(path, expected):
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != expected:
        raise ValueError(f"入力版が変わりました。更新内容を確認してください  {path.name}")
    return json.loads(raw.decode('utf-8-sig'))


def write(name, info):
    text = json.dumps(info, ensure_ascii=False, separators=(',', ':'), allow_nan=False)
    path = HERE/name
    if path.exists():
        if path.read_text('utf-8').strip() != text:
            raise ValueError(f"{name} が既存の版と異なります。上書きを中止しました")
    else:
        path.write_text(text, encoding='utf-8')


cases = read(D/'stage8_5'/E/'cases.json','4d7bb992d702aaaea844f50fa384e7884671f5893fe7b8740f2ab64fecce3495')
audit = read(D/'stage7'/E/'audit.json','41cae73057c7e763d1e2b6e23d51d6e4743d7edb2c356755f100d77eec586a48')
graph = read(D/'stage3_ui'/E/'graph.json','fda5f2a3c2368b8b642f0647ca5ea6be327246964634a50dbd9f80969c88545b')
exits = read(ROOT/'backend/station_exits/station-exits.json','4fe0ed99d4a363da8158431735a53d31555312a4829a13cf9cef7242a0abcf23')
features = read(ROOT/'data/raw/basemap/2026-12-20/features.geojson','646ed30a2d2be3c192983a2b3df8b5ad29bc508064da673016ca4909260d8d6e')['features']
cards = read(D/'stage3_ui'/E/'facility_cards.json','97a17a02117c9536ccf73da2fdf97f24c0d1eef416149ba49e91c35771b92ff0')['cards']
# 小範囲の表示用に約1m単位で丸める。距離や経路の計算には使用しない。
def point(p):
    return [round((p[0]-139.338)*90750),round((35.475-p[1])*110955)]


loc = {x['id']:point(x['point']) for x in [*audit['stops'],*exits['points']]}
origins = [dict(id=k,name=v,xy=loc[k]) for k,v in cases['origins'].items()]
sites = []
for x in cards:
    if x['id'] in cases['sites']:
        if x['name'] != cases['sites'][x['id']] or x['opening_status']!='unknown':
            raise ValueError('施設情報が不一致です')
        sites.append(dict(id=x['id'],name=x['name'],address=x['address'],
                          xy=point(x['point']),height=x['elevation_m']))
if len(origins)!=19 or len(sites)!=13 or len(set(s['id'] for s in sites))!=13:
    raise ValueError('地点件数が一致しません')
stations = [dict(name=x['name'],xy=point(x['point'])) for x in graph['stations']]
write('places.json',dict(dataset=cases['dataset'],origins=origins,sites=sites,stations=stations))

paths={k:[] for k in ('park','water','stream','rail','main','road','walk')}
def line(layer,pts,closed=False):
    if len(pts)<2: return
    paths[layer].append('M'+' '.join(f'{x},{y}' for x,y in pts)+('Z' if closed else ''))

for f in features:
    tags=f['properties']
    g=f['geometry']
    v=g['coordinates']
    if g['type'] in ['Polygon','MultiPolygon']:
        kind='water' if tags.get('natural')=='water' or tags.get('waterway') else 'park' if tags.get('leisure') or tags.get('natural')=='wood' else None
        if kind:
            for poly in ([v] if g['type']=='Polygon' else v):
                for ring in poly: line(kind,[point(p) for p in ring],True)
    if g['type']=='LineString':
        kind='stream' if tags.get('waterway') else 'rail' if tags.get('railway')=='rail' else 'main' if tags.get('highway') in ('motorway','primary','trunk','secondary') else None
        if kind: line(kind,[point(p) for p in v])
nodes = [point((p[0]*1e-7, p[1]*1e-7)) for p in graph['xy']]
pairs=set()
for u,v,*_ in graph['edges']:
    pair=min(u,v),max(u,v)
    if pair in pairs: continue
    pairs.add(pair)
    (x,y),(a,b)=nodes[u],nodes[v]
    if (x-a)**2+(y-b)**2 < 9: continue
    paths['walk'].append(f'M{x},{y}l{a-x},{b-y}')
write('cartography.json',{k:''.join(v) for k,v in paths.items() if v})
print('地点',len(origins),len(sites),'地図', {k:len(v) for k,v in paths.items()})
