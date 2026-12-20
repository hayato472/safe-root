"""python -m pytest processors/sagami3/test_stage2.py -q"""
import json
import sys
from pathlib import Path
import geopandas as gpd
import numpy as np
import pytest
from shapely.geometry import LineString,box

sys.path.insert(0,str(Path(__file__).resolve().parent))
from hazards import measure, covered_length, checked_zones, METRIC
from sites import norm, flag
from transport import describe


def test_no_double_count():
    lines=np.array([LineString([(0,0),(10,0)]),LineString([(10,0),(0,0)])])
    zones=gpd.GeoDataFrame({"code":[1,2]},geometry=[box(1,-1,6,1),box(4,-1,8,1)],crs=METRIC)
    d,m,t=measure(lines,zones)
    assert np.allclose(d,7) and list(m)==[3,3] and not t.any()


def test_fully_covered():
    line=np.array([LineString([(0,0),(10,0)])])
    zones=gpd.GeoDataFrame({"code":[1,6]},geometry=[box(-1,-1,12,1),box(1,-1,2,1)],crs=METRIC)
    d,m,t=measure(line,zones)
    assert d[0]==10 and m[0]==33 and not t[0]


def test_crossing_and_touch():
    lines=np.array([LineString([(0,0),(1,1)]),LineString([(2,3),(3,3)]),LineString([(10,10),(11,11)])])
    zones=gpd.GeoDataFrame({"code":[2]},geometry=[box(1,1,4,4)],crs=METRIC)
    d,m,t=measure(lines,zones)
    assert list(d)==[0,1,0] and list(m)==[0,2,0] and list(t)==[True,False,False]


def test_empty_zone():
    d,m,t=measure(np.array([LineString([(0,0),(1,1)])]),gpd.GeoDataFrame())
    assert d[0]==0 and m[0]==0 and not t[0]


def test_invalid_rank(tmp_path):
    p=tmp_path/"flood.geojson"
    gpd.GeoDataFrame({"A31b_201":[9]},geometry=[box(139,35,139.01,35.01)],crs=4326).to_file(p)
    with pytest.raises(ValueError):
        checked_zones(p,"A31b_201",range(1,7))


def test_role_and_flags():
    assert norm("海西中学校【校庭】")!=norm("海西中学校【校舎及び体育館】")
    assert flag("1") is True and flag("") is False and flag(None) is None and flag("?") is None


def test_missing_bus_coordinates(tmp_path,capsys):
    cfg={"odpt_end":"2099-01-01","stations":["A"],"core":[139,35,140,36],
         "sources":{"bus":{"path":"private/b.json"},"rail":{"path":"private/r.json"}}}
    rail={"geo:lat":35.5,"geo:long":139.2,"@type":"odpt:Station","odpt:operator":"odpt.Operator:Odakyu",
          "dc:title":"A","owl:sameAs":"station"}
    bus={"geo:lat":None,"geo:long":None,"@type":"odpt:BusstopPole","odpt:operator":["odpt.Operator:Kanachu"],
         "owl:sameAs":"bus"}
    for k,row in [("r",rail),("b",bus)]:
        (tmp_path/(k+".json")).write_text(json.dumps([row]),encoding="utf-8")
    bounds=gpd.GeoDataFrame(geometry=[box(*cfg["core"])],crs=4326)
    assert not describe(tmp_path,cfg,bounds)
    log=capsys.readouterr().out
    assert "全件座標なし" in log and "rail 対象ID 1件" in log
