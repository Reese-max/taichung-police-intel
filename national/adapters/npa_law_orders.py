"""NPA 法規命令發布 list pages → police_law_order records holding only title, publish date and official link; page bodies and attachments are never stored.

Each run reads up to the first 7 list pages (15 entries each) and stops
early on a short page or a page with no new entries; entry view pages
are still never opened and attachments are never downloaded.
"""
import requests

from national.npa_law_orders import (
    LAW_ORDER_LIST_URL, LAW_ORDER_PAGE_SIZE, law_order_list_page_url,
    law_order_record, list_law_order_items,
)
from .http import HttpAdapter

LAW_ORDER_SOURCE_ID = "N-NPA-LAW-ORDER"


class NpaLawOrdersAdapter(HttpAdapter):
    """Reads the NPA 法規命令發布 list pages.

    Each run reads up to LAW_ORDER_MAX_PAGES (7) list pages of 15
    entries each, stopping early on a short page or a page with no new
    entries; entry view pages are never opened. Each listed entry
    becomes a police_law_order record holding the title, the publish
    date and the official link.
    """

    REQUEST_PATHS = {"/ch/app/data/list"}
    PAGE_MAX_BYTES = 4 * 1024 * 1024
    LAW_ORDER_MAX_PAGES = 7

    def fetch(self, source, cursor):
        if cursor is not None:
            raise ValueError("NPA law orders have no resume cursor")
        self.warnings = []
        seen = set()
        records = []
        for page in range(self.LAW_ORDER_MAX_PAGES):
            url = law_order_list_page_url(page)
            if page == 0:
                response = self.response(url, max_bytes=self.PAGE_MAX_BYTES)
            else:
                try:
                    response = self.response(url, max_bytes=self.PAGE_MAX_BYTES)
                except requests.RequestException as error:
                    self.warnings.append(
                        f"NPA law-order list page {page} could not be read: "
                        f"{type(error).__name__}")
                    break
            try:
                page_html = response.content.decode("utf-8-sig")
            finally:
                response.close()
            items = list_law_order_items(page_html)
            if not items:
                if page == 0:
                    self.warnings.append(
                        "NPA law-order list page listed no law orders")
                break
            added = 0
            for item in items:
                record = law_order_record(item)
                if record is None or record["external_id"] in seen:
                    continue
                seen.add(record["external_id"])
                records.append(record)
                added += 1
            if added == 0 or len(items) < LAW_ORDER_PAGE_SIZE:
                break
        return records, None


def law_order_source():
    """Return the code-defined registry row for the NPA 法規命令發布 source.

    A new dict is built on every call so a caller mutating the result
    never affects the next call.
    """
    return {
        "national_source_id": LAW_ORDER_SOURCE_ID,
        "provider": "內政部警政署",
        "official_authority": "內政部警政署",
        "tier": "REFERENCE",
        "status": "IMPLEMENTED_HTML",
        "transport": "HTTPS_HTML",
        "endpoints": [LAW_ORDER_LIST_URL],
        "allowed_hosts": ["https://www.npa.gov.tw"],
        "official_url_hosts": ["https://www.npa.gov.tw"],
        "robots": {"status": "HTML_NOT_ROBOTS", "failure_disallow_prefixes": ["/"],
                   "url": "https://www.npa.gov.tw/robots.txt", "observed_at": "2026-12-15",
                   "http_status": 200,
                   "observed_text": "HTTP 200 text/html error page (soft-404), no robots directives"},
        "min_request_interval_seconds": 2,
        "license": "政府資料開放授權條款-第1版（主站宣告；法規命令發布頁未另載授權）",
        "license_source_url": None,
        "rights_class": "METADATA_ONLY",
        "public_fields": ["title", "case_number", "event_date", "jurisdiction",
                          "authority", "official_url", "license"],
        "required_secret": None,
        "scope": {"jurisdiction": "內政部警政署", "refresh_days": 1},
        "capacity_estimate_mb": None,
        "verified_at": "2026-12-15",
        "notes": ["Defined in code (no registry row): reads up to 7 pages "
                  "(15 entries each) of the 法規命令發布 list and stores each "
                  "entry's title, publish date and official link only "
                  "(POLICE_KNOWLEDGE_SOURCES.md probe, 2026-12-15)."],
        "runner": "github-actions",
        "documented_open_api": False,
    }
