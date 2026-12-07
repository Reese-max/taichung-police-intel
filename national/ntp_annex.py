"""List New Taipei council written-interpellation PDFs from an ntpbook BookAnnex page."""
from datetime import date
import hashlib
import html
import re
from urllib.parse import unquote, urljoin, urlsplit

NTPBOOK_BASE = "https://ntpbook.ntp.gov.tw"

LINK_RE = re.compile(
    r"<a\b(?:[^>\"']|\"[^\"]*\"|'[^']*')*?\shref\s*=\s*([\"'])"
    r"(.*?)\1(?:[^>\"']|\"[^\"]*\"|'[^']*')*>(.*?)</a\s*>",
    re.IGNORECASE | re.DOTALL,
)
TAG_RE = re.compile(r"<[^>]+>")
COUNCILOR_RE = re.compile(r"([一-鿿])議員([一-鿿]{1,3}?)(?=個人|書面)")
MONTH_DAY_RE = re.compile(r"(\d{1,2})月(\d{1,2})日")


def list_written_interpellation_pdfs(page_html, base=NTPBOOK_BASE):
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    results = []
    seen = set()
    for match in LINK_RE.finditer(page_html):
        href = html.unescape(match.group(2)).strip()
        url = urljoin(base + "/", href)
        parts = urlsplit(url)
        if parts.scheme + "://" + parts.netloc != base:
            continue
        path = unquote(parts.path)
        if not path.startswith("/Mam/BookAnnex/") or not path.lower().endswith(".pdf"):
            continue
        title = "".join(html.unescape(TAG_RE.sub("", match.group(3))).split())
        if not title:
            title = path.rsplit("/", 1)[-1][:-4]
        if "書面質詢" not in title:
            continue
        if url in seen:
            continue
        seen.add(url)
        councilor = None
        name = COUNCILOR_RE.search(title)
        if name:
            councilor = name.group(1) + name.group(2)
        month_day = None
        date_match = MONTH_DAY_RE.search(title)
        if date_match:
            month, day = int(date_match.group(1)), int(date_match.group(2))
            if 1 <= month <= 12 and 1 <= day <= 31:
                month_day = f"{month:02d}-{day:02d}"
        results.append(
            {
                "title": title,
                "councilor": councilor,
                "month_day": month_day,
                "has_reply": "答復" in title or "答覆" in title,
                "url": url,
            }
        )
    return results


def written_interpellation_records(items, year):
    """Catalog-only metadata records for source N-COUNCIL-NWT."""
    if isinstance(year, bool) or not isinstance(year, int) or not 1990 <= year <= 2100:
        raise ValueError("year must be an int between 1990 and 2100")
    if isinstance(items, (str, bytes)):
        raise ValueError("items must be an iterable of dicts")
    try:
        items = list(items)
    except TypeError:
        raise ValueError("items must be an iterable of dicts") from None
    for item in items:
        if not isinstance(item, dict):
            raise ValueError("each item must be a dict")
        if not isinstance(item.get("url"), str):
            raise ValueError("item url must be a str")
        if not isinstance(item.get("title"), str):
            raise ValueError("item title must be a str")
        if item.get("month_day") is not None and not isinstance(item.get("month_day"), str):
            raise ValueError("item month_day must be a str or None")
        if not isinstance(item.get("has_reply"), bool):
            raise ValueError("item has_reply must be a bool")
    records = []
    seen = set()
    for item in items:
        url = item["url"]
        if not url.startswith(NTPBOOK_BASE + "/"):
            continue
        title = item["title"]
        if not title.strip():
            continue
        if url in seen:
            continue
        seen.add(url)
        event_date = None
        month_day = item.get("month_day")
        if isinstance(month_day, str):
            value = f"{year:04d}-{month_day}"
            try:
                if date.fromisoformat(value).isoformat() == value:
                    event_date = value
            except ValueError:
                pass
        records.append(
            {
                "kind": "council_written_interpellation",
                "external_id": "ntp-annex:"
                + hashlib.sha256(url.encode("utf-8")).hexdigest(),
                "title": title,
                "case_number": "議員個人書面質詢及答復" if item["has_reply"] else "議員個人書面質詢",
                "event_date": event_date,
                "official_url": url,
            }
        )
    return records
