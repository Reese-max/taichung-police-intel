"""Taichung council transcripts: fetch recent proceedings and emit council_qa records."""
import copy
from datetime import date, datetime, timedelta, timezone
from urllib.parse import urlencode, urlsplit
from uuid import UUID

import requests

from intel_v2 import http_fetch
from national.qa_shared import (
    is_mismatched_pair, mismatched_stored_ids, stale_document_ids)
from national.txg_qa import (
    exchange_records, pair_police_exchanges, topic_exchanges, unanswered_questions)
from .http import HttpAdapter, text

QA_SOURCE_ID = "N-COUNCIL-TXG-QA"
QA_ENDPOINT = "https://yishi.tccc.gov.tw/api/ProceedingsBackWeb/FrontList"


def qa_source(txg_source):
    if not isinstance(txg_source, dict) or txg_source.get("national_source_id") != "N-COUNCIL-TXG":
        raise ValueError("qa_source expects the N-COUNCIL-TXG registry row")
    result = copy.deepcopy(txg_source)
    result["national_source_id"] = QA_SOURCE_ID
    result["endpoints"] = [QA_ENDPOINT]
    result["scope"] = {"jurisdiction": txg_source["scope"]["jurisdiction"], "refresh_days": 1}
    result["known_bill_count"] = None
    result["capacity_estimate_mb"] = None
    result["notes"] = ["Derived in code from N-COUNCIL-TXG: ProceedingsBackWeb transcripts "
                       "(市政總質詢、業務質詢、各委員會審查議案、大會) become council_qa records holding only "
                       "<=120-char excerpts and the official link (NATIONAL_DATA_LAYER.md, PR #472)."]
    return result


