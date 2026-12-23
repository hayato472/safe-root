"""実データでは成立しなかった洪水の退出経路と境界表示を検査する。"""
import unittest

from build import geo, route_geometry, test_flood
from shapely import box


class FloodExitTests(unittest.TestCase):
    def test_exit_geometry_and_no_reentry(self):
        edges = [
            [0, 1, 0, 100000, 100000, 0, 2, 0],
            [1, 2, 0, 100000, 50000, 0, 2, 0],
            [2, 3, 0, 100000, 0, 0, 0, 0],
            [2, 4, 0, 100000, 50000, 0, 2, 0],
            [4, 5, 0, 100000, 50000, 0, 2, 0],
        ]
        xy = [[1393600000 + index * 10000, 354400000] for index in range(6)]
        sites = [dict(id="outside", node=3, checked=True, events=["flood"]),
                 dict(id="beyond_reentry", node=5, checked=True, events=["flood"])]
        graph = dict(edges=edges, xy=xy, nodes=list(range(6)), sites=sites)
        origin = dict(id="start", chain=[0])
        status = lambda value: {"flood": {"road": value, "reference": value}}
        payload = dict(graph=graph, origins=[origin], stationNodes=[0], points={"start": status("inside")})
        zones = dict(inside=[0, 1, 4], interior_edges=[0], exit_edges=[1, 4],
                     points={site["id"]: status("outside") for site in sites})
        rows = test_flood(payload, zones)
        candidate = rows["start", "outside"]
        self.assertEqual(candidate["edges"], [0, 1, 2])
        self.assertEqual(rows["start", "beyond_reentry"]["status"], "no_single_exit")
        points = geo.project([[n / 1e7 for n in pair] for pair in xy])
        boundary_x = (points[1][0] + points[2][0]) / 2
        region = box(points[0][0] - 100, min(points[:, 1]) - 100, boundary_x, max(points[:, 1]) + 100)
        geometry = route_geometry(graph, origin, sites[0], candidate, region)
        self.assertEqual(geometry["overlap_mm"], 150000)
        self.assertEqual(len(geometry["line"]), 4)
        self.assertEqual(geometry["in_zone"][:2], geometry["line"][:2])
        self.assertGreater(geometry["in_zone"][-1][0], geometry["line"][1][0])
        self.assertLess(geometry["in_zone"][-1][0], geometry["line"][2][0])


if __name__ == "__main__":
    unittest.main()
