"""List Tainan council proceedings PDF links from the tncc.gov.tw download list page."""
import html
import re
from datetime import date
from urllib.parse import quote, unquote, urljoin, urlsplit

TNCC_BASE = "https://www.tncc.gov.tw/"

_TR_RE = re.compile(r"<tr\b[^>]*>(.*?)</tr>", re.S | re.I)
_TD_RE = re.compile(r"<td\b[^>]*>(.*?)</td>", re.S | re.I)
_TAG_RE = re.compile(r"<[^>]+>")
_HREF_RE = re.compile(r"href\s*=\s*[\"']([^\"']+)[\"']", re.I)
_DATE_RE = re.compile(r"^(\d{4})/(\d{1,2})/(\d{1,2})$")


def _cell_text(cell):
    return " ".join(html.unescape(_TAG_RE.sub("", cell)).split())


def list_proceedings_pdfs(page_html):
    """Dated proceedings PDF entries from the Tainan download list page."""
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    entries = []
    seen = set()
    for block in _TR_RE.findall(page_html):
        cells = _TD_RE.findall(block)
        if len(cells) < 3:
            continue
        title = _cell_text(cells[1])
        if "議事錄" not in title:
            continue
        published_on = None
        match = _DATE_RE.match(_cell_text(cells[0]))
        if match is not None:
            try:
                published_on = date(
                    int(match.group(1)),
                    int(match.group(2)),
                    int(match.group(3)),
                ).isoformat()
            except ValueError:
                published_on = None
        if "定期會" in title:
            kind = "regular"
        elif "臨時會" in title:
            kind = "extraordinary"
        else:
            kind = "other"
        for href in _HREF_RE.findall(cells[2]):
            value = html.unescape(href).strip()
            if "?" in value or "#" in value:
                continue
            try:
                url = urljoin(TNCC_BASE, value)
                parts = urlsplit(url)
            except ValueError:
                continue
            path = unquote(parts.path)
            if (
                parts.scheme != "https"
                or parts.netloc != "www.tncc.gov.tw"
                or not path.startswith("/warehouse/")
                or not path.lower().endswith(".pdf")
            ):
                continue
            url = (
                parts.scheme
                + "://"
                + parts.netloc
                + quote(unquote(parts.path), safe="/")
            )
            if url in seen:
                continue
            seen.add(url)
            entries.append(
                {
                    "title": title,
                    "kind": kind,
                    "published_on": published_on,
                    "url": url,
                }
            )
    return entries
