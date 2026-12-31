"""New Taipei ntpbook plenary transcripts: fetch ViewRecord pages and emit council_qa records."""
from datetime import date, datetime

import requests

from intel_v2 import http_fetch
from national.ntp_annex import NTPBOOK_BASE, list_annex_books
from national.ntp_meeting import (
    MARKER_RE, list_plenary_records, meeting_qa_records, meeting_type,
    paragraphs, transcript_date, transcript_text)
from national.qa_shared import mismatched_stored_ids, stale_document_ids
from .ntp_catalog import INDEX_URL, catalog_source
from .http import HttpAdapter

MEETING_QA_SOURCE_ID = "N-COUNCIL-NWT-MTG-QA"


def meeting_qa_source(nwt_source):
    if not isinstance(nwt_source, dict) or nwt_source.get("national_source_id") != "N-COUNCIL-NWT":
        raise ValueError("meeting_qa_source expects the N-COUNCIL-NWT registry row")
    result = catalog_source(nwt_source)
    result["national_source_id"] = MEETING_QA_SOURCE_ID
    result["endpoints"] = [INDEX_URL]
    fields = list(result["public_fields"])
    for field in ("proposer", "outcome"):
        if field not in fields:
            fields.append(field)
    result["public_fields"] = fields
    result["scope"] = {"jurisdiction": nwt_source["scope"]["jurisdiction"],
                       "refresh_days": 1}
    result["notes"] = ["Derived in code from N-COUNCIL-NWT: ntpbook BookAgenda ViewRecord "
                       "plenary transcripts (院會逐字稿) become council_qa records holding only "
                       "<=120-char excerpts and the official link; transcript text is parsed "
                       "in memory and never stored."]
    return result


class NtpMeetingQaAdapter(HttpAdapter):
    """Reads ntpbook agenda pages and their ViewRecord plenary transcripts.

    Every run lists the 4th-term-and-later books from IndexByMJ, opens each
    BookAgenda page and collects the ViewRecord links (ViewExamRecord,
    ViewExamAnnex, PDF and video links are never read). Meetings are sorted
    newest first by agenda date, undated ones last in listing order: the
    newest NEWEST_MEETINGS are always read, plus one rotating window of
    ROTATION_MEETINGS from the rest chosen by today.toordinal() %
    window_count. With today=None only the newest ten are read, so
    --backfill runs stay bounded. A failed agenda or transcript page is
    skipped with a warning; http_fetch.RobotsDisallowed is re-raised.
    """

    REQUEST_PATHS = {"/Home/Home/IndexByMJ", "/Home/BookAgenda",
                     "/Home/BookAgenda/ViewRecord"}
    PAGE_MAX_BYTES = 4 * 1024 * 1024
    NEWEST_MEETINGS = 10
    ROTATION_MEETINGS = 60

    def __init__(self, source, *, session=None, today=None,
                 stored_outcomes=None, stored_titles=None):
        super().__init__(source, session=session)
        if today is not None and (not isinstance(today, date)
                                  or isinstance(today, datetime)):
            raise ValueError("today must be a date")
        self.today = today
        self.stored_outcomes = ([] if stored_outcomes is None
                                else list(stored_outcomes))
        self.stored_titles = ({} if stored_titles is None
                              else dict(stored_titles))
        self.retracted_ids = []
        self.base_records = 0

    def _read(self, url):
        response = self.response(url, max_bytes=self.PAGE_MAX_BYTES)
        try:
            return response.content.decode("utf-8-sig", errors="replace")
        finally:
            response.close()

    def fetch(self, source, cursor):
        if cursor is not None:
            raise ValueError("NTP meeting QA has no resume cursor")
        self.warnings = []
        self.retracted_ids = []
        self.base_records = 0
        self.retracted_ids.extend(mismatched_stored_ids(
            self.stored_outcomes, self.stored_titles, ("ntp-mtg:",)))

        index_page = self._read(INDEX_URL)
        meetings = []
        seen_ids = set()
        for book in list_annex_books(index_page):
            if not isinstance(book["term"], int) or book["term"] < 4:
                continue
            agenda_url = (NTPBOOK_BASE + "/Home/BookAgenda?cBookMdslID="
                          + book["book_id"])
            try:
                agenda_page = self._read(agenda_url)
            except http_fetch.RobotsDisallowed:
                raise
            except (requests.RequestException, ValueError) as error:
                self.warnings.append(
                    "NTP MTG QA agenda page fetch failed: " + agenda_url
                    + " (" + type(error).__name__ + ")")
                continue
            session_label = book["label"] if book["label"] else book["book_id"][:8]
            for entry in list_plenary_records(agenda_page):
                if entry["agenda_id"] in seen_ids:
                    continue
                seen_ids.add(entry["agenda_id"])
                meetings.append({**entry, "session_label": session_label})
        if not meetings:
            self.warnings.append("NTP MTG QA listed no plenary records")

        dated = sorted(
            (entry for entry in meetings if entry["date"] is not None),
            key=lambda entry: entry["date"], reverse=True)
        undated = [entry for entry in meetings if entry["date"] is None]
        ordered = dated + undated
        chosen = ordered[: self.NEWEST_MEETINGS]
        rest = ordered[self.NEWEST_MEETINGS:]
        if self.today is not None and rest:
            window_count = -(-len(rest) // self.ROTATION_MEETINGS)
            index = self.today.toordinal() % window_count
            chosen = chosen + rest[
                index * self.ROTATION_MEETINGS:
                (index + 1) * self.ROTATION_MEETINGS]

        records = []
        meetings_read = 0
        meetings_with_police = 0
        meetings_missing_speaker = 0
        for entry in chosen:
            try:
                text = transcript_text(self._read(entry["url"]))
            except http_fetch.RobotsDisallowed:
                raise
            except (requests.RequestException, ValueError) as error:
                self.warnings.append(
                    "NTP MTG QA transcript fetch failed: " + entry["url"]
                    + " (" + type(error).__name__ + ")")
                continue
            meetings_read += 1
            turns = paragraphs(text)
            self.base_records += len(turns)
            if ("警察局" in text and not any(
                    turn["speaker"].startswith("警察局") for turn in turns)):
                meetings_missing_speaker += 1
            day = transcript_date(text) or entry["date"]
            kept = []
            if day is None:
                self.warnings.append(
                    "NTP MTG QA skipped undated meeting: " + entry["url"])
            else:
                mtype = entry["meeting_type"]
                if mtype == "院會":
                    first = MARKER_RE.search(text)
                    mtype = meeting_type(
                        text[: first.start()] if first else text)
                kept = meeting_qa_records(
                    text, entry["agenda_id"], day, entry["session_label"],
                    mtype, retracted=self.retracted_ids)
                if any(record["outcome"] for record in kept):
                    meetings_with_police += 1
                records.extend(kept)
            stale = stale_document_ids(
                self.stored_outcomes, "ntp-mtg:" + entry["agenda_id"] + ":",
                [record["external_id"] for record in kept])
            if stale is None:
                self.warnings.append(
                    f"NTP MTG QA re-read kept stored rows: {len(kept)} "
                    f"found for {entry['agenda_id']}")
            else:
                for external_id in stale:
                    if external_id not in self.retracted_ids:
                        self.retracted_ids.append(external_id)
        self.warnings.append(
            f"NTP MTG QA meetings read: {meetings_read}, with police "
            f"answers: {meetings_with_police}, records: {len(records)}, "
            f"meetings naming 警察局 without a recognised police speaker: "
            f"{meetings_missing_speaker}")
        return records, None
