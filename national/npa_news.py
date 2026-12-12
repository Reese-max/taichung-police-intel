"""Parse the NPA 警政署「各警察機關新聞發布」press release list page.

Pure parser: news_serno() validates an official press-release view URL,
list_news_items() extracts entry titles, update dates and official links
from the list-page HTML, and news_record() maps one parsed item to a
national record. Never fetches or stores page bodies; records hold only
the title, the date and the official link — no full text (copyright rule).
"""
import datetime
import html
import re
from urllib.parse import parse_qs, urljoin, urlsplit

NPA_BASE = "https://www.npa.gov.tw"
NEWS_LIST_URL = NPA_BASE + "/ch/app/news/list?module=news&id=2139"
NEWS_PAGE_SIZE = 15
TITLE_MAX = 120

SERNO_RE = re.compile(
    r"^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-"
    r"[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$"
)
ANCHOR_RE = re.compile(
    r"<a\b((?:[^>\"']|\"[^\"]*\"|'[^']*')*)>(.*?)</a\s*>",
    re.IGNORECASE | re.DOTALL,
)
ATTR_RE = re.compile(r"([\w-]+)\s*=\s*([\"'])(.*?)\2", re.DOTALL)
TAG_RE = re.compile(r"<[^>]*>")
UPDATED_RE = re.compile(
    r"更新日期\s*[:：]\s*(\d{2,4})[-/.](\d{1,2})[-/.](\d{1,2})"
)


def news_serno(url):
    """Return the lowercased serno of an official press-release view URL.

    Returns None unless url is a str on https://www.npa.gov.tw with no
    explicit port, path exactly /ch/app/news/view, and a query holding
    module ["news"], id ["2139"] and exactly one UUID-shaped serno.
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
    if parts.scheme + "://" + host != NPA_BASE:
        return None
    if ":" in parts.netloc.rsplit("@", 1)[-1]:
        return None
    if parts.path != "/ch/app/news/view":
        return None
    if query.get("module") != ["news"] or query.get("id") != ["2139"]:
        return None
    serno = query.get("serno")
    if serno is None or len(serno) != 1 or not SERNO_RE.fullmatch(serno[0]):
        return None
    return serno[0].lower()


def news_url(serno):
    return NPA_BASE + "/ch/app/news/view?module=news&id=2139&serno=" + serno


def news_list_page_url(page):
    """Return the list-page URL for a 0-based page index.

    page 0 is NEWS_LIST_URL unchanged; page >= 1 appends the site's
    0-based paging parameters &page=N&pageSize=15.
    """
    if isinstance(page, bool) or not isinstance(page, int) or page < 0:
        raise ValueError("page must be an int >= 0")
    if page == 0:
        return NEWS_LIST_URL
    return NEWS_LIST_URL + "&page=" + str(page) + "&pageSize=" + str(NEWS_PAGE_SIZE)


def _anchor_attrs(text):
    attrs = {}
    for match in ATTR_RE.finditer(text):
        attrs.setdefault(match.group(1).lower(), match.group(3))
    return attrs


def _anchor_title(attrs, inner_html):
    title = " ".join(html.unescape(attrs.get("title") or "").split())
    if title:
        return title
    inner = TAG_RE.sub("", inner_html)
    return " ".join(html.unescape(inner).split())


def _search_updated(span):
    match = UPDATED_RE.search(span)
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


def list_news_items(page_html):
    """List press-release entries on a list-page HTML.

    Resolves every <a href> against NEWS_LIST_URL, keeps the official
    view links and deduplicates by serno, first occurrence in page order
    winning (a later anchor may still fill an empty title). The update
    date is searched between each anchor and the next anchor with a
    different valid serno; the first date found for a serno wins, even
    when it fails to parse (published stays None). Returns dicts with
    serno, title, published (ISO date or None) and url; entries with no
    title are dropped.
    """
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    anchors = []
    for match in ANCHOR_RE.finditer(page_html):
        attrs = _anchor_attrs(match.group(1))
        href = attrs.get("href")
        serno = None
        if href is not None:
            serno = news_serno(urljoin(NEWS_LIST_URL, html.unescape(href)))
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
        found, published = _search_updated(page_html[end:bound])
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
            "url": news_url(serno),
        }
        seen[serno] = item
        items.append(item)
    return [item for item in items if item["title"]]


def news_record(item):
    """Turn one parsed list item into a police_press_release record.

    Returns the normalize()-shaped record dict, or None when the item
    URL is not an official press-release link on www.npa.gov.tw.
    """
    if not isinstance(item, dict):
        raise ValueError("item must be a dict")
    title = item.get("title")
    if not isinstance(title, str) or not title.strip():
        raise ValueError("item title must be a non-blank str")
    published = item.get("published")
    if published is not None and not isinstance(published, str):
        raise ValueError("item published must be a str or None")
    serno = news_serno(item.get("url"))
    if serno is None:
        return None
    return {
        "kind": "police_press_release",
        "external_id": "npa-news:" + serno,
        "title": title.strip()[:TITLE_MAX],
        "case_number": "警政署新聞發布",
        "event_date": published,
        "official_url": news_url(serno),
    }
