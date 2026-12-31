"""Tests for the glrs.moi.gov.tw 警政 category law-list adapter."""
import contextlib
import importlib.util
import io
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

import requests

from national.adapters.moi_police_laws import (
    MOI_LAW_LIST_URL, MOI_LAW_PAGE_SIZE, MOI_LAW_SOURCE_ID,
    MoiPoliceLawsAdapter, list_moi_law_items, moi_law_id,
    moi_law_list_page_url, moi_law_record, moi_law_source, moi_law_total,
)
from national.loader import normalize

ROOT = Path(__file__).resolve().parents[1]


def law_row(seq, date, law_id, title, category, marker=""):
    """A trimmed copy of one real list-page row."""
    return (
        '<tr><td class="aCenter" width="1%">{}.</td>'
        '<td class="aCenter" width="6%">{}</td>'
        '<td class="aCenter"><a id="ctl00_cp_content_rptList_ctl{:02d}_hlkLawName" '
        'href="LawContent.aspx?id={}">{}</a>{}'
        '<span class="label-eng"><a href="EngLawList.aspx?id={}" '
        'title="英譯資料">英</a></span></td>'
        '<td class="aCenter" width="10%">{}</td></tr>'
    ).format(seq, date, seq, law_id, title, marker, law_id, category)


def list_page(rows, total=None):
    info = ('<li class="pageinfo">共 {} 筆，頁次：1/25</li>'.format(total)
            if total is not None else "")
    return ("<html><body><table class=\"table table-hover tab-list "
            "tab-category\"><tbody>" + "".join(rows)
            + "</tbody></table><ul class=\"pager\">" + info
            + "</ul></body></html>")


class MoiLawIdTests(unittest.TestCase):
    def test_valid_gl_and_fl_ids(self):
        for url, expected in (
                ("https://glrs.moi.gov.tw/LawContent.aspx?id=GL001650", "GL001650"),
                ("https://glrs.moi.gov.tw/LawContent.aspx?id=FL048845", "FL048845"),
                ("https://glrs.moi.gov.tw/LawContent.aspx?id=gl001650", "GL001650"),
                ("https://glrs.moi.gov.tw/LAWCONTENT.ASPX?id=fl1", "FL1")):
            self.assertEqual(moi_law_id(url), expected, url)

    def test_rejected_forms(self):
        for bad in (
                "https://glrs.moi.gov.tw/EngLawList.aspx?id=GL001650",
                "https://www.moi.gov.tw/LawContent.aspx?id=GL001650",
                "http://glrs.moi.gov.tw/LawContent.aspx?id=GL001650",
                "https://glrs.moi.gov.tw/LawContent.aspx",
                "https://glrs.moi.gov.tw/LawContent.aspx?id=",
                "https://glrs.moi.gov.tw/LawContent.aspx?id=GL001650&id=GL000542",
                "https://glrs.moi.gov.tw/LawContent.aspx?id=XX001650",
                "https://glrs.moi.gov.tw:443/LawContent.aspx?id=GL001650",
                "https://user@glrs.moi.gov.tw/LawContent.aspx?id=GL001650",
                None, 7, b"https://glrs.moi.gov.tw/LawContent.aspx?id=GL001650"):
            self.assertIsNone(moi_law_id(bad), bad)


class MoiLawListPageUrlTests(unittest.TestCase):
    def test_page_one_is_list_url(self):
        self.assertEqual(moi_law_list_page_url(1), MOI_LAW_LIST_URL)

    def test_page_two_adds_paging_params(self):
        self.assertEqual(
            moi_law_list_page_url(2),
            MOI_LAW_LIST_URL + "&size=10&page=2")

    def test_invalid_pages_raise(self):
        for bad in (0, True, "2", -1):
            with self.assertRaises(ValueError):
                moi_law_list_page_url(bad)


