"""List New Taipei council written-interpellation PDFs from an ntpbook BookAnnex page."""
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
