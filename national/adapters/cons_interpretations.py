"""cons.judicial.gov.tw 大法官解釋 list pages → constitutional_interpretation records holding only 字號, 公布 date, 案由 title and official link; interpretation pages and text are never stored.

Each run reads up to the first 42 pages of the 大法官解釋 list (20
rows each of 字號, date and 案由) and stops early on a short page or a
page with no new interpretations; individual interpretation pages are
never opened and interpretation text is never stored.
"""
import requests

from national.cons_interpretations import (
    INTERPRETATION_LIST_URL, INTERPRETATION_PAGE_SIZE,
    interpretation_list_page_url, interpretation_record,
    list_interpretation_items,
)
from .http import HttpAdapter

CONS_INTERPRETATION_SOURCE_ID = "N-CONS-INTERP"


class ConsInterpretationsAdapter(HttpAdapter):
    """Reads up to the first 42 pages of the 大法官解釋 list.

    Up to 42 requests are made per run, stopping early on a short
    page or a page with no new interpretations; individual
    interpretation pages are never opened. Each listed interpretation
    becomes a constitutional_interpretation record holding the 字號,
    the 公布 date, the 案由 title and the official link.
    """

    REQUEST_PATHS = {"/judcurrent.aspx"}
    PAGE_MAX_BYTES = 4 * 1024 * 1024
    INTERPRETATION_MAX_PAGES = 42

    def fetch(self, source, cursor):
        if cursor is not None:
            raise ValueError("cons.judicial interpretations have no resume cursor")
        self.warnings = []
        seen = set()
        records = []
        for page in range(self.INTERPRETATION_MAX_PAGES):
            url = interpretation_list_page_url(page)
            if page == 0:
                response = self.response(url,
                                         max_bytes=self.PAGE_MAX_BYTES)
            else:
                try:
                    response = self.response(url,
                                             max_bytes=self.PAGE_MAX_BYTES)
                except requests.RequestException as error:
                    self.warnings.append(
                        f"cons.judicial interpretation list page {page + 1} "
                        f"could not be read: {type(error).__name__}")
                    break
            try:
                page_html = response.content.decode("utf-8-sig")
            finally:
                response.close()
            items = list_interpretation_items(page_html)
            if not items:
                if page == 0:
                    self.warnings.append(
                        "cons.judicial interpretation list page listed no "
                        "interpretations")
                break
            added = 0
            for item in items:
                record = interpretation_record(item)
                if record is None or record["external_id"] in seen:
                    continue
                seen.add(record["external_id"])
                records.append(record)
                added += 1
            if added == 0 or len(items) < INTERPRETATION_PAGE_SIZE:
                break
        return records, None


def cons_interpretation_source():
    """Return the code-defined registry row for the cons.judicial source.

    A new dict is built on every call so a caller mutating the result
    never affects the next call.
    """
    return {
        "national_source_id": CONS_INTERPRETATION_SOURCE_ID,
        "provider": "憲法法庭",
        "official_authority": "憲法法庭",
        "tier": "REFERENCE",
        "status": "IMPLEMENTED_HTML",
        "transport": "HTTPS_HTML",
        "endpoints": [INTERPRETATION_LIST_URL],
        "allowed_hosts": ["https://cons.judicial.gov.tw"],
        "official_url_hosts": ["https://cons.judicial.gov.tw"],
        "robots": {"status": "HTML_NOT_ROBOTS", "failure_disallow_prefixes": ["/"],
                   "url": "https://cons.judicial.gov.tw/robots.txt", "observed_at": "2026-12-25",
                   "http_status": 200,
                   "observed_text": "HTTP 200 text/html 404 error page (soft-404), no robots directives"},
        "min_request_interval_seconds": 2,
        "license": "憲法法庭全球資訊網網站資料開放宣告（無償、非專屬、須註明出處）",
        "license_source_url": "https://cons.judicial.gov.tw/docdata.aspx?fid=2122",
        "rights_class": "METADATA_ONLY",
        "public_fields": ["title", "case_number", "event_date", "jurisdiction",
                          "authority", "official_url", "license"],
        "required_secret": None,
        "scope": {"jurisdiction": "全國", "refresh_days": 7},
        "capacity_estimate_mb": None,
        "verified_at": "2026-12-25",
        "notes": ["Defined in code (no registry row): reads up to 42 "
                  "pages (20 rows each) of the 解釋 list, stopping early "
                  "on a short page or a page with no new interpretations, "
                  "and stores 字號, date, 案由 and official link "
                  "(POLICE_KNOWLEDGE_SOURCES.md probe, 2026-12-25)."],
        # The site never answered GitHub-hosted runners (2026-12-25); it answers from Taiwan.
        "runner": "xisx-pc",
        "documented_open_api": False,
    }
