"""Taoyuan council police work-report and 市政總質詢 PDFs: emit council_qa records."""
import copy
import io
from datetime import date

from national.tao_qa import (
    interpellation_qa_records,
    list_report_pdfs,
    report_qa_records,
)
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
    result["notes"] = ["Derived in code from N-COUNCIL-TAO: police work-report and "
                       "市政總質詢 PDFs on meeting.aspx?mid=41 become council_qa "
                       "records holding only <=120-char excerpts (市政總質詢 keeps "
                       "police answers only) and the official link; PDF text is "
                       "parsed in memory and never stored."]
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
    """Downloads the newest Taoyuan police work-report and 市政總質詢 PDFs.

    police_report and general_interpellation links are fetched; PDF text is
    parsed in memory and never stored — records hold only <=120-char excerpts
    and the official link. 市政總質詢 PDFs contribute police answers only.
    Daily runs fetch the newest MAX_REPORTS police work-report PDFs plus one
    rotating window of ROTATION_REPORTS older ones, and the newest
    MAX_INTERPELLATIONS 市政總質詢 PDFs plus one rotating window of
    ROTATION_INTERPELLATIONS older ones, both chosen by today.toordinal(),
    so every listed PDF is loaded within a few days.
    With backfill=True up to BACKFILL_MAX_REPORTS / BACKFILL_MAX_INTERPELLATIONS
    PDFs of each kind are fetched instead of MAX_REPORTS / MAX_INTERPELLATIONS.
    """

    MAX_REPORTS = 4
    BACKFILL_MAX_REPORTS = 16
    MAX_INTERPELLATIONS = 4
    BACKFILL_MAX_INTERPELLATIONS = 16
    ROTATION_REPORTS = 4
    ROTATION_INTERPELLATIONS = 4
    PAGE_MAX_BYTES = 4 * 1024 * 1024
    PDF_MAX_BYTES = 16 * 1024 * 1024

    def __init__(self, source, *, session=None, backfill=False, today=None):
        super().__init__(source, session=session)
        if type(backfill) is not bool:
            raise ValueError("backfill must be a bool")
        self.backfill = backfill
        if today is not None and type(today) is not date:
            raise ValueError("today must be a date")
        self.today = today if today is not None else date.today()

    def fetch(self, source, cursor):
        if cursor is not None:
            raise ValueError("TAO QA has no resume cursor")
        self.warnings = []
        response = self.response(MEETING_URL, max_bytes=self.PAGE_MAX_BYTES)
        try:
            page = response.content.decode("utf-8-sig")
        finally:
            response.close()
        items = list_report_pdfs(page)
        sort_key = lambda item: (item["uploaded_on"] or "", item["url"])
        reports = [item for item in items if item["kind"] == "police_report"]
        reports.sort(key=sort_key, reverse=True)
        interpellations = [item for item in items
                           if item["kind"] == "general_interpellation"]
        interpellations.sort(key=sort_key, reverse=True)
        if not reports:
            self.warnings.append("TAO QA page listed no police work-report PDFs")
            if not interpellations:
                return [], None
        if self.backfill:
            if len(reports) > self.BACKFILL_MAX_REPORTS:
                total = len(reports)
                reports = reports[: self.BACKFILL_MAX_REPORTS]
                self.warnings.append(
                    f"TAO QA report cap reached: kept {len(reports)} of {total}")
        else:
            newest = reports[: self.MAX_REPORTS]
            older = reports[self.MAX_REPORTS:]
            total = len(reports)
            reports = newest
            if older:
                windows = -(-len(older) // self.ROTATION_REPORTS)
                index = self.today.toordinal() % windows
                extra = older[index * self.ROTATION_REPORTS:
                              (index + 1) * self.ROTATION_REPORTS]
                reports = newest + extra
                if len(reports) < total:
                    self.warnings.append(
                        f"TAO QA report cap reached: kept "
                        f"{len(reports)} of {total} "
                        f"(rotation window {index + 1} of {windows})")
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
        if self.backfill:
            if len(interpellations) > self.BACKFILL_MAX_INTERPELLATIONS:
                total = len(interpellations)
                interpellations = interpellations[: self.BACKFILL_MAX_INTERPELLATIONS]
                self.warnings.append(
                    f"TAO QA interpellation cap reached: kept "
                    f"{len(interpellations)} of {total}")
        else:
            newest = interpellations[: self.MAX_INTERPELLATIONS]
            older = interpellations[self.MAX_INTERPELLATIONS:]
            total = len(interpellations)
            interpellations = newest
            if older:
                windows = -(-len(older) // self.ROTATION_INTERPELLATIONS)
                index = self.today.toordinal() % windows
                extra = older[index * self.ROTATION_INTERPELLATIONS:
                              (index + 1) * self.ROTATION_INTERPELLATIONS]
                interpellations = newest + extra
                if len(interpellations) < total:
                    self.warnings.append(
                        f"TAO QA interpellation cap reached: kept "
                        f"{len(newest) + len(extra)} of {total} "
                        f"(rotation window {index + 1} of {windows})")
        for item in interpellations:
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
            records.extend(interpellation_qa_records(text, item["url"]))
        return records, None
