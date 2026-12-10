"""Parse the cover-page text layer of an NPA 警政統計通報 bulletin PDF.

Pure parser: extracts the ROC year/week, publish date and a short excerpt
from pypdf page-1 text. Never fetches, downloads or stores anything.
"""
import datetime
import re

BULLETIN_LIST_URL = "https://www.npa.gov.tw/ch/app/data/list?module=wg057&id=2218"
EXCERPT_MAX = 120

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
