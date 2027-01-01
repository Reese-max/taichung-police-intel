"""Taoyuan council police work-report and 市政總質詢 PDFs: emit council_qa records."""
import copy
import hashlib
import html
import io
import re
import zipfile
import xml.etree.ElementTree as ET
from datetime import date
from urllib.parse import urljoin

import requests

from national.qa_shared import (
    is_mismatched_pair, mismatched_stored_ids, stale_document_ids)
from national.tao_qa import (
    OLDER_VOLUME_SESSIONS,
    TYCC_BASE,
    VOLUME_SESSIONS,
    interpellation_qa_records,
    list_report_pdfs,
    list_session_volumes,
    parse_exchanges,
    report_qa_records,
    strip_page_numbers,
    volume_qa_records,
)
from .http import HttpAdapter
from .tao_catalog import MEETING_URL, ROBOTS_REDIRECT, current_report_pdfs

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
                       "parsed in memory and never stored. Daily runs also read "
                       "one recent and one older 議事錄 session volume a day "
                       "from file.aspx?mid=44 (2015-2024 sessions; "
                       "第2屆第5次定期會 is a ZIP whose member documents are "
                       "read the same way), split it at each sitting's date "
                       "heading and store police answers as tao-vol-qa records "
                       "with the same excerpt rules."]
    return result


def older_list_url(pn):
    if type(pn) is not int or pn < 1:
        raise ValueError("pn must be an int >= 1")
    return f"https://www.tycc.gov.tw/TC/meeting.aspx?pn={pn}&mid=41&c=20&b=&s=&key="


def volume_list_url(pn):
    if type(pn) is not int or pn < 1:
        raise ValueError("pn must be an int >= 1")
    return f"https://www.tycc.gov.tw/TC/file.aspx?pn={pn}&mid=44&cid=&cchk="


def pdf_text(body):
    if not isinstance(body, bytes):
        raise ValueError("body must be bytes")
    try:
        import pypdf
        reader = pypdf.PdfReader(io.BytesIO(body))
        if reader.is_encrypted:
            raise ValueError("encrypted PDF")
        pages = [page.extract_text() or "" for page in reader.pages]
        return "\n".join(strip_page_numbers(pages))
    except Exception:
        raise ValueError("unreadable PDF") from None


def pdf_pages(body):
    if not isinstance(body, bytes):
        raise ValueError("body must be bytes")
    try:
        import pypdf
        reader = pypdf.PdfReader(io.BytesIO(body))
        if reader.is_encrypted:
            raise ValueError("encrypted PDF")
        return [page.extract_text() or "" for page in reader.pages]
    except Exception:
        raise ValueError("unreadable PDF") from None


_DOCX_W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
# An OLE2 .doc member holds its text as UTF-16LE runs in the WordDocument
# stream; a raw decode recovers them with binary formatting interleaved,
# which this keep-filter (CJK, compatibility and full-width forms, ASCII)
# strips to line breaks.
_DOC_TEXT_RE = re.compile(
    r"[\t\n\r -~　-〿一-鿿豈-﫿＀-￯]+")


def _docx_page(body):
    """One text page for a .docx zip member: its document.xml paragraphs."""
    try:
        archive = zipfile.ZipFile(io.BytesIO(body))
        root = ET.fromstring(archive.read("word/document.xml"))
    except Exception:
        raise ValueError("unreadable DOCX") from None
    return "\n".join("".join(node.text or ""
                             for node in para.iter(_DOCX_W + "t"))
                     for para in root.iter(_DOCX_W + "p"))


def _doc_page(body):
    """One best-effort text page for an OLE2 .doc member."""
    return "\n".join(piece for piece in _DOC_TEXT_RE.findall(
        body.decode("utf-16-le", errors="ignore")) if piece.strip())


