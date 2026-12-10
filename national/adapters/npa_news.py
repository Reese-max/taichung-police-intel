"""NPA 各警察機關新聞發布 list page → police_press_release records holding only title, update date and official link; page bodies are never stored."""
from national.npa_news import NEWS_LIST_URL, list_news_items, news_record
from .http import HttpAdapter

NEWS_SOURCE_ID = "N-NPA-NEWS"


class NpaNewsAdapter(HttpAdapter):
    """Reads the NPA 各警察機關新聞發布 list page.

    One HTTP request per run fetches only the first list page (entry view
    pages are never opened); each listed entry becomes a
    police_press_release record holding the title, the update date and
    the official link.
    """

    REQUEST_PATHS = {"/ch/app/news/list"}
    PAGE_MAX_BYTES = 4 * 1024 * 1024

    def fetch(self, source, cursor):
        if cursor is not None:
            raise ValueError("NPA news has no resume cursor")
        self.warnings = []
        response = self.response(NEWS_LIST_URL, max_bytes=self.PAGE_MAX_BYTES)
        try:
            page = response.content.decode("utf-8-sig")
        finally:
            response.close()
        items = list_news_items(page)
        if not items:
            self.warnings.append("NPA news list page listed no press releases")
            return [], None
        seen = set()
        records = []
        for item in items:
            record = news_record(item)
            if record is None or record["external_id"] in seen:
                continue
            seen.add(record["external_id"])
            records.append(record)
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
        "notes": ["Defined in code (no registry row): reads only the first page of the "
                  "各警察機關新聞發布 list and stores each entry's title, update date "
                  "and official link only (POLICE_KNOWLEDGE_SOURCES.md probe, 2026-12-10)."],
        "runner": "github-actions",
        "documented_open_api": False,
    }
