"""Taoyuan council meeting page: emit catalog-only records for police report PDFs."""
import copy
import re
from urllib.parse import unquote

from national.tao_qa import list_report_pdfs, report_pdf_records
from .http import HttpAdapter

CATALOG_SOURCE_ID = "N-COUNCIL-TAO-CAT"
MEETING_URL = "https://www.tycc.gov.tw/TC/meeting.aspx?mid=41"
# The default list shows only the newest council term, which is empty until that term publishes.
# shortcut: c=20 is the third term; use c=21 here and in tao_qa.older_list_url once the fifth starts (2030-12).
PREVIOUS_TERM_URL = "https://www.tycc.gov.tw/TC/meeting.aspx?pn=1&mid=41&c=20&b=&s=&key="
# End-of-term minutes and committee reviews push the police PDFs off page 1.
PREVIOUS_TERM_PAGES = 3
ROBOTS_REDIRECT = "https://www.tycc.gov.tw/TC/404.html"


def catalog_source(tao_source):
    if not isinstance(tao_source, dict) or tao_source.get("national_source_id") != "N-COUNCIL-TAO":
        raise ValueError("catalog_source expects the N-COUNCIL-TAO registry row")
    result = copy.deepcopy(tao_source)
    result["national_source_id"] = CATALOG_SOURCE_ID
    result["endpoints"] = [MEETING_URL]
    result["robots"]["status"] = "NO_ROBOTS_RESOURCE"
    result["robots"]["absent_when_redirect_to"] = ROBOTS_REDIRECT
    result["scope"] = {"jurisdiction": tao_source["scope"]["jurisdiction"], "refresh_days": 1}
    result["known_bill_count"] = None
    result["capacity_estimate_mb"] = None
    result["notes"] = ["Derived in code from N-COUNCIL-TAO: meeting.aspx?mid=41 police work-report "
                       "and general interpellation PDF links become catalog-only council_transcript "
                       "records (title, date, official link; no PDF text)."]
    return result


EMPTY_LIST_TEXT = "目前並無相關資料"
PDF_HREF_RE = re.compile(r"href\s*=\s*[\"']([^\"']*/upload/41/[^\"']+\.pdf)[\"']", re.IGNORECASE)


def _term_has_no_police_pdfs_yet(page):
    """True for the site's own empty list, or a list of PDFs that are all about something else.

    An error page, a new layout or a renamed police PDF returns False, so the sync still fails.
    """
    names = [unquote(href) for href in PDF_HREF_RE.findall(page)]
    if not names:
        return EMPTY_LIST_TEXT in page
    return not any(
        ("警" in name or "質詢" in name) and "審查" not in name for name in names)


def current_report_pdfs(adapter, *, max_bytes):
    """Police PDFs on the meeting list; the previous term's while the newest term has none."""
    urls = [MEETING_URL] + [
        PREVIOUS_TERM_URL.replace("pn=1&", f"pn={pn}&")
        for pn in range(1, PREVIOUS_TERM_PAGES + 1)]
    for url in urls:
        response = adapter.response(url, max_bytes=max_bytes)
        try:
            page = response.content.decode("utf-8-sig")
        finally:
            response.close()
        items = list_report_pdfs(page)
        if items:
            if url != MEETING_URL:
                adapter.warnings.append(
                    "TAO newest council term listed no police PDFs; read the previous term")
            return items
        if not _term_has_no_police_pdfs_yet(page):
            break
    return []


class TaoCatalogAdapter(HttpAdapter):
    """Adapter over the TYCC meeting listing page.

    Fetches only listing pages; PDF files themselves are never downloaded.
    """

    REQUEST_PATHS = {"/TC/meeting.aspx"}
    MAX_BYTES = 4 * 1024 * 1024

    def fetch(self, source, cursor):
        if cursor is not None:
            raise ValueError("TAO catalog has no resume cursor")
        self.warnings = []
        records = report_pdf_records(current_report_pdfs(self, max_bytes=self.MAX_BYTES))
        if not records:
            self.warnings.append(
                "TAO catalog page listed no police report or general interpellation PDFs")
        return records, None
