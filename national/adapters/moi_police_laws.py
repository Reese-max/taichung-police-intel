"""glrs.moi.gov.tw 警政分類法規清單 → police_law records holding only title, date, law type and official link; law content pages are never opened and law text is never stored.

Each run reads the 內政部主管法規共用系統「警政」category list pages
(10 rows each of 序號, ROC date, title and 法規類別) and stops early on
a short page or a page with no new laws; LawContent.aspx pages are never
opened and law text is never stored.
"""
import html
import re
from urllib.parse import parse_qs, urljoin, urlsplit

import requests

from national.npa_law_orders import _search_date
from national.npa_news import ANCHOR_RE, TAG_RE, _anchor_attrs
from .http import HttpAdapter

MOI_LAW_SOURCE_ID = "N-MOI-POLICE-LAW"
MOI_LAW_LIST_URL = "https://glrs.moi.gov.tw/LawCategoryContentList.aspx?CategoryID=10"
MOI_LAW_PAGE_SIZE = 10
MOI_LAW_CONTENT_URL = "https://glrs.moi.gov.tw/LawContent.aspx?id="
TITLE_MAX = 120

MOI_LAW_ID_RE = re.compile(r"(?:GL|FL)\d+", re.IGNORECASE)
TR_RE = re.compile(r"<tr\b[^>]*>(.*?)</tr\s*>", re.IGNORECASE | re.DOTALL)
TD_RE = re.compile(r"<td\b[^>]*>(.*?)</td\s*>", re.IGNORECASE | re.DOTALL)
TOTAL_RE = re.compile(r"共\s*([0-9][0-9,]*)\s*筆")


def moi_law_id(url):
    """Return the uppercased id of an official law-content URL.

    Returns None unless url is a str on https://glrs.moi.gov.tw with no
    explicit port and no user info, path /LawContent.aspx
    (case-insensitive), and a query holding exactly one id value of the
    form (GL|FL) + digits.
    """
    if not isinstance(url, str):
        return None
    try:
        parts = urlsplit(url)
        parts.port
        host = (parts.hostname or "").lower()
        query = parse_qs(parts.query, keep_blank_values=True)
    except ValueError:
        return None
    if parts.scheme != "https" or host != "glrs.moi.gov.tw":
        return None
    if ":" in parts.netloc.rsplit("@", 1)[-1]:
        return None
    if parts.username is not None or parts.password is not None:
        return None
    if parts.path.lower() != "/lawcontent.aspx":
        return None
    ids = query.get("id")
    if ids is None or len(ids) != 1 or not MOI_LAW_ID_RE.fullmatch(ids[0]):
        return None
    return ids[0].upper()


def moi_law_list_page_url(page):
    """Return the category list-page URL for a 1-based page index.

    Page 1 is MOI_LAW_LIST_URL unchanged; page >= 2 appends the site's
    own paging parameters &size=10&page=N (the parameters its 下一頁
    link carries).
    """
    if isinstance(page, bool) or not isinstance(page, int) or page < 1:
        raise ValueError("page must be an int >= 1")
    if page == 1:
        return MOI_LAW_LIST_URL
    return (MOI_LAW_LIST_URL + "&size=" + str(MOI_LAW_PAGE_SIZE)
            + "&page=" + str(page))


def _cell_text(cell_html):
    return " ".join(html.unescape(TAG_RE.sub(" ", cell_html)).split())


def list_moi_law_items(page_html):
    """List law entries on a category list-page HTML.

    Takes each table row holding a valid LawContent.aspx?id= link (the
    row's 「英」 EngLawList link is ignored) and returns dicts with
    law_id, title, published (ISO date or None), category and url, in
    page order; the same id twice on one page is returned once and rows
    with an empty title are dropped. The ROC date is searched inside
    the same row only; a row showing 廢止 outside the title link gets
    「（已廢止）」 appended to its category.
    """
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    items = []
    seen = {}
    for row in TR_RE.finditer(page_html):
        row_html = row.group(1)
        law_id = None
        title = ""
        anchor_end = None
        for anchor in ANCHOR_RE.finditer(row_html):
            attrs = _anchor_attrs(anchor.group(1))
            href = attrs.get("href")
            if href is None:
                continue
            candidate = moi_law_id(
                urljoin(MOI_LAW_LIST_URL, html.unescape(href)))
            if candidate is None:
                continue
            law_id = candidate
            title = " ".join(
                html.unescape(TAG_RE.sub("", anchor.group(2))).split()
            )[:TITLE_MAX]
            anchor_end = anchor.end()
            break
        if law_id is None:
            continue
        published = _search_date(row_html)
        cells = [_cell_text(cell) for cell in TD_RE.findall(row_html)]
        category = cells[-1] if cells and cells[-1] else None
        outside = row_html[:anchor.start()] + row_html[anchor_end:]
        if "廢止" in TAG_RE.sub(" ", outside):
            category = (category + "（已廢止）") if category else "已廢止"
        if law_id in seen:
            item = seen[law_id]
            if not item["title"] and title:
                item["title"] = title
            if item["published"] is None:
                item["published"] = published
            if item["category"] is None:
                item["category"] = category
            continue
        item = {
            "law_id": law_id,
            "title": title,
            "published": published,
            "category": category,
            "url": MOI_LAW_CONTENT_URL + law_id,
        }
        seen[law_id] = item
        items.append(item)
    return [item for item in items if item["title"]]


