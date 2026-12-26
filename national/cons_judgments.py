"""Parse the cons.judicial.gov.tw 憲法法庭裁判 list page.

Pure parser: judgment_id() validates an official judgment page URL,
list_judgment_items() extracts 字號 case numbers, decision dates and
案由 titles from the list-page HTML, and judgment_record() maps one
parsed item to a national record. Never fetches or stores page
bodies; records hold only the 字號, the date, the 案由 title and the
official link — never judgment full text (copyright rule).
"""
import datetime
import html
import re
from urllib.parse import parse_qs, urljoin, urlsplit

from national.npa_news import ANCHOR_RE, _anchor_attrs

CONS_BASE = "https://cons.judicial.gov.tw"
JUDGMENT_LIST_URL = CONS_BASE + "/judcurrentNew1.aspx?fid=38"
JUDGMENT_PAGE_SIZE = 20
TITLE_MAX = 120

CASE_NUMBER_RE = re.compile(r"^\d{2,3}年憲判字第\d+號$")
CASE_NUMBER_PREFIX_RE = re.compile(r"\d{2,3}年憲判字第\d+號")
DATE_RE = re.compile(r"^(\d{2,4})[-/.](\d{1,2})[-/.](\d{1,2})$")
ID_RE = re.compile(r"[1-9]\d{0,9}")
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
# Each cell is its column name, then the value: <span>判決日期</span><div>…</div>.
CELL_LABEL_RE = re.compile(
    r"^\s*<span\b[^>]*>[^<]*</span\s*>(?=\s*<div\b)", re.IGNORECASE)


def judgment_id(url):
    """Return the id string of an official judgment page URL.

    Returns None unless url is a str on https://cons.judicial.gov.tw
    with no explicit port, path /docdata.aspx (case-insensitive), and
    a query holding fid ["38"] plus exactly one id of one to ten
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
    if query.get("fid") != ["38"]:
        return None
    ids = query.get("id")
    if ids is None or len(ids) != 1 or not ID_RE.fullmatch(ids[0]):
        return None
    return ids[0]


def judgment_url(judgment_id):
    return CONS_BASE + "/docdata.aspx?fid=38&id=" + judgment_id


def judgment_list_page_url(page):
    """Return the 判決 list-page URL for a 0-based page index.

    page 0 is JUDGMENT_LIST_URL unchanged; page >= 1 uses the site's
    1-based &page=N&tab=1 paging parameters, so page 1 is &page=2.
    """
    if isinstance(page, bool) or not isinstance(page, int) or page < 0:
        raise ValueError("page must be an int >= 0")
    if page == 0:
        return JUDGMENT_LIST_URL
    return (CONS_BASE + "/judcurrentNew1.aspx?fid=38&page="
            + str(page + 1) + "&tab=1")


def _cell_date(text):
    """Return an ISO date for a date-only cell text, else None.

    A year below 1000 is a ROC year and gets +1911; an impossible
    date such as month 13 returns None.
    """
    match = DATE_RE.fullmatch(text.strip())
    if match is None:
        return None
    year = int(match.group(1))
    if year < 1000:
        year += 1911
    try:
        return datetime.date(
            year, int(match.group(2)), int(match.group(3))
        ).isoformat()
    except ValueError:
        return None


def _cell_text(cell_html):
    text = re.sub(r"<[^>]*>", " ", CELL_LABEL_RE.sub("", cell_html))
    return " ".join(html.unescape(text).split())


def list_court_items(page_html, *, list_url, item_id, item_url, number_re):
    """List the entries of a cons.judicial.gov.tw 判決 or 解釋 list page.

    Splits the page into <ul> blocks whose class holds the token
    tcont. In each block the first anchor item_id() accepts wins;
    blocks without one, or without a cell starting with a number_re
    字號 (whitespace ignored), are skipped. decided is the first cell
    that parses as a date (None when none does); title is the 【案由】
    bracket text inside the 字號 cell when non-empty, else the first
    non-empty cell that is neither the 字號 cell nor a date-shaped
    cell, falling back to the case number. Deduplicates by id, the
    first block in page order winning. Returns dicts with id,
    case_number, title, decided (ISO date or None) and url.
    """
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    items = []
    seen = set()
    for block_match in BLOCK_RE.finditer(page_html):
        block = block_match.group(1)
        found = None
        for anchor in ANCHOR_RE.finditer(block):
            href = _anchor_attrs(anchor.group(1)).get("href")
            if href is None:
                continue
            found = item_id(
                urljoin(list_url, html.unescape(href))
            )
            if found is not None:
                break
        if found is None or found in seen:
            continue
        seen.add(found)
        cells = [_cell_text(m.group(1)) for m in CELL_RE.finditer(block)]
        case_number = None
        case_index = None
        bracket_title = None
        for i, text in enumerate(cells):
            compact = "".join(text.split())
            match = number_re.match(compact)
            if match is None:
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
                "id": found,
                "case_number": case_number,
                "title": title[:TITLE_MAX],
                "decided": decided,
                "url": item_url(found),
            }
        )
    return items


def list_judgment_items(page_html):
    """List judgment entries on a 判決 list-page HTML; see list_court_items()."""
    return list_court_items(
        page_html, list_url=JUDGMENT_LIST_URL, item_id=judgment_id,
        item_url=judgment_url, number_re=CASE_NUMBER_PREFIX_RE)


def judgment_record(item):
    """Turn one parsed list item into a constitutional_judgment record.

    Returns the normalize()-shaped record dict, or None when the item
    URL is not an official judgment link on cons.judicial.gov.tw.
    Never carries judgment body text.
    """
    if not isinstance(item, dict):
        raise ValueError("item must be a dict")
    case_number = item.get("case_number")
    if not isinstance(case_number, str) or not CASE_NUMBER_RE.fullmatch(
        case_number
    ):
        raise ValueError("item case_number must be a 憲判字 字號 str")
    title = item.get("title")
    if not isinstance(title, str) or not title.strip():
        raise ValueError("item title must be a non-blank str")
    decided = item.get("decided")
    if decided is not None and not isinstance(decided, str):
        raise ValueError("item decided must be a str or None")
    jid = judgment_id(item.get("url"))
    if jid is None:
        return None
    return {
        "kind": "constitutional_judgment",
        "external_id": "cons-judgment:" + jid,
        "title": title.strip()[:TITLE_MAX],
        "case_number": case_number,
        "event_date": decided,
        "official_url": judgment_url(jid),
    }
