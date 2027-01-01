"""Taipei 警政衛生部門質詢 and 市政總質詢 oral transcripts: read 速記錄 PDFs and emit council_qa records."""
from datetime import date
import re
import tempfile

import requests

from intel_v2 import http_fetch
from national.qa_shared import stale_document_ids
from national.tpe_oral import (FILE_BASE, OLDER_START_DATE, START_DATE,
                               TCC_BASE, TWELFTH_START_DATE, list_meetings,
                               list_pdf_links, oral_qa_records, oral_turns,
                               police_speaker_names, prepared_text)
from .http import HttpAdapter
from .tpe_dq_catalog import catalog_source
from .tnn_qa import pdf_pages

ORAL_SOURCE_ID = "N-COUNCIL-TPE-ORAL"
LIST_URL = (TCC_BASE + "/MeetingMinutes.aspx?n=13535&kind=3"
            "&subkind=110FE92DEFB72F7D213EAB3EB667F990ADE9EF74C96805C4")
GENERAL_LIST_URL = (TCC_BASE + "/MeetingMinutes.aspx?n=13535&kind=3"
                    "&subkind=816652133AE2F06E")
# The default 警政衛生 list is scoped to the 14th council term; adding
# the site's recorded "全部" query id returns every term, oldest first
# (probe: 1,060 rows, 13th-term rows on pages 7-9 at PageSize=100).
OLDER_LIST_URL = (LIST_URL
                  + "&_qry=018587f0-6c2e-42e9-b5c8-93b1f2e4a650")
# The same recorded "全部" query id on the 大會 list returns every term,
# oldest first (probe: 1,785 rows, 18 pages at PageSize=100; 13th-term
# 市政總質詢 rows on pages 13-15).
GENERAL_OLDER_LIST_URL = (GENERAL_LIST_URL
                          + "&_qry=018587f0-6c2e-42e9-b5c8-93b1f2e4a650")
# A detail-page link marks a real list row. Rows of terms before the
# 13th can carry a 16-hex FileGrpKindSN, which list_meetings now
# parses; a page holding detail links but no parsed rows still does
# not end the walk.
_DETAIL_LINK_RE = re.compile(
    r"MeetingMinutesDetail\.aspx[^\"'<>\s]*FileGrpKindSN=[^\"'&<>\s]+",
    re.IGNORECASE)


def oral_source(tpe_source):
    if not isinstance(tpe_source, dict) or tpe_source.get("national_source_id") != "N-COUNCIL-TPE":
        raise ValueError("oral_source expects the N-COUNCIL-TPE registry row")
    result = catalog_source(tpe_source)
    result["national_source_id"] = ORAL_SOURCE_ID
    result["endpoints"] = [LIST_URL, GENERAL_LIST_URL]
    result["allowed_hosts"] = [TCC_BASE, FILE_BASE]
    hosts = list(result["official_url_hosts"])
    for host in (TCC_BASE, FILE_BASE):
        if host not in hosts:
            hosts.append(host)
    result["official_url_hosts"] = hosts
    result["robots"]["url"] = TCC_BASE + "/robots.txt"
    result["robots"]["observed_text"] = ("Taiwan network: HTTP 404 on both "
                                         "www.tcc.gov.tw and "
                                         "obasfront.tcc.gov.tw (2027-01-01 "
                                         "probe).")
    result["robots"]["observed_at"] = "2027-01-01"
    fields = list(result["public_fields"])
    for field in ("proposer", "outcome"):
        if field not in fields:
            fields.append(field)
    result["public_fields"] = fields
    result["scope"] = {"jurisdiction": tpe_source["scope"]["jurisdiction"],
                       "refresh_days": 1}
    result["notes"] = ["Derived in code from N-COUNCIL-TPE: www.tcc.gov.tw "
                       "警政衛生部門質詢, 警政衛生委員會 meetings "
                       "(部門工作報告/專案報告/分組審查/專案小組調查, "
                       "read from 2014-12-25 on) and 大會 "
                       "市政總質詢 速記錄 list rows "
                       "link to detail pages whose obasfront.tcc.gov.tw "
                       "transcript PDFs become council_qa records holding "
                       "only <=120-char question/answer excerpts and the "
                       "official PDF link; PDF text is parsed in memory/"
                       "temp file and never stored."]
    return result


