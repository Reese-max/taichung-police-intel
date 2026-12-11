"""NPA 打詐儀錶板 CSV (data.gov.tw dataset 172159) → fraud_statistic records holding only the monthly title line and the dataset link."""
from urllib.parse import urlsplit

from national.npa_fraud import (FRAUD_CSV_URL, FRAUD_DATASET_URL,
                                fraud_record, parse_fraud_csv)
from .http import HttpAdapter

FRAUD_SOURCE_ID = "N-NPA-FRAUD"


class NpaFraudAdapter(HttpAdapter):
    """Reads the NPA 打詐儀錶板 monthly fraud-enforcement CSV.

    One HTTP request per run downloads the single UTF-8 CSV behind the
    data.gov.tw dataset 172159; each monthly row becomes a
    fraud_statistic record holding the title line and the dataset link
    only. The CSV has no resume cursor: every run parses the whole file.
    """

    REQUEST_PATHS = {urlsplit(FRAUD_CSV_URL).path}
    CSV_MAX_BYTES = 1024 * 1024

    def fetch(self, source, cursor):
        if cursor is not None:
            raise ValueError("NPA fraud CSV has no resume cursor")
        self.warnings = []
        response = self.response(FRAUD_CSV_URL, max_bytes=self.CSV_MAX_BYTES)
        try:
            text = response.content.decode("utf-8-sig")
        finally:
            response.close()
        rows = parse_fraud_csv(text)
        if not rows:
            self.warnings.append("NPA fraud CSV listed no monthly rows")
            return [], None
        return [fraud_record(row) for row in rows], None


def fraud_source():
    """Return the code-defined registry row for the NPA 打詐儀錶板 CSV source.

    A new dict is built on every call so a caller mutating the result
    never affects the next call.
    """
    return {
        "national_source_id": FRAUD_SOURCE_ID,
        "provider": "內政部警政署",
        "official_authority": "內政部警政署",
        "tier": "REFERENCE",
        "status": "IMPLEMENTED_CSV",
        "transport": "HTTPS_CSV",
        "endpoints": [FRAUD_CSV_URL],
        "allowed_hosts": ["https://opdadm.moi.gov.tw"],
        "official_url_hosts": ["https://data.gov.tw"],
        "robots": {"status": "HTML_NOT_ROBOTS", "failure_disallow_prefixes": ["/"],
                   "url": "https://opdadm.moi.gov.tw/robots.txt", "observed_at": "2026-12-11",
                   "http_status": 200,
                   "observed_text": "HTTP 200 text/html SPA index.html (soft-404), no robots directives"},
        "min_request_interval_seconds": 2,
        "license": "政府資料開放授權條款-第1版",
        "license_source_url": FRAUD_DATASET_URL,
        "rights_class": "METADATA_ONLY",
        "public_fields": ["title", "case_number", "event_date", "jurisdiction",
                          "authority", "official_url", "license"],
        "required_secret": None,
        "scope": {"jurisdiction": "內政部警政署", "refresh_days": 1},
        "capacity_estimate_mb": None,
        "verified_at": "2026-12-11",
        "notes": ["Defined in code (no registry row): the 打詐儀錶板 monthly CSV "
                  "(data.gov.tw dataset 172159) becomes fraud_statistic records "
                  "holding the monthly title line and the dataset link only "
                  "(POLICE_KNOWLEDGE_SOURCES.md probe, 2026-12-11)."],
        "runner": "github-actions",
        "documented_open_api": False,
    }
