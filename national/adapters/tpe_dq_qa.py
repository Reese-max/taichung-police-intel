"""Taipei gaz.tcc.gov.tw 書面質詢 警政衛生 docReply pages become council_qa records."""
import re

import requests

from intel_v2 import http_fetch
from national.qa_shared import excerpt
from national.tcc_dq import (GAZ_BASE, TPE_POLICE_AUTHORITY, dq_qa_record,
                             parse_dq_reply)
from .tpe_dq_catalog import TpeDqCatalogAdapter, catalog_source

QA_SOURCE_ID = "N-COUNCIL-TPE-QA"
STORED_ID_RE = re.compile(r"tpe-dq-qa:([0-9]+)")
REPLY_URL = GAZ_BASE + "/pdf/docReply.html?rid="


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
    daily syncs step through every older page's replies. Daily runs
    with `today` also walk RECENT_PAGES_PER_RUN (6) recent older list
    pages a day, a full pass over pages MAX_PAGES+1 .. RECENT_LAST_PAGE
    (4-63) every 10 days — new rows push old rows to higher pages, so
    ascending windows skip no rows — at most 6 x (1 list + 10 viewer +
    10 reply) = 126 extra GETs, about 6-7 minutes at the registry's
    3-second interval. With
    backfill=True — or when resuming through an int
    page cursor — each fetch walks one older list page, that page's viewers
    and its police docReply pages, returning the next page number until
    BACKFILL_PAGES pages have been walked. Daily runs with `today` and
    `stored_ids` also re-read every stored record's docReply page once every
    REREAD_CYCLE_DAYS days: a row whose page is no longer a police reply is
    withdrawn, but a confirmed record writes nothing unless `stored_rows` is
    given and its stored quote differs from the page's police paragraph, in
    which case a corrected record is emitted. Never fetches PDFs; reply text
    is parsed in memory and never stored.
    """

    REQUEST_PATHS = TpeDqCatalogAdapter.REQUEST_PATHS | {"/pdf/docReply.html"}
    MAX_REPLIES = 30
    # The 警政衛生 list has about 427 pages (measured 2026-12-08).
    ROTATION_LAST_PAGE = 120
    REREAD_CYCLE_DAYS = 7

    def __init__(self, source, *, session=None, backfill=False, today=None,
                 stored_ids=None, stored_rows=None):
        super().__init__(source, session=session, backfill=backfill, today=today)
        self.stored_ids = [] if stored_ids is None else list(stored_ids)
        self.stored_rows = {} if stored_rows is None else dict(stored_rows)
        self.retracted_ids = []
        self._read_ids = set()

    def _retract_not_police(self, external_id, reply):
        # An error page or a page without a document number must never remove a record.
        if (reply["is_police"] is False and reply["doc_number"]
                and reply["excerpt"] and external_id not in self.retracted_ids):
            self.retracted_ids.append(external_id)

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
            external_id = "tpe-dq-qa:" + reply_url.rsplit("=", 1)[-1]
            self._read_ids.add(external_id)
            reply = parse_dq_reply(html)
            try:
                record = dq_qa_record(row, reply_url, reply)
            except ValueError:
                self.warnings.append("TPE QA skipped reply: " + reply_url)
                continue
            if record is not None:
                records.append(record)
            else:
                self._retract_not_police(external_id, reply)
        return records

    def _quote_correction(self, rid, external_id, reply):
        # A row stored by an earlier parser may quote another bureau's
        # paragraph of a joint city letter; a confirmed record is written
        # only when its quote changed.
        stored = self.stored_rows.get(external_id)
        doc_number = reply["doc_number"]
        text = reply["excerpt"]
        if (reply["is_police"] is not True or not isinstance(stored, dict)
                or not isinstance(doc_number, str) or not doc_number.strip()
                or not isinstance(text, str) or not text.strip()):
            return None
        title = stored.get("title")
        proposer = stored.get("proposer")
        if (not isinstance(title, str) or not title.strip()
                or not isinstance(proposer, str) or not proposer.strip()):
            return None
        outcome = excerpt(text.strip())
        if not outcome or outcome == stored.get("outcome"):
            return None
        return {"kind": "council_qa",
                "external_id": external_id,
                "title": title,
                "case_number": stored.get("case_number"),
                "event_date": stored.get("event_date"),
                "proposer": proposer,
                "authority": TPE_POLICE_AUTHORITY,
                "outcome": outcome,
                "official_url": REPLY_URL + str(rid)}

    def _reread_stored(self):
        # Bounds: the sync walks list pages 1..120 with 10 rows each, so about
        # 1,200 stored records at most and ~1,200/7 = 172 requests a day; at
        # the registry's 3-second interval that is about 9 minutes. A re-read
        # that confirms a record is written only when its quote changed; even
        # 172 removals are ~5,500 of the 99,000 daily rows, and the loader
        # checks the budget first.
        valid = []
        for external_id in self.stored_ids:
            if not isinstance(external_id, str):
                continue
            match = STORED_ID_RE.fullmatch(external_id)
            if match is not None:
                valid.append((int(match.group(1)), external_id))
        residue = self.today.toordinal() % self.REREAD_CYCLE_DAYS
        due = sorted(item for item in valid
                     if item[0] % self.REREAD_CYCLE_DAYS == residue
                     and item[1] not in self._read_ids)
        read = failed = consecutive_down = 0
        before = len(self.retracted_ids)
        corrected = []
        for rid, external_id in due:
            url = REPLY_URL + str(rid)
            try:
                response = self.response(url, max_bytes=self.MAX_BYTES)
                try:
                    html = response.content.decode("utf-8-sig")
                finally:
                    response.close()
                reply = parse_dq_reply(html)
                self._retract_not_police(external_id, reply)
                record = self._quote_correction(rid, external_id, reply)
                if record is not None:
                    corrected.append(record)
            except http_fetch.RobotsDisallowed:
                raise
            except Exception as error:
                failed += 1
                self.warnings.append("TPE QA docReply fetch failed: " + url)
                if isinstance(error, (requests.exceptions.ConnectionError,
                                      requests.exceptions.Timeout)):
                    consecutive_down += 1
                    if consecutive_down >= 5:
                        break
                else:
                    consecutive_down = 0
                continue
            read += 1
            consecutive_down = 0
        self.warnings.append(
            f"TPE QA stored re-read: {read} of {len(due)} due today, "
            f"{len(valid)} stored, {len(self.retracted_ids) - before} not "
            f"police, {failed} failed")
        if corrected:
            self.warnings.append(
                f"TPE QA stored re-read: {len(corrected)} quotes corrected")
        return corrected

    def fetch(self, source, cursor):
        if (cursor is not None
                and (isinstance(cursor, bool) or not isinstance(cursor, int)
                     or not 2 <= cursor <= self.BACKFILL_PAGES)):
            raise ValueError("invalid TPE QA resume cursor")
        self.warnings = []
        self.retracted_ids = []
        self.base_records = 0
        self._read_ids = set()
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
            rotation_page = None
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
            recent_pages = self._recent_pages()
            if recent_pages:
                seen_ids = {record["external_id"] for record in records}
                read = found = failed_streak = 0
                row_dates = []
                for page in recent_pages:
                    if page == rotation_page:
                        continue
                    try:
                        page_rows, _ = self._fetch_page(page, 0)
                    except http_fetch.RobotsDisallowed:
                        raise
                    except Exception:
                        self.warnings.append(
                            f"TPE QA recent page {page} fetch failed")
                        failed_streak += 1
                        if failed_streak >= 2:
                            break
                        continue
                    failed_streak = 0
                    read += 1
                    row_dates.extend(
                        row["date"] for row in page_rows
                        if row["date"] is not None)
                    for record in self._reply_records(page_rows):
                        if record["external_id"] in seen_ids:
                            continue
                        seen_ids.add(record["external_id"])
                        records.append(record)
                        found += 1
                if row_dates:
                    dated = (f"rows dated {min(row_dates)} to "
                             f"{max(row_dates)}")
                else:
                    dated = "rows dated unknown"
                self.warnings.append(
                    f"TPE QA recent pages "
                    f"{recent_pages[0]}-{recent_pages[-1]} of "
                    f"{self.MAX_PAGES + 1}-{self.RECENT_LAST_PAGE}: "
                    f"{read} read, {found} police replies, {dated}")
            corrected = []
            if self.today is not None and self.stored_ids:
                corrected = self._reread_stored()
            if not records:
                self.warnings.append("TPE QA found no police replies")
            records.extend(corrected)
            return records, None
        page = 1 if cursor is None else cursor
        rows, _ = self._fetch_page(page, 0)
        if not rows:
            return [], None
        records = self._reply_records(rows)
        next_cursor = page + 1 if page < self.BACKFILL_PAGES else None
        return records, next_cursor