class ListMoiLawItemsTests(unittest.TestCase):
    def test_real_markup_row(self):
        items = list_moi_law_items(list_page([
            law_row(1, "115.01.21", "GL001650", "詐欺犯罪危害防制條例", "法律")]))
        self.assertEqual(len(items), 1)
        item = items[0]
        self.assertEqual(item["law_id"], "GL001650")
        self.assertEqual(item["title"], "詐欺犯罪危害防制條例")
        self.assertEqual(item["published"], "2026-01-21")
        self.assertEqual(item["category"], "法律")
        self.assertEqual(
            item["url"], "https://glrs.moi.gov.tw/LawContent.aspx?id=GL001650")

    def test_two_digit_roc_year(self):
        items = list_moi_law_items(list_page([
            law_row(1, "98.06.10", "GL000001", "集會遊行法", "法律")]))
        self.assertEqual(items[0]["published"], "2009-06-10")

    def test_row_without_date_does_not_borrow_next_rows(self):
        items = list_moi_law_items(list_page([
            law_row(1, "", "GL000001", "警察法", "法律"),
            law_row(2, "114.06.11", "GL000002", "社會秩序維護法", "法律")]))
        self.assertIsNone(items[0]["published"])
        self.assertEqual(items[1]["published"], "2025-06-11")

    def test_impossible_date_is_none(self):
        items = list_moi_law_items(list_page([
            law_row(1, "115.13.40", "GL000001", "警察法", "法律")]))
        self.assertIsNone(items[0]["published"])

    def test_eng_link_creates_no_item(self):
        html_doc = list_page([
            law_row(1, "115.01.21", "GL001650", "詐欺犯罪危害防制條例", "法律"),
            '<tr><td class="aCenter" width="1%">2.</td><td class="aCenter">'
            '<a href="EngLawList.aspx?id=GL000542" title="英譯資料">英</a></td>'
            '<td class="aCenter" width="10%">法律</td></tr>'])
        self.assertEqual([item["law_id"] for item in list_moi_law_items(html_doc)],
                         ["GL001650"])

    def test_repealed_row_marks_category(self):
        items = list_moi_law_items(list_page([
            law_row(1, "100.01.01", "GL000009", "舊警察規則", "行政規則",
                    marker='<span>（廢止）</span>')]))
        self.assertEqual(items[0]["category"], "行政規則（已廢止）")

    def test_repealed_row_without_category(self):
        items = list_moi_law_items(list_page([
            law_row(1, "100.01.01", "GL000009", "舊警察規則", "",
                    marker='<span>（廢止）</span>')]))
        self.assertEqual(items[0]["category"], "已廢止")

    def test_duplicate_id_appears_once(self):
        row = law_row(1, "115.01.21", "GL001650", "詐欺犯罪危害防制條例", "法律")
        items = list_moi_law_items(list_page([row, row]))
        self.assertEqual(len(items), 1)

    def test_empty_title_row_is_dropped(self):
        items = list_moi_law_items(list_page([
            law_row(1, "115.01.21", "GL001650", "", "法律")]))
        self.assertEqual(items, [])


class MoiLawTotalTests(unittest.TestCase):
    def test_total(self):
        self.assertEqual(moi_law_total(list_page([], total=249)), 249)

    def test_total_with_commas_and_no_spaces(self):
        self.assertEqual(moi_law_total("<p>共1,249筆</p>"), 1249)

    def test_no_total(self):
        self.assertIsNone(moi_law_total(list_page([])))


