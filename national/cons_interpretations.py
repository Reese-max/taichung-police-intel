"""Parse the cons.judicial.gov.tw 大法官解釋 list page.

Pure parser: interpretation_id() validates an official interpretation
page URL, list_interpretation_items() extracts 字號 case numbers,
公布 dates and 案由 titles from the <ul class="tcont"> list-page
blocks, and interpretation_record() maps one parsed item to a
national record. Never fetches or stores page bodies; records hold
only the 字號, the date, the 案由 title and the official link —
never the interpretation full text (copyright rule).
"""
import re
from urllib.parse import parse_qs, urlsplit

from national.cons_judgments import ID_RE, list_court_items

CONS_BASE = "https://cons.judicial.gov.tw"
INTERPRETATION_LIST_URL = CONS_BASE + "/judcurrent.aspx?fid=2195"
INTERPRETATION_PAGE_SIZE = 20
TITLE_MAX = 120

CASE_NUMBER_RE = re.compile(r"^釋字第\d{1,4}號$")
CASE_NUMBER_PREFIX_RE = re.compile(r"釋字第\d{1,4}號")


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
    """List interpretation entries on a 解釋 list-page HTML; see list_court_items()."""
    return list_court_items(
        page_html, list_url=INTERPRETATION_LIST_URL, item_id=interpretation_id,
        item_url=interpretation_url, number_re=CASE_NUMBER_PREFIX_RE)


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
