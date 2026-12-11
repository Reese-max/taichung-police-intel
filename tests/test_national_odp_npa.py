import copy
import csv
import io
import json
import unittest
from unittest.mock import Mock, patch

from national.adapters.odp import OdpCatalogAdapter
from national.store import ROOT
from tests.test_http_fetch import response
from tests.test_national_tdx_odp import streamed

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}
FIELDS = ["資料集識別碼", "資料集名稱", "提供機關", "更新頻率",
          "授權方式", "資料下載網址", "檔案格式", "詮釋資料更新時間"]


def catalog():
    stream = io.StringIO()
    writer = csv.writer(stream)
    writer.writerow(FIELDS)
    writer.writerow(["900001", "內政部警政署打詐儀錶板打擊詐欺犯罪執行成效", "內政部警政署",
                     "每1月", "政府資料開放授權條款-第1版", "https://data.gov.tw/dataset/900001/x.csv",
                     "CSV", "2026-11-23 15:08:16"])
    writer.writerow(["900002", "失竊車輛資料", "內政部警政署刑事警察局",
                     "每月", "", "https://data.gov.tw/dataset/900002/x.csv",
                     "CSV", "2026-11-20 09:00:00"])
    writer.writerow(["900003", "消防救災統計", "內政部消防署",
                     "每月", "政府資料開放授權條款-第1版", "https://data.gov.tw/dataset/900003/x.csv",
                     "CSV", "2026-11-19 08:00:00"])
    writer.writerow(["900004", "警察人員統計", "內政部",
                     "每年", "政府資料開放授權條款-第1版", "https://data.gov.tw/dataset/900004/x.csv",
                     "CSV", "2026-11-18 08:00:00"])
    writer.writerow(["900005", "臺中市交通事故統計", "臺中市政府警察局",
                     "每月", "政府資料開放授權條款-第1版", "https://data.gov.tw/dataset/900005/x.csv",
                     "CSV", "2026-11-17 08:00:00"])
    return stream.getvalue().encode("utf-8-sig")


class NationalOdpNpaTests(unittest.TestCase):
    def setUp(self):
        for target, kwargs in (
            ("requests.sessions.Session.request", {"side_effect": AssertionError("real network forbidden")}),
            ("intel_v2.http_fetch.time.sleep", {}),
            ("tempfile.tempdir", {"new": str(ROOT)}),
        ):
            state = patch(target, **kwargs)
            state.start()
            self.addCleanup(state.stop)

    def odp(self):
        source = copy.deepcopy(SOURCES["N-ODP-CATALOG"])
        body = catalog()
        session = Mock(headers={})
        def get(url, **kwargs):
            if url == source["robots"]["url"]:
                return response(500, url=url)
            self.assertEqual(url, source["endpoints"][0])
            return streamed(url, (body[i:i + 17] for i in range(0, len(body), 17)))
        session.get.side_effect = get
        return source, OdpCatalogAdapter(source, session=session)

    def test_npa_authority_rows_kept_as_national_datasets(self):
        source, adapter = self.odp()
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        by_id = {r["external_id"]: r for r in records}
        self.assertEqual(set(by_id), {"odp-900001", "odp-900002", "odp-900005"})
        first = by_id["odp-900001"]
        self.assertEqual(first["jurisdiction"], "全國")
        self.assertEqual(first["authority"], "內政部警政署")
        self.assertEqual(first["kind"], "dataset")
        self.assertEqual(first["event_date"], "2026-11-23")
        self.assertEqual(first["case_number"], "每1月")
        self.assertEqual(first["license"], "政府資料開放授權條款-第1版")
        self.assertEqual(first["official_url"], "https://data.gov.tw/dataset/900001")
        second = by_id["odp-900002"]
        self.assertEqual(second["jurisdiction"], "全國")
        self.assertEqual(second["authority"], "內政部警政署刑事警察局")
        self.assertEqual(second["license"], "未標示（不推定開放）")
        self.assertEqual(by_id["odp-900005"]["jurisdiction"], "臺中市")

    def test_npa_rows_not_filtered_by_keywords(self):
        source, adapter = self.odp()
        source["scope"]["keywords"] = ["不存在的關鍵字"]
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual({r["external_id"] for r in records}, {"odp-900001", "odp-900002"})


if __name__ == "__main__":
    unittest.main()
