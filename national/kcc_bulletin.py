"""List Kaohsiung council BulletinDraft transcript PDF links from a cissearch page.

Catalog-only: returns dates, categories, short labels and official PDF links.
Never fetches, downloads or stores PDF text.
"""
import datetime
import hashlib
import html
import re
from urllib.parse import parse_qs, unquote, urljoin, urlsplit

KCC_BASE = "https://cissearch.kcc.gov.tw"

LINK_RE = re.compile(
    r"<a\b(?:[^>\"']|\"[^\"]*\"|'[^']*')*?\shref\s*=\s*([\"'])"
    r"(.*?)\1(?:[^>\"']|\"[^\"]*\"|'[^']*')*>(.*?)</a\s*>",
    re.IGNORECASE | re.DOTALL,
)
ROW_RE = re.compile(r"<tr\b.*?</tr\s*>", re.IGNORECASE | re.DOTALL)
TAG_RE = re.compile(r"<[^>]+>")
DATE_RE = re.compile(r"(\d{2,3})/(\d{1,2})/(\d{1,2})")
MEETCODE_RE = re.compile(r"[0-9A-Za-z]{1,40}")
ROW_DATE_RE = re.compile(r"(\d{2,4})\s*[/.\-年]\s*(\d{1,2})\s*[/.\-月]\s*(\d{1,2})")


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


def bulletin_draft_records(drafts):
    """Catalog-only metadata records for source N-COUNCIL-KHH."""
    if isinstance(drafts, (str, bytes)):
        raise ValueError("drafts must be an iterable of dicts")
    try:
        items = list(drafts)
    except TypeError:
        raise ValueError("drafts must be an iterable of dicts") from None
    for item in items:
        if not isinstance(item, dict):
            raise ValueError("each draft must be a dict")
        if not isinstance(item.get("url"), str):
            raise ValueError("draft url must be a str")
        if not isinstance(item.get("label"), str):
            raise ValueError("draft label must be a str")
        if not isinstance(item.get("category"), str):
            raise ValueError("draft category must be a str")
        if item.get("date") is not None and not isinstance(item.get("date"), str):
            raise ValueError("draft date must be a str or None")
    records = []
    seen = set()
    for item in items:
        url = item["url"]
        if not url.startswith(KCC_BASE + "/"):
            continue
        if not item["label"].strip():
            continue
        if url in seen:
            continue
        seen.add(url)
        records.append(
            {
                "kind": "council_transcript",
                "external_id": "khh-bulletin:"
                + hashlib.sha256(url.encode("utf-8")).hexdigest(),
                "title": item["label"],
                "case_number": "質詢答復譯文稿（" + item["category"] + "）",
                "event_date": item.get("date"),
                "official_url": url,
            }
        )
    return records


def list_draft_pages(page_html, base=KCC_BASE):
    """List BulletinDraft Default.aspx listing-page links on a cissearch page.

    Enumerates the per-councilor listing pages a daily catalog adapter can
    then fetch; never fetches anything itself.
    """
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    results = []
    seen = set()
    for match in LINK_RE.finditer(page_html):
        href = html.unescape(match.group(2)).strip()
        url = urljoin(base + "/", href)
        parts = urlsplit(url)
        if parts.scheme + "://" + parts.netloc.lower() != base:
            continue
        if not parts.path.lower().endswith("/system/bulletindraft/default.aspx"):
            continue
        query = parse_qs(parts.query, keep_blank_values=True)
        meetcode = query.get("meetcode", [""])[0].strip()
        if not MEETCODE_RE.fullmatch(meetcode):
            continue
        councilor = query.get("councilorfullname", [""])[0].strip() or None
        if url in seen:
            continue
        seen.add(url)
        results.append(
            {"councilor": councilor, "meetcode": meetcode, "url": url}
        )
    return results


def draft_page_dates(page_html, base=KCC_BASE):
    """Map BulletinDraft listing-page links to the date on their table row.

    DealData rows print the meeting date next to each BulletinDraft link;
    hex meetcodes are not chronological, so sorting needs these dates.
    Rows without a parseable date and links outside any <tr> contribute
    nothing. Never fetches anything.
    """
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    dates = {}
    for row in ROW_RE.finditer(page_html):
        row_html = row.group(0)
        text = " ".join(html.unescape(TAG_RE.sub("", row_html)).split())
        match = ROW_DATE_RE.search(text)
        if not match:
            continue
        y, m, d = (int(g) for g in match.groups())
        if y < 1911:
            y += 1911
        date = f"{y:04d}-{m:02d}-{d:02d}"
        try:
            datetime.date.fromisoformat(date)
        except ValueError:
            continue
        for page in list_draft_pages(row_html, base):
            if page["url"] not in dates:
                dates[page["url"]] = date
    return dates


def list_councilor_pages(page_html, base=KCC_BASE):
    """List per-councilor municipal-question DealData.aspx page links.

    Enumerates the councilor pages a daily catalog adapter can then
    fetch to reach BulletinDraft listing pages; never fetches anything
    itself.
    """
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    results = []
    seen = set()
    for match in LINK_RE.finditer(page_html):
        href = html.unescape(match.group(2)).strip()
        url = urljoin(base + "/", href)
        parts = urlsplit(url)
        if parts.scheme + "://" + parts.netloc.lower() != base:
            continue
        if not parts.path.lower().endswith(
            "/system/municipalquestion/dealdata.aspx"
        ):
            if urlsplit(href).scheme != "" or href.startswith("/"):
                continue
            url = urljoin(base + "/system/municipalquestion/", href)
            parts = urlsplit(url)
            if parts.scheme + "://" + parts.netloc.lower() != base:
                continue
            if not parts.path.lower().endswith(
                "/system/municipalquestion/dealdata.aspx"
            ):
                continue
        query = parse_qs(parts.query, keep_blank_values=True)
        councilor = query.get("councilorfullname", [""])[0].strip()
        if not councilor or len(councilor) > 20:
            continue
        if url in seen:
            continue
        seen.add(url)
        results.append({"councilor": councilor, "url": url})
    return results
