"""保存済みの地理データがなくても実行できる API と画面配信の回帰テスト。"""
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

from werkzeug.test import Client

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import app
from database.review_dataset import DATASET
from src import development
from src.controllers.route_controller import ENDPOINT, create_app
from src.dto.route_request import validate_request
from src.dto.route_response import RouteResponse
from src.models.route_catalog import Catalog
from src.models.route_status import TRIAL
from src.repositories import route_repository
from src.services.route_service import resolve
from stage8_5 import adapter, contract


class ApplicationTests(unittest.TestCase):
    def setUp(self):
        self.query = {
            "request_id": "case-1", "dataset": DATASET, "event": "slide",
            "origin_id": "node/1", "site_id": "emergency:E2",
        }
        self.key = ("node/1", "slide", "emergency:E2")
        self.catalog = Catalog(
            pairs={self.key: (TRIAL, False, False)},
            origins={"node/1": "試験地点"}, sites={"emergency:E2": "試験施設"},
            eligible={"slide": {"emergency:E2"}}, held={"node/3": "graph_gap"}, audit={},
        )

    def test_request_and_response(self):
        self.assertTrue(validate_request(self.query))
        for data in (None, [], dict(self.query, extra="1"), dict(self.query, event=["slide"])):
            self.assertFalse(validate_request(data))
        status, body = resolve(self.catalog, self.query)
        self.assertEqual(status, 200)
        self.assertEqual(set(body), RouteResponse.__required_keys__)
        self.assertIs(body["review_only"], True)
        self.assertIs(body["public_guidance"], False)
        self.assertIsNone(body["guidance"])
        self.assertFalse(set(body) & {"geometry", "route", "distance_m", "candidate"})
        self.assertEqual(self.catalog.resolve(self.query), (status, body))

    def test_contact_priority_and_missing_data(self):
        for state, start, end, expected in [
            ("origin_zone_contact", True, True, "origin_zone_contact"),
            ("destination_zone_contact", False, True, "destination_zone_contact"),
            (TRIAL, True, False, "data_unavailable"),
            (TRIAL, False, 0, "data_unavailable"),
        ]:
            self.catalog.pairs[self.key] = (state, start, end)
            self.assertEqual(resolve(self.catalog, self.query)[1]["status"], expected)
        self.catalog.pairs.clear()
        self.assertEqual(resolve(self.catalog, self.query)[0], 503)
        self.assertEqual(resolve(self.catalog, dict(self.query, origin_id="node/3"))[1]["reason"], "graph_gap")

    def test_status_controller(self):
        client = create_app(Path(".")).test_client()
        with patch.object(route_repository, "load", side_effect=[self.catalog, OSError()]) as load:
            self.assertEqual(client.post(ENDPOINT, json=dict(self.query, dataset="old")).status_code, 409)
            invalid = client.post(ENDPOINT, data=b'{"event":"a","event":"b"}', content_type="application/json")
            self.assertEqual(invalid.status_code, 400)
            self.assertEqual(client.post(ENDPOINT, data=b"x", content_type="text/plain").status_code, 415)
            self.assertEqual(client.post(ENDPOINT, data=b"x" * 3000, content_type="application/json").status_code, 413)
            load.assert_not_called()
            first = client.post(ENDPOINT, json=self.query)
            self.assertEqual(first.get_json()["status"], TRIAL)
            self.assertTrue(first.cache_control.no_store)
            second = client.post(ENDPOINT, json=self.query)
            self.assertEqual(second.status_code, 503)
            self.assertIsNone(second.get_json()["guidance"])

    def test_original_entry_points(self):
        self.assertEqual(app.test_client().get("/api/health").get_json(), {"project": "safe root", "status": "ok"})
        self.assertEqual(app.test_client().post(ENDPOINT, json=self.query).status_code, 404)
        client = adapter.create_app(Path(".")).test_client()
        with patch.object(contract, "load", return_value=self.catalog):
            self.assertEqual(client.post(adapter.ENDPOINT, json=self.query).get_json(),
                             resolve(self.catalog, self.query)[1])

    def test_local_only_server(self):
        cases = {"origins": {"node/1": "試験地点", "node/3": "保留地点"}, "sites": self.catalog.sites}
        places = {name: [{"id": key, "name": value} for key, value in table.items()]
                  for name, table in cases.items()}
        with tempfile.TemporaryDirectory() as tmp, patch.object(route_repository, "load", return_value=self.catalog):
            root = Path(tmp)
            (root / "dist/assets").mkdir(parents=True)
            (root / "dist/index.html").write_text("test", encoding="utf-8")
            (root / "src/data").mkdir(parents=True)
            (root / "src/data/places.json").write_text(json.dumps(dict(places, dataset=DATASET)), encoding="utf-8")
            application, expected = development.build_app(5093, root, root, cases)
            client = Client(application)

            def get(path, origin="http://127.0.0.1:5093"):
                return client.get(path, base_url="http://127.0.0.1:5093", headers={"Origin": origin},
                                  environ_overrides={"REMOTE_ADDR": "127.0.0.1"})

            with get("/") as response:
                self.assertEqual(response.data, b"test")
            self.assertEqual(get("/api/dev/route-options").get_json(), expected)
            self.assertEqual(get("/api/dev/route-options?x=1").status_code, 400)
            self.assertEqual(get("/api/dev/route-options", "https://example.invalid").status_code, 403)
            self.assertEqual(get("/dev-data/a33").status_code, 503)
            self.assertEqual(get("/api/dev/geometry").status_code, 404)
            self.assertEqual(get("/dev/step9/").status_code, 404)


if __name__ == "__main__":
    unittest.main()
