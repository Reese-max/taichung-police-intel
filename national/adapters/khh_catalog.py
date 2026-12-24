"""Kaohsiung cissearch BulletinDraft pages: emit catalog-only transcript records."""
import copy
from datetime import date
import re
from math import ceil
from urllib.parse import quote, urlsplit

from intel_v2 import http_fetch
from national.kcc_bulletin import (bulletin_draft_records, draft_page_dates,
                                  list_bulletin_drafts, list_councilor_pages,
                                  list_draft_pages)
from national.loader import normalize
from .html import Document
from .http import HttpAdapter

CATALOG_SOURCE_ID = "N-COUNCIL-KHH-CAT"
MUNICIPAL_URL = "https://cissearch.kcc.gov.tw/system/municipalquestion/default.aspx"
# The entry page defaults to the newest term, which listed nothing after the 2026-12
# changeover; the fourth term (0704) is therefore requested by name.
TERM = "0704"
FORM_PREFIX = "ctl00$ContentPlaceHolder1$"
ALLOWED_PATHS = {
    "/system/municipalquestion/default.aspx",
    "/system/municipalquestion/dealdata.aspx",
    "/system/bulletindraft/default.aspx",
}


def catalog_source(khh_source):
    if not isinstance(khh_source, dict) or khh_source.get("national_source_id") != "N-COUNCIL-KHH":
        raise ValueError("catalog_source expects the N-COUNCIL-KHH registry row")
    result = copy.deepcopy(khh_source)
    result["national_source_id"] = CATALOG_SOURCE_ID
    result["endpoints"] = [MUNICIPAL_URL]
    fields = list(result["public_fields"])
    if "proposer" not in fields:
        fields.append("proposer")
    result["public_fields"] = fields
    result["scope"] = {"jurisdiction": khh_source["scope"]["jurisdiction"], "refresh_days": 1}
    result["known_bill_count"] = None
    result["capacity_estimate_mb"] = None
    result["notes"] = ["Derived in code from N-COUNCIL-KHH: municipal-question DealData pages lead "
                       "to BulletinDraft listing pages whose 警消衛環/市政總質詢 transcript PDF "
                       "links become catalog-only council_transcript records (date, category, "
                       "official link; no PDF text)."]
    return result