def _zip_pages(body):
    """Text pages of every document inside a session-volume ZIP archive.

    第2屆第5次定期會 is published as a ZIP of the session's files — PDF
    scans plus .docx and OLE2 .doc minutes — instead of one PDF. Members
    contribute pages in archive order: a PDF its pages, a docx or doc one
    page of extracted text; members of other types are skipped."""
    if not isinstance(body, bytes):
        raise ValueError("body must be bytes")
    try:
        archive = zipfile.ZipFile(io.BytesIO(body))
        pages = []
        for name in archive.namelist():
            lower = name.lower()
            if lower.endswith(".pdf"):
                pages.extend(pdf_pages(archive.read(name)))
            elif lower.endswith(".docx"):
                pages.append(_docx_page(archive.read(name)))
            elif lower.endswith(".doc"):
                pages.append(_doc_page(archive.read(name)))
        return pages
    except Exception:
        raise ValueError("unreadable ZIP") from None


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
    With older_pages=True a daily run also scans the meeting-list pages
    pn=1..OLDER_LIST_MAX_PAGES — until a page adds no /upload/41/ link not
    seen on an earlier page of the same scan, or three page fetches fail
    in a row — and downloads a rotating window of OLDER_PDFS_PER_RUN PDFs
    not already listed on the newest list, the window picked by
    today.toordinal(), so every listed older PDF is re-read within a few
    days.
    With volumes=True a daily run additionally reads the file.aspx?mid=44
    session-volume list pages pn=1..VOLUME_LIST_PAGES until all five
    VOLUME_SESSIONS volumes are found, then downloads exactly one volume
    per run — the (term, session)-sorted entry today.toordinal() picks —
    and emits tao-vol-qa records split at each sitting's date heading, so
    all five volumes are loaded within five days.
    With older_volumes=True on top of volumes=True the same single list
    scan also collects the OLDER_VOLUME_SESSIONS volumes (2015-2021) and
    the run reads one older volume a day the same way, so each older
    volume is loaded within fourteen days; older_volumes without volumes
    reads no volume. A volume published as a ZIP — the observed form of
    第2屆第5次定期會 — is opened in memory and every .pdf, .docx and .doc
    member's text is parsed like a PDF volume's pages.
    A failed PDF or older-list-page download is skipped with a warning,
    so the other PDFs' records are still returned; a failed volume list
    page, volume download or volume read likewise warns and never drops
    the other records. Each run that read at
    least one 市政總質詢 PDF logs a "TAO QA interpellations" warning with
    how many had police answers and the answerer labels seen.
    """

    MAX_REPORTS = 4
    BACKFILL_MAX_REPORTS = 16
    MAX_INTERPELLATIONS = 4
    BACKFILL_MAX_INTERPELLATIONS = 16
    ROTATION_REPORTS = 4
    ROTATION_INTERPELLATIONS = 4
    OLDER_LIST_MAX_PAGES = 20
    OLDER_PDFS_PER_RUN = 8
    PAGE_MAX_BYTES = 4 * 1024 * 1024
    PDF_MAX_BYTES = 16 * 1024 * 1024
    VOLUME_LIST_PAGES = 6
    VOLUME_MAX_BYTES = 64 * 1024 * 1024

    def __init__(self, source, *, session=None, backfill=False, today=None,
                 older_pages=False, stored_outcomes=None, stored_titles=None,
                 volumes=False, older_volumes=False):
        super().__init__(source, session=session)
        if type(backfill) is not bool:
            raise ValueError("backfill must be a bool")
        self.backfill = backfill
        if today is not None and type(today) is not date:
            raise ValueError("today must be a date")
        self.today = today if today is not None else date.today()
        if type(older_pages) is not bool:
            raise ValueError("older_pages must be a bool")
        self.older_pages = older_pages
        if type(volumes) is not bool:
            raise ValueError("volumes must be a bool")
        self.volumes = volumes
        if type(older_volumes) is not bool:
            raise ValueError("older_volumes must be a bool")
        self.older_volumes = older_volumes
        self.stored_outcomes = ([] if stored_outcomes is None
                                else list(stored_outcomes))
        self.stored_titles = ({} if stored_titles is None
                              else dict(stored_titles))
        self.retracted_ids = []
        self._volume_guard_ok = set()

    def _download_pdf(self, item):
        try:
            response = self.response(item["url"], max_bytes=self.PDF_MAX_BYTES)
            try:
                return response.content
            finally:
                response.close()
        except (requests.RequestException, ValueError) as error:
            self.warnings.append(
                "TAO QA PDF download failed: " + item["title"]
                + " (" + type(error).__name__ + ")")
            return None

    def _older_items(self, first_urls, sort_key):
        """Police PDFs on meeting-list pages pn=1..OLDER_LIST_MAX_PAGES.

        Every page's /upload/41/ links are collected, whatever the file
        type or title; the scan stops at the first page adding none not
        already seen on an earlier page — an empty page, or the site
        repeating its last page for an out-of-range pn — and otherwise
        after OLDER_LIST_MAX_PAGES pages. A page whose fetch fails warns
        and the scan continues; three failed pages in a row end it and
        keep what was found. Returns (items, pages_read), where
        pages_read counts the pages fetched successfully, including the
        page that ended the scan."""
        seen_hrefs = set()
        seen_urls = set()
        older = []
        pages_read = 0
        failures = 0
        for pn in range(1, self.OLDER_LIST_MAX_PAGES + 1):
            try:
                response = self.response(older_list_url(pn),
                                         max_bytes=self.PAGE_MAX_BYTES)
                try:
                    page = response.content.decode("utf-8-sig")
                finally:
                    response.close()
            except (requests.RequestException, ValueError) as error:
                self.warnings.append(
                    f"TAO QA older list page fetch failed: pn={pn} "
                    f"({type(error).__name__})")
                failures += 1
                if failures >= 3:
                    break
                continue
            pages_read += 1
            failures = 0
            uploads = set()
            for value in re.findall(
                    r"href\s*=\s*[\"']([^\"']+)[\"']", page, re.IGNORECASE):
                value = html.unescape(value).strip()
                if "/upload/41/" in value:
                    uploads.add(urljoin(TYCC_BASE + "/TC/", value))
            if not uploads - seen_hrefs:
                break
            seen_hrefs |= uploads
            for item in list_report_pdfs(page):
                if item["url"] in first_urls or item["url"] in seen_urls:
                    continue
                seen_urls.add(item["url"])
                older.append(item)
        older.sort(key=sort_key, reverse=True)
        return older, pages_read

    def _retract_stale_rows(self, item, found):
        """Withdraw stored rows of this PDF whose position the re-read no
        longer produces; a parse that lost more than half the stored rows
        is not trusted and withdraws nothing."""
        kind = ("tao-qa:" if item["kind"] == "police_report"
                else "tao-gi-qa:")
        prefix = kind + hashlib.sha256(
            item["url"].encode("utf-8")).hexdigest() + ":"
        stale = stale_document_ids(
            self.stored_outcomes, prefix,
            [record["external_id"] for record in found])
        if stale is None:
            self.warnings.append(
                "TAO QA re-read kept stored rows: " + str(len(found))
                + " found for " + item["title"])
            return
        for external_id in stale:
            if external_id not in self.retracted_ids:
                self.retracted_ids.append(external_id)

    def _retract_stale_volume_rows(self, item, found, pending):
        """stale_document_ids guard of _retract_stale_rows for tao-vol-qa ids.

        Every withdrawal of the volume — the stored-row diff, the ids
        the parser collected in `pending`, and ids the stored-mismatch
        check later flags — is committed only when the re-read produced
        records and the guard accepts it; a refused or empty re-read
        withdraws nothing. An accepted re-read records the volume's
        prefix in self._volume_guard_ok so fetch's mismatch checks can
        tell which volumes may be withdrawn."""
        if not found:
            return
        prefix = "tao-vol-qa:" + hashlib.sha256(
            item["url"].encode("utf-8")).hexdigest() + ":"
        stale = stale_document_ids(
            self.stored_outcomes, prefix,
            [record["external_id"] for record in found])
        if stale is None:
            self.warnings.append(
                "TAO QA volume re-read kept stored rows: " + str(len(found))
                + " found for " + item["title"])
            return
        self._volume_guard_ok.add(prefix)
        for external_id in stale + pending:
            if external_id not in self.retracted_ids:
                self.retracted_ids.append(external_id)

    def _volume_id_withdrawable(self, external_id):
        """False for a tao-vol-qa id whose volume's re-read the stale-row
        guard did not accept this run; every other id is withdrawable."""
        if not external_id.startswith("tao-vol-qa:"):
            return True
        return any(external_id.startswith(prefix)
                   for prefix in self._volume_guard_ok)

    def _volume_list_items(self, sessions):
        """Session volumes found on file.aspx?mid=44 pages 1..VOLUME_LIST_PAGES.

        Pages are read in order and the scan stops as soon as every key of
        `sessions` is found; a failed page warns and the scan continues on
        the next page."""
        found = {}
        for pn in range(1, self.VOLUME_LIST_PAGES + 1):
            try:
                response = self.response(volume_list_url(pn),
                                         max_bytes=self.PAGE_MAX_BYTES)
                try:
                    page = response.content.decode("utf-8-sig")
                finally:
                    response.close()
                items = list_session_volumes(page, sessions)
            except (requests.RequestException, ValueError,
                    UnicodeDecodeError) as error:
                self.warnings.append(
                    f"TAO QA volume list page pn={pn} failed "
                    f"({type(error).__name__})")
                continue
            for item in items:
                found.setdefault((item["term"], item["session"]), item)
            if len(found) == len(sessions):
                break
        return [found[key] for key in sorted(found)]

    def _one_volume_records(self, item):
        """Download, parse and withdraw-as-needed one session volume item."""
        label = f"第{item['term']}屆第{item['session']}次定期會"
        try:
            response = self.response(item["url"],
                                     max_bytes=self.VOLUME_MAX_BYTES)
            try:
                body = response.content
            finally:
                response.close()
        except (requests.RequestException, ValueError) as error:
            self.warnings.append(
                f"TAO QA volume {label}: download failed "
                f"({type(error).__name__})")
            return []
        try:
            pages = (_zip_pages(body)
                     if item["url"].lower().endswith(".zip")
                     else pdf_pages(body))
        except ValueError:
            self.warnings.append(
                f"TAO QA volume {label}: could not read volume")
            return []
        pending = []
        found = volume_qa_records(pages, item["url"], item["term"],
                                  item["session"], retracted=pending)
        self.base_records += len(found)
        self._retract_stale_volume_rows(item, found, pending)
        if not found:
            self.warnings.append(f"TAO QA volume {label}: no records")
            return []
        dates = sorted(record["event_date"] for record in found
                       if record["event_date"])
        self.warnings.append(
            f"TAO QA volume {label}: {len(found)} records, dated "
            f"{dates[0] if dates else None} to "
            f"{dates[-1] if dates else None}")
        return found

    def _volume_records(self):
        """Download and parse the session volumes today's run reads.

        The list pages are scanned once, until every key of the wanted
        session dicts is found or VOLUME_LIST_PAGES is reached; the run
        then reads the recent volume today's ordinal picks and, with
        older_volumes=True, one older volume picked the same way."""
        sessions = dict(VOLUME_SESSIONS)
        if self.older_volumes:
            sessions.update(OLDER_VOLUME_SESSIONS)
        items = self._volume_list_items(sessions)
        recent = [item for item in items
                  if (item["term"], item["session"]) in VOLUME_SESSIONS]
        records = []
        if recent:
            records += self._one_volume_records(
                recent[self.today.toordinal() % len(recent)])
        if self.older_volumes:
            found = {(item["term"], item["session"]): item
                     for item in items
                     if (item["term"], item["session"])
                     in OLDER_VOLUME_SESSIONS}
            keys = sorted(OLDER_VOLUME_SESSIONS)
            key = keys[self.today.toordinal() % len(keys)]
            if key in found:
                records += self._one_volume_records(found[key])
            else:
                self.warnings.append(
                    f"TAO QA volume 第{key[0]}屆第{key[1]}次定期會 "
                    "not on the list pages")
        return records

    def _with_volume_records(self, records):
        if self.volumes and not self.backfill:
            records = records + self._volume_records()
        return records

    def _interpellation_records(self, text, item):
        found = interpellation_qa_records(
            text, item["url"], retracted=self.retracted_ids)
        self._retract_stale_rows(item, found)
        self._gi_parsed += 1
        if found:
            self._gi_with_police += 1
        for exchange in parse_exchanges(text):
            self.base_records += 1
            label = exchange["answerer"].strip()
            if label and label not in self._gi_labels:
                self._gi_labels.append(label)
        return found

    def fetch(self, source, cursor):
        self.retracted_ids = []
        self._volume_guard_ok = set()
        self.base_records = 0
        self._gi_parsed = 0
        self._gi_with_police = 0
        self._gi_labels = []
        records, next_cursor = self._fetch(source, cursor)
        kept = []
        for record in records:
            if is_mismatched_pair(record["title"], record["outcome"]):
                if (self._volume_id_withdrawable(record["external_id"])
                        and record["external_id"] not in self.retracted_ids):
                    self.retracted_ids.append(record["external_id"])
            else:
                kept.append(record)
        records = kept
        # Already-stored pairs whose question and reply are on different topics
        # are retracted through the loader's delete path. _fetch resets
        # self.warnings, so this check must come after it.
        stored_mismatched = mismatched_stored_ids(
            self.stored_outcomes, self.stored_titles,
            ("tao-qa:", "tao-gi-qa:", "tao-vol-qa:"))
        for external_id in stored_mismatched:
            if (self._volume_id_withdrawable(external_id)
                    and external_id not in self.retracted_ids):
                self.retracted_ids.append(external_id)
        if self.stored_titles:
            self.warnings.append(
                f"TAO QA stored check: {len(stored_mismatched)} question and "
                "reply on different topics")
        if self._gi_parsed >= 1:
            labels = self._gi_labels
            if labels:
                shown = "、".join(labels[:12])
                if len(labels) > 12:
                    shown += f" (+{len(labels) - 12} more)"
            else:
                shown = "none"
            self.warnings.append(
                f"TAO QA interpellations: police answers in "
                f"{self._gi_with_police} of {self._gi_parsed} PDFs; "
                f"answerer labels seen: {shown}")
        return records, next_cursor

    def _fetch(self, source, cursor):
        if cursor is not None:
            raise ValueError("TAO QA has no resume cursor")
        self.warnings = []
        items = current_report_pdfs(self, max_bytes=self.PAGE_MAX_BYTES)
        sort_key = lambda item: (item["uploaded_on"] or "", item["url"])
        reports = [item for item in items if item["kind"] == "police_report"]
        reports.sort(key=sort_key, reverse=True)
        interpellations = [item for item in items
                           if item["kind"] == "general_interpellation"]
        interpellations.sort(key=sort_key, reverse=True)
        if not reports:
            self.warnings.append("TAO QA page listed no police work-report PDFs")
            if not interpellations:
                return self._with_volume_records([]), None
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
            body = self._download_pdf(item)
            if body is None:
                continue
            try:
                text = pdf_text(body)
            except ValueError:
                self.warnings.append(
                    "TAO QA could not read PDF text: " + item["title"])
                continue
            found = report_qa_records(
                text, item["url"], retracted=self.retracted_ids)
            self._retract_stale_rows(item, found)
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
            body = self._download_pdf(item)
            if body is None:
                continue
            try:
                text = pdf_text(body)
            except ValueError:
                self.warnings.append(
                    "TAO QA could not read PDF text: " + item["title"])
                continue
            records.extend(self._interpellation_records(text, item))
        if self.older_pages and not self.backfill:
            first_urls = {item["url"] for item in items}
            older, pages_read = self._older_items(first_urls, sort_key)
            if not older:
                self.warnings.append(
                    "TAO QA older list pages: no police PDFs beyond the "
                    f"newest list ({pages_read} pages read)")
            else:
                windows = -(-len(older) // self.OLDER_PDFS_PER_RUN)
                index = self.today.toordinal() % windows
                chosen = older[index * self.OLDER_PDFS_PER_RUN:
                               (index + 1) * self.OLDER_PDFS_PER_RUN]
                self.warnings.append(
                    f"TAO QA older PDFs: kept {len(chosen)} of "
                    f"{len(older)} from {pages_read} list pages "
                    f"(rotation window {index + 1} of {windows})")
                for item in chosen:
                    body = self._download_pdf(item)
                    if body is None:
                        continue
                    try:
                        text = pdf_text(body)
                    except ValueError:
                        self.warnings.append(
                            "TAO QA could not read PDF text: "
                            + item["title"])
                        continue
                    if item["kind"] == "police_report":
                        found = report_qa_records(
                            text, item["url"], retracted=self.retracted_ids)
                        self._retract_stale_rows(item, found)
                        if not found:
                            self.warnings.append(
                                "TAO QA report yielded no exchanges: "
                                + item["title"])
                        records.extend(found)
                    else:
                        records.extend(
                            self._interpellation_records(text, item))
        return self._with_volume_records(records), None