class MoiLawRecordTests(unittest.TestCase):
    def test_record_keys_and_normalize(self):
        item = {"law_id": "GL001650", "title": "詐欺犯罪危害防制條例",
                "published": "2026-01-21", "category": "法律",
                "url": "https://glrs.moi.gov.tw/LawContent.aspx?id=GL001650"}
        record = moi_law_record(item)
        self.assertEqual(set(record), {"kind", "external_id", "title",
                                       "case_number", "event_date",
                                       "official_url"})
        self.assertEqual(record["kind"], "police_law")
        self.assertEqual(record["external_id"], "moi-police-law:GL001650")
        self.assertEqual(record["case_number"], "內政部主管法規（警政）・法律")
        self.assertEqual(record["event_date"], "2026-01-21")
        self.assertEqual(record["official_url"],
                         "https://glrs.moi.gov.tw/LawContent.aspx?id=GL001650")
        source = moi_law_source()
        row = normalize(source, record)
        self.assertEqual(row["rights_class"], "METADATA_ONLY")
        self.assertEqual(row["jurisdiction"], "全國")

    def test_record_without_category(self):
        item = {"law_id": "GL1", "title": "警察法", "published": None,
                "category": None,
                "url": "https://glrs.moi.gov.tw/LawContent.aspx?id=GL1"}
        self.assertEqual(moi_law_record(item)["case_number"],
                         "內政部主管法規（警政）")

    def test_non_official_url_returns_none(self):
        item = {"law_id": None, "title": "警察法", "published": None,
                "category": "法律", "url": "https://example.com/x?id=GL1"}
        self.assertIsNone(moi_law_record(item))


def ids(n, start=0):
    return ["GL{:06d}".format(start + i) for i in range(n)]


def page_of(law_ids, total=None):
    return list_page([
        law_row(i + 1, "115.01.21", law_id, "法規第{}號".format(i + 1), "法律")
        for i, law_id in enumerate(law_ids)], total=total)


class MoiPoliceLawsAdapterTests(unittest.TestCase):
    def adapter(self, pages=None, errors=None):
        source = moi_law_source()
        adapter = MoiPoliceLawsAdapter(source, session=Mock(headers={}))
        pages = pages or {}
        errors = errors or {}

        def respond(url, *, max_bytes, **kwargs):
            if url in errors:
                raise errors[url]
            return Mock(content=pages[url].encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return adapter, mock_response, source

    def requested(self, mock_response):
        return [call.args[0] for call in mock_response.call_args_list]

    def test_fetches_pages_until_short_page(self):
        adapter, mock_response, source = self.adapter(pages={
            moi_law_list_page_url(1): page_of(ids(10), total=249),
            moi_law_list_page_url(2): page_of(ids(10, 10)),
            moi_law_list_page_url(3): page_of(ids(9, 20)),
        })
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(self.requested(mock_response), [
            moi_law_list_page_url(1), moi_law_list_page_url(2),
            moi_law_list_page_url(3)])
        self.assertEqual(len(records), 29)
        for record in records:
            self.assertEqual(record["kind"], "police_law")
            self.assertTrue(
                record["external_id"].startswith("moi-police-law:"))
        for url in self.requested(mock_response):
            self.assertNotIn("LawContent.aspx", url)

    def test_repeated_second_page_stops(self):
        adapter, mock_response, source = self.adapter(pages={
            moi_law_list_page_url(1): page_of(ids(10)),
            moi_law_list_page_url(2): page_of(ids(10)),
            moi_law_list_page_url(3): page_of(ids(9, 20)),
        })
        records, _ = adapter.fetch(source, None)
        self.assertEqual(self.requested(mock_response), [
            moi_law_list_page_url(1), moi_law_list_page_url(2)])
        self.assertEqual(len(records), 10)

    def test_later_page_error_keeps_first_page_records(self):
        adapter, mock_response, source = self.adapter(
            pages={moi_law_list_page_url(1): page_of(ids(10))},
            errors={moi_law_list_page_url(2):
                    requests.ConnectionError("boom")})
        records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 10)
        self.assertTrue(any("page 2" in warning and "ConnectionError" in warning
                            for warning in adapter.warnings))

    def test_first_page_error_raises(self):
        adapter, _mock, source = self.adapter(
            errors={moi_law_list_page_url(1):
                    requests.ConnectionError("boom")})
        with self.assertRaises(requests.ConnectionError):
            adapter.fetch(source, None)

    def test_empty_first_page_warns(self):
        adapter, _mock, source = self.adapter(pages={
            moi_law_list_page_url(1):
                "<html><body><p>無資料</p></body></html>"})
        records, _ = adapter.fetch(source, None)
        self.assertEqual(records, [])
        self.assertEqual(len(adapter.warnings), 1)

    def test_announced_total_larger_than_read_warns(self):
        adapter, _mock, source = self.adapter(pages={
            moi_law_list_page_url(1): page_of(ids(5), total=249)})
        records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 5)
        self.assertTrue(any("249" in warning and "5" in warning
                            for warning in adapter.warnings))

    def test_cursor_rejected(self):
        source = moi_law_source()
        adapter = MoiPoliceLawsAdapter(source, session=Mock(headers={}))
        with self.assertRaises(ValueError):
            adapter.fetch(source, "some-cursor")


