"""Parse the NPA 警政署「法規命令發布」law-order list page.

Pure parser: law_order_serno() validates an official law-order view
URL, list_law_order_items() extracts entry titles, publish dates and
official links from the list-page HTML, and law_order_record() maps
one parsed item to a national record. Never fetches or stores page
bodies; records hold only the title, the date and the official link —
no full text (copyright rule).
"""
import datetime
import html
import re
from urllib.parse import parse_qs, urljoin, urlsplit

from national.npa_news import (
    ANCHOR_RE,
    SERNO_RE,
    _anchor_attrs,
    _anchor_title,
)

NPA_BASE = "https://www.npa.gov.tw"
LAW_ORDER_LIST_URL = NPA_BASE + "/ch/app/data/list?module=wg076&id=2306"
LAW_ORDER_PAGE_SIZE = 15
TITLE_MAX = 120

DATE_RE = re.compile(
    r"(?<![\w-])(\d{2,4})[-/.](\d{1,2})[-/.](\d{1,2})(?![\w-])"
)


def law_order_serno(url):
    """Return the lowercased serno of an official law-order view URL.

    Returns None unless url is a str on https://www.npa.gov.tw with no
    explicit port, path exactly /ch/app/data/view, and a query holding
    module ["wg076"], id ["2306"] and exactly one UUID-shaped serno.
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
    if parts.scheme + "://" + host != NPA_BASE:
        return None
    if ":" in parts.netloc.rsplit("@", 1)[-1]:
        return None
    if parts.path != "/ch/app/data/view":
        return None
    if query.get("module") != ["wg076"] or query.get("id") != ["2306"]:
        return None
    serno = query.get("serno")
    if serno is None or len(serno) != 1 or not SERNO_RE.fullmatch(serno[0]):
        return None
    return serno[0].lower()


def law_order_url(serno):
    return NPA_BASE + "/ch/app/data/view?module=wg076&id=2306&serno=" + serno


def law_order_list_page_url(page):
    """Return the list-page URL for a 0-based page index.

    page 0 is LAW_ORDER_LIST_URL unchanged; page >= 1 appends the
    site's 0-based paging parameters &page=N&pageSize=15.
    """
    if isinstance(page, bool) or not isinstance(page, int) or page < 0:
        raise ValueError("page must be an int >= 0")
    if page == 0:
        return LAW_ORDER_LIST_URL
    return LAW_ORDER_LIST_URL + "&page=" + str(page) + "&pageSize=" + str(LAW_ORDER_PAGE_SIZE)


def _search_date(span):
    text = html.unescape(re.sub(r"<[^>]*>", " ", span))
    match = DATE_RE.search(text)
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


def list_law_order_items(page_html):
    """List law-order entries on a list-page HTML.

    Resolves every <a href> against LAW_ORDER_LIST_URL, keeps the
    official view links and deduplicates by serno, first occurrence in
    page order winning (a later anchor may still fill an empty title or
    a None published). The publish date is the first date-like string
    found between each anchor and the next anchor with a different
    valid serno. Returns dicts with serno, title, published (ISO date
    or None) and url; entries with no title are dropped.
    """
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    anchors = []
    for match in ANCHOR_RE.finditer(page_html):
        attrs = _anchor_attrs(match.group(1))
        href = attrs.get("href")
        serno = None
        if href is not None:
            serno = law_order_serno(
                urljoin(LAW_ORDER_LIST_URL, html.unescape(href))
            )
        title = _anchor_title(attrs, match.group(2))[:TITLE_MAX]
        anchors.append((match.start(), match.end(), serno, title))
    items = []
    seen = {}
    for i, (_start, end, serno, title) in enumerate(anchors):
        if serno is None:
            continue
        bound = len(page_html)
        for start_j, _end_j, serno_j, _title_j in anchors[i + 1:]:
            if serno_j is not None and serno_j != serno:
                bound = start_j
                break
        published = _search_date(page_html[end:bound])
        if serno in seen:
            item = seen[serno]
            if not item["title"] and title:
                item["title"] = title
            if item["published"] is None:
                item["published"] = published
            continue
        item = {
            "serno": serno,
            "title": title,
            "published": published,
            "url": law_order_url(serno),
        }
        seen[serno] = item
        items.append(item)
    return [item for item in items if item["title"]]


def law_order_record(item):
    """Turn one parsed list item into a police_law_order record.

    Returns the normalize()-shaped record dict, or None when the item
    URL is not an official law-order link on www.npa.gov.tw. Never
    carries body text or attachments.
    """
    if not isinstance(item, dict):
        raise ValueError("item must be a dict")
    title = item.get("title")
    if not isinstance(title, str) or not title.strip():
        raise ValueError("item title must be a non-blank str")
    published = item.get("published")
    if published is not None and not isinstance(published, str):
        raise ValueError("item published must be a str or None")
    serno = law_order_serno(item.get("url"))
    if serno is None:
        return None
    return {
        "kind": "police_law_order",
        "external_id": "npa-law-order:" + serno,
        "title": title.strip()[:TITLE_MAX],
        "case_number": "警政署法規命令發布",
        "event_date": published,
        "official_url": law_order_url(serno),
    }
