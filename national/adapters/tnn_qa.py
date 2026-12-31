"""Tainan council proceedings PDFs: download the newest regular-session 議事錄 and emit council_qa records."""
import copy
import hashlib
import re
import requests
import tempfile
from datetime import date
from math import ceil

from intel_v2 import http_fetch
from national.qa_shared import stale_document_ids
from national.tnn_list import list_proceedings_pdfs
from national.tnn_qa import (is_mismatched_pair, is_page_furniture_answer,
                             proceedings_qa_records)
from .http import HttpAdapter

QA_SOURCE_ID = "N-COUNCIL-TNN-QA"
LIST_URL = "https://www.tncc.gov.tw/download.asp?orcaid=391D237B-D89E-47F6-8063-23B7B7AE57C3"

# A line that starts a speaker turn: a police (警察局…) or councilor
# (…議員…) marker followed by a colon. Metadata labels such as
# `時間：…` are not speaker-like, so a PDF that only carries them yields
# no speaker line and the warning falls back to `no speaker lines`.
_SPEAKER_LINE_RE = re.compile(
    r"^[ 　\t]*(?:警察局[一-鿿]{0,20}|[一-鿿]{0,20}議員)[^:：]*[:：]")


def first_speaker_line(text):
    """First line that looks like a speaker turn, else None.

    Only police and councilor markers count as speaker-like, so the older
    第3屆 format can be diagnosed from the no-exchanges warning: a PDF
    with no recognizable speaker turn reports `no speaker lines` instead
    of a metadata label such as `時間：…`.
    """
    if not isinstance(text, str):
        return None
    for line in text.splitlines():
        line = line.strip()
        if line and _SPEAKER_LINE_RE.match(line):
            return line
    return None


def qa_source(tnn_source):
    if not isinstance(tnn_source, dict) or tnn_source.get("national_source_id") != "N-COUNCIL-TNN":
        raise ValueError("qa_source expects the N-COUNCIL-TNN registry row")
    result = copy.deepcopy(tnn_source)
    result["national_source_id"] = QA_SOURCE_ID
    result["endpoints"] = [LIST_URL]
    fields = list(result["public_fields"])
    for field in ("proposer", "outcome"):
        if field not in fields:
            fields.append(field)
    result["public_fields"] = fields
    result["scope"] = {"jurisdiction": tnn_source["scope"]["jurisdiction"], "refresh_days": 1}
    result["known_bill_count"] = None
    result["capacity_estimate_mb"] = None
    result["notes"] = ["Derived in code from N-COUNCIL-TNN: proceedings PDFs on the "
                       "tncc.gov.tw download list become council_qa records holding only "
                       "<=120-char excerpts and the official PDF page link; PDF text is "
                       "parsed in memory/temp file and never stored."]
    return result


def pdf_pages(handle):
    try:
        import pypdf
        reader = pypdf.PdfReader(handle)
        if reader.is_encrypted:
            raise ValueError("encrypted PDF")
        return [page.extract_text() or "" for page in reader.pages]
    except Exception:
        raise ValueError("unreadable PDF") from None


