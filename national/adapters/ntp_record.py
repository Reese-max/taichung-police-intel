"""New Taipei ntpbook plenary transcripts: read ViewRecord 質詢 pages and emit council_qa records."""
from datetime import date
import html
import re
import tempfile
from urllib.parse import parse_qs, unquote, urljoin, urlsplit

import requests

from national.ntp_annex import (LINK_RE, NTPBOOK_BASE, TAG_RE,
                                list_annex_books, list_term_books)
from national.ntp_record import (enclosing_block, has_bureau_chief_label,
                                 list_record_links, police_chief_names,
                                 police_deputy_names, record_qa_records,
                                 transcript_date, transcript_text,
                                 transcript_turns)
from national.qa_shared import stale_document_ids
from .ntp_catalog import INDEX_URL, catalog_source
from .tnn_qa import pdf_pages
from .http import HttpAdapter

RECORD_SOURCE_ID = "N-COUNCIL-NWT-REC"
OLDER_TERM_LIST_URL = (NTPBOOK_BASE
                       + "/Home/AdvancedSearch/GetMdslList?mj=03")
SECOND_TERM_LIST_URL = (NTPBOOK_BASE
                        + "/Home/AdvancedSearch/GetMdslList?mj=02")
FOURTH_TERM_LIST_URL = (NTPBOOK_BASE
                        + "/Home/AdvancedSearch/GetMdslList?mj=04")

_REGULAR_SESSION_RE = re.compile(r"第(\d+)屆第(\d+)次定期會")
_SESSION_NAME_RE = re.compile(r"第\d+屆第\d+次\S{0,4}會")
_OTHER_SESSION_WORDS = ("臨時會", "臨時大會", "成立大會")
_BOOK_PATHS = ("/home/bookagenda", "/home/bookannex")


def record_source(nwt_source):
    if not isinstance(nwt_source, dict) or nwt_source.get("national_source_id") != "N-COUNCIL-NWT":
        raise ValueError("record_source expects the N-COUNCIL-NWT registry row")
    result = catalog_source(nwt_source)
    result["national_source_id"] = RECORD_SOURCE_ID
    result["endpoints"] = [INDEX_URL]
    fields = list(result["public_fields"])
    for field in ("proposer", "outcome"):
        if field not in fields:
            fields.append(field)
    result["public_fields"] = fields
    result["scope"] = {"jurisdiction": nwt_source["scope"]["jurisdiction"], "refresh_days": 1}
    result["notes"] = ["Derived in code from N-COUNCIL-NWT: ntpbook plenary ViewRecord "
                       "質詢 transcripts become council_qa records holding only <=120-char "
                       "question/answer excerpts and the official transcript link; transcript "
                       "text is parsed in memory and never stored."]
    return result


def _link_book_id(match):
    """The lowercased cBookMdslID of a BookAgenda/BookAnnex link, else None."""
    href = html.unescape(match.group(2)).strip()
    url = urljoin(NTPBOOK_BASE + "/", href)
    parts = urlsplit(url)
    if parts.scheme + "://" + parts.netloc != NTPBOOK_BASE:
        return None
    if unquote(parts.path).lower() not in _BOOK_PATHS:
        return None
    for name, values in parse_qs(parts.query).items():
        if name.lower() == "cbookmdslid" and values:
            return values[0].strip().lower()
    return None


def _squashed(html_fragment):
    return "".join(html.unescape(TAG_RE.sub("", html_fragment)).split())


