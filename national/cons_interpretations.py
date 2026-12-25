"""Parse the cons.judicial.gov.tw 大法官解釋 list page.

Pure parser: interpretation_id() validates an official interpretation
page URL, list_interpretation_items() extracts 字號 case numbers,
公布 dates and 案由 titles from the <ul class="tcont"> list-page
blocks, and interpretation_record() maps one parsed item to a
national record. Never fetches or stores page bodies; records hold
only the 字號, the date, the 案由 title and the official link —
never the interpretation full text (copyright rule).
"""
import html
import re
from urllib.parse import parse_qs, urljoin, urlsplit

from national.cons_judgments import DATE_RE, ID_RE, _cell_date, _cell_text
from national.npa_news import ANCHOR_RE, _anchor_attrs

CONS_BASE = "https://cons.judicial.gov.tw"
INTERPRETATION_LIST_URL = CONS_BASE + "/judcurrent.aspx?fid=2195"
INTERPRETATION_PAGE_SIZE = 20
TITLE_MAX = 120

CASE_NUMBER_RE = re.compile(r"^釋字第\d{1,4}號$")
CASE_NUMBER_PREFIX_RE = re.compile(r"釋字第\d{1,4}號")
BRACKET_TITLE_RE = re.compile(r"【(.*?)】", re.DOTALL)
BLOCK_RE = re.compile(
    r"<ul\b(?=[^>]*\sclass\s*=\s*(?:"
    r"\"[^\"]*\btcont\b[^\"]*\""
    r"|'[^']*\btcont\b[^']*'"
    r"|[^\s\"'>]*\btcont\b[^\s\"'>]*"
    r"))[^>]*>(.*?)</ul\s*>",
    re.IGNORECASE | re.DOTALL,
)
CELL_RE = re.compile(r"<li\b[^>]*>(.*?)</li\s*>", re.IGNORECASE | re.DOTALL)


def interpretation_id(url):
    """Return the id string of an official interpretation page URL.

    Returns None unless url is a str on https://cons.judicial.gov.tw
    with no explicit port, path /docdata.aspx (case-insensitive), and
    a query holding fid ["100"] plus exactly one id of one to ten
    digits not starting with 0.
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
    if parts.scheme != "https" or host != "cons.judicial.gov.tw":
        return None
    if ":" in parts.netloc.rsplit("@", 1)[-1]:
        return None
    if parts.path.lower() != "/docdata.aspx":
        return None
    if query.get("fid") != ["100"]:
        return None
    ids = query.get("id")
    if ids is None or len(ids) != 1 or not ID_RE.fullmatch(ids[0]):
        return None
    return ids[0]


def interpretation_url(iid):
    return CONS_BASE + "/docdata.aspx?fid=100&id=" + iid


def interpretation_list_page_url(page):
    """Return the 解釋 list-page URL for a 0-based page index.

    page 0 is INTERPRETATION_LIST_URL unchanged; page >= 1 uses the
    site's 1-based &page=N&tab=1 paging parameters, so page 1 is
    &page=2.
    """
    if isinstance(page, bool) or not isinstance(page, int) or page < 0:
        raise ValueError("page must be an int >= 0")
    if page == 0:
        return INTERPRETATION_LIST_URL
    return (CONS_BASE + "/judcurrent.aspx?fid=2195&page="
            + str(page + 1) + "&tab=1")


def list_interpretation_items(page_html):
    """List interpretation entries on a 解釋 list-page HTML.

    Splits the page into <ul> blocks whose class holds the token
    tcont. In each block the first anchor resolving to an official
    /docdata.aspx?fid=100 link wins; blocks without one, or without
    a cell starting with the 釋字第N號 字號 (whitespace ignored),
    are skipped. decided is the first cell that parses as a date
    (None when none does); title is the 【案由】 bracket text inside
    the 字號 cell when non-empty, else the first non-empty cell that
    is neither the 字號 cell nor a date-shaped cell, falling back to
    the case number. Deduplicates by id, the first block in page
    order winning. Returns dicts with id, case_number, title,
    decided (ISO date or None) and url.
    """
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    items = []
    seen = set()
    for block_match in BLOCK_RE.finditer(page_html):
        block = block_match.group(1)
        iid = None
        for anchor in ANCHOR_RE.finditer(block):
            href = _anchor_attrs(anchor.group(1)).get("href")
            if href is None:
                continue
            iid = interpretation_id(
                urljoin(INTERPRETATION_LIST_URL, html.unescape(href))
            )
            if iid is not None:
                break
        if iid is None or iid in seen:
            continue
        seen.add(iid)
        cells = [_cell_text(m.group(1)) for m in CELL_RE.finditer(block)]
        case_number = None
        case_index = None
        bracket_title = None
        for i, text in enumerate(cells):
            compact = "".join(text.split())
            match = CASE_NUMBER_PREFIX_RE.match(compact)
            if match is None or not CASE_NUMBER_RE.fullmatch(
                match.group(0)
            ):
                continue
            case_number = match.group(0)
            case_index = i
            if BRACKET_TITLE_RE.search(compact[match.end():]) is not None:
                bracket = BRACKET_TITLE_RE.search(text)
                if bracket is not None:
                    bracket_title = bracket.group(1).strip()
            break
        if case_number is None:
            continue
        decided = None
        for text in cells:
            decided = _cell_date(text)
            if decided is not None:
                break
        title = bracket_title or None
        if title is None:
            for i, text in enumerate(cells):
                if not text or i == case_index:
                    continue
                if DATE_RE.fullmatch(text):
                    continue
                title = text
                break
        if title is None:
            title = case_number
        items.append(
            {
                "id": iid,
                "case_number": case_number,
                "title": title[:TITLE_MAX],
                "decided": decided,
                "url": interpretation_url(iid),
            }
        )
    return items


def interpretation_record(item):
    """Turn one parsed list item into a constitutional_interpretation
    record.

    Returns the normalize()-shaped record dict, or None when the item
    URL is not an official interpretation link on
    cons.judicial.gov.tw. Never carries interpretation body text.
    """
    if not isinstance(item, dict):
        raise ValueError("item must be a dict")
    case_number = item.get("case_number")
    if not isinstance(case_number, str) or not CASE_NUMBER_RE.fullmatch(
        case_number
    ):
        raise ValueError("item case_number must be a 釋字第 字號 str")
    title = item.get("title")
    if not isinstance(title, str) or not title.strip():
        raise ValueError("item title must be a non-blank str")
    decided = item.get("decided")
    if decided is not None and not isinstance(decided, str):
        raise ValueError("item decided must be a str or None")
    iid = interpretation_id(item.get("url"))
    if iid is None:
        return None
    return {
        "kind": "constitutional_interpretation",
        "external_id": "cons-interpretation:" + iid,
        "title": title.strip()[:TITLE_MAX],
        "case_number": case_number,
        "event_date": decided,
        "official_url": interpretation_url(iid),
    }
