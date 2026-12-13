"""NPA 警政統計通報 bulletins: emit stats_bulletin records from PDF cover pages; PDF text is parsed in memory and never stored."""
import io
from datetime import date

import requests

from national.npa_stats import (BULLETIN_LIST_URL, bulletin_list_page_url,
                                bulletin_record, list_bulletin_docs,
                                list_page_count, parse_bulletin_cover)
from .http import HttpAdapter

STATS_SOURCE_ID = "N-NPA-STATS"


def cover_text(body):
    if not isinstance(body, bytes):
        raise ValueError("body must be bytes")
    try:
        import pypdf
        reader = pypdf.PdfReader(io.BytesIO(body))
        if reader.is_encrypted:
            raise ValueError("encrypted PDF")
        if len(reader.pages) == 0:
            raise ValueError("empty PDF")
        return reader.pages[0].extract_text() or ""
    except Exception:
        raise ValueError("unreadable PDF") from None


class NpaStatsAdapter(HttpAdapter):
    """Downloads the newest NPA 警政統計通報 bulletin PDFs.

    Fetches the wg057 bulletin list page, downloads the newest MAX_DOCS
    document links in page order (newest first), reads only page-1 cover
    text in memory, and emits stats_bulletin records holding the ROC
    year/week title, publish date, a <=120-char excerpt and the official
    link; PDF text is never stored. With `today` set, each run also
    downloads one rotating window of ROTATION_DOCS older list-page
    bulletins chosen by today.toordinal(), so daily syncs step through
    every bulletin on the list page. Each dated run also fetches one
    older paginated list page and downloads a rotating ROTATION_DOCS
    window of its bulletins, so bulletins that have aged off the first
    list page are backfilled over days. A failed PDF download is skipped
    with a warning so the other PDFs' records are still returned.
    """

    REQUEST_PATHS = {"/ch/app/data/list", "/ch/app/data/doc"}
    MAX_DOCS = 4
    ROTATION_DOCS = 2
    PAGE_MAX_BYTES = 4 * 1024 * 1024
    PDF_MAX_BYTES = 16 * 1024 * 1024

    def __init__(self, source, *, session=None, today=None):
        super().__init__(source, session=session)
        if today is not None and type(today) is not date:
            raise ValueError("today must be a date")
        self.today = today

    def fetch(self, source, cursor):
        if cursor is not None:
            raise ValueError("NPA stats has no resume cursor")
        self.warnings = []
        response = self.response(BULLETIN_LIST_URL, max_bytes=self.PAGE_MAX_BYTES)
        try:
            page = response.content.decode("utf-8-sig")
        finally:
            response.close()
        urls = list_bulletin_docs(page)
        if not urls:
            self.warnings.append("NPA stats list page listed no bulletin documents")
            return [], None
        total = len(urls)
        if total > self.MAX_DOCS:
            if self.today is None:
                self.warnings.append(
                    f"NPA stats bulletin cap reached: kept {self.MAX_DOCS} of {total}")
                urls = urls[: self.MAX_DOCS]
            else:
                newest = urls[: self.MAX_DOCS]
                older = urls[self.MAX_DOCS:]
                windows = -(-len(older) // self.ROTATION_DOCS)
                index = self.today.toordinal() % windows
                extra = older[index * self.ROTATION_DOCS:
                              (index + 1) * self.ROTATION_DOCS]
                urls = newest + extra
                if len(urls) < total:
                    self.warnings.append(
                        f"NPA stats bulletin cap reached: kept {len(urls)} of "
                        f"{total} (rotation window {index + 1} of {windows})")
        if self.today is not None:
            count = list_page_count(page)
            if count is not None and count > 1:
                older_pages = count - 1
                d = self.today.toordinal()
                page_no = 1 + d % older_pages
                backfill_url = bulletin_list_page_url(page_no)
                try:
                    response = self.response(backfill_url,
                                             max_bytes=self.PAGE_MAX_BYTES)
                    try:
                        backfill_page = response.content.decode("utf-8-sig")
                    finally:
                        response.close()
                    older_urls = list_bulletin_docs(backfill_page)
                except (requests.RequestException, ValueError) as error:
                    self.warnings.append(
                        "NPA stats backfill list page failed: " + backfill_url
                        + " (" + type(error).__name__ + ")")
                    older_urls = None
                if older_urls is not None:
                    if not older_urls:
                        self.warnings.append(
                            "NPA stats backfill list page listed no bulletin "
                            "documents: " + backfill_url)
                    else:
                        windows = -(-len(older_urls) // self.ROTATION_DOCS)
                        index = (d // older_pages) % windows
                        urls = urls + [
                            url for url
                            in older_urls[index * self.ROTATION_DOCS:
                                          (index + 1) * self.ROTATION_DOCS]
                            if url not in urls]
                        self.warnings.append(
                            f"NPA stats backfill: list page {page_no + 1} of "
                            f"{count} (window {index + 1} of {windows})")
        records = []
        for url in urls:
            try:
                response = self.response(url, max_bytes=self.PDF_MAX_BYTES)
                try:
                    body = response.content
                finally:
                    response.close()
            except (requests.RequestException, ValueError) as error:
                self.warnings.append(
                    "NPA stats PDF download failed: " + url
                    + " (" + type(error).__name__ + ")")
                continue
            try:
                text = cover_text(body)
            except ValueError:
                self.warnings.append(
                    "NPA stats could not read PDF text: " + url)
                continue
            cover = parse_bulletin_cover(text)
            if cover is None:
                self.warnings.append(
                    "NPA stats PDF had no bulletin header: " + url)
                continue
            record = bulletin_record(cover, url)
            if record is not None:
                records.append(record)
        seen = set()
        unique = []
        for record in records:
            if record["external_id"] in seen:
                continue
            seen.add(record["external_id"])
            unique.append(record)
        return unique, None


def stats_source():
    """Return the code-defined registry row for the NPA 警政統計通報 source.

    A new dict is built on every call so a caller mutating the result
    never affects the next call.
    """
    return {
        "national_source_id": STATS_SOURCE_ID,
        "provider": "內政部警政署",
        "official_authority": "內政部警政署",
        "tier": "REFERENCE",
        "status": "IMPLEMENTED_PDF",
        "transport": "HTTPS_PDF",
        "endpoints": [BULLETIN_LIST_URL],
        "allowed_hosts": ["https://www.npa.gov.tw"],
        "official_url_hosts": ["https://www.npa.gov.tw"],
        "robots": {"status": "HTML_NOT_ROBOTS", "failure_disallow_prefixes": ["/"],
                   "url": "https://www.npa.gov.tw/robots.txt", "observed_at": "2026-12-10",
                   "http_status": 200,
                   "observed_text": "HTTP 200 text/html error page (soft-404), no robots directives"},
        "min_request_interval_seconds": 2,
        "license": "政府資料開放授權條款-第1版（主站宣告；通報頁未另載授權）",
        "license_source_url": None,
        "rights_class": "METADATA_ONLY",
        "public_fields": ["title", "case_number", "event_date", "jurisdiction",
                          "authority", "official_url", "license"],
        "required_secret": None,
        "scope": {"jurisdiction": "內政部警政署", "refresh_days": 1},
        "capacity_estimate_mb": None,
        "verified_at": "2026-12-10",
        "notes": ["Defined in code (no registry row): newest 警政統計通報 PDFs from the "
                  "wg057 list page become stats_bulletin records holding the ROC year/week "
                  "title, publish date, a <=120-char cover excerpt and the official link; "
                  "PDF text is never stored (POLICE_KNOWLEDGE_SOURCES.md probes, 2026-12-10)."],
        "runner": "github-actions",
        "documented_open_api": False,
    }
