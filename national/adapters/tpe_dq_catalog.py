"""Taipei gaz.tcc.gov.tw 書面質詢 (警政衛生) list page: catalog-only council_written_interpellation records."""
import copy

from national.tcc_dq import GAZ_BASE, POLICE_LIST_URL, dq_catalog_records, list_dq_rows
from .http import HttpAdapter

CATALOG_SOURCE_ID = "N-COUNCIL-TPE-DQ"


def catalog_source(tpe_source):
    if not isinstance(tpe_source, dict) or tpe_source.get("national_source_id") != "N-COUNCIL-TPE":
        raise ValueError("catalog_source expects the N-COUNCIL-TPE registry row")
    result = copy.deepcopy(tpe_source)
    result["national_source_id"] = CATALOG_SOURCE_ID
    result["endpoints"] = [POLICE_LIST_URL]
    result["allowed_hosts"] = [GAZ_BASE]
    result["robots"]["url"] = GAZ_BASE + "/robots.txt"
    result["robots"]["status"] = "NO_ROBOTS_RESOURCE"
    fields = list(result["public_fields"])
    if "proposer" not in fields:
        fields.append("proposer")
    result["public_fields"] = fields
    result["transport"] = "HTML"
    result["scope"] = {"jurisdiction": tpe_source["scope"]["jurisdiction"], "refresh_days": 1}
    result["known_bill_count"] = None
    result["capacity_estimate_mb"] = None
    result["notes"] = ["Derived in code from N-COUNCIL-TPE: gaz.tcc.gov.tw 書面質詢 警政衛生 "
                       "list page rows become catalog-only council_written_interpellation records "
                       "(title, date, session, councilor, list-page link; no summary or full text)."]
    return result


class TpeDqCatalogAdapter(HttpAdapter):
    """The gaz.tcc.gov.tw 書面質詢 警政衛生 list page.

    Fetches only the first list page (newest 10 by date); no pagination,
    no doc_viewer or PDF requests.
    """

    REQUEST_PATHS = {"/search/dq/deptID/%E8%AD%A6%E6%94%BF%E8%A1%9B%E7%94%9F/result.html"}
    MAX_BYTES = 4 * 1024 * 1024

    def fetch(self, source, cursor):
        if cursor is not None:
            raise ValueError("TPE DQ catalog has no resume cursor")
        self.warnings = []
        response = self.response(POLICE_LIST_URL, max_bytes=self.MAX_BYTES)
        try:
            html = response.content.decode("utf-8-sig")
        finally:
            response.close()
        records = dq_catalog_records(list_dq_rows(html))
        if not records:
            self.warnings.append("TPE DQ catalog listed no police written interpellations")
        return records, None
