"""Taipei gaz.tcc.gov.tw 書面質詢 (警政衛生) list page: catalog-only council_written_interpellation records."""
import copy
import math
from datetime import date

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

    Daily runs fetch the first three list pages (newest 30 by date) plus each
    police row's doc_viewer page (at most 30). With today, six older pages
    are read daily, covering pages 4-63 every 10 days, with at most
    6 x (1 list + 10 viewer) = 66 extra GETs; never fetches PDFs. With
    backfill=True — or when resuming a stopped backfill through an int page
    cursor — each fetch walks one older list page and that page's viewers,
    returning the next page number until BACKFILL_PAGES pages have been
    walked.
    """

    REQUEST_PATHS = {
        "/search/dq/deptID/%E8%AD%A6%E6%94%BF%E8%A1%9B%E7%94%9F/result.html",
        DQ_VIEWER_PATH,
    }
    MAX_BYTES = 4 * 1024 * 1024
    MAX_PAGES = 3
    MAX_VIEWERS = 30
    BACKFILL_PAGES = 30
    RECENT_LAST_PAGE = 63
    RECENT_PAGES_PER_RUN = 6

    def __init__(self, source, *, session=None, backfill=False, today=None):
        super().__init__(source, session=session)
        if type(backfill) is not bool:
            raise ValueError("backfill must be a bool")
        self.backfill = backfill
        if today is not None and type(today) is not date:
            raise ValueError("today must be a date")
        self.today = today

    def _recent_pages(self):
        if (self.today is None or self.RECENT_PAGES_PER_RUN < 1
                or self.RECENT_LAST_PAGE <= self.MAX_PAGES):
            return []
        windows = math.ceil(
            (self.RECENT_LAST_PAGE - self.MAX_PAGES)
            / self.RECENT_PAGES_PER_RUN)
        index = self.today.toordinal() % windows
        first = (self.MAX_PAGES + 1
                 + index * self.RECENT_PAGES_PER_RUN)
        last = min(first + self.RECENT_PAGES_PER_RUN - 1,
                   self.RECENT_LAST_PAGE)
        return list(range(first, last + 1))

    def _fetch_page(self, page, viewers):
        response = self.response(page_url(page), max_bytes=self.MAX_BYTES)
        try:
            html = response.content.decode("utf-8-sig")
        finally:
            response.close()
        page_rows = list_dq_rows(html)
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
        return page_rows, viewers

    def fetch(self, source, cursor):
        if (cursor is not None
                and (isinstance(cursor, bool) or not isinstance(cursor, int)
                     or not 2 <= cursor <= self.BACKFILL_PAGES)):
            raise ValueError("invalid TPE DQ resume cursor")
        self.warnings = []
        if cursor is None and not self.backfill:
            rows = []
            viewers = 0
            for page in range(1, self.MAX_PAGES + 1):
                page_rows, viewers = self._fetch_page(page, viewers)
                if not page_rows:
                    break
                rows.extend(page_rows)
            recent_pages = self._recent_pages()
            if recent_pages:
                read = kept = replied = failed_streak = 0
                for page in recent_pages:
                    try:
                        page_rows, _ = self._fetch_page(page, 0)
                    except http_fetch.RobotsDisallowed:
                        raise
                    except Exception:
                        self.warnings.append(f"TPE DQ recent page {page} fetch failed")
                        failed_streak += 1
                        if failed_streak >= 2:
                            break
                        continue
                    failed_streak = 0
                    read += 1
                    eligible = [row for row in page_rows
                                if row.get("reply_url") or row.get("question_pdf_url")]
                    rows.extend(eligible)
                    kept += len(eligible)
                    replied += sum(bool(row.get("reply_url")) for row in eligible)
                self.warnings.append(
                    f"TPE DQ recent pages {recent_pages[0]}-{recent_pages[-1]} of "
                    f"{self.MAX_PAGES + 1}-{self.RECENT_LAST_PAGE}: "
                    f"{read} read, {kept} rows, {replied} with reply link")
            records = dq_catalog_records(rows)
            if not records:
                self.warnings.append(
                    "TPE DQ catalog listed no police written interpellations")
            return records, None
        page = 1 if cursor is None else cursor
        rows, _ = self._fetch_page(page, 0)
        if not rows:
            return [], None
        next_cursor = page + 1 if page < self.BACKFILL_PAGES else None
        return dq_catalog_records(rows), next_cursor
