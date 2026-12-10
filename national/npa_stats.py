"""Parse the cover-page text layer of an NPA 警政統計通報 bulletin PDF.

Pure parser: extracts the ROC year/week, publish date and a short excerpt
from pypdf page-1 text, and maps one parsed cover plus its official URL to
a national record. Never fetches, downloads or stores anything.
"""
import datetime
import re
from urllib.parse import parse_qs, urlsplit

NPA_BASE = "https://www.npa.gov.tw"
BULLETIN_LIST_URL = NPA_BASE + "/ch/app/data/list?module=wg057&id=2218"
EXCERPT_MAX = 120

DETAIL_NO_RE = re.compile(r"^[0-9]{1,30}$")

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
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError:
        return None
    if parts.scheme + "://" + (parts.hostname or "").lower() != NPA_BASE:
        return None
    if port is not None or parts.path != "/ch/app/data/doc":
        return None
    query = parse_qs(parts.query)
    if query.get("module") != ["wg057"]:
        return None
    detail_no = query.get("detailNo")
    if detail_no is None or len(detail_no) != 1 or not DETAIL_NO_RE.match(detail_no[0]):
        return None
    title = "警政統計通報（{}年第{}週）".format(cover["roc_year"], cover["week"])
    excerpt = cover.get("excerpt")
    if isinstance(excerpt, str) and excerpt.strip():
        title += "：" + excerpt.strip()[:EXCERPT_MAX]
    return {
        "kind": "stats_bulletin",
        "external_id": "npa-bulletin:" + detail_no[0],
        "title": title,
        "case_number": "警政統計通報",
        "event_date": cover.get("published"),
        "official_url": url,
    }
