"""List Kaohsiung council BulletinDraft transcript PDF links from a cissearch page.

Catalog-only: returns dates, categories, short labels and official PDF links.
Never fetches, downloads or stores PDF text.
"""
import html
import re
from urllib.parse import unquote, urljoin, urlsplit

KCC_BASE = "https://cissearch.kcc.gov.tw"

LINK_RE = re.compile(
    r"<a\b(?:[^>\"']|\"[^\"]*\"|'[^']*')*?\shref\s*=\s*([\"'])"
    r"(.*?)\1(?:[^>\"']|\"[^\"]*\"|'[^']*')*>(.*?)</a\s*>",
    re.IGNORECASE | re.DOTALL,
)
ROW_RE = re.compile(r"<tr\b.*?</tr\s*>", re.IGNORECASE | re.DOTALL)
TAG_RE = re.compile(r"<[^>]+>")
DATE_RE = re.compile(r"(\d{2,3})/(\d{1,2})/(\d{1,2})")


def list_bulletin_drafts(page_html, base=KCC_BASE):
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    results = []
    seen = set()
    for row in ROW_RE.finditer(page_html):
        row_html = row.group(0)
        text = " ".join(html.unescape(TAG_RE.sub("", row_html)).split())
        if "警消衛環" in text:
            category = "警消衛環"
        elif "市政總質詢" in text:
            category = "市政總質詢"
        else:
            continue
        date = None
        date_match = DATE_RE.search(text)
        if date_match:
            y, m, d = (int(g) for g in date_match.groups())
            if 1 <= m <= 12 and 1 <= d <= 31:
                date = f"{y + 1911:04d}-{m:02d}-{d:02d}"
        label = text if len(text) <= 120 else text[:119] + "…"
        for link in LINK_RE.finditer(row_html):
            href = html.unescape(link.group(2)).strip()
            url = urljoin(base + "/", href)
            parts = urlsplit(url)
            if parts.scheme + "://" + parts.netloc != base:
                continue
            if not parts.path.lower().endswith("/common/filedownload.ashx"):
                continue
            if "/upload/attachment/bulletindraft/" not in unquote(parts.query).lower():
                continue
            if url in seen:
                continue
            seen.add(url)
            results.append(
                {
                    "date": date,
                    "category": category,
                    "label": label,
                    "url": url,
                }
            )
    return results
