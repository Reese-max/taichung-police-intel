"""New Taipei ntpbook written-reply PDFs: download 個人書面質詢及答復 PDFs and emit council_qa records."""
import copy
import tempfile
from datetime import date

import requests

from national.ntp_annex import annex_year, list_annex_books, list_written_interpellation_pdfs
from national.ntp_dq import reply_agency_labels, written_reply_qa_records
from .ntp_catalog import INDEX_URL, catalog_source
from .tnn_qa import pdf_pages
from .http import HttpAdapter

QA_SOURCE_ID = "N-COUNCIL-NWT-QA"


def qa_source(nwt_source):
    if not isinstance(nwt_source, dict) or nwt_source.get("national_source_id") != "N-COUNCIL-NWT":
        raise ValueError("qa_source expects the N-COUNCIL-NWT registry row")
    result = catalog_source(nwt_source)
    result["national_source_id"] = QA_SOURCE_ID
    result["endpoints"] = [INDEX_URL]
    fields = list(result["public_fields"])
    for field in ("proposer", "outcome"):
        if field not in fields:
            fields.append(field)
    result["public_fields"] = fields
    result["scope"] = {"jurisdiction": nwt_source["scope"]["jurisdiction"], "refresh_days": 1}
    result["notes"] = ["Derived in code from N-COUNCIL-NWT: ntpbook BookAnnex 個人書面質詢及答復 "
                       "PDFs become council_qa records holding only <=120-char excerpts and the "
                       "official PDF link; PDF text is parsed in a temp file and never stored."]
    return result