def moi_law_total(page_html):
    """Return the integer in 「共 249 筆」 (spaces and commas allowed)."""
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    match = TOTAL_RE.search(TAG_RE.sub(" ", page_html))
    if match is None:
        return None
    return int(match.group(1).replace(",", ""))


def moi_law_record(item):
    """Turn one parsed list item into a police_law record.

    Returns the normalize()-shaped record dict, or None when the item
    URL is not an official LawContent.aspx link on glrs.moi.gov.tw.
    Never carries law text.
    """
    if not isinstance(item, dict):
        raise ValueError("item must be a dict")
    title = item.get("title")
    if not isinstance(title, str) or not title.strip():
        raise ValueError("item title must be a non-blank str")
    published = item.get("published")
    if published is not None and not isinstance(published, str):
        raise ValueError("item published must be a str or None")
    category = item.get("category")
    if category is not None and not isinstance(category, str):
        raise ValueError("item category must be a str or None")
    law_id = moi_law_id(item.get("url"))
    if law_id is None:
        return None
    case_number = "內政部主管法規（警政）"
    if category:
        case_number += "・" + category
    return {
        "kind": "police_law",
        "external_id": "moi-police-law:" + law_id,
        "title": title.strip()[:TITLE_MAX],
        "case_number": case_number,
        "event_date": published,
        "official_url": MOI_LAW_CONTENT_URL + law_id,
    }


class MoiPoliceLawsAdapter(HttpAdapter):
    """Reads the glrs.moi.gov.tw 警政 category list pages.

    Each run reads up to MAX_PAGES (40) list pages of 10 entries each,
    stopping early on a short page or a page with no new entries;
    LawContent.aspx pages are never opened. Each listed law becomes a
    police_law record holding the title, the date, the law type and the
    official link.
    """

    REQUEST_PATHS = {"/LawCategoryContentList.aspx"}
    PAGE_MAX_BYTES = 4 * 1024 * 1024
    MAX_PAGES = 40

    def fetch(self, source, cursor):
        if cursor is not None:
            raise ValueError("MOI police laws have no resume cursor")
        self.warnings = []
        seen = set()
        records = []
        total = None
        for page in range(1, self.MAX_PAGES + 1):
            url = moi_law_list_page_url(page)
            if page == 1:
                response = self.response(url, max_bytes=self.PAGE_MAX_BYTES)
            else:
                try:
                    response = self.response(url, max_bytes=self.PAGE_MAX_BYTES)
                except requests.RequestException as error:
                    self.warnings.append(
                        f"MOI police-law list page {page} could not be read: "
                        f"{type(error).__name__}")
                    break
            try:
                page_html = response.content.decode("utf-8-sig")
            finally:
                response.close()
            if page == 1:
                total = moi_law_total(page_html)
            items = list_moi_law_items(page_html)
            if not items:
                if page == 1:
                    self.warnings.append(
                        "MOI police-law list page listed no laws")
                break
            added = 0
            for item in items:
                record = moi_law_record(item)
                if record is None or record["external_id"] in seen:
                    continue
                seen.add(record["external_id"])
                records.append(record)
                added += 1
            if added == 0 or len(items) < MOI_LAW_PAGE_SIZE:
                break
        if total is not None and len(records) < total:
            self.warnings.append(
                f"MOI police-law list announced {total} entries but only "
                f"{len(records)} records were read")
        return records, None


def moi_law_source():
    """Return the code-defined registry row for the MOI police-law source.

    A new dict is built on every call so a caller mutating the result
    never affects the next call.
    """
    return {
        "national_source_id": MOI_LAW_SOURCE_ID,
        "provider": "內政部",
        "official_authority": "內政部",
        "tier": "REFERENCE",
        "status": "IMPLEMENTED_HTML",
        "transport": "HTTPS_HTML",
        "endpoints": [MOI_LAW_LIST_URL],
        "allowed_hosts": ["https://glrs.moi.gov.tw"],
        "official_url_hosts": ["https://glrs.moi.gov.tw"],
        "robots": {"status": "NO_ROBOTS_RESOURCE", "failure_disallow_prefixes": ["/"],
                   "url": "https://glrs.moi.gov.tw/robots.txt", "observed_at": "2026-12-10",
                   "http_status": 404,
                   "observed_text": "HTTP 404 text/html IIS error page (Big5, "
                                    "title「404 - 找不到檔案或目錄」), no robots directives"},
        "min_request_interval_seconds": 2,
        "license": "官方頁面未載明；僅存標題、日期、法規類別與官方連結",
        "license_source_url": None,
        "rights_class": "METADATA_ONLY",
        "public_fields": ["title", "case_number", "event_date", "jurisdiction",
                          "authority", "official_url", "license"],
        "required_secret": None,
        "scope": {"jurisdiction": "全國", "refresh_days": 1},
        "capacity_estimate_mb": None,
        "verified_at": "2026-12-10",
        "notes": ["Defined in code (no registry row): reads the 內政部主管法規"
                  "共用系統 警政 category list (249 entries on 25 pages of 10) "
                  "and stores each law's title, date, 法規類別 and official "
                  "link only; LawContent.aspx pages are never opened "
                  "(POLICE_KNOWLEDGE_SOURCES.md probe, 2026-12-10)."],
        # The site only answered from xisx-pc (2026-12-10 probe).
        "runner": "xisx-pc",
        "documented_open_api": False,
    }
