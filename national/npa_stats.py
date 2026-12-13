"""Parse the NPA 警政統計通報 bulletin list page and PDF cover-page text.

Pure parsers: list_bulletin_docs() extracts official wg057 document links
from the bulletin list-page HTML, parse_bulletin_cover() extracts the ROC
year/week, publish date and a short excerpt from pypdf page-1 text, and
bulletin_record() maps one parsed cover plus its official URL to a national
record. Never fetches, downloads or stores anything.
"""
import datetime
import html
import re
from urllib.parse import parse_qs, urljoin, urlsplit

NPA_BASE = "https://www.npa.gov.tw"
BULLETIN_LIST_URL = NPA_BASE + "/ch/app/data/list?module=wg057&id=2218"
LIST_PAGE_SIZE = 15
EXCERPT_MAX = 120

DETAIL_NO_RE = re.compile(r"^[0-9]{1,30}$")
LINK_RE = re.compile(
    r"<a\b(?:[^>\"']|\"[^\"]*\"|'[^']*')*?\shref\s*=\s*([\"'])"
    r"(.*?)\1(?:[^>\"']|\"[^\"]*\"|'[^']*')*>",
    re.IGNORECASE | re.DOTALL,
)

HEADER_RE = re.compile(
    r"警政統計通報\s*[（(]\s*(\d{2,3})\s*年\s*第\s*(\d{1,2})\s*週\s*[）)]"
)
DATE_RE = re.compile(r"(\d{2,3})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日")


def parse_bulletin_cover(text):
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    header = HEADER_RE.search(text)
    if header is None:
        return None
    roc_year = int(header.group(1))
    week = int(header.group(2))
    if not 1 <= week <= 53:
        return None
    published = None
    excerpt = None
    date_match = DATE_RE.search(text, header.end())
    if date_match is not None:
        try:
            published = datetime.date(
                int(date_match.group(1)) + 1911,
                int(date_match.group(2)),
                int(date_match.group(3)),
            ).isoformat()
        except ValueError:
            published = None
        excerpt = " ".join(text[date_match.end():].split())[:EXCERPT_MAX] or None
    return {
        "roc_year": roc_year,
        "week": week,
        "published": published,
        "excerpt": excerpt,
    }


def bulletin_record(cover, url):
    """Turn one parsed bulletin cover plus its official URL into a record.

    Returns the normalize()-shaped record dict, or None when the URL is not
    an official wg057 bulletin document link on www.npa.gov.tw.
    """
    if not isinstance(cover, dict):
        raise ValueError("cover must be a dict")
    for key in ("roc_year", "week"):
        value = cover.get(key)
        if isinstance(value, bool) or not isinstance(value, int):
            raise ValueError("cover " + key + " must be an int")
    for key in ("published", "excerpt"):
        if cover.get(key) is not None and not isinstance(cover.get(key), str):
            raise ValueError("cover " + key + " must be a str or None")
    if not isinstance(url, str):
        raise ValueError("url must be a str")
    detail_no = bulletin_detail_no(url)
    if detail_no is None:
        return None
    title = "警政統計通報（{}年第{}週）".format(cover["roc_year"], cover["week"])
    excerpt = cover.get("excerpt")
    if isinstance(excerpt, str) and excerpt.strip():
        title += "：" + excerpt.strip()[:EXCERPT_MAX]
    return {
        "kind": "stats_bulletin",
        "external_id": "npa-bulletin:" + detail_no,
        "title": title,
        "case_number": "警政統計通報",
        "event_date": cover.get("published"),
        "official_url": url,
    }


def bulletin_detail_no(url):
    """Return the detailNo of an official wg057 bulletin document URL.

    Returns None unless url is a str whose scheme+hostname is NPA_BASE with
    no explicit port, whose path is exactly /ch/app/data/doc, whose query
    has module exactly ["wg057"] and exactly one numeric detailNo.
    """
    if not isinstance(url, str):
        return None
    try:
        parts = urlsplit(url)
        parts.port
    except ValueError:
        return None
    if parts.scheme + "://" + (parts.hostname or "").lower() != NPA_BASE:
        return None
    if ":" in parts.netloc.rsplit("@", 1)[-1]:
        return None
    if parts.path != "/ch/app/data/doc":
        return None
    query = parse_qs(parts.query)
    if query.get("module") != ["wg057"]:
        return None
    detail_no = query.get("detailNo")
    if detail_no is None or len(detail_no) != 1 or not DETAIL_NO_RE.match(detail_no[0]):
        return None
    return detail_no[0]


def list_bulletin_docs(page_html):
    """List official wg057 bulletin document links on a list-page HTML.

    Resolves every <a href> against BULLETIN_LIST_URL, keeps the official
    document links and deduplicates by detailNo, first occurrence in page
    order winning. Returns the absolute URL strings in page order.
    """
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    results = []
    seen = set()
    for match in LINK_RE.finditer(page_html):
        href = html.unescape(match.group(2)).strip()
        url = urljoin(BULLETIN_LIST_URL, href)
        detail_no = bulletin_detail_no(url)
        if detail_no is None or detail_no in seen:
            continue
        seen.add(detail_no)
        results.append(url)
    return results


def bulletin_list_page_url(page):
    """Return the wg057 bulletin list URL for a 0-based page >= 1.

    Page 0 is BULLETIN_LIST_URL itself; backfill only uses pages >= 1,
    which append the site's 0-based paging parameters &page=N&pageSize=15.
    """
    if isinstance(page, bool) or not isinstance(page, int) or page < 1:
        raise ValueError("page must be an int >= 1")
    return (BULLETIN_LIST_URL + "&page=" + str(page)
            + "&pageSize=" + str(LIST_PAGE_SIZE))


def list_page_count(page_html):
    """Return the total number of bulletin list pages, or None.

    Reads the 「頁數 1/N」 page marker first; when it is absent (or < 1)
    falls back to 「共有 N 筆」 divided by LIST_PAGE_SIZE. Returns None
    when the page shows neither.
    """
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    text = html.unescape(re.sub(r"<[^>]+>", " ", page_html))
    match = re.search(r"頁數\s*\d+\s*/\s*(\d+)", text)
    if match is not None and int(match.group(1)) >= 1:
        return int(match.group(1))
    match = re.search(r"共有\s*(\d+)\s*筆", text)
    if match is not None and int(match.group(1)) >= 1:
        return (int(match.group(1)) + LIST_PAGE_SIZE - 1) // LIST_PAGE_SIZE
    return None