class TpeOralAdapter(HttpAdapter):
    """Reads Taipei 警政衛生部門質詢, with committee=True 警政衛生
    committee-meeting, and, with general=True, 大會
    市政總質詢 transcript PDFs (MeetingMinutesDetail).

    Each list walk reads PageSize=100 list pages (at most LIST_PAGES,
    or OLDER_LIST_PAGES / GENERAL_OLDER_LIST_PAGES for the ascending
    all-terms lists) and stops on a page holding no
    MeetingMinutesDetail link (a page holding detail links but no
    parsed rows — for example rows carrying an SN shape
    list_meetings does not take — is walked past), a page with no
    new FileGrpKindSN, or a page where
    every dated row is older than the floor — START_DATE, or
    OLDER_START_DATE when older_terms is set; on the
    警政衛生 list page 1 failing raises, a later page failing warns and
    stops, while the 大會 and all-terms lists warn and stop on any
    failed page without losing what was already read. 警政衛生 rows
    whose name contains both 警政衛生 and 質詢 and 大會 rows whose name
    contains 質詢 but not 警政衛生, dated on or after the floor, group
    by (date, session, name) into meetings; each detail page's
    DownloadFile .pdf links are the meeting's parts. Every run reads
    the NEWEST (general: GENERAL_NEWEST) meetings plus, with `today`,
    one rotating window of ROTATION (GENERAL_ROTATION) older meetings
    chosen by today.toordinal() % number_of_windows (the last window
    may be shorter), so every meeting is reached within days; a
    FileGrpKindSN already seen on the 警政衛生 list is skipped on the
    大會 list. The default 警政衛生 list holds only the 14th council
    term, so with older_terms=True and `today` the all-terms OLDER_LIST_URL
    (date ascending) is walked for the OLDER_START_DATE through
    START_DATE meetings (the 13th council term); they additionally
    read one rotating window of OLDER_PER_RUN meetings chosen the same
    way, reported in a separate "TPE oral older term" warning;
    older-term meetings never use the NEWEST/ROTATION windows. With
    twelfth_term=True as well (older_terms and `today` required), the
    same rows additionally yield the TWELFTH_START_DATE through
    OLDER_START_DATE meetings (the 12th council term); they read one
    rotating window of TWELFTH_PER_RUN meetings chosen the same way,
    reported as "TPE oral 12th term". With
    general=True too, the all-terms GENERAL_OLDER_LIST_URL is walked
    the same way for 大會 meetings; the OLDER_START_DATE through
    START_DATE ones read one rotating window of GENERAL_OLDER_PER_RUN
    meetings, reported as "TPE oral general older term", and with
    twelfth_term the TWELFTH_START_DATE through OLDER_START_DATE ones
    read one rotating window of GENERAL_TWELFTH_PER_RUN meetings,
    reported as "TPE oral general 12th term". With committee=True, the
    same 警政衛生 list rows dated on or after START_DATE whose name
    holds 警政衛生 — or matches the observed prefix-less
    專案小組調查<yymmdd>-N pattern — but neither 質詢 nor 考察
    (部門工作報告, 專案報告, 分組審查 and 專案小組調查 committee
    meetings, stored under the 警政衛生委員會 label; a name without
    警政衛生 gains it as a prefix first) additionally read the
    COMMITTEE_NEWEST meetings plus one
    rotating window of COMMITTEE_ROTATION older meetings chosen the
    same way, reported as "TPE oral committee transcripts read";
    records whose external_id an earlier walk already produced in the
    same run are skipped. With older_terms, twelfth_term and `today`
    as well, the rows the all-terms list already read also yield
    committee meetings dated from TWELFTH_START_DATE (2014-12-25) up
    to START_DATE; they read one rotating window of
    OLDER_COMMITTEE_PER_RUN meetings chosen the same way, reported as
    "TPE oral older committee", with the same external_id skip rule. A
    failed detail page, PDF or unreadable PDF warns and skips only
    that one; RobotsDisallowed is re-raised.
    Records hold only <=120-char excerpts and the official PDF link;
    PDF text lives only in memory or the temporary file. Each re-read
    part withdraws its stored rows the new parse no longer produces
    through stale_document_ids; a parse that lost more than half the
    part's stored rows is not trusted and withdraws nothing, and a
    meeting with any failed part withdraws nothing because a missing
    part can hide the police speaker introduction.
    """

    LIST_PAGES = 8
    NEWEST = 6
    ROTATION = 20
    GENERAL_NEWEST = 2
    GENERAL_ROTATION = 10
    OLDER_PER_RUN = 10
    GENERAL_OLDER_PER_RUN = 5
    TWELFTH_PER_RUN = 10
    GENERAL_TWELFTH_PER_RUN = 5
    # The all-terms 警政衛生 list holds ~1,060 rows (11 pages at
    # PageSize=100); the walk ends when a page's rows were all seen on
    # the default list or the list runs out, so the cap only bounds a
    # changed or re-sorted list.
    OLDER_LIST_PAGES = 20
    # The all-terms 大會 list holds 1,785 rows (18 pages at
    # PageSize=100; 2027-01-01 probe).
    GENERAL_OLDER_LIST_PAGES = 28
    # Committee probe 2027-01-02 (11 read-only requests through the
    # Taiwan bridge): the 14th-term 警政衛生 list holds 235 rows, 101
    # without 質詢 in the name — patterns 警政衛生部門工作報告<yymmdd>,
    # 警政衛生專案報告<yymmdd>, 警政衛生分組審查<yymmdd> and
    # 專案小組調查<yymmdd>-N (the last carries no 警政衛生 in the name;
    # selected too, its meeting name gains a 警政衛生 prefix so the
    # stored label is still 警政衛生委員會). All 4 sampled PDFs
    # (第14屆第08/06/04/02次定期大會) have a text layer and no 質詢日期
    # line, so the list-row date is used; 2 produced council Q&A
    # records (5 and 22), the other 2 no police speaker.
    COMMITTEE_NEWEST = 2
    COMMITTEE_ROTATION = 8
    OLDER_COMMITTEE_PER_RUN = 6
    PAGE_MAX_BYTES = 4 * 1024 * 1024
    PDF_MAX_BYTES = 20 * 1024 * 1024

    def __init__(self, source, *, session=None, today=None,
                 stored_outcomes=None, general=False, older_terms=False,
                 twelfth_term=False, committee=False):
        super().__init__(source, session=session)
        if today is not None and type(today) is not date:
            raise ValueError("today must be a date")
        if not isinstance(general, bool):
            raise ValueError("general must be a bool")
        if not isinstance(older_terms, bool):
            raise ValueError("older_terms must be a bool")
        if not isinstance(twelfth_term, bool):
            raise ValueError("twelfth_term must be a bool")
        if not isinstance(committee, bool):
            raise ValueError("committee must be a bool")
        self.general = general
        self.older_terms = older_terms
        self.twelfth_term = twelfth_term
        self.committee = committee
        self.today = today
        self.stored_outcomes = ([] if stored_outcomes is None
                                else list(stored_outcomes))
        self.retracted_ids = []

    def _read(self, url):
        response = self.response(url, max_bytes=self.PAGE_MAX_BYTES)
        try:
            return response.content.decode("utf-8-sig", errors="replace")
        finally:
            response.close()

    def _pdf_text(self, url):
        with tempfile.TemporaryFile() as handle:
            response = self.response(url, max_bytes=self.PDF_MAX_BYTES,
                                     output_file=handle)
            try:
                handle.flush()
            finally:
                response.close()
            handle.seek(0)
            return "\n".join(pdf_pages(handle))

    def _meeting_parts(self, meeting):
        """(links, parts, ok): parts are the successfully read PDFs; ok is
        False when any detail page or PDF of the meeting failed."""
        ok = True
        links = []
        seen = set()
        for detail_url in meeting["detail_urls"]:
            try:
                page = self._read(detail_url)
            except http_fetch.RobotsDisallowed:
                raise
            except (requests.RequestException, ValueError) as error:
                self.warnings.append(
                    "TPE oral detail fetch failed: " + detail_url
                    + " (" + type(error).__name__ + ")")
                ok = False
                continue
            for link in list_pdf_links(page):
                if link["url"] in seen:
                    continue
                seen.add(link["url"])
                links.append(link)
        parts = []
        for link in links:
            try:
                text = self._pdf_text(link["url"])
            except http_fetch.RobotsDisallowed:
                raise
            except (requests.RequestException, ValueError) as error:
                self.warnings.append(
                    "TPE oral PDF fetch failed: " + link["url"]
                    + " (" + type(error).__name__ + ")")
                ok = False
                continue
            parts.append({"url": link["url"], "key": link["key"],
                          "text": text})
        return links, parts, ok

    def _list_rows(self, list_url, warn_prefix, first_raises, seen,
                   floor=START_DATE, pages=None):
        """Walk PageSize=100 list pages. seen collects every
        FileGrpKindSN met so a later list skips duplicates. A page whose
        dated rows are all older than floor (a descending list) ends
        the walk; a page parsing to no rows ends it only when it holds
        no MeetingMinutesDetail link — rows of terms before the 13th
        can carry 16-hex SNs, which list_meetings now parses, and a
        page holding detail links but no parsed rows is still walked
        past."""
        rows = []
        for page in range(1, (pages or self.LIST_PAGES) + 1):
            try:
                page_html = self._read(list_url + "&page=" + str(page)
                                       + "&PageSize=100")
            except http_fetch.RobotsDisallowed:
                raise
            except (requests.RequestException, ValueError) as error:
                if page == 1 and first_raises:
                    raise
                self.warnings.append(
                    warn_prefix + str(page) + " fetch failed: "
                    + type(error).__name__)
                break
            page_rows = list_meetings(page_html)
            if not page_rows:
                if _DETAIL_LINK_RE.search(page_html):
                    continue
                break
            fresh = [row for row in page_rows
                     if row["sn"].lower() not in seen]
            for row in fresh:
                seen.add(row["sn"].lower())
            rows.extend(fresh)
            if not fresh:
                break
            dated = [row for row in page_rows if row["date"]]
            if floor and dated and all(row["date"] < floor
                                       for row in dated):
                break
        return rows

    def _meetings(self, rows, wanted, floor=START_DATE):
        """Rows dated on or after floor whose name passes wanted()
        grouped by (date, session, name), newest first."""
        meetings = []
        grouped = {}
        for row in rows:
            if (not row["date"] or row["date"] < floor
                    or not wanted(row["name"])):
                continue
            group = (row["date"], row["session"], row["name"])
            meeting = grouped.get(group)
            if meeting is None:
                meeting = grouped[group] = {
                    "date": row["date"], "session": row["session"],
                    "name": row["name"], "detail_urls": []}
                meetings.append(meeting)
            meeting["detail_urls"].append(row["detail_url"])
        meetings.sort(key=lambda item: (item["date"], item["name"]),
                      reverse=True)
        return meetings

    def _committee_meetings(self, rows, floor):
        """Rows dated on or after floor passing the committee name test
        (name holds 警政衛生 or 專案小組調查, and neither 質詢 nor 考察)
        grouped into meetings; a meeting name without 警政衛生 gains it
        as a prefix so the stored label stays 警政衛生委員會."""
        meetings = self._meetings(
            rows, lambda name: (("警政衛生" in name
                                 or "專案小組調查" in name)
                                and "質詢" not in name
                                and "考察" not in name),
            floor)
        for meeting in meetings:
            if "警政衛生" not in meeting["name"]:
                meeting["name"] = "警政衛生" + meeting["name"]
        return meetings

    def _chosen(self, meetings, newest, rotation):
        chosen = meetings[:newest]
        if self.today is not None:
            older = meetings[newest:]
            if older:
                windows = -(-len(older) // rotation)
                index = self.today.toordinal() % windows
                chosen = chosen + older[index * rotation:
                                        (index + 1) * rotation]
        return chosen

    def _read_meetings(self, chosen):
        """Read each chosen meeting's parts: (records, parts read,
        pdf links seen). base_records counts councilor turns."""
        records = []
        read = 0
        chosen_pdfs = 0
        for meeting in chosen:
            links, parts, ok = self._meeting_parts(meeting)
            chosen_pdfs += len(links)
            read += len(parts)
            found = oral_qa_records(meeting, parts)
            names = police_speaker_names(
                [prepared_text(part["text"]) for part in parts])
            for part in parts:
                for turn in oral_turns(prepared_text(part["text"]), names):
                    if turn["key"][0] == "councilor":
                        self.base_records += 1
            if ok:
                for part in parts:
                    prefix = "tpe-oral:" + part["key"] + ":"
                    ids = [record["external_id"] for record in found
                           if record["external_id"].startswith(prefix)]
                    stale = stale_document_ids(
                        self.stored_outcomes, prefix, ids)
                    if stale is None:
                        self.warnings.append(
                            "TPE oral re-read kept stored rows: "
                            + str(len(ids)) + " found for " + part["url"])
                    else:
                        for external_id in stale:
                            if external_id not in self.retracted_ids:
                                self.retracted_ids.append(external_id)
            records.extend(found)
        return records, read, chosen_pdfs

    def fetch(self, source, cursor):
        if cursor is not None:
            raise ValueError("TPE oral transcripts have no resume cursor")
        self.warnings = []
        self.retracted_ids = []
        self.base_records = 0
        seen = set()
        floor = OLDER_START_DATE if self.older_terms else START_DATE
        rows = self._list_rows(LIST_URL, "TPE oral list page ", True,
                               seen, floor)
        if self.older_terms and self.today is not None:
            rows += self._list_rows(
                OLDER_LIST_URL, "TPE oral older list page ", False, seen,
                floor=None, pages=self.OLDER_LIST_PAGES)
        meetings = self._meetings(
            rows, lambda name: "警政衛生" in name and "質詢" in name,
            floor)
        current = [meeting for meeting in meetings
                   if meeting["date"] >= START_DATE]
        older = [meeting for meeting in meetings
                 if meeting["date"] < START_DATE]
        records, read, chosen_pdfs = self._read_meetings(
            self._chosen(current, self.NEWEST, self.ROTATION))
        older_read = False
        if self.older_terms and self.today is not None and older:
            windows = -(-len(older) // self.OLDER_PER_RUN)
            index = self.today.toordinal() % windows
            found, oread, opdfs = self._read_meetings(
                older[index * self.OLDER_PER_RUN:
                      (index + 1) * self.OLDER_PER_RUN])
            records += found
            read += oread
            chosen_pdfs += opdfs
            older_read = True
        self.warnings.append(
            "TPE oral transcripts read: {} of {}; police Q&A: {}".format(
                read, chosen_pdfs, len(records)))
        if older_read:
            self.warnings.append(
                "TPE oral older term: window {} of {}; "
                "police Q&A: {}".format(index, windows, len(found)))
        if (self.twelfth_term and self.older_terms
                and self.today is not None):
            twelfth = [meeting for meeting in self._meetings(
                rows,
                lambda name: "警政衛生" in name and "質詢" in name,
                TWELFTH_START_DATE)
                if meeting["date"] < OLDER_START_DATE]
            if twelfth:
                twelfth_windows = -(-len(twelfth)
                                    // self.TWELFTH_PER_RUN)
                twelfth_index = (self.today.toordinal()
                                 % twelfth_windows)
                found12, _, _ = self._read_meetings(
                    twelfth[twelfth_index * self.TWELFTH_PER_RUN:
                            (twelfth_index + 1) * self.TWELFTH_PER_RUN])
                records += found12
                self.warnings.append(
                    "TPE oral 12th term: window {} of {}; "
                    "police Q&A: {}".format(twelfth_index,
                                            twelfth_windows,
                                            len(found12)))
        if self.committee:
            committee_meetings = self._committee_meetings(
                rows, START_DATE)
            chosen = self._chosen(committee_meetings,
                                  self.COMMITTEE_NEWEST,
                                  self.COMMITTEE_ROTATION)
            if chosen:
                found, cread, cchosen_pdfs = self._read_meetings(chosen)
                seen_ids = {record["external_id"] for record in records}
                for record in found:
                    if record["external_id"] in seen_ids:
                        continue
                    seen_ids.add(record["external_id"])
                    records.append(record)
                self.warnings.append(
                    "TPE oral committee transcripts read: "
                    "{} of {}; police Q&A: {}".format(
                        cread, cchosen_pdfs, len(found)))
        if (self.committee and self.older_terms and self.twelfth_term
                and self.today is not None):
            older_committee = [
                meeting for meeting in self._committee_meetings(
                    rows, TWELFTH_START_DATE)
                if meeting["date"] < START_DATE]
            if older_committee:
                windows = -(-len(older_committee)
                            // self.OLDER_COMMITTEE_PER_RUN)
                index = self.today.toordinal() % windows
                found, _, _ = self._read_meetings(
                    older_committee[
                        index * self.OLDER_COMMITTEE_PER_RUN:
                        (index + 1) * self.OLDER_COMMITTEE_PER_RUN])
                seen_ids = {record["external_id"] for record in records}
                for record in found:
                    if record["external_id"] in seen_ids:
                        continue
                    seen_ids.add(record["external_id"])
                    records.append(record)
                self.warnings.append(
                    "TPE oral older committee: window {} of {}; "
                    "police Q&A: {}".format(index, windows, len(found)))
        if self.general:
            general_rows = self._list_rows(
                GENERAL_LIST_URL, "TPE oral general list page ",
                False, seen)
            general_older = (self.older_terms
                             and self.today is not None)
            if general_older:
                general_rows += self._list_rows(
                    GENERAL_OLDER_LIST_URL,
                    "TPE oral general older list page ", False, seen,
                    floor=None, pages=self.GENERAL_OLDER_LIST_PAGES)
            general_meetings = self._meetings(
                general_rows,
                lambda name: "質詢" in name and "警政衛生" not in name,
                floor=(OLDER_START_DATE if general_older
                       else START_DATE))
            general_current = [meeting for meeting in general_meetings
                               if meeting["date"] >= START_DATE]
            general_older_meetings = [meeting
                                      for meeting in general_meetings
                                      if meeting["date"] < START_DATE]
            found, read, chosen_pdfs = self._read_meetings(
                self._chosen(general_current, self.GENERAL_NEWEST,
                             self.GENERAL_ROTATION))
            self.warnings.append(
                "TPE oral general transcripts read: "
                "{} of {}; police Q&A: {}".format(
                    read, chosen_pdfs, len(found)))
            records.extend(found)
            if general_older_meetings:
                windows = -(-len(general_older_meetings)
                            // self.GENERAL_OLDER_PER_RUN)
                index = self.today.toordinal() % windows
                older_found, _, _ = self._read_meetings(
                    general_older_meetings[
                        index * self.GENERAL_OLDER_PER_RUN:
                        (index + 1) * self.GENERAL_OLDER_PER_RUN])
                records.extend(older_found)
                self.warnings.append(
                    "TPE oral general older term: window {} of {}; "
                    "police Q&A: {}".format(index, windows,
                                            len(older_found)))
            if self.twelfth_term and general_older:
                general_twelfth = [
                    meeting for meeting in self._meetings(
                        general_rows,
                        lambda name: ("質詢" in name
                                      and "警政衛生" not in name),
                        TWELFTH_START_DATE)
                    if meeting["date"] < OLDER_START_DATE]
                if general_twelfth:
                    twelfth_windows = -(-len(general_twelfth)
                                        // self.GENERAL_TWELFTH_PER_RUN)
                    twelfth_index = (self.today.toordinal()
                                     % twelfth_windows)
                    found12, _, _ = self._read_meetings(
                        general_twelfth[
                            twelfth_index * self.GENERAL_TWELFTH_PER_RUN:
                            (twelfth_index + 1)
                            * self.GENERAL_TWELFTH_PER_RUN])
                    records.extend(found12)
                    self.warnings.append(
                        "TPE oral general 12th term: window {} of {}; "
                        "police Q&A: {}".format(twelfth_index,
                                                twelfth_windows,
                                                len(found12)))
        return records, None
