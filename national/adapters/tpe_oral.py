"""Taipei 警政衛生部門質詢 oral transcripts: read 速記錄 PDFs and emit council_qa records."""
from datetime import date
import tempfile

import requests

from intel_v2 import http_fetch
from national.qa_shared import stale_document_ids
from national.tpe_oral import (FILE_BASE, START_DATE, TCC_BASE,
                               list_meetings, list_pdf_links, oral_qa_records,
                               oral_turns, police_speaker_names, prepared_text)
from .http import HttpAdapter
from .tpe_dq_catalog import catalog_source
from .tnn_qa import pdf_pages

ORAL_SOURCE_ID = "N-COUNCIL-TPE-ORAL"
LIST_URL = (TCC_BASE + "/MeetingMinutes.aspx?n=13535&kind=3"
            "&subkind=110FE92DEFB72F7D213EAB3EB667F990ADE9EF74C96805C4")


def oral_source(tpe_source):
    if not isinstance(tpe_source, dict) or tpe_source.get("national_source_id") != "N-COUNCIL-TPE":
        raise ValueError("oral_source expects the N-COUNCIL-TPE registry row")
    result = catalog_source(tpe_source)
    result["national_source_id"] = ORAL_SOURCE_ID
    result["endpoints"] = [LIST_URL]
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
                       "警政衛生部門質詢 速記錄 list rows link to detail pages "
                       "whose obasfront.tcc.gov.tw transcript PDFs become "
                       "council_qa records holding only <=120-char "
                       "question/answer excerpts and the official PDF link; "
                       "PDF text is parsed in memory/temp file and never "
                       "stored."]
    return result


class TpeOralAdapter(HttpAdapter):
    """Reads Taipei 警政衛生部門質詢 transcript PDFs (MeetingMinutesDetail).

    The list walk reads PageSize=100 list pages (at most LIST_PAGES) and
    stops on an empty page, a page with no new FileGrpKindSN, or a page
    where every dated row is older than START_DATE; page 1 failing raises,
    a later page failing warns and stops. Rows whose name contains both
    警政衛生 and 質詢 and whose date is on or after START_DATE group by
    (date, session, name) into meetings; each detail page's DownloadFile
    .pdf links are the meeting's parts. Every run reads the NEWEST meetings
    plus, with `today`, one rotating window of ROTATION older meetings
    chosen by today.toordinal() % number_of_windows (the last window may
    be shorter), so every meeting is reached within days. A failed detail
    page, PDF or unreadable PDF warns and skips only that one;
    RobotsDisallowed is re-raised. Records hold only <=120-char excerpts
    and the official PDF link; PDF text lives only in memory or the
    temporary file. Each re-read part withdraws its stored rows the new
    parse no longer produces through stale_document_ids; a parse that lost
    more than half the part's stored rows is not trusted and withdraws
    nothing, and a meeting with any failed part withdraws nothing because
    a missing part can hide the police speaker introduction.
    """

    LIST_PAGES = 8
    NEWEST = 6
    ROTATION = 20
    PAGE_MAX_BYTES = 4 * 1024 * 1024
    PDF_MAX_BYTES = 20 * 1024 * 1024

    def __init__(self, source, *, session=None, today=None,
                 stored_outcomes=None):
        super().__init__(source, session=session)
        if today is not None and type(today) is not date:
            raise ValueError("today must be a date")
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

    def fetch(self, source, cursor):
        if cursor is not None:
            raise ValueError("TPE oral transcripts have no resume cursor")
        self.warnings = []
        self.retracted_ids = []
        self.base_records = 0
        rows = []
        seen = set()
        for page in range(1, self.LIST_PAGES + 1):
            try:
                page_html = self._read(LIST_URL + "&page=" + str(page)
                                       + "&PageSize=100")
            except http_fetch.RobotsDisallowed:
                raise
            except (requests.RequestException, ValueError) as error:
                if page == 1:
                    raise
                self.warnings.append(
                    "TPE oral list page " + str(page) + " fetch failed: "
                    + type(error).__name__)
                break
            page_rows = list_meetings(page_html)
            if not page_rows:
                break
            fresh = [row for row in page_rows
                     if row["sn"].lower() not in seen]
            for row in fresh:
                seen.add(row["sn"].lower())
            rows.extend(fresh)
            if not fresh:
                break
            dated = [row for row in page_rows if row["date"]]
            if dated and all(row["date"] < START_DATE for row in dated):
                break
        meetings = []
        grouped = {}
        for row in rows:
            if (not row["date"] or row["date"] < START_DATE
                    or "警政衛生" not in row["name"]
                    or "質詢" not in row["name"]):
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
        chosen = meetings[: self.NEWEST]
        if self.today is not None:
            older = meetings[self.NEWEST:]
            if older:
                windows = -(-len(older) // self.ROTATION)
                index = self.today.toordinal() % windows
                chosen = chosen + older[index * self.ROTATION:
                                        (index + 1) * self.ROTATION]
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
        self.warnings.append(
            "TPE oral transcripts read: {} of {}; police Q&A: {}".format(
                read, chosen_pdfs, len(records)))
        return records, None