class MoiLawSourceTests(unittest.TestCase):
    def test_returns_fresh_dict_each_call(self):
        first = moi_law_source()
        first["national_source_id"] = "MUTATED"
        first["endpoints"].append("https://evil.example")
        second = moi_law_source()
        self.assertEqual(second["national_source_id"], MOI_LAW_SOURCE_ID)
        self.assertEqual(second["endpoints"], [MOI_LAW_LIST_URL])

    def test_source_fields(self):
        source = moi_law_source()
        self.assertEqual(source["provider"], "內政部")
        self.assertEqual(source["official_authority"], "內政部")
        self.assertEqual(source["allowed_hosts"], ["https://glrs.moi.gov.tw"])
        self.assertEqual(source["official_url_hosts"],
                         ["https://glrs.moi.gov.tw"])
        self.assertEqual(source["robots"]["status"], "NO_ROBOTS_RESOURCE")
        self.assertEqual(source["robots"]["http_status"], 404)
        self.assertEqual(source["min_request_interval_seconds"], 2)
        self.assertEqual(source["rights_class"], "METADATA_ONLY")
        self.assertEqual(source["scope"]["jurisdiction"], "全國")
        self.assertEqual(source["scope"]["refresh_days"], 1)
        self.assertEqual(source["runner"], "xisx-pc")


class NationalSyncRegistrationTests(unittest.TestCase):
    def cli(self):
        spec = importlib.util.spec_from_file_location(
            "national_sync", ROOT / "scripts/national-sync.py")
        cli = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cli)
        return cli

    def test_source_registered(self):
        cli = self.cli()
        self.assertEqual(cli.ADAPTERS["moi_police_law"], MoiPoliceLawsAdapter)
        self.assertEqual(cli.SOURCE_ADAPTERS[MOI_LAW_SOURCE_ID],
                         "moi_police_law")

    def test_dry_run_for_source_exits_zero(self):
        cli = self.cli()
        result = {"source_id": MOI_LAW_SOURCE_ID, "status": "OK",
                  "fetched": 1, "changed": 0, "rows_written": 0,
                  "cursor_after": None, "warnings": [], "exit_code": 0}
        with patch.object(cli, "load", return_value=result), \
                patch.dict(cli.os.environ, {"NATIONAL_RUNNER": "xisx-pc"}), \
                patch.object(cli.sys, "argv", [
                    "national-sync", "--source", MOI_LAW_SOURCE_ID,
                    "--dry-run"]), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(cli.main(), 0)


class SiteLabelTests(unittest.TestCase):
    def test_label_in_site_and_judge(self):
        for path in (ROOT / "apps/web/lib/national-search.js",
                     ROOT / "eval/ask-vs-gpt/judge.mjs"):
            text = path.read_text(encoding="utf-8")
            self.assertIn('police_law: "內政部警政類法規"', text, str(path))


if __name__ == "__main__":
    unittest.main()
