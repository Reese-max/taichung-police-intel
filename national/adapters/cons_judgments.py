"""cons.judicial.gov.tw 憲法法庭判決 list page → constitutional_judgment records holding only 字號, decision date, 案由 title and official link; judgment pages and text are never stored.

Each run reads up to the first 3 pages of the 憲法法庭 判決 list (20
rows each of 字號, date and 案由) and stops early on a short page or a
page with no new judgments; individual judgment pages are never opened
and judgment text is never stored.
"""
import requests

from national.cons_judgments import (
    JUDGMENT_LIST_URL, JUDGMENT_PAGE_SIZE, judgment_list_page_url,
    judgment_record, list_judgment_items,
)
from .http import HttpAdapter

CONS_JUDGMENT_SOURCE_ID = "N-CONS-JUDGMENT"


class ConsJudgmentsAdapter(HttpAdapter):
    """Reads up to the first 3 pages of the 憲法法庭 判決 list.

    Up to three requests are made per run, stopping early on a short
    page or a page with no new judgments; individual judgment pages are
    never opened. Each listed judgment becomes a constitutional_judgment
    record holding the 字號, the decision date, the 案由 title and the
    official link.
    """

    REQUEST_PATHS = {"/judcurrentNew1.aspx"}
    PAGE_MAX_BYTES = 4 * 1024 * 1024
    JUDGMENT_MAX_PAGES = 3

    def fetch(self, source, cursor):
        if cursor is not None:
            raise ValueError("cons.judicial judgments have no resume cursor")
        self.warnings = []
        seen = set()
        records = []
        for page in range(self.JUDGMENT_MAX_PAGES):
            url = judgment_list_page_url(page)
            if page == 0:
                response = self.response(url,
                                         max_bytes=self.PAGE_MAX_BYTES)
            else:
                try:
                    response = self.response(url,
                                             max_bytes=self.PAGE_MAX_BYTES)
                except requests.RequestException as error:
                    self.warnings.append(
                        f"cons.judicial judgment list page {page + 1} "
                        f"could not be read: {type(error).__name__}")
                    break
            try:
                page_html = response.content.decode("utf-8-sig")
            finally:
                response.close()
            items = list_judgment_items(page_html)
            if not items:
                if page == 0:
                    self.warnings.append(
                        "cons.judicial judgment list page listed no "
                        "judgments")
                break
            added = 0
            for item in items:
                record = judgment_record(item)
                if record is None or record["external_id"] in seen:
                    continue
                seen.add(record["external_id"])
                records.append(record)
                added += 1
            if added == 0 or len(items) < JUDGMENT_PAGE_SIZE:
                break
        return records, None


def cons_judgment_source():
    """Return the code-defined registry row for the cons.judicial source.

    A new dict is built on every call so a caller mutating the result
    never affects the next call.
    """
    return {
        "national_source_id": CONS_JUDGMENT_SOURCE_ID,
        "provider": "憲法法庭",
        "official_authority": "憲法法庭",
        "tier": "REFERENCE",
        "status": "IMPLEMENTED_HTML",
        "transport": "HTTPS_HTML",
        "endpoints": [JUDGMENT_LIST_URL],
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
        "scope": {"jurisdiction": "全國", "refresh_days": 1},
        "capacity_estimate_mb": None,
        "verified_at": "2026-12-25",
        "notes": ["Defined in code (no registry row): reads up to the first "
                  "3 pages (20 rows each) of the 判決 list, stopping early "
                  "on a short page or a page with no new judgments, and "
                  "stores 字號, date, 案由 and official link "
                  "(POLICE_KNOWLEDGE_SOURCES.md probe, 2026-12-25)."],
        # The site never answered GitHub-hosted runners (2026-12-25); it answers from Taiwan.
        "runner": "xisx-pc",
        "documented_open_api": False,
    }
