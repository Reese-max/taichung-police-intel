"""NPA 各警察機關新聞發布 list pages → police_press_release records holding only title, update date and official link; page bodies are never stored.

Each run reads up to the first 3 list pages (15 entries each) and stops
early on a short page or a page with no new entries; entry view pages
are still never opened. With `today` set, each run also reads one older
list page chosen by today.toordinal() so press releases that have aged
off the first pages are backfilled over days.
"""
from datetime import date

import requests

from national.npa_news import (
    NEWS_LIST_URL, NEWS_PAGE_SIZE, list_news_items, news_list_page_url,
    news_record,
)
from national.npa_stats import list_page_count
from .http import HttpAdapter

NEWS_SOURCE_ID = "N-NPA-NEWS"


class NpaNewsAdapter(HttpAdapter):
    """Reads the NPA 各警察機關新聞發布 list pages.

    Each run reads up to the first NEWS_MAX_PAGES (3) list pages of 15
    entries each, stopping early on a short page or a page with no new
    entries; entry view pages are never opened. Each listed entry
    becomes a police_press_release record holding the title, the update
    date and the official link. With `today` set, each run also reads
    one older list page — index NEWS_MAX_PAGES + today.toordinal() mod
    the number of unlisted pages — so daily syncs step through every
    older page and backfill aged-off press releases over days.
    """

    REQUEST_PATHS = {"/ch/app/news/list"}
    PAGE_MAX_BYTES = 4 * 1024 * 1024
    NEWS_MAX_PAGES = 3

    def __init__(self, source, *, session=None, today=None):
        super().__init__(source, session=session)
        if today is not None and type(today) is not date:
            raise ValueError("today must be a date")
        self.today = today

    def fetch(self, source, cursor):
        if cursor is not None:
            raise ValueError("NPA news has no resume cursor")
        self.warnings = []
        seen = set()
        records = []
        first_html = None
        first_has_items = False
        for page in range(self.NEWS_MAX_PAGES):
            url = news_list_page_url(page)
            if page == 0:
                response = self.response(url, max_bytes=self.PAGE_MAX_BYTES)
            else:
                try:
                    response = self.response(url, max_bytes=self.PAGE_MAX_BYTES)
                except requests.RequestException as error:
                    self.warnings.append(
                        f"NPA news list page {page} could not be read: "
                        f"{type(error).__name__}")
                    break
            try:
                page_html = response.content.decode("utf-8-sig")
            finally:
                response.close()
            items = list_news_items(page_html)
            if page == 0:
                first_html = page_html
                first_has_items = bool(items)
            if not items:
                if page == 0:
                    self.warnings.append(
                        "NPA news list page listed no press releases")
                break
            added = 0
            for item in items:
                record = news_record(item)
                if record is None or record["external_id"] in seen:
                    continue
                seen.add(record["external_id"])
                records.append(record)
                added += 1
            if added == 0 or len(items) < NEWS_PAGE_SIZE:
                break
        if self.today is not None and first_has_items:
            count = list_page_count(first_html)
            if count is not None and count > self.NEWS_MAX_PAGES:
                older = count - self.NEWS_MAX_PAGES
                page = self.NEWS_MAX_PAGES + self.today.toordinal() % older
                url = news_list_page_url(page)
                try:
                    response = self.response(url, max_bytes=self.PAGE_MAX_BYTES)
                    try:
                        backfill_html = response.content.decode("utf-8-sig")
                    finally:
                        response.close()
                    backfill_items = list_news_items(backfill_html)
                except (requests.RequestException, ValueError) as error:
                    self.warnings.append(
                        "NPA news backfill list page failed: " + url
                        + " (" + type(error).__name__ + ")")
                    backfill_items = None
                if backfill_items is not None:
                    if not backfill_items:
                        self.warnings.append(
                            "NPA news backfill list page listed no press "
                            "releases: " + url)
                    else:
                        for item in backfill_items:
                            record = news_record(item)
                            if (record is not None
                                    and record["external_id"] not in seen):
                                seen.add(record["external_id"])
                                records.append(record)
                        self.warnings.append(
                            f"NPA news backfill: list page {page + 1} of "
                            f"{count}")
        return records, None


def news_source():
    """Return the code-defined registry row for the NPA 各警察機關新聞發布 source.

    A new dict is built on every call so a caller mutating the result
    never affects the next call.
    """
    return {
        "national_source_id": NEWS_SOURCE_ID,
        "provider": "內政部警政署",
        "official_authority": "內政部警政署",
        "tier": "REFERENCE",
        "status": "IMPLEMENTED_HTML",
        "transport": "HTTPS_HTML",
        "endpoints": [NEWS_LIST_URL],
        "allowed_hosts": ["https://www.npa.gov.tw"],
        "official_url_hosts": ["https://www.npa.gov.tw"],
        "robots": {"status": "HTML_NOT_ROBOTS", "failure_disallow_prefixes": ["/"],
                   "url": "https://www.npa.gov.tw/robots.txt", "observed_at": "2026-12-10",
                   "http_status": 200,
                   "observed_text": "HTTP 200 text/html error page (soft-404), no robots directives"},
        "min_request_interval_seconds": 2,
        "license": "政府資料開放授權條款-第1版（主站宣告；新聞發布頁未另載授權）",
        "license_source_url": None,
        "rights_class": "METADATA_ONLY",
        "public_fields": ["title", "case_number", "event_date", "jurisdiction",
                          "authority", "official_url", "license"],
        "required_secret": None,
        "scope": {"jurisdiction": "內政部警政署", "refresh_days": 1},
        "capacity_estimate_mb": None,
        "verified_at": "2026-12-10",
        "notes": ["Defined in code (no registry row): reads up to the first 3 pages "
                  "(15 entries each) of the 各警察機關新聞發布 list and stores each "
                  "entry's title, update date and official link only "
                  "(POLICE_KNOWLEDGE_SOURCES.md probe, 2026-12-10)."],
        "runner": "github-actions",
        "documented_open_api": False,
    }