class TnnQaAdapter(HttpAdapter):
    """Downloads Tainan regular-session proceedings PDFs, one per day.

    Only 定期會 links are fetched; PDF text is parsed in a temp file and
    never stored — records hold only <=120-char excerpts and the official
    PDF page link. Daily runs with `today` read the newest MAX_PDFS PDFs
    on one day in seven (today.toordinal() % 7 == 0) and one rotating
    window of ROTATION_PDFS older PDFs on each of the other six days,
    chosen by week * 6 + day - 1 so consecutive older-PDF days step
    through every older session, week boundaries included. When the
    chosen older PDFs produce no records at all the run also reads the
    newest PDF, so one old file without exchanges cannot turn the daily
    sync red; a PDF is never read twice in one run. Runs with `today`,
    like backfill runs, read download list pages 2..BACKFILL_LIST_PAGES
    so the rotation covers sessions older than page 1. With backfill=True
    up to BACKFILL_MAX_PDFS PDFs are fetched instead of MAX_PDFS. Each
    run logs a `TNN QA coverage` warning naming the newest regular
    session on the list and the latest meeting date found in the records.
    """

    MAX_PDFS = 1
    BACKFILL_MAX_PDFS = 8
    BACKFILL_LIST_PAGES = 4
    ROTATION_PDFS = 1
    PAGE_MAX_BYTES = 4 * 1024 * 1024
    PDF_MAX_BYTES = 400 * 1024 * 1024

    def __init__(self, source, *, session=None, backfill=False, today=None,
                 stored_outcomes=None, stored_titles=None):
        super().__init__(source, session=session)
        if type(backfill) is not bool:
            raise ValueError("backfill must be a bool")
        self.backfill = backfill
        if today is not None and type(today) is not date:
            raise ValueError("today must be a date")
        self.today = today
        self.stored_outcomes = ([] if stored_outcomes is None
                                else list(stored_outcomes))
        self.stored_titles = ({} if stored_titles is None
                              else dict(stored_titles))
        self.retracted_ids = []

    def fetch(self, source, cursor):
        if cursor is not None:
            raise ValueError("TNN QA has no resume cursor")
        self.warnings = []
        self.retracted_ids = []
        # Already-stored header/page-number answers are retracted through the
        # loader's delete path; no PDF download is needed for this check.
        for external_id, outcome in self.stored_outcomes:
            if (isinstance(external_id, str)
                    and external_id.startswith("tnn-qa:")
                    and external_id not in self.retracted_ids
                    and is_page_furniture_answer(outcome)):
                self.retracted_ids.append(external_id)
        if self.stored_outcomes:
            self.warnings.append(
                f"TNN QA stored check: {len(self.stored_outcomes)} stored, "
                f"{len(self.retracted_ids)} page header only")
        # Stored pairs whose question and reply are on different topics are
        # retracted the same way; no PDF download is needed for this check.
        mismatched = 0
        for external_id, outcome in self.stored_outcomes:
            if (isinstance(external_id, str)
                    and external_id.startswith("tnn-qa:")
                    and external_id not in self.retracted_ids
                    and is_mismatched_pair(
                        self.stored_titles.get(external_id), outcome)):
                self.retracted_ids.append(external_id)
                mismatched += 1
        if self.stored_titles:
            self.warnings.append(
                f"TNN QA stored check: {mismatched} question and reply on "
                "different topics")
        response = self.response(LIST_URL, max_bytes=self.PAGE_MAX_BYTES)
        try:
            page = response.content.decode("utf-8-sig", errors="replace")
        finally:
            response.close()
        entries = list_proceedings_pdfs(page)
        seen = {item["url"] for item in entries}
        if self.backfill or self.today is not None:
            for n in range(2, self.BACKFILL_LIST_PAGES + 1):
                response = self.response(LIST_URL + "&topage=" + str(n),
                                         max_bytes=self.PAGE_MAX_BYTES)
                try:
                    page = response.content.decode("utf-8-sig", errors="replace")
                finally:
                    response.close()
                page_entries = list_proceedings_pdfs(page)
                fresh = 0
                for item in page_entries:
                    if item["url"] in seen:
                        continue
                    seen.add(item["url"])
                    entries.append(item)
                    fresh += 1
                if not page_entries or not fresh:
                    break
        entries = [item for item in entries if item["kind"] == "regular"]
        entries.sort(key=lambda item: (item["published_on"] or "", item["url"]),
                     reverse=True)
        if not entries:
            self.warnings.append(
                "TNN QA list page listed no regular-session proceedings PDFs")
            return [], None
        newest_entry = entries[0]
        fallback = []
        if self.backfill or self.today is None:
            max_pdfs = self.BACKFILL_MAX_PDFS if self.backfill else self.MAX_PDFS
            if len(entries) > max_pdfs:
                total = len(entries)
                entries = entries[: max_pdfs]
                self.warnings.append(
                    f"TNN QA PDF cap reached: kept {len(entries)} of {total}")
        else:
            total = len(entries)
            newest = entries[: self.MAX_PDFS]
            older = entries[self.MAX_PDFS:]
            week, day = divmod(self.today.toordinal(), 7)
            if not older:
                entries = newest
            elif day == 0:
                # One day in seven re-reads the newest session PDF.
                entries = newest
                self.warnings.append(
                    f"TNN QA PDF cap reached: kept {len(entries)} of "
                    f"{total} (newest session day)")
            else:
                # The other six days each read one window of the older
                # PDFs. visit grows by exactly one per older-PDF day, week
                # boundaries included, so no older PDF is skipped.
                visit = week * 6 + day - 1
                windows = ceil(len(older) / self.ROTATION_PDFS)
                index = visit % windows
                entries = older[index * self.ROTATION_PDFS:
                                (index + 1) * self.ROTATION_PDFS]
                self.warnings.append(
                    f"TNN QA PDF cap reached: kept {len(entries)} of "
                    f"{total} (rotation window {index + 1} of {windows})")
                fallback = newest
        records = []
        fetch_failures = 0
        last_error = None
        read_urls = set()

        def read_entry(entry):
            nonlocal fetch_failures, last_error
            try:
                with tempfile.TemporaryFile() as handle:
                    response = self.response(entry["url"], max_bytes=self.PDF_MAX_BYTES,
                                             output_file=handle)
                    try:
                        handle.flush()
                    finally:
                        response.close()
                    handle.seek(0)
                    pages = pdf_pages(handle)
            except http_fetch.RobotsDisallowed:
                raise
            except (requests.RequestException, ValueError) as error:
                # A network or PDF-read failure on one proceedings PDF becomes
                # a warning; the adapter continues and still returns the
                # records parsed from the PDFs that succeeded. Only
                # RobotsDisallowed aborts the run.
                last_error = error
                fetch_failures += 1
                self.warnings.append(
                    "TNN QA PDF fetch failed: " + entry["title"] + ": "
                    + type(error).__name__)
                return []
            # Parse outside the fetch try/except: a ValueError from
            # proceedings_qa_records is a record-parser failure, not a PDF
            # fetch failure, so it must not be mislabeled and skipped here.
            found = proceedings_qa_records(
                pages, entry["url"], retracted=self.retracted_ids)
            # A re-read of this PDF replaces every stored row of it:
            # page/index positions the parse no longer produces are stale
            # and are withdrawn. A parse that lost more than half the
            # PDF's stored rows is not trusted and withdraws nothing.
            stale = stale_document_ids(
                self.stored_outcomes,
                "tnn-qa:" + hashlib.sha256(
                    entry["url"].encode("utf-8")).hexdigest() + ":",
                [record["external_id"] for record in found])
            if stale is None:
                self.warnings.append(
                    "TNN QA re-read kept stored rows: " + str(len(found))
                    + " found for " + entry["title"])
            else:
                for external_id in stale:
                    if external_id not in self.retracted_ids:
                        self.retracted_ids.append(external_id)
            if not found:
                self.warnings.append(
                    "TNN QA proceedings yielded no exchanges: " + entry["title"]
                    + ": " + (first_speaker_line("\n".join(pages))
                              or "no speaker lines"))
            return found

        for entry in entries:
            read_urls.add(entry["url"])
            records.extend(read_entry(entry))
        # An older-PDF day whose chosen PDFs produced no records at all
        # also reads the newest PDF: check_zero_rows marks a run with no
        # fetched records as ERROR, so one old PDF without exchanges must
        # not turn the daily sync red. No PDF is read twice in one run.
        if fallback and not records:
            for entry in fallback:
                if entry["url"] in read_urls:
                    continue
                read_urls.add(entry["url"])
                records.extend(read_entry(entry))
        if read_urls and fetch_failures == len(read_urls):
            # Every proceedings PDF failed (including a one-PDF run): report
            # an error like today's aborted run instead of silently writing
            # zero records.
            raise last_error or RuntimeError(
                "TNN QA: every proceedings PDF failed")
        latest = None
        for record in records:
            value = record.get("event_date")
            if not isinstance(value, str):
                continue
            try:
                if date.fromisoformat(value).isoformat() != value:
                    continue
            except ValueError:
                continue
            if latest is None or value > latest:
                latest = value
        self.warnings.append(
            f"TNN QA coverage: newest regular session "
            f"{newest_entry['title']} published "
            f"{newest_entry['published_on'] or 'unknown'}; latest meeting "
            f"date in records: {latest or 'none'}")
        return records, None
