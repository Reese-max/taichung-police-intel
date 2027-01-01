"""CIB 刑事警察局破案快訊 list pages → cib_case_news records holding only title, 發布日期 and official link; view pages are never opened and page bodies are never stored.

Each run reads up to the first 3 pages of the 破案快訊 list (15
entries each) and stops early on a short page or a page with no new
entries; entry view pages are never opened and page bodies are never
stored. With `today` set (the daily sync), each run also reads one
rotating window of BACKFILL_PAGES (5) older list pages chosen by
today.toordinal(), so entries that have aged off the first 3 pages
are backfilled over days.

Pagination probe (2027-01-01, project User-Agent): GET the list URL
showed 「頁數 1/52 共有 771 筆」 and GET the same URL plus
&page=3&pageSize=15 showed 「頁數 4/52 共有 771 筆」 with 15
entries whose sernos did not repeat page 0's.
"""
import math
from datetime import date

import requests

from intel_v2 import http_fetch
from national.cib_news import (
    CASE_NEWS_LIST_URL, case_news_record, list_case_news_items,
)
from national.npa_stats import list_page_count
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
    """Reads the CIB 破案快訊 list pages.

    Up to 3 requests per run read the first CASE_NEWS_MAX_PAGES (3)
    list pages, stopping early on a short page or a page with no new
    entries; entry view pages are never opened. Each listed entry
    becomes a cib_case_news record holding the title, the 發布日期
    and the official link. With `today` set, each run also reads one
    rotating window of BACKFILL_PAGES (5) older list pages — index
    today.toordinal() mod the number of windows — so daily syncs
    step through every older page and backfill aged-off entries over
    days.
    """

    REQUEST_PATHS = {"/ch/app/news/list"}
    PAGE_MAX_BYTES = 4 * 1024 * 1024
    CASE_NEWS_MAX_PAGES = 3
    BACKFILL_PAGES = 5

    def __init__(self, source, *, session=None, today=None):
        super().__init__(source, session=session)
        if today is not None and type(today) is not date:
            raise ValueError("today must be a date")
        self.today = today

    def fetch(self, source, cursor):
        if cursor is not None:
            raise ValueError("CIB case news has no resume cursor")
        self.warnings = []
        seen = set()
        records = []
        first_html = None
        first_has_items = False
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
            if page == 0:
                first_html = page_html
                first_has_items = bool(items)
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
        if self.today is not None and first_has_items:
            count = list_page_count(first_html)
            if count is not None and count > self.CASE_NEWS_MAX_PAGES:
                older = count - self.CASE_NEWS_MAX_PAGES
                windows = math.ceil(older / self.BACKFILL_PAGES)
                index = self.today.toordinal() % windows
                first_page = (self.CASE_NEWS_MAX_PAGES
                              + index * self.BACKFILL_PAGES)
                last_page = min(first_page + self.BACKFILL_PAGES, count)
                read_first = None
                read_last = None
                for page in range(first_page, last_page):
                    url = case_news_list_page_url(page)
                    try:
                        response = self.response(
                            url, max_bytes=self.PAGE_MAX_BYTES)
                        try:
                            page_html = response.content.decode("utf-8-sig")
                        finally:
                            response.close()
                        items = list_case_news_items(page_html)
                    except http_fetch.RobotsDisallowed:
                        raise
                    except (requests.RequestException, ValueError) as error:
                        self.warnings.append(
                            "CIB case news backfill list page failed: "
                            + url + " (" + type(error).__name__ + ")")
                        break
                    if not items:
                        self.warnings.append(
                            "CIB case news backfill list page listed no "
                            "case news: " + url)
                        break
                    if read_first is None:
                        read_first = page
                    read_last = page
                    for item in items:
                        record = case_news_record(item)
                        if (record is not None
                                and record["external_id"] not in seen):
                            seen.add(record["external_id"])
                            records.append(record)
                if read_first is not None:
                    self.warnings.append(
                        f"CIB case news backfill: list pages "
                        f"{read_first + 1}-{read_last + 1} of {count}")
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
                  "(15 entries each) of the 破案快訊 list plus one rotating "
                  "window of 5 older list pages on each daily run, and "
                  "stores each entry's title, 發布日期 and official link "
                  "only (POLICE_KNOWLEDGE_SOURCES.md probe 2026-12-25; "
                  "page=3 probe 2027-01-01: 頁數 4/52 共有 771 筆, "
                  "15 entries)."],
        "runner": "github-actions",
        "documented_open_api": False,
    }
