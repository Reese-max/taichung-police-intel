"""New Taipei ntpbook annex pages: emit catalog-only records for written-interpellation PDFs."""
import copy

from national.ntp_annex import (NTPBOOK_BASE, annex_year, list_annex_books,
                                list_written_interpellation_pdfs, written_interpellation_records)
from .http import HttpAdapter

CATALOG_SOURCE_ID = "N-COUNCIL-NWT-CAT"
INDEX_URL = NTPBOOK_BASE + "/Home/Home/IndexByMJ"


def catalog_source(nwt_source):
    if not isinstance(nwt_source, dict) or nwt_source.get("national_source_id") != "N-COUNCIL-NWT":
        raise ValueError("catalog_source expects the N-COUNCIL-NWT registry row")
    result = copy.deepcopy(nwt_source)
    result["national_source_id"] = CATALOG_SOURCE_ID
    result["endpoints"] = [INDEX_URL]
    result["allowed_hosts"] = [NTPBOOK_BASE]
    result["robots"]["url"] = NTPBOOK_BASE + "/robots.txt"
    result["robots"]["status"] = "NO_ROBOTS_RESOURCE"
    fields = list(result["public_fields"])
    if "proposer" not in fields:
        fields.append("proposer")
    result["public_fields"] = fields
    result["transport"] = "HTML"
    result["scope"] = {"jurisdiction": nwt_source["scope"]["jurisdiction"], "refresh_days": 1}
    result["known_bill_count"] = None
    result["capacity_estimate_mb"] = None
    result["notes"] = ["Derived in code from N-COUNCIL-NWT: ntpbook BookAnnex written-interpellation "
                       "PDF links become catalog-only council_written_interpellation records "
                       "(title, date, official link; no PDF text)."]
    return result


class NtpCatalogAdapter(HttpAdapter):
    """Index plus per-book annex pages on ntpbook.

    Fetches only the listing HTML; PDF files themselves are never downloaded.
    """

    REQUEST_PATHS = {"/Home/Home/IndexByMJ", "/Home/BookAnnex"}
    MAX_BYTES = 4 * 1024 * 1024
    MAX_BOOKS = 80

    def _read(self, url):
        response = self.response(url, max_bytes=self.MAX_BYTES)
        try:
            return response.content.decode("utf-8-sig")
        finally:
            response.close()

    def fetch(self, source, cursor):
        if cursor is not None:
            raise ValueError("NTP catalog has no resume cursor")
        self.warnings = []
        books = list_annex_books(self._read(INDEX_URL))
        if len(books) > self.MAX_BOOKS:
            self.warnings.append(
                f"NTP catalog book cap reached: kept {self.MAX_BOOKS} of {len(books)}")
            books = books[:self.MAX_BOOKS]
        records = []
        skipped_year = 0
        for book in books:
            for item in list_written_interpellation_pdfs(self._read(book["annex_url"])):
                year = annex_year(item["url"], item["month_day"])
                if year is None or not 1990 <= year <= 2100:
                    skipped_year += 1
                    continue
                for record in written_interpellation_records([item], year):
                    councilor = item.get("councilor")
                    if isinstance(councilor, str) and councilor.strip():
                        record["proposer"] = councilor.strip()
                    records.append(record)
        seen = set()
        unique = []
        for record in records:
            if record["external_id"] in seen:
                continue
            seen.add(record["external_id"])
            unique.append(record)
        if skipped_year:
            self.warnings.append(
                f"NTP catalog skipped {skipped_year} written interpellation PDFs with no usable year")
        if not unique:
            self.warnings.append("NTP catalog listed no written interpellation PDFs")
        return unique, None
