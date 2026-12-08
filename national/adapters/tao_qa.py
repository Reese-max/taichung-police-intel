"""Taoyuan council police work-report PDFs: download recent reports, emit council_qa records."""
import copy
import io

from national.tao_qa import list_report_pdfs, report_qa_records
from .http import HttpAdapter
from .tao_catalog import MEETING_URL, ROBOTS_REDIRECT

QA_SOURCE_ID = "N-COUNCIL-TAO-QA"


def qa_source(tao_source):
    if not isinstance(tao_source, dict) or tao_source.get("national_source_id") != "N-COUNCIL-TAO":
        raise ValueError("qa_source expects the N-COUNCIL-TAO registry row")
    result = copy.deepcopy(tao_source)
    result["national_source_id"] = QA_SOURCE_ID
    result["endpoints"] = [MEETING_URL]
    result["robots"]["status"] = "NO_ROBOTS_RESOURCE"
    result["robots"]["absent_when_redirect_to"] = ROBOTS_REDIRECT
    fields = list(result["public_fields"])
    for field in ("proposer", "outcome"):
        if field not in fields:
            fields.append(field)
    result["public_fields"] = fields
    result["scope"] = {"jurisdiction": tao_source["scope"]["jurisdiction"], "refresh_days": 1}
    result["known_bill_count"] = None
    result["capacity_estimate_mb"] = None
    result["notes"] = ["Derived in code from N-COUNCIL-TAO: police work-report PDFs on "
                       "meeting.aspx?mid=41 become council_qa records holding only "
                       "<=120-char excerpts and the official link; PDF text is parsed "
                       "in memory and never stored."]
    return result


def pdf_text(body):
    if not isinstance(body, bytes):
        raise ValueError("body must be bytes")
    try:
        import pypdf
        reader = pypdf.PdfReader(io.BytesIO(body))
        if reader.is_encrypted:
            raise ValueError("encrypted PDF")
        return "\n".join(page.extract_text() or "" for page in reader.pages)
    except Exception:
        raise ValueError("unreadable PDF") from None


class TaoQaAdapter(HttpAdapter):
    """Downloads the newest Taoyuan police work-report PDFs from the meeting page.

    Only police_report links are fetched; PDF text is parsed in memory and
    never stored — records hold only <=120-char excerpts and the official link.
    With backfill=True up to BACKFILL_MAX_REPORTS reports are fetched instead
    of MAX_REPORTS.
    """

    MAX_REPORTS = 4
    BACKFILL_MAX_REPORTS = 16
    PAGE_MAX_BYTES = 4 * 1024 * 1024
    PDF_MAX_BYTES = 16 * 1024 * 1024

    def __init__(self, source, *, session=None, backfill=False):
        super().__init__(source, session=session)
        if type(backfill) is not bool:
            raise ValueError("backfill must be a bool")
        self.backfill = backfill

    def fetch(self, source, cursor):
        if cursor is not None:
            raise ValueError("TAO QA has no resume cursor")
        self.warnings = []
        response = self.response(MEETING_URL, max_bytes=self.PAGE_MAX_BYTES)
        try:
            page = response.content.decode("utf-8-sig")
        finally:
            response.close()
        reports = [item for item in list_report_pdfs(page)
                   if item["kind"] == "police_report"]
        reports.sort(key=lambda item: (item["uploaded_on"] or "", item["url"]),
                     reverse=True)
        if not reports:
            self.warnings.append("TAO QA page listed no police work-report PDFs")
            return [], None
        max_reports = self.BACKFILL_MAX_REPORTS if self.backfill else self.MAX_REPORTS
        if len(reports) > max_reports:
            total = len(reports)
            reports = reports[: max_reports]
            self.warnings.append(
                f"TAO QA report cap reached: kept {len(reports)} of {total}")
        records = []
        for item in reports:
            response = self.response(item["url"], max_bytes=self.PDF_MAX_BYTES)
            try:
                body = response.content
            finally:
                response.close()
            try:
                text = pdf_text(body)
            except ValueError:
                self.warnings.append(
                    "TAO QA could not read PDF text: " + item["title"])
                continue
            found = report_qa_records(text, item["url"])
            if not found:
                self.warnings.append(
                    "TAO QA report yielded no exchanges: " + item["title"])
            records.extend(found)
        return records, None
