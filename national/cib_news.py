"""Parse the CIB 刑事警察局「破案快訊」case news list page.

Pure parser: case_news_serno() validates an official case-news view
URL, list_case_news_items() extracts entry titles, publish dates and
official links from the list-page HTML, and case_news_record() maps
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

CIB_BASE = "https://www.cib.npa.gov.tw"
CASE_NEWS_LIST_URL = CIB_BASE + "/ch/app/news/list?module=news&id=1885"
TITLE_MAX = 120

PUBLISHED_RE = re.compile(
    r"發布日期\s*[:：]\s*(\d{2,4})[-/.](\d{1,2})[-/.](\d{1,2})"
)


def case_news_serno(url):
    """Return the lowercased serno of an official 破案快訊 view URL.

    Returns None unless url is a str on https://www.cib.npa.gov.tw with
    no explicit port, path exactly /ch/app/news/view, and a query
    holding module ["news"], id ["1885"] and exactly one UUID-shaped
    serno.
    """
    if not isinstance(url, str):
        return None
    try:
        parts = urlsplit(url)
        parts.port
        host = (parts.hostname or "").lower()
        query = parse_qs(parts.query)
    except ValueError:
        return None
    if parts.scheme + "://" + host != CIB_BASE:
        return None
    if ":" in parts.netloc.rsplit("@", 1)[-1]:
        return None
    if parts.path != "/ch/app/news/view":
        return None
    if query.get("module") != ["news"] or query.get("id") != ["1885"]:
        return None
    serno = query.get("serno")
    if serno is None or len(serno) != 1 or not SERNO_RE.fullmatch(serno[0]):
        return None
    return serno[0].lower()


def case_news_url(serno):
    return CIB_BASE + "/ch/app/news/view?module=news&id=1885&serno=" + serno


def _search_published(span):
    match = PUBLISHED_RE.search(span)
    if match is None:
        return False, None
    year = int(match.group(1))
    if year < 1000:
        year += 1911
    try:
        return True, datetime.date(
            year, int(match.group(2)), int(match.group(3))
        ).isoformat()
    except ValueError:
        return True, None


def list_case_news_items(page_html):
    """List 破案快訊 entries on a list-page HTML.

    Resolves every <a href> against CASE_NEWS_LIST_URL, keeps the
    official view links and deduplicates by serno, first occurrence in
    page order winning (a later anchor may still fill an empty title).
    The 發布日期 date is searched between each anchor and the next
    anchor with a different valid serno; the first date found for a
    serno wins, even when it fails to parse (published stays None).
    Returns dicts with serno, title, published (ISO date or None) and
    url; entries with no title are dropped.
    """
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    anchors = []
    for match in ANCHOR_RE.finditer(page_html):
        attrs = _anchor_attrs(match.group(1))
        href = attrs.get("href")
        serno = None
        if href is not None:
            serno = case_news_serno(
                urljoin(CASE_NEWS_LIST_URL, html.unescape(href))
            )
        title = _anchor_title(attrs, match.group(2))[:TITLE_MAX]
        anchors.append((match.start(), match.end(), serno, title))
    items = []
    seen = {}
    dated = set()
    for i, (_start, end, serno, title) in enumerate(anchors):
        if serno is None:
            continue
        bound = len(page_html)
        for start_j, _end_j, serno_j, _title_j in anchors[i + 1:]:
            if serno_j is not None and serno_j != serno:
                bound = start_j
                break
        found, published = _search_published(page_html[end:bound])
        if serno in seen:
            item = seen[serno]
            if not item["title"] and title:
                item["title"] = title
            if serno not in dated:
                if found:
                    item["published"] = published
                    dated.add(serno)
            continue
        if found:
            dated.add(serno)
        item = {
            "serno": serno,
            "title": title,
            "published": published,
            "url": case_news_url(serno),
        }
        seen[serno] = item
        items.append(item)
    return [item for item in items if item["title"]]


def case_news_record(item):
    """Turn one parsed list item into a cib_case_news record.

    Returns the normalize()-shaped record dict, or None when the item
    URL is not an official case-news link on www.cib.npa.gov.tw. The
    cib-news: external_id prefix keeps CIB items distinct from
    npa-news: items even when the two sites share a serno.
    """
    if not isinstance(item, dict):
        raise ValueError("item must be a dict")
    title = item.get("title")
    if not isinstance(title, str) or not title.strip():
        raise ValueError("item title must be a non-blank str")
    published = item.get("published")
    if published is not None and not isinstance(published, str):
        raise ValueError("item published must be a str or None")
    serno = case_news_serno(item.get("url"))
    if serno is None:
        return None
    return {
        "kind": "cib_case_news",
        "external_id": "cib-news:" + serno,
        "title": title.strip()[:TITLE_MAX],
        "case_number": "刑事警察局破案快訊",
        "event_date": published,
        "official_url": case_news_url(serno),
    }