class NtpQaAdapter(HttpAdapter):
    """Downloads New Taipei written-interpellation reply PDFs from ntpbook.

    Only 書面質詢及答復 links with a named councilor are fetched; PDF text is
    parsed in a temp file and never stored — records hold only <=120-char
    excerpts and the official PDF link. Daily runs with `today` fetch the
    newest MAX_PDFS plus one rotating window of ROTATION_PDFS older PDFs
    chosen by today.toordinal(). The source refreshes daily
    (refresh_days=1), so consecutive daily syncs step through every
    rotation window. With backfill=True up to
    BACKFILL_MAX_PDFS reply PDFs are fetched instead of MAX_PDFS.
    A failed annex page or PDF download is skipped with a warning,
    so the other PDFs' records are still returned. Each run logs a
    "NTP QA PDFs by book" warning with the PDF count per book.
    Each run that read at least one PDF logs a "NTP QA police
    replies" warning with how many PDFs held police replies.
    """

    MAX_BOOKS = 80
    MAX_PDFS = 20
    BACKFILL_MAX_PDFS = 200
    ROTATION_PDFS = 20
    PAGE_MAX_BYTES = 4 * 1024 * 1024
    PDF_MAX_BYTES = 20 * 1024 * 1024

    def __init__(self, source, *, session=None, backfill=False, today=None):
        super().__init__(source, session=session)
        if type(backfill) is not bool:
            raise ValueError("backfill must be a bool")
        self.backfill = backfill
        if today is not None and type(today) is not date:
            raise ValueError("today must be a date")
        self.today = today

    def _read(self, url):
        response = self.response(url, max_bytes=self.PAGE_MAX_BYTES)
        try:
            return response.content.decode("utf-8-sig", errors="replace")
        finally:
            response.close()

    def fetch(self, source, cursor):
        if cursor is not None:
            raise ValueError("NTP QA has no resume cursor")
        self.warnings = []
        self.base_records = 0
        books = list_annex_books(self._read(INDEX_URL))
        if len(books) > self.MAX_BOOKS:
            self.warnings.append(
                f"NTP QA book cap reached: kept {self.MAX_BOOKS} of {len(books)}")
            books = books[: self.MAX_BOOKS]
        max_pdfs = self.BACKFILL_MAX_PDFS if self.backfill else self.MAX_PDFS
        rotate = (not self.backfill) and self.today is not None
        candidates = []
        seen_urls = set()
        book_of = {}
        for book in books:
            if not rotate and len(candidates) >= max_pdfs:
                break
            try:
                annex_page = self._read(book["annex_url"])
            except (requests.RequestException, ValueError) as error:
                self.warnings.append(
                    "NTP QA annex page fetch failed: " + book["annex_url"]
                    + " (" + type(error).__name__ + ")")
                continue
            for item in list_written_interpellation_pdfs(annex_page):
                if (not item["has_reply"]
                        or not isinstance(item["councilor"], str)
                        or not item["councilor"].strip()
                        or item["url"] in seen_urls):
                    continue
                seen_urls.add(item["url"])
                candidates.append(item)
                book_of[item["url"]] = (
                    book["label"]
                    if isinstance(book["label"], str) and book["label"]
                    else book["book_id"][:8])
        if rotate:
            total = len(candidates)
            newest = candidates[: self.MAX_PDFS]
            older = candidates[self.MAX_PDFS:]
            candidates = newest
            if older:
                windows = -(-len(older) // self.ROTATION_PDFS)
                index = self.today.toordinal() % windows
                extra = older[index * self.ROTATION_PDFS:
                              (index + 1) * self.ROTATION_PDFS]
                candidates = newest + extra
                if len(candidates) < total:
                    self.warnings.append(
                        f"NTP QA PDF cap reached: kept {len(candidates)} of "
                        f"{total} (rotation window {index + 1} of {windows})")
        elif len(candidates) >= max_pdfs:
            candidates = candidates[: max_pdfs]
            self.warnings.append(f"NTP QA PDF cap reached: kept {max_pdfs}")
        if not candidates:
            self.warnings.append("NTP QA listed no written-reply PDFs")
            return [], None
        counts = {}
        for item in candidates:
            label = book_of[item["url"]]
            counts[label] = counts.get(label, 0) + 1
        pairs = list(counts.items())
        summary = "、".join(f"{label}={count}" for label, count in pairs[:6])
        if len(pairs) > 6:
            summary += f" (+{len(pairs) - 6} more)"
        self.warnings.append("NTP QA PDFs by book: " + summary)
        records = []
        block_total = 0
        labels_seen = []
        pdfs_read = 0
        pdfs_with_police = 0
        for item in candidates:
            event_date = None
            year = annex_year(item["url"], item["month_day"])
            if year is not None and isinstance(item["month_day"], str):
                value = f"{year:04d}-{item['month_day']}"
                try:
                    if date.fromisoformat(value).isoformat() == value:
                        event_date = value
                except ValueError:
                    pass
            with tempfile.TemporaryFile() as handle:
                try:
                    response = self.response(item["url"], max_bytes=self.PDF_MAX_BYTES,
                                             output_file=handle)
                except (requests.RequestException, ValueError) as error:
                    self.warnings.append(
                        "NTP QA PDF download failed: " + item["title"]
                        + " (" + type(error).__name__ + ")")
                    continue
                try:
                    handle.flush()
                finally:
                    response.close()
                handle.seek(0)
                try:
                    pages = pdf_pages(handle)
                except ValueError:
                    self.warnings.append(
                        "NTP QA could not read PDF text: " + item["title"])
                    continue
                text = "\n".join(pages)
                stats = reply_agency_labels(text)
                block_total += stats["blocks"]
                self.base_records = block_total
                for label in stats["labels"]:
                    if label not in labels_seen:
                        labels_seen.append(label)
                try:
                    found = written_reply_qa_records(
                        text, item["url"], item["councilor"].strip(), event_date)
                except ValueError:
                    self.warnings.append("NTP QA skipped PDF: " + item["title"])
                    continue
                pdfs_read += 1
                if found:
                    pdfs_with_police += 1
                records.extend(found)
        seen_ids = set()
        unique = []
        for record in records:
            if record["external_id"] in seen_ids:
                continue
            seen_ids.add(record["external_id"])
            unique.append(record)
        if pdfs_read >= 1:
            self.warnings.append(
                f"NTP QA police replies in {pdfs_with_police} of "
                f"{pdfs_read} PDFs read; records: {len(unique)}")
        if not unique:
            if labels_seen:
                shown = "、".join(labels_seen[:12])
                if len(labels_seen) > 12:
                    shown += f" (+{len(labels_seen) - 12} more)"
            else:
                shown = "none"
            self.warnings.append(
                f"NTP QA found no police replies in {len(candidates)} PDFs; "
                f"質詢事項 blocks: {block_total}; 承辦局 labels seen: {shown}")
        return unique, None