class NtpRecordAdapter(HttpAdapter):
    """Reads ntpbook plenary 質詢 transcripts (ViewRecord HTML pages).

    The newest MAX_BOOKS regular sessions (定期會) of the index are scanned;
    every BookAgenda row naming 質詢 is a transcript candidate. Each daily run
    reads the NEWEST candidates plus, with `today`, one rotating window of
    ROTATION older ones chosen by today.toordinal(), so every transcript is
    reached within a few days (the last window may be shorter). Records hold
    only <=120-char excerpts and the official link; transcript text is never
    stored. The agenda-row date is the record's event_date in every term;
    the transcript's own date is only a fallback for rows without one.
    When a transcript carries 姓局長名： or 姓副局長名： speaker labels but
    no turn can be proven a police speaker, the 摘要紀錄 PDF linked in the
    same agenda row is downloaded once and its attendance list
    (警察局局長…/警察局副局長…) used as the proof — deputy chiefs proven
    the same way count as police speakers; a PDF whose own date differs
    from the meeting's is discarded; PDF text is never stored. A failed
    agenda page, transcript or
    attendance PDF is skipped with a warning; a failed index page raises.
    With older_terms=True and a `today` set, the same walk then continues
    into the OLDER_TERM-th council term (2018–2022): its regular sessions —
    taken from the index page when it lists them, else from
    OLDER_TERM_LIST_URL — are visited OLDER_BOOKS_PER_RUN books per run by
    today.toordinal() rotation, and per session the newest OLDER_TRANSCRIPTS
    質詢 transcripts (rotating one slice of that size) are read with the
    same per-meeting work. An agenda id already read this run is skipped.
    With second_term=True the same walk then continues into the
    SECOND_TERM-th council term (2014–2018): its regular sessions come
    from the index page when it lists them, else from
    SECOND_TERM_LIST_URL, with the same per-run rotation and transcript
    slice. Each run logs a "NTP transcripts read" summary warning
    with read/records/no-chief counts, and — when at least one 摘要紀錄
    PDF was requested — a "NTP attendance lists read" warning; an
    older-term run appends a "NTP older-term transcripts read" warning
    with read/chosen, record count and the session labels walked, and a
    second-term run appends the same summary as "NTP second-term
    transcripts read". With older_terms=True the FOURTH_TERM-th term
    (2022–2026) is guarded too: once the index's newest listed term
    moves past it — or the index lists no regular session at all —
    its regular sessions are read from FOURTH_TERM_LIST_URL with the
    same per-run rotation, and a "NTP fourth-term transcripts read"
    warning is appended.
    Each re-read transcript also withdraws its own stored rows the new
    parse no longer produces: ids are positional
    (ntp-rec:<agenda_id>:<first_index>[:<topic>]), so a parser fix or an
    inserted paragraph would otherwise leave the old row beside the new
    one. stale_document_ids compares self.stored_outcomes under the
    transcript's prefix with the ids just parsed and the difference goes
    to self.retracted_ids for the loader's delete path; a parse that lost
    more than half of the transcript's stored rows is not trusted and
    withdraws nothing with a "NTP re-read kept stored rows" warning, and
    an empty parse or a failed fetch withdraws nothing either.
    """

    MAX_BOOKS = 8
    NEWEST = 6
    ROTATION = 24
    OLDER_TERM = 3
    SECOND_TERM = 2
    FOURTH_TERM = 4
    OLDER_BOOKS_PER_RUN = 2
    OLDER_TRANSCRIPTS = 20
    PAGE_MAX_BYTES = 4 * 1024 * 1024
    PDF_MAX_BYTES = 20 * 1024 * 1024

    def __init__(self, source, *, session=None, today=None, older_terms=False,
                 second_term=False, stored_outcomes=None):
        super().__init__(source, session=session)
        if today is not None and type(today) is not date:
            raise ValueError("today must be a date")
        if type(older_terms) is not bool:
            raise ValueError("older_terms must be a bool")
        if type(second_term) is not bool:
            raise ValueError("second_term must be a bool")
        self.today = today
        self.older_terms = older_terms
        self.second_term = second_term
        self.stored_outcomes = ([] if stored_outcomes is None
                                else list(stored_outcomes))
        self.retracted_ids = []

    def _read(self, url):
        response = self.response(url, max_bytes=self.PAGE_MAX_BYTES)
        try:
            return response.content.decode("utf-8-sig", errors="replace")
        finally:
            response.close()

    def _attendance_text(self, url):
        with tempfile.TemporaryFile() as handle:
            response = self.response(url, max_bytes=self.PDF_MAX_BYTES,
                                     output_file=handle)
            try:
                handle.flush()
            finally:
                response.close()
            handle.seek(0)
            return "\n".join(pdf_pages(handle))

    def _book_session(self, index_html, book):
        """(term, session) of a 定期會 book — from its link label, or from the
        markup around the book's link when the label lacks the session name."""
        label = book["label"] or ""
        if "定期會" in label and book["term"] and book["session"]:
            return book["term"], book["session"]
        # A label that itself names another meeting type (臨時會, 成立大會 ...)
        # is dropped before the markup fallback so it can never borrow a
        # neighbouring 定期會 name.
        named = _SESSION_NAME_RE.search(label)
        if (any(word in label for word in _OTHER_SESSION_WORDS)
                or named is not None and "定期會" not in named.group(0)):
            return None
        for match in LINK_RE.finditer(index_html):
            if _link_book_id(match) != book["book_id"]:
                continue
            span = enclosing_block(index_html, match.start(), match.end())
            lo, hi = span if span else (match.start(), match.end())
            before_start, after_end = lo, hi
            for other in LINK_RE.finditer(index_html, lo, hi):
                if other.start() == match.start():
                    continue
                if other.end() <= match.start():
                    before_start = max(before_start, other.end())
                elif other.start() >= match.end():
                    after_end = min(after_end, other.start())
            before = _squashed(index_html[before_start:match.start()])
            after = _squashed(index_html[match.end():after_end])
            # The session name nearest the link wins; a tie favours the
            # name-before-link layout.
            best = None
            for found in _REGULAR_SESSION_RE.finditer(before):
                distance = len(before) - found.end()
                if best is None or distance <= best[0]:
                    best = (distance, found)
            for found in _REGULAR_SESSION_RE.finditer(after):
                distance = found.start()
                if best is None or distance < best[0]:
                    best = (distance, found)
            if best is not None:
                return int(best[1].group(1)), int(best[1].group(2))
        return None

    def fetch(self, source, cursor):
        if cursor is not None:
            raise ValueError("NTP transcripts have no resume cursor")
        self.warnings = []
        self.retracted_ids = []
        self.base_records = 0
        index_html = self._read(INDEX_URL)
        sessions = []
        for book in list_annex_books(index_html):
            info = self._book_session(index_html, book)
            if info is None:
                continue
            sessions.append({"book_id": book["book_id"],
                             "term": info[0], "session": info[1]})
        sessions.sort(key=lambda item: (item["term"], item["session"]),
                      reverse=True)
        all_sessions = sessions
        sessions = sessions[: self.MAX_BOOKS]
        candidates = []
        seen = set()
        for book in sessions:
            agenda_url = (NTPBOOK_BASE + "/Home/BookAgenda?cBookMdslID="
                          + book["book_id"])
            try:
                agenda_page = self._read(agenda_url)
            except (requests.RequestException, ValueError) as error:
                self.warnings.append(
                    "NTP agenda page fetch failed: " + agenda_url
                    + " (" + type(error).__name__ + ")")
                continue
            for link in list_record_links(agenda_page):
                if "質詢" not in link["title"] or link["agenda_id"] in seen:
                    continue
                seen.add(link["agenda_id"])
                candidates.append({
                    "agenda_id": link["agenda_id"],
                    "session_label": "第{}屆第{}次定期會".format(
                        book["term"], book["session"]),
                    "title": link["title"],
                    "event_date": link["event_date"],
                    "url": link["url"],
                    "summary_url": link["summary_url"],
                })
        dated = [item for item in candidates if item["event_date"]]
        undated = [item for item in candidates if not item["event_date"]]
        dated.sort(key=lambda item: item["event_date"], reverse=True)
        candidates = dated + undated
        chosen = candidates[: self.NEWEST]
        if self.today is not None:
            older = candidates[self.NEWEST:]
            if older:
                windows = -(-len(older) // self.ROTATION)
                index = self.today.toordinal() % windows
                chosen = chosen + older[index * self.ROTATION:
                                        (index + 1) * self.ROTATION]
        records = []
        read_ids = set()
        stats = {"read": 0, "no_chief": 0, "pdf_requested": 0,
                 "pdf_read": 0, "pdf_proven": 0}
        for meeting in chosen:
            records.extend(self._meeting_records(meeting, stats, read_ids))
        self.warnings.append(
            "NTP transcripts read: {} of {}; police Q&A: {}; "
            "without an identified police chief: {}".format(
                stats["read"], len(chosen), len(records), stats["no_chief"]))
        if stats["pdf_requested"]:
            self.warnings.append(
                "NTP attendance lists read: {} of {}; "
                "police chief proven: {}".format(
                    stats["pdf_read"], stats["pdf_requested"],
                    stats["pdf_proven"]))
        if (self.older_terms and self.today is not None
                and (not all_sessions
                     or all_sessions[0]["term"] > self.FOURTH_TERM)):
            if not all_sessions:
                self.warnings.append(
                    "NTP index listed no regular sessions; read the 4th "
                    "term from its own list")
            records.extend(self._term_records(
                all_sessions, read_ids, self.FOURTH_TERM,
                FOURTH_TERM_LIST_URL, "fourth-term"))
        if self.older_terms and self.today is not None:
            records.extend(self._term_records(
                all_sessions, read_ids, self.OLDER_TERM,
                OLDER_TERM_LIST_URL, "older-term"))
        if self.second_term and self.today is not None:
            records.extend(self._term_records(
                all_sessions, read_ids, self.SECOND_TERM,
                SECOND_TERM_LIST_URL, "second-term"))
        return records, None

    def _meeting_records(self, meeting, stats, read_ids):
        """One transcript's records: read the ViewRecord page, its date, the
        摘要紀錄 attendance PDF when the chief needs proving, and emit the
        police Q&A. A failed transcript or PDF warns and yields nothing."""
        try:
            page = self._read(meeting["url"])
        except (requests.RequestException, ValueError) as error:
            self.warnings.append(
                "NTP transcript fetch failed: " + meeting["url"]
                + " (" + type(error).__name__ + ")")
            return []
        stats["read"] += 1
        read_ids.add(meeting["agenda_id"])
        text = transcript_text(page)
        event_date = meeting["event_date"] or transcript_date(text)
        attendance = ""
        chiefs = police_chief_names(text, event_date)
        deputies = police_deputy_names(text)
        if (not any(turn["key"][0] == "police"
                    for turn in transcript_turns(text, chiefs, deputies))
                and has_bureau_chief_label(text)
                and meeting["summary_url"] is not None):
            stats["pdf_requested"] += 1
            try:
                attendance = self._attendance_text(meeting["summary_url"])
            except (requests.RequestException, ValueError) as error:
                self.warnings.append(
                    "NTP attendance PDF failed: " + meeting["summary_url"]
                    + " (" + type(error).__name__ + ")")
                attendance = ""
            else:
                stats["pdf_read"] += 1
                pdf_date = transcript_date(attendance)
                if pdf_date is not None and pdf_date != event_date:
                    self.warnings.append(
                        "NTP attendance PDF date mismatch: "
                        + meeting["summary_url"])
                    attendance = ""
        chiefs = police_chief_names(text, event_date, attendance)
        deputies = police_deputy_names(text, attendance)
        turns = transcript_turns(text, chiefs, deputies)
        if attendance and any(turn["key"][0] == "police" for turn in turns):
            stats["pdf_proven"] += 1
        self.base_records += sum(
            1 for turn in turns if turn["key"][0] == "councilor")
        if not chiefs and not deputies:
            stats["no_chief"] += 1
        found = record_qa_records(meeting, page, attendance)
        # A re-read of this transcript replaces every stored row of it:
        # positions the parse no longer produces are stale and are
        # withdrawn through retracted_ids. A parse that lost more than
        # half the transcript's stored rows is not trusted and withdraws
        # nothing; an empty parse returns [] from the helper, so it
        # withdraws nothing either.
        stale = stale_document_ids(
            self.stored_outcomes,
            "ntp-rec:" + meeting["agenda_id"] + ":",
            [record["external_id"] for record in found])
        if stale is None:
            self.warnings.append(
                "NTP re-read kept stored rows: " + str(len(found))
                + " found for " + meeting["url"])
        else:
            for external_id in stale:
                if external_id not in self.retracted_ids:
                    self.retracted_ids.append(external_id)
        return found

    def _term_records(self, index_sessions, read_ids, term, list_url, label):
        """The `term`-th term walk: OLDER_BOOKS_PER_RUN regular sessions
        per run chosen by today.toordinal() rotation, one rotating
        OLDER_TRANSCRIPTS slice of 質詢 transcripts each."""
        books = [book for book in index_sessions
                 if book["term"] == term]
        if not books:
            try:
                payload = self._read(list_url)
                books = list_term_books(payload, term)
            except (requests.RequestException, ValueError) as error:
                self.warnings.append(
                    "NTP " + label + " list fetch failed: "
                    + list_url
                    + " (" + type(error).__name__ + ")")
                books = []
        if not books:
            self.warnings.append(
                "NTP " + label + " list held no regular sessions")
        records = []
        read = 0
        chosen = 0
        labels = []
        stats = {"read": 0, "no_chief": 0, "pdf_requested": 0,
                 "pdf_read": 0, "pdf_proven": 0}
        for step in range(min(self.OLDER_BOOKS_PER_RUN, len(books))):
            visit = self.today.toordinal() * self.OLDER_BOOKS_PER_RUN + step
            book = books[visit % len(books)]
            agenda_url = (NTPBOOK_BASE + "/Home/BookAgenda?cBookMdslID="
                          + book["book_id"])
            try:
                agenda_page = self._read(agenda_url)
            except (requests.RequestException, ValueError) as error:
                self.warnings.append(
                    "NTP agenda page fetch failed: " + agenda_url
                    + " (" + type(error).__name__ + ")")
                continue
            session_label = "第{}屆第{}次定期會".format(
                book["term"], book["session"])
            labels.append(session_label)
            links = [link for link in list_record_links(agenda_page)
                     if "質詢" in link["title"]
                     and link["agenda_id"] not in read_ids]
            dated = [link for link in links if link["event_date"]]
            undated = [link for link in links if not link["event_date"]]
            dated.sort(key=lambda link: link["event_date"], reverse=True)
            links = dated + undated
            if len(links) > self.OLDER_TRANSCRIPTS:
                slices = -(-len(links) // self.OLDER_TRANSCRIPTS)
                cut = (visit // len(books)) % slices
                links = links[cut * self.OLDER_TRANSCRIPTS:
                              (cut + 1) * self.OLDER_TRANSCRIPTS]
            for link in links:
                chosen += 1
                before = stats["read"]
                meeting_records = self._meeting_records(
                    {"agenda_id": link["agenda_id"],
                     "session_label": session_label,
                     "title": link["title"],
                     "event_date": link["event_date"],
                     "url": link["url"],
                     "summary_url": link["summary_url"]},
                    stats, read_ids)
                read += stats["read"] - before
                records.extend(meeting_records)
        self.warnings.append(
            "NTP " + label + " transcripts read: {} of {}; police Q&A: {}; "
            "sessions: {}".format(read, chosen, len(records), "、".join(labels)))
        return records