class KhhCatalogAdapter(HttpAdapter):
    """Municipal-question entry -> per-councilor DealData -> BulletinDraft listings.

    The entry page is read once with its default term and once with TERM
    selected through its search form, so a newer term joins by itself as
    soon as the default page lists councilors. No councilor links after
    selecting TERM is an error: the page or its form changed.
    Whitespace in a PDF link is percent-encoded; a link the loader would
    still reject is skipped and counted in a warning.
    Fetches only the listing HTML pages; PDF files themselves are never
    downloaded. The site mixes path case, so the allowlist check lives in
    _read instead of REQUEST_PATHS. Daily runs with `today` always fetch
    the newest MAX_DRAFT_PAGES draft pages plus one rotating window of
    ROTATION_DRAFT_PAGES older pages chosen by today.toordinal(), so
    successive daily runs walk through the older sessions. Pages sharing
    a meetcode with any selected page are always fetched together, so a
    meeting's proposer list is never split across windows. When a run
    finds no records, the empty-result warning reports how many
    councilor pages and draft pages were fetched and how many draft
    pages carried FileDownload links, so the runs table shows which
    step of the chain broke.
    """

    MAX_BYTES = 4 * 1024 * 1024
    MAX_COUNCILOR_PAGES = 160  # about 65 councilors in each of the two terms
    MAX_DRAFT_PAGES = 60
    ROTATION_DRAFT_PAGES = 60

    def __init__(self, source, *, session=None, today=None):
        super().__init__(source, session=session)
        if today is not None and type(today) is not date:
            raise ValueError("today must be a date")
        self.today = today

    def _read(self, url, form=None):
        if urlsplit(url).path.lower() not in ALLOWED_PATHS:
            raise ValueError("KHH catalog path not allowed: " + url)
        post = {} if form is None else {"method": "POST", "form_body": form}
        response = self.response(url, max_bytes=self.MAX_BYTES, **post)
        try:
            return response.content.decode("utf-8-sig")
        finally:
            response.close()

    def _councilors(self):
        entry = self._read(MUNICIPAL_URL)
        form = Document(entry).form()
        if not form.get("__VIEWSTATE") or not form.get("__EVENTVALIDATION"):
            raise ValueError("KHH_POSTBACK_CHAIN_BROKEN")
        form.update({"__EVENTTARGET": FORM_PREFIX + "linkBtnSearch", "__EVENTARGUMENT": "",
                     FORM_PREFIX + "uscPeriodSessionMeeting$ddlSession": TERM})
        term = list_councilor_pages(self._read(MUNICIPAL_URL, form))
        if not term:
            raise ValueError(f"KHH catalog listed no councilors for term {TERM}")
        by_url = {c["url"]: c for c in list_councilor_pages(entry) + term}
        return list(by_url.values())[:self.MAX_COUNCILOR_PAGES]

    def _loadable(self, source, records):
        kept, rejected = [], []
        for record in records:
            try:
                normalize(source, record)
            except ValueError as error:
                if not str(error).endswith("official_url"):
                    raise
                rejected.append(record["official_url"])
            else:
                kept.append(record)
        if rejected:
            self.warnings.append(
                f"KHH catalog skipped {len(rejected)} records with an invalid official_url, "
                f"first: {ascii(rejected[0][:300])}")
        return kept

    def fetch(self, source, cursor):
        if cursor is not None:
            raise ValueError("KHH catalog has no resume cursor")
        self.warnings = []
        councilors = self._councilors()
        pages = []
        page_dates = {}
        seen = set()
        councilor_ok = 0
        for councilor in councilors:
            try:
                councilor_html = self._read(councilor["url"])
            except http_fetch.RobotsDisallowed:
                raise
            except Exception:
                self.warnings.append(
                    "KHH catalog councilor page fetch failed: "
                    + councilor["url"])
                continue
            councilor_ok += 1
            for url, date in draft_page_dates(councilor_html).items():
                if url not in page_dates:
                    page_dates[url] = date
            for page in list_draft_pages(councilor_html):
                if page["url"] in seen:
                    continue
                seen.add(page["url"])
                pages.append(page)
        ordered = sorted(pages,
                         key=lambda p: (page_dates.get(p["url"]) or "", p["meetcode"]),
                         reverse=True)
        newest = ordered[:self.MAX_DRAFT_PAGES]
        older = ordered[self.MAX_DRAFT_PAGES:]
        if self.today is None or not older:
            pages = newest
        else:
            windows = ceil(len(older) / self.ROTATION_DRAFT_PAGES)
            index = self.today.toordinal() % windows
            pages = newest + older[index * self.ROTATION_DRAFT_PAGES:
                                    (index + 1) * self.ROTATION_DRAFT_PAGES]
        selected_codes = {p["meetcode"] for p in pages}
        chosen = {p["url"] for p in pages}
        pages += [p for p in ordered
                  if p["meetcode"] in selected_codes and p["url"] not in chosen]
        if self.today is not None and older and len(pages) < len(ordered):
            self.warnings.append(
                f"KHH catalog draft page cap reached: kept {len(pages)} of "
                f"{len(ordered)} (rotation window {index + 1} of {windows})")
        drafts = []
        councilors_by_url = {}
        draft_ok = 0
        with_links = 0
        for page in pages:
            councilor = page["councilor"]
            try:
                page_html = self._read(page["url"])
            except http_fetch.RobotsDisallowed:
                raise
            except Exception:
                self.warnings.append(
                    "KHH catalog draft page fetch failed: " + page["url"])
                continue
            draft_ok += 1
            if "filedownload.ashx" in page_html.lower():
                with_links += 1
            for draft in list_bulletin_drafts(page_html):
                draft["url"] = re.sub(r"\s", lambda m: quote(m[0]), draft["url"])
                drafts.append(draft)
                if isinstance(councilor, str) and councilor.strip():
                    names = councilors_by_url.setdefault(draft["url"], [])
                    if councilor.strip() not in names:
                        names.append(councilor.strip())
        records = bulletin_draft_records(drafts)
        for record in records:
            names = councilors_by_url.get(record["official_url"])
            if names:
                record["proposer"] = "、".join(names)
        records = self._loadable(source, records)
        self.base_records = with_links
        if not records:
            self.warnings.append(
                f"KHH catalog found no 警消衛環 or 市政總質詢 BulletinDraft PDF links; "
                f"councilor pages fetched: {councilor_ok} of {len(councilors)}; "
                f"draft pages fetched: {draft_ok} of {len(pages)}; "
                f"draft pages with FileDownload links: {with_links}")
        return records, None
