"""合成データだけを一時フォルダで検査。外部APIに接続しない。"""
import json
import tempfile
import zipfile
from datetime import datetime
from pathlib import Path
from unittest.mock import patch

import geopandas as gpd
import networkx as nx
import osmnx as ox
from shapely.geometry import Point, box

import collect as c
from review import preview
from clip import clip_all


def run(root):
    out, paths = c.layout(root, "2026-12-20", root / "fake_private")
    c.setup(root, out, paths)
    assert out.name == "2026-12-20"
    assert len(gpd.read_file(out / "area.geojson")) == 2
    for k, p in paths.items():
        if p.suffix == ".csv":
            label = "洪水" if k == "gsi_emergency" else "備考"
            content = f"施設・場所名,経度,緯度,{label}\nテスト,139.370,35.444,1\n北,139.4,36.0,0\n"
            p.write_bytes(content.encode("cp932" if k == "ebina" else "utf-8-sig"))
            assert c.csv_details(p.read_bytes(), k)["outer_rows"] == 1
        if k in ("rail", "bus"):
            p.write_text(json.dumps([{"geo:lat": 35.44, "geo:long": 139.37,
                                      "dc:title": name} for name in c.CONF["stations"]]), encoding="utf-8")
    for content in (b"<HTML>oops</HTML>", b"{}", b"", b"error"):
        try:
            c.csv_details(content,"atsugi")
        except ValueError:
            continue
        raise AssertionError("CSV invalid")
    fake = gpd.GeoDataFrame({"name": ["水域"], "natural": ["water"]},
                            geometry=[Point(139.38, 35.44)], crs=4326)
    fake.index = __import__("pandas").MultiIndex.from_tuples([("node", 123)])
    with patch.object(ox.features, "features_from_bbox", return_value=fake):
        c.osm_job("base", paths["base"], out)
    graph = nx.MultiDiGraph(crs="EPSG:4326")
    graph.add_node(1, x=139.36, y=35.44)
    graph.add_node(2, x=139.37, y=35.44)
    graph.add_edge(1, 2, length=900.0, osmid=123, bridge="yes", highway="footway")
    with patch.object(ox.graph, "graph_from_bbox", return_value=graph):
        c.osm_job("roads", paths["roads"], out)
    for k, props in [("boundary", {"N03_007":["14212","14215"]}),
                     ("flood10", {"A31b_201":[4,2]}), ("flood20", {"A31b_201":[1,3]}),
                     ("landslide", {"A33_001":[1,2],"A33_002":[2,1]})]:
        frame = gpd.GeoDataFrame(props, crs=6668, geometry=[box(139.32,35.42,139.37,35.44),
                                                          box(139.37,35.42,139.39,35.44)])
        with zipfile.ZipFile(paths[k], "w") as archive:
            if k == "boundary":
                folder = root / "mock_n03"
                folder.mkdir()
                frame.to_file(folder / "N03.shp",engine="pyogrio")
                for file in folder.iterdir():
                    archive.write(file,"folder/"+file.name)
            else:
                if k.startswith("flood"):
                    archive.writestr("plan.geojson", frame.rename(columns={"A31b_201":"A31b_101"}).to_json())
                archive.writestr("folder/target.geojson",frame.to_json())
    with patch.object(c, "now", return_value=datetime(2026,12,20,tzinfo=c.JST)):
        assert c.audit(out, paths) == 0
    assert "odakyu" not in (out / "inventory.json").read_text(encoding="utf-8")
    for key, label in [("gsi_emergency","洪水"),("gsi_shelter","備考")]:
        paths[key].write_text(f"施設・場所名,住所,緯度,経度,{label}\n例,厚木市,35.44,139.36,1\n例,海老名市,35.45,139.41,\n",encoding="utf-8")
    assert preview(paths,out,c.CONF,c.csv_details,c.inside) == 0
    counts = json.loads((out/"gsi_counts.json").read_text(encoding="utf-8"))
    assert counts["gsi_emergency"]["14212_core_洪水"] == 1
    assert counts["gsi_shelter"]["14215_margin"] == 1
    assert clip_all(paths, out, c.CONF) == 0
    f = gpd.read_file(out / "flood10.geojson")
    assert len(f) == 2 and "A31b_101" not in f and "A31b_201" in f
    assert abs(f.total_bounds[0] - c.OUTER[0]) < 1e-6
    assert len(gpd.read_file(out / "walk.gpkg",layer="edges")) == 1
    print("OK (synthetic only)")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as directory:
        run(Path(directory))
