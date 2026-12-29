"""CIB 刑事警察局破案快訊 list pages → cib_case_news records holding only title, 發布日期 and official link; view pages are never opened and page bodies are never stored.

Each run reads up to the first 3 pages of the 破案快訊 list (15
entries each) and stops early on a short page or a page with no new
entries; entry view pages are never opened and page bodies are never
stored.
"""
import requests

from national.cib_news import (
    CASE_NEWS_LIST_URL, case_news_record, list_case_news_items,
)
from .http import HttpAdapter

CIB_NEWS_SOURCE_ID = "N-CIB-CASE-NEWS"
CIB_NEWS_PAGE_SIZE = 15


def case_news_list_page_url(page):
    """Return the list-page URL for a 0-based page index.

    page 0 is CASE_NEWS_LIST_URL unchanged; page >= 1 appends the
    site's 0-based paging parameters &page=N&pageSize=15 (same paging
    as national.npa_news.news_list_page_url).
    """
    if isinstance(page, bool) or not isinstance(page, int) or page < 0:
        raise ValueError("page must be an int >= 0")
    if page == 0:
        return CASE_NEWS_LIST_URL
    return (CASE_NEWS_LIST_URL + "&page=" + str(page)
            + "&pageSize=" + str(CIB_NEWS_PAGE_SIZE))


class CibNewsAdapter(HttpAdapter):
    """Reads up to the first 3 pages of the CIB 破案快訊 list.

    Up to 3 requests are made per run, stopping early on a short page
    or a page with no new entries; entry view pages are never opened.
    Each listed entry becomes a cib_case_news record holding the
    title, the 發布日期 and the official link.
    """

    REQUEST_PATHS = {"/ch/app/news/list"}
    PAGE_MAX_BYTES = 4 * 1024 * 1024
    CASE_NEWS_MAX_PAGES = 3

    def fetch(self, source, cursor):
        if cursor is not None:
            raise ValueError("CIB case news has no resume cursor")
        self.warnings = []
        seen = set()
        records = []
        for page in range(self.CASE_NEWS_MAX_PAGES):
            url = case_news_list_page_url(page)
            if page == 0:
                response = self.response(url,
                                         max_bytes=self.PAGE_MAX_BYTES)
            else:
                try:
                    response = self.response(url,
                                             max_bytes=self.PAGE_MAX_BYTES)
                except requests.RequestException as error:
                    self.warnings.append(
                        f"CIB case news list page {page + 1} "
                        f"could not be read: {type(error).__name__}")
                    break
            try:
                page_html = response.content.decode("utf-8-sig")
            finally:
                response.close()
            items = list_case_news_items(page_html)
            if not items:
                if page == 0:
                    self.warnings.append(
                        "CIB case news list page listed no case news")
                break
            added = 0
            for item in items:
                record = case_news_record(item)
                if record is None or record["external_id"] in seen:
                    continue
                seen.add(record["external_id"])
                records.append(record)
                added += 1
            if added == 0 or len(items) < CIB_NEWS_PAGE_SIZE:
                break
        return records, None


def cib_news_source():
    """Return the code-defined registry row for the CIB 破案快訊 source.

    A new dict is built on every call so a caller mutating the result
    never affects the next call.
    """
    return {
        "national_source_id": CIB_NEWS_SOURCE_ID,
        "provider": "內政部警政署刑事警察局",
        "official_authority": "內政部警政署刑事警察局",
        "tier": "REFERENCE",
        "status": "IMPLEMENTED_HTML",
        "transport": "HTTPS_HTML",
        "endpoints": [CASE_NEWS_LIST_URL],
        "allowed_hosts": ["https://www.cib.npa.gov.tw"],
        "official_url_hosts": ["https://www.cib.npa.gov.tw"],
        "robots": {"status": "HTML_NOT_ROBOTS", "failure_disallow_prefixes": ["/"],
                   "url": "https://www.cib.npa.gov.tw/robots.txt", "observed_at": "2026-12-25",
                   "http_status": 200,
                   "observed_text": "HTTP 200 text/html error page (soft-404), no robots directives"},
        "min_request_interval_seconds": 2,
        "license": "刑事警察局政府網站資料開放宣告（政府資料開放授權條款）",
        "license_source_url": "https://www.cib.npa.gov.tw/ch/app/artwebsite/view?module=artwebsite&id=1448&serno=4a4f6936-a1ab-45d2-afe5-c5018f726b10",
        "rights_class": "METADATA_ONLY",
        "public_fields": ["title", "case_number", "event_date", "jurisdiction",
                          "authority", "official_url", "license"],
        "required_secret": None,
        "scope": {"jurisdiction": "內政部警政署刑事警察局", "refresh_days": 1},
        "capacity_estimate_mb": None,
        "verified_at": "2026-12-25",
        "notes": ["Defined in code (no registry row): reads up to the first 3 pages "
                  "(15 entries each) of the 破案快訊 list and stores each "
                  "entry's title, 發布日期 and official link only "
                  "(POLICE_KNOWLEDGE_SOURCES.md probe, 2026-12-25)."],
        "runner": "github-actions",
        "documented_open_api": False,
    }
