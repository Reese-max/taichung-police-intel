"""Taipei gaz.tcc.gov.tw 書面質詢 (警政衛生) list page: catalog-only council_written_interpellation records."""
import copy

from intel_v2 import http_fetch
from national.tcc_dq import (
    DQ_VIEWER_PATH, GAZ_BASE, POLICE_LIST_URL, dq_catalog_records, list_dq_rows,
    parse_dq_viewer)
from .http import HttpAdapter

CATALOG_SOURCE_ID = "N-COUNCIL-TPE-DQ"


def catalog_source(tpe_source):
    if not isinstance(tpe_source, dict) or tpe_source.get("national_source_id") != "N-COUNCIL-TPE":
        raise ValueError("catalog_source expects the N-COUNCIL-TPE registry row")
    result = copy.deepcopy(tpe_source)
    result["national_source_id"] = CATALOG_SOURCE_ID
    result["endpoints"] = [POLICE_LIST_URL]
    result["allowed_hosts"] = [GAZ_BASE]
    result["robots"]["url"] = GAZ_BASE + "/robots.txt"
    result["robots"]["status"] = "NO_ROBOTS_RESOURCE"
    fields = list(result["public_fields"])
    if "proposer" not in fields:
        fields.append("proposer")
    result["public_fields"] = fields
    result["transport"] = "HTML"
    result["scope"] = {"jurisdiction": tpe_source["scope"]["jurisdiction"], "refresh_days": 1}
    result["known_bill_count"] = None
    result["capacity_estimate_mb"] = None
    result["notes"] = ["Derived in code from N-COUNCIL-TPE: gaz.tcc.gov.tw 書面質詢 警政衛生 "
                       "first three list pages (newest 30 by date) rows become catalog-only "
                       "council_written_interpellation records "
                       "(title, date, session, councilor; official link is the reply "
                       "page, the question PDF viewer, or the list page, in that order "
                       "of preference; no summary or full text)."]
    return result


def page_url(page):
    if not isinstance(page, int) or isinstance(page, bool):
        raise ValueError("page must be an int")
    if page < 1:
        raise ValueError("page must be >= 1")
    if page == 1:
        return POLICE_LIST_URL
    return POLICE_LIST_URL + "&currentPage=" + str(page)


class TpeDqCatalogAdapter(HttpAdapter):
    """The gaz.tcc.gov.tw 書面質詢 警政衛生 list page.

    Fetches the first three list pages (newest 30 by date) plus each police
    row's doc_viewer page (at most 30); never fetches PDFs.
    """

    REQUEST_PATHS = {
        "/search/dq/deptID/%E8%AD%A6%E6%94%BF%E8%A1%9B%E7%94%9F/result.html",
        DQ_VIEWER_PATH,
    }
    MAX_BYTES = 4 * 1024 * 1024
    MAX_PAGES = 3
    MAX_VIEWERS = 30

    def fetch(self, source, cursor):
        if cursor is not None:
            raise ValueError("TPE DQ catalog has no resume cursor")
        self.warnings = []
        rows = []
        viewers = 0
        for page in range(1, self.MAX_PAGES + 1):
            response = self.response(page_url(page), max_bytes=self.MAX_BYTES)
            try:
                html = response.content.decode("utf-8-sig")
            finally:
                response.close()
            page_rows = list_dq_rows(html)
            if not page_rows:
                break
            for row in page_rows:
                if (not row["is_police_dept"] or row["viewer_path"] is None
                        or viewers >= self.MAX_VIEWERS):
                    continue
                viewers += 1
                try:
                    viewer = self.response(
                        GAZ_BASE + row["viewer_path"], max_bytes=self.MAX_BYTES)
                    try:
                        parsed = parse_dq_viewer(viewer.content.decode("utf-8-sig"))
                    finally:
                        viewer.close()
                except http_fetch.RobotsDisallowed:
                    raise
                except Exception:
                    self.warnings.append(
                        "TPE DQ doc_viewer fetch failed: " + row["viewer_path"])
                    continue
                row["reply_url"] = parsed["reply_url"]
                row["question_pdf_url"] = parsed["question_pdf_url"]
            rows.extend(page_rows)
        records = dq_catalog_records(rows)
        if not records:
            self.warnings.append("TPE DQ catalog listed no police written interpellations")
        return records, None
