"""Taipei gaz.tcc.gov.tw 書面質詢 警政衛生 docReply pages become council_qa records."""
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
    """Fetches police docReply pages for the newest Taipei written interpellations.

    Walks the same first three 警政衛生 list pages and doc_viewer pages as the
    catalog adapter, then fetches each police row's docReply page (at most
    MAX_REPLIES) and emits one council_qa record per police-answered reply.
    Never fetches PDFs; reply text is parsed in memory and never stored.
    """

    REQUEST_PATHS = TpeDqCatalogAdapter.REQUEST_PATHS | {"/pdf/docReply.html"}
    MAX_REPLIES = 30

    def fetch(self, source, cursor):
        if cursor is not None:
            raise ValueError("TPE QA has no resume cursor")
        self.warnings = []
        rows = []
        viewers = 0
        for page in range(1, self.MAX_PAGES + 1):
            page_rows, viewers = self._fetch_page(page, viewers)
            if not page_rows:
                break
            rows.extend(page_rows)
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
        if not records:
            self.warnings.append("TPE QA found no police replies")
        return records, None
