"""Taipei gaz.tcc.gov.tw 書面質詢 警政衛生 docReply pages become council_qa records."""
from datetime import date

from intel_v2 import http_fetch
from national.tcc_dq import dq_qa_record, parse_dq_reply
from .tpe_dq_catalog import TpeDqCatalogAdapter, catalog_source

QA_SOURCE_ID = "N-COUNCIL-TPE-QA"


def qa_source(tpe_source):
    if not isinstance(tpe_source, dict) or tpe_source.get("national_source_id") != "N-COUNCIL-TPE":
        raise ValueError("qa_source expects the N-COUNCIL-TPE registry row")
    result = catalog_source(tpe_source)
    result["national_source_id"] = QA_SOURCE_ID
    fields = list(result["public_fields"])
    for field in ("proposer", "outcome"):
        if field not in fields:
            fields.append(field)
    result["public_fields"] = fields
    result["notes"] = ["Derived in code from N-COUNCIL-TPE: police docReply pages "
                       "of the newest 警政衛生 written interpellations become "
                       "council_qa records holding only <=120-char excerpts and "
                       "the official docReply link; reply text is parsed in "
                       "memory and never stored."]
    return result


class TpeDqQaAdapter(TpeDqCatalogAdapter):
    """Fetches police docReply pages for Taipei written interpellations.

    Daily runs walk the same first three 警政衛生 list pages and doc_viewer
    pages as the catalog adapter, then fetch each police row's docReply page
    (at most MAX_REPLIES) and emit one council_qa record per police-answered
    reply. Daily runs with `today` additionally walk one older list page
    chosen by today.toordinal() — rotating through pages MAX_PAGES+1 ..
    ROTATION_LAST_PAGE, independent of BACKFILL_PAGES, so consecutive
    daily syncs step through every older page's replies. With
    backfill=True — or when resuming through an int
    page cursor — each fetch walks one older list page, that page's viewers
    and its police docReply pages, returning the next page number until
    BACKFILL_PAGES pages have been walked. Never fetches PDFs; reply text
    is parsed in memory and never stored.
    """

    REQUEST_PATHS = TpeDqCatalogAdapter.REQUEST_PATHS | {"/pdf/docReply.html"}
    MAX_REPLIES = 30
    # The 警政衛生 list has about 427 pages (measured 2026-12-08).
    ROTATION_LAST_PAGE = 120

    def __init__(self, source, *, session=None, backfill=False, today=None):
        super().__init__(source, session=session, backfill=backfill)
        if today is not None and type(today) is not date:
            raise ValueError("today must be a date")
        self.today = today
        self.retracted_ids = []

    def _reply_records(self, rows):
        # Questions still waiting for a police reply are a legitimate empty result.
        self.base_records += len(rows)
        records = []
        seen = set()
        requested = 0
        for row in rows:
            if requested >= self.MAX_REPLIES:
                break
            reply_url = row.get("reply_url")
            if (not row.get("is_police_dept") or not isinstance(reply_url, str)
                    or reply_url in seen):
                continue
            seen.add(reply_url)
            requested += 1
            try:
                response = self.response(reply_url, max_bytes=self.MAX_BYTES)
                try:
                    html = response.content.decode("utf-8-sig")
                finally:
                    response.close()
            except http_fetch.RobotsDisallowed:
                raise
            except Exception:
                self.warnings.append(
                    "TPE QA docReply fetch failed: " + reply_url)
                continue
            reply = parse_dq_reply(html)
            try:
                record = dq_qa_record(row, reply_url, reply)
            except ValueError:
                self.warnings.append("TPE QA skipped reply: " + reply_url)
                continue
            if record is not None:
                records.append(record)
            elif (reply["is_police"] is False and reply["doc_number"]
                    and reply["excerpt"]):
                external_id = "tpe-dq-qa:" + reply_url.rsplit("=", 1)[-1]
                if external_id not in self.retracted_ids:
                    self.retracted_ids.append(external_id)
        return records

    def fetch(self, source, cursor):
        if (cursor is not None
                and (isinstance(cursor, bool) or not isinstance(cursor, int)
                     or not 2 <= cursor <= self.BACKFILL_PAGES)):
            raise ValueError("invalid TPE QA resume cursor")
        self.warnings = []
        self.retracted_ids = []
        self.base_records = 0
        if cursor is None and not self.backfill:
            rows = []
            viewers = 0
            for page in range(1, self.MAX_PAGES + 1):
                try:
                    page_rows, viewers = self._fetch_page(page, viewers)
                except http_fetch.RobotsDisallowed:
                    raise
                except Exception:
                    if page == 1:
                        raise
                    self.warnings.append(
                        f"TPE QA list page {page} fetch failed")
                    break
                if not page_rows:
                    break
                rows.extend(page_rows)
            records = self._reply_records(rows)
            if (self.today is not None
                    and self.ROTATION_LAST_PAGE > self.MAX_PAGES):
                rotation_page = (self.MAX_PAGES + 1
                                 + self.today.toordinal()
                                 % (self.ROTATION_LAST_PAGE - self.MAX_PAGES))
                try:
                    extra_rows, _ = self._fetch_page(rotation_page, 0)
                except http_fetch.RobotsDisallowed:
                    raise
                except Exception:
                    self.warnings.append(
                        f"TPE QA rotation page {rotation_page} fetch failed")
                    extra_rows = []
                self.warnings.append(
                    f"TPE QA rotation page {rotation_page} of "
                    f"{self.ROTATION_LAST_PAGE}")
                if extra_rows:
                    seen_ids = {record["external_id"] for record in records}
                    for record in self._reply_records(extra_rows):
                        if record["external_id"] in seen_ids:
                            continue
                        seen_ids.add(record["external_id"])
                        records.append(record)
            if not records:
                self.warnings.append("TPE QA found no police replies")
            return records, None
        page = 1 if cursor is None else cursor
        rows, _ = self._fetch_page(page, 0)
        if not rows:
            return [], None
        records = self._reply_records(rows)
        next_cursor = page + 1 if page < self.BACKFILL_PAGES else None
        return records, next_cursor