class TxgQaAdapter(HttpAdapter):
    """Single-page adapter over the ProceedingsBackWeb transcript API.

    Daily runs fetch the last DAILY_LOOKBACK_DAYS window — transcripts go
    public months after the meeting date — plus rotation_windows_per_run
    rotating ROTATION_WINDOW_DAYS-day windows whose indexes are
    today.toordinal() * rotation_windows_per_run + step modulo
    ROTATION_WINDOWS, walking back through pre-lookback history so the
    whole term is covered over ROTATION_WINDOWS /
    rotation_windows_per_run daily runs, and return
    no cursor. When a rotation window lists more than
    MAX_ROTATION_MEETINGS meetings, successive visits to that window
    step through newest-first sub-windows of that size, chosen by
    the visit number // ROTATION_WINDOWS. When all windows yield nothing
    (none of these meetings took place from 2022-10 to 2023-03, around the election),
    the run re-reads the newest meetings of the last BACKFILL_DAYS, so 0
    records always mean a broken source. With backfill=True, or when
    resuming from a string date
    cursor, each fetch covers one lookback_days window ending at the
    cursor and returns the previous window's end date until
    BACKFILL_DAYS of history have been walked; those runs do not rotate.
    With older_terms=True a daily run also walks the history the
    rotation cannot reach: up to OLDER_WINDOWS_PER_RUN
    OLDER_WINDOW_DAYS-day windows per run between OLDEST_DATE and the
    day just before the rotation's oldest window, chosen by
    today.toordinal() * OLDER_WINDOWS_PER_RUN modulo the window count.
    Over about fifteen daily runs this covers the 3rd council term,
    which the rotation alone never reaches.
    With second_term=True a daily run additionally walks the 2nd
    council term (2014-12-25..2018-12-24), which no window above ever
    reads: up to SECOND_TERM_WINDOWS_PER_RUN OLDER_WINDOW_DAYS-day
    windows per run between SECOND_TERM_START and the day before
    OLDEST_DATE, chosen by today.toordinal() *
    SECOND_TERM_WINDOWS_PER_RUN modulo the window count. With 49
    windows and 3 per run, 17 consecutive daily runs cover the whole
    2nd term.
    With first_term=True a daily run additionally walks the 1st
    council term's transcripts (2011-12-30..2014-12-24), which no
    window above ever reads: up to FIRST_TERM_WINDOWS_PER_RUN
    OLDER_WINDOW_DAYS-day windows per run between FIRST_TERM_START
    and the day before SECOND_TERM_START, chosen by
    today.toordinal() * FIRST_TERM_WINDOWS_PER_RUN modulo the window
    count. The range is 1,091 days, 37 windows of 30 days, so 13
    consecutive daily runs cover the whole 1st term.
    With plenary=True a daily run additionally walks 大會 (plenary
    sitting) transcripts, which every walk above drops because their
    meetingTypeName is not in MEETING_TYPES: up to
    PLENARY_RECENT_WINDOWS_PER_RUN OLDER_WINDOW_DAYS-day windows per
    run between CURRENT_TERM_START and today, plus up to
    PLENARY_OLDER_WINDOWS_PER_RUN windows per run between
    FIRST_TERM_START and the day before CURRENT_TERM_START, chosen by
    today.toordinal() * per_run modulo the window count. These walks
    pass types=PLENARY_TYPES to _meetings, so 大會 meetings never
    spend the 60-meeting daily cap or the 20-meeting caps of the
    other walks; the run then appends one "TXG QA plenary sittings"
    warning with the record count.
    The listing is filtered by keywordList=警察局 and by the list row's
    meetingTypeName before the meeting cap. The older terms' business-QA
    sittings are named "X業務質詢" after the committee
    (警消環衛業務質詢 is the one that questions the police bureau);
    _is_qa_type reads them too, except the five committees in
    NON_POLICE_COMMITTEES.
    """

    MEETING_TYPES = ("市政總質詢", "業務質詢", "各委員會審查議案")
    # These committees do not question the police bureau, and skipping
    # them keeps the daily request count low.
    NON_POLICE_COMMITTEES = ("民政", "財政經濟", "教育文化", "交通地政", "都發建設水利")
    PAGE_SIZE = 1000
    # Measured 2026-12-08: the 2026-08-01..2026-12-08 window returns
    # totalPages 23 at PAGE_SIZE 1000, so the 150-day daily window stays
    # well under this hard cap.
    MAX_PAGES = 50
    MAX_MEETINGS = 60
    LIST_MAX_BYTES = 8 * 1024 * 1024
    DETAIL_MAX_BYTES = 4 * 1024 * 1024
    BACKFILL_DAYS = 366
    DAILY_LOOKBACK_DAYS = 150
    ROTATION_WINDOW_DAYS = 30
    ROTATION_WINDOWS = 48
    MAX_ROTATION_MEETINGS = 20
    # The 3rd council term ran 2018-12-25..2022-12-24; the rotation never
    # reaches it, so daily runs walk it OLDER_WINDOWS_PER_RUN windows at a time.
    OLDEST_DATE = date(2018, 12, 25)
    OLDER_WINDOW_DAYS = 30
    OLDER_WINDOWS_PER_RUN = 3
    # The 2nd council term ran 2014-12-25..2018-12-24 and sits entirely
    # before OLDEST_DATE; daily runs walk it SECOND_TERM_WINDOWS_PER_RUN
    # windows at a time when second_term=True.
    SECOND_TERM_START = date(2014, 12, 25)
    SECOND_TERM_WINDOWS_PER_RUN = 3
    # The 1st council term's transcripts run 2011-12-30..2014-12-24 and
    # sit entirely before SECOND_TERM_START; daily runs walk them
    # FIRST_TERM_WINDOWS_PER_RUN windows at a time when first_term=True.
    FIRST_TERM_START = date(2011, 12, 30)
    FIRST_TERM_WINDOWS_PER_RUN = 3
    # 大會 (plenary sittings) are dropped by every walk above because
    # their meetingTypeName is not in MEETING_TYPES; when plenary=True a
    # daily run walks them in its own windows so they never consume the
    # other walks' meeting caps. The 4th council term started
    # 2022-12-25.
    PLENARY_TYPES = ("大會",)
    CURRENT_TERM_START = date(2022, 12, 25)
    PLENARY_RECENT_WINDOWS_PER_RUN = 3
    PLENARY_OLDER_WINDOWS_PER_RUN = 4

    def __init__(self, source, *, session=None, today=None, lookback_days=30,
                 backfill=False, older_terms=False, second_term=False,
                 first_term=False, plenary=False, rotation_windows_per_run=1,
                 stored_outcomes=None, stored_titles=None):
        super().__init__(source, session=session)
        if isinstance(lookback_days, bool) or not isinstance(lookback_days, int) \
                or not 1 <= lookback_days <= 366:
            raise ValueError("lookback_days must be an int between 1 and 366")
        if isinstance(rotation_windows_per_run, bool) \
                or not isinstance(rotation_windows_per_run, int) \
                or not 1 <= rotation_windows_per_run <= self.ROTATION_WINDOWS:
            raise ValueError(
                "rotation_windows_per_run must be an int between 1 and 48")
        if today is None:
            today = datetime.now(timezone.utc).date()
        elif not isinstance(today, date) or isinstance(today, datetime):
            raise ValueError("today must be a datetime.date")
        if type(backfill) is not bool:
            raise ValueError("backfill must be a bool")
        if type(older_terms) is not bool:
            raise ValueError("older_terms must be a bool")
        if type(second_term) is not bool:
            raise ValueError("second_term must be a bool")
        if type(first_term) is not bool:
            raise ValueError("first_term must be a bool")
        if type(plenary) is not bool:
            raise ValueError("plenary must be a bool")
        self.today = today
        self.lookback_days = lookback_days
        self.backfill = backfill
        self.older_terms = older_terms
        self.second_term = second_term
        self.first_term = first_term
        self.plenary = plenary
        self.rotation_windows_per_run = rotation_windows_per_run
        self.stored_outcomes = ([] if stored_outcomes is None
                                else list(stored_outcomes))
        self.stored_titles = ({} if stored_titles is None
                              else dict(stored_titles))
        self.retracted_ids = []
        origin = urlsplit(source["endpoints"][0])
        self.origin = origin.scheme + "://" + origin.netloc

    def _is_qa_type(self, meeting_type):
        value = "".join(meeting_type.split())
        if value in self.MEETING_TYPES:
            return True
        if not value.endswith("業務質詢"):
            return False
        return not any(value.startswith(committee)
                       for committee in self.NON_POLICE_COMMITTEES)

    def _meetings(self, since, until, types=None):
        meetings = {}
        excluded = set()
        page = 1
        while True:
            payload = self.request(self.origin + "/api/ProceedingsBackWeb/FrontList?" + urlencode(
                {"pageNumber": page, "pageSize": self.PAGE_SIZE,
                 "dateStart": since, "dateEnd": until,
                 "keywordList": "警察局"}), max_bytes=self.LIST_MAX_BYTES)
            if not isinstance(payload, dict):
                raise ValueError("invalid transcript list payload")
            data = payload.get("data")
            total_pages = data.get("totalPages") if isinstance(data, dict) else None
            if (payload.get("success") is not True or not isinstance(data, dict)
                    or not isinstance(data.get("data"), list)
                    or isinstance(total_pages, bool) or not isinstance(total_pages, int)
                    or not 0 <= total_pages <= self.MAX_PAGES):
                raise ValueError("invalid transcript list payload")
            for row in data["data"]:
                if not isinstance(row, dict):
                    raise ValueError("invalid transcript list payload")
                pid = text(row, "proceedingsId")
                UUID(pid)  # reject missing/unsafe identifiers before composing a URL
                day = datetime.fromisoformat(text(row, "date")).date().isoformat()
                if pid in meetings and meetings[pid] != day:
                    raise ValueError("conflicting dates for the same meeting")
                meetings[pid] = day
                meeting_type = text(row, "meetingTypeName").strip()
                if types is None:
                    if meeting_type and not self._is_qa_type(meeting_type):
                        excluded.add(pid)
                elif meeting_type not in types:
                    excluded.add(pid)
            if page >= total_pages:
                for pid in excluded:
                    meetings.pop(pid, None)
                return meetings
            page += 1

    def _paragraphs(self, contents):
        paragraphs = []
        for ordinal, row in enumerate(contents):
            if not isinstance(row, dict):
                raise ValueError("invalid transcript detail payload")
            if row.get("isDeleted") is True:
                continue
            if not isinstance(row.get("speaker"), dict) or not isinstance(row.get("content"), str):
                raise ValueError("invalid transcript detail payload")
            paragraphs.append({"ordinal": ordinal,
                               "speaker": text(row["speaker"], "name"),
                               "content": row["content"]})
        return paragraphs

    def _meeting_records(self, pid, day):
        payload = self.request(self.origin + "/api/ProceedingsBackWeb/FrontDetail?" + urlencode(
            {"id": pid}), max_bytes=self.DETAIL_MAX_BYTES)
        if not isinstance(payload, dict):
            raise ValueError("invalid transcript detail payload")
        detail = payload.get("data")
        if (payload.get("success") is not True or not isinstance(detail, dict)
                or detail.get("proceedingsId") != pid
                or not isinstance(detail.get("proceedingContents"), list)):
            raise ValueError("invalid transcript detail payload")
        meeting_type = text(detail, "meetingTypeName").strip()
        if not self._is_qa_type(meeting_type) and not (
                self.plenary and meeting_type in self.PLENARY_TYPES):
            return []
        # Only <=120-char excerpts survive in records; full paragraphs stay in memory only.
        paragraphs = self._paragraphs(detail["proceedingContents"])
        dropped = []
        records = exchange_records(
            {"proceedings_id": pid, "date": day,
             "session_display": text(detail, "sessionDisplay") or None,
             "meeting_type": meeting_type},
            pair_police_exchanges(paragraphs, dropped=dropped, context=True)
            + topic_exchanges(paragraphs)
            + unanswered_questions(paragraphs))
        used = {record["external_id"] for record in records}
        for index in dropped:
            external_id = "txg-qa:" + pid + ":" + str(index)
            if external_id not in used:
                self.retracted_ids.append(external_id)
        kept = []
        for record in records:
            if is_mismatched_pair(record["title"], record["outcome"]):
                if record["external_id"] not in self.retracted_ids:
                    self.retracted_ids.append(record["external_id"])
            else:
                kept.append(record)
        # A re-read of this meeting replaces every stored row of it, reply
        # or not: positions the parse no longer produces are stale (a
        # parser fix or an inserted/removed paragraph moved the exchange to
        # another ordinal) and are withdrawn. When the parse lost more than
        # half the meeting's stored rows it is not trusted and withdraws
        # nothing. Rows of other meetings are never touched.
        stale = stale_document_ids(
            self.stored_outcomes, "txg-qa:" + pid + ":",
            [record["external_id"] for record in kept])
        if stale is None:
            self.warnings.append(
                f"TXG QA re-read kept stored rows: {len(kept)} "
                f"found for {pid}")
        else:
            for external_id in stale:
                if external_id not in self.retracted_ids:
                    self.retracted_ids.append(external_id)
        return kept

    def _safe_meeting_records(self, pid, day):
        try:
            return self._meeting_records(pid, day)
        except http_fetch.RobotsDisallowed:
            raise
        except (requests.RequestException, ValueError) as error:
            self.warnings.append(
                f"TXG QA detail fetch failed: {pid} ({type(error).__name__})")
            return []

    def _walk_older(self, first_day, last_day, per_run, label, read_ids,
                    types=None):
        """Read up to per_run OLDER_WINDOW_DAYS-day windows between first_day and last_day.

        Window indexes rotate by visit = today.toordinal() * per_run + step
        modulo the window count, so consecutive daily runs cover the whole
        range. Meetings already in read_ids are skipped; every meeting read
        is added to read_ids.
        """
        if last_day < first_day:
            return []
        windows = -(-((last_day - first_day).days + 1) // self.OLDER_WINDOW_DAYS)
        records = []
        for step in range(min(per_run, windows)):
            visit = self.today.toordinal() * per_run + step
            start = first_day + timedelta(
                days=(visit % windows) * self.OLDER_WINDOW_DAYS)
            end_day = min(start + timedelta(days=self.OLDER_WINDOW_DAYS - 1),
                          last_day)
            try:
                listing = self._meetings(start.isoformat(), end_day.isoformat(),
                                         types=types)
            except http_fetch.RobotsDisallowed:
                raise
            except (requests.RequestException, ValueError) as error:
                self.warnings.append(
                    f"TXG QA {label} list fetch failed "
                    f"({type(error).__name__})")
                continue
            older_meetings = sorted(
                (item for item in listing.items() if item[0] not in read_ids),
                key=lambda item: (item[1], item[0]))
            if len(older_meetings) > self.MAX_ROTATION_MEETINGS:
                total = len(older_meetings)
                cap = self.MAX_ROTATION_MEETINGS
                newest_first = list(reversed(older_meetings))
                slices = -(-total // cap)
                sub = (visit // windows) % slices
                older_meetings = sorted(
                    newest_first[sub * cap:(sub + 1) * cap],
                    key=lambda item: (item[1], item[0]))
                self.warnings.append(
                    f"TXG QA {label} meeting cap reached: kept {len(older_meetings)} of {total} (sub-window {sub + 1} of {slices})")
            for pid, day in older_meetings:
                read_ids.add(pid)
                records.extend(self._safe_meeting_records(pid, day))
        return records

    def fetch(self, source, cursor):
        if cursor is None:
            end = self.today
        elif isinstance(cursor, str):
            end = date.fromisoformat(cursor)
            if end.isoformat() != cursor or end > self.today:
                raise ValueError("invalid TXG QA resume cursor")
        else:
            raise ValueError("invalid TXG QA resume cursor")
        self.warnings = []
        self.retracted_ids = []
        # Already-stored pairs whose question and reply are on different topics
        # are retracted through the loader's delete path; no meeting download is
        # needed for this check.
        stored_mismatched = mismatched_stored_ids(
            self.stored_outcomes, self.stored_titles, ("txg-qa:",))
        self.retracted_ids.extend(stored_mismatched)
        if self.stored_titles:
            self.warnings.append(
                f"TXG QA stored check: {len(stored_mismatched)} question and "
                "reply on different topics")
        window_days = (self.DAILY_LOOKBACK_DAYS
                       if cursor is None and not self.backfill
                       else self.lookback_days)
        since = end - timedelta(days=window_days)
        until = end

        meetings_map = self._meetings(since.isoformat(), until.isoformat())
        main_ids = set(meetings_map)
        meetings = sorted(meetings_map.items(), key=lambda item: (item[1], item[0]))
        if len(meetings) > self.MAX_MEETINGS:
            total = len(meetings)
            meetings = meetings[-self.MAX_MEETINGS:]
            self.warnings.append(f"TXG QA meeting cap reached: kept {len(meetings)} of {total}")

        records = []
        for pid, day in meetings:
            records.extend(self._safe_meeting_records(pid, day))
        if cursor is None and not self.backfill:
            read_ids = set(main_ids)
            for step in range(self.rotation_windows_per_run):
                visit = (self.today.toordinal() * self.rotation_windows_per_run
                         + step)
                index = visit % self.ROTATION_WINDOWS
                rot_until = since - timedelta(days=1 + index * self.ROTATION_WINDOW_DAYS)
                rot_since = rot_until - timedelta(days=self.ROTATION_WINDOW_DAYS - 1)
                try:
                    rot_listing = self._meetings(rot_since.isoformat(),
                                                 rot_until.isoformat())
                except http_fetch.RobotsDisallowed:
                    raise
                except (requests.RequestException, ValueError) as error:
                    self.warnings.append(
                        f"TXG QA rotation list fetch failed ({type(error).__name__})")
                    continue
                rot_meetings = sorted(
                    (item for item in rot_listing.items()
                     if item[0] not in read_ids),
                    key=lambda item: (item[1], item[0]))
                if len(rot_meetings) > self.MAX_ROTATION_MEETINGS:
                    total = len(rot_meetings)
                    cap = self.MAX_ROTATION_MEETINGS
                    newest_first = list(reversed(rot_meetings))
                    windows = -(-total // cap)
                    sub = (visit // self.ROTATION_WINDOWS) % windows
                    chosen = newest_first[sub * cap:(sub + 1) * cap]
                    rot_meetings = sorted(chosen, key=lambda item: (item[1], item[0]))
                    self.warnings.append(
                        f"TXG QA rotation meeting cap reached: kept {len(rot_meetings)} of {total} (sub-window {sub + 1} of {windows})")
                for pid, day in rot_meetings:
                    read_ids.add(pid)
                    records.extend(self._safe_meeting_records(pid, day))
            if not records:
                latest = sorted(self._meetings(
                    (end - timedelta(days=self.BACKFILL_DAYS)).isoformat(), until.isoformat()).items(),
                    key=lambda item: (item[1], item[0]))[-self.MAX_ROTATION_MEETINGS:]
                self.warnings.append(
                    f"TXG QA daily windows yielded nothing: re-read the newest {len(latest)} meetings")
                for pid, day in latest:
                    read_ids.add(pid)
                    records.extend(self._safe_meeting_records(pid, day))
            if self.older_terms:
                records.extend(self._walk_older(
                    self.OLDEST_DATE,
                    since - timedelta(
                        days=1 + self.ROTATION_WINDOWS * self.ROTATION_WINDOW_DAYS),
                    self.OLDER_WINDOWS_PER_RUN, "older-term", read_ids))
            if self.second_term:
                records.extend(self._walk_older(
                    self.SECOND_TERM_START,
                    self.OLDEST_DATE - timedelta(days=1),
                    self.SECOND_TERM_WINDOWS_PER_RUN, "second-term", read_ids))
            if self.first_term:
                records.extend(self._walk_older(
                    self.FIRST_TERM_START,
                    self.SECOND_TERM_START - timedelta(days=1),
                    self.FIRST_TERM_WINDOWS_PER_RUN, "first-term", read_ids))
            if self.plenary:
                plenary = self._walk_older(
                    self.CURRENT_TERM_START, self.today,
                    self.PLENARY_RECENT_WINDOWS_PER_RUN, "plenary", read_ids,
                    types=self.PLENARY_TYPES)
                plenary += self._walk_older(
                    self.FIRST_TERM_START,
                    self.CURRENT_TERM_START - timedelta(days=1),
                    self.PLENARY_OLDER_WINDOWS_PER_RUN, "older-plenary",
                    read_ids, types=self.PLENARY_TYPES)
                records.extend(plenary)
                self.warnings.append(
                    f"TXG QA plenary sittings: {len(plenary)} records")
            next_cursor = None
        else:
            previous = since - timedelta(days=1)
            next_cursor = (previous.isoformat()
                           if previous >= self.today - timedelta(days=self.BACKFILL_DAYS)
                           else None)
        return records, next_cursor
