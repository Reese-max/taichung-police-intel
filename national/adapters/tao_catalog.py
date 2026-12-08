"""Taoyuan council meeting page: emit catalog-only records for police report PDFs."""
import copy

from national.tao_qa import list_report_pdfs, report_pdf_records
from .http import HttpAdapter

CATALOG_SOURCE_ID = "N-COUNCIL-TAO-CAT"
MEETING_URL = "https://www.tycc.gov.tw/TC/meeting.aspx?mid=41"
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


class TaoCatalogAdapter(HttpAdapter):
    """Single-page adapter over the TYCC meeting listing page.

    Fetches only the listing page; PDF files themselves are never downloaded.
    """

    REQUEST_PATHS = {"/TC/meeting.aspx"}
    MAX_BYTES = 4 * 1024 * 1024

    def fetch(self, source, cursor):
        if cursor is not None:
            raise ValueError("TAO catalog has no resume cursor")
        self.warnings = []
        response = self.response(MEETING_URL, max_bytes=self.MAX_BYTES)
        try:
            page = response.content.decode("utf-8-sig")
        finally:
            response.close()
        records = report_pdf_records(list_report_pdfs(page))
        if not records:
            self.warnings.append(
                "TAO catalog page listed no police report or general interpellation PDFs")
        return records, None
